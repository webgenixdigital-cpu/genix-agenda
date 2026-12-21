"use client";

// Novidades da semana no Início: flashs já filtrados no servidor (nicho, plano, papel, prazo).
// 3 visíveis + “Ver todas”; o convite da Nix (fixo) fica sempre no último card e não se dispensa.
// Dispensar grava o id num cookie deste navegador (lido no servidor: o card não volta nem pisca).
import { useState } from "react";
import Link from "next/link";
import {
  Car,
  CalendarDays,
  LayoutGrid,
  Megaphone,
  MessageCircle,
  Package,
  PawPrint,
  Receipt,
  Sparkles,
  Star,
  X,
  type LucideIcon,
} from "lucide-react";
import { PanelCard } from "@/components/ui/panel-card";
import { Button } from "@/components/ui/button";
import { NIX_OPEN_EVENT, type NixOpenDetail } from "@/content/nix";
import { NOVIDADES_TEXT as T, type NovidadeIcone } from "@/content/novidades";
import { NOVIDADES_COOKIE, type NovidadeCard } from "@/lib/novidades";
import { cn } from "@/lib/utils";

const ICONS: Record<NovidadeIcone, LucideIcon> = {
  agenda: CalendarDays,
  menu: LayoutGrid,
  estrela: Star,
  whatsapp: MessageCircle,
  pacote: Package,
  nix: Sparkles,
  pet: PawPrint,
  fatura: Receipt,
  carro: Car,
};

const VISIBLE = 3;
const shortDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function saveDismissed(ids: string[]) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  // 60 dias: mais que o prazo de qualquer rodada
  document.cookie = `${NOVIDADES_COOKIE}=${encodeURIComponent(ids.join(","))}; path=/admin; max-age=5184000; samesite=lax${secure}`;
}

export function NewsFlashes({
  cards,
  dismissed,
  coluna = false,
}: {
  cards: NovidadeCard[];
  dismissed: string[];
  /** true = dentro da coluna lateral do Início (320 px no computador): 1 card por linha a partir de lg */
  coluna?: boolean;
}) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [all, setAll] = useState(false);

  const news = cards.filter((c) => !c.fixo && !hidden.includes(c.id));
  const fixed = cards.filter((c) => c.fixo);
  if (news.length + fixed.length === 0) return null;

  const shown = all ? news : news.slice(0, VISIBLE);
  const extra = news.length - VISIBLE;

  function dismiss(id: string) {
    const next = [...hidden, id];
    setHidden(next);
    // guarda também os dispensados antes, só os que ainda existem em alguma rodada no ar
    saveDismissed(Array.from(new Set([...dismissed, ...next])));
  }

  return (
    <PanelCard
      title={T.titulo}
      icon={Megaphone}
      data-testid="card-novidades"
      actions={
        extra > 0 ? (
          <Button variant="band" size="sm" onClick={() => setAll((v) => !v)} aria-expanded={all} data-testid="btn-novidades-ver-todas">
            {all ? T.verMenos : T.verTodas(news.length)}
          </Button>
        ) : undefined
      }
    >
      <ul className={cn("grid grid-cols-1 gap-3 sm:grid-cols-2", coluna ? "lg:grid-cols-1" : "lg:grid-cols-3")}>
        {[...shown, ...fixed].map((c) => (
          <FlashCard key={c.id} card={c} onDismiss={c.fixo ? undefined : () => dismiss(c.id)} />
        ))}
      </ul>
    </PanelCard>
  );
}

function FlashCard({ card, onDismiss }: { card: NovidadeCard; onDismiss?: () => void }) {
  const Icon = ICONS[card.icone];
  const acao = card.acao;
  const actionClass =
    "tap-target mt-auto inline-flex min-h-11 items-center self-start rounded-full border border-primary/40 px-4 text-sm font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

  return (
    <li
      className={cn(
        "relative flex min-w-0 flex-col gap-2 rounded-2xl border p-4",
        card.fixo ? "border-dashed border-[#C47B47]/60 bg-[#F2C078]/15" : "border-border bg-background/70"
      )}
      data-testid={`novidade-${card.id}`}
    >
      <div className="flex items-center gap-2 pr-10">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#C47B47]/15 text-primary" aria-hidden>
          <Icon className="h-4 w-4" />
        </span>
        <span className="text-xs font-medium text-muted-foreground">{card.data ? shortDate(card.data) : T.fixo}</span>
      </div>
      <p className="font-semibold leading-snug">{card.titulo}</p>
      <p className="text-sm leading-relaxed text-muted-foreground">{card.texto}</p>
      {acao &&
        ("href" in acao ? (
          <Link href={acao.href} className={actionClass} data-testid={`link-novidade-${card.id}`}>
            {acao.label}
          </Link>
        ) : (
          <button
            type="button"
            className={actionClass}
            onClick={() => window.dispatchEvent(new CustomEvent<NixOpenDetail>(NIX_OPEN_EVENT, { detail: acao.nix }))}
            data-testid={`btn-novidade-${card.id}`}
          >
            {acao.label}
          </button>
        ))}
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-label={`${T.dispensar}: ${card.titulo}`}
          data-testid={`btn-dispensar-${card.id}`}
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </li>
  );
}
