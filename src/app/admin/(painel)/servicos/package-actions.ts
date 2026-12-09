"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getEditorContext } from "@/lib/admin";
import { allows, getPlanContext } from "@/lib/plan";
import { COAT_KEYS, PET_SIZES, type CoatKey, type PetSize } from "@/lib/pet-price";

type Result = { ok: true } | { ok: false; error: string };

export type PackageTemplateItem = { service_id: string; sessions: number };

export type PackageTemplateInput = {
  id?: string;
  name: string;
  price: number;
  validity_days: number | null;
  /** 37_plano_fechado: 1 a 6 serviços, cada um com a quantidade de sessões */
  items: PackageTemplateItem[];
  /** 72: “Renovar automaticamente” (undefined = não mexe; só com a chave do espaço ligada) */
  auto_renew?: boolean;
  /** 89: “Para qual porte” (pet; undefined = não mexe; null = qualquer porte) */
  pet_size?: PetSize | null;
  pet_coat?: CoatKey | null;
};

const ONLY_OWNER = "Somente a matriz pode gerenciar os pacotes.";
const FULL_ONLY = "Pacotes são um recurso dos planos Profissional e Equipe.";

// erros de save_package_template (37_plano_fechado.sql)
const TEMPLATE_ERRORS: Record<string, string> = {
  SEM_PERMISSAO: ONLY_OWNER,
  PLANO_PROFISSIONAL: FULL_ONLY,
  PLANO_GRATIS: FULL_ONLY,
  NOME_INVALIDO: "Dê um nome ao pacote (2 a 80 letras).",
  QUANTIDADE_INVALIDA: "Escolha de 1 a 6 serviços diferentes.",
  SESSOES_INVALIDAS: "Cada serviço precisa de pelo menos 1 sessão, e o pacote pode ter até 100 sessões no total.",
  SERVICOS_INVALIDOS: "Escolha só serviços ativos (combos não entram em pacote).",
  PRECO_INVALIDO: "Preço inválido.",
  VALIDADE_INVALIDA: "A validade deve ser entre 1 e 730 dias.",
  NAO_ENCONTRADO: "Esse pacote não existe mais.",
};

// ---------------------------------------------------------------------
// PARTE 1 — Criar / editar modelo de pacote (regras no banco: save_package_template)
// ---------------------------------------------------------------------
export async function savePackageTemplate(input: PackageTemplateInput): Promise<Result> {
  const { business, role } = await getEditorContext();
  if (role !== "owner") return { ok: false, error: ONLY_OWNER };
  if (!allows(await getPlanContext(business.id), "profissional")) return { ok: false, error: FULL_ONLY };

  const name = input.name.trim();
  if (name.length < 2) return { ok: false, error: TEMPLATE_ERRORS.NOME_INVALIDO };
  const items = input.items.filter((i) => i.service_id);
  if (items.length < 1 || items.length > 6 || new Set(items.map((i) => i.service_id)).size !== items.length)
    return { ok: false, error: TEMPLATE_ERRORS.QUANTIDADE_INVALIDA };
  const total = items.reduce((s, i) => s + i.sessions, 0);
  if (items.some((i) => !Number.isInteger(i.sessions) || i.sessions < 1) || total > 100)
    return { ok: false, error: TEMPLATE_ERRORS.SESSOES_INVALIDAS };
  if (!(input.price >= 0)) return { ok: false, error: TEMPLATE_ERRORS.PRECO_INVALIDO };
  const days = input.validity_days;
  if (days !== null && !(Number.isInteger(days) && days >= 1 && days <= 730))
    return { ok: false, error: TEMPLATE_ERRORS.VALIDADE_INVALIDA };

  const supabase = createClient();
  const { data: savedId, error } = await supabase.rpc("save_package_template", {
    p_business: business.id,
    p_id: input.id ?? null,
    p_name: name.slice(0, 80),
    p_price: Math.round(input.price * 100) / 100,
    p_validity_days: days,
    p_items: items.map((i) => ({ service_id: i.service_id, sessions: i.sessions })),
  });
  if (error) {
    const key = Object.keys(TEMPLATE_ERRORS).find((k) => error.message.includes(k));
    return { ok: false, error: (key && TEMPLATE_ERRORS[key]) || "Não foi possível salvar o pacote." };
  }

  // 72: padrão da renovação automática (o banco confere a chave do espaço e o plano)
  if (typeof input.auto_renew === "boolean" && savedId) {
    const { error: renewError } = await supabase.rpc("set_template_auto_renew", {
      p_template: savedId as string,
      p_on: input.auto_renew,
    });
    if (renewError) {
      revalidatePath("/admin/servicos");
      return {
        ok: false,
        error: renewError.message.includes("RENOVACAO_DESLIGADA")
          ? "Pacote salvo, mas a renovação automática está desligada em Configurações."
          : "Pacote salvo, mas não foi possível gravar a renovação automática.",
      };
    }
  }

  // 89: “Para qual porte” (só pet; o banco confere matriz e plano)
  if (input.pet_size !== undefined && savedId) {
    const size = input.pet_size && PET_SIZES.includes(input.pet_size) ? input.pet_size : null;
    const coat = size && input.pet_coat && COAT_KEYS.includes(input.pet_coat) ? input.pet_coat : null;
    const { error: vErr } = await supabase.rpc("set_template_variant", { p_template: savedId as string, p_size: size, p_coat: coat });
    if (vErr) {
      revalidatePath("/admin/servicos");
      return { ok: false, error: "Pacote salvo, mas não foi possível gravar o porte. Tente de novo." };
    }
  }

  revalidatePath("/admin/servicos");
  return { ok: true };
}

// ---------------------------------------------------------------------
// PARTE 2 — Ativar / desativar (pacotes já vendidos não mudam)
// ---------------------------------------------------------------------
export async function togglePackageTemplate(id: string, active: boolean): Promise<Result> {
  const { business, role } = await getEditorContext();
  if (role !== "owner") return { ok: false, error: ONLY_OWNER };
  if (!allows(await getPlanContext(business.id), "profissional")) return { ok: false, error: FULL_ONLY };

  const supabase = createClient();
  const { error } = await supabase.from("package_templates").update({ active }).eq("id", id).eq("business_id", business.id);
  if (error) return { ok: false, error: "Não foi possível atualizar." };
  revalidatePath("/admin/servicos");
  return { ok: true };
}

// ---------------------------------------------------------------------
// PARTE 3 — Excluir modelo (pacotes vendidos ficam, com o snapshot)
// ---------------------------------------------------------------------
export async function deletePackageTemplate(id: string): Promise<Result> {
  const { business, role } = await getEditorContext();
  if (role !== "owner") return { ok: false, error: ONLY_OWNER };
  if (!allows(await getPlanContext(business.id), "profissional")) return { ok: false, error: FULL_ONLY };

  const supabase = createClient();
  const { error } = await supabase.from("package_templates").delete().eq("id", id).eq("business_id", business.id);
  if (error) return { ok: false, error: "Não foi possível excluir." };
  revalidatePath("/admin/servicos");
  return { ok: true };
}
