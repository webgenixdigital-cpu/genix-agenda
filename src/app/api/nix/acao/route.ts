// Nix, Fase 3: confirmar ou cancelar um cartão de ação. NÃO chama o Claude e não gasta uso.
// Só o toque da MESMA pessoa (matriz) executa, uma única vez, dentro da validade (5 min):
// nix_action_claim troca pendente → executando numa operação só, conferindo o hash do código secreto
// que só a tela recebeu. A execução usa a mesma server action da tela (lib/nix/actions.ts → executeAction),
// com a sessão de quem tocou: RLS, gatilhos e travas de plano valem igual.
import { NextResponse } from "next/server";
import { NIX_ERRORS } from "@/content/nix";
import { getAdminContext } from "@/lib/admin";
import { nixAccess, nixActionsEnabled, nixEnabled } from "@/lib/nix/access";
import { executeAction, hashNonce } from "@/lib/nix/actions";
import { getPlanContext } from "@/lib/plan";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CLAIM_ERRORS: Record<string, string> = {
  VENCIDA: "Esse cartão venceu (vale 5 minutos). Peça de novo à Nix.",
  JA_DECIDIDA: "Esse cartão já foi decidido.",
  NAO_ENCONTRADA: "Cartão não encontrado.",
  CODIGO_INVALIDO: "Cartão inválido. Peça de novo à Nix.",
  SEM_PERMISSAO: "Só a matriz pode confirmar ações da Nix.",
};

const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status });

export async function POST(req: Request) {
  if (!nixEnabled()) return fail(503, NIX_ERRORS.desligada);
  const ctx = await getAdminContext();
  if (ctx.role !== "owner") return fail(403, CLAIM_ERRORS.SEM_PERMISSAO);
  const plan = await getPlanContext(ctx.business.id);
  const access = nixAccess(ctx, plan);
  if (access.kind !== "pago" && access.kind !== "teste") return fail(403, NIX_ERRORS.plano);
  // cancelar um cartão sempre pode; confirmar exige o nível Assistente (o banco confere de novo no claim)
  const canAct = nixActionsEnabled(ctx.business, ctx.role, access);

  type Body = { id?: unknown; nonce?: unknown; decisao?: unknown };
  const body = (await req.json().catch(() => null)) as Body | null;
  const id = body?.id;
  const nonce = body?.nonce;
  const decisao = body?.decisao;
  if (typeof id !== "string" || !UUID.test(id) || (decisao !== "confirmar" && decisao !== "cancelar")) {
    return fail(400, "Pedido inválido.");
  }

  const supabase = createClient();

  if (decisao === "cancelar") {
    const { error } = await supabase.rpc("nix_action_reject", { p_id: id });
    if (error) return fail(409, CLAIM_ERRORS.JA_DECIDIDA);
    return NextResponse.json({ ok: true, status: "recusada" });
  }

  if (!canAct) return fail(403, NIX_ERRORS.acoesSoAssistente);
  if (typeof nonce !== "string" || nonce.length < 16 || nonce.length > 64) return fail(400, CLAIM_ERRORS.CODIGO_INVALIDO);
  const { data: claimed, error: claimError } = await supabase.rpc("nix_action_claim", { p_id: id, p_nonce_hash: hashNonce(nonce) });
  if (claimError) {
    console.error("[nix] acao claim", claimError.code, claimError.message);
    return fail(503, NIX_ERRORS.indisponivel);
  }
  const c = claimed as { erro?: string; business_id?: string; tool?: string; payload?: Record<string, string | null> };
  if (c.erro) return fail(409, CLAIM_ERRORS[c.erro] ?? CLAIM_ERRORS.NAO_ENCONTRADA);
  // a ação é deste espaço (1 login = 1 espaço; confere mesmo assim)
  if (c.business_id !== ctx.business.id || !c.tool || !c.payload) {
    await supabase.rpc("nix_action_finish", { p_id: id, p_ok: false, p_result: "espaço diferente" });
    return fail(403, CLAIM_ERRORS.SEM_PERMISSAO);
  }

  let result: Awaited<ReturnType<typeof executeAction>>;
  try {
    result = await executeAction({ id: ctx.business.id, name: ctx.business.name }, c.tool, c.payload);
  } catch (e) {
    console.error("[nix] acao executar", c.tool, e instanceof Error ? e.message : e);
    result = { ok: false, error: "Não foi possível concluir a ação." };
  }
  const { error: finishError } = await supabase.rpc("nix_action_finish", {
    p_id: id,
    p_ok: result.ok,
    p_result: result.ok ? result.message : result.error,
  });
  if (finishError) console.error("[nix] acao finish", finishError.code, finishError.message);
  // métricas sem dados de cliente
  console.info("[nix] acao", JSON.stringify({ tool: c.tool, ok: result.ok }));

  return result.ok
    ? NextResponse.json({
        ok: true,
        status: "executada",
        message: result.message,
        link: result.link ?? null,
        whatsapp: result.whatsapp ?? null,
      })
    : NextResponse.json({ ok: false, status: "erro", error: result.error }, { status: 422 });
}
