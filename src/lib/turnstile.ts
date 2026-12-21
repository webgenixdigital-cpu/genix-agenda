// Cloudflare Turnstile: validação do token no servidor (vitrine e Nix atendente). SOMENTE NO SERVIDOR.
// Fica fora de arquivos "use server" de propósito: lá, toda função exportada vira uma action pública.
import { headers } from "next/headers";

export function clientIp() {
  const h = headers();
  // Vercel: o 1º item de x-forwarded-for é o IP real do visitante
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || undefined;
}

export async function verifyTurnstile(token: string): Promise<string | null> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    return process.env.NODE_ENV === "production"
      ? "Agendamento online indisponível no momento. Fale com o espaço pelo WhatsApp."
      : "Turnstile não configurado: defina TURNSTILE_SECRET_KEY no .env.local.";
  }
  if (!token) return "Confirme que você não é um robô antes de agendar.";

  const body = new URLSearchParams({ secret, response: token });
  const ip = clientIp();
  if (ip) body.set("remoteip", ip);

  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      cache: "no-store",
    });
    const data = (await res.json()) as { success?: boolean };
    return data.success ? null : "Não conseguimos confirmar que você não é um robô. Tente novamente.";
  } catch {
    return "Não conseguimos validar o envio agora. Tente novamente em instantes.";
  }
}
