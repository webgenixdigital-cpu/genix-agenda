import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// Esqueletos de carregamento do painel (etapa 6 da reorganização). Cada rota tem um loading.tsx que usa um
// destes: a troca de tela mostra o formato da página na hora, e o Next já pré-carrega esse esqueleto nos links.

type Width = "3xl" | "4xl" | "5xl" | "6xl";
const MAX: Record<Width, string> = { "3xl": "max-w-3xl", "4xl": "max-w-4xl", "5xl": "max-w-5xl", "6xl": "max-w-6xl" };

function Shell({ width, label, children }: { width: Width; label: string; children: React.ReactNode }) {
  return (
    <main className={cn("mx-auto space-y-6 p-4 md:space-y-8 md:p-8", MAX[width])} aria-busy="true" aria-label={`Carregando ${label}`}>
      {children}
    </main>
  );
}

function Title({ back = false, action = false }: { back?: boolean; action?: boolean }) {
  return (
    <div className="space-y-3">
      {back && <Skeleton className="h-5 w-28" />}
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
        {action && <Skeleton className="h-11 w-36 shrink-0" />}
      </div>
    </div>
  );
}

/** Bloco de PanelCard: faixa do título + linhas */
function Panel({ rows = 4 }: { rows?: number }) {
  return (
    <div className="overflow-hidden rounded-2xl border bg-card">
      <Skeleton className="h-11 w-full rounded-none" />
      <div className="divide-y">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3 p-4">
            <Skeleton className="size-10 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Grade de cards de função (Financeiro, Configurações, Rotina) */
function Cards({ count = 4, featured = false }: { count?: number; featured?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className={cn("h-28 rounded-2xl", featured && i === 0 && "col-span-2")} />
      ))}
    </div>
  );
}

/** Lista com título, filtros e linhas (Clientes, Serviços, Lembretes, Equipe...) */
export function ListSkeleton({ width = "4xl", label, filters = true, rows = 6 }: { width?: Width; label: string; filters?: boolean; rows?: number }) {
  return (
    <Shell width={width} label={label}>
      <Title action />
      {filters && (
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-11 w-full max-w-sm" />
          <Skeleton className="h-11 w-28" />
        </div>
      )}
      <Panel rows={rows} />
    </Shell>
  );
}

/** Tela de grupo em cards (Financeiro, Configurações, Rotina) */
export function HubSkeleton({ label, groups = 2, featured = false, summary = false }: { label: string; groups?: number; featured?: boolean; summary?: boolean }) {
  return (
    <Shell width="6xl" label={label}>
      <Title />
      {Array.from({ length: groups }, (_, g) => (
        <div key={g} className="space-y-3">
          <Skeleton className="h-5 w-40" />
          <Cards count={g === 0 && featured ? 5 : 4} featured={g === 0 && featured} />
        </div>
      ))}
      {summary && <Skeleton className="h-72 w-full rounded-2xl" />}
    </Shell>
  );
}

/** Tela interna com “‹ voltar” e blocos (seção de Configurações, Preço certo, Contador...) */
export function DetailSkeleton({ width = "3xl", label, panels = 2 }: { width?: Width; label: string; panels?: number }) {
  return (
    <Shell width={width} label={label}>
      <Title back />
      {Array.from({ length: panels }, (_, i) => (
        <Panel key={i} rows={i === 0 ? 3 : 4} />
      ))}
    </Shell>
  );
}

/** Caixa: filtros + 3 totais + lançamentos */
export function CashSkeleton() {
  return (
    <Shell width="6xl" label="caixa">
      <Title action />
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-11 w-24" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
      <Panel rows={5} />
    </Shell>
  );
}

/** Início: saudação, ações rápidas, “Precisa de você”, agenda de hoje e coluna do lado */
export function HomeSkeleton() {
  return (
    <Shell width="6xl" label="início">
      <div className="flex flex-col items-center gap-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-10 w-64 max-w-full" />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-center">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-11 rounded-full sm:w-44" />
        ))}
      </div>
      <Panel rows={2} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Skeleton className="h-28 rounded-2xl" />
          <Panel rows={4} />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
      </div>
    </Shell>
  );
}

/** Ficha do cliente: cabeçalho + blocos */
export function ProfileSkeleton() {
  return (
    <Shell width="4xl" label="ficha do cliente">
      <Title back action />
      <Skeleton className="h-24 w-full rounded-2xl" />
      <Panel rows={3} />
      <Panel rows={4} />
    </Shell>
  );
}
