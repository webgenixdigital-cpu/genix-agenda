"use client";

// Ficha do tutor (91): “Em aberto” — atendimentos, pacotes e leva e traz ainda não pagos,
// de todos os pets do cliente, com data e serviço. “Receber” junta o que estiver marcado
// numa fatura só: o banco reparte do mais antigo para o mais novo (register_customer_payment).
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { registerCustomerPayment, type OpenItemKind } from "@/app/admin/(painel)/agenda/actions";
import { Ajuda } from "@/components/ajuda";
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

const KIND_LABEL: Record<OpenItemKind, string> = { booking: "Atendimento", package: "Pacote", transport: "Leva e traz" };
const keyOf = (i: { kind: string; id: string }) => `${i.kind}:${i.id}`;
const br = (d: string) => d.split("-").reverse().join("/");
const cents = (n: number) => Math.round(n * 100);

export function OpenItemsCard({
  customerId,
  customerName,
  items,
  canReceive,
  today,
}: {
  customerId: string;
  customerName: string;
  items: OpenItem[];
  /** matriz/recepção num plano com caixa */
  canReceive: boolean;
  /** hoje no fuso do espaço (AAAA-MM-DD) */
  today: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [checked, setChecked] = useState<Set<string>>(() => new Set(items.map(keyOf)));
  const [open, setOpen] = useState(false);
  // cópia do que foi marcado, tirada ao abrir (a lista pode ser redesenhada pelo servidor)
  const [chosen, setChosen] = useState<OpenItem[]>([]);
  const [rows, setRows] = useState<SplitRow[]>([]);
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | null>(null);

  const total = useMemo(() => items.reduce((s, i) => s + cents(i.balance), 0) / 100, [items]);
  const selected = items.filter((i) => checked.has(keyOf(i)));
  const selectedTotal = selected.reduce((s, i) => s + cents(i.balance), 0) / 100;
  const due = chosen.reduce((s, i) => s + cents(i.balance), 0) / 100;
  const summary = splitSummary(rows, due);

  function toggle(k: string) {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  }

  function openReceive() {
    if (selected.length === 0) return;
    setChosen(selected.map((i) => ({ ...i })));
    setRows([newRow()]);
    setDate(today);
    setError(null);
    setOpen(true);
  }

  function save() {
    const parts = splitParts(rows, due);
    if (typeof parts === "string") return setError(parts);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) return setError("A data do pagamento não pode ser no futuro.");
    setError(null);
    start(async () => {
      const r = await registerCustomerPayment({
        customerId,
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
      setOpen(false);
      router.refresh();
    });
  }

  if (items.length === 0) return null;

  return (
    <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4" data-testid="ficha-em-aberto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1 font-heading text-xl">
          Em aberto <Ajuda id="fatura-tutor" />
        </h2>
        <p className="text-sm">
          Total <strong className="text-amber-900">{brl(total)}</strong>
        </p>
      </div>

      <ul className="mt-3 divide-y rounded-xl border bg-card">
        {items.map((i) => {
          const k = keyOf(i);
          const id = `aberto-${i.kind}-${i.id}`;
          return (
            <li key={k} className="flex items-start gap-3 p-3">
              {canReceive && (
                <input
                  id={id}
                  type="checkbox"
                  className="tap-target mt-0.5 h-5 w-5 shrink-0 accent-primary"
                  checked={checked.has(k)}
                  onChange={() => toggle(k)}
                  data-testid={`check-${id}`}
                />
              )}
              <label htmlFor={canReceive ? id : undefined} className="min-w-0 flex-1 text-sm">
                <span className="block font-medium">
                  {br(i.ref_date)} · {i.description}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {[KIND_LABEL[i.kind], i.pet_name].filter(Boolean).join(" · ")}
                  {i.paid > 0 && ` · já pago ${brl(i.paid)} de ${brl(i.total)}`}
                </span>
              </label>
              <span className="shrink-0 text-sm font-semibold">{brl(i.balance)}</span>
            </li>
          );
        })}
      </ul>

      {canReceive && (
        <Button
          className="mt-3 h-12 w-full text-base"
          disabled={selected.length === 0}
          onClick={openReceive}
          data-testid="btn-receber-tutor"
        >
          <Wallet className="mr-1.5 h-5 w-5" />
          {selected.length === 0 ? "Marque o que vai receber" : `Receber ${brl(selectedTotal)}`}
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92svh] w-[calc(100%-1.5rem)] max-w-sm overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-2xl">Receber do tutor</DialogTitle>
            <DialogDescription>
              {customerName} · {chosen.length} {chosen.length === 1 ? "item" : "itens"}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <ul className="space-y-1 rounded-xl border p-3 text-sm" data-testid="receber-tutor-itens">
              {chosen.map((i) => (
                <li key={keyOf(i)} className="flex justify-between gap-2">
                  <span className="min-w-0">
                    {br(i.ref_date)} · {i.description}
                    {i.pet_name && <span className="text-muted-foreground"> ({i.pet_name})</span>}
                  </span>
                  <span className="shrink-0 font-medium">{brl(i.balance)}</span>
                </li>
              ))}
              <li className="flex justify-between border-t pt-1 font-semibold">
                <span>Total</span>
                <span>{brl(due)}</span>
              </li>
            </ul>

            <div className="space-y-1.5">
              <Label>Forma de pagamento</Label>
              <PaymentSplit rows={rows} onChange={setRows} due={due} disabled={pending} testId="receber-tutor" />
            </div>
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
              disabled={pending || !summary.valid}
              onClick={save}
              data-testid="btn-confirmar-receber-tutor"
            >
              {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : `Confirmar e lançar ${brl(summary.valid ? summary.sum : due)}`}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
