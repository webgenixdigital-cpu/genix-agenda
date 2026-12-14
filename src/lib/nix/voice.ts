// 4b: transcrição do comando de voz da Nix (Gemini). Só servidor.
// O áudio chega em memória, é mandado ao Gemini e descartado: nada é gravado (nem no banco, nem em arquivo,
// nem no log). Só o texto transcrito segue para a Nix, como se a pessoa tivesse digitado.
// Chave e modelo só no servidor: GEMINI_API_KEY, GEMINI_MODEL (padrão abaixo).
import { ApiError, GoogleGenAI, ThinkingLevel } from "@google/genai";
import { usdBrl } from "@/lib/nix/pricing";

/** Modelo Flash estável (o mesmo que a Nix usava com o Gemini); trocar pela variável sem mexer no código */
const DEFAULT_MODEL = "gemini-3.6-flash";
/** 60 s de fala em WAV 16 kHz mono = ~1,9 MB; o resto (webm/ogg/mp4) é bem menor */
export const MAX_AUDIO_BYTES = 2_200_000;
const ATTEMPT_MS = 20_000;

/** formatos aceitos (a tela converte para WAV; os outros ficam de reserva se a conversão falhar) */
const MIMES = ["audio/wav", "audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/aac", "audio/flac"];

export function audioMime(type: string): string | null {
  const base = type.split(";")[0].trim().toLowerCase();
  if (base === "audio/x-wav" || base === "audio/wave") return "audio/wav";
  return MIMES.includes(base) ? base : null;
}

// Preço de referência (US$ por 1 milhão de tokens) do Flash: áudio de entrada e texto de saída.
// Ajustável por variável (NIX_VOICE_USD_IN / NIX_VOICE_USD_OUT) sem mexer no código; o valor só entra
// na conta do teto do mês (1 minuto de fala ≈ 2 mil tokens ≈ menos de R$ 0,02).
const price = (env: string | undefined, fallback: number) => {
  const v = Number(env);
  return Number.isFinite(v) && v > 0 && v < 100 ? v : fallback;
};

const INSTRUCAO =
  "Transcreva em português do Brasil, palavra por palavra, o que a pessoa fala neste áudio. " +
  "É um pedido para a assistente de uma agenda de salão (nomes de clientes, serviços, datas e horários). " +
  "Devolva só o texto falado, sem aspas, sem comentários e sem responder ao pedido. " +
  "Se não houver fala compreensível, devolva exatamente: [vazio]";

export type Transcription =
  | { ok: true; text: string; costBrl: number }
  | { ok: false; reason: "vazio" | "falhou" | "ocupado"; costBrl: number };

export async function transcribe(audio: ArrayBuffer, mime: string, signal?: AbortSignal): Promise<Transcription> {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
  const data = Buffer.from(audio).toString("base64");
  const ask = () =>
    ai.models.generateContent({
      model,
      contents: [{ role: "user", parts: [{ inlineData: { mimeType: mime, data } }, { text: INSTRUCAO }] }],
      config: {
        temperature: 0,
        maxOutputTokens: 800,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        abortSignal: signal ? AbortSignal.any([signal, AbortSignal.timeout(ATTEMPT_MS)]) : AbortSignal.timeout(ATTEMPT_MS),
      },
    });

  let res: Awaited<ReturnType<typeof ask>>;
  try {
    try {
      res = await ask();
    } catch (e) {
      // travou ou o Google está instável: 1 nova tentativa (cabe no maxDuration da rota)
      const status = e instanceof ApiError ? e.status : 0;
      if (signal?.aborted || (status !== 0 && status !== 500 && status !== 503)) throw e;
      res = await ask();
    }
  } catch (e) {
    const status = e instanceof ApiError ? e.status : 0;
    console.error("[nix] voz", status, e instanceof Error ? e.message : e);
    return { ok: false, reason: status === 429 || status === 503 ? "ocupado" : "falhou", costBrl: 0 };
  }

  const meta = res.usageMetadata;
  const inTok = meta?.promptTokenCount ?? 0;
  const outTok = (meta?.candidatesTokenCount ?? 0) + (meta?.thoughtsTokenCount ?? 0);
  const usd =
    (inTok * price(process.env.NIX_VOICE_USD_IN, 1) + outTok * price(process.env.NIX_VOICE_USD_OUT, 3)) / 1_000_000;
  const costBrl = Math.round(usd * usdBrl() * 10_000) / 10_000;

  const text = (res.text ?? "").replace(/\s+/g, " ").trim().replace(/^["“]|["”]$/g, "");
  if (!text || /^\[?vazio\]?\.?$/i.test(text)) return { ok: false, reason: "vazio", costBrl };
  return { ok: true, text, costBrl };
}
