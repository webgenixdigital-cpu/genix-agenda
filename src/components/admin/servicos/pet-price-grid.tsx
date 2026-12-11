"use client";

// Pet: "Por porte e pelagem" no cadastro do serviço (só no nicho pet).
// Uma aba por porte; dentro, "Qualquer pelagem" + as pelagens, cada uma com tempo, valor e custo (88).
// Campo vazio = vale o de cima ("Qualquer pelagem" daquele porte) ou o do serviço.
// Ordem no agendamento, campo a campo: porte+pelagem > porte > serviço.
import { useState } from "react";
import { ChevronDown, PawPrint } from "lucide-react";
import { Ajuda } from "@/components/ajuda";
import { Input } from "@/components/ui/input";
import { costInput, maskCost, parseCost } from "@/components/admin/servicos/cost-section";
import { brl, duration } from "@/lib/format";
import {
  COAT_KEYS,
  COAT_LABEL,
  PET_SIZES,
  PET_SIZE_LABEL,
  type CoatKey,
  type PetCostCell,
  type PetPriceCell,
  type PetSize,
} from "@/lib/pet-price";
import { cn } from "@/lib/utils";

/** valores da tela por linha: "grande:longa" → { price, dur, cost }; "grande:*" = qualquer pelagem */
export type PetGridRow = { price: string; dur: string; cost: string };
export type PetGridValues = Record<string, PetGridRow>;
const EMPTY_ROW: PetGridRow = { price: "", dur: "", cost: "" };
const cellKey = (size: PetSize, coat: CoatKey | null) => `${size}:${coat ?? "*"}`;
const COATS = [null, ...COAT_KEYS] as (CoatKey | null)[];

export function petGridFrom(cells: PetPriceCell[] | undefined, costs?: PetCostCell[]): PetGridValues {
  const v: PetGridValues = {};
  for (const c of cells ?? []) {
    const k = cellKey(c.size, c.coat_key);
    v[k] = {
      ...(v[k] ?? EMPTY_ROW),
      price: c.price == null ? "" : costInput(c.price),
      dur: c.duration_min ? String(c.duration_min) : "",
    };
  }
  for (const c of costs ?? []) {
    const k = cellKey(c.size, c.coat_key);
    v[k] = { ...(v[k] ?? EMPTY_ROW), cost: costInput(c.cost) };
  }
  return v;
}

const parseDur = (s: string) => {
  const n = Number(s.replace(/\D/g, ""));
  return s.trim() === "" || !Number.isFinite(n) || n <= 0 ? null : n;
};

/** linhas de service_pet_prices (preço e/ou tempo) */
export function petGridToCells(v: PetGridValues): PetPriceCell[] {
  const out: PetPriceCell[] = [];
  for (const size of PET_SIZES) {
    for (const coat of COATS) {
      const r = v[cellKey(size, coat)];
      if (!r) continue;
      const price = parseCost(r.price);
      const dur = parseDur(r.dur);
      if (price !== null || dur !== null) out.push({ size, coat_key: coat, price, duration_min: dur });
    }
  }
  return out;
}

/** linhas de service_pet_costs */
export function petGridToCosts(v: PetGridValues): PetCostCell[] {
  const out: PetCostCell[] = [];
  for (const size of PET_SIZES) {
    for (const coat of COATS) {
      const c = parseCost(v[cellKey(size, coat)]?.cost ?? "");
      if (c !== null) out.push({ size, coat_key: coat, cost: c });
    }
  }
  return out;
}

/** "", "5", ..., só dígitos, até 3 */
const maskDur = (s: string) => s.replace(/\D/g, "").slice(0, 3);

export function PetPriceGrid({
  basePrice,
  baseDuration,
  baseCost,
  costAllowed = false,
  values,
  onChange,
}: {
  /** preço normal do serviço (campo vazio) */
  basePrice: number;
  /** duração normal do serviço, em minutos */
  baseDuration: number;
  /** custo direto do serviço (null = não informado) */
  baseCost: number | null;
  /** 69/88: custo só para a matriz, a partir do Básico */
  costAllowed?: boolean;
  values: PetGridValues;
  onChange: (v: PetGridValues) => void;
}) {
  const filledIn = (size: PetSize) =>
    COATS.filter((c) => {
      const r = values[cellKey(size, c)];
      return r && (r.price.trim() || r.dur.trim() || (costAllowed && r.cost.trim()));
    }).length;
  const total = PET_SIZES.reduce((s, z) => s + filledIn(z), 0);
  const [open, setOpen] = useState(total > 0);
  const [size, setSize] = useState<PetSize>(() => PET_SIZES.find((z) => filledIn(z) > 0) ?? "pequeno");

  const set = (coat: CoatKey | null, field: keyof PetGridRow, raw: string) => {
    const k = cellKey(size, coat);
    const value = field === "dur" ? maskDur(raw) : maskCost(raw);
    onChange({ ...values, [k]: { ...(values[k] ?? EMPTY_ROW), [field]: value } });
  };

  // o que vale quando o campo fica vazio: "Qualquer pelagem" do porte, senão o serviço
  const anyRow = values[cellKey(size, null)];
  const inherited = (coat: CoatKey | null) => {
    const a = coat ? anyRow : undefined;
    return {
      price: a && parseCost(a.price) !== null ? brl(parseCost(a.price)!) : brl(basePrice),
      dur: a && parseDur(a.dur) !== null ? duration(parseDur(a.dur)!) : duration(baseDuration),
      cost: a && parseCost(a.cost) !== null ? brl(parseCost(a.cost)!) : baseCost !== null ? brl(baseCost) : "—",
    };
  };
  const cols = costAllowed ? "grid-cols-3" : "grid-cols-2";

  return (
    <div className="rounded-xl border" data-testid="secao-preco-pet">
      <button
        type="button"
        className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-semibold"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        data-testid="btn-abrir-preco-pet"
      >
        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5">
          <PawPrint className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          <span>Por porte e pelagem</span>
          {total > 0 && (
            <span className="whitespace-nowrap font-normal text-muted-foreground">
              · {total} {total === 1 ? "ajuste" : "ajustes"}
            </span>
          )}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      {open && (
        <div className="space-y-3 border-t p-3">
          <div className="flex items-start gap-1 text-xs text-muted-foreground">
            <span>
              Tempo, valor{costAllowed ? " e custo" : ""} de cada porte. Campo vazio usa o de cima (“Qualquer pelagem”) ou o
              do serviço ({duration(baseDuration)}, {brl(basePrice)}). A pelagem preenchida vence.
            </span>
            <Ajuda id="preco-pet" />
          </div>

          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Porte">
            {PET_SIZES.map((z) => {
              const n = filledIn(z);
              return (
                <button
                  key={z}
                  type="button"
                  role="tab"
                  aria-selected={z === size}
                  onClick={() => setSize(z)}
                  className={cn(
                    "tap-target rounded-full border px-3 py-1.5 text-sm",
                    z === size ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted"
                  )}
                  data-testid={`aba-porte-${z}`}
                >
                  {PET_SIZE_LABEL[z]}
                  {n > 0 && <span className={cn("ml-1 text-xs", z === size ? "opacity-80" : "text-muted-foreground")}>· {n}</span>}
                </button>
              );
            })}
          </div>

          <div className="space-y-2.5" role="tabpanel" data-testid="grade-preco-pet">
            <div className={cn("grid gap-2 text-xs font-semibold text-muted-foreground", cols)} aria-hidden>
              <span>Tempo (min)</span>
              <span>Valor (R$)</span>
              {costAllowed && <span>Custo (R$)</span>}
            </div>
            {COATS.map((coat) => {
              const row = values[cellKey(size, coat)] ?? EMPTY_ROW;
              const inh = inherited(coat);
              const label = `${PET_SIZE_LABEL[size]}, ${coat ? `pelagem ${COAT_LABEL[coat].toLowerCase()}` : "qualquer pelagem"}`;
              const id = `${size}-${coat ?? "qualquer"}`;
              return (
                <div key={id} className={cn("space-y-1", coat === null && "rounded-lg bg-muted/50 p-2")}>
                  <p className="text-sm font-medium">{coat ? `Pelagem ${COAT_LABEL[coat].toLowerCase()}` : "Qualquer pelagem"}</p>
                  <div className={cn("grid gap-2", cols)}>
                    <Input
                      className="h-11 px-2 text-right"
                      inputMode="numeric"
                      placeholder={inh.dur}
                      aria-label={`Tempo em minutos: ${label}`}
                      value={row.dur}
                      onChange={(e) => set(coat, "dur", e.target.value)}
                      data-testid={`input-tempo-pet-${id}`}
                    />
                    <Input
                      className="h-11 px-2 text-right"
                      inputMode="numeric"
                      placeholder={inh.price}
                      aria-label={`Valor: ${label}`}
                      value={row.price}
                      onChange={(e) => set(coat, "price", e.target.value)}
                      data-testid={`input-preco-pet-${id}`}
                    />
                    {costAllowed && (
                      <Input
                        className="h-11 px-2 text-right"
                        inputMode="numeric"
                        placeholder={inh.cost}
                        aria-label={`Custo: ${label}`}
                        value={row.cost}
                        onChange={(e) => set(coat, "cost", e.target.value)}
                        data-testid={`input-custo-pet-${id}`}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            O porte vem do peso do pet; a pelagem, da ficha dele. O tempo do porte define quanto o horário ocupa na agenda.
            Combos somam os serviços que têm.
          </p>
        </div>
      )}
    </div>
  );
}
