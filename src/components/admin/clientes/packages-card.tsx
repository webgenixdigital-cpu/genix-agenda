"use client";

import { Ajuda } from "@/components/ajuda";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useNicheFlags } from "@/components/admin/niche-flags";
import { AlertTriangle, CalendarClock, CalendarDays, Car, Check, Layers2, Loader2, Lock, Package, PawPrint, Pencil, Plus, RefreshCw, Trash2, Wallet } from "lucide-react";
import { OverlapConfirmDialog, type OverlapDate } from "@/components/admin/agenda/overlap-confirm-dialog";
import { toast } from "sonner";
import {
  cancelPackage,
  previewPackageVisits,
  sellPackage,
  renewPackageNow,
  sellPackageVisits,
  stopPackageRenewal,
  type VisitCheck,
} from "@/app/admin/(painel)/clientes/actions";
import { addDays, markedCount, suggestVisits, type PlanFrequency, type PlanRule, type PlanVisit } from "@/lib/package-plan";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { METHOD_LABEL, type CashMethod } from "@/lib/cash";
import { brl } from "@/lib/format";
import { FREQUENCY_LABEL, SKIP_REASON } from "@/lib/series";
import { cn } from "@/lib/utils";
import type { SaleProfessional, SaleTemplate } from "@/lib/package-sale";
import { templateVariantText } from "@/components/admin/servicos/package-templates";
import type { CoatKey, PetSize } from "@/lib/pet-price";
import { PaymentPendingBadge } from "@/components/admin/payment-pending-badge";
import { PanelCard } from "@/components/ui/panel-card";
import { RegisterPaymentDialog, type PaymentTarget } from "@/components/admin/register-payment-dialog";
import { AdjustDateDialog, type AdjustTarget } from "@/components/admin/clientes/adjust-date-dialog";
import { EditPackageDialog } from "@/components/admin/clientes/edit-package-dialog";
import {
  NO_PACKAGE_TRANSPORT,
  PackageTransportFields,
  moneyNumber,
  packageTransportProblem,
  type PackageTransportValue,
} from "@/components/admin/clientes/package-transport-fields";
import { PackageTransportDialog } from "@/components/admin/clientes/package-transport-dialog";
import { RescheduleDialog } from "@/components/admin/agenda/reschedule-dialog";
import type { AgendaBooking } from "@/components/admin/agenda/booking-actions";
import { bookingForReschedule } from "@/app/admin/(painel)/agenda/actions";
import { EMPTY_ADDRESS, addressProblem, type AddressValue, type District, type TransportKind } from "@/lib/address";
import { TRANSPORT_LABEL, petIncomplete } from "@/lib/pets";
import { PetCompleteBlock } from "@/components/admin/clientes/pet-complete";
import { ConfirmDialog } from "@/components/confirm-dialog";

export type CustomerPackage = {
  id: string;
  name: string;
  service_name: string;
  sessions_total: number;
  used: number;
  remaining: number;
  /** sessões já realizadas (atendimentos concluídos); o card mostra "X/Y sessões usadas" */
  done: number;
  price: number;
  sold_at: string;
  expires_at: string | null;
  effective_status: "active" | "finished" | "expired" | "cancelled";
  /** 39_pacote_datas_fixas: vendido com as visitas já agendadas */
  fixed: boolean;
  /** 49_pagamento_depois: vendido com "Escolher depois", ainda sem pagamento no caixa */
  paymentPending: boolean;
  /** 68: quanto já foi pago (pendente com parte paga = "Falta R$ X") */
  amountPaid: number;
  /** 37_plano_fechado: saldo por serviço do pacote */
  items: { id: string; service_name: string; sessions_total: number; used: number; remaining: number }[];
  /** visitas que usaram o pacote; services = serviços do pacote usados nela */
  sessions: { id: string; booking_date: string; start_time: string; professional_name: string; status: string; services: string[] }[];
  /** agendamentos futuros cujo serviço principal é do pacote (cancelar junto) */
  future_count: number;
  /** 65: banho e tosa — pet dono do pacote */
  pet_name?: string | null;
  /** 72: renovação automática — ciclo (1 = venda), liga/desliga, pacote anterior e se já renovou */
  cycle: number;
  autoRenew: boolean;
  renewedFrom: string | null;
  renewed: boolean;
  /** datas do ciclo que a renovação não conseguiu marcar */
  renewalSkipped: { date: string; time: string; services: string | null; issue: string | null }[];
  /** 110: próximas datas seguradas para a renovação (issue = não coube) */
  holds: {
    date: string; time: string; services: string; issue: string | null; professionalId: string;
    /** 111: data fixa de onde veio (diferente de date/time quando foi trocada) */
    fromDate: string; fromTime: string;
  }[];
  /** era para renovar e não deu: MODELO_INATIVO | PLANO | MODELO_INVALIDO | ERRO */
  renewalFailed: string | null;
  /** 74: baixas manuais ativas (sessão usada fora da agenda) */
  usages: {
    id: string; item_id: string; service_name: string; used_on: string; note: string | null;
    /** 100: data que a baixa tirou da agenda (tudo já estava agendado) */
    freed?: { bookingId: string; date: string; time: string; mode: "cancelada" | "servico_removido" } | null;
  }[];
  /** 73: pet atual do pacote e a última edição (data e quem) */
  petId?: string | null;
  /** 86: leva e traz fixo (banho e tosa): tipo, taxa por sessão e parte do preço */
  transport?: TransportKind;
  transport_fee?: number | null;
  /** 108: parte do total (price) que é leva e traz; serviços = price − transport_total */
  transport_total?: number | null;
  lastEdit?: { at: string; by: string | null } | null;
};

/** 72: por que a renovação não aconteceu */
const RENEWAL_FAILED: Record<string, string> = {
  MODELO_INATIVO: "o modelo do pacote foi desativado ou excluído",
  MODELO_INVALIDO: "o modelo do pacote está sem serviços",
  PLANO: "a renovação é dos planos Profissional e Equipe",
  ERRO: "houve um erro inesperado ao renovar (o atendimento foi concluído normalmente)",
};

/** 72: o ciclo não vai fechar sozinho — vencido, ou datas fixas sem nada marcado e com saldo sobrando */
function cycleEndedIncomplete(p: CustomerPackage) {
  if (!p.autoRenew || p.renewed || p.effective_status === "cancelled") return false;
  if (p.effective_status === "expired") return true;
  const scheduled = p.sessions.some((s) => s.status === "pending" || s.status === "confirmed");
  return p.fixed && !scheduled && p.remaining > 0 && p.sessions.length > 0;
}

/** 86: endereço do tutor e bairros (leva e traz fixo no pacote) */
export type TransportCtx = { address: AddressValue; districts: District[] };

/** 65: pets do tutor para a venda (banho e tosa) */
/** size: porte (89: a venda mostra os pacotes do porte do pet) */
export type SalePet = { id: string; name: string; size?: string | null; coat_type?: string | null };

export type { SaleTemplate };

const br = (iso: string) => iso.split("-").reverse().join("/");

const STATUS: Record<CustomerPackage["effective_status"], { label: string; cls: string }> = {
  active: { label: "Ativo", cls: "bg-green-100 text-green-800" },
  finished: { label: "Concluído", cls: "bg-stone-100 text-stone-700" },
  expired: { label: "Vencido", cls: "bg-amber-100 text-amber-800" },
  cancelled: { label: "Cancelado", cls: "bg-red-50 text-destructive" },
};

const SESSION_STATUS: Record<string, string> = {
  pending: "agendada",
  confirmed: "agendada",
  completed: "realizada",
  cancelled: "cancelada (devolvida)",
};

export function PackagesCard({
  customerId,
  packages,
  templates,
  canSell,
  professionals,
  locked,
  today,
  pets,
  renewEnabled = false,
  transportCtx,
  businessName = "",
  customerName = "",
}: {
  customerId: string;
  packages: CustomerPackage[];
  templates: SaleTemplate[];
  canSell: boolean; // matriz ou recepção
  professionals: ProOption[];
  locked: boolean;  // Grátis e Básico: vender fica travado; sessões já vendidas continuam
  /** hoje no fuso do espaço (data padrão do Registrar pagamento) */
  today: string;
  /** 65: banho e tosa — pets ativos do tutor (venda pede o pet) */
  pets?: SalePet[];
  /** 72: chave "Pacotes com renovação automática" ligada */
  renewEnabled?: boolean;
  /** 86: banho e tosa — endereço do tutor e bairros (leva e traz fixo no pacote) */
  transportCtx?: TransportCtx;
  /** 87: nome do espaço (mensagem de remarcação no WhatsApp) */
  businessName?: string;
  /** 111: nome do cliente (título do ajuste de data quando não há pet) */
  customerName?: string;
}) {
  const [sellOpen, setSellOpen] = useState(false);
  // 86: leva e traz fixo (diálogo fora da lista, com cópia do pacote)
  const [toTransport, setToTransport] = useState<CustomerPackage | null>(null);
  const [transportOpen, setTransportOpen] = useState(false);
  // 87: “Horário fixo” = Remarcar a próxima sessão com “Esta e as próximas”
  const [fixedBooking, setFixedBooking] = useState<AgendaBooking | null>(null);
  const [fixedOpen, setFixedOpen] = useState(false);
  const [loadingFixed, startFixed] = useTransition();
  const nextSession = (p: CustomerPackage) =>
    p.sessions.find((s) => (s.status === "pending" || s.status === "confirmed") && s.booking_date >= today) ?? null;
  function openFixed(p: CustomerPackage) {
    const next = nextSession(p);
    if (!next) {
      toast.info("Este pacote não tem sessão agendada daqui para frente. Agende a próxima na Agenda e depois mude o horário fixo aqui.", { duration: 8000 });
      return;
    }
    startFixed(async () => {
      const b = await bookingForReschedule(next.id);
      if (!b) return void toast.error("Não foi possível abrir a próxima sessão.");
      setFixedBooking(b);
      setFixedOpen(true);
    });
  }
  // 111: ajustar data da renovação / agendar sessão sem data (diálogo fora da lista)
  const [adjust, setAdjust] = useState<AdjustTarget | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const canAdjust = canSell && !locked;
  function openAdjust(x: AdjustTarget) {
    setAdjust(x);
    setAdjustOpen(true);
  }
  const holdTarget = (p: CustomerPackage, h: CustomerPackage["holds"][number]): AdjustTarget => ({
    kind: "hold", who: p.pet_name ?? customerName, packageId: p.id, packageName: p.name, services: h.services,
    fromDate: h.fromDate, fromTime: h.fromTime, date: h.date, time: h.time, professionalId: h.professionalId, issue: h.issue,
  });
  const sessionTarget = (p: CustomerPackage): AdjustTarget => ({
    kind: "session", who: p.pet_name ?? customerName, packageId: p.id, packageName: p.name,
    items: p.items.filter((i) => i.remaining > 0).map((i) => ({ id: i.id, name: i.service_name })),
    date: p.renewalSkipped.map((s) => s.date).find((d) => d >= today) ?? null,
  });
  const [toStop, setToStop] = useState<CustomerPackage | null>(null);
  // 73: editar pacote vendido (diálogo fora da lista, com cópia do pacote)
  const [toEdit, setToEdit] = useState<CustomerPackage | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [toCancel, setToCancel] = useState<CustomerPackage | null>(null);
  const [cancelFuture, setCancelFuture] = useState(true);
  // 49: um diálogo só, fora da lista, com a cópia do pacote escolhido
  const [payTarget, setPayTarget] = useState<PaymentTarget | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [pending, start] = useTransition();

  function confirmCancel() {
    if (!toCancel) return;
    const withFuture = cancelFuture && toCancel.future_count > 0;
    start(async () => {
      const r = await cancelPackage(customerId, toCancel.id, withFuture);
      if (!r) return; // demonstração: o servidor redirecionou
      if (r.ok) {
        toast.success(
          r.cancelled > 0
            ? `Pacote cancelado · ${r.cancelled} ${r.cancelled === 1 ? "agendamento cancelado" : "agendamentos cancelados"}`
            : "Pacote cancelado"
        );
        setToCancel(null);
      } else toast.error(r.error);
    });
  }

  function renewNow(p: CustomerPackage) {
    start(async () => {
      const r = await renewPackageNow(customerId, p.id);
      if (!r) return; // demonstração: o servidor redirecionou
      if (r.ok) toast.success(`Pacote renovado · ciclo ${p.cycle + 1} com pagamento pendente`);
      else toast.error(r.error);
    });
  }

  function confirmStop() {
    if (!toStop) return;
    const id = toStop.id;
    start(async () => {
      const r = await stopPackageRenewal(customerId, id);
      if (!r) return; // demonstração: o servidor redirecionou
      if (r.ok) {
        toast.success("Renovação parada. O ciclo atual continua.");
        setToStop(null);
      } else toast.error(r.error);
    });
  }

  return (
    <section className="space-y-3" data-testid="card-pacotes">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl">Pacotes</h2>
        {canSell && !locked && (
          <Button className="h-11" onClick={() => setSellOpen(true)} disabled={templates.length === 0} data-testid="btn-vender-pacote">
            <Plus className="mr-1.5 h-4 w-4" /> Vender pacote
          </Button>
        )}
        {canSell && locked && (
          <Button asChild variant="outline" className="h-11" data-testid="btn-liberar-pacotes">
            <Link href="/admin/assinatura">
              <Lock className="mr-1.5 h-4 w-4" /> Vender pacote · requer o plano Profissional do Genix
            </Link>
          </Button>
        )}
      </div>

      {canSell && !locked && templates.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Cadastre os modelos de pacote em <Link href="/admin/servicos" className="underline">Serviços</Link>.
        </p>
      )}

      {packages.length === 0 ? (
        <p className="rounded-2xl border border-dashed bg-white p-6 text-center text-muted-foreground">Nenhum pacote.</p>
      ) : (
        <ul className="space-y-3">
          {packages.map((p) => {
            const st = STATUS[p.effective_status];
            return (
              <PanelCard
                key={p.id}
                as="li"
                headingLevel={3}
                title={p.name}
                icon={Package}
                bodyClassName="p-4"
                data-testid={`pacote-${p.id}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {p.pet_name && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium" data-testid={`pet-pacote-${p.id}`}>
                            <PawPrint className="h-3 w-3" aria-hidden /> {p.pet_name}
                          </span>
                        )}
                        <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", st.cls)}>{st.label}</span>
                        {p.fixed && <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">Datas fixas</span>}
                        {(p.cycle > 1 || (p.autoRenew && renewEnabled)) && (
                          <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium" data-testid={`ciclo-pacote-${p.id}`}>
                            Ciclo {p.cycle}
                          </span>
                        )}
                        {renewEnabled && p.autoRenew && !p.renewed && p.effective_status !== "cancelled" && (
                          <span
                            className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary"
                            data-testid={`selo-renova-${p.id}`}
                          >
                            <RefreshCw className="h-3 w-3" aria-hidden /> Renova sozinho
                          </span>
                        )}
                        {p.paymentPending && p.effective_status !== "cancelled" && <PaymentPendingBadge testId={`selo-pagamento-pendente-${p.id}`} remaining={p.amountPaid > 0 ? Math.max(p.price - p.amountPaid, 0) : null} />}
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {p.items.length > 1 ? `${p.items.length} serviços` : p.service_name} · {brl(p.price)} · vendido em {br(p.sold_at.slice(0, 10))}
                        {" · "}
                        {p.expires_at ? `vale até ${br(p.expires_at)}` : "sem validade"}
                      </p>
                      {p.transport && p.transport !== "nenhum" && (
                        <p
                          className="mt-1 inline-flex flex-wrap items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-900"
                          data-testid={`leva-traz-pacote-${p.id}`}
                        >
                          <Car className="h-3 w-3" aria-hidden /> Leva e traz fixo: {TRANSPORT_LABEL[p.transport]}
                          {Number(p.transport_fee ?? 0) > 0 ? ` · ${brl(Number(p.transport_fee))} por visita` : " · isento"}
                          {Number(p.transport_total ?? 0) > 0
                            ? ` · total: ${brl(p.price - Number(p.transport_total))} dos serviços + ${brl(Number(p.transport_total))} de leva e traz`
                            : ""}
                        </p>
                      )}
                      {p.lastEdit && (
                        <p className="text-xs text-muted-foreground" data-testid={`editado-pacote-${p.id}`}>
                          Editado em {br(p.lastEdit.at.slice(0, 10))}
                          {p.lastEdit.by ? ` por ${p.lastEdit.by}` : ""}
                        </p>
                      )}
                      {(p.renewedFrom || p.renewed) && (
                        <p className="text-xs text-muted-foreground" data-testid={`renovacoes-pacote-${p.id}`}>
                          {p.renewedFrom ? `Renovado automaticamente do ciclo ${p.cycle - 1}` : null}
                          {p.renewedFrom && p.renewed ? " · " : null}
                          {p.renewed ? `já renovou para o ciclo ${p.cycle + 1}` : null}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="text-right" data-testid={`sessoes-usadas-${p.id}`}>
                    <p className="font-heading text-2xl">
                      {Math.min(p.done, p.sessions_total)}
                      <span className="text-base text-muted-foreground">/{p.sessions_total}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">sessões usadas</p>
                    {p.sessions_total - p.done > 0 && p.effective_status !== "cancelled" && (
                      <p className="text-[11px] text-muted-foreground">falta {p.sessions_total - p.done}</p>
                    )}
                  </div>
                </div>

                {/* 49: pacote vendido com "Escolher depois" */}
                {p.paymentPending && p.effective_status !== "cancelled" && canSell && !locked && (
                  <Button
                    size="sm"
                    className="mt-3 h-10"
                    onClick={() => {
                      setPayTarget({ kind: "package", id: p.id, customerName: "", description: `Pacote ${p.name}`, suggested: null });
                      setPayOpen(true);
                    }}
                    data-testid={`btn-registrar-pagamento-${p.id}`}
                  >
                    <Wallet className="mr-1.5 h-4 w-4" /> Registrar pagamento
                  </Button>
                )}

                {/* datas fixas: sessão que ficou sem data (conflito, cancelada ou saldo sobrando) */}
                {p.fixed && p.effective_status === "active" && p.remaining > 0 && (
                  <div
                    className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900"
                    data-testid={`sem-data-${p.id}`}
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <strong className="min-w-0 flex-1">{p.remaining} {p.remaining === 1 ? "sessão sem data" : "sessões sem data"}</strong>
                    {canAdjust && (
                      <Button size="sm" className="h-11" onClick={() => openAdjust(sessionTarget(p))} data-testid={`btn-agendar-sem-data-${p.id}`}>
                        <CalendarClock className="mr-1.5 h-4 w-4" /> Agendar agora
                      </Button>
                    )}
                  </div>
                )}

                {/* 72: datas que a renovação não conseguiu marcar */}
                {p.renewalSkipped.length > 0 && p.effective_status === "active" && p.remaining > 0 && (
                  <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid={`avisos-renovacao-${p.id}`}>
                    <p className="font-semibold">
                      Na renovação, {p.renewalSkipped.length === 1 ? "1 data não foi marcada" : `${p.renewalSkipped.length} datas não foram marcadas`}:
                    </p>
                    <ul className="mt-1 space-y-0.5 text-xs">
                      {p.renewalSkipped.map((s) => (
                        <li key={`${s.date}-${s.time}`}>
                          {br(s.date)} às {s.time}
                          {s.services ? ` · ${s.services}` : ""} — {SKIP_REASON[s.issue ?? ""] ?? "recusado pelo sistema"}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {/* 110: horário fixo segurado para a renovação */}
                {p.holds.some((h) => !h.issue) && (
                  <div className="mt-3 rounded-xl border-2 border-dashed border-pink-400 bg-pink-50 px-3 py-2 text-sm text-pink-950" data-testid={`reservas-pacote-${p.id}`}>
                    <p className="flex items-center font-semibold">
                      Próximas datas reservadas, aguardando a renovação <Ajuda id="reserva-renovacao" className="-my-2" />
                    </p>
                    <ul className="mt-1 flex flex-wrap gap-2">
                      {p.holds.filter((h) => !h.issue).map((h) => {
                        const moved = h.date !== h.fromDate || h.time !== h.fromTime;
                        const text = `${br(h.date).slice(0, 5)} às ${h.time}`;
                        return (
                          <li key={`${h.fromDate}-${h.fromTime}`}>
                            {canAdjust ? (
                              <button
                                type="button"
                                className="min-h-11 rounded-lg border border-pink-300 bg-white px-2.5 text-xs font-medium hover:bg-pink-100"
                                aria-label={`Mudar a data ${text}`}
                                onClick={() => openAdjust(holdTarget(p, h))}
                                data-testid={`btn-reserva-${p.id}-${h.fromDate}`}
                              >
                                {text}
                                {moved && <span className="block font-normal opacity-80">era {br(h.fromDate).slice(0, 5)} às {h.fromTime}</span>}
                              </button>
                            ) : (
                              <span className="text-xs">{text}</span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
                {p.holds.some((h) => h.issue) && (
                  <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid={`reservas-sem-vaga-${p.id}`}>
                    <p className="flex items-center font-semibold">
                      Datas da renovação que precisam de ajuste <Ajuda id="ajustar-data-renovacao" className="-my-2" />
                    </p>
                    <ul className="mt-1 space-y-1.5 text-xs">
                      {p.holds.filter((h) => h.issue).map((h) => (
                        <li key={`${h.fromDate}-${h.fromTime}`} className="flex flex-wrap items-center gap-2">
                          <span className="min-w-0 flex-1 basis-40">
                            <strong className="text-sm">{br(h.date)} às {h.time}</strong>
                            <span className="block">{h.services} — {SKIP_REASON[h.issue ?? ""] ?? "horário indisponível"}</span>
                          </span>
                          {canAdjust && (
                            <Button size="sm" className="h-11" onClick={() => openAdjust(holdTarget(p, h))} data-testid={`btn-ajustar-data-${p.id}-${h.fromDate}`}>
                              <CalendarClock className="mr-1.5 h-4 w-4" /> Ajustar
                            </Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {renewEnabled && !p.renewed && p.effective_status !== "cancelled" && (p.renewalFailed || cycleEndedIncomplete(p)) && (
                  <div
                    className="mt-3 space-y-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900"
                    data-testid={`renovacao-pendente-${p.id}`}
                  >
                    <p>
                      {p.renewalFailed
                        ? `A renovação automática não foi feita: ${RENEWAL_FAILED[p.renewalFailed] ?? "erro inesperado"}.`
                        : "Ciclo terminou sem todas as sessões concluídas."}
                      {!p.renewalFailed && (
                        <span className="block text-xs">
                          {p.effective_status === "expired" ? "O pacote venceu" : "Não há sessão marcada"} e a renovação só acontece
                          sozinha ao concluir a última sessão.
                        </span>
                      )}
                    </p>
                    {canSell && !locked && p.autoRenew && (
                      <Button
                        size="sm"
                        className="h-11"
                        disabled={pending}
                        onClick={() => renewNow(p)}
                        data-testid={`btn-renovar-agora-${p.id}`}
                      >
                        <RefreshCw className="mr-1.5 h-4 w-4" /> Renovar agora
                      </Button>
                    )}
                  </div>
                )}

                {p.items.length > 1 && (
                  <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2" data-testid={`saldo-servicos-${p.id}`}>
                    {p.items.map((i) => (
                      <li key={i.id} className="flex items-center justify-between gap-3 rounded-xl bg-secondary/50 px-3 py-2 text-sm">
                        <span className="min-w-0 truncate">{i.service_name}</span>
                        <span className="shrink-0">
                          <strong>{i.remaining}</strong>
                          <span className="text-muted-foreground">/{i.sessions_total} {i.remaining === 1 ? "restante" : "restantes"}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                {(p.sessions.length > 0 || p.usages.length > 0) && (
                  <ol className="mt-3 space-y-1 border-l-2 border-secondary pl-3 text-xs text-muted-foreground">
                    {/* 74: sessões da agenda e baixas manuais numa linha do tempo só */}
                    {[
                      ...p.sessions.map((s) => ({ key: s.id, date: s.booking_date + s.start_time, s, u: null })),
                      ...p.usages.map((u) => ({ key: `u-${u.id}`, date: u.used_on + "99", s: null, u })),
                    ]
                      .sort((a, b) => a.date.localeCompare(b.date))
                      .map(({ key, s, u }) =>
                        s ? (
                          <li key={key}>
                            <span className="font-semibold text-foreground">{br(s.booking_date)} às {s.start_time.slice(0, 5)}</span>
                            {p.items.length > 1 && s.services.length > 0 && ` · ${s.services.join(" + ")}`}
                            {" · "}{s.professional_name} ·{" "}
                            {/* 100: data tirada pela baixa manual */}
                            {s.status === "cancelled" && p.usages.some((x) => x.freed?.bookingId === s.id && x.freed.mode === "cancelada")
                              ? "cancelada pela baixa manual"
                              : SESSION_STATUS[s.status] ?? s.status}
                          </li>
                        ) : u ? (
                          <li key={key} data-testid={`baixa-pacote-${u.id}`}>
                            <span className="font-semibold text-foreground">Baixa manual · {br(u.used_on).slice(0, 5)}</span>
                            {p.items.length > 1 ? ` · ${u.service_name}` : ""}
                            {u.note ? ` · ${u.note}` : ""}
                            {u.freed ? ` · ${u.freed.mode === "cancelada" ? "cancelou a data de" : "tirou da data de"} ${br(u.freed.date).slice(0, 5)}` : ""}
                          </li>
                        ) : null
                      )}
                  </ol>
                )}

                {canSell && p.effective_status !== "cancelled" && (
                  <div className="mt-3 flex flex-wrap justify-end gap-2 border-t pt-3">
                    {!locked && p.effective_status !== "expired" && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-11"
                        disabled={loadingFixed}
                        onClick={() => openFixed(p)}
                        data-testid={`btn-horario-fixo-pacote-${p.id}`}
                      >
                        {loadingFixed ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CalendarClock className="mr-1.5 h-4 w-4" />}
                        Horário fixo
                      </Button>
                    )}
                    {!locked && transportCtx && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-11"
                        onClick={() => {
                          setToTransport(p);
                          setTransportOpen(true);
                        }}
                        data-testid={`btn-leva-traz-pacote-${p.id}`}
                      >
                        <Car className="mr-1.5 h-4 w-4" /> Leva e traz fixo
                      </Button>
                    )}
                    {!locked && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-11"
                        onClick={() => {
                          setToEdit(p);
                          setEditOpen(true);
                        }}
                        data-testid={`btn-editar-pacote-${p.id}`}
                      >
                        <Pencil className="mr-1.5 h-4 w-4" /> Editar
                      </Button>
                    )}
                    {renewEnabled && p.autoRenew && !p.renewed && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-11 text-muted-foreground"
                        onClick={() => setToStop(p)}
                        data-testid={`btn-parar-renovacao-${p.id}`}
                      >
                        Parar renovação
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-11 text-muted-foreground hover:bg-red-50 hover:text-destructive"
                      onClick={() => {
                        setCancelFuture(true);
                        setToCancel(p);
                      }}
                      data-testid={`btn-cancelar-pacote-${p.id}`}
                    >
                      Cancelar pacote
                    </Button>
                  </div>
                )}
              </PanelCard>
            );
          })}
        </ul>
      )}

      {adjust && (
        <AdjustDateDialog
          open={adjustOpen}
          onOpenChange={setAdjustOpen}
          target={adjust}
          today={today}
          businessName={businessName}
          professionals={professionals.map((x) => ({ id: x.id, name: x.name, serviceIds: x.serviceIds.length ? x.serviceIds : null }))}
        />
      )}

      <RegisterPaymentDialog open={payOpen} onOpenChange={setPayOpen} target={payTarget} today={today} />

      <SellPackageDialog
        open={sellOpen}
        onOpenChange={setSellOpen}
        customerId={customerId}
        templates={templates}
        professionals={professionals}
        pets={pets}
        renewEnabled={renewEnabled}
        transportCtx={transportCtx}
      />

      {fixedBooking && (
        <RescheduleDialog
          open={fixedOpen}
          onOpenChange={setFixedOpen}
          booking={fixedBooking}
          businessName={businessName}
          professionals={professionals.map((x) => ({ id: x.id, name: x.name, serviceIds: x.serviceIds.length ? x.serviceIds : null }))}
          canChooseProfessional
          canFit={!locked}
          today={today}
          defaultScope="following"
        />
      )}

      {transportCtx && (
        <PackageTransportDialog
          pkg={toTransport}
          open={transportOpen}
          onOpenChange={setTransportOpen}
          customerId={customerId}
          ctx={transportCtx}
        />
      )}

      <EditPackageDialog
        pkg={toEdit}
        open={editOpen}
        onOpenChange={setEditOpen}
        customerId={customerId}
        renewEnabled={renewEnabled}
        pets={pets}
      />

      {/* 72: Parar renovação — o ciclo atual segue */}
      <Dialog open={!!toStop} onOpenChange={(o) => !o && setToStop(null)}>
        <DialogContent className="max-h-[92svh] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-2xl">Parar a renovação?</DialogTitle>
            <DialogDescription>
              {toStop?.name} · ciclo {toStop?.cycle}
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm">
            O ciclo atual continua: as sessões marcadas ficam na agenda e o saldo segue valendo. Só o próximo pacote
            deixa de nascer sozinho quando este terminar.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <Button className="h-11" disabled={pending} onClick={confirmStop} data-testid="btn-confirmar-parar-renovacao">
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Parar renovação"}
            </Button>
            <Button variant="outline" className="h-11" onClick={() => setToStop(null)} data-testid="btn-voltar-parar-renovacao">
              Voltar
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Cancelar pacote: avisa que não há estorno automático */}
      <Dialog open={!!toCancel} onOpenChange={(o) => !o && setToCancel(null)}>
        <DialogContent className="max-h-[92svh] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-2xl">Cancelar pacote?</DialogTitle>
            <DialogDescription>
              {toCancel?.name} · restam {toCancel?.remaining} de {toCancel?.sessions_total} sessões.
            </DialogDescription>
          </DialogHeader>
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            O valor não é estornado automaticamente. Se devolver dinheiro, lance a saída no Caixa.
          </p>
          {toCancel && toCancel.future_count > 0 ? (
            <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
                checked={cancelFuture}
                onChange={(e) => setCancelFuture(e.target.checked)}
                data-testid="check-cancelar-agendamentos-futuros"
              />
              <span>
                Cancelar também {toCancel.future_count === 1 ? "o agendamento futuro" : `os ${toCancel.future_count} agendamentos futuros`} deste pacote
                <span className="block text-xs text-muted-foreground">
                  Desmarcado, eles continuam na agenda e podem ser concluídos ou cancelados normalmente.
                </span>
              </span>
            </label>
          ) : (
            <p className="text-sm text-muted-foreground">Não há agendamentos futuros deste pacote.</p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <Button variant="destructive" className="h-11" disabled={pending} onClick={confirmCancel} data-testid="btn-confirmar-cancelar-pacote">
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Cancelar pacote"}
            </Button>
            <Button variant="outline" className="h-11" onClick={() => setToCancel(null)} data-testid="btn-voltar-cancelar-pacote">
              Voltar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

type ProOption = SaleProfessional;

type RuleDraft = {
  key: number;
  professional_id: string;
  service_ids: string[];
  start_date: string;
  time: string;
  frequency: PlanFrequency;
  count: number;
};

/** Uma data da venda na tela: o que vai para o banco + se está aberta para trocar dia/horário */
type VisitDraft = PlanVisit & { key: number; editing: boolean };

const todaySP = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

const WEEKDAY = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const weekday = (iso: string) => WEEKDAY[new Date(`${iso}T12:00:00`).getDay()];

const proDoes = (p: ProOption | undefined, serviceId: string) => !p || p.serviceIds.length === 0 || p.serviceIds.includes(serviceId);

export function SellPackageDialog({
  open,
  onOpenChange,
  customerId,
  templates,
  professionals,
  onSold,
  pets,
  defaultPetId,
  renewEnabled = false,
  transportCtx,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  customerId: string;
  templates: SaleTemplate[];
  professionals: ProOption[];
  /** venda concluída (Agenda: recarrega os pacotes do cliente e marca o novo) */
  onSold?: () => void;
  /** 65: banho e tosa — pets do tutor; com a lista, a venda pede o pet */
  pets?: SalePet[];
  /** pet já escolhido no agendamento */
  defaultPetId?: string | null;
  /** 72: chave "Pacotes com renovação automática" ligada (sem ela o campo não aparece) */
  renewEnabled?: boolean;
  /** 86: banho e tosa — com ele, a venda oferece o leva e traz fixo */
  transportCtx?: TransportCtx;
}) {
  const [pending, start] = useTransition();
  const [tr, setTr] = useState<PackageTransportValue>(NO_PACKAGE_TRANSPORT);
  const [trAddr, setTrAddr] = useState<AddressValue>(transportCtx?.address ?? EMPTY_ADDRESS);
  useEffect(() => {
    if (open) setTrAddr(transportCtx?.address ?? EMPTY_ADDRESS);
  }, [open, transportCtx]);
  const { petMode } = useNicheFlags();
  const [petId, setPetId] = useState<string>(defaultPetId ?? "");
  // abriu de novo (outro pet no agendamento): segue o pet de lá
  useEffect(() => {
    if (open) setPetId(defaultPetId ?? (pets?.length === 1 ? pets[0].id : ""));
  }, [open, defaultPetId, pets]);
  const [templateId, setTemplateId] = useState("");
  const [method, setMethod] = useState<CashMethod | "pendente" | "">("");
  const [autoRenew, setAutoRenew] = useState(false);
  const [mode, setMode] = useState<"free" | "fixed">("free");
  const [rules, setRules] = useState<RuleDraft[]>([]);
  // 48_pacote_servicos_por_data: datas geradas pelas regras, com os serviços de cada uma
  const [visits, setVisits] = useState<VisitDraft[] | null>(null);
  // conferência do banco (horário, validade); null = precisa conferir de novo
  const [checks, setChecks] = useState<VisitCheck[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 75: datas ocupadas que dá para sobrepor → 1 confirmação para todas
  const [ovConfirm, setOvConfirm] = useState<OverlapDate[] | null>(null);
  const [nextKey, setNextKey] = useState(1);
  const t = templates.find((x) => x.id === templateId);
  // 89: pet escolhido com porte → só os pacotes do porte dele e os de qualquer porte
  const [allSizes, setAllSizes] = useState(false);
  // 90: porte e pelagem completados aqui mesmo (pet antigo sem eles)
  const [completedPets, setCompletedPets] = useState<Record<string, { size: string; coat_type: string }>>({});
  const petList: SalePet[] = (pets ?? []).map((p) => ({ ...p, ...completedPets[p.id] }));
  const salePet = petMode ? petList.find((p) => p.id === petId) ?? null : null;
  const salePetIncomplete = !!salePet && petIncomplete(salePet);
  const petSize = salePet?.size ?? null;
  const [review, setReview] = useState(false);
  const shownTemplates =
    petSize && !allSizes
      ? templates.filter((x) => !x.pet_size || x.pet_size === petSize || x.id === templateId)
      : templates;
  const hiddenBySize = templates.length - shownTemplates.length;
  const total = t?.services.reduce((s, i) => s + i.sessions, 0) ?? 0;
  // validade contada a partir de hoje (o banco usa o fuso do espaço e confere de novo)
  const expires = t?.validity_days ? addDays(todaySP(), t.validity_days) : null;

  function reset() {
    setTr(NO_PACKAGE_TRANSPORT);
    setTemplateId("");
    setMethod("");
    setAutoRenew(false);
    setMode("free");
    setRules([]);
    setVisits(null);
    setChecks(null);
    setError(null);
  }

  /** mudou regra: as datas geradas saem (gera de novo) */
  function clearPlan() {
    setVisits(null);
    setChecks(null);
  }

  // até o saldo: o maior saldo entre os serviços da regra, sem passar do total do pacote
  function fillCount(r: RuleDraft, list: RuleDraft[]) {
    if (!t) return 1;
    const most = Math.max(1, ...t.services.filter((s) => r.service_ids.includes(s.id)).map((s) => s.sessions));
    const others = list.filter((x) => x.key !== r.key).reduce((s, x) => s + x.count, 0);
    return Math.max(1, Math.min(52, most, total - others));
  }

  function newRule(list: RuleDraft[]): RuleDraft {
    const pro = professionals[0];
    const svc = (t?.services ?? []).filter((s) => proDoes(pro, s.id)).map((s) => s.id);
    const r: RuleDraft = {
      key: nextKey,
      professional_id: pro?.id ?? "",
      service_ids: svc,
      start_date: todaySP(),
      time: "09:00",
      frequency: "weekly",
      count: 1,
    };
    setNextKey((k) => k + 1);
    return { ...r, count: fillCount(r, [...list, r]) };
  }

  function chooseMode(m: "free" | "fixed") {
    setMode(m);
    clearPlan();
    setError(null);
    if (m === "fixed" && rules.length === 0) setRules([newRule([])]);
  }

  function chooseTemplate(id: string) {
    setTemplateId(id);
    setAutoRenew(!!templates.find((x) => x.id === id)?.auto_renew);
    setRules([]);
    clearPlan();
    setMode("free");
  }

  function update(key: number, patch: Partial<RuleDraft>) {
    clearPlan();
    setRules((list) =>
      list.map((r) => {
        if (r.key !== key) return r;
        const next = { ...r, ...patch };
        // trocou o profissional: tira os serviços que ele não faz
        if (patch.professional_id) {
          const p = professionals.find((x) => x.id === patch.professional_id);
          next.service_ids = next.service_ids.filter((s) => proDoes(p, s));
        }
        return next;
      })
    );
  }

  const toRules = (): PlanRule[] =>
    rules.map(({ professional_id, service_ids, start_date, time, frequency, count }) => ({
      professional_id,
      // na ordem do pacote: o primeiro marcado é o serviço principal da visita
      service_ids: (t?.services ?? []).map((s) => s.id).filter((id) => service_ids.includes(id)),
      start_date,
      time,
      frequency,
      count,
    }));

  function check(): string | null {
    if (!t) return "Escolha o pacote.";
    if (t.price > 0 && !method) return "Escolha a forma de pagamento.";
    if (mode === "fixed") {
      if (rules.length === 0) return "Adicione ao menos uma regra de datas.";
      for (let i = 0; i < rules.length; i++) {
        const r = rules[i];
        const n = rules.length > 1 ? ` (regra ${i + 1})` : "";
        if (!r.professional_id) return `Escolha o profissional${n}.`;
        if (r.service_ids.length === 0) return `Marque ao menos um serviço${n}.`;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(r.start_date)) return `Escolha a 1ª data${n}.`;
        if (!/^\d{2}:\d{2}$/.test(r.time)) return `Escolha o horário${n}.`;
        if (!Number.isInteger(r.count) || r.count < 1 || r.count > 52) return `Quantidade de 1 a 52 visitas${n}.`;
      }
      const sum = rules.reduce((s, r) => s + r.count, 0);
      if (sum > Math.min(total, 100)) return `O total de visitas (${sum}) passa das ${total} sessões do pacote.`;
    }
    return null;
  }

  /** só o que vai para o banco (sem a chave e o estado da tela) */
  const toVisits = (list: VisitDraft[]): PlanVisit[] =>
    list.map(({ rule, date, time, professional_id, service_ids }) => ({ rule, date, time, professional_id, service_ids }));

  /** confere horário e validade de cada data no banco (nada é gravado) */
  function runCheck(list: VisitDraft[]) {
    if (!t) return;
    if (!list.some((v) => v.service_ids.length > 0)) {
      setChecks(null);
      return setError("Marque ao menos um serviço em alguma data.");
    }
    setError(null);
    start(async () => {
      const r = await previewPackageVisits(customerId, t.id, toVisits(list));
      if (!r) return; // demonstração: o servidor redirecionou
      if (r.ok) setChecks(r.checks);
      else setError(r.error);
    });
  }

  /** gera as datas das regras com a sugestão de serviços e já confere */
  function generate() {
    const msg = check();
    setError(msg);
    if (msg || !t) return;
    const list = suggestVisits(toRules(), t.services, expires, (pid, sid) =>
      proDoes(professionals.find((p) => p.id === pid), sid)
    ).map((v, i) => ({ ...v, key: i + 1, editing: false }));
    setVisits(list);
    setChecks(null);
    runCheck(list);
  }

  function patchVisit(key: number, patch: Partial<VisitDraft>) {
    setChecks(null);
    setVisits((list) =>
      (list ?? []).map((v) => {
        if (v.key !== key) return v;
        const next = { ...v, ...patch };
        // data depois da validade não leva serviço
        if (expires && next.date > expires) next.service_ids = [];
        return next;
      })
    );
  }

  function toggleVisitService(v: VisitDraft, serviceId: string, on: boolean) {
    const ids = on ? [...v.service_ids, serviceId] : v.service_ids.filter((x) => x !== serviceId);
    const order = (t?.services ?? []).map((s) => s.id);
    patchVisit(v.key, { service_ids: ids.sort((a, b) => order.indexOf(a) - order.indexOf(b)) });
  }

  function submit() {
    if (petMode && !petId) return setError("Escolha para qual pet é o pacote.");
    if (salePetIncomplete) return setError(`Complete o porte e a pelagem de ${salePet?.name} antes de vender.`);
    const msg = check();
    setError(msg);
    if (msg || !t) return;
    if (mode === "fixed" && (!visits || !checks)) return setError("Confira as datas antes de vender.");
    if (transportCtx && tr.transport !== "nenhum") {
      const trMsg = packageTransportProblem(tr) ?? addressProblem(trAddr, true);
      if (trMsg) return setError(trMsg);
    }
    // 90: resumo antes de vender
    setReview(true);
  }

  /** confirmou o resumo: datas sobrepostas ainda pedem a confirmação delas (75) */
  function proceed() {
    setReview(false);
    if (mode === "fixed" && visits && checks) {
      // 75: datas ocupadas que dá para sobrepor (com serviço marcado)
      const ov = checks.filter((c) => c.issue === "OCUPADO" && c.overlaps && visits[c.idx]?.service_ids.length);
      if (ov.length > 0) {
        setOvConfirm(ov.map((c) => ({ date: visits[c.idx].date, overlaps: c.overlaps! })));
        return;
      }
    }
    sell();
  }

  function sell(overlayDates?: string[]) {
    if (!t) return;
    const m = t.price > 0 ? (method as CashMethod | "pendente") : null;
    const renew = renewEnabled && autoRenew;
    const transport = transportCtx && tr.transport !== "nenhum" ? { transport: tr.transport, fee: tr.fee, address: trAddr } : null;
    start(async () => {
      if (mode === "fixed" && visits) {
        const r = await sellPackageVisits(customerId, t.id, m, toVisits(visits), toRules(), petMode ? petId : null, renew, overlayDates, transport);
        setOvConfirm(null);
        if (!r) return; // demonstração: o servidor redirecionou
        if (!r.ok) return setError(r.error);
        const made = `${r.created} ${r.created === 1 ? "visita agendada" : "visitas agendadas"}`;
        toast.success(r.skipped > 0 ? `Pacote vendido · ${made} · ${r.skipped} sem data` : `Pacote vendido · ${made}`);
      } else {
        const r = await sellPackage(customerId, t.id, m, petMode ? petId : null, renew, transport);
        if (!r) return; // demonstração: o servidor redirecionou
        if (!r.ok) return setError(r.error);
        toast.success(m === "pendente" ? "Pacote vendido · Pagamento pendente" : t.price > 0 ? "Pacote vendido e lançado no caixa" : "Pacote registrado");
      }
      reset();
      onOpenChange(false);
      onSold?.();
    });
  }

  function saleSummary(): { label: string; value: string }[] {
    if (!t) return [];
    const rows: { label: string; value: string }[] = [];
    if (salePet) {
      const size = salePet.size ? templateVariantText({ pet_size: salePet.size as PetSize, pet_coat: null }) : "";
      rows.push({ label: "Pet", value: [salePet.name, size, salePet.coat_type ? `pelagem ${salePet.coat_type.toLowerCase()}` : ""].filter(Boolean).join(" · ") });
    }
    const variant = t.pet_size
      ? ` (${templateVariantText({ pet_size: t.pet_size as PetSize, pet_coat: (t.pet_coat ?? null) as CoatKey | null })})`
      : "";
    rows.push({ label: "Pacote", value: `${t.name}${variant}` });
    rows.push({ label: "Sessões", value: t.services.map((x) => `${x.sessions}× ${x.name}`).join(", ") });
    if (mode === "fixed" && checks) rows.push({ label: "Agenda", value: `${okCount} ${okCount === 1 ? "data marcada" : "datas marcadas"} agora` });
    rows.push(
      trTotal > 0
        ? { label: "Total", value: `${brl(t.price)} + ${brl(trTotal)} de leva e traz = ${brl(t.price + trTotal)}` }
        : { label: "Valor", value: brl(t.price) },
    );
    if (t.price > 0) rows.push({ label: "Pagamento", value: method === "pendente" ? "Pendente (receber depois)" : method ? METHOD_LABEL[method] : "" });
    else if (trTotal > 0) rows.push({ label: "Pagamento", value: "Leva e traz pendente (receber depois)" });
    if (transportCtx && tr.transport !== "nenhum") {
      rows.push({ label: "Leva e traz", value: `${TRANSPORT_LABEL[tr.transport] ?? tr.transport}${moneyNumber(tr.fee) > 0 ? ` · ${brl(moneyNumber(tr.fee))} × ${saleVisits}` : " · isento de taxa"}` });
    }
    if (renewEnabled && autoRenew) rows.push({ label: "Renovação", value: "Automática ao fim do ciclo" });
    return rows;
  }

  // contador por serviço: marcadas nas datas × saldo do pacote
  const marked = visits ? markedCount(visits) : {};
  const counters = t ? t.services.map((s) => ({ ...s, left: Math.max(s.sessions - (marked[s.id] ?? 0), 0) })) : [];
  const leftovers = counters.filter((s) => s.left > 0);
  // 108: visitas do pacote (com data + as que faltam marcar) e o leva e traz que soma no total
  const saleVisits =
    mode === "fixed" && visits
      ? visits.filter((v) => v.service_ids.length > 0).length + Math.max(0, ...counters.map((s) => s.left))
      : Math.max(0, ...(t?.services.map((x) => x.sessions) ?? []));
  const trTotal = transportCtx && tr.transport !== "nenhum" && moneyNumber(tr.fee) > 0 ? Math.round(moneyNumber(tr.fee) * saleVisits * 100) / 100 : 0;
  const issueOf = (i: number) => checks?.find((c) => c.idx === i)?.issue ?? null;
  const withServices = visits?.filter((v) => v.service_ids.length > 0).length ?? 0;
  const okCount = checks?.filter((c) => !c.issue).length ?? 0;
  const overlapOf = (i: number) => checks?.find((c) => c.idx === i)?.overlaps ?? null;
  const issueCount = checks?.filter((c) => c.issue && !c.overlaps).length ?? 0;

  return (
    <>
    <ConfirmDialog
      open={review}
      onOpenChange={setReview}
      title="Conferir venda"
      description={
        <span className="block space-y-1.5 text-left">
          {saleSummary().map((r) => (
            <span key={r.label} className="flex gap-2 text-sm">
              <span className="w-24 shrink-0 text-muted-foreground">{r.label}</span>
              <span className="min-w-0 break-words font-medium text-foreground">{r.value}</span>
            </span>
          ))}
        </span>
      }
      confirmLabel="Confirmar venda"
      cancelLabel="Voltar e corrigir"
      pending={pending}
      onConfirm={proceed}
      testId="resumo-venda-pacote"
    />
    <OverlapConfirmDialog
      open={!!ovConfirm}
      onOpenChange={(o) => !o && setOvConfirm(null)}
      items={ovConfirm ?? []}
      pending={pending}
      onConfirm={() => sell(Array.from(new Set((ovConfirm ?? []).map((d) => d.date))))}
    />
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-h-[92svh] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl">Vender pacote <Ajuda id="vender-pacote" className="-ml-2" /></DialogTitle>
          <DialogDescription>Pagamento presencial. O valor total entra no caixa uma vez, agora.</DialogDescription>
        </DialogHeader>

        <div className="min-w-0 space-y-4">
          {petMode && (
            <div className="space-y-1.5" data-testid="vender-pacote-pet">
              <Label className="flex items-center gap-1.5"><PawPrint className="h-4 w-4 text-primary" /> Para qual pet?</Label>
              {(pets ?? []).length === 0 ? (
                <p className="rounded-xl bg-secondary p-3 text-sm">
                  Cadastre o pet na ficha do tutor antes de vender o pacote.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {petList.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={petId === p.id}
                      onClick={() => setPetId(p.id)}
                      className={cn(
                        "min-h-11 rounded-full border px-4 text-sm font-medium",
                        petId === p.id ? "border-primary bg-primary text-primary-foreground" : "bg-white",
                      )}
                      data-testid="btn-pacote-pet"
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              )}
              {salePet && salePetIncomplete && (
                <PetCompleteBlock
                  pet={salePet}
                  onDone={(size, coatType) => setCompletedPets((m) => ({ ...m, [salePet.id]: { size, coat_type: coatType } }))}
                />
              )}
            </div>
          )}
          <div className="space-y-1.5">
            <Label>Pacote</Label>
            <Select value={templateId} onValueChange={chooseTemplate}>
              <SelectTrigger className="h-11" data-testid="select-vender-pacote"><SelectValue placeholder="Escolha o pacote" /></SelectTrigger>
              <SelectContent className="max-h-64">
                {shownTemplates.map((x) => (
                  <SelectItem key={x.id} value={x.id}>
                    {x.name}
                    {x.pet_size ? ` (${templateVariantText({ pet_size: x.pet_size as PetSize, pet_coat: (x.pet_coat ?? null) as CoatKey | null })})` : ""}
                    {" · "}
                    {brl(x.price)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {hiddenBySize > 0 && (
              <button
                type="button"
                className="tap-target text-xs text-primary underline-offset-2 hover:underline"
                onClick={() => setAllSizes(true)}
                data-testid="btn-pacotes-outros-portes"
              >
                Ver também {hiddenBySize} {hiddenBySize === 1 ? "pacote" : "pacotes"} de outros portes
              </button>
            )}
            {t && (
              <p className="text-xs text-muted-foreground">
                {t.contents || `${t.sessions} sessões`} · {t.validity_days ? `validade de ${t.validity_days} dias a partir de hoje` : "sem validade"}
              </p>
            )}
          </div>

          {t && t.price > 0 && (
            <div className="space-y-1.5">
              <Label>Forma de pagamento</Label>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(METHOD_LABEL) as CashMethod[]).map((m) => (
                  <Button
                    key={m}
                    type="button"
                    variant={method === m ? "default" : "outline"}
                    className="h-11"
                    onClick={() => setMethod(m)}
                    data-testid={`btn-pacote-forma-${m}`}
                  >
                    {METHOD_LABEL[m]}
                  </Button>
                ))}
                {/* 49: pacote vendido e já usável, com Pagamento pendente */}
                <Button
                  type="button"
                  variant={method === "pendente" ? "default" : "outline"}
                  className="col-span-2 h-11"
                  onClick={() => setMethod("pendente")}
                  data-testid="btn-pacote-forma-depois"
                >
                  Escolher depois
                </Button>
              </div>
              {method === "pendente" && (
                <p className="text-xs text-muted-foreground">
                  O pacote já pode ser usado e fica com <strong>Pagamento pendente</strong> até você registrar o pagamento.
                </p>
              )}
            </div>
          )}

          {t && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1">
                <Label>Como agendar</Label>
                <Ajuda id="datas-fixas" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={mode === "free" ? "default" : "outline"}
                  className="h-11"
                  onClick={() => chooseMode("free")}
                  data-testid="btn-pacote-modo-livre"
                >
                  Livre
                </Button>
                <Button
                  type="button"
                  variant={mode === "fixed" ? "default" : "outline"}
                  className="h-11"
                  onClick={() => chooseMode("fixed")}
                  disabled={professionals.length === 0}
                  data-testid="btn-pacote-modo-datas"
                >
                  <CalendarDays className="mr-1.5 h-4 w-4" /> Datas fixas
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                {mode === "free"
                  ? "A cliente marca cada sessão quando quiser."
                  : "As visitas já ficam na agenda. Você escolhe quais serviços vão em cada data; o que sobrar fica no saldo."}
              </p>
            </div>
          )}

          {t && mode === "fixed" && (
            <div className="space-y-3">
              {rules.map((r, i) => {
                const pro = professionals.find((p) => p.id === r.professional_id);
                return (
                  <div key={r.key} className="min-w-0 space-y-3 rounded-xl border p-3" data-testid={`regra-pacote-${i}`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold">Regra {i + 1}</p>
                      {rules.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="tap-target text-muted-foreground"
                          onClick={() => {
                            clearPlan();
                            setRules((list) => list.filter((x) => x.key !== r.key));
                          }}
                          data-testid={`btn-remover-regra-${i}`}
                        >
                          <Trash2 className="h-4 w-4" /> <span className="sr-only">Remover regra</span>
                        </Button>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label>Profissional</Label>
                      <Select value={r.professional_id} onValueChange={(v) => update(r.key, { professional_id: v })}>
                        <SelectTrigger className="h-11" data-testid={`select-regra-profissional-${i}`}><SelectValue placeholder="Escolha" /></SelectTrigger>
                        <SelectContent className="max-h-64">
                          {professionals.map((p) => (
                            <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label>Serviços na mesma visita</Label>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {t.services.map((s) => {
                          const can = proDoes(pro, s.id);
                          return (
                            <label
                              key={s.id}
                              className={cn(
                                "flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border px-3 text-sm",
                                !can && "cursor-not-allowed opacity-50"
                              )}
                            >
                              <input
                                type="checkbox"
                                className="h-5 w-5 shrink-0 accent-primary"
                                disabled={!can}
                                checked={r.service_ids.includes(s.id)}
                                onChange={(e) =>
                                  update(r.key, {
                                    service_ids: e.target.checked ? [...r.service_ids, s.id] : r.service_ids.filter((x) => x !== s.id),
                                  })
                                }
                                data-testid={`check-regra-servico-${i}-${s.id}`}
                              />
                              <span className="min-w-0 truncate">
                                {s.name} <span className="text-muted-foreground">· {s.sessions}×</span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="min-w-0 space-y-1.5">
                        <Label htmlFor={`regra-data-${r.key}`}>1ª data</Label>
                        <Input
                          id={`regra-data-${r.key}`}
                          type="date"
                          className="h-11"
                          min={todaySP()}
                          value={r.start_date}
                          onChange={(e) => update(r.key, { start_date: e.target.value })}
                          data-testid={`input-regra-data-${i}`}
                        />
                      </div>
                      <div className="min-w-0 space-y-1.5">
                        <Label htmlFor={`regra-hora-${r.key}`}>Horário</Label>
                        <Input
                          id={`regra-hora-${r.key}`}
                          type="time"
                          step={300}
                          className="h-11"
                          value={r.time}
                          onChange={(e) => update(r.key, { time: e.target.value.slice(0, 5) })}
                          data-testid={`input-regra-hora-${i}`}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="min-w-0 space-y-1.5">
                        <Label>Frequência</Label>
                        <Select value={r.frequency} onValueChange={(v) => update(r.key, { frequency: v as RuleDraft["frequency"] })}>
                          <SelectTrigger className="h-11" data-testid={`select-regra-frequencia-${i}`}><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {(Object.keys(FREQUENCY_LABEL) as RuleDraft["frequency"][]).map((f) => (
                              <SelectItem key={f} value={f}>{FREQUENCY_LABEL[f]}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="min-w-0 space-y-1.5">
                        <Label htmlFor={`regra-qtd-${r.key}`}>Visitas</Label>
                        <Input
                          id={`regra-qtd-${r.key}`}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={52}
                          className="h-11"
                          value={r.count}
                          onChange={(e) => update(r.key, { count: Math.trunc(Number(e.target.value) || 0) })}
                          data-testid={`input-regra-quantidade-${i}`}
                        />
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="link"
                      className="h-11 px-0"
                      onClick={() => update(r.key, { count: fillCount(r, rules) })}
                      data-testid={`btn-regra-preencher-${i}`}
                    >
                      Preencher até o saldo
                    </Button>
                  </div>
                );
              })}

              {rules.length < 10 && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-full"
                  onClick={() => {
                    clearPlan();
                    setRules([...rules, newRule(rules)]);
                  }}
                  data-testid="btn-adicionar-regra"
                >
                  <Plus className="mr-1.5 h-4 w-4" /> Adicionar regra
                </Button>
              )}

              <Button type="button" variant="secondary" className="h-11 w-full" disabled={pending} onClick={generate} data-testid="btn-ver-datas-pacote">
                {pending && !visits ? <Loader2 className="h-4 w-4 animate-spin" /> : visits ? "Gerar as datas de novo" : "Gerar datas"}
              </Button>

              {visits && t && (
                <div className="space-y-3" data-testid="previa-datas-pacote">
                  {/* contador por serviço: não deixa marcar além do saldo */}
                  <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2" data-testid="contador-servicos-pacote">
                    {counters.map((s) => (
                      <li key={s.id} className="rounded-xl bg-secondary/50 px-3 py-2 text-sm">
                        <span className="block truncate font-medium">{s.name}</span>
                        <span className={cn("text-muted-foreground", s.left === 0 && "text-green-700")}>
                          {s.left} de {s.sessions} restantes
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-muted-foreground">
                    Sugestão espalhando os serviços entre as datas. Marque ou desmarque à vontade; mais de um serviço na mesma
                    data vira uma visita só.{expires && ` Vale até ${br(expires)}.`}
                  </p>

                  <ol className="space-y-2">
                    {visits.map((v, i) => {
                      const pro = professionals.find((p) => p.id === v.professional_id);
                      const late = !!expires && v.date > expires;
                      const issue = issueOf(i);
                      return (
                        <li
                          key={v.key}
                          className={cn(
                            "min-w-0 space-y-2 rounded-xl border p-3 text-sm",
                            issue && "border-amber-300 bg-amber-50/60",
                            v.service_ids.length === 0 && "bg-secondary/30"
                          )}
                          data-testid={`data-pacote-${i}`}
                        >
                          <div className="flex items-start gap-2">
                            {checks && v.service_ids.length > 0 ? (
                              issue ? (
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                              ) : (
                                <Check className="mt-0.5 h-4 w-4 shrink-0 text-green-700" />
                              )
                            ) : (
                              <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                            )}
                            <p className="min-w-0 flex-1">
                              <span className="font-semibold">
                                {weekday(v.date)} {br(v.date)} às {v.time}
                              </span>
                              {pro && <span className="text-muted-foreground"> · {pro.name}</span>}
                            </p>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="tap-target -my-1 shrink-0 text-muted-foreground"
                              onClick={() =>
                                setVisits((list) => (list ?? []).map((x) => (x.key === v.key ? { ...x, editing: !x.editing } : x)))
                              }
                              aria-label={`Trocar dia ou horário de ${br(v.date)}`}
                              data-testid={`btn-trocar-data-pacote-${i}`}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                          </div>

                          {v.editing && (
                            <div className="grid grid-cols-2 gap-2">
                              <Input
                                type="date"
                                className="h-11"
                                min={todaySP()}
                                max={expires ?? undefined}
                                value={v.date}
                                onChange={(e) => e.target.value && patchVisit(v.key, { date: e.target.value })}
                                aria-label="Dia desta data"
                                data-testid={`input-data-pacote-${i}`}
                              />
                              <Input
                                type="time"
                                step={300}
                                className="h-11"
                                value={v.time}
                                onChange={(e) => e.target.value && patchVisit(v.key, { time: e.target.value.slice(0, 5) })}
                                aria-label="Horário desta data"
                                data-testid={`input-hora-pacote-${i}`}
                              />
                            </div>
                          )}

                          {late ? (
                            <p className="text-xs text-amber-800">
                              Depois da validade do pacote ({br(expires!)}): esta data não entra. Troque o dia ou deixe sem serviço.
                            </p>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {t.services.map((s) => {
                                const on = v.service_ids.includes(s.id);
                                const left = counters.find((c) => c.id === s.id)?.left ?? 0;
                                const can = proDoes(pro, s.id);
                                const disabled = !on && (!can || left <= 0);
                                return (
                                  <label
                                    key={s.id}
                                    className={cn(
                                      "flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border bg-white px-3",
                                      on && "border-primary",
                                      disabled && "cursor-not-allowed opacity-50"
                                    )}
                                    title={!can ? `${pro?.name ?? "O profissional"} não faz ${s.name}` : undefined}
                                  >
                                    <input
                                      type="checkbox"
                                      className="h-5 w-5 shrink-0 accent-primary"
                                      checked={on}
                                      disabled={disabled}
                                      onChange={(e) => toggleVisitService(v, s.id, e.target.checked)}
                                      data-testid={`check-data-pacote-${i}-${s.id}`}
                                    />
                                    {s.name}
                                  </label>
                                );
                              })}
                            </div>
                          )}

                          {v.service_ids.length === 0 && !late && (
                            <p className="text-xs text-muted-foreground">Sem serviço marcado: esta data não será criada.</p>
                          )}
                          {issue && v.service_ids.length > 0 && overlapOf(i) ? (
                            // 75: ocupada, mas dá para agendar por cima (confirmação na venda)
                            <p className="flex items-start gap-1.5 text-xs text-amber-800" data-testid={`sobrepoe-pacote-${i}`}>
                              <Layers2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              <span>
                                Sobrepõe {overlapOf(i)!.map((o) => `${o.customer} (${o.start}–${o.end})`).join(", ")}. Ao vender, o sistema pergunta se agenda por cima.
                              </span>
                            </p>
                          ) : issue && v.service_ids.length > 0 && (
                            <p className="text-xs text-amber-800">
                              {SKIP_REASON[issue] ?? issue} — toque no lápis para trocar só esta data. Se ficar assim, ela é pulada.
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ol>

                  {!checks && (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 w-full"
                      disabled={pending || withServices === 0}
                      onClick={() => runCheck(visits)}
                      data-testid="btn-conferir-datas-pacote"
                    >
                      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Conferir horários"}
                    </Button>
                  )}

                  {leftovers.length > 0 && (
                    <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900" data-testid="aviso-sobra-pacote">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        {leftovers.map((s) => `${s.left} ${s.name.toLowerCase()}`).join(" e ")} sem data. Fica no saldo para agendar depois.
                      </span>
                    </p>
                  )}
                  {checks && issueCount > 0 && (
                    <p className="text-xs text-amber-800">
                      {issueCount} {issueCount === 1 ? "data com problema será pulada" : "datas com problema serão puladas"} (a sessão fica no saldo).
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {t && transportCtx && petMode && (
            <div className="space-y-2 rounded-xl border p-3" data-testid="vender-pacote-leva-traz">
              <div className="flex items-center gap-1">
                <Label className="flex items-center gap-1.5"><Car className="h-4 w-4 text-primary" /> Leva e traz fixo (opcional)</Label>
                <Ajuda id="leva-traz-pacote" />
              </div>
              <PackageTransportFields
                value={tr}
                onChange={setTr}
                address={trAddr}
                onAddress={setTrAddr}
                districts={transportCtx.districts}
                sessions={saleVisits}
                price={t.price}
                testPrefix="venda"
              />
            </div>
          )}

          {t && renewEnabled && (
            <div className="flex items-start justify-between gap-3 rounded-xl border p-3" data-testid="vender-pacote-renovar">
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <Label htmlFor="sale-renew">Renovar automaticamente</Label>
                  <Ajuda id="renovacao-automatica" />
                </div>
                <p className="text-xs text-muted-foreground">
                  {mode === "fixed"
                    ? "Ao concluir a última sessão, nasce o próximo pacote com as datas seguintes já marcadas e o pagamento pendente."
                    : "Ao concluir a última sessão, nasce o próximo pacote com o pagamento pendente (as sessões ficam para agendar)."}
                </p>
              </div>
              <Switch
                id="sale-renew"
                className="tap-target mt-1"
                checked={autoRenew}
                onCheckedChange={setAutoRenew}
                data-testid="switch-vender-pacote-renovar"
              />
            </div>
          )}

          {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-destructive">{error}</p>}

          <Button
            className="h-12 w-full text-base"
            disabled={pending || (mode === "fixed" && (!visits || !checks || okCount === 0))}
            onClick={submit}
            data-testid="btn-confirmar-venda-pacote"
          >
            {pending && (mode === "free" || checks) ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : mode === "fixed" && t ? (
              !visits
                ? "Gere as datas para vender"
                : !checks
                  ? "Confira os horários para vender"
                  : `Vender e agendar ${okCount} · ${brl(t.price + trTotal)}`
            ) : t ? (
              `Revisar venda · ${brl(t.price + trTotal)}`
            ) : (
              "Confirmar venda"
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}
