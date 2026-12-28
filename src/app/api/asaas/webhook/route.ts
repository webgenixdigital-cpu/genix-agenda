// POST /api/asaas/webhook — avisos de pagamento enviados pelo Asaas.
// Segurança: só aceita requisições com o header "asaas-access-token" igual a ASAAS_WEBHOOK_TOKEN.
// Idempotência: cada evento é gravado pelo id; repetidos são ignorados.
import { timingSafeEqual } from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { asaas, type AsaasPayment, type AsaasSubscription } from "@/lib/asaas";
import {
  applySubscriptionValues, billingQuote, MANUAL_BILLING, referralCreditsFor, syncSubscriptionBilling,
} from "@/lib/billing";
import { applyReferralRewards, cancelReferralByPayment, onReferredPaid } from "@/lib/referral";
import { expectedPaymentValue } from "@/lib/referral-credit";
import { cycleOfPlanId } from "@/lib/plan-ids";
import { convertToAnnual, dropUnpaidAnnual, paidPeriodFields } from "@/lib/renewal";
import { spDate } from "@/lib/renewal-public";
import { ADDON_CREDIT_REF } from "@/lib/addons";

export const dynamic = "force-dynamic";

type AsaasEvent = {
  id?: string;
  event: string;
  payment?: {
    id: string;
    subscription?: string;
    status: string;
    dueDate?: string;
    invoiceUrl?: string;
    billingType?: string;
    value?: number;
    externalReference?: string;
    customer?: string;
  };
  subscription?: { id: string; status?: string };
};

// ---------------------------------------------------------------------
// PARTE 1 — Autenticação do aviso
// ---------------------------------------------------------------------
function tokenOk(received: string | null) {
  const expected = process.env.ASAAS_WEBHOOK_TOKEN;
  if (!expected || !received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** resumo do prêmio de indicação usado (resultado gravado em asaas_webhook_events) */
const referralSummary = (u: { applied: number; credits: number }) =>
  [
    u.applied > 0 ? `${u.applied} ${u.applied === 1 ? "mês grátis" : "meses grátis"}` : "",
    u.credits > 0 ? `${u.credits} ${u.credits === 1 ? "crédito" : "créditos"} na cobrança` : "",
  ]
    .filter(Boolean)
    .join(" + ");

const PAID = ["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_RECEIVED_IN_CASH"];
// estorno ou remoção de uma cobrança paga (indicação, 56)
const REVERSED = ["PAYMENT_REFUNDED", "PAYMENT_DELETED", "PAYMENT_CHARGEBACK_REQUESTED", "PAYMENT_REFUND_IN_PROGRESS"];
// estorno/chargeback de cobrança que já estava paga: tira o acesso pago daquele período
// (PAYMENT_DELETED fica de fora: o Asaas só remove cobrança que não foi paga)
const CUTS_ACCESS = ["PAYMENT_REFUNDED", "PAYMENT_REFUND_IN_PROGRESS", "PAYMENT_CHARGEBACK_REQUESTED"];
// status de cobrança paga no Asaas
const PAID_STATUS = ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"];

/**
 * Estorno de uma cobrança paga da assinatura. Se outra cobrança PAGA com vencimento
 * posterior cobre o período, nada muda. Senão o acesso pago termina no vencimento da
 * cobrança estornada: status 'past_due' e current_period_end = esse dia 23:59 (SP).
 * O bloqueio vale a partir do dia seguinte (payment_overdue, 107).
 * Nunca estende o período, nunca mexe em assinatura cancelada e não toca no Asaas.
 */
async function cutAccessOnReversal(
  sub: { business_id: string; status: string; current_period_end: string | null },
  subscriptionId: string,
  payment: { id: string; dueDate?: string }
): Promise<string> {
  if (sub.status !== "active" && sub.status !== "past_due") return `estorno sem efeito no acesso (assinatura ${sub.status})`;
  if (!payment.dueDate) return "estorno sem vencimento: acesso não alterado (conferir no /genix)";

  const list = await asaas<{ data: AsaasPayment[] }>(`/subscriptions/${subscriptionId}/payments?limit=100`);
  const covered = (list.data ?? []).some(
    (p) => p.id !== payment.id && PAID_STATUS.includes(p.status) && (p.dueDate ?? "") > payment.dueDate!
  );
  if (covered) return "estorno sem efeito no acesso (outra cobrança paga cobre o período)";

  const end = new Date(`${payment.dueDate}T23:59:59-03:00`);
  const current = sub.current_period_end ? new Date(sub.current_period_end) : null;
  if (current && current <= end && sub.status === "past_due") return `acesso já encerrado em ${payment.dueDate}`;

  await createAdminClient()
    .from("subscriptions")
    .update({
      status: "past_due",
      current_period_end: current && current < end ? current.toISOString() : end.toISOString(),
    })
    .eq("business_id", sub.business_id);
  return `acesso pago encerrado em ${payment.dueDate} (estorno)`;
}

// ---------------------------------------------------------------------
// PARTE 2 — Recebimento
// ---------------------------------------------------------------------
export async function POST(request: NextRequest) {
  if (!tokenOk(request.headers.get("asaas-access-token"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: AsaasEvent;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ received: true, ignored: "invalid-json" });
  }

  const admin = createAdminClient();
  const subscriptionId = body.payment?.subscription ?? body.subscription?.id ?? null;
  const eventId = body.id ?? `${body.event}:${body.payment?.id ?? subscriptionId}:${body.payment?.status ?? ""}`;

  // Idempotência: grava o evento; se já existir, não processa de novo
  const { error: dupError } = await admin.from("asaas_webhook_events").insert({
    id: eventId,
    event: body.event,
    payment_id: body.payment?.id ?? null,
    subscription_id: subscriptionId,
    payload: body,
  });
  if (dupError) {
    if (dupError.code === "23505") return NextResponse.json({ received: true, duplicate: true });
    return NextResponse.json({ error: "db" }, { status: 500 }); // Asaas tenta de novo
  }

  const finish = async (result: string, businessId?: string) => {
    await admin.from("asaas_webhook_events").update({ result, business_id: businessId ?? null }).eq("id", eventId);
    return NextResponse.json({ received: true, result });
  };

  // Avulsa do profissional extra (anual, migration 29): só atualiza o status dela.
  // Vencida não derruba a conta: bloqueia novas ativações e, após 15 dias, os extras
  // não pagos saem do agendamento online (regra no banco). Paga → tudo volta na hora.
  if (!subscriptionId && body.payment && body.payment.externalReference?.startsWith("extra:")) {
    const { data: charge } = await admin
      .from("subscription_billing_changes")
      .select("id, business_id")
      .eq("payment_id", body.payment.id)
      .maybeSingle();
    if (!charge) return finish("ignorado: avulsa de extra não encontrada");
    const status = PAID.includes(body.event)
      ? "PAID"
      : body.event === "PAYMENT_OVERDUE"
        ? "OVERDUE"
        : body.event === "PAYMENT_DELETED" || body.event === "PAYMENT_REFUNDED"
          ? "CANCELED"
          : null;
    if (!status) return finish(`ignorado: evento ${body.event} da avulsa de extra`, charge.business_id);
    await admin
      .from("subscription_billing_changes")
      .update({ payment_status: status, paid_at: status === "PAID" ? new Date().toISOString() : null })
      .eq("id", charge.id);
    return finish(`avulsa de extra: ${status}`, charge.business_id);
  }

  // Cobrança avulsa da mudança para o Equipe (upgrade anual): paga → vira Equipe
  // e a renovação passa a ter o valor do Equipe
  if (!subscriptionId && body.payment && body.payment.externalReference?.startsWith("upgrade:")) {
    const { data: up } = await admin
      .from("subscriptions")
      .select("business_id, plan_id, upgrade_plan_id, upgrade_amount, asaas_subscription_id")
      .eq("upgrade_payment_id", body.payment.id)
      .maybeSingle();
    if (!up?.upgrade_plan_id) return finish("ignorado: troca de plano não encontrada");
    if (!PAID.includes(body.event)) return finish(`ignorado: evento ${body.event} da troca de plano`, up.business_id);
    try {
      // 107: mensal → anual (cobrança do ano inteiro): a renovação passa para 1 ano depois
      if (cycleOfPlanId(up.plan_id) === "mensal" && cycleOfPlanId(up.upgrade_plan_id) === "anual") {
        if (!body.payment.dueDate) return finish("anuidade paga sem vencimento (conferir no /genix)", up.business_id);
        const until = await convertToAnnual(up.business_id, up.upgrade_plan_id, body.payment.dueDate);
        return finish(`mudou para ${up.upgrade_plan_id}, pago até ${until}`, up.business_id);
      }
      // renovação e cobranças em aberto no plano novo, pelo vencimento (cupom, 53)
      if (up.asaas_subscription_id) {
        await applySubscriptionValues(up.business_id, { reason: "troca_plano", plan: up.upgrade_plan_id });
      }
      await admin
        .from("subscriptions")
        .update({
          plan_id: up.upgrade_plan_id,
          amount: up.upgrade_amount,
          upgrade_plan_id: null,
          upgrade_payment_id: null,
          upgrade_amount: null,
          upgrade_invoice_url: null,
        })
        .eq("business_id", up.business_id);
      return finish(`mudou para ${up.upgrade_plan_id}`, up.business_id);
    } catch (e) {
      // cobrança manual (billing_auto = false): não repete; a Genix trata à mão
      if (e instanceof Error && e.message === MANUAL_BILLING) {
        return finish("ignorado: cobrança manual (troca de plano não aplicada)", up.business_id);
      }
      await admin.from("asaas_webhook_events").delete().eq("id", eventId);
      console.error("Webhook Asaas (troca de plano) falhou", e);
      return NextResponse.json({ error: "retry" }, { status: 500 });
    }
  }
  // Mensalidade da Cantina Bom Sabor: repassa o aviso ao sistema do restaurante
  if (!subscriptionId && body.payment?.externalReference?.startsWith("bomsabor:")) {
    const url = process.env.BOMSABOR_WEBHOOK_URL;
    if (!url) return finish("ignorado: BOMSABOR_WEBHOOK_URL não configurada");
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "asaas-access-token": process.env.ASAAS_WEBHOOK_TOKEN ?? "" },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw new Error(`Bom Sabor respondeu ${r.status}`);
      return finish("repassado ao Bom Sabor");
    } catch (e) {
      await admin.from("asaas_webhook_events").delete().eq("id", eventId); // Asaas tenta de novo
      console.error("Repasse Bom Sabor falhou", e);
      return NextResponse.json({ error: "retry" }, { status: 500 });
    }
  }
  // Recarga da Nix atendente (103): cobrança avulsa addon_credit:<id>. Paga = soma ao saldo;
  // estornada/removida = o que não foi usado sai. Quem decide se a Nix acorda é o banco.
  if (!subscriptionId && body.payment?.externalReference?.startsWith(ADDON_CREDIT_REF)) {
    const creditId = body.payment.externalReference.slice(ADDON_CREDIT_REF.length);
    const { data: credit } = await admin
      .from("addon_credits")
      .select("id, business_id, asaas_payment_id")
      .eq("id", creditId)
      .maybeSingle();
    if (!credit) return finish("recarga não encontrada");
    // o aviso pode chegar antes da action gravar o id do pagamento
    if (!credit.asaas_payment_id) {
      await admin.from("addon_credits").update({ asaas_payment_id: body.payment.id }).eq("id", credit.id);
    }
    if (PAID.includes(body.event)) {
      const { data: ok } = await admin.rpc("addon_credit_paid", { p_payment: body.payment.id });
      return finish(ok ? "recarga da Nix atendente paga" : "recarga já registrada", credit.business_id);
    }
    if (REVERSED.includes(body.event)) {
      const { data: ok } = await admin.rpc("addon_credit_refund", { p_payment: body.payment.id });
      return finish(ok ? `recarga da Nix atendente estornada (${body.event})` : "recarga sem efeito", credit.business_id);
    }
    return finish(`recarga: ignorado ${body.event}`, credit.business_id);
  }
  if (!subscriptionId) return finish("ignorado: sem assinatura vinculada");

  // Assinatura própria do adicional Nix atendente (103): separada do plano.
  const { data: addon } = await admin
    .from("business_addons")
    .select("business_id, addon, status, cycle_ends_at")
    .eq("asaas_subscription_id", subscriptionId)
    .maybeSingle();
  if (addon) {
    try {
      const bid = addon.business_id as string;
      if (PAID.includes(body.event)) {
        const s = await asaas<AsaasSubscription>(`/subscriptions/${subscriptionId}`);
        const due = s.nextDueDate ?? body.payment?.dueDate;
        if (!due) return finish("adicional pago sem próximo vencimento (conferir no /genix)", bid);
        // vale até o próximo vencimento, 23:59 (SP); se o Asaas ainda não avançou, 1 mês depois
        let end = new Date(`${due}T23:59:59-03:00`);
        if (end <= new Date()) end = new Date(end.getTime() + 30 * 86400000);
        await admin.rpc("addon_cycle_open", {
          p_business: bid,
          p_addon: addon.addon,
          p_cycle_ends_at: end.toISOString(),
          p_subscription: subscriptionId,
        });
        return finish(`adicional ${addon.addon}: ciclo pago até ${end.toISOString().slice(0, 10)}`, bid);
      }
      if (body.event === "PAYMENT_OVERDUE" || CUTS_ACCESS.includes(body.event)) {
        if (addon.status === "ativo") {
          await admin
            .from("business_addons")
            .update({ status: "inadimplente", updated_at: new Date().toISOString() })
            .eq("business_id", bid)
            .eq("addon", addon.addon);
          return finish(`adicional ${addon.addon}: inadimplente (${body.event})`, bid);
        }
        return finish(`adicional ${addon.addon}: ${body.event} sem efeito (${addon.status})`, bid);
      }
      if (body.event === "SUBSCRIPTION_DELETED" || body.event === "SUBSCRIPTION_INACTIVATED") {
        if (addon.status === "cancelado" || addon.status === "encerrado" || addon.status === "cortesia") {
          return finish(`adicional ${addon.addon}: já ${addon.status}`, bid);
        }
        const keeps =
          addon.status === "ativo" && !!addon.cycle_ends_at && new Date(addon.cycle_ends_at as string) > new Date();
        await admin
          .from("business_addons")
          .update({
            status: keeps ? "cancelado" : "encerrado",
            cancel_at: keeps ? addon.cycle_ends_at : new Date().toISOString(),
            asaas_subscription_id: null,
            updated_at: new Date().toISOString(),
          })
          .eq("business_id", bid)
          .eq("addon", addon.addon);
        return finish(`adicional ${addon.addon}: ${keeps ? "cancelado (vale até o fim do mês pago)" : "encerrado"}`, bid);
      }
      return finish(`adicional ${addon.addon}: ignorado ${body.event}`, bid);
    } catch (e) {
      await admin.from("asaas_webhook_events").delete().eq("id", eventId); // Asaas tenta de novo
      console.error("Webhook Asaas (adicional) falhou", e);
      return NextResponse.json({ error: "retry" }, { status: 500 });
    }
  }

  // Assinatura do Genix Agenda correspondente
  const { data: sub } = await admin
    .from("subscriptions")
    .select("business_id, status, current_period_end, scheduled_plan_id, scheduled_at, billing_sync_status, billing_auto")
    .eq("asaas_subscription_id", subscriptionId)
    .maybeSingle();
  if (!sub) return finish("ignorado: assinatura não encontrada");

  try {
    // -----------------------------------------------------------------
    // PARTE 3 — Regras por tipo de aviso
    // -----------------------------------------------------------------

    // Pagamento confirmado/recebido → plano pago ativo até a próxima cobrança
    if (PAID.includes(body.event)) {
      const s = await asaas<AsaasSubscription>(`/subscriptions/${subscriptionId}`);
      // 107: pago até o vencimento da cobrança em aberto mais antiga (o nextDueDate pode estar 1 mês à
      // frente, porque o Asaas gera a cobrança seguinte 40 dias antes)
      const period = await paidPeriodFields(subscriptionId, s.nextDueDate ?? null, body.payment?.id);

      // troca para o Profissional agendada: vale a partir da 1ª cobrança do ciclo seguinte
      const scheduledFrom = sub.scheduled_at
        ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(sub.scheduled_at))
        : null;
      const applySchedule = !!sub.scheduled_plan_id && !!scheduledFrom && (body.payment?.dueDate ?? "") > scheduledFrom;

      await admin
        .from("subscriptions")
        .update({
          ...(applySchedule
            ? { plan_id: sub.scheduled_plan_id, amount: body.payment?.value ?? s.value, scheduled_plan_id: null, scheduled_at: null }
            : {}),
          // valor das próximas cobranças = o da assinatura no Asaas (cupom, 53: pode mudar entre uma e outra)
          ...(typeof s.value === "number" ? { amount: Number(s.value) } : {}),
          status: "active",
          ...period,
          canceled_at: null,
        })
        .eq("business_id", sub.business_id);

      // 107: pagou a mensalidade em aberto com a anuidade também em aberto: fica no mensal, a anuidade sai
      if (sub.current_period_end && (body.payment?.dueDate ?? "") >= spDate(sub.current_period_end)) {
        await dropUnpaidAnnual(sub.business_id);
      }

      // 96: assinou antes do fim do período grátis → o plano pago vale desde já: encerra o teste e o
      // Grátis (só age se ainda houver prazo no futuro). Sem a função (96 não rodada): segue sem ela.
      await admin.rpc("end_free_period", { bid: sub.business_id });

      // anual: a fatura paga cobre os extras do novo período (zera a conta das avulsas);
      // o preço base é o do vencimento desta fatura (com o cupom, se houver)
      const q = await billingQuote(sub.business_id, { ref: body.payment?.dueDate ?? null });
      if (q?.cycle === "YEARLY") {
        const paid = Number(body.payment?.value ?? s.value);
        const covered = q.extra_price > 0 ? Math.max(0, Math.round((paid - q.base_price) / q.extra_price)) : 0;
        await admin.from("subscriptions").update({ billed_extra_professionals: covered }).eq("business_id", sub.business_id);
      }
      // cupom (53): o valor das próximas cobranças mudou (ex.: fim do desconto)? ajusta já
      const next = s.nextDueDate ? await billingQuote(sub.business_id, { ref: s.nextDueDate }) : null;
      const nextDiffers = !!next && Math.round(next.total * 100) !== Math.round(Number(s.value) * 100);
      if (sub.billing_sync_status === "pendente" || (nextDiffers && sub.billing_auto)) {
        await syncSubscriptionBilling(sub.business_id, { reason: "sincronia" });
      }

      // Indique e ganhe (56/61): 1ª cobrança paga de um espaço indicado → prêmio de quem indicou
      // (crédito pelo valor pago de fato); quem pagou tem prêmios guardados → usa agora
      const { data: paid } = await admin.from("subscriptions").select("plan_id").eq("business_id", sub.business_id).maybeSingle();
      if (body.payment?.id) {
        await onReferredPaid(sub.business_id, body.payment.id, paid?.plan_id ?? null, body.payment.customer, body.payment.value);
      }
      const used = await applyReferralRewards(sub.business_id, "cobrança paga");
      if (used.applied > 0 || used.credits > 0) {
        return finish(`ativada; indicação: ${referralSummary(used)}`, sub.business_id);
      }
      return finish(`ativada até ${period.pending_due_date ?? s.nextDueDate}`, sub.business_id);
    }

    // Nova cobrança (renovação) → guarda o link da próxima fatura e confere o valor
    if (body.event === "PAYMENT_CREATED" && body.payment) {
      // 107: a cobrança seguinte nasce 40 dias antes; não pode esconder a fatura que vence primeiro
      const paidUntil = sub.current_period_end ? spDate(sub.current_period_end) : null;
      const isPayer = sub.status === "active" || sub.status === "past_due";
      if (!isPayer || !paidUntil || (body.payment.dueDate ?? "") <= paidUntil) {
        await admin
          .from("subscriptions")
          .update({ pending_invoice_url: body.payment.invoiceUrl ?? null, pending_due_date: body.payment.dueDate ?? null })
          .eq("business_id", sub.business_id);
      }

      // Rede de segurança (29): valor da cobrança diferente do esperado PARA O
      // VENCIMENTO DELA (cupom, 53), já sem o crédito de indicação ligado a ela (61)
      // → corrige a assinatura e as cobranças em aberto
      const value = body.payment.value;
      let result = "fatura registrada";
      if (typeof value === "number" && (body.payment.status ?? "PENDING") === "PENDING") {
        const q = await billingQuote(sub.business_id, { ref: body.payment.dueDate ?? null });
        const credit = (await referralCreditsFor([body.payment.id]))[body.payment.id] ?? 0;
        const expected = q ? expectedPaymentValue(q.total, credit) : null;
        const differs = expected !== null && Math.round(expected * 100) !== Math.round(value * 100);
        if (differs && !sub.billing_auto) {
          await admin
            .from("subscriptions")
            .update({ billing_sync_status: "pendente", billing_sync_error: `Cobrança criada com ${value}; esperado ${expected}.` })
            .eq("business_id", sub.business_id);
          return finish("fatura registrada; valor diferente (correção manual)", sub.business_id);
        }
        if (differs || sub.billing_sync_status === "pendente") {
          const r = await syncSubscriptionBilling(sub.business_id, { reason: "webhook" });
          result = `fatura registrada; valor ${r.status === "ok" ? "corrigido" : r.status === "manual" ? "não alterado (cobrança manual)" : "a sincronizar"}`;
        }
      }

      // Indicação (61): crédito guardado esperando a cobrança ser gerada → entra nela agora
      const used = await applyReferralRewards(sub.business_id, "cobrança gerada");
      if (used.applied > 0 || used.credits > 0) result += `; indicação: ${referralSummary(used)}`;
      return finish(result, sub.business_id);
    }

    // Cobrança vencida → atraso (só se já era assinante ativo)
    if (body.event === "PAYMENT_OVERDUE") {
      if (sub.status === "active") {
        await admin.from("subscriptions").update({ status: "past_due" }).eq("business_id", sub.business_id);
        return finish("marcada em atraso", sub.business_id);
      }
      return finish("ignorado: vencida antes de virar assinante", sub.business_id);
    }

    // Assinatura removida/inativada no Asaas → cancelada (acesso até o fim do período pago)
    if (body.event === "SUBSCRIPTION_DELETED" || body.event === "SUBSCRIPTION_INACTIVATED") {
      if (sub.status === "active" || sub.status === "past_due") {
        await admin
          .from("subscriptions")
          .update({ status: "canceled", canceled_at: new Date().toISOString(), asaas_subscription_id: null })
          .eq("business_id", sub.business_id);
        // 107: cancelada com a mensalidade vencida: o Grátis antigo não volta a valer
        if (sub.current_period_end && new Date(sub.current_period_end) < new Date()) {
          await admin.rpc("end_free_period", { bid: sub.business_id });
        }
        return finish("cancelada", sub.business_id);
      }
      return finish("ignorado: não estava ativa", sub.business_id);
    }

    // Estorno/remoção de uma cobrança da assinatura
    if (REVERSED.includes(body.event) && body.payment?.id) {
      const notes: string[] = [];
      // Indique e ganhe (56): 1ª cobrança do indicado estornada/removida → cancela o prêmio não usado
      const n = await cancelReferralByPayment(body.payment.id);
      if (n > 0) notes.push("prêmio de indicação cancelado");
      // Estorno/chargeback de cobrança PAGA → o acesso pago acaba (só avisos novos; nada é reprocessado)
      if (CUTS_ACCESS.includes(body.event)) {
        notes.push(await cutAccessOnReversal(sub, subscriptionId, body.payment));
      }
      if (notes.length) return finish(`${notes.join("; ")} (${body.event})`, sub.business_id);
    }

    // qualquer outro aviso da assinatura: nova tentativa se estiver "a sincronizar"
    if (sub.billing_sync_status === "pendente") await syncSubscriptionBilling(sub.business_id, { reason: "sincronia" });
    return finish(`ignorado: evento ${body.event}`, sub.business_id);
  } catch (e) {
    // falha ao falar com o Asaas: libera o evento para nova tentativa
    await admin.from("asaas_webhook_events").delete().eq("id", eventId);
    console.error("Webhook Asaas falhou", e);
    return NextResponse.json({ error: "retry" }, { status: 500 });
  }
}
