"use server";

// Renovação da assinatura (107): conferir o pagamento no Asaas e pedir o plano anual.
import { revalidatePath } from "next/cache";
import { getEditorContext } from "@/lib/admin";
import { AsaasError } from "@/lib/asaas";
import { getPlanContext } from "@/lib/plan";
import { ANNUAL_ERRORS, createAnnualCharge, syncPaidPeriod, type RenewalCheck } from "@/lib/renewal";

const ONLY_OWNER = "Somente o dono do espaço pode ver a assinatura.";
const OFFLINE = "Não foi possível falar com o sistema de pagamentos. Tente de novo em instantes.";

/** Lê a situação real no Asaas; se o pagamento caiu e o aviso não chegou, libera na hora. */
export async function checkRenewal(): Promise<{ ok: true; check: RenewalCheck | null } | { ok: false; error: string }> {
  const ctx = await getEditorContext();
  if (ctx.role !== "owner") return { ok: false, error: ONLY_OWNER };
  try {
    const check = await syncPaidPeriod(ctx.business.id);
    revalidatePath("/admin", "layout");
    return { ok: true, check };
  } catch (e) {
    console.error("Conferência da renovação falhou", ctx.business.id, e);
    return { ok: false, error: OFFLINE };
  }
}

/** Mensal → anual: gera a cobrança do ano. O plano só muda quando ela for paga (webhook). */
export async function startAnnual(): Promise<{ ok: true; invoiceUrl: string } | { ok: false; error: string }> {
  const ctx = await getEditorContext();
  if (ctx.role !== "owner") return { ok: false, error: ONLY_OWNER };
  if ((await getPlanContext(ctx.business.id)).internal) return { ok: false, error: ANNUAL_ERRORS.UNAVAILABLE };
  try {
    const { invoiceUrl } = await createAnnualCharge(ctx.business.id, ctx.business.name, ctx.userId);
    revalidatePath("/admin", "layout");
    return { ok: true, invoiceUrl };
  } catch (e) {
    const known = e instanceof Error && (Object.values(ANNUAL_ERRORS) as string[]).includes(e.message);
    if (!known) console.error("Cobrança do anual falhou", ctx.business.id, e);
    return { ok: false, error: known ? (e as Error).message : e instanceof AsaasError ? `Asaas: ${e.message}` : OFFLINE };
  }
}
