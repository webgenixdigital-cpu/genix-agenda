// Dados do Início (/admin): tudo numa rodada só (um Promise.all), cada consulta
// só para o papel/plano que vê o bloco. Consulta que falha devolve null e o bloco some.
// Etapa 5 da reorganização (19/12): Agora, Precisa de você, Agenda de hoje com ação e Caixa de hoje.
import { PET_NICHE_ID } from "@/lib/pets";
import { createClient } from "@/lib/supabase/server";
import { addDaysISO, todayInZone } from "@/lib/dates";
import { BIRTH_YEAR } from "@/lib/birthday";
import { buildOnboarding, loadOnboardingCounts } from "@/lib/onboarding";
import { loadOpenPayments } from "@/lib/agenda-data";
import type { AgendaBooking } from "@/components/admin/agenda/booking-actions";
import { defaultProviderName } from "@/lib/whatsapp/provider";
import type { AdminContext } from "@/lib/admin";
import type { PlanContext } from "@/lib/plan";
import { getNixAtendente, nixAtendenteSales } from "@/lib/addons";
import { planAllows } from "@/lib/plan-features";

type BusinessLike = {
  id: string;
  slug: string;
  timezone: string | null;
  description?: string | null;
  hero_image?: string | null;
  whatsapp?: string | null;
  onboarding?: Record<string, boolean> | null;
  subcategory?: string | null;
};

/** Agendamento de hoje: os campos da Agenda (ação principal e diálogos) */
export type TodayBooking = AgendaBooking;

export type BirthdayItem = { id: string; name: string; birth_date: string; inDays: number };
export type WhatsappTile = { status: "unknown" | "connected" | "disconnected" };

/** pedidos da vitrine mostrados no Início; o resto fica em “Ver todos” */
const VITRINE_ORDERS_SHOWN = 5;

const none = Promise.resolve(null);

/** Dias até o próximo aniversário (dia/mês) a partir de hoje, no calendário do ano 2000 */
function daysUntilBirthday(birth: string, today: string) {
  const base = `${BIRTH_YEAR}-${today.slice(5)}`;
  const target = `${BIRTH_YEAR}-${birth.slice(5)}`;
  const diff = (Date.parse(`${target}T12:00:00Z`) - Date.parse(`${base}T12:00:00Z`)) / 86_400_000;
  return diff >= 0 ? Math.round(diff) : Math.round(diff + 366);
}

export async function loadHome(
  ctx: Pick<AdminContext, "role" | "professionalId">,
  business: BusinessLike,
  // o plano entra na mesma rodada: as consultas não esperam por ele, só a montagem dos quadros
  planPromise: Promise<PlanContext>
) {
  const supabase = createClient();
  const { role, professionalId } = ctx;
  const tz = business.timezone || "America/Sao_Paulo";
  const today = todayInZone(tz);
  const monthStart = today.slice(0, 8) + "01";
  const bid = business.id;
  // 64: banho e tosa traz o pet dos atendimentos de hoje (outros nichos: consulta igual)
  const isPet = business.subcategory === PET_NICHE_ID;

  const homeColumns = `id, booking_date, start_time, end_time, customer_name, customer_phone, customer_phone_country, customer_notes, service_name, professional_name, professional_id, service_id, price, status, source, customer_package_id, series_id, auto_confirm_reason, via_nix, items_count, payment_status, amount_paid, overlay, service_started_at${isPet ? ", transport, pet_id, visit_id, pet:pets(name)" : ""}`;

  const ownerLike = role === "owner" || role === "viewer";
  const wholeTeam = ownerLike || role === "reception";

  // aniversários: birth_date guarda o ano 2000; na virada do ano são duas faixas
  const bStart = `${BIRTH_YEAR}-${today.slice(5)}`;
  const bEnd = `${BIRTH_YEAR}-${addDaysISO(today, 7).slice(5)}`;
  const birthdayRange =
    bStart <= bEnd
      ? `and(birth_date.gte.${bStart},birth_date.lte.${bEnd})`
      : `and(birth_date.gte.${bStart},birth_date.lte.${BIRTH_YEAR}-12-31),and(birth_date.gte.${BIRTH_YEAR}-01-01,birth_date.lte.${bEnd})`;

  const [
    plan,
    me,
    bookingsToday,
    pendingConfirm,
    autoConfirmed,
    cashToday,
    doneMonth,
    pendingPayments,
    waPanel,
    birthdays,
    returns,
    counts,
    remindersTomorrow,
    incompletePets,
    vitrineOrders,
    nixAtendente,
  ] = await Promise.all([
    planPromise,
    professionalId
      ? supabase.from("professionals").select("name, commission_pct").eq("id", professionalId).maybeSingle()
      : none,
    supabase
      .from("bookings")
      .select(homeColumns)
      .eq("business_id", bid)
      .eq("booking_date", today)
      .neq("status", "cancelled")
      .order("start_time"),
    supabase
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("business_id", bid)
      .eq("status", "pending")
      .gte("booking_date", today),
    wholeTeam
      ? supabase
          .from("bookings")
          .select("id", { count: "exact", head: true })
          .eq("business_id", bid)
          .eq("source", "online")
          .eq("status", "confirmed")
          .not("auto_confirm_reason", "is", null)
          .gte("created_at", new Date(Date.now() - 86_400_000).toISOString())
      : none,
    ownerLike ? supabase.from("cash_entries").select("kind, amount").eq("business_id", bid).eq("entry_date", today) : none,
    // staff: concluídos no mês para "Meus ganhos" (o banco já limita aos dele)
    role === "staff"
      ? supabase
          .from("bookings")
          .select("price")
          .eq("business_id", bid)
          .eq("status", "completed")
          .gte("booking_date", monthStart)
          .lte("booking_date", today)
      : none,
    loadOpenPayments(bid, isPet && wholeTeam),
    ownerLike ? supabase.rpc("whatsapp_panel_status", { p_business: bid }) : none,
    wholeTeam
      ? supabase.from("customers").select("id, name, birth_date").eq("business_id", bid).or(birthdayRange).limit(50)
      : none,
    wholeTeam ? supabase.rpc("return_queue", { p_business: bid }) : none,
    ownerLike ? loadOnboardingCounts(bid) : none,
    // fila manual de amanhã ainda sem lembrete (o banco limita o profissional à própria agenda)
    supabase
      .from("bookings")
      .select("id, customer_id")
      .eq("business_id", bid)
      .eq("booking_date", addDaysISO(today, 1))
      .in("status", ["pending", "confirmed"])
      .is("reminder_sent_at", null)
      .limit(500),
    // 90: pets sem porte/pelagem (matriz, recepção e demo)
    isPet && role !== "staff"
      ? supabase.from("pets").select("id", { count: "exact", head: true }).eq("business_id", bid).eq("active", true).or("size.is.null,coat_type.is.null")
      : none,
    // Pedidos da vitrine (Nix atendente, etapa 4): online ainda sem resposta, o mais próximo primeiro
    wholeTeam
      ? supabase
          .from("bookings")
          .select(homeColumns, { count: "exact" })
          .eq("business_id", bid)
          .eq("source", "online")
          .eq("status", "pending")
          .gte("booking_date", today)
          .order("booking_date")
          .order("start_time")
          .limit(VITRINE_ORDERS_SHOWN)
      : none,
    // Nix atendente descansando (saldo do ciclo ou pagamento): só a matriz, com a venda ligada
    role === "owner" && nixAtendenteSales() ? getNixAtendente(bid) : none,
  ]);

  // Grátis: sem caixa (Básico em diante); retornos e WhatsApp automático só do Profissional
  // (as consultas rodaram juntas; aqui só escondemos)
  const paid = plan.tier === "completo";
  const pro = planAllows(plan.kind, "profissional");
  const basic = planAllows(plan.accessKind, "basico");
  const sum = (list: { amount: number | string }[]) => list.reduce((acc, c) => acc + Number(c.amount), 0);

  // --- Hoje
  const hhmm = new Intl.DateTimeFormat("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
  type Row = TodayBooking & { pet?: { name: string } | null };
  const toBookings = (rows: unknown) =>
    ((rows ?? []) as Row[]).map(({ pet, ...b }) => ({
      ...b,
      price: Number(b.price),
      ...(isPet ? { pet_name: pet?.name ?? null } : {}),
      // 83: “Em atendimento desde 14:05”
      started_time: b.status === "confirmed" && b.service_started_at ? hhmm.format(new Date(b.service_started_at)) : null,
    })) as TodayBooking[];
  const bookings = toBookings(bookingsToday.data);

  // --- Caixa de hoje
  const cash = paid ? (cashToday?.data ?? null) : null;
  const cashTile = cash
    ? {
        income: sum(cash.filter((c) => c.kind === "income")),
        expense: sum(cash.filter((c) => c.kind === "expense")),
      }
    : null;

  // --- WhatsApp: mesmo critério de Configurações para mostrar o cartão
  const wa = (waPanel && !waPanel.error ? waPanel.data : null) as
    | { status?: WhatsappTile["status"]; genix_enabled?: boolean; provider?: string | null; has_instance?: boolean; auto_enabled?: boolean }
    | null;
  const waEvolution =
    !!wa && (wa.provider === "evolution" || (defaultProviderName() === "evolution" && !(wa.provider === "zapi" && wa.has_instance)));
  const whatsapp: WhatsappTile | null =
    pro && wa && (waEvolution || wa.genix_enabled)
      ? { status: wa.status ?? "unknown" }
      : null;

  // --- Aniversários (próximos 7 dias, o mais perto primeiro)
  const birthdayList: BirthdayItem[] | null =
    birthdays && !birthdays.error
      ? ((birthdays.data ?? []) as { id: string; name: string; birth_date: string }[])
          .map((c) => ({ ...c, inDays: daysUntilBirthday(c.birth_date, today) }))
          .filter((c) => c.inDays <= 7)
          .sort((a, b) => a.inDays - b.inDays || a.name.localeCompare(b.name, "pt-BR"))
      : null;

  // --- Retornos: fila "Hora de voltar" sem contato ainda
  const returnRows =
    pro && returns && !returns.error ? ((returns.data ?? []) as { days_overdue: number; return_contacted_at: string | null }[]) : null;
  const returnsTile = returnRows
    ? (() => {
        const queue = returnRows.filter((r) => !r.return_contacted_at);
        return { due: queue.filter((r) => r.days_overdue >= 0).length, soon: queue.filter((r) => r.days_overdue < 0).length };
      })()
    : null;

  const onboarding = counts ? buildOnboarding(business, plan, counts) : null;

  // --- Meus ganhos (staff)
  const commission = Number((me?.data as { commission_pct?: number | null } | null)?.commission_pct ?? 0);
  const doneValue = sum(((doneMonth?.data ?? []) as { price: number }[]).map((b) => ({ amount: b.price })));
  const pending = paid ? pendingPayments : null;

  return {
    plan,
    today,
    meName: (me?.data as { name?: string } | null)?.name ?? null,
    bookings,
    pendingConfirm: pendingConfirm.count ?? 0,
    vitrineOrders: { list: toBookings(vitrineOrders?.data), total: vitrineOrders?.count ?? 0 },
    /** Nix atendente parada: “pagamento” = mensalidade vencida; “saldo” = volta com recarga ou renovação */
    nixAsleep:
      nixAtendente?.enabled && nixAtendente.state === "dormente"
        ? nixAtendente.status === "inadimplente"
          ? ("pagamento" as const)
          : ("saldo" as const)
        : null,
    autoConfirmed: autoConfirmed?.count ?? 0,
    payments: pending ? { count: pending.length, total: pending.reduce((a, p) => a + p.amount, 0) } : null,
    whatsapp,
    birthdays: birthdayList,
    returns: returnsTile,
    onboarding,
    // 99: banho e tosa = 1 lembrete por tutor; nos outros nichos, 1 por agendamento
    remindersTomorrow:
      basic && remindersTomorrow && !remindersTomorrow.error
        ? isPet
          ? new Set((remindersTomorrow.data ?? []).map((r) => r.customer_id ?? r.id)).size
          : (remindersTomorrow.data ?? []).length
        : null,
    incompletePets: incompletePets?.count ?? 0,
    cash: cashTile,
    earnings: role === "staff" ? { value: (doneValue * commission) / 100, commission, count: (doneMonth?.data ?? []).length } : null,
  };
}

export type HomeData = Awaited<ReturnType<typeof loadHome>>;
