// /genix → Nix: gasto do mês por espaço (genix_nix_overview, migration 82). Só leitura.
import { AlertTriangle, PauseCircle, Sparkles } from "lucide-react";
import { brl } from "@/lib/format";

export type NixOverview = {
  business_id: string;
  name: string;
  slug: string;
  spent: number | string;
  cap: number | string;
  pct: number | string | null;
  requests: number | string;
  reached_on: string | null;
  anormal: boolean;
};

const AVISO = 80;

const day = (iso: string) => {
  const [, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}`;
};

function Row({ r }: { r: NixOverview }) {
  const pct = r.pct == null ? null : Number(r.pct);
  const spent = Number(r.spent);
  const requests = Number(r.requests);
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 px-4 py-3" data-testid={`nix-uso-${r.slug}`}>
      <div className="min-w-0">
        <p className="truncate font-medium">{r.name}</p>
        <p className="text-xs text-muted-foreground">
          {requests} {requests === 1 ? "pergunta" : "perguntas"} · média {requests ? brl(spent / requests) : brl(0)}
          {r.reached_on && <> · teto atingido em {day(r.reached_on)}</>}
        </p>
      </div>
      <div className="flex items-center gap-2 text-sm">
        {r.anormal && (
          <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
            <AlertTriangle className="h-3 w-3" /> Possível uso anormal
          </span>
        )}
        <span className="tabular-nums">
          {brl(spent)} de {brl(Number(r.cap))}
        </span>
        <span className="w-14 text-right font-semibold tabular-nums">{pct == null ? "—" : `${Math.round(pct)}%`}</span>
      </div>
    </li>
  );
}

export function NixUsageManager({
  rows,
  missing,
  error,
}: {
  rows: NixOverview[];
  missing: boolean;
  error: string | null;
}) {
  if (missing) {
    return (
      <p className="rounded-2xl border bg-white p-5 text-sm text-muted-foreground">
        A migration 82 ainda não foi aplicada no banco.
      </p>
    );
  }
  if (error) {
    return (
      <p className="rounded-2xl border border-destructive/30 bg-white p-5 text-sm text-destructive" data-testid="nix-uso-erro">
        Não foi possível carregar o gasto da Nix: {error}
      </p>
    );
  }
  const cheio = rows.filter((r) => r.pct != null && Number(r.pct) >= 100);
  const alerta = rows.filter((r) => r.pct != null && Number(r.pct) >= AVISO && Number(r.pct) < 100);
  const total = rows.reduce((s, r) => s + Number(r.spent), 0);
  const perguntas = rows.reduce((s, r) => s + Number(r.requests), 0);

  const bloco = (title: string, icon: React.ReactNode, list: NixOverview[], testid: string, vazio: string) => (
    <section className="overflow-hidden rounded-2xl border bg-white" data-testid={testid}>
      <h2 className="flex items-center gap-2 border-b px-4 py-3 font-heading text-xl">
        {icon} {title} <span className="text-sm font-normal text-muted-foreground">({list.length})</span>
      </h2>
      {list.length ? (
        <ul className="divide-y">
          {list.map((r) => (
            <Row key={r.business_id} r={r} />
          ))}
        </ul>
      ) : (
        <p className="px-4 py-3 text-sm text-muted-foreground">{vazio}</p>
      )}
    </section>
  );

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground" data-testid="nix-uso-total">
        Mês atual: {brl(total)} em {perguntas} {perguntas === 1 ? "pergunta" : "perguntas"}
        {perguntas ? ` (média ${brl(total / perguntas)})` : ""}. Teto por espaço conforme o nível (Consultora no Profissional, Assistente no Equipe); ao chegar a 100%, a Nix
        pausa até o dia 1º. Chegar a 100% antes do dia 10 aparece como possível uso anormal.
      </p>
      {bloco("Atingiram o teto", <PauseCircle className="h-5 w-5 text-red-700" />, cheio, "nix-uso-teto", "Nenhum espaço neste mês.")}
      {bloco(`Acima de ${AVISO}%`, <AlertTriangle className="h-5 w-5 text-amber-600" />, alerta, "nix-uso-alerta", "Nenhum espaço neste mês.")}
      {bloco(
        "Todos que usaram no mês",
        <Sparkles className="h-5 w-5 text-primary" />,
        rows,
        "nix-uso-todos",
        "Ninguém usou a Nix neste mês."
      )}
    </div>
  );
}
