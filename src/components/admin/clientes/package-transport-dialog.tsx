"use client";

// 86 — “Leva e traz fixo” no card do pacote: liga, troca ou desliga.
// Vale para as sessões de hoje em diante; as paradas do motorista acompanham.
import { useEffect, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { setPackageTransport } from "@/app/admin/(painel)/clientes/actions";
import { Ajuda } from "@/components/ajuda";
import { useConfirm } from "@/components/use-confirm";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  NO_PACKAGE_TRANSPORT,
  PackageTransportFields,
  moneyNumber,
  packageTransportProblem,
  type PackageTransportValue,
} from "@/components/admin/clientes/package-transport-fields";
import type { CustomerPackage, TransportCtx } from "@/components/admin/clientes/packages-card";
import { addressProblem, feeInput, type AddressValue } from "@/lib/address";
import { brl } from "@/lib/format";

export function PackageTransportDialog({
  pkg,
  open,
  onOpenChange,
  customerId,
  ctx,
}: {
  pkg: CustomerPackage | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  customerId: string;
  ctx: TransportCtx;
}) {
  const [pending, start] = useTransition();
  const [ask, confirmDialog] = useConfirm();
  const [v, setV] = useState<PackageTransportValue>(NO_PACKAGE_TRANSPORT);
  const [addr, setAddr] = useState<AddressValue>(ctx.address);
  const [error, setError] = useState<string | null>(null);

  // abriu: parte do que o pacote já tem
  useEffect(() => {
    if (!open || !pkg) return;
    const fee = Number(pkg.transport_fee ?? 0);
    setV({
      transport: pkg.transport ?? "nenhum",
      fee: fee > 0 ? feeInput(fee) : "",
    });
    setAddr(ctx.address);
    setError(null);
  }, [open, pkg, ctx.address]);

  async function save() {
    if (!pkg) return;
    const msg = packageTransportProblem(v) ?? (v.transport !== "nenhum" ? addressProblem(addr, true) : null);
    if (msg) return setError(msg);
    setError(null);
    if (v.transport !== "nenhum" && !(moneyNumber(v.fee) > 0)) {
      const ok = await ask("O leva e traz está sem taxa. Ele fica isento e não soma no total do pacote.", {
        title: "Salvar sem cobrar o leva e traz?",
        confirmLabel: "Salvar isento",
        testId: "leva-traz-pacote-isento",
      });
      if (!ok) return;
    }
    start(async () => {
      const r = await setPackageTransport(customerId, pkg.id, { transport: v.transport, fee: v.fee, address: addr });
      if (!r) return; // demonstração: o servidor redirecionou
      if (!r.ok) return setError(r.error);
      const what = v.transport === "nenhum" ? "Leva e traz retirado do pacote" : "Leva e traz fixo salvo";
      const n = r.sessions > 0 ? ` · ${r.sessions} ${r.sessions === 1 ? "sessão atualizada" : "sessões atualizadas"}` : "";
      toast.success(what + n + (r.total != null ? ` · total do pacote: ${brl(r.total)}` : ""));
      if (r.kept > 0) {
        toast.warning(
          `${r.kept} ${r.kept === 1 ? "sessão ficou" : "sessões ficaram"} como estava: a busca ou a entrega já começou.`
        );
      }
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl">
            Leva e traz fixo <Ajuda id="leva-traz-pacote" className="-ml-2" />
          </DialogTitle>
          <DialogDescription>
            {pkg ? `${pkg.name}${pkg.pet_name ? ` · ${pkg.pet_name}` : ""}. ` : ""}
            Vale para as sessões de hoje em diante e para as que forem marcadas depois.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <PackageTransportFields
            value={v}
            onChange={setV}
            address={addr}
            onAddress={setAddr}
            districts={ctx.districts}
            sessions={null}
            price={null}
            testPrefix="pacote"
          />
          {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-destructive">{error}</p>}
          <Button type="submit" className="h-12 w-full text-base" disabled={pending || !pkg} data-testid="btn-salvar-leva-traz-pacote">
            {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : "Salvar"}
          </Button>
        </form>
        {confirmDialog}
      </DialogContent>
    </Dialog>
  );
}
