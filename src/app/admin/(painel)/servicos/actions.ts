"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getEditorContext } from "@/lib/admin";
import { COAT_KEYS, PET_SIZES, type PetCostCell, type PetPriceCell } from "@/lib/pet-price";
import { PET_NICHE_ID } from "@/lib/pets";

type Result = { ok: true } | { ok: false; error: string };

export type ServiceInput = {
  id?: string;
  name: string;
  description: string;
  category: string;
  price: number;
  duration_min: number;
  return_after_days: number | null;
  /** 69: custo direto (só a matriz, a partir do Básico); undefined = não mexe */
  cost?: { material: number | null; other: number | null };
  /** pet: grade porte × pelagem (célula vazia = sem linha); undefined = não mexe */
  petPrices?: PetPriceCell[];
  /** 88: custo por porte × pelagem (só a matriz, a partir do Básico); undefined = não mexe */
  petCosts?: PetCostCell[];
  /** 84: tipo de tosa (só nicho pet); undefined = não mexe */
  grooming?: "higienica" | "completa" | null;
};

function refresh(slug: string) {
  revalidatePath("/admin/servicos");
  revalidatePath(`/v/${slug}`);
  revalidatePath("/espacos");
}

// ---------------------------------------------------------------------
// PARTE 1 — Criar / editar
// ---------------------------------------------------------------------
export async function saveService(input: ServiceInput): Promise<Result> {
  const { business } = await getEditorContext();
  const supabase = createClient();

  const name = input.name.trim();
  if (name.length < 2) return { ok: false, error: "Dê um nome ao serviço." };
  if (!(input.price >= 0)) return { ok: false, error: "Preço inválido." };
  if (!(input.duration_min >= 5 && input.duration_min <= 600)) return { ok: false, error: "Escolha a duração." };
  const ret = input.return_after_days;
  if (ret !== null && !(Number.isInteger(ret) && ret >= 1 && ret <= 365))
    return { ok: false, error: "O retorno deve ser entre 1 e 365 dias." };

  const row = {
    name,
    description: input.description.trim() || null,
    category: input.category.trim() || null,
    price: Math.round(input.price * 100) / 100,
    duration_min: input.duration_min,
    return_after_days: ret,
    // 84: tipo de tosa, só no nicho pet
    ...(business.subcategory === PET_NICHE_ID && input.grooming !== undefined
      ? { grooming: input.grooming === "higienica" || input.grooming === "completa" ? input.grooming : null }
      : {}),
  };

  let id = input.id;
  if (input.id) {
    const { error } = await supabase.from("services").update(row).eq("id", input.id).eq("business_id", business.id);
    if (error) return { ok: false, error: "Não foi possível salvar." };
  } else {
    // novo serviço entra no fim da lista
    const { data: last } = await supabase
      .from("services").select("sort_order").eq("business_id", business.id)
      .order("sort_order", { ascending: false }).limit(1).maybeSingle();
    const { data: created, error } = await supabase
      .from("services")
      .insert({ ...row, business_id: business.id, sort_order: (last?.sort_order ?? 0) + 1 })
      .select("id")
      .single();
    if (error || !created) return { ok: false, error: "Não foi possível criar o serviço." };
    id = created.id as string;
  }

  if (input.cost && id) {
    const c = await writeCost(id, input.cost.material, input.cost.other, null);
    if (!c.ok) {
      refresh(business.slug);
      return { ok: false, error: `Serviço salvo, mas o custo não: ${c.error}` };
    }
  }

  if (input.petPrices && id && business.subcategory === PET_NICHE_ID) {
    const p = await writePetPrices(business.id, id, input.petPrices);
    if (!p.ok) {
      refresh(business.slug);
      return { ok: false, error: `Serviço salvo, mas os preços por porte não: ${p.error}` };
    }
  }

  if (input.petCosts && id && business.subcategory === PET_NICHE_ID) {
    const c = await writePetCosts(id, input.petCosts);
    if (!c.ok) {
      refresh(business.slug);
      return { ok: false, error: `Serviço salvo, mas os custos por porte não: ${c.error}` };
    }
  }

  refresh(business.slug);
  return { ok: true };
}

// ---------------------------------------------------------------------
// Pet — Tempo e preço por porte × pelagem (service_pet_prices, 71/88; RLS: só a matriz grava)
// Linha = preço e/ou tempo (88: um dos dois basta). Grava a diferença: apaga a linha
// esvaziada, atualiza a que mudou, cria a nova.
// ---------------------------------------------------------------------
async function writePetPrices(businessId: string, serviceId: string, cells: PetPriceCell[]): Promise<Result> {
  const clean: { size: string; coat_key: string | null; price: number | null; duration_min: number | null }[] = [];
  for (const c of cells) {
    if (!PET_SIZES.includes(c.size) || (c.coat_key !== null && !COAT_KEYS.includes(c.coat_key))) {
      return { ok: false, error: "porte ou pelagem inválidos." };
    }
    const price = c.price ?? null;
    const dur = c.duration_min ?? null;
    if (price !== null && !(price >= 0 && price <= 99999.99)) return { ok: false, error: "confira os valores (de 0 a 99.999,99)." };
    if (dur !== null && !(Number.isInteger(dur) && dur >= 5 && dur <= 600)) {
      return { ok: false, error: "o tempo deve ser de 5 a 600 minutos." };
    }
    if (price === null && dur === null) continue;
    clean.push({ size: c.size, coat_key: c.coat_key, price: price === null ? null : Math.round(price * 100) / 100, duration_min: dur });
  }
  const key = (c: { size: string; coat_key: string | null }) => `${c.size}:${c.coat_key ?? "*"}`;
  if (new Set(clean.map(key)).size !== clean.length) return { ok: false, error: "há linhas repetidas." };

  const supabase = createClient();
  const { data: current, error: readErr } = await supabase
    .from("service_pet_prices")
    .select("id, size, coat_key, price, duration_min")
    .eq("service_id", serviceId)
    .eq("business_id", businessId);
  if (readErr) return { ok: false, error: "não foi possível ler os preços atuais." };
  type Row = { id: string; size: string; coat_key: string | null; price: number | string | null; duration_min: number | null };
  const now = new Map(((current ?? []) as Row[]).map((r) => [key(r), r]));
  const want = new Map(clean.map((c) => [key(c), c]));

  const gone = ((current ?? []) as Row[]).filter((r) => !want.has(key(r))).map((r) => r.id);
  if (gone.length) {
    const { error } = await supabase.from("service_pet_prices").delete().in("id", gone).eq("business_id", businessId);
    if (error) return { ok: false, error: "não foi possível apagar as linhas esvaziadas." };
  }
  for (const c of clean) {
    const old = now.get(key(c));
    const oldPrice = old?.price == null ? null : Number(old.price);
    if (old && oldPrice === c.price && (old.duration_min ?? null) === c.duration_min) continue;
    const { error } = old
      ? await supabase
          .from("service_pet_prices")
          .update({ price: c.price, duration_min: c.duration_min })
          .eq("id", old.id)
          .eq("business_id", businessId)
      : await supabase.from("service_pet_prices").insert({
          business_id: businessId, service_id: serviceId, size: c.size, coat_key: c.coat_key, price: c.price, duration_min: c.duration_min,
        });
    if (error) {
      // antes da migration 88 o preço não pode ficar vazio e o tempo não é usado
      return { ok: false, error: c.price === null ? "rode a migration 88 para gravar só o tempo." : "só a matriz pode mudar os preços por porte." };
    }
  }
  return { ok: true };
}

// 88: custo por porte × pelagem (save_service_pet_costs: só a matriz, a partir do Básico)
async function writePetCosts(serviceId: string, cells: PetCostCell[]): Promise<Result> {
  const clean: PetCostCell[] = [];
  for (const c of cells) {
    if (!PET_SIZES.includes(c.size) || (c.coat_key !== null && !COAT_KEYS.includes(c.coat_key))) {
      return { ok: false, error: "porte ou pelagem inválidos." };
    }
    if (!(c.cost >= 0 && c.cost <= 99999)) return { ok: false, error: "confira os custos (de 0 a 99.999)." };
    clean.push({ size: c.size, coat_key: c.coat_key, cost: Math.round(c.cost * 100) / 100 });
  }
  const supabase = createClient();
  const { error } = await supabase.rpc("save_service_pet_costs", { p_service: serviceId, p_cells: clean });
  if (error) {
    const k = Object.keys(COST_ERRORS).find((x) => error.message.includes(x));
    return { ok: false, error: k ? COST_ERRORS[k] : "não foi possível gravar os custos." };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------
// 69 — Custo direto do serviço/combo (save_service_cost: só a matriz, a partir do Básico)
// ---------------------------------------------------------------------
const COST_ERRORS: Record<string, string> = {
  PLANO_BASICO: "O custo do serviço é um recurso dos planos pagos, a partir do Básico.",
  SEM_PERMISSAO: "Só a matriz pode ver e mudar o custo dos serviços.",
  VALOR_INVALIDO: "Confira os valores do custo (de 0 a 99.999).",
  SO_COMBO: "Valor próprio de custo só vale para combo.",
  NAO_ENCONTRADO: "Serviço não encontrado.",
};

async function writeCost(serviceId: string, material: number | null, other: number | null, override: number | null): Promise<Result> {
  const supabase = createClient();
  const r2 = (n: number | null) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 100) / 100);
  const { error } = await supabase.rpc("save_service_cost", {
    p_service: serviceId,
    p_material: r2(material),
    p_other: r2(other),
    p_override: r2(override),
  });
  if (error) {
    const key = Object.keys(COST_ERRORS).find((k) => error.message.includes(k));
    return { ok: false, error: key ? COST_ERRORS[key] : "não foi possível gravar o custo." };
  }
  return { ok: true };
}

/** Grava só o custo (ex.: "Usar este custo no serviço", na Calculadora de preço) */
export async function saveServiceCost(input: { serviceId: string; material: number | null; other: number | null; override?: number | null }): Promise<Result> {
  const { business, role } = await getEditorContext();
  if (role !== "owner") return { ok: false, error: COST_ERRORS.SEM_PERMISSAO };
  const r = await writeCost(input.serviceId, input.material, input.other, input.override ?? null);
  if (!r.ok) return r;
  refresh(business.slug);
  revalidatePath("/admin/financeiro/preco");
  return { ok: true };
}

// ---------------------------------------------------------------------
// PARTE 2 — Chaves (ativo / agendamento online / catálogo)
// ---------------------------------------------------------------------
export async function toggleService(
  id: string,
  field: "active" | "bookable_online" | "show_in_catalog",
  value: boolean
): Promise<Result> {
  const { business } = await getEditorContext();
  const supabase = createClient();
  const { error } = await supabase.from("services").update({ [field]: value }).eq("id", id).eq("business_id", business.id);
  if (error) {
    return {
      ok: false,
      error: error.message.includes("COMBO_INCOMPLETO")
        ? "Esse combo precisa de pelo menos 2 serviços ativos. Edite o combo ou reative os serviços."
        : "Não foi possível atualizar.",
    };
  }
  refresh(business.slug);
  return { ok: true };
}

// ---------------------------------------------------------------------
// PARTE 3 — Excluir
// ---------------------------------------------------------------------
export async function deleteService(id: string): Promise<Result> {
  const { business } = await getEditorContext();
  const supabase = createClient();
  const { error } = await supabase.from("services").delete().eq("id", id).eq("business_id", business.id);
  if (error) return { ok: false, error: "Não foi possível excluir." };
  refresh(business.slug);
  return { ok: true };
}
// ---------------------------------------------------------------------
// PARTE 4 — Combos (regras no banco: save_combo, 32_combos.sql)
// Ativo / online / catálogo e excluir usam toggleService e deleteService.
// ---------------------------------------------------------------------
export type ComboInput = {
  id?: string;
  name: string;
  description: string;
  category: string;
  price: number;
  serviceIds: string[];
  /** 69: custo próprio do combo (null = soma dos serviços); undefined = não mexe */
  costOverride?: number | null;
};

const COMBO_ERRORS: Record<string, string> = {
  PLANO_PROFISSIONAL: "Combos são um recurso dos planos Profissional e Equipe.",
  PLANO_GRATIS: "Combos são um recurso dos planos Profissional e Equipe.",
  SEM_PERMISSAO: "Só o dono do espaço pode criar ou editar combos.",
  NOME_INVALIDO: "Dê um nome ao combo (2 a 80 letras).",
  QUANTIDADE_INVALIDA: "Escolha de 2 a 6 serviços diferentes.",
  SERVICOS_INVALIDOS: "Escolha só serviços ativos do espaço.",
  PRECO_INVALIDO: "Informe o preço especial.",
  PRECO_ACIMA: "O preço do combo não pode ser maior que o valor normal dos serviços.",
  DURACAO_MAXIMA: "A soma das durações passa de 10 horas.",
  NAO_ENCONTRADO: "Combo não encontrado.",
};

export async function saveCombo(input: ComboInput): Promise<Result> {
  const { business, role } = await getEditorContext();
  if (role !== "owner") return { ok: false, error: COMBO_ERRORS.SEM_PERMISSAO };
  if (!(input.price >= 0)) return { ok: false, error: COMBO_ERRORS.PRECO_INVALIDO };

  const supabase = createClient();
  const { data: comboId, error } = await supabase.rpc("save_combo", {
    p_business: business.id,
    p_id: input.id ?? null,
    p_name: input.name.trim(),
    p_description: input.description.trim() || null,
    p_category: input.category.trim() || null,
    p_price: Math.round(input.price * 100) / 100,
    p_service_ids: input.serviceIds,
  });
  if (error) {
    const key = Object.keys(COMBO_ERRORS).find((k) => error.message.includes(k));
    return { ok: false, error: key ? COMBO_ERRORS[key] : "Não foi possível salvar o combo." };
  }
  const savedId = (comboId as string | null) ?? input.id;
  if (input.costOverride !== undefined && savedId) {
    const c = await writeCost(savedId, null, null, input.costOverride);
    if (!c.ok) {
      refresh(business.slug);
      return { ok: false, error: `Combo salvo, mas o custo não: ${c.error}` };
    }
  }
  refresh(business.slug);
  return { ok: true };
}

// ---------------------------------------------------------------------
// Duração nova → agendamentos futuros (40_duracao_servico_futuros.sql)
// ---------------------------------------------------------------------
export type DurationImpact = {
  booking_id: string;
  booking_date: string;
  start_time: string;
  old_end: string;
  new_end: string | null;
  old_duration: number;
  new_duration: number;
  customer_name: string;
  professional_name: string;
  /** null = ok | "proximo" = passa do início do próximo horário | "meia_noite" */
  conflict: "proximo" | "meia_noite" | null;
  next_start: string | null;
  next_customer: string | null;
};

const DURATION_ERRORS: Record<string, string> = {
  SEM_PERMISSAO: "Só a matriz e a recepção podem atualizar os agendamentos.",
  DURACAO_INVALIDA: "Duração inválida.",
  NAO_ENCONTRADO: "Serviço não encontrado.",
};
const durationError = (message?: string) =>
  DURATION_ERRORS[Object.keys(DURATION_ERRORS).find((k) => message?.includes(k)) ?? ""];

/** Agendamentos futuros com esse serviço e o término que ficariam com a duração nova (só leitura) */
export async function previewDurationChange(
  serviceId: string,
  durationMin: number
): Promise<{ ok: true; items: DurationImpact[] } | { ok: false; error: string }> {
  await getEditorContext();
  const supabase = createClient();
  const { data, error } = await supabase.rpc("preview_service_duration_change", {
    p_service: serviceId,
    p_duration: durationMin,
  });
  if (error) return { ok: false, error: durationError(error.message) ?? "Não foi possível ver os agendamentos futuros." };
  return { ok: true, items: (data ?? []) as DurationImpact[] };
}

/** Por que o banco deixou um agendamento como estava */
export type DurationSkipReason = "CONFLITO" | "MEIA_NOITE" | "NAO_ENCONTRADO" | "ERRO";
export type DurationSkip = { id: string; reason: DurationSkipReason };

/** Aplica a duração nova nos agendamentos escolhidos (o banco confere de novo e pula conflitos) */
export async function applyDurationChange(
  serviceId: string,
  durationMin: number,
  bookingIds: string[]
): Promise<{ ok: true; updated: number; skipped: DurationSkip[] } | { ok: false; error: string }> {
  await getEditorContext();
  const supabase = createClient();
  const { data, error } = await supabase.rpc("apply_service_duration_change", {
    p_service: serviceId,
    p_duration: durationMin,
    p_booking_ids: bookingIds,
  });
  if (error) return { ok: false, error: durationError(error.message) ?? "Não foi possível atualizar os agendamentos." };
  const r = data as { updated: number; skipped: { id: string; reason: DurationSkipReason; detail?: string }[] | null };
  const skipped = (r.skipped ?? []).map(({ id, reason, detail }) => {
    if (reason === "ERRO") console.error("apply_service_duration_change", id, detail); // detalhe técnico só no log
    return { id, reason };
  });
  revalidatePath("/admin/agenda");
  revalidatePath("/admin");
  return { ok: true, updated: r.updated, skipped };
}
