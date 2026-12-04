// Ids dos planos pagos (tabela plans, migrations 28a, 52 e 78). Usado no servidor e no navegador.
// Convenção dos ids: <tipo>[_<versão>]_<ciclo>, ex.: "basico_mensal" (2026),
// "profissional_2027l_anual" (lançamento 2027), "equipe_2027_mensal" (cheio 2027).
// O que pode ser assinado agora vem do banco (plan_offer, 78), não desta lista.
// Planos antigos 'mensal'/'anual' (Completo) contam como Equipe, com o valor contratado.

export type PaidKind = "basico" | "profissional" | "equipe";
export type Cycle = "mensal" | "anual";

/** ordem dos planos pagos, do menor para o maior */
export const PAID_KINDS: readonly PaidKind[] = ["basico", "profissional", "equipe"];

/** id de plano pago (qualquer versão) */
export type PaidPlanId = string;

const PAID_ID = /^(basico|profissional|equipe)(_\d{4}l?)?_(mensal|anual)$/;

export const isPaidPlanId = (id: string): id is PaidPlanId => PAID_ID.test(id);
export const kindOfPlanId = (id: string | null | undefined): PaidKind =>
  id?.startsWith("basico") ? "basico" : id?.startsWith("profissional") ? "profissional" : "equipe";
export const cycleOfPlanId = (id: string | null | undefined): Cycle => (id?.endsWith("anual") ? "anual" : "mensal");
export const cycleOfBilling = (c: "MONTHLY" | "YEARLY"): Cycle => (c === "YEARLY" ? "anual" : "mensal");
/** contrato do antigo plano Completo (valor mantido) */
export const isLegacyPlanId = (id: string | null | undefined) => id === "mensal" || id === "anual";
/** posição do plano pago (para saber se a troca é upgrade ou downgrade) */
export const paidRank = (kind: PaidKind) => PAID_KINDS.indexOf(kind);
