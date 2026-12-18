// Textos da Nix (assistente): janela, erros e limites. Ajuda da tela: ajuda.ts → "nix".
import { FREE_DAYS, NIX_TRIAL_DAILY_USES, planTag, PRO_DAYS, TEAM_FROM_DAY, TRIAL_DAYS } from "@/content/planos";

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
  teste: `Nos ${FREE_DAYS} dias grátis, a Nix Consultora chega com o Profissional (${PRO_DAYS} dias) e a Nix Assistente com o Equipe (${TRIAL_DAYS} dias), trabalhando por você com até ${NIX_TRIAL_DAILY_USES} pedidos por dia.`,
  cadastro: `Quando o plano Equipe for liberado (no ${TEAM_FROM_DAY}º dia, ou antes, se você antecipar), a Nix Assistente trabalha por você nos ${TRIAL_DAYS} dias, com até ${NIX_TRIAL_DAILY_USES} pedidos por dia: agenda, confirma e organiza, até por voz. Antes, no Profissional, a Nix Consultora responde sobre a sua agenda.`,
  inicio: {
    titulo: "Nix, sua assistente",
    consultora: "Pergunte quem você atende hoje, os horários livres ou o que está pendente.",
    assistente: "Peça para agendar, remarcar, confirmar ou concluir. Escrevendo ou falando.",
    bloqueado: "A Nix tira dúvidas e consulta a agenda no Profissional e faz as tarefas por você no Equipe.",
    falar: "Falar com a Nix",
    conhecer: "Conhecer os planos",
    // Grátis e Básico: a Nix aparece descansando; ao toque, avisa que precisa mudar de plano
    descansandoTitulo: "A Nix está descansando",
    descansandoTexto: "Toque para saber como acordar a Nix.",
    acordar: "Acordar a Nix",
    descansandoFala:
      "Oi! Estou descansando. Para eu trabalhar com você, mude para o Profissional, onde eu consulto a sua agenda, ou para o Equipe, onde eu também faço as tarefas.",
    descansandoFalaRecepcao:
      "Oi! Estou descansando. Eu volto a trabalhar quando o espaço passar para o Profissional ou o Equipe.",
    verPlanos: "Ver planos",
    /** Consultora: perguntas rápidas (abrem a conversa e já perguntam; contam como 1 uso) */
    perguntasTitulo: "Pergunte rápido",
    perguntas: ["Quem eu atendo hoje?", "Tem horário livre amanhã?", "Quem está com pagamento pendente?"],
    /** Assistente: atalhos que só começam o pedido (nada acontece sem o cartão de confirmação) */
    atalhosTitulo: "Peça para a Nix",
    atalhos: [
      { label: "Agendar", texto: "Agende para " },
      { label: "Remarcar", texto: "Remarque o atendimento de " },
      { label: "Confirmar", texto: "Confirme o agendamento de " },
      { label: "Concluir", texto: "Conclua o atendimento de " },
    ],
    falarVoz: "Falar",
  },
} as const;

/** 4c: evento para abrir a Nix de outro lugar da tela (card do Início) */
export const NIX_OPEN_EVENT = "genix:nix-abrir";

/** O que o card do Início pede ao abrir a Nix: perguntar já, deixar o pedido escrito ou gravar a voz */
export type NixOpenDetail = { pergunta?: string; rascunho?: string; gravar?: boolean };
