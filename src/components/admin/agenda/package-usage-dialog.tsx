"use client";

// 86 — “Dar baixa” direto pela Agenda: sessão de pacote usada fora da agenda
// (cliente chegou sem horário). Mesma baixa da ficha (package_usage_add, 74).
import { useState, useTransition } from "react";
import Link from "next/link";
import { CalendarCheck, Loader2, PawPrint } from "lucide-react";
import { toast } from "sonner";
import { completePackageSession, packagesForUsage, type CustomerHit, type UsagePackage } from "@/app/admin/(painel)/agenda/actions";
import { addPackageUsage } from "@/app/admin/(painel)/clientes/actions";
import { CustomerSearch } from "@/components/admin/agenda/customer-search";
import { Ajuda } from "@/components/ajuda";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

const br = (iso: string) => iso.split("-").reverse().join("/");

export function PackageUsageDialog({ today }: { today: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [customer, setCustomer] = useState<CustomerHit | null>(null);
  const [packages, setPackages] = useState<UsagePackage[] | null>(null);
  const [itemId, setItemId] = useState("");
  // 86: sessão agendada escolhida para a baixa (pede confirmação)
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoad] = useTransition();
  const [pending, start] = useTransition();

  function reset() {
    setName("");
    setCustomer(null);
    setPackages(null);
    setItemId("");
    setSessionId(null);
    setDate(today);
    setNote("");
    setError(null);
  }

  function pick(c: CustomerHit) {
    setCustomer(c);
    setName(c.name);
    setItemId("");
    setError(null);
    startLoad(async () => {
      const r = await packagesForUsage(c.id);
      if (!r) return;
      if (!r.ok) return setError(r.error);
      setPackages(r.packages);
      // um serviço só com o que baixar: já vem escolhido
      const withBalance = r.packages.flatMap((p) => p.items.filter((i) => i.remaining > 0 || i.scheduled.length > 0));
      if (withBalance.length === 1) setItemId(withBalance[0].id);
    });
  }

  const pkg = packages?.find((p) => p.items.some((i) => i.id === itemId)) ?? null;
  const item = pkg?.items.find((i) => i.id === itemId) ?? null;

  // sessão agendada: o banho já foi feito (ou precisa contar) → conclui a sessão, sem caixa
  function baixaAgendada(bookingId: string) {
    if (!customer) return;
    setError(null);
    start(async () => {
      const r = await completePackageSession(bookingId);
      if (!r) return; // demonstração: o servidor redirecionou
      setSessionId(null);
      if (!r.ok) return setError(r.error);
      toast.success(`Baixa feita · sessão de ${item?.serviceName ?? "pacote"} concluída`);
      reset();
      setOpen(false);
    });
  }

  function save() {
    if (!customer || !itemId || !pkg) return setError("Escolha o serviço do pacote.");
    if (!item || item.remaining <= 0) return setError("Esse serviço não tem sessão livre. Dê baixa numa sessão agendada.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || date < pkg.soldOn) {
      return setError("Escolha uma data entre a venda do pacote e hoje.");
    }
    setError(null);
    start(async () => {
      const r = await addPackageUsage(customer.id, itemId, date, note);
      if (!r) return; // demonstração: o servidor redirecionou
      if (!r.ok) return setError(r.error);
      toast.success(`Baixa feita · ${item?.serviceName ?? "sessão"} de ${customer.name}${r.renewed ? " · pacote renovado" : ""}`);
      reset();
      setOpen(false);
    });
  }

  return (
    <>
      <Button variant="outline" className="h-11" onClick={() => setOpen(true)} data-testid="btn-dar-baixa-agenda">
        <CalendarCheck className="mr-1.5 h-4 w-4" /> Dar baixa
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          if (!o) reset();
          setOpen(o);
        }}
      >
        <DialogContent className="max-h-[92svh] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-2xl">
              Dar baixa em pacote <Ajuda id="dar-baixa-agenda" className="-ml-2" />
            </DialogTitle>
            <DialogDescription>Sessão usada fora da agenda. Não cria agendamento nem lançamento no caixa.</DialogDescription>
          </DialogHeader>

          <form className="min-w-0 space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <div className="space-y-1.5">
              <Label htmlFor="baixa-cliente">Cliente</Label>
              <CustomerSearch
                id="baixa-cliente"
                value={name}
                onChange={(v) => {
                  setName(v);
                  if (customer) {
                    setCustomer(null);
                    setPackages(null);
                    setItemId("");
                  }
                }}
                onPick={pick}
                onClear={reset}
              />
            </div>

            {loading && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Carregando os pacotes…
              </p>
            )}

            {customer && packages && packages.length === 0 && (
              <p className="rounded-xl bg-secondary p-3 text-sm" data-testid="baixa-sem-pacote">
                {customer.name} não tem pacote ativo.{" "}
                <Link href={`/admin/clientes/${customer.id}`} className="underline">Abrir a ficha</Link>
              </p>
            )}

            {customer && packages && packages.length > 0 && (
              <div className="space-y-3" data-testid="baixa-pacotes">
                {packages.map((p) => (
                  <div key={p.id} className="space-y-2 rounded-xl border p-3">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                      {p.name}
                      {p.petName && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">
                          <PawPrint className="h-3 w-3" aria-hidden /> {p.petName}
                        </span>
                      )}
                      {p.expiresAt && <span className="text-xs font-normal text-muted-foreground">vale até {br(p.expiresAt)}</span>}
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {p.items.map((i) => (
                        <button
                          key={i.id}
                          type="button"
                          disabled={i.remaining <= 0 && i.scheduled.length === 0}
                          aria-pressed={itemId === i.id}
                          onClick={() => {
                            setItemId(i.id);
                            setSessionId(null);
                            if (date < p.soldOn) setDate(today);
                          }}
                          className={cn(
                            "flex min-h-11 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm disabled:opacity-50",
                            itemId === i.id ? "border-primary bg-primary text-primary-foreground" : "bg-white",
                          )}
                          data-testid={`btn-baixa-item-${i.id}`}
                        >
                          <span className="min-w-0 truncate">{i.serviceName}</span>
                          <span className="shrink-0 text-xs">
                            {i.remaining > 0
                              ? `${i.remaining}/${i.total} livres`
                              : i.scheduled.length > 0
                                ? `${i.scheduled.length} ${i.scheduled.length === 1 ? "agendada" : "agendadas"}`
                                : "sem saldo"}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">Sessão agendada não conta como livre: para ela, dê baixa na própria sessão.</p>
              </div>
            )}

            {item && item.scheduled.length > 0 && (
              <div className="space-y-2 rounded-xl bg-teal-50 p-3 text-sm text-teal-900" data-testid="baixa-agendadas">
                <p className="font-semibold">
                  {item.remaining > 0 ? "Ou dê baixa numa sessão agendada" : "Dê baixa numa sessão agendada"}
                </p>
                <p className="text-xs">A sessão fica concluída e conta como usada. Nada entra no caixa.</p>
                <ul className="space-y-1">
                  {item.scheduled.map((x) => (
                    <li key={x.bookingId} className="flex items-center gap-2">
                      <span className="min-w-0 flex-1">{br(x.date)} às {x.time}</span>
                      {sessionId === x.bookingId ? (
                        <Button
                          type="button"
                          size="sm"
                          className="h-11 shrink-0 bg-teal-700 hover:bg-teal-800"
                          disabled={pending}
                          onClick={() => baixaAgendada(x.bookingId)}
                          data-testid={`btn-confirmar-baixa-sessao-${x.bookingId}`}
                        >
                          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirmar baixa"}
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-11 shrink-0"
                          disabled={pending}
                          onClick={() => setSessionId(x.bookingId)}
                          data-testid={`btn-baixa-sessao-${x.bookingId}`}
                        >
                          Já foi feita
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {item && item.remaining > 0 && pkg && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="baixa-data">Data</Label>
                  <Input
                    id="baixa-data"
                    type="date"
                    className="h-11 min-w-0"
                    min={pkg.soldOn}
                    max={today}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    data-testid="input-baixa-agenda-data"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="baixa-obs">Observação</Label>
                  <Input
                    id="baixa-obs"
                    className="h-11 min-w-0"
                    placeholder="opcional"
                    maxLength={200}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    data-testid="input-baixa-agenda-obs"
                  />
                </div>
              </div>
            )}

            {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-destructive">{error}</p>}

            <Button type="submit" className="h-12 w-full text-base" disabled={pending || !item || item.remaining <= 0} data-testid="btn-confirmar-baixa-agenda">
              {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : item && item.remaining <= 0 ? "Escolha a sessão agendada acima" : "Dar baixa (sessão livre)"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
