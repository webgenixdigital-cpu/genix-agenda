"use client";

// 75: o horário bate com outro atendimento do mesmo profissional — pergunta antes de agendar por cima.
// Uma data (agendamento avulso) ou uma lista (recorrência e datas fixas de pacote: 1 confirmação para todas).
import { useRef } from "react";
import { Layers2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Ajuda } from "@/components/ajuda";
import type { OverlapItem } from "@/lib/overlap";

export type OverlapDate = { date: string; overlaps: OverlapItem[] };

const br = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");
/** “Maria (14:00–15:00) e Joana (14:30–15:00)” */
const who = (list: OverlapItem[]) => {
  const parts = list.map((o) => `${o.customer} (${o.start}–${o.end})`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}` : parts[0] ?? "";
};

export function OverlapConfirmDialog({
  open,
  onOpenChange,
  items,
  pending = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** 1 item sem lista = avulso; vários = recorrência/pacote */
  items: OverlapDate[];
  pending?: boolean;
  onConfirm: () => void;
}) {
  const single = items.length === 1;
  // foco inicial no Cancelar (a opção segura), não no “?” da ajuda
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent
        className="max-h-[92svh] max-w-md overflow-y-auto"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          cancelRef.current?.focus();
        }}
        data-testid="dialogo-sobreposto"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-heading text-xl">
            <Layers2 className="h-5 w-5 shrink-0 text-primary" /> Horário ocupado
            <Ajuda id="sobreposto-confirmar" className="-ml-1" />
          </DialogTitle>
          <DialogDescription className="text-left text-sm text-foreground" data-testid="texto-sobreposto">
            {single ? (
              <>Esse horário sobrepõe o atendimento de {who(items[0].overlaps)}. Agendar mesmo assim?</>
            ) : (
              <>Essas {items.length} datas sobrepõem outros atendimentos. Agendar todas mesmo assim?</>
            )}
          </DialogDescription>
        </DialogHeader>

        {!single && (
          <ul className="max-h-56 space-y-1 overflow-y-auto rounded-lg bg-secondary/40 p-2 text-sm" data-testid="lista-sobreposto">
            {items.map((it) => (
              <li key={it.date} className="flex gap-2">
                <span className="w-12 shrink-0 font-medium">{br(it.date)}</span>
                <span className="min-w-0 break-words text-muted-foreground">{who(it.overlaps)}</span>
              </li>
            ))}
          </ul>
        )}

        <p className="rounded-lg border border-dashed border-primary/60 p-3 text-xs text-muted-foreground">
          {single ? "O agendamento entra" : "As datas entram"} como <strong>encaixe sobreposto</strong> (selo “Encaixe” na agenda).
          Só cabe um por trecho.
        </p>

        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:gap-2">
          <Button
            type="button"
            ref={cancelRef}
            variant="outline"
            className="h-11"
            disabled={pending}
            onClick={() => onOpenChange(false)}
            data-testid="sobreposto-cancelar"
          >
            Cancelar
          </Button>
          <Button type="button" className="h-11" disabled={pending} onClick={onConfirm} data-testid="sobreposto-confirmar">
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Layers2 className="mr-1.5 h-4 w-4" />}
            Agendar sobreposto
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
