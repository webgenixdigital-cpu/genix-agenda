import Link from "next/link";
import type { LucideIcon } from "lucide-react";

export type QuickAction = {
  id: string;
  href: string;
  icon: LucideIcon;
  label: string;
  /** rótulo curto do celular (2 por linha não cabem os longos) */
  short?: string;
  badge?: number;
};

/** Ações rápidas do Início (etapa 5): 1 toque para o que se faz todo dia. Cada papel recebe só as suas. */
export function QuickActions({ items }: { items: QuickAction[] }) {
  if (!items.length) return null;
  return (
    <nav aria-label="Ações rápidas" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-center" data-testid="acoes-rapidas">
      {items.map(({ id, href, icon: Icon, label, short, badge }) => (
        <Link
          key={id}
          href={href}
          aria-label={badge ? `${label} (${badge})` : label}
          className="flex min-h-11 min-w-0 items-center gap-2 rounded-full border border-primary/25 bg-card px-3 text-sm font-semibold text-foreground transition-colors hover:border-primary/50 hover:bg-[#FFFDF9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4"
          data-testid={`acao-rapida-${id}`}
        >
          <Icon className="size-4 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 flex-1 truncate sm:hidden">{short ?? label}</span>
          <span className="hidden min-w-0 flex-1 truncate sm:inline">{label}</span>
          {!!badge && (
            <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground" aria-hidden>
              {badge}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}
