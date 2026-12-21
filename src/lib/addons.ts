// Adicionais contratáveis (103): Nix atendente. SOMENTE NO SERVIDOR.
// A regra de quando a Nix atende fica no banco (nix_atendente_state); aqui só a leitura para o
// painel e a chave de lançamento (NIX_ATENDENTE_ENABLED) que esconde a contratação enquanto a
// Nix ainda não está na vitrine (etapa 3).
// Nunca importe este arquivo num componente "use client".
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { allows, type PlanContext } from "@/lib/plan";

export const NIX_ATENDENTE = "nix_atendente";
/** externalReference da assinatura do adicional no Asaas: addon:nix_atendente:<business_id> */
export const ADDON_REF = "addon:";
/** externalReference da recarga avulsa: addon_credit:<id da recarga> */
export const ADDON_CREDIT_REF = "addon_credit:";

/** contratação liberada? (Vercel: NIX_ATENDENTE_ENABLED=1, só depois da Nix estar na vitrine) */
export const nixAtendenteSales = () => process.env.NIX_ATENDENTE_ENABLED === "1";

/** pode contratar: plano PAGO do Básico em diante (Grátis e teste fora, decisão de 18/12); espelho do banco */
export const canContractAddon = (plan: PlanContext) =>
  allows(plan, "basico") &&
  (!!plan.grant || ((plan.status === "active" || plan.status === "past_due") && plan.billing === "completo"));

export type AddonStatus = "aguardando_pagamento" | "ativo" | "inadimplente" | "cancelado" | "encerrado" | "cortesia";
export type NixAtendenteState = "ativo" | "dormente" | "desligado";

export type NixAtendenteView = {
  /** null = nunca contratou */
  status: AddonStatus | null;
  enabled: boolean;
  state: NixAtendenteState;
  cycleEndsAt: string | null;
  cancelAt: string | null;
  /** recarga aguardando pagamento (cartão ou Pix), para reabrir a fatura */
  pendingCredit: boolean;
};

export type AddonPrice = { monthly: number; topup: number };

/** preço público (addon_offer) */
export async function addonPrice(code = NIX_ATENDENTE): Promise<AddonPrice | null> {
  const { data } = await createClient().rpc("addon_offer");
  const row = ((data ?? []) as { code: string; monthly_price: number; topup_price: number }[]).find((r) => r.code === code);
  return row ? { monthly: Number(row.monthly_price), topup: Number(row.topup_price) } : null;
}

/** situação da Nix atendente do espaço da matriz logada (my_nix_atendente + recargas abertas) */
export async function getNixAtendente(businessId: string): Promise<NixAtendenteView> {
  const supabase = createClient();
  const [{ data }, { count }] = await Promise.all([
    supabase.rpc("my_nix_atendente"),
    supabase
      .from("addon_credits")
      .select("id", { count: "exact", head: true })
      .eq("business_id", businessId)
      .eq("addon", NIX_ATENDENTE)
      .eq("status", "aguardando_pagamento"),
  ]);
  const j = (data ?? {}) as Record<string, unknown>;
  return {
    status: (j.status as AddonStatus | null) ?? null,
    enabled: j.enabled === true,
    state: (j.state as NixAtendenteState | undefined) ?? "desligado",
    cycleEndsAt: (j.cycle_ends_at as string | null) ?? null,
    cancelAt: (j.cancel_at as string | null) ?? null,
    pendingCredit: (count ?? 0) > 0,
  };
}

/** linha do adicional (service role: o webhook e as actions) */
export async function addonRow(businessId: string, code = NIX_ATENDENTE) {
  const { data } = await createAdminClient()
    .from("business_addons")
    .select("business_id, addon, status, asaas_subscription_id, cycle_ends_at, cancel_at")
    .eq("business_id", businessId)
    .eq("addon", code)
    .maybeSingle();
  return data as {
    business_id: string;
    addon: string;
    status: AddonStatus;
    asaas_subscription_id: string | null;
    cycle_ends_at: string | null;
    cancel_at: string | null;
  } | null;
}

/** valores internos do adicional (preço e recarga; o teto de custo fica só no banco) */
export async function addonCatalog(code = NIX_ATENDENTE) {
  const { data } = await createAdminClient()
    .from("addons")
    .select("code, name, monthly_price, topup_price, topup_cost_brl, active")
    .eq("code", code)
    .maybeSingle();
  return data as { code: string; name: string; monthly_price: number; topup_price: number; topup_cost_brl: number; active: boolean } | null;
}
