"use client";

// Nicho pet: avisa quando pets do MESMO tutor estão em agendamentos separados no MESMO dia e
// oferece juntar numa visita só. Mora na página da Agenda, fora das listas (lição do PR 43).
// A janela abre sozinha:
//  - ao abrir a visão Dia, para os casos daquele dia;
//  - em qualquer visão, para um caso que acabou de surgir (agendou ou remarcou agora).
// “Agora não” vale para aquela situação neste aparelho; a faixa da lista continua com “Ver e juntar”.
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Loader2, PawPrint } from "lucide-react";
import { toast } from "sonner";
import { joinTutorDay } from "@/app/admin/(painel)/agenda/actions";
import { Ajuda } from "@/components/ajuda";
import { MoveVisitDialog } from "@/components/admin/agenda/visit-actions";
import { usePlanFlags } from "@/components/admin/plan-flags";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { longDate } from "@/lib/format";
import type { TutorDay } from "@/lib/tutor-day";

const STORE = "genix_tutor_dia";
const readDismissed = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return []; // navegador sem armazenamento: só pergunta de novo
  }
};
const dismiss = (key: string) => {
  try {
    localStorage.setItem(STORE, JSON.stringify([...readDismissed().filter((k) => k !== key), key].slice(-100)));
  } catch {
    /* sem armazenamento */
  }
};

const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const joinNames = (n: string[]) => (n.length > 1 ? `${n.slice(0, -1).join(", ")} e ${n[n.length - 1]}` : n[0] ?? "");
const petNames = (d: TutorDay) => joinNames(Array.from(new Set(d.items.map((i) => i.pet_name ?? "Pet"))));
/** outra janela aberta (ex.: Novo agendamento): espera ela fechar */
const busy = () => !!document.querySelector('[role="dialog"][data-state="open"]');

export function TutorDayWatcher({
  days,
  from,
  to,
  openOnLoad,
  today,
}: {
  /** todos os casos de hoje em diante */
  days: TutorDay[];
  /** período na tela: a faixa mostra só os casos dele */
  from: string;
  to: string;
  /** visão Dia: abre a janela ao carregar o dia */
  openOnLoad: boolean;
  today: string;
}) {
  const { readOnly } = usePlanFlags();
  const [pending, start] = useTransition();
  const [queue, setQueue] = useState<string[]>([]);
  // cópia do caso aberto: depois de juntar, ele some da lista do servidor
  const [current, setCurrent] = useState<TutorDay | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [move, setMove] = useState<TutorDay | null>(null);
  const seen = useRef<Set<string> | null>(null);

  const visible = useMemo(() => days.filter((d) => d.date >= from && d.date <= to), [days, from, to]);

  // o que entra na fila sozinho
  useEffect(() => {
    if (readOnly) return;
    const first = seen.current === null;
    const known = seen.current ?? new Set<string>();
    const no = new Set(readDismissed());
    const add = days
      .filter((d) => !no.has(d.key))
      .filter((d) => (!first && !known.has(d.key)) || (openOnLoad && d.date >= from && d.date <= to))
      .map((d) => d.key);
    seen.current = new Set(days.map((d) => d.key));
    // casos resolvidos ou que saíram do dia deixam a fila
    setQueue((q) => Array.from(new Set([...q, ...add])).filter((k) => days.some((d) => d.key === k)));
  }, [days, from, to, openOnLoad, readOnly]);

  // abre o próximo da fila quando não houver outra janela na tela
  useEffect(() => {
    if (open || move || queue.length === 0) return;
    const t = setInterval(() => {
      if (busy()) return;
      const next = days.find((d) => d.key === queue[0]);
      setQueue((q) => q.slice(1));
      if (next) show(next);
    }, 500);
    return () => clearInterval(t);
  }, [open, move, queue, days]);

  function show(d: TutorDay) {
    setCurrent(d);
    setError(null);
    setOpen(true);
  }

  function later() {
    if (current) dismiss(current.key);
    setOpen(false);
  }

  function join(sequence: boolean) {
    if (!current) return;
    const d = current;
    start(async () => {
      const r = await joinTutorDay(d.items.map((i) => i.id));
      if (!r) return; // demonstração: o servidor redirecionou
      if (!r.ok) return setError(r.error);
      setOpen(false);
      if (sequence) {
        toast.success(`${petNames(d)} agora são uma visita só. Escolha o horário.`);
        setMove(d);
      } else {
        toast.success(`${petNames(d)} agora são uma visita só`);
      }
    });
  }

  if (readOnly) return null;

  return (
    <>
      {visible.length > 0 && (
        <section
          className="rounded-2xl border border-primary/30 bg-secondary/50 p-4 text-sm"
          data-testid="faixa-pets-mesmo-tutor"
        >
          <p className="flex items-center gap-2 font-semibold">
            <PawPrint className="h-4 w-4 shrink-0 text-primary" aria-hidden /> Pets do mesmo tutor em horários separados
            <Ajuda id="juntar-pets-tutor" className="-my-2" />
          </p>
          <ul className="mt-1 divide-y">
            {visible.map((d) => (
              <li key={d.key} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <strong>{petNames(d)}</strong>
                  <span className="text-muted-foreground">
                    {" "}
                    · Tutor: {d.customerName}
                    {from !== to && ` · ${br(d.date)}`} · {joinNames(d.items.map((i) => i.start_time.slice(0, 5)))}
                  </span>
                </span>
                <Button size="sm" variant="outline" className="tap-target" onClick={() => show(d)} data-testid={`btn-ver-juntar-${d.items[0].id}`}>
                  Ver e juntar
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Dialog open={open} onOpenChange={(o) => !o && !pending && later()}>
        <DialogContent className="max-w-md rounded-2xl" data-testid="dialogo-juntar-pets">
          {current && (
            <>
              <DialogHeader>
                <DialogTitle className="font-heading text-2xl">Pets do mesmo tutor</DialogTitle>
                <DialogDescription>
                  {current.customerName} tem agendamentos separados {current.date === today ? "hoje" : `em ${longDate(current.date)}`}.
                  Quer juntar numa visita só?
                </DialogDescription>
              </DialogHeader>
              <ul className="divide-y rounded-xl border text-sm" data-testid="juntar-pets-lista">
                {current.items.map((i) => (
                  <li key={i.id} className="flex items-start gap-3 p-3">
                    <span className="w-12 shrink-0 font-semibold tabular-nums">{i.start_time.slice(0, 5)}</span>
                    <span className="min-w-0">
                      <span className="block font-medium">{i.pet_name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {i.service_name} · {i.professional_name}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted-foreground">
                Juntos, eles aparecem num quadro só na agenda e você conclui e recebe tudo de uma vez.
              </p>
              {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-destructive">{error}</p>}
              <div className="space-y-2">
                {!current.inSequence && !current.started && (
                  <Button className="h-auto min-h-12 w-full whitespace-normal" disabled={pending} onClick={() => join(true)} data-testid="btn-juntar-sequencia">
                    Juntar e escolher um horário para todos
                  </Button>
                )}
                <Button
                  className="h-auto min-h-12 w-full whitespace-normal"
                  variant={current.inSequence || current.started ? "default" : "secondary"}
                  disabled={pending}
                  onClick={() => join(false)}
                  data-testid="btn-juntar-mantendo"
                >
                  {pending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Juntar sem mudar os horários
                </Button>
                <Button variant="ghost" className="h-11 w-full" disabled={pending} onClick={later} data-testid="btn-juntar-agora-nao">
                  Agora não
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {move && (
        <MoveVisitDialog
          key={move.key}
          bookingId={move.items[0].id}
          names={petNames(move)}
          initialDate={move.date}
          today={today}
          onClose={() => setMove(null)}
        />
      )}
    </>
  );
}
