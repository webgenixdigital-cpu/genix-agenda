import Link from "next/link";
import { CheckCircle2, ChevronRight, type LucideIcon } from "lucide-react";
import { PanelCard } from "@/components/ui/panel-card";
import { cn } from "@/lib/utils";

export type NeedItem = {
  id: string;
  href: string;
  icon: LucideIcon;
  /** número em destaque (ex.: 3); sem número, a frase inteira fica em destaque */
  count?: number;
  /** frase curta depois do número (ex.: “a confirmar”) */
  label: string;
  /** detalhe opcional (ex.: “R$ 240,00 a receber”) */
  hint?: string;
  /** alerta = âmbar (pede ação); info = verde (novidade boa) */
  tone?: "alerta" | "info";
};

/** “Precisa de você” (etapa 5): só o que tem pendência; sem nada, uma linha “Tudo em dia”. */
export function NeedsYou({ items }: { items: NeedItem[] }) {
  return (
    <PanelCard title="Precisa de você" icon={CheckCircle2} help="inicio-precisa" bodyClassName="p-0" data-testid="card-precisa-de-voce">
      {items.length === 0 ? (
        <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground md:px-5" data-testid="precisa-tudo-em-dia">
          <CheckCircle2 className="size-4 text-green-700" aria-hidden /> Tudo em dia. Nada esperando por você agora.
        </p>
      ) : (
        <ul className="grid grid-cols-1 divide-y sm:grid-cols-2 sm:divide-y-0 sm:gap-px sm:bg-border">
          {items.map(({ id, href, icon: Icon, count, label, hint, tone = "alerta" }) => (
            <li key={id} className="bg-card sm:[&:last-child:nth-child(odd)]:col-span-2">
              <Link
                href={href}
                className="flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-[#FFFDF9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:px-5"
                data-testid={`precisa-${id}`}
              >
                <span
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-xl",
                    tone === "info" ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"
                  )}
                  aria-hidden
                >
                  <Icon className="size-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm leading-snug">
                    {count != null ? (
                      <>
                        <strong className="font-heading text-lg">{count}</strong> {label}
                      </>
                    ) : (
                      <strong className="font-semibold">{label}</strong>
                    )}
                  </span>
                  {hint && <span className="block truncate text-xs text-muted-foreground">{hint}</span>}
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </PanelCard>
  );
}
