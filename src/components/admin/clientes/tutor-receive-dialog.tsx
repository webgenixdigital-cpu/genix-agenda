"use client";

// “Receber do tutor”: fatura única de todos os pets (91). Usada na ficha (Em aberto), nos
// Pagamentos pendentes e no Concluir. O banco reparte do mais antigo para o mais novo
// (register_customer_payment). Quem abre passa uma CÓPIA dos itens: a lista de trás pode mudar.
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { registerCustomerPayment, type OpenItemKind } from "@/app/admin/(painel)/agenda/actions";
import { PaymentSplit, newRow, splitParts, splitSummary, type SplitRow } from "@/components/admin/payment-split";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { brl } from "@/lib/format";

export type OpenItem = {
  kind: OpenItemKind;
  id: string;
  ref_date: string;
  description: string;
  pet_name: string | null;
  total: number;
  paid: number;
  balance: number;
};

export type TutorInvoice = { customerId: string; customerName: string; items: OpenItem[] };

export const openItemKey = (i: { kind: string; id: string }) => `${i.kind}:${i.id}`;
/** soma em centavos, para não acumular erro de arredondamento */
export const openItemsTotal = (items: { balance: number }[]) =>
  items.reduce((s, i) => s + Math.round(i.balance * 100), 0) / 100;
const br = (d: string) => d.split("-").reverse().join("/");

export function TutorReceiveDialog({
  open,
  onClose,
  invoice,
  today,
}: {
  open: boolean;
  onClose: () => void;
  invoice: TutorInvoice | null;
  /** hoje no fuso do espaço (AAAA-MM-DD) */
  today: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [rows, setRows] = useState<SplitRow[]>([]);
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !invoice) return;
    setChecked(new Set(invoice.items.map(openItemKey)));
    setRows([newRow()]);
    setDate(today);
    setError(null);
  }, [open, invoice, today]);

  if (!invoice) return null;
  const chosen = invoice.items.filter((i) => checked.has(openItemKey(i)));
  const due = openItemsTotal(chosen);
  const summary = splitSummary(rows, due);

  function toggle(k: string) {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
    // o total mudou: recomeça a forma de pagamento, para o valor não ficar do total antigo
    setRows([newRow()]);
  }

  function save() {
    if (!invoice) return;
    const parts = splitParts(rows, due);
    if (typeof parts === "string") return setError(parts);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) return setError("A data do pagamento não pode ser no futuro.");
    setError(null);
    start(async () => {
      const r = await registerCustomerPayment({
        customerId: invoice.customerId,
        items: chosen.map((i) => ({ kind: i.kind, id: i.id })),
        payments: parts,
        date,
      });
      if (!r) return; // demonstração: o servidor redirecionou
      if (!r.ok) return setError(r.error);
      toast.success(
        r.remaining > 0
          ? `Recebido ${brl(r.paid)}. Continua em aberto ${brl(r.remaining)}.`
          : `Recebido ${brl(r.paid)}. Tudo pago.`
      );
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent className="max-h-[92svh] w-[calc(100%-1.5rem)] max-w-sm overflow-y-auto rounded-2xl" data-testid="dialogo-receber-tutor">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl">Receber do tutor</DialogTitle>
          <DialogDescription>
            {invoice.customerName} · {chosen.length} {chosen.length === 1 ? "item" : "itens"}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <ul className="divide-y rounded-xl border text-sm" data-testid="receber-tutor-itens">
            {invoice.items.map((i) => {
              const k = openItemKey(i);
              return (
                <li key={k}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2">
                    <input
                      type="checkbox"
                      className="h-5 w-5 shrink-0 accent-primary"
                      checked={checked.has(k)}
                      disabled={pending || invoice.items.length === 1}
                      onChange={() => toggle(k)}
                      data-testid={`check-receber-${i.kind}-${i.id}`}
                    />
                    <span className="min-w-0 flex-1">
                      {i.pet_name && <strong className="font-semibold">{i.pet_name}: </strong>}
                      {i.description}
                      <span className="block text-xs text-muted-foreground">{br(i.ref_date)}</span>
                    </span>
                    <span className="shrink-0 font-medium">{brl(i.balance)}</span>
                  </label>
                </li>
              );
            })}
            <li className="flex justify-between px-3 py-2 text-base font-semibold">
              <span>Total</span>
              <span data-testid="receber-tutor-total">{brl(due)}</span>
            </li>
          </ul>

          {chosen.length > 0 && (
            <div className="space-y-1.5">
              <Label>Forma de pagamento</Label>
              <PaymentSplit rows={rows} onChange={setRows} due={due} disabled={pending} testId="receber-tutor" />
            </div>
          )}
          {summary.valid && summary.missing > 0 && (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" data-testid="aviso-receber-parcial">
              Faltam <strong>{brl(summary.missing)}</strong>. O valor entra primeiro nos itens mais antigos; o resto
              continua em aberto.
            </p>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="rt-data">Data do pagamento</Label>
            <Input
              id="rt-data"
              type="date"
              className="h-11"
              max={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              data-testid="input-data-receber-tutor"
            />
          </div>

          {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-destructive">{error}</p>}

          <Button
            className="h-12 w-full text-base"
            disabled={pending || chosen.length === 0 || !summary.valid}
            onClick={save}
            data-testid="btn-confirmar-receber-tutor"
          >
            {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : `Confirmar e lançar ${brl(summary.valid ? summary.sum : due)}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
