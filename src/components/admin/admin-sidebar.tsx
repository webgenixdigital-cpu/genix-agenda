"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ExternalLink, Headset, Lock, LogOut, MoreVertical, PanelLeftClose, PanelLeftOpen, Settings,
} from "lucide-react";
import { signOut } from "@/app/admin/actions";
import { BrandIcon, BrandLogo } from "@/components/brand-logo";
import { activeNavHref, navFor, type NavRole } from "@/components/admin/nav-config";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { SupportNix } from "@/components/admin/support-panel";
import { SUPPORT_TEXT } from "@/content/suporte";
import { SIDEBAR_COOKIE, setPrefCookie } from "@/lib/ui-prefs";
import { cn } from "@/lib/utils";

// baixa só no primeiro toque em “Suporte”
const SupportPanel = dynamic(() => import("@/components/admin/support-panel").then((m) => m.SupportPanel), { ssr: false });

type Role = NavRole;

const ROLE_LABEL: Record<Role, string> = {
  owner: "Matriz",
  reception: "Recepção",
  staff: "Profissional",
  viewer: "Demonstração",
};

type Props = { businessName: string; slug: string; email: string; lockedHrefs?: string[]; role?: Role };
type SupportProps = { onSupport: () => void };

// Menu enxuto por papel (nav-config.ts); telas que saíram do menu marcam o item do grupo (Configurações, Financeiro, Rotina)

const ITEM = "flex h-11 items-center gap-3 rounded-lg text-sm font-medium transition-colors";

function NavContent({
  businessName, slug, email, lockedHrefs = [], role = "owner", collapsed = false, onToggle, onSupport,
}: Props & SupportProps & { collapsed?: boolean; onToggle?: () => void }) {
  const pathname = usePathname();
  const toggleLabel = collapsed ? "Expandir menu" : "Recolher menu";

  // Nome do item no menu recolhido (hover/foco pelo teclado). Fica em position: fixed para não ser
  // cortado pela rolagem da lista; o texto para leitor de tela continua no sr-only de cada item.
  const [tip, setTip] = useState<{ label: string; top: number } | null>(null);
  const hideTip = () => setTip(null);
  const tipProps = (label: string) =>
    collapsed
      ? {
          onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
            const r = e.currentTarget.getBoundingClientRect();
            setTip({ label, top: r.top + r.height / 2 });
          },
          onFocus: (e: React.FocusEvent<HTMLElement>) => {
            if (!e.currentTarget.matches(":focus-visible")) return;
            const r = e.currentTarget.getBoundingClientRect();
            setTip({ label, top: r.top + r.height / 2 });
          },
          onMouseLeave: hideTip,
          onBlur: hideTip,
        }
      : {};

  const toggle = onToggle && (
    <button
      type="button"
      onClick={() => {
        hideTip();
        onToggle();
      }}
      aria-label={toggleLabel}
      aria-expanded={!collapsed}
      className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground"
      data-testid="btn-recolher-menu"
      {...tipProps(toggleLabel)}
    >
      {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
    </button>
  );

  return (
    <div className="flex h-full flex-col">
      {/* Topo com altura própria: nunca encolhe nem fica por baixo da lista */}
      {collapsed ? (
        <div className="flex shrink-0 flex-col items-center gap-1 border-b py-3">
          <BrandIcon />
          {toggle}
        </div>
      ) : (
        <div className="shrink-0">
          <div className="flex h-16 items-center justify-between gap-2 pl-5 pr-3">
            <BrandLogo className="shrink-0" />
            {toggle}
          </div>
          <div className="min-w-0 px-5 pb-4">
            <p className="truncate font-heading text-lg leading-tight">{businessName}</p>
            <p className="text-xs text-muted-foreground">{ROLE_LABEL[role]}</p>
          </div>
        </div>
      )}

      {/* Lista: ocupa o meio e rola em janelas baixas */}
      <nav
        className={cn(
          "min-h-0 flex-1 space-y-0.5 overflow-y-auto overflow-x-hidden [scrollbar-width:thin]",
          collapsed ? "px-2 py-2" : "px-3 pb-2"
        )}
        onScroll={hideTip}
      >
        {navFor(role).map(({ href, label, icon: Icon, lock = "planos pagos" }) => {
          const active = activeNavHref(role, pathname) === href;
          const locked = lockedHrefs.includes(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              data-testid={`nav-${href.split("/").pop()}`}
              className={cn(
                ITEM,
                "relative",
                collapsed ? "justify-center" : "px-3",
                active ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
              )}
              {...tipProps(locked ? `${label} (${lock})` : label)}
            >
              <Icon className={cn("h-[18px] w-[18px] shrink-0", active && "text-primary")} />
              <span className={collapsed ? "sr-only" : "flex-1 truncate"}>{label}</span>
              {locked && (
                <Lock
                  className={cn("text-muted-foreground", collapsed ? "absolute right-1 top-1 h-3 w-3" : "h-3.5 w-3.5")}
                  aria-label={`Recurso dos ${lock}`}
                />
              )}
            </Link>
          );
        })}
      </nav>

      <div className={cn("shrink-0 space-y-1 border-t", collapsed ? "p-2" : "p-3")}>
        <button
          type="button"
          onClick={() => {
            hideTip();
            onSupport();
          }}
          className={cn(ITEM, "w-full text-muted-foreground hover:bg-secondary/60 hover:text-foreground", collapsed ? "justify-center" : "px-3")}
          data-testid="btn-suporte"
          {...tipProps(SUPPORT_TEXT.menu)}
        >
          <Headset className="h-[18px] w-[18px] shrink-0" />
          <span className={collapsed ? "sr-only" : "truncate"}>{SUPPORT_TEXT.menu}</span>
        </button>
        <a
          href={`/v/${slug}`}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(ITEM, "text-muted-foreground hover:bg-secondary/60 hover:text-foreground", collapsed ? "justify-center" : "px-3")}
          data-testid="nav-ver-vitrine"
          {...tipProps("Ver minha vitrine")}
        >
          <ExternalLink className="h-[18px] w-[18px] shrink-0" />
          <span className={collapsed ? "sr-only" : "truncate"}>Ver minha vitrine</span>
        </a>
        <form action={signOut}>
          <button
            type="submit"
            className={cn(ITEM, "w-full text-muted-foreground hover:bg-secondary/60 hover:text-foreground", collapsed ? "justify-center" : "px-3")}
            data-testid="btn-sair"
            {...tipProps("Sair")}
          >
            <LogOut className="h-[18px] w-[18px] shrink-0" />
            <span className={collapsed ? "sr-only" : undefined}>Sair</span>
          </button>
        </form>
        {!collapsed && <p className="truncate px-3 pt-1 text-xs text-muted-foreground">{email}</p>}
      </div>

      {collapsed && tip && (
        <span
          aria-hidden
          className="pointer-events-none fixed left-[4.5rem] z-50 -translate-y-1/2 whitespace-nowrap rounded-md bg-foreground px-2.5 py-1.5 text-xs font-medium text-background shadow-md"
          style={{ top: tip.top }}
          data-testid="menu-dica"
        >
          {tip.label}
        </span>
      )}
    </div>
  );
}

const BAR_ITEM =
  "relative flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg px-0.5 text-[11px] font-medium leading-none transition-colors";

// Celular e tablet (< 1024 px): barra fixa embaixo com até 6 funções (matriz), sem rolagem lateral.
// Configurações (matriz) vai para a engrenagem do topo; Suporte, Vitrine e Sair, para o menu “⋮” do topo.
function BottomNav({ lockedHrefs = [], role = "owner" }: Props) {
  const pathname = usePathname();
  const current = activeNavHref(role, pathname);
  const idle = "text-muted-foreground hover:text-foreground active:bg-secondary/60";
  return (
    <nav
      aria-label="Menu do painel"
      className="fixed inset-x-0 bottom-0 z-30 border-t bg-card pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(28,25,23,0.06)] lg:hidden"
      data-testid="menu-inferior"
    >
      <div className="mx-auto flex max-w-xl gap-0.5 px-1">
        {navFor(role)
          .filter((i) => i.bar !== false)
          .map(({ href, label, icon: Icon, lock = "planos pagos" }) => {
            const active = current === href;
            const locked = lockedHrefs.includes(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                aria-label={locked ? `${label} (${lock})` : undefined}
                data-testid={`nav-inferior-${href.split("/").pop()}`}
                className={cn(BAR_ITEM, active ? "text-primary" : idle)}
              >
                {/* traço terracota em cima da função aberta */}
                {active && <span aria-hidden className="absolute inset-x-3 top-0 h-0.5 rounded-full bg-primary" />}
                <span className={cn("relative grid h-7 w-11 place-items-center rounded-full", active && "bg-secondary")}>
                  <Icon className="h-5 w-5" />
                  {locked && <Lock aria-hidden className="absolute -right-0.5 -top-0.5 h-3 w-3 text-muted-foreground" />}
                </span>
                <span className="max-w-full truncate tracking-tight">{label}</span>
              </Link>
            );
          })}
      </div>
    </nav>
  );
}

/** Topo do celular/tablet: engrenagem das Configurações (matriz e demo) e menu com Suporte, Vitrine e Sair */
function MobileTopActions({ slug, role = "owner", onSupport }: Props & SupportProps) {
  const pathname = usePathname();
  const settings = navFor(role).find((i) => i.bar === false);
  const onSettings = settings && activeNavHref(role, pathname) === settings.href;
  const btn = "grid h-11 w-11 shrink-0 place-items-center rounded-lg transition-colors hover:bg-secondary/60";
  return (
    <div className="flex shrink-0 items-center">
      {settings && (
        <Link
          href={settings.href}
          aria-label={settings.label}
          aria-current={onSettings ? "page" : undefined}
          className={cn(btn, onSettings ? "bg-secondary text-primary" : "text-muted-foreground")}
          data-testid="nav-topo-configuracoes"
        >
          <Settings className="h-5 w-5" />
        </Link>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label="Mais opções" className={cn(btn, "text-muted-foreground")} data-testid="btn-menu-topo">
            <MoreVertical className="h-5 w-5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuItem className="min-h-11" onSelect={onSupport} data-testid="btn-suporte-topo">
            <Headset className="mr-2 h-4 w-4" /> {SUPPORT_TEXT.menu}
          </DropdownMenuItem>
          <DropdownMenuItem asChild className="min-h-11">
            <a href={`/v/${slug}`} target="_blank" rel="noopener noreferrer" data-testid="nav-topo-ver-vitrine">
              <ExternalLink className="mr-2 h-4 w-4" /> Ver minha vitrine
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem asChild className="min-h-11">
            <button type="button" className="w-full" onClick={() => void signOut()} data-testid="btn-sair-topo">
              <LogOut className="mr-2 h-4 w-4" /> Sair
            </button>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export function AdminSidebar({
  initialCollapsed = false,
  belowDemoBanner = false,
  nix = null,
  ...props
}: Props & { initialCollapsed?: boolean; belowDemoBanner?: boolean; nix?: SupportNix }) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  // Suporte: um painel só, aberto pelo menu lateral ou pelo “⋮” do celular. Fica montado depois do 1º toque
  const [support, setSupport] = useState(false);
  const [supportUsed, setSupportUsed] = useState(false);
  const openSupport = () => {
    setSupportUsed(true);
    setSupport(true);
  };

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    setPrefCookie(SIDEBAR_COOKIE, next ? "collapsed" : null);
  }

  return (
    <>
      {/* Computador (≥ 1024 px): menu lateral recolhível (estado no cookie, lido no layout do painel) */}
      <aside
        className={cn(
          // z-30: o nome no hover (menu recolhido) passa por cima do conteúdo, como a grade semanal
          "sticky z-30 hidden shrink-0 overflow-hidden border-r bg-white transition-[width] duration-200 ease-out lg:block",
          // demo: começa abaixo da faixa fixa (md:h-14) para o topo do menu não ficar por baixo dela
          belowDemoBanner ? "top-14 h-[calc(100svh-3.5rem)]" : "top-0 h-svh",
          collapsed ? "w-16" : "w-64"
        )}
        data-state={collapsed ? "collapsed" : "expanded"}
        data-testid="menu-lateral"
      >
        <NavContent {...props} collapsed={collapsed} onToggle={toggle} onSupport={openSupport} />
      </aside>

      {/* Celular e tablet: barra superior com o espaço + menu na parte de baixo */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-white/90 pl-4 pr-1 backdrop-blur lg:hidden">
        <BrandIcon className="shrink-0" />
        <p className="min-w-0 flex-1 truncate font-heading text-lg">{props.businessName}</p>
        <p className="shrink-0 text-xs text-muted-foreground">{ROLE_LABEL[props.role ?? "owner"]}</p>
        <MobileTopActions {...props} onSupport={openSupport} />
      </header>
      <BottomNav {...props} />
      {supportUsed && (
        <SupportPanel
          open={support}
          onOpenChange={setSupport}
          businessName={props.businessName}
          slug={props.slug}
          role={props.role ?? "owner"}
          nix={nix}
        />
      )}
    </>
  );
}
