"use client";

// Desconto do agendamento (R$ ou %, motivo opcional), usado no Editar e no Concluir.
// Quem grava é o banco (booking_set_discount): limite do profissional, status e plano.
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { setBookingDiscount, type BookingEditInfo, type DiscountKind } from "@/app/admin/(painel)/agenda/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { brl } from "@/lib/format";
import { cn } from "@/lib/utils";

export const pctText = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

/** "1.234,56" ou "10,5" (vírgula decimal) e também "10.5" */
function parseValue(value: string) {
  return Number(value.includes(",") ? value.replace(/\./g, "").replace(",", ".") : value);
}

export function DiscountEditor({
  bookingId,
  info,
  onChanged,
  disabled = false,
  testIdPrefix = "",
}: {
  bookingId: string;
  info: BookingEditInfo;
  /** depois de aplicar ou remover: recarregar o resumo */
  onChanged: () => void | Promise<void>;
  disabled?: boolean;
  /** prefixo dos data-testid (o Editar pode abrir por cima do Concluir) */
  testIdPrefix?: string;
}) {
  const [pending, start] = useTransition();
  const [kind, setKind] = useState<DiscountKind>("valor");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");

  // começa com o que já está no agendamento
  useEffect(() => {
    setKind(info.discount_kind ?? "valor");
    setValue(info.discount_input ? String(info.discount_input).replace(".", ",") : "");
    setReason(info.discount_reason ?? "");
  }, [info]);

  const limit = info.discount_limit ?? null; // null = sem limite
  const canDiscount = limit === null || limit > 0;
  const busy = pending || disabled;
  const tid = (id: string) => `${testIdPrefix}${id}`;

  function apply(clear = false) {
    const n = parseValue(value);
    if (!clear && (!Number.isFinite(n) || n <= 0)) return void toast.error("Informe o valor do desconto.");
    start(async () => {
      const r = await setBookingDiscount(bookingId, clear ? null : kind, clear ? null : n, reason);
      if (!r) return; // demonstração: o servidor redirecionou
      if (!r.ok) return void toast.error(r.error);
      toast.success(clear ? "Desconto removido" : "Desconto aplicado");
      await onChanged();
    });
  }

  if (!canDiscount) {
    return (
      <p className="text-sm text-muted-foreground">
        Desconto só pela matriz ou pela recepção.
        {info.discount_amount > 0 && ` Desconto atual: ${brl(info.discount_amount)}.`}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {limit !== null && limit > 0 && <p className="text-xs text-muted-foreground">Seu limite: {pctText(limit)}%</p>}
      <div className="flex gap-2">
        <div className="flex shrink-0 rounded-lg border p-1" role="group" aria-label="Tipo de desconto">
          {(["valor", "percentual"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              disabled={busy}
              aria-pressed={kind === k}
              className={cn(
                "h-9 min-w-[44px] rounded-md px-3 text-sm font-semibold",
                kind === k ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              )}
              data-testid={tid(`desconto-tipo-${k}`)}
            >
              {k === "valor" ? "R$" : "%"}
            </button>
          ))}
        </div>
        <Input
          inputMode="decimal"
          placeholder={kind === "valor" ? "0,00" : "0"}
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/[^\d,.]/g, ""))}
          onKeyDown={(e) => {
            if (e.key === "Enter") apply();
          }}
          disabled={busy}
          className="h-11"
          aria-label="Valor do desconto"
          data-testid={tid("input-desconto")}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={tid(`motivo-${bookingId}`)} className="text-xs text-muted-foreground">
          Motivo (opcional)
        </Label>
        <Input
          id={tid(`motivo-${bookingId}`)}
          maxLength={120}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          disabled={busy}
          className="h-11"
          placeholder="Ex.: negociado na hora, cliente fiel"
          data-testid={tid("input-motivo-desconto")}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="h-11" disabled={busy} onClick={() => apply()} data-testid={tid("btn-aplicar-desconto")}>
          Aplicar desconto
        </Button>
        {info.discount_kind && (
          <Button
            variant="ghost"
            className="h-11 text-destructive hover:bg-red-50 hover:text-destructive"
            disabled={busy}
            onClick={() => apply(true)}
            data-testid={tid("btn-remover-desconto")}
          >
            Remover desconto
          </Button>
        )}
      </div>
    </div>
  );
}
