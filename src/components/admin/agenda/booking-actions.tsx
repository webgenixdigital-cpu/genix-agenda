"use client";

// Botões das ações de um agendamento (cartão da lista e detalhe da semana).
// Os DIÁLOGOS não moram aqui: ficam no BookingDialogsProvider (layout da Agenda), com uma
// cópia do agendamento, para não trocarem de agendamento nem fecharem sozinhos quando a
// lista é redesenhada depois de salvar (ver booking-dialogs.tsx).
import { useEffect, useState, useTransition } from "react";
import { CalendarCheck, CalendarClock, Check, CheckCheck, Loader2, MessageCircle, Pencil, Play, Repeat, Star, Undo2, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { completePackageSession, setBookingInService, updateBookingStatus } from "@/app/admin/(painel)/agenda/actions";
import { ActionRow, ActionTile } from "@/components/admin/agenda/action-tile";
import { whatsappLink } from "@/lib/format";
import { customerMessage } from "@/lib/messages";
import type { ProOption } from "@/components/admin/agenda/reschedule-dialog";
import { ReopenBookingButton } from "@/components/admin/agenda/reopen-booking-button";
import { useBookingDialogs, type BookingDialogKind } from "@/components/admin/agenda/booking-dialogs";
import { usePlanFlags } from "@/components/admin/plan-flags";
import { useNicheFlags } from "@/components/admin/niche-flags";
import { BookingTransportButton } from "@/components/admin/leva-e-traz/booking-transport-button";
import { attendeeText } from "@/lib/pets";
import type { BookingStatus } from "@/lib/types";
import { vitrineUrl } from "@/lib/vitrine-url";

export type AgendaBooking = {
  id: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  customer_name: string;
  customer_phone: string;
  /** código do país (45); ausente = Brasil */
  customer_phone_country?: string | null;
  customer_notes: string | null;
  service_name: string;
  professional_name: string;
  price: number;
  status: BookingStatus;
  source: string;
  /** sessão de pacote: já foi paga na venda do pacote */
  customer_package_id?: string | null;
  /** faz parte de uma série recorrente */
  series_id?: string | null;
  /** motivo da confirmação automática (vitrine) */
  auto_confirm_reason?: string | null;
  professional_id: string;
  service_id: string | null;
  /** quantos serviços (original + adicionais); mais de 1 mostra o total nas mensagens */
  items_count?: number;
  /** 49: 'pending' = concluído com "Escolher depois"; 'paid' = pago depois */
  payment_status?: "pending" | "paid" | null;
  /** 68: soma das partes já pagas (pendente com parte paga = "Falta R$ X") */
  amount_paid?: number | null;
  /** 50: encaixe sobreposto (por cima de outro atendimento do mesmo profissional) */
  overlay?: boolean;
  /** 64: banho e tosa — nome do pet atendido (o tutor segue em customer_name) */
  pet_name?: string | null;
  /** 64: pet atendido (link para o card dele na ficha do tutor) */
  pet_id?: string | null;
  /** 84: tosa do atendimento (a mais forte dos serviços dele); null = sem tosa */
  grooming?: "higienica" | "completa" | null;
  /** 4a: leva e traz (só banho e tosa traz o campo) */
  transport?: "nenhum" | "busca" | "entrega" | "busca_entrega";
  /** 83: início do atendimento (“Em atendimento”); o status continua confirmed */
  service_started_at?: string | null;
  /** 83: hora do início (HH:MM) no fuso do espaço, montada no servidor */
  started_time?: string | null;
  /** 88: tempo do porte do pet (min) que não coube na agenda; null = tudo certo */
  pet_duration_wanted?: number | null;
};

/** Dados para o botão "Remarcar" (opcional: sem ele, o botão não aparece) */
export type RescheduleProps = {
  professionals: ProOption[];
  /** matriz e recepção: trocam o profissional e podem encaixar */
  canChooseProfessional: boolean;
  /** 67: encaixe no Remarcar nos planos Profissional e Equipe (Grátis e Básico: cadeado) */
  canFit?: boolean;
  /** "Reabrir atendimento" nos concluídos (matriz e recepção) */
  canReopen?: boolean;
  /** 50: "Encaixe sobreposto" no Novo agendamento e no Remarcar (matriz e recepção em qualquer agenda; profissional na própria) */
  canOverlay?: boolean;
  today: string;
};

export function BookingActions({
  booking: b,
  businessName,
  slug,
  fullAccess = true,
  reschedule,
  onCancelling,
  mode = "full",
}: {
  booking: AgendaBooking;
  businessName: string;
  slug: string;
  /** plano pago (Profissional ou Equipe): pergunta a forma de pagamento e lança no caixa */
  fullAccess?: boolean;
  reschedule?: RescheduleProps;
  /** cancelamento confirmado (true) ou desfeito por erro (false): quem lista esconde na hora */
  onCancelling?: (hidden: boolean) => void;
  /** "primary": só a ação principal do status, num botão pequeno (card fechado da lista do Dia) */
  mode?: "full" | "primary";
}) {
  const { openBooking } = useBookingDialogs();
  // 59: Grátis vencido = só consulta (cancelar continua); pedido de avaliação só no Profissional+
  const { readOnly, reviewRequest } = usePlanFlags();
  const { petMode } = useNicheFlags();
  const [pending, start] = useTransition();
  const [origin, setOrigin] = useState("");

  useEffect(() => setOrigin(window.location.origin), []);

  const reviewUrl = origin && reviewRequest ? `${vitrineUrl(slug, origin)}/avaliar/${b.id}` : undefined;
  const wa = whatsappLink(b.customer_phone, customerMessage(b, businessName, reviewUrl), b.customer_phone_country);
  const open = (kind: BookingDialogKind) => openBooking(kind, b, { businessName, slug, fullAccess, reschedule, onCancelling });

  const active = b.status === "pending" || b.status === "confirmed";
  const editable = active && !readOnly;
  const askReview = b.status === "completed" && reviewRequest;
  // 83: “Em atendimento” = confirmado com início marcado; Iniciar só de hoje para trás (o banco confere)
  const inService = b.status === "confirmed" && !!b.service_started_at;
  const canStart = b.status === "confirmed" && !inService && !readOnly && !!reschedule && b.booking_date <= reschedule.today;
  const toggleStart = (started: boolean) =>
    start(async () => {
      const r = await setBookingInService(b.id, started);
      if (!r) return; // demonstração: o servidor redirecionou
      if (r.ok) toast.success(started ? "Atendimento iniciado" : "Início desfeito");
      else toast.error(r.error);
    });
  const startIcon = pending ? <Loader2 className="animate-spin" /> : <Play />;
  // 86: “Dar baixa” na sessão de pacote (banho já feito / ajuste da contagem), com confirmação
  const [confirmBaixa, setConfirmBaixa] = useState(false);
  const canBaixa = editable && !!b.customer_package_id;
  const doBaixa = () =>
    start(async () => {
      const r = await completePackageSession(b.id);
      if (!r) return; // demonstração: o servidor redirecionou
      setConfirmBaixa(false);
      if (r.ok) toast.success("Baixa feita · sessão do pacote concluída");
      else toast.error(r.error);
    });
  const showTransport = petMode && editable && !!reschedule?.canChooseProfessional;
  const canUndoStart = inService && !readOnly;
  const canCancelSeries = !!b.series_id && active;

  if (mode === "primary") {
    const cls =
      "inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold disabled:opacity-50 [&_svg]:h-4 [&_svg]:w-4";
    if (b.status === "pending" && !readOnly)
      return (
        <button
          type="button"
          className={`${cls} bg-primary text-primary-foreground hover:bg-primary/90`}
          disabled={pending}
          aria-label="Confirmar"
          onClick={() =>
            start(async () => {
              const r = await updateBookingStatus(b.id, "confirmed");
              if (!r) return; // demonstração: o servidor redirecionou
              if (r.ok) toast.success("Agendamento confirmado");
              else toast.error(r.error);
            })
          }
          data-testid={`btn-confirmar-compacto-${b.id}`}
        >
          {pending ? <Loader2 className="animate-spin" /> : <Check />}
          <span className="hidden sm:inline">Confirmar</span>
        </button>
      );
    if (b.status === "confirmed" && !readOnly)
      return (
        <button
          type="button"
          className={`${cls} bg-primary text-primary-foreground hover:bg-primary/90`}
          disabled={pending}
          aria-label="Concluir"
          onClick={() => open("complete")}
          data-testid={`btn-concluir-compacto-${b.id}`}
        >
          <CheckCheck />
          <span className="hidden sm:inline">Concluir</span>
        </button>
      );
    if (b.status === "completed" && b.payment_status === "pending")
      return (
        <button
          type="button"
          className={`${cls} bg-primary text-primary-foreground hover:bg-primary/90`}
          aria-label="Registrar pagamento"
          onClick={() => open("payment")}
          data-testid={`btn-pagamento-compacto-${b.id}`}
        >
          <Wallet />
          <span className="hidden sm:inline">Pagamento</span>
        </button>
      );
    return null;
  }

  return (
    <div className="space-y-2">
      {/* 83: no celular, Iniciar ganha linha própria (6 botões não cabem em 360 px) */}
      {canStart && (
        <button
          type="button"
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-violet-600 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50 sm:hidden [&_svg]:h-4 [&_svg]:w-4"
          disabled={pending}
          onClick={() => toggleStart(true)}
          data-testid={`btn-iniciar-celular-${b.id}`}
        >
          {startIcon} Iniciar atendimento
        </button>
      )}

      <ActionRow data-testid={`acoes-${b.id}`}>
        {canStart && (
          <ActionTile
            variant="start"
            className="hidden sm:flex"
            icon={startIcon}
            label="Iniciar"
            disabled={pending}
            onClick={() => toggleStart(true)}
            data-testid={`btn-iniciar-${b.id}`}
          />
        )}

        {b.status === "pending" && !readOnly && (
          <ActionTile
            variant="primary"
            icon={pending ? <Loader2 className="animate-spin" /> : <Check />}
            label="Confirmar"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await updateBookingStatus(b.id, "confirmed");
                if (!r) return; // demonstração: o servidor redirecionou
                if (r.ok) toast.success("Agendamento confirmado");
                else toast.error(r.error);
              })
            }
            data-testid={`btn-confirmar-${b.id}`}
          />
        )}

        {b.status === "confirmed" && !readOnly && (
          <ActionTile
            variant={canStart ? "default" : "primary"}
            icon={<CheckCheck />}
            label="Concluir"
            disabled={pending}
            onClick={() => open("complete")}
            data-testid={`btn-concluir-${b.id}`}
          />
        )}

        {editable && (
          <ActionTile icon={<Pencil />} label="Editar" disabled={pending} onClick={() => open("edit")} data-testid={`btn-editar-${b.id}`} />
        )}

        {reschedule && editable && (
          <ActionTile
            icon={<CalendarClock />}
            label="Remarcar"
            disabled={pending}
            onClick={() => open("reschedule")}
            data-testid={`btn-remarcar-${b.id}`}
          />
        )}

        {wa && (
          <ActionTile
            asChild
            variant="whatsapp"
            // pendente/confirmado: 5 botões; no celular o WhatsApp fica só no ícone (cabe em 360 px)
            iconOnlyOnMobile={active}
            icon={askReview ? <Star /> : <MessageCircle />}
            label={askReview ? "Avaliação" : "WhatsApp"}
          >
            <a href={wa} target="_blank" rel="noopener noreferrer" data-testid={`btn-whatsapp-cliente-${b.id}`} />
          </ActionTile>
        )}

        {b.status === "completed" && b.payment_status === "pending" && (
          <ActionTile
            variant="primary"
            icon={<Wallet />}
            label="Pagamento"
            onClick={() => open("payment")}
            data-testid={`btn-registrar-pagamento-${b.id}`}
          />
        )}

        {b.status === "completed" && reschedule?.canReopen && !readOnly && (
          <ReopenBookingButton
            variant="tile"
            bookingId={b.id}
            customerName={b.customer_name}
            packageSession={!!b.customer_package_id}
            onOpen={() => open("reopen")}
          />
        )}

        {active && (
          <ActionTile
            variant="danger"
            icon={<X />}
            label="Cancelar"
            disabled={pending}
            onClick={() => open("cancel")}
            data-testid={`btn-cancelar-${b.id}`}
          />
        )}
      </ActionRow>

      {/* segunda fileira: leva e traz, baixa do pacote, desfazer início e cancelar a série */}
      {(showTransport || canBaixa || canUndoStart || canCancelSeries) && (
        <ActionRow data-testid={`acoes-extra-${b.id}`}>
          {/* 4b: leva e traz do pet (banho e tosa; matriz e recepção) */}
          {showTransport && <BookingTransportButton variant="tile" bookingId={b.id} current={b.transport} who={attendeeText(b)} />}
          {/* 86: baixa direto no card da sessão de pacote */}
          {canBaixa && (
            <ActionTile
              className="text-teal-800"
              icon={<CalendarCheck />}
              label="Dar baixa"
              title="Dar baixa no pacote"
              aria-pressed={confirmBaixa}
              disabled={pending}
              onClick={() => setConfirmBaixa((v) => !v)}
              data-testid={`btn-baixa-pacote-${b.id}`}
            />
          )}
          {/* 83: desfazer um início marcado por engano */}
          {canUndoStart && (
            <ActionTile
              className="text-violet-800"
              icon={<Undo2 />}
              label="Desfazer início"
              disabled={pending}
              onClick={() => toggleStart(false)}
              data-testid={`btn-desfazer-inicio-${b.id}`}
            />
          )}
          {canCancelSeries && (
            <ActionTile
              variant="danger"
              icon={<Repeat />}
              label="Cancelar série"
              title="Cancelar as próximas desta série"
              disabled={pending}
              onClick={() => open("cancel-series")}
              data-testid={`btn-cancelar-serie-${b.id}`}
            />
          )}
        </ActionRow>
      )}
      {canBaixa && confirmBaixa && (
        <div className="space-y-2 rounded-lg bg-teal-50 p-2 text-sm text-teal-900" data-testid={`confirmar-baixa-pacote-${b.id}`}>
          <p>Marcar esta sessão como feita? Ela conta como usada no pacote e não lança nada no caixa.</p>
          <div className="flex gap-2">
            <button
              type="button"
              className="min-h-11 flex-1 rounded-lg hover:bg-teal-100"
              disabled={pending}
              onClick={() => setConfirmBaixa(false)}
              data-testid={`btn-voltar-baixa-pacote-${b.id}`}
            >
              Voltar
            </button>
            <button
              type="button"
              className="flex min-h-11 flex-1 items-center justify-center rounded-lg bg-teal-700 font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              disabled={pending}
              onClick={doBaixa}
              data-testid={`btn-confirmar-baixa-pacote-${b.id}`}
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Dar baixa"}
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
