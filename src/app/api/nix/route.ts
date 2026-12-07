// Nix (assistente) — Fase 1 com Claude: dúvidas de uso, sem dados do espaço.
// Acesso: Equipe pago ou teste de 15 dias (lib/nix/access.ts + agent_access no banco, 60/82).
// Limites no banco (82): nix_usage_check reserva 1 uso ANTES do Claude (papel, plano, 10/min,
// teto de custo do mês, usos do dia no teste); nix_usage_add grava custo e tokens DEPOIS.
// Sem service role: as duas funções são security definer e conferem auth.uid().
// Chave e modelo só no servidor (ANTHROPIC_API_KEY, NIX_MODEL).
//
// Resposta: 4xx/5xx em JSON { error, motivo? } quando nem começa; senão 200 com
// NDJSON (uma linha por evento): {t:"d",x:texto} … e por fim {t:"fim",...} ou {t:"erro",error}.
import { NextResponse } from "next/server";
import { NIX_ERRORS } from "@/content/nix";
import { getAdminContext } from "@/lib/admin";
import { Anthropic, nixModel, streamNix, type NixTurn } from "@/lib/nix/claude";
import { nixAccess, nixEnabled } from "@/lib/nix/access";
import { usageCost } from "@/lib/nix/pricing";
import { contextoDoMomento, instrucaoFixa } from "@/lib/nix/prompt";
import { getPlanContext } from "@/lib/plan";
import { getPlanOffer, getPublicPlans } from "@/lib/plans-server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_MESSAGE = 1000;
const MAX_TURN = 4000;
/** trocas (pergunta + resposta) anteriores enviadas ao modelo */
const MAX_HISTORY = 10;

type Check = {
  permitido: boolean;
  motivo: "TETO" | "USOS_HOJE" | null;
  modo: "pago" | "teste";
  percentual: number | null;
  usos_hoje: number | null;
  limite_usos_hoje: number | null;
};

const fail = (status: number, error: string, extra?: Record<string, unknown>) =>
  NextResponse.json({ error, ...extra }, { status });

function parseBody(raw: unknown): { message: string; history: NixTurn[] } | null {
  if (!raw || typeof raw !== "object") return null;
  const { message, history } = raw as { message?: unknown; history?: unknown };
  if (typeof message !== "string") return null;
  const msg = message.trim();
  if (!msg || msg.length > MAX_MESSAGE) return null;
  if (history !== undefined && !Array.isArray(history)) return null;
  const turns = (history ?? []) as unknown[];
  if (turns.length > MAX_HISTORY * 2) return null;
  const clean: NixTurn[] = [];
  for (const t of turns) {
    if (!t || typeof t !== "object") return null;
    const { role, text } = t as { role?: unknown; text?: unknown };
    if ((role !== "user" && role !== "assistant") || typeof text !== "string" || text.length > MAX_TURN) return null;
    if (text.trim()) clean.push({ role, text });
  }
  // a conversa começa sempre pela pessoa
  while (clean.length && clean[0].role !== "user") clean.shift();
  return { message: msg, history: clean };
}

/** Data e hora no fuso do espaço, por extenso curto (vai depois do ponto de cache) */
function agora(timeZone: string | null | undefined) {
  return new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timeZone || "America/Sao_Paulo",
  }).format(new Date());
}

/** Erro da API → mensagem amigável (mesmo padrão da versão com Gemini: 429 / 502) */
function apiError(e: unknown): { status: number; error: string } {
  if (e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError) {
    // 429 = limite da Anthropic; 5xx/529 = sobrecarga ou instabilidade (passa sozinho)
    return { status: 429, error: NIX_ERRORS.ocupada };
  }
  if (e instanceof Anthropic.APIConnectionError) return { status: 502, error: NIX_ERRORS.falhou };
  return { status: 502, error: NIX_ERRORS.falhou };
}

export async function POST(req: Request) {
  if (!nixEnabled()) return fail(503, NIX_ERRORS.desligada);

  const ctx = await getAdminContext();
  const plan = await getPlanContext(ctx.business.id);
  const access = nixAccess(ctx, plan);
  if (access.kind !== "pago" && access.kind !== "teste") return fail(403, NIX_ERRORS.plano);

  let body: ReturnType<typeof parseBody> = null;
  try {
    body = parseBody(await req.json());
  } catch {
    body = null;
  }
  if (!body) return fail(400, NIX_ERRORS.pergunta(MAX_MESSAGE));

  // acesso, limite por minuto, teto do mês e usos do dia: tudo no banco, e já reserva 1 uso
  const supabase = createClient();
  const { data: checkRaw, error: checkError } = await supabase.rpc("nix_usage_check", { p_business: ctx.business.id });
  if (checkError) {
    if (checkError.message.includes("LIMITE_MINUTO")) return fail(429, NIX_ERRORS.muitasPerguntas);
    if (checkError.message.includes("PLANO_EQUIPE")) return fail(403, NIX_ERRORS.plano);
    if (checkError.message.includes("SEM_PERMISSAO")) return fail(403, NIX_ERRORS.semPermissao);
    console.error("[nix] nix_usage_check", checkError.message);
    return fail(503, NIX_ERRORS.indisponivel);
  }
  const check = checkRaw as Check;
  if (!check.permitido) {
    const limite = check.limite_usos_hoje ?? 0;
    return check.motivo === "USOS_HOJE"
      ? fail(429, NIX_ERRORS.usosHoje(limite), { motivo: "USOS_HOJE", restantes: 0 })
      : fail(429, NIX_ERRORS.teto, { motivo: "TETO", percentual: check.percentual });
  }
  const restantes =
    check.limite_usos_hoje !== null && check.usos_hoje !== null
      ? Math.max(check.limite_usos_hoje - check.usos_hoje, 0)
      : null;

  // parte fixa (cacheada) e parte do momento
  const [publicPlans, offer] = await Promise.all([getPublicPlans(), getPlanOffer(ctx.business.id)]);
  const fixed = instrucaoFixa(publicPlans);
  const context = contextoDoMomento({
    businessName: ctx.business.name,
    now: agora(ctx.business.timezone),
    role: ctx.role as "owner" | "reception",
    plan: plan.kind,
    trial: access.kind === "teste",
    offer,
  });

  const model = nixModel();
  const started = Date.now();
  const enc = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: Record<string, unknown>) => controller.enqueue(enc.encode(JSON.stringify(obj) + "\n"));
      const ai = streamNix({ fixed, context, history: body.history, message: body.message, signal: req.signal });
      let firstAt = 0;
      let sent = 0;
      let ok = false;
      let usage: Anthropic.Usage | null | undefined;
      let stop: string | null | undefined;

      try {
        ai.on("text", (delta) => {
          if (!delta) return;
          if (!firstAt) firstAt = Date.now();
          sent += delta.length;
          send({ t: "d", x: delta });
        });
        const final = await ai.finalMessage();
        usage = final.usage;
        stop = final.stop_reason;

        // conferir o motivo da parada ANTES de dar a resposta como boa
        if (stop === "refusal") {
          send(sent ? { t: "d", x: `\n\n${NIX_ERRORS.recusou}` } : { t: "erro", error: NIX_ERRORS.recusou });
          ok = sent > 0;
        } else if (!sent) {
          send({ t: "erro", error: NIX_ERRORS.semResposta });
        } else {
          if (stop === "max_tokens") send({ t: "d", x: `\n\n${NIX_ERRORS.cortada}` });
          ok = true;
        }
      } catch (e) {
        usage = ai.currentMessage?.usage ?? usage;
        const aborted = e instanceof Anthropic.APIUserAbortError || req.signal.aborted;
        if (!aborted) {
          const status = e instanceof Anthropic.APIError ? e.status : undefined;
          console.error("[nix] claude", status, e instanceof Error ? e.message : e);
          send({ t: "erro", error: apiError(e).error });
        }
        // resposta interrompida no meio ainda conta como uso; sem nenhuma palavra, devolve
        ok = sent > 0;
      }

      // custo real (o que foi gerado é cobrado, mesmo com falha) + fecha a reserva do uso
      const cost = usageCost(model, usage);
      const { data: pct, error: addError } = await supabase.rpc("nix_usage_add", {
        p_business: ctx.business.id,
        p_ok: ok,
        p_cost_brl: cost.costBrl,
        p_input: cost.input,
        p_output: cost.output,
        p_cache_read: cost.cacheRead,
        p_cache_write: cost.cacheWrite,
        p_model: model,
      });
      if (addError) console.error("[nix] nix_usage_add", addError.message);

      // métricas sem conteúdo da conversa (para medir custo, cache e tempo nos logs da Vercel)
      console.info(
        "[nix] uso",
        JSON.stringify({
          model,
          stop,
          ok,
          in: cost.input,
          out: cost.output,
          cache_read: cost.cacheRead,
          cache_write: cost.cacheWrite,
          brl: cost.costBrl,
          ttft_ms: firstAt ? firstAt - started : null,
          total_ms: Date.now() - started,
        })
      );

      if (ok) {
        send({
          t: "fim",
          restantes,
          // aviso de 80% só para a matriz (o banco devolve null para a recepção)
          percentual: typeof pct === "number" ? pct : pct != null ? Number(pct) : null,
        });
      }
      try {
        controller.close();
      } catch {
        // a pessoa fechou a janela: nada a fazer
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
