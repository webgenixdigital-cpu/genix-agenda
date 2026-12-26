// =====================================================================
// COPY DA LANDING PAGE ("/") — telas do painel (22/12/2026) e campanha de lançamento com a Nix no começo (26/12)
// Todo texto da página mora aqui; os componentes em src/components/landing só desenham.
// Sem classes do Tailwind neste arquivo (a pasta não entra no `content` do Tailwind).
// Preços NÃO ficam aqui: vêm da tabela plans (getPublicPlans, migrations 28a/28b/52)
// e o preço de lançamento de launch_offer() (getLaunchOffer, migration 53).
// =====================================================================

import { FREE_DAYS, NIX_TRIAL_DAILY_USES, PLAN_PROMISE, planTag } from "@/content/planos";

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
    { href: "#nix", label: "Nix", testid: "link-nav-nix", novo: true },
    { href: "#sistema", label: "Por dentro", testid: "link-nav-recursos" },
    { href: "#planos", label: "Planos", testid: "link-nav-planos" },
    { href: "#indique", label: "Indique e ganhe", testid: "link-nav-indique" },
    { href: "#duvidas", label: "Dúvidas", testid: "link-nav-duvidas" },
  ],
  // “Encontrar um espaço” saiu da landing (14/12): volta quando houver base maior de clientes pelo país
  login: { href: "/admin/login", label: "Entrar" },
  signup: { href: "/cadastro", label: "Começar grátis" },
};

/** Microgarantias do hero e do fechamento (106: 7 dias grátis com a Nix Assistente) */
const LANDING_MICRO = ["Sem cartão", `${FREE_DAYS} dias grátis`, "Nix Assistente liberada"];

export const LANDING_HERO = {
  title: ["Você atende. ", "A Nix cuida da agenda", "."] as const,
  lead: "Peça por voz ou texto: ela agenda, remarca, registra pagamentos e responde sobre o seu dia. Sua agenda cheia, sem viver no WhatsApp.",
  inputPlaceholder: "Seu e-mail ou WhatsApp",
  cta: `Teste ${FREE_DAYS} dias grátis`,
  micro: LANDING_MICRO,
  /** ilustração ao lado do título (nomes fictícios na agenda) */
  art: {
    alt: "Nix, a assistente da Genix Agenda, com a agenda da semana aberta, ao lado de uma cabeleireira, um barbeiro, uma esteticista e uma manicure",
  },
};

export const LANDING_NICHES = ["Salões", "Barbearias", "Manicures", "Estética", "Sobrancelha e cílios", "Massoterapia", "Tatuagem", "Personal trainer"];

/** As telas do painel (22/12, protótipo aprovado): mockups em public/landing, com dados fictícios (Studio Aurora) */
export const LANDING_TOUR = {
  title: "É assim que o seu dia aparece na tela",
  lead: "Estas são as telas do painel, no celular que você já usa. O que precisa de atenção vem primeiro e o resto fica a um toque.",
  alt: "Três celulares com o painel do Genix Agenda: Lembretes, Início e Financeiro, com a Nix ao lado",
};

/** Agenda em destaque (22/12, pedido do Leonardo): o dia, o calendário do mês e o dia aberto pelo calendário */
export const LANDING_AGENDA = {
  title: "A agenda que você abre o dia inteiro",
  lead: "É a tela mais usada do sistema. Você bate o olho e sabe quem vem, quem já chegou e onde ainda cabe mais um.",
  screensLabel: "Telas da Agenda",
  screens: [
    {
      image: "/landing/agenda-dia.webp",
      alt: "Agenda do dia no celular, com atendimentos concluído, em andamento, encaixe e pacote, cada um com sua cor",
      title: "O dia, em ordem",
      text: "Horário, cliente, serviço e valor em cada card. As cores mostram quem está em atendimento, quem é pacote e quem é encaixe.",
    },
    {
      image: "/landing/agenda-mes.webp",
      alt: "Calendário do mês no celular, com pontos coloridos e o número de atendimentos de cada dia, e a Nix apontando para um calendário",
      title: "O mês, de uma vez",
      text: "Cada dia mostra quantos atendimentos tem e em que situação estão. Folgas e feriados bloqueados ficam em cinza.",
    },
    {
      image: "/landing/agenda-aberto.webp",
      alt: "Dia 13 de janeiro aberto a partir do calendário, com a lista de atendimentos confirmados e o botão Novo agendamento",
      title: "Qualquer dia, em um toque",
      text: "Toque na data e veja a lista completa. Dali mesmo você agenda, conclui ou remarca.",
    },
  ],
  plan: `Agenda e calendário: ${planTag("agenda")} · Encaixe, bloqueios e pacotes: ${planTag("encaixe")}`,
};

/** Dores: cada uma leva à tela que resolve */
export const LANDING_PAINS = {
  title: "Qual destas cenas aconteceu com você nesta semana?",
  lead: "Toque na sua e veja a tela que resolve.",
  items: [
    { href: "#lembretes", title: "Cliente que não aparece", text: "Ela marcou, você reservou o horário e ela não veio, sem avisar.", link: "Ver Lembretes" },
    { href: "#vitrine", title: "WhatsApp até meia-noite", text: "“Tem horário sábado?” Responder um por um rouba sua noite.", link: "Ver a vitrine" },
    { href: "#dinheiro", title: "Pagamento que ficou para depois", text: "“Te pago na próxima.” E ninguém lembra quanto era nem de quando.", link: "Ver Em aberto" },
    { href: "#preco-certo", title: "Quanto sobrou no mês?", text: "Caderno, planilha e Pix misturados. Você não sabe se lucrou.", link: "Ver Preço certo" },
  ],
};

export const LANDING_CALC = {
  title: "Quanto dinheiro sai pela porta a cada falta?",
  missesLabel: "Faltas por semana",
  priceLabel: "Valor médio do atendimento (R$)",
  resultLabel: "Você deixa de ganhar por ano",
  perMonth: "por mês",
  defaultMisses: 2,
  defaultPrice: 80,
  weeksPerYear: 52,
};

/** Uma tela por função: pergunta-chave, texto, itens [destaque, explicação] e etiqueta do plano (planos.ts) */
export const LANDING_SCREENS = {
  inicio: {
    id: "inicio",
    image: "/landing/inicio.webp",
    alt: "Tela Início no celular, com ações rápidas e o quadro Precisa de você, e a Nix apontando para um calendário",
    q: "Por onde você começa o dia?",
    title: "Abra o Início e saiba o que fazer agora",
    text: "Em vez de procurar em conversas e cadernos, você vê uma lista curta do que está esperando por você.",
    items: [
      ["Precisa de você:", "pedidos a confirmar, pagamentos a registrar e lembretes de amanhã."],
      ["Ações rápidas:", "agendar, cadastrar, receber ou lembrar com um toque."],
      ["Em atendimento:", "quem está na cadeira e até que horas."],
    ],
    plan: planTag("agenda"),
  },
  lembretes: {
    id: "lembretes",
    image: "/landing/lembretes.webp",
    alt: "Tela Lembretes no celular, com a fila de amanhã e a lista de clientes já lembrados, e a Nix com um sinal de confirmado",
    q: "Quantos clientes faltaram este mês?",
    title: "Lembre todo mundo de amanhã sem digitar nada",
    text: "A mensagem já vem pronta, com nome, serviço e horário. Você só acompanha quem já foi lembrado.",
    items: [
      ["Fila da véspera:", "toque em Enviar lembrete e o WhatsApp abre com o texto pronto."],
      ["WhatsApp automático:", "confirmação, véspera e aviso antes do horário saem do seu número, das 8h às 20h."],
      ["Retornos:", "quem já está na hora de voltar aparece na mesma tela."],
    ],
    plan: `Fila: ${planTag("lembretes")} · Automático e retornos: ${planTag("whatsapp")}`,
  },
  vitrine: {
    id: "vitrine",
    image: "/landing/config.webp",
    alt: "Tela Configurações no celular, com cards de perfil, link da vitrine, horários e Nix atendente, e a Nix falando ao lado",
    q: "Quantos pedidos de horário chegam depois das 22h?",
    title: "Deixe a vitrine atendendo do seu jeito",
    text: "Você ajusta uma vez, em cards simples, e o cliente agenda sozinho a qualquer hora.",
    items: [
      ["Link da vitrine:", "um endereço com o nome do seu espaço, serviços, preços e só os horários livres."],
      ["Confirmação online:", "tudo automático, só clientes recorrentes ou tudo manual."],
      ["Avaliações no Google:", "envie o pedido de avaliação depois do atendimento."],
      ["Nix atendente:", "responde seus clientes na vitrine e manda o pedido para você confirmar. É um adicional opcional."],
    ],
    plan: planTag("vitrine"),
  },
};
export type LandingScreen = { id: string; image: string; alt: string; q: string; title: string; text: string; items: string[][]; plan: string };

export const LANDING_MONEY = {
  title: "Do pagamento esquecido ao saldo do mês",
  open: {
    image: "/landing/cliente.webp",
    alt: "Ficha da cliente no celular, com o quadro Em aberto e o botão Receber R$ 240,00",
    q: "Quem ainda está devendo?",
    title: "A ficha mostra o que está em aberto",
    text: "Atendimentos e pacotes não pagos ficam somados na ficha do cliente. Marque os itens, toque em Receber e o valor entra no caixa.",
    plan: planTag("financeiro"),
  },
  finance: {
    image: "/landing/financeiro.webp",
    alt: "Tela Financeiro no celular, com os cards Preço certo, Caixa, Faturamento, Contador e Metas",
    q: "Quanto entrou de verdade?",
    title: "O Financeiro junta tudo num lugar só",
    text: "Caixa do dia, entradas e saídas do mês, limite do seu enquadramento, metas e o relatório pronto para o contador.",
    plan: `${planTag("financeiro")} · Metas: ${planTag("metas")}`,
  },
};

export const LANDING_PRICE = {
  title: "Você cobra o preço certo ou o preço do vizinho?",
  lead: "O Preço certo mostra quanto cobrar, quanto custa e quanto sobra em cada serviço.",
  alt: "Duas telas do Preço certo: margem dos atendimentos e base do cálculo, com a Nix pensando entre elas",
  steps: [
    { title: "Veja quanto sobrou", text: "Receita dos atendimentos menos o custo do material. A margem do mês aparece em reais e em porcentagem.", plan: planTag("custo") },
    { title: "Conte seus custos", text: "Aluguel, pró-labore e horas trabalhadas viram o custo de cada hora sua. Taxas da maquininha e comissão entram na conta.", plan: planTag("calculadora") },
    { title: "Descubra o preço", text: "A calculadora sugere quanto cobrar e avisa qual serviço está saudável, com margem baixa ou dando prejuízo.", plan: planTag("calculadora") },
  ],
};

export const LANDING_MORE = {
  title: "E o que mais vem junto",
  items: [
    { title: "Encaixe sobreposto", text: "Atenda outro cliente enquanto a química age.", plan: planTag("encaixe") },
    { title: "Recorrência", text: "O cliente fixo já sai com os próximos horários marcados.", plan: planTag("recorrencia") },
    { title: "Pacotes e combos", text: "Venda sessões com preço fechado. O saldo baixa sozinho.", plan: planTag("pacotes") },
    { title: "Ficha do cliente", text: "Histórico, aniversário e observações sempre à mão.", plan: planTag("agenda") },
    { title: "Cartão de visita", text: "Seu link com serviços, preços e botão do WhatsApp.", plan: "Básico" },
    { title: "Equipe e comissões", text: "Acesso para cada profissional e a estimativa de ganhos de cada um.", plan: planTag("comissoes") },
  ],
};

/** A Nix logo depois do hero (campanha, 26/12): um dia com ela e a Nix de cada plano. Nomes, datas e valores fictícios. */
export const LANDING_NIX = {
  title: "Um dia de trabalho com a Nix",
  lead: "Escreva ou fale, como você falaria com alguém da equipe. Toque num momento do dia e veja a conversa.",
  cta: `Conhecer a Nix: ${FREE_DAYS} dias grátis`,
  plansTitle: "A Nix de cada plano",
  day: {
    label: "Momentos do dia com a Nix",
    voiceLabel: "Pedido por voz:",
    moments: [
      {
        id: "manha",
        time: "8h",
        title: "Antes de abrir",
        text: "Você pergunta e ela consulta a sua agenda na hora.",
        voice: false,
        you: "Quem eu atendo hoje?",
        pose: "ajuda",
        nix: "Hoje são 5 atendimentos. O primeiro é a Ana S., às 9h, para corte. Falta confirmar a Paula R., às 16h.",
        card: null,
      },
      {
        id: "voz",
        time: "11h20",
        title: "Com as mãos ocupadas",
        text: "Fale o pedido. Ela confere se o horário está livre e prepara o agendamento.",
        voice: true,
        you: "Agenda a Júlia sexta às 15h para manicure.",
        pose: "ouvindo",
        nix: "Sexta às 15h está livre com a Carla.",
        card: { summary: "Agendar Júlia M. · Manicure · sex 15/01 às 15:00 · com Carla · R$ 45,00", button: "Confirmar", alert: false },
      },
      {
        id: "remarcar",
        time: "14h10",
        title: "Quando o cliente muda o dia",
        text: "Ela acha o agendamento, confere o novo horário e deixa a troca pronta.",
        voice: false,
        you: "Passa a Paula de hoje para amanhã às 10h.",
        pose: "agenda",
        nix: "Amanhã às 10h está livre. Confira a mudança:",
        card: { summary: "Remarcar Paula R. · Escova: de qua 13/01 16:00 para qui 14/01 às 10:00 · com Carla", button: "Confirmar", alert: false },
      },
      {
        id: "fechar",
        time: "18h40",
        title: "Na hora de fechar",
        text: "Atendimento concluído e valor no caixa, com um pedido só.",
        voice: true,
        you: "Conclui a Ana, ela pagou no Pix.",
        pose: "confirmando",
        nix: "Preparei a conclusão da Ana:",
        card: { summary: "Concluir Ana S. · Corte · qua 13/01 às 09:00 · lançar R$ 80,00 no Pix", button: "Sim, concluir e lançar R$ 80,00", alert: true },
      },
    ],
  },
  plans: [
    {
      id: "basico",
      pose: "pausada",
      plano: "Básico",
      nome: "Nix descansando",
      texto: "Acorda quando você passa para o Profissional ou o Equipe.",
    },
    {
      id: "consultora",
      pose: "ajuda",
      plano: planTag("nix"),
      nome: "Nix Consultora",
      texto: "Tira dúvidas e consulta as informações do seu espaço, sem mudar nada.",
    },
    {
      id: "assistente",
      pose: "agenda",
      plano: planTag("nixAssistente"),
      nome: "Nix Assistente",
      texto: "Agenda, remarca, conclui, registra pagamentos e cadastra clientes, também por voz.",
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
  selo: "Quem você conhece que também vive no WhatsApp?",
  title: "Indique quem você conhece e pague menos na sua mensalidade",
  text: "Sem limite de indicações. Os créditos se acumulam e você acompanha tudo no painel.",
  steps: [
    { n: "1", title: "Copie o seu link", text: "Ele fica no painel, em Assinatura, pronto para mandar pelo WhatsApp." },
    { n: "2", title: "O espaço cria a conta", text: `Começa com os ${FREE_DAYS} dias grátis, como você.` },
    { n: "3", title: "Você ganha crédito", text: "Quando ele pagar a 1ª mensalidade, sua próxima cobrança fica menor, ou sai 1 mês grátis." },
  ],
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
      q: "O cliente consegue agendar sozinho pelo meu link?",
      a: `Sim. A vitrine com agendamento online 24h vem no Profissional e no Equipe, e fica liberada nos ${FREE_DAYS} dias grátis. No Básico, seu link é um cartão de visita: o cliente vê serviços, preços e avaliações e chama você pelo botão do WhatsApp.`,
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
      a: `A Nix Consultora já vem no Profissional e a Nix Assistente no Equipe, com um limite de uso por dia. Nos ${FREE_DAYS} dias grátis, a Nix Assistente já está liberada, com até ${NIX_TRIAL_DAILY_USES} pedidos por dia. A Nix atendente, que responde seus clientes na vitrine, é um adicional opcional.`,
    },
    { q: "Posso cancelar quando quiser?", a: "Sim, sem multa." },
  ],
};

export const LANDING_CLOSING = {
  title: "Quanto tempo você quer continuar perdendo com faltas e mensagens?",
  alt: "Celular com a tela Início e a Nix comemorando",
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
