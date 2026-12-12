// Nix, Fase 2: resumo do dia mostrado ao abrir a janela. NÃO chama o Claude e não gasta uso.
// Mesmo acesso da Nix (Equipe pago ou teste; matriz e recepção) e consultas ligadas (NIX_TOOLS_ENABLED).
// Leitura com a sessão de quem abriu (RLS), como a tela Início.
import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin";
import { nixAccess, nixToolsEnabled } from "@/lib/nix/access";
import { daySummary, nixCtxFrom } from "@/lib/nix/executor";
import { getPlanContext } from "@/lib/plan";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!nixToolsEnabled()) return NextResponse.json({ resumo: null });
  const ctx = await getAdminContext();
  const plan = await getPlanContext(ctx.business.id);
  const access = nixAccess(ctx, plan);
  if (access.kind !== "pago" && access.kind !== "teste") return NextResponse.json({ resumo: null }, { status: 403 });
  try {
    const s = await daySummary(nixCtxFrom(ctx.business, ctx.role as "owner" | "reception"));
    return NextResponse.json(
      {
        resumo: {
          atendimentos: s.atendimentos,
          concluidos: s.concluidos,
          emAtendimento: s.em_atendimento,
          proximo: s.proximo ? { inicio: s.proximo.inicio, cliente: s.proximo.cliente, servico: s.proximo.servico } : null,
          aConfirmar: s.a_confirmar_a_partir_de_hoje,
          pagamentosPendentes: s.pagamentos_pendentes,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e) {
    console.error("[nix] resumo", e instanceof Error ? e.message : e);
    return NextResponse.json({ resumo: null }, { status: 500 });
  }
}
