// Primeiro acesso com a Nix (Início, período grátis no nível Assistente). SÓ SERVIDOR.
// Quatro passos, cada um marcado só quando acontece de verdade:
//   • serviços: existe serviço ativo;
//   • agendar: um agendamento proposto pela Nix foi confirmado (nix_audit_log, só a matriz lê);
//   • dia e voz: a rota /api/nix anota em businesses.onboarding depois de responder.
// Tudo com a sessão de quem está logado (RLS); nada de service role.
import { NIX_FIRST_STEPS } from "@/content/nix";
import { addDaysISO, todayInZone } from "@/lib/dates";
import { markOnboardingFlags } from "@/lib/onboarding";
import { PET_NICHE_ID } from "@/lib/pets";
import { createClient } from "@/lib/supabase/server";
import type { ToolName } from "./tools";

/** consultas que valem como “perguntou sobre o dia” */
const DAY_TOOLS: ReadonlySet<string> = new Set<ToolName>(["resumo_do_dia", "consultar_agenda"]);
/** até quantos dias à frente procurar um horário livre para o exemplo */
const SEARCH_DAYS = 7;
const PREFERRED_TIME = "10:00";

type BusinessLike = {
  id: string;
  timezone?: string | null;
  subcategory?: string | null;
  onboarding?: Record<string, boolean> | null;
};

export type NixStepKey = "servicos" | "agendar" | "dia" | "voz";
export type NixFirstStep = {
  key: NixStepKey;
  done: boolean;
  /** falta algo antes (ex.: agendar sem serviço): mostra o passo sem botão */
  blocked?: boolean;
  /** pedido já escrito, a pessoa completa e envia */
  rascunho?: string;
  /** pergunta enviada no toque */
  pergunta?: string;
  /** banho e tosa sem pet completo: primeiro o cadastro */
  petHref?: string;
};
export type NixFirstSteps = { steps: NixFirstStep[]; doneCount: number };

/** “amanhã” ou “na segunda-feira, 28/12” (data ISO do espaço, sem fuso) */
export function dayText(iso: string, today: string) {
  if (iso === today) return "hoje";
  if (iso === addDaysISO(today, 1)) return "amanhã";
  const d = new Date(`${iso}T12:00:00Z`);
  const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" }).format(d);
  const article = d.getUTCDay() === 0 || d.getUTCDay() === 6 ? "no" : "na";
  return `${article} ${weekday}, ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/** Primeiro dia (de amanhã em diante) com horário livre para o serviço: 10:00 ou o primeiro do dia */
async function freeSlot(db: ReturnType<typeof createClient>, businessId: string, serviceId: string, today: string, petId: string | null) {
  for (let i = 1; i <= SEARCH_DAYS; i++) {
    const date = addDaysISO(today, i);
    const { data, error } = await db.rpc("manual_booking_slots", {
      p_business: businessId,
      p_service: serviceId,
      p_date: date,
      p_time: null,
      ...(petId ? { p_pet: petId } : {}),
    });
    if (error) return null;
    const times = ((data ?? []) as { slot_time: string }[]).map((s) => s.slot_time.slice(0, 5));
    if (times.length) return { date, time: times.includes(PREFERRED_TIME) ? PREFERRED_TIME : times[0] };
  }
  return null;
}

export async function loadNixFirstSteps(business: BusinessLike, voice: boolean): Promise<NixFirstSteps> {
  const db = createClient();
  const today = todayInZone(business.timezone);
  const flags = business.onboarding ?? {};
  const isPet = business.subcategory === PET_NICHE_ID;

  const [{ data: service }, { count: booked }, { data: next }, { data: petRow }] = await Promise.all([
    db.from("services").select("id, name").eq("business_id", business.id).eq("active", true).neq("kind", "combo").order("sort_order").limit(1).maybeSingle(),
    db.from("nix_audit_log").select("id", { count: "exact", head: true })
      .eq("business_id", business.id).eq("tool", "propor_agendamento").eq("kind", "executada"),
    db.from("bookings").select("booking_date").eq("business_id", business.id).in("status", ["pending", "confirmed"])
      .gt("booking_date", today).order("booking_date").limit(1).maybeSingle(),
    isPet
      ? db.from("pets").select("id, name, customer:customers(name)").eq("business_id", business.id).eq("active", true)
          .not("size", "is", null).not("coat_type", "is", null).order("created_at").limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const pet = petRow as unknown as { id: string; name: string; customer: { name: string } | null } | null;

  const agendar: NixFirstStep = { key: "agendar", done: (booked ?? 0) > 0 };
  if (!agendar.done) {
    if (!service) agendar.blocked = true;
    else if (isPet && !pet) agendar.petHref = "/admin/clientes?novo=1";
    else {
      const slot = await freeSlot(db, business.id, service.id, today, pet?.id ?? null);
      const when = slot ? `${dayText(slot.date, today)} às ${slot.time}` : null;
      agendar.rascunho = pet
        ? NIX_FIRST_STEPS.rascunhoPet(service.name, pet.name, pet.customer?.name ?? null, when)
        : NIX_FIRST_STEPS.rascunho(service.name, when);
    }
  }

  const steps: NixFirstStep[] = [
    { key: "servicos", done: !!service },
    agendar,
    { key: "dia", done: !!flags.nix_dia, pergunta: NIX_FIRST_STEPS.pergunta(dayText(next?.booking_date ?? addDaysISO(today, 1), today)) },
  ];
  if (voice) steps.push({ key: "voz", done: !!flags.nix_voz });
  return { steps, doneCount: steps.filter((s) => s.done).length };
}

/**
 * Chamado pela rota da Nix depois de uma resposta boa: anota “perguntou sobre o dia” e “falou por voz”.
 * Só grava o que ainda falta (no máximo uma vez por passo) e nunca atrapalha a resposta.
 */
export async function markNixFirstSteps(business: BusinessLike, r: { tools: string[]; proposals: number; voice: boolean }) {
  const flags = business.onboarding ?? {};
  if (flags.nix_passos) return;
  const keys: string[] = [];
  if (!flags.nix_dia && r.proposals === 0 && r.tools.some((t) => DAY_TOOLS.has(t))) keys.push("nix_dia");
  if (!flags.nix_voz && r.voice) keys.push("nix_voz");
  if (!keys.length) return;
  try {
    const { error } = await markOnboardingFlags(createClient(), business.id, keys);
    if (error) console.error("[nix] primeiros passos", error.message);
  } catch (e) {
    console.error("[nix] primeiros passos", e instanceof Error ? e.message : e);
  }
}
