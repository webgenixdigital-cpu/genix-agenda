"use client";

// Card compacto da lista do Dia: o resumo (2 linhas) fica sempre à vista; tocar no card
// (fora de links e botões) ou na seta abre os detalhes e todas as ações no mesmo lugar.
// O estado mora aqui, com key pelo id no cartão (ver CLAUDE.md, “Lista desenhada no servidor”).
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export function AgendaCardExpand({
  bookingId,
  summary,
  action,
  details,
}: {
  bookingId: string;
  /** resumo: horário, nome, selos, status, serviço e valor */
  summary: React.ReactNode;
  /** ação principal (Confirmar, Concluir ou Pagamento), só com o card fechado */
  action?: React.ReactNode;
  /** tutor, telefone, observação e todas as ações */
  details: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const detailsId = `detalhes-${bookingId}`;
  return (
    <>
      <div
        className="flex cursor-pointer items-start gap-2"
        onClick={(e) => {
          // links (pet, tutor, leva e traz) e botões fazem o que já fazem
          if ((e.target as HTMLElement).closest("a, button, input, label")) return;
          setOpen((o) => !o);
        }}
        data-testid={`card-resumo-${bookingId}`}
      >
        <div className="min-w-0 flex-1">{summary}</div>
        {!open && action}
        <button
          type="button"
          className="-mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-secondary"
          aria-expanded={open}
          aria-controls={detailsId}
          aria-label={open ? "Fechar detalhes" : "Ver detalhes e ações"}
          onClick={() => setOpen((o) => !o)}
          data-testid={`btn-detalhes-${bookingId}`}
        >
          <ChevronDown className={cn("h-5 w-5 transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      </div>
      {open && (
        <div id={detailsId} className="mt-2 space-y-2" data-testid={`card-detalhes-${bookingId}`}>
          {details}
        </div>
      )}
    </>
  );
}
