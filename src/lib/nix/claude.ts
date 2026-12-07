// Cliente do Claude (Anthropic) para a Nix. Só servidor: a chave (ANTHROPIC_API_KEY) nunca vai ao navegador.
// Base para as próximas fases (consultas, ações, voz): aqui ficam o modelo, o cache e o streaming.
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

/**
 * Abre o stream de uma resposta da Nix.
 * Cache: o 1º bloco do system (parte fixa) leva o ponto de cache; o 2º (contexto do momento) fica
 * depois dele. Conferir usage.cache_read_input_tokens > 0 a partir da 2ª pergunta (5 min de validade).
 */
export function streamNix(o: { fixed: string; context: string; history: NixTurn[]; message: string; signal?: AbortSignal }) {
  const messages: Anthropic.MessageParam[] = [
    ...o.history.map((t) => ({ role: t.role, content: t.text })),
    { role: "user", content: o.message },
  ];
  return getClient().messages.stream(
    {
      model: nixModel(),
      max_tokens: MAX_TOKENS,
      // dúvidas de uso: pensa pouco, responde rápido e gasta menos (thinking adaptive, padrão do modelo)
      output_config: { effort: "low" },
      system: [
        { type: "text", text: o.fixed, cache_control: { type: "ephemeral" } },
        { type: "text", text: o.context },
      ],
      messages,
    },
    { signal: o.signal }
  );
}

export { Anthropic };
