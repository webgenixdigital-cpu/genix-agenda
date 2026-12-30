// Dados da Agenda (visões Dia e Semana). SÓ SERVIDOR: usa o cliente da sessão,
// então a RLS decide o que cada papel vê (profissional = só a própria agenda).
import { createClient } from "@/lib/supabase/server";
import type { AdminContext } from "@/lib/admin";
import { todayInZone } from "@/lib/dates";
import { allows, getPlanContext } from "@/lib/plan";
import type { RescheduleProps } from "@/components/admin/agenda/booking-actions";
import type { AgendaBlock, AgendaHold, AgendaHour, AgendaItem } from "@/lib/agenda";
import { PET_NICHE_ID } from "@/lib/pets";
import { tutorDays, type TutorDay, type TutorDayRow } from "@/lib/tutor-day";

export { blockAppliesOn } from "@/lib/agenda";

type Options = {
  from: string; // yyyy-mm-dd
  to: string; // yyyy-mm-dd (inclusivo)
  status: string; // "all" | status | "in_service" (83)
  prof: string; // "all" | professional_id
  pendingMode?: boolean; // "Pendentes": todos a partir de `from`
  withHours?: boolean; // visão Semana precisa do expediente
  hideCancelled?: boolean; // visão Semana sem "Mostrar cancelados"
};

const NO_ONE = "00000000-0000-0000-0000-000000000000";
const PAGE = 1000; // máximo de linhas por resposta do PostgREST
const MAX_PAGES = 5; // trava de segurança (mês de equipe grande)

/** Profissional que o filtro usa: staff sempre o próprio */
export function agendaProfessional(wholeTeam: boolean, requested: string | undefined, own: string | null) {
  return wholeTeam ? requested ?? "all" : own ?? NO_ONE;
}

export async function loadAgenda(ctx: AdminContext, wholeTeam: boolean, o: Options) {
  const { business, role, professionalId } = ctx;
  const supabase = createClient();
  // 64: banho e tosa traz o nome do pet de cada agendamento (outros nichos: consulta igual à de antes)
  const isPet = business.subcategory === PET_NICHE_ID;

  // mesma consulta, em páginas de PAGE linhas (limite do PostgREST); quase sempre 1 ida só
  // 68: amount_paid só existe depois da migration; sem ela (42703), a mesma consulta sem a coluna
  let withPaid = true;
  const page = (n: number) => {
    let q = supabase
      .from("bookings")
      .select(`id, booking_date, start_time, end_time, customer_name, customer_phone, customer_phone_country, customer_notes, customer_id, service_name, professional_name, professional_id, service_id, price, status, source, customer_package_id, series_id, auto_confirm_reason, via_nix, items_count, payment_status, ${withPaid ? "amount_paid, " : ""}overlay, service_started_at${isPet ? ", transport, pet_id, pet_duration_wanted, visit_id, pet:pets(name), items:booking_items(service_id)" : ""}`)
      .eq("business_id", business.id)
      .order("booking_date")
      .order("start_time")
      .order("id");
    q = o.pendingMode ? q.gte("booking_date", o.from) : q.gte("booking_date", o.from).lte("booking_date", o.to);
    // 83: "Em atendimento" = confirmado com início marcado
    if (o.status === "in_service") q = q.eq("status", "confirmed").not("service_started_at", "is", null);
    else if (o.status !== "all") q = q.eq("status", o.status);
    if (o.hideCancelled) q = q.neq("status", "cancelled");
    if (o.prof !== "all") q = q.eq("professional_id", o.prof);
    return q.range(n * PAGE, n * PAGE + PAGE - 1);
  };
  const allBookings = async () => {
    const rows: unknown[] = [];
    for (let n = 0; n < MAX_PAGES; n++) {
      let { data, error } = await page(n);
      if (error?.code === "42703" && withPaid) {
        withPaid = false;
        ({ data, error } = await page(n));
      }
      // erro de consulta não pode passar como “agenda vazia” sem deixar rastro (log da Vercel)
      if (error) console.error("loadAgenda: consulta dos agendamentos falhou", error.code, error.message);
      rows.push(...(data ?? []));
      if (!data || data.length < PAGE) break;
    }
    return { data: rows };
  };

  const [{ data: bookings }, { data: allServices }, { data: professionals }, { data: blocks }, { data: hours }, { data: comboItems }, plan, { data: holds }] =
    await Promise.all([
      allBookings(),
      supabase.from("services").select("id, kind, name, price, duration_min")
        .eq("business_id", business.id).eq("active", true).order("sort_order"),
      supabase.from("professionals").select("id, name")
        .eq("business_id", business.id).eq("active", true).order("sort_order"),
      o.pendingMode
        ? Promise.resolve({ data: [] })
        : supabase.from("schedule_blocks")
            .select("professional_id, date_start, date_end, time_start, time_end, reason, recurring, weekdays")
            .eq("business_id", business.id).lte("date_start", o.to).gte("date_end", o.from),
      o.withHours
        ? supabase.from("business_hours").select("weekday, open_time, close_time, closed").eq("business_id", business.id)
        : Promise.resolve({ data: [] }),
      supabase.from("combo_items").select("combo_id, service_id").eq("business_id", business.id),
      getPlanContext(business.id),
      // 110: horários reservados para a renovação (só sem filtro de status; antes da migration a tabela não existe)
      o.pendingMode || o.status !== "all"
        ? Promise.resolve({ data: [] })
        : (() => {
            const today = todayInZone(business.timezone);
            const q = supabase
              .from("package_holds")
              .select("id, customer_package_id, customer_id, professional_id, professional_name, customer_name, pet_name, package_name, service_name, hold_date, start_time, end_time")
              .eq("business_id", business.id)
              .is("issue", null)
              .gte("hold_date", o.from > today ? o.from : today)
              .lte("hold_date", o.to)
              .order("hold_date")
              .order("start_time");
            return o.prof === "all" ? q : q.eq("professional_id", o.prof);
          })(),
    ]);

  // 84: tipo de tosa por serviço (consulta à parte: booking_items tem 2 ligações com services,
  // service_id e combo_id, e o embed direto fica ambíguo no PostgREST)
  const groomingOf = new Map<string, string>();
  if (isPet) {
    const { data: groomed } = await supabase
      .from("services").select("id, grooming").eq("business_id", business.id).not("grooming", "is", null);
    for (const s of (groomed ?? []) as { id: string; grooming: string }[]) groomingOf.set(s.id, s.grooming);
  }

  // combos (32_combos) só nos planos pagos; components = serviços de cada combo
  const services = (allServices ?? []).filter((s) => s.kind !== "combo" || allows(plan, "profissional"));
  const components = new Map<string, string[]>();
  for (const i of comboItems ?? []) components.set(i.combo_id, [...(components.get(i.combo_id) ?? []), i.service_id]);

  const list = (bookings ?? []) as AgendaItem[];
  // 83: hora do início no fuso do espaço (o servidor da Vercel roda em UTC)
  const hhmm = new Intl.DateTimeFormat("pt-BR", { timeZone: business.timezone || "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  for (const b of list) b.started_time = b.status === "confirmed" && b.service_started_at ? hhmm.format(new Date(b.service_started_at)) : null;
  if (isPet) {
    type Raw = AgendaItem & { pet?: { name: string } | null; items?: { service_id: string | null }[] };
    for (const b of list as Raw[]) {
      b.pet_name = b.pet?.name ?? null;
      // 84: tosa do atendimento = a mais forte dos serviços (completa > higiênica)
      // (agendamento antigo sem itens: vale o serviço do agendamento)
      const ids = b.items?.length ? b.items.map((i) => i.service_id) : [b.service_id];
      const kinds = ids.map((id) => (id ? groomingOf.get(id) : undefined));
      b.grooming = kinds.includes("completa") ? "completa" : kinds.includes("higienica") ? "higienica" : null;
      delete b.pet;
      delete b.items;
    }
  }

  // sessões de pacote: "Pacote 3/10"; pacote de vários serviços: "Manicure 2/4 · Pedicure 1/2" (37_plano_fechado)
  const packageIds = list.filter((b) => b.customer_package_id).map((b) => b.id);
  const { data: pkgInfo } = packageIds.length
    ? await supabase.rpc("booking_package_info", { p_business: business.id, p_bookings: packageIds })
    : { data: [] };
  const sessionLabel: Record<string, string> = Object.fromEntries(
    ((pkgInfo ?? []) as { booking_id: string; session_no: number; sessions_total: number; label?: string | null }[]).map((i) => [
      i.booking_id,
      i.label || `Pacote ${i.session_no}/${i.sessions_total}`,
    ])
  );

  const pros = (professionals ?? []).filter((p) => wholeTeam || p.id === professionalId);

  // remarcar: profissionais com os serviços que fazem (sem vínculo = fazem todos)
  const { data: links } = await supabase
    .from("professional_services")
    .select("professional_id, service_id")
    .in("professional_id", pros.map((p) => p.id));
  const reschedule: RescheduleProps = {
    professionals: pros.map((p) => {
      const ids = (links ?? []).filter((l) => l.professional_id === p.id).map((l) => l.service_id as string);
      // combo: faz se fizer todos os serviços dele
      const combos = services
        .filter((s) => s.kind === "combo" && (components.get(s.id) ?? []).every((c) => ids.includes(c)))
        .map((s) => s.id);
      return { id: p.id, name: p.name, serviceIds: ids.length ? [...ids, ...combos] : null };
    }),
    canChooseProfessional: role === "owner" || role === "reception",
    // 67: encaixe e encaixe sobreposto nos planos Profissional e Equipe (o banco confere de novo)
    canFit: allows(plan, "profissional"),
    // 46_reabrir_atendimento: matriz e recepção (prazo de 30 dias da recepção conferido no banco)
    canReopen: role === "owner" || role === "reception",
    // 50/51 encaixe sobreposto: matriz e recepção (qualquer agenda) e profissional (a própria); demonstração não
    canOverlay: (role === "owner" || role === "reception" || role === "staff") && allows(plan, "profissional"),
    today: todayInZone(business.timezone),
  };

  return {
    list,
    sessionLabel,
    services,
    pros,
    blocks: (blocks ?? []) as AgendaBlock[],
    holds: (holds ?? []) as AgendaHold[],
    hours: (hours ?? []) as AgendaHour[],
    reschedule,
  };
}

// ---------------------------------------------------------------------
// Pagamentos pendentes (49_pagamento_depois.sql): atendimentos concluídos e
// pacotes vendidos com "Escolher depois". O banco filtra pelo papel.
// Sem a 49 no banco (ou erro): lista vazia, a Agenda segue normal.
// ---------------------------------------------------------------------
export type PendingPaymentItem = {
  /** transport = leva e traz avulso (só na lista por tutor, 112) */
  kind: "booking" | "package" | "transport";
  id: string;
  /** só na lista por tutor (112) */
  pet_name?: string | null;
  customer_id: string | null;
  customer_name: string;
  customer_phone: string;
  customer_phone_country: string | null;
  ref_date: string;
  description: string;
  professional_name: string | null;
  /** 68: o que falta pagar (saldo) */
  amount: number;
  /** 68: valor total e o que já foi pago */
  total: number;
  paid: number;
};

export async function loadPendingPayments(businessId: string): Promise<PendingPaymentItem[]> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc("pending_payments", { p_business: businessId });
  if (error) return [];
  return ((data ?? []) as PendingPaymentItem[]).map((r) => ({
    ...r,
    amount: Number(r.amount),
    total: Number(r.total ?? r.amount),
    paid: Number(r.paid ?? 0),
  }));
}

// ---------------------------------------------------------------------
// 112: nicho pet, matriz/recepção/demo — tudo em aberto do espaço (com leva e traz e o pet),
// pela mesma regra da ficha. Sem a 112 no banco, vale a lista de sempre.
// ---------------------------------------------------------------------
export async function loadOpenPayments(businessId: string, byTutor: boolean): Promise<PendingPaymentItem[]> {
  if (!byTutor) return loadPendingPayments(businessId);
  const { data, error } = await createClient().rpc("business_open_items", { p_business: businessId });
  if (error) return loadPendingPayments(businessId);
  type Row = Omit<PendingPaymentItem, "amount" | "professional_name"> & { balance: number };
  return ((data ?? []) as Row[]).map(({ balance, ...r }) => ({
    ...r,
    professional_name: null,
    amount: Number(balance),
    total: Number(r.total),
    paid: Number(r.paid),
  }));
}

/** Pets do mesmo tutor em agendamentos separados no mesmo dia, de hoje em diante (nicho pet; a RLS limita o profissional) */
export async function loadTutorDays(businessId: string, today: string): Promise<TutorDay[]> {
  const { data, error } = await createClient()
    .from("bookings")
    .select("id, booking_date, start_time, end_time, customer_id, customer_name, pet_id, service_name, professional_id, professional_name, visit_id, service_started_at, pet:pets(name)")
    .eq("business_id", businessId)
    .gte("booking_date", today)
    .in("status", ["pending", "confirmed"])
    .not("customer_id", "is", null)
    .not("pet_id", "is", null)
    .order("booking_date")
    .order("start_time")
    .limit(PAGE);
  if (error) return [];
  type Raw = Omit<TutorDayRow, "pet_name"> & { pet: { name: string } | null };
  return tutorDays(((data ?? []) as unknown as Raw[]).map(({ pet, ...r }) => ({ ...r, pet_name: pet?.name ?? null })));
}
