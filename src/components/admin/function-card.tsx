import * as React from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// Cards de função (reorganização do painel, 18/12): atalhos pequenos para as seções de um grupo
// (Financeiro, Configurações, Rotina) no lugar das barras horizontais de abas.
// Visual em globals.css (.fn-card): degradê terracota clara → dourado, texto grafite, selo com o
// ícone no canto de cima e o mesmo ícone grande, inclinado, vazando pelo canto de baixo.
// Servidor ou navegador: não guarda estado. Toque mínimo garantido pela altura (≥ 104 px).

type FunctionCardProps = {
  href: string;
  icon: LucideIcon;
  title: string;
  /** frase curta de estado ("3 profissionais", "Conectado · envio ligado") */
  hint?: React.ReactNode;
  /** data-testid (kebab-case); padrão card-funcao-<último trecho do href> */
  testId?: string;
  /** sem o plano: texto do selo (ex.: "Profissional"); o card continua clicável (abre o cadeado da tela) */
  lockedLabel?: string;
  /** card de destaque: ocupa 2 colunas e tem letra maior (ex.: Preço certo) */
  featured?: boolean;
  /** marca o card da tela aberta (navegação entre seções do mesmo grupo) */
  current?: boolean;
  className?: string;
};

export function FunctionCard({
  href,
  icon: Icon,
  title,
  hint,
  testId,
  lockedLabel,
  featured = false,
  current = false,
  className,
}: FunctionCardProps) {
  const id = testId ?? `card-funcao-${href.split(/[/?#]/).filter(Boolean).pop() ?? "inicio"}`;
  return (
    <Link
      href={href}
      data-testid={id}
      aria-current={current ? "page" : undefined}
      aria-label={lockedLabel ? `${title} (${lockedLabel})` : undefined}
      className={cn(
        "fn-card group relative isolate flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl p-3 transition-[box-shadow,transform] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.98] md:p-3.5",
        featured ? "col-span-2 min-h-[8.5rem] md:min-h-[9.5rem]" : "min-h-[6.5rem] md:min-h-[7.25rem]",
        lockedLabel && "fn-card-locked",
        current && "ring-2 ring-[#99582A] ring-offset-2 ring-offset-background",
        className
      )}
    >
      {/* elemento gráfico: o ícone grande, inclinado, saindo pelo canto */}
      <Icon
        aria-hidden
        strokeWidth={1.75}
        className={cn(
          "pointer-events-none absolute -z-10 -rotate-12 text-white/40 transition-transform duration-300 group-hover:-rotate-6 motion-reduce:transition-none",
          featured ? "-bottom-6 -right-5 size-32 md:size-36" : "-bottom-4 -right-3.5 size-[4.5rem] md:size-20"
        )}
      />

      <span className="flex items-start justify-between gap-2">
        <span
          aria-hidden
          className={cn(
            "grid shrink-0 place-items-center rounded-xl bg-white/85 text-[#99582A]",
            featured ? "size-10" : "size-[34px]"
          )}
        >
          <Icon className={featured ? "size-5" : "size-[18px]"} />
        </span>
        {lockedLabel && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#1C1917]/80 px-2 py-0.5 text-[10px] font-bold leading-4 text-white">
            <Lock aria-hidden className="size-3" />
            {lockedLabel}
          </span>
        )}
      </span>

      <span className="block min-w-0 pt-2">
        <span className={cn("block break-words font-bold leading-tight", featured ? "text-lg md:text-xl" : "text-sm md:text-[15px]")}>
          {title}
        </span>
        {hint && (
          <span className={cn("mt-0.5 block break-words leading-snug text-[#2A211B]", featured ? "text-sm" : "text-xs")}>
            {hint}
          </span>
        )}
      </span>
    </Link>
  );
}

type FunctionGridProps = {
  /** título do grupo (ex.: "Rotina"); sem título, só a grade */
  title?: string;
  children: React.ReactNode;
  className?: string;
  testId?: string;
};

/** Grade dos cards de função: 2 colunas no celular, 3 no tablet, 4 no computador */
export function FunctionGrid({ title, children, className, testId }: FunctionGridProps) {
  const headingId = React.useId();
  return (
    <section
      aria-labelledby={title ? headingId : undefined}
      aria-label={title ? undefined : "Funções"}
      className={cn("space-y-2.5", className)}
      data-testid={testId}
    >
      {title && (
        <h2 id={headingId} className="font-sans text-xs font-bold uppercase tracking-[0.08em] text-primary">
          {title}
        </h2>
      )}
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-3 lg:grid-cols-4 lg:gap-3.5">{children}</div>
    </section>
  );
}
