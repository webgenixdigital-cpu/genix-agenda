// Nix, Fase 2: ferramentas de CONSULTA (só leitura) e, na Fase 3, de PROPOSTA de ação (actions.ts).
// Definições enviadas ao Claude.
// Trava 1 de 3 (plano §5.2): toolsFor(papel) só oferece o que o papel pode ver; o executor
// (executor.ts) confere de novo e o banco (RLS) é a última palavra. Nenhuma ferramenta aceita
// espaço, usuário ou papel: isso vem sempre do servidor.
import type Anthropic from "@anthropic-ai/sdk";

export type NixRole = "owner" | "reception";

export type ToolName =
  | "resumo_do_dia"
  | "consultar_agenda"
  | "horarios_livres"
  | "buscar_cliente"
  | "ficha_cliente"
  | "listar_servicos"
  | "listar_profissionais"
  | "pagamentos_pendentes"
  | "consultar_metas"
  | "resumo_caixa"
  | "faturamento_mensal";

/** Ferramentas só da matriz (caixa): a recepção não lê cash_entries */
export const OWNER_ONLY: ReadonlySet<ToolName> = new Set<ToolName>(["resumo_caixa", "faturamento_mensal"]);

/** Texto do “Consultando…” na janela */
export const TOOL_LABEL: Record<ToolName, string> = {
  resumo_do_dia: "Consultando o dia…",
  consultar_agenda: "Consultando a agenda…",
  horarios_livres: "Procurando horários livres…",
  buscar_cliente: "Procurando o cliente…",
  ficha_cliente: "Abrindo a ficha do cliente…",
  listar_servicos: "Consultando os serviços…",
  listar_profissionais: "Consultando a equipe…",
  pagamentos_pendentes: "Consultando pagamentos pendentes…",
  consultar_metas: "Consultando as metas…",
  resumo_caixa: "Consultando o caixa…",
  faturamento_mensal: "Consultando o faturamento…",
};

const DATA = { type: "string", description: "Data no formato AAAA-MM-DD." } as const;

const DEFS: Record<ToolName, { description: string; input_schema: Anthropic.Tool.InputSchema }> = {
  resumo_do_dia: {
    description:
      "Resumo de um dia: atendimentos (horário, cliente, serviço, profissional, situação), próximo atendimento, confirmações pendentes e pagamentos pendentes. Sem data = hoje.",
    input_schema: { type: "object", properties: { data: DATA }, additionalProperties: false },
  },
  consultar_agenda: {
    description:
      "Atendimentos de um período (até 14 dias), em ordem de data e hora. Pode filtrar por profissional (nome). Não traz cancelados, a não ser que incluir_cancelados seja true.",
    input_schema: {
      type: "object",
      properties: {
        de: DATA,
        ate: DATA,
        profissional: { type: "string", description: "Nome (ou parte do nome) do profissional." },
        incluir_cancelados: { type: "boolean" },
      },
      required: ["de", "ate"],
      additionalProperties: false,
    },
  },
  horarios_livres: {
    description:
      "Horários livres para um serviço numa data, com as mesmas regras do Novo agendamento (expediente, bloqueios, ocupados, quem faz o serviço). Pode filtrar por profissional (nome). Se o serviço tiver mais de um nome parecido, a resposta traz as opções para você perguntar qual.",
    input_schema: {
      type: "object",
      properties: {
        servico: { type: "string", description: "Nome (ou parte do nome) do serviço." },
        data: DATA,
        profissional: { type: "string", description: "Nome (ou parte do nome) do profissional." },
      },
      required: ["servico", "data"],
      additionalProperties: false,
    },
  },
  buscar_cliente: {
    description:
      "Procura clientes pelo nome (ou nome do pet, no banho e tosa) ou pelos dígitos do WhatsApp. Devolve até 8, com id, nome abreviado, final do telefone e última visita. Use o id na ficha_cliente.",
    input_schema: {
      type: "object",
      properties: { texto: { type: "string", description: "Nome ou parte do telefone (mínimo 2 letras ou 3 dígitos)." } },
      required: ["texto"],
      additionalProperties: false,
    },
  },
  ficha_cliente: {
    description:
      "Ficha de um cliente pelo id da busca: últimos e próximos atendimentos, pacotes com saldo, o que está em aberto para pagar e pets (banho e tosa).",
    input_schema: {
      type: "object",
      properties: { cliente_id: { type: "string", description: "id devolvido pela buscar_cliente." } },
      required: ["cliente_id"],
      additionalProperties: false,
    },
  },
  listar_servicos: {
    description: "Serviços e combos ativos do espaço, com preço e duração.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  listar_profissionais: {
    description: "Profissionais ativos do espaço.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  pagamentos_pendentes: {
    description: "Atendimentos concluídos e pacotes com pagamento pendente (“Escolher depois” ou parcial), com o saldo de cada um.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  consultar_metas: {
    description: "Metas do espaço com o realizado até agora e a porcentagem.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  resumo_caixa: {
    description:
      "Entradas, saídas e saldo do caixa num período (até 366 dias), com a divisão por forma de pagamento. Para comparar períodos, chame uma vez para cada período.",
    input_schema: {
      type: "object",
      properties: { de: DATA, ate: DATA },
      required: ["de", "ate"],
      additionalProperties: false,
    },
  },
  faturamento_mensal: {
    description: "Entradas e saídas do caixa mês a mês, nos 6 meses até o mês atual.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
};

const ORDER = Object.keys(DEFS) as ToolName[];

export const isToolName = (n: string): n is ToolName => n in DEFS;

/** Ferramenta permitida para o papel (usada antes do modelo e de novo no executor) */
export const toolAllowed = (name: ToolName, role: NixRole) => role === "owner" || !OWNER_ONLY.has(name);

/** Lista enviada ao Claude: igual para todos do mesmo papel (fica no cache junto com a instrução fixa) */
export function toolsFor(role: NixRole): Anthropic.Tool[] {
  return ORDER.filter((n) => toolAllowed(n, role)).map((name) => ({
    name,
    description: DEFS[name].description,
    input_schema: DEFS[name].input_schema,
    // entradas pequenas; o executor valida tudo de novo antes de consultar
    eager_input_streaming: true,
  }));
}

// ---------------------------------------------------------------------
// Fase 3: ferramentas de PROPOSTA. Nenhuma grava: o servidor valida, cria uma ação pendente e a tela
// mostra um cartão; só o toque da matriz em “Confirmar” executa (/api/nix/acao). Não existe ferramenta
// de confirmar: o modelo não consegue se autoconfirmar.
// ---------------------------------------------------------------------
export type ActionToolName = "propor_agendamento" | "propor_remarcacao" | "propor_confirmacao" | "propor_cadastro_cliente";

export const ACTION_LABEL: Record<ActionToolName, string> = {
  propor_agendamento: "Preparando o agendamento…",
  propor_remarcacao: "Preparando a remarcação…",
  propor_confirmacao: "Preparando a confirmação…",
  propor_cadastro_cliente: "Preparando o cadastro…",
};

const HORA = { type: "string", description: "Horário HH:MM (24 h), um dos horários livres." } as const;

const ACTION_DEFS: Record<ActionToolName, { description: string; input_schema: Anthropic.Tool.InputSchema }> = {
  propor_agendamento: {
    description:
      "PROPÕE um agendamento (não grava): o sistema confere se o horário está livre e mostra um cartão para a pessoa tocar em Confirmar. Cliente: use o cliente_id da buscar_cliente; se for cliente novo, mande nome e whatsapp (fora do banho e tosa). Sem profissional, o sistema escolhe só se houver um livre no horário; senão devolve as opções para você perguntar. No banho e tosa, informe o pet (nome) do tutor.",
    input_schema: {
      type: "object",
      properties: {
        cliente_id: { type: "string", description: "id devolvido pela buscar_cliente." },
        nome: { type: "string", description: "Só para cliente novo: nome completo." },
        whatsapp: { type: "string", description: "Só para cliente novo: WhatsApp com DDD." },
        servico: { type: "string", description: "Nome do serviço." },
        data: DATA,
        horario: HORA,
        profissional: { type: "string", description: "Nome do profissional (opcional)." },
        pet: { type: "string", description: "Banho e tosa: nome do pet do tutor." },
      },
      required: ["servico", "data", "horario"],
      additionalProperties: false,
    },
  },
  propor_remarcacao: {
    description:
      "PROPÕE remarcar um agendamento a confirmar ou confirmado (não grava): o sistema confere o novo horário e mostra um cartão para confirmar. Use o id do agendamento que veio da consultar_agenda, resumo_do_dia ou ficha_cliente. Sem profissional = o mesmo de antes.",
    input_schema: {
      type: "object",
      properties: {
        agendamento_id: { type: "string", description: "id do agendamento." },
        data: DATA,
        horario: HORA,
        profissional: { type: "string", description: "Nome do novo profissional (opcional)." },
      },
      required: ["agendamento_id", "data", "horario"],
      additionalProperties: false,
    },
  },
  propor_confirmacao: {
    description:
      "PROPÕE marcar como confirmado um agendamento que está “a confirmar” (não grava): mostra um cartão para a pessoa tocar em Confirmar. Use o id do agendamento.",
    input_schema: {
      type: "object",
      properties: { agendamento_id: { type: "string", description: "id do agendamento." } },
      required: ["agendamento_id"],
      additionalProperties: false,
    },
  },
  propor_cadastro_cliente: {
    description:
      "PROPÕE cadastrar um cliente novo (não grava): confere se o WhatsApp já existe e mostra um cartão para confirmar. Aniversário opcional (DD/MM).",
    input_schema: {
      type: "object",
      properties: {
        nome: { type: "string", description: "Nome completo." },
        whatsapp: { type: "string", description: "WhatsApp com DDD." },
        aniversario: { type: "string", description: "Opcional, DD/MM." },
      },
      required: ["nome", "whatsapp"],
      additionalProperties: false,
    },
  },
};

const ACTION_ORDER = Object.keys(ACTION_DEFS) as ActionToolName[];

export const isActionToolName = (n: string): n is ActionToolName => n in ACTION_DEFS;

/** Ferramentas de proposta (só a matriz, só com a Fase 3 ligada para o espaço) */
export function actionToolsFor(enabled: boolean): Anthropic.Tool[] {
  if (!enabled) return [];
  return ACTION_ORDER.map((name) => ({
    name,
    description: ACTION_DEFS[name].description,
    input_schema: ACTION_DEFS[name].input_schema,
    eager_input_streaming: true,
  }));
}
