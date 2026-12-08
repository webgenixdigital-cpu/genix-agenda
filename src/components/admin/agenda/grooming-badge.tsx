// 84: tesoura da tosa nos cards da Agenda (banho e tosa).
// Completa = selo cheio; higiênica = selo só contornado com “Hig.”.
// Sem "use client": serve no servidor (lista do Dia) e no cliente (Semana e Mês).
import { Scissors } from "lucide-react";
import { GROOMING_LABEL, type Grooming } from "@/lib/pets";
import { cn } from "@/lib/utils";

/** Selo com texto (card do Dia, bloco e detalhe da Semana) */
export function GroomingBadge({ grooming, testId, small = false }: { grooming: Grooming; testId?: string; small?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full font-semibold",
        small ? "px-1.5 py-0.5 text-[11px]" : "px-2 py-0.5 text-xs",
        grooming === "completa" ? "bg-amber-800 text-white" : "border border-amber-800 bg-white/80 text-amber-900"
      )}
      title={GROOMING_LABEL[grooming]}
      data-testid={testId}
    >
      <Scissors className="h-3 w-3" aria-hidden /> {grooming === "completa" ? "Tosa" : "Hig."}
    </span>
  );
}

/** Só o ícone (linha compacta do Mês e bloco curto da Semana) */
export function GroomingIcon({ grooming }: { grooming: Grooming }) {
  return grooming === "completa" ? (
    <Scissors className="h-3 w-3 text-amber-800" strokeWidth={2.75} aria-label={GROOMING_LABEL.completa} />
  ) : (
    <span className="inline-flex items-center text-amber-900" aria-label={GROOMING_LABEL.higienica}>
      <Scissors className="h-3 w-3" aria-hidden />
      <span className="text-[9px] font-bold leading-none" aria-hidden>H</span>
    </span>
  );
}
