import { redirect } from "next/navigation";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ArrowDownRight, ArrowUpRight, BarChart3, Calculator, FileText, Landmark, Target, Wallet } from "lucide-react";
import { Ajuda } from "@/components/ajuda";
import { createClient } from "@/lib/supabase/server";
import { requireRoles } from "@/lib/admin";
import { allows, getPlanContext } from "@/lib/plan";
import { lockLabelFor } from "@/lib/plan-features";
import { loadMarginSummary } from "@/lib/margin-data";
import { MarginCard, MarginUnavailable } from "@/components/admin/financeiro/margin-card";
import { LockedFeature } from "@/components/admin/locked-feature";
import { FunctionCard, FunctionGrid } from "@/components/admin/function-card";
import { todayInZone } from "@/lib/dates";
import { brl } from "@/lib/format";
import { loadCashMonthly, loadCashSummary } from "@/lib/cash-data";
import { presetRange } from "@/lib/cash-period";
import { PanelCard } from "@/components/ui/panel-card";
import { RevenueChart } from "@/components/admin/financeiro/revenue-chart";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Props = { searchParams: Record<string, string | string[] | undefined> };

// Financeiro (reorganização, etapa 4): cards das funções + o mês. O caixa do dia saiu para /admin/caixa;
// links antigos com filtro do caixa (?de=&ate=&tipo=&limite=) vão para lá com os mesmos parâmetros.
const CASH_PARAMS = ["de", "ate", "tipo", "limite"];

export default async function FinanceiroPage({ searchParams }: Props) {
  if (CASH_PARAMS.some((k) => searchParams[k] !== undefined)) {
    const q = new URLSearchParams();
    for (const k of CASH_PARAMS) {
      const v = searchParams[k];
      if (typeof v === "string") q.set(k, v);
    }
    redirect(`/admin/caixa?${q.toString()}`);
  }

  const { business } = await requireRoles(["owner", "viewer"]);
  const plan = await getPlanContext(business.id);
  if (plan.tier === "gratis") return <LockedFeature feature="financeiro" />;

  const supabase = createClient();
  const tz = business.timezone || "America/Sao_Paulo";
  const today = todayInZone(tz);
  const month = presetRange("mes", today);
  const day = { de: today, ate: today, tipo: null };
  const [todaySummary, monthSummary, monthly, margin] = await Promise.all([
    loadCashSummary(supabase, business.id, day),
    loadCashSummary(supabase, business.id, { ...month, tipo: null }),
    loadCashMonthly(supabase, business.id, today),
    // 69: margem pelo valor cobrado dos atendimentos concluídos no mês
    loadMarginSummary(supabase, business.id, month.de, month.ate),
  ]);
  const chart =
    monthly?.map((m) => ({
      label: format(parseISO(`${m.month}-01`), "MMM", { locale: ptBR }).replace(".", ""),
      entradas: Math.round(m.income),
      saidas: Math.round(m.expense),
    })) ?? null;

  const pro = allows(plan, "profissional");
  const todayBalance = todaySummary.income - todaySummary.expense;
  const balance = monthSummary.income - monthSummary.expense;
  const monthName = format(parseISO(`${today}T12:00:00`), "MMMM", { locale: ptBR });

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 md:space-y-8 md:p-8">
      <header className="text-center">
        <h1 className="text-3xl md:text-4xl">Financeiro <Ajuda id="financeiro" className="-ml-2" /></h1>
        <p className="mt-1 text-sm text-muted-foreground">Quanto entrou, quanto sobrou e quanto cobrar.</p>
      </header>

      <FunctionGrid testId="grupo-financeiro">
        <FunctionCard
          href="/admin/financeiro/preco"
          icon={Calculator}
          title="Preço certo"
          hint="Quanto cobrar, quanto custa e quanto sobra em cada serviço"
          lockedLabel={pro ? undefined : "Profissional"}
          featured
        />
        <FunctionCard
          href="/admin/caixa"
          icon={Wallet}
          title="Caixa"
          hint={
            todaySummary.count > 0
              ? `Hoje: ${brl(todaySummary.income)} · saldo ${brl(todayBalance)}`
              : "Entradas e saídas do dia"
          }
        />
        <FunctionCard href="/admin/financeiro/faturamento" icon={Landmark} title="Faturamento" hint="Limites do seu enquadramento" />
        <FunctionCard href="/admin/financeiro/contador" icon={FileText} title="Contador" hint="Relatório do mês para enviar" />
        <FunctionCard
          href="/admin/metas"
          icon={Target}
          title="Metas"
          hint="Faturamento, atendimentos e clientes novos"
          lockedLabel={lockLabelFor(plan.accessKind, "/admin/metas")}
        />
      </FunctionGrid>

      <section aria-labelledby="titulo-mes" className="space-y-4">
        <h2 id="titulo-mes" className="font-sans text-xs font-bold uppercase tracking-[0.08em] text-primary">
          Este mês · {monthName}
        </h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          <div className="rounded-2xl border bg-card p-4 md:p-5">
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <ArrowUpRight className="h-4 w-4 text-green-700" /> Entradas
            </p>
            <p className="mt-2 break-words font-heading text-2xl md:text-3xl" data-testid="financeiro-mes-entradas">
              {brl(monthSummary.income)}
            </p>
          </div>
          <div className="rounded-2xl border bg-card p-4 md:p-5">
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <ArrowDownRight className="h-4 w-4 text-red-700" /> Saídas
            </p>
            <p className="mt-2 break-words font-heading text-2xl md:text-3xl" data-testid="financeiro-mes-saidas">
              {brl(monthSummary.expense)}
            </p>
          </div>
          <div className="col-span-2 rounded-2xl border bg-foreground p-4 text-background md:p-5 lg:col-span-1">
            <p className="text-sm text-stone-300">Saldo do mês</p>
            <p
              className={cn("mt-2 break-words font-heading text-2xl md:text-3xl", balance < 0 && "text-red-300")}
              data-testid="financeiro-mes-saldo"
            >
              {brl(balance)}
            </p>
          </div>
        </div>
        {margin === "erro" ? <MarginUnavailable /> : <MarginCard data={margin} calculatorAllowed={pro} />}
        {chart && (
          <PanelCard title="Últimos 6 meses" icon={BarChart3} bodyClassName="p-5">
            <RevenueChart data={chart} />
          </PanelCard>
        )}
      </section>
    </main>
  );
}
