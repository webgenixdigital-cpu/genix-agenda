"use server";

import { addressColumns, addressProblem, type AddressValue } from "@/lib/address";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getEditorContext } from "@/lib/admin";
import {
  PET_BEHAVIORS,
  PET_COAT_CONDITIONS,
  PET_NICHE_ID,
  PET_SEXES,
  PET_SPECIES,
  petIncomplete,
  petSizeCoatProblem,
  type PetInput,
} from "@/lib/pets";

type Result = { ok: true; id?: string } | { ok: false; error: string };

/** 63: só espaços do nicho "Banho e tosa" usam pets. Campos de saúde nunca são gravados (regra §4). */
function validate(input: PetInput) {
  if (input.name.trim().length < 1) return "Informe o nome do pet.";
  if (input.name.length > 60) return "Nome: no máximo 60 caracteres.";
  if (!PET_SPECIES.some((s) => s.value === input.species)) return "Espécie inválida.";
  if (input.sex && !PET_SEXES.some((s) => s.value === input.sex)) return "Sexo inválido.";
  // 90: porte e pelagem obrigatórios (definem o valor e o tempo do serviço)
  const sizeCoat = petSizeCoatProblem(input.size, input.coatType);
  if (sizeCoat) return sizeCoat;
  if (input.coatCondition && !PET_COAT_CONDITIONS.includes(input.coatCondition)) return "Estado da pelagem inválido.";
  if (input.behavior.some((b) => !PET_BEHAVIORS.includes(b))) return "Comportamento inválido.";
  if (input.weightKg.trim()) {
    const w = Number(input.weightKg.replace(",", "."));
    if (!Number.isFinite(w) || w <= 0 || w > 150) return "Peso inválido (em kg, ex.: 8,5).";
  }
  if (input.birthDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.birthDate)) return "Data de nascimento inválida.";
  if (input.fixedNotes.length > 500) return "Observações: no máximo 500 caracteres.";
  return null;
}

function columns(input: PetInput) {
  return {
    name: input.name.trim(),
    species: input.species,
    breed: input.breed.trim().slice(0, 60) || null,
    sex: input.sex || null,
    birth_date: input.birthDate || null,
    size: input.size || null,
    weight_kg: input.weightKg.trim() ? Number(input.weightKg.replace(",", ".")) : null,
    coat_type: input.coatType || null,
    coat_condition: input.coatCondition || null,
    neutered: input.neutered === "" ? null : input.neutered === "sim",
    behavior: input.behavior,
    fixed_notes: input.fixedNotes.trim() || null,
  };
}

// ---------------------------------------------------------------------
// PARTE 1 — Cadastrar e editar (matriz, recepção e profissional; o RLS confere)
// ---------------------------------------------------------------------
export async function savePet(customerId: string, petId: string | null, input: PetInput): Promise<Result> {
  const { business, role } = await getEditorContext();
  if (business.subcategory !== PET_NICHE_ID) return { ok: false, error: "Pets só estão disponíveis para banho e tosa." };
  if (role !== "owner" && role !== "reception" && role !== "staff") return { ok: false, error: "Sem permissão para editar pets." };
  const err = validate(input);
  if (err) return { ok: false, error: err };

  const supabase = createClient();
  const query = petId
    ? supabase.from("pets").update(columns(input)).eq("id", petId).eq("business_id", business.id).eq("customer_id", customerId)
    : supabase.from("pets").insert({ ...columns(input), business_id: business.id, customer_id: customerId });
  const { data, error } = await query.select("id").maybeSingle();

  if (error?.message.includes("PET_PORTE_OBRIGATORIO")) return { ok: false, error: "Informe o porte e o tipo de pelagem do pet." };
  if (error || !data) return { ok: false, error: "Não foi possível salvar o pet. Tente de novo." };
  revalidatePath(`/admin/clientes/${customerId}`);
  return { ok: true, id: data.id };
}

/** 90: completa porte e pelagem de um pet antigo (Novo agendamento, Vender pacote) sem abrir a ficha */
export async function completePet(
  petId: string,
  size: string,
  coatType: string
): Promise<{ ok: true; size: string; coatType: string } | { ok: false; error: string }> {
  const { business, role } = await getEditorContext();
  if (business.subcategory !== PET_NICHE_ID) return { ok: false, error: "Pets só estão disponíveis para banho e tosa." };
  if (role !== "owner" && role !== "reception" && role !== "staff") return { ok: false, error: "Sem permissão para editar pets." };
  const problem = petSizeCoatProblem(size, coatType);
  if (problem) return { ok: false, error: problem };
  const supabase = createClient();
  const { data, error } = await supabase
    .from("pets")
    .update({ size, coat_type: coatType })
    .eq("id", petId)
    .eq("business_id", business.id)
    .select("id, customer_id")
    .maybeSingle();
  if (error || !data) return { ok: false, error: "Não foi possível salvar o porte e a pelagem. Tente de novo." };
  revalidatePath(`/admin/clientes/${data.customer_id}`);
  return { ok: true, size, coatType };
}

// ---------------------------------------------------------------------
// PARTE 2 — Arquivar (não apaga o histórico; qualquer editor) e excluir (só a matriz)
// ---------------------------------------------------------------------
export async function archivePet(customerId: string, petId: string): Promise<Result> {
  const { business } = await getEditorContext();
  const supabase = createClient();
  const { data, error } = await supabase
    .from("pets")
    .update({ active: false })
    .eq("id", petId)
    .eq("business_id", business.id)
    .eq("customer_id", customerId)
    .select("id")
    .maybeSingle();
  if (error || !data) return { ok: false, error: "Não foi possível arquivar o pet." };
  revalidatePath(`/admin/clientes/${customerId}`);
  return { ok: true };
}

export async function deletePet(customerId: string, petId: string): Promise<Result> {
  const { business, role } = await getEditorContext();
  if (role !== "owner") return { ok: false, error: "Só a matriz pode excluir um pet." };
  const supabase = createClient();
  const { error, count } = await supabase
    .from("pets")
    .delete({ count: "exact" })
    .eq("id", petId)
    .eq("business_id", business.id)
    .eq("customer_id", customerId);
  if (error || !count) return { ok: false, error: "Não foi possível excluir o pet." };
  revalidatePath(`/admin/clientes/${customerId}`);
  return { ok: true };
}

/** true só com certeza: o tutor não tem outro pet (nem arquivado), agendamento ou pacote */
async function tutorHasOnlyThisPet(businessId: string, customerId: string, petId: string): Promise<boolean> {
  const supabase = createClient();
  const [pets, bookings, packages] = await Promise.all([
    supabase.from("pets").select("id").eq("business_id", businessId).eq("customer_id", customerId).neq("id", petId).limit(1),
    supabase.from("bookings").select("id").eq("business_id", businessId).eq("customer_id", customerId).limit(1),
    supabase.from("customer_packages").select("id").eq("business_id", businessId).eq("customer_id", customerId).limit(1),
  ]);
  if (pets.error || bookings.error || packages.error) return false;
  return pets.data.length === 0 && bookings.data.length === 0 && packages.data.length === 0;
}

/** Antes da confirmação: dá para oferecer a exclusão do tutor junto? (só leitura) */
export async function canRemoveTutorToo(petId: string): Promise<boolean> {
  const { business, role } = await getEditorContext();
  if (role !== "owner" || business.subcategory !== PET_NICHE_ID) return false;
  const { data: pet } = await createClient()
    .from("pets").select("customer_id").eq("id", petId).eq("business_id", business.id).maybeSingle();
  return !!pet && tutorHasOnlyThisPet(business.id, pet.customer_id, petId);
}

/**
 * “Excluir” da lista de pets incompletos (só a matriz).
 * O tutor só sai com `withTutor` e se não tiver mais nada (conferido de novo aqui); senão, nada é apagado.
 * Agendamento em aberto ou pacote com sessões = recusa. Com histórico = arquiva, porque apagar
 * tiraria o nome do pet dos atendimentos e pacotes (pet_id é "on delete set null"). Sem nada = apaga.
 */
export async function removeIncompletePet(
  petId: string,
  withTutor = false
): Promise<{ ok: true; mode: "excluido" | "arquivado" | "com_tutor" } | { ok: false; error: string }> {
  const { business, role } = await getEditorContext();
  if (business.subcategory !== PET_NICHE_ID) return { ok: false, error: "Pets só estão disponíveis para banho e tosa." };
  if (role !== "owner") return { ok: false, error: "Só a matriz pode excluir um pet." };
  const failed = { ok: false as const, error: "Não foi possível excluir o pet. Tente de novo." };
  const supabase = createClient();

  const { data: pet, error: petError } = await supabase
    .from("pets").select("id, customer_id, size, coat_type")
    .eq("id", petId).eq("business_id", business.id).eq("active", true).maybeSingle();
  if (petError) return failed;
  if (!pet) return { ok: false, error: "Este pet já saiu da lista. Atualize a página." };
  if (!petIncomplete(pet)) return { ok: false, error: "Este pet já foi completado. Para excluir, use a ficha do tutor." };

  if (withTutor) {
    if (!(await tutorHasOnlyThisPet(business.id, pet.customer_id, petId))) {
      return { ok: false, error: "Este tutor tem outro pet, atendimento ou pacote. Nada foi excluído; tente de novo só com o pet." };
    }
    // O pet sai junto (pets.customer_id é "on delete cascade"): uma operação só
    const { error, count } = await supabase
      .from("customers").delete({ count: "exact" }).eq("id", pet.customer_id).eq("business_id", business.id);
    if (error || !count) return failed;
    revalidatePath("/admin/clientes");
    return { ok: true, mode: "com_tutor" };
  }

  const [bookings, open, packages] = await Promise.all([
    supabase.from("bookings").select("id").eq("business_id", business.id).eq("pet_id", petId).limit(1),
    supabase.from("bookings").select("id").eq("business_id", business.id).eq("pet_id", petId)
      .in("status", ["pending", "confirmed"]).limit(1),
    supabase.from("customer_packages").select("id").eq("business_id", business.id).eq("pet_id", petId),
  ]);
  // Sem certeza do que está ligado ao pet, não apaga nada
  if (bookings.error || open.error || packages.error) return failed;
  if (open.data.length > 0) {
    return { ok: false, error: "Este pet tem agendamento em aberto. Conclua ou cancele antes de excluir." };
  }
  if (packages.data.length > 0) {
    const active = await supabase
      .from("customer_package_balance").select("id")
      .in("id", packages.data.map((p) => p.id)).eq("effective_status", "active").limit(1);
    if (active.error) return failed;
    if (active.data.length > 0) {
      return { ok: false, error: "Este pet tem pacote com sessões a usar. Cancele o pacote na ficha do tutor antes de excluir." };
    }
  }

  const keep = bookings.data.length > 0 || packages.data.length > 0;
  const r = keep ? await archivePet(pet.customer_id, petId) : await deletePet(pet.customer_id, petId);
  if (!r.ok) return failed;
  revalidatePath("/admin/clientes");
  return { ok: true, mode: keep ? "arquivado" : "excluido" };
}

// ---------------------------------------------------------------------
// PARTE 3 — Endereço do tutor para o leva e traz (4a)
// ---------------------------------------------------------------------
export async function updateTutorAddress(
  customerId: string,
  input: { address: AddressValue; altContact: string }
): Promise<Result> {
  const { business, role } = await getEditorContext();
  if (business.subcategory !== PET_NICHE_ID) return { ok: false, error: "Disponível só para banho e tosa." };
  if (role !== "owner" && role !== "reception" && role !== "staff") return { ok: false, error: "Sem permissão para editar o endereço." };
  // 85: endereço em partes (o banco monta o texto que o motorista lê)
  const problem = addressProblem(input.address, false);
  if (problem) return { ok: false, error: problem };
  if (input.altContact.length > 120) return { ok: false, error: "Texto muito longo." };
  const supabase = createClient();
  const { data, error } = await supabase
    .from("customers")
    .update({
      ...addressColumns(input.address),
      alt_contact: input.altContact.trim() || null,
    })
    .eq("id", customerId)
    .eq("business_id", business.id)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    return { ok: false, error: error?.message.includes("BAIRRO_INVALIDO") ? "Esse bairro não é deste espaço." : "Não foi possível salvar o endereço." };
  }
  revalidatePath(`/admin/clientes/${customerId}`);
  return { ok: true };
}
