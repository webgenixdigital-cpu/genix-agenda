import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { NixAtendenteManager, type NixAtendenteOverview } from "@/components/genix/nix-atendente-manager";
import { NixUsageManager, type NixOverview } from "@/components/genix/nix-usage-manager";
import { createClient } from "@/lib/supabase/server";
import { NicheManager, type AdminNiche } from "@/components/genix/niche-manager";
import { ProfileFieldsManager, type AdminField } from "@/components/genix/profile-fields-manager";
import { WhatsappManager, type WhatsappOverview } from "@/components/genix/whatsapp-manager";
import { defaultProviderName } from "@/lib/whatsapp/provider";
import { RevenueLimitsManager } from "@/components/genix/revenue-limits-manager";
import { loadLimits } from "@/lib/faturamento-data";
import { todayISO } from "@/lib/dates";
import { BillingManager, type BillingOverview } from "@/components/genix/billing-manager";
import { ReferralsManager, type GenixReferral } from "@/components/genix/referrals-manager";
import { SearchVisibilityManager, type SearchOverview } from "@/components/genix/search-visibility-manager";
import { asaas, type AsaasSubscription } from "@/lib/asaas";
import { billingQuote } from "@/lib/billing";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Administração | Genix Agenda", robots: { index: false, follow: false } };

type Props = { searchParams: { aba?: string } };

/** Assinaturas (29): visão do banco + valor lido agora no Asaas + cupom de lançamento (53) */
async function loadBilling(supabase: ReturnType<typeof createClient>): Promise<BillingOverview[]> {
  const [{ data }, { data: discounts }] = await Promise.all([
    supabase.rpc("genix_billing_overview"),
    supabase
      .from("subscription_discounts")
      .select("business_id, coupon_code, status, starts_on, ends_on")
      .neq("status", "anulado"),
  ]);
  const rows = (data ?? []) as Omit<BillingOverview, "asaas_value" | "discount">[];
  const byBusiness = new Map((discounts ?? []).map((d) => [d.business_id as string, d as BillingOverview["discount"]]));
  const num = (v: unknown) => (v == null ? null : Number(v));
  return Promise.all(
    rows.map(async (r) => {
      let asaasValue: number | null = null;
      let expected = num(r.expected);
      if (r.asaas_subscription_id) {
        const s = await asaas<AsaasSubscription>(`/subscriptions/${r.asaas_subscription_id}`).catch(() => null);
        if (s) {
          asaasValue = Number(s.value);
          // o valor no Asaas é o do próximo vencimento a ser gerado: esperado para a mesma data (cupom)
          const q = await billingQuote(r.business_id, { ref: s.nextDueDate });
          if (q) expected = q.total;
        }
      }
      return {
        ...r,
        amount: num(r.amount),
        expected,
        asaas_value: asaasValue,
        discount: byBusiness.get(r.business_id) ?? null,
        open_extras: Number(r.open_extras),
        overdue_extras: Number(r.overdue_extras),
        blocked_professionals: Number(r.blocked_professionals),
      };
    })
  );
}

export default async function GenixAdminPage({ searchParams }: Props) {
  const aba = (["fichas", "whatsapp", "limites", "assinaturas", "indicacoes", "buscadores", "nix"] as const).find((a) => a === searchParams.aba) ?? "nichos";
  const supabase = createClient();

  // Só administradores da plataforma. Para os demais, a página "não existe".
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();
  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  if (!isAdmin) notFound();

  const [{ data: niches }, { data: templates }, { data: usage }, { data: fields }, { data: whatsapp }] = await Promise.all([
    supabase
      .from("niches")
      .select("id, segment, name, description, icon, sort_order, active, featured, featured_order, keywords")
      .order("sort_order"),
    supabase
      .from("niche_service_templates")
      .select("id, niche_id, name, category, description, duration_min, price, sort_order")
      .order("sort_order"),
    supabase.rpc("niche_usage_summary"),
    supabase
      .from("niche_profile_fields")
      .select("id, niche_id, key, label, type, options, help, sort_order, active")
      .order("sort_order"),
    aba === "whatsapp" ? supabase.rpc("genix_whatsapp_overview") : Promise.resolve({ data: [] }),
  ]);
  const limits = aba === "limites" ? await loadLimits() : [];
  const billing = aba === "assinaturas" ? await loadBilling(supabase) : [];
  const referrals = aba === "indicacoes" ? await supabase.rpc("genix_referrals_overview") : null;
  // ocultar dos buscadores (30); erro = migration ainda não aplicada
  const search = aba === "buscadores" ? await supabase.rpc("genix_search_overview") : null;
  // gasto da Nix no mês (82/93); função inexistente = migration não aplicada; outro erro aparece na tela
  const [nixUsage, nixVitrine] =
    aba === "nix"
      ? await Promise.all([supabase.rpc("genix_nix_overview"), supabase.rpc("genix_nix_atendente_overview")])
      : [null, null];

  const usageMap = new Map(((usage ?? []) as { niche_id: string; businesses: number }[]).map((u) => [u.niche_id, u.businesses]));

  const list: AdminNiche[] = (niches ?? []).map((n) => ({
    ...n,
    usage: usageMap.get(n.id) ?? 0,
    templates: (templates ?? [])
      .filter((t) => t.niche_id === n.id)
      .map((t) => ({ ...t, price: Number(t.price) })),
  }));

  return (
    <div className="min-h-svh bg-stone-50">
      <header className="border-b bg-foreground text-background">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 md:px-6">
          <p className="flex items-center gap-2 font-heading text-xl">
            <ShieldCheck className="h-5 w-5 text-[#F2C078]" /> Genix · Administração
          </p>
          <Link href="/admin" className="text-sm text-stone-300 underline hover:text-white">
            Voltar ao painel
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
        <div>
          <h1 className="text-3xl md:text-4xl">Catálogo de nichos</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Os nichos aparecem no cadastro, nas Configurações dos espaços e na página inicial.
          </p>
        </div>

        {/* Abas */}
        <nav className="inline-flex flex-wrap rounded-xl border bg-white p-1" aria-label="Seções">
          {[
            { key: "nichos", label: "Nichos e serviços", href: "/genix" },
            { key: "fichas", label: "Fichas técnicas", href: "/genix?aba=fichas" },
            { key: "whatsapp", label: "WhatsApp", href: "/genix?aba=whatsapp" },
            { key: "limites", label: "Limites de faturamento", href: "/genix?aba=limites" },
            { key: "assinaturas", label: "Assinaturas", href: "/genix?aba=assinaturas" },
            { key: "indicacoes", label: "Indicações", href: "/genix?aba=indicacoes" },
            { key: "buscadores", label: "Buscadores", href: "/genix?aba=buscadores" },
            { key: "nix", label: "Nix", href: "/genix?aba=nix" },
          ].map((t) => (
            <Link
              key={t.key}
              href={t.href}
              className={
                "inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium transition-colors " +
                (aba === t.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")
              }
              data-testid={`aba-${t.key}`}
            >
              {t.label}
            </Link>
          ))}
        </nav>

        {aba === "nichos" ? (
          <NicheManager niches={list} />
        ) : aba === "assinaturas" ? (
          <BillingManager rows={billing} />
        ) : aba === "indicacoes" ? (
          <ReferralsManager rows={(referrals?.data ?? []) as GenixReferral[]} />
        ) : aba === "buscadores" ? (
          <SearchVisibilityManager rows={(search?.data ?? []) as SearchOverview[]} missing={!!search?.error} />
        ) : aba === "nix" ? (
          <div className="space-y-6">
            <NixUsageManager
              rows={(nixUsage?.data ?? []) as NixOverview[]}
              missing={nixUsage?.error?.code === "PGRST202" || nixUsage?.error?.code === "42883"}
              error={nixUsage?.error?.message ?? null}
            />
            <NixAtendenteManager
              rows={(nixVitrine?.data ?? []) as NixAtendenteOverview[]}
              missing={nixVitrine?.error?.code === "PGRST202" || nixVitrine?.error?.code === "42883"}
              error={nixVitrine?.error?.message ?? null}
            />
          </div>
        ) : aba === "limites" ? (
          <RevenueLimitsManager limits={limits} today={todayISO()} />
        ) : aba === "whatsapp" ? (
          <WhatsappManager
            defaultProvider={defaultProviderName()}
            rows={((whatsapp ?? []) as WhatsappOverview[]).map((r) => ({
              ...r,
              sent_7d: Number(r.sent_7d),
              failed_7d: Number(r.failed_7d),
            }))}
          />
        ) : (
          <ProfileFieldsManager niches={list} fields={(fields ?? []) as AdminField[]} />
        )}
      </main>
    </div>
  );
}
