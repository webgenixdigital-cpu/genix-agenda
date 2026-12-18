// Seleção das Novidades da semana (pura, sem classes): filtro por nicho, plano, papel e prazo.
import { NIX_CONVITE, NOVIDADES, type Novidade, type NovidadeCtx, type NovidadeTexto } from "@/content/novidades";
import { planAllows } from "@/lib/plan-features";

/** cookie (por navegador) com os ids dispensados, lido no servidor para não piscar */
export const NOVIDADES_COOKIE = "genix_novidades_ok";

export type NovidadeCard = NovidadeTexto & { id: string; data: string | null; icone: Novidade["icone"]; fixo: boolean };

export const readDismissed = (value: string | undefined) =>
  new Set((value ? decodeURIComponent(value) : "").split(",").filter(Boolean));

function passes(n: Omit<Novidade, "data" | "ate">, c: NovidadeCtx) {
  if (n.nicho === "pet" && !c.pet) return false;
  if (n.nicho === "sem-pet" && c.pet) return false;
  if (n.papeis && !n.papeis.includes(c.papel)) return false;
  if (n.plano && !planAllows(c.plano, n.plano)) return false;
  return true;
}

/** Novidades no prazo para quem está vendo (mais novas primeiro) + o convite fixo da Nix no fim */
export function selectNovidades(c: NovidadeCtx, dismissed: Set<string>): NovidadeCard[] {
  const cards: NovidadeCard[] = [];
  const list = NOVIDADES.filter((n) => n.data <= c.today && c.today <= n.ate && !dismissed.has(n.id) && passes(n, c)).sort(
    (a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0)
  );
  for (const n of list) {
    const t = n.textos(c);
    if (t) cards.push({ ...t, id: n.id, data: n.data, icone: n.icone, fixo: false });
  }
  if (passes(NIX_CONVITE, c)) {
    const t = NIX_CONVITE.textos(c);
    if (t) cards.push({ ...t, id: NIX_CONVITE.id, data: null, icone: NIX_CONVITE.icone, fixo: true });
  }
  return cards;
}
