"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { usePlanFlags } from "@/components/admin/plan-flags";
import { useRouter } from "next/navigation";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import Link from "next/link";
import { Car, Clock, Layers2, Package, PawPrint, Repeat, UserRound } from "lucide-react";
import { TRANSPORT_LABEL, attendeeName, attendeeText, petHref, tutorHref, tutorLine } from "@/lib/pets";
import { GroomingBadge, GroomingIcon } from "@/components/admin/agenda/grooming-badge";
import { toast } from "sonner";
import { rescheduleBooking } from "@/app/admin/(painel)/agenda/actions";
import { BookingActions, type RescheduleProps } from "@/components/admin/agenda/booking-actions";
import { NewBookingDialog } from "@/components/admin/agenda/new-booking-dialog";
import { StatusBadge } from "@/components/admin/status-badge";
import { AutoConfirmBadge } from "@/components/admin/auto-confirm-badge";
import { NixBadge } from "@/components/admin/nix-badge";
import { PaymentPendingBadge, bookingBadgeRemaining } from "@/components/admin/payment-pending-badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { addDaysISO } from "@/lib/dates";
import { brl } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { blockAppliesOn, sessionCount, type AgendaBlock, type AgendaHold, type AgendaHour, type AgendaItem } from "@/lib/agenda";
import { HoldChip, HoldDetails, HOLD_TEXT, holdName } from "@/components/admin/agenda/hold-card";
import { HOLD_STYLE, OVERLAY_STYLE, PACKAGE_CHIP, PACKAGE_STRIPE, STATUS_STYLE, TRANSPORT_CHIP, visualStatus } from "@/components/admin/agenda/status-colors";
import { WeekDayList } from "@/components/admin/agenda/week-day-list";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------
// PARTE 1 — Tipos, constantes e utilidades
// ---------------------------------------------------------------------
type Props = {
  weekStart: string; // segunda-feira
  today: string;
  bookings: AgendaItem[];
  sessionLabel: Record<string, string>;
  blocks: AgendaBlock[];
  /** 110: horários reservados para a renovação de pacotes */
  holds: AgendaHold[];
  hours: AgendaHour[];
  slotStep: number;
  professionals: { id: string; name: string }[];
  /** "Todos os profissionais" (matriz/recepção): cor por profissional + legenda */
  showProfessionalColors: boolean;
  /** profissional filtrado (staff: sempre o próprio) */
  selectedProfessional: string | null;
  services: { id: string; name: string; price: number; duration_min: number; kind?: string | null }[];
  /** demonstração (viewer) = false: sem arrastar */
  canEdit: boolean;
  fullAccess: boolean;
  businessName: string;
  slug: string;
  reschedule: RescheduleProps;
};

const ROW = 44; // px por passo da agenda (alvo de toque)
const DRAG_THRESHOLD = 5; // px: menos que isso é clique

// cor por profissional (borda do bloco + legenda)
const PRO_COLORS = ["#99582A", "#2563EB", "#16A34A", "#9333EA", "#DB2777", "#0891B2", "#CA8A04", "#4B5563"];

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const weekdayOf = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

type Timed = { start_time: string; end_time: string };
type Placed<T extends Timed = AgendaItem> = { b: T; start: number; end: number; lane: number; lanes: number };

/** Lado a lado: agrupa os que se cruzam e divide a largura em faixas */
function placeOverlaps<T extends Timed>(items: T[]): Placed<T>[] {
  const sorted = items
    .map((b) => ({ b, start: toMin(b.start_time), end: toMin(b.end_time) }))
    .sort((x, y) => x.start - y.start || y.end - x.end);
  const out: Placed<T>[] = [];
  let group: Placed<T>[] = [];
  let groupEnd = -1;
  const flush = () => {
    const lanes = Math.max(1, ...group.map((g) => g.lane + 1));
    group.forEach((g) => out.push({ ...g, lanes }));
    group = [];
  };
  for (const it of sorted) {
    if (group.length && it.start >= groupEnd) flush();
    const laneEnds: number[] = [];
    group.forEach((g) => (laneEnds[g.lane] = Math.max(laneEnds[g.lane] ?? -1, g.end)));
    let lane = laneEnds.findIndex((e) => e <= it.start);
    if (lane < 0) lane = laneEnds.length;
    group.push({ ...it, lane, lanes: 1 });
    groupEnd = Math.max(groupEnd, it.end);
  }
  if (group.length) flush();
  return out;
}

type Drag = {
  id: string;
  startX: number;
  startY: number;
  grabOffset: number; // px entre o topo do bloco e o ponteiro
  duration: number;
  moved: boolean;
  target: { date: string; start: number } | null;
};

// ---------------------------------------------------------------------
// PARTE 2 — Componente
// ---------------------------------------------------------------------
export function WeekGrid(props: Props) {
  const { weekStart, today, bookings, blocks, holds, hours, slotStep, professionals, selectedProfessional } = props;
  const router = useRouter();
  const [, startTransition] = useTransition();

  // guarda só o id: o diálogo acompanha a lista nova (cancelado some, remarcado atualiza)
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = selectedId ? bookings.find((b) => b.id === selectedId) ?? null : null;
  const [holdId, setHoldId] = useState<string | null>(null);
  const openHold = holdId ? holds.find((h) => h.id === holdId) ?? null : null;
  // cancelados na hora (antes da resposta do servidor)
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [newSlot, setNewSlot] = useState<{ date: string; time: string; professionalId: string | null } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  // remarcação em andamento: mostra o bloco no destino até o servidor responder
  const [moving, setMoving] = useState<{ id: string; date: string; start: number } | null>(null);
  const [finePointer, setFinePointer] = useState(false);
  const columns = useRef(new Map<string, HTMLDivElement>());
  const justDragged = useRef(false);

  // arrastar só com mouse (desktop)
  useEffect(() => {
    const mq = window.matchMedia("(pointer: fine)");
    const update = () => setFinePointer(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  const { readOnly } = usePlanFlags();   // 59: Grátis vencido = só consulta
  const canDrag = props.canEdit && finePointer && !readOnly;

  const colorOf = useMemo(
    () => new Map(professionals.map((p, i) => [p.id, PRO_COLORS[i % PRO_COLORS.length]])),
    [professionals]
  );

  // ----------------------- dias, faixa de horas -----------------------
  const layout = useMemo(() => {
    const allDays = Array.from({ length: 7 }, (_, i) => addDaysISO(weekStart, i));
    const hourOf = new Map(hours.map((h) => [h.weekday, h]));

    const days = allDays.map((date) => {
      const h = hourOf.get(weekdayOf(date));
      const closed = !h || h.closed || !h.open_time || !h.close_time;
      const items = bookings.filter((b) => b.booking_date === date);
      const dayBlocks = blocks.filter(
        (k) =>
          blockAppliesOn(k, date) &&
          (!selectedProfessional || !k.professional_id || k.professional_id === selectedProfessional)
      );
      return {
        date,
        closed,
        open: closed ? null : toMin(h!.open_time!),
        close: closed ? null : toMin(h!.close_time!),
        items,
        holds: holds.filter((h) => h.hold_date === date),
        blocks: dayBlocks,
      };
    });

    // dia fechado só some se não tiver nada (encaixe num domingo fechado aparece)
    const visible = days.filter((d) => !d.closed || d.items.length > 0 || d.holds.length > 0 || d.blocks.length > 0);

    // faixa = expediente ∪ agendamentos ∪ bloqueios com horário (encaixe às 20:30 aparece)
    const starts: number[] = [];
    const ends: number[] = [];
    for (const d of visible) {
      if (d.open !== null && d.close !== null) {
        starts.push(d.open);
        ends.push(d.close);
      }
      [...d.items, ...d.holds].forEach((b) => {
        starts.push(toMin(b.start_time));
        ends.push(toMin(b.end_time));
      });
      d.blocks.forEach((k) => {
        if (k.time_start && k.time_end) {
          starts.push(toMin(k.time_start));
          ends.push(toMin(k.time_end));
        }
      });
    }
    let from = starts.length ? Math.min(...starts) : 8 * 60;
    let to = ends.length ? Math.max(...ends) : 18 * 60;
    from = Math.floor(from / slotStep) * slotStep;
    to = Math.min(24 * 60, Math.ceil(to / slotStep) * slotStep);
    if (to <= from) to = from + slotStep;

    return { days: visible, from, to, rows: (to - from) / slotStep };
  }, [weekStart, hours, bookings, blocks, holds, selectedProfessional, slotStep]);

  const { from, rows } = layout;
  const heightOf = (minutes: number) => (minutes / slotStep) * ROW;
  const topOf = (minute: number) => heightOf(minute - from);

  // ----------------------------- arrastar -----------------------------
  function targetAt(clientX: number, clientY: number, d: Drag) {
    for (const [date, el] of Array.from(columns.current.entries())) {
      const r = el.getBoundingClientRect();
      if (clientX < r.left || clientX > r.right) continue;
      const raw = from + ((clientY - r.top - d.grabOffset) / ROW) * slotStep;
      let start = Math.round(raw / slotStep) * slotStep;
      start = Math.max(from, Math.min(start, layout.to - d.duration));
      return { date, start };
    }
    return d.target;
  }

  function onPointerDown(e: React.PointerEvent<HTMLButtonElement>, b: AgendaItem) {
    if (!canDrag || e.button !== 0 || !["pending", "confirmed"].includes(b.status) || moving) return;
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({
      id: b.id,
      startX: e.clientX,
      startY: e.clientY,
      grabOffset: e.clientY - rect.top,
      duration: toMin(b.end_time) - toMin(b.start_time),
      moved: false,
      target: null,
    });
  }

  function onPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    if (!drag) return;
    const moved = drag.moved || Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > DRAG_THRESHOLD;
    if (!moved) return;
    setDrag({ ...drag, moved, target: targetAt(e.clientX, e.clientY, drag) });
  }

  function onPointerUp(b: AgendaItem) {
    const d = drag;
    setDrag(null);
    if (!d?.moved) return;
    justDragged.current = true; // o click que vem depois não abre as ações
    const t = d.target;
    if (!t || (t.date === b.booking_date && t.start === toMin(b.start_time))) return;

    setMoving({ id: b.id, date: t.date, start: t.start });
    startTransition(async () => {
      const r = await rescheduleBooking({
        bookingId: b.id,
        professionalId: b.professional_id,
        date: t.date,
        time: toTime(t.start),
        fit: false,
      });
      if (!r) {
        setMoving(null); // demonstração: o servidor redirecionou
        return;
      }
      if (!r.ok) {
        setMoving(null); // volta ao lugar
        toast.error("Não foi possível remarcar", { description: r.error });
        return;
      }
      toast.success(`Remarcado para ${format(parseISO(r.date), "dd/MM")} às ${r.time}`);
      router.refresh();
    });
  }

  // limpa o estado otimista quando os dados novos chegam
  useEffect(() => {
    setMoving(null);
    setHiddenIds([]);
  }, [bookings]);

  // ------------------------------ render ------------------------------
  const defaultPro = selectedProfessional ?? (professionals.length === 1 ? professionals[0].id : null);

  return (
    <div className="space-y-3">
      {props.showProfessionalColors && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" data-testid="legenda-profissionais">
          {professionals.map((p) => (
            <li key={p.id} className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full" style={{ background: colorOf.get(p.id) }} /> {p.name}
            </li>
          ))}
        </ul>
      )}

      {canDrag && (
        <p className="hidden text-xs text-muted-foreground lg:block">Dica: arraste um agendamento para remarcar.</p>
      )}

      {layout.days.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-white p-10 text-center">
          <p className="font-heading text-2xl">Semana sem expediente</p>
          <p className="mt-2 text-muted-foreground">Todos os dias estão fechados e não há agendamentos.</p>
        </div>
      ) : (
        <>
        {/* celular e tablet: um dia embaixo do outro */}
        <div className="lg:hidden">
          <WeekDayList
            days={layout.days}
            today={today}
            hiddenIds={hiddenIds}
            sessionLabel={props.sessionLabel}
            colorOf={props.showProfessionalColors ? colorOf : undefined}
            professionalName={(id) => professionals.find((p) => p.id === id)?.name}
            onBooking={setSelectedId}
            onHold={setHoldId}
            onNew={(date) => setNewSlot({ date, time: "", professionalId: defaultPro })}
          />
        </div>
        {/* computador: os dias dividem a largura da tela (sem rolagem lateral) */}
        <div className="hidden overflow-hidden rounded-2xl border bg-card lg:block" data-testid="grade-semana">
          <div
            className="grid"
            style={{ gridTemplateColumns: `3rem repeat(${layout.days.length}, minmax(0, 1fr))` }}
          >
            {/* cabeçalho */}
            <div className="sticky left-0 z-20 border-b bg-card" />
            {layout.days.map((d) => (
              <div
                key={d.date}
                className={cn("border-b border-l px-2 py-2 text-center", d.date === today && "bg-secondary")}
                data-testid={`cabecalho-dia-${d.date}`}
              >
                <p className="text-xs font-semibold uppercase text-muted-foreground">
                  {format(parseISO(d.date), "EEE", { locale: ptBR })}
                </p>
                <p className={cn("text-lg font-semibold", d.date === today && "text-primary")}>
                  {format(parseISO(d.date), "dd/MM")}
                </p>
                {d.closed && <p className="text-[11px] text-muted-foreground">Fechado</p>}
              </div>
            ))}

            {/* coluna de horas */}
            <div className="sticky left-0 z-20 bg-card" style={{ height: rows * ROW }}>
              {Array.from({ length: rows }, (_, i) => (
                <div key={i} className="relative border-b border-dashed text-right" style={{ height: ROW }}>
                  <span className="absolute -top-2 right-1.5 bg-card px-0.5 text-[11px] text-muted-foreground">
                    {i > 0 ? toTime(from + i * slotStep) : ""}
                  </span>
                </div>
              ))}
            </div>

            {/* dias */}
            {layout.days.map((d) => {
              const placed = placeOverlaps<AgendaItem | AgendaHold>([
                ...d.items.filter((b) => b.id !== moving?.id && !hiddenIds.includes(b.id)),
                ...d.holds,
              ]);
              const ghostMoving = moving && moving.date === d.date ? bookings.find((b) => b.id === moving.id) : null;
              const ghostDrag =
                drag?.moved && drag.target?.date === d.date ? bookings.find((b) => b.id === drag.id) : null;

              return (
                <div
                  key={d.date}
                  ref={(el) => {
                    if (el) columns.current.set(d.date, el);
                    else columns.current.delete(d.date);
                  }}
                  className="relative border-l"
                  style={{ height: rows * ROW }}
                >
                  {/* horários vazios (clique = novo agendamento) */}
                  {Array.from({ length: rows }, (_, i) => {
                    const m = from + i * slotStep;
                    const outside = d.open === null || d.close === null || m < d.open || m >= d.close;
                    const time = toTime(m);
                    return (
                      <button
                        key={i}
                        type="button"
                        className={cn(
                          "absolute inset-x-0 border-b border-dashed text-left transition-colors hover:bg-primary/5 focus-visible:bg-primary/10 focus-visible:outline-none",
                          outside && "bg-stone-100/70"
                        )}
                        style={{ top: i * ROW, height: ROW }}
                        onClick={() => setNewSlot({ date: d.date, time, professionalId: defaultPro })}
                        aria-label={`Novo agendamento em ${format(parseISO(d.date), "dd/MM")} às ${time}`}
                        data-testid={`slot-vazio-${d.date}-${time.replace(":", "")}`}
                      />
                    );
                  })}

                  {/* bloqueios: faixa cinza listrada */}
                  {d.blocks.map((k, i) => {
                    const s = k.time_start ? toMin(k.time_start) : from;
                    const e = k.time_end ? toMin(k.time_end) : layout.to;
                    const who = k.professional_id
                      ? professionals.find((p) => p.id === k.professional_id)?.name ?? "um profissional"
                      : "toda a equipe";
                    const label = `${k.reason ?? "Bloqueio"} — ${who}${
                      k.time_start ? `, ${k.time_start.slice(0, 5)}–${k.time_end?.slice(0, 5)}` : ", dia inteiro"
                    }`;
                    return (
                      <div
                        key={i}
                        title={label}
                        aria-label={label}
                        role="img"
                        className="absolute inset-x-0 z-[1] border-y border-stone-300"
                        style={{
                          top: topOf(s),
                          height: heightOf(e - s),
                          backgroundImage:
                            "repeating-linear-gradient(45deg, rgba(120,113,108,.18) 0 6px, rgba(120,113,108,.06) 6px 12px)",
                        }}
                        data-testid={`faixa-bloqueio-${d.date}-${i}`}
                      >
                        <span className="m-1 inline-block max-w-[calc(100%-0.5rem)] truncate rounded bg-white/80 px-1 text-[11px] text-stone-700">
                          {k.reason ?? "Bloqueio"}
                        </span>
                      </div>
                    );
                  })}

                  {/* agendamentos */}
                  {placed.map((placedItem) => {
                    if ("hold_date" in placedItem.b) {
                      return (
                        <HoldBlock
                          key={`reserva-${placedItem.b.id}`}
                          p={placedItem as Placed<AgendaHold>}
                          top={topOf(placedItem.start)}
                          height={heightOf(placedItem.end - placedItem.start)}
                          color={props.showProfessionalColors ? colorOf.get(placedItem.b.professional_id) : undefined}
                          onClick={() => setHoldId(placedItem.b.id)}
                        />
                      );
                    }
                    const p = placedItem as Placed;
                    return (
                    <BookingBlock
                      key={p.b.id}
                      p={p}
                      top={topOf(p.start)}
                      height={heightOf(p.end - p.start)}
                      color={props.showProfessionalColors ? colorOf.get(p.b.professional_id) : undefined}
                      label={props.sessionLabel[p.b.id]}
                      draggable={canDrag && !p.b.overlay && ["pending", "confirmed"].includes(p.b.status)}
                      dragging={drag?.moved === true && drag.id === p.b.id}
                      onPointerDown={(e) => onPointerDown(e, p.b)}
                      onPointerMove={onPointerMove}
                      onPointerUp={() => onPointerUp(p.b)}
                      onPointerCancel={() => setDrag(null)}
                      onClick={() => {
                        if (justDragged.current) {
                          justDragged.current = false;
                          return;
                        }
                        setSelectedId(p.b.id);
                      }}
                    />
                    );
                  })}

                  {/* destino do arraste / remarcação aguardando o servidor */}
                  {ghostDrag && drag?.target && (
                    <Ghost top={topOf(drag.target.start)} height={heightOf(drag.duration)} text={toTime(drag.target.start)} />
                  )}
                  {ghostMoving && moving && (
                    <Ghost
                      top={topOf(moving.start)}
                      height={heightOf(toMin(ghostMoving.end_time) - toMin(ghostMoving.start_time))}
                      text={`${toTime(moving.start)} · ${ghostMoving.customer_name}`}
                      saving
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
        </>
      )}

      {/* ações do agendamento (as mesmas da visão Dia) */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelectedId(null)}>
        <DialogContent className="max-h-[92svh] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto rounded-2xl">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle className="font-heading text-2xl">{attendeeName(selected)}</DialogTitle>
                <DialogDescription>
                  {format(parseISO(selected.booking_date), "EEEE, dd/MM", { locale: ptBR })} ·{" "}
                  {selected.start_time.slice(0, 5)}–{selected.end_time.slice(0, 5)}
                  {tutorLine(selected) && <> · {tutorLine(selected)}</>}
                </DialogDescription>
              </DialogHeader>
              {/* 84: atalhos para a ficha (editar pet, tutor, pacote) */}
              {selected.customer_id && (
                <div className="flex flex-wrap gap-2">
                  {selected.pet_name && selected.pet_id && (
                    <Link
                      href={petHref(selected.customer_id, selected.pet_id)}
                      className="inline-flex h-11 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium hover:bg-secondary"
                      data-testid="link-pet-semana"
                    >
                      <PawPrint className="h-4 w-4 text-primary" /> Ficha de {selected.pet_name}
                    </Link>
                  )}
                  <Link
                    href={tutorHref(selected.customer_id)}
                    className="inline-flex h-11 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium hover:bg-secondary"
                    data-testid="link-cliente-semana"
                  >
                    <UserRound className="h-4 w-4 text-primary" /> {selected.pet_name ? "Ficha do tutor" : "Ficha do cliente"}
                  </Link>
                </div>
              )}
              <div className="space-y-1 text-sm" data-testid="detalhe-agendamento">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={selected.status} startedTime={selected.started_time} />
                  <AutoConfirmBadge status={selected.status} reason={selected.auto_confirm_reason} testId="selo-auto-confirmado-semana" />
                  <NixBadge show={selected.via_nix} testId="selo-nix-semana" />
                  {selected.status === "completed" && selected.payment_status === "pending" && <PaymentPendingBadge testId="selo-pagamento-pendente-semana" remaining={bookingBadgeRemaining(selected)} partial={Number(selected.amount_paid ?? 0) > 0} />}
                  {selected.series_id && <Badge icon={<Repeat className="h-3 w-3" />}>Recorrente</Badge>}
                  {selected.customer_package_id && (
                    <span className={cn(PACKAGE_CHIP, "px-2.5 py-0.5 text-sm")} data-testid="selo-pacote-semana">
                      <Package className="h-3.5 w-3.5" aria-hidden /> {props.sessionLabel[selected.id] ?? "Pacote"}
                    </span>
                  )}
                  {selected.transport && selected.transport !== "nenhum" && (
                    <span className={cn(TRANSPORT_CHIP, "px-2 py-0.5 text-xs")}>
                      <Car className="h-3.5 w-3.5" aria-hidden /> {TRANSPORT_LABEL[selected.transport]}
                    </span>
                  )}
                  {selected.grooming && <GroomingBadge grooming={selected.grooming} testId="selo-tosa-semana" />}
                </div>
                <p>
                  {selected.service_name} com {selected.professional_name}
                  {!selected.customer_package_id && <span className="text-muted-foreground"> · {brl(selected.price)}</span>}
                </p>
                <p className="text-muted-foreground">{formatPhone(selected.customer_phone, selected.customer_phone_country)}</p>
                {selected.customer_notes && <p className="rounded-lg bg-secondary px-2.5 py-1.5">{selected.customer_notes}</p>}
              </div>
              <div className="border-t pt-3">
                <BookingActions
                  booking={selected}
                  businessName={props.businessName}
                  slug={props.slug}
                  fullAccess={props.fullAccess}
                  reschedule={props.reschedule}
                  onCancelling={(hidden) => {
                    const id = selected.id;
                    setHiddenIds((ids) => (hidden ? [...ids, id] : ids.filter((x) => x !== id)));
                    if (hidden) setSelectedId(null);
                  }}
                />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* 110: reserva da renovação */}
      <Dialog open={!!openHold} onOpenChange={(o) => !o && setHoldId(null)}>
        <DialogContent className="max-w-lg rounded-2xl" data-testid="dialogo-reserva">
          {openHold && (
            <>
              <DialogHeader>
                <DialogTitle className="font-heading text-2xl">{holdName(openHold)}</DialogTitle>
                <DialogDescription>
                  {format(parseISO(openHold.hold_date), "EEEE, dd/MM", { locale: ptBR })} ·{" "}
                  {openHold.start_time.slice(0, 5)}–{openHold.end_time.slice(0, 5)}
                </DialogDescription>
              </DialogHeader>
              <div><HoldChip /></div>
              <HoldDetails
                key={openHold.id}
                hold={openHold}
                canRelease={props.canEdit && (props.reschedule?.canChooseProfessional ?? false)}
                onReleased={() => setHoldId(null)}
              />
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* novo agendamento num horário vazio (reaproveita o diálogo da Agenda) */}
      <NewBookingDialog
        defaultDate={newSlot?.date ?? today}
        services={props.services}
        professionals={professionals}
        fitAccess={props.reschedule?.canFit ?? false}
        canSellPackages={props.reschedule?.canChooseProfessional}
        canOverlay={props.reschedule?.canOverlay}
        open={!!newSlot}
        onOpenChange={(o) => !o && setNewSlot(null)}
        initial={newSlot ?? undefined}
      />
    </div>
  );
}

// ---------------------------------------------------------------------
// PARTE 3 — Subcomponentes
// ---------------------------------------------------------------------
function HoldBlock(props: { p: Placed<AgendaHold>; top: number; height: number; color?: string; onClick: () => void }) {
  const { b: h, lane, lanes } = props.p;
  const compact = props.height < 60;
  return (
    <button
      type="button"
      className={cn(
        "absolute z-[2] overflow-hidden rounded-lg px-1.5 py-1 text-left text-xs hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        HOLD_STYLE
      )}
      style={{
        top: props.top + 1,
        height: Math.max(props.height - 2, 24),
        left: `calc(${(lane / lanes) * 100}% + 2px)`,
        width: `calc(${100 / lanes}% - 4px)`,
        borderLeft: props.color ? `4px solid ${props.color}` : undefined,
      }}
      onClick={props.onClick}
      aria-label={`${h.start_time.slice(0, 5)} a ${h.end_time.slice(0, 5)}, ${holdName(h)}, ${h.service_name}. ${HOLD_TEXT}`}
      data-testid={`bloco-reserva-${h.id}`}
    >
      <p className="truncate font-semibold">
        {h.start_time.slice(0, 5)}–{h.end_time.slice(0, 5)} {compact && <span className="font-normal">{holdName(h)}</span>}
      </p>
      {!compact && (
        <>
          <p className="truncate font-medium">{holdName(h)}</p>
          <p className="line-clamp-2 leading-tight">Reservado, aguardando renovação</p>
        </>
      )}
    </button>
  );
}

function BookingBlock(props: {
  p: Placed;
  top: number;
  height: number;
  color?: string;
  label?: string;
  draggable: boolean;
  dragging: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onClick: () => void;
}) {
  const { b, lane, lanes } = props.p;
  const compact = props.height < 60;
  const transport = !!b.transport && b.transport !== "nenhum";
  const unpaid = b.status === "completed" && b.payment_status === "pending";
  const icons = (b.customer_package_id || b.grooming || transport || b.series_id || unpaid) && (
    <span className="flex flex-wrap items-center gap-1">
      {b.customer_package_id && props.label && <span className="font-bold text-teal-800">{sessionCount(props.label)}</span>}
      {transport && <Car className="h-3 w-3 text-sky-800" aria-label="Leva e traz" />}
      {b.grooming && <GroomingIcon grooming={b.grooming} />}
      {b.series_id && <Repeat className="h-3 w-3" aria-label="Recorrente" />}
      {unpaid && <Clock className="h-3 w-3" aria-label="Pagamento pendente" />}
    </span>
  );
  return (
    <button
      type="button"
      className={cn(
        "absolute z-[2] overflow-hidden rounded-lg border px-1.5 py-1 text-left text-xs shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        STATUS_STYLE[visualStatus(b)],
        b.overlay && OVERLAY_STYLE,
        b.customer_package_id && PACKAGE_STRIPE,
        props.draggable && "cursor-grab touch-none active:cursor-grabbing",
        props.dragging && "opacity-40"
      )}
      style={{
        top: props.top + 1,
        height: Math.max(props.height - 2, 24),
        left: `calc(${(lane / lanes) * 100}% + 2px)`,
        width: `calc(${100 / lanes}% - 4px)`,
        borderLeft: props.color ? `4px solid ${props.color}` : undefined,
      }}
      onPointerDown={props.onPointerDown}
      onPointerMove={props.onPointerMove}
      onPointerUp={props.onPointerUp}
      onPointerCancel={props.onPointerCancel}
      onClick={props.onClick}
      aria-label={`${b.start_time.slice(0, 5)} a ${b.end_time.slice(0, 5)}, ${attendeeText(b)}, ${b.service_name}, ${b.professional_name}${b.overlay ? ", encaixe sobreposto" : ""}${visualStatus(b) === "in_service" ? ", em atendimento" : ""}`}
      data-testid={`bloco-agendamento-${b.id}`}
    >
      <p className="truncate font-semibold">
        {b.overlay && <Layers2 className="mr-0.5 inline h-3 w-3" aria-hidden />}
        {b.start_time.slice(0, 5)}
        <span className={cn(lanes > 1 && "hidden 2xl:inline")}>–{b.end_time.slice(0, 5)}</span>{" "}
        {compact && <span className="font-normal">{attendeeName(b)}</span>}
      </p>
      {/* 84: bloco curto: só os ícones (pacote com a contagem, carro, tesoura) */}
      {compact && icons}
      {!compact && (
        <>
          <p className="truncate font-medium">{attendeeName(b)}</p>
          {tutorLine(b) && <p className="truncate opacity-80">{tutorLine(b)}</p>}
          <p className="truncate opacity-80">{b.service_name}</p>
          {/* coluna estreita (dois lado a lado ou tela menor): ícones no lugar dos selos escritos */}
          <div className={cn("mt-0.5", lanes === 1 && "xl:hidden")}>{icons}</div>
          <div className={cn("mt-0.5 hidden flex-wrap gap-1", lanes === 1 && "xl:flex")}>
            {b.overlay && (
              <Badge icon={<Layers2 className="h-3 w-3" />} testId={`selo-encaixe-${b.id}`}>
                Encaixe
              </Badge>
            )}
            {b.customer_package_id && (
              <span className={cn(PACKAGE_CHIP, "px-1.5 py-0.5 text-[11px]")} data-testid={`selo-pacote-${b.id}`}>
                <Package className="h-3 w-3" aria-hidden /> {props.label ?? "Pacote"}
              </span>
            )}
            {b.transport && b.transport !== "nenhum" && (
              <span className={cn(TRANSPORT_CHIP, "px-1.5 py-0.5 text-[11px]")} data-testid={`selo-leva-traz-${b.id}`}>
                <Car className="h-3 w-3" aria-hidden /> {TRANSPORT_LABEL[b.transport]}
              </span>
            )}
            {b.grooming && <GroomingBadge grooming={b.grooming} small testId={`selo-tosa-${b.id}`} />}
            {b.series_id && (
              <Badge icon={<Repeat className="h-3 w-3" />} testId={`selo-recorrente-${b.id}`}>
                Recorrente
              </Badge>
            )}
            {b.status === "completed" && b.payment_status === "pending" && (
              <Badge icon={<Clock className="h-3 w-3" />} testId={`selo-pagamento-pendente-${b.id}`}>
                {bookingBadgeRemaining(b) != null
                  ? `Falta ${brl(bookingBadgeRemaining(b) ?? 0)}`
                  : Number(b.amount_paid ?? 0) > 0
                    ? "Pagamento parcial"
                    : "Pagamento pendente"}
              </Badge>
            )}
          </div>
        </>
      )}
    </button>
  );
}

function Badge({ icon, children, testId }: { icon: React.ReactNode; children: React.ReactNode; testId?: string }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-white/80 px-1.5 py-0.5 text-[11px] font-medium text-primary"
      data-testid={testId}
    >
      {icon} {children}
    </span>
  );
}

function Ghost({ top, height, text, saving = false }: { top: number; height: number; text: string; saving?: boolean }) {
  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-x-0.5 z-[3] rounded-lg border-2 border-dashed border-primary bg-primary/10 px-1.5 py-1 text-xs font-semibold text-primary",
        saving && "animate-pulse"
      )}
      style={{ top: top + 1, height: Math.max(height - 2, 24) }}
    >
      {saving ? `Salvando… ${text}` : text}
    </div>
  );
}
