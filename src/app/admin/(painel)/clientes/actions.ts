"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getEditorContext } from "@/lib/admin";
import { allows, getPlanContext } from "@/lib/plan";
import { todayInZone } from "@/lib/dates";
import { birthISO, birthParts } from "@/lib/birthday";
import { loadSaleOptions, type SaleProfessional, type SaleTemplate } from "@/lib/package-sale";
import type { PlanRule, PlanVisit } from "@/lib/package-plan";
import { phoneError } from "@/lib/phone";
import { parseCustomerPhone } from "@/lib/phone-intl";
import { PLAN_ERRORS } from "@/lib/plan-features";
import { PET_NICHE_ID } from "@/lib/pets";
import { overlapToConfirm, type OverlapItem } from "@/lib/overlap";
import { addressColumns, addressProblem, type AddressValue, type TransportKind } from "@/lib/address";

type Result = { ok: true; id?: string } | { ok: false; error: string };

/** phoneCountry: código do país (45); ausente = Brasil */
type CustomerInput = { name: string; phone: string; phoneCountry?: string; email: string; notes: string; birthDate: string };

/** Aniversário: só dia e mês, gravado como "2000-MM-DD" (43); recusa 31/04, por exemplo */
function normalizeBirth(raw: string) {
  const { day, month } = birthParts(raw.trim());
  return birthISO(day, month);
}

/** Colunas do telefone (validado antes em validate) */
function phoneColumns(input: CustomerInput) {
  const p = parseCustomerPhone(input.phone, input.phoneCountry)!;
  return { phone: p.phone, phone_country: p.country };
}

function validate(input: CustomerInput) {
  if (input.name.trim().length < 2) return "Informe o nome do cliente.";
  if (!parseCustomerPhone(input.phone, input.phoneCountry)) return phoneError(input.phoneCountry);
  if (input.email.trim() && !/^\S+@\S+\.\S+$/.test(input.email.trim())) return "E-mail inválido.";
  if (input.notes.length > 1000) return "Observações: no máximo 1000 caracteres.";
  if (input.birthDate.trim() && !normalizeBirth(input.birthDate)) return "Aniversário inválido: confira o dia e o mês.";
  return null;
}

// ---------------------------------------------------------------------
// PARTE 1 — Cadastrar (matriz e recepção)
// ---------------------------------------------------------------------
export async function createCustomer(input: CustomerInput): Promise<Result> {
  const { business, role } = await getEditorContext();
  if (role !== "owner" && role !== "reception") return { ok: false, error: "Sem permissão para cadastrar clientes." };
  const err = validate(input);
  if (err) return { ok: false, error: err };

  const supabase = createClient();
  const { data, error } = await supabase
    .from("customers")
    .insert({
      business_id: business.id,
      name: input.name.trim(),
      ...phoneColumns(input),
      email: input.email.trim() || null,
      notes: input.notes.trim() || null,
      birth_date: normalizeBirth(input.birthDate) || null,
    })
    .select("id")
    .single();

  if (error) {
    return { ok: false, error: error.message.includes("PLANO_CONSULTA") ? PLAN_ERRORS.PLANO_CONSULTA : error.code === "23505" ? "Já existe um cliente com esse WhatsApp." : "Não foi possível cadastrar." };
  }
  revalidatePath("/admin/clientes");
  return { ok: true, id: data.id };
}

// ---------------------------------------------------------------------
// PARTE 2 — Editar (quem pode ver o cliente)
// ---------------------------------------------------------------------
export async function updateCustomer(
  id: string,
  input: CustomerInput
): Promise<Result> {
  const { business } = await getEditorContext();
  const err = validate(input);
  if (err) return { ok: false, error: err };

  const supabase = createClient();
  const { data, error } = await supabase
    .from("customers")
    .update({
      name: input.name.trim(),
      ...phoneColumns(input),
      email: input.email.trim() || null,
      notes: input.notes.trim() || null,
      birth_date: normalizeBirth(input.birthDate) || null,
    })
    .eq("id", id)
    .eq("business_id", business.id)
    .select("id");

  if (error) {
    return { ok: false, error: error.message.includes("PLANO_CONSULTA") ? PLAN_ERRORS.PLANO_CONSULTA : error.code === "23505" ? "Outro cliente já usa esse WhatsApp." : "Não foi possível salvar." };
  }
  if (!data?.length) return { ok: false, error: "Você não tem permissão para editar este cliente." };

  revalidatePath("/admin/clientes");
  revalidatePath(`/admin/clientes/${id}`);
  return { ok: true };
}

// ---------------------------------------------------------------------
// PARTE 2.1 — Não enviar lembretes automáticos (matriz e recepção;
// o banco barra os demais papéis)
// ---------------------------------------------------------------------
export async function setCustomerAutoReminders(id: string, optOut: boolean): Promise<Result> {
  const { business, role } = await getEditorContext();
  if (role !== "owner" && role !== "reception") return { ok: false, error: "Somente a matriz e a recepção podem alterar esta opção." };

  const supabase = createClient();
  const { data, error } = await supabase
    .from("customers")
    .update({ no_auto_reminders: optOut })
    .eq("id", id)
    .eq("business_id", business.id)
    .select("id");

  if (error || !data?.length) return { ok: false, error: "Não foi possível salvar a preferência." };
  revalidatePath(`/admin/clientes/${id}`);
  return { ok: true };
}

// ---------------------------------------------------------------------
// PARTE 3 — Excluir (só a matriz; agendamentos continuam no histórico)
// ---------------------------------------------------------------------
export async function deleteCustomer(id: string): Promise<Result> {
  const { business, role } = await getEditorContext();
  if (role !== "owner") return { ok: false, error: "Somente a matriz pode excluir clientes." };

  const supabase = createClient();
  const { error } = await supabase.from("customers").delete().eq("id", id).eq("business_id", business.id);
  // 23503 = chave estrangeira: customer_packages.customer_id é "on delete restrict"
  if (error?.code === "23503") return { ok: false, error: "Este cliente tem pacotes. Cancele-os antes de excluir." };
  if (error) return { ok: false, error: "Não foi possível excluir." };

  revalidatePath("/admin/clientes");
  return { ok: true };
}

// ---------------------------------------------------------------------
// PARTE 4 — Ficha técnica (campos do nicho do espaço)
// ---------------------------------------------------------------------
export async function updateCustomerProfile(id: string, values: Record<string, string>): Promise<Result> {
  const { business } = await getEditorContext();
  const supabase = createClient();

  // só aceita chaves que existem (e estão ativas) no nicho do espaço
  const { data: fields } = await supabase
    .from("niche_profile_fields")
    .select("key, type, options")
    .eq("niche_id", business.subcategory ?? "")
    .eq("active", true);
  const allowed = new Map((fields ?? []).map((f) => [f.key, f]));

  const { data: current } = await supabase
    .from("customers")
    .select("profile")
    .eq("id", id)
    .eq("business_id", business.id)
    .maybeSingle();
  if (!current) return { ok: false, error: "Cliente não encontrado." };

  const profile: Record<string, string> = { ...((current.profile as Record<string, string>) ?? {}) };
  for (const [key, raw] of Object.entries(values)) {
    const field = allowed.get(key);
    if (!field) continue;
    const value = String(raw ?? "").trim().slice(0, 1000);
    if (field.type === "select" && value && !(field.options as string[]).includes(value)) continue;
    if (value) profile[key] = value;
    else delete profile[key];
  }

  const { data, error } = await supabase
    .from("customers")
    .update({ profile })
    .eq("id", id)
    .eq("business_id", business.id)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Não foi possível salvar a ficha técnica." };

  revalidatePath(`/admin/clientes/${id}`);
  return { ok: true };
}

// ---------------------------------------------------------------------
// PARTE 5 — Pacotes (venda e cancelamento passam por funções do banco)
// ---------------------------------------------------------------------
const PACKAGE_ERRORS: Record<string, string> = {
  PLANO_CONSULTA: PLAN_ERRORS.PLANO_CONSULTA,   // 59: Grátis vencido = só consulta
  MODELO_INVALIDO: "Esse modelo de pacote não está mais disponível.",
  CLIENTE_INVALIDO: "Cliente não encontrado.",
  SEM_PERMISSAO: "Somente a matriz e a recepção podem vender ou cancelar pacotes.",
  // 75 (antes de PLANO_PROFISSIONAL: busca por trecho)
  PLANO_PROFISSIONAL_ENCAIXE: "Agendar por cima de outro atendimento é um recurso dos planos Profissional e Equipe.",
  PLANO_PROFISSIONAL: "Pacotes são um recurso dos planos Profissional e Equipe.",
  PLANO_GRATIS: "Pacotes são um recurso dos planos Profissional e Equipe.",
  FORMA_INVALIDA: "Escolha a forma de pagamento.",
  NAO_ENCONTRADO: "Pacote não encontrado.",
  // 39_pacote_datas_fixas
  REGRAS_INVALIDAS: "Monte de 1 a 10 regras de datas.",
  FREQUENCIA_INVALIDA: "Escolha a frequência de cada regra.",
  QUANTIDADE_INVALIDA: "Cada regra vai de 1 a 52 visitas, e o total não passa das sessões do pacote.",
  DADOS_INVALIDOS: "Confira profissional, 1ª data e horário de cada regra.",
  SERVICOS_INVALIDOS: "Escolha ao menos um serviço do pacote em cada regra.",
  PROFISSIONAL_INDISPONIVEL: "Um profissional escolhido não está ativo.",
  PROFISSIONAL_NAO_FAZ: "Um profissional escolhido não faz todos os serviços da regra.",
  // 48_pacote_servicos_por_data
  VISITAS_INVALIDAS: "Monte de 1 a 100 datas com serviço marcado.",
  SALDO_EXCEDIDO: "Um serviço foi marcado em mais datas do que o pacote tem de sessões.",
  // 72: Renovar agora
  PACOTE_CANCELADO: "Esse pacote foi cancelado.",
  RENOVACAO_DESLIGADA: "A renovação automática está desligada em Configurações.",
  RENOVACAO_PARADA: "A renovação deste pacote foi parada.",
  JA_RENOVADO: "Esse pacote já foi renovado.",
  CICLO_EM_ANDAMENTO: "O ciclo ainda tem sessões marcadas. A renovação acontece ao concluir a última.",
  MODELO_INATIVO: "O modelo deste pacote foi desativado ou excluído. Ative-o em Serviços → Pacotes.",
  // 73: editar pacote vendido
  SESSOES_ABAIXO_DO_USADO: "Um serviço ficaria com menos sessões do que já foram usadas ou marcadas.",
  SESSOES_INVALIDAS: "Cada serviço precisa de pelo menos 1 sessão, e o pacote pode ter até 100 sessões no total.",
  PRECO_INVALIDO: "Preço inválido.",
  PRECO_ABAIXO_DO_PAGO: "O preço não pode ficar abaixo do que já foi pago.",
  // 74: baixa e devolução manual
  SEM_SALDO: "Esse serviço já tem todas as sessões usadas ou marcadas.",
  DATA_INVALIDA: "Escolha uma data entre a venda do pacote e hoje.",
  PACOTE_VENCIDO: "Essa data é depois da validade do pacote.",
  BAIXA_INVALIDA: "Essa baixa já foi devolvida.",
  // 100: baixa com tudo agendado tira o serviço da última data
  BAIXA_SEM_DATA:
    "Não deu para tirar o serviço de nenhuma data agendada (ele está junto de um serviço avulso ou de um combo). Toque em “Já foi feita” na data certa ou ajuste a data na agenda.",
  VALOR_ACIMA_DO_SALDO: "O valor pago passa do preço do pacote. Confira o preço.",
};
const packageError = (message: string, fallback: string) =>
  PACKAGE_ERRORS[Object.keys(PACKAGE_ERRORS).find((k) => message.includes(k)) ?? ""] ?? fallback;

// 65_pacote_do_pet: no banho e tosa o pacote é de um pet do tutor
type Supa = ReturnType<typeof createClient>;

/** Antes de vender: no nicho pet, exige um pet ativo deste tutor */
async function checkSalePet(supabase: Supa, business: { id: string; subcategory: string | null }, customerId: string, petId?: string | null) {
  if (business.subcategory !== PET_NICHE_ID) return null;
  if (!petId) return "Escolha para qual pet é o pacote.";
  const { data } = await supabase
    .from("pets").select("id").eq("id", petId).eq("customer_id", customerId).eq("business_id", business.id).eq("active", true)
    .maybeSingle();
  return data ? null : "Esse pet não é deste tutor.";
}

/** Depois de vender: grava o pet do pacote (e das visitas já marcadas) */
async function attachSalePet(supabase: Supa, business: { subcategory: string | null }, packageId: string | null, petId?: string | null) {
  if (business.subcategory !== PET_NICHE_ID || !petId) return null;
  if (!packageId) return "Pacote vendido, mas não foi possível ligar ao pet.";
  const { error } = await supabase.rpc("set_package_pet", { p_package: packageId, p_pet: petId });
  return error ? "Pacote vendido, mas não foi possível ligar ao pet. Fale com o suporte." : null;
}

/** 72: liga a renovação automática do pacote recém-vendido (o banco confere a chave e o plano) */
async function attachSaleRenew(supabase: Supa, packageId: string | null, autoRenew?: boolean) {
  if (!autoRenew) return null;
  if (!packageId) return "Pacote vendido, mas não foi possível ligar a renovação automática.";
  const { error } = await supabase.rpc("set_package_auto_renew", { p_package: packageId, p_on: true });
  if (!error) return null;
  return error.message.includes("RENOVACAO_DESLIGADA")
    ? "Pacote vendido, mas a renovação automática está desligada em Configurações."
    : "Pacote vendido, mas não foi possível ligar a renovação automática.";
}

// ---- 86: leva e traz fixo no pacote (banho e tosa); 108: soma no total do pacote, pelo que for usado ----
export type PackageTransportInput = { transport: TransportKind; fee: string; address: AddressValue };
const TRANSPORTS: TransportKind[] = ["nenhum", "busca", "entrega", "busca_entrega"];
const money = (raw: string) => {
  const n = Number((raw || "0").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN;
};

function checkTransportInput(business: { subcategory: string | null }, t?: PackageTransportInput | null) {
  if (!t || t.transport === "nenhum") return null;
  if (business.subcategory !== PET_NICHE_ID) return "Leva e traz é só do banho e tosa.";
  if (!TRANSPORTS.includes(t.transport)) return "Escolha o leva e traz.";
  const fee = money(t.fee);
  if (Number.isNaN(fee) || fee > 9999) return "Taxa por visita inválida.";
  return addressProblem(t.address, true);
}

/** Grava o endereço do tutor e o leva e traz do pacote (o banco aplica nas sessões) */
async function applyPackageTransport(supabase: Supa, businessId: string, customerId: string, packageId: string, t: PackageTransportInput) {
  if (t.transport !== "nenhum") {
    const { error } = await supabase.from("customers").update(addressColumns(t.address)).eq("id", customerId).eq("business_id", businessId);
    if (error) return { error: "Não foi possível salvar o endereço do tutor." } as const;
  }
  const { data, error } = await supabase.rpc("set_package_transport", {
    p_package: packageId,
    p_transport: t.transport,
    p_fee: t.transport === "nenhum" ? 0 : money(t.fee),
    p_total: 0, // 108: o banco ignora e calcula o total pelas visitas
  });
  if (error) {
    return { error: error.message.includes("DADOS_INVALIDOS") ? "Confira o leva e traz." : packageError(error.message, "Não foi possível salvar o leva e traz.") } as const;
  }
  const r = (data ?? {}) as { sessions?: number; kept?: number; total?: number };
  return { sessions: Number(r.sessions ?? 0), kept: Number(r.kept ?? 0), total: r.total == null ? null : Number(r.total) } as const;
}

async function attachSaleTransport(
  supabase: Supa,
  business: { id: string; subcategory: string | null; timezone: string },
  customerId: string,
  packageId: string | null,
  t: PackageTransportInput | null | undefined,
  /** forma da venda: paga na hora também paga o leva e traz que somou no total (108) */
  method: "pix" | "dinheiro" | "credito" | "debito" | "pendente" | null
) {
  if (!t || t.transport === "nenhum" || business.subcategory !== PET_NICHE_ID) return null;
  if (!packageId) return "Pacote vendido, mas o leva e traz não foi salvo. Use “Leva e traz fixo” no card do pacote.";
  const r = await applyPackageTransport(supabase, business.id, customerId, packageId, t);
  if ("error" in r) return `Pacote vendido, mas o leva e traz não foi salvo (${r.error}). Use “Leva e traz fixo” no card do pacote.`;
  if (!method || method === "pendente") return null;
  const { data: bal } = await supabase.rpc("payment_balance", { p_kind: "package", p_id: packageId });
  const left = Number((bal as { remaining?: number } | null)?.remaining ?? 0);
  if (bal && !(left > 0)) return null; // leva e traz isento
  const { error } = bal
    ? await supabase.rpc("register_package_payment", {
        p_package: packageId,
        p_payments: [{ method, amount: left }],
        p_date: todayInZone(business.timezone),
      })
    : { error: true };
  return error ? "Pacote vendido, mas o pagamento do leva e traz não foi lançado. Ele ficou como Pagamento pendente: registre na ficha." : null;
}

/** 86: botão “Leva e traz fixo” do card do pacote (liga, troca ou desliga) */
export async function setPackageTransport(
  customerId: string,
  packageId: string,
  input: PackageTransportInput
): Promise<{ ok: true; sessions: number; kept: number; total: number | null } | { ok: false; error: string }> {
  const { business, role } = await getEditorContext();
  if (role !== "owner" && role !== "reception") return { ok: false, error: "Só a matriz e a recepção mudam o pacote." };
  if (!TRANSPORTS.includes(input.transport)) return { ok: false, error: "Escolha o leva e traz." };
  const problem = checkTransportInput(business, input);
  if (problem) return { ok: false, error: problem };
  const supabase = createClient();
  const r = await applyPackageTransport(supabase, business.id, customerId, packageId, input);
  if ("error" in r) return { ok: false, error: r.error! };
  revalidatePath(`/admin/clientes/${customerId}`);
  revalidatePath("/admin/agenda");
  revalidatePath("/admin/leva-e-traz");
  revalidatePath("/admin/financeiro");
  revalidatePath("/admin/caixa");
  return { ok: true, sessions: r.sessions, kept: r.kept, total: r.total };
}

export async function sellPackage(
  customerId: string,
  templateId: string,
  method: "pix" | "dinheiro" | "credito" | "debito" | "pendente" | null,
  petId?: string | null,
  autoRenew?: boolean,
  /** 86: leva e traz fixo (banho e tosa) */
  transport?: PackageTransportInput | null
): Promise<Result> {
  const { business } = await getEditorContext();
  const supabase = createClient();
  const petErr = await checkSalePet(supabase, business, customerId, petId);
  if (petErr) return { ok: false, error: petErr };
  const trErr = checkTransportInput(business, transport);
  if (trErr) return { ok: false, error: trErr };
  const { data, error } = await supabase.rpc("sell_package", { p_customer: customerId, p_template: templateId, p_method: method });
  if (error) return { ok: false, error: packageError(error.message, "Não foi possível vender o pacote.") };
  const attachErr =
    (await attachSalePet(supabase, business, (data as string | null) ?? null, petId)) ??
    (await attachSaleRenew(supabase, (data as string | null) ?? null, autoRenew)) ??
    (await attachSaleTransport(supabase, business, customerId, (data as string | null) ?? null, transport, method));
  if (attachErr) {
    revalidatePath(`/admin/clientes/${customerId}`);
    return { ok: false, error: attachErr };
  }

  revalidatePath(`/admin/clientes/${customerId}`);
  revalidatePath("/admin/financeiro");
  revalidatePath("/admin/caixa");
  return { ok: true };
}

// ---- Venda com datas fixas: serviços escolhidos por data (48_pacote_servicos_por_data) ----
/** Conferência de uma data (idx = posição na lista enviada) */
export type VisitCheck = {
  idx: number;
  issue: string | null;
  services: string | null;
  duration: number | null;
  /** 75: data ocupada que dá para agendar por cima (quem fica embaixo) */
  overlaps?: OverlapItem[];
};

type VisitRow = {
  idx: number;
  service_names: string | null;
  duration_min: number | null;
  issue: string | null;
  package_expires: string | null;
};

/** Só as datas com serviço marcado vão para o banco; idx volta na posição da lista original */
function visitsPayload(visits: PlanVisit[]) {
  const sent = visits.map((v, i) => ({ v, i })).filter(({ v }) => v.service_ids.length > 0);
  return { sent, payload: sent.map(({ v }) => v) };
}

export async function previewPackageVisits(
  customerId: string,
  templateId: string,
  visits: PlanVisit[]
): Promise<{ ok: true; checks: VisitCheck[]; expires: string | null } | { ok: false; error: string }> {
  const { business } = await getEditorContext();
  const { sent, payload } = visitsPayload(visits);
  if (payload.length === 0) return { ok: false, error: "Marque ao menos um serviço em alguma data." };
  const supabase = createClient();
  const { data, error } = await supabase.rpc("preview_package_sale_visits", {
    p_customer: customerId,
    p_template: templateId,
    p_visits: payload,
  });
  if (error) return { ok: false, error: packageError(error.message, "Não foi possível conferir as datas.") };
  const rows = (data ?? []) as VisitRow[];
  // 75: datas ocupadas — quem fica embaixo, se der para agendar por cima (duração somada da visita)
  const overlaps = await Promise.all(rows.map((r) => {
    const v = payload[r.idx];
    return r.issue === "OCUPADO" && v && v.service_ids[0]
      ? overlapToConfirm(supabase, business.id, {
          serviceId: v.service_ids[0], professionalId: v.professional_id, date: v.date, time: v.time, duration: r.duration_min,
        })
      : Promise.resolve(null);
  }));
  return {
    ok: true,
    expires: rows[0]?.package_expires ?? null,
    checks: rows.map((r, i) => ({
      idx: sent[r.idx]?.i ?? r.idx,
      issue: r.issue,
      services: r.service_names,
      duration: r.duration_min,
      ...(overlaps[i] ? { overlaps: overlaps[i]! } : {}),
    })),
  };
}

export async function sellPackageVisits(
  customerId: string,
  templateId: string,
  method: "pix" | "dinheiro" | "credito" | "debito" | "pendente" | null,
  visits: PlanVisit[],
  rules: PlanRule[],
  petId?: string | null,
  autoRenew?: boolean,
  /** 75: datas ocupadas confirmadas como sobrepostas */
  overlayDates?: string[],
  /** 86: leva e traz fixo (banho e tosa) */
  transport?: PackageTransportInput | null
): Promise<{ ok: true; created: number; skipped: number } | { ok: false; error: string }> {
  const { business } = await getEditorContext();
  const { payload } = visitsPayload(visits);
  if (payload.length === 0) return { ok: false, error: "Marque ao menos um serviço em alguma data." };
  const supabase = createClient();
  const petErr = await checkSalePet(supabase, business, customerId, petId);
  if (petErr) return { ok: false, error: petErr };
  const trErr = checkTransportInput(business, transport);
  if (trErr) return { ok: false, error: trErr };
  const { data, error } = await supabase.rpc("sell_package_fixed_visits", {
    p_customer: customerId,
    p_template: templateId,
    p_method: method,
    p_visits: payload,
    p_rules: rules,
    p_overlay_dates: overlayDates?.length ? overlayDates : null,
  });
  if (error) return { ok: false, error: packageError(error.message, "Não foi possível vender o pacote.") };
  const r = (data ?? {}) as { package_id?: string; created?: number; skipped?: number };
  const attachErr =
    (await attachSalePet(supabase, business, r.package_id ?? null, petId)) ??
    (await attachSaleRenew(supabase, r.package_id ?? null, autoRenew)) ??
    (await attachSaleTransport(supabase, business, customerId, r.package_id ?? null, transport, method));
  if (attachErr) {
    revalidatePath(`/admin/clientes/${customerId}`);
    revalidatePath("/admin/agenda");
    return { ok: false, error: attachErr };
  }

  revalidatePath(`/admin/clientes/${customerId}`);
  revalidatePath("/admin/financeiro");
  revalidatePath("/admin/caixa");
  revalidatePath("/admin/agenda");
  revalidatePath("/admin");
  return { ok: true, created: Number(r.created ?? 0), skipped: Number(r.skipped ?? 0) };
}

/** 72: "Parar renovação" — o ciclo atual continua; o próximo não nasce. */
export async function stopPackageRenewal(customerId: string, packageId: string): Promise<Result> {
  await getEditorContext();
  const supabase = createClient();
  const { error } = await supabase.rpc("set_package_auto_renew", { p_package: packageId, p_on: false });
  if (error) return { ok: false, error: packageError(error.message, "Não foi possível parar a renovação.") };
  revalidatePath(`/admin/clientes/${customerId}`);
  return { ok: true };
}

/** 72: "Renovar agora" — ciclo que terminou sem todas as sessões concluídas (ou renovação que falhou). */
export async function renewPackageNow(customerId: string, packageId: string): Promise<Result> {
  await getEditorContext();
  const supabase = createClient();
  const { error } = await supabase.rpc("package_renew_now", { p_package: packageId });
  if (error) return { ok: false, error: packageError(error.message, "Não foi possível renovar o pacote.") };
  revalidatePath(`/admin/clientes/${customerId}`);
  revalidatePath("/admin/agenda");
  revalidatePath("/admin");
  return { ok: true };
}

// ---- 73: editar pacote vendido ----
export async function editPackage(
  customerId: string,
  packageId: string,
  input: { price: number | null; items: { item_id: string; sessions: number }[] }
): Promise<{ ok: true; remaining: number; renewed: boolean } | { ok: false; error: string }> {
  await getEditorContext();
  if (input.price !== null && !(Number.isFinite(input.price) && input.price >= 0)) {
    return { ok: false, error: PACKAGE_ERRORS.PRECO_INVALIDO };
  }
  if (input.items.some((i) => !Number.isInteger(i.sessions) || i.sessions < 1 || i.sessions > 100)) {
    return { ok: false, error: PACKAGE_ERRORS.SESSOES_INVALIDAS };
  }
  const supabase = createClient();
  const { data, error } = await supabase.rpc("edit_customer_package", {
    p_package: packageId,
    p_price: input.price === null ? null : Math.round(input.price * 100) / 100,
    p_items: input.items,
  });
  if (error) return { ok: false, error: packageError(error.message, "Não foi possível salvar o pacote.") };
  const r = (data ?? {}) as { remaining?: number; renewed?: string | null };

  revalidatePath(`/admin/clientes/${customerId}`);
  revalidatePath("/admin/agenda");
  if (r.renewed) revalidatePath("/admin");
  return { ok: true, remaining: Number(r.remaining ?? 0), renewed: !!r.renewed };
}

export async function changePackagePet(customerId: string, packageId: string, petId: string): Promise<Result> {
  await getEditorContext();
  const { error } = await createClient().rpc("change_package_pet", { p_package: packageId, p_pet: petId });
  if (error) {
    return {
      ok: false,
      error: error.message.includes("tutor") ? "Esse pet não é deste tutor." : packageError(error.message, "Não foi possível trocar o pet."),
    };
  }
  revalidatePath(`/admin/clientes/${customerId}`);
  revalidatePath("/admin/agenda");
  return { ok: true };
}

/** 100: data que a baixa tirou da agenda (cancelada ou só sem o serviço) */
export type FreedDate = { bookingId: string; date: string; time: string; mode: "cancelada" | "servico_removido" };

const freedOf = (f: { booking_id?: string; date?: string; time?: string; mode?: string } | null | undefined): FreedDate | null =>
  f?.booking_id && f.date
    ? { bookingId: f.booking_id, date: f.date, time: f.time ?? "", mode: f.mode === "servico_removido" ? "servico_removido" : "cancelada" }
    : null;

/**
 * 74: baixa manual de 1 sessão (usada fora da agenda).
 * 100: sem sessão livre, o banco tira o serviço da última data agendada (`freed`).
 */
export async function addPackageUsage(
  customerId: string,
  itemId: string,
  usedOn: string,
  note: string
): Promise<{ ok: true; id: string; renewed: boolean; freed: FreedDate | null } | { ok: false; error: string }> {
  await getEditorContext();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(usedOn)) return { ok: false, error: PACKAGE_ERRORS.DATA_INVALIDA };
  const clean = note.trim().slice(0, 200);
  const { data, error } = await createClient().rpc("package_usage_add", {
    p_item: itemId,
    p_used_on: usedOn,
    p_note: clean || null,
  });
  if (error) return { ok: false, error: packageError(error.message, "Não foi possível dar baixa.") };
  const r = (data ?? {}) as { id?: string; renewed?: string | null; cancelled?: Parameters<typeof freedOf>[0] };
  const freed = freedOf(r.cancelled);
  revalidatePath(`/admin/clientes/${customerId}`);
  if (r.renewed || freed) {
    revalidatePath("/admin/agenda");
    revalidatePath("/admin");
  }
  return { ok: true, id: String(r.id ?? ""), renewed: !!r.renewed, freed };
}

/** 74: devolve uma baixa manual; renewal = o que aconteceu com um ciclo já renovado */
export async function revertPackageUsage(
  customerId: string,
  usageId: string
): Promise<{ ok: true; renewal: "desfeita" | "mantida" | null; freed: FreedDate | null } | { ok: false; error: string }> {
  await getEditorContext();
  const { data, error } = await createClient().rpc("package_usage_revert", { p_usage: usageId });
  if (error) return { ok: false, error: packageError(error.message, "Não foi possível devolver a sessão.") };
  const r = (data ?? {}) as { renewal?: "desfeita" | "mantida" | null; freed?: Parameters<typeof freedOf>[0] };
  revalidatePath(`/admin/clientes/${customerId}`);
  if (r.renewal) {
    revalidatePath("/admin/agenda");
    revalidatePath("/admin");
  }
  // 100: a data que a baixa tirou NÃO volta sozinha (a tela avisa)
  return { ok: true, renewal: r.renewal ?? null, freed: freedOf(r.freed) };
}

/** 72/73: liga ou para a renovação automática do pacote */
export async function setPackageRenew(customerId: string, packageId: string, on: boolean): Promise<Result> {
  await getEditorContext();
  const { error } = await createClient().rpc("set_package_auto_renew", { p_package: packageId, p_on: on });
  if (error) return { ok: false, error: packageError(error.message, "Não foi possível mudar a renovação.") };
  revalidatePath(`/admin/clientes/${customerId}`);
  return { ok: true };
}

/** cancelFuture: cancela junto os agendamentos futuros do pacote (37_plano_fechado). */
export async function cancelPackage(
  customerId: string,
  packageId: string,
  cancelFuture: boolean
): Promise<{ ok: true; cancelled: number } | { ok: false; error: string }> {
  await getEditorContext();
  const supabase = createClient();
  const { data, error } = await supabase.rpc("cancel_customer_package", {
    p_package: packageId,
    p_cancel_future: cancelFuture,
  });
  if (error) return { ok: false, error: packageError(error.message, "Não foi possível cancelar o pacote.") };

  revalidatePath(`/admin/clientes/${customerId}`);
  if (Number(data ?? 0) > 0) {
    revalidatePath("/admin/agenda");
    revalidatePath("/admin");
  }
  return { ok: true, cancelled: Number(data ?? 0) };
}

// ---------------------------------------------------------------------
// Vender pacote a partir do agendamento manual da Agenda
// Acha o cliente pelo WhatsApp (ou cadastra com o nome digitado) e
// devolve o que o diálogo de venda precisa. Matriz e recepção, plano pago.
// ---------------------------------------------------------------------
export async function startPackageSale(input: {
  name: string;
  phone: string;
  /** código do país (45); ausente = Brasil */
  phoneCountry?: string;
}): Promise<
  | { ok: true; customerId: string; templates: SaleTemplate[]; professionals: SaleProfessional[]; renewEnabled: boolean }
  | { ok: false; error: string }
> {
  const { business, role } = await getEditorContext();
  if (role !== "owner" && role !== "reception") return { ok: false, error: "Só a matriz e a recepção vendem pacotes." };
  const plan = await getPlanContext(business.id);
  if (!allows(plan, "profissional")) return { ok: false, error: "Pacotes são um recurso dos planos Profissional e Equipe." };

  const parsed = parseCustomerPhone(input.phone, input.phoneCountry);
  if (!parsed) return { ok: false, error: phoneError(input.phoneCountry) };
  const { phone, country: phone_country } = parsed;
  const name = input.name.trim();

  const supabase = createClient();
  const { data: found } = await supabase
    .from("customers").select("id").eq("business_id", business.id)
    .eq("phone_country", phone_country).eq("phone", phone).maybeSingle();

  let customerId = found?.id as string | undefined;
  if (!customerId) {
    if (name.length < 2) return { ok: false, error: "Informe o nome do cliente." };
    const { data, error } = await supabase
      .from("customers").insert({ business_id: business.id, name, phone, phone_country }).select("id").single();
    if (error || !data) return { ok: false, error: "Não foi possível cadastrar o cliente." };
    customerId = data.id as string;
    revalidatePath("/admin/clientes");
  }

  const sale = await loadSaleOptions(supabase, business.id);
  if (sale.templates.length === 0) return { ok: false, error: "Nenhum modelo de pacote ativo. Crie um em Serviços → Pacotes." };
  return { ok: true, customerId, ...sale };
}
