"use client";

import { useTransition } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteBlock } from "@/app/admin/(painel)/bloqueios/actions";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/use-confirm";

export function DeleteBlockButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  const [ask, confirmDialog] = useConfirm();

  return (
    <>
    <Button
      variant="ghost"
      size="icon"
      className="h-11 w-11 shrink-0 text-muted-foreground hover:bg-red-50 hover:text-destructive"
      disabled={pending}
      aria-label="Remover bloqueio"
      data-testid={`btn-remover-bloqueio-${id}`}
      onClick={async () => {
        if (!(await ask("Remover este bloqueio? Os horários voltam a aparecer na vitrine.", { title: "Remover bloqueio", confirmLabel: "Remover", destructive: true, testId: "confirmar-remover-bloqueio" }))) return;
        start(async () => {
          const r = await deleteBlock(id);
          if (!r) return; // demonstração: o servidor redirecionou
          if (r.ok) toast.success("Bloqueio removido");
          else toast.error(r.error);
        });
      }}
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
    </Button>
    {confirmDialog}
    </>
  );
}
