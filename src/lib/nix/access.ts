// Quem vê a Nix e em que nível. Só servidor (lê variáveis de ambiente).
// A mesma regra está no banco (nix_level + agent_access, migration 95): a rota sempre confere lá
// pelo nix_usage_check, que também guarda o teto do mês e o limite do dia.
// Níveis (14/12/2026):
//   • Consultora: dúvidas + consultas, sem executar nada → plano Profissional;
//   • Assistente: + ações com confirmação e voz → plano Equipe;
//   • teste do Profissional (97): Consultora; teste do Equipe (7 dias desde a 96): Assistente nos primeiros NIX_TRIAL_FULL_DAYS dias; depois, Consultora.
import type { AdminContext } from "@/lib/admin";
import { NIX_TRIAL_FULL_DAYS } from "@/content/planos";
import { hasTeamFeatures, type PlanContext } from "@/lib/plan";

export type NixLevel = "consultora" | "assistente";

export type NixAccess =
  /** sem botão: Nix desligada, sem chave, papel sem acesso ou demonstração */
  | { kind: "oculto" }
  /** botão com cadeado: “A Nix está disponível a partir do plano Profissional” (não chama a API) */
  | { kind: "bloqueado" }
  /** teste do Equipe: Assistente até assistenteAte; depois Consultora com poucos usos por dia (95); 97: teste do Profissional = Consultora (assistenteAte null) */
  | { kind: "teste"; level: NixLevel; trialEndsAt: string; assistenteAte: string | null }
  /** plano pago ou cortesia: Consultora (Profissional) ou Assistente (Equipe, antigo Completo) */
  | { kind: "pago"; level: NixLevel };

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

  // Mesma ordem do nix_level (95). NÃO basta plan.kind: conta sem assinatura também cai em “equipe”.
  // 1) cortesia: Equipe = Assistente; Profissional = Consultora
  if (plan.grant) return { kind: "pago", level: plan.grant.kind === "equipe" ? "assistente" : "consultora" };
  // 2) conta sem assinatura = bloqueada (a cortesia já saiu acima; contas de teste recebem cortesia)
  if (plan.internal) return { kind: "bloqueado" };
  // 3) teste valendo: Assistente nos primeiros dias, depois Consultora (os usos do dia o banco controla)
  if (plan.status === "trialing" && plan.trialDaysLeft !== null && plan.trialDaysLeft > 0 && plan.trialEndsAt) {
    // 97: teste do Profissional = Consultora até o Equipe entrar (os usos do teste o banco controla)
    if (plan.trialPlan === "profissional")
      return { kind: "teste", level: "consultora", trialEndsAt: plan.trialScheduledAt ?? plan.trialEndsAt, assistenteAte: null };
    const ends = new Date(plan.trialEndsAt).getTime();
    // teste antigo sem data de início: 15 dias antes do fim (como no banco)
    const start = plan.trialStartedAt ? new Date(plan.trialStartedAt).getTime() : ends - 15 * 86_400_000;
    const full = new Date(start + NIX_TRIAL_FULL_DAYS * 86_400_000);
    return {
      kind: "teste",
      level: Date.now() < full.getTime() ? "assistente" : "consultora",
      trialEndsAt: plan.trialEndsAt,
      assistenteAte: full.toISOString(),
    };
  }
  // 4) assinatura paga ou em atraso, enquanto o sistema ainda trata o espaço no plano
  if (plan.status === "active" || plan.status === "past_due") {
    if (hasTeamFeatures(plan)) return { kind: "pago", level: "assistente" };
    if (plan.kind === "profissional") return { kind: "pago", level: "consultora" };
  }
  return { kind: "bloqueado" };
}

/** Nível em uso (null = sem Nix ou cadeado) */
export const nixLevelOf = (a: NixAccess): NixLevel | null => (a.kind === "pago" || a.kind === "teste" ? a.level : null);

/**
 * Fase 3 (ações com confirmação) ligada para este espaço? Só no nível Assistente e só a matriz (a recepção
 * segue com dúvidas e consultas), com as consultas (Fase 2) ligadas e NIX_ACTIONS_ENABLED=1 (chave de volta).
 * NIX_ACTIONS_BUSINESSES (opcional): lista de endereços curtos (slug) separada por vírgula para restringir a
 * um piloto; vazia = todos os espaços no nível Assistente.
 */
export function nixActionsEnabled(business: { slug?: string | null }, role: string, access: NixAccess) {
  if (role !== "owner" || !nixToolsEnabled() || nixLevelOf(access) !== "assistente") return false;
  if (process.env.NIX_ACTIONS_ENABLED?.trim() !== "1") return false;
  const list = (process.env.NIX_ACTIONS_BUSINESSES ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (list.length === 0) return true;
  const slug = business.slug?.trim().toLowerCase();
  return !!slug && list.includes(slug);
}

/**
 * 4b: comando de voz ligado para este espaço? Só no nível Assistente (matriz e recepção: a voz é só um jeito
 * de perguntar; ações continuam só da matriz), com NIX_VOICE_ENABLED=1 (chave de volta) e a GEMINI_API_KEY
 * (transcrição) no servidor.
 */
export const nixVoiceConfigured = () =>
  process.env.NIX_VOICE_ENABLED?.trim() === "1" && !!process.env.GEMINI_API_KEY?.trim();

export function nixVoiceEnabled(access: NixAccess) {
  return nixVoiceConfigured() && nixLevelOf(access) === "assistente";
}
