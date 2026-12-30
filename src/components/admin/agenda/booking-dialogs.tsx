"use client";

// Diálogos das ações de um agendamento (Concluir, Editar, Remarcar, Cancelar, Reabrir).
//
// Por que ficam aqui, e não dentro do cartão: a lista do Dia é desenhada no servidor e,
// depois de salvar, é redesenhada. Quando um cartão sai da lista (remarcou para outro dia,
// cancelou, mudou de status com filtro) os cartões de baixo sobem, e o estado de um diálogo
// guardado no cartão ficava preso à POSIÇÃO: o diálogo aberto passava a mostrar (e a agir
// sobre) o agendamento que subiu para aquele lugar, ou fechava sozinho.
//
// Aqui o diálogo guarda uma CÓPIA do agendamento tirada no momento em que abre e mora fora
// das listas (layout da Agenda): a lista pode mudar à vontade que ele continua no mesmo
// agendamento e só fecha quando o usuário fecha.
import { createContext, useCallback, useContext, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { BadgePercent, Car, CheckCheck, Loader2, PawPrint, Plus, RefreshCw } from "lucide-react";
import { TRANSPORT_LABEL, attendeeText } from "@/lib/pets";
import { useNicheFlags } from "@/components/admin/niche-flags";
import { openItemsTotal, type TutorInvoice } from "@/components/admin/clientes/tutor-receive-dialog";
import { toast } from "sonner";
import {
  cancelSeriesFuture,
  completeBooking,
  getBookingPackageDue,
  getBookingTransportCharge,
  getTutorBill,
  updateBookingStatus,
  type PackageDue,
  type TutorBill,
  type TransportCharge,
  type PaymentPart,
} from "@/app/admin/(painel)/agenda/actions";
import { Ajuda } from "@/components/ajuda";
import { useConfirm } from "@/components/use-confirm";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { brl } from "@/lib/format";
import { EditBookingDialog, bookingTotals, itemGroups, useBookingEditInfo } from "@/components/admin/agenda/edit-booking-dialog";
import { DiscountEditor } from "@/components/admin/agenda/discount-editor";
import { TransportDiscountEditor } from "@/components/admin/agenda/transport-discount-editor";
import { ReopenDialog } from "@/components/admin/agenda/reopen-booking-button";
import { PAYMENT_METHODS, PaymentSplit, newRow, splitParts, splitSummary, type SplitRow } from "@/components/admin/payment-split";
import type { PaymentMethod } from "@/app/admin/(painel)/agenda/actions";
import { todayISO } from "@/lib/dates";
import type { AgendaBooking, RescheduleProps } from "@/components/admin/agenda/booking-actions";

// Remarcar (calendário) e Registrar pagamento só baixam na 1ª vez que abrem (etapa 6: Início e Agenda mais leves)
const RescheduleDialog = dynamic(() => import("@/components/admin/agenda/reschedule-dialog").then((m) => m.RescheduleDialog), { ssr: false });
const TutorReceiveDialog = dynamic(() => import("@/components/admin/clientes/tutor-receive-dialog").then((m) => m.TutorReceiveDialog), { ssr: false });
const RegisterPaymentDialog = dynamic(() => import("@/components/admin/register-payment-dialog").then((m) => m.RegisterPaymentDialog), { ssr: false });

export type BookingDialogKind = "complete" | "edit" | "reschedule" | "cancel" | "cancel-series" | "reopen" | "payment";

/** O que o diálogo precisa além do agendamento (copiado na abertura) */
export type BookingDialogContext = {
  businessName: string;
  slug: string;
  fullAccess: boolean;
  reschedule?: RescheduleProps;
  /** cancelamento confirmado (true) ou desfeito por erro (false): quem lista esconde na hora */
  onCancelling?: (hidden: boolean) => void;
};

type Active = { kind: BookingDialogKind; booking: AgendaBooking; ctx: BookingDialogContext };

type Api = {
  openBooking: (kind: BookingDialogKind, booking: AgendaBooking, ctx: BookingDialogContext) => void;
  /** agendamentos escondidos na hora do cancelamento (até a lista nova chegar) */
  hiddenIds: ReadonlySet<string>;
};

const BookingDialogsCtx = createContext<Api | null>(null);

export function useBookingDialogs(): Api {
  const api = useContext(BookingDialogsCtx);
  if (!api) throw new Error("useBookingDialogs precisa do BookingDialogsProvider (layout da Agenda)");
  return api;
}

/** depois que um diálogo fecha, o mesmo toque não pode abrir outro (toque fantasma no cartão de baixo) */
const GHOST_MS = 400;

const METHOD_LABEL = Object.fromEntries(PAYMENT_METHODS.map((m) => [m.value, m.label])) as Record<PaymentMethod, string>;

export function BookingDialogsProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [active, setActive] = useState<Active | null>(null);
  // `active` continua guardado depois de fechar (animação de saída sem o conteúdo sumir)
  const [open, setOpen] = useState(false);
  const closedAt = useRef(0);
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(() => new Set());
  const setHidden = useCallback((id: string, hidden: boolean) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (hidden) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const openBooking = useCallback<Api["openBooking"]>((kind, booking, ctx) => {
    if (Date.now() - closedAt.current < GHOST_MS) return;
    setActive({ kind, booking: { ...booking }, ctx });
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    closedAt.current = Date.now();
    setOpen(false);
  }, []);

  const is = (k: BookingDialogKind) => open && active?.kind === k;
  const onOpenChange = (o: boolean) => {
    if (!o) close();
  };

  return (
    <BookingDialogsCtx.Provider value={{ openBooking, hiddenIds }}>
      {children}

      {active && (
        <>
          <CompleteDialog key={`c-${active.booking.id}`} active={active} open={is("complete")} onClose={close} />

          <EditBookingDialog
            open={is("edit")}
            onOpenChange={onOpenChange}
            bookingId={active.booking.id}
            customerName={active.booking.customer_name}
          />

          {active.ctx.reschedule && (
            <RescheduleDialog
              key={`r-${active.booking.id}`}
              open={is("reschedule")}
              onOpenChange={onOpenChange}
              booking={active.booking}
              businessName={active.ctx.businessName}
              professionals={active.ctx.reschedule.professionals}
              canChooseProfessional={active.ctx.reschedule.canChooseProfessional}
              canFit={active.ctx.reschedule.canFit ?? true}
              canOverlay={active.ctx.reschedule.canOverlay}
              today={active.ctx.reschedule.today}
            />
          )}

          <CancelDialog
            active={active}
            open={is("cancel") || is("cancel-series")}
            onClose={close}
            onHide={setHidden}
            onDone={() => router.refresh()}
          />

          <ReopenDialog
            open={is("reopen")}
            onOpenChange={onOpenChange}
            bookingId={active.booking.id}
            customerName={active.booking.customer_name}
            packageSession={!!active.booking.customer_package_id}
          />

          {/* 49: atendimento concluído com "Escolher depois" */}
          <RegisterPaymentDialog
            open={is("payment")}
            onOpenChange={onOpenChange}
            today={active.ctx.reschedule?.today ?? todayISO()}
            target={{
              kind: "booking",
              id: active.booking.id,
              customerName: active.booking.customer_name,
              description: `${active.booking.service_name} · ${active.booking.booking_date.split("-").reverse().join("/")}`,
              suggested: null,
            }}
          />
        </>
      )}
    </BookingDialogsCtx.Provider>
  );
}

// ---------------------------------------------------------------------
// Concluir: resumo, "Adicionar serviço ou desconto" (Editar POR CIMA, sem fechar
// o Concluir) e forma de pagamento
// ---------------------------------------------------------------------
function CompleteDialog({ active, open, onClose }: { active: Active; open: boolean; onClose: () => void }) {
  const b = active.booking;
  const [pending, start] = useTransition();
  const [ask, confirmDialog] = useConfirm();
  const [editOpen, setEditOpen] = useState(false);
  const summary = useBookingEditInfo(b.id, open);
  const totals = summary.info ? bookingTotals(summary.info) : null;

  // 92/108: leva e traz (nicho pet) avulso entra na comanda, com desconto próprio; o fixo do pacote soma no total do pacote
  const [transport, setTransport] = useState<TransportCharge | null>(null);
  const [transportOpen, setTransportOpen] = useState(false);
  const loadTransport = useCallback(async () => {
    const t = await getBookingTransportCharge(b.id);
    setTransport(t);
  }, [b.id]);
  useEffect(() => {
    if (!open) return;
    setTransport(null);
    setTransportOpen(false);
    if (b.transport && b.transport !== "nenhum") void loadTransport();
  }, [open, b.transport, loadTransport]);
  // só no plano pago (o leva e traz vai para o caixa)
  const transportDue = active.ctx.fullAccess ? (transport?.remaining ?? 0) : 0;
  const canTransportDiscount =
    !!transport &&
    transport.fee > 0 &&
    !!summary.info &&
    (summary.info.status === "pending" || summary.info.status === "confirmed") &&
    active.ctx.fullAccess;

  const serviceCharge = totals?.charge ?? 0;
  // forma de pagamento só no plano pago e com valor a cobrar (sessão de pacote sem adicional nem leva e traz: não)
  const askMethod = active.ctx.fullAccess && serviceCharge + transportDue > 0;

  // 68: formas de pagamento — tocar seleciona (não conclui); valor editável; até 4 partes
  const [rows, setRows] = useState<SplitRow[]>(() => [newRow()]);
  const charge = Math.round((serviceCharge + transportDue) * 100) / 100;
  const pay = splitSummary(rows, charge);
  // o que falta: primeiro o serviço é pago, o resto vai para o leva e traz
  const serviceMissing = pay.valid ? Math.max(Math.round((serviceCharge - pay.sum) * 100) / 100, 0) : 0;
  const transportMissing = pay.valid ? Math.max(Math.round((pay.missing - serviceMissing) * 100) / 100, 0) : 0;

  // desconto na hora: só com valor a cobrar (sessão de pacote sem adicional: não)
  const [discountOpen, setDiscountOpen] = useState(false);
  const canDiscountHere =
    !!summary.info &&
    (summary.info.status === "pending" || summary.info.status === "confirmed") &&
    (totals ? totals.subtotal - totals.byPackage > 0 : false);

  useEffect(() => {
    if (!open) {
      setEditOpen(false);
      setDiscountOpen(false);
      setTransportOpen(false);
    }
  }, [open]);
  // abre (ou o valor muda pelo Editar): recomeça sem forma escolhida
  useEffect(() => {
    if (open) setRows([newRow()]);
  }, [open, charge]);

  // 72: pacote com pagamento pendente desta sessão (ex.: pacote renovado) — recebe no mesmo Concluir
  const [due, setDue] = useState<PackageDue | null>(null);
  const [pkgRows, setPkgRows] = useState<SplitRow[]>([]);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setDue(null);
    setPkgRows([]);
    if (b.customer_package_id) {
      void getBookingPackageDue(b.id).then((d) => {
        if (alive) setDue(d && d.remaining > 0 ? d : null);
      });
    }
    return () => {
      alive = false;
    };
  }, [open, b.id, b.customer_package_id]);
  const payPkg = !!due?.can_pay && active.ctx.fullAccess;
  const pkgPay = splitSummary(pkgRows, due?.remaining ?? 0);
  const pkgInvalid = pkgRows.length > 0 && !pkgPay.valid;

  // nicho pet: o que o tutor tem em aberto dos outros pets, para receber tudo numa fatura só
  const { petMode } = useNicheFlags();
  const [bill, setBill] = useState<TutorBill | null>(null);
  const [invoice, setInvoice] = useState<TutorInvoice | null>(null);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const fullAccess = active.ctx.fullAccess;
  useEffect(() => {
    if (!open || !petMode || !fullAccess) return;
    let alive = true;
    setBill(null);
    void getTutorBill(b.id).then((r) => {
      if (alive) setBill(r ?? null);
    });
    return () => {
      alive = false;
    };
  }, [open, petMode, fullAccess, b.id]);
  const billTotal = bill ? openItemsTotal(bill.items) : 0;

  /** Conclui deixando o valor em aberto e abre a fatura do tutor com tudo junto */
  async function finishAndReceiveAll() {
    if (!(await confirmFree())) return;
    onClose();
    start(async () => {
      const r = await completeBooking(b.id, askMethod ? "pendente" : null);
      if (!r) return; // demonstração: o servidor redirecionou
      if (!r.ok) return void toast.error(r.error);
      // relê depois de concluir: já com este atendimento, o leva e traz e um pacote que tenha renovado
      const after = await getTutorBill(b.id);
      if (!after || after.items.length === 0) {
        toast.success("Atendimento concluído");
        return;
      }
      toast.success("Atendimento concluído. Agora receba tudo junto.");
      setInvoice({ customerId: after.customerId, customerName: after.customerName, items: after.items });
      setReceiveOpen(true);
    });
  }

  /** partes do pacote (vazio = fica pendente) ou a mensagem do que falta preencher */
  function packageParts(): PaymentPart[] | undefined | string {
    if (!payPkg || !due || pkgRows.length === 0) return undefined;
    const parts = splitParts(pkgRows, due.remaining);
    return typeof parts === "string" ? `Pacote: ${parts.charAt(0).toLowerCase()}${parts.slice(1)}` : parts;
  }
  const packageNote = (parts: PaymentPart[] | undefined) => {
    if (!due) return "";
    if (!parts) return ` · pacote: ${brl(due.remaining)} pendente`;
    const got = parts.reduce((s, p) => s + p.amount, 0);
    const left = Math.round((due.remaining - got) * 100) / 100;
    return left > 0 ? ` · pacote: ${brl(got)} recebido, falta ${brl(left)}` : ` · pacote pago (${brl(got)})`;
  };

  /** 108: leva e traz sem taxa = isento; confirma antes de concluir */
  async function confirmFree() {
    if (!transport || !active.ctx.fullAccess || transport.fee > 0 || transport.package_fee > 0) return true;
    return ask("O leva e traz deste atendimento está sem taxa (R$ 0,00) e não será cobrado.", {
      title: "Concluir com leva e traz isento?",
      confirmLabel: "Concluir isento",
      testId: "concluir-leva-isento",
    });
  }

  async function finish(method: "pendente" | null, success: string) {
    const pkg = packageParts();
    if (typeof pkg === "string") return void toast.error(pkg);
    if (!(await confirmFree())) return;
    onClose();
    start(async () => {
      const r = await completeBooking(b.id, method, undefined, pkg);
      if (!r) return; // demonstração: o servidor redirecionou
      if (r.ok) toast.success(success + packageNote(pkg));
      else toast.error(r.error);
    });
  }

  async function finishPaid() {
    const parts = splitParts(rows, charge);
    if (typeof parts === "string") {
      toast.error(parts);
      return;
    }
    const pkg = packageParts();
    if (typeof pkg === "string") return void toast.error(pkg);
    if (!(await confirmFree())) return;
    const { sum, missing } = pay;
    const label = parts.length === 1 ? METHOD_LABEL[parts[0].method] : `${parts.length} formas`;
    onClose();
    start(async () => {
      const r = await completeBooking(b.id, null, parts, pkg);
      if (!r) return; // demonstração: o servidor redirecionou
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(
        (missing > 0
          ? `Concluído · ${brl(sum)} no caixa (${label}), falta ${brl(missing)} (${
              serviceMissing > 0 ? "Pagamento pendente" : "leva e traz em aberto na ficha do tutor"
            })`
          : `Concluído e lançado no caixa: ${brl(sum)} (${label})`) + packageNote(pkg)
      );
    });
  }

  return (
    <>
      {confirmDialog}
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-h-[92svh] max-w-sm overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-2xl">
              Concluir atendimento <Ajuda id="concluir" className="-ml-2" />
            </DialogTitle>
            <DialogDescription>
              {attendeeText(b)}
              {askMethod ? ". Como foi o pagamento?" : ""}
            </DialogDescription>
          </DialogHeader>

          {summary.error && <p className="rounded-xl bg-red-50 p-3 text-sm text-destructive">{summary.error}</p>}
          {!summary.info && !summary.error && (
            <p className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
            </p>
          )}
          {summary.info && totals && (
            <div className="space-y-2 rounded-xl border p-3 text-sm" data-testid="resumo-concluir">
              <ul className="space-y-1">
                {itemGroups(summary.info.items).map((g) => (
                  <li key={g.key} className="flex justify-between gap-2">
                    <span className="min-w-0 truncate">{g.name}</span>
                    <span className="shrink-0 text-muted-foreground">{g.paid_by_package ? "pacote" : brl(g.price)}</span>
                  </li>
                ))}
                {totals.discount > 0 && (
                  <li className="flex justify-between gap-2 text-muted-foreground">
                    <span>Desconto</span>
                    <span>− {brl(totals.discount)}</span>
                  </li>
                )}
                {transport && active.ctx.fullAccess && (
                  <>
                    <li className="flex justify-between gap-2" data-testid={`concluir-leva-e-traz-${b.id}`}>
                      <span className="flex min-w-0 items-center gap-1.5 truncate">
                        <Car className="h-3.5 w-3.5 shrink-0 text-sky-800" aria-hidden />
                        Leva e traz{transport.transport && transport.transport !== "nenhum" ? ` (${TRANSPORT_LABEL[transport.transport]})` : ""}
                      </span>
                      <span className="shrink-0 text-muted-foreground">
                        {transport.in_package
                          ? transport.package_fee > 0
                            ? `${brl(transport.package_fee)} no pacote`
                            : "isento"
                          : transport.fee > 0
                            ? brl(transport.fee)
                            : "isento"}
                      </span>
                    </li>
                    {transport.discount > 0 && (
                      <li className="flex justify-between gap-2 text-muted-foreground">
                        <span>Desconto no leva e traz</span>
                        <span>− {brl(transport.discount)}</span>
                      </li>
                    )}
                    {transport.paid > 0 && (
                      <li className="flex justify-between gap-2 text-muted-foreground">
                        <span>Leva e traz já recebido</span>
                        <span>− {brl(Math.min(transport.paid, transport.due))}</span>
                      </li>
                    )}
                  </>
                )}
              </ul>
              <p className="flex justify-between border-t pt-2 text-base font-semibold">
                <span>{totals.byPackage > 0 ? "A cobrar" : "Total"}</span>
                <span>{brl(active.ctx.fullAccess ? charge : totals.charge)}</span>
              </p>
            </div>
          )}

          {/* 72: pacote renovado (ou vendido com "Escolher depois") — recebe aqui ou deixa pendente */}
          {due && (
            <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm" data-testid={`concluir-pacote-pendente-${b.id}`}>
              <div className="flex items-start gap-2">
                <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-amber-900">
                    {due.renewed ? "Pacote renovado" : "Pacote"} — {brl(due.remaining)} a receber
                  </p>
                  <p className="text-xs text-amber-900">
                    {due.name}
                    {due.cycle_n > 1 ? ` · ciclo ${due.cycle_n}` : ""}
                    {due.transport_total > 0 ? ` · inclui ${brl(due.transport_total)} de leva e traz` : ""}
                    {due.paid > 0 ? ` · já pago ${brl(due.paid)} de ${brl(due.total)}` : ""}
                  </p>
                </div>
                <Ajuda id="renovacao-automatica" />
              </div>
              {charge > 0 && active.ctx.fullAccess && (
                <p className="flex justify-between gap-2 border-t border-amber-200 pt-2 font-semibold text-amber-900" data-testid={`concluir-total-comanda-${b.id}`}>
                  <span>Total com o pacote</span>
                  <span>{brl(charge + due.remaining)}</span>
                </p>
              )}
              {!payPkg && (
                <p className="text-xs text-amber-900">
                  Fica como <strong>Pagamento pendente</strong> do pacote; a matriz ou a recepção registra o pagamento.
                </p>
              )}
              {payPkg && pkgRows.length === 0 && (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button
                    variant="outline"
                    className="h-11 flex-1 bg-white"
                    disabled={pending}
                    onClick={() => setPkgRows([newRow()])}
                    data-testid={`btn-concluir-receber-pacote-${b.id}`}
                  >
                    Receber o pacote agora
                  </Button>
                  <p className="self-center text-xs text-amber-900">Sem receber, o pacote continua com Pagamento pendente.</p>
                </div>
              )}
              {payPkg && pkgRows.length > 0 && (
                <div className="space-y-2">
                  <PaymentSplit
                    rows={pkgRows}
                    onChange={setPkgRows}
                    due={due.remaining}
                    disabled={pending}
                    testId="concluir-pacote-pagamento"
                  />
                  {pkgPay.valid && pkgPay.missing > 0 && (
                    <p className="text-xs text-amber-900">
                      Faltam <strong>{brl(pkgPay.missing)}</strong> do pacote: ficam como Pagamento pendente.
                    </p>
                  )}
                  <Button
                    variant="ghost"
                    className="h-11 w-full"
                    disabled={pending}
                    onClick={() => setPkgRows([])}
                    data-testid={`btn-concluir-pacote-depois-${b.id}`}
                  >
                    Deixar o pacote pendente
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* nicho pet: fatura única do tutor */}
          {bill && (bill.items.length > 0 || bill.sameDay.length > 0) && (
            <div className="min-w-0 space-y-2 rounded-xl border border-primary/30 bg-secondary/50 p-3 text-sm" data-testid={`concluir-fatura-tutor-${b.id}`}>
              <div className="flex items-start gap-2">
                <PawPrint className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                <p className="min-w-0 flex-1 font-semibold">Mesmo tutor: {bill.customerName}</p>
                <Ajuda id="fatura-tutor" className="-my-2" />
              </div>
              {bill.items.length > 0 && (
                <ul className="space-y-1">
                  {bill.items.map((i) => (
                    <li key={`${i.kind}-${i.id}`} className="flex justify-between gap-2">
                      <span className="min-w-0 truncate">
                        {i.pet_name ? `${i.pet_name}: ` : ""}
                        {i.description} · {i.ref_date.slice(8, 10)}/{i.ref_date.slice(5, 7)}
                      </span>
                      <span className="shrink-0 text-muted-foreground">{brl(i.balance)}</span>
                    </li>
                  ))}
                  <li className="flex justify-between gap-2 border-t pt-1 font-semibold">
                    <span>Já em aberto</span>
                    <span>{brl(billTotal)}</span>
                  </li>
                </ul>
              )}
              {bill.sameDay.length > 0 && (
                <p className="text-xs text-muted-foreground" data-testid={`concluir-outros-pets-${b.id}`}>
                  Ainda por concluir neste dia: {bill.sameDay.map((o) => `${o.pet} (${o.time})`).join(", ")}.
                  {askMethod && " Para receber tudo junto no fim, toque em “Escolher depois”."}
                </p>
              )}
              {bill.items.length > 0 && (
                <Button
                  variant="outline"
                  className="h-auto min-h-11 w-full whitespace-normal bg-white"
                  disabled={pending || !summary.info}
                  onClick={finishAndReceiveAll}
                  data-testid={`btn-concluir-receber-tudo-${b.id}`}
                >
                  Concluir e receber tudo junto ({brl(Math.round((charge + billTotal) * 100) / 100)})
                </Button>
              )}
            </div>
          )}

          {/* Desconto negociado na hora: direto aqui, sem abrir o Editar */}
          {summary.info && canDiscountHere && !discountOpen && (
            <Button
              variant="outline"
              className="h-11"
              disabled={pending}
              onClick={() => setDiscountOpen(true)}
              data-testid={`btn-concluir-desconto-${b.id}`}
            >
              <BadgePercent className="mr-1.5 h-4 w-4" />
              {totals && totals.discount > 0 ? `Mudar desconto (− ${brl(totals.discount)})` : "Dar desconto"}
            </Button>
          )}
          {summary.info && canDiscountHere && discountOpen && (
            <section className="space-y-2 rounded-xl border p-3" data-testid={`concluir-desconto-${b.id}`}>
              <div className="flex items-center gap-1">
                <h3 className="text-sm font-semibold">Desconto</h3>
                <Ajuda id="desconto-concluir" />
              </div>
              <DiscountEditor
                bookingId={b.id}
                info={summary.info}
                onChanged={async () => {
                  await summary.reload();
                  setDiscountOpen(false);
                }}
                disabled={pending}
                testIdPrefix="concluir-"
              />
            </section>
          )}

          {/* 92: desconto só no leva e traz */}
          {canTransportDiscount && transport && !transportOpen && (
            <Button
              variant="outline"
              className="h-11"
              disabled={pending}
              onClick={() => setTransportOpen(true)}
              data-testid={`btn-concluir-leva-desconto-${b.id}`}
            >
              <Car className="mr-1.5 h-4 w-4" />
              {transport.discount > 0
                ? `Mudar desconto do leva e traz (− ${brl(transport.discount)})`
                : "Desconto no leva e traz"}
            </Button>
          )}
          {canTransportDiscount && transport && transportOpen && (
            <section className="space-y-2 rounded-xl border p-3" data-testid={`concluir-leva-desconto-${b.id}`}>
              <div className="flex items-center gap-1">
                <h3 className="text-sm font-semibold">Desconto no leva e traz</h3>
                <Ajuda id="leva-e-traz-concluir" />
              </div>
              <TransportDiscountEditor
                bookingId={b.id}
                charge={transport}
                onChanged={async () => {
                  await loadTransport();
                  setTransportOpen(false);
                }}
                disabled={pending}
              />
            </section>
          )}

          <Button
            variant="outline"
            className="h-11"
            disabled={pending || !summary.info}
            onClick={() => setEditOpen(true)}
            data-testid={`btn-concluir-editar-${b.id}`}
          >
            <Plus className="mr-1.5 h-4 w-4" /> Adicionar serviço
          </Button>

          {!askMethod && (
            <Button
              className="h-12"
              disabled={pending || !summary.info || pkgInvalid}
              onClick={() =>
                finish(null, b.customer_package_id && !totals?.charge ? "Sessão do pacote concluída" : "Atendimento concluído")
              }
              data-testid={`btn-concluir-confirmar-${b.id}`}
            >
              <CheckCheck className="mr-1.5 h-4 w-4" /> Concluir
            </Button>
          )}

          {askMethod && (
            <div className="space-y-3">
              <div className="flex items-center gap-1">
                <p className="text-sm font-medium">Forma de pagamento</p>
                <Ajuda id="dividir-pagamento" />
              </div>
              <PaymentSplit rows={rows} onChange={setRows} due={charge} disabled={pending} testId="concluir-pagamento" />
              {pay.valid && serviceMissing > 0 && (
                <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" data-testid="aviso-concluir-pendente">
                  Faltam <strong>{brl(serviceMissing)}</strong> do atendimento: esse valor fica como{" "}
                  <strong>Pagamento pendente</strong> até você registrar o resto.
                </p>
              )}
              {pay.valid && transportMissing > 0 && (
                <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" data-testid="aviso-concluir-leva-aberto">
                  Faltam <strong>{brl(transportMissing)}</strong> do leva e traz: ficam em aberto na ficha do tutor, para
                  receber depois.
                </p>
              )}
              <Button
                className="h-12 w-full"
                disabled={pending || !pay.valid || pkgInvalid}
                onClick={finishPaid}
                data-testid={`btn-concluir-lancar-${b.id}`}
              >
                <CheckCheck className="mr-1.5 h-4 w-4" />
                {pay.valid && pay.missing > 0
                  ? `Concluir com ${brl(pay.missing)} pendente`
                  : `Concluir e lançar ${brl(pay.valid ? pay.sum : charge)}`}
              </Button>
            </div>
          )}
          {askMethod && (
            <div className="space-y-1">
              <div className="flex items-center gap-1">
                <Button
                  variant="secondary"
                  className="h-12 flex-1"
                  disabled={pending || pkgInvalid}
                  onClick={() => finish("pendente", "Concluído · Pagamento pendente")}
                  data-testid={`btn-concluir-depois-${b.id}`}
                >
                  Escolher depois
                </Button>
                <Ajuda id="pagamento-pendente" />
              </div>
              <p className="text-xs text-muted-foreground">
                O atendimento fica concluído, com <strong>Pagamento pendente</strong>, até você registrar o pagamento.
                {transportDue > 0 && " O leva e traz fica em aberto na ficha do tutor."}
              </p>
            </div>
          )}
          {askMethod && (
            <div className="space-y-1">
              <Button
                variant="ghost"
                className="h-11 w-full"
                disabled={pending || pkgInvalid}
                onClick={() => finish(null, "Atendimento concluído")}
                data-testid={`btn-concluir-sem-caixa-${b.id}`}
              >
                Concluir sem lançar no caixa
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                {transportDue > 0
                  ? "Nada vai para o caixa agora. O atendimento não fica pendente, mas o leva e traz fica em aberto na ficha do tutor."
                  : "Não fica pendente: nada vai para o caixa."}
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <TutorReceiveDialog
        open={receiveOpen}
        onClose={() => setReceiveOpen(false)}
        invoice={invoice}
        today={active.ctx.reschedule?.today ?? todayISO()}
      />

      {/* Editar por cima do Concluir: ao fechar, o Concluir continua aberto e recarrega o resumo */}
      <EditBookingDialog
        open={open && editOpen}
        onOpenChange={(o) => {
          if (o) return;
          setEditOpen(false);
          void summary.reload();
        }}
        bookingId={b.id}
        customerName={b.customer_name}
      />
    </>
  );
}

// ---------------------------------------------------------------------
// Cancelar (um horário ou as próximas da série)
// ---------------------------------------------------------------------
function CancelDialog({
  active,
  open,
  onClose,
  onHide,
  onDone,
}: {
  active: Active;
  open: boolean;
  onClose: () => void;
  onHide: (id: string, hidden: boolean) => void;
  onDone: () => void;
}) {
  const b = active.booking;
  const series = active.kind === "cancel-series";
  const [pending, start] = useTransition();

  // some da lista assim que confirma (sem esperar o servidor); volta se der erro.
  // Pelo id do agendamento (estado do React), nunca mexendo no elemento da lista.
  function hide(hidden: boolean) {
    onHide(b.id, hidden);
    active.ctx.onCancelling?.(hidden);
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={series ? "Cancelar as próximas?" : "Cancelar o horário?"}
      description={
        <>
          <p>
            {series
              ? `Este e os próximos horários desta série de ${b.customer_name} serão cancelados. Os que já passaram não mudam.`
              : `O horário de ${b.customer_name} sai da agenda e continua no histórico do cliente.`}
          </p>
          {b.customer_package_id && (
            <p>{series ? "As sessões voltam para o saldo do pacote." : "A sessão volta para o saldo do pacote."}</p>
          )}
        </>
      }
      confirmLabel={series ? "Cancelar as próximas" : "Cancelar horário"}
      destructive
      pending={pending}
      testId={`cancelar-${b.id}`}
      onConfirm={() => {
        onClose();
        hide(true);
        start(async () => {
          if (series) {
            const r = await cancelSeriesFuture(b.series_id!);
            if (!r) return; // demonstração: o servidor redirecionou
            if (!r.ok) {
              hide(false);
              return void toast.error(r.error);
            }
            toast.success(
              r.cancelled === 0
                ? "Nenhum horário futuro desta série para cancelar"
                : `${r.cancelled} ${r.cancelled === 1 ? "horário cancelado" : "horários cancelados"}`
            );
          } else {
            const r = await updateBookingStatus(b.id, "cancelled");
            if (!r) return; // demonstração: o servidor redirecionou
            if (!r.ok) {
              hide(false);
              return void toast.error(r.error);
            }
            toast.success("Agendamento cancelado");
          }
          // a action já revalida a Agenda; o refresh garante a lista nova no calendário aberto
          onDone();
        });
      }}
    />
  );
}
