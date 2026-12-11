// Preço e tempo por porte × pelagem do pet (71: service_pet_prices / get_pet_service_price; 76: aplicado no
// agendamento; 88: campo a campo, tempo do porte e custo em service_pet_costs, só da matriz).
// Conta pura, espelho do banco — a gravação usa sempre o banco; aqui é só para mostrar antes de salvar.
// Sem classes Tailwind (src/lib fica fora do content do Tailwind).

export const PET_SIZES = ["mini", "pequeno", "medio", "grande", "gigante"] as const;
export type PetSize = (typeof PET_SIZES)[number];
export const PET_SIZE_LABEL: Record<PetSize, string> = {
  mini: "Mini",
  pequeno: "Pequeno",
  medio: "Médio",
  grande: "Grande",
  gigante: "Gigante",
};

export const COAT_KEYS = ["curta", "media", "longa", "crespa", "dupla"] as const;
export type CoatKey = (typeof COAT_KEYS)[number];
export const COAT_LABEL: Record<CoatKey, string> = {
  curta: "Curta",
  media: "Média",
  longa: "Longa",
  crespa: "Crespa",
  dupla: "Dupla",
};

/** 1 linha da grade: coat null = qualquer pelagem daquele porte; campo null = não informado (88) */
export type PetPriceCell = { size: PetSize; coat_key: CoatKey | null; price: number | null; duration_min?: number | null };
/** 88: custo por porte × pelagem (service_pet_costs, só a matriz lê) */
export type PetCostCell = { size: PetSize; coat_key: CoatKey | null; cost: number };

/** Mesma leitura do pet_coat_key (71): texto salvo da pelagem → chave (outras = null) */
export function petCoatKey(c: string | null | undefined): CoatKey | null {
  if (!c || !c.trim()) return null;
  const t = c.toLowerCase();
  if (/(dupla|subpelo)/.test(t)) return "dupla";
  if (/(cresp|encarac|enrol)/.test(t)) return "crespa";
  if (/long/.test(t)) return "longa";
  if (/(m[eé]dia|media)/.test(t)) return "media";
  if (/(curt|rasa)/.test(t)) return "curta";
  return null;
}

type PetLike = { size: string | null; coat_type?: string | null };

/** Campo a campo (88): porte+pelagem > porte (qualquer pelagem) > valor do serviço */
function pick<T extends { size: string; coat_key: string | null }>(
  cells: T[],
  pet: PetLike,
  value: (c: T) => number | null | undefined
): { value: number; source: "porte_pelagem" | "porte" } | null {
  if (!pet.size) return null;
  const ck = petCoatKey(pet.coat_type);
  const exact = ck ? cells.find((c) => c.size === pet.size && c.coat_key === ck) : undefined;
  const ve = exact ? value(exact) : null;
  if (ve != null) return { value: ve, source: "porte_pelagem" };
  const any = cells.find((c) => c.size === pet.size && c.coat_key === null);
  const va = any ? value(any) : null;
  if (va != null) return { value: va, source: "porte" };
  return null;
}

/** Mesma ordem do get_pet_service_price: porte+pelagem > porte > preço do serviço */
export function petServicePrice(
  base: number,
  cells: PetPriceCell[],
  pet: PetLike
): { price: number; source: "porte_pelagem" | "porte" | "base" } {
  const r = pick(cells, pet, (c) => c.price);
  return r ? { price: r.value, source: r.source } : { price: base, source: "base" };
}

/** Mesma ordem do get_pet_service_duration (88): tempo do porte > tempo do serviço */
export function petServiceDuration(
  base: number,
  cells: PetPriceCell[],
  pet: PetLike
): { duration: number; source: "porte_pelagem" | "porte" | "base" } {
  const r = pick(cells, pet, (c) => c.duration_min);
  return r ? { duration: r.value, source: r.source } : { duration: base, source: "base" };
}

/** Combo (76): preço do combo × (soma dos preços do pet ÷ soma dos preços base) */
export function petComboPrice(comboPrice: number, parts: { base: number; pet: number }[]): number {
  const base = parts.reduce((s, p) => s + p.base, 0);
  const pet = parts.reduce((s, p) => s + p.pet, 0);
  if (base <= 0) return comboPrice;
  return Math.round((comboPrice * pet * 100) / base) / 100;
}

// ---------------------------------------------------------------------
// 89 — Opção (porte, pelagem) escolhida no agendamento e no pacote
// ---------------------------------------------------------------------
/** "grande:longa" | "grande:*" */
export type VariantKey = string;
export const variantKey = (size: PetSize, coat: CoatKey | null): VariantKey => `${size}:${coat ?? "*"}`;
export function parseVariantKey(k: string | null | undefined): { size: PetSize; coat: CoatKey | null } | null {
  if (!k) return null;
  const [s, c] = k.split(":");
  if (!PET_SIZES.includes(s as PetSize)) return null;
  const coat = c && c !== "*" && COAT_KEYS.includes(c as CoatKey) ? (c as CoatKey) : null;
  return { size: s as PetSize, coat };
}
/** "Grande · pelagem longa" / "Grande · qualquer pelagem" */
export function variantLabel(size: PetSize, coat: CoatKey | null): string {
  return `${PET_SIZE_LABEL[size]} · ${coat ? `pelagem ${COAT_LABEL[coat].toLowerCase()}` : "qualquer pelagem"}`;
}

/** Grade de todos os serviços do espaço (para escolher a opção antes de salvar) */
export type VariantData = {
  cells: Record<string, PetPriceCell[]>;
  base: Record<string, { price: number; duration: number }>;
  /** combo → serviços dele */
  combos: Record<string, string[]>;
};

/** Opções de um serviço (combo: as dos serviços dele), na ordem porte → pelagem */
export function variantOptions(serviceId: string, d: VariantData): { size: PetSize; coat: CoatKey | null }[] {
  const ids = d.combos[serviceId] ?? [serviceId];
  const keys = new Set<string>();
  for (const id of ids) for (const c of d.cells[id] ?? []) keys.add(variantKey(c.size, c.coat_key));
  const out: { size: PetSize; coat: CoatKey | null }[] = [];
  for (const size of PET_SIZES) {
    for (const coat of [null, ...COAT_KEYS] as (CoatKey | null)[]) {
      if (keys.has(variantKey(size, coat))) out.push({ size, coat });
    }
  }
  return out;
}

/** Opção que a ficha do pet escolheria (mesma ordem do banco): exata > qualquer pelagem > nenhuma */
export function defaultVariant(
  options: { size: PetSize; coat: CoatKey | null }[],
  pet: { size: string | null; coat: string | null } | null
): VariantKey {
  if (!pet?.size) return "";
  const exact = options.find((o) => o.size === pet.size && o.coat !== null && o.coat === pet.coat);
  if (exact) return variantKey(exact.size, exact.coat);
  const any = options.find((o) => o.size === pet.size && o.coat === null);
  return any ? variantKey(any.size, null) : "";
}

/** Valor e tempo do serviço (ou combo) para a opção — espelho de get_service_variant + combo da 76 */
export function variantTerms(
  serviceId: string,
  d: VariantData,
  v: { size: PetSize; coat: CoatKey | null } | null
): { price: number; duration: number } | null {
  const own = d.base[serviceId];
  if (!own) return null;
  if (!v) return { price: own.price, duration: own.duration };
  const pet = { size: v.size, coat_type: v.coat };
  const items = d.combos[serviceId];
  if (!items) {
    const cells = d.cells[serviceId] ?? [];
    return { price: petServicePrice(own.price, cells, pet).price, duration: petServiceDuration(own.duration, cells, pet).duration };
  }
  const parts = items
    .filter((id) => d.base[id])
    .map((id) => {
      const b = d.base[id];
      const cells = d.cells[id] ?? [];
      return {
        base: b.price,
        pet: petServicePrice(b.price, cells, pet).price,
        dur: petServiceDuration(b.duration, cells, pet).duration,
        touched: petServicePrice(b.price, cells, pet).source !== "base",
      };
    });
  const price = parts.some((p) => p.touched) ? petComboPrice(own.price, parts) : own.price;
  const dur = parts.reduce((s, p) => s + p.dur, 0);
  return { price, duration: dur > 0 ? dur : own.duration };
}

/** “a partir de”: menor valor entre o do serviço (se > 0) e as opções; null = sem opções */
export function variantRange(
  basePrice: number,
  baseDuration: number,
  cells: PetPriceCell[] | undefined
): { minPrice: number; maxPrice: number; minDur: number; maxDur: number } | null {
  if (!cells || cells.length === 0) return null;
  const prices = cells.map((c) => c.price).filter((p): p is number => p != null);
  const durs = cells.map((c) => c.duration_min).filter((p): p is number => p != null);
  if (basePrice > 0 || prices.length === 0) prices.push(basePrice);
  durs.push(baseDuration);
  return { minPrice: Math.min(...prices), maxPrice: Math.max(...prices), minDur: Math.min(...durs), maxDur: Math.max(...durs) };
}
