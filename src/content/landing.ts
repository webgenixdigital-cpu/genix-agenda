// =====================================================================
// COPY DA LANDING PAGE ("/") — protótipo aprovado: docs/landing/prototipo-v6.html
// Todo texto da página mora aqui; os componentes em src/components/landing só desenham.
// Sem classes do Tailwind neste arquivo (a pasta não entra no `content` do Tailwind).
// Preços NÃO ficam aqui: vêm da tabela plans (getPublicPlans, migrations 28a/28b/52)
// e o preço de lançamento de launch_offer() (getLaunchOffer, migration 53).
// =====================================================================

import { FREE_DAYS, NIX_TRIAL_DAILY_USES, PLAN_PROMISE, PRO_DAYS, REFERRAL_TEXT, TRIAL_DAYS, planTag } from "@/content/planos";

/** Trecho de título com palavra grifada em dourado: [antes, grifo, depois] */
export type Marked = readonly [string, string, string];

export const LANDING_SEO = {
  title: "Genix Agenda | Agenda online e WhatsApp automático para quem atende com hora marcada",
  description:
    `Vitrine digital, agenda online, WhatsApp automático e a Nix, assistente que agenda por voz para salões, barbearias, estética e outros profissionais. Comece grátis: ${PLAN_PROMISE.free}, sem cartão.`,
};

export const LANDING_NAV = {
  ariaLabel: "Principal",
  links: [
    { href: "#recursos", label: "Recursos", testid: "link-nav-recursos" },
    { href: "#nix", label: "Nix", testid: "link-nav-nix", novo: true },
    { href: "#planos", label: "Planos", testid: "link-nav-planos" },
    { href: "#indique", label: "Indique e ganhe", testid: "link-nav-indique" },
    { href: "#duvidas", label: "Dúvidas", testid: "link-nav-duvidas" },
  ],
  // “Encontrar um espaço” saiu da landing (14/12): volta quando houver base maior de clientes pelo país
  login: { href: "/admin/login", label: "Entrar" },
  signup: { href: "/cadastro", label: "Começar grátis" },
};

/** Microgarantias do hero e do fechamento: o período grátis SOMADO (96/97, pedido do Leonardo, 14/12) */
const LANDING_MICRO = ["Sem cartão", `${FREE_DAYS} dias grátis`, "Básico, Profissional e Equipe"];

export const LANDING_HERO = {
  /** selo acima do título: leva à seção da Nix */
  kicker: "Conheça a Nix, sua colaboradora na agenda",
  title: ["Sua agenda cheia, ", "sem viver no WhatsApp", "."] as const,
  lead: "Um sistema completo, simples e moderno para agenda, clientes e caixa. E a Nix, sua colaboradora, que consulta as informações e faz as tarefas quando você pede.",
  inputPlaceholder: "Seu e-mail ou WhatsApp",
  cta: "Começar grátis",
  micro: LANDING_MICRO,
  /** linha abaixo das microgarantias */
  nixTrial: `Nos ${FREE_DAYS} dias grátis, você passa pelos 3 planos. No Equipe, a Nix Assistente trabalha por você nos ${TRIAL_DAYS} dias, com até ${NIX_TRIAL_DAILY_USES} pedidos por dia.`,
  /** ilustração ao lado do título (nomes fictícios) */
  nix: {
    alt: "Nix, a colaboradora da agenda",
    card: { linha: "Ana · amanhã, 10h · Escova", botao: "Confirmar" },
  },
};

export const LANDING_NICHES = ["Salões", "Barbearias", "Manicures", "Estética", "Sobrancelha e cílios", "Massoterapia", "Tatuagem", "Personal trainer"];

export const LANDING_SPIN_TAG = "Pergunta";

export const LANDING_PROBLEM = {
  letter: "P",
  title: ["Quantas vezes nesta semana você ", "reservou um horário", " para alguém que não apareceu?"] as Marked,
  text: "Falta, WhatsApp à noite, buraco na agenda e contas misturadas: o dia a dia de quem atende sozinho ou com uma equipe pequena.",
  pains: [
    { title: "Cliente que não aparece", text: "Ela marcou, você reservou o horário e ela não veio, sem avisar." },
    { title: "WhatsApp até meia-noite", text: "“Tem horário sábado?” Responder um por um rouba sua noite." },
    { title: "Buracos na agenda", text: "Um cancelamento de última hora vira horário vazio que ninguém preenche." },
    { title: "Quanto sobrou no mês?", text: "Caderno, planilha e Pix misturados. No fim do mês, você não sabe se lucrou." },
  ],
};

export const LANDING_IMPLICATION = {
  letter: "I",
  title: ["Você já calculou ", "quanto dinheiro", " sai pela porta a cada falta?"] as Marked,
  text: "Coloque os seus números e veja o que poucas faltas por semana custam em um ano.",
  calc: {
    missesLabel: "Faltas por semana",
    priceLabel: "Valor médio do atendimento (R$)",
    resultLabel: "Você deixa de ganhar por ano",
    perMonth: "por mês",
    defaultMisses: 2,
    defaultPrice: 80,
    weeksPerYear: 52,
  },
};

export const LANDING_NEED = {
  letter: "N",
  title: ["E se a sua agenda ", "se preenchesse e lembrasse", " o cliente sozinha?"] as Marked,
  before: {
    title: "Hoje",
    items: ["Responder horários um por um", "Lembrar cliente manualmente", "Faltas sem aviso", "Financeiro no caderno"],
  },
  after: {
    title: "Com a Genix Agenda",
    items: [
      "Cliente agenda sozinho pelo seu link",
      "Lembrete automático no WhatsApp",
      "Confirmação com um toque",
      "Faturamento e relatório para o contador",
    ],
  },
};

/** Conheça a Nix: como ela trabalha (4 passos) e a Nix de cada plano. Ilustração com nomes fictícios. */
export const LANDING_NIX = {
  kicker: "Conheça a Nix",
  title: "A Nix trabalha com você, do jeito do seu plano",
  lead: "Ela é a colaboradora interna do sistema: consulta as informações quando você pergunta e, no Equipe, faz as tarefas da agenda. Escrevendo ou falando.",
  stepsTitle: "Como ela trabalha",
  steps: [
    { id: "ouvindo", pose: "ouvindo", label: "Ouvindo", text: "“Nix, encaixa a Júlia sexta às 15h para manicure.”", you: true },
    { id: "pensando", pose: "pensando", label: "Pensando", text: "Consultando a agenda… Sexta às 15h está livre com a Carla." },
    { id: "confirmando", pose: "confirmando", label: "Confirmando", text: "" },
    { id: "concluida", pose: "concluido", label: "Concluída", text: "Pronto! Júlia agendada para sexta às 15h." },
  ],
  card: { title: "Novo agendamento", lines: ["Júlia · Manicure", "Sexta, 15:00 · Carla"], button: "Confirmar" },
  plansTitle: "A Nix de cada plano",
  plans: [
    {
      id: "basico",
      pose: "pausada",
      plano: "Grátis e Básico",
      nome: "Nix descansando",
      texto: "Ela fica descansando e acorda quando você passa para o Profissional ou o Equipe.",
      itens: [] as string[],
    },
    {
      id: "consultora",
      pose: "ajuda",
      plano: planTag("nix"),
      nome: "Nix Consultora",
      texto: "Tira dúvidas de uso e consulta as informações do seu espaço, sem mudar nada.",
      itens: ["“Quem eu atendo amanhã?”", "“Quais horários tenho livres na sexta?”", "“Quem está com pagamento pendente?”"],
    },
    {
      id: "assistente",
      pose: "agenda",
      plano: planTag("nixAssistente"),
      nome: "Nix Assistente",
      texto: "Tudo da Consultora e, além disso, faz as tarefas da agenda na plataforma, também por comando de voz.",
      itens: ["Agenda, remarca, confirma e cancela", "Conclui atendimentos e registra pagamentos", "Cadastra clientes e bloqueia horários", "Pedidos por voz e resposta falada"],
    },
  ],
};

/** Etiquetas de plano dos cards: vêm do catálogo (src/content/planos.ts, FEATURES) */

export const LANDING_SOLUTION = {
  kicker: "Como resolve",
  /** 14/12: cada recurso tem uma pergunta-chave (selo verde no topo do card) */
  questionLabel: "Pergunta-chave",
  title: "Cada recurso existe para acabar com uma dor",
  /** card da Nix (mesmo tamanho dos outros, primeiro da lista) */
  nix: {
    from: "Acaba com a informação perdida",
    title: "Nix, sua colaboradora",
    q: "E se a sua agenda trabalhasse junto com você?",
    text: "Colaboradora interna: consulta as informações do sistema e, no Equipe, faz as ações por você.",
    plan: planTag("nix"),
    link: "Conhecer a Nix",
  },
  items: [
    {
      from: "Ajuda a reduzir as faltas",
      title: "WhatsApp automático",
      q: "Quantos clientes faltaram este mês?",
      text: "Do seu número: confirmação do agendamento, lembrete na véspera, lembrete antes do horário e parabéns no aniversário. Com ritmo seguro, das 8h às 20h.",
      plan: planTag("whatsapp"),
    },
    {
      from: "Acaba com o WhatsApp à noite",
      title: "Vitrine aberta 24h",
      q: "Quantos pedidos de horário chegam depois das 22h?",
      text: "Um link com serviços, fotos e só os horários livres. O cliente escolhe e agenda sozinho, a qualquer hora.",
      plan: planTag("vitrine"),
    },
    {
      from: "Seu link desde o primeiro dia",
      title: "Cartão de visita",
      q: "Seu cliente acha seus preços sem te chamar?",
      text: "No Grátis e no Básico, seu link mostra serviços, preços, endereço, avaliações e o botão “Agendar pelo WhatsApp”.",
      plan: planTag("cartao"),
    },
    {
      from: "Acaba com o horário perdido",
      title: "Encaixe e encaixe sobreposto",
      q: "Quanto tempo fica parado na pausa da química?",
      text: "Encaixe um cliente entre horários ou durante a pausa de outro atendimento, como no tempo de ação da química.",
      plan: planTag("encaixe"),
    },
    {
      from: "Acaba com o cliente fixo esquecido",
      title: "Recorrência",
      q: "Seu cliente fixo já sai com o próximo horário?",
      text: "O cliente de toda semana ou de cada 15 dias já fica com os próximos horários marcados.",
      plan: planTag("recorrencia"),
    },
    {
      from: "Acaba com o cliente que some",
      title: "Retornos",
      q: "Quem não volta há mais de um mês?",
      text: "Uma lista de quem está na hora de voltar, para você chamar com um toque.",
      plan: planTag("retornos"),
    },
    {
      from: "Aumenta o valor de cada visita",
      title: "Pacotes, planos fechados e combos",
      q: "Seu cliente já pagou as próximas visitas?",
      text: "Venda 4 manicures + 2 pedicures com preço fechado, com datas livres ou já marcadas. O saldo baixa sozinho.",
      plan: planTag("pacotes"),
    },
    {
      from: "Acaba com as contas misturadas",
      title: "Caixa organizado",
      q: "Quanto sobrou de verdade no fim do mês?",
      text: "Entradas e saídas por período, pagamentos pendentes, planilha para baixar e relatório para o contador.",
      plan: planTag("financeiro"),
    },
    {
      from: "Acaba com a ficha de papel",
      title: "Ficha do cliente",
      q: "Você lembra o que fez na última visita dela?",
      text: "Histórico de atendimentos, aniversário e telefone de qualquer país, tudo num lugar só.",
      plan: planTag("agenda"),
    },
    {
      from: "Organiza a equipe",
      title: "Equipe e comissões",
      q: "Quanto cada profissional ganhou este mês?",
      text: "Acesso para recepção e profissionais, % de comissão por profissional e a estimativa de ganhos de cada um.",
      plan: planTag("comissoes"),
    },
  ],
};

export const LANDING_PROOF = {
  kicker: "Quem já usa",
  title: "Profissionais que recuperaram o tempo",
  badge: {
    score: "5,0",
    label: "no Google",
    ariaLabel: "Nota 5,0 de 5 no Google (abre em nova aba)",
    href: "https://www.google.com/search?q=Genix+Sistemas+Integrativos&stick=H4sIAAAAAAAA_-NgU1IxqEhNNbE0NjAyNk0xSDIytbQyqEhKNEpMMzW2SDZJNDZJNjVfxCrtnpqXWaEQnFlckpqbWKzgmVeSml6UWJJZll8MAIwSJfNGAAAA&hl=pt-BR",
  },
  source: "Avaliação no Google",
  starsLabel: "5 de 5 estrelas",
  // Texto exatamente como publicado no Google (inclusive a grafia original)
  reviews: [
    {
      name: "Renata Domingues",
      text: "“Ele tem sido extremamente eficaz na organização dos meus agendamentos e facilita muito a rotina da clínica. (…) ele envia todas as informações de forma clara e organizada para os clientes, o que ajuda muito no atendimento e na confirmação dos horários.”",
    },
    {
      name: "Carol Francioli",
      text: "“Uso esse sistema a algum tempo, gosto muito, ele é bem completo, tem gestão Finaceira, histórico do cliente, agendamento e mensagens automáticas. Facilita muito o dia a dia da clínica, além de ter um acesso fácil de qualquer aparelho ou dispositivo!”",
    },
    {
      name: "Alana",
      text: "“Recomendo muito! Mudou minha organização e administração da empresa, os clientes se adaptaram e gostaram muito. Quería ter começado antes! O suporte é impecável, sempre me ajudou e resolveu minhas questões quando os chamo.”",
    },
  ],
};

/** Planos: só a moldura. O que cada plano inclui vem de PLAN_CARDS (src/content/planos.ts);
 *  valores, nº de profissionais e preço de lançamento vêm do banco. */
export const LANDING_PLANS = {
  kicker: "Planos",
  title: "Comece grátis. Cresça quando quiser.",
  /** aviso do topo (some quando o prazo do cupom passa) */
  launchNotice: (end: string, months: number | null) =>
    months
      ? `Preço de lançamento no Profissional e no Equipe para quem assinar até ${end}, por ${months} meses.`
      : `Preço de lançamento para quem assinar até ${end}, travado enquanto mantiver a assinatura.`,
  /** linha abaixo do preço com desconto (null = travado, 78) */
  launchPer: (months: number | null) =>
    months ? `preço de lançamento por ${months} meses` : "preço de lançamento travado",
  toggleLabel: "Forma de pagamento",
  monthly: "Mensal",
  yearly: "Anual",
  perMonth: "/mês",
  perYear: "/ano",
  cta: "Começar grátis",
  yearlyEquivalent: (perMonth: string) => `equivale a ${perMonth}/mês`,
  pro: {
    badge: "Mais escolhido",
  },
  team: {
    extra: (price: string, per: string) => `+ ${price}${per} por profissional extra`,
  },
  /** linha abaixo dos cartões */
  trialNote: `${PLAN_PROMISE.free}, sem cartão. ${PLAN_PROMISE.afterTrial}`,
  roi: ["Uma única falta evitada por mês ", "já paga o plano Básico", "."] as Marked,
};

/** Indique e ganhe (14/12: seção própria, depois dos planos). Regra em REFERRAL_TEXT (planos.ts, migration 61). */
export const LANDING_REFERRAL = {
  kicker: "Indique e ganhe",
  selo: "Quem você conhece que também vive no WhatsApp?",
  title: ["Indique quem você conhece e ", "pague menos", " na sua mensalidade."] as Marked,
  text: REFERRAL_TEXT.homeBody,
  steps: [
    { n: "1", title: "Copie o seu link", text: "Ele fica no painel, em Assinatura, pronto para mandar pelo WhatsApp." },
    { n: "2", title: "O espaço cria a conta", text: `Começa com os ${FREE_DAYS} dias grátis, como você.` },
    { n: "3", title: "Você ganha crédito", text: "Quando ele pagar a 1ª mensalidade, sua próxima cobrança fica menor, ou sai 1 mês grátis." },
  ],
  perks: ["Sem limite de indicações", "Os créditos se acumulam", "Você acompanha tudo no painel"],
  /** exemplo do painel (a lista real fica na Assinatura) */
  demo: {
    title: "Suas indicações",
    rows: [
      { name: "Espaço indicado 1", status: "Pagou", prize: "Crédito na mensalidade" },
      { name: "Espaço indicado 2", status: "Assinou", prize: "Aguardando o pagamento" },
      { name: "Espaço indicado 3", status: "Cadastrou", prize: "No período grátis" },
    ],
    note: "Exemplo da lista que aparece no seu painel.",
  },
  cta: "Começar e pegar meu link",
} as const;

/** Pergunta do preço de lançamento: só entra no FAQ enquanto o cupom está no prazo */
export const LANDING_FAQ_LAUNCH = (end: string, months: number | null) => ({
  q: "Como funciona o preço de lançamento?",
  a: months
    ? `Quem assinar o Profissional ou o Equipe até ${end} paga o preço de lançamento por ${months} meses. O desconto entra sozinho, sem cupom para digitar.`
    : `Quem assinar até ${end} paga o preço de lançamento enquanto mantiver a assinatura. Entra sozinho, sem cupom para digitar.`,
});

export const LANDING_FAQ = {
  kicker: "Dúvidas",
  title: "Perguntas frequentes",
  /** posição da pergunta do preço de lançamento (LANDING_FAQ_LAUNCH) na lista */
  launchIndex: 3,
  items: [
    { q: "Meu cliente precisa baixar algum aplicativo?", a: "Não. Ele agenda pelo seu link, direto no navegador do celular." },
    {
      q: "Quais mensagens saem pelo WhatsApp automático?",
      a: "Confirmação do agendamento, lembrete na véspera, lembrete antes do horário (1h, 1h30 ou 2h) e parabéns no aniversário. Você liga só as que quiser. O envio sai do seu número, num ritmo seguro, e a ativação é feita junto com a nossa equipe.",
    },
    {
      q: `O que acontece depois dos ${FREE_DAYS} dias grátis?`,
      a: `Você escolhe um plano. ${PLAN_PROMISE.freeOver}`,
    },
    {
      q: "O cliente consegue agendar sozinho no plano Grátis?",
      a: `No Grátis e no Básico, seu link é um cartão de visita: o cliente vê serviços, preços e avaliações e chama você pelo botão do WhatsApp. A vitrine com agendamento online 24h vem no Profissional e no Equipe. Nos ${FREE_DAYS} dias grátis, ela fica liberada nos ${PRO_DAYS} dias do Profissional e nos ${TRIAL_DAYS} do Equipe.`,
    },
    {
      q: "É difícil começar?",
      a: "Você cadastra serviços e horários em poucos minutos, e a configuração inicial guia cada passo. Os botões de ajuda explicam cada tela.",
    },
    {
      q: "A Nix pode mexer na minha agenda sozinha?",
      a: "Não. Ela prepara a ação e mostra um cartão com o resumo. Só acontece quando você toca em Confirmar.",
    },
    {
      q: "Meus dados ficam seguros com a Nix?",
      a: "A Nix só vê os dados do seu espaço, com as mesmas permissões de quem está usando. O áudio do comando de voz só serve para entender o pedido e não fica guardado.",
    },
    {
      q: "A recepção pode usar a Nix?",
      a: "Pode, para tirar dúvidas e consultar a agenda. As ações, como agendar ou concluir, ficam só com a matriz.",
    },
    {
      q: "A Nix tem custo extra?",
      a: `Não. A Nix Consultora já vem no Profissional e a Nix Assistente no Equipe, com um limite de uso por dia. Nos ${FREE_DAYS} dias grátis, a Consultora aparece nos ${PRO_DAYS} dias do Profissional, e a Assistente nos ${TRIAL_DAYS} dias do Equipe, com até ${NIX_TRIAL_DAILY_USES} pedidos por dia.`,
    },
    { q: "Posso cancelar quando quiser?", a: "Sim, sem multa." },
  ],
};

export const LANDING_CLOSING = {
  letter: "?",
  tag: "Última pergunta",
  title: ["Quanto tempo você quer ", "continuar perdendo", " com faltas e mensagens?"] as Marked,
  cta: "Começar grátis",
  micro: LANDING_MICRO,
  nix: "Sua agenda organizada. E a Nix do seu lado quando você precisar.",
};

export const LANDING_FOOTER = {
  copyright: (year: number) => `© ${year} Genix Agenda™. Todos os direitos reservados.`,
  ariaLabel: "Links institucionais",
  links: [
    { href: "/termos", label: "Termos de Uso", testid: "link-rodape-termos" },
    { href: "/privacidade", label: "Privacidade", testid: "link-rodape-privacidade" },
  ],
  contact: "Contato",
};

/** Chave do sessionStorage: o hero guarda o e-mail/WhatsApp e o /cadastro pré-preenche (sem URL) */
export const SIGNUP_PREFILL_KEY = "genix:cadastro-contato";
