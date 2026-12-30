"use client";

// 111: atalho da ficha do cliente para as datas que precisam de ajuste.
// Data da renovação (reservada ou que não coube) ou sessão sem data: horários mais
// próximos, calendário, agenda do dia e Remarcar do atendimento que está no caminho.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarClock, CalendarDays, Loader2, PawPrint, UserRound } from "lucide-react";
import { toast } from "sonner";
import { bookingForReschedule } from "@/app/admin/(painel)/agenda/actions";
import { adjustDay, nearestSlots, saveAdjust, type AdjustKey, type DayItem, type FreeSlot, type NearSlot } from "@/app/admin/(painel)/clientes/hold-actions";
import { Ajuda } from "@/components/ajuda";
import type { AgendaBooking } from "@/components/admin/agenda/booking-actions";
import { RescheduleDialog, type ProOption } from "@/components/admin/agenda/reschedule-dialog";
import { HOLD_STYLE } from "@/components/admin/agenda/status-colors";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SKIP_REASON } from "@/lib/series";
import { cn } from "@/lib/utils";

export type AdjustTarget = {
  /** quem vai ser atendido (pet ou cliente) */
  who: string;
  packageId: string;
  packageName: string;
} & (
  | {
      kind: "hold";
      services: string;
      /** data fixa (a chave) e onde ela está agora */
      fromDate: string;
      fromTime: string;
      date: string;
      time: string;
      professionalId: string;
      issue: string | null;
    }
  | {
      kind: "session";
      /** serviços do pacote com saldo */
      items: { id: string; name: string }[];
      /** data que não deu para marcar na renovação, se houver */
      date: string | null;
    }
);

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const weekday = (iso: string) => format(parseISO(iso), "EEE", { locale: ptBR }).slice(0, 3);

export function AdjustDateDialog({
  open,
  onOpenChange,
  target: t,
  professionals,
  today,
  businessName,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  target: AdjustTarget;
  professionals: ProOption[];
  today: string;
  businessName: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [day, setDay] = useState(today);
  const [itemId, setItemId] = useState("");
  const [near, setNear] = useState<NearSlot[] | null>(null);
  const [slots, setSlots] = useState<FreeSlot[] | null>(null);
  const [items, setItems] = useState<DayItem[]>([]);
  const [time, setTime] = useState("");
  const [typed, setTyped] = useState("");
  const [pro, setPro] = useState("");
  const [all, setAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moving, setMoving] = useState<AgendaBooking | null>(null);
  const [movingOpen, setMovingOpen] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [round, setRound] = useState(0); // recarrega depois de remarcar alguém
  const [ready, setReady] = useState(false);
  const wanted = useRef(""); // horário escolhido nos “mais próximos”, enquanto o dia carrega

  if (open && !ready) {
    setReady(true);
    const base = t.date && t.date >= today ? t.date : today;
    setDay(base);
    setItemId(t.kind === "session" ? t.items[0]?.id ?? "" : "");
    setNear(null);
    setSlots(null);
    setItems([]);
    setTime("");
    setTyped("");
    setPro(t.kind === "hold" ? t.professionalId : "");
    setAll(false);
    setError(null);
  }
  if (!open && ready) setReady(false);

  const packageId = t.packageId;
  const fromDate = t.kind === "hold" ? t.fromDate : "";
  const fromTime = t.kind === "hold" ? t.fromTime : "";
  const keyOf = useCallback(
    (): AdjustKey => (fromDate ? { kind: "hold", packageId, fromDate, fromTime } : { kind: "session", packageId, itemId }),
    [packageId, fromDate, fromTime, itemId]
  );

  useEffect(() => {
    if (!open || !fromDate) return;
    let alive = true;
    nearestSlots(keyOf())
      .then((r) => alive && setNear(r?.ok ? r.slots : []))
      .catch(() => alive && setNear([]));
    return () => {
      alive = false;
    };
  }, [open, fromDate, keyOf, round]);

  useEffect(() => {
    if (!open || (!fromDate && !itemId)) return;
    let alive = true;
    setSlots(null);
    setItems([]);
    setTime(wanted.current);
    wanted.current = "";
    adjustDay(keyOf(), day)
      .then((r) => {
        if (!alive || !r) return;
        if (r.ok) {
          setSlots(r.slots);
          setItems(r.items);
        } else {
          setSlots([]);
          setError(r.error);
        }
      })
      .catch(() => {
        if (!alive) return;
        setSlots([]);
        setError("Não foi possível carregar esse dia. Tente de novo.");
      });
    return () => {
      alive = false;
    };
  }, [open, fromDate, itemId, keyOf, day, round]);

  const chosen = typed || time;
  const free = typed ? null : slots?.find((s) => s.time === time) ?? null;
  // horário da lista: só quem está livre nele; horário digitado: o banco confere
  const pros = free ? professionals.filter((p) => free.professionalIds.includes(p.id)) : professionals;
  const proId = pros.some((p) => p.id === pro) ? pro : pros.length === 1 || free ? pros[0]?.id ?? "" : "";

  function pickDay(d: string) {
    setError(null);
    setTyped("");
    setDay(d);
  }
  function pickNear(s: NearSlot) {
    setError(null);
    setTyped("");
    if (!s.professionalIds.includes(pro)) setPro(s.professionalIds[0] ?? "");
    if (s.day === day) return setTime(s.time);
    wanted.current = s.time;
    setDay(s.day);
  }
  function reschedule(id: string) {
    setOpeningId(id);
    start(async () => {
      const b = await bookingForReschedule(id);
      setOpeningId(null);
      if (!b) return void toast.error("Não foi possível abrir esse atendimento.");
      setMoving(b);
      setMovingOpen(true);
    });
  }
  function save() {
    setError(null);
    if (!chosen) return setError("Escolha o horário.");
    if (!proId) return setError("Escolha o profissional.");
    start(async () => {
      const r = await saveAdjust({ key: keyOf(), professionalId: proId, date: day, time: chosen, all: t.kind === "hold" && all, fit: !!typed });
      if (!r) return; // demonstração: o servidor redirecionou
      if (!r.ok) return setError(r.error);
      const when = `${dm(day)} às ${chosen}`;
      if (t.kind === "session") toast.success(`Sessão agendada para ${when}`);
      else if (all) {
        toast.success(
          r.pending > 0
            ? `Horário fixo mudado. ${r.pending === 1 ? "1 data ainda precisa" : `${r.pending} datas ainda precisam`} de ajuste.`
            : "Horário fixo da renovação mudado. Todas as datas ficaram reservadas."
        );
      } else toast.success(`Reservado para ${when}`);
      onOpenChange(false);
      router.refresh();
    });
  }

  const moved = t.kind === "hold" && (t.date !== t.fromDate || t.time !== t.fromTime);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[92svh] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto rounded-2xl sm:max-w-2xl" data-testid="dialogo-ajustar-data">
          <DialogHeader>
            <DialogTitle className="font-heading text-2xl">
              {t.kind === "session" ? "Agendar sessão" : "Ajustar data da renovação"} <Ajuda id="ajustar-data-renovacao" className="-ml-2" />
            </DialogTitle>
            <DialogDescription>
              {t.who} · {t.packageName}
              {t.kind === "hold" && (
                <span className="block">
                  {t.services} · {weekday(t.fromDate)}, {dm(t.fromDate)} às {t.fromTime}
                  {t.issue ? ` — ${SKIP_REASON[t.issue] ?? "horário indisponível"}` : ""}
                  {moved ? ` (agora em ${dm(t.date)} às ${t.time})` : ""}
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="min-w-0 space-y-4">
            {t.kind === "session" && t.items.length > 1 && (
              <div className="space-y-1.5">
                <Label>Serviço do pacote</Label>
                <Select value={itemId} onValueChange={setItemId}>
                  <SelectTrigger className="h-11" data-testid="select-ajustar-servico"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {t.items.map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}

            {t.kind === "hold" && (
              <div className="space-y-1.5">
                <Label>Horários livres mais próximos</Label>
                {near === null ? (
                  <p className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Procurando…</p>
                ) : near.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nada livre nos 7 dias em volta. Escolha outro dia no calendário.</p>
                ) : (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="ajustar-mais-proximos">
                    {near.map((s) => {
                      const on = !typed && s.day === day && s.time === time;
                      return (
                        <Button
                          key={`${s.day}-${s.time}`}
                          type="button"
                          variant={on ? "default" : "outline"}
                          className="h-11 px-1 text-sm"
                          aria-pressed={on}
                          onClick={() => pickNear(s)}
                          data-testid={`btn-proximo-${s.day}-${s.time.replace(":", "")}`}
                        >
                          {weekday(s.day)} {dm(s.day)} · {s.time}
                        </Button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
              <Calendar
                mode="single"
                locale={ptBR}
                className="mx-auto rounded-xl border max-[359px]:border-0 sm:mx-0"
                selected={parseISO(day)}
                defaultMonth={parseISO(day)}
                key={day.slice(0, 7)}
                disabled={{ before: parseISO(today) }}
                onSelect={(d) => d && pickDay(format(d, "yyyy-MM-dd"))}
                data-testid="calendario-ajustar"
              />
              <div className="min-w-0 space-y-1.5">
                <Label className="first-letter:uppercase">
                  Livres em {format(parseISO(day), "EEEE, dd/MM", { locale: ptBR })}
                </Label>
                {slots === null ? (
                  <p className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Buscando horários…</p>
                ) : slots.length === 0 ? (
                  <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">Nenhum horário livre nesse dia.</p>
                ) : (
                  <div className="grid max-h-72 grid-cols-4 gap-2 overflow-y-auto p-0.5 sm:grid-cols-3" data-testid="ajustar-horarios">
                    {slots.map((s) => {
                      const on = !typed && time === s.time;
                      return (
                        <Button
                          key={s.time}
                          type="button"
                          variant={on ? "default" : "outline"}
                          className="h-11 px-0"
                          aria-pressed={on}
                          onClick={() => {
                            setError(null);
                            setTyped("");
                            setTime(s.time);
                          }}
                          data-testid={`horario-ajustar-${s.time.replace(":", "")}`}
                        >
                          {s.time}
                        </Button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* agenda do dia: remarcar quem está no caminho */}
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4 text-primary" /> Agenda deste dia</Label>
              {slots !== null && items.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nada marcado nesse dia.</p>
              ) : (
                <ul className="max-h-80 space-y-1.5 overflow-y-auto" data-testid="ajustar-agenda-do-dia">
                  {items.map((i) => (
                    <li
                      key={i.id}
                      className={cn("flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm", i.kind === "hold" ? HOLD_STYLE : "border bg-white")}
                      data-testid={`ajustar-item-${i.id}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="font-semibold tabular-nums">{i.start}–{i.end}</span>{" "}
                        <span className="break-words font-medium">
                          {i.pet && <PawPrint className="mr-0.5 inline h-3.5 w-3.5" aria-hidden />}
                          {i.pet ? `${i.pet} (${i.customer})` : i.customer}
                        </span>
                        <span className="block truncate text-xs opacity-80">
                          {i.kind === "hold" ? "Reservado para a renovação · " : ""}{i.service} · {i.professional}
                        </span>
                      </span>
                      {i.kind === "booking" ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-11 shrink-0"
                          disabled={pending}
                          onClick={() => reschedule(i.id)}
                          data-testid={`btn-ajustar-remarcar-${i.id}`}
                        >
                          {openingId === i.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <><CalendarClock className="mr-1 h-4 w-4" /> Remarcar</>}
                        </Button>
                      ) : i.customerId ? (
                        <Button asChild variant="outline" size="sm" className="h-11 shrink-0">
                          <Link href={`/admin/clientes/${i.customerId}`} data-testid={`link-ajustar-ficha-${i.id}`}>
                            <UserRound className="mr-1 h-4 w-4" /> Ver ficha
                          </Link>
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ajustar-outro-horario">Outro horário (opcional)</Label>
                <Input
                  id="ajustar-outro-horario"
                  type="time"
                  className="h-11"
                  value={typed}
                  onChange={(e) => {
                    setError(null);
                    setTyped(e.target.value.slice(0, 5));
                  }}
                  data-testid="input-ajustar-horario"
                />
                <p className="text-xs text-muted-foreground">
                  {all ? "Dentro do expediente." : "Pode ser fora do expediente."} O horário precisa estar vago.
                </p>
              </div>
              {professionals.length > 1 && (
                <div className="space-y-1.5">
                  <Label>Profissional</Label>
                  <Select value={proId} onValueChange={setPro}>
                    <SelectTrigger className="h-11" data-testid="select-ajustar-profissional"><SelectValue placeholder="Escolha" /></SelectTrigger>
                    <SelectContent>
                      {pros.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            {t.kind === "hold" && (
              <div className="space-y-2 rounded-xl border p-3" data-testid="ajustar-escopo">
                <Label>Aplicar em</Label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {([[false, "Só esta data"], [true, "Todas as datas da renovação"]] as const).map(([v, label]) => (
                    <button
                      key={String(v)}
                      type="button"
                      aria-pressed={all === v}
                      onClick={() => setAll(v)}
                      className={cn(
                        "min-h-11 rounded-lg border px-3 text-sm font-medium",
                        all === v ? "border-primary bg-primary text-primary-foreground" : "bg-white"
                      )}
                      data-testid={`btn-ajustar-escopo-${v ? "todas" : "uma"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {all && (
                  <p className="text-xs text-muted-foreground">
                    Muda o horário fixo a partir da próxima renovação. As sessões já agendadas ficam como estão.
                  </p>
                )}
              </div>
            )}

            {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-destructive" role="alert">{error}</p>}

            {/* sempre à vista no celular */}
            <div className="sticky -bottom-6 -mx-2 -mb-6 bg-background px-2 pb-7 pt-2">
              <Button className="h-12 w-full text-base" disabled={pending || !chosen} onClick={save} data-testid="btn-salvar-ajuste">
                {pending ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : !chosen ? (
                  "Escolha o horário"
                ) : (
                  `${t.kind === "session" ? "Agendar" : "Reservar"} ${dm(day)} às ${chosen}`
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {moving && (
        <RescheduleDialog
          key={moving.id}
          open={movingOpen}
          onOpenChange={(o) => {
            setMovingOpen(o);
            if (!o) {
              setRound((n) => n + 1);
              router.refresh();
            }
          }}
          booking={moving}
          businessName={businessName}
          professionals={professionals}
          canChooseProfessional
          today={today}
        />
      )}
    </>
  );
}
