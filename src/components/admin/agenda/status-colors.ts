// Cores por status da Agenda (Semana e Mês). Fica em components/ para o Tailwind enxergar as classes.
import type { BookingStatus } from "@/lib/types";

/** 83: “Em atendimento” é um confirmado com início marcado (não é status do banco) */
export type VisualStatus = BookingStatus | "in_service";

export function visualStatus(b: { status: BookingStatus; service_started_at?: string | null }): VisualStatus {
  return b.status === "confirmed" && b.service_started_at ? "in_service" : b.status;
}

/** Cor do bloco por status (Semana e Mês) */
export const STATUS_STYLE: Record<string, string> = {
  pending: "bg-amber-50 border-amber-300 text-amber-950",
  confirmed: "bg-blue-50 border-blue-300 text-blue-950",
  in_service: "bg-violet-100 border-violet-400 text-violet-950",
  completed: "bg-green-50 border-green-300 text-green-950",
  cancelled: "bg-red-50 border-red-200 text-red-900 opacity-60 line-through decoration-red-300",
};

/** Encaixe sobreposto (50): borda tracejada, por cima do status */
export const OVERLAY_STYLE = "border-dashed border-2";

/** Bolinha por status (calendário do celular) */
export const STATUS_DOT: Record<string, string> = {
  pending: "bg-amber-500",
  confirmed: "bg-blue-500",
  in_service: "bg-violet-600",
  completed: "bg-green-600",
  cancelled: "bg-red-400",
};
