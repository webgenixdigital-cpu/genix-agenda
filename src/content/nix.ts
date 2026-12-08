// Textos da Nix (assistente): janela, erros e limites. Ajuda da tela: ajuda.ts → "nix".

export const NIX_TEXT = {
  titulo: "Nix",
  subtitulo: "Sua assistente para tirar dúvidas do Genix Agenda.",
  // balão ao lado da personagem (1 vez por dia por navegador)
  balao: "Posso te ajudar em tudo no sistema. Se precisar, é só me perguntar!",
  balaoBloqueado: "Oi, eu sou a Nix! Sou a assistente do plano Equipe. Toque para me conhecer.",
  boasVindas:
    "Oi! Eu sou a Nix. Pergunte como fazer qualquer coisa no sistema. Por enquanto eu ainda não vejo a agenda nem o caixa do seu espaço.",
  sugestoes: [
    "Como cadastro o almoço como bloqueio?",
    "Como funciona o pagamento “Escolher depois”?",
    "O que muda entre o Profissional e o Equipe?",
  ],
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
