// Renovação da assinatura (107) — SOMENTE NO SERVIDOR (usa a chave de serviço).
// Nunca importe este arquivo num componente "use client".
//
//   • "pago até" (current_period_end) = vencimento da cobrança em aberto mais antiga. O Asaas gera a
//     cobrança seguinte 40 dias antes, então o nextDueDate da assinatura já pode estar 1 mês à frente
//     da próxima cobrança que o cliente precisa pagar;
//   • no dia seguinte a essa data, sem pagamento, o banco bloqueia o espaço (payment_overdue);
//   • mensal → anual: cobrança avulsa do ano inteiro. Só quando ela é paga a assinatura vira anual
//     (webhook), então quem desiste continua no mensal, com a fatura e o preço de antes.
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { asaas, AsaasError, type AsaasPayment, type AsaasSubscription } from "@/lib/asaas";
import { addDaysISO, todayISO } from "@/lib/dates";
import { billingQuote, claimDiscount, logPlanChangeDiscount } from "@/lib/billing";
import { PLAN_NAMES, type PlanContext } from "@/lib/plan";
import { cycleOfPlanId, kindOfPlanId } from "@/lib/plan-ids";
import { getPlanOffer } from "@/lib/plans-server";
import { addMonthsISO } from "@/lib/referral";
import { costOf12Months, RENEWAL_WARN_DAYS, spDate, type AnnualOption, type RenewalNoticeData } from "@/lib/renewal-public";

const PAID_STATUS = ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"];
const OPEN_STATUS = ["PENDING", "OVERDUE"];
// estorno: vale como não paga, a não ser que uma cobrança posterior esteja paga (mesma regra do webhook)
const REVERSED_STATUS = ["REFUNDED", "REFUND_REQUESTED", "REFUND_IN_PROGRESS", "CHARGEBACK_REQUESTED", "CHARGEBACK_DISPUTE"];

const endOfDay = (ymd: string) => new Date(`${ymd}T23:59:59-03:00`);

type PaymentLike = Pick<AsaasPayment, "id" | "status" | "dueDate">;

/**
 * Data até onde a assinatura está paga: vencimento da cobrança não paga mais antiga; sem nenhuma,
 * o próximo vencimento da assinatura. paidId: cobrança que acabou de ser paga (aviso do Asaas).
 */
export function paidThrough(payments: PaymentLike[], nextDueDate: string | null, paidId?: string): string | null {
  const isPaid = (p: PaymentLike) => p.id === paidId || PAID_STATUS.includes(p.status);
  const lastPaid = payments.filter(isPaid).reduce((max, p) => (p.dueDate > max ? p.dueDate : max), "");
  const uncovered = payments
    .filter((p) => !isPaid(p) && (OPEN_STATUS.includes(p.status) || (REVERSED_STATUS.includes(p.status) && p.dueDate > lastPaid)))
    .map((p) => p.dueDate)
    .sort();
  return uncovered[0] ?? nextDueDate;
}

const listPayments = async (subscriptionId: string) =>
  (await asaas<{ data: AsaasPayment[] }>(`/subscriptions/${subscriptionId}/payments?limit=100`)).data ?? [];

const firstOpen = (payments: AsaasPayment[], paidId?: string) =>
  payments
    .filter((p) => p.id !== paidId && OPEN_STATUS.includes(p.status))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0] ?? null;

/** campos da assinatura depois de um pagamento: pago até + próxima fatura em aberto */
export async function paidPeriodFields(subscriptionId: string, nextDueDate: string | null, paidId?: string) {
  const payments = await listPayments(subscriptionId);
  const until = paidThrough(payments, nextDueDate, paidId);
  const open = firstOpen(payments, paidId);
  return {
    current_period_end: until ? endOfDay(until).toISOString() : null,
    pending_invoice_url: open?.invoiceUrl ?? null,
    pending_due_date: open?.dueDate ?? null,
  };
}

export type RenewalCheck = {
  /** mensalidade vencida e não paga */
  overdue: boolean;
  dueDate: string | null;
  value: number | null;
  invoiceUrl: string | null;
};

/**
 * Lê as cobranças reais no Asaas e acerta "pago até", fatura e situação. Cobre aviso (webhook) que
 * não chegou, nos dois sentidos: pago e não liberado, ou vencido e ainda "ativo".
 * null = nada a conferir (sem assinatura paga). Lança erro se o Asaas não responder.
 */
export async function syncPaidPeriod(businessId: string): Promise<RenewalCheck | null> {
  const admin = createAdminClient();
  const { data: sub } = await admin
    .from("subscriptions")
    .select("status, asaas_subscription_id, current_period_end, pending_invoice_url, pending_due_date")
    .eq("business_id", businessId)
    .maybeSingle();
  const id = sub?.asaas_subscription_id as string | null | undefined;
  if (!sub || !id || (sub.status !== "active" && sub.status !== "past_due")) return null;

  const [s, payments] = await Promise.all([asaas<AsaasSubscription>(`/subscriptions/${id}`), listPayments(id)]);
  const until = paidThrough(payments, s.nextDueDate ?? null);
  if (!until) return null;
  const open = firstOpen(payments);
  const end = endOfDay(until);
  const overdue = end.getTime() < Date.now();
  const status = overdue ? "past_due" : "active";

  const same =
    sub.status === status &&
    !!sub.current_period_end && new Date(sub.current_period_end).getTime() === end.getTime() &&
    (sub.pending_invoice_url ?? null) === (open?.invoiceUrl ?? null) &&
    (sub.pending_due_date ?? null) === (open?.dueDate ?? null);
  if (!same) {
    // .eq do id: se a assinatura mudou enquanto falávamos com o Asaas, não grava por cima
    const { error } = await admin
      .from("subscriptions")
      .update({
        status,
        current_period_end: end.toISOString(),
        pending_invoice_url: open?.invoiceUrl ?? null,
        pending_due_date: open?.dueDate ?? null,
      })
      .eq("business_id", businessId)
      .eq("asaas_subscription_id", id);
    if (error) throw new Error(error.message);
  }
  const due = open && open.dueDate === until ? open : null;
  return { overdue, dueDate: until, value: due?.value ?? null, invoiceUrl: due?.invoiceUrl ?? null };
}

// ---------------------------------------------------------------------
// PARTE 2 — Mensal → anual
// ---------------------------------------------------------------------
/** linha anual do mesmo plano na oferta de hoje, com o valor deste espaço */
async function annualQuote(businessId: string, planId: string, ref: string) {
  const row = (await getPlanOffer(businessId)).find((p) => p.kind === kindOfPlanId(planId) && p.billing_cycle === "YEARLY");
  if (!row) return null;
  const q = await billingQuote(businessId, { plan: row.id, ref });
  if (!q || (q.max_professionals != null && q.professionals > q.max_professionals)) return null;
  return q;
}

/** anual começa no vencimento da mensalidade; já vencida, começa hoje (não cobra os dias bloqueados) */
const annualStart = (periodEnd: string) => {
  const due = spDate(periodEnd);
  const today = todayISO();
  return due > today ? due : today;
};

export const ANNUAL_ERRORS = {
  UNAVAILABLE: "O plano anual não está disponível para esta assinatura agora.",
  BUSY: "Já existe uma troca de plano em andamento. Veja em Assinatura.",
} as const;

/** Gera a cobrança do ano inteiro. A assinatura só vira anual quando ela for paga. */
export async function createAnnualCharge(businessId: string, businessName: string, actor: string): Promise<{ invoiceUrl: string }> {
  const admin = createAdminClient();
  const { data: sub } = await admin
    .from("subscriptions")
    .select(
      "status, plan_id, amount, billing_type, billing_auto, current_period_end, asaas_customer_id, asaas_subscription_id, scheduled_plan_id, upgrade_plan_id, upgrade_payment_id, upgrade_invoice_url"
    )
    .eq("business_id", businessId)
    .maybeSingle();
  if (
    !sub?.asaas_subscription_id || !sub.asaas_customer_id || !sub.current_period_end || sub.billing_auto === false ||
    (sub.status !== "active" && sub.status !== "past_due") || cycleOfPlanId(sub.plan_id) !== "mensal"
  ) {
    throw new Error(ANNUAL_ERRORS.UNAVAILABLE);
  }
  // já pediu o anual: abre a mesma fatura
  if (sub.upgrade_payment_id && cycleOfPlanId(sub.upgrade_plan_id) === "anual" && sub.upgrade_invoice_url) {
    return { invoiceUrl: sub.upgrade_invoice_url };
  }
  if (sub.upgrade_payment_id || sub.scheduled_plan_id) throw new Error(ANNUAL_ERRORS.BUSY);

  const start = annualStart(sub.current_period_end);
  const q = await annualQuote(businessId, sub.plan_id, start);
  if (!q) throw new Error(ANNUAL_ERRORS.UNAVAILABLE);

  const payment = await asaas<AsaasPayment>("/payments", {
    method: "POST",
    body: {
      customer: sub.asaas_customer_id,
      billingType: sub.billing_type === "CREDIT_CARD" ? "CREDIT_CARD" : "PIX",
      value: q.total,
      dueDate: start,
      description: `Genix Agenda ${PLAN_NAMES[kindOfPlanId(q.plan)]} (anual) - ${businessName}`,
      externalReference: `upgrade:${businessId}`,
    },
  });
  // só grava se ninguém abriu outra troca no meio (dois toques seguidos)
  const { data: saved } = await admin
    .from("subscriptions")
    .update({
      upgrade_plan_id: q.plan,
      upgrade_payment_id: payment.id,
      upgrade_amount: q.total,
      upgrade_invoice_url: payment.invoiceUrl,
    })
    .eq("business_id", businessId)
    .is("upgrade_payment_id", null)
    .select("business_id");
  if (!saved?.length) {
    await asaas(`/payments/${payment.id}`, { method: "DELETE" }).catch(() => null);
    throw new Error(ANNUAL_ERRORS.BUSY);
  }
  if (q.discounted && !q.discount_ends_on) await claimDiscount(businessId, q.plan, start, actor);
  await logPlanChangeDiscount(businessId, q.plan, sub.amount, q.total, actor);
  return { invoiceUrl: payment.invoiceUrl };
}

/**
 * Anuidade paga (webhook): a assinatura passa a renovar 1 ano depois e as mensalidades em aberto saem.
 * Pode repetir sem efeito dobrado: tudo parte do vencimento da cobrança paga.
 */
export async function convertToAnnual(businessId: string, planId: string, paidDueDate: string) {
  const admin = createAdminClient();
  const { data: sub } = await admin
    .from("subscriptions")
    .select("asaas_subscription_id, businesses(name)")
    .eq("business_id", businessId)
    .maybeSingle();
  const id = sub?.asaas_subscription_id as string | null | undefined;
  if (!id) throw new Error("Assinatura não encontrada para passar ao anual.");
  const name = (sub?.businesses as unknown as { name?: string } | null)?.name ?? "";

  const nextDueDate = addMonthsISO(paidDueDate, 12);
  const renewal = await billingQuote(businessId, { plan: planId, ref: nextDueDate });
  if (!renewal) throw new Error("Não foi possível calcular o valor da renovação anual.");

  await asaas(`/subscriptions/${id}`, {
    method: "POST",
    body: {
      cycle: "YEARLY",
      value: renewal.total,
      nextDueDate,
      description: `Genix Agenda ${PLAN_NAMES[kindOfPlanId(planId)]} (anual) - ${name}`,
    },
  });

  const open = (await listPayments(id)).filter((p) => OPEN_STATUS.includes(p.status) && p.dueDate < nextDueDate);
  for (const p of open) {
    await asaas(`/payments/${p.id}`, { method: "DELETE" }).catch((e) => {
      if (!(e instanceof AsaasError && e.status === 404)) throw e;
    });
  }
  // crédito de indicação que estava numa mensalidade removida volta a "guardado"
  if (open.length) {
    const { data: credits } = await admin
      .from("referral_rewards")
      .select("id")
      .in("applied_payment_id", open.map((p) => p.id))
      .eq("applied_as", "reducao")
      .eq("status", "aplicado");
    for (const c of credits ?? []) await admin.rpc("referral_credit_release", { p_id: c.id });
  }

  const { error } = await admin
    .from("subscriptions")
    .update({
      plan_id: planId,
      amount: renewal.total,
      status: "active",
      current_period_end: endOfDay(nextDueDate).toISOString(),
      extra_professionals: renewal.extra_professionals,
      billed_extra_professionals: renewal.extra_professionals,
      pending_invoice_url: null,
      pending_due_date: null,
      canceled_at: null,
      upgrade_plan_id: null, upgrade_payment_id: null, upgrade_amount: null, upgrade_invoice_url: null,
    })
    .eq("business_id", businessId);
  if (error) throw new Error(error.message);
  await admin.rpc("end_free_period", { bid: businessId });
  return nextDueDate;
}

/** pagou a mensalidade com a anuidade ainda em aberto: escolheu o mensal, então a anuidade sai */
export async function dropUnpaidAnnual(businessId: string) {
  const admin = createAdminClient();
  const { data: sub } = await admin
    .from("subscriptions")
    .select("plan_id, upgrade_plan_id, upgrade_payment_id")
    .eq("business_id", businessId)
    .maybeSingle();
  if (!sub?.upgrade_payment_id || cycleOfPlanId(sub.plan_id) !== "mensal" || cycleOfPlanId(sub.upgrade_plan_id) !== "anual") return false;
  try {
    await asaas(`/payments/${sub.upgrade_payment_id}`, { method: "DELETE" });
  } catch (e) {
    // já paga ou fora do ar: fica como está (o aviso da anuidade paga resolve)
    if (!(e instanceof AsaasError && e.status === 404)) return false;
  }
  await admin
    .from("subscriptions")
    .update({ upgrade_plan_id: null, upgrade_payment_id: null, upgrade_amount: null, upgrade_invoice_url: null })
    .eq("business_id", businessId)
    .eq("upgrade_payment_id", sub.upgrade_payment_id);
  return true;
}

// ---------------------------------------------------------------------
// PARTE 3 — Dados da janela da Nix (layout do painel e Assinatura, só a matriz)
// null = fora do prazo do aviso (mais de 3 dias), sem cobrança ou assinatura cancelada
// ---------------------------------------------------------------------
export async function loadRenewal(
  businessId: string,
  plan: Pick<PlanContext, "internal" | "status" | "planId" | "currentPeriodEnd">
): Promise<RenewalNoticeData | null> {
  if (plan.internal || !plan.planId || !plan.currentPeriodEnd) return null;
  if (plan.status !== "active" && plan.status !== "past_due") return null;
  const dueDate = spDate(plan.currentPeriodEnd);
  if (dueDate > addDaysISO(todayISO(), RENEWAL_WARN_DAYS)) return null;

  // leitura com a sessão da matriz (RLS); os valores vêm da conta única do banco
  const { data: sub } = await createClient()
    .from("subscriptions")
    .select(
      "asaas_subscription_id, billing_type, billing_auto, scheduled_plan_id, pending_invoice_url, pending_due_date, upgrade_plan_id, upgrade_invoice_url"
    )
    .eq("business_id", businessId)
    .maybeSingle();
  if (!sub?.asaas_subscription_id) return null;

  const cycle = cycleOfPlanId(plan.planId);
  const canAnnual = cycle === "mensal" && sub.billing_auto !== false && !sub.scheduled_plan_id;
  const [q, y] = await Promise.all([
    billingQuote(businessId, { ref: dueDate }),
    canAnnual ? annualQuote(businessId, plan.planId, annualStart(plan.currentPeriodEnd)) : null,
  ]);

  // só oferece o anual quando ele sai mesmo mais barato que as próximas 12 mensalidades deste
  // espaço (quem tem preço de lançamento no mensal pode já pagar menos)
  let annual: AnnualOption | null = null;
  if (q && y) {
    const twelve = costOf12Months(q, dueDate);
    if (twelve > y.total) {
      annual = {
        total: y.total,
        twelveMonths: twelve,
        invoiceUrl: cycleOfPlanId(sub.upgrade_plan_id) === "anual" ? sub.upgrade_invoice_url ?? null : null,
      };
    }
  }

  return {
    planName: PLAN_NAMES[kindOfPlanId(plan.planId)],
    cycle,
    dueDate,
    value: q?.total ?? null,
    card: sub.billing_type === "CREDIT_CARD",
    invoiceUrl: sub.pending_due_date === dueDate ? sub.pending_invoice_url ?? null : null,
    annual,
  };
}
