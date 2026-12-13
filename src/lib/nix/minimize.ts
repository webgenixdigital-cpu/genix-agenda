// Nix, Fase 2: minimização dos dados que vão ao Claude (LGPD, plano §5.6) e validação das entradas.
// Lógica pura (sem banco), para poder testar sozinha.

/** “Maria da Silva Souza” → “Maria S.”; nome de uma palavra fica igual */
export function shortName(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "(sem nome)";
  const first = parts[0];
  // pula partículas (da, de, do, dos, das, e) para achar a inicial do sobrenome
  const last = [...parts.slice(1)].reverse().find((p) => !/^(da|de|do|das|dos|e)$/i.test(p));
  return last ? `${first} ${last[0].toUpperCase()}.` : first;
}

/** Só os 4 últimos dígitos, para diferenciar duas pessoas com o mesmo nome */
export function phoneTail(phone: string | null | undefined): string | null {
  const d = (phone ?? "").replace(/\D/g, "");
  return d.length >= 4 ? `…${d.slice(-4)}` : null;
}

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Data válida no calendário (não só no formato) */
export function isIsoDate(v: unknown): v is string {
  if (typeof v !== "string" || !ISO_DATE.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Dias corridos de `a` até `b` (b − a), datas ISO */
export function daysDiff(a: string, b: string) {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}

/** Texto curto e limpo vindo do modelo (busca de cliente, nome de serviço/profissional) */
export function cleanText(v: unknown, max = 60): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\u0000-\u001f%_*,()\\]/g, " ").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
}

/** Corta listas longas: devolve no máximo `max` itens e quantos ficaram de fora */
export function capList<T>(list: T[], max: number): { items: T[]; mais: number } {
  return { items: list.slice(0, max), mais: Math.max(list.length - max, 0) };
}

/** Comparação sem acento e sem maiúscula (para achar serviço/profissional pelo nome) */
export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/**
 * Acha itens pelo nome: igual > começa com > contém (sem acento). Devolve todos os do melhor nível,
 * para o modelo perguntar qual quando houver mais de um.
 */
export function matchByName<T extends { name: string }>(list: T[], query: string): T[] {
  const q = fold(query);
  if (!q) return [];
  const exact = list.filter((i) => fold(i.name) === q);
  if (exact.length) return exact;
  const starts = list.filter((i) => fold(i.name).startsWith(q));
  if (starts.length) return starts;
  return list.filter((i) => fold(i.name).includes(q));
}
