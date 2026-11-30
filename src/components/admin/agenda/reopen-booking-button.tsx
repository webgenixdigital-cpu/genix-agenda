"use client";

// "Reabrir atendimento": desfaz uma conclusão feita por engano (46_reabrir_atendimento.sql).
// ReopenBookingButton (botão + diálogo): Histórico da ficha do cliente.
// ReopenDialog (só o diálogo): Agenda, aberto pelo BookingDialogsProvider (fora do cartão).
import { Ajuda } from "@/components/ajuda";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { reopenBooking } from "@/app/admin/(painel)/agenda/actions";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ActionTile } from "@/components/admin/agenda/action-tile";

type ReopenProps = {
  bookingId: string;
  customerName: string;
  /** sessão de pacote: explica que a sessão continua reservada para este horário */
  packageSession?: boolean;
};

export function ReopenDialog({
  open,
  onOpenChange,
  bookingId,
  customerName,
  packageSession = false,
}: ReopenProps & { open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Reabrir atendimento?"
      description={
        <>
          <p>O atendimento de {customerName} volta para “Confirmado”, como se ainda não tivesse sido concluído:</p>
          <ul className="list-disc space-y-1 pl-5 text-left">
            <li>o lançamento automático deste atendimento sai do caixa (lançamentos manuais não mudam);</li>
            <li>deixa de contar na comissão, em “Meus ganhos” e nas visitas do cliente;</li>
            {packageSession && <li>a sessão do pacote continua reservada para este horário (volta ao saldo só se cancelar);</li>}
            {packageSession && (
              <li>
                se esta sessão fechou o ciclo de um pacote que renova sozinho, a renovação é desfeita (quando o novo ciclo ainda
                não tem sessão concluída nem pagamento);
              </li>
            )}
            <li>uma avaliação já enviada continua; o link de avaliação fica pausado até concluir de novo.</li>
          </ul>
          <p>Depois é só concluir de novo, com o valor e a forma de pagamento certos. Fica registrado no histórico.</p>
        </>
      }
      confirmLabel="Reabrir"
      pending={pending}
      testId={`reabrir-${bookingId}`}
      onConfirm={() =>
        start(async () => {
          const r = await reopenBooking(bookingId);
          if (!r) return; // demonstração: o servidor redirecionou
          onOpenChange(false);
          if (!r.ok) return void toast.error(r.error);
          if (r.renewal === "desfeita") toast.success("Atendimento reaberto · a renovação automática do pacote foi desfeita");
          else if (r.renewal === "mantida")
            toast.warning(
              "Atendimento reaberto. A renovação do pacote foi mantida: o novo ciclo já tem sessão concluída ou pagamento.",
              { duration: 10000 }
            );
          else toast.success("Atendimento reaberto");
          router.refresh();
        })
      }
    />
  );
}

/** Botão "Reabrir atendimento" (+ ajuda). Sem onOpen, abre o próprio diálogo (ficha do cliente). */
export function ReopenBookingButton({
  onOpen,
  variant = "button",
  ...props
}: ReopenProps & {
  /** Agenda: quem abre é o BookingDialogsProvider */
  onOpen?: () => void;
  /** "tile": botão quadrado da fileira de ações (cartão e ficha) */
  variant?: "button" | "tile";
}) {
  const [open, setOpen] = useState(false);
  const onClick = () => (onOpen ? onOpen() : setOpen(true));

  return (
    <>
      {variant === "tile" ? (
        <ActionTile icon={<RotateCcw />} label="Reabrir" onClick={onClick} data-testid={`btn-reabrir-${props.bookingId}`} />
      ) : (
        <Button size="sm" variant="outline" className="h-10" onClick={onClick} data-testid={`btn-reabrir-${props.bookingId}`}>
          <RotateCcw className="mr-1.5 h-4 w-4" />
          Reabrir atendimento
        </Button>
      )}
      <Ajuda id="reabrir-atendimento" className={variant === "tile" ? "my-0 self-center" : undefined} />
      {!onOpen && <ReopenDialog open={open} onOpenChange={setOpen} {...props} />}
    </>
  );
}
