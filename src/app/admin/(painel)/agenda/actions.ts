"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getAdminContext, getEditorContext } from "@/lib/admin";
import { customerSearchFilter } from "@/lib/customer-search";
import { cleanCountry, phoneError } from "@/lib/phone";
import { parseCustomerPhone } from "@/lib/phone-intl";
import { LOCKED_FEATURES, PLAN_ERRORS, minPlanLabel } from "@/lib/plan-features";
import { PET_NICHE_ID, petSizeCoatProblem } from "@/lib/pets";
import {
  COAT_KEYS,
  PET_SIZES,
  petCoatKey,
  petComboPrice,
  petServiceDuration,
  petServicePrice,
  type CoatKey,
  type PetPriceCell,
  type PetSize,
  type VariantData,
} from "@/lib/pet-price";
import { activeDrivers, pickDriver, type ActiveDriver } from "@/lib/drivers";
import { overlapToConfirm } from "@/lib/overlap";
import type { AgendaBooking } from "@/components/admin/agenda/booking-actions";
import { customerIdsByPetName, petNamesByCustomer } from "@/lib/pet-search";
import { ADDRESS_SELECT, EMPTY_ADDRESS, addressColumns, addressFromRow, addressProblem, loadDistricts, type AddressRow, type AddressValue, type District } from "@/lib/address";

// 67: encaixe e recorrência saíram do Básico (o banco devolve PLANO_PROFISSIONAL_ENCAIXE / _RECORRENCIA;
// PLANO_BASICO / PLANO_GRATIS ficam para o intervalo entre o deploy e a migration)
const FIT_PLAN_ERROR = `Encaixe é um recurso dos ${minPlanLabel(LOCKED_FEATURES.encaixe.minPlan)}. No Grátis e no Básico, escolha um horário da lista.`;
const SERIES_PLAN_ERROR = `Agendamentos recorrentes são um recurso dos ${minPlanLabel(LOCKED_FEATURES.recorrencia.minPlan)}.`;

type Result = { ok: true } | { ok: false; error: string };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Method = "pix" | "dinheiro" | "credito" | "debito";

const OVERLAP = "23P01"; // exclusion_violation (trava no_overlap)

// erros do trigger trg_validate_package (19_pacotes.sql)
const PACKAGE_ERRORS: Record<string, string> = {
  PLANO_CONSULTA: PLAN_ERRORS.PLANO_CONSULTA,   // 59: Grátis vencido = só consulta
  PACOTE_SEM_SALDO: "Esse pacote não tem mais sessões disponíveis.",
  PACOTE_VENCIDO: "Esse pacote vence antes da data escolhida.",
  PACOTE_INVALIDO: "Esse pacote não pode ser usado aqui (cancelado, de outro cliente ou de outro serviço).",
  // combos (32_combos), no gatilho do item 0
  PROFISSIONAL_NAO_FAZ: "Esse profissional não faz todos os serviços deste combo.",
  PLANO_PROFISSIONAL_ENCAIXE: FIT_PLAN_ERROR,   // 67 (antes de PLANO_PROFISSIONAL: busca por trecho)
  PLANO_PROFISSIONAL: "Combos são um recurso dos planos Profissional e Equipe.",
  PLANO_GRATIS: "Combos são um recurso dos planos Profissional e Equipe.",
  COMBO_INCOMPLETO: "Esse combo está incompleto. Edite o combo em Serviços.",
  // 52 (até a migration 67 rodar): encaixe fora da lista e encaixe sobreposto
  PLANO_BASICO: FIT_PLAN_ERROR,
};
const packageError = (message?: string) =>
  PACKAGE_ERRORS[Object.keys(PACKAGE_ERRORS).find((k) => message?.includes(k)) ?? ""];

// ---------------------------------------------------------------------
// PARTE 0 — 64_atendimento_por_pet: no nicho "Banho e tosa" cada agendamento é de 1 pet.
// O tutor continua sendo o cliente (o gatilho liga pelo WhatsApp); o pet entra
// depois de criado o agendamento. O banco confere pet ↔ tutor ↔ pacote.
// ---------------------------------------------------------------------
/** petId = pet já cadastrado do tutor; newPetName = cadastra o pet junto (tutor novo ou pet novo).
 *  transport (4a): leva e traz; a taxa fica registrada e soma na comanda do Concluir (no pacote com leva e traz fixo, no total do pacote, 108). */
export type PetChoice = {
  petId?: string | null;
  newPetName?: string;
  /** 90: pet novo já nasce com porte e pelagem (obrigatórios) */
  newPetSize?: string;
  newPetCoatType?: string;
  transport?: Transport;
  /** "15,00" */
  transportFee?: string;
  /** 85: endereço do tutor em partes (o banco monta o texto do motorista) */
  transportAddress?: AddressValue;
  /** só quando há mais de um motorista ativo; sem ele, o sistema escolhe */
  transportDriverId?: string | null;
  /** 89: porte e pelagem escolhidos para o atendimento (null = segue a ficha do pet) */
  petSize?: PetSize | null;
  petCoat?: CoatKey | null;
};
export type Transport = "nenhum" | "busca" | "entrega" | "busca_entrega";
const TRANSPORTS: Transport[] = ["nenhum", "busca", "entrega", "busca_entrega"];
const feeNumber = (raw?: string) => {
  const n = Number((raw ?? "").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN;
};

type Supa = ReturnType<typeof createClient>;
type Biz = { id: string; subcategory: string | null };

const isPetBusiness = (b: Biz) => b.subcategory === PET_NICHE_ID;

/** Antes de criar: no nicho pet, exige o pet e confere se o pacote é dele */
async function checkPetChoice(supabase: Supa, business: Biz, pet: PetChoice, packageId?: string | null, role?: string) {
  if (!isPetBusiness(business)) return null;
  const transport = pet.transport ?? "nenhum";
  if (!TRANSPORTS.includes(transport)) return "Escolha o leva e traz.";
  if (transport !== "nenhum") {
    if (role !== "owner" && role !== "reception") return "Só a matriz e a recepção marcam leva e traz.";
    const problem = addressProblem(pet.transportAddress ?? EMPTY_ADDRESS, true);
    if (problem) return problem;
    const fee = feeNumber(pet.transportFee || "0");
    if (Number.isNaN(fee) || fee > 9999) return "Taxa do leva e traz inválida.";
  }
  const newName = pet.newPetName?.trim() ?? "";
  if (!pet.petId && !newName) return "Escolha o pet que vai ser atendido.";
  if (!pet.petId && newName.length > 60) return "Nome do pet: no máximo 60 caracteres.";
  // 90: porte e pelagem obrigatórios (pet novo junto; pet antigo completa antes pelo bloco da tela)
  if (!pet.petId) {
    const problem = petSizeCoatProblem(pet.newPetSize, pet.newPetCoatType);
    if (problem) return problem;
  } else {
    const { data: row } = await supabase
      .from("pets").select("name, size, coat_type").eq("id", pet.petId).eq("business_id", business.id).maybeSingle();
    if (!row) return "Pet não encontrado.";
    if (petSizeCoatProblem(row.size, row.coat_type)) return `Complete o porte e a pelagem de ${row.name} antes de agendar.`;
  }
  if (packageId) {
    const { data: p } = await supabase
      .from("customer_packages").select("pet_id").eq("id", packageId).eq("business_id", business.id).maybeSingle();
    if (p?.pet_id && p.pet_id !== (pet.petId ?? null)) return "Esse pacote é de outro pet.";
  }
  return null;
}

/** Depois de criar: liga o pet (cadastra se for novo) aos agendamentos */
async function attachPet(supabase: Supa, business: Biz, bookingIds: string[], pet: PetChoice) {
  if (!isPetBusiness(business) || bookingIds.length === 0) return null;
  let petId = pet.petId ?? null;
  if (!petId) {
    const { data: b } = await supabase
      .from("bookings").select("customer_id").eq("id", bookingIds[0]).eq("business_id", business.id).maybeSingle();
    if (!b?.customer_id) return "Agendamento criado, mas não achei o tutor para cadastrar o pet. Edite pela ficha do cliente.";
    const { data: created, error } = await supabase
      .from("pets")
      .insert({
        business_id: business.id,
        customer_id: b.customer_id,
        name: pet.newPetName!.trim(),
        size: pet.newPetSize || null,
        coat_type: pet.newPetCoatType || null,
      })
      .select("id").single();
    if (error || !created) {
      return `Agendamento criado, mas não foi possível cadastrar o pet${error?.message.includes("PET_PORTE_OBRIGATORIO") ? " (faltou porte ou pelagem)" : ""}.`;
    }
    petId = created.id as string;
  }
  // 89: opção escolhida (porte e pelagem) vai junto; o banco refaz valor e tempo
  const size = pet.petSize && PET_SIZES.includes(pet.petSize) ? pet.petSize : null;
  const coat = size && pet.petCoat && COAT_KEYS.includes(pet.petCoat) ? pet.petCoat : null;
  const { error } = await supabase
    .from("bookings")
    .update({ pet_id: petId, ...(size ? { pet_size: size, pet_coat: coat } : {}) })
    .in("id", bookingIds)
    .eq("business_id", business.id);
  if (error) return `Agendamento criado, mas não foi possível ligar o pet (${petError(error.message) ?? "tente pela agenda"}).`;
  return attachTransport(supabase, business, bookingIds, pet);
}

/** 4a: leva e traz — grava no agendamento, atualiza o endereço do tutor e cria as paradas (sem motorista) */
async function attachTransport(supabase: Supa, business: Biz, bookingIds: string[], pet: PetChoice) {
  const transport = pet.transport ?? "nenhum";
  if (transport === "nenhum" || bookingIds.length === 0) return null;
  const fail = "Agendamento criado, mas o leva e traz não foi salvo. Marque de novo pela tela Leva e traz.";

  const { data: first } = await supabase
    .from("bookings").select("customer_id").eq("id", bookingIds[0]).eq("business_id", business.id).maybeSingle();
  if (first?.customer_id) {
    await supabase.from("customers").update(addressColumns(pet.transportAddress ?? EMPTY_ADDRESS))
      .eq("id", first.customer_id).eq("business_id", business.id);
  }

  const { error: upErr } = await supabase
    .from("bookings").update({ transport, transport_fee: feeNumber(pet.transportFee || "0") })
    .in("id", bookingIds).eq("business_id", business.id);
  if (upErr) return fail;

  const kinds = transport === "busca_entrega" ? ["busca", "entrega"] : [transport];
  // motorista: o escolhido, o único ativo ou um livre no horário (cada data da série confere o seu)
  const { data: bks } = await supabase
    .from("bookings").select("id, booking_date, start_time").in("id", bookingIds).eq("business_id", business.id);
  const driverOf = new Map<string, string | null>();
  for (const b of (bks ?? []) as { id: string; booking_date: string; start_time: string }[]) {
    driverOf.set(b.id, await pickDriver(supabase, business.id, b, pet.transportDriverId));
  }
  // 86: sessão de pacote com leva e traz fixo já nasce com as paradas do pacote; aqui fica o escolhido
  const { data: existing } = await supabase
    .from("transport_routes").select("id, booking_id, kind, status").in("booking_id", bookingIds).eq("business_id", business.id);
  const extra = (existing ?? []).filter((r) => !kinds.includes(r.kind as string) && r.status === "aguardando").map((r) => r.id as string);
  if (extra.length) await supabase.from("transport_routes").delete().in("id", extra).eq("business_id", business.id);
  const has = new Set((existing ?? []).map((r) => `${r.booking_id}|${r.kind}`));
  const rows = bookingIds.flatMap((id) =>
    kinds
      .filter((kind) => !has.has(`${id}|${kind}`))
      .map((kind) => ({ business_id: business.id, booking_id: id, kind, driver_id: driverOf.get(id) ?? null }))
  );
  if (rows.length === 0) return null;
  const { error: routeErr } = await supabase.from("transport_routes").insert(rows);
  return routeErr ? fail : null;
}

const PET_ERRORS: Record<string, string> = {
  "Este pet é de outro tutor": "este pet é de outro tutor",
  "Este pacote é de outro pet": "o pacote é de outro pet",
  "Pet não pertence a este espaço": "pet de outro espaço",
  PET_PORTE_OBRIGATORIO: "informe o porte e a pelagem do pet",
};
const petError = (message?: string) =>
  PET_ERRORS[Object.keys(PET_ERRORS).find((k) => message?.includes(k)) ?? ""];

function refresh() {
  revalidatePath("/admin/agenda");
  revalidatePath("/admin");
}

// ---------------------------------------------------------------------
// PARTE 1 — Confirmar / cancelar
// ---------------------------------------------------------------------
export async function updateBookingStatus(id: string, status: "confirmed" | "cancelled"): Promise<Result> {
  const { business } = await getEditorContext();
  const supabase = createClient();

  const { error } = await supabase
    .from("bookings")
    .update({ status })
    .eq("id", id)
    .eq("business_id", business.id);

  if (error) {
    return {
      ok: false,
      error: error.code === OVERLAP
        ? "Esse profissional já tem outro atendimento nesse horário."
        : packageError(error.message) ?? "Não foi possível atualizar o agendamento.",
    };
  }
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------
// PARTE 1b — Em atendimento (83): marca o início; o status continua "confirmado"
// ---------------------------------------------------------------------
const START_ERRORS: Record<string, string> = {
  SEM_PERMISSAO: "Você não tem permissão para mexer neste atendimento.",
  STATUS_INVALIDO: "Só dá para iniciar um atendimento confirmado.",
  JA_INICIADO: "Esse atendimento já foi iniciado.",
  NAO_INICIADO: "Esse atendimento não está em andamento.",
  DATA_FUTURA: "Só dá para iniciar atendimentos de hoje.",
  NAO_ENCONTRADO: "Agendamento não encontrado.",
  PLANO_CONSULTA: PLAN_ERRORS.PLANO_CONSULTA,
};
const startError = (message?: string) =>
  START_ERRORS[Object.keys(START_ERRORS).find((k) => message?.includes(k)) ?? ""] ?? "Não foi possível atualizar o atendimento.";

/** Iniciar (true) ou desfazer o início (false) de um atendimento */
export async function setBookingInService(id: string, started: boolean): Promise<Result> {
  await getEditorContext();
  const supabase = createClient();
  const { error } = await supabase.rpc(started ? "start_booking_service" : "undo_booking_service_start", { p_booking: id });
  if (error) return { ok: false, error: startError(error.message) };
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------
// PARTE 2 — Concluir (e lançar no caixa)
// ---------------------------------------------------------------------
/** Uma parte do pagamento (68): forma + valor */
export type PaymentPart = { method: Method; amount: number };

/** Confere as partes antes de mandar ao banco (o banco confere de novo) */
function cleanParts(parts: PaymentPart[]): PaymentPart[] | string {
  if (!Array.isArray(parts) || parts.length < 1 || parts.length > 4) return "Informe de 1 a 4 formas de pagamento.";
  const out: PaymentPart[] = [];
  for (const p of parts) {
    if (!["pix", "dinheiro", "credito", "debito"].includes(p?.method)) return "Escolha a forma de pagamento de cada parte.";
    const amount = Math.round(Number(p.amount) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) return "Informe um valor maior que zero em cada parte.";
    out.push({ method: p.method, amount });
  }
  return out;
}

const COMPLETE_ERRORS: Record<string, string> = {
  SEM_PERMISSAO: "Você não tem permissão para concluir este atendimento.",
  JA_CONCLUIDO: "Esse atendimento já foi concluído.",
  VALOR_ACIMA_DO_SALDO: "A soma das formas passa do valor a cobrar. Confira os valores.",
  FORMA_INVALIDA: "Escolha a forma de pagamento de cada parte.",
  VALOR_INVALIDO: "Informe um valor maior que zero em cada parte.",
  // 72: pagamento do pacote renovado no Concluir
  PACOTE_SEM_PENDENCIA: "Esse pacote não tem mais pagamento pendente. Abra o Concluir de novo.",
  PLANO_GRATIS: "Registrar pagamento no caixa é um recurso dos planos pagos, a partir do Básico.",
};

/** 72: pacote com pagamento pendente desta sessão (ex.: pacote renovado), para o Concluir */
export type PackageDue = {
  package_id: string;
  name: string;
  cycle_n: number;
  renewed: boolean;
  total: number;
  paid: number;
  remaining: number;
  /** 108: quanto do total é leva e traz */
  transport_total: number;
  /** matriz/recepção no plano pago: pode lançar no mesmo Concluir */
  can_pay: boolean;
};

export async function getBookingPackageDue(id: string): Promise<PackageDue | null> {
  await getAdminContext();
  const { data, error } = await createClient().rpc("booking_package_due", { p_booking: id });
  if (error || !data) return null; // antes da migration 72: sem o bloco
  const d = data as PackageDue;
  return { ...d, total: Number(d.total), paid: Number(d.paid), remaining: Number(d.remaining), transport_total: Number(d.transport_total ?? 0) };
}

/** 92: leva e traz do agendamento (avulso ou de pacote, 108), para a linha do Concluir (fee 0 = sem valor informado) */
export type TransportCharge = {
  transport: "nenhum" | "busca" | "entrega" | "busca_entrega" | null;
  fee: number;
  discount: number;
  /** taxa − desconto */
  due: number;
  paid: number;
  /** o que falta receber (entra no valor do Concluir) */
  remaining: number;
  /** 108: visita de pacote com leva e traz fixo: o valor está no total do pacote (fee = 0) */
  in_package: boolean;
  package_fee: number;
  /** null = sem limite (matriz/recepção); número = % do profissional */
  discount_limit: number | null;
};

export async function getBookingTransportCharge(id: string): Promise<TransportCharge | null> {
  await getAdminContext();
  const { data, error } = await createClient().rpc("booking_transport_charge", { p_booking: id });
  if (error || !data) return null; // antes da migration 92: sem a linha
  const d = data as TransportCharge;
  const fee = Number(d.fee); // 0 = leva e traz sem valor informado (108: o Concluir avisa)
  return {
    ...d,
    fee,
    discount: Number(d.discount),
    due: Number(d.due),
    paid: Number(d.paid),
    remaining: Number(d.remaining),
    in_package: !!d.in_package,
    package_fee: Number(d.package_fee ?? 0),
    discount_limit: d.discount_limit === null || d.discount_limit === undefined ? null : Number(d.discount_limit),
  };
}

const TRANSPORT_DISCOUNT_ERRORS: Record<string, string> = {
  SEM_LEVA_E_TRAZ: "Este agendamento não tem taxa de leva e traz para descontar.",
  DESCONTO_INVALIDO: "Informe um desconto válido (em % no máximo 100).",
  STATUS_INVALIDO: "Só dá para dar desconto antes de concluir o atendimento.",
  SEM_PERMISSAO: "Você não pode editar este agendamento.",
  NAO_ENCONTRADO: "Agendamento não encontrado.",
  PLANO_CONSULTA: PLAN_ERRORS.PLANO_CONSULTA,
};

/** 92: desconto só no leva e traz (R$ ou %); kind null remove */
export async function setTransportDiscount(id: string, kind: DiscountKind | null, value: number | null): Promise<Result> {
  await getEditorContext();
  if (kind && (!Number.isFinite(value) || (value ?? 0) <= 0)) return { ok: false, error: "Informe o valor do desconto." };
  const { error } = await createClient().rpc("booking_set_transport_discount", {
    p_booking: id,
    p_kind: kind,
    p_value: kind ? value : null,
  });
  if (error) {
    if (error.message.includes("DESCONTO_ACIMA_LIMITE")) return { ok: false, error: editError(error.message) };
    const key = Object.keys(TRANSPORT_DISCOUNT_ERRORS).find((k) => error.message.includes(k));
    return { ok: false, error: key ? TRANSPORT_DISCOUNT_ERRORS[key] : "Não foi possível salvar o desconto." };
  }
  refreshEdit();
  return { ok: true };
}

/**
 * method "pendente" = "Escolher depois" (49): conclui sem caixa e fica Pagamento pendente.
 * payments (68) = dividir o pagamento: um lançamento por parte; soma menor que o cobrado
 * deixa o saldo como Pagamento pendente.
 */
export async function completeBooking(
  id: string,
  method: Method | "pendente" | null,
  payments?: PaymentPart[],
  /** 72: partes do pagamento do pacote pendente desta sessão (pacote renovado) */
  packagePayments?: PaymentPart[]
): Promise<Result> {
  await getEditorContext();
  let parts: PaymentPart[] | null = null;
  if (payments) {
    const c = cleanParts(payments);
    if (typeof c === "string") return { ok: false, error: c };
    parts = c;
  }
  let pkgParts: PaymentPart[] | null = null;
  if (packagePayments && packagePayments.length > 0) {
    const c = cleanParts(packagePayments);
    if (typeof c === "string") return { ok: false, error: `Pacote: ${c.charAt(0).toLowerCase()}${c.slice(1)}` };
    pkgParts = c;
  }
  const supabase = createClient();

  // status + lançamentos no caixa juntos, com a permissão conferida no banco
  const { error } = await supabase.rpc("complete_booking", {
    ...(parts ? { p_booking: id, p_method: null, p_payments: parts } : { p_booking: id, p_method: method }),
    ...(pkgParts ? { p_package_payments: pkgParts } : {}),
  });
  if (error) {
    const key = Object.keys(COMPLETE_ERRORS).find((k) => error.message.includes(k));
    return { ok: false, error: key ? COMPLETE_ERRORS[key] : "Não foi possível concluir o atendimento." };
  }

  refresh();
  revalidatePath("/admin/financeiro");
  revalidatePath("/admin/caixa");
  revalidatePath("/admin/ganhos");
  revalidatePath("/admin");
  return { ok: true };
}

// ---------------------------------------------------------------------
// PARTE 2a — Pagamento pendente (49_pagamento_depois.sql)
// ---------------------------------------------------------------------
const PAYMENT_ERRORS: Record<string, string> = {
  PLANO_CONSULTA: PLAN_ERRORS.PLANO_CONSULTA,   // 59: Grátis vencido = só consulta
  SEM_PERMISSAO: "Você não pode registrar o pagamento deste atendimento.",
  PLANO_GRATIS: "Registrar pagamento no caixa é um recurso dos planos pagos, a partir do Básico.",
  NAO_PENDENTE: "Esse pagamento já foi registrado.",
  JA_LANCADO: "Esse atendimento já tem um lançamento no caixa.",
  VALOR_ACIMA_DO_SALDO: "O valor passa do que falta pagar. Confira os valores.",
  FORMA_INVALIDA: "Escolha a forma de pagamento de cada parte.",
  VALOR_INVALIDO: "Informe um valor maior que zero em cada parte.",
  DATA_INVALIDA: "A data do pagamento não pode ser no futuro.",
  NAO_ENCONTRADO: "Não encontrado.",
};
const paymentError = (message?: string) =>
  PAYMENT_ERRORS[Object.keys(PAYMENT_ERRORS).find((k) => message?.includes(k)) ?? ""] ??
  "Não foi possível registrar o pagamento.";

export type PaymentMethod = Method;
/** remaining = o que ainda falta pagar depois deste registro (0 = quitado) */
export type PaymentResult = { ok: true; remaining: number } | { ok: false; error: string };

function afterPayment() {
  refresh();
  revalidatePath("/admin/financeiro");
  revalidatePath("/admin/caixa");
  revalidatePath("/admin/clientes", "layout");
  revalidatePath("/admin");
}

/** Atendimento com Pagamento pendente (49): uma ou mais partes (68); pode ser parcial */
export async function registerBookingPayment(input: {
  bookingId: string;
  payments: PaymentPart[];
  date: string; // AAAA-MM-DD
}): Promise<PaymentResult> {
  await getEditorContext();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { ok: false, error: "Escolha a data do pagamento." };
  const parts = cleanParts(input.payments);
  if (typeof parts === "string") return { ok: false, error: parts };
  const supabase = createClient();
  const { data, error } = await supabase.rpc("register_booking_payment", {
    p_booking: input.bookingId,
    p_payments: parts,
    p_date: input.date,
  });
  if (error) return { ok: false, error: paymentError(error.message) };
  afterPayment();
  return { ok: true, remaining: Number((data as { remaining?: number } | null)?.remaining ?? 0) };
}

export type OpenItemKind = "booking" | "package" | "transport";
export type CustomerReceiptResult = { ok: true; items: number; paid: number; remaining: number } | { ok: false; error: string };

/** 91: fatura do tutor — recebe vários itens em aberto de uma vez (do mais antigo ao mais novo) */
export async function registerCustomerPayment(input: {
  customerId: string;
  items: { kind: OpenItemKind; id: string }[];
  payments: PaymentPart[];
  date: string; // AAAA-MM-DD
}): Promise<CustomerReceiptResult> {
  const { role } = await getEditorContext();
  if (role !== "owner" && role !== "reception") return { ok: false, error: "Só a matriz e a recepção recebem pela ficha." };
  if (!UUID_RE.test(input.customerId)) return { ok: false, error: "Cliente inválido." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { ok: false, error: "Escolha a data do pagamento." };
  const items = input.items.filter(
    (i) => (i.kind === "booking" || i.kind === "package" || i.kind === "transport") && UUID_RE.test(i.id)
  );
  if (items.length === 0 || items.length !== input.items.length || items.length > 50)
    return { ok: false, error: "Marque o que o cliente está pagando." };
  const parts = cleanParts(input.payments);
  if (typeof parts === "string") return { ok: false, error: parts };
  const supabase = createClient();
  const { data, error } = await supabase.rpc("register_customer_payment", {
    p_customer: input.customerId,
    p_items: items,
    p_payments: parts,
    p_date: input.date,
  });
  if (error) {
    return {
      ok: false,
      error: error.message.includes("DADOS_INVALIDOS")
        ? "Algum item já foi pago ou mudou. Feche e abra a ficha de novo."
        : paymentError(error.message),
    };
  }
  afterPayment();
  const r = (data ?? {}) as { items?: number; paid?: number; remaining?: number };
  return { ok: true, items: Number(r.items ?? 0), paid: Number(r.paid ?? 0), remaining: Number(r.remaining ?? 0) };
}

export type TutorOpenItem = {
  kind: OpenItemKind; id: string; ref_date: string; description: string; pet_name: string | null;
  total: number; paid: number; balance: number;
};
export type TutorBill = {
  customerId: string;
  customerName: string;
  /** tudo o que o tutor tem em aberto, de todos os pets */
  items: TutorOpenItem[];
  /** outros pets dele ainda por atender no mesmo dia */
  sameDay: { id: string; pet: string; time: string }[];
};

/** Fatura do tutor vista de um agendamento (nicho pet; matriz e recepção). null = não se aplica. Só leitura. */
export async function getTutorBill(bookingId: string): Promise<TutorBill | null> {
  const { business, role } = await getAdminContext();
  if (!isPetBusiness(business) || (role !== "owner" && role !== "reception") || !UUID_RE.test(bookingId)) return null;
  const supabase = createClient();
  const { data: bk } = await supabase.from("bookings").select("id, customer_id, customer_name, booking_date")
    .eq("id", bookingId).eq("business_id", business.id).maybeSingle();
  if (!bk?.customer_id) return null;
  const [{ data: open, error }, { data: others }] = await Promise.all([
    supabase.rpc("customer_open_items", { p_customer: bk.customer_id }),
    supabase.from("bookings").select("id, start_time, pet:pets(name)")
      .eq("business_id", business.id).eq("customer_id", bk.customer_id).eq("booking_date", bk.booking_date)
      .in("status", ["pending", "confirmed"]).neq("id", bk.id).order("start_time"),
  ]);
  if (error) return null;
  return {
    customerId: bk.customer_id,
    customerName: bk.customer_name,
    items: ((open ?? []) as TutorOpenItem[]).map((i) => ({
      ...i, total: Number(i.total), paid: Number(i.paid), balance: Number(i.balance),
    })),
    sameDay: ((others ?? []) as unknown as { id: string; start_time: string; pet: { name: string } | null }[]).map((o) => ({
      id: o.id, pet: o.pet?.name ?? "Outro atendimento", time: o.start_time.slice(0, 5),
    })),
  };
}

/** Pacote vendido com "Escolher depois": matriz e recepção registram (lançamentos "pacote") */
export async function registerPackagePayment(input: {
  packageId: string;
  payments: PaymentPart[];
  date: string; // AAAA-MM-DD
}): Promise<PaymentResult> {
  await getEditorContext();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { ok: false, error: "Escolha a data do pagamento." };
  const parts = cleanParts(input.payments);
  if (typeof parts === "string") return { ok: false, error: parts };
  const supabase = createClient();
  const { data, error } = await supabase.rpc("register_package_payment", {
    p_package: input.packageId,
    p_payments: parts,
    p_date: input.date,
  });
  if (error) {
    return {
      ok: false,
      error: error.message.includes("SEM_PERMISSAO")
        ? "Só a matriz e a recepção registram o pagamento de pacotes."
        : paymentError(error.message),
    };
  }
  afterPayment();
  return { ok: true, remaining: Number((data as { remaining?: number } | null)?.remaining ?? 0) };
}

/** Total, já pago e o que falta (68), para o diálogo de Registrar pagamento. Só leitura. */
export async function getPaymentBalance(
  kind: "booking" | "package",
  id: string
): Promise<{ ok: true; total: number; paid: number; remaining: number } | { ok: false; error: string }> {
  await getAdminContext();
  const supabase = createClient();
  const { data, error } = await supabase.rpc("payment_balance", { p_kind: kind, p_id: id });
  if (error || !data) return { ok: false, error: "Não foi possível carregar o valor." };
  const d = data as { total: number; paid: number; remaining: number };
  return { ok: true, total: Number(d.total), paid: Number(d.paid), remaining: Number(d.remaining) };
}

// ---------------------------------------------------------------------
// PARTE 2b — Reabrir concluído por engano (regras em 46_reabrir_atendimento.sql)
// Status volta ao anterior, sai o lançamento automático do caixa e o
// histórico ganha "reopened". Tudo numa transação, no banco.
// ---------------------------------------------------------------------
const REOPEN_ERRORS: Record<string, string> = {
  PLANO_CONSULTA: PLAN_ERRORS.PLANO_CONSULTA,   // 59: Grátis vencido = só consulta
  SEM_PERMISSAO: "Só a matriz e a recepção podem reabrir um atendimento.",
  PRAZO_SO_DONO: "Esse atendimento foi concluído há mais de 30 dias. Só a matriz pode reabrir.",
  CAIXA_EDITADO:
    "O lançamento deste atendimento no caixa foi alterado depois da conclusão. Confira o Financeiro com a matriz antes de reabrir.",
  HORARIO_OCUPADO: "Esse horário já foi ocupado por outro agendamento. Não dá para reabrir.",
  STATUS_INVALIDO: "Esse atendimento não está concluído.",
  NAO_ENCONTRADO: "Agendamento não encontrado.",
};

/** 72: pacotes desta sessão que já renovaram (id do pacote novo) */
async function renewalsOfBooking(supabase: ReturnType<typeof createClient>, bookingId: string): Promise<string[]> {
  const { data: bk } = await supabase
    .from("bookings")
    .select("customer_package_id, booking_items(customer_package_items(customer_package_id))")
    .eq("id", bookingId)
    .maybeSingle();
  if (!bk) return [];
  type Link = { customer_package_id: string } | null;
  type Item = { customer_package_items: Link | Link[] };
  const ids = new Set<string>();
  if (bk.customer_package_id) ids.add(bk.customer_package_id as string);
  for (const i of ((bk as unknown as { booking_items?: Item[] }).booking_items ?? [])) {
    // embutido muitos-para-um vem como objeto; aceita lista por segurança
    const links = Array.isArray(i.customer_package_items) ? i.customer_package_items : [i.customer_package_items];
    for (const l of links) if (l?.customer_package_id) ids.add(l.customer_package_id);
  }
  if (ids.size === 0) return [];
  const { data } = await supabase.from("customer_packages").select("id").in("renewed_from", Array.from(ids));
  return (data ?? []).map((r) => r.id as string);
}

/** renewal (72): a sessão fechava o ciclo de um pacote que renovou — "desfeita" ou "mantida" */
export async function reopenBooking(
  id: string
): Promise<{ ok: true; renewal: "desfeita" | "mantida" | null } | { ok: false; error: string }> {
  await getEditorContext();
  const supabase = createClient();
  const before = await renewalsOfBooking(supabase, id);
  const { error } = await supabase.rpc("reopen_booking", { p_booking: id });
  if (error) {
    const key = Object.keys(REOPEN_ERRORS).find((k) => error.message.includes(k));
    return { ok: false, error: (key && REOPEN_ERRORS[key]) || "Não foi possível reabrir o atendimento." };
  }
  // o gatilho da 72 desfaz a renovação quando o ciclo novo não tem nada concluído nem pago
  const after = before.length > 0 ? await renewalsOfBooking(supabase, id) : [];
  const renewal = before.length === 0 ? null : after.length < before.length ? "desfeita" : "mantida";

  refresh();
  revalidatePath("/admin/financeiro");
  revalidatePath("/admin/caixa");
  revalidatePath("/admin/ganhos");
  revalidatePath("/admin/clientes", "layout");
  revalidatePath("/admin/lembretes");
  return { ok: true, renewal };
}

// ---------------------------------------------------------------------
// PARTE 3 — Agendamento manual (balcão / telefone)
// ---------------------------------------------------------------------
export async function createManualBooking(input: {
  serviceId: string;
  professionalId: string;
  date: string;   // YYYY-MM-DD
  time: string;   // HH:MM
  customerName: string;
  customerPhone: string;
  /** código do país (45); ausente = Brasil */
  customerPhoneCountry?: string;
  notes?: string;
  packageId?: string | null;
  /** 75: a pessoa confirmou "Agendar sobreposto" */
  overlay?: boolean;
  /** 91: vários pets do mesmo tutor na mesma visita (o banco confere cliente e data) */
  visitId?: string | null;
} & PetChoice): Promise<{ ok: true; id?: string; endTime?: string } | { ok: false; error: string; overlap?: OverlayItem[] }> {
  const { business, role } = await getEditorContext();
  const supabase = createClient();
  if (input.visitId && (!isPetBusiness(business) || !UUID_RE.test(input.visitId) || input.overlay)) {
    return { ok: false, error: "Visita inválida." };
  }

  const petErr = await checkPetChoice(supabase, business, input, input.packageId, role);
  if (petErr) return { ok: false, error: petErr };

  const name = input.customerName.trim();
  const parsedPhone = parseCustomerPhone(input.customerPhone, input.customerPhoneCountry);
  if (name.length < 2) return { ok: false, error: "Informe o nome do cliente." };
  if (!parsedPhone) return { ok: false, error: phoneError(input.customerPhoneCountry) };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^\d{2}:\d{2}$/.test(input.time)) {
    return { ok: false, error: "Escolha data e horário." };
  }

  const [{ data: service }, { data: pro }] = await Promise.all([
    supabase.from("services").select("id, name, price, duration_min")
      .eq("id", input.serviceId).eq("business_id", business.id).maybeSingle(),
    supabase.from("professionals").select("id, name")
      .eq("id", input.professionalId).eq("business_id", business.id).maybeSingle(),
  ]);
  if (!service || !pro) return { ok: false, error: "Escolha o serviço e o profissional." };

  const [h, m] = input.time.split(":").map(Number);
  const endMin = h * 60 + m + service.duration_min;
  if (endMin > 24 * 60) return { ok: false, error: "O atendimento passaria da meia-noite." };
  const end = `${String(Math.floor(endMin / 60)).padStart(2, "0")}:${String(endMin % 60).padStart(2, "0")}`;

  const { data: blocked } = await supabase.rpc("slot_conflicts_block", {
    p_business: business.id,
    p_professional: pro.id,
    p_date: input.date,
    p_start: input.time,
    p_end: end,
  });
  if (blocked) {
    // 110: bloqueio ou horário reservado para a renovação de um pacote? (a mensagem muda)
    const { data: hold } = await supabase
      .from("package_holds")
      .select("customer_name, pet_name")
      .eq("business_id", business.id).eq("professional_id", pro.id).eq("hold_date", input.date).is("issue", null)
      .lt("start_time", end).gt("end_time", input.time)
      .limit(1).maybeSingle();
    return {
      ok: false,
      error: hold
        ? `Esse horário está reservado para a renovação do pacote de ${hold.pet_name ?? hold.customer_name}. Para usar, abra a reserva na Agenda e toque em “Liberar horário”.`
        : "Esse horário está bloqueado na agenda desse profissional.",
    };
  }

  const row = {
    business_id: business.id,
    service_id: service.id,
    professional_id: pro.id,
    service_name: service.name,
    price: service.price,
    duration_min: service.duration_min,
    professional_name: pro.name,
    customer_name: name,
    customer_phone: parsedPhone.phone,
    customer_phone_country: parsedPhone.country,
    customer_notes: input.notes?.trim() || null,
    booking_date: input.date,
    start_time: input.time,
    end_time: end,
    status: "confirmed",
    source: "manual",
    // o banco valida cliente, serviço, validade e saldo (trg_validate_package)
    customer_package_id: input.packageId || null,
    ...(input.visitId ? { visit_id: input.visitId } : {}),
  };

  // 75: sobreposto confirmado = mesma linha, gravada com overlay pelo banco
  if (input.overlay) {
    const { data: overlayId, error } = await supabase.rpc("insert_overlay_booking", { p_row: row });
    if (error) return { ok: false, error: overlayError(error.message) };
    const attachErr = await attachPet(supabase, business, overlayId ? [overlayId as string] : [], input);
    refresh();
    if (input.packageId) revalidatePath("/admin/clientes");
    return attachErr ? { ok: false, error: attachErr } : { ok: true };
  }

  const { data: created, error } = await supabase.from("bookings").insert(row).select("id").single();

  if (error) {
    // 23P01: trava no_overlap ou encaixe sobreposto no horário (50)
    if (error.code === OVERLAP) {
      // 75: a partir do Profissional, pergunta se agenda por cima
      const overlap = await overlapToConfirm(supabase, business.id, {
        serviceId: service.id, professionalId: pro.id, date: input.date, time: input.time,
      });
      return { ok: false, error: `${pro.name} já tem atendimento nesse horário.`, ...(overlap ? { overlap } : {}) };
    }
    if (error.message.includes("VISITA_INVALIDA")) return { ok: false, error: "Os pets da visita precisam ser do mesmo tutor e do mesmo dia." };
    if (error.message.includes("PLANO_PROFISSIONAL_ENCAIXE") && input.visitId) {
      return { ok: false, error: "Esse pet não coube logo depois do anterior." };
    }
    return { ok: false, error: packageError(error.message) ?? "Não foi possível salvar o agendamento." };
  }
  const attachErr = await attachPet(supabase, business, created ? [created.id as string] : [], input);
  refresh();
  if (input.packageId) revalidatePath("/admin/clientes");
  if (attachErr) return { ok: false, error: attachErr };
  // 91: término final (o porte do pet pode ter mudado o tempo) = início do próximo pet da visita
  const { data: fin } = await supabase.from("bookings").select("end_time").eq("id", created.id).maybeSingle();
  return { ok: true, id: created.id as string, endTime: fin?.end_time ? String(fin.end_time).slice(0, 5) : undefined };
}

// ---------------------------------------------------------------------
// 91: Visita com vários pets — horários em que todos cabem em sequência (mesmo profissional)
// ---------------------------------------------------------------------
export type VisitSlotItem = { serviceId: string; petId?: string | null; size?: PetSize | null; coat?: CoatKey | null };
export async function listVisitSlots(
  items: VisitSlotItem[],
  date: string,
  time?: string | null
): Promise<{ ok: true; slots: ManualSlot[]; totalMin: number | null } | { ok: false; error: string }> {
  const { business } = await getAdminContext();
  if (!isPetBusiness(business)) return { ok: false, error: "Disponível só para banho e tosa." };
  if (!Array.isArray(items) || items.length < 1 || items.length > 6 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || (time && !/^\d{2}:\d{2}$/.test(time))) {
    return { ok: false, error: "Escolha os serviços, a data e o horário." };
  }
  const payload = items.map((i) => ({
    service: UUID_RE.test(i.serviceId) ? i.serviceId : null,
    pet: i.petId && UUID_RE.test(i.petId) ? i.petId : null,
    size: i.size && PET_SIZES.includes(i.size) ? i.size : null,
    coat: i.size && i.coat && COAT_KEYS.includes(i.coat) ? i.coat : null,
  }));
  if (payload.some((p) => !p.service)) return { ok: false, error: "Escolha o serviço de cada pet." };
  const supabase = createClient();
  const { data, error } = await supabase.rpc("manual_visit_slots", {
    p_business: business.id, p_date: date, p_items: payload, p_time: time || null,
  });
  if (error) return { ok: false, error: "Não foi possível carregar os horários." };
  const rows = (data ?? []) as { slot_time: string; professional_ids: string[]; total_min: number }[];
  return {
    ok: true,
    slots: rows.map((r) => ({ time: r.slot_time, professionalIds: r.professional_ids })),
    totalMin: rows[0]?.total_min ?? null,
  };
}

// ---------------------------------------------------------------------
// PARTE 3b — Encaixe sobreposto (50_encaixe_sobreposto.sql)
// Por cima de outro atendimento do mesmo profissional. Só a matriz (qualquer
// agenda) e o profissional (a própria); 1 por trecho; o banco confere tudo.
// ---------------------------------------------------------------------
const OVERLAY_ERRORS: Record<string, string> = {
  PLANO_CONSULTA: PLAN_ERRORS.PLANO_CONSULTA,   // 59: Grátis vencido = só consulta
  SEM_PERMISSAO: "Encaixe sobreposto: a matriz e a recepção marcam em qualquer agenda; o profissional, só na própria.",
  PROFISSIONAL_INDISPONIVEL: "Esse profissional não está ativo.",
  PROFISSIONAL_NAO_FAZ: "Esse profissional não faz esse serviço.",
  MEIA_NOITE: "O atendimento passaria da meia-noite.",
  BLOQUEIO: "Esse horário está bloqueado ou reservado para a renovação de um pacote na agenda desse profissional.",
  JA_TEM_ENCAIXE: "Já existe um encaixe sobreposto nesse trecho. Só cabe um por vez.",
  LIVRE: "Não há atendimento nesse horário para ficar por baixo. Use um horário livre ou o encaixe comum.",
  PASSADO: "Escolha uma data e horário a partir de agora.",
  STATUS_INVALIDO: "Só dá para remarcar agendamentos pendentes ou confirmados.",
  NAO_ENCONTRADO: "Agendamento, serviço ou profissional não encontrado.",
  DADOS_INVALIDOS: "Confira serviço, profissional, data, horário, nome e WhatsApp.",
};
const overlayError = (message?: string, fallback = "Não foi possível salvar o encaixe sobreposto.") =>
  packageError(message) ??
  OVERLAY_ERRORS[Object.keys(OVERLAY_ERRORS).find((k) => message?.includes(k)) ?? ""] ??
  fallback;

export type OverlayItem = { id: string; start: string; end: string; customer: string; service: string; overlay: boolean };
export type OverlayCheck = {
  /** null = pode marcar */
  issue: string | null;
  /** texto do motivo (quando issue não é null) */
  message: string | null;
  /** fim do encaixe (HH:MM) */
  end: string | null;
  /** atendimentos que ficam embaixo */
  overlaps: OverlayItem[];
};

/** Prévia: pode marcar? quem fica embaixo? (bookingId = remarcar: duração e serviço do agendamento) */
export async function checkOverlay(input: {
  serviceId?: string | null;
  bookingId?: string | null;
  professionalId: string;
  date: string;
  time: string;
}): Promise<{ ok: true; check: OverlayCheck } | { ok: false; error: string }> {
  const { business } = await getAdminContext();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^\d{2}:\d{2}$/.test(input.time) || !input.professionalId) {
    return { ok: false, error: "Escolha o profissional, a data e o horário." };
  }
  const supabase = createClient();
  const { data, error } = await supabase.rpc("overlay_booking_check", {
    p_business: business.id,
    p_service: input.serviceId || null,
    p_professional: input.professionalId,
    p_date: input.date,
    p_time: input.time,
    p_booking: input.bookingId || null,
  });
  if (error || !data) return { ok: false, error: overlayError(error?.message, "Não foi possível conferir o horário.") };
  const r = data as { issue: string | null; end: string | null; overlaps: OverlayItem[] | null };
  return {
    ok: true,
    check: {
      issue: r.issue,
      message: r.issue ? overlayError(r.issue) : null,
      end: r.end,
      overlaps: r.overlaps ?? [],
    },
  };
}

export async function createOverlayBooking(input: {
  serviceId: string;
  professionalId: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  customerName: string;
  customerPhone: string;
  customerPhoneCountry?: string;
  notes?: string;
  packageId?: string | null;
} & PetChoice): Promise<Result> {
  // 75: mesmo caminho do agendamento manual (pet, pacote e itens iguais), com overlay
  const r = await createManualBooking({ ...input, overlay: true });
  if (!r) return r; // demonstração: o servidor redirecionou
  return r.ok ? r : { ok: false, error: r.error };
}

export async function rescheduleOverlay(input: {
  bookingId: string;
  professionalId: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
}): Promise<{ ok: true; date: string; time: string; professional: string } | { ok: false; error: string }> {
  await getEditorContext();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^\d{2}:\d{2}$/.test(input.time)) {
    return { ok: false, error: "Escolha a data e o horário." };
  }
  const supabase = createClient();
  const { data, error } = await supabase.rpc("reschedule_overlay", {
    p_booking: input.bookingId,
    p_professional: input.professionalId,
    p_date: input.date,
    p_time: input.time,
  });
  if (error) return { ok: false, error: overlayError(error.message, "Não foi possível remarcar.") };

  refresh();
  revalidatePath("/admin/lembretes");
  revalidatePath("/admin/clientes");
  const r = data as { date: string; time: string; professional: string };
  return { ok: true, date: r.date, time: r.time, professional: r.professional };
}

// ---------------------------------------------------------------------
// PARTE 4 — Novo agendamento: cliente pelo WhatsApp (com todos os pacotes; 37_plano_fechado)
// e horários livres (47_horarios_agendamento_manual.sql)
// ---------------------------------------------------------------------
export type CustomerPackage = {
  id: string;
  name: string;
  expires_at: string | null;
  /** 64: pacote de um pet (null = do tutor / outros nichos) */
  petId: string | null;
  /** price/durationMin: do cadastro do serviço, mesmo desativado (o pacote vendido continua valendo) */
  items: { serviceId: string; serviceName: string; remaining: number; price: number; durationMin: number }[];
};

export type LookupPet = { id: string; name: string; size: string | null; coat_type: string | null };

/** 4b: motoristas ativos (o novo agendamento só mostra a escolha com 2 ou mais) */
/** Pet: preço e tempo de cada serviço (e combo) para o pet escolhido, para mostrar ANTES de salvar.
 *  Mesma conta do banco (get_pet_service_price / get_pet_service_duration, 71/88; combo da 76);
 *  quem grava é sempre o banco. Só os serviços com valor diferente do normal; {} = nada muda. */
export type PetPriceInfo = { price: number; source: "porte_pelagem" | "porte" };
export async function petPricesFor(petId: string): Promise<{
  size: string | null;
  coat: string | null;
  prices: Record<string, PetPriceInfo>;
  /** 88: tempo do pet (min) por serviço/combo, só quando muda */
  durations: Record<string, number>;
}> {
  const { business } = await getAdminContext();
  const empty = { size: null, coat: null, prices: {}, durations: {} };
  if (!isPetBusiness(business) || !petId) return empty;
  const supabase = createClient();
  const [{ data: pet }, { data: cells }, { data: services }, { data: comboItems }] = await Promise.all([
    supabase.from("pets").select("size, coat_type").eq("id", petId).eq("business_id", business.id).maybeSingle(),
    supabase.from("service_pet_prices").select("service_id, size, coat_key, price, duration_min").eq("business_id", business.id),
    // todos (o banco usa o preço base de cada serviço do combo, ativo ou não)
    supabase.from("services").select("id, kind, price, duration_min").eq("business_id", business.id),
    supabase.from("combo_items").select("combo_id, service_id").eq("business_id", business.id),
  ]);
  if (!pet) return empty;
  type Cell = { service_id: string; size: PetSize; coat_key: CoatKey | null; price: number | string | null; duration_min: number | null };
  const bySvc = new Map<string, PetPriceCell[]>();
  for (const c of (cells ?? []) as Cell[]) {
    bySvc.set(c.service_id, [
      ...(bySvc.get(c.service_id) ?? []),
      { size: c.size, coat_key: c.coat_key, price: c.price == null ? null : Number(c.price), duration_min: c.duration_min ?? null },
    ]);
  }
  const svc = new Map(
    (services ?? []).map((s) => [
      s.id as string,
      { kind: s.kind as string | null, price: Number(s.price), duration: Number(s.duration_min) },
    ])
  );
  const base = new Map<string, number>();
  const calc = (id: string, basePrice: number) => petServicePrice(basePrice, bySvc.get(id) ?? [], pet);
  const calcDur = (id: string) => petServiceDuration(svc.get(id)?.duration ?? 0, bySvc.get(id) ?? [], pet);
  const prices: Record<string, PetPriceInfo> = {};
  const durations: Record<string, number> = {};
  for (const [id, s] of Array.from(svc)) {
    if (s.kind === "combo") continue;
    base.set(id, s.price);
    const r = calc(id, s.price);
    if (r.source !== "base" && r.price !== s.price) prices[id] = { price: r.price, source: r.source };
    const d = calcDur(id);
    if (d.source !== "base" && d.duration !== s.duration) durations[id] = d.duration;
  }
  for (const [id, s] of Array.from(svc)) {
    if (s.kind !== "combo") continue;
    const items = (comboItems ?? []).filter((i) => i.combo_id === id && base.has(i.service_id as string));
    const parts = items.map((i) => {
      const b = base.get(i.service_id as string)!;
      return { base: b, pet: calc(i.service_id as string, b).price };
    });
    const total = petComboPrice(s.price, parts);
    if (total !== s.price) prices[id] = { price: total, source: "porte" };
    // combo: soma dos tempos dos serviços (pet_service_total_duration, 88)
    const dur = items.reduce((sum, i) => sum + calcDur(i.service_id as string).duration, 0);
    if (dur > 0 && dur !== s.duration && items.some((i) => calcDur(i.service_id as string).source !== "base")) {
      durations[id] = dur;
    }
  }
  return { size: pet.size as string | null, coat: petCoatKey(pet.coat_type as string | null), prices, durations };
}

/** 89: grade porte × pelagem de todos os serviços (opções do Novo agendamento) */
export async function listServiceVariants(): Promise<VariantData> {
  const { business } = await getAdminContext();
  const empty: VariantData = { cells: {}, base: {}, combos: {} };
  if (!isPetBusiness(business)) return empty;
  const supabase = createClient();
  const [{ data: cells }, { data: services }, { data: comboItems }] = await Promise.all([
    supabase.from("service_pet_prices").select("service_id, size, coat_key, price, duration_min").eq("business_id", business.id),
    supabase.from("services").select("id, price, duration_min").eq("business_id", business.id),
    supabase.from("combo_items").select("combo_id, service_id, position").eq("business_id", business.id).order("position"),
  ]);
  const out: VariantData = { cells: {}, base: {}, combos: {} };
  type Cell = { service_id: string; size: PetSize; coat_key: CoatKey | null; price: number | string | null; duration_min: number | null };
  for (const c of (cells ?? []) as Cell[]) {
    (out.cells[c.service_id] ??= []).push({
      size: c.size, coat_key: c.coat_key, price: c.price == null ? null : Number(c.price), duration_min: c.duration_min ?? null,
    });
  }
  for (const s of services ?? []) out.base[s.id as string] = { price: Number(s.price), duration: Number(s.duration_min) };
  for (const i of comboItems ?? []) (out.combos[i.combo_id as string] ??= []).push(i.service_id as string);
  return out;
}

export async function listActiveDrivers(): Promise<ActiveDriver[]> {
  const { business, role } = await getAdminContext();
  if (!isPetBusiness(business) || (role !== "owner" && role !== "reception")) return [];
  return activeDrivers(createClient(), business.id);
}

/** 85: bairros do leva e traz (valor da ida, volta, ida e volta) para o Novo agendamento */
export async function listDistricts(): Promise<District[]> {
  const { business, role } = await getAdminContext();
  if (!isPetBusiness(business) || (role !== "owner" && role !== "reception")) return [];
  return loadDistricts(createClient(), business.id);
}

/** Cliente exato pelo país + número (RLS: o profissional só acha quem já atendeu) */
export async function lookupCustomer(
  phone: string,
  phoneCountry?: string
): Promise<{ name: string; packages: CustomerPackage[]; pets: LookupPet[]; address: AddressValue } | null> {
  const { business } = await getAdminContext();
  const parsedPhone = parseCustomerPhone(phone, phoneCountry);
  if (!parsedPhone) return null;

  const supabase = createClient();
  const { data: customer } = await supabase
    .from("customers").select("id, name").eq("business_id", business.id)
    .eq("phone_country", parsedPhone.country).eq("phone", parsedPhone.phone).maybeSingle();
  if (!customer) return null;

  const { data } = await supabase
    .from("customer_package_item_balance")
    .select("customer_package_id, package_name, service_id, service_name, remaining, expires_at, position")
    .eq("customer_id", customer.id)
    .eq("package_status", "active")
    .gt("remaining", 0)
    .order("sold_at")
    .order("position");

  const rows = (data ?? []) as {
    customer_package_id: string; package_name: string; service_id: string; service_name: string;
    remaining: number; expires_at: string | null;
  }[];
  // serviço desativado sai das vendas novas, mas o pacote já vendido ainda usa: valor e tempo vêm daqui
  const serviceIds = Array.from(new Set(rows.map((r) => r.service_id).filter(Boolean)));
  const { data: pkgServices } = serviceIds.length
    ? await supabase.from("services").select("id, price, duration_min").eq("business_id", business.id).in("id", serviceIds)
    : { data: [] };
  const serviceOf = new Map((pkgServices ?? []).map((s) => [s.id as string, s]));

  const packages = new Map<string, CustomerPackage>();
  for (const r of rows) {
    const p = packages.get(r.customer_package_id) ??
      { id: r.customer_package_id, name: r.package_name, expires_at: r.expires_at, petId: null, items: [] };
    const svc = serviceOf.get(r.service_id);
    p.items.push({
      serviceId: r.service_id, serviceName: r.service_name, remaining: r.remaining,
      price: Number(svc?.price ?? 0), durationMin: Number(svc?.duration_min ?? 0),
    });
    packages.set(r.customer_package_id, p);
  }
  // 64: pets ativos do tutor e o pet de cada pacote (nicho "Banho e tosa")
  let pets: LookupPet[] = [];
  let address: AddressValue = { ...EMPTY_ADDRESS };
  if (isPetBusiness(business)) {
    const { data: addr } = await supabase.from("customers").select(ADDRESS_SELECT).eq("id", customer.id).maybeSingle();
    address = addressFromRow(addr as AddressRow | null);
    const ids = Array.from(packages.keys());
    const [{ data: petRows }, { data: pkgPets }] = await Promise.all([
      supabase.from("pets").select("id, name, size, coat_type").eq("customer_id", customer.id).eq("active", true).order("created_at"),
      ids.length
        ? supabase.from("customer_packages").select("id, pet_id").in("id", ids)
        : Promise.resolve({ data: [] as { id: string; pet_id: string | null }[] }),
    ]);
    pets = (petRows ?? []) as LookupPet[];
    for (const r of pkgPets ?? []) {
      const p = packages.get(r.id);
      if (p) p.petId = r.pet_id;
    }
  }
  return { name: customer.name as string, packages: Array.from(packages.values()), pets, address };
}

export type ManualSlot = { time: string; professionalIds: string[] };

/**
 * Horários em que pelo menos um profissional que faz o serviço está livre
 * (expediente, bloqueios — inclusive almoço e folga fixa —, duração e ocupados).
 * Com `time` = encaixe: confere só esse horário, sem expediente.
 */
export async function listManualSlots(
  serviceId: string,
  date: string,
  time?: string | null,
  /** 88: pet do agendamento — os horários usam o tempo do porte dele */
  petId?: string | null,
  /** 89: opção escolhida (vence a ficha do pet) */
  variant?: { size: PetSize; coat: CoatKey | null } | null
): Promise<{ ok: true; slots: ManualSlot[] } | { ok: false; error: string }> {
  const { business } = await getAdminContext();
  if (!serviceId || !/^\d{4}-\d{2}-\d{2}$/.test(date) || (time && !/^\d{2}:\d{2}$/.test(time))) {
    return { ok: false, error: "Escolha o serviço, a data e o horário." };
  }
  const supabase = createClient();
  const { data, error } = await supabase.rpc("manual_booking_slots", {
    p_business: business.id,
    p_service: serviceId,
    p_date: date,
    p_time: time || null,
    // 88: só manda o pet quando há um (antes da migration a função não tem p_pet)
    ...(petId && isPetBusiness(business) ? { p_pet: petId } : {}),
    // 89: só manda a opção quando há uma
    ...(variant && isPetBusiness(business) && PET_SIZES.includes(variant.size)
      ? { p_size: variant.size, p_coat: variant.coat && COAT_KEYS.includes(variant.coat) ? variant.coat : null }
      : {}),
  });
  if (error) return { ok: false, error: "Não foi possível carregar os horários." };
  return {
    ok: true,
    slots: ((data ?? []) as { slot_time: string; professional_ids: string[] }[]).map((s) => ({
      time: s.slot_time,
      professionalIds: s.professional_ids,
    })),
  };
}

// ---------------------------------------------------------------------
// PARTE 5 — Agendamentos recorrentes (regras no banco: 20_recorrencia.sql)
// ---------------------------------------------------------------------
export type SeriesFrequency = "weekly" | "biweekly" | "monthly";

export type SeriesInput = {
  serviceId: string;
  professionalId: string;
  date: string; // primeira data, YYYY-MM-DD
  time: string; // HH:MM
  frequency: SeriesFrequency;
  count: number;
  customerName: string;
  customerPhone: string;
  /** código do país (45); ausente = Brasil */
  customerPhoneCountry?: string;
  notes?: string;
  packageId?: string | null;
};

export type SeriesDate = {
  seq: number;
  date: string;
  issue: string | null;
  /** 75: data ocupada que dá para agendar por cima (quem fica embaixo) */
  overlaps?: OverlayItem[];
};

const SERIES_ERRORS: Record<string, string> = {
  PLANO_CONSULTA: PLAN_ERRORS.PLANO_CONSULTA,   // 59: Grátis vencido = só consulta
  PLANO_PROFISSIONAL_RECORRENCIA: SERIES_PLAN_ERROR,   // 67
  PLANO_GRATIS: SERIES_PLAN_ERROR,   // até a migration 67 rodar
  SEM_PERMISSAO: "Você só pode agendar na sua própria agenda.",
  FREQUENCIA_INVALIDA: "Escolha a frequência.",
  QUANTIDADE_INVALIDA: "Escolha de 1 a 52 vezes.",
  DADOS_INVALIDOS: "Confira serviço, profissional, data, horário, nome e WhatsApp.",
  PACOTE_INVALIDO: "Esse pacote não pode ser usado aqui (cancelado, de outro cliente ou de outro serviço).",
  NAO_ENCONTRADO: "Série não encontrada.",
};
const seriesError = (message: string, fallback: string) =>
  SERIES_ERRORS[Object.keys(SERIES_ERRORS).find((k) => message.includes(k)) ?? ""] ?? fallback;

function seriesArgs(input: SeriesInput, businessId: string) {
  return {
    p_business: businessId,
    p_professional: input.professionalId,
    p_service: input.serviceId,
    p_date: input.date,
    p_time: input.time,
    p_frequency: input.frequency,
    p_count: input.count,
    p_package: input.packageId || null,
  };
}

/** Prévia: cada data com ✓ (issue null) ou o motivo. packageFit = sessões que cabem no pacote. */
export async function previewSeries(
  input: SeriesInput
): Promise<{ ok: true; dates: SeriesDate[]; packageFit: number | null; packageExpires: string | null } | { ok: false; error: string }> {
  const { business } = await getAdminContext();
  const supabase = createClient();
  const { data, error } = await supabase.rpc("preview_booking_series", {
    ...seriesArgs(input, business.id),
    p_phone: input.customerPhone,
    p_country: cleanCountry(input.customerPhoneCountry),
  });
  if (error) return { ok: false, error: seriesError(error.message, "Não foi possível montar a prévia.") };

  const rows = (data ?? []) as { seq: number; occurs_on: string; issue: string | null; package_fit: number | null; package_expires: string | null }[];
  // 75: datas ocupadas — quem fica embaixo, se der para agendar por cima
  const overlaps = await Promise.all(rows.map((r) =>
    r.issue === "OCUPADO"
      ? overlapToConfirm(supabase, business.id, { serviceId: input.serviceId, professionalId: input.professionalId, date: r.occurs_on, time: input.time })
      : Promise.resolve(null)
  ));
  return {
    ok: true,
    dates: rows.map((r, i) => ({ seq: r.seq, date: r.occurs_on, issue: r.issue, ...(overlaps[i] ? { overlaps: overlaps[i]! } : {}) })),
    packageFit: rows[0]?.package_fit ?? null,
    packageExpires: rows[0]?.package_expires ?? null,
  };
}

export async function createSeries(
  input: SeriesInput & PetChoice & { /** 75: datas ocupadas confirmadas como sobrepostas */ overlayDates?: string[] }
): Promise<{ ok: true; created: number; skipped: SeriesDate[] } | { ok: false; error: string }> {
  const { business, role } = await getEditorContext();
  const supabase = createClient();
  const petErr = await checkPetChoice(supabase, business, input, input.packageId, role);
  if (petErr) return { ok: false, error: petErr };
  const { data, error } = await supabase.rpc("create_booking_series", {
    ...seriesArgs(input, business.id),
    p_customer_name: input.customerName.trim(),
    p_customer_phone: input.customerPhone,
    p_customer_country: cleanCountry(input.customerPhoneCountry),
    p_notes: input.notes?.trim() || null,
    p_overlay_dates: input.overlayDates?.length ? input.overlayDates : null,
  });
  if (error) {
    if (error.message.includes("PLANO_PROFISSIONAL_ENCAIXE")) return { ok: false, error: overlayError(error.message) };
    const fit = /PACOTE_NAO_CABE:(\d+)/.exec(error.message);
    if (fit) return { ok: false, error: `O pacote só tem ${fit[1]} ${fit[1] === "1" ? "sessão disponível" : "sessões disponíveis"} para essas datas.` };
    return { ok: false, error: seriesError(error.message, "Não foi possível criar a série.") };
  }

  const rows = (data ?? []) as { seq: number; occurs_on: string; booking_id: string | null; issue: string | null }[];
  const attachErr = await attachPet(supabase, business, rows.flatMap((r) => (r.booking_id ? [r.booking_id] : [])), input);
  if (attachErr) {
    refresh();
    return { ok: false, error: attachErr };
  }
  refresh();
  if (input.packageId) revalidatePath("/admin/clientes");
  return {
    ok: true,
    created: rows.filter((r) => r.booking_id).length,
    skipped: rows.filter((r) => !r.booking_id).map((r) => ({ seq: r.seq, date: r.occurs_on, issue: r.issue ?? "RECUSADO" })),
  };
}

export async function cancelSeriesFuture(seriesId: string): Promise<{ ok: true; cancelled: number } | { ok: false; error: string }> {
  await getEditorContext();
  const supabase = createClient();
  const { data, error } = await supabase.rpc("cancel_series_future", { p_series: seriesId });
  if (error) return { ok: false, error: seriesError(error.message, "Não foi possível cancelar a série.") };
  refresh();
  revalidatePath("/admin/clientes");
  return { ok: true, cancelled: Number(data ?? 0) };
}

// ---------------------------------------------------------------------
// PARTE 6 — Remarcar (mesmo agendamento; regras em 21_remarcar.sql)
// ---------------------------------------------------------------------
const RESCHEDULE_ERRORS: Record<string, string> = {
  PLANO_CONSULTA: PLAN_ERRORS.PLANO_CONSULTA,   // 59: Grátis vencido = só consulta
  PLANO_PROFISSIONAL_ENCAIXE: FIT_PLAN_ERROR,   // 67
  PLANO_BASICO: FIT_PLAN_ERROR,   // até a migration 67 rodar
  PASSADO: "Escolha uma data e horário a partir de agora.",
  FECHADO: "O espaço não abre nesse dia.",
  FORA_EXPEDIENTE: "Esse horário fica fora do expediente.",
  PROFISSIONAL_INDISPONIVEL: "Esse profissional não está disponível ou não faz todos os serviços deste agendamento.",
  BLOQUEIO: "Esse horário está bloqueado na agenda desse profissional.",
  RESERVADO: "Esse horário está reservado para a renovação do pacote de outro cliente. Libere a reserva na Agenda ou escolha outro.",
  OCUPADO: "Esse horário acabou de ser ocupado. Escolha outro.",
  PACOTE_VENCIDO: "Esse pacote vence antes da nova data.",
  PACOTE_INVALIDO: "O pacote desta sessão foi cancelado. Cancele a sessão ou agende um horário avulso.",
  PACOTE_SEM_SALDO: "O pacote não tem saldo para esta sessão.",
  STATUS_INVALIDO: "Só dá para remarcar agendamentos pendentes ou confirmados.",
  SEM_PERMISSAO: "Você não pode remarcar este agendamento para essa agenda.",
  NAO_ENCONTRADO: "Agendamento não encontrado.",
  DADOS_INVALIDOS: "Escolha a data e o horário.",
  // 87: “Esta e as próximas”
  SEM_PROXIMAS: "Essa sessão não faz parte de um pacote nem de uma série.",
};
const rescheduleError = (message?: string) =>
  RESCHEDULE_ERRORS[Object.keys(RESCHEDULE_ERRORS).find((k) => message?.includes(k)) ?? ""] ??
  "Não foi possível remarcar.";

/** Horários livres do dia para remarcar (ignora o próprio agendamento) */
export async function listRescheduleSlots(
  bookingId: string,
  professionalId: string,
  date: string
): Promise<{ ok: true; slots: string[] } | { ok: false; error: string }> {
  await getAdminContext();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: "Escolha a data." };
  const supabase = createClient();
  const { data, error } = await supabase.rpc("reschedule_slots", {
    p_booking: bookingId,
    p_professional: professionalId,
    p_date: date,
  });
  if (error) return { ok: false, error: rescheduleError(error.message) };
  return { ok: true, slots: ((data ?? []) as { slot_time: string }[]).map((s) => s.slot_time) };
}

export async function rescheduleBooking(input: {
  bookingId: string;
  professionalId: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  fit: boolean; // encaixe (matriz e recepção)
}): Promise<{ ok: true; date: string; time: string; professional: string } | { ok: false; error: string }> {
  await getEditorContext();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^\d{2}:\d{2}$/.test(input.time)) {
    return { ok: false, error: "Escolha a data e o horário." };
  }
  const supabase = createClient();
  const { data, error } = await supabase.rpc("reschedule_booking", {
    p_booking: input.bookingId,
    p_professional: input.professionalId,
    p_date: input.date,
    p_time: input.time,
    p_fit: input.fit,
  });
  if (error) return { ok: false, error: rescheduleError(error.message) };

  refresh();
  revalidatePath("/admin/lembretes");
  revalidatePath("/admin/clientes");
  const r = data as { date: string; time: string; professional: string };
  return { ok: true, date: r.date, time: r.time, professional: r.professional };
}

// ---------------------------------------------------------------------
// 87 — Remarcar “Esta e as próximas” (sessões de pacote e de série)
// ---------------------------------------------------------------------
/**
 * Sessões depois desta, pendentes ou confirmadas: mesma série; sem série, mesmo pacote
 * (ligado pelo agendamento OU pelos serviços do pacote). inGroup = é sessão de pacote/série.
 */
export async function countFollowingSessions(bookingId: string): Promise<{ inGroup: boolean; count: number }> {
  const { business } = await getAdminContext();
  const supabase = createClient();
  const { data: b } = await supabase
    .from("bookings")
    .select("id, booking_date, start_time, series_id, customer_package_id, items:booking_items(customer_package_items(customer_package_id))")
    .eq("id", bookingId).eq("business_id", business.id).maybeSingle();
  if (!b) return { inGroup: false, count: 0 };
  type Link = { customer_package_id: string } | null;
  const pkgs = new Set<string>();
  if (b.customer_package_id) pkgs.add(b.customer_package_id as string);
  for (const i of (b.items ?? []) as unknown as { customer_package_items: Link | Link[] }[]) {
    const links = Array.isArray(i.customer_package_items) ? i.customer_package_items : [i.customer_package_items];
    for (const l of links) if (l?.customer_package_id) pkgs.add(l.customer_package_id);
  }
  if (!b.series_id && pkgs.size === 0) return { inGroup: false, count: 0 };

  const key = `${b.booking_date} ${b.start_time}`;
  const later = (rows: { id: string; booking_date: string; start_time: string }[] | null) =>
    (rows ?? []).filter((x) => x.id !== b.id && `${x.booking_date} ${x.start_time}` > key);
  const base = () =>
    supabase.from("bookings").select("id, booking_date, start_time")
      .eq("business_id", business.id).in("status", ["pending", "confirmed"]).gte("booking_date", b.booking_date);

  if (b.series_id) {
    const { data } = await base().eq("series_id", b.series_id);
    return { inGroup: true, count: later(data).length };
  }
  const ids = Array.from(pkgs);
  const [{ data: direct }, { data: viaItems }] = await Promise.all([
    base().in("customer_package_id", ids),
    supabase
      .from("booking_items")
      .select("booking:bookings!inner(id, booking_date, start_time, status, business_id), customer_package_items!inner(customer_package_id)")
      .in("customer_package_items.customer_package_id", ids)
      .in("booking.status", ["pending", "confirmed"])
      .eq("booking.business_id", business.id),
  ]);
  const all = new Map<string, { id: string; booking_date: string; start_time: string }>();
  for (const x of later(direct)) all.set(x.id, x);
  const fromItems = ((viaItems ?? []) as unknown as { booking: { id: string; booking_date: string; start_time: string } | null }[])
    .map((r) => r.booking)
    .filter((x): x is { id: string; booking_date: string; start_time: string } => !!x);
  for (const x of later(fromItems)) all.set(x.id, x);
  return { inGroup: true, count: all.size };
}

export type FollowingSkip = { date: string; time: string; newDate: string; reason: string };

export async function rescheduleFollowing(input: {
  bookingId: string;
  professionalId: string;
  date: string;
  time: string;
  fit: boolean;
}): Promise<
  | { ok: true; date: string; time: string; professional: string; moved: number; skipped: FollowingSkip[] }
  | { ok: false; error: string }
> {
  await getEditorContext();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^\d{2}:\d{2}$/.test(input.time)) {
    return { ok: false, error: "Escolha a data e o horário." };
  }
  const supabase = createClient();
  const { data, error } = await supabase.rpc("reschedule_booking_following", {
    p_booking: input.bookingId,
    p_professional: input.professionalId,
    p_date: input.date,
    p_time: input.time,
    p_fit: input.fit,
  });
  if (error) return { ok: false, error: rescheduleError(error.message) };
  refresh();
  revalidatePath("/admin/lembretes");
  revalidatePath("/admin/clientes");
  revalidatePath("/admin/leva-e-traz");
  const r = data as {
    date: string; time: string; professional: string; moved: number;
    skipped: { date: string; time: string; new_date: string; issue: string }[];
  };
  return {
    ok: true,
    date: r.date,
    time: r.time,
    professional: r.professional,
    moved: Number(r.moved ?? 0),
    skipped: (r.skipped ?? []).map((s) => ({ date: s.date, time: s.time, newDate: s.new_date, reason: rescheduleError(s.issue) })),
  };
}

/** 87: dados para abrir o Remarcar fora da Agenda (ficha: “Horário fixo” do pacote) */
export async function bookingForReschedule(bookingId: string): Promise<AgendaBooking | null> {
  const { business } = await getAdminContext();
  const { data } = await createClient()
    .from("bookings")
    .select("id, booking_date, start_time, end_time, customer_name, customer_phone, customer_phone_country, customer_notes, service_name, professional_name, professional_id, service_id, price, status, source, customer_package_id, series_id, overlay")
    .eq("id", bookingId).eq("business_id", business.id).maybeSingle();
  return (data as AgendaBooking | null) ?? null;
}

// ---------------------------------------------------------------------
// PARTE 7 — Busca de cliente no novo agendamento
// Cliente normal (sem service role): a RLS de customers/bookings vale,
// então o profissional só encontra quem já atendeu.
// ---------------------------------------------------------------------
export type CustomerHit = {
  id: string;
  name: string;
  phone: string;
  phoneCountry: string;
  lastVisit: string | null;
  /** 84: banho e tosa — pets ativos do tutor (mostrados entre parênteses) */
  pets?: string[];
};

export async function searchCustomers(q: string): Promise<CustomerHit[]> {
  const { business } = await getAdminContext();
  const term = q.trim();
  const digits = term.replace(/\D/g, "");
  if (term.replace(/\d/g, "").trim().length < 2 && digits.length < 3) return [];

  const filter = customerSearchFilter(term, 3);
  if (!filter) return [];

  const supabase = createClient();
  const isPet = business.subcategory === PET_NICHE_ID;
  const { data: customers } = await supabase
    .from("customers")
    .select("id, name, phone, phone_country")
    .eq("business_id", business.id)
    .ilike(filter.column, filter.pattern)
    .order("name")
    .limit(8);
  let list = customers ?? [];

  // 84: no banho e tosa, o nome digitado também acha o tutor pelo nome do pet
  if (isPet && filter.column === "name" && list.length < 8) {
    const ids = (await customerIdsByPetName(supabase, business.id, filter.pattern)).filter((id) => !list.some((c) => c.id === id));
    if (ids.length) {
      const { data: byPet } = await supabase
        .from("customers")
        .select("id, name, phone, phone_country")
        .eq("business_id", business.id)
        .in("id", ids.slice(0, 8 - list.length))
        .order("name");
      list = [...list, ...(byPet ?? [])];
    }
  }
  if (list.length === 0) return [];
  const pets = isPet ? await petNamesByCustomer(supabase, business.id, list.map((c) => c.id)) : null;

  // última visita concluída de cada um (a primeira de cada cliente na ordem decrescente)
  const { data: visits } = await supabase
    .from("bookings")
    .select("customer_id, booking_date")
    .in("customer_id", list.map((c) => c.id))
    .eq("status", "completed")
    .order("booking_date", { ascending: false })
    .limit(200);
  const last = new Map<string, string>();
  for (const v of visits ?? []) if (v.customer_id && !last.has(v.customer_id)) last.set(v.customer_id, v.booking_date);

  return list.map((c) => ({
    id: c.id, name: c.name, phone: c.phone, phoneCountry: c.phone_country as string, lastVisit: last.get(c.id) ?? null,
    ...(pets ? { pets: pets.get(c.id) ?? [] } : {}),
  }));
}

// ---------------------------------------------------------------------
// PARTE 8 — Editar: serviços adicionais e desconto (31_editar_agendamento.sql)
// ---------------------------------------------------------------------
export type EditItem = {
  id: string;
  service_id: string | null;
  name: string;
  price: number;
  duration: number;
  position: number;
  extends_time: boolean;
  paid_by_package: boolean;
  /** 32_combos: itens do mesmo combo têm o mesmo grupo (removidos juntos) */
  combo_group: string | null;
  combo_name: string | null;
  /** 37_plano_fechado: serviço do pacote que pagou este item */
  package_item_id?: string | null;
};
/** Serviço de um pacote da cliente que pode pagar um adicional (saldo e validade na data) */
export type EditPackageOption = {
  id: string;
  service_id: string;
  package_name: string;
  remaining: number;
  /** 57: pacote do serviço (para trocar o principal só dentro do mesmo pacote) */
  package_id?: string;
};
export type EditService = {
  id: string;
  name: string;
  price: number;
  duration: number;
  kind?: "servico" | "combo";
  /** combo: soma dos preços normais */
  normal_price?: number | null;
};
export type DiscountKind = "valor" | "percentual";
export type BookingEditInfo = {
  status: string;
  start_time: string;
  end_time: string;
  price: number;
  discount_kind: DiscountKind | null;
  discount_input: number | null;
  discount_amount: number;
  discount_reason: string | null;
  /** null = sem limite (matriz e recepção); número = % máximo do profissional */
  discount_limit: number | null;
  items: EditItem[];
  services: EditService[];
  package_options?: EditPackageOption[];
  /** 57: serviço (ou combo) principal do agendamento */
  main_service_id?: string | null;
  /** 57: pacote que paga o serviço principal (sessão de pacote); null = cobrado */
  main_package_id?: string | null;
};

/** Conflitos ao aumentar o tempo: a tela oferece "Adicionar sem aumentar o tempo" */
export type EditConflict = "BLOQUEIO" | "OCUPADO" | "MEIA_NOITE";

const EDIT_ERRORS: Record<string, string> = {
  PLANO_CONSULTA: PLAN_ERRORS.PLANO_CONSULTA,   // 59: Grátis vencido = só consulta
  DESCONTO_ACIMA_LIMITE: "Esse desconto passa do limite que o espaço liberou para você.",
  BLOQUEIO: "Com esse serviço, o atendimento entra num horário bloqueado ou reservado para a renovação de um pacote.",
  OCUPADO: "Com esse serviço, o atendimento bate no próximo horário da agenda.",
  MEIA_NOITE: "Com esse serviço, o atendimento passaria da meia-noite.",
  SERVICO_INVALIDO: "Escolha um serviço ativo.",
  PROFISSIONAL_NAO_FAZ: "Esse profissional não faz esse serviço.",
  LIMITE_ITENS: "O agendamento já tem o máximo de 10 serviços.",
  ITEM_ORIGINAL: "O serviço original não pode ser removido.",
  PLANO_PROFISSIONAL: "Combos são um recurso dos planos Profissional e Equipe.",
  PLANO_GRATIS: "Combos são um recurso dos planos Profissional e Equipe.",
  COMBO_INCOMPLETO: "Esse combo está incompleto. Edite o combo em Serviços.",
  ITEM_INVALIDO: "Esse serviço já não está no agendamento.",
  DESCONTO_INVALIDO: "Informe um desconto válido (em % no máximo 100).",
  SEM_VALOR: "Não há valor a descontar neste agendamento.",
  STATUS_INVALIDO: "Só dá para editar agendamentos pendentes ou confirmados.",
  PACOTE_SEM_SALDO: "Esse pacote não tem mais sessões desse serviço.",
  PACOTE_VENCIDO: "Esse pacote vence antes da data deste agendamento.",
  PACOTE_INVALIDO: "Esse pacote não pode pagar este serviço (cancelado, de outra cliente ou sem esse serviço).",
  SEM_PERMISSAO: "Você não pode editar este agendamento.",
  NAO_ENCONTRADO: "Agendamento não encontrado.",
};
const editErrorKey = (message?: string) => Object.keys(EDIT_ERRORS).find((k) => message?.includes(k));
function editError(message?: string) {
  const key = editErrorKey(message);
  if (key === "DESCONTO_ACIMA_LIMITE") {
    const lim = /DESCONTO_ACIMA_LIMITE:([\d.]+)/.exec(message ?? "")?.[1];
    const pct = lim ? Number(lim).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) : null;
    return pct === "0" || !pct
      ? "Você não pode dar desconto. Peça para a matriz ou a recepção."
      : `Seu limite de desconto é de ${pct}%. Peça para a matriz ou a recepção se precisar de mais.`;
  }
  return (key && EDIT_ERRORS[key]) || "Não foi possível salvar a alteração.";
}

function refreshEdit() {
  refresh();
  revalidatePath("/admin/clientes", "layout");
  revalidatePath("/admin/lembretes");
}

export async function getBookingEditInfo(id: string): Promise<{ ok: true; info: BookingEditInfo } | { ok: false; error: string }> {
  await getAdminContext();
  const supabase = createClient();
  const { data, error } = await supabase.rpc("booking_edit_info", { p_booking: id });
  if (error || !data) return { ok: false, error: editError(error?.message) };
  const r = data as BookingEditInfo;
  return {
    ok: true,
    info: {
      ...r,
      price: Number(r.price),
      discount_input: r.discount_input === null ? null : Number(r.discount_input),
      discount_amount: Number(r.discount_amount),
      discount_limit: r.discount_limit === null ? null : Number(r.discount_limit),
      items: r.items.map((i) => ({ ...i, price: Number(i.price) })),
      package_options: (r.package_options ?? []).map((o) => ({ ...o, remaining: Number(o.remaining) })),
      services: r.services.map((s) => ({
        ...s,
        price: Number(s.price),
        normal_price: s.normal_price == null ? null : Number(s.normal_price),
      })),
    },
  };
}

// ---- Trocar o serviço principal (57_trocar_servico_principal) ----
const CHANGE_ERRORS: Record<string, string> = {
  PLANO_CONSULTA: PLAN_ERRORS.PLANO_CONSULTA,   // 59: Grátis vencido = só consulta
  STATUS_INVALIDO: "Só dá para trocar o serviço de agendamentos pendentes ou confirmados. Se já foi concluído, reabra o atendimento para trocar o serviço.",
  SEM_MUDANCA: "Esse já é o serviço do agendamento.",
  BLOQUEIO: "Com esse serviço, o atendimento entra num horário bloqueado ou reservado para a renovação de um pacote. Remarque ou escolha outro serviço.",
  JA_TEM_ENCAIXE: "Com esse serviço, este encaixe bate em outro encaixe sobreposto. Remarque ou escolha outro serviço.",
  OCUPADO: "Com esse serviço, o atendimento bate no próximo horário da agenda. Remarque ou escolha outro serviço.",
  LIVRE: "Com esse serviço, este encaixe sobreposto ficaria sem atendimento embaixo. Remarque ou escolha outro serviço.",
  MEIA_NOITE: "Com esse serviço, o atendimento passaria da meia-noite. Remarque ou escolha outro serviço.",
  PACOTE_DESVINCULAR: "Esse serviço não é do pacote. Confirme que a sessão sai do pacote e passa a ser cobrada.",
  JA_NO_AGENDAMENTO: "Esse serviço do pacote já está nesta data. Use “Serviços do pacote nesta data”.",
};

export async function changeBookingService(
  id: string,
  serviceId: string,
  /** serviço do MESMO pacote que passa a pagar o principal (sessão de pacote) */
  packageItemId: string | null = null,
  /** sessão de pacote trocada por serviço de fora: sai do pacote e passa a ser cobrada */
  unlinkPackage = false
): Promise<Result> {
  await getEditorContext();
  const supabase = createClient();
  const { error } = await supabase.rpc("booking_change_service", {
    p_booking: id,
    p_service: serviceId,
    p_package_item: packageItemId,
    p_unlink_package: unlinkPackage,
  });
  if (error) {
    const key = Object.keys(CHANGE_ERRORS).find((k) => error.message.includes(k));
    return { ok: false, error: key ? CHANGE_ERRORS[key] : editError(error.message) };
  }
  refreshEdit();
  return { ok: true };
}

export async function addBookingItem(
  id: string,
  serviceId: string,
  extend: boolean,
  /** serviço do pacote da cliente que paga o adicional (null = cobra) */
  packageItemId: string | null = null
): Promise<{ ok: true } | { ok: false; error: string; conflict?: EditConflict }> {
  await getEditorContext();
  const supabase = createClient();
  const { error } = await supabase.rpc("booking_add_item", {
    p_booking: id,
    p_service: serviceId,
    p_extend: extend,
    p_package_item: packageItemId,
  });
  if (error) {
    const key = editErrorKey(error.message);
    const conflict = extend && (key === "BLOQUEIO" || key === "OCUPADO" || key === "MEIA_NOITE") ? key : undefined;
    return { ok: false, error: editError(error.message), conflict };
  }
  refreshEdit();
  return { ok: true };
}

// ---- Serviços do pacote numa data já marcada (48_pacote_servicos_por_data) ----
export type PackageVisitItem = {
  package_item_id: string;
  service_id: string | null;
  service_name: string;
  sessions_total: number;
  /** usadas em outras datas (sem contar esta) */
  used_elsewhere: number;
  marked: boolean;
  main: boolean;
  can_do: boolean;
};
export type PackageVisitOptions = {
  package_name: string;
  expires_at: string | null;
  editable: boolean;
  items: PackageVisitItem[];
};

const PACKAGE_VISIT_ERRORS: Record<string, string> = {
  PLANO_CONSULTA: PLAN_ERRORS.PLANO_CONSULTA,   // 59: Grátis vencido = só consulta
  SERVICOS_VAZIOS: "Marque ao menos um serviço. Para não fazer nada nesta data, cancele o agendamento.",
  SERVICOS_INVALIDOS: "Escolha só serviços deste pacote.",
  NAO_E_PACOTE: "Este agendamento não é sessão de pacote.",
  PROFISSIONAL_NAO_FAZ: "O profissional desta data não faz um dos serviços marcados.",
};

/** null = o agendamento não é sessão de pacote */
export async function getPackageVisitOptions(
  id: string
): Promise<{ ok: true; options: PackageVisitOptions | null } | { ok: false; error: string }> {
  await getAdminContext();
  const supabase = createClient();
  const { data, error } = await supabase.rpc("package_visit_options", { p_booking: id });
  if (error) return { ok: false, error: editError(error.message) };
  if (!data) return { ok: true, options: null };
  const r = data as PackageVisitOptions;
  return {
    ok: true,
    options: {
      ...r,
      items: r.items.map((i) => ({ ...i, sessions_total: Number(i.sessions_total), used_elsewhere: Number(i.used_elsewhere) })),
    },
  };
}

export async function setPackageVisitServices(id: string, serviceIds: string[]): Promise<Result> {
  await getEditorContext();
  const supabase = createClient();
  const { error } = await supabase.rpc("package_visit_set_services", { p_booking: id, p_service_ids: serviceIds });
  if (error) {
    const key = Object.keys(PACKAGE_VISIT_ERRORS).find((k) => error.message.includes(k));
    return { ok: false, error: key ? PACKAGE_VISIT_ERRORS[key] : editError(error.message) };
  }
  refreshEdit();
  return { ok: true };
}

export async function removeBookingItem(id: string, itemId: string): Promise<Result> {
  await getEditorContext();
  const supabase = createClient();
  const { error } = await supabase.rpc("booking_remove_item", { p_booking: id, p_item: itemId });
  if (error) return { ok: false, error: editError(error.message) };
  refreshEdit();
  return { ok: true };
}

export async function setBookingDiscount(
  id: string,
  kind: DiscountKind | null,
  value: number | null,
  reason?: string
): Promise<Result> {
  await getEditorContext();
  if (kind && (!Number.isFinite(value) || (value ?? 0) <= 0)) return { ok: false, error: "Informe o valor do desconto." };
  const supabase = createClient();
  const { error } = await supabase.rpc("booking_set_discount", {
    p_booking: id,
    p_kind: kind,
    p_value: kind ? value : null,
    p_reason: kind ? reason?.trim().slice(0, 120) || null : null,
  });
  if (error) return { ok: false, error: editError(error.message) };
  refreshEdit();
  return { ok: true };
}

// ---------------------------------------------------------------------
// 86 — “Dar baixa” pela Agenda: pacotes ativos do cliente com saldo
// (a baixa em si é a mesma da ficha: addPackageUsage → package_usage_add, 74)
// ---------------------------------------------------------------------
export type UsagePackage = {
  id: string;
  name: string;
  petName: string | null;
  expiresAt: string | null;
  /** dia da venda (yyyy-mm-dd, fuso do espaço): primeira data aceita na baixa */
  soldOn: string;
  items: {
    id: string;
    serviceName: string;
    /** sessões livres (sem agendamento nem baixa) */
    remaining: number;
    total: number;
    /** sessões deste serviço já agendadas (pendentes/confirmadas): baixa = concluir a sessão */
    scheduled: { bookingId: string; date: string; time: string }[];
  }[];
};

export async function packagesForUsage(customerId: string): Promise<{ ok: true; packages: UsagePackage[] } | { ok: false; error: string }> {
  const { business, role } = await getAdminContext();
  if (role !== "owner" && role !== "reception") return { ok: false, error: "Só a matriz e a recepção dão baixa em pacote." };
  const supabase = createClient();
  // “finished” na view conta as sessões AGENDADAS como usadas: pacote com tudo agendado
  // aparece como concluído, mas ainda tem sessão para dar baixa (concluir a agendada)
  const { data, error } = await supabase
    .from("customer_package_item_balance")
    .select("id, customer_package_id, package_name, service_name, sessions_total, remaining, expires_at, sold_at, position")
    .eq("customer_id", customerId)
    .eq("business_id", business.id)
    .in("package_status", ["active", "finished"])
    .order("sold_at")
    .order("position");
  if (error) return { ok: false, error: "Não foi possível carregar os pacotes." };
  type Row = {
    id: string; customer_package_id: string; package_name: string; service_name: string;
    sessions_total: number; remaining: number; expires_at: string | null; sold_at: string;
  };
  const rows = (data ?? []) as Row[];

  // sessões agendadas de cada serviço do pacote
  const itemIds = rows.map((r) => r.id);
  const { data: sched } = itemIds.length
    ? await supabase
        .from("booking_items")
        .select("customer_package_item_id, booking:bookings!inner(id, booking_date, start_time, status)")
        .in("customer_package_item_id", itemIds)
        .in("booking.status", ["pending", "confirmed"])
    : { data: [] };
  const schedOf = new Map<string, { bookingId: string; date: string; time: string }[]>();
  for (const r of (sched ?? []) as unknown as { customer_package_item_id: string; booking: { id: string; booking_date: string; start_time: string } | null }[]) {
    if (!r.booking) continue;
    const list = schedOf.get(r.customer_package_item_id) ?? [];
    if (!list.some((x) => x.bookingId === r.booking!.id)) {
      list.push({ bookingId: r.booking.id, date: r.booking.booking_date, time: r.booking.start_time.slice(0, 5) });
    }
    schedOf.set(r.customer_package_item_id, list);
  }

  const map = new Map<string, UsagePackage>();
  for (const r of rows) {
    const p = map.get(r.customer_package_id) ?? {
      id: r.customer_package_id,
      name: r.package_name,
      petName: null,
      expiresAt: r.expires_at,
      soldOn: new Intl.DateTimeFormat("sv-SE", { timeZone: business.timezone || "America/Sao_Paulo" }).format(new Date(r.sold_at)),
      items: [],
    };
    const scheduled = (schedOf.get(r.id) ?? []).sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
    p.items.push({ id: r.id, serviceName: r.service_name, remaining: Number(r.remaining), total: Number(r.sessions_total), scheduled });
    map.set(r.customer_package_id, p);
  }
  // só o que ainda tem o que baixar (sessão livre ou agendada)
  for (const [id, p] of Array.from(map.entries())) {
    if (!p.items.some((i) => i.remaining > 0 || i.scheduled.length > 0)) map.delete(id);
  }
  if (isPetBusiness(business) && map.size > 0) {
    const { data: pk } = await supabase
      .from("customer_packages").select("id, pet:pets(name)").in("id", Array.from(map.keys()));
    for (const r of (pk ?? []) as unknown as { id: string; pet: { name: string } | null }[]) {
      const p = map.get(r.id);
      if (p) p.petName = r.pet?.name ?? null;
    }
  }
  return { ok: true, packages: Array.from(map.values()) };
}

/**
 * 86: “Dar baixa” numa sessão de pacote agendada (card da Agenda, ficha e diálogo da Agenda):
 * o banho já foi feito ou precisa contar como usado → conclui a sessão sem caixa.
 * Só quando tudo é pago pelo pacote (sem valor a cobrar); com adicional, use “Concluir”.
 */
export async function completePackageSession(bookingId: string): Promise<{ ok: true; customerId: string | null } | { ok: false; error: string }> {
  const { business } = await getEditorContext();
  const supabase = createClient();
  const { data: b } = await supabase
    .from("bookings")
    .select("id, status, price, customer_id, customer_package_id, items:booking_items(price, paid_by_package)")
    .eq("id", bookingId).eq("business_id", business.id).maybeSingle();
  if (!b) return { ok: false, error: "Agendamento não encontrado." };
  if (b.status !== "pending" && b.status !== "confirmed") return { ok: false, error: "Só dá para dar baixa em sessão agendada (pendente ou confirmada)." };
  const items = (b.items ?? []) as { price: number; paid_by_package: boolean }[];
  const byPackage = items.filter((i) => i.paid_by_package);
  if (!b.customer_package_id && byPackage.length === 0) return { ok: false, error: "Esse agendamento não é sessão de pacote." };
  // espelho do booking_charge (68): preço − itens pagos pelo pacote
  const paidByPackage = byPackage.length ? byPackage.reduce((s, i) => s + Number(i.price), 0) : b.customer_package_id ? Number(b.price) : 0;
  const charge = Math.max(Number(b.price) - paidByPackage, 0);
  if (charge > 0.004) {
    return { ok: false, error: "Essa sessão tem valor a cobrar além do pacote. Use “Concluir” para registrar o pagamento." };
  }
  const { error } = await supabase.rpc("complete_booking", { p_booking: b.id, p_method: null });
  if (error) {
    const key = Object.keys(COMPLETE_ERRORS).find((k) => error.message.includes(k));
    return { ok: false, error: key ? COMPLETE_ERRORS[key] : "Não foi possível dar baixa na sessão." };
  }
  refresh();
  if (b.customer_id) revalidatePath(`/admin/clientes/${b.customer_id}`);
  return { ok: true, customerId: (b.customer_id as string | null) ?? null };
}

// ---------------------------------------------------------------------
// 99 — Visita com vários pets na Agenda: remarcar, cancelar e concluir
// todos juntos e incluir outro pet do tutor no fim da visita.
// ---------------------------------------------------------------------
type VisitRow = {
  id: string; status: string; visit_id: string | null; customer_id: string | null; booking_date: string;
  start_time: string; end_time: string; professional_id: string; customer_name: string; customer_phone: string;
  customer_phone_country: string | null;
};
const VISIT_COLS = "id, status, visit_id, customer_id, booking_date, start_time, end_time, professional_id, customer_name, customer_phone, customer_phone_country";

/** Pets ativos (pendentes/confirmados) da visita deste agendamento, na ordem do horário */
async function visitRows(bookingId: string): Promise<{ business: Biz; rows: VisitRow[] } | null> {
  const { business } = await getEditorContext();
  if (!isPetBusiness(business) || !UUID_RE.test(bookingId)) return null;
  const supabase = createClient();
  const { data: bk } = await supabase.from("bookings").select(VISIT_COLS)
    .eq("id", bookingId).eq("business_id", business.id).maybeSingle();
  if (!bk) return null;
  const b = bk as VisitRow;
  if (!b.visit_id) return { business, rows: [b] };
  const { data } = await supabase.from("bookings").select(VISIT_COLS)
    .eq("business_id", business.id).eq("visit_id", b.visit_id).in("status", ["pending", "confirmed"])
    .order("start_time");
  return { business, rows: (data ?? []) as VisitRow[] };
}

export type VisitSlot = { time: string; professionals: { id: string; name: string }[] };

/** Horários em que a visita inteira cabe em sequência (a própria visita não conta como ocupada) */
export async function listVisitRescheduleSlots(
  bookingId: string,
  date: string
): Promise<{ ok: true; slots: VisitSlot[]; totalMin: number | null } | { ok: false; error: string }> {
  const { business } = await getAdminContext();
  if (!isPetBusiness(business) || !UUID_RE.test(bookingId) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, error: "Escolha a data." };
  }
  const supabase = createClient();
  const [{ data, error }, { data: pros }] = await Promise.all([
    supabase.rpc("visit_reschedule_slots", { p_booking: bookingId, p_date: date }),
    supabase.from("professionals").select("id, name").eq("business_id", business.id),
  ]);
  if (error) return { ok: false, error: rescheduleError(error.message) };
  const names = new Map(((pros ?? []) as { id: string; name: string }[]).map((p) => [p.id, p.name]));
  const rows = (data ?? []) as { slot_time: string; professional_ids: string[]; total_min: number }[];
  return {
    ok: true,
    slots: rows.map((r) => ({
      time: r.slot_time,
      professionals: r.professional_ids.map((id) => ({ id, name: names.get(id) ?? "Profissional" })),
    })),
    totalMin: rows[0]?.total_min ?? null,
  };
}

/** Remarca todos os pets da visita: o 1º no horário escolhido e os outros em sequência */
export async function rescheduleVisit(input: {
  bookingId: string;
  professionalId: string;
  date: string;
  time: string;
}): Promise<{ ok: true; time: string; end: string; professional: string } | { ok: false; error: string }> {
  await getEditorContext();
  if (!UUID_RE.test(input.bookingId) || !UUID_RE.test(input.professionalId)
      || !/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^\d{2}:\d{2}$/.test(input.time)) {
    return { ok: false, error: "Escolha a data e o horário." };
  }
  const supabase = createClient();
  const { data, error } = await supabase.rpc("reschedule_visit", {
    p_booking: input.bookingId,
    p_professional: input.professionalId,
    p_date: input.date,
    p_time: input.time,
  });
  if (error) return { ok: false, error: rescheduleError(error.message) };
  refresh();
  revalidatePath("/admin/lembretes");
  revalidatePath("/admin/clientes");
  const r = data as { time: string; end: string; professional: string };
  return { ok: true, time: r.time, end: r.end, professional: r.professional };
}

/** Cancela todos os pets (pendentes/confirmados) da visita */
export async function cancelVisit(bookingId: string): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const v = await visitRows(bookingId);
  if (!v || v.rows.length === 0) return { ok: false, error: "Agendamento não encontrado." };
  let count = 0;
  for (const b of v.rows) {
    const r = await updateBookingStatus(b.id, "cancelled");
    if (!r?.ok) return { ok: false, error: count ? `${count} cancelado(s). Os outros: ${r?.error ?? "erro"}` : r?.error ?? "Não foi possível cancelar." };
    count++;
  }
  return { ok: true, count };
}

/** Conclui todos os pets da visita com o pagamento para depois; o “Receber” do tutor junta tudo */
export async function completeVisit(
  bookingId: string
): Promise<{ ok: true; count: number; customerId: string | null } | { ok: false; error: string }> {
  const v = await visitRows(bookingId);
  if (!v || v.rows.length === 0) return { ok: false, error: "Agendamento não encontrado." };
  let count = 0;
  for (const b of v.rows) {
    const r = await completeBooking(b.id, "pendente");
    if (!r?.ok) return { ok: false, error: count ? `${count} concluído(s). Os outros: ${r?.error ?? "erro"}` : r?.error ?? "Não foi possível concluir." };
    count++;
  }
  revalidatePath("/admin/clientes", "layout");
  return { ok: true, count, customerId: v.rows[0].customer_id };
}

/**
 * Junta numa visita só os agendamentos de pets do mesmo tutor no mesmo dia. Só liga (visit_id):
 * horário, valor, pacote e profissional de cada pet não mudam. Se já houver uma visita entre eles, ela é usada.
 */
export async function joinTutorDay(bookingIds: string[]): Promise<Result> {
  const { business } = await getEditorContext();
  const ids = Array.from(new Set(bookingIds));
  if (!isPetBusiness(business) || ids.length < 2 || ids.length > 20 || ids.some((i) => !UUID_RE.test(i))) {
    return { ok: false, error: "Escolha os agendamentos." };
  }
  const supabase = createClient();
  const { data } = await supabase.from("bookings").select(VISIT_COLS)
    .eq("business_id", business.id).in("id", ids).in("status", ["pending", "confirmed"]).order("start_time");
  const rows = (data ?? []) as VisitRow[];
  const lead = rows[0];
  if (rows.length !== ids.length || !lead.customer_id
      || rows.some((r) => r.customer_id !== lead.customer_id || r.booking_date !== lead.booking_date)) {
    return { ok: false, error: "Algum desses agendamentos mudou. Atualize a agenda e tente de novo." };
  }
  const visitId = rows.find((r) => r.visit_id)?.visit_id ?? crypto.randomUUID();
  const { data: done, error } = await supabase.from("bookings").update({ visit_id: visitId })
    .eq("business_id", business.id).in("id", ids).select("id");
  if (error) return { ok: false, error: packageError(error.message) ?? "Não foi possível juntar os agendamentos." };
  if ((done ?? []).length !== ids.length) return { ok: false, error: "Você não pode mudar um desses agendamentos." };
  refresh();
  revalidatePath("/admin/lembretes");
  return { ok: true };
}

export type VisitAddOptions = {
  /** início do novo pet = término do último da visita (HH:MM) */
  at: string;
  professional: string;
  pets: { id: string; name: string }[];
  services: { id: string; name: string; duration_min: number; price: number }[];
};

/** Pets do tutor que ainda não estão na visita e serviços que o profissional faz */
export async function visitAddOptions(bookingId: string): Promise<{ ok: true; options: VisitAddOptions } | { ok: false; error: string }> {
  const v = await visitRows(bookingId);
  if (!v || v.rows.length === 0) return { ok: false, error: "Agendamento não encontrado." };
  const last = v.rows.reduce((a, b) => (b.end_time > a.end_time ? b : a));
  if (!last.customer_id) return { ok: false, error: "Esse agendamento não está ligado a um cliente." };
  const supabase = createClient();
  const [{ data: pets }, { data: inVisit }, { data: pro }, { data: svcs }, { data: does }] = await Promise.all([
    supabase.from("pets").select("id, name").eq("business_id", v.business.id).eq("customer_id", last.customer_id)
      .eq("active", true).order("name"),
    supabase.from("bookings").select("pet_id").in("id", v.rows.map((r) => r.id)),
    supabase.from("professionals").select("name").eq("id", last.professional_id).maybeSingle(),
    supabase.from("services").select("id, name, duration_min, price").eq("business_id", v.business.id)
      .eq("active", true).eq("kind", "servico").order("sort_order").order("name"),
    supabase.from("professional_services").select("service_id").eq("professional_id", last.professional_id),
  ]);
  const taken = new Set(((inVisit ?? []) as { pet_id: string | null }[]).map((r) => r.pet_id));
  const canDo = new Set(((does ?? []) as { service_id: string }[]).map((r) => r.service_id));
  return {
    ok: true,
    options: {
      at: last.end_time.slice(0, 5),
      professional: (pro as { name: string } | null)?.name ?? "",
      pets: ((pets ?? []) as { id: string; name: string }[]).filter((p) => !taken.has(p.id)),
      services: ((svcs ?? []) as VisitAddOptions["services"]).filter((s) => canDo.has(s.id)),
    },
  };
}

/** Inclui outro pet do tutor no fim da visita (mesmo profissional; não conta como encaixe) */
export async function addPetToVisit(input: {
  bookingId: string;
  petId: string;
  serviceId: string;
}): Promise<{ ok: true; time: string } | { ok: false; error: string }> {
  if (!UUID_RE.test(input.petId) || !UUID_RE.test(input.serviceId)) return { ok: false, error: "Escolha o pet e o serviço." };
  const v = await visitRows(input.bookingId);
  if (!v || v.rows.length === 0) return { ok: false, error: "Agendamento não encontrado." };
  const last = v.rows.reduce((a, b) => (b.end_time > a.end_time ? b : a));
  const supabase = createClient();
  let visitId = last.visit_id;
  // agendamento sozinho: vira visita agora (o banco confere cliente e data)
  if (!visitId) {
    visitId = crypto.randomUUID();
    const { error } = await supabase.from("bookings").update({ visit_id: visitId })
      .eq("id", last.id).eq("business_id", v.business.id);
    if (error) return { ok: false, error: "Não foi possível ligar os pets na mesma visita." };
  }
  const time = last.end_time.slice(0, 5);
  const r = await createManualBooking({
    serviceId: input.serviceId,
    professionalId: last.professional_id,
    date: last.booking_date,
    time,
    customerName: last.customer_name,
    customerPhone: last.customer_phone,
    customerPhoneCountry: last.customer_phone_country ?? undefined,
    packageId: null,
    petId: input.petId,
    newPetName: "",
    visitId,
  });
  if (!r) return { ok: false, error: "Não foi possível salvar." };
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePath("/admin/lembretes");
  return { ok: true, time };
}

// ---------------------------------------------------------------------
// 110: liberar um horário reservado para a renovação do pacote (matriz e recepção; o banco confere)
// ---------------------------------------------------------------------
export async function releasePackageHold(input: { packageId: string; date: string; time: string }): Promise<Result> {
  await getEditorContext();
  if (!UUID_RE.test(input.packageId) || !/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^\d{2}:\d{2}$/.test(input.time)) {
    return { ok: false, error: "Reserva inválida." };
  }
  const { error } = await createClient().rpc("package_hold_release", {
    p_package: input.packageId, p_date: input.date, p_time: input.time,
  });
  if (error) {
    return {
      ok: false,
      error: error.message.includes("SEM_PERMISSAO")
        ? "Só a matriz e a recepção podem liberar um horário reservado."
        : error.message.includes("NAO_ENCONTRADO")
          ? "Essa reserva mudou. Atualize a agenda."
          : "Não foi possível liberar o horário.",
    };
  }
  refresh();
  revalidatePath("/admin/clientes");
  return { ok: true };
}
