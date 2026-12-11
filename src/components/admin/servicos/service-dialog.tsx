"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { previewDurationChange, saveService } from "@/app/admin/(painel)/servicos/actions";
import { DurationUpdateDialog, type DurationChange } from "@/components/admin/servicos/duration-update-dialog";
import { CostSection, costInput, parseCost } from "@/components/admin/servicos/cost-section";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { duration } from "@/lib/format";
import { useNicheFlags } from "@/components/admin/niche-flags";
import { Ajuda } from "@/components/ajuda";
import { PetPriceGrid, petGridFrom, petGridToCells, petGridToCosts, type PetGridValues } from "@/components/admin/servicos/pet-price-grid";
import type { PetCostCell, PetPriceCell } from "@/lib/pet-price";
import type { Grooming } from "@/lib/pets";

export type EditableService = {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  price: number;
  duration_min: number;
  return_after_days: number | null;
  /** 69: custo direto (null = não informado); só a matriz recebe */
  cost_material?: number | null;
  cost_other?: number | null;
  /** pet: preços por porte × pelagem (só no nicho pet) */
  pet_prices?: PetPriceCell[];
  /** 88: custo por porte × pelagem (só a matriz recebe) */
  pet_costs?: PetCostCell[];
  /** 84: tipo de tosa (só nicho pet) */
  grooming?: Grooming | null;
};

const RETURN_PRESETS = [15, 21, 30, 45, 60];

const DURATIONS = [10, 15, 20, 30, 40, 45, 50, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300];

/** "12345" → "123,45" (digita só números, vírgula automática) */
export function maskMoney(raw: string) {
  // zeros à esquerda (o "0,00" inicial) não contam no limite de 8 dígitos
  const digits = raw.replace(/\D/g, "").replace(/^0+/, "").slice(0, 8);
  const cents = Number(digits || "0");
  return (cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export const parseMoney = (v: string) => Number(v.replace(/\./g, "").replace(",", ".")) || 0;

export function ServiceDialog({
  open,
  onOpenChange,
  service,
  categories,
  costAllowed = false,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  service: EditableService | null;   // null = novo
  categories: string[];
  /** 69: o plano libera o custo (a partir do Básico) */
  costAllowed?: boolean;
}) {
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [price, setPrice] = useState("0,00");
  const [dur, setDur] = useState("60");
  const [ret, setRet] = useState("");
  const [costMat, setCostMat] = useState("");
  const [costOther, setCostOther] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loadedId, setLoadedId] = useState<string | null | undefined>(undefined);
  const [durationChange, setDurationChange] = useState<DurationChange | null>(null);
  const { petMode } = useNicheFlags();   // pet: grade de preço por porte e pelagem
  const [petGrid, setPetGrid] = useState<PetGridValues>({});
  const [grooming, setGrooming] = useState<"nenhuma" | Grooming>("nenhuma");

  // preenche o formulário ao abrir
  if (open && loadedId !== (service?.id ?? null)) {
    setLoadedId(service?.id ?? null);
    setName(service?.name ?? "");
    setDescription(service?.description ?? "");
    setCategory(service?.category ?? "");
    setPrice(maskMoney(String(Math.round((service?.price ?? 0) * 100))));
    setDur(String(service?.duration_min ?? 60));
    setRet(service?.return_after_days ? String(service.return_after_days) : "");
    setCostMat(costInput(service?.cost_material));
    setCostOther(costInput(service?.cost_other));
    setPetGrid(petGridFrom(service?.pet_prices, service?.pet_costs));
    setGrooming(service?.grooming ?? "nenhuma");
    setError(null);
  }
  if (!open && loadedId !== undefined) setLoadedId(undefined);

  const durations = DURATIONS.includes(Number(dur)) ? DURATIONS : [...DURATIONS, Number(dur)].sort((a, b) => a - b);

  function submit() {
    setError(null);
    start(async () => {
      const r = await saveService({
        id: service?.id,
        name,
        description,
        category,
        price: parseMoney(price),
        duration_min: Number(dur),
        return_after_days: ret ? Number(ret) : null,
        // 69: só manda o custo quando mudou
        cost:
          costAllowed &&
          (parseCost(costMat) !== (service?.cost_material ?? null) || parseCost(costOther) !== (service?.cost_other ?? null))
            ? { material: parseCost(costMat), other: parseCost(costOther) }
            : undefined,
        // 84: tipo de tosa (só nicho pet)
        grooming: petMode ? (grooming === "nenhuma" ? null : grooming) : undefined,
        // pet: só manda a grade (tempo e valor) quando mudou
        petPrices:
          petMode && JSON.stringify(petGridToCells(petGrid)) !== JSON.stringify(petGridToCells(petGridFrom(service?.pet_prices)))
            ? petGridToCells(petGrid)
            : undefined,
        // 88: custo por porte, só quando mudou (matriz, a partir do Básico)
        petCosts:
          petMode && costAllowed &&
          JSON.stringify(petGridToCosts(petGrid)) !== JSON.stringify(petGridToCosts(petGridFrom(undefined, service?.pet_costs)))
            ? petGridToCosts(petGrid)
            : undefined,
      });
      if (!r) return; // demonstração: o servidor redirecionou
      if (!r.ok) return setError(r.error);
      toast.success(service ? "Serviço atualizado" : "Serviço criado");
      onOpenChange(false);

      // duração mudou: pergunta se atualiza os agendamentos futuros com esse serviço
      const to = Number(dur);
      if (service && to !== service.duration_min) {
        const p = await previewDurationChange(service.id, to);
        if (!p) return;
        if (!p.ok) return void toast.error(p.error);
        if (p.items.length > 0) {
          setDurationChange({ serviceId: service.id, serviceName: name.trim(), from: service.duration_min, to, items: p.items });
        }
      }
    });
  }

  return (
    <>
    <DurationUpdateDialog change={durationChange} onClose={() => setDurationChange(null)} />
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl">{service ? "Editar serviço" : "Novo serviço"}</DialogTitle>
          <DialogDescription>Aparece na sua vitrine com preço e duração.</DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="sv-name">Nome</Label>
            <Input id="sv-name" className="h-11" value={name} onChange={(e) => setName(e.target.value.slice(0, 80))} data-testid="input-servico-nome" />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sv-cat">Categoria</Label>
            <Input
              id="sv-cat"
              className="h-11"
              list="service-categories"
              placeholder="Cabelo, Unhas, Facial..."
              value={category}
              onChange={(e) => setCategory(e.target.value.slice(0, 40))}
              data-testid="input-servico-categoria"
            />
            <datalist id="service-categories">
              {categories.map((c) => <option key={c} value={c} />)}
            </datalist>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="sv-price">Preço</Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">R$</span>
                <Input
                  id="sv-price"
                  className="h-11 pl-9"
                  inputMode="numeric"
                  value={price}
                  onChange={(e) => setPrice(maskMoney(e.target.value))}
                  data-testid="input-servico-preco"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Duração</Label>
              <Select value={dur} onValueChange={setDur}>
                <SelectTrigger className="h-11" data-testid="select-servico-duracao"><SelectValue /></SelectTrigger>
                <SelectContent className="max-h-64">
                  {durations.map((d) => <SelectItem key={d} value={String(d)}>{duration(d)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sv-ret">Retorno sugerido (opcional)</Label>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-28">
                <Input
                  id="sv-ret"
                  className="h-11 pr-12"
                  inputMode="numeric"
                  placeholder="—"
                  value={ret}
                  onChange={(e) => setRet(e.target.value.replace(/\D/g, "").slice(0, 3))}
                  data-testid="input-servico-retorno"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">dias</span>
              </div>
              {RETURN_PRESETS.map((d) => (
                <Button
                  key={d}
                  type="button"
                  variant={ret === String(d) ? "default" : "outline"}
                  className="h-11 min-w-11 px-3"
                  onClick={() => setRet(ret === String(d) ? "" : String(d))}
                  data-testid={`btn-servico-retorno-${d}`}
                >
                  {d}
                </Button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Depois desse prazo, o cliente entra na fila “Hora de voltar” com a mensagem de WhatsApp pronta.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sv-desc">Descrição (opcional)</Label>
            <Textarea id="sv-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value.slice(0, 300))} />
          </div>

          {petMode && (
            <div className="space-y-1.5">
              <div className="flex items-center">
                <Label>Tosa</Label>
                <Ajuda id="tipo-tosa" className="-my-3" />
              </div>
              <Select value={grooming} onValueChange={(v) => setGrooming(v as "nenhuma" | Grooming)}>
                <SelectTrigger className="h-11" data-testid="select-tosa">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="nenhuma">Sem tosa</SelectItem>
                  <SelectItem value="higienica">Tosa higiênica</SelectItem>
                  <SelectItem value="completa">Tosa completa</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">Mostra a tesoura nos agendamentos deste serviço na Agenda.</p>
            </div>
          )}

          {petMode && (
            <PetPriceGrid
              basePrice={parseMoney(price)}
              baseDuration={Number(dur)}
              baseCost={
                parseCost(costMat) === null && parseCost(costOther) === null
                  ? null
                  : (parseCost(costMat) ?? 0) + (parseCost(costOther) ?? 0)
              }
              costAllowed={costAllowed}
              values={petGrid}
              onChange={setPetGrid}
            />
          )}

          <CostSection
            allowed={costAllowed}
            price={parseMoney(price)}
            mode="servico"
            material={costMat}
            other={costOther}
            onMaterial={setCostMat}
            onOther={setCostOther}
          />

          {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-destructive">{error}</p>}

          <Button type="submit" className="h-12 w-full text-base" disabled={pending} data-testid="btn-salvar-servico">
            {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : "Salvar"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
    </>
  );
}
