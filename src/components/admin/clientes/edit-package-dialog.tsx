"use client";

// 73: editar um pacote JÁ VENDIDO direto da ficha — sessões por serviço, preço,
// renovação automática e pet. Regras no banco (edit_customer_package,
// change_package_pet, set_package_auto_renew). O diálogo mora fora da lista
// (PackagesCard) e recebe uma CÓPIA do pacote na abertura.
import { useState, useTransition } from "react";
import { Loader2, Minus, PawPrint, Plus } from "lucide-react";
import { toast } from "sonner";
import { changePackagePet, editPackage, setPackageRenew } from "@/app/admin/(painel)/clientes/actions";
import type { CustomerPackage, SalePet } from "@/components/admin/clientes/packages-card";
import { maskMoney, parseMoney } from "@/components/admin/servicos/service-dialog";
import { useNicheFlags } from "@/components/admin/niche-flags";
import { Ajuda } from "@/components/ajuda";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { brl } from "@/lib/format";
import { cn } from "@/lib/utils";

const MAX_SESSIONS = 100;
const toMask = (n: number) => maskMoney(String(Math.round(n * 100)));

export function EditPackageDialog({
  pkg,
  open,
  onOpenChange,
  customerId,
  renewEnabled,
  pets,
}: {
  pkg: CustomerPackage | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  customerId: string;
  renewEnabled: boolean;
  pets?: SalePet[];
}) {
  const { petMode } = useNicheFlags();
  const [pending, start] = useTransition();
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Record<string, number>>({});
  const [price, setPrice] = useState("0,00");
  const [autoRenew, setAutoRenew] = useState(false);
  const [petId, setPetId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // preenche ao abrir (ou ao trocar de pacote)
  if (open && pkg && loadedId !== pkg.id) {
    setLoadedId(pkg.id);
    setSessions(Object.fromEntries(pkg.items.map((i) => [i.id, i.sessions_total])));
    setPrice(toMask(pkg.price));
    setAutoRenew(pkg.autoRenew);
    setPetId(pkg.petId ?? null);
    setError(null);
  }
  if (!open && loadedId !== null) setLoadedId(null);
  if (!pkg) return null;

  // já pago: pacote sem pendência foi pago por inteiro (venda paga na hora ou quitado)
  const paid = pkg.paymentPending ? pkg.amountPaid : pkg.price;
  const newPrice = parseMoney(price);
  const total = pkg.items.reduce((s, i) => s + (sessions[i.id] ?? i.sessions_total), 0);
  const itemsChanged = pkg.items.filter((i) => (sessions[i.id] ?? i.sessions_total) !== i.sessions_total);
  const priceChanged = Math.round(newPrice * 100) !== Math.round(pkg.price * 100);
  const renewChanged = renewEnabled && autoRenew !== pkg.autoRenew;
  const petChanged = petMode && !!pets?.length && petId !== (pkg.petId ?? null) && !!petId;
  const changed = itemsChanged.length > 0 || priceChanged || renewChanged || petChanged;
  const belowPaid = newPrice + 0.004 < paid;
  const tooMany = total > MAX_SESSIONS;
  const toReceive = Math.max(newPrice - paid, 0);

  function step(id: string, min: number, delta: number) {
    setSessions((s) => {
      const cur = s[id] ?? 0;
      return { ...s, [id]: Math.min(MAX_SESSIONS, Math.max(min, cur + delta)) };
    });
  }

  function save() {
    if (!pkg || !changed || belowPaid || tooMany) return;
    setError(null);
    const id = pkg.id;
    start(async () => {
      const done: string[] = [];
      if (itemsChanged.length > 0 || priceChanged) {
        const r = await editPackage(customerId, id, {
          price: priceChanged ? newPrice : null,
          items: itemsChanged.map((i) => ({ item_id: i.id, sessions: sessions[i.id] })),
        });
        if (!r) return; // demonstração: o servidor redirecionou
        if (!r.ok) return setError(r.error);
        done.push(r.renewed ? "pacote atualizado e renovado (ciclo completo)" : r.remaining > 0 ? `pacote atualizado · ${brl(r.remaining)} a receber` : "pacote atualizado");
      }
      if (petChanged && petId) {
        const r = await changePackagePet(customerId, id, petId);
        if (!r) return;
        if (!r.ok) return setError(r.error);
        done.push("pet trocado");
      }
      if (renewChanged) {
        const r = await setPackageRenew(customerId, id, autoRenew);
        if (!r) return;
        if (!r.ok) return setError(r.error);
        done.push(autoRenew ? "renovação ligada" : "renovação parada");
      }
      toast.success(done.length ? done.join(" · ").replace(/^./, (c) => c.toUpperCase()) : "Pacote atualizado");
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl">
            Editar pacote <Ajuda id="editar-pacote" className="-ml-2" />
          </DialogTitle>
          <DialogDescription>
            {pkg.name}
            {pkg.cycle > 1 ? ` · ciclo ${pkg.cycle}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Sessões por serviço</Label>
            <ul className="space-y-2" data-testid="editar-pacote-sessoes">
              {pkg.items.map((i) => {
                const min = Math.max(1, i.used);
                const v = sessions[i.id] ?? i.sessions_total;
                return (
                  <li key={i.id} className="flex items-center gap-2 rounded-xl border p-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{i.service_name}</p>
                      <p className="text-xs text-muted-foreground">
                        {i.used} {i.used === 1 ? "usada ou marcada" : "usadas ou marcadas"}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-11 w-11 shrink-0"
                      aria-label={`Menos uma sessão de ${i.service_name}`}
                      disabled={pending || v <= min}
                      onClick={() => step(i.id, min, -1)}
                      data-testid={`btn-editar-pacote-menos-${i.id}`}
                    >
                      <Minus className="h-4 w-4" />
                    </Button>
                    <span className="w-8 text-center font-heading text-xl" data-testid={`editar-pacote-qtd-${i.id}`}>
                      {v}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-11 w-11 shrink-0"
                      aria-label={`Mais uma sessão de ${i.service_name}`}
                      disabled={pending || v >= MAX_SESSIONS}
                      onClick={() => step(i.id, min, 1)}
                      data-testid={`btn-editar-pacote-mais-${i.id}`}
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </li>
                );
              })}
            </ul>
            <p className={cn("text-xs", tooMany ? "text-destructive" : "text-muted-foreground")}>
              {total} {total === 1 ? "sessão" : "sessões"} no total (até {MAX_SESSIONS}). Não dá para ficar abaixo do que já
              foi usado ou marcado.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-pk-price">Preço do pacote</Label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">R$</span>
              <Input
                id="edit-pk-price"
                className="h-11 pl-9"
                inputMode="numeric"
                value={price}
                disabled={pending}
                onChange={(e) => setPrice(maskMoney(e.target.value))}
                data-testid="input-editar-pacote-preco"
              />
            </div>
            <p className={cn("text-xs", belowPaid ? "text-destructive" : "text-muted-foreground")} data-testid="editar-pacote-pago">
              Já pago: {brl(paid)}.{" "}
              {belowPaid
                ? "O preço não pode ficar abaixo do que já foi pago."
                : toReceive > 0
                  ? `Fica ${brl(toReceive)} a receber (Pagamento pendente).`
                  : "Nada a receber."}
            </p>
          </div>

          {renewEnabled && (
            <div className="flex items-start justify-between gap-3 rounded-xl border p-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <Label htmlFor="edit-pk-renew">Renovar automaticamente</Label>
                  <Ajuda id="renovacao-automatica" />
                </div>
                <p className="text-xs text-muted-foreground">Desligar para só o próximo ciclo; o atual continua.</p>
              </div>
              <Switch
                id="edit-pk-renew"
                className="tap-target mt-1"
                checked={autoRenew}
                disabled={pending || pkg.renewed}
                onCheckedChange={setAutoRenew}
                data-testid="switch-editar-pacote-renovar"
              />
            </div>
          )}

          {petMode && (pets?.length ?? 0) > 0 && (
            <div className="space-y-1.5" data-testid="editar-pacote-pet">
              <Label className="flex items-center gap-1.5">
                <PawPrint className="h-4 w-4 text-primary" /> Pet do pacote
              </Label>
              <div className="flex flex-wrap gap-2">
                {(pets ?? []).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={petId === p.id}
                    disabled={pending}
                    onClick={() => setPetId(p.id)}
                    className={cn(
                      "min-h-11 rounded-full border px-4 text-sm font-medium",
                      petId === p.id ? "border-primary bg-primary text-primary-foreground" : "bg-white",
                    )}
                    data-testid="btn-editar-pacote-pet"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">As sessões já realizadas continuam com o pet de antes.</p>
            </div>
          )}

          {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-destructive">{error}</p>}

          <Button
            className="h-12 w-full text-base"
            disabled={pending || !changed || belowPaid || tooMany}
            onClick={save}
            data-testid="btn-salvar-editar-pacote"
          >
            {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : changed ? "Salvar alterações" : "Nada mudou"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
