// /genix → Nix: custo da Nix atendente (vitrine) por espaço no mês (genix_nix_atendente_overview, 105). Só leitura.
import { Store } from "lucide-react";
import { brl } from "@/lib/format";

export type NixAtendenteOverview = {
  business_id: string;
  name: string;
  slug: string;
  status: string | null;
  state: "ativo" | "dormente" | "desligado";
  cycle_ends: string | null;
  cycle_used: number | string;
  cycle_cap: number | string;
  credit_left: number | string;
  chats: number | string;
  messages: number | string;
  orders: number | string;
  spent: number | string;
};

const STATUS: Record<string, string> = {
  aguardando_pagamento: "aguardando pagamento",
  ativo: "assinatura ativa",
  inadimplente: "pagamento vencido",
  cancelado: "cancelada",
  encerrado: "encerrada",
  cortesia: "cortesia",
};
const STATE: Record<NixAtendenteOverview["state"], { label: string; cls: string }> = {
  ativo: { label: "Atendendo", cls: "bg-green-100 text-green-800" },
  dormente: { label: "Descansando", cls: "bg-amber-100 text-amber-900" },
  desligado: { label: "Desligada", cls: "bg-stone-100 text-stone-700" },
};

const n = (v: number | string) => Number(v ?? 0);
const count = (v: number, one: string, many: string) => `${v} ${v === 1 ? one : many}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });

export function NixAtendenteManager({ rows, missing, error }: { rows: NixAtendenteOverview[]; missing: boolean; error: string | null }) {
  const spent = rows.reduce((s, r) => s + n(r.spent), 0);
  const chats = rows.reduce((s, r) => s + n(r.chats), 0);
  const orders = rows.reduce((s, r) => s + n(r.orders), 0);

  return (
    <section className="overflow-hidden rounded-2xl border bg-white" data-testid="nix-atendente-uso">
      <h2 className="flex items-center gap-2 border-b px-4 py-3 font-heading text-xl">
        <Store className="h-5 w-5 text-primary" aria-hidden /> Nix atendente (vitrine)
        <span className="text-sm font-normal text-muted-foreground">({rows.length})</span>
      </h2>
      {missing ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">A migration 105 ainda não foi aplicada no banco.</p>
      ) : error ? (
        <p className="px-4 py-3 text-sm text-destructive" data-testid="nix-atendente-uso-erro">
          Não foi possível carregar o custo da vitrine: {error}
        </p>
      ) : rows.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">Nenhum espaço com a Nix atendente.</p>
      ) : (
        <>
          <p className="border-b px-4 py-3 text-sm text-muted-foreground" data-testid="nix-atendente-uso-total">
            Mês atual: {brl(spent)} em {count(chats, "conversa", "conversas")}
            {chats ? ` (média ${brl(spent / chats)})` : ""}, com {count(orders, "pedido enviado", "pedidos enviados")}. Este custo é
            separado do da Nix do painel.
          </p>
          <ul className="divide-y">
            {rows.map((r) => {
              const state = STATE[r.state] ?? STATE.desligado;
              const cap = n(r.cycle_cap);
              return (
                <li key={r.business_id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3" data-testid={`nix-atendente-uso-${r.slug}`}>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      <span className="min-w-0 truncate">{r.name}</span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${state.cls}`}>{state.label}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {r.status ? STATUS[r.status] ?? r.status : "sem adicional"} · {count(n(r.chats), "conversa", "conversas")} ·{" "}
                      {count(n(r.messages), "mensagem", "mensagens")} · {count(n(r.orders), "pedido", "pedidos")}
                    </p>
                  </div>
                  <div className="text-right text-sm tabular-nums">
                    <p className="font-semibold">{brl(n(r.spent))} no mês</p>
                    {r.status && (
                      <p className="text-xs text-muted-foreground">
                        ciclo: {brl(n(r.cycle_used))} de {brl(cap)}
                        {cap > 0 && ` (${Math.round((n(r.cycle_used) / cap) * 100)}%)`}
                        {r.cycle_ends && ` até ${day(r.cycle_ends)}`}
                        {n(r.credit_left) > 0 && ` · recarga: ${brl(n(r.credit_left))}`}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
