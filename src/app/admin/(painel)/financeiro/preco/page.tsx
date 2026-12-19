import { CheckCircle2, Circle } from "lucide-react";
import { Ajuda } from "@/components/ajuda";
import { createClient } from "@/lib/supabase/server";
import { requireRoles } from "@/lib/admin";
import { allows, getPlanContext } from "@/lib/plan";
import { LockedFeature, LockedFeatureCard } from "@/components/admin/locked-feature";
import { BackLink } from "@/components/admin/back-link";
import { PricingCalculator, type CalcService, type CalcSettings } from "@/components/admin/financeiro/pricing-calculator";
import { ServiceProfitList } from "@/components/admin/financeiro/service-profit-list";
import { MarginCard, MarginUnavailable } from "@/components/admin/financeiro/margin-card";
import { loadMarginSummary } from "@/lib/margin-data";
import { presetRange } from "@/lib/cash-period";
import { todayInZone } from "@/lib/dates";
import { fixedMonthly, type PricingBase } from "@/lib/pricing";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Props = { searchParams: { servico?: string } };

// Preço certo (etapa 4b; era a aba “Preço”, 69): matriz e demonstração.
// 1) quanto sobrou no mês (margem, Básico+) → 2) lucro por serviço com selo (Básico+: margem bruta;
// Profissional+ com a base salva: lucro real) → 3) a base do cálculo em 4 passos + calculadora (Profissional+).
export default async function PrecoPage({ searchParams }: Props) {
  const { business } = await requireRoles(["owner", "viewer"]);
  const plan = await getPlanContext(business.id);
  if (plan.tier === "gratis") return <LockedFeature feature="financeiro" />;

  const pro = allows(plan, "profissional");
  const supabase = createClient();
  const today = todayInZone(business.timezone || "America/Sao_Paulo");
  const month = presetRange("mes", today);
  const [{ data: saved }, { data: sug }, margin] = await Promise.all([
    pro ? supabase.from("pricing_settings").select("*").eq("business_id", business.id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.rpc("pricing_suggestions", { p_business: business.id }),
    loadMarginSummary(supabase, business.id, month.de, month.ate),
  ]);

  const s = (sug ?? {}) as {
    expenses?: Record<string, number>;
    hours_month?: number | null;
    commission_avg?: number | null;
    services?: { id: string; name: string; kind: string | null; price: number; duration_min: number; cost: number | null }[];
  };
  const num = (v: unknown) => (v == null ? null : Number(v));
  const settings: CalcSettings | null = saved
    ? {
        regime: (saved.regime as CalcSettings["regime"]) ?? null,
        tax_pct: Number(saved.tax_pct),
        fixed_costs: ((saved.fixed_costs ?? []) as { key: string; label: string; amount: number }[]).map((c) => ({ ...c, amount: Number(c.amount) })),
        hours_month: num(saved.hours_month),
        fee_credito_pct: Number(saved.fee_credito_pct),
        fee_debito_pct: Number(saved.fee_debito_pct),
        fee_pix_pct: Number(saved.fee_pix_pct),
        fee_dinheiro_pct: Number(saved.fee_dinheiro_pct),
        commission_pct: Number(saved.commission_pct),
        target_margin_pct: Number(saved.target_margin_pct),
      }
    : null;
  const services: CalcService[] = (s.services ?? []).map((x) => ({
    id: x.id,
    name: x.name,
    combo: x.kind === "combo",
    price: Number(x.price),
    duration_min: Number(x.duration_min),
    cost: num(x.cost),
  }));

  // lucro real só com a base salva e as horas do mês (sem horas o custo fixo não entra)
  const base: PricingBase | null =
    settings && (settings.hours_month ?? 0) > 0
      ? {
          tax_pct: settings.tax_pct,
          fixed_monthly: fixedMonthly(settings.fixed_costs),
          hours_month: settings.hours_month,
          fees: {
            credito: settings.fee_credito_pct,
            debito: settings.fee_debito_pct,
            pix: settings.fee_pix_pct,
            dinheiro: settings.fee_dinheiro_pct,
          },
          commission_pct: settings.commission_pct,
        }
      : null;

  // os 4 passos da base, pelo que está salvo
  const steps = [
    { label: "Enquadramento", done: !!settings?.regime },
    { label: "Custos fixos do mês", done: !!settings && fixedMonthly(settings.fixed_costs) > 0 },
    { label: "Horas trabalhadas", done: (settings?.hours_month ?? 0) > 0 },
    { label: "Taxas e comissão", done: !!settings },
  ];
  const done = steps.filter((x) => x.done).length;

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 md:space-y-8 md:p-8">
      <header className="flex flex-col items-center gap-2 text-center">
        <BackLink href="/admin/financeiro" label="Financeiro" testId="link-voltar-financeiro" className="self-start" />
        <h1 className="text-3xl md:text-4xl">
          Preço certo <Ajuda id="preco-calculadora" className="-ml-2" />
        </h1>
        <p className="text-sm text-muted-foreground">Quanto cobrar, quanto custa e quanto sobra em cada serviço.</p>
      </header>

      <section aria-labelledby="preco-parte-1" className="space-y-2.5">
        <h2 id="preco-parte-1" className="font-sans text-xs font-bold uppercase tracking-[0.08em] text-primary">
          1 · Quanto sobrou este mês
        </h2>
        {margin === "erro" ? <MarginUnavailable /> : <MarginCard data={margin} calculatorAllowed={pro} />}
      </section>

      <section aria-labelledby="preco-parte-2" className="space-y-2.5">
        <h2 id="preco-parte-2" className="font-sans text-xs font-bold uppercase tracking-[0.08em] text-primary">
          2 · Quanto sobra em cada serviço
        </h2>
        <ServiceProfitList
          services={services}
          base={pro ? base : null}
          costHref={(id) => (pro ? `/admin/financeiro/preco?servico=${id}#passo-5` : "/admin/servicos")}
        />
      </section>

      <section aria-labelledby="preco-parte-3" className="space-y-2.5">
        <h2 id="preco-parte-3" className="font-sans text-xs font-bold uppercase tracking-[0.08em] text-primary">
          3 · Quanto cobrar
        </h2>
        {pro ? (
          <>
            <div className="rounded-2xl border bg-card p-4" data-testid="preco-base-progresso">
              <div className="flex items-center justify-between gap-3 text-sm">
                <p className="font-semibold">Base do cálculo</p>
                <p className="text-muted-foreground">
                  {done} de {steps.length} passos
                </p>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary" aria-hidden>
                <div className="h-full rounded-full bg-primary" style={{ width: `${(done / steps.length) * 100}%` }} />
              </div>
              <ul className="mt-3 grid grid-cols-1 gap-1.5 text-sm sm:grid-cols-2">
                {steps.map((x) => (
                  <li key={x.label} className={cn("flex items-center gap-2", !x.done && "text-muted-foreground")}>
                    {x.done ? (
                      <CheckCircle2 aria-hidden className="h-4 w-4 shrink-0 text-green-700" />
                    ) : (
                      <Circle aria-hidden className="h-4 w-4 shrink-0" />
                    )}
                    {x.label}
                    <span className="sr-only">{x.done ? " (feito)" : " (falta)"}</span>
                  </li>
                ))}
              </ul>
            </div>
            <PricingCalculator
              settings={settings}
              suggestions={{
                expenses: s.expenses ?? {},
                hoursMonth: num(s.hours_month),
                commissionAvg: num(s.commission_avg),
              }}
              services={services}
              team={allows(plan, "equipe")}
              initialServiceId={searchParams.servico}
            />
          </>
        ) : (
          <LockedFeatureCard feature="calculadora" />
        )}
      </section>
    </main>
  );
}
