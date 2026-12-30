// Pets do mesmo tutor em agendamentos separados no mesmo dia (nicho pet).
// Conta pura: serve no servidor e no navegador (sem Supabase aqui).

export type TutorDayRow = {
  id: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  customer_id: string | null;
  customer_name: string;
  pet_id: string | null;
  pet_name: string | null;
  service_name: string;
  professional_id: string;
  professional_name: string;
  visit_id: string | null;
  service_started_at: string | null;
};

export type TutorDay = {
  /** muda quando entra, sai ou muda o horário de algum pet: o “Agora não” vale só para a situação que a pessoa viu */
  key: string;
  customerId: string;
  customerName: string;
  date: string;
  items: TutorDayRow[];
  /** já estão um logo depois do outro, com o mesmo profissional (juntar não muda horário nenhum) */
  inSequence: boolean;
  /** algum pet já está em atendimento: não oferece mudar horários */
  started: boolean;
};

/** Dias em que o tutor tem 2 ou mais pets ativos que ainda não formam uma visita só */
export function tutorDays(rows: TutorDayRow[]): TutorDay[] {
  const by = new Map<string, TutorDayRow[]>();
  for (const r of rows) {
    if (!r.customer_id || !r.pet_id) continue;
    const k = `${r.booking_date}|${r.customer_id}`;
    const g = by.get(k);
    if (g) g.push(r);
    else by.set(k, [r]);
  }
  const out: TutorDay[] = [];
  for (const g of Array.from(by.values())) {
    const parts = new Set(g.map((r) => r.visit_id ?? r.id));
    const pets = new Set(g.map((r) => r.pet_id));
    if (parts.size < 2 || pets.size < 2) continue;
    const items = [...g].sort((a, b) => a.start_time.localeCompare(b.start_time) || a.id.localeCompare(b.id));
    out.push({
      key: items.map((r) => `${r.id}@${r.start_time.slice(0, 5)}`).sort().join(","),
      customerId: items[0].customer_id!,
      customerName: items[0].customer_name,
      date: items[0].booking_date,
      items,
      inSequence: items.every(
        (r, i) =>
          i === 0 || (r.professional_id === items[i - 1].professional_id && r.start_time === items[i - 1].end_time)
      ),
      started: items.some((r) => !!r.service_started_at),
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.items[0].start_time.localeCompare(b.items[0].start_time));
}
