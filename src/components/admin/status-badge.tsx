import type { BookingStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

export const STATUS_LABEL: Record<BookingStatus, string> = {
  pending: "Pendente",
  confirmed: "Confirmado",
  completed: "Concluído",
  cancelled: "Cancelado",
};

const STYLE: Record<BookingStatus | "in_service", string> = {
  pending: "bg-amber-50 text-amber-800 ring-amber-600/30",
  confirmed: "bg-blue-50 text-blue-800 ring-blue-600/30",
  // 83: em atendimento (confirmado com início marcado)
  in_service: "bg-violet-100 text-violet-900 ring-violet-600/40",
  completed: "bg-green-50 text-green-800 ring-green-600/30",
  cancelled: "bg-red-50 text-red-800 ring-red-600/30",
};

export function StatusBadge({
  status,
  startedTime,
  className,
}: {
  status: BookingStatus;
  /** 83: hora do início (HH:MM); com status confirmado mostra “Em atendimento desde …” */
  startedTime?: string | null;
  className?: string;
}) {
  const inService = status === "confirmed" && !!startedTime;
  return (
    <span
      title={inService ? `Em atendimento desde ${startedTime}` : undefined}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset",
        STYLE[inService ? "in_service" : status],
        className
      )}
    >
      {inService && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-violet-600" aria-hidden />}
      {inService ? (
        <>
          Em atendimento <span className="font-normal">· {startedTime}</span>
        </>
      ) : (
        STATUS_LABEL[status]
      )}
    </span>
  );
}
