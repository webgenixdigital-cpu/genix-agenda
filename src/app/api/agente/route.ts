// Nix (assistente) — Fase 1: dúvidas de uso, sem dados do espaço.
// Acesso: Equipe pago ou últimos 3 dias do teste (lib/agente/access.ts + agent_access no banco, 60).
// Cota diária: ai_usage_hit (60). Chave e modelo só no servidor (GEMINI_API_KEY, GEMINI_MODEL).
import { ApiError, GoogleGenAI, ThinkingLevel, type Content } from "@google/genai";
import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin";
import { agentAccess, agentEnabled } from "@/lib/agente/access";
import { montarInstrucao } from "@/lib/agente/instrucao";
import { todayInZone } from "@/lib/dates";
import { getPlanContext } from "@/lib/plan";
import { normalizePlans, PLAN_COLUMNS } from "@/lib/plans-public";
import { getPlanOffer } from "@/lib/plans-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/** Modelo Flash estável (não usar alias -latest); trocar pela variável sem mexer no código */
const DEFAULT_MODEL = "gemini-3.6-flash";

const MAX_MESSAGE = 1000;
const MAX_TURN = 2000;
/** tempo de cada tentativa no Gemini (2 tentativas cabem no maxDuration de 60 s) */
const ATTEMPT_MS = 25_000;

/** trocas (pergunta + resposta) anteriores enviadas ao modelo */
const MAX_HISTORY = 10;

type Turn = { role: "user" | "model"; text: string };

const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

function parseBody(raw: unknown): { message: string; history: Turn[] } | null {
  if (!raw || typeof raw !== "object") return null;
  const { message, history } = raw as { message?: unknown; history?: unknown };
  if (typeof message !== "string") return null;
  const msg = message.trim();
  if (!msg || msg.length > MAX_MESSAGE) return null;
  if (history !== undefined && !Array.isArray(history)) return null;
  const turns = (history ?? []) as unknown[];
  if (turns.length > MAX_HISTORY * 2) return null;
  const clean: Turn[] = [];
  for (const t of turns) {
    if (!t || typeof t !== "object") return null;
    const { role, text } = t as { role?: unknown; text?: unknown };
    if ((role !== "user" && role !== "model") || typeof text !== "string" || text.length > MAX_TURN) return null;
    if (text.trim()) clean.push({ role, text });
  }
  return { message: msg, history: clean };
}

export async function POST(req: Request) {
  if (!agentEnabled()) return fail(503, "A Nix está desligada no momento.");

  const ctx = await getAdminContext();
  const plan = await getPlanContext(ctx.business.id);
  const access = agentAccess(ctx, plan);
  if (access.kind !== "pago" && access.kind !== "teste") {
    return fail(403, "A Nix está disponível no plano Equipe.");
  }

  let body: ReturnType<typeof parseBody> = null;
  try {
    body = parseBody(await req.json());
  } catch {
    body = null;
  }
  if (!body) return fail(400, `Escreva uma pergunta de até ${MAX_MESSAGE} caracteres.`);

  // cota do dia (e conferência do acesso) no banco
  const supabase = createClient();
  const { data: left, error: hitError } = await supabase.rpc("ai_usage_hit", { p_business: ctx.business.id });
  if (hitError) {
    if (hitError.message.includes("COTA_ESGOTADA"))
      return fail(429, "A Nix já respondeu o máximo de perguntas de hoje. Amanhã ela volta!");
    if (hitError.message.includes("PLANO_EQUIPE")) return fail(403, "A Nix está disponível no plano Equipe.");
    if (hitError.message.includes("SEM_PERMISSAO")) return fail(403, "Seu acesso não inclui a Nix.");
    return fail(503, "Não foi possível falar com a Nix agora. Tente de novo em instantes.");
  }

  // planos: o Grátis + a oferta deste espaço (78), com o preço cobrado de fato
  const [{ data: freeRows }, offerRows] = await Promise.all([
    supabase.from("plans").select(PLAN_COLUMNS).eq("id", "gratis").eq("active", true),
    getPlanOffer(ctx.business.id),
  ]);
  const systemInstruction = montarInstrucao({
    businessName: ctx.business.name,
    today: todayInZone(ctx.business.timezone),
    role: ctx.role as "owner" | "reception",
    plan: plan.kind,
    plans: [
      ...normalizePlans(freeRows as Record<string, unknown>[] | null),
      ...offerRows.map((r) => ({ ...r, online_daily_limit: null })),
    ],
  });

  const contents: Content[] = [
    ...body.history.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
    { role: "user", parts: [{ text: body.message }] },
  ];

  // refund e tokens são só service_role (60): o papel já foi conferido acima e o pedido já foi contado no ai_usage_hit
  // (sem a chave de serviço, a resposta segue; só não devolve a cota nem soma os tokens)
  let admin: ReturnType<typeof createAdminClient> | null = null;
  try {
    admin = createAdminClient();
  } catch {
    console.error("[agente] SUPABASE_SERVICE_ROLE_KEY ausente: sem refund/tokens");
  }
  // falha do Gemini não conta na cota do dia
  const refund = async () => {
    if (admin) await admin.rpc("ai_usage_refund", { p_business: ctx.business.id });
  };

  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  const ask = () =>
    ai.models.generateContent({
      model: process.env.GEMINI_MODEL || DEFAULT_MODEL,
      contents,
      config: {
        systemInstruction,
        temperature: 0.3,
        maxOutputTokens: 1024,
        // dúvidas de uso não precisam de raciocínio longo: responde mais rápido e gasta menos
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        abortSignal: AbortSignal.timeout(ATTEMPT_MS),
      },
    });

  try {
    let res: Awaited<ReturnType<typeof ask>>;
    try {
      res = await ask();
    } catch (e) {
      // travou (tempo esgotado) ou o Google está sobrecarregado/instável: 1 nova tentativa
      const status = e instanceof ApiError ? e.status : 0;
      if (status !== 0 && status !== 500 && status !== 503) throw e;
      console.warn("[agente] gemini nova tentativa", status, e instanceof Error ? e.message : e);
      res = await ask();
    }

    const reply = res.text?.trim();
    const tokens = res.usageMetadata?.totalTokenCount ?? 0;
    if (tokens > 0 && admin) await admin.rpc("ai_usage_tokens", { p_business: ctx.business.id, p_tokens: tokens });
    if (!reply) {
      await refund();
      return fail(502, "A Nix não conseguiu responder essa. Tente perguntar de outro jeito.");
    }

    return NextResponse.json({ reply, restantes: access.kind === "teste" ? (left as number) : null });
  } catch (e) {
    const status = e instanceof ApiError ? e.status : 0;
    console.error("[agente] gemini", status, e instanceof Error ? e.message : e);
    await refund();
    // 429 = limite do Google; 503 = modelo sobrecarregado (pico de uso, passa sozinho)
    if (status === 429 || status === 503)
      return fail(429, "A Nix está recebendo muitas perguntas agora. Tente de novo em 1 minuto.");
    return fail(502, "A Nix não conseguiu responder agora. Tente de novo em instantes.");
  }
}
