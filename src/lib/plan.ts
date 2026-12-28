// Plano atual do estabelecimento (só no servidor)
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { planAllows, type PlanKind } from "@/lib/plan-features";
import { FREE_LINK_GRACE_DAYS, type TrialStep } from "@/content/planos";

export { planAllows, PLAN_NAMES, type PlanKind } from "@/lib/plan-features";

export type PlanContext = {
  /** ACESSO (access_tier): "completo" = recursos do Básico em diante. Grátis no prazo = "completo" (81) */
  tier: "completo" | "gratis";
  /** COBRANÇA (billing_tier, 81): pago/teste/cortesia × Grátis. Use para faixas e textos do Grátis */
  billing: "completo" | "gratis";
  /** qual plano (plan_kind): nome, selo, teto. Para travas use allows(plan, ...) */
  kind: PlanKind;
  /** nível de acesso (81): Grátis dentro do prazo = Básico; senão = kind */
  accessKind: PlanKind;
  status: "trialing" | "active" | "past_due" | "canceled" | "expired" | null;
  planId: string | null;
  trialEndsAt: string | null;
  /** quando o teste começou (subscriptions.trial_started_at, 79a); null em testes antigos */
  trialStartedAt: string | null;
  /** 96: quando o teste do Equipe agendado começa (só contas da 96/97); null = sem teste agendado */
  trialScheduledAt: string | null;
  /** 97: quando o teste do Profissional agendado começa (só contas da 97); null = sem etapa agendada */
  proScheduledAt: string | null;
  /** 97: plano do teste em andamento (subscriptions.trial_plan; null = Equipe, testes antigos) */
  trialPlan: "profissional" | "equipe";
  currentPeriodEnd: string | null;
  /** 107: mensalidade vencida e não paga (payment_overdue no banco): espaço bloqueado até pagar */
  paymentOverdue: boolean;
  /** dias restantes do teste (só enquanto o teste está valendo) */
  trialDaysLeft: number | null;
  /** conta sem cobrança: sem assinatura (seed / demonstração) ou com cortesia */
  internal: boolean;
  /** cortesia concedida pela Genix (plan_grants, migration 38); expiresAt null = vitalícia */
  grant: { kind: "profissional" | "equipe"; expiresAt: string | null } | null;
  /** fim do Grátis (subscriptions.free_ends_at; 7 dias desde a 106; contas antigas: a data gravada); null = sem data */
  freeEndsAt: string | null;
  /** dias restantes do Grátis (só no Grátis, enquanto vale) */
  freeDaysLeft: number | null;
  /** Grátis vencido: painel só consulta */
  freeOver: boolean;
  /** Grátis vencido: link no ar em modo consulta até esta data (fim + 7 dias, 81) */
  freeLinkUntil: string | null;
  /** teto de profissionais ativos (plan_max_professionals; null = sem teto, extras cobrados) */
  maxProfessionals: number | null;
  /** link público (/v/slug) no ar: a partir do Básico (public_link_allowed, 79); o Grátis vê a página neutra */
  linkOn: boolean;
  /** pode começar o teste do Equipe pelo botão (trial_available, 79): 1 vez, conta que nasceu sem teste */
  trialAvailable: boolean;
};

/** Recursos de equipe (acesso de profissional, comissões, salão-parceiro) */
export const hasTeamFeatures = (plan: Pick<PlanContext, "kind">) => plan.kind === "equipe";

/** Acesso de recepção: a partir do Profissional (78; antes só no Equipe) */
export const hasReceptionAccess = (plan: Pick<PlanContext, "kind">) => planAllows(plan.kind, "profissional");

const daysUntil = (iso: string | null | undefined) => {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  return ms > 0 ? Math.ceil(ms / 86_400_000) : null;
};

export const getPlanContext = cache(async (businessId: string): Promise<PlanContext> => {
  const supabase = createClient();

  const [{ data: tier }, { data: kind, error: kindError }, subRes, { data: g }, maxRes, linkRes, trialRes, billRes] = await Promise.all([
    supabase.rpc("access_tier", { bid: businessId }),
    supabase.rpc("plan_kind", { bid: businessId }),
    supabase
      .from("subscriptions")
      .select("status, plan_id, trial_ends_at, trial_started_at, current_period_end, free_ends_at, trial_scheduled_at, trial_plan, pro_scheduled_at, asaas_subscription_id")
      .eq("business_id", businessId)
      .maybeSingle(),
    // sem a tabela (migration 38 ainda não aplicada) vem erro → sem cortesia
    supabase.from("plan_grants").select("kind, expires_at").eq("business_id", businessId).maybeSingle(),
    supabase.rpc("plan_max_professionals", { bid: businessId }),
    // sem as funções (migration 79a ainda não aplicada): link no ar e sem botão do teste
    supabase.rpc("public_link_allowed", { bid: businessId }),
    supabase.rpc("trial_available", { bid: businessId }),
    // sem a função (migration 81 ainda não aplicada): cobrança = acesso
    supabase.rpc("billing_tier", { bid: businessId }),
  ]);

  // sem a coluna free_ends_at (migration 52a ainda não aplicada): lê sem ela
  let sub = subRes.data as {
    status: string; plan_id: string | null; trial_ends_at: string | null;
    current_period_end: string | null; free_ends_at?: string | null; trial_started_at?: string | null;
    trial_scheduled_at?: string | null; trial_plan?: string | null; pro_scheduled_at?: string | null;
    asaas_subscription_id?: string | null;
  } | null;
  if (subRes.error) {
    const { data } = await supabase
      .from("subscriptions")
      .select("status, plan_id, trial_ends_at, current_period_end")
      .eq("business_id", businessId)
      .maybeSingle();
    sub = data;
  }

  const grantActive = !!g && (g.kind === "profissional" || g.kind === "equipe") &&
    (!g.expires_at || new Date(g.expires_at).getTime() > Date.now());
  const grant: PlanContext["grant"] = grantActive
    ? { kind: g.kind as "profissional" | "equipe", expiresAt: g.expires_at ?? null }
    : null;

  const trialDaysLeft = sub?.status === "trialing" ? daysUntil(sub.trial_ends_at) : null;

  const t = tier === "gratis" ? "gratis" : "completo";
  // sem a função plan_kind (migration 28a ainda não aplicada): pago = Equipe
  const k: PlanKind = !kindError && (kind === "gratis" || kind === "basico" || kind === "profissional" || kind === "equipe")
    ? kind
    : t === "gratis" ? "gratis" : "equipe";

  const b: PlanContext["billing"] = billRes.error ? t : billRes.data === "gratis" ? "gratis" : "completo";
  const freeEndsAt = sub?.free_ends_at ?? null;
  // 107: vence às 23:59 (SP) do dia do vencimento; no dia seguinte, bloqueado
  const paymentOverdue = !grant && !!sub?.asaas_subscription_id && (sub.status === "active" || sub.status === "past_due") &&
    !!sub.current_period_end && new Date(sub.current_period_end).getTime() < Date.now();
  const freeOver = !paymentOverdue && b === "gratis" && !!freeEndsAt && new Date(freeEndsAt).getTime() <= Date.now();
  // 81: Grátis no prazo tem os acessos do Básico (antes da 81 o banco ainda devolve "gratis" no tier)
  const accessKind: PlanKind = k === "gratis" && b === "gratis" && !freeOver && t === "completo" ? "basico" : k;

  return {
    tier: t,
    billing: b,
    kind: k,
    accessKind,
    status: (sub?.status as PlanContext["status"]) ?? null,
    planId: sub?.plan_id ?? null,
    trialEndsAt: sub?.trial_ends_at ?? null,
    trialStartedAt: sub?.trial_started_at ?? null,
    trialScheduledAt: sub?.trial_scheduled_at ?? null,
    proScheduledAt: sub?.pro_scheduled_at ?? null,
    trialPlan: sub?.trial_plan === "profissional" ? "profissional" : "equipe",
    currentPeriodEnd: sub?.current_period_end ?? null,
    paymentOverdue,
    trialDaysLeft,
    internal: !sub || !!grant,
    grant,
    freeEndsAt,
    freeDaysLeft: b === "gratis" && !freeOver ? daysUntil(freeEndsAt) : null,
    freeOver,
    freeLinkUntil: freeOver && freeEndsAt
      ? new Date(new Date(freeEndsAt).getTime() + FREE_LINK_GRACE_DAYS * 86_400_000).toISOString()
      : null,
    // sem a função (erro): Equipe sem teto, os outros 1 (regra de antes da 78)
    maxProfessionals: maxRes.error
      ? k === "equipe" ? null : 1
      : maxRes.data == null ? null : Number(maxRes.data),
    linkOn: linkRes.error ? true : linkRes.data !== false,
    trialAvailable: !trialRes.error && trialRes.data === true,
  };
});

/** Atalho: o acesso do espaço chega ao mínimo? (Grátis no prazo = Básico, 81) */
export const allows = (plan: Pick<PlanContext, "accessKind">, min: Exclude<PlanKind, "gratis">) =>
  planAllows(plan.accessKind, min);

/** Próxima etapa do período grátis que o dono pode antecipar (96/97); left = dias da etapa atual que faltam */
export type NextTrialStage = TrialStep & { at: string; left: number };

export function nextTrialStage(
  plan: Pick<PlanContext, "status" | "trialPlan" | "trialScheduledAt" | "proScheduledAt">
): NextTrialStage | null {
  const future = (iso: string | null) => {
    if (!iso) return null;
    const ms = new Date(iso).getTime() - Date.now();
    return ms > 0 ? Math.ceil(ms / 86_400_000) : null;
  };
  if (plan.status === "expired") {
    // 97: Básico → Profissional (dia 8)
    const pro = future(plan.proScheduledAt);
    if (pro !== null && plan.proScheduledAt) return { from: "basico", next: "profissional", at: plan.proScheduledAt, left: pro };
    // 96: Básico → Equipe
    const team = future(plan.trialScheduledAt);
    if (team !== null && plan.trialScheduledAt) return { from: "basico", next: "equipe", at: plan.trialScheduledAt, left: team };
    return null;
  }
  if (plan.status === "trialing" && plan.trialPlan === "profissional") {
    // 97: Profissional → Equipe (dia 15)
    const team = future(plan.trialScheduledAt);
    if (team !== null && plan.trialScheduledAt) return { from: "profissional", next: "equipe", at: plan.trialScheduledAt, left: team };
  }
  return null;
}

/** Plano recomendado no fim do teste: 1 profissional ativo → Profissional; 2+ → Equipe */
export const recommendedKind = (activeProfessionals: number): "profissional" | "equipe" =>
  activeProfessionals <= 1 ? "profissional" : "equipe";
