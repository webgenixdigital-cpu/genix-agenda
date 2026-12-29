"use client";

// 73: editar um pacote JÁ VENDIDO direto da ficha — sessões por serviço, preço,
// renovação automática e pet. Regras no banco (edit_customer_package,
// change_package_pet, set_package_auto_renew). O diálogo mora fora da lista
// (PackagesCard) e recebe uma CÓPIA do pacote na abertura.
// 74: por serviço, "Dar baixa" (sessão usada fora da agenda) e "Devolver" uma baixa
// manual; sessão de atendimento concluído volta só reabrindo na agenda.
// 100: com todas as sessões agendadas, a baixa tira o serviço da ÚLTIMA data
// agendada (cancela a data se ela só tiver esse serviço); devolver não traz a data de volta.
import Link from "next/link";
import { useState, useTransition } from "react";
import { CalendarCheck, Loader2, Minus, PawPrint, Plus, Undo2 } from "lucide-react";
import { toast } from "sonner";
import {
  type FreedDate,
  addPackageUsage,
  changePackagePet,
  editPackage,
  revertPackageUsage,
  setPackageRenew,
} from "@/app/admin/(painel)/clientes/actions";
import { completePackageSession } from "@/app/admin/(painel)/agenda/actions";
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
const br = (iso: string) => iso.split("-").reverse().join("/");
const todaySP = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

type Usage = CustomerPackage["usages"][number];

/** 100: “a data de 30/12 às 10:00 foi cancelada” / “Banho saiu da data de 30/12 às 10:00” */
function freedText(f: Pick<FreedDate, "date" | "time" | "mode">, service: string) {
  const when = `${br(f.date).slice(0, 5)}${f.time ? ` às ${f.time}` : ""}`;
  return f.mode === "cancelada" ? `a data de ${when} foi cancelada` : `${service} saiu da data de ${when}`;
}

/** 100: sessões agendadas (pendentes/confirmadas) deste serviço, na ordem da data */
const scheduledOf = (pkg: CustomerPackage, serviceName: string) =>
  pkg.sessions
    .filter((x) => (x.status === "pending" || x.status === "confirmed") && x.services.includes(serviceName))
    .sort((a, b) => (a.booking_date + a.start_time).localeCompare(b.booking_date + b.start_time));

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
  // 74: baixas (cópia local, atualizada a cada baixa/devolução) e formulário aberto
  const [usages, setUsages] = useState<Usage[]>([]);
  const [baixa, setBaixa] = useState<{ itemId: string; date: string; note: string } | null>(null);
  const [revertId, setRevertId] = useState<string | null>(null);
  // 86: baixa numa sessão AGENDADA (sem sessão livre): conclui a sessão, sem caixa
  const [sessionId, setSessionId] = useState<string | null>(null);

  // preenche ao abrir (ou ao trocar de pacote)
  if (open && pkg && loadedId !== pkg.id) {
    setLoadedId(pkg.id);
    setSessions(Object.fromEntries(pkg.items.map((i) => [i.id, i.sessions_total])));
    setPrice(toMask(pkg.price - Number(pkg.transport_total ?? 0)));
    setAutoRenew(pkg.autoRenew);
    setPetId(pkg.petId ?? null);
    setUsages(pkg.usages);
    setBaixa(null);
    setRevertId(null);
    setSessionId(null);
    setError(null);
  }
  if (!open && loadedId !== null) setLoadedId(null);
  if (!pkg) return null;

  // já pago: pacote sem pendência foi pago por inteiro (venda paga na hora ou quitado)
  const paid = pkg.paymentPending ? pkg.amountPaid : pkg.price;
  // 108: o campo é o preço dos serviços; o leva e traz soma por cima
  const transport = Number(pkg.transport_total ?? 0);
  const servicePrice = parseMoney(price);
  const newPrice = Math.round((servicePrice + transport) * 100) / 100;
  const total = pkg.items.reduce((s, i) => s + (sessions[i.id] ?? i.sessions_total), 0);
  const itemsChanged = pkg.items.filter((i) => (sessions[i.id] ?? i.sessions_total) !== i.sessions_total);
  const priceChanged = Math.round(newPrice * 100) !== Math.round(pkg.price * 100);
  const renewChanged = renewEnabled && autoRenew !== pkg.autoRenew;
  const petChanged = petMode && !!pets?.length && petId !== (pkg.petId ?? null) && !!petId;
  const changed = itemsChanged.length > 0 || priceChanged || renewChanged || petChanged;
  const belowPaid = newPrice + 0.004 < paid;
  const tooMany = total > MAX_SESSIONS;
  const toReceive = Math.max(newPrice - paid, 0);

  // usadas/marcadas por serviço considerando as baixas feitas ou devolvidas agora
  const usedNow = (i: CustomerPackage["items"][number]) =>
    i.used + usages.filter((u) => u.item_id === i.id).length - pkg.usages.filter((u) => u.item_id === i.id).length;

  function doBaixa() {
    if (!pkg || !baixa) return;
    const item = pkg.items.find((i) => i.id === baixa.itemId);
    const b = baixa;
    setError(null);
    start(async () => {
      const r = await addPackageUsage(customerId, b.itemId, b.date, b.note);
      if (!r) return; // demonstração: o servidor redirecionou
      if (!r.ok) return setError(r.error);
      const service = item?.service_name ?? "";
      setUsages((list) => [...list, { id: r.id, item_id: b.itemId, service_name: service, used_on: b.date, note: b.note.trim() || null, freed: r.freed }]);
      setBaixa(null);
      const parts = ["Baixa registrada"];
      if (r.freed) parts.push(freedText(r.freed, service));
      if (r.renewed) parts.push("ciclo completo, pacote renovado");
      toast.success(parts.join(" · "), { duration: r.freed ? 8000 : undefined });
      // 100: a agenda mudou; fecha para a ficha mostrar as datas atualizadas
      if (r.freed) onOpenChange(false);
    });
  }

  function doSessionBaixa(bookingId: string) {
    setError(null);
    start(async () => {
      const r = await completePackageSession(bookingId);
      if (!r) return; // demonstração: o servidor redirecionou
      setSessionId(null);
      if (!r.ok) return setError(r.error);
      toast.success("Baixa feita · sessão agendada concluída");
      onOpenChange(false);
    });
  }

  function doRevert(id: string) {
    setError(null);
    start(async () => {
      const r = await revertPackageUsage(customerId, id);
      if (!r) return; // demonstração: o servidor redirecionou
      if (!r.ok) return setError(r.error);
      const gone = usages.find((u) => u.id === id);
      setUsages((list) => list.filter((u) => u.id !== id));
      setRevertId(null);
      // 100: a data que a baixa tirou não volta sozinha
      if (r.freed) {
        const when = `${br(r.freed.date).slice(0, 5)}${r.freed.time ? ` às ${r.freed.time}` : ""}`;
        toast.warning(
          r.freed.mode === "cancelada"
            ? `Sessão devolvida ao pacote. A data de ${when} continua cancelada: agende de novo se precisar.`
            : `Sessão devolvida ao pacote. ${gone?.service_name || "O serviço"} não volta sozinho para a data de ${when}: ajuste na agenda se precisar.`,
          { duration: 12000 }
        );
      } else if (r.renewal === "desfeita") toast.success("Sessão devolvida · a renovação do pacote foi desfeita");
      else if (r.renewal === "mantida")
        toast.warning("Sessão devolvida. A renovação foi mantida: o novo ciclo já tem sessão concluída, paga ou baixada.", { duration: 10000 });
      else toast.success("Sessão devolvida ao pacote");
    });
  }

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
          price: priceChanged ? servicePrice : null,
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

        <div className="min-w-0 space-y-4">
          <div className="space-y-2">
            <Label>Sessões por serviço</Label>
            <ul className="space-y-2" data-testid="editar-pacote-sessoes">
              {pkg.items.map((i) => {
                const used = usedNow(i);
                const min = Math.max(1, used);
                const v = sessions[i.id] ?? i.sessions_total;
                const mine = usages.filter((u) => u.item_id === i.id);
                const done = pkg.sessions.filter((s) => s.status === "completed" && s.services.includes(i.service_name));
                const open = baixa?.itemId === i.id;
                const agendadas = scheduledOf(pkg, i.service_name);
                const lastDate = agendadas[agendadas.length - 1];
                return (
                  <li key={i.id} className="space-y-2 rounded-xl border p-2">
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{i.service_name}</p>
                      <p className="text-xs text-muted-foreground">
                        {used} {used === 1 ? "usada ou marcada" : "usadas ou marcadas"}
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
                  </div>

                  {/* 74: baixa manual e devolução (100: com tudo agendado, tira a última data) */}
                  {!open && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-11 w-full"
                      disabled={pending || (used >= i.sessions_total && agendadas.length === 0)}
                      onClick={() => {
                        setRevertId(null);
                        setBaixa({ itemId: i.id, date: todaySP(), note: "" });
                      }}
                      data-testid={`btn-dar-baixa-${i.id}`}
                    >
                      <CalendarCheck className="mr-1.5 h-4 w-4" />
                      {used < i.sessions_total
                        ? "Dar baixa (usada fora da agenda)"
                        : agendadas.length > 0
                          ? "Dar baixa (tira a última data agendada)"
                          : "Sem sessão para dar baixa"}
                    </Button>
                  )}
                  {/* 86: sem sessão livre, dá para concluir uma data agendada que já foi feita */}
                  {(() => {
                    if (open || used < i.sessions_total || agendadas.length === 0) return null;
                    return (
                      <div className="space-y-1 rounded-lg bg-teal-50 p-2 text-xs text-teal-900" data-testid={`agendadas-${i.id}`}>
                        <p>
                          Todas as sessões já estão agendadas. Foi feita numa dessas datas? Toque em “Já foi feita” nela (conclui a
                          sessão, sem caixa). Foi feita fora delas? Use “Dar baixa”.
                        </p>
                        <ul className="space-y-1">
                          {agendadas.map((x) => (
                            <li key={x.id} className="flex items-center gap-2">
                              <span className="min-w-0 flex-1">{br(x.booking_date)} às {x.start_time.slice(0, 5)}</span>
                              {sessionId === x.id ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  className="h-11 shrink-0 bg-teal-700 hover:bg-teal-800"
                                  disabled={pending}
                                  onClick={() => doSessionBaixa(x.id)}
                                  data-testid={`btn-confirmar-baixa-sessao-${x.id}`}
                                >
                                  {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirmar baixa"}
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-11 shrink-0 bg-white"
                                  disabled={pending}
                                  onClick={() => setSessionId(x.id)}
                                  data-testid={`btn-baixa-sessao-${x.id}`}
                                >
                                  Já foi feita
                                </Button>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })()}
                  {open && baixa && (
                    <div className="space-y-2 rounded-lg bg-secondary/50 p-2" data-testid={`form-baixa-${i.id}`}>
                      {used >= i.sessions_total && lastDate && (
                        <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-900" data-testid={`aviso-baixa-ultima-data-${i.id}`}>
                          Todas as sessões estão agendadas. A baixa tira {i.service_name} da última data:{" "}
                          <strong>
                            {br(lastDate.booking_date).slice(0, 5)} às {lastDate.start_time.slice(0, 5)}
                          </strong>
                          . Se a data só tiver esse serviço, ela é cancelada.
                        </p>
                      )}
                      <div className="grid grid-cols-[auto_1fr] items-center gap-2">
                        <Label htmlFor={`baixa-data-${i.id}`} className="text-xs">Data</Label>
                        <Input
                          id={`baixa-data-${i.id}`}
                          type="date"
                          className="h-11 min-w-0"
                          max={todaySP()}
                          value={baixa.date}
                          disabled={pending}
                          onChange={(e) => setBaixa({ ...baixa, date: e.target.value })}
                          data-testid={`input-baixa-data-${i.id}`}
                        />
                        <Label htmlFor={`baixa-obs-${i.id}`} className="text-xs">Obs.</Label>
                        <Input
                          id={`baixa-obs-${i.id}`}
                          className="h-11 min-w-0"
                          placeholder="opcional"
                          maxLength={200}
                          value={baixa.note}
                          disabled={pending}
                          onChange={(e) => setBaixa({ ...baixa, note: e.target.value })}
                          data-testid={`input-baixa-obs-${i.id}`}
                        />
                      </div>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-11 flex-1"
                          disabled={pending}
                          onClick={() => setBaixa(null)}
                          data-testid={`btn-cancelar-baixa-${i.id}`}
                        >
                          Cancelar
                        </Button>
                        <Button
                          type="button"
                          className="h-11 flex-1"
                          disabled={pending || !baixa.date}
                          onClick={doBaixa}
                          data-testid={`btn-confirmar-baixa-${i.id}`}
                        >
                          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Dar baixa"}
                        </Button>
                      </div>
                    </div>
                  )}

                  {mine.length > 0 && (
                    <ul className="space-y-1" data-testid={`baixas-${i.id}`}>
                      {mine.map((u) => (
                        <li key={u.id} className="flex items-center gap-2 text-xs">
                          <span className="min-w-0 flex-1 truncate">
                            Baixa manual · {br(u.used_on).slice(0, 5)}
                            {u.note ? ` · ${u.note}` : ""}
                            {u.freed ? ` · ${u.freed.mode === "cancelada" ? "cancelou" : "tirou da data de"} ${br(u.freed.date).slice(0, 5)}` : ""}
                          </span>
                          {revertId === u.id ? (
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              className="h-11 shrink-0"
                              disabled={pending}
                              onClick={() => doRevert(u.id)}
                              data-testid={`btn-confirmar-devolver-${u.id}`}
                            >
                              Confirmar
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-11 shrink-0"
                              disabled={pending}
                              onClick={() => setRevertId(u.id)}
                              data-testid={`btn-devolver-baixa-${u.id}`}
                            >
                              <Undo2 className="mr-1 h-3.5 w-3.5" /> Devolver
                            </Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}

                  {done.length > 0 && (
                    <ul className="space-y-1 border-t pt-2" data-testid={`concluidas-${i.id}`}>
                      {done.map((s) => (
                        <li key={s.id} className="flex items-center gap-2 text-xs text-muted-foreground">
                          <span className="min-w-0 flex-1 truncate">Atendimento concluído · {br(s.booking_date).slice(0, 5)}</span>
                          <Link
                            href={`/admin/agenda?data=${s.booking_date}`}
                            className="tap-target shrink-0 text-xs font-medium text-primary underline"
                            data-testid={`link-reabrir-agenda-${s.id}`}
                          >
                            Reabrir na agenda
                          </Link>
                        </li>
                      ))}
                      <li className="text-[11px] text-muted-foreground">
                        Para devolver uma sessão de atendimento, reabra o atendimento na agenda (o caixa é acertado junto).
                      </li>
                    </ul>
                  )}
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
            <Label htmlFor="edit-pk-price">{transport > 0 ? "Preço dos serviços do pacote" : "Preço do pacote"}</Label>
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
              {transport > 0 && <>Total com {brl(transport)} de leva e traz: {brl(newPrice)}. </>}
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
