"use client";

// 99 — Visita com vários pets do mesmo tutor (banho e tosa).
// mode "visit": cabeçalho da visita na lista do Dia (remarcar, concluir e cancelar
// todos juntos, + outro pet). mode "single": só “+ Outro pet do tutor” no card.
// Use sempre com key pelo id do agendamento (estado não pode ficar preso à posição).
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, CheckCheck, Loader2, PawPrint, Plus, XCircle } from "lucide-react";
import { toast } from "sonner";
import {
  addPetToVisit,
  cancelVisit,
  completeVisit,
  listVisitRescheduleSlots,
  rescheduleVisit,
  visitAddOptions,
  type VisitAddOptions,
  type VisitSlot,
} from "@/app/admin/(painel)/agenda/actions";
import { Ajuda } from "@/components/ajuda";
import { useConfirm } from "@/components/use-confirm";
import { usePlanFlags } from "@/components/admin/plan-flags";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { brl, duration, longDate } from "@/lib/format";
import { tutorHref } from "@/lib/pets";
import { cn } from "@/lib/utils";

export function VisitActions({
  mode,
  bookingId,
  customerId,
  date,
  today,
  petNames,
  canComplete = false,
}: {
  mode: "visit" | "single";
  /** 1º pet da visita (ou o agendamento do card) */
  bookingId: string;
  customerId: string | null;
  date: string;
  today: string;
  petNames: string[];
  /** plano com caixa: “Concluir todos” deixa o pagamento para o “Receber” do tutor */
  canComplete?: boolean;
}) {
  const router = useRouter();
  const { readOnly } = usePlanFlags();
  const [pending, start] = useTransition();
  const [ask, confirmDialog] = useConfirm();
  const [moveOpen, setMoveOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  if (readOnly) return null;
  const names = petNames.length > 1 ? `${petNames.slice(0, -1).join(", ")} e ${petNames[petNames.length - 1]}` : petNames[0] ?? "";

  function cancelAll() {
    start(async () => {
      const ok = await ask(`Cancelar a visita inteira (${names})? Para cancelar só um pet, use o card dele.`, {
        title: "Cancelar a visita",
        confirmLabel: "Cancelar todos",
        cancelLabel: "Voltar",
        destructive: true,
        testId: `confirmar-cancelar-visita-${bookingId}`,
      });
      if (!ok) return;
      const r = await cancelVisit(bookingId);
      if (!r) return; // demonstração
      if (r.ok) toast.success(r.count === 1 ? "Agendamento cancelado" : `${r.count} pets cancelados`);
      else toast.error(r.error);
    });
  }

  function completeAll() {
    start(async () => {
      const ok = await ask(
        `Concluir ${names}? O pagamento fica para depois e você recebe tudo de uma vez em “Em aberto”, na ficha do tutor.`,
        { title: "Concluir todos", confirmLabel: "Concluir todos", cancelLabel: "Voltar", testId: `confirmar-concluir-visita-${bookingId}` }
      );
      if (!ok) return;
      const r = await completeVisit(bookingId);
      if (!r) return;
      if (!r.ok) return void toast.error(r.error);
      toast.success(`${r.count} ${r.count === 1 ? "pet concluído" : "pets concluídos"}. Receba tudo junto na ficha do tutor.`);
      if (r.customerId) router.push(tutorHref(r.customerId));
    });
  }

  return (
    <>
      {mode === "visit" ? (
        <div className="flex flex-wrap gap-2" data-testid={`acoes-visita-${bookingId}`}>
          <Button size="sm" variant="outline" className="tap-target" onClick={() => setMoveOpen(true)} disabled={pending} data-testid={`btn-remarcar-visita-${bookingId}`}>
            <CalendarClock className="mr-1.5 h-4 w-4" /> Remarcar visita
          </Button>
          {canComplete && date <= today && (
            <Button size="sm" variant="outline" className="tap-target" onClick={completeAll} disabled={pending} data-testid={`btn-concluir-visita-${bookingId}`}>
              <CheckCheck className="mr-1.5 h-4 w-4" /> Concluir todos
            </Button>
          )}
          <Button size="sm" variant="outline" className="tap-target" onClick={() => setAddOpen(true)} disabled={pending} data-testid={`btn-mais-pet-visita-${bookingId}`}>
            <Plus className="mr-1.5 h-4 w-4" /> Pet nesta visita
          </Button>
          <Button size="sm" variant="ghost" className="tap-target text-destructive hover:text-destructive" onClick={cancelAll} disabled={pending} data-testid={`btn-cancelar-visita-${bookingId}`}>
            <XCircle className="mr-1.5 h-4 w-4" /> Cancelar visita
          </Button>
          <Ajuda id="visita-varios-pets" className="-my-1" />
        </div>
      ) : (
        <Button size="sm" variant="outline" className="tap-target" onClick={() => setAddOpen(true)} data-testid={`btn-mais-pet-${bookingId}`}>
          <PawPrint className="mr-1.5 h-4 w-4" /> Outro pet do tutor
        </Button>
      )}

      {moveOpen && (
        <MoveVisitDialog bookingId={bookingId} names={names} initialDate={date < today ? today : date} today={today} onClose={() => setMoveOpen(false)} />
      )}
      {addOpen && (
        <AddPetDialog bookingId={bookingId} customerId={customerId} onClose={() => setAddOpen(false)} />
      )}
      {confirmDialog}
    </>
  );
}

/** Remarcar a visita inteira: horários em que todos cabem em sequência */
export function MoveVisitDialog({
  bookingId,
  names,
  initialDate,
  today,
  onClose,
}: {
  bookingId: string;
  names: string;
  initialDate: string;
  today: string;
  onClose: () => void;
}) {
  const [pending, start] = useTransition();
  const [date, setDate] = useState(initialDate);
  const [slots, setSlots] = useState<VisitSlot[] | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [time, setTime] = useState("");
  const [proId, setProId] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setSlots(null);
    setTime("");
    setError(null);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    listVisitRescheduleSlots(bookingId, date).then((r) => {
      if (!alive || !r) return;
      if (r.ok) {
        setSlots(r.slots);
        setTotal(r.totalMin);
      } else {
        setSlots([]);
        setError(r.error);
      }
    });
    return () => {
      alive = false;
    };
  }, [bookingId, date]);

  const slot = slots?.find((s) => s.time === time) ?? null;

  function pick(s: VisitSlot) {
    setTime(s.time);
    setProId((cur) => (s.professionals.some((p) => p.id === cur) ? cur : s.professionals[0]?.id ?? ""));
  }

  function save() {
    if (!slot || !proId) return;
    start(async () => {
      const r = await rescheduleVisit({ bookingId, professionalId: proId, date, time });
      if (!r) return;
      if (!r.ok) return setError(r.error);
      toast.success(`Visita remarcada: ${longDate(date)}, ${r.time}–${r.end} com ${r.professional}`);
      onClose();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg" data-testid={`dialog-remarcar-visita-${bookingId}`}>
        <DialogHeader>
          <DialogTitle>Remarcar a visita</DialogTitle>
          <DialogDescription>
            {names}: todos mudam juntos, um depois do outro, com o mesmo profissional
            {total ? ` (${duration(total)} no total)` : ""}. Para mudar só um pet, use “Remarcar” no card dele.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={`data-visita-${bookingId}`}>Data</Label>
            <Input
              id={`data-visita-${bookingId}`}
              type="date"
              min={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-11"
              data-testid="input-data-remarcar-visita"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Horário</Label>
            {slots === null ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Buscando horários…
              </p>
            ) : slots.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum horário em que todos os pets cabem nesse dia.</p>
            ) : (
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                {slots.map((s) => (
                  <button
                    key={s.time}
                    type="button"
                    onClick={() => pick(s)}
                    className={cn(
                      "h-11 rounded-lg border text-sm font-medium tabular-nums",
                      time === s.time ? "border-primary bg-primary text-primary-foreground" : "bg-white hover:border-primary"
                    )}
                    data-testid={`slot-visita-${s.time.replace(":", "")}`}
                  >
                    {s.time}
                  </button>
                ))}
              </div>
            )}
          </div>
          {slot && slot.professionals.length > 1 && (
            <div className="space-y-1.5">
              <Label>Profissional</Label>
              <Select value={proId} onValueChange={setProId}>
                <SelectTrigger className="h-11" data-testid="select-profissional-visita">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {slot.professionals.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" className="h-11" onClick={onClose}>
              Voltar
            </Button>
            <Button className="h-11" onClick={save} disabled={!slot || !proId || pending} data-testid="btn-confirmar-remarcar-visita">
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Remarcar todos
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Outro pet do tutor no fim da visita (mesmo profissional) */
function AddPetDialog({ bookingId, customerId, onClose }: { bookingId: string; customerId: string | null; onClose: () => void }) {
  const [pending, start] = useTransition();
  const [opts, setOpts] = useState<VisitAddOptions | null>(null);
  const [petId, setPetId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    visitAddOptions(bookingId).then((r) => {
      if (!alive || !r) return;
      if (r.ok) setOpts(r.options);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [bookingId]);

  const svc = opts?.services.find((s) => s.id === serviceId);

  function save() {
    if (!petId || !serviceId) return;
    start(async () => {
      const r = await addPetToVisit({ bookingId, petId, serviceId });
      if (!r) return;
      if (!r.ok) return setError(r.error);
      toast.success(`Pet incluído na visita, às ${r.time}`);
      onClose();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md" data-testid={`dialog-mais-pet-${bookingId}`}>
        <DialogHeader>
          <DialogTitle>Outro pet do tutor</DialogTitle>
          <DialogDescription>
            {opts
              ? `Entra às ${opts.at}, logo depois do último pet, com ${opts.professional}. O tutor recebe um lembrete só.`
              : "Carregando…"}
          </DialogDescription>
        </DialogHeader>
        {opts && (
          <div className="space-y-4">
            {opts.pets.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Todos os pets deste tutor já estão na visita.{" "}
                {customerId && (
                  <a className="font-medium text-primary underline" href={tutorHref(customerId)}>
                    Cadastrar outro pet na ficha
                  </a>
                )}
              </p>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label>Pet</Label>
                  <Select value={petId} onValueChange={setPetId}>
                    <SelectTrigger className="h-11" data-testid="select-pet-visita">
                      <SelectValue placeholder="Escolha o pet" />
                    </SelectTrigger>
                    <SelectContent>
                      {opts.pets.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Serviço</Label>
                  <Select value={serviceId} onValueChange={setServiceId}>
                    <SelectTrigger className="h-11" data-testid="select-servico-visita">
                      <SelectValue placeholder="Escolha o serviço" />
                    </SelectTrigger>
                    <SelectContent>
                      {opts.services.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {svc && (
                    <p className="text-xs text-muted-foreground">
                      {duration(svc.duration_min)}
                      {Number(svc.price) > 0 ? ` · ${brl(svc.price)}` : ""}. O valor e o tempo do porte do pet entram ao salvar.
                    </p>
                  )}
                </div>
              </>
            )}
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" className="h-11" onClick={onClose}>
                Voltar
              </Button>
              <Button className="h-11" onClick={save} disabled={!petId || !serviceId || pending} data-testid="btn-confirmar-mais-pet">
                {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Incluir na visita
              </Button>
            </div>
          </div>
        )}
        {!opts && error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
