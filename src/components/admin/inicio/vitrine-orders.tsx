"use client";

// “Pedidos da vitrine” no Início (Nix atendente, etapa 4): o que chegou pelo link e espera resposta,
// com Confirmar e Recusar em cada um. Usa a mesma ação da Agenda (updateBookingStatus): o banco
// confere papel e horário, e a confirmação automática do WhatsApp sai como sempre.
import { useState, useTransition } from "react";
import Link from "next/link";
import { Check, Inbox, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { updateBookingStatus } from "@/app/admin/(painel)/agenda/actions";
import type { AgendaBooking } from "@/components/admin/agenda/booking-actions";
import { NixBadge } from "@/components/admin/nix-badge";
import { usePlanFlags } from "@/components/admin/plan-flags";
import { Button } from "@/components/ui/button";
import { PanelCard } from "@/components/ui/panel-card";
import { useConfirm } from "@/components/use-confirm";
import { brl, longDate, whatsappLink } from "@/lib/format";
import { declinedRequestMessage } from "@/lib/messages";
import { attendeeName, attendeeText, tutorLine } from "@/lib/pets";
import { formatPhone } from "@/lib/phone";

export function VitrineOrders({ orders, total, businessName }: { orders: AgendaBooking[]; total: number; businessName: string }) {
  const [ask, confirmDialog] = useConfirm();
  // respondidos somem na hora; a lista nova chega com a revalidação da action
  const [done, setDone] = useState<ReadonlySet<string>>(() => new Set());
  const mark = (id: string, on: boolean) =>
    setDone((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const list = orders.filter((b) => !done.has(b.id));
  const more = total - orders.length;
  if (list.length === 0 && more <= 0) return confirmDialog;

  return (
    <PanelCard
      title="Pedidos da vitrine"
      icon={Inbox}
      help="pedidos-vitrine"
      bodyClassName="p-0"
      data-testid="card-pedidos-vitrine"
      actions={
        <Button asChild variant="band" size="sm">
          <Link href="/admin/agenda?status=pending" data-testid="btn-ver-pedidos">
            {more > 0 ? `Ver todos (${total})` : "Ver na agenda"}
          </Link>
        </Button>
      }
    >
      <ul className="divide-y">
        {list.map((b) => (
          <OrderRow key={b.id} order={b} businessName={businessName} ask={ask} mark={mark} />
        ))}
      </ul>
      {confirmDialog}
    </PanelCard>
  );
}

function OrderRow({
  order: b,
  businessName,
  ask,
  mark,
}: {
  order: AgendaBooking;
  businessName: string;
  ask: ReturnType<typeof useConfirm>[0];
  mark: (id: string, on: boolean) => void;
}) {
  const { readOnly } = usePlanFlags();
  const [pending, start] = useTransition();
  const when = `${longDate(b.booking_date)}, ${b.start_time.slice(0, 5)}`;
  const tutor = tutorLine(b);

  const answer = (status: "confirmed" | "cancelled") =>
    start(async () => {
      const r = await updateBookingStatus(b.id, status);
      if (!r) return; // demonstração: o servidor redirecionou
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      mark(b.id, true);
      if (status === "confirmed") {
        toast.success("Pedido confirmado");
        return;
      }
      const wa = whatsappLink(b.customer_phone, declinedRequestMessage(b, businessName), b.customer_phone_country);
      toast.success("Pedido recusado", {
        description: "O horário voltou a ficar livre.",
        duration: 12_000,
        action: wa ? { label: "Avisar no WhatsApp", onClick: () => window.open(wa, "_blank", "noopener,noreferrer") } : undefined,
      });
    });

  async function decline() {
    const yes = await ask(
      `O pedido de ${attendeeText(b)} para ${when} sai da agenda e o horário volta a ficar livre. O cliente não é avisado sozinho: depois de recusar, aparece o botão para avisar no WhatsApp.`,
      { title: "Recusar o pedido?", confirmLabel: "Recusar pedido", destructive: true, testId: `recusar-pedido-${b.id}` }
    );
    if (yes) answer("cancelled");
  }

  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center md:px-5" data-testid={`pedido-vitrine-${b.id}`}>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <p className="min-w-0 truncate font-semibold">{attendeeName(b)}</p>
          <NixBadge show={b.via_nix} testId={`selo-nix-pedido-${b.id}`} />
        </div>
        <p className="text-sm font-medium text-primary first-letter:uppercase">{when}</p>
        <p className="break-words text-sm text-muted-foreground">
          {b.service_name} · {b.professional_name} · {brl(b.price)}
        </p>
        <p className="break-words text-xs text-muted-foreground">
          {tutor && `${tutor} · `}
          {formatPhone(b.customer_phone, b.customer_phone_country)}
        </p>
        {b.customer_notes && <p className="mt-1 line-clamp-3 break-words text-xs text-muted-foreground">“{b.customer_notes}”</p>}
      </div>
      <div className="flex shrink-0 gap-2">
        <Button variant="outline" className="h-11 flex-1 sm:flex-none" disabled={pending} onClick={decline} data-testid={`btn-recusar-pedido-${b.id}`}>
          <X className="mr-1.5 size-4" aria-hidden /> Recusar
        </Button>
        {!readOnly && (
          <Button className="h-11 flex-1 sm:flex-none" disabled={pending} onClick={() => answer("confirmed")} data-testid={`btn-confirmar-pedido-${b.id}`}>
            {pending ? <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden /> : <Check className="mr-1.5 size-4" aria-hidden />} Confirmar
          </Button>
        )}
      </div>
    </li>
  );
}
