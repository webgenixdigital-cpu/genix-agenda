import * as React from "react";
import type { LucideIcon } from "lucide-react";

import { Ajuda } from "@/components/ajuda";
import type { AjudaId } from "@/content/ajuda";
import { cn } from "@/lib/utils";

// Card informativo do painel com faixa de título escura no topo.
// Faixa: fundo bg-band (#1C1917), título DM Sans semibold 15 px em #FAF7F2 (≈ 16:1),
// mínimo de 44 px de altura; título longo quebra em até 2 linhas.
// Na impressão a faixa vira um título simples (sem fundo).
// Ações à direita: use <Button variant="band" size="sm"> (alvo de 44 px pelo .tap-target).
// Não usar em diálogos, formulários de cadastro, vitrine (/v/...) nem landing.

/** classes do <ReadOnlyLink> (painel só consulta) quando ele fica na faixa */
export const BAND_LOCKED =
  "tap-target h-9 border-band-foreground/60 px-3 text-band-foreground hover:bg-band-foreground/10";

type PanelCardProps = Omit<React.HTMLAttributes<HTMLElement>, "title"> & {
  title: React.ReactNode;
  icon?: LucideIcon;
  /** ponto de ajuda (?) ao lado do título, já com as cores da faixa */
  help?: AjudaId;
  /** botões/links à direita da faixa */
  actions?: React.ReactNode;
  as?: "section" | "div" | "li";
  headingLevel?: 2 | 3;
  /** id do título (aria-labelledby do card); gerado se omitido */
  titleId?: string;
  /** classes do corpo; padrão p-4 md:p-5 (use "p-0" para listas divide-y) */
  bodyClassName?: string;
};

export function PanelCard({
  title,
  icon: Icon,
  help,
  actions,
  as: Tag = "section",
  headingLevel = 2,
  titleId,
  bodyClassName,
  className,
  children,
  ...props
}: PanelCardProps) {
  const autoId = React.useId();
  const headingId = titleId ?? `panel-${autoId.replace(/:/g, "")}`;
  const Heading = headingLevel === 3 ? "h3" : "h2";

  return (
    <Tag
      aria-labelledby={headingId}
      {...props}
      className={cn("min-w-0 overflow-hidden rounded-2xl border bg-card", !/(^|\s)bg-/.test(className ?? "") && "art-panel-card", className)}
    >
      <div className="flex min-h-11 items-center gap-2 bg-band py-1.5 pl-4 pr-1.5 text-band-foreground md:pl-5 print:min-h-0 print:bg-transparent print:px-0 print:text-foreground">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden />}
          <Heading
            id={headingId}
            className="line-clamp-2 min-w-0 break-words font-sans text-[15px] font-semibold leading-tight text-band-foreground print:line-clamp-none print:text-foreground"
          >
            {title}
          </Heading>
          {help && (
            <Ajuda
              id={help}
              className="-mx-2 text-band-foreground/90 hover:text-white focus-visible:ring-[#F2C078]"
            />
          )}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </div>
      <div className={cn("p-4 md:p-5", bodyClassName)}>{children}</div>
    </Tag>
  );
}
