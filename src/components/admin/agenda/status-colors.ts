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

/** 84: sessão de pacote — cor própria (verde-água), por cima da cor do status */
export const PACKAGE_CARD = "border-l-[6px] border-l-teal-500";
export const PACKAGE_CARD_BG = "bg-teal-50/70";
/** faixa à direita nos blocos da Semana e do Mês (a esquerda é a cor do profissional) */
export const PACKAGE_STRIPE = "border-r-4 border-r-teal-500";
/** contagem da sessão em destaque (“Banho 3/4”) */
export const PACKAGE_CHIP = "inline-flex items-center gap-1 rounded-full bg-teal-600 font-bold text-white";
/** leva e traz em destaque */
export const TRANSPORT_CHIP = "inline-flex items-center gap-1 rounded-full bg-sky-100 font-semibold text-sky-900";
/** 110: horário reservado para a renovação do pacote — rosa tracejado, cor que nenhum status usa */
export const HOLD_STYLE = "border-2 border-dashed border-pink-400 bg-pink-50 text-pink-950";
export const HOLD_DOT = "bg-pink-500";
export const HOLD_CHIP = "inline-flex items-center gap-1 rounded-full bg-pink-600 font-bold text-white";
