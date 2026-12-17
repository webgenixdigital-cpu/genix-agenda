// =====================================================================
// PLANOS — FONTE ÚNICA dos textos de "o que cada plano inclui" (migration 59).
// Lido por: tabela comparativa (Assinatura), cartões de preço da "/" e da /para,
// etiquetas da landing e dos blocos de benefícios, cadeados (LOCKED_FEATURES),
// menu (lockedHrefsFor), ajuda (planNote), banners, Termos e textos de prazo.
//
// Preços NÃO ficam aqui: vêm da tabela plans (getPublicPlans) e do preço de
// lançamento de launch_offer() (getLaunchOffer). Nº de profissionais do Equipe:
// plans.max_professionals/included_professionals.
//
// A regra de verdade é o banco: plan_allows(bid, mínimo) e vitrine_online_allowed
// (59). Mudou o plano mínimo de um recurso? Mude AQUI e no banco.
// Sem classes do Tailwind neste arquivo (fica fora do content do Tailwind).
// =====================================================================

export type PlanKind = "gratis" | "basico" | "profissional" | "equipe";
export type MinPlan = Exclude<PlanKind, "gratis">;

export const PLAN_ORDER: readonly PlanKind[] = ["gratis", "basico", "profissional", "equipe"];

export const PLAN_NAMES: Record<PlanKind, string> = {
  gratis: "Grátis",
  basico: "Básico",
  profissional: "Profissional",
  equipe: "Equipe",
};

/** Mesma ordem de plan_rank no banco (migration 52) */
export const PLAN_RANK: Record<PlanKind, number> = { gratis: 0, basico: 1, profissional: 2, equipe: 3 };

/** Teste do Equipe (97: dias 15 a 21 do cadastro, começa sozinho; contas antigas: pelo botão, termina no máximo no fim do Grátis) */
export const TRIAL_DAYS = 7;
/** Primeiros dias da conta nova (97): Grátis com as funções do Básico; depois, o teste do Profissional */
export const BASIC_DAYS = 7;
/** Teste do Profissional (97): dias 8 a 14 do cadastro, começa sozinho; depois, o teste do Equipe */
export const PRO_DAYS = 7;
/** Nix Assistente nos dias do teste do Equipe (plans.ai_trial_full_days; 98: o teste inteiro, 7 dias) */
export const NIX_TRIAL_FULL_DAYS = 7;
/** Pedidos por dia da Nix Assistente no teste do Equipe (plans.ai_trial_full_daily_uses, 98) */
export const NIX_TRIAL_DAILY_USES = 10;
/** Período grátis somado (97): 7 dias no Básico + 7 no Profissional + 7 no Equipe = 21 dias do cadastro.
 * A divulgação mostra o total ("21 dias grátis"); contas antigas mantêm a data delas (45 dias, 81) */
export const FREE_DAYS = BASIC_DAYS + PRO_DAYS + TRIAL_DAYS;
/** Dia em que cada etapa começa (contado do cadastro, 1º dia = dia 1) */
export const PRO_FROM_DAY = BASIC_DAYS + 1;
export const TEAM_FROM_DAY = BASIC_DAYS + PRO_DAYS + 1;
/** Fim do Grátis (81): o link fica no ar em modo consulta por mais estes dias */
export const FREE_LINK_GRACE_DAYS = 7;
/** Aviso do fim do Grátis no painel a partir de X dias antes */
export const FREE_WARN_DAYS = 7;

/** Dias do teste que o botão oferece (só contas antigas): 7 ou o que falta do Grátis, o que for menor (start_trial, 96) */
export const trialDaysFor = (freeDaysLeft: number | null) =>
  freeDaysLeft == null ? TRIAL_DAYS : Math.max(Math.min(TRIAL_DAYS, freeDaysLeft), 0);

/** Etapa que o dono pode antecipar (97): de onde sai e para onde vai */
export type TrialStep = { from: "basico" | "profissional"; next: "profissional" | "equipe" };

/** Botão do teste (79/81/96/97): faixa do painel, Início e Assinatura */
export const TRIAL_CTA = {
  button: (days: number) => `Testar todas as funções por ${days} ${days === 1 ? "dia" : "dias"}`,
  note: `Plano Equipe completo: vitrine com agendamento online, encaixe, bloqueios, pacotes, metas, equipe e mais. Sem cartão, 1 vez por espaço, dentro do seu prazo do Grátis.`,
  confirm: (days: number) =>
    `Começar agora o teste de ${days} ${days === 1 ? "dia" : "dias"} do plano Equipe? Ele conta a partir de hoje e só pode ser usado 1 vez. No fim, você volta ao Grátis com as funções do Básico.`,
  started: (end: string) => `Pronto! Todas as funções liberadas até ${end}.`,
  /** 97: antecipou o Profissional; o Equipe entra sozinho depois */
  startedPro: (teamFrom: string, end: string) =>
    `Pronto! O plano Profissional está liberado. Em ${teamFrom}, o Equipe entra sozinho até ${end}.`,
  /** 96: conta com só o teste do Equipe agendado (faixa do Grátis, Assinatura) */
  scheduled: (from: string) =>
    `Em ${from}, o plano Equipe é liberado sozinho por ${TRIAL_DAYS} dias, com tudo, inclusive a vitrine de agendamento online. Até lá, você usa as funções do Básico.`,
  /** 97: etapa do Básico; o Profissional começa sozinho */
  scheduledPro: (from: string) =>
    `Em ${from}, o plano Profissional é liberado sozinho por ${PRO_DAYS} dias, com a vitrine de agendamento online, encaixe, bloqueios, pacotes e metas, e depois o Equipe por mais ${TRIAL_DAYS}. Até lá, você usa as funções do Básico.`,
  /** 97: etapa do Profissional; o Equipe começa sozinho */
  scheduledTeam: (from: string) =>
    `Em ${from}, o plano Equipe é liberado sozinho por ${TRIAL_DAYS} dias, com tudo: acessos da equipe, comissões e a Nix Assistente.`,
  /** 96/97: antecipar a próxima etapa */
  anticipateButton: (s: TrialStep) =>
    s.next === "profissional" ? `Antecipar o plano Profissional por ${PRO_DAYS} dias` : `Antecipar o plano Equipe por ${TRIAL_DAYS} dias`,
  anticipateTitle: (s: TrialStep) => (s.next === "profissional" ? "Antecipar o plano Profissional" : "Antecipar o plano Equipe"),
  anticipateConfirm: (s: TrialStep, left: number) => {
    const lose = `Ao antecipar, você perde ${left === 1 ? "o dia" : `os ${left} dias`} de acesso ao plano ${
      s.from === "basico" ? "Básico" : "Profissional"
    } que ${left === 1 ? "falta" : "faltam"}`;
    if (s.next === "profissional")
      return `${lose} e passa a ter ${PRO_DAYS} dias grátis do plano Profissional a partir de agora, com a vitrine de agendamento online, encaixe, bloqueios, pacotes e metas. Depois, o Equipe entra sozinho por mais ${TRIAL_DAYS} dias. Isso só pode ser feito 1 vez.`;
    return `${lose} e passa a ter ${TRIAL_DAYS} dias grátis do plano Equipe a partir de agora, com tudo liberado. Depois, o painel fica só para consulta até você assinar. Isso só pode ser feito 1 vez.`;
  },
  anticipateLabel: "Antecipar agora",
  /** quantos dias faltam da etapa atual (faixa) */
  stageLeft: (n: number) => (n === 1 ? "falta 1 dia" : `faltam ${n} dias`),
} as const;

// ---------------------------------------------------------------------
// Catálogo de recursos: plano mínimo de cada um
// ---------------------------------------------------------------------
export type FeatureKey =
  | "agenda"
  | "editar"
  | "cartao"
  | "avaliacoes"
  | "vitrine"
  | "diretorio"
  | "confirmacao"
  | "pedidoAvaliacao"
  | "semSelo"
  | "encaixe"
  | "bloqueios"
  | "lembretes"
  | "recorrencia"
  | "financeiro"
  | "faturamento"
  | "custo"
  | "calculadora"
  | "retornos"
  | "pacotes"
  | "renovacao"
  | "combos"
  | "metas"
  | "whatsapp"
  | "equipe"
  | "recepcao"
  | "acessos"
  | "comissoes"
  | "parceiro"
  | "nix"
  | "nixAssistente"
  | "catalogo";

export type Feature = {
  /** texto da tabela comparativa */
  label: string;
  /** plano mínimo (gratis = todos) */
  min: PlanKind;
  /** fora das listas, tabelas e do card de upgrade (recurso anunciado como “em breve”) */
  hidden?: boolean;
};

export const FEATURES: Record<FeatureKey, Feature> = {
  agenda: { label: "Agenda interna, clientes, ficha e histórico", min: "gratis" },
  editar: { label: "Remarcar, editar e trocar o serviço do agendamento", min: "gratis" },
  cartao: { label: "Cartão de visita: link com serviços, preços e botão do WhatsApp", min: "gratis" },
  avaliacoes: { label: "Avaliações dos clientes no seu link", min: "gratis" },
  semSelo: { label: "Sem o selo “Feito com Genix Agenda”", min: "basico" },
  lembretes: { label: "Lembretes de véspera (fila em um toque)", min: "basico" },
  financeiro: { label: "Financeiro: caixa e pagamentos pendentes", min: "basico" },
  faturamento: { label: "Faturamento e relatório para o contador", min: "basico" },
  // 69: custo direto no serviço e margem no caixa (Básico); calculadora de preço (Profissional)
  custo: { label: "Custo dos serviços e margem no caixa", min: "basico" },
  // 67: encaixe, bloqueios e recorrência saíram do Básico
  encaixe: { label: "Encaixe e encaixe sobreposto", min: "profissional" },
  bloqueios: { label: "Bloqueios: almoço, folgas, férias e feriados", min: "profissional" },
  recorrencia: { label: "Agendamentos recorrentes", min: "profissional" },
  vitrine: { label: "Vitrine com agendamento online 24h e QR Code", min: "profissional" },
  diretorio: { label: "Aparece no diretório de espaços do Genix Agenda", min: "profissional" },
  confirmacao: { label: "Confirmação automática dos agendamentos online", min: "profissional" },
  pedidoAvaliacao: { label: "Pedido de avaliação no Google depois do atendimento", min: "profissional" },
  retornos: { label: "Retornos (hora de voltar)", min: "profissional" },
  pacotes: { label: "Pacotes de sessões", min: "profissional" },
  // 72: opcional, ligado em Configurações (pensado para pet shop)
  renovacao: { label: "Pacotes com renovação automática", min: "profissional" },
  combos: { label: "Combos de serviços", min: "profissional" },
  metas: { label: "Metas de faturamento, atendimentos e clientes", min: "profissional" },
  calculadora: { label: "Calculadora de preço de venda e lucro estimado", min: "profissional" },
  whatsapp: { label: "WhatsApp automático (ativação assistida)", min: "profissional" },
  equipe: { label: "Mais de 1 profissional", min: "equipe" },
  // 78: recepção a partir do Profissional; acesso de profissional continua no Equipe
  recepcao: { label: "Acesso de recepção", min: "profissional" },
  acessos: { label: "Acessos de profissional e “Meus ganhos”", min: "equipe" },
  comissoes: { label: "Comissões por profissional", min: "equipe" },
  parceiro: { label: "Salão-parceiro no faturamento", min: "equipe" },
  // 95 (14/12/2026): dois níveis
  nix: { label: "Nix Consultora: tira dúvidas e consulta agenda, clientes e pendências", min: "profissional" },
  nixAssistente: { label: "Nix Assistente: executa as tarefas da agenda, também por comando de voz", min: "equipe" },
  // em breve: só registrado aqui, sem aparecer em lista nenhuma
  catalogo: { label: "Catálogo digital personalizado (em breve)", min: "profissional", hidden: true },
};

/** O plano inclui o recurso? (mesma regra de plan_allows) */
export const featureIn = (key: FeatureKey, kind: PlanKind) => PLAN_RANK[kind] >= PLAN_RANK[FEATURES[key].min];

/** "a partir do Básico" / "planos Profissional e Equipe" / "plano Equipe" (cadeados e ajuda) */
export const scopeLabel = (min: MinPlan) =>
  min === "equipe" ? "plano Equipe" : min === "profissional" ? "planos Profissional e Equipe" : `planos a partir do Básico (e do Grátis, no prazo)`;

/** Etiqueta curta da landing: "Todos os planos" / "A partir do Básico" / "Profissional e Equipe" / "Equipe" */
export const planTag = (key: FeatureKey) => {
  const min = FEATURES[key].min;
  return min === "gratis" ? "Todos os planos" : min === "basico" ? "A partir do Básico" : min === "profissional" ? "Profissional e Equipe" : "Equipe";
};

/** Frase da ajuda: "Recurso dos planos Profissional e Equipe." */
export const planNote = (key: FeatureKey) => {
  const min = FEATURES[key].min;
  return min === "gratis" ? "Recurso de todos os planos." : `Recurso dos ${scopeLabel(min)}.`;
};

// ---------------------------------------------------------------------
// Promessa e prazos (landing, /para, cadastro, Termos, Assinatura, banners)
// ---------------------------------------------------------------------
export const PLAN_PROMISE = {
  /** "os 7 últimos com tudo liberado" (etapa do Equipe) */
  trial: `os ${TRIAL_DAYS} últimos com tudo do Equipe liberado`,
  trialShort: `${TRIAL_DAYS} dias com tudo liberado`,
  /** "21 dias grátis: 7 no Básico, 7 no Profissional e 7 no Equipe" (divulgação: total somado) */
  free: `${FREE_DAYS} dias grátis: ${BASIC_DAYS} no Básico, ${PRO_DAYS} no Profissional e ${TRIAL_DAYS} no Equipe, com tudo liberado`,
  freeShort: `${FREE_DAYS} dias grátis`,
  /** assinou durante o período grátis (96): o plano começa na assinatura */
  subscribeEnds: "Ao pagar, o plano começa na hora e o período grátis termina.",
  /** mensagem fixa do painel no Grátis (Briefing 04/12, seção 0) */
  basicSame:
    "O plano Básico mantém exatamente as mesmas funções que você usa agora. Se elas bastam para o seu espaço, é só ativar o Básico e tudo continua igual — sem perder nada.",
  /** o Grátis tem o acesso do Básico; o resto, só no teste */
  freeIsBasic: "O Grátis tem as mesmas funções do Básico. Para usar as funções do Profissional e do Equipe, assine um desses planos.",
  /** Pix libera na hora (boleto desligado) */
  pixHint: "Pagando com Pix, a liberação é na hora.",
  /** vitrine com agendamento online: só a partir do Profissional */
  vitrineFrom: "Vitrine com agendamento online a partir do Profissional",
  /** o que acontece no fim do Grátis */
  freeOver: `Depois dos ${FREE_DAYS} dias, sem assinar, o painel fica só para consulta: você vê a agenda, os clientes e o histórico e pode cancelar horários, e o seu link fica no ar em modo consulta por mais ${FREE_LINK_GRACE_DAYS} dias. Para agendar de novo, é só assinar o Básico. Nada é apagado.`,
  /** aviso do painel quando o Grátis acabou: [título, texto] */
  freeOverTitle: "Seu Grátis terminou.",
  freeOverPanel: "O painel está só para consulta: você vê tudo e pode cancelar horários. Assine o Básico para continuar agendando.",
  /** cartão de visita (Grátis e Básico) */
  card: "Seu link funciona como cartão de visita: serviços, preços, endereço, horários, avaliações e o botão “Agendar pelo WhatsApp”.",
  /** oferta da vitrine completa */
  vitrineUpsell: "Com o Profissional, o cliente vê os horários livres e agenda sozinho, 24 horas, e seu espaço aparece no diretório.",
  /** link público desligado (81: Grátis vencido há mais de 7 dias) */
  linkOff: "Seu Grátis terminou e o link público foi desligado: quem abrir vê só uma página neutra. Ele volta assim que você assinar o Básico (cartão de visita) ou o Profissional (agendamento online).",
  /** link no ar em modo consulta depois do fim do Grátis (81) */
  linkGrace: (until: string) => `Seu link fica no ar em modo consulta até ${until}. Depois, quem abrir verá só uma página neutra até você assinar.`,
  /** frase do fim do teste */
  afterTrial: `A vitrine de agendamento online entra no ${PRO_FROM_DAY}º dia, com o Profissional, e o Equipe no ${TEAM_FROM_DAY}º. Cada etapa começa sozinha, e dá para antecipar a seguinte pelo painel. No fim, escolha o seu plano.`,
} as const;

/** Microgarantias do hero e do fechamento da landing */
export const PLAN_MICRO: string[] = ["Sem cartão", PLAN_PROMISE.freeShort, "Básico, Profissional e Equipe"];

/** Cupom de lançamento (migration 53): textos. Preços, prazo e duração vêm do banco (launch_offer/billing_quote). */
export const LAUNCH_TEXT = {
  /** "Preço de lançamento até 31/12/2026" */
  until: (label: string, end: string) => `${label} até ${end}`,
  /** "por 12 meses"; null = preço travado da 78 */
  forMonths: (n: number | null) => (n ? `por ${n} meses` : "travado enquanto mantiver a assinatura"),
  /** quem assinou com o preço travado (78) */
  locked: "Preço de lançamento travado enquanto mantiver a assinatura",
  /** "depois R$ 62,70/mês" */
  then: (full: string, per: string) => `depois ${full}${per}`,
  /** quem já assinou: "Desconto até 09/12/2027; depois R$ 62,70" */
  subscribed: (until: string, full: string) => `Desconto até ${until}; depois ${full}`,
  /** acessível: preço cheio riscado */
  wasLabel: (full: string) => `Preço normal: ${full}`,
};

/**
 * Indique e ganhe (56; crédito proporcional, 61): fonte única dos textos (Início, Assinatura, landing,
 * Ajuda, Termos). A regra fica no banco e em lib/referral.ts + lib/referral-credit.ts.
 */
export const REFERRAL_TEXT = {
  homeTitle: "Indique e economize na próxima mensalidade!",
  homeBody: "Quando o espaço indicado pagar a 1ª mensalidade, você recebe desconto ou até 1 mês grátis, dependendo do plano assinado!",
  /** frase da regra (card da Assinatura e Ajuda) */
  rule:
    "Quando um espaço que você indicou pagar a 1ª mensalidade ou anuidade, você ganha um crédito do valor da mensalidade dele, até o valor da sua: a sua próxima cobrança fica menor ou, se o crédito cobrir tudo, sai 1 mês grátis.",
  /** linha da landing, depois de “Indique e ganhe:” */
  landing: " a cada espaço indicado que assinar, você ganha um crédito na sua mensalidade, até 1 mês grátis.",
  /** como o valor é calculado (Ajuda e Termos) */
  howMuch:
    "O crédito é o menor valor entre a mensalidade que o espaço indicado pagou (no anual, o valor pago dividido por 12) e a sua mensalidade (no anual, a renovação dividida por 12).",
  /** quando vira 1 mês grátis em vez de desconto */
  fullMonth:
    "Se o crédito for igual ou maior que a sua mensalidade, ou se a cobrança ficaria abaixo de R$ 5,00, a sua próxima cobrança vai 1 mês para frente (no anual, a renovação fica 1 mês depois).",
  /** prêmios gerados antes da regra do crédito */
  legacy: "Indicações que já tinham gerado prêmio antes desta regra continuam valendo 1 mês grátis.",
  copy: "Copiar link de indicação",
  copied: "Link copiado!",
  copyFailed: "Não foi possível copiar. Selecione o link abaixo e copie:",
  howItWorks: "Como funciona",
} as const;

// ---------------------------------------------------------------------
// Tabela comparativa (Assinatura)
// ---------------------------------------------------------------------
/** true = inclui; false = não inclui; texto = inclui com esse limite */
export type PlanCell = boolean | string;
export type PlanFeatureRow = { label: string; values: Record<PlanKind, PlanCell> };

/** Ordem das linhas da tabela */
const TABLE_ORDER: FeatureKey[] = [
  "agenda",
  "editar",
  "cartao",
  "avaliacoes",
  "semSelo",
  "lembretes",
  "financeiro",
  "faturamento",
  "custo",
  "encaixe",
  "bloqueios",
  "recorrencia",
  "vitrine",
  "diretorio",
  "confirmacao",
  "pedidoAvaliacao",
  "retornos",
  "pacotes",
  "combos",
  "metas",
  "calculadora",
  "whatsapp",
  "acessos",
  "comissoes",
  "parceiro",
  "nix",
  "nixAssistente",
];

/** profissionais inclusos por plano (plans.included_professionals) */
export type Included = { profissional: number; equipe: number };

/** Anual: "7% de desconto" (2027) ou "2 meses grátis" (oferta 2026), pela conta dos preços */
export function yearlyBonus(monthly: number | null | undefined, yearly: number | null | undefined) {
  if (!monthly || !yearly) return null;
  const pct = 1 - yearly / (12 * monthly);
  if (pct <= 0.005) return null;
  if (Math.abs(pct - 1 / 6) < 0.01) return "2 meses grátis";
  return `${Math.round(pct * 100)}% de desconto`;
}

export function planFeatureRows(inc: Included): PlanFeatureRow[] {
  const row = (key: FeatureKey): PlanFeatureRow => ({
    label: FEATURES[key].label,
    values: {
      // 81: o Grátis tem o acesso do Básico (menos o “sem selo”)
      gratis: key === "semSelo" ? false : featureIn(key, "basico"),
      basico: featureIn(key, "basico"),
      profissional: featureIn(key, "profissional"),
      equipe: featureIn(key, "equipe"),
    },
  });
  const rows = TABLE_ORDER.map(row);
  // o cartão de visita vira a vitrine completa a partir do Profissional
  const card = rows[TABLE_ORDER.indexOf("cartao")];
  card.values.profissional = "Vitrine completa";
  card.values.equipe = "Vitrine completa";
  return [
    {
      label: "Prazo",
      values: { gratis: `${FREE_DAYS} dias, depois só consulta`, basico: "Sem prazo", profissional: "Sem prazo", equipe: "Sem prazo" },
    },
    {
      label: "Profissionais",
      values: { gratis: "1", basico: "1", profissional: `${inc.profissional} + extra`, equipe: `${inc.equipe} + extra` },
    },
    ...rows,
  ];
}

// ---------------------------------------------------------------------
// Cartões de preço (landing "/" e /para): mesmo conteúdo nos dois.
// 14/12 (Leonardo): sem cartão do Grátis; o período grátis aparece no cartão do Básico (BASIC_CARD_FREE),
// porque ele começa com as mesmas funções do Básico. A linha `gratis` fica para a tipagem (sem uso nos cartões).
// ---------------------------------------------------------------------
/** Selo do período grátis no cartão do Básico */
export const BASIC_CARD_FREE = {
  badge: `Comece com ${FREE_DAYS} dias grátis`,
  steps: [`${BASIC_DAYS} dias no Básico`, `${PRO_DAYS} no Profissional`, `${TRIAL_DAYS} no Equipe`],
  note: "Sem cartão. Cada etapa começa sozinha.",
} as const;

export const PLAN_CARDS: Record<PlanKind, { tagline: string; items: (inc: Included) => string[] }> = {
  gratis: {
    tagline: `${FREE_DAYS} dias grátis para conhecer tudo, sem pagar nada.`,
    items: () => [
      `${BASIC_DAYS} dias com tudo do Básico`,
      `${PRO_DAYS} dias do Profissional, com agendamento online`,
      `${TRIAL_DAYS} dias do Equipe, com tudo liberado`,
      "Agenda, clientes, ficha e histórico",
      "Lembretes da véspera, caixa e custo dos serviços",
      "Cartão de visita com botão do WhatsApp",
    ],
  },
  basico: {
    tagline: "Agenda, clientes, lembretes e caixa para quem atende sozinho.",
    items: () => [
      "Agenda, clientes, ficha e histórico",
      "Lembretes da véspera em um toque",
      "Caixa, faturamento, contador e custo dos serviços",
      "Cartão de visita com botão do WhatsApp",
      "1 profissional",
      "Nix descansando: acorda no Profissional",
    ],
  },
  profissional: {
    tagline: "Vitrine completa: o cliente agenda sozinho, 24h.",
    items: (inc) => [
      "Tudo do Básico",
      inc.profissional === 1 ? "1 profissional + acesso de recepção" : `${inc.profissional} profissionais incluídos + extra`,
      ...(inc.profissional === 1 ? [] : ["Acesso de recepção"]),
      "Vitrine com agendamento online 24h",
      "Encaixe, bloqueios e recorrência",
      "Confirmação automática e diretório",
      "WhatsApp automático (ativação assistida)",
      "Retornos, pacotes, combos e metas",
      "Pedido de avaliação no Google",
      "Nix Consultora: tira dúvidas e consulta a agenda",
    ],
  },
  equipe: {
    tagline: "Para salões e equipes.",
    items: (inc) => [
      "Tudo do Profissional",
      `${inc.equipe} profissionais incluídos + extra`,
      "Acesso para cada profissional, com “Meus ganhos”",
      "Comissões por profissional e salão-parceiro",
      "Nix Assistente: faz as tarefas da agenda, até por voz",
    ],
  },
};

// ---------------------------------------------------------------------
// Card de upgrade do Grátis/Básico (81): o que o Profissional e o Equipe acrescentam.
// Gerado de FEATURES (sem os recursos ocultos, como o catálogo “em breve”).
// ---------------------------------------------------------------------
export function upgradeFromBasic(inc: Partial<Included>): Record<"profissional" | "equipe", string[]> {
  const only = (min: PlanKind) =>
    TABLE_ORDER.filter((k) => FEATURES[k].min === min && !FEATURES[k].hidden).map((k) => FEATURES[k].label);
  return {
    profissional: [...(inc.profissional ? [`${inc.profissional} profissionais incluídos + extra`] : []), ...only("profissional")],
    equipe: [...(inc.equipe ? [`${inc.equipe} profissionais incluídos + extra`] : []), ...only("equipe")],
  };
}

/** Profissionais incluídos a partir das linhas da oferta/tabela (mensal) */
export function includedFrom(
  rows: { kind: string; billing_cycle: string; included_professionals: number }[]
): Partial<Included> {
  const n = (k: "profissional" | "equipe") =>
    rows.find((r) => r.kind === k && r.billing_cycle === "MONTHLY")?.included_professionals ??
    rows.find((r) => r.kind === k)?.included_professionals;
  return { profissional: n("profissional"), equipe: n("equipe") };
}
