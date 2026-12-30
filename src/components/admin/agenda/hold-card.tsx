"use client";

// 110: horário reservado para a renovação automática do pacote (Dia, Semana e Mês).
// Não é agendamento: não confirma, não conclui e não manda WhatsApp. A matriz e a
// recepção podem liberar a data; o resto se resolve sozinho quando o pacote renova.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { CalendarClock, Loader2, PawPrint, Unlock, UserRound } from "lucide-react";
import { toast } from "sonner";
import { releasePackageHold } from "@/app/admin/(painel)/agenda/actions";
import { Ajuda } from "@/components/ajuda";
import { HOLD_CHIP, HOLD_STYLE } from "@/components/admin/agenda/status-colors";
import { useConfirm } from "@/components/use-confirm";
import { Button } from "@/components/ui/button";
import type { AgendaHold } from "@/lib/agenda";
import { cn } from "@/lib/utils";

export const HOLD_TEXT = "Horário reservado, aguardando a renovação do pacote";

export const holdName = (h: AgendaHold) => h.pet_name ?? h.customer_name;
const brDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** O que a reserva é e o que dá para fazer com ela */
export function HoldDetails({ hold: h, canRelease, onReleased }: { hold: AgendaHold; canRelease: boolean; onReleased?: () => void }) {
  const router = useRouter();
  const [ask, confirmDialog] = useConfirm();
  const [pending, start] = useTransition();

  async function release() {
    const ok = await ask(
      `O horário de ${brDate(h.hold_date)} às ${h.start_time.slice(0, 5)} fica livre para outros clientes. As outras datas de ${holdName(h)} continuam reservadas.`,
      { title: "Liberar este horário?", confirmLabel: "Liberar horário", testId: "liberar-reserva" }
    );
    if (!ok) return;
    start(async () => {
      const r = await releasePackageHold({ packageId: h.customer_package_id, date: h.hold_date, time: h.start_time.slice(0, 5) });
      if (!r) return; // demonstração: o servidor redirecionou
      if (!r.ok) return void toast.error(r.error);
      toast.success("Horário liberado");
      onReleased?.();
      router.refresh();
    });
  }

  return (
    <div className="space-y-2 text-sm">
      <p className="flex items-center font-medium" data-testid={`aviso-reserva-${h.id}`}>
        <span>{HOLD_TEXT}.</span>
        <Ajuda id="reserva-renovacao" className="-my-2" />
      </p>
      <p className="opacity-80">
        {h.service_name} com {h.professional_name} · {h.package_name}
        {h.pet_name && ` · Tutor: ${h.customer_name}`}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" className="h-11">
          <Link href={`/admin/clientes/${h.customer_id}`} data-testid={`link-reserva-cliente-${h.id}`}>
            <UserRound className="mr-1.5 h-4 w-4" /> Ver pacote na ficha
          </Link>
        </Button>
        {canRelease && (
          <Button variant="outline" className="h-11" disabled={pending} onClick={release} data-testid={`btn-liberar-reserva-${h.id}`}>
            {pending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Unlock className="mr-1.5 h-4 w-4" />} Liberar horário
          </Button>
        )}
      </div>
      {confirmDialog}
    </div>
  );
}

/** Cartão da lista do Dia e da lista do dia no Mês */
export function HoldCard({ hold: h, canRelease }: { hold: AgendaHold; canRelease: boolean }) {
  return (
    <li className={cn("space-y-2 rounded-2xl px-3 py-2 md:px-4", HOLD_STYLE)} data-testid={`reserva-${h.id}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold tabular-nums">
          {h.start_time.slice(0, 5)}
          <span className="text-xs font-normal opacity-80">–{h.end_time.slice(0, 5)}</span>
        </span>
        <span className="min-w-0 truncate font-semibold">
          {h.pet_name && <PawPrint className="mr-1 inline h-4 w-4" aria-hidden />}
          {holdName(h)}
        </span>
        <HoldChip />
      </div>
      <HoldDetails key={h.id} hold={h} canRelease={canRelease} />
    </li>
  );
}

export function HoldChip() {
  return (
    <span className={cn(HOLD_CHIP, "px-1.5 py-0.5 text-[11px]")}>
      <CalendarClock className="h-3 w-3" aria-hidden /> Reservado
    </span>
  );
}
