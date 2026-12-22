"use server";

// Nix atendente (adicional da 103), etapa 2: contratar, abrir fatura, cancelar e recarga.
// Assinatura PRÓPRIA no Asaas (só cartão, só mensal), separada da assinatura do plano:
// externalReference addon:nix_atendente:<business_id>. Recarga = cobrança avulsa
// (cartão ou Pix), externalReference addon_credit:<id>. Quem libera a Nix é o webhook
// (addon_cycle_open / addon_credit_paid); aqui só se cria a cobrança.
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getEditorContext } from "@/lib/admin";
import { asaas, AsaasError, type AsaasPayment, type AsaasSubscription } from "@/lib/asaas";
import { getPlanContext } from "@/lib/plan";
import {
  ADDON_CREDIT_REF, ADDON_REF, addonCatalog, addonRow, canContractAddon, NIX_ATENDENTE, nixAtendenteSales,
} from "@/lib/addons";
import { NIX_ATENDENTE_TEXT as T } from "@/content/nix";
import { clientIp } from "@/lib/turnstile";

type Result = { ok: true; invoiceUrl?: string; message?: string } | { ok: false; error: string };

const todayISO = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

function friendly(e: unknown) {
  if (e instanceof AsaasError) return `Asaas: ${e.message}`;
  return "Não foi possível falar com o sistema de pagamentos. Tente de novo em instantes.";
}

function refresh() {
  revalidatePath("/admin/assinatura");
  // chave e aviso de “descansando” também aparecem nas Configurações e no Início
  revalidatePath("/admin/configuracoes", "layout");
  revalidatePath("/admin");
}

/** matriz + venda liberada; devolve o contexto ou o erro */
async function ownerOnly() {
  const ctx = await getEditorContext();
  if (ctx.role !== "owner") return { ok: false as const, error: T.errors.onlyOwner as string };
  if (!nixAtendenteSales()) return { ok: false as const, error: T.errors.unavailable as string };
  return { ok: true as const, ctx };
}

/** cliente do Asaas do espaço (o mesmo da assinatura do plano) */
async function asaasCustomerOf(businessId: string): Promise<string | null> {
  const { data } = await createAdminClient()
    .from("subscriptions")
    .select("asaas_customer_id")
    .eq("business_id", businessId)
    .maybeSingle();
  return (data?.asaas_customer_id as string | null) ?? null;
}

/**
 * Cartão já usado na assinatura da Nix atendente: token da cobrança paga mais recente (o Asaas
 * devolve `creditCard.creditCardToken` quando o cartão foi tokenizado). Sem token = null (vai para a fatura).
 */
async function savedCardOf(subscriptionId: string | null): Promise<{ token: string; last4: string | null } | null> {
  if (!subscriptionId) return null;
  for (const status of ["CONFIRMED", "RECEIVED"]) {
    const r = await asaas<{ data: AsaasPayment[] }>(`/subscriptions/${subscriptionId}/payments?status=${status}&limit=10`);
    const paid = (r.data ?? []).sort((a, b) => (a.dueDate < b.dueDate ? 1 : -1));
    for (const p of paid) {
      const full = p.creditCard ? p : await asaas<AsaasPayment>(`/payments/${p.id}`);
      const token = full.creditCard?.creditCardToken;
      if (token) return { token, last4: full.creditCard?.creditCardNumber ?? null };
    }
  }
  return null;
}

/** fatura em aberto (pendente ou vencida) mais recente de uma assinatura do Asaas */
async function openInvoiceOf(subscriptionId: string): Promise<string | null> {
  for (const status of ["OVERDUE", "PENDING"]) {
    const r = await asaas<{ data: AsaasPayment[] }>(`/subscriptions/${subscriptionId}/payments?status=${status}&limit=10`);
    const p = (r.data ?? []).sort((a, b) => (a.dueDate < b.dueDate ? 1 : -1))[0];
    if (p?.invoiceUrl) return p.invoiceUrl;
  }
  return null;
}

// ---------------------------------------------------------------------
// PARTE 1 — Contratar (assinatura própria, cartão, mensal, vence hoje)
// ---------------------------------------------------------------------
export async function contractNixAtendente(): Promise<Result> {
  const g = await ownerOnly();
  if (!g.ok) return { ok: false, error: g.error };
  const { ctx } = g;
  const biz = ctx.business;

  // só plano pago (Básico em diante): Grátis e teste ficam de fora (decisão de 18/12)
  const plan = await getPlanContext(biz.id);
  if (!canContractAddon(plan)) return { ok: false, error: T.errors.needsPaidPlan };

  const current = await addonRow(biz.id);
  if (current?.status === "cortesia") return { ok: false, error: T.errors.courtesy };
  if (current?.status === "ativo" || current?.status === "inadimplente") return { ok: false, error: T.errors.alreadyActive };
  if (current?.status === "aguardando_pagamento" && current.asaas_subscription_id) {
    return { ok: false, error: T.errors.alreadyPending };
  }
  if (current?.status === "cancelado" && current.cancel_at && new Date(current.cancel_at) > new Date()) {
    return { ok: false, error: T.errors.stillValid };
  }

  const customer = await asaasCustomerOf(biz.id);
  if (!customer) return { ok: false, error: T.errors.noCustomer };

  const catalog = await addonCatalog();
  if (!catalog?.active) return { ok: false, error: T.errors.unavailable };

  const admin = createAdminClient();
  try {
    const s = await asaas<AsaasSubscription>("/subscriptions", {
      method: "POST",
      body: {
        customer,
        billingType: "CREDIT_CARD",
        value: Number(catalog.monthly_price),
        nextDueDate: todayISO(),
        cycle: "MONTHLY",
        description: `Genix Agenda ${catalog.name} (mensal) - ${biz.name}`,
        externalReference: `${ADDON_REF}${NIX_ATENDENTE}:${biz.id}`,
      },
    });

    const { error } = await admin.from("business_addons").upsert(
      {
        business_id: biz.id,
        addon: NIX_ATENDENTE,
        status: "aguardando_pagamento",
        enabled: true,
        asaas_subscription_id: s.id,
        cycle_started_at: null,
        cycle_ends_at: null,
        cycle_used_brl: 0,
        cancel_at: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "business_id,addon" }
    );
    if (error) {
      // sem registro aqui a cobrança ficaria solta: desfaz no Asaas
      await asaas(`/subscriptions/${s.id}`, { method: "DELETE" }).catch(() => undefined);
      return { ok: false, error: T.errors.generic };
    }

    const invoiceUrl = (await openInvoiceOf(s.id).catch(() => null)) ?? undefined;
    refresh();
    return { ok: true, invoiceUrl };
  } catch (e) {
    return { ok: false, error: friendly(e) };
  }
}

// ---------------------------------------------------------------------
// PARTE 2 — Abrir a fatura em aberto (1ª cobrança ou mensalidade vencida)
// ---------------------------------------------------------------------
export async function openNixAtendenteInvoice(): Promise<Result> {
  const g = await ownerOnly();
  if (!g.ok) return { ok: false, error: g.error };
  const row = await addonRow(g.ctx.business.id);
  if (!row?.asaas_subscription_id) return { ok: false, error: T.errors.noInvoice };
  try {
    const url = await openInvoiceOf(row.asaas_subscription_id);
    return url ? { ok: true, invoiceUrl: url } : { ok: false, error: T.errors.noInvoice };
  } catch (e) {
    return { ok: false, error: friendly(e) };
  }
}

// ---------------------------------------------------------------------
// PARTE 3 — Cancelar
// Aguardando a 1ª cobrança: desfaz (nada foi pago). Ativa: remove a assinatura no
// Asaas (não gera a próxima) e a Nix atende até o fim do mês pago. Vencida: encerra.
// ---------------------------------------------------------------------
export async function cancelNixAtendente(): Promise<Result> {
  const g = await ownerOnly();
  if (!g.ok) return { ok: false, error: g.error };
  const bid = g.ctx.business.id;
  const row = await addonRow(bid);
  if (!row || !["aguardando_pagamento", "ativo", "inadimplente"].includes(row.status)) {
    return { ok: false, error: T.errors.notContracted };
  }

  try {
    if (row.asaas_subscription_id) {
      await asaas(`/subscriptions/${row.asaas_subscription_id}`, { method: "DELETE" });
    }
  } catch (e) {
    // já removida no Asaas: segue e acerta aqui
    if (!(e instanceof AsaasError && e.status === 404)) return { ok: false, error: friendly(e) };
  }

  const keepsCycle = row.status === "ativo" && !!row.cycle_ends_at && new Date(row.cycle_ends_at) > new Date();
  const { error } = await createAdminClient()
    .from("business_addons")
    .update({
      status: keepsCycle ? "cancelado" : "encerrado",
      cancel_at: keepsCycle ? row.cycle_ends_at : new Date().toISOString(),
      asaas_subscription_id: null,
      updated_at: new Date().toISOString(),
    })
    .eq("business_id", bid)
    .eq("addon", NIX_ATENDENTE);
  if (error) return { ok: false, error: T.errors.generic };

  refresh();
  return { ok: true, message: keepsCycle ? T.cancelledUntil(row.cycle_ends_at!) : T.cancelledNow };
}

// ---------------------------------------------------------------------
// PARTE 4 — Recarga (avulsa, cartão ou Pix, vence hoje)
// ---------------------------------------------------------------------
export async function buyNixAtendenteRecharge(input: { billingType: "CREDIT_CARD" | "PIX" }): Promise<Result> {
  const g = await ownerOnly();
  if (!g.ok) return { ok: false, error: g.error };
  const biz = g.ctx.business;
  if (input?.billingType !== "CREDIT_CARD" && input?.billingType !== "PIX") return { ok: false, error: T.errors.chooseMethod };

  const row = await addonRow(biz.id);
  if (!row || !["ativo", "cortesia", "cancelado"].includes(row.status)) return { ok: false, error: T.errors.notContracted };
  if (row.status === "cancelado" && (!row.cancel_at || new Date(row.cancel_at) <= new Date())) {
    return { ok: false, error: T.errors.notContracted };
  }

  const admin = createAdminClient();
  // cartão: cobra na hora no cartão da assinatura da Nix (pedido de 21/12); sem cartão salvo, fatura
  const saved = input.billingType === "CREDIT_CARD"
    ? await savedCardOf(row.asaas_subscription_id).catch(() => null)
    : null;

  // 1 recarga aguardando por vez: reabre a mesma fatura (no cartão salvo, a fatura antiga sai)
  const { data: open } = await admin
    .from("addon_credits")
    .select("id, asaas_payment_id")
    .eq("business_id", biz.id)
    .eq("addon", NIX_ATENDENTE)
    .eq("status", "aguardando_pagamento")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (open?.asaas_payment_id && saved) {
    await asaas(`/payments/${open.asaas_payment_id}`, { method: "DELETE" }).catch(() => undefined);
    await admin.from("addon_credits").update({ status: "cancelado" }).eq("id", open.id).eq("status", "aguardando_pagamento");
  } else if (open?.asaas_payment_id) {
    try {
      const p = await asaas<AsaasPayment>(`/payments/${open.asaas_payment_id}`);
      if (p.invoiceUrl && (p.status === "PENDING" || p.status === "OVERDUE")) return { ok: true, invoiceUrl: p.invoiceUrl };
    } catch {
      // não achou no Asaas: cria outra abaixo
    }
    await admin.from("addon_credits").update({ status: "cancelado" }).eq("id", open.id).eq("status", "aguardando_pagamento");
  }

  const customer = await asaasCustomerOf(biz.id);
  if (!customer) return { ok: false, error: T.errors.noCustomer };
  const catalog = await addonCatalog();
  if (!catalog?.active) return { ok: false, error: T.errors.unavailable };

  const { data: credit, error } = await admin
    .from("addon_credits")
    .insert({
      business_id: biz.id,
      addon: NIX_ATENDENTE,
      price: Number(catalog.topup_price),
      cost_brl: Number(catalog.topup_cost_brl),
    })
    .select("id")
    .single();
  if (error || !credit) return { ok: false, error: T.errors.generic };

  const base = {
    customer,
    value: Number(catalog.topup_price),
    dueDate: todayISO(),
    description: `Genix Agenda ${catalog.name} - recarga - ${biz.name}`,
    externalReference: `${ADDON_CREDIT_REF}${credit.id}`,
  };

  if (saved) {
    try {
      const p = await asaas<AsaasPayment>("/payments", {
        method: "POST",
        body: { ...base, billingType: "CREDIT_CARD", creditCardToken: saved.token, remoteIp: clientIp() },
      });
      await admin.from("addon_credits").update({ asaas_payment_id: p.id }).eq("id", credit.id);
      // aprovada: o webhook (PAYMENT_CONFIRMED) soma a recarga; aqui já marca para a tela não esperar
      if (p.status === "CONFIRMED" || p.status === "RECEIVED") {
        await admin.rpc("addon_credit_paid", { p_payment: p.id });
        refresh();
        return { ok: true, message: T.rechargePaid(saved.last4) };
      }
      refresh();
      return p.invoiceUrl ? { ok: true, invoiceUrl: p.invoiceUrl } : { ok: true, message: T.rechargeProcessing };
    } catch {
      // recusado: segue para a fatura (o cliente escolhe outro cartão lá)
    }
  }

  try {
    const p = await asaas<AsaasPayment>("/payments", { method: "POST", body: { ...base, billingType: input.billingType } });
    await admin.from("addon_credits").update({ asaas_payment_id: p.id }).eq("id", credit.id);
    refresh();
    return { ok: true, invoiceUrl: p.invoiceUrl };
  } catch (e) {
    await admin.from("addon_credits").update({ status: "cancelado" }).eq("id", credit.id);
    return { ok: false, error: friendly(e) };
  }
}

// ---------------------------------------------------------------------
// PARTE 5 — Chave: a Nix atende na vitrine (liga/desliga sem cancelar)
// ---------------------------------------------------------------------
export async function setNixAtendenteEnabled(enabled: boolean): Promise<Result> {
  const ctx = await getEditorContext();
  if (ctx.role !== "owner") return { ok: false, error: T.errors.onlyOwner };
  const { error } = await createClient().rpc("save_nix_atendente_enabled", { p_business: ctx.business.id, p_enabled: !!enabled });
  if (error) {
    return { ok: false, error: error.message.includes("ADICIONAL_NAO_CONTRATADO") ? T.errors.notContracted : T.errors.generic };
  }
  refresh();
  return { ok: true };
}
