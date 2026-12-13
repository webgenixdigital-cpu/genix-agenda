// Quem vê a Nix (assistente) e em que modo. Só servidor (lê variáveis de ambiente).
// A mesma regra está no banco (agent_access, migrations 60 e 82): a rota sempre confere lá
// pelo nix_usage_check, que também guarda o teto do mês e os usos do dia no teste.
import type { AdminContext } from "@/lib/admin";
import { hasTeamFeatures, type PlanContext } from "@/lib/plan";

export type NixAccess =
  /** sem botão: Nix desligada, sem chave, papel sem acesso ou demonstração */
  | { kind: "oculto" }
  /** botão com cadeado: “A Nix está disponível no plano Equipe” (não chama a API) */
  | { kind: "bloqueado" }
  /** teste de 15 dias do Equipe: liberada o teste todo, com usos por dia (82) */
  | { kind: "teste"; trialEndsAt: string }
  /** Equipe pago (assinatura, cortesia ou antigo Completo), com teto de custo mensal */
  | { kind: "pago" };

/**
 * Nix ligada no servidor? NIX_ENABLED=1 (ou o antigo AGENTE_ENABLED=1, durante a transição)
 * e a chave da Anthropic presente.
 */
export const nixEnabled = () => {
  // trim: valor colado na Vercel com espaço ou quebra de linha no fim não pode desligar a Nix
  const flag = process.env.NIX_ENABLED?.trim();
  const legacy = process.env.AGENTE_ENABLED?.trim();
  return (flag === "1" || (!flag && legacy === "1")) && !!process.env.ANTHROPIC_API_KEY?.trim();
};

/**
 * Fase 2 (consultas aos dados do espaço) ligada? NIX_TOOLS_ENABLED=1. Sem ela, a Nix só tira dúvidas
 * (como na Fase 1). Desligar = tirar a variável na Vercel + redeploy, sem mexer no código.
 */
export const nixToolsEnabled = () => process.env.NIX_TOOLS_ENABLED?.trim() === "1";

export function nixAccess(ctx: Pick<AdminContext, "role" | "business">, plan: PlanContext): NixAccess {
  if (!nixEnabled()) return { kind: "oculto" };
  if (ctx.role !== "owner" && ctx.role !== "reception") return { kind: "oculto" };
  if (ctx.business.is_demo) return { kind: "oculto" };

  // Mesma ordem do agent_access (82). NÃO basta plan.kind === "equipe": conta sem assinatura também cai lá.
  // 1) cortesia: Equipe libera; cortesia de outro plano não
  if (plan.grant) return plan.grant.kind === "equipe" ? { kind: "pago" } : { kind: "bloqueado" };
  // 2) conta sem assinatura = bloqueada (a cortesia já saiu acima; contas de teste recebem cortesia Equipe)
  if (plan.internal) return { kind: "bloqueado" };
  // 3) teste valendo: liberada o teste todo (os usos por dia o banco controla)
  if (plan.status === "trialing" && plan.trialDaysLeft !== null && plan.trialDaysLeft > 0 && plan.trialEndsAt) {
    return { kind: "teste", trialEndsAt: plan.trialEndsAt };
  }
  // 4) assinatura Equipe (ou antigo Completo) paga ou em atraso, enquanto o sistema ainda trata como Equipe
  if ((plan.status === "active" || plan.status === "past_due") && hasTeamFeatures(plan)) return { kind: "pago" };
  return { kind: "bloqueado" };
}

/**
 * Fase 3 (ações com confirmação) ligada para este espaço? NIX_ACTIONS_ENABLED=1 (chave de volta) e o
 * endereço curto (slug) do espaço na lista NIX_ACTIONS_BUSINESSES (piloto), separada por vírgula.
 * Só a matriz age (a recepção segue só com dúvidas e consultas). Sem consultas (Fase 2), sem ações.
 */
export function nixActionsEnabled(business: { slug?: string | null }, role: string) {
  if (role !== "owner" || !nixToolsEnabled()) return false;
  if (process.env.NIX_ACTIONS_ENABLED?.trim() !== "1") return false;
  const slug = business.slug?.trim().toLowerCase();
  if (!slug) return false;
  const list = (process.env.NIX_ACTIONS_BUSINESSES ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(slug);
}
