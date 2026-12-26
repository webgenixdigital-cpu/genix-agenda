// Nix (assistente) com Claude. Fase 1: dúvidas de uso. Fase 2 (NIX_TOOLS_ENABLED=1): consultas SÓ DE LEITURA
// aos dados do espaço (lib/nix/tools.ts + executor.ts), com a sessão de quem pergunta (RLS), nunca service role.
// Fase 3 (NIX_ACTIONS_ENABLED=1, só a matriz, só no nível Assistente): o modelo PROPÕE ações
// (lib/nix/actions.ts); a rota manda o cartão para a tela e só /api/nix/acao executa, com o toque da pessoa.
// Acesso (95): Consultora no Profissional, Assistente no Equipe; período grátis (106: 7 dias no Equipe) = Assistente
// (lib/nix/access.ts + nix_level/agent_access no banco).
// Limites no banco (82/95): nix_usage_check reserva 1 uso ANTES do Claude (papel, plano, 10/min,
// teto de custo do mês, limite do dia do nível); nix_usage_add grava custo e tokens DEPOIS.
// Sem service role: as duas funções são security definer e conferem auth.uid().
// Chave e modelo só no servidor (ANTHROPIC_API_KEY, NIX_MODEL).
//
// Resposta: 4xx/5xx em JSON { error, motivo? } quando nem começa; senão 200 com
// NDJSON (uma linha por evento): {t:"d",x:texto}, {t:"tool",label} (consultando…), {t:"acao",card} (Fase 3) … e por fim
// {t:"fim",...} ou {t:"erro",error}. 4b (comando de voz): multipart com o áudio; o 1º evento é
// {t:"voz",texto} (o que a Nix entendeu), depois tudo igual.
import { NextResponse } from "next/server";
import { NIX_ERRORS } from "@/content/nix";
import { getAdminContext } from "@/lib/admin";
import { Anthropic, nixModel, streamNix, toMessages, type NixTurn } from "@/lib/nix/claude";
import { nixAccess, nixActionsEnabled, nixEnabled, nixToolsEnabled, nixVoiceEnabled } from "@/lib/nix/access";
import { proposeAction } from "@/lib/nix/actions";
import { nixCtxFrom, runTool } from "@/lib/nix/executor";
import { addUsage, usageCost, ZERO_USAGE } from "@/lib/nix/pricing";
import { markNixFirstSteps } from "@/lib/nix/first-steps";
import { audioMime, MAX_AUDIO_BYTES, transcribe } from "@/lib/nix/voice";
import { ACTION_LABEL, actionToolsFor, isActionToolName, isToolName, TOOL_LABEL, toolsFor } from "@/lib/nix/tools";
import { contextoDoMomento, instrucaoFixa } from "@/lib/nix/prompt";
import { todayInZone } from "@/lib/dates";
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
/** Fase 2: rodadas de consulta por pergunta (a seguinte responde só em texto) e consultas por rodada */
const MAX_TOOL_ROUNDS = 4;
const MAX_CALLS_PER_ROUND = 4;
/** Fase 3: uma ação (cartão) por pergunta */
const MAX_PROPOSALS = 1;

type Check = {
  permitido: boolean;
  motivo: "TETO" | "USOS_HOJE" | null;
  modo: "pago" | "teste";
  /** 95: nível vindo do banco (fonte da verdade para as ações) */
  nivel?: "consultora" | "assistente";
  percentual: number | null;
  usos_hoje: number | null;
  limite_usos_hoje: number | null;
};

const fail = (status: number, error: string, extra?: Record<string, unknown>) =>
  NextResponse.json({ error, ...extra }, { status });

function parseBody(raw: unknown, voice = false): { message: string; history: NixTurn[] } | null {
  if (!raw || typeof raw !== "object") return null;
  const { message, history } = raw as { message?: unknown; history?: unknown };
  if (typeof message !== "string") return null;
  const msg = message.trim();
  // 4b: no comando de voz a pergunta vem do áudio (preenchida depois da transcrição)
  if (!voice && (!msg || msg.length > MAX_MESSAGE)) return null;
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

  // 4b: comando de voz = multipart com o áudio (campo "audio") e o histórico (campo "history", JSON).
  // O áudio fica só em memória: é transcrito e descartado.
  let body: ReturnType<typeof parseBody> = null;
  let audio: { data: ArrayBuffer; mime: string } | null = null;
  const isVoice = (req.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data");
  if (isVoice) {
    if (!nixVoiceEnabled(access)) {
      return fail(403, access.level === "assistente" ? NIX_ERRORS.vozDesligada : NIX_ERRORS.vozSoAssistente);
    }
    // tamanho declarado antes de ler (o limite real é conferido de novo abaixo)
    const declared = Number(req.headers.get("content-length") ?? 0);
    if (declared > MAX_AUDIO_BYTES + 200_000) return fail(413, NIX_ERRORS.vozAudio);
    try {
      const form = await req.formData();
      const file = form.get("audio");
      const hist = form.get("history");
      const mime = file instanceof Blob ? audioMime(file.type) : null;
      if (file instanceof Blob && mime && file.size > 0 && file.size <= MAX_AUDIO_BYTES) {
        audio = { data: await file.arrayBuffer(), mime };
        body = parseBody({ message: "", history: typeof hist === "string" && hist ? JSON.parse(hist) : [] }, true);
      }
    } catch {
      body = null;
    }
    if (!body || !audio) return fail(400, NIX_ERRORS.vozAudio);
  } else {
    try {
      body = parseBody(await req.json());
    } catch {
      body = null;
    }
    if (!body) return fail(400, NIX_ERRORS.pergunta(MAX_MESSAGE));
  }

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
      ? fail(429, NIX_ERRORS.usosHoje(limite, check.modo === "teste"), { motivo: "USOS_HOJE", restantes: 0 })
      : fail(429, NIX_ERRORS.teto, { motivo: "TETO", percentual: check.percentual });
  }
  // 4b: transcrição ANTES do stream (falhou = devolve o uso e responde em JSON, como os outros erros).
  // O comando de voz conta 1 uso (a reserva acima); o custo da transcrição entra no teto do mês.
  let voiceCost = 0;
  if (audio) {
    // o banco é a fonte da verdade do nível (teste que passou do 3º dia, plano que mudou)
    const refund = (costBrl = 0) =>
      supabase.rpc("nix_usage_add", {
        p_business: ctx.business.id,
        p_ok: false,
        p_cost_brl: costBrl,
        p_input: 0,
        p_output: 0,
        p_cache_read: 0,
        p_cache_write: 0,
        p_model: nixModel(),
      });
    if (check.nivel !== "assistente") {
      await refund();
      return fail(403, NIX_ERRORS.vozSoAssistente);
    }
    const tr = await transcribe(audio.data, audio.mime, req.signal);
    audio = null; // descarta o áudio
    if (!tr.ok) {
      await refund(tr.costBrl);
      console.info("[nix] voz", JSON.stringify({ ok: false, reason: tr.reason, brl: tr.costBrl }));
      return fail(tr.reason === "ocupado" ? 429 : 422, tr.reason === "vazio" ? NIX_ERRORS.vozVazio : tr.reason === "ocupado" ? NIX_ERRORS.ocupada : NIX_ERRORS.vozFalhou);
    }
    voiceCost = tr.costBrl;
    body.message = tr.text.slice(0, MAX_MESSAGE);
  }

  const restantes =
    check.limite_usos_hoje !== null && check.usos_hoje !== null
      ? Math.max(check.limite_usos_hoje - check.usos_hoje, 0)
      : null;

  // parte fixa (cacheada) e parte do momento
  const [publicPlans, offer] = await Promise.all([getPublicPlans(), getPlanOffer(ctx.business.id)]);
  // Fase 2: consultas ligadas? Ferramentas por papel (a recepção não recebe as de caixa)
  const role = ctx.role as "owner" | "reception";
  const toolsOn = nixToolsEnabled();
  // Fase 3: propostas de ação só para a matriz no nível Assistente (o banco confirma o nível)
  const actionsOn = toolsOn && check.nivel === "assistente" && nixActionsEnabled(ctx.business, role, access);
  const fixed = instrucaoFixa(publicPlans, toolsOn, actionsOn);
  const tools = toolsOn ? [...toolsFor(role), ...actionToolsFor(actionsOn)] : undefined;
  const nixCtx = nixCtxFrom(ctx.business, role, actionsOn);
  const context = contextoDoMomento({
    businessName: ctx.business.name,
    now: agora(ctx.business.timezone),
    today: todayInZone(ctx.business.timezone),
    role,
    plan: plan.kind,
    consultas: toolsOn,
    trial: access.kind === "teste",
    nivel: check.nivel ?? access.level,
    acoes: actionsOn,
    offer,
  });

  const model = nixModel();
  const started = Date.now();
  const enc = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: Record<string, unknown>) => controller.enqueue(enc.encode(JSON.stringify(obj) + "\n"));
      let firstAt = 0;
      let sent = 0;
      let ok = false;
      let stop: string | null | undefined;
      // 4b: a transcrição já custou (entra no teto do mês junto com o Claude)
      let cost = { ...ZERO_USAGE, costBrl: voiceCost };
      const used: string[] = [];
      /** consultas que deram certo (primeiros passos do Início) */
      const consulted: string[] = [];
      let proposals = 0;
      const messages = toMessages(body.history, body.message);
      // 4b: a tela mostra o que a Nix entendeu do áudio como a pergunta da pessoa
      if (isVoice) send({ t: "voz", texto: body.message });

      try {
        // Fase 2: até MAX_TOOL_ROUNDS rodadas de consulta; a última rodada responde só em texto
        for (let round = 0; ; round++) {
          const last = round >= MAX_TOOL_ROUNDS;
          const ai = streamNix({ fixed, context, messages, tools, noMoreTools: last, signal: req.signal });
          let roundUsage: Anthropic.Usage | null | undefined;
          try {
            ai.on("text", (delta) => {
              if (!delta) return;
              if (!firstAt) firstAt = Date.now();
              sent += delta.length;
              send({ t: "d", x: delta });
            });
            const final = await ai.finalMessage();
            roundUsage = final.usage;
            stop = final.stop_reason;

            // conferir o motivo da parada ANTES de rodar ferramentas ou dar a resposta como boa
            if (stop === "tool_use" && tools && !last) {
              const calls = final.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
              // a resposta do modelo volta inteira (com o raciocínio), como a API exige
              messages.push({ role: "assistant", content: final.content });
              const results: Anthropic.ToolResultBlockParam[] = [];
              for (const call of calls.slice(0, MAX_CALLS_PER_ROUND)) {
                used.push(call.name);
                if (isActionToolName(call.name)) {
                  // Fase 3: proposta = cartão na tela; nada é gravado aqui
                  if (proposals >= MAX_PROPOSALS) {
                    results.push({ type: "tool_result", tool_use_id: call.id, content: '{"erro":"Uma ação por vez: espere a pessoa decidir o cartão."}', is_error: true });
                    continue;
                  }
                  send({ t: "tool", label: ACTION_LABEL[call.name] });
                  const p = await proposeAction(nixCtx, call.name, call.input);
                  if (p.card) {
                    proposals++;
                    send({ t: "acao", card: p.card });
                  }
                  results.push({ type: "tool_result", tool_use_id: call.id, content: p.outcome.content, is_error: p.outcome.isError });
                  continue;
                }
                send({ t: "tool", label: isToolName(call.name) ? TOOL_LABEL[call.name] : "Consultando…" });
                const r = await runTool(nixCtx, call.name, call.input);
                if (!r.isError) consulted.push(call.name);
                results.push({ type: "tool_result", tool_use_id: call.id, content: r.content, is_error: r.isError });
              }
              // pedido acima do limite numa rodada: responde sem rodar (todo tool_use precisa de resultado)
              for (const call of calls.slice(MAX_CALLS_PER_ROUND)) {
                results.push({ type: "tool_result", tool_use_id: call.id, content: '{"erro":"Limite de consultas por vez."}', is_error: true });
              }
              messages.push({ role: "user", content: results });
              if (sent) {
                send({ t: "d", x: "\n\n" });
                sent += 2;
              }
              continue;
            }
          } finally {
            cost = addUsage(cost, usageCost(model, roundUsage ?? ai.currentMessage?.usage));
          }

          if (stop === "refusal") {
            send(sent ? { t: "d", x: `\n\n${NIX_ERRORS.recusou}` } : { t: "erro", error: NIX_ERRORS.recusou });
            ok = sent > 0;
          } else if (!sent && !proposals) {
            send({ t: "erro", error: NIX_ERRORS.semResposta });
          } else {
            if (stop === "max_tokens") send({ t: "d", x: `\n\n${NIX_ERRORS.cortada}` });
            ok = true;
          }
          break;
        }
      } catch (e) {
        const aborted = e instanceof Anthropic.APIUserAbortError || req.signal.aborted;
        if (!aborted) {
          const status = e instanceof Anthropic.APIError ? e.status : undefined;
          console.error("[nix] claude", status, e instanceof Error ? e.message : e);
          send({ t: "erro", error: apiError(e).error });
        }
        // resposta interrompida no meio ainda conta como uso; sem nenhuma palavra, devolve
        ok = sent > 0;
      }

      // custo real de todas as rodadas (o que foi gerado é cobrado, mesmo com falha) + fecha a reserva do uso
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
          // Fase 2: só os nomes das consultas, sem dados de cliente
          tools: used,
          cards: proposals,
          voz: isVoice,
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
        // primeiro acesso: anota “perguntou sobre o dia” e “falou por voz” antes de a tela conferir
        if (role === "owner" && access.kind === "teste") {
          await markNixFirstSteps(ctx.business as unknown as Parameters<typeof markNixFirstSteps>[0], {
            tools: consulted,
            proposals,
            voice: isVoice,
          });
        }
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
