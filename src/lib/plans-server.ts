// Planos no SERVIDOR: leitura para as páginas e conferência de plano disponível.
// Nunca importe este arquivo num componente "use client" (usa a chave de serviço no modo de prévia).
//
// O que pode ser assinado vem de plan_offer (migration 78): 1 linha por tipo e ciclo, pelo período
// de venda e pela data de criação do espaço (contas antigas veem a oferta 2026 até 31/12/2026).
//
// Modo de prévia (só local): PLANS_PREVIEW=1 no .env.local + `npm run dev`.
// A oferta passa a mostrar as linhas 2027 mesmo inativas (antes da 78b), para testar a cobrança no
// sandbox do Asaas. Em produção nunca liga: NODE_ENV é conferido aqui, no servidor (`next build`/
// `next start` e a Vercel rodam com NODE_ENV=production).
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { createPublicClient } from "@/lib/supabase/public";
import { createClient } from "@/lib/supabase/server";
import {
  normalizeOffer, normalizeOfferPlans, normalizePlans, offerToPublic, PLAN_COLUMNS,
  type LaunchOffer, type OfferPlan, type Plan,
} from "@/lib/plans-public";

export function plansPreview() {
  return process.env.PLANS_PREVIEW === "1" && process.env.NODE_ENV !== "production";
}

/**
 * Oferta: o que o espaço pode assinar agora (businessId null = visitante das páginas públicas).
 * Na prévia local, inclui as linhas 2027 inativas (chave de serviço; só leitura da oferta).
 */
export const getPlanOffer = cache(async (businessId: string | null): Promise<OfferPlan[]> => {
  const args = { p_bid: businessId, p_preview: plansPreview() };
  const client = plansPreview() ? createAdminClient() : businessId ? createClient() : createPublicClient();
  const { data, error } = await client.rpc("plan_offer", args);
  if (error) {
    console.error("plan_offer falhou", error.message);
    return [];
  }
  return normalizeOfferPlans(data);
});

/** Linha "gratis" (cartões do Grátis na tabela) */
const getFreePlan = cache(async (): Promise<Plan[]> => {
  const { data } = await createPublicClient().from("plans").select(PLAN_COLUMNS).eq("id", "gratis").eq("active", true);
  return normalizePlans(data);
});

/** Cupom de lançamento da 53 no prazo (só vale para as linhas da oferta 2026) */
const getCouponOffer = cache(async (): Promise<LaunchOffer | null> => {
  const { data, error } = await createPublicClient().rpc("launch_offer");
  if (error) return null;
  return normalizeOffer(data);
});

/**
 * Tabela de preços de um espaço ou do visitante: planos (com o cheio no base_price quando há
 * lançamento travado) + a oferta para riscar o preço (lançamento 2027, ou o cupom da 53).
 */
export async function getPricing(businessId: string | null = null): Promise<{ plans: Plan[]; offer: LaunchOffer | null }> {
  const [rows, free, coupon] = await Promise.all([getPlanOffer(businessId), getFreePlan(), getCouponOffer()]);
  const { plans, offer } = offerToPublic(rows);
  // oferta 2026 (linhas sem preço riscado): o cupom da 53, só para os ids que ele cobre
  const couponOk = !!coupon && rows.some((r) => coupon.prices[r.id] != null);
  return { plans: [...free, ...plans], offer: offer ?? (couponOk ? coupon : null) };
}

/** Planos da tabela de preços ("/" e /para/[nicho]): visitante */
export async function getPublicPlans(): Promise<Plan[]> {
  return (await getPricing(null)).plans;
}

/** Oferta de preço para as páginas públicas (lançamento 2027 ou cupom da 53) */
export async function getLaunchOffer(): Promise<LaunchOffer | null> {
  return (await getPricing(null)).offer;
}

/** Planos pagos que este espaço pode assinar agora (ids da oferta) */
export async function availablePaidPlans(businessId: string): Promise<Set<string>> {
  return new Set((await getPlanOffer(businessId)).map((p) => p.id));
}
