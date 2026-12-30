"use server";

// 111: ajustar as datas da renovação e marcar sessões sem data pela ficha do cliente.
// Matriz e recepção (o banco confere); escrita só por package_hold_move ou pelo mesmo
// createManualBooking do Novo agendamento.
import { revalidatePath } from "next/cache";
import { createManualBooking } from "@/app/admin/(painel)/agenda/actions";
import { getAdminContext, getEditorContext } from "@/lib/admin";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** O que está sendo marcado: uma data da renovação (pela data fixa dela) ou uma sessão sem data */
export type AdjustKey =
  | { kind: "hold"; packageId: string; fromDate: string; fromTime: string }
  | { kind: "session"; packageId: string; itemId: string };

export type FreeSlot = { time: string; professionalIds: string[] };
export type NearSlot = FreeSlot & { day: string };
/** Linha da agenda do dia: atendimento marcado (dá para remarcar) ou horário reservado */
export type DayItem = {
  kind: "booking" | "hold";
  id: string;
  customerId: string | null;
  customer: string;
  pet: string | null;
  service: string;
  professionalId: string;
  professional: string;
  start: string;
  end: string;
};
type Fail = { ok: false; error: string };

const ERRORS: Record<string, string> = {
  SEM_PERMISSAO: "Só a matriz e a recepção podem ajustar essas datas.",
  NAO_ENCONTRADO: "Essa data mudou. Atualize a página e tente de novo.",
  DADOS_INVALIDOS: "Escolha a data e o horário.",
  PASSADO: "Escolha uma data e horário a partir de agora.",
  FECHADO: "O espaço não abre nesse dia. Para usar assim mesmo, digite o horário em “Outro horário”.",
  FORA_EXPEDIENTE: "Esse horário fica fora do expediente.",
  PROFISSIONAL_INDISPONIVEL: "Esse profissional não está disponível ou não faz esse serviço.",
  BLOQUEIO: "Esse horário está bloqueado na agenda.",
  RESERVADO: "Esse horário está reservado para a renovação de outro pacote.",
  OCUPADO: "Já existe atendimento nesse horário. Remarque o atendimento ou escolha outro horário.",
  PACOTE_VENCIDO: "O pacote renovado venceria antes dessa data.",
  INDISPONIVEL: "Esse horário não está disponível.",
};
const errorOf = (message: string) =>
  ERRORS[Object.keys(ERRORS).find((k) => message.includes(k)) ?? ""] ?? "Não foi possível salvar. Tente de novo.";

function validKey(k: AdjustKey) {
  if (!UUID_RE.test(k.packageId)) return false;
  return k.kind === "hold" ? DATE_RE.test(k.fromDate) && TIME_RE.test(k.fromTime) : UUID_RE.test(k.itemId);
}

/** Pacote + serviço da sessão sem data, sempre do próprio espaço */
async function sessionInfo(supabase: ReturnType<typeof createClient>, businessId: string, packageId: string, itemId: string) {
  const [{ data: pkg }, { data: item }] = await Promise.all([
    supabase.from("customer_packages").select("id, customer_id, pet_id").eq("id", packageId).eq("business_id", businessId).maybeSingle(),
    supabase.from("customer_package_items").select("service_id").eq("id", itemId)
      .eq("customer_package_id", packageId).eq("business_id", businessId).maybeSingle(),
  ]);
  if (!pkg || !item?.service_id) return null;
  return { customerId: pkg.customer_id as string, petId: (pkg.pet_id as string | null) ?? null, serviceId: item.service_id as string };
}

/** Horários livres mais próximos da data fixa (mesmo dia primeiro) */
export async function nearestSlots(key: AdjustKey): Promise<{ ok: true; slots: NearSlot[] } | Fail> {
  await getAdminContext();
  if (!validKey(key) || key.kind !== "hold") return { ok: true, slots: [] };
  const { data, error } = await createClient().rpc("package_hold_nearest", {
    p_package: key.packageId, p_from: key.fromDate, p_ftime: key.fromTime,
  });
  if (error) return { ok: false, error: errorOf(error.message) };
  return {
    ok: true,
    slots: ((data ?? []) as { day: string; slot_time: string; professional_ids: string[] }[])
      .map((s) => ({ day: s.day, time: s.slot_time, professionalIds: s.professional_ids })),
  };
}

/** Um dia: horários livres com o tempo certo + o que já está na agenda */
export async function adjustDay(key: AdjustKey, day: string): Promise<{ ok: true; slots: FreeSlot[]; items: DayItem[] } | Fail> {
  const { business } = await getAdminContext();
  if (!validKey(key) || !DATE_RE.test(day)) return { ok: false, error: ERRORS.DADOS_INVALIDOS };
  const supabase = createClient();

  const loadSlots = async () => {
    if (key.kind === "hold") {
      return supabase.rpc("package_hold_slots", { p_package: key.packageId, p_from: key.fromDate, p_ftime: key.fromTime, p_day: day });
    }
    const info = await sessionInfo(supabase, business.id, key.packageId, key.itemId);
    if (!info) return { data: null, error: { message: "NAO_ENCONTRADO" } };
    return supabase.rpc("manual_booking_slots", {
      p_business: business.id, p_service: info.serviceId, p_date: day, p_time: null,
      ...(info.petId ? { p_pet: info.petId } : {}),
    });
  };
  const [slots, { data: bookings, error: bErr }, { data: holds, error: hErr }] = await Promise.all([
    loadSlots(),
    supabase.from("bookings")
      .select("id, customer_id, customer_name, service_name, professional_id, professional_name, start_time, end_time, pet:pets(name)")
      .eq("business_id", business.id).eq("booking_date", day).in("status", ["pending", "confirmed"]).order("start_time"),
    supabase.from("package_holds")
      .select("id, customer_package_id, from_date, from_time, customer_id, customer_name, pet_name, service_name, professional_id, professional_name, start_time, end_time")
      .eq("business_id", business.id).eq("hold_date", day).is("issue", null).order("start_time"),
  ]);
  if (slots.error) return { ok: false, error: errorOf(slots.error.message) };
  if (bErr || hErr) return { ok: false, error: "Não foi possível carregar a agenda desse dia." };

  const hm = (t: string) => t.slice(0, 5);
  const items: DayItem[] = [
    ...((bookings ?? []) as unknown as {
      id: string; customer_id: string | null; customer_name: string; service_name: string; professional_id: string; professional_name: string;
      start_time: string; end_time: string; pet: { name: string } | { name: string }[] | null;
    }[]).map((b) => ({
      kind: "booking" as const, id: b.id, customerId: b.customer_id, customer: b.customer_name,
      pet: (Array.isArray(b.pet) ? b.pet[0]?.name : b.pet?.name) ?? null, service: b.service_name,
      professionalId: b.professional_id, professional: b.professional_name, start: hm(b.start_time), end: hm(b.end_time),
    })),
    ...((holds ?? []) as {
      id: string; customer_package_id: string; from_date: string; from_time: string; customer_id: string; customer_name: string;
      pet_name: string | null; service_name: string; professional_id: string; professional_name: string; start_time: string; end_time: string;
    }[])
      // a própria data que está sendo ajustada não entra
      .filter((h) => !(key.kind === "hold" && h.customer_package_id === key.packageId && h.from_date === key.fromDate && hm(h.from_time) === key.fromTime))
      .map((h) => ({
        kind: "hold" as const, id: h.id, customerId: h.customer_id, customer: h.customer_name, pet: h.pet_name, service: h.service_name,
        professionalId: h.professional_id, professional: h.professional_name, start: hm(h.start_time), end: hm(h.end_time),
      })),
  ].sort((a, b) => a.start.localeCompare(b.start));

  return {
    ok: true,
    slots: ((slots.data ?? []) as { slot_time: string; professional_ids: string[] }[]).map((s) => ({ time: s.slot_time, professionalIds: s.professional_ids })),
    items,
  };
}

/** Grava: troca a data reservada (só ela ou o horário fixo da renovação) ou marca a sessão sem data */
export async function saveAdjust(input: {
  key: AdjustKey;
  professionalId: string;
  date: string;
  time: string;
  /** só nas datas da renovação */
  all?: boolean;
  /** horário digitado: pode ser fora do expediente */
  fit?: boolean;
}): Promise<{ ok: true; pending: number } | Fail> {
  const { business } = await getEditorContext();
  const { key } = input;
  if (!validKey(key) || !UUID_RE.test(input.professionalId) || !DATE_RE.test(input.date) || !TIME_RE.test(input.time)) {
    return { ok: false, error: ERRORS.DADOS_INVALIDOS };
  }
  const supabase = createClient();

  if (key.kind === "session") {
    const info = await sessionInfo(supabase, business.id, key.packageId, key.itemId);
    if (!info) return { ok: false, error: ERRORS.NAO_ENCONTRADO };
    const { data: c } = await supabase
      .from("customers").select("name, phone, phone_country").eq("id", info.customerId).eq("business_id", business.id).maybeSingle();
    if (!c) return { ok: false, error: ERRORS.NAO_ENCONTRADO };
    const r = await createManualBooking({
      serviceId: info.serviceId, professionalId: input.professionalId, date: input.date, time: input.time,
      customerName: c.name, customerPhone: c.phone, customerPhoneCountry: c.phone_country ?? undefined,
      packageId: key.packageId, petId: info.petId,
    });
    if (!r) return { ok: false, error: "Não foi possível salvar." };
    if (!r.ok) return { ok: false, error: r.error };
    revalidatePath("/admin/clientes", "layout");
    return { ok: true, pending: 0 };
  }

  const { data, error } = await supabase.rpc("package_hold_move", {
    p_package: key.packageId, p_from: key.fromDate, p_ftime: key.fromTime,
    p_professional: input.professionalId, p_date: input.date, p_time: input.time,
    p_all: !!input.all, p_fit: !input.all && !!input.fit,
  });
  if (error) return { ok: false, error: errorOf(error.message) };
  revalidatePath("/admin/clientes", "layout");
  revalidatePath("/admin/agenda");
  revalidatePath("/admin");
  return { ok: true, pending: Number((data as { pending?: number } | null)?.pending ?? 0) };
}
