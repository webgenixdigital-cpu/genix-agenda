"use client";

// 4b: gravação do comando de voz e resposta falada da Nix (só no navegador).
// A gravação vira WAV 16 kHz mono (formato aceito em qualquer caso pela transcrição); se a conversão
// falhar, vai o áudio original. Nada fica guardado no aparelho.

export const MAX_SECONDS = 60;

/** formato que este navegador grava (Chrome/Firefox: webm/ogg; Safari: mp4) */
export function recorderMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  for (const t of ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"]) {
    if (MediaRecorder.isTypeSupported?.(t)) return t;
  }
  return undefined;
}

export const canRecord = () =>
  typeof window !== "undefined" &&
  typeof MediaRecorder !== "undefined" &&
  !!navigator.mediaDevices?.getUserMedia;

export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;

function encodeWav(samples: Float32Array, rate: number): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}

/** gravação → WAV 16 kHz mono; falhou = devolve o original */
export async function toWav(blob: Blob): Promise<Blob> {
  try {
    const AC: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC || typeof OfflineAudioContext === "undefined") return blob;
    const ctx = new AC();
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    void ctx.close();
    const rate = 16000;
    const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate);
    const src = off.createBufferSource();
    src.buffer = decoded;
    src.connect(off.destination);
    src.start();
    const out = await off.startRendering();
    return encodeWav(out.getChannelData(0), rate);
  } catch {
    return blob;
  }
}

/** texto da Nix sem marcações, para ler em voz alta */
export function plainForSpeech(text: string) {
  return text
    .replace(/\*\*/g, "")
    .replace(/^\s*#{1,6}\s+/gm, "")
    .replace(/^\s*[*•-]\s+/gm, "")
    .replace(/\/admin(?:\/[\w-]+)*(?:\?[\w=&.-]*)?/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Melhor voz em português do Brasil do aparelho, para um tom acolhedor e profissional: vozes “naturais”/neurais
 * primeiro (Edge, Chrome, iPhone), depois as femininas conhecidas, depois qualquer pt-BR. A voz é do aparelho:
 * muda de um celular/computador para outro.
 */
const PREFERIDAS = [/natural|neural|online/i, /francisca|thalita|luciana|maria|vitoria|vitória|google português do brasil/i];
function bestVoice(voices: SpeechSynthesisVoice[]) {
  const br = voices.filter((v) => v.lang?.toLowerCase().replace("_", "-").startsWith("pt-br"));
  const pool = br.length ? br : voices.filter((v) => v.lang?.toLowerCase().startsWith("pt"));
  for (const re of PREFERIDAS) {
    const v = pool.find((x) => re.test(x.name));
    if (v) return v;
  }
  return pool.find((v) => !v.localService) ?? pool[0];
}

export function speak(text: string, onEnd: () => void) {
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(plainForSpeech(text));
  u.lang = "pt-BR";
  const voice = bestVoice(synth.getVoices());
  if (voice) u.voice = voice;
  // um pouco mais calma que o padrão, sem ficar arrastada
  u.rate = 0.95;
  u.pitch = 1;
  u.onend = onEnd;
  u.onerror = onEnd;
  synth.speak(u);
}

export function stopSpeaking() {
  if (canSpeak()) window.speechSynthesis.cancel();
}
