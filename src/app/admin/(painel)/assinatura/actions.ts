"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getEditorContext } from "@/lib/admin";
import { asaas, AsaasError, type AsaasBillingType, type AsaasCustomer, type AsaasPayment, type AsaasSubscription } from "@/lib/asaas";
import { isValidCpfCnpj, onlyDigits } from "@/lib/cpf-cnpj";
import { cycleOfPlanId, isPaidPlanId, kindOfPlanId, paidRank, type PaidPlanId } from "@/lib/plan-ids";
import { PLAN_NAMES } from "@/lib/plan-features";
import { availablePaidPlans } from "@/lib/plans-server";
import { getPlanContext } from "@/lib/plan";
import {
  applySubscriptionValues, billingQuote, claimDiscount, daysLeftOf, logPlanChangeDiscount, MANUAL_BILLING, voidDiscount,
  type BillingQuote,
} from "@/lib/billing";

type Result = { ok: true; invoiceUrl?: string; message?: string } | { ok: false; error: string };

// Boleto desativado por enquanto (expõe o documento do recebedor)
const BILLING: AsaasBillingType[] = ["PIX", "CREDIT_CARD"];
const ONLY_OWNER = "Somente o dono do espaço pode alterar a assinatura.";
/** teto de profissionais da linha (78): Básico 1; Profissional antigo 1; 2027 sem teto (extras) */
const overLimit = (id: string, max: number) =>
  `O plano ${kindLabel(id)} é para ${max === 1 ? "1 profissional ativo" : `até ${max} profissionais ativos`}. ` +
  "Desative os outros na Equipe ou escolha outro plano.";
const exceeds = (q: BillingQuote) => q.max_professionals != null && q.professionals > q.max_professionals;
const MIN_CHARGE = 5; // menor cobrança avulsa aceita pelo Asaas (R$)
const UNAVAILABLE = "Este plano ainda não está disponível. Tente de novo em instantes.";
const GRANTED = "Este espaço tem cortesia da Genix: não há assinatura para contratar ou trocar.";

const todayISO = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const dateSP = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
const kindLabel = (id: string) => PLAN_NAMES[kindOfPlanId(id)];
const cycleLabel = (id: string) => (cycleOfPlanId(id) === "anual" ? "anual" : "mensal");
const description = (planId: string, businessName: string) =>
  `Genix Agenda ${kindLabel(planId)} (${cycleLabel(planId)}) - ${businessName}`;

function friendly(e: unknown) {
  if (e instanceof AsaasError) return `Asaas: ${e.message}`;
  if (e instanceof Error && e.message === MANUAL_BILLING) return MANUAL_BILLING;
  return "Não foi possível falar com o sistema de pagamentos. Tente de novo em instantes.";
}

/** valor calculado no banco para um vencimento (extras do Equipe + cupom de lançamento, 53) */
async function quoteFor(businessId: string, planId: PaidPlanId, ref?: string | null): Promise<BillingQuote | null> {
  // confere que quem pede é membro do espaço (a action já exige a matriz)
  const { data: member } = await createClient().rpc("is_business_member", { bid: businessId });
  if (!member) return null;
  return billingQuote(businessId, { plan: planId, ref });
}

/** cupom automático no prazo e ainda sem registro: grava o desconto (1 por espaço) */
async function claimIfNew(businessId: string, q: BillingQuote, firstDue: string, actor: string) {
  if (q.discounted && !q.discount_ends_on) await claimDiscount(businessId, q.plan, firstDue, actor);
}

function refresh() {
  revalidatePath("/admin/assinatura");
  revalidatePath("/admin", "layout");
}

// ---------------------------------------------------------------------
// PARTE 1 — Assinar (cria cliente + assinatura no Asaas, devolve a fatura)
// ---------------------------------------------------------------------
export async function startSubscription(input: {
  planId: PaidPlanId;
  billingType: AsaasBillingType;
  holderName: string;
  cpfCnpj: string;
}): Promise<Result> {
  const ctx = await getEditorContext();
  if (ctx.role !== "owner") return { ok: false, error: ONLY_OWNER };
  if ((await getPlanContext(ctx.business.id)).grant) return { ok: false, error: GRANTED };

  if (!isPaidPlanId(input.planId)) return { ok: false, error: "Escolha o plano." };
  // só planos ativos no banco (ou todos, no modo de prévia local)
  // só linhas da oferta deste espaço (78: período de venda e contas antigas; prévia local inclui 2027)
  if (!(await availablePaidPlans(ctx.business.id)).has(input.planId)) return { ok: false, error: UNAVAILABLE };
  if (!BILLING.includes(input.billingType)) return { ok: false, error: "Escolha a forma de pagamento." };
  if (input.holderName.trim().length < 3) return { ok: false, error: "Informe o nome de quem vai pagar." };
  if (!isValidCpfCnpj(input.cpfCnpj)) return { ok: false, error: "CPF ou CNPJ inválido." };

  const admin = createAdminClient();
  const biz = ctx.business;

  const { data: sub } = await admin
    .from("subscriptions")
    .select("status, trial_ends_at, asaas_customer_id, asaas_subscription_id")
    .eq("business_id", biz.id)
    .maybeSingle();
  if (!sub) return { ok: false, error: "Esta conta não possui assinatura configurável." };
  if (sub.status === "active") return { ok: false, error: "Sua assinatura já está ativa." };
  if (sub.asaas_subscription_id) {
    return { ok: false, error: "Já existe um pagamento pendente. Abra a fatura ou cancele para trocar de plano." };
  }

  // 96: o plano começa na assinatura: a 1ª cobrança vence hoje, mesmo no teste ou no Grátis
  // (quando ela é paga, o webhook encerra o teste e o Grátis). O preço depende desse vencimento (cupom)
  const nextDueDate = todayISO();

  const q = await quoteFor(biz.id, input.planId, nextDueDate);
  if (!q) return { ok: false, error: "Não foi possível calcular o valor do plano." };
  if (exceeds(q)) return { ok: false, error: overLimit(input.planId, q.max_professionals!) };

  try {
    // 1) cliente no Asaas (reaproveita se já existir)
    const customerBody = {
      name: input.holderName.trim(),
      cpfCnpj: onlyDigits(input.cpfCnpj),
      email: ctx.email,
      mobilePhone: (biz.whatsapp ?? "").replace(/^55/, "") || undefined,
      externalReference: biz.id,
    };
    let customerId = sub.asaas_customer_id as string | null;
    if (customerId) {
      await asaas(`/customers/${customerId}`, { method: "PUT", body: customerBody });
    } else {
      const c = await asaas<AsaasCustomer>("/customers", { method: "POST", body: customerBody });
      customerId = c.id;
    }

    // 2) assinatura (valor do 1º vencimento; o webhook ajusta os seguintes pelo vencimento)
    const s = await asaas<AsaasSubscription>("/subscriptions", {
      method: "POST",
      body: {
        customer: customerId,
        billingType: input.billingType,
        value: Number(q.total),
        nextDueDate,
        cycle: cycleOfPlanId(input.planId) === "anual" ? "YEARLY" : "MONTHLY",
        description: description(input.planId, biz.name),
        externalReference: biz.id,
      },
    });

    // 3) primeira fatura gerada pela assinatura
    const payments = await asaas<{ data: AsaasPayment[] }>(`/subscriptions/${s.id}/payments`);
    const first = payments.data?.[0];

    await admin
      .from("subscriptions")
      .update({
        plan_id: input.planId,
        amount: q.total,
        extra_professionals: q.extra_professionals,
        billing_type: input.billingType,
        asaas_customer_id: customerId,
        asaas_subscription_id: s.id,
        pending_invoice_url: first?.invoiceUrl ?? null,
        pending_due_date: first?.dueDate ?? nextDueDate,
        scheduled_plan_id: null,
        scheduled_at: null,
        // cobrança do extra (29): a 1ª fatura já cobre os extras de agora
        billed_extra_professionals: q.extra_professionals,
        billing_sync_status: "ok",
        billing_sync_error: null,
      })
      .eq("business_id", biz.id);

    // 4) cupom de lançamento: registra o desconto (início = 1º vencimento). Quem já tinha mantém a data
    // final, e o histórico ganha "reaproveitado" (assim desistir desta fatura não anula o desconto já usado)
    if (q.discounted) await claimDiscount(biz.id, q.plan, nextDueDate, ctx.userId);

    // indicação (56): o indicado assinou (situação "assinou" no card de quem indicou)
    await admin.rpc("referral_mark_subscribed", { bid: biz.id });

    // 5) próximas cobranças pelo vencimento (ex.: o desconto acaba antes da 2ª cobrança).
    // Falha aqui não desfaz a assinatura: fica "pendente" para o webhook ou o /genix.
    if (q.discounted) {
      await applySubscriptionValues(biz.id, { reason: "assinatura", actor: ctx.userId }).catch(async (e) => {
        console.error("Ajuste do valor depois de assinar falhou", biz.id, e);
        await admin
          .from("subscriptions")
          .update({ billing_sync_status: "pendente", billing_sync_error: "Ajustar o valor das próximas cobranças (cupom)." })
          .eq("business_id", biz.id);
      });
    }

    revalidatePath("/admin/assinatura");
    return { ok: true, invoiceUrl: first?.invoiceUrl };
  } catch (e) {
    return { ok: false, error: friendly(e) };
  }
}

// ---------------------------------------------------------------------
// PARTE 2 — Cancelar
// Pendente (nunca pagou): desfaz e volta ao estado anterior.
// Ativa: cancela a renovação; o acesso continua até o fim do período pago.
// ---------------------------------------------------------------------
export async function cancelSubscription(): Promise<Result> {
  const ctx = await getEditorContext();
  if (ctx.role !== "owner") return { ok: false, error: ONLY_OWNER };

  const admin = createAdminClient();
  const { data: sub } = await admin
    .from("subscriptions")
    .select("status, asaas_subscription_id, upgrade_payment_id, current_period_end")
    .eq("business_id", ctx.business.id)
    .maybeSingle();
  if (!sub?.asaas_subscription_id) return { ok: false, error: "Não há assinatura para cancelar." };

  try {
    await asaas(`/subscriptions/${sub.asaas_subscription_id}`, { method: "DELETE" });
    if (sub.upgrade_payment_id) await asaas(`/payments/${sub.upgrade_payment_id}`, { method: "DELETE" }).catch(() => null);
  } catch (e) {
    // 404 = já removida no Asaas; segue para limpar aqui
    if (!(e instanceof AsaasError && e.status === 404)) return { ok: false, error: friendly(e) };
  }

  const wasPaid = sub.status === "active" || sub.status === "past_due";
  // nunca pagou: o cupom não foi usado (pode assinar de novo com data nova)
  if (!wasPaid) await voidDiscount(ctx.business.id, ctx.userId);
  const clearChanges = {
    scheduled_plan_id: null, scheduled_at: null,
    upgrade_plan_id: null, upgrade_payment_id: null, upgrade_amount: null, upgrade_invoice_url: null,
    billing_sync_status: "ok", billing_sync_error: null,
  };
  await admin
    .from("subscriptions")
    .update(
      wasPaid
        ? { status: "canceled", canceled_at: new Date().toISOString(), asaas_subscription_id: null, pending_invoice_url: null, pending_due_date: null, ...clearChanges }
        : { plan_id: null, amount: null, billing_type: null, asaas_subscription_id: null, pending_invoice_url: null, pending_due_date: null, ...clearChanges }
    )
    .eq("business_id", ctx.business.id);
  // 107: cancelou com a mensalidade vencida: o que restava do Grátis antigo não volta a valer (só consulta)
  if (wasPaid && sub.current_period_end && new Date(sub.current_period_end) < new Date()) {
    await admin.rpc("end_free_period", { bid: ctx.business.id });
  }

  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------
// PARTE 3 — Trocar entre Básico, Profissional e Equipe (mesmo ciclo)
// Upgrade mensal: vale na hora; o novo valor entra na próxima cobrança.
// Upgrade anual: cobrança avulsa proporcional; vira o plano novo quando pagar (webhook).
// Downgrade: vale no próximo ciclo (o valor da renovação já muda no Asaas).
// ---------------------------------------------------------------------
export async function changePlan(target: PaidPlanId): Promise<Result> {
  const ctx = await getEditorContext();
  if (ctx.role !== "owner") return { ok: false, error: ONLY_OWNER };
  if ((await getPlanContext(ctx.business.id)).grant) return { ok: false, error: GRANTED };
  if (!isPaidPlanId(target)) return { ok: false, error: "Plano inválido." };
  if (!(await availablePaidPlans(ctx.business.id)).has(target)) return { ok: false, error: UNAVAILABLE };

  const admin = createAdminClient();
  const biz = ctx.business;
  const { data: sub } = await admin
    .from("subscriptions")
    .select("status, plan_id, amount, billing_type, current_period_end, asaas_customer_id, asaas_subscription_id, upgrade_payment_id, billing_auto")
    .eq("business_id", biz.id)
    .maybeSingle();
  // cobrança manual (billing_auto = false): a troca é feita pela Genix
  if (sub?.billing_auto === false) return { ok: false, error: MANUAL_BILLING };
  const overdue = !!sub?.current_period_end && new Date(sub.current_period_end) < new Date(); // 107
  if (!sub?.asaas_subscription_id || sub.status !== "active" || overdue) {
    return { ok: false, error: "A troca de plano é feita com a assinatura ativa e em dia." };
  }
  if (sub.upgrade_payment_id) return { ok: false, error: "Já existe uma troca de plano aguardando pagamento." };
  if (cycleOfPlanId(sub.plan_id) !== cycleOfPlanId(target)) {
    return { ok: false, error: "Para passar do mensal ao anual, use a oferta do anual perto do vencimento. Do anual para o mensal, cancele e assine de novo." };
  }

  const from = kindOfPlanId(sub.plan_id);
  const to = kindOfPlanId(target);
  if (from === to) return { ok: false, error: "Você já está neste plano." };

  // próxima cobrança: o desconto do plano novo vale até a mesma data final (cupom, 53)
  const nextDue = sub.current_period_end ? dateSP(sub.current_period_end) : todayISO();
  const q = await quoteFor(biz.id, target, nextDue);
  if (!q) return { ok: false, error: "Não foi possível calcular o valor do plano." };
  if (exceeds(q)) return { ok: false, error: overLimit(target, q.max_professionals!) };

  // valor da assinatura e de cada cobrança em aberto, pelo vencimento
  const updateRenewal = () =>
    applySubscriptionValues(biz.id, { reason: "troca_plano", plan: target, description: description(target, biz.name), actor: ctx.userId });

  try {
    // passar para Profissional/Equipe com o cupom no prazo registra o desconto (quem já tem mantém a data)
    await claimIfNew(biz.id, q, nextDue, ctx.userId);

    // ---------- Downgrade (para um plano menor), no próximo ciclo ----------
    if (paidRank(to) < paidRank(from)) {
      await updateRenewal();
      await admin
        .from("subscriptions")
        .update({ scheduled_plan_id: target, scheduled_at: new Date().toISOString() })
        .eq("business_id", biz.id);
      await logPlanChangeDiscount(biz.id, target, sub.amount, q.total, ctx.userId);
      refresh();
      return { ok: true, message: `Troca agendada: o plano ${kindLabel(target)} começa na próxima renovação.` };
    }

    // ---------- Upgrade (para um plano maior) ----------
    // diferença proporcional aos dias que faltam (só no anual; no máximo 365 dias = diferença cheia)
    const daysLeft = daysLeftOf(sub.current_period_end);
    const diff = Math.round(Math.max(0, Number(q.total) - Number(sub.amount ?? 0)) * (daysLeft / 365) * 100) / 100;

    if (cycleOfPlanId(target) === "mensal" || diff < MIN_CHARGE) {
      await updateRenewal();
      await admin
        .from("subscriptions")
        .update({ plan_id: target, amount: q.total, extra_professionals: q.extra_professionals, scheduled_plan_id: null, scheduled_at: null })
        .eq("business_id", biz.id);
      await logPlanChangeDiscount(biz.id, target, sub.amount, q.total, ctx.userId);
      refresh();
      return { ok: true, message: `Pronto! Você já está no plano ${kindLabel(target)}. O novo valor vale a partir da próxima cobrança.` };
    }

    const payment = await asaas<AsaasPayment>("/payments", {
      method: "POST",
      body: {
        customer: sub.asaas_customer_id,
        billingType: sub.billing_type === "CREDIT_CARD" ? "CREDIT_CARD" : "PIX",
        value: diff,
        dueDate: todayISO(),
        description: `Genix Agenda: mudança para o plano ${kindLabel(target)} (proporcional a ${daysLeft} dias) - ${biz.name}`,
        externalReference: `upgrade:${biz.id}`,
      },
    });
    await admin
      .from("subscriptions")
      .update({
        upgrade_plan_id: target,
        upgrade_payment_id: payment.id,
        upgrade_amount: q.total,
        upgrade_invoice_url: payment.invoiceUrl,
        scheduled_plan_id: null,
        scheduled_at: null,
      })
      .eq("business_id", biz.id);
    await logPlanChangeDiscount(biz.id, target, sub.amount, q.total, ctx.userId);
    refresh();
    return { ok: true, invoiceUrl: payment.invoiceUrl };
  } catch (e) {
    return { ok: false, error: friendly(e) };
  }
}

// ---------------------------------------------------------------------
// PARTE 4 — Desistir de uma troca (agendada ou aguardando pagamento)
// ---------------------------------------------------------------------
export async function cancelPlanChange(): Promise<Result> {
  const ctx = await getEditorContext();
  if (ctx.role !== "owner") return { ok: false, error: ONLY_OWNER };

  const admin = createAdminClient();
  const biz = ctx.business;
  const { data: sub } = await admin
    .from("subscriptions")
    .select("plan_id, amount, asaas_subscription_id, scheduled_plan_id, upgrade_payment_id")
    .eq("business_id", biz.id)
    .maybeSingle();
  if (!sub) return { ok: false, error: "Não há troca de plano para desfazer." };

  try {
    if (sub.upgrade_payment_id) {
      await asaas(`/payments/${sub.upgrade_payment_id}`, { method: "DELETE" }).catch((e) => {
        if (!(e instanceof AsaasError && e.status === 404)) throw e;
      });
    }
    // downgrade agendado: a renovação volta ao plano atual (pelo vencimento, com o cupom se houver)
    if (sub.scheduled_plan_id && sub.asaas_subscription_id && sub.plan_id) {
      await applySubscriptionValues(biz.id, {
        reason: "troca_plano",
        plan: sub.plan_id,
        description: description(sub.plan_id, biz.name),
        actor: ctx.userId,
      });
    }
  } catch (e) {
    return { ok: false, error: friendly(e) };
  }

  await admin
    .from("subscriptions")
    .update({
      scheduled_plan_id: null, scheduled_at: null,
      upgrade_plan_id: null, upgrade_payment_id: null, upgrade_amount: null, upgrade_invoice_url: null,
    })
    .eq("business_id", biz.id);
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------
// Teste do Equipe pelo botão (79): 1 vez por espaço, só a matriz.
// A regra (conta sem teste, nunca assinou, sem cortesia) mora no banco: start_trial.
// ---------------------------------------------------------------------
export async function startTrial(): Promise<
  { ok: true; trialEndsAt: string | null; plan: "profissional" | "equipe" } | { ok: false; error: string }
> {
  const ctx = await getEditorContext();
  if (ctx.role !== "owner") return { ok: false, error: "Somente o dono do espaço pode liberar o teste." };

  const { data, error } = await createClient().rpc("start_trial", { p_business: ctx.business.id });
  if (error) {
    if (error.message.includes("TESTE_INDISPONIVEL"))
      return { ok: false, error: "O teste grátis não está disponível: ele já foi usado neste espaço ou faltam menos de 3 dias para o fim do Grátis." };
    if (error.message.includes("SEM_PERMISSAO"))
      return { ok: false, error: "Somente o dono do espaço pode liberar o teste." };
    return { ok: false, error: "Não foi possível liberar o teste agora. Tente de novo em instantes." };
  }
  refresh();
  const r = data as { trial_ends_at?: string; plan?: string } | null;
  // 97: antecipar o Profissional devolve plan = "profissional" (o Equipe vem depois, sozinho)
  return { ok: true, trialEndsAt: r?.trial_ends_at ?? null, plan: r?.plan === "profissional" ? "profissional" : "equipe" };
}
