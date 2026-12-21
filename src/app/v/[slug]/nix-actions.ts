"use server";

// Nix atendente na vitrine (103, etapa 3): conversa SEM login com o cliente final.
// Recebe só o slug e o id da conversa (nunca business_id do navegador). Limites no banco:
// nix_vitrine_start (depois do Turnstile; 6 conversas/h por IP e o limite do dia) e
// nix_vitrine_check (12 mensagens, 30 min, 20/h por IP; reserva 1 mensagem). O custo vai para
// nix_vitrine_add, que desconta do ciclo do adicional e depois das recargas.
import { createHash } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { clientIp, verifyTurnstile } from "@/lib/turnstile";
import { nixEnabled } from "@/lib/nix/access";
import { answerVitrine, loadVitrineData, type VitrineCard, type VitrineTurn } from "@/lib/nix/vitrine";
import { NIX_VITRINE_TEXT as T } from "@/content/nix";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_MESSAGE = 500;
const MAX_TURN = 1500;
const MAX_HISTORY = 22;

type StartResult = { ok: true; chatId: string } | { ok: false; error: string };
type AskResult = { ok: true; text: string; card?: VitrineCard; ended?: boolean } | { ok: false; error: string; ended?: boolean };

/** IP com sal (nunca o IP puro no banco) */
function ipHash() {
  const salt = process.env.NIX_VITRINE_SALT || process.env.TURNSTILE_SECRET_KEY || "genix-nix-vitrine";
  return createHash("sha256").update(`${salt}:${clientIp() ?? "sem-ip"}`).digest("hex");
}

const MOTIVO: Record<string, string> = {
  DESLIGADA: T.errors.off,
  DORMENTE: T.errors.off,
  LIMITE_IP: T.errors.tooMany,
  LIMITE_DIA: T.errors.busy,
  CONVERSA_INVALIDA: T.errors.expired,
  CONVERSA_EXPIRADA: T.errors.expired,
  LIMITE_CONVERSA: T.errors.chatLimit,
};

// ---------------------------------------------------------------------
// PARTE 1 — Abrir a conversa (Turnstile + limites)
// ---------------------------------------------------------------------
export async function startNixVitrine(input: { slug: string; token: string }): Promise<StartResult> {
  if (!nixEnabled()) return { ok: false, error: T.errors.off };
  if (typeof input?.slug !== "string" || input.slug.length > 80) return { ok: false, error: T.errors.generic };

  const captcha = await verifyTurnstile(typeof input.token === "string" ? input.token : "");
  if (captcha) return { ok: false, error: captcha };

  const { data, error } = await createAdminClient().rpc("nix_vitrine_start", { p_slug: input.slug, p_ip_hash: ipHash() });
  if (error) return { ok: false, error: T.errors.generic };
  const r = data as { ok: boolean; chat_id?: string; motivo?: string };
  if (!r.ok || !r.chat_id) return { ok: false, error: MOTIVO[r.motivo ?? ""] ?? T.errors.generic };
  return { ok: true, chatId: r.chat_id };
}

// ---------------------------------------------------------------------
// PARTE 2 — Uma mensagem (resposta inteira; a tela mostra os três pontinhos)
// ---------------------------------------------------------------------
export async function askNixVitrine(input: {
  slug: string;
  chatId: string;
  history: VitrineTurn[];
  message: string;
}): Promise<AskResult> {
  if (!nixEnabled()) return { ok: false, error: T.errors.off, ended: true };
  const message = typeof input?.message === "string" ? input.message.trim() : "";
  if (!message) return { ok: false, error: T.errors.empty };
  if (message.length > MAX_MESSAGE) return { ok: false, error: T.errors.tooLong };
  if (typeof input.slug !== "string" || !UUID.test(input.chatId ?? "")) return { ok: false, error: T.errors.expired, ended: true };

  // histórico só texto, alternado e curto (o navegador não manda ferramentas nem sistema)
  const raw = Array.isArray(input.history) ? input.history.slice(-MAX_HISTORY) : [];
  const history: VitrineTurn[] = [];
  for (const t of raw) {
    if (!t || (t.role !== "user" && t.role !== "assistant") || typeof t.text !== "string" || !t.text.trim()) continue;
    const text = t.text.slice(0, MAX_TURN);
    if (history.length && history[history.length - 1].role === t.role) history[history.length - 1].text += `\n${text}`;
    else history.push({ role: t.role, text });
  }
  while (history.length && history[0].role !== "user") history.shift();
  if (history.length && history[history.length - 1].role === "user") history.pop();

  const db = createAdminClient();
  const { data: chk, error } = await db.rpc("nix_vitrine_check", { p_chat: input.chatId });
  if (error) return { ok: false, error: T.errors.generic };
  const c = chk as { ok: boolean; business_id?: string; motivo?: string };
  if (!c.ok || !c.business_id) {
    return { ok: false, error: MOTIVO[c.motivo ?? ""] ?? T.errors.generic, ended: c.motivo !== "LIMITE_IP" };
  }

  const finish = async (ok: boolean, usage?: { costBrl: number; input: number; output: number; cacheRead: number; cacheWrite: number }, model?: string) => {
    await db.rpc("nix_vitrine_add", {
      p_chat: input.chatId,
      p_ok: ok,
      p_cost_brl: usage?.costBrl ?? 0,
      p_input: usage?.input ?? 0,
      p_output: usage?.output ?? 0,
      p_cache_read: usage?.cacheRead ?? 0,
      p_cache_write: usage?.cacheWrite ?? 0,
      p_model: model ?? null,
    });
  };

  const v = await loadVitrineData(c.business_id);
  if (!v || v.slug !== input.slug) {
    await finish(false);
    return { ok: false, error: T.errors.expired, ended: true };
  }

  try {
    const r = await answerVitrine(v, history, message);
    await finish(true, r.usage, r.model);
    console.info("[nix-vitrine] uso", JSON.stringify({ slug: v.slug, custo: r.usage.costBrl, card: !!r.card }));
    if (!r.text && !r.card) return { ok: false, error: T.errors.generic };
    return { ok: true, text: r.text, card: r.card };
  } catch (e) {
    console.error("[nix-vitrine] falhou", e instanceof Error ? e.message : e);
    await finish(false);
    return { ok: false, error: T.errors.generic };
  }
}
