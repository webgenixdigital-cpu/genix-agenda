// Textos da Nix (assistente): janela, erros e limites. Ajuda da tela: ajuda.ts → "nix".
import { FREE_DAYS, NIX_TRIAL_DAILY_USES, planTag } from "@/content/planos";

export const NIX_TEXT = {
  titulo: "Nix",
  subtitulo: "Sua assistente da agenda no Genix Agenda.",
  // 95: níveis
  nivelNome: { consultora: "Nix Consultora", assistente: "Nix Assistente" },
  // balão ao lado da personagem (1 vez por dia por navegador)
  balao: "Oi, eu sou a Nix! Sou a assistente da sua agenda. Se tiver alguma dúvida, é só me chamar.",
  boasVindas:
    "Oi! Eu sou a Nix. Pergunte como fazer qualquer coisa no sistema. Por enquanto eu ainda não vejo a agenda nem o caixa do seu espaço.",
  sugestoes: [
    "Como cadastro o almoço como bloqueio?",
    "Como funciona o pagamento “Escolher depois”?",
    "O que muda entre o Profissional e o Equipe?",
  ],
  // Fase 2 (consultas ligadas)
  boasVindasConsultas:
    "Oi! Eu sou a Nix. Posso consultar a agenda, os horários livres, os clientes, as pendências e as metas, e tirar dúvidas do sistema. Aqui eu só consulto: não agendo nem altero nada.",
  sugestoesConsultas: [
    "Quem eu atendo hoje?",
    "Tem horário livre amanhã à tarde?",
    "Quem está com pagamento pendente?",
  ],
  // Fase 3 (ações com confirmação; só a matriz dos espaços piloto)
  boasVindasAcoes:
    "Oi! Eu sou a Nix. Posso consultar a agenda, os clientes, as pendências e as metas, e também preparar agendamentos, remarcações, confirmações, cadastros de cliente, cancelamentos, conclusões, pagamentos e bloqueios de horário. Nada é feito sem o seu toque em Confirmar.",
  sugestoesAcoes: [
    "Quem eu atendo hoje?",
    "Tem horário livre amanhã à tarde?",
    "Quais agendamentos estão a confirmar?",
  ],
  acao: {
    titulo: "Confirme para eu fazer",
    tituloAlto: "Atenção: confira antes de confirmar",
    avisarWhatsapp: "Avisar pelo WhatsApp",
    confirmar: "Confirmar",
    cancelar: "Cancelar",
    valeAte: (hora: string) => `Vale até ${hora}.`,
    feito: "Feito",
    cancelado: "Cancelado. Nada foi alterado.",
    vencido: "Este cartão venceu. Peça de novo à Nix.",
    verNaTela: "Ver na tela",
    // linha que vai no histórico para o modelo saber o que aconteceu com o cartão
    historico: (resumo: string, status: string) => `[Cartão: ${resumo} — ${status}]`,
  },
  resumoTitulo: "Hoje",
  resumoLinha: (r: {
    atendimentos: number;
    concluidos: number;
    emAtendimento: number;
    proximo: { inicio: string | null; cliente: string; servico: string | null } | null;
    aConfirmar: number;
    pagamentosPendentes: number;
  }) => {
    const partes = [
      r.atendimentos === 0 ? "Nenhum atendimento" : r.atendimentos === 1 ? "1 atendimento" : `${r.atendimentos} atendimentos`,
    ];
    if (r.concluidos) partes.push(r.concluidos === 1 ? "1 concluído" : `${r.concluidos} concluídos`);
    if (r.emAtendimento) partes.push(`${r.emAtendimento} em atendimento`);
    if (r.proximo) partes.push(`próximo às ${r.proximo.inicio}: ${r.proximo.cliente}${r.proximo.servico ? ` (${r.proximo.servico})` : ""}`);
    if (r.aConfirmar) partes.push(r.aConfirmar === 1 ? "1 a confirmar" : `${r.aConfirmar} a confirmar`);
    if (r.pagamentosPendentes)
      partes.push(r.pagamentosPendentes === 1 ? "1 pagamento pendente" : `${r.pagamentosPendentes} pagamentos pendentes`);
    return partes.join(" · ") + ".";
  },
  pensando: "A Nix está pensando…",
  placeholder: "Escreva sua dúvida…",
  rodape: "A Nix pode errar. Não envie senhas nem dados pessoais de clientes.",
  faixaTeste: (ate: string) => `Nix liberada no teste até ${ate}, com algumas perguntas por dia.`,
  // 95: teste = Assistente nos primeiros dias, depois Consultora
  faixaTesteAssistente: (ate: string) =>
    `Nix Assistente liberada no teste até ${ate}, com até ${NIX_TRIAL_DAILY_USES} pedidos por dia: ela consulta e prepara as tarefas da agenda para você.`,
  faixaTesteConsultora: (ate: string) =>
    `Até ${ate}, a Nix fica como Consultora, com algumas perguntas por dia. A Nix Assistente, que executa as tarefas, é do plano Equipe.`,
  faixaConsultora: "Quer que a Nix execute as tarefas da agenda por você? A Nix Assistente vem no plano Equipe.",
  verPlanos: "Ver planos",
  usosRestantes: (n: number) => (n === 1 ? "Resta 1 pedido hoje." : `Restam ${n} pedidos hoje.`),
  continuarEquipe: "Continue com o plano Equipe",
  // 4b: comando de voz (Assistente) e resposta falada (voz do próprio aparelho)
  voz: {
    gravar: "Falar com a Nix",
    parar: "Parar e enviar",
    gravando: (s: number) => `Gravando… ${s}s. Toque de novo para enviar.`,
    transcrevendo: "Ouvindo o seu pedido…",
    ouvir: "Ouvir resposta",
    pararOuvir: "Parar",
    dica: "Toque no microfone e fale o pedido (até 60 segundos). O áudio não é guardado.",
  },
  aviso80: (pct: number) =>
    `A Nix já usou ${Math.min(Math.round(pct), 100)}% do limite deste mês. Quando chegar a 100%, ela pausa até o dia 1º.`,
} as const;

export const NIX_ERRORS = {
  desligada: "A Nix está desligada no momento.",
  plano: "A Nix está disponível a partir do plano Profissional.",
  acoesSoAssistente: "Executar tarefas pela Nix é da Nix Assistente, no plano Equipe. Faça pela tela.",
  semPermissao: "Seu acesso não inclui a Nix.",
  pergunta: (max: number) => `Escreva uma pergunta de até ${max} caracteres.`,
  usosHoje: (n: number, teste = false) =>
    teste
      ? `Você usou a Nix ${n} ${n === 1 ? "vez" : "vezes"} hoje. Neste período do teste, são ${n} por dia; amanhã tem mais.`
      : `O espaço usou os ${n} pedidos de hoje da Nix. Amanhã tem mais; todas as funções continuam nas telas normalmente.`,
  teto:
    "A Nix atingiu o limite de uso deste mês e volta no dia 1º. Enquanto isso, todas as funções continuam nas telas normalmente.",
  muitasPerguntas: "Você mandou muitas perguntas seguidas. Espere 1 minuto e tente de novo.",
  ocupada: "A Nix está recebendo muitas perguntas agora. Tente de novo em 1 minuto.",
  falhou: "A Nix não conseguiu responder agora. Tente de novo em instantes.",
  semResposta: "A Nix não conseguiu responder essa. Tente perguntar de outro jeito.",
  recusou: "Essa a Nix não pode responder. Pergunte sobre o uso do Genix Agenda.",
  cortada: "(A resposta ficou longa e foi cortada. Peça “continue” ou pergunte por partes.)",
  conexao: "Sem conexão. Confira a internet e tente de novo.",
  indisponivel: "Não foi possível falar com a Nix agora. Tente de novo em instantes.",
  // 4b
  vozSoAssistente: "O comando de voz é da Nix Assistente, no plano Equipe. Escreva a sua pergunta.",
  vozDesligada: "O comando de voz está desligado no momento. Escreva a sua pergunta.",
  vozAudio: "O áudio não chegou certo. Grave de novo (até 60 segundos).",
  vozVazio: "A Nix não entendeu o áudio. Fale mais perto do microfone ou escreva a pergunta.",
  vozFalhou: "A Nix não conseguiu ouvir o áudio agora. Tente de novo ou escreva a pergunta.",
  microfone: "Sem acesso ao microfone. Libere o microfone para este site nas permissões do navegador.",
  semMicrofone: "Este navegador não grava áudio. Escreva a sua pergunta.",
} as const;

/**
 * 4c: destaque da Nix (landing, cadastro, Início). Planos vêm de planos.ts (planTag), nunca fixos aqui.
 */
export const NIX_PROMO = {
  kicker: "Conheça a Nix",
  title: "Duas formas de ter a Nix no seu espaço",
  lead: "A Nix conhece o seu espaço: tira dúvidas, consulta a agenda e, no plano Equipe, faz as tarefas por você. É só escrever ou falar.",
  exemplo: {
    pedido: "Nix, agenda a Ana amanhã às 10h para escova.",
    resposta: "Prontinho para conferir: Ana, amanhã às 10h, escova. Toque em Confirmar e eu agendo.",
  },
  niveis: [
    {
      id: "consultora",
      pose: "ajuda",
      nome: "Nix Consultora",
      plano: planTag("nix"),
      texto: "Responde dúvidas de uso e consulta os dados do seu espaço, sem mudar nada.",
      itens: ["“Quem eu atendo amanhã?”", "“Quais horários tenho livres na sexta?”", "“Quem está com pagamento pendente?”"],
    },
    {
      id: "assistente",
      pose: "agenda",
      nome: "Nix Assistente",
      plano: planTag("nixAssistente"),
      texto: "Tudo da Consultora e, além disso, executa as tarefas da agenda, também por comando de voz.",
      itens: [
        "Agenda, remarca, confirma e cancela",
        "Conclui atendimentos e registra pagamentos",
        "Cadastra clientes e bloqueia horários",
        "Pedidos por voz e resposta falada",
      ],
    },
  ],
  seguranca: "Nada muda sem você: cada tarefa aparece num cartão e só acontece com o seu toque em Confirmar.",
  /** bloco em destaque da landing: [título, texto] */
  segurancaDestaque: [
    "Nada muda sem você",
    "Cada tarefa aparece num cartão com o resumo e só acontece com o seu toque em Confirmar. A Nix só vê os dados do seu espaço.",
  ] as const,
  teste: `Nos ${FREE_DAYS} dias grátis, a Nix Assistente trabalha por você desde o cadastro, com até ${NIX_TRIAL_DAILY_USES} pedidos por dia.`,
  cadastro: `A Nix Assistente trabalha por você nos ${FREE_DAYS} dias grátis, com até ${NIX_TRIAL_DAILY_USES} pedidos por dia: agenda, remarca, confirma e responde sobre o seu dia, até por voz.`,
  /** card do Início (pequeno desde 19/12: nível + “Falar com a Nix”; perguntas, atalhos e voz ficam na conversa) */
  inicio: {
    falar: "Falar com a Nix",
    // Grátis e Básico: a Nix aparece descansando; ao toque, avisa que precisa mudar de plano
    descansandoTitulo: "A Nix está descansando",
    acordar: "Acordar a Nix",
    descansandoFala:
      "Oi! Estou descansando. Para eu trabalhar com você, mude para o Profissional, onde eu consulto a sua agenda, ou para o Equipe, onde eu também faço as tarefas.",
    descansandoFalaRecepcao:
      "Oi! Estou descansando. Eu volto a trabalhar quando o espaço passar para o Profissional ou o Equipe.",
    verPlanos: "Ver planos",
  },
} as const;

/** 4c: evento para abrir a Nix de outro lugar da tela (card do Início) */
export const NIX_OPEN_EVENT = "genix:nix-abrir";

/** O que o card do Início pede ao abrir a Nix: perguntar já, deixar o pedido escrito ou gravar a voz */
export type NixOpenDetail = { pergunta?: string; rascunho?: string; gravar?: boolean };

/** A Nix terminou uma resposta: o card dos primeiros passos confere de novo no servidor */
export const NIX_ANSWERED_EVENT = "genix:nix-respondeu";

/** Primeiro acesso com a Nix no Início (período grátis): quatro passos, regras em lib/nix/first-steps.ts */
export const NIX_FIRST_STEPS = {
  contaCriada: "Boas-vindas! Sua conta está criada.",
  titulo: (nome?: string) => `Oi${nome ? `, ${nome}` : ""}! Eu sou a Nix, sua assistente.`,
  texto: "Vou mostrar, na sua própria agenda, o que eu faço por você no dia a dia.",
  progresso: (feitos: number, total: number) => `${feitos} de ${total} passos feitos`,
  servicos: {
    titulo: "Prepare os seus serviços",
    texto: "Eu preciso deles para agendar. Comece pelos sugeridos e ajuste os preços depois.",
    botao: "Adicionar sugeridos",
    outro: "Cadastrar os meus",
  },
  agendar: {
    titulo: "Peça um agendamento",
    texto: "O pedido já vem escrito: complete com o WhatsApp e envie. Para testar, use o seu próprio número. Eu preparo o cartão e você confirma.",
    botao: "Pedir um agendamento",
    bloqueado: "Libera assim que houver um serviço cadastrado.",
    textoPet: "Para agendar, eu preciso de um tutor com o pet cadastrado, com porte e pelagem.",
    botaoPet: "Cadastrar tutor e pet",
  },
  dia: { titulo: "Pergunte sobre o seu dia", texto: "Eu consulto a agenda e respondo na hora." },
  voz: {
    titulo: "Fale em vez de digitar",
    texto: "Toque, permita o microfone e diga, por exemplo: “Tenho horário livre amanhã à tarde?”. Toque de novo para enviar.",
    botao: "Falar com a Nix",
  },
  /** o pedido termina no WhatsApp, que a pessoa completa */
  rascunho: (servico: string, quando: string | null) => `Agende a Ana ${quando ?? "amanhã às 10:00"} para ${servico}. WhatsApp: `,
  rascunhoPet: (servico: string, pet: string, tutor: string | null, quando: string | null) =>
    `Agende ${servico} para o pet ${pet}${tutor ? `, tutor ${tutor}` : ""}, ${quando ?? "amanhã às 10:00"}.`,
  pergunta: (dia: string) => `Quem eu atendo ${dia}?`,
  rodape: `São até ${NIX_TRIAL_DAILY_USES} pedidos por dia no período grátis. Nada muda na agenda sem o seu toque em Confirmar.`,
  pular: "Pular e ir para a configuração",
  fimTitulo: "Pronto! Já estamos trabalhando juntos.",
  fimTexto: "É só me chamar no canto da tela, de qualquer página do painel.",
  continuar: "Continuar para a configuração",
} as const;

/**
 * Nix atendente (103): adicional que atende o cliente final na vitrine. Preço vem do banco
 * (addon_offer); o teto interno de uso NUNCA aparece nos textos (decisão de 18/12).
 */
const dataBR = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(new Date(iso));

export const NIX_ATENDENTE_TEXT = {
  title: "Nix atendente",
  pitch:
    "A Nix atende seus clientes na sua vitrine: tira dúvidas sobre serviços e preços, mostra os horários livres e manda o pedido de agendamento para você confirmar no Início.",
  bullets: [
    "Funciona 24 horas, direto no seu link.",
    "Todo pedido chega aguardando a sua confirmação.",
    "Ela só usa o que já está na sua vitrine: nunca vê seus clientes nem o seu caixa.",
  ],
  price: (v: string) => `${v} por mês, no cartão de crédito`,
  promo: {
    kicker: "Adicional · Nix atendente",
    headline: "Seus clientes atendidos na hora, mesmo enquanto você trabalha.",
    perDay: "por dia",
    monthly: (v: string) => `${v} por mês, no cartão de crédito. Cancele quando quiser.`,
    highlights: [
      { title: "Atende 24 horas", text: "Responde dúvidas sobre serviços, preços e endereço na hora, até de madrugada." },
      { title: "Só horários livres de verdade", text: "Consulta a sua agenda e oferece apenas o que está livre, sem conflito." },
      { title: "Pedido pronto para você", text: "Monta o pedido com serviço, dia e horário e manda para você confirmar." },
    ],
  },
  basicNote: "No plano Básico seu link continua como cartão de visita; a Nix é quem recebe os pedidos.",
  needsPaidPlan: "Disponível para quem tem um plano pago (Básico, Profissional ou Equipe).",
  contract: "Contratar a Nix atendente",
  contractConfirm: (v: string) =>
    `A cobrança de ${v} por mês vem no cartão, separada do seu plano. Você vai para a página de pagamento; assim que for aprovada, a Nix começa a atender na sua vitrine.`,
  waiting: "Aguardando o pagamento",
  waitingText: "Assim que o pagamento for aprovado, a Nix começa a atender na sua vitrine.",
  openInvoice: "Abrir pagamento",
  giveUp: "Desistir",
  active: "Atendendo na sua vitrine",
  renews: (iso: string) => `Renova em ${dataBR(iso)}.`,
  sleeping: "A Nix está descansando",
  sleepingText: (renew: string | null) =>
    `As conversas deste ciclo acabaram. Ela volta sozinha na renovação${renew ? ` (${dataBR(renew)})` : ""} ou agora, com uma recarga.`,
  recharge: (v: string) => `Recarga de ${v}`,
  rechargeCard: "Pagar no cartão",
  rechargeCardConfirm: (v: string) =>
    `Cobrar ${v} agora no cartão da sua assinatura da Nix atendente? Se não houver cartão salvo, abrimos a página de pagamento.`,
  rechargePaid: (last4: string | null) => `Recarga paga${last4 ? ` no cartão final ${last4}` : ""}. A Nix já voltou a atender.`,
  rechargeProcessing: "Recarga enviada ao cartão. Assim que for aprovada, a Nix volta a atender.",
  rechargePix: "Pagar no Pix",
  rechargePending: "Recarga aguardando pagamento",
  overdue: "Pagamento da Nix atendente em aberto",
  overdueText: "Enquanto o pagamento não for aprovado, a Nix fica descansando na sua vitrine.",
  cancelled: (iso: string) => `Cancelada. A Nix atende até ${dataBR(iso)}.`,
  cancelledUntil: (iso: string) => `Cancelada. A Nix atende até ${dataBR(iso)} e não há novas cobranças.`,
  cancelledNow: "Cancelada. Não há novas cobranças.",
  courtesy: "Cortesia da Genix",
  cancelNowConfirm: "Cancelar a Nix atendente? O pagamento em aberto deixa de ser cobrado e a Nix sai da sua vitrine.",
  cancel: "Cancelar a Nix atendente",
  cancelConfirm: "Cancelar a Nix atendente? Ela continua atendendo até o fim do mês já pago e não há novas cobranças.",
  switchLabel: "A Nix atende na minha vitrine",
  switchOff: "Desligada: a vitrine fica como antes, sem a Nix. A cobrança continua; para parar de pagar, cancele.",
  /** Configurações → Nix atendente (etapa 4): situação e botão que leva à Assinatura */
  settings: {
    summary: {
      "sem-adicional": "Não contratada",
      aguardando: "Aguardando pagamento",
      vencida: "Pagamento em aberto",
      dormente: "Descansando",
      atendendo: "Atendendo na vitrine",
      desligada: "Desligada",
      indisponivel: "Precisa de um plano pago",
    },
    note: {
      "sem-adicional": "A Nix atendente é um adicional contratado à parte do seu plano.",
      aguardando: "Assim que o pagamento for aprovado, a Nix começa a atender na sua vitrine.",
      vencida: "Ligada, mas descansando: há um pagamento em aberto.",
      dormente: "Ligada, mas descansando. Volta sozinha na renovação ou agora, com uma recarga.",
      atendendo: "Ligada: o botão “Tirar dúvidas com a Nix” aparece na sua vitrine.",
      desligada: "Ligada na sua vitrine.",
      indisponivel: "Ligada, mas parada: ela só atende com um plano pago (Básico, Profissional ou Equipe).",
    },
    cta: {
      "sem-adicional": "Conhecer a Nix atendente",
      aguardando: "Abrir pagamento",
      vencida: "Resolver o pagamento",
      dormente: "Comprar recarga",
      atendendo: "Ver cobrança",
      desligada: "Ver cobrança",
      indisponivel: "Ver planos",
    },
  },
  errors: {
    onlyOwner: "Somente o dono do espaço pode contratar ou cancelar a Nix atendente.",
    unavailable: "A Nix atendente ainda não está disponível. Tente de novo em breve.",
    needsPaidPlan: "A Nix atendente é para quem tem um plano pago (Básico, Profissional ou Equipe). Assine um plano primeiro.",
    courtesy: "Este espaço tem a Nix atendente como cortesia da Genix.",
    alreadyActive: "A Nix atendente já está contratada.",
    alreadyPending: "Já existe um pagamento da Nix atendente aguardando. Abra o pagamento ou desista para começar de novo.",
    stillValid: "A Nix atendente ainda vale até o fim do mês pago. Depois dessa data você pode contratar de novo.",
    noCustomer: "Não encontramos os dados de cobrança do espaço. Fale com a Genix para contratar.",
    noInvoice: "Não há pagamento em aberto da Nix atendente.",
    notContracted: "A Nix atendente não está contratada neste espaço.",
    chooseMethod: "Escolha cartão ou Pix.",
    generic: "Não foi possível concluir agora. Tente de novo em instantes.",
  },
} as const;

/** Nix atendente NA VITRINE (103, etapa 3): textos para o cliente final. Nunca citar limites internos. */
export const NIX_VITRINE_TEXT = {
  button: "Tirar dúvidas com a Nix",
  title: "Nix, atendente I.A.",
  subtitle: (name: string) => `À sua disposição em ${name}: dúvidas, horários e pedidos.`,
  /** recepção ao abrir a vitrine (pedido de 22/12): cordial, explica a ajuda e deixa a pessoa à vontade */
  welcome: {
    title: "Olá! Que bom receber você aqui.",
    intro: (name: string) => `Sou a Nix, atendente I.A. de ${name}.`,
    offer:
      "Você pode fazer o seu pedido comigo: tiro suas dúvidas, mostro os horários livres e ajudo você a montar o pedido e enviar para aprovação.",
    /** com agendamento online na página */
    alone: "Se preferir fazer o pedido por conta própria, fique à vontade. Estarei aqui: se precisar, é só me chamar.",
    /** cartão de visita (Básico): sem a Nix, o caminho é o WhatsApp do espaço */
    aloneCard: "Se preferir falar direto com o espaço pelo WhatsApp, fique à vontade. Estarei aqui: se precisar, é só me chamar.",
    accept: "Quero a ajuda da Nix",
    decline: "Agora não, agradeço",
    close: "Fechar a recepção da Nix",
  },
  buttonShort: "Posso ajudar?",
  start: "Começar a conversa",
  robot: "Que bom ter você aqui! Só preciso confirmar que você não é um robô, e já começamos.",
  hello: (name: string) =>
    `Olá! É um prazer atender você. Sou a Nix, atendente I.A. de ${name}. Posso tirar suas dúvidas, mostrar os horários livres e montar o seu pedido para aprovação do espaço.\n\nPor onde gostaria de começar?`,
  placeholder: "Escreva sua mensagem",
  send: "Enviar",
  thinking: "A Nix está escrevendo",
  suggestions: ["Quero fazer um pedido", "Quais serviços vocês fazem?", "Tem horário amanhã?", "Qual o endereço?"],
  privacy: "Não envie nome, telefone ou dados pessoais aqui. Eles vão só no formulário do pedido.",
  cardTitle: "Seu pedido",
  cardWaiting: "Depois que você enviar, o espaço analisa e confirma o horário.",
  cardSend: "Enviar pedido",
  cardWith: (n: string | null) => (n ? `com ${n}` : "com qualquer profissional"),
  ended: "Obrigada pela conversa! Para continuar, use os botões da página ou o WhatsApp do espaço.",
  errors: {
    off: "A Nix não está atendendo agora. Use os botões da página ou o WhatsApp do espaço.",
    tooMany: "Muitas mensagens em pouco tempo. Espere alguns minutos e tente de novo.",
    busy: "A Nix já atendeu muita gente hoje. Use os botões da página ou o WhatsApp do espaço.",
    expired: "Esta conversa terminou. Para continuar, use os botões da página ou o WhatsApp do espaço.",
    chatLimit: "Esta conversa chegou ao fim. Se ainda tiver dúvidas, fale com o espaço pelo WhatsApp.",
    empty: "Escreva sua mensagem.",
    tooLong: "Mensagem muito longa. Escreva em até 500 caracteres.",
    generic: "A Nix não conseguiu responder agora. Tente de novo em instantes.",
  },
} as const;
