"use client";

// 90: confirmação com o diálogo da marca no lugar do window.confirm() (que falha no navegador do
// WhatsApp/Instagram). Uso: const [ask, confirmDialog] = useConfirm();
//   if (!(await ask("Excluir este lançamento?", { confirmLabel: "Excluir", destructive: true }))) return;
//   ...e renderize {confirmDialog} no JSX.
import { useCallback, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";

export type ConfirmOptions = {
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  /** prefixo dos data-testid (`<testId>-sim` / `<testId>-nao`) */
  testId?: string;
};

export function useConfirm(): [(message: ReactNode, opts?: ConfirmOptions) => Promise<boolean>, ReactNode] {
  const [state, setState] = useState<{ message: ReactNode; opts: ConfirmOptions } | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);

  const ask = useCallback((message: ReactNode, opts: ConfirmOptions = {}) => {
    resolver.current?.(false); // pergunta anterior sem resposta = não
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setState({ message, opts });
    });
  }, []);

  const close = (v: boolean) => {
    resolver.current?.(v);
    resolver.current = null;
    setState(null);
  };

  const dialog = (
    <ConfirmDialog
      open={!!state}
      onOpenChange={(o) => !o && close(false)}
      title={state?.opts.title ?? "Confirmar?"}
      description={state?.message ? <p className="whitespace-pre-line">{state.message}</p> : undefined}
      confirmLabel={state?.opts.confirmLabel ?? "Confirmar"}
      cancelLabel={state?.opts.cancelLabel ?? "Voltar"}
      destructive={state?.opts.destructive}
      onConfirm={() => close(true)}
      testId={state?.opts.testId ?? "confirmar"}
    />
  );

  return [ask, dialog];
}
