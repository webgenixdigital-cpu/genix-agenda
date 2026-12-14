// Textos da Nix (assistente): janela, erros e limites. Ajuda da tela: ajuda.ts → "nix".

export const NIX_TEXT = {
  titulo: "Nix",
  subtitulo: "Sua assistente para tirar dúvidas do Genix Agenda.",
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
    "Oi! Eu sou a Nix. Posso consultar a agenda, os horários livres, os clientes, as pendências e as metas, e tirar dúvidas do sistema. Por enquanto eu só consulto: não agendo nem altero nada.",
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
  usosRestantes: (n: number) => (n === 1 ? "Resta 1 pergunta hoje." : `Restam ${n} perguntas hoje.`),
  continuarEquipe: "Continue com o plano Equipe",
  aviso80: (pct: number) =>
    `A Nix já usou ${Math.min(Math.round(pct), 100)}% do limite deste mês. Quando chegar a 100%, ela pausa até o dia 1º.`,
} as const;

export const NIX_ERRORS = {
  desligada: "A Nix está desligada no momento.",
  plano: "A Nix está disponível no plano Equipe.",
  semPermissao: "Seu acesso não inclui a Nix.",
  pergunta: (max: number) => `Escreva uma pergunta de até ${max} caracteres.`,
  usosHoje: (n: number) =>
    `Você usou a Nix ${n} ${n === 1 ? "vez" : "vezes"} hoje. No teste, são ${n} por dia; amanhã tem mais. No plano Equipe, o uso é bem maior.`,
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
} as const;
