// Nix, Fase 3a: ações com confirmação. SÓ SERVIDOR.
// Segurança (plano §5.3 e plano-nix-fase3-acoes.md):
//   • o modelo só PROPÕE: aqui os dados são validados com a sessão de quem pede (RLS) e viram uma ação
//     pendente no banco (nix_action_propose: só a matriz, Equipe/teste, até 3 pendentes, 5 min);
//   • o código secreto (nonce) vai só para a tela; o banco guarda o hash. O modelo nunca o vê;
//   • a execução (/api/nix/acao) exige o toque da mesma pessoa e chama a MESMA server action da tela
//     (createManualBooking, rescheduleBooking, updateBookingStatus, createCustomer): RLS, gatilhos e
//     travas de plano valem igual. Nenhum caminho novo de escrita;
//   • ao modelo voltam só dados mínimos (nome abreviado, final do telefone).
import { createHash, randomBytes } from "crypto";
import { createCustomer } from "@/app/admin/(painel)/clientes/actions";
import { createManualBooking, rescheduleBooking, updateBookingStatus } from "@/app/admin/(painel)/agenda/actions";
import { birthISO } from "@/lib/birthday";
import { todayInZone } from "@/lib/dates";
import { brl } from "@/lib/format";
import { parseCustomerPhone } from "@/lib/phone-intl";
import { petIncomplete } from "@/lib/pets";
import { createClient } from "@/lib/supabase/server";
import { activeProfessionals, nowHm, resolveProfessional, type Db, type NixCtx, type ToolOutcome } from "./executor";
import { cleanText, daysDiff, isIsoDate, matchByName, phoneTail, shortName } from "./minimize";
import { isActionToolName, type ActionToolName } from "./tools";

/** Cartão mostrado na conversa (o nonce só vai para a tela) */
export type ActionCard = {
  id: string;
  nonce: string;
  tipo: ActionToolName;
  resumo: string;
  risco: 1 | 2 | 3;
  expira: string;
};

type Input = Record<string, unknown>;
type Payload = Record<string, string | null>;
/** Pronto para virar cartão, ou uma resposta ao modelo (ambiguidade, horário ocupado, erro) */
type Prepared = { payload: Payload; summary: string; risk: 1 | 2 | 3 } | { reply: ToolOutcome };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_FREE = 12;

const ok = (data: unknown): ToolOutcome => ({ content: JSON.stringify(data), isError: false });
const err = (message: string): ToolOutcome => ({ content: JSON.stringify({ erro: message }), isError: true });
const reply = (o: ToolOutcome): Prepared => ({ reply: o });
const hm = (t: string | null | undefined) => (t ? String(t).slice(0, 5) : "");

/** “sáb 14/12” (data ISO, sem fuso: é a data do espaço) */
export function dayLabel(iso: string) {
  const d = new Date(`${iso}T12:00:00Z`);
  const wd = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" }).format(d).replace(".", "");
  return `${wd} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

const hashNonce = (nonce: string) => createHash("sha256").update(nonce).digest("hex");

/** Data e horário pedidos: válidos, de hoje em diante (hoje: depois de agora), até 1 ano */
function checkWhen(ctx: NixCtx, date: unknown, time: unknown): string | null {
  if (!isIsoDate(date)) return "Data inválida. Use AAAA-MM-DD.";
  if (typeof time !== "string" || !HM.test(time)) return "Horário inválido. Use HH:MM.";
  const today = todayInZone(ctx.timeZone);
  if (date < today || (date === today && time <= nowHm(ctx.timeZone))) return "Esse horário já passou.";
  if (daysDiff(today, date) > 366) return "Só dá para agendar até 1 ano à frente.";
  return null;
}

type BookingInfo = {
  id: string;
  status: string;
  booking_date: string;
  start_time: string;
  customer_name: string | null;
  service_name: string | null;
  professional_id: string | null;
  professional_name: string | null;
};

async function bookingOf(db: Db, ctx: NixCtx, raw: unknown): Promise<BookingInfo | string> {
  if (typeof raw !== "string" || !UUID.test(raw)) return "Agendamento inválido. Use o id que veio da consulta da agenda.";
  const { data } = await db
    .from("bookings")
    .select("id, status, booking_date, start_time, customer_name, service_name, professional_id, professional_name")
    .eq("id", raw)
    .eq("business_id", ctx.businessId)
    .maybeSingle();
  return (data as BookingInfo | null) ?? "Agendamento não encontrado neste espaço.";
}

// ---------------------------------------------------------------------
// Preparar cada ação (validação completa ANTES do cartão)
// ---------------------------------------------------------------------
async function prepAgendar(ctx: NixCtx, i: Input): Promise<Prepared> {
  const when = checkWhen(ctx, i.data, i.horario);
  if (when) return reply(err(when));
  const date = i.data as string;
  const time = i.horario as string;
  const db = createClient();

  // serviço (único, ativo)
  const serviceName = cleanText(i.servico);
  if (!serviceName) return reply(err("Diga qual serviço."));
  const { data: services } = await db
    .from("services")
    .select("id, name, price, duration_min")
    .eq("business_id", ctx.businessId)
    .eq("active", true)
    .order("sort_order");
  const list = (services ?? []) as { id: string; name: string; price: number; duration_min: number }[];
  const found = matchByName(list, serviceName);
  if (found.length === 0) return reply(ok({ servico_nao_encontrado: true, servicos: list.map((s) => s.name).slice(0, 40) }));
  if (found.length > 1) return reply(ok({ servico_ambiguo: found.map((s) => s.name).slice(0, 15) }));
  const service = found[0];

  // cliente: existente (id) ou novo (nome + WhatsApp)
  let customer: { id: string | null; name: string; phone: string; country: string; isNew: boolean };
  if (typeof i.cliente_id === "string" && i.cliente_id) {
    if (!UUID.test(i.cliente_id)) return reply(err("Cliente inválido. Use o id da buscar_cliente."));
    const { data: c } = await db
      .from("customers")
      .select("id, name, phone, phone_country")
      .eq("id", i.cliente_id)
      .eq("business_id", ctx.businessId)
      .maybeSingle();
    if (!c) return reply(err("Cliente não encontrado neste espaço."));
    customer = { id: c.id, name: c.name, phone: c.phone, country: c.phone_country ?? "55", isNew: false };
  } else {
    if (ctx.isPet) {
      return reply(err("No banho e tosa, o tutor e o pet precisam estar cadastrados. Busque o tutor com a buscar_cliente ou indique a tela /admin/clientes."));
    }
    const name = cleanText(i.nome, 80);
    const phone = parseCustomerPhone(typeof i.whatsapp === "string" ? i.whatsapp : "");
    if (!name || name.length < 2) return reply(err("Para cliente novo, preciso do nome. Se já for cliente, use a buscar_cliente."));
    if (!phone) return reply(err("WhatsApp inválido. Peça o número com DDD."));
    const { data: existing } = await db
      .from("customers")
      .select("id, name")
      .eq("business_id", ctx.businessId)
      .eq("phone_country", phone.country)
      .eq("phone", phone.phone)
      .maybeSingle();
    customer = existing
      ? { id: existing.id, name: existing.name, phone: phone.phone, country: phone.country, isNew: false }
      : { id: null, name, phone: phone.phone, country: phone.country, isNew: true };
  }

  // banho e tosa: pet do tutor, com porte e pelagem
  let pet: { id: string; name: string } | null = null;
  if (ctx.isPet) {
    const { data: pets } = await db
      .from("pets")
      .select("id, name, size, coat_type")
      .eq("business_id", ctx.businessId)
      .eq("customer_id", customer.id!)
      .order("created_at");
    const all = (pets ?? []) as { id: string; name: string; size: string | null; coat_type: string | null }[];
    if (!all.length) return reply(err("Esse tutor não tem pet cadastrado. Cadastre pela ficha do cliente."));
    const petName = cleanText(i.pet);
    const matches = petName ? matchByName(all, petName) : all.length === 1 ? all : [];
    if (matches.length !== 1) return reply(ok({ escolha_o_pet: all.map((p) => p.name) }));
    if (petIncomplete(matches[0])) {
      return reply(err(`Complete o porte e a pelagem de ${matches[0].name} antes de agendar (ficha do cliente ou /admin/clientes/pets-incompletos).`));
    }
    pet = { id: matches[0].id, name: matches[0].name };
  }

  // profissional e horário: os mesmos horários do Novo agendamento (sem encaixe)
  const pro = await resolveProfessional(db, ctx.businessId, i.profissional);
  if ("options" in pro) return reply(ok({ profissional_ambiguo: pro.options }));
  if ("notFound" in pro) return reply(ok({ profissional_nao_encontrado: true, profissionais: pro.notFound }));
  const { data: slotsRaw, error } = await db.rpc("manual_booking_slots", {
    p_business: ctx.businessId,
    p_service: service.id,
    p_date: date,
    p_time: null,
    ...(pet ? { p_pet: pet.id } : {}),
  });
  if (error) return reply(err("Não foi possível conferir os horários agora."));
  const slots = ((slotsRaw ?? []) as { slot_time: string; professional_ids: string[] }[]).filter(
    (s) => !pro.id || s.professional_ids.includes(pro.id)
  );
  const slot = slots.find((s) => hm(s.slot_time) === time);
  if (!slot) {
    return reply(ok({ horario_indisponivel: true, horarios_livres: slots.map((s) => hm(s.slot_time)).slice(0, MAX_FREE) }));
  }
  const names = new Map((await activeProfessionals(db, ctx.businessId)).map((p) => [p.id, p.name]));
  let proId = pro.id;
  if (!proId) {
    if (slot.professional_ids.length !== 1) {
      return reply(ok({ escolha_o_profissional: slot.professional_ids.map((id) => names.get(id) ?? "?") }));
    }
    proId = slot.professional_ids[0];
  }
  const proName = names.get(proId) ?? "?";

  const who = customer.isNew ? `${customer.name} (cliente novo)` : shortName(customer.name);
  const summary = [
    `Agendar ${who}${pet ? ` (${pet.name})` : ""}`,
    service.name,
    `${dayLabel(date)} às ${time}`,
    `com ${proName}`,
    // no banho e tosa o valor sai pelo porte (o banco refaz)
    ...(pet ? [] : [brl(service.price)]),
  ].join(" · ");
  return {
    risk: 1,
    summary,
    payload: {
      serviceId: service.id,
      professionalId: proId,
      date,
      time,
      customerId: customer.id,
      // nome e telefone só para cliente novo (o existente é lido de novo na hora de executar)
      name: customer.isNew ? customer.name : null,
      phone: customer.isNew ? customer.phone : null,
      country: customer.isNew ? customer.country : null,
      petId: pet?.id ?? null,
    },
  };
}

async function prepRemarcar(ctx: NixCtx, i: Input): Promise<Prepared> {
  const db = createClient();
  const b = await bookingOf(db, ctx, i.agendamento_id);
  if (typeof b === "string") return reply(err(b));
  if (b.status !== "pending" && b.status !== "confirmed") return reply(err("Só dá para remarcar agendamento a confirmar ou confirmado."));
  const when = checkWhen(ctx, i.data, i.horario);
  if (when) return reply(err(when));
  const date = i.data as string;
  const time = i.horario as string;

  const pro = await resolveProfessional(db, ctx.businessId, i.profissional);
  if ("options" in pro) return reply(ok({ profissional_ambiguo: pro.options }));
  if ("notFound" in pro) return reply(ok({ profissional_nao_encontrado: true, profissionais: pro.notFound }));
  const proId = pro.id ?? b.professional_id;
  if (!proId) return reply(err("Diga com qual profissional."));
  if (date === b.booking_date && time === hm(b.start_time) && proId === b.professional_id) {
    return reply(err("O agendamento já está nesse dia e horário."));
  }
  // mesmos horários do Remarcar da tela (ignora o próprio agendamento)
  const { data, error } = await db.rpc("reschedule_slots", { p_booking: b.id, p_professional: proId, p_date: date });
  if (error) return reply(err("Não foi possível conferir os horários agora."));
  const free = ((data ?? []) as { slot_time: string }[]).map((s) => hm(s.slot_time));
  if (!free.includes(time)) return reply(ok({ horario_indisponivel: true, horarios_livres: free.slice(0, MAX_FREE) }));
  const proName = pro.name ?? b.professional_name ?? "?";

  return {
    risk: 2,
    summary: `Remarcar ${shortName(b.customer_name)} · ${b.service_name ?? "atendimento"}: de ${dayLabel(b.booking_date)} ${hm(b.start_time)} para ${dayLabel(date)} às ${time} · com ${proName}`,
    payload: { bookingId: b.id, professionalId: proId, date, time },
  };
}

async function prepConfirmar(ctx: NixCtx, i: Input): Promise<Prepared> {
  const db = createClient();
  const b = await bookingOf(db, ctx, i.agendamento_id);
  if (typeof b === "string") return reply(err(b));
  if (b.status === "confirmed") return reply(err("Esse agendamento já está confirmado."));
  if (b.status !== "pending") return reply(err("Só dá para confirmar agendamento que está a confirmar."));
  return {
    risk: 1,
    summary: `Confirmar ${shortName(b.customer_name)} · ${b.service_name ?? "atendimento"} · ${dayLabel(b.booking_date)} às ${hm(b.start_time)}${b.professional_name ? ` · com ${b.professional_name}` : ""}`,
    payload: { bookingId: b.id },
  };
}

async function prepCadastro(ctx: NixCtx, i: Input): Promise<Prepared> {
  const name = cleanText(i.nome, 80);
  if (!name || name.length < 2) return reply(err("Diga o nome do cliente."));
  const phone = parseCustomerPhone(typeof i.whatsapp === "string" ? i.whatsapp : "");
  if (!phone) return reply(err("WhatsApp inválido. Peça o número com DDD."));
  let birth: string | null = null;
  if (typeof i.aniversario === "string" && i.aniversario.trim()) {
    const m = /^(\d{1,2})\/(\d{1,2})$/.exec(i.aniversario.trim());
    birth = m ? birthISO(Number(m[1]), Number(m[2])) || null : null;
    if (!birth) return reply(err("Aniversário inválido. Use DD/MM."));
  }
  const db = createClient();
  const { data: existing } = await db
    .from("customers")
    .select("id, name")
    .eq("business_id", ctx.businessId)
    .eq("phone_country", phone.country)
    .eq("phone", phone.phone)
    .maybeSingle();
  if (existing) return reply(ok({ ja_cadastrado: true, cliente_id: existing.id, nome: shortName(existing.name) }));
  return {
    risk: 1,
    summary: [`Cadastrar ${name}`, `WhatsApp final ${phoneTail(phone.phone) ?? ""}`, ...(birth ? [`aniversário ${birth.slice(8, 10)}/${birth.slice(5, 7)}`] : [])].join(" · "),
    payload: { name, phone: phone.phone, country: phone.country, birth },
  };
}

const PREP: Record<ActionToolName, (ctx: NixCtx, i: Input) => Promise<Prepared>> = {
  propor_agendamento: prepAgendar,
  propor_remarcacao: prepRemarcar,
  propor_confirmacao: prepConfirmar,
  propor_cadastro_cliente: prepCadastro,
};

const PROPOSE_ERRORS: Record<string, string> = {
  LIMITE_PENDENTES: "Já há 3 cartões esperando confirmação. Peça para a pessoa confirmar ou cancelar antes de propor outro.",
  SEM_PERMISSAO: "Só a matriz pode fazer ações pela Nix.",
  PLANO_EQUIPE: "As ações da Nix são do plano Equipe.",
};

/**
 * Propõe uma ação pedida pelo modelo: valida, grava a pendente e devolve o cartão (para a tela) e o
 * texto para o modelo. Nunca lança.
 */
export async function proposeAction(ctx: NixCtx, name: string, input: unknown): Promise<{ outcome: ToolOutcome; card?: ActionCard }> {
  if (!isActionToolName(name)) return { outcome: err("Ferramenta desconhecida.") };
  // trava 2: só a matriz, só com a Fase 3 ligada para o espaço (a rota já filtrou; confere de novo)
  if (!ctx.actions || ctx.role !== "owner") return { outcome: err("Ações pela Nix não estão liberadas aqui. Explique o caminho da tela.") };
  if (!input || typeof input !== "object" || Array.isArray(input)) return { outcome: err("Entrada inválida.") };
  try {
    const prep = await PREP[name](ctx, input as Input);
    if ("reply" in prep) return { outcome: prep.reply };

    const nonce = randomBytes(24).toString("base64url");
    const { data, error } = await createClient().rpc("nix_action_propose", {
      p_business: ctx.businessId,
      p_tool: name,
      p_payload: prep.payload,
      p_summary: prep.summary,
      p_risk: prep.risk,
      p_nonce_hash: hashNonce(nonce),
    });
    if (error) {
      const key = Object.keys(PROPOSE_ERRORS).find((k) => error.message.includes(k));
      if (!key) console.error("[nix] propor", name, error.code, error.message);
      return { outcome: err(key ? PROPOSE_ERRORS[key] : "Não foi possível preparar a ação agora.") };
    }
    const r = data as { id: string; expires_at: string };
    return {
      card: { id: r.id, nonce, tipo: name, resumo: prep.summary, risco: prep.risk, expira: r.expires_at },
      outcome: ok({
        cartao_exibido: true,
        resumo: prep.summary,
        aviso: "NADA foi feito ainda. A pessoa precisa tocar em Confirmar no cartão (vale 5 minutos). Não diga que foi feito.",
      }),
    };
  } catch (e) {
    console.error("[nix] propor", name, e instanceof Error ? e.message : e);
    return { outcome: err("Não foi possível preparar a ação agora.") };
  }
}

// ---------------------------------------------------------------------
// Executar (só depois do toque em Confirmar; chamado por /api/nix/acao)
// ---------------------------------------------------------------------
export type ActionResult = { ok: true; message: string; link?: string } | { ok: false; error: string };

const str = (p: Payload, k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");

export async function executeAction(businessId: string, tool: string, payload: Payload): Promise<ActionResult> {
  if (!isActionToolName(tool)) return { ok: false, error: "Ação desconhecida." };
  const db = createClient();

  if (tool === "propor_agendamento") {
    let name = str(payload, "name");
    let phone = str(payload, "phone");
    let country = str(payload, "country") || "55";
    const customerId = str(payload, "customerId");
    if (customerId) {
      const { data: c } = await db
        .from("customers")
        .select("name, phone, phone_country")
        .eq("id", customerId)
        .eq("business_id", businessId)
        .maybeSingle();
      if (!c) return { ok: false, error: "Cliente não encontrado." };
      name = c.name;
      phone = c.phone;
      country = c.phone_country ?? "55";
    }
    const date = str(payload, "date");
    const r = await createManualBooking({
      serviceId: str(payload, "serviceId"),
      professionalId: str(payload, "professionalId"),
      date,
      time: str(payload, "time"),
      customerName: name,
      customerPhone: phone,
      customerPhoneCountry: country,
      ...(str(payload, "petId") ? { petId: str(payload, "petId"), transport: "nenhum" as const } : {}),
    });
    if (!r) return { ok: false, error: "Não foi possível agendar." };
    return r.ok ? { ok: true, message: "Agendado.", link: `/admin/agenda?data=${date}` } : { ok: false, error: r.error };
  }

  if (tool === "propor_remarcacao") {
    const r = await rescheduleBooking({
      bookingId: str(payload, "bookingId"),
      professionalId: str(payload, "professionalId"),
      date: str(payload, "date"),
      time: str(payload, "time"),
      fit: false,
    });
    if (!r) return { ok: false, error: "Não foi possível remarcar." };
    return r.ok
      ? { ok: true, message: `Remarcado para ${dayLabel(r.date)} às ${hm(r.time)}.`, link: `/admin/agenda?data=${r.date}` }
      : { ok: false, error: r.error };
  }

  if (tool === "propor_confirmacao") {
    const id = str(payload, "bookingId");
    // pode ter mudado desde o cartão (cancelado, por exemplo): só confirma o que ainda está a confirmar
    const { data: b } = await db.from("bookings").select("status, booking_date").eq("id", id).eq("business_id", businessId).maybeSingle();
    if (!b) return { ok: false, error: "Agendamento não encontrado." };
    if (b.status !== "pending") return { ok: false, error: "Esse agendamento não está mais a confirmar." };
    const r = await updateBookingStatus(id, "confirmed");
    if (!r) return { ok: false, error: "Não foi possível confirmar." };
    return r.ok ? { ok: true, message: "Confirmado.", link: `/admin/agenda?data=${b.booking_date}` } : { ok: false, error: r.error };
  }

  // propor_cadastro_cliente
  const r = await createCustomer({
    name: str(payload, "name"),
    phone: str(payload, "phone"),
    phoneCountry: str(payload, "country") || "55",
    email: "",
    notes: "",
    birthDate: str(payload, "birth"),
  });
  if (!r) return { ok: false, error: "Não foi possível cadastrar." };
  return r.ok ? { ok: true, message: "Cliente cadastrado.", link: r.id ? `/admin/clientes/${r.id}` : "/admin/clientes" } : { ok: false, error: r.error };
}

export { hashNonce };
