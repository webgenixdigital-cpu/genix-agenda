// 84: busca de tutor pelo nome do pet e pets de cada tutor (nicho "Banho e tosa").
// SÓ SERVIDOR: recebe o cliente da sessão, então a RLS de pets vale
// (cada papel só vê os pets dos clientes que pode ver).
import type { createClient } from "@/lib/supabase/server";

type Client = ReturnType<typeof createClient>;

/** Tutores com algum pet ativo cujo nome bate com o padrão do ilike */
export async function customerIdsByPetName(supabase: Client, businessId: string, pattern: string, limit = 50) {
  const { data } = await supabase
    .from("pets")
    .select("customer_id")
    .eq("business_id", businessId)
    .eq("active", true)
    .ilike("name", pattern)
    .limit(limit);
  return Array.from(new Set((data ?? []).map((p) => p.customer_id as string)));
}

/** Pets ativos de cada tutor, por nome: “Maria (Thor, Mel)” */
export async function petNamesByCustomer(supabase: Client, businessId: string, customerIds: string[]) {
  const out = new Map<string, string[]>();
  if (customerIds.length === 0) return out;
  // lista grande (tela Clientes, até 300): sem o filtro por id, para não estourar o tamanho da URL
  let q = supabase.from("pets").select("customer_id, name").eq("business_id", businessId).eq("active", true);
  if (customerIds.length <= 60) q = q.in("customer_id", customerIds);
  const { data } = await q.order("name").limit(3000);
  const wanted = new Set(customerIds);
  for (const p of (data ?? []).filter((p) => wanted.has(p.customer_id as string))) out.set(p.customer_id as string, [...(out.get(p.customer_id as string) ?? []), p.name as string]);
  return out;
}
