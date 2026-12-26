// Renovação da assinatura (107): contas puras e tipos. Pode ir para o navegador.
import { addDaysISO } from "@/lib/dates";

/** a janela da Nix aparece a partir de 3 dias antes do vencimento (Leonardo, 26/12/2026) */
export const RENEWAL_WARN_DAYS = 3;

export type AnnualOption = {
  total: number;
  /** quanto custariam as próximas 12 mensalidades deste espaço */
  twelveMonths: number;
  /** fatura da anuidade, quando já foi pedida */
  invoiceUrl: string | null;
};

export type RenewalNoticeData = {
  planName: string;
  cycle: "mensal" | "anual";
  /** "2026-12-24" */
  dueDate: string;
  value: number | null;
  /** cartão: a renovação é cobrada sozinha */
  card: boolean;
  invoiceUrl: string | null;
  annual: AnnualOption | null;
};

/** "2026-12-24" em São Paulo */
export const spDate = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

export type RenewalStage = { kind: "aviso"; days: number } | { kind: "bloqueio" } | null;

/** 3 dias antes até o dia do vencimento = aviso; do dia seguinte em diante = bloqueio */
export function renewalStage(dueDate: string, today: string): RenewalStage {
  const days = daysBetween(today, dueDate);
  if (days < 0) return { kind: "bloqueio" };
  return days <= RENEWAL_WARN_DAYS ? { kind: "aviso", days } : null;
}

/** 1º dia bloqueado: o seguinte ao vencimento */
export const blockDate = (dueDate: string) => addDaysISO(dueDate, 1);

/** "24/12/2026" */
export const brDate = (ymd: string) => ymd.split("-").reverse().join("/");

/** 12 mensalidades a partir de um vencimento: com o preço de lançamento até a data final dele, depois o cheio */
export function costOf12Months(
  q: { total: number; full_total: number; discounted: boolean; discount_ends_on: string | null },
  firstDue: string
): number {
  const [y, m, d] = firstDue.split("-").map(Number);
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const last = new Date(Date.UTC(y, m + i, 0)).getUTCDate();
    const due = new Date(Date.UTC(y, m - 1 + i, Math.min(d, last))).toISOString().slice(0, 10);
    const promo = q.discounted && (!q.discount_ends_on || due < q.discount_ends_on);
    sum += promo ? q.total : q.discounted ? q.full_total : q.total;
  }
  return Math.round(sum * 100) / 100;
}
