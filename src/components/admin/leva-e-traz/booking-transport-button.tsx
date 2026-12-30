"use client";

// 4b — Incluir, mudar ou tirar o leva e traz de um agendamento que já existe
import { useState, useTransition } from "react";
import { Car, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { getBookingTransport, setBookingTransport } from "@/app/admin/(painel)/leva-e-traz/actions";
import { TRANSPORT_LABEL } from "@/lib/pets";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { ActionTile } from "@/components/admin/agenda/action-tile";
import { AddressFields } from "@/components/admin/clientes/address-fields";
import { EMPTY_ADDRESS, addressProblem, districtFee, feeInput, type AddressValue, type District } from "@/lib/address";

type Transport = "nenhum" | "busca" | "entrega" | "busca_entrega";
const AUTO = "__auto__";

const OPTIONS: { value: Transport; label: string }[] = [
  { value: "nenhum", label: "Não" },
  { value: "busca", label: "Só ida (busca)" },
  { value: "entrega", label: "Só volta (entrega)" },
  { value: "busca_entrega", label: "Ida e volta" },
];

export function BookingTransportButton({
  bookingId,
  current,
  who,
  variant = "line",
}: {
  bookingId: string;
  current?: Transport;
  who: string;
  /** "tile": botão quadrado na fileira de ações do agendamento */
  variant?: "line" | "tile";
}) {
  const [open, setOpen] = useState(false);
  const [loading, startLoad] = useTransition();
  const [pending, start] = useTransition();
  const [v, setV] = useState({ transport: "nenhum" as Transport, fee: "", driverId: "" });
  const [addr, setAddr] = useState<AddressValue>(EMPTY_ADDRESS);
  const [districts, setDistricts] = useState<District[]>([]);
  const [drivers, setDrivers] = useState<{ id: string; name: string }[]>([]);

  // 85: a taxa vem do bairro (ida, volta, ida e volta); continua editável
  const autoFee = (transport: Transport, a: AddressValue, list = districts) => {
    const fee = districtFee(list.find((d) => d.id === a.districtId), transport);
    return fee == null ? null : fee > 0 ? feeInput(fee) : "";
  };
  const pickTransport = (transport: Transport) => setV((cur) => ({ ...cur, transport, fee: autoFee(transport, addr) ?? cur.fee }));
  const changeAddr = (a: AddressValue) => {
    setAddr(a);
    if (a.districtId !== addr.districtId) {
      const fee = autoFee(v.transport, a);
      if (fee != null) setV((cur) => ({ ...cur, fee }));
    }
  };

  function openDialog() {
    startLoad(async () => {
      const r = await getBookingTransport(bookingId);
      if (!r) return; // demonstração
      if (!r.ok) return void toast.error(r.error);
      setV({
        transport: r.info.transport,
        fee: r.info.fee > 0 ? feeInput(r.info.fee) : "",
        driverId: r.info.driverId ?? "",
      });
      setAddr(r.info.address);
      setDistricts(r.info.districts);
      setDrivers(r.info.drivers);
      setOpen(true);
    });
  }

  function save() {
    if (v.transport !== "nenhum") {
      const problem = addressProblem(addr, true);
      if (problem) return void toast.error(problem);
    }
    start(async () => {
      const r = await setBookingTransport(bookingId, { ...v, address: addr, driverId: v.driverId || null });
      if (!r) return;
      if (r.ok) {
        toast.success(v.transport === "nenhum" ? "Leva e traz retirado" : "Leva e traz salvo");
        setOpen(false);
      } else toast.error(r.error);
    });
  }

  const has = current && current !== "nenhum";

  return (
    <>
      {variant === "tile" ? (
        <ActionTile
          icon={loading ? <Loader2 className="animate-spin" /> : <Car />}
          label={has ? "Leva e traz" : "+ Leva e traz"}
          title={has ? `Leva e traz: ${TRANSPORT_LABEL[current!]} · alterar` : "Incluir leva e traz"}
          disabled={loading}
          onClick={openDialog}
          data-testid={`btn-leva-traz-${bookingId}`}
        />
      ) : (
        <button
          type="button"
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg text-sm font-medium text-primary hover:bg-secondary disabled:opacity-50"
          disabled={loading}
          onClick={openDialog}
          data-testid={`btn-leva-traz-${bookingId}`}
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Car className="h-4 w-4" />}
          {has ? `Leva e traz: ${TRANSPORT_LABEL[current!]} · alterar` : "Incluir leva e traz"}
        </button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92svh] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-2xl">Leva e traz</DialogTitle>
            <DialogDescription>{who}. A taxa soma na comanda do dia ou, no pacote com leva e traz fixo, no total do pacote. Sem taxa, fica isento.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <div className="flex flex-wrap gap-2">
              {OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  aria-pressed={v.transport === o.value}
                  onClick={() => pickTransport(o.value)}
                  className={cn(
                    "min-h-11 rounded-full border px-4 text-sm font-medium",
                    v.transport === o.value ? "border-primary bg-primary text-primary-foreground" : "bg-white",
                  )}
                  data-testid={`btn-editar-leva-traz-${o.value}`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            {v.transport !== "nenhum" && (
              <>
                <p className="text-sm font-medium">Endereço do tutor</p>
                <AddressFields value={addr} onChange={changeAddr} districts={districts} testPrefix="input-editar-endereco" />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="lt-taxa">Taxa (R$)</Label>
                    <Input id="lt-taxa" className="h-11" inputMode="decimal" placeholder="0,00" value={v.fee}
                      onChange={(e) => setV({ ...v, fee: e.target.value.replace(/[^\d,.]/g, "").slice(0, 8) })} data-testid="input-editar-taxa" />
                  </div>
                </div>
                {drivers.length > 1 && (
                  <div className="space-y-1.5">
                    <Label htmlFor="lt-motorista">Motorista</Label>
                    <Select value={v.driverId || AUTO} onValueChange={(x) => setV({ ...v, driverId: x === AUTO ? "" : x })}>
                      <SelectTrigger id="lt-motorista" className="h-11" data-testid="select-editar-motorista"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value={AUTO}>Automático (livre no horário)</SelectItem>
                        {drivers.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                {drivers.length === 1 && <p className="text-xs text-muted-foreground">Motorista: <strong>{drivers[0].name}</strong></p>}
              </>
            )}
            <Button type="submit" className="h-12 w-full text-base" disabled={pending} data-testid="btn-salvar-leva-traz">
              {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : "Salvar"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
