"use client";

// 92: desconto só no leva e traz (R$ ou %), usado no Concluir.
// Quem grava é o banco (booking_set_transport_discount): limite do profissional e status.
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { setTransportDiscount, type DiscountKind, type TransportCharge } from "@/app/admin/(painel)/agenda/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { pctText } from "@/components/admin/agenda/discount-editor";
import { brl } from "@/lib/format";
import { cn } from "@/lib/utils";

/** "1.234,56" ou "10,5" (vírgula decimal) e também "10.5" */
function parseValue(value: string) {
  return Number(value.includes(",") ? value.replace(/\./g, "").replace(",", ".") : value);
}

export function TransportDiscountEditor({
  bookingId,
  charge,
  onChanged,
  disabled = false,
}: {
  bookingId: string;
  charge: TransportCharge;
  /** depois de aplicar ou remover: recarregar a linha do leva e traz */
  onChanged: () => void | Promise<void>;
  disabled?: boolean;
}) {
  const [pending, start] = useTransition();
  const [kind, setKind] = useState<DiscountKind>("valor");
  const [value, setValue] = useState("");

  useEffect(() => {
    setKind("valor");
    setValue(charge.discount > 0 ? String(charge.discount).replace(".", ",") : "");
  }, [charge]);

  const limit = charge.discount_limit; // null = sem limite
  const canDiscount = limit === null || limit > 0;
  const busy = pending || disabled;

  function apply(clear = false) {
    const n = parseValue(value);
    if (!clear && (!Number.isFinite(n) || n <= 0)) return void toast.error("Informe o valor do desconto.");
    start(async () => {
      const r = await setTransportDiscount(bookingId, clear ? null : kind, clear ? null : n);
      if (!r) return; // demonstração: o servidor redirecionou
      if (!r.ok) return void toast.error(r.error);
      toast.success(clear ? "Desconto do leva e traz removido" : "Desconto no leva e traz aplicado");
      await onChanged();
    });
  }

  if (!canDiscount) {
    return (
      <p className="text-sm text-muted-foreground">
        Desconto só pela matriz ou pela recepção.
        {charge.discount > 0 && ` Desconto atual: ${brl(charge.discount)}.`}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Taxa: {brl(charge.fee)}
        {limit !== null && limit > 0 && ` · seu limite: ${pctText(limit)}%`}
      </p>
      <div className="flex gap-2">
        <div className="flex shrink-0 rounded-lg border p-1" role="group" aria-label="Tipo de desconto do leva e traz">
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
              data-testid={`concluir-leva-desconto-tipo-${k}`}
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
          aria-label="Valor do desconto do leva e traz"
          data-testid="concluir-input-leva-desconto"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="h-11" disabled={busy} onClick={() => apply()} data-testid="btn-aplicar-leva-desconto">
          Aplicar desconto
        </Button>
        {charge.discount > 0 && (
          <Button
            variant="ghost"
            className="h-11 text-destructive hover:bg-red-50 hover:text-destructive"
            disabled={busy}
            onClick={() => apply(true)}
            data-testid="btn-remover-leva-desconto"
          >
            Remover desconto
          </Button>
        )}
      </div>
    </div>
  );
}
