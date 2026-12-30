"use client";

import { Ajuda } from "@/components/ajuda";
import { useEffect, useState, useTransition } from "react";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { AlertTriangle, CalendarDays, CheckCircle2, Layers2, Loader2, Lock, MessageCircle } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { countFollowingSessions, listRescheduleSlots, rescheduleBooking, rescheduleFollowing, rescheduleOverlay, type FollowingSkip } from "@/app/admin/(painel)/agenda/actions";
import { OverlayPreview } from "@/components/admin/agenda/overlay-preview";
import type { AgendaBooking } from "@/components/admin/agenda/booking-actions";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { longDate, whatsappLink } from "@/lib/format";
import { rescheduleMessage } from "@/lib/messages";
import { LOCKED_FEATURES, minPlanLabel } from "@/lib/plan-features";
import { cn } from "@/lib/utils";

/** serviceIds null = faz todos os serviços (sem vínculos cadastrados) */
export type ProOption = { id: string; name: string; serviceIds: string[] | null };

export function RescheduleDialog({
  open,
  onOpenChange,
  booking: b,
  businessName,
  professionals,
  canChooseProfessional,
  canFit = true,
  canOverlay = false,
  today,
  defaultScope = "one",
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  booking: AgendaBooking;
  businessName: string;
  professionals: ProOption[];
  /** matriz e recepção: trocam o profissional e podem encaixar */
  canChooseProfessional: boolean;
  /** 67: encaixe nos planos Profissional e Equipe (Grátis e Básico: cadeado com link para Assinatura) */
  canFit?: boolean;
  /** 50/51: matriz, recepção e profissional (na própria agenda) remarcam como encaixe sobreposto */
  canOverlay?: boolean;
  today: string;
  /** 87: “following” = abre em “Esta e as próximas” (horário fixo do pacote) */
  defaultScope?: "one" | "following";
}) {
  const [pending, start] = useTransition();
  // 87: sessões depois desta (mesma série ou pacote); null = ainda contando
  const [following, setFollowing] = useState<number | null>(null);
  // sessão de pacote/série (o servidor confere também o pacote ligado pelos serviços)
  const [inGroup, setInGroup] = useState(!!b.series_id || !!b.customer_package_id);
  const [scope, setScope] = useState<"one" | "following">(defaultScope);
  const [result, setResult] = useState<{ moved: number; skipped: FollowingSkip[] } | null>(null);
  const [calOpen, setCalOpen] = useState(false);
  const [professionalId, setProfessionalId] = useState(b.professional_id);
  const [date, setDate] = useState(b.booking_date);
  const [time, setTime] = useState("");
  const [fit, setFit] = useState(false);
  const [fitTime, setFitTime] = useState("");
  // encaixe sobreposto (50): por cima de outro atendimento do mesmo profissional
  const [overlay, setOverlay] = useState(false);
  const [ovTime, setOvTime] = useState("");
  const [ovOk, setOvOk] = useState(false);
  const [slots, setSlots] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ date: string; time: string; professional: string } | null>(null);
  const [loadedFor, setLoadedFor] = useState<boolean>(false);

  // abre sempre a partir do agendamento atual
  if (open && !loadedFor) {
    setLoadedFor(true);
    setProfessionalId(b.professional_id);
    setDate(b.booking_date < today ? today : b.booking_date);
    setTime("");
    setFit(false);
    setFitTime("");
    // sobreposto abre já no modo sobreposto (remarcar comum o tornaria normal)
    setOverlay(!!b.overlay && canOverlay);
    setOvTime("");
    setOvOk(false);
    setError(null);
    setDone(null);
    setScope(defaultScope);
    setFollowing(null);
    setInGroup(!!b.series_id || !!b.customer_package_id);
    setResult(null);
  }
  if (!open && loadedFor) setLoadedFor(false);

  // 87: conta as próximas sessões (pacote ligado pelo agendamento ou pelos serviços, ou série)
  useEffect(() => {
    if (!open) return;
    let alive = true;
    countFollowingSessions(b.id)
      .then((r) => {
        if (!alive || !r) return;
        setInGroup(r.inGroup);
        setFollowing(r.count);
      })
      .catch(() => alive && setFollowing(0));
    return () => {
      alive = false;
    };
  }, [open, b.id]);
  // sessão de pacote ou de série: a escolha aparece sempre (sem próximas, só explica)
  const canFollow = !!following && following > 0 && !overlay;
  const applyAll = canFollow && scope === "following";

  const pros = professionals.filter((p) => !b.service_id || !p.serviceIds || p.serviceIds.includes(b.service_id));

  // horários livres do profissional escolhido no dia
  useEffect(() => {
    if (!open || done || !professionalId) return;
    let alive = true;
    setError(null);
    setSlots(null);
    setTime("");
    listRescheduleSlots(b.id, professionalId, date).then((r) => {
      if (!alive || !r) return;
      if (r.ok) setSlots(r.slots);
      else {
        setSlots([]);
        setError(r.error);
      }
    });
    return () => {
      alive = false;
    };
  }, [open, done, b.id, professionalId, date]);

  const chosen = overlay ? ovTime : fit ? fitTime : time;

  function save() {
    setError(null);
    if (!/^\d{2}:\d{2}$/.test(chosen)) return setError("Escolha o horário.");
    start(async () => {
      if (applyAll) {
        const r = await rescheduleFollowing({ bookingId: b.id, professionalId, date, time: chosen, fit });
        if (!r) return; // demonstração: o servidor redirecionou
        if (!r.ok) return setError(r.error);
        toast.success(r.moved > 0 ? `Remarcado · esta e mais ${r.moved} ${r.moved === 1 ? "sessão" : "sessões"}` : "Agendamento remarcado");
        setResult({ moved: r.moved, skipped: r.skipped });
        setDone({ date: r.date, time: r.time, professional: r.professional });
        return;
      }
      const r = overlay
        ? await rescheduleOverlay({ bookingId: b.id, professionalId, date, time: chosen })
        : await rescheduleBooking({ bookingId: b.id, professionalId, date, time: chosen, fit });
      if (!r) return; // demonstração: o servidor redirecionou
      if (r.ok) {
        toast.success("Agendamento remarcado");
        setDone({ date: r.date, time: r.time, professional: r.professional });
      } else setError(r.error);
    });
  }

  const wa = done
    ? whatsappLink(
        b.customer_phone,
        rescheduleMessage(
          { ...b, booking_date: done.date, start_time: done.time, professional_name: done.professional },
          businessName
        ),
        b.customer_phone_country
      )
    : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl">{done ? "Remarcado" : "Remarcar"} {!done && <Ajuda id="remarcar" className="-ml-2" />}</DialogTitle>
          <DialogDescription>
            {b.service_name} de {b.customer_name} · hoje em {longDate(b.booking_date)}, às {b.start_time.slice(0, 5)}
          </DialogDescription>
        </DialogHeader>

        {done ? (
          <div className="space-y-4" data-testid="remarcar-concluido">
            <p className="flex items-start gap-2 rounded-xl bg-green-50 p-3 text-sm text-green-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Novo horário: <strong className="first-letter:uppercase">{longDate(done.date)}</strong>, às {done.time}, com {done.professional}.
                {result && result.moved > 0 && (
                  <span className="block">
                    E mais {result.moved} {result.moved === 1 ? "sessão seguinte" : "sessões seguintes"}, no mesmo horário.
                  </span>
                )}
              </span>
            </p>
            {result && result.skipped.length > 0 && (
              <div className="space-y-1 rounded-xl bg-amber-50 p-3 text-sm text-amber-900" data-testid="remarcar-proximas-puladas">
                <p className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  {result.skipped.length === 1 ? "1 sessão ficou como estava:" : `${result.skipped.length} sessões ficaram como estavam:`}
                </p>
                <ul className="space-y-0.5 text-xs">
                  {result.skipped.map((s) => (
                    <li key={`${s.date}-${s.time}`}>
                      {s.date.split("-").reverse().join("/")} às {s.time} (iria para {s.newDate.split("-").reverse().join("/")}) — {s.reason}
                    </li>
                  ))}
                </ul>
                <p className="text-xs">Remarque essas sessões uma a uma, se precisar.</p>
              </div>
            )}
            {wa && (
              <Button asChild className="h-12 w-full bg-whatsapp text-base text-white hover:bg-whatsapp-hover">
                <a href={wa} target="_blank" rel="noopener noreferrer" data-testid={`btn-avisar-remarcacao-${b.id}`}>
                  <MessageCircle className="mr-1.5 h-4 w-4" /> Avisar cliente no WhatsApp
                </a>
              </Button>
            )}
            <Button variant="ghost" className="h-11 w-full" onClick={() => onOpenChange(false)} data-testid="btn-fechar-remarcar">
              Fechar
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {canChooseProfessional && (
              <div className="space-y-1.5">
                <Label>Profissional</Label>
                <Select value={professionalId} onValueChange={setProfessionalId}>
                  <SelectTrigger className="h-11" data-testid="select-remarcar-profissional"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {pros.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Data</Label>
              <Popover open={calOpen} onOpenChange={setCalOpen}>
                <PopoverTrigger asChild>
                  <Button type="button" variant="outline" className="h-11 w-full justify-start gap-2 font-normal" data-testid="btn-remarcar-data">
                    <CalendarDays className="h-4 w-4 text-primary" />
                    {format(parseISO(date), "EEE, dd/MM/yyyy", { locale: ptBR })}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    locale={ptBR}
                    selected={parseISO(date)}
                    disabled={{ before: parseISO(today) }}
                    onSelect={(d) => {
                      if (!d) return;
                      setDate(format(d, "yyyy-MM-dd"));
                      setCalOpen(false);
                    }}
                  />
                </PopoverContent>
              </Popover>
            </div>

            {!fit && !overlay && (
              <div className="space-y-1.5">
                <Label>Horários livres</Label>
                {slots === null ? (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Buscando horários…
                  </p>
                ) : slots.length === 0 ? (
                  <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">
                    Nenhum horário livre nesse dia.
                  </p>
                ) : (
                  <div className="grid grid-cols-4 gap-2" data-testid="remarcar-horarios">
                    {slots.map((s) => (
                      <Button
                        key={s}
                        type="button"
                        variant={time === s ? "default" : "outline"}
                        className={cn("h-11 px-0", time === s && "ring-2 ring-primary/30")}
                        onClick={() => setTime(s)}
                        data-testid={`horario-remarcar-${s.replace(":", "")}`}
                      >
                        {s}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {canChooseProfessional && !canFit && (
              <Link
                href="/admin/assinatura"
                className="flex min-h-11 items-center gap-2 rounded-xl border border-dashed p-3 text-sm text-muted-foreground hover:text-primary"
                data-testid="link-liberar-encaixe-remarcar"
              >
                <Lock className="h-4 w-4 shrink-0" /> Encaixar outro horário · {minPlanLabel(LOCKED_FEATURES.encaixe.minPlan)}
              </Link>
            )}

            {canChooseProfessional && canFit && (
              <div className="space-y-2 rounded-xl border p-3">
                <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-primary"
                    checked={fit}
                    onChange={(e) => {
                      setFit(e.target.checked);
                      if (e.target.checked) setOverlay(false);
                    }}
                    data-testid="check-encaixar"
                  />
                  Encaixar outro horário
                  <Ajuda id="encaixe" className="ml-auto" />
                </label>
                {fit && (
                  <div className="space-y-1.5">
                    <Input
                      type="time"
                      className="h-11 w-36"
                      value={fitTime}
                      onChange={(e) => setFitTime(e.target.value.slice(0, 5))}
                      data-testid="input-encaixe-horario"
                    />
                    <p className="text-xs text-muted-foreground">
                      Pode ser fora do expediente. Bloqueios e horários ocupados continuam valendo.
                    </p>
                  </div>
                )}
              </div>
            )}

            {canOverlay && (
              <div className={cn("space-y-3 rounded-xl border p-3", overlay && "border-dashed border-primary/60")}>
                <div className="flex items-center gap-1">
                  <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 text-sm font-semibold">
                    <input
                      type="checkbox"
                      className="h-5 w-5 shrink-0 accent-primary"
                      checked={overlay}
                      onChange={(e) => {
                        setOverlay(e.target.checked);
                        if (e.target.checked) setFit(false);
                      }}
                      data-testid="check-remarcar-sobreposto"
                    />
                    <Layers2 className="h-4 w-4 shrink-0 text-primary" />
                    <span>
                      Encaixe sobreposto <span className="font-normal text-muted-foreground">(por cima de outro atendimento)</span>
                    </span>
                  </label>
                  <Ajuda id="encaixe-sobreposto" />
                </div>
                {overlay && (
                  <>
                    <Input
                      type="time"
                      aria-label="Horário do encaixe sobreposto"
                      className="h-11 w-36"
                      value={ovTime}
                      onChange={(e) => setOvTime(e.target.value.slice(0, 5))}
                      data-testid="input-sobreposto-horario"
                    />
                    <OverlayPreview bookingId={b.id} professionalId={professionalId} date={date} time={ovTime} onReady={setOvOk} />
                  </>
                )}
              </div>
            )}

            {/* 87: sessão de pacote ou de série — só esta ou esta e as próximas */}
            {inGroup && !overlay && (
              <div className="space-y-2 rounded-xl border p-3" data-testid="remarcar-escopo">
                <div className="flex items-center gap-1">
                  <Label>Aplicar em</Label>
                  <Ajuda id="remarcar-proximas" />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {([
                    ["one", "Só esta data"],
                    ["following", following === null ? "Esta e as próximas (…)" : `Esta e as próximas (${following})`],
                  ] as const).map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={v === "following" ? applyAll : !applyAll}
                      disabled={v === "following" && !canFollow}
                      onClick={() => setScope(v)}
                      className={cn(
                        "min-h-11 rounded-lg border px-3 text-sm font-medium disabled:opacity-50",
                        (v === "following" ? applyAll : !applyAll) ? "border-primary bg-primary text-primary-foreground" : "bg-white",
                      )}
                      data-testid={`btn-remarcar-escopo-${v}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {following === 0 && (
                  <p className="text-xs text-muted-foreground">Não há outras sessões agendadas depois desta.</p>
                )}
                {applyAll && (
                  <p className="text-xs text-muted-foreground">
                    As próximas andam os mesmos dias que esta e ficam no novo horário e profissional. A que não couber fica como estava, e você vê qual.
                  </p>
                )}
              </div>
            )}

            {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-destructive">{error}</p>}

            <Button
              className="h-12 w-full text-base"
              disabled={pending || !chosen || (overlay && !ovOk)}
              onClick={save}
              data-testid="btn-salvar-remarcacao"
            >
              {pending ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : chosen ? (
                applyAll ? `Remarcar esta e as próximas para ${chosen}` : `Remarcar para ${chosen}`
              ) : (
                "Escolha o horário"
              )}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
