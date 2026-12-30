"use client";

// Pagamentos pendentes no nicho pet (112): um cartão por tutor, com tudo o que ele tem em
// aberto (todos os pets, pacotes e leva e traz) e um “Receber” só. Diálogo fora dos itens da
// lista, com cópia da fatura escolhida (lição do PR 43).
import { useState } from "react";
import Link from "next/link";
import { Wallet } from "lucide-react";
import type { PendingPaymentItem } from "@/lib/agenda-data";
import { TutorReceiveDialog, openItemsTotal, type OpenItem, type TutorInvoice } from "@/components/admin/clientes/tutor-receive-dialog";
import { PendingPaymentsList } from "@/components/admin/agenda/pending-payments-list";
import { Button } from "@/components/ui/button";
import { brl } from "@/lib/format";
import { formatPhone } from "@/lib/phone";

const br = (iso: string) => iso.split("-").reverse().join("/");
const toOpen = (p: PendingPaymentItem): OpenItem => ({
  kind: p.kind, id: p.id, ref_date: p.ref_date, description: p.description, pet_name: p.pet_name ?? null,
  total: p.total, paid: p.paid, balance: p.amount,
});

export function TutorBillsList({ items, today }: { items: PendingPaymentItem[]; today: string }) {
  const [invoice, setInvoice] = useState<TutorInvoice | null>(null);
  const [open, setOpen] = useState(false);

  const tutors = new Map<string, PendingPaymentItem[]>();
  for (const p of items) if (p.customer_id) tutors.set(p.customer_id, [...(tutors.get(p.customer_id) ?? []), p]);
  // atendimento sem cliente ligado não tem fatura: continua com o próprio botão
  const loose = items.filter((p) => !p.customer_id);

  return (
    <>
      {tutors.size > 0 && (
        <ul className="space-y-3" data-testid="lista-faturas-tutor">
          {Array.from(tutors.entries()).map(([id, list]) => {
            const bill = list.map(toOpen);
            const total = openItemsTotal(bill);
            return (
              <li key={id} className="rounded-2xl border bg-card p-4" data-testid={`fatura-${id}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/admin/clientes/${id}`} className="tap-target font-semibold hover:underline" data-testid={`link-fatura-${id}`}>
                      {list[0].customer_name}
                    </Link>
                    {list[0].customer_phone && (
                      <p className="text-xs text-muted-foreground">{formatPhone(list[0].customer_phone, list[0].customer_phone_country)}</p>
                    )}
                  </div>
                  <p className="shrink-0 text-lg font-semibold">{brl(total)}</p>
                </div>
                <ul className="mt-2 divide-y rounded-xl border text-sm">
                  {bill.map((i) => (
                    <li key={`${i.kind}-${i.id}`} className="flex justify-between gap-3 px-3 py-2">
                      <span className="min-w-0">
                        {i.pet_name && <strong className="font-semibold">{i.pet_name}: </strong>}
                        {i.description}
                        <span className="block text-xs text-muted-foreground">
                          {br(i.ref_date)}
                          {i.paid > 0 && ` · já pago ${brl(i.paid)} de ${brl(i.total)}`}
                        </span>
                      </span>
                      <span className="shrink-0">{brl(i.balance)}</span>
                    </li>
                  ))}
                </ul>
                <Button
                  className="mt-3 h-11 w-full sm:w-auto"
                  onClick={() => {
                    setInvoice({ customerId: id, customerName: list[0].customer_name, items: bill });
                    setOpen(true);
                  }}
                  data-testid={`btn-receber-fatura-${id}`}
                >
                  <Wallet className="mr-1.5 h-4 w-4" /> Receber {brl(total)}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {(loose.length > 0 || tutors.size === 0) && <PendingPaymentsList items={loose} today={today} />}
      <TutorReceiveDialog open={open} onClose={() => setOpen(false)} invoice={invoice} today={today} />
    </>
  );
}
