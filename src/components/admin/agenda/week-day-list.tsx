"use client";

// Semana no celular e no tablet: um dia embaixo do outro, sem rolagem lateral. Tocar no
// atendimento abre a mesma janela da grade (WeekGrid cuida das janelas).
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Car, Layers2, Package, Plus } from "lucide-react";
import { GroomingIcon } from "@/components/admin/agenda/grooming-badge";
import { holdName } from "@/components/admin/agenda/hold-card";
import { HOLD_STYLE, OVERLAY_STYLE, PACKAGE_CHIP, PACKAGE_STRIPE, STATUS_STYLE, visualStatus } from "@/components/admin/agenda/status-colors";
import { Button } from "@/components/ui/button";
import { sessionCount, type AgendaBlock, type AgendaHold, type AgendaItem } from "@/lib/agenda";
import { attendeeName, tutorLine } from "@/lib/pets";
import { cn } from "@/lib/utils";

type Day = { date: string; closed: boolean; items: AgendaItem[]; holds: AgendaHold[]; blocks: AgendaBlock[] };
type Row =
  | { kind: "booking"; at: string; b: AgendaItem }
  | { kind: "hold"; at: string; h: AgendaHold }
  | { kind: "block"; at: string; k: AgendaBlock };

const hhmm = (t: string) => t.slice(0, 5);

export function WeekDayList({
  days,
  today,
  hiddenIds,
  sessionLabel,
  colorOf,
  professionalName,
  onBooking,
  onHold,
  onNew,
}: {
  days: Day[];
  today: string;
  /** cancelados na hora (antes da resposta do servidor) */
  hiddenIds: string[];
  sessionLabel: Record<string, string>;
  /** cor por profissional (só com “Todos os profissionais”) */
  colorOf?: Map<string, string>;
  professionalName: (id: string) => string | undefined;
  onBooking: (id: string) => void;
  onHold: (id: string) => void;
  onNew: (date: string) => void;
}) {
  return (
    <ol className="space-y-3" data-testid="lista-semana">
      {days.map((d) => {
        const rows: Row[] = [
          ...d.items.filter((b) => !hiddenIds.includes(b.id)).map((b) => ({ kind: "booking" as const, at: b.start_time, b })),
          ...d.holds.map((h) => ({ kind: "hold" as const, at: h.start_time, h })),
          ...d.blocks.map((k) => ({ kind: "block" as const, at: k.time_start ?? "00:00", k })),
        ].sort((x, y) => x.at.localeCompare(y.at));
        return (
          <li key={d.date} className="rounded-2xl border bg-card" data-testid={`dia-semana-${d.date}`}>
            <div className={cn("flex items-center justify-between gap-2 rounded-t-2xl border-b py-1 pl-3 pr-1", d.date === today && "bg-secondary")}>
              <h3 className={cn("min-w-0 font-sans text-sm font-semibold first-letter:uppercase", d.date === today && "text-primary")}>
                {format(parseISO(d.date), "EEEE, dd/MM", { locale: ptBR })}
                {d.date === today && " · hoje"}
                {d.closed && <span className="font-normal text-muted-foreground"> · fechado</span>}
              </h3>
              <Button
                variant="ghost"
                size="icon"
                className="shrink-0 text-primary"
                onClick={() => onNew(d.date)}
                aria-label={`Novo agendamento em ${format(parseISO(d.date), "dd/MM")}`}
                data-testid={`btn-novo-semana-${d.date}`}
              >
                <Plus className="h-5 w-5" />
              </Button>
            </div>
            {rows.length === 0 ? (
              <p className="px-3 py-3 text-sm text-muted-foreground">Nada marcado.</p>
            ) : (
              <ul className="space-y-1.5 p-2">
                {rows.map((r, i) => {
                  if (r.kind === "block") {
                    const who = r.k.professional_id ? professionalName(r.k.professional_id) ?? "um profissional" : "toda a equipe";
                    return (
                      <li key={`bloqueio-${i}`} className="rounded-lg bg-stone-100 px-2.5 py-2 text-xs text-stone-700">
                        <span className="font-semibold tabular-nums">
                          {r.k.time_start && r.k.time_end ? `${hhmm(r.k.time_start)}–${hhmm(r.k.time_end)}` : "Dia inteiro"}
                        </span>{" "}
                        · {r.k.reason ?? "Bloqueio"} ({who})
                      </li>
                    );
                  }
                  if (r.kind === "hold") {
                    const color = colorOf?.get(r.h.professional_id);
                    return (
                      <li key={`reserva-${r.h.id}`}>
                        <button
                          type="button"
                          className={cn("block min-h-11 w-full rounded-lg px-2.5 py-2 text-left text-sm", HOLD_STYLE)}
                          style={color ? { borderLeft: `4px solid ${color}` } : undefined}
                          onClick={() => onHold(r.h.id)}
                          data-testid={`lista-reserva-${r.h.id}`}
                        >
                          <span className="block font-semibold">
                            <span className="tabular-nums">{hhmm(r.h.start_time)}–{hhmm(r.h.end_time)}</span> · {holdName(r.h)}
                          </span>
                          <span className="block text-xs">Reservado, aguardando renovação</span>
                        </button>
                      </li>
                    );
                  }
                  const { b } = r;
                  const color = colorOf?.get(b.professional_id);
                  return (
                    <li key={b.id}>
                      <button
                        type="button"
                        className={cn(
                          "block min-h-11 w-full rounded-lg border px-2.5 py-2 text-left text-sm",
                          STATUS_STYLE[visualStatus(b)],
                          b.overlay && OVERLAY_STYLE,
                          b.customer_package_id && PACKAGE_STRIPE
                        )}
                        style={color ? { borderLeft: `4px solid ${color}` } : undefined}
                        onClick={() => onBooking(b.id)}
                        data-testid={`lista-agendamento-${b.id}`}
                      >
                        <span className="flex items-start justify-between gap-2">
                          <span className="min-w-0 break-words font-semibold">
                            {b.overlay && <Layers2 className="mr-1 inline h-3.5 w-3.5" aria-label="Encaixe" />}
                            <span className="tabular-nums">{hhmm(b.start_time)}–{hhmm(b.end_time)}</span> · {attendeeName(b)}
                          </span>
                          <span className="flex shrink-0 items-center gap-1">
                            {b.customer_package_id && (
                              <span className={cn(PACKAGE_CHIP, "px-1.5 py-0.5 text-[11px]")}>
                                <Package className="h-3 w-3" aria-label="Pacote" />
                                {sessionLabel[b.id] && sessionCount(sessionLabel[b.id])}
                              </span>
                            )}
                            {b.transport && b.transport !== "nenhum" && <Car className="h-4 w-4 text-sky-800" aria-label="Leva e traz" />}
                            {b.grooming && <GroomingIcon grooming={b.grooming} />}
                          </span>
                        </span>
                        <span className="block break-words text-xs opacity-80">
                          {b.service_name} · {b.professional_name}
                          {tutorLine(b) && ` · ${tutorLine(b)}`}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ol>
  );
}
