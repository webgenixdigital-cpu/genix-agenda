// Custo de uma resposta da Nix, em R$, a partir do `usage` do Claude. Só servidor.
// Preços de tabela da Anthropic (US$ por 1 milhão de tokens), conferidos em 07/12/2026.
// Cache: leitura = 0,1 × entrada; gravação (5 min) = 1,25 × entrada.
// Trocou o modelo (NIX_MODEL)? Inclua o preço aqui; sem preço conhecido, usa o mais caro da lista
// (nunca subestima o gasto do teto mensal).
import type Anthropic from "@anthropic-ai/sdk";

type Price = { input: number; output: number; cacheRead: number; cacheWrite: number };

const PRICES: Record<string, Price> = {
  // até 100 mil tokens de entrada por pedido (a Nix fica bem abaixo disso)
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
};

const FALLBACK: Price = PRICES["claude-sonnet-5-5"];

/** Câmbio de referência (NIX_USD_BRL, padrão 5,60) */
export function usdBrl() {
  const v = Number(process.env.NIX_USD_BRL);
  return Number.isFinite(v) && v > 0 && v < 50 ? v : 5.6;
}

export type NixUsage = {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  costBrl: number;
};

export function usageCost(model: string, usage: Anthropic.Usage | null | undefined): NixUsage {
  const p = PRICES[model] ?? FALLBACK;
  const input = usage?.input_tokens ?? 0;
  const output = usage?.output_tokens ?? 0;
  const cacheRead = usage?.cache_read_input_tokens ?? 0;
  const cacheWrite = usage?.cache_creation_input_tokens ?? 0;
  const usd = (input * p.input + output * p.output + cacheRead * p.cacheRead + cacheWrite * p.cacheWrite) / 1_000_000;
  return { input, output, cacheRead, cacheWrite, costBrl: Math.round(usd * usdBrl() * 10_000) / 10_000 };
}

/** Soma o custo das rodadas de uma mesma pergunta (Fase 2: consultas = várias chamadas) */
export function addUsage(a: NixUsage, b: NixUsage): NixUsage {
  return {
    input: a.input + b.input,
    output: a.output + b.output,
    cacheRead: a.cacheRead + b.cacheRead,
    cacheWrite: a.cacheWrite + b.cacheWrite,
    costBrl: Math.round((a.costBrl + b.costBrl) * 10_000) / 10_000,
  };
}

export const ZERO_USAGE: NixUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costBrl: 0 };
