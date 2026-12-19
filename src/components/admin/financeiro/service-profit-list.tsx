// Preço certo, parte 2 (etapa 4b): quanto sobra em cada serviço, com um selo de cor.
// Sem "use client": tela do servidor. Contas em lib/pricing.ts (serviceProfit).
import Link from "next/link";
import { CircleDollarSign } from "lucide-react";
import { PanelCard } from "@/components/ui/panel-card";
import { brl } from "@/lib/format";
import { LIGHT_LABEL, serviceProfit, type Light, type PricingBase } from "@/lib/pricing";
import { cn } from "@/lib/utils";
import { LIGHT_CLASS } from "@/components/admin/financeiro/profit-light";

export type ProfitService = { id: string; name: string; combo: boolean; price: number; duration_min: number; cost: number | null };

// ordem da lista: o que precisa de atenção primeiro
const ORDER: Record<Light | "sem", number> = { prejuizo: 0, baixa: 1, sem: 2, saudavel: 3 };

export function ServiceProfitList({
  services,
  base,
  costHref,
}: {
  services: ProfitService[];
  /** base da calculadora salva (lucro real); null = margem bruta */
  base: PricingBase | null;
  /** destino do “Informar custo” de um serviço */
  costHref: (id: string) => string;
}) {
  const rows = services
    .map((s) => ({ s, p: serviceProfit(s, base) }))
    .sort((a, b) => ORDER[a.p?.light ?? "sem"] - ORDER[b.p?.light ?? "sem"] || a.s.name.localeCompare(b.s.name, "pt-BR"));
  const count = (l: Light | "sem") => rows.filter((r) => (r.p?.light ?? "sem") === l).length;
  const summary = [
    count("prejuizo") && `${count("prejuizo")} com prejuízo`,
    count("baixa") && `${count("baixa")} com margem baixa`,
    count("sem") && `${count("sem")} sem custo`,
    count("saudavel") && `${count("saudavel")} saudáveis`,
  ].filter(Boolean);

  return (
    <PanelCard title="Lucro por serviço" icon={CircleDollarSign} help="preco-lucro-servico" data-testid="preco-lucro-servicos">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nenhum serviço ativo.{" "}
          <Link href="/admin/servicos" className="tap-target font-semibold text-primary underline">
            Cadastrar serviços
          </Link>
        </p>
      ) : (
        <>
          <p className="mb-3 text-sm text-muted-foreground">
            {base
              ? "Lucro real de cada atendimento: tira o custo do material, o custo fixo pelo tempo, impostos, taxa média da maquininha e comissão."
              : "Margem bruta: preço menos o custo do material. Preencha a base do cálculo abaixo para ver o lucro real."}{" "}
            {summary.length > 0 && <strong className="text-foreground">{summary.join(" · ")}.</strong>}
          </p>
          <ul className="divide-y rounded-xl border bg-card">
            {rows.map(({ s, p }) => (
              <li key={s.id} className="flex items-center gap-3 px-3 py-2.5" data-testid={`preco-servico-${s.id}`}>
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold">
                    {s.combo && <span className="font-normal text-muted-foreground">Combo: </span>}
                    {s.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Cobra {brl(s.price)}
                    {s.cost != null && ` · material ${brl(s.cost)}`}
                  </p>
                </div>
                {p ? (
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold">{brl(p.profit)}</p>
                    <span className={cn("inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold", LIGHT_CLASS[p.light])}>
                      {LIGHT_LABEL[p.light]}
                      {p.profitPct != null && ` · ${p.profitPct.toLocaleString("pt-BR")}%`}
                    </span>
                  </div>
                ) : (
                  <Link
                    href={costHref(s.id)}
                    className="tap-target shrink-0 text-sm font-semibold text-primary underline"
                    data-testid={`link-informar-custo-${s.id}`}
                  >
                    Informar custo
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </PanelCard>
  );
}
