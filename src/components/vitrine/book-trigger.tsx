"use client";

// Botão que pede a abertura do agendamento.
// O BookingWizard (próximo passo) escuta o evento "genix:book".
import { Button, type ButtonProps } from "@/components/ui/button";

export const BOOK_EVENT = "genix:book";
/** 103: o cartão “Seu pedido” da Nix abre o agendamento já em “Seus dados” */
export const NIX_BOOK_EVENT = "genix:nix-book";
export type NixBookDetail = {
  chatId: string;
  serviceId: string;
  date: string; // yyyy-MM-dd
  time: string; // HH:MM
  professionalId: string | null;
};

export function BookTrigger({
  serviceId,
  children,
  ...props
}: ButtonProps & { serviceId?: string }) {
  return (
    <Button
      {...props}
      onClick={() => window.dispatchEvent(new CustomEvent(BOOK_EVENT, { detail: { serviceId } }))}
    >
      {children}
    </Button>
  );
}