"use client";

// 85 — Bairros do leva e traz (só a matriz): valor da ida (busca), da volta (entrega) e de ida e volta.
// Ao marcar o leva e traz, a taxa vem do bairro do tutor (continua editável).
import { useState, useTransition } from "react";
import { Loader2, MapPin, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { saveDistrict } from "@/app/admin/(painel)/leva-e-traz/actions";
import { Ajuda } from "@/components/ajuda";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { brl } from "@/lib/format";
import { feeInput, type District } from "@/lib/address";

const money = (raw: string) => raw.replace(/[^\d,.]/g, "").slice(0, 8);

export function DistrictsCard({ districts }: { districts: District[] }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<District | null>(null);
  const [v, setV] = useState({ name: "", feeIda: "", feeVolta: "", feeIdaVolta: "", active: true });
  const [pending, start] = useTransition();

  function openDialog(d: District | null) {
    setEditing(d);
    setV({
      name: d?.name ?? "",
      feeIda: d && d.fee_ida > 0 ? feeInput(d.fee_ida) : "",
      feeVolta: d && d.fee_volta > 0 ? feeInput(d.fee_volta) : "",
      feeIdaVolta: d && d.fee_ida_volta > 0 ? feeInput(d.fee_ida_volta) : "",
      active: d?.active ?? true,
    });
    setOpen(true);
  }

  function save() {
    start(async () => {
      const r = await saveDistrict(editing?.id ?? null, v);
      if (!r) return; // demonstração
      if (r.ok) {
        toast.success(editing ? "Bairro atualizado" : "Bairro cadastrado");
        setOpen(false);
      } else toast.error(r.error);
    });
  }

  return (
    <section className="space-y-3" data-testid="card-bairros">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center text-2xl">
          Bairros <Ajuda id="bairros-leva-traz" />
        </h2>
        <Button className="h-11" onClick={() => openDialog(null)} data-testid="btn-novo-bairro">
          <Plus className="mr-1.5 h-4 w-4" /> Novo bairro
        </Button>
      </div>
      {districts.length === 0 ? (
        <p className="rounded-2xl border border-dashed bg-white p-6 text-center text-muted-foreground">
          Nenhum bairro cadastrado. Cadastre os bairros que você atende com o valor do leva e traz de cada um.
        </p>
      ) : (
        <ul className="divide-y rounded-2xl border bg-card">
          {districts.map((d) => (
            <li key={d.id} className="flex items-center gap-3 p-4" data-testid={`bairro-${d.id}`}>
              <MapPin className="h-5 w-5 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {d.name} {!d.active && <span className="text-xs font-normal text-muted-foreground">(inativo)</span>}
                </p>
                <p className="text-sm text-muted-foreground">
                  Ida {brl(d.fee_ida)} · Volta {brl(d.fee_volta)} · Ida e volta {brl(d.fee_ida_volta)}
                </p>
              </div>
              <Button variant="ghost" size="icon" className="h-11 w-11" onClick={() => openDialog(d)} aria-label={`Editar ${d.name}`}
                data-testid="btn-editar-bairro">
                <Pencil className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92svh] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-2xl">{editing ? "Editar bairro" : "Novo bairro"}</DialogTitle>
            <DialogDescription>O valor entra sozinho quando você marca o leva e traz de um tutor deste bairro.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <div className="space-y-1.5">
              <Label htmlFor="bairro-nome">Nome do bairro</Label>
              <Input id="bairro-nome" className="h-11" maxLength={60} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })}
                data-testid="input-bairro-nome" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="bairro-ida">Ida (R$)</Label>
                <Input id="bairro-ida" className="h-11" inputMode="decimal" placeholder="0,00" value={v.feeIda}
                  onChange={(e) => setV({ ...v, feeIda: money(e.target.value) })} data-testid="input-bairro-ida" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bairro-volta">Volta (R$)</Label>
                <Input id="bairro-volta" className="h-11" inputMode="decimal" placeholder="0,00" value={v.feeVolta}
                  onChange={(e) => setV({ ...v, feeVolta: money(e.target.value) })} data-testid="input-bairro-volta" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bairro-ida-volta">Ida e volta</Label>
                <Input id="bairro-ida-volta" className="h-11" inputMode="decimal" placeholder="0,00" value={v.feeIdaVolta}
                  onChange={(e) => setV({ ...v, feeIdaVolta: money(e.target.value) })} data-testid="input-bairro-ida-volta" />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">Ida = buscar o pet. Volta = levar o pet de volta.</p>
            <label className="flex min-h-11 items-center justify-between gap-3">
              <span className="text-sm font-medium">Ativo (aparece na lista de bairros)</span>
              <Switch checked={v.active} onCheckedChange={(on) => setV({ ...v, active: on })} data-testid="switch-bairro-ativo" />
            </label>
            <Button type="submit" className="h-12 w-full text-base" disabled={pending} data-testid="btn-salvar-bairro">
              {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : "Salvar"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
