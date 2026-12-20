"use client";

// Início (etapa 5): “Agora” (o próximo atendimento com o botão da vez) e a Agenda de hoje com a
// ação principal em cada linha. Usa os mesmos botões e diálogos da Agenda (BookingActions
// mode="primary" + BookingDialogsProvider), então Confirmar, Concluir e Pagamento funcionam igual.
import { useTransition } from "react";
import Link from "next/link";
import { CalendarDays, Clock, Loader2, Play } from "lucide-react";
import { toast } from "sonner";
import { setBookingInService } from "@/app/admin/(painel)/agenda/actions";
import { BookingActions, type AgendaBooking, type RescheduleProps } from "@/components/admin/agenda/booking-actions";
import { BookingDialogsProvider, useBookingDialogs } from "@/components/admin/agenda/booking-dialogs";
import { StatusBadge } from "@/components/admin/status-badge";
import { usePlanFlags } from "@/components/admin/plan-flags";
import { Button } from "@/components/ui/button";
import { PanelCard } from "@/components/ui/panel-card";
import { attendeeName, tutorLine } from "@/lib/pets";
import { brl } from "@/lib/format";

type Common = {
  businessName: string;
  slug: string;
  fullAccess: boolean;
  reschedule: RescheduleProps;
};

/** O atendimento “da vez”: em atendimento > o próximo que ainda não terminou */
function pickNow(list: AgendaBooking[], nowTime: string) {
  const open = list.filter((b) => b.status === "pending" || b.status === "confirmed");
  return (
    open.find((b) => b.status === "confirmed" && b.service_started_at) ??
    open.find((b) => b.end_time.slice(0, 5) > nowTime) ??
    null
  );
}

export function TodayAgenda({ bookings, nowTime, ...common }: Common & { bookings: AgendaBooking[]; nowTime: string }) {
  const now = pickNow(bookings, nowTime);
  return (
    <BookingDialogsProvider>
      <div className="space-y-6">
        {now && <NowCard key={now.id} booking={now} {...common} />}
        <TodayList bookings={bookings} {...common} />
      </div>
    </BookingDialogsProvider>
  );
}

function NowCard({ booking: b, ...common }: Common & { booking: AgendaBooking }) {
  const { readOnly } = usePlanFlags();
  const [pending, start] = useTransition();
  const inService = b.status === "confirmed" && !!b.service_started_at;
  // Iniciar: confirmado e ainda não começou (o banco confere de novo)
  const canStart = b.status === "confirmed" && !inService && !readOnly;
  const tutor = tutorLine(b);

  return (
    <section
      aria-label="Agora"
      className="rounded-2xl border border-primary/30 bg-[#FFFDF9] p-4 md:p-5"
      data-testid="card-agora"
    >
      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
        <Clock className="size-3.5" aria-hidden /> {inService ? "Em atendimento" : "Próximo atendimento"}
      </p>
      <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <div className="w-14 shrink-0 text-center">
            <p className="font-heading text-2xl leading-none">{b.start_time.slice(0, 5)}</p>
            <p className="mt-1 text-xs text-muted-foreground">até {b.end_time.slice(0, 5)}</p>
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-semibold">{attendeeName(b)}</p>
            {tutor && <p className="truncate text-xs text-muted-foreground">{tutor}</p>}
            <p className="truncate text-sm text-muted-foreground">
              {b.service_name} · {b.professional_name}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center justify-end gap-2">
          <StatusBadge status={b.status} startedTime={b.started_time} />
          {canStart ? (
            <button
              type="button"
              className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-violet-600 px-4 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await setBookingInService(b.id, true);
                  if (!r) return; // demonstração: o servidor redirecionou
                  if (r.ok) toast.success("Atendimento iniciado");
                  else toast.error(r.error);
                })
              }
              data-testid={`btn-agora-iniciar-${b.id}`}
            >
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Iniciar
            </button>
          ) : (
            <BookingActions booking={b} mode="primary" {...common} />
          )}
        </div>
      </div>
    </section>
  );
}

function TodayList({ bookings, ...common }: Common & { bookings: AgendaBooking[] }) {
  const { hiddenIds } = useBookingDialogs();
  const list = bookings.filter((b) => !hiddenIds.has(b.id));
  return (
    <PanelCard
      title="Agenda de hoje"
      icon={CalendarDays}
      bodyClassName="p-0"
      data-testid="card-agenda-hoje"
      actions={
        <Button asChild variant="band" size="sm">
          <Link href="/admin/agenda" data-testid="btn-abrir-agenda">
            Abrir agenda
          </Link>
        </Button>
      }
    >
      {list.length === 0 ? (
        <p className="p-8 text-center text-muted-foreground">Nenhum atendimento hoje. Compartilhe o link da vitrine para receber agendamentos.</p>
      ) : (
        <ul className="divide-y">
          {list.map((b) => {
            const tutor = tutorLine(b);
            return (
              <li key={b.id} className="flex items-center gap-3 px-4 py-3 md:gap-4 md:px-5" data-testid={`agenda-hoje-${b.id}`}>
                <div className="w-12 shrink-0 text-center">
                  <p className="font-semibold">{b.start_time.slice(0, 5)}</p>
                  <p className="text-xs text-muted-foreground">{b.end_time.slice(0, 5)}</p>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{attendeeName(b)}</p>
                  {tutor && <p className="truncate text-xs text-muted-foreground">{tutor}</p>}
                  <p className="truncate text-sm text-muted-foreground">
                    {b.service_name} · {b.professional_name} · {brl(Number(b.price))}
                  </p>
                  <StatusBadge status={b.status} startedTime={b.started_time} className="mt-1 sm:hidden" />
                </div>
                <StatusBadge status={b.status} startedTime={b.started_time} className="hidden sm:inline-flex" />
                <BookingActions key={b.id} booking={b} mode="primary" {...common} />
              </li>
            );
          })}
        </ul>
      )}
    </PanelCard>
  );
}
