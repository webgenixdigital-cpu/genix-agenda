// Preço por porte × pelagem do pet (71: service_pet_prices / get_pet_service_price; 76: aplicado no agendamento).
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

/** 1 célula da grade: coat null = qualquer pelagem daquele porte */
export type PetPriceCell = { size: PetSize; coat_key: CoatKey | null; price: number };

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

/** Mesma ordem do get_pet_service_price: porte+pelagem > porte > preço do serviço */
export function petServicePrice(
  base: number,
  cells: PetPriceCell[],
  pet: { size: string | null; coat_type?: string | null }
): { price: number; source: "porte_pelagem" | "porte" | "base" } {
  if (!pet.size) return { price: base, source: "base" };
  const ck = petCoatKey(pet.coat_type);
  const exact = ck ? cells.find((c) => c.size === pet.size && c.coat_key === ck) : undefined;
  if (exact) return { price: exact.price, source: "porte_pelagem" };
  const any = cells.find((c) => c.size === pet.size && c.coat_key === null);
  if (any) return { price: any.price, source: "porte" };
  return { price: base, source: "base" };
}

/** Combo (76): preço do combo × (soma dos preços do pet ÷ soma dos preços base) */
export function petComboPrice(comboPrice: number, parts: { base: number; pet: number }[]): number {
  const base = parts.reduce((s, p) => s + p.base, 0);
  const pet = parts.reduce((s, p) => s + p.pet, 0);
  if (base <= 0) return comboPrice;
  return Math.round((comboPrice * pet * 100) / base) / 100;
}
