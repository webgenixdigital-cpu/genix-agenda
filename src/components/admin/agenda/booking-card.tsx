// Cartão de um agendamento (lista do Dia e lista do dia no Mês) + aviso de bloqueio.
// Compacto: resumo em 2 linhas + ação principal; tocar abre detalhes e todas as ações.
// Sem "use client": serve na página (servidor) e no calendário (cliente).
import Link from "next/link";
import { CalendarOff, Car, Clock, Globe, Layers2, Package, PawPrint, Phone, Repeat, StickyNote, UserRound } from "lucide-react";
import { TRANSPORT_LABEL, attendeeName, petHref, tutorHref, tutorLine } from "@/lib/pets";
import { GroomingBadge } from "@/components/admin/agenda/grooming-badge";
import { PACKAGE_CARD, PACKAGE_CARD_BG, PACKAGE_CHIP, TRANSPORT_CHIP } from "@/components/admin/agenda/status-colors";
import { StatusBadge } from "@/components/admin/status-badge";
import { Ajuda } from "@/components/ajuda";
import { AutoConfirmBadge } from "@/components/admin/auto-confirm-badge";
import { NixBadge } from "@/components/admin/nix-badge";
import { PaymentPendingBadge, bookingBadgeRemaining } from "@/components/admin/payment-pending-badge";
import { BookingActions, type RescheduleProps } from "@/components/admin/agenda/booking-actions";
import { AgendaCardShell } from "@/components/admin/agenda/agenda-card-shell";
import { AgendaCardExpand } from "@/components/admin/agenda/agenda-card-expand";
import { VisitActions } from "@/components/admin/agenda/visit-actions";
import { brl, duration } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import type { AgendaBlock, AgendaItem } from "@/lib/agenda";
import { cn } from "@/lib/utils";

const SOURCE: Record<string, string> = { online: "Vitrine", whatsapp: "WhatsApp", manual: "Manual" };

export function BookingCard({
  booking: b,
  sessionLabel,
  businessName,
  slug,
  fullAccess,
  reschedule,
  today,
  inVisit = false,
}: {
  booking: AgendaItem;
  sessionLabel?: string;
  businessName: string;
  slug: string;
  fullAccess: boolean;
  reschedule: RescheduleProps;
  /** 99: hoje no fuso do espaço (sem ele, o card não mostra “Outro pet do tutor”) */
  today?: string;
  /** 99: card dentro do quadro da visita (as ações da visita ficam no quadro) */
  inVisit?: boolean;
}) {
  const active = b.status === "pending" || b.status === "confirmed";
  const transport = b.transport && b.transport !== "nenhum" ? b.transport : null;
  const durationWarn = !!b.pet_duration_wanted && active;

  const summary = (
    <div className="min-w-0 space-y-0.5">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="shrink-0 font-semibold tabular-nums" data-testid={`horario-${b.id}`}>
          {b.start_time.slice(0, 5)}
          <span className="text-xs font-normal text-muted-foreground">–{b.end_time.slice(0, 5)}</span>
        </span>
        {b.customer_id ? (
          // 84: pet → card dele na ficha do tutor; sem pet → ficha do cliente
          <Link
            href={b.pet_name && b.pet_id ? petHref(b.customer_id, b.pet_id) : tutorHref(b.customer_id)}
            className="tap-target min-w-0 truncate font-semibold hover:underline"
            data-testid={b.pet_name ? `link-pet-${b.id}` : `link-cliente-${b.id}`}
          >
            {b.pet_name && <PawPrint className="mr-1 inline h-4 w-4 text-primary" aria-hidden />}
            {attendeeName(b)}
          </Link>
        ) : (
          <span className="min-w-0 truncate font-semibold">{attendeeName(b)}</span>
        )}
        {/* selos que pedem atenção: pequenos, na mesma linha */}
        <NixBadge show={b.via_nix} testId={`selo-nix-${b.id}`} />
        {b.customer_package_id && (
          <span className={cn(PACKAGE_CHIP, "px-1.5 py-0.5 text-[11px]")} data-testid={`selo-pacote-${b.id}`}>
            <Package className="h-3 w-3" aria-hidden /> {sessionLabel ?? "Pacote"}
          </span>
        )}
        {transport && (
          <span className={cn(TRANSPORT_CHIP, "p-1")} title={`Leva e traz: ${TRANSPORT_LABEL[transport]}`} data-testid={`selo-leva-traz-${b.id}`}>
            <Car className="h-3 w-3" aria-label={`Leva e traz: ${TRANSPORT_LABEL[transport]}`} />
          </span>
        )}
        {b.grooming && <GroomingBadge grooming={b.grooming} small testId={`selo-tosa-${b.id}`} />}
        {b.overlay && (
          <span
            className="inline-flex items-center rounded-full border border-dashed border-primary/60 bg-secondary p-1 text-primary"
            title="Encaixe sobreposto: por cima de outro atendimento"
            data-testid={`selo-encaixe-${b.id}`}
          >
            <Layers2 className="h-3 w-3" aria-label="Encaixe sobreposto" />
          </span>
        )}
        {b.series_id && (
          <span className="inline-flex items-center rounded-full bg-secondary p-1 text-primary" title="Recorrente" data-testid={`selo-recorrente-${b.id}`}>
            <Repeat className="h-3 w-3" aria-label="Recorrente" />
          </span>
        )}
        {durationWarn && (
          <span
            className="inline-flex items-center rounded-full bg-amber-100 p-1 text-amber-900"
            title="O tempo do porte não coube neste horário"
            data-testid={`selo-tempo-pet-${b.id}`}
          >
            <Clock className="h-3 w-3" aria-label="O tempo do porte não coube neste horário" />
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
        <StatusBadge status={b.status} startedTime={b.started_time} />
        {b.status === "completed" && b.payment_status === "pending" && (
          <PaymentPendingBadge
            testId={`selo-pagamento-pendente-${b.id}`}
            remaining={bookingBadgeRemaining(b)}
            partial={Number(b.amount_paid ?? 0) > 0}
          />
        )}
        <span className="min-w-0 truncate text-muted-foreground">
          {b.service_name} · {b.professional_name}
          {!b.customer_package_id && ` · ${brl(b.price)}`}
        </span>
      </div>
    </div>
  );

  const details = (
    <>
      <div className="space-y-1 text-sm">
        {tutorLine(b) &&
          (b.customer_id ? (
            <Link
              href={tutorHref(b.customer_id)}
              className="tap-target inline-flex items-center gap-1 text-muted-foreground hover:text-primary hover:underline"
              data-testid={`link-tutor-${b.id}`}
            >
              <UserRound className="h-3.5 w-3.5" aria-hidden /> {tutorLine(b)}
            </Link>
          ) : (
            <p className="text-muted-foreground" data-testid={`tutor-${b.id}`}>{tutorLine(b)}</p>
          ))}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Phone className="h-3.5 w-3.5" aria-hidden /> {formatPhone(b.customer_phone, b.customer_phone_country)}
          </span>
          <span className="inline-flex items-center gap-1 text-xs">
            <Globe className="h-3 w-3" aria-hidden /> {SOURCE[b.source] ?? b.source}
          </span>
          {b.series_id && (
            <span className="inline-flex items-center gap-1 text-xs text-primary">
              <Repeat className="h-3 w-3" aria-hidden /> Recorrente
            </span>
          )}
          {b.overlay && (
            <span className="inline-flex items-center gap-1 text-xs text-primary">
              <Layers2 className="h-3 w-3" aria-hidden /> Encaixe sobreposto
            </span>
          )}
          <AutoConfirmBadge status={b.status} reason={b.auto_confirm_reason} testId={`selo-auto-confirmado-${b.id}`} />
          {b.status === "confirmed" && b.started_time && <Ajuda id="em-atendimento" className="-mx-2" />}
        </div>
        {transport && (
          <Link
            href={`/admin/leva-e-traz?data=${b.booking_date}`}
            className={cn(TRANSPORT_CHIP, "tap-target px-2 py-0.5 text-xs hover:underline")}
            data-testid={`link-leva-traz-${b.id}`}
          >
            <Car className="h-3.5 w-3.5" aria-hidden /> {TRANSPORT_LABEL[transport]}
          </Link>
        )}
      </div>
      {/* 88: o tempo do porte não coube (bateu em outro atendimento ou bloqueio) */}
      {durationWarn && (
        <p className="flex items-start gap-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-sm text-amber-900" data-testid={`aviso-tempo-pet-${b.id}`}>
          <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>
            O tempo do porte ({duration(b.pet_duration_wanted!)}) não coube neste horário; ficou o tempo normal. Remarque para um
            horário livre que ele entra sozinho.
          </span>
          <Ajuda id="tempo-pet-nao-coube" className="-my-2 -mr-2 ml-auto" />
        </p>
      )}
      {b.customer_notes && (
        <p className="flex items-start gap-1 rounded-lg bg-secondary px-2.5 py-1.5 text-sm">
          <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden /> {b.customer_notes}
        </p>
      )}
      {/* 99: tutor trouxe mais um pet: entra logo depois deste, mesmo profissional */}
      {active && !inVisit && today && b.pet_id && b.customer_id && b.booking_date >= today && (
        <VisitActions
          key={`${b.id}-mais-pet`}
          mode="single"
          bookingId={b.id}
          customerId={b.customer_id}
          date={b.booking_date}
          today={today}
          petNames={[attendeeName(b)]}
        />
      )}
      <div className="border-t pt-2">
        <BookingActions key={b.id} booking={b} businessName={businessName} slug={slug} fullAccess={fullAccess} reschedule={reschedule} />
      </div>
    </>
  );

  return (
    // key pelo id: no servidor (lista do Dia) a key do BookingCard não chega ao navegador
    <AgendaCardShell
      key={b.id}
      bookingId={b.id}
      className={cn(
        "rounded-2xl border bg-card px-3 py-2 md:px-4",
        // 84: sessão de pacote: faixa e fundo verde-água
        b.customer_package_id && PACKAGE_CARD,
        b.customer_package_id && !(b.status === "confirmed" && b.service_started_at) && PACKAGE_CARD_BG,
        b.status === "cancelled" && "opacity-60",
        b.status === "pending" && "border-amber-300",
        // 83: em atendimento: card violeta, fácil de achar na lista do dia
        b.status === "confirmed" && b.service_started_at && "border-2 border-violet-400 bg-violet-50",
        b.overlay && "border-2 border-dashed border-primary/50"
      )}
    >
      {/* key pelo id: o estado (aberto/fechado) não pode ficar preso à posição na lista */}
      <AgendaCardExpand
        key={b.id}
        bookingId={b.id}
        summary={summary}
        action={
          <BookingActions
            key={`${b.id}-principal`}
            booking={b}
            businessName={businessName}
            slug={slug}
            fullAccess={fullAccess}
            reschedule={reschedule}
            mode="primary"
          />
        }
        details={details}
      />
    </AgendaCardShell>
  );
}

/** Aviso vermelho com os bloqueios do dia */
export function BlockNotice({ blocks, professionals }: { blocks: AgendaBlock[]; professionals: { id: string; name: string }[] }) {
  if (blocks.length === 0) return null;
  return (
    <div className="space-y-1 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900" data-testid="aviso-bloqueio">
      {blocks.map((k, i) => (
        <p key={i} className="flex items-start gap-2">
          <CalendarOff className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong>{k.reason ?? "Bloqueio"}</strong>
            {" para "}
            {k.professional_id ? professionals.find((p) => p.id === k.professional_id)?.name ?? "um profissional" : "toda a equipe"}
            {k.time_start ? `, das ${k.time_start.slice(0, 5)} às ${k.time_end?.slice(0, 5)}` : ", o dia inteiro"}
          </span>
        </p>
      ))}
    </div>
  );
}

/** 99: lista do Dia — pets da mesma visita (2+ na lista) juntos, na posição do primeiro */
export function visitGroups(items: AgendaItem[]): AgendaItem[][] {
  const count = new Map<string, number>();
  for (const b of items) if (b.visit_id) count.set(b.visit_id, (count.get(b.visit_id) ?? 0) + 1);
  const out: AgendaItem[][] = [];
  const byVisit = new Map<string, AgendaItem[]>();
  for (const b of items) {
    const v = b.visit_id && (count.get(b.visit_id) ?? 0) > 1 ? b.visit_id : null;
    if (!v) {
      out.push([b]);
      continue;
    }
    const g = byVisit.get(v);
    if (g) g.push(b);
    else {
      const ng = [b];
      byVisit.set(v, ng);
      out.push(ng);
    }
  }
  return out;
}

/** 99: quadro da visita (vários pets do mesmo tutor): resumo + ações da visita inteira + os cards */
export function VisitGroup({
  items,
  today,
  canComplete,
  children,
}: {
  items: AgendaItem[];
  today: string;
  canComplete: boolean;
  children: React.ReactNode;
}) {
  const lead = items[0];
  const active = items.filter((b) => b.status === "pending" || b.status === "confirmed");
  const start = items.reduce((m, b) => (b.start_time < m ? b.start_time : m), lead.start_time);
  const end = items.reduce((m, b) => (b.end_time > m ? b.end_time : m), lead.end_time);
  const names = items.map((b) => attendeeName(b));
  return (
    <li className="rounded-2xl border-2 border-primary/25 bg-secondary/40 p-2" data-testid={`visita-${lead.visit_id}`}>
      <div className="space-y-2 px-1 pb-2">
        <p className="flex flex-wrap items-center gap-x-2 text-sm">
          <PawPrint className="h-4 w-4 text-primary" aria-hidden />
          <span className="font-semibold">{names.join(" + ")}</span>
          <span className="tabular-nums text-muted-foreground">
            {start.slice(0, 5)}–{end.slice(0, 5)}
          </span>
          {lead.customer_id ? (
            <Link href={tutorHref(lead.customer_id)} className="tap-target text-muted-foreground hover:underline" data-testid={`link-tutor-visita-${lead.id}`}>
              Tutor: {lead.customer_name}
            </Link>
          ) : (
            <span className="text-muted-foreground">Tutor: {lead.customer_name}</span>
          )}
        </p>
        {active.length > 0 && (
          <VisitActions
            key={`visita-${lead.visit_id}`}
            mode="visit"
            bookingId={active[0].id}
            customerId={lead.customer_id}
            date={lead.booking_date}
            today={today}
            petNames={active.map((b) => attendeeName(b))}
            canComplete={canComplete}
          />
        )}
      </div>
      <ul className="space-y-2">{children}</ul>
    </li>
  );
}
