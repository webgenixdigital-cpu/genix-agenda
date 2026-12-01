"use client";

// Pet: "Preço por porte e pelagem" no cadastro do serviço (só no nicho pet).
// Grade porte × pelagem; "Qualquer" = vale para todas as pelagens daquele porte.
// Célula vazia = preço normal do serviço. Ordem no agendamento: porte+pelagem > porte > preço normal.
import { useState } from "react";
import { ChevronDown, PawPrint } from "lucide-react";
import { Ajuda } from "@/components/ajuda";
import { Input } from "@/components/ui/input";
import { costInput, maskCost, parseCost } from "@/components/admin/servicos/cost-section";
import { brl } from "@/lib/format";
import {
  COAT_KEYS,
  COAT_LABEL,
  PET_SIZES,
  PET_SIZE_LABEL,
  type CoatKey,
  type PetPriceCell,
  type PetSize,
} from "@/lib/pet-price";
import { cn } from "@/lib/utils";

/** valores da tela: "grande:longa" → "140,00"; "grande:*" = qualquer pelagem */
export type PetGridValues = Record<string, string>;
const cellKey = (size: PetSize, coat: CoatKey | null) => `${size}:${coat ?? "*"}`;

export function petGridFrom(cells: PetPriceCell[] | undefined): PetGridValues {
  const v: PetGridValues = {};
  for (const c of cells ?? []) v[cellKey(c.size, c.coat_key)] = costInput(c.price);
  return v;
}

export function petGridToCells(v: PetGridValues): PetPriceCell[] {
  const out: PetPriceCell[] = [];
  for (const size of PET_SIZES) {
    for (const coat of [null, ...COAT_KEYS] as (CoatKey | null)[]) {
      const p = parseCost(v[cellKey(size, coat)] ?? "");
      if (p !== null) out.push({ size, coat_key: coat, price: p });
    }
  }
  return out;
}

export function PetPriceGrid({
  basePrice,
  values,
  onChange,
}: {
  /** preço normal do serviço (célula vazia) */
  basePrice: number;
  values: PetGridValues;
  onChange: (v: PetGridValues) => void;
}) {
  const filled = Object.values(values).filter((x) => x.trim() !== "").length;
  const [open, setOpen] = useState(filled > 0);
  const cols = [null, ...COAT_KEYS] as (CoatKey | null)[];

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
          <span>Preço por porte e pelagem</span>
          {filled > 0 && (
            <span className="whitespace-nowrap font-normal text-muted-foreground">
              · {filled} {filled === 1 ? "preço" : "preços"}
            </span>
          )}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      {open && (
        <div className="space-y-3 border-t p-3">
          <div className="flex items-start gap-1 text-xs text-muted-foreground">
            <span>
              Deixe vazio para usar o preço normal ({brl(basePrice)}). “Qualquer” vale para todas as pelagens daquele porte;
              a pelagem preenchida vence.
            </span>
            <Ajuda id="preco-pet" />
          </div>

          {/* contain: a largura da tabela não alarga o diálogo; rola só aqui dentro */}
          <div className="scroll-shadow-x -mx-3 overflow-x-auto px-3 [contain:inline-size]">
            <table className="w-max border-separate border-spacing-1 text-sm" data-testid="grade-preco-pet">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 bg-background px-1 text-left text-xs font-semibold text-muted-foreground">Porte</th>
                  {cols.map((c) => (
                    <th key={c ?? "*"} scope="col" className="px-1 text-left text-xs font-semibold text-muted-foreground">
                      {c ? COAT_LABEL[c] : "Qualquer"}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PET_SIZES.map((size) => (
                  <tr key={size}>
                    <th scope="row" className="sticky left-0 z-10 bg-background pr-1 text-left text-sm font-medium">
                      {PET_SIZE_LABEL[size]}
                    </th>
                    {cols.map((coat) => {
                      const k = cellKey(size, coat);
                      const label = `${PET_SIZE_LABEL[size]}, ${coat ? `pelagem ${COAT_LABEL[coat].toLowerCase()}` : "qualquer pelagem"}`;
                      return (
                        <td key={k}>
                          <Input
                            className="h-11 w-[5.5rem] px-2 text-right"
                            inputMode="numeric"
                            placeholder="—"
                            aria-label={`Preço: ${label}`}
                            value={values[k] ?? ""}
                            onChange={(e) => onChange({ ...values, [k]: maskCost(e.target.value) })}
                            data-testid={`input-preco-pet-${size}-${coat ?? "qualquer"}`}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            O porte vem do peso do pet; a pelagem, da ficha dele. Combos seguem os preços dos serviços que têm.
          </p>
        </div>
      )}
    </div>
  );
}
