"use client";

// Ficha do tutor (91): “Em aberto” — atendimentos, pacotes e leva e traz ainda não pagos,
// de todos os pets do cliente, com data e serviço. “Receber” junta o que estiver marcado
// numa fatura só: o banco reparte do mais antigo para o mais novo (register_customer_payment).
import { useMemo, useState } from "react";
import { Wallet } from "lucide-react";
import type { OpenItemKind } from "@/app/admin/(painel)/agenda/actions";
import { Ajuda } from "@/components/ajuda";
import {
  TutorReceiveDialog,
  openItemKey as keyOf,
  openItemsTotal,
  type OpenItem,
  type TutorInvoice,
} from "@/components/admin/clientes/tutor-receive-dialog";
import { Button } from "@/components/ui/button";
import { brl } from "@/lib/format";

export type { OpenItem };

const KIND_LABEL: Record<OpenItemKind, string> = { booking: "Atendimento", package: "Pacote", transport: "Leva e traz" };
const br = (d: string) => d.split("-").reverse().join("/");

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
  const [checked, setChecked] = useState<Set<string>>(() => new Set(items.map(keyOf)));
  const [open, setOpen] = useState(false);
  // cópia do que foi marcado, tirada ao abrir (a lista pode ser redesenhada pelo servidor)
  const [invoice, setInvoice] = useState<TutorInvoice | null>(null);

  const total = useMemo(() => openItemsTotal(items), [items]);
  const selected = items.filter((i) => checked.has(keyOf(i)));
  const selectedTotal = openItemsTotal(selected);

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
    setInvoice({ customerId, customerName, items: selected.map((i) => ({ ...i })) });
    setOpen(true);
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

      <TutorReceiveDialog open={open} onClose={() => setOpen(false)} invoice={invoice} today={today} />
    </section>
  );
}
