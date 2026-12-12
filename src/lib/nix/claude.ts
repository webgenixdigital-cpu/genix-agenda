// Cliente do Claude (Anthropic) para a Nix. Só servidor: a chave (ANTHROPIC_API_KEY) nunca vai ao navegador.
// Aqui ficam o modelo, o cache e o streaming; o laço das ferramentas (Fase 2) fica na rota /api/nix.
import Anthropic from "@anthropic-ai/sdk";

/** Modelo padrão (trocar pela variável NIX_MODEL, sem mexer no código) */
export const DEFAULT_NIX_MODEL = "claude-haiku-5-5";

export const nixModel = () => process.env.NIX_MODEL?.trim() || DEFAULT_NIX_MODEL;

/** Resposta curta na Ajuda; o raciocínio (adaptive) também conta neste teto */
const MAX_TOKENS = 2048;

let client: Anthropic | null = null;
function getClient() {
  // 2 novas tentativas automáticas do SDK em 429/5xx/rede antes de o stream começar
  client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY?.trim(), maxRetries: 2, timeout: 45_000 });
  return client;
}

export type NixTurn = { role: "user" | "assistant"; text: string };

/** Histórico do navegador → mensagens da API (só texto; ferramentas não voltam do navegador) */
export function toMessages(history: NixTurn[], message: string): Anthropic.MessageParam[] {
  return [...history.map((t) => ({ role: t.role, content: t.text })), { role: "user", content: message }];
}

/**
 * Abre o stream de UMA rodada da Nix.
 * Cache: ferramentas + 1º bloco do system (parte fixa) ficam antes do ponto de cache; o 2º bloco
 * (contexto do momento) fica depois. Conferir usage.cache_read_input_tokens > 0 a partir da 2ª pergunta.
 * Fase 2: com `tools`, o modelo pode pedir consultas (stop_reason "tool_use"); a rota roda as consultas
 * e chama de novo com os resultados. `noMoreTools` (última rodada) força a resposta em texto.
 */
export function streamNix(o: {
  fixed: string;
  context: string;
  messages: Anthropic.MessageParam[];
  tools?: Anthropic.Tool[];
  noMoreTools?: boolean;
  signal?: AbortSignal;
}) {
  const withTools = !!o.tools?.length;
  return getClient().messages.stream(
    {
      model: nixModel(),
      max_tokens: MAX_TOKENS,
      // dúvidas e consultas: pensa pouco, responde rápido e gasta menos (thinking adaptive, padrão do modelo)
      output_config: { effort: "low" },
      system: [
        { type: "text", text: o.fixed, cache_control: { type: "ephemeral" } },
        { type: "text", text: o.context },
      ],
      ...(withTools ? { tools: o.tools, tool_choice: o.noMoreTools ? { type: "none" as const } : { type: "auto" as const } } : {}),
      messages: o.messages,
    },
    { signal: o.signal }
  );
}

export { Anthropic };
