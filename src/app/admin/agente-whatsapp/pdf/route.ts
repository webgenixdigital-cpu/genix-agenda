// PDF de conhecimento para o agente de IA do WhatsApp Business (109)
import { NextResponse } from "next/server";
import { requireRoles } from "@/lib/admin";
import { buildAgentPack } from "@/lib/agente-whatsapp";
import { loadAgentProfile, loadAgentSource } from "@/lib/agente-whatsapp-data";
import { buildPdf } from "@/lib/simple-pdf";

export const dynamic = "force-dynamic";

export async function GET() {
  const { business, role } = await requireRoles(["owner", "viewer"]);
  const [source, { answers }] = await Promise.all([loadAgentSource(business.id, role), loadAgentProfile(business.id)]);
  if (!source) return NextResponse.json({ error: "Espaço não encontrado." }, { status: 404 });
  const { doc } = buildAgentPack(source, answers);
  return new NextResponse(new Uint8Array(buildPdf(doc, doc[0].text)), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="agente-whatsapp-${business.slug}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
