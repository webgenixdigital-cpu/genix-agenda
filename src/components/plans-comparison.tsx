// Tabela comparativa dos planos (Assinatura). Textos em src/content/planos.ts;
// preços da tabela plans. No celular, o recurso ocupa a linha de cima e os planos ficam embaixo, sem rolagem lateral.
import { Check, Minus } from "lucide-react";
import { LAUNCH_TEXT, PLAN_ORDER, planFeatureRows, yearlyBonus, type PlanCell } from "@/content/planos";
import { PLAN_NAMES, type PlanKind } from "@/content/planos";
import { brl } from "@/lib/format";
import { offerEndLabel, offerOpen, type LaunchOffer, type Plan } from "@/lib/plans-public";
import { cn } from "@/lib/utils";

function Cell({ v }: { v: PlanCell }) {
  if (v === true) return <Check className="mx-auto h-5 w-5 text-primary" aria-label="Inclui" />;
  if (v === false) return <Minus className="mx-auto h-5 w-5 text-stone-300" aria-label="Não inclui" />;
  return <span className="text-sm font-semibold">{v}</span>;
}

export function PlansComparison({
  plans,
  current,
  offer: rawOffer = null,
  showFree = false,
}: {
  plans: Plan[];
  current?: PlanKind | null;
  /** cupom de lançamento no prazo (53): preço riscado + preço com desconto */
  offer?: LaunchOffer | null;
  /** coluna do Grátis: só para contas antigas ainda nesse prazo (106: conta nova começa no teste do Equipe) */
  showFree?: boolean;
}) {
  const columns = PLAN_ORDER.filter((k) => k !== "gratis" || showFree);
  const offer = offerOpen(rawOffer) ? rawOffer : null;
  const teamM = plans.find((p) => p.kind === "equipe" && p.billing_cycle === "MONTHLY");
  const teamY = plans.find((p) => p.kind === "equipe" && p.billing_cycle === "YEARLY");
  const proM = plans.find((p) => p.kind === "profissional" && p.billing_cycle === "MONTHLY");
  const proY = plans.find((p) => p.kind === "profissional" && p.billing_cycle === "YEARLY");
  const included = teamM?.included_professionals ?? 1;
  const rows = planFeatureRows({ profissional: proM?.included_professionals ?? 1, equipe: included });
  const bonus = yearlyBonus(proM?.base_price, proY?.base_price);
  const plan = (k: PlanKind, c: Plan["billing_cycle"]) => plans.find((p) => p.kind === k && p.billing_cycle === c);
  const price = (k: PlanKind, c: Plan["billing_cycle"]) => plan(k, c)?.base_price;
  const promo = (k: PlanKind, c: Plan["billing_cycle"]) => {
    const id = plan(k, c)?.id;
    return offer && id && offer.prices[id] != null ? offer.prices[id] : null;
  };
  /** "R$ 48,70/mês" com o preço cheio riscado antes, se houver cupom */
  const priceText = (k: PlanKind, c: Plan["billing_cycle"], per: string) => {
    const full = price(k, c);
    if (full == null) return null;
    const p = promo(k, c);
    return p == null ? (
      <>{brl(full)}<wbr />{per}</>
    ) : (
      <>
        <s className="relative font-normal text-muted-foreground">
          <span className="sr-only">{LAUNCH_TEXT.wasLabel(brl(full))}</span>
          <span aria-hidden>{brl(full)}</span>
        </s>{" "}
        {brl(p)}<wbr />{per}
      </>
    );
  };

  const row = cn("grid md:table-row", columns.length === 4 ? "grid-cols-4" : "grid-cols-3");

  return (
    <div className="rounded-2xl border bg-card" data-testid="tabela-planos">
      <table role="table" className="block w-full border-collapse text-left md:table">
        <caption className="sr-only">O que cada plano inclui e não inclui</caption>
        <thead role="rowgroup" className="block md:table-header-group">
          <tr role="row" className={cn(row, "border-b")}>
            <th role="columnheader" scope="col" className="sr-only md:not-sr-only md:p-3 md:text-sm md:font-semibold text-sm font-semibold text-muted-foreground">Recurso</th>
            {columns.map((k) => (
              <th
                key={k}
                role="columnheader"
                scope="col"
                className={cn("min-w-0 px-1 py-3 text-center align-top md:p-3", current === k && "bg-primary/5")}
                data-testid={`coluna-plano-${k}`}
              >
                <span className={cn("block md:font-heading md:text-lg", columns.length === 4 ? "text-xs font-semibold" : "font-heading text-sm min-[360px]:text-base")}>{PLAN_NAMES[k]}</span>
                {current === k && (
                  <span className="mt-1 inline-block rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground">
                    Seu plano
                  </span>
                )}
                <span className="mt-1 block text-xs font-semibold min-[390px]:text-sm" data-testid={`preco-tabela-${k}`}>
                  {k === "gratis" ? "R$ 0" : priceText(k, "MONTHLY", "/mês") ?? "—"}
                </span>
                <span className="block text-xs font-normal text-muted-foreground">
                  {k === "gratis" ? "por tempo limitado" : price(k, "YEARLY") != null ? <>ou {priceText(k, "YEARLY", "/ano")}</> : ""}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="block md:table-row-group">
          {rows.map((r) => (
            <tr key={r.label} role="row" className={cn(row, "border-b last:border-0")}>
              <th role="rowheader" scope="row" className="col-span-full px-3 pt-3 text-sm font-medium md:p-3 md:font-normal">{r.label}</th>
              {columns.map((k) => (
                <td key={k} role="cell" className={cn("min-w-0 px-1 py-2 text-center md:p-3", current === k && "bg-primary/5")}>
                  <Cell v={r.values[k]} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {teamM && (
        <p className="border-t p-3 text-xs text-muted-foreground">
          {proM && proM.extra_professional_price > 0 ? `Profissional: ${proM.included_professionals} profissionais incluídos. ` : ""}
          Equipe: {included} profissionais incluídos. Cada profissional ativo a mais soma {brl(teamM.extra_professional_price)}/mês
          {teamY ? ` (ou ${brl(teamY.extra_professional_price)}/ano no anual)` : ""}.{bonus ? ` Anual com ${bonus}.` : ""}
          {offer &&
            (offer.duration_months
              ? ` Profissional e Equipe: ${LAUNCH_TEXT.until(offer.label, offerEndLabel(offer)).toLowerCase()} para quem assinar, ${LAUNCH_TEXT.forMonths(offer.duration_months)}; depois, o preço normal. O profissional extra não tem desconto.`
              : ` ${LAUNCH_TEXT.until(offer.label, offerEndLabel(offer))} para quem assinar, ${LAUNCH_TEXT.forMonths(null)}.`)}
        </p>
      )}
    </div>
  );
}
