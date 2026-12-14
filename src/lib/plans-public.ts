// Planos para as páginas públicas ("/" e /para/[nicho]): leitura, tipos e FAQ.
// Valores sempre da tabela plans (migrations 28a/28b/52); nada de preço fixo no código.
import { brl } from "@/lib/format";
import { BASIC_DAYS, FREE_DAYS, PLAN_PROMISE, PRO_DAYS, PRO_FROM_DAY, TEAM_FROM_DAY, TRIAL_DAYS, yearlyBonus } from "@/content/planos";

export type Plan = {
  id: string;
  name: string;
  billing_cycle: "MONTHLY" | "YEARLY";
  base_price: number;
  included_professionals: number;
  extra_professional_price: number;
  kind: "gratis" | "basico" | "profissional" | "equipe";
  online_daily_limit: number | null;
  /** preço cheio riscado (78); null = sem lançamento */
  list_price?: number | null;
  /** teto de profissionais da linha (null = sem teto, extras cobrados) */
  max_professionals?: number | null;
};

/** linha da oferta do espaço (plan_offer, 78): 1 por tipo e ciclo */
export type OfferPlan = {
  id: string;
  name: string;
  kind: "basico" | "profissional" | "equipe";
  billing_cycle: "MONTHLY" | "YEARLY";
  base_price: number;
  list_price: number | null;
  included_professionals: number;
  extra_professional_price: number;
  max_professionals: number | null;
  /** fim da venda desta linha (ISO); null = sem fim */
  sell_until: string | null;
  version: number | null;
  /** linha das contas antigas (oferta 2026) */
  legacy: boolean;
};

export function normalizeOfferPlans(raw: unknown): OfferPlan[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((r) => {
    const o = r as Record<string, unknown>;
    return {
      ...(o as unknown as OfferPlan),
      base_price: Number(o.base_price),
      list_price: o.list_price == null ? null : Number(o.list_price),
      included_professionals: Number(o.included_professionals),
      extra_professional_price: Number(o.extra_professional_price),
      max_professionals: o.max_professionals == null ? null : Number(o.max_professionals),
      sell_until: (o.sell_until as string | null) ?? null,
      legacy: !!o.legacy,
    };
  });
}

/** linha com preço de lançamento travado (78): cheio maior que o cobrado */
export const hasListPrice = (r: Pick<OfferPlan, "list_price" | "base_price">) => r.list_price != null && r.list_price > r.base_price;

/**
 * Oferta → tabela pública: com preço de lançamento travado (78), o cheio vira o base_price (riscado)
 * e o de lançamento entra como "oferta" (mesmo formato do cupom da 53, sem prazo em meses).
 * Sem linha de lançamento, offer = null (quem chama usa o cupom da 53, se houver).
 */
export function offerToPublic(rows: OfferPlan[]): { plans: Plan[]; offer: LaunchOffer | null } {
  const launch = rows.filter(hasListPrice);
  const plans: Plan[] = rows.map((r) => ({
    id: r.id,
    name: r.name,
    billing_cycle: r.billing_cycle,
    base_price: hasListPrice(r) ? r.list_price! : r.base_price,
    included_professionals: r.included_professionals,
    extra_professional_price: r.extra_professional_price,
    kind: r.kind,
    online_daily_limit: null,
    list_price: r.list_price,
    max_professionals: r.max_professionals,
  }));
  const ends = launch.map((r) => r.sell_until).filter((x): x is string => !!x).sort();
  const offer: LaunchOffer | null =
    launch.length && ends.length
      ? {
          code: "LANCAMENTO2027",
          label: "Preço de lançamento",
          ends_at: ends[0],
          duration_months: null,
          prices: Object.fromEntries(launch.map((r) => [r.id, r.base_price])),
        }
      : null;
  return { plans, offer };
}

/** colunas lidas da tabela plans */
export const PLAN_COLUMNS =
  "id, name, billing_cycle, base_price, included_professionals, extra_professional_price, kind, online_daily_limit";

export function normalizePlans(rows: Record<string, unknown>[] | null): Plan[] {
  return (rows ?? []).map((p) => ({
    ...(p as unknown as Plan),
    base_price: Number(p.base_price),
    extra_professional_price: Number(p.extra_professional_price),
  }));
}

const find = (plans: Plan[], kind: Plan["kind"], cycle: Plan["billing_cycle"]) =>
  plans.find((p) => p.kind === kind && p.billing_cycle === cycle);

// ---------------------------------------------------------------------
// Cupom de lançamento (migration 53): oferta automática no prazo.
// Os preços vêm do banco (coupon_prices); nada fixo no código.
// ---------------------------------------------------------------------
export type LaunchOffer = {
  code: string;
  label: string;
  /** fim do prazo para assinar (ISO) */
  ends_at: string;
  /** meses com o preço de lançamento; null = travado enquanto mantiver a assinatura (78) */
  duration_months: number | null;
  /** preço base com desconto por id de plano */
  prices: Record<string, number>;
};

export function normalizeOffer(raw: unknown): LaunchOffer | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const prices = Object.fromEntries(Object.entries((o.prices ?? {}) as Record<string, unknown>).map(([k, v]) => [k, Number(v)]));
  return {
    code: String(o.code),
    label: String(o.label),
    ends_at: String(o.ends_at),
    duration_months: o.duration_months == null ? null : Number(o.duration_months),
    prices,
  };
}

/** a oferta ainda vale agora? (as páginas públicas ficam em cache por até 1 h) */
export const offerOpen = (offer: LaunchOffer | null, now = Date.now()): offer is LaunchOffer =>
  !!offer && new Date(offer.ends_at).getTime() >= now;

/** "31/12/2026" (fim do prazo no fuso de São Paulo) */
export const offerEndLabel = (offer: LaunchOffer) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(
    new Date(offer.ends_at)
  );

/** preço com desconto de um plano (null = plano sem cupom) */
export const offerPrice = (offer: LaunchOffer | null, plan: Plan | undefined) =>
  offer && plan && offer.prices[plan.id] != null ? offer.prices[plan.id] : null;

/** Perguntas frequentes com os valores atuais (sem repetir a tabela) */
export function planFaq(plans: Plan[]) {
  const basicM = find(plans, "basico", "MONTHLY");
  const proM = find(plans, "profissional", "MONTHLY");
  const teamM = find(plans, "equipe", "MONTHLY");
  const teamY = find(plans, "equipe", "YEARLY");
  const proY = find(plans, "profissional", "YEARLY");
  const included = teamM?.included_professionals ?? 1;
  const proIncluded = proM?.included_professionals ?? 1;
  const bonus = yearlyBonus(proM?.base_price, proY?.base_price);

  return [
    {
      q: "Quanto tempo dura o plano Grátis?",
      a: `${FREE_DAYS} dias a partir do cadastro: os ${BASIC_DAYS} primeiros com as mesmas funções do Básico (agenda, clientes e ficha, lembretes da véspera, caixa e custo dos serviços, 1 profissional e o cartão de visita) depois ${PRO_DAYS} no Profissional, com a vitrine de agendamento online, e ${TRIAL_DAYS} no Equipe, com tudo liberado. ${PLAN_PROMISE.freeOver} O Básico custa${basicM ? ` ${brl(basicM.base_price)}/mês` : " pouco"}. Sem cartão.`,
    },
    {
      q: "Qual a diferença entre Básico, Profissional e Equipe?",
      a: `O Básico${basicM ? ` (${brl(basicM.base_price)}/mês)` : ""} é o Grátis sem prazo e sem o selo: agenda, lembretes de véspera, financeiro com o relatório do contador e custo dos serviços, para 1 profissional; o link é um cartão de visita. O Profissional${proM ? ` (${brl(proM.base_price)}/mês)` : ""} soma a vitrine com agendamento online 24h, encaixe, bloqueios, recorrência, confirmação automática, diretório, pedido de avaliação, retornos, pacotes, combos, metas e o WhatsApp automático, com ${proIncluded} profissionais incluídos e acesso de recepção. O Equipe${teamM ? ` (${brl(teamM.base_price)}/mês)` : ""} tem tudo isso com ${included} profissionais incluídos, acessos individuais para os profissionais, comissões e salão-parceiro.`,
    },
    {
      q: "Quanto custa cada profissional a mais no Equipe?",
      a: teamM
        ? `O Equipe já inclui ${included} profissionais. A partir do ${included + 1}º, cada pessoa ativa soma ${brl(teamM.extra_professional_price)} por mês${teamY ? ` (ou ${brl(teamY.extra_professional_price)} no plano anual)` : ""}.`
        : `O Equipe já inclui ${included} profissionais; a partir daí, cada pessoa ativa tem um valor adicional.`,
    },
    {
      q: `Como funcionam os ${FREE_DAYS} dias grátis?`,
      a: `Você começa no Básico. No ${PRO_FROM_DAY}º dia, o Profissional é liberado sozinho por ${PRO_DAYS} dias, com a vitrine de agendamento online; no ${TEAM_FROM_DAY}º, o Equipe, por ${TRIAL_DAYS} dias, com tudo. Sem cartão. Se quiser, antecipe a etapa seguinte pelo painel (os dias que faltavam da etapa atual são perdidos). No fim, escolha o Básico, o Profissional ou o Equipe. ${PLAN_PROMISE.freeOver} ${PLAN_PROMISE.subscribeEnds}`,
    },
    {
      q: "Quais formas de pagamento são aceitas?",
      a: "Pix e cartão de crédito, com cobrança recorrente mensal ou anual.",
    },
    {
      q: "Tem fidelidade?",
      a: `Não. No mensal, cancele quando quiser. O anual é pago uma vez por ano${bonus ? ` e sai com ${bonus}` : ""}.`,
    },
  ];
}
