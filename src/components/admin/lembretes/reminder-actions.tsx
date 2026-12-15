"use client";

import { useTransition } from "react";
import { MessageCircle, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { markReminderSent } from "@/app/admin/(painel)/lembretes/actions";
import { Button } from "@/components/ui/button";

/** ids: 99, todos os agendamentos do lembrete (vários pets do mesmo tutor); o 1º dá nome ao botão */
export function SendReminderButton({ ids, href }: { ids: string[]; href: string }) {
  const id = ids[0];
  const [, start] = useTransition();
  return (
    <Button asChild className="h-11 bg-whatsapp text-white hover:bg-whatsapp-hover">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        data-testid={`btn-enviar-lembrete-${id}`}
        onClick={() =>
          start(async () => {
            const r = await markReminderSent(ids, true);
            if (!r) return; // demonstração: o servidor redirecionou
            if (!r.ok) toast.error(r.error);
          })
        }
      >
        <MessageCircle className="mr-1.5 h-4 w-4" /> Enviar lembrete
      </a>
    </Button>
  );
}

export function UndoReminderButton({ ids }: { ids: string[] }) {
  const id = ids[0];
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-10 text-muted-foreground"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await markReminderSent(ids, false);
          if (!r) return; // demonstração: o servidor redirecionou
          if (r.ok) toast.success("Voltou para a fila");
          else toast.error(r.error);
        })
      }
      data-testid={`btn-desfazer-lembrete-${id}`}
    >
      <RotateCcw className="mr-1.5 h-4 w-4" /> Voltar para a fila
    </Button>
  );
}
