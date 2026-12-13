// Nix, Fase 2: ferramentas de CONSULTA (só leitura). Definições enviadas ao Claude.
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
