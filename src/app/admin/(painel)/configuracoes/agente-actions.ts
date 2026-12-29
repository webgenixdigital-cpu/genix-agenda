"use server";

// Agente do WhatsApp (109): grava o que o sistema não sabe e o que já foi colado
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getEditorContext } from "@/lib/admin";
import { parseAgentAnswers, type AgentAnswers } from "@/lib/agente-whatsapp";

type Result = { ok: true } | { ok: false; error: string };

const NOT_OWNER = "Somente o dono do espaço pode alterar as configurações.";
const FAILED = "Não foi possível salvar. Tente de novo.";

export async function saveAgentAnswers(input: AgentAnswers): Promise<Result> {
  const { business, role } = await getEditorContext();
  if (role !== "owner") return { ok: false, error: NOT_OWNER };
  const answers = parseAgentAnswers(input);
  answers.extras = answers.extras.filter((e) => e.q.trim() || e.a.trim());
  if (answers.extras.some((e) => !e.q.trim() || !e.a.trim())) return { ok: false, error: "Complete a pergunta e a resposta, ou remova a que ficou pela metade." };
  const { error } = await createClient().from("whatsapp_agent_profiles").upsert({ business_id: business.id, answers }, { onConflict: "business_id" });
  if (error) return { ok: false, error: FAILED };
  revalidatePath("/admin/configuracoes", "layout");
  return { ok: true };
}

export async function saveAgentPasted(input: Record<string, string>): Promise<Result> {
  const { business, role } = await getEditorContext();
  if (role !== "owner") return { ok: false, error: NOT_OWNER };
  const pasted = Object.fromEntries(
    Object.entries(input && typeof input === "object" ? input : {})
      .filter(([k, v]) => /^[a-z0-9-]{1,60}$/.test(k) && typeof v === "string" && /^[a-z0-9]{1,8}$/.test(v))
      .slice(0, 500)
  );
  const { error } = await createClient().from("whatsapp_agent_profiles").upsert({ business_id: business.id, pasted }, { onConflict: "business_id" });
  return error ? { ok: false, error: FAILED } : { ok: true };
}
