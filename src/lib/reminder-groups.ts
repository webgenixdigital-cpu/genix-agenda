// 99 — Lembrete único do tutor (banho e tosa): os agendamentos do mesmo
// cliente no mesmo dia viram 1 lembrete. Arquivo leve (sem servidor).
// Mesma regra do banco (whatsapp_group_lead, 99_visita_lembrete_unico.sql).

type Row = {
  id: string;
  customer_id: string | null;
  start_time: string;
  service_name: string;
  professional_name: string;
  price: number | null;
  items_count: number;
  pet_name?: string | null;
};

export type ReminderGroup<T extends Row> = {
  /** id do 1º agendamento (o “principal”) */
  key: string;
  rows: T[];
  lead: T;
};

/** Junta por cliente (só no banho e tosa); fora dele, 1 grupo por agendamento. Mantém a ordem do horário. */
export function groupByTutor<T extends Row>(rows: T[], isPet: boolean): ReminderGroup<T>[] {
  const out: ReminderGroup<T>[] = [];
  const byCustomer = new Map<string, ReminderGroup<T>>();
  for (const r of [...rows].sort((a, b) => a.start_time.localeCompare(b.start_time))) {
    const g = isPet && r.customer_id ? byCustomer.get(r.customer_id) : undefined;
    if (g) {
      g.rows.push(r);
      continue;
    }
    const ng = { key: r.id, rows: [r], lead: r };
    out.push(ng);
    if (isPet && r.customer_id) byCustomer.set(r.customer_id, ng);
  }
  return out;
}

/** “A, B e C” */
export function joinPt(parts: string[]) {
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}`;
}

/** Dados do texto do grupo: serviços com o pet (e a hora, se forem horários diferentes), profissionais, pets e total */
export function groupMessageData<T extends Row>(g: ReminderGroup<T>) {
  const many = g.rows.length > 1;
  const sameTime = g.rows.every((r) => r.start_time === g.lead.start_time);
  const service = many
    ? joinPt(
        g.rows.map((r) => {
          const extra = [r.pet_name, sameTime ? null : `às ${r.start_time.slice(0, 5)}`].filter(Boolean).join(", ");
          return extra ? `${r.service_name} (${extra})` : r.service_name;
        })
      )
    : g.lead.service_name;
  const pro = joinPt(Array.from(new Set(g.rows.map((r) => r.professional_name))));
  const pets = g.rows.map((r) => r.pet_name).filter((p): p is string => !!p);
  const price = g.rows.some((r) => r.price !== null) ? g.rows.reduce((s, r) => s + Number(r.price ?? 0), 0) : null;
  const itemsCount = g.rows.reduce((s, r) => s + (r.items_count || 1), 0);
  return { many, service, pro, pet: pets.length ? joinPt(Array.from(new Set(pets))) : null, price, itemsCount };
}
