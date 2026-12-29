// Agente do WhatsApp (109): lê os dados do espaço para os textos. SOMENTE NO SERVIDOR.
// Mesmas regras da vitrine (lib/nix/vitrine.ts e /v/[slug]): só serviço ativo, combo e agendamento
// online a partir do Profissional, profissional acima do teto fora. Usa a sessão (RLS vale).
import { createClient } from "@/lib/supabase/server";
import { allows, getPlanContext } from "@/lib/plan";
import { getNixAtendente } from "@/lib/addons";
import { nixEnabled } from "@/lib/nix/access";
import { isConfirmMode } from "@/lib/confirm-mode";
import { brl, duration, maskPhone, WEEKDAYS } from "@/lib/format";
import { getActiveNiches } from "@/lib/niches";
import { PET_NICHE_ID } from "@/lib/pets";
import { segmentLabel } from "@/lib/segments";
import { dayRanges, shortHour } from "@/lib/settings-summary";
import { vitrineUrl } from "@/lib/vitrine-url";
import { loadDistricts } from "@/lib/address";
import { parseAgentAnswers, type AgentAnswers, type AgentSource } from "@/lib/agente-whatsapp";

const CLOSURE_DAYS = 120;
const WEEK = [1, 2, 3, 4, 5, 6, 0];

type SvcRow = { id: string; name: string; description: string | null; category: string | null; price: number; duration_min: number; kind: string | null };
type ProRow = { id: string; name: string; role: string | null; specialties: string[] | null; professional_services: { service_id: string }[] | null };
type BlockRow = { date_start: string; date_end: string; time_start: string | null; time_end: string | null; recurring: boolean; weekdays: number[] };
type PackRow = { id: string; name: string; price: number; validity_days: number | null; package_template_items: { service_id: string; sessions: number; position: number }[] | null };

export async function loadAgentSource(businessId: string, role: string): Promise<AgentSource | null> {
  const db = createClient();
  const { data: b } = await db.from("businesses").select("*").eq("id", businessId).maybeSingle();
  if (!b) return null;
  const tz = b.timezone || "America/Sao_Paulo";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  const limit = new Date(`${today}T12:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + CLOSURE_DAYS);
  const pet = b.subcategory === PET_NICHE_ID;

  const [plan, niches, svcRes, proRes, hourRes, blockRes, packRes, comboRes, petRes, infoRes, districts, nix] = await Promise.all([
    getPlanContext(businessId),
    getActiveNiches(),
    db.from("services").select("id, name, description, category, price, duration_min, kind").eq("business_id", businessId).eq("active", true).order("sort_order"),
    db.from("professionals").select("id, name, role, specialties, professional_services(service_id)").eq("business_id", businessId).eq("active", true).order("sort_order"),
    db.from("business_hours").select("weekday, open_time, close_time, closed").eq("business_id", businessId),
    // só bloqueio da equipe toda; o motivo nem é lido
    db.from("schedule_blocks").select("date_start, date_end, time_start, time_end, recurring, weekdays")
      .eq("business_id", businessId).is("professional_id", null).gte("date_end", today).lte("date_start", limit.toISOString().slice(0, 10)).order("date_start"),
    db.from("package_templates").select("id, name, price, validity_days, package_template_items(service_id, sessions, position)").eq("business_id", businessId).eq("active", true).order("sort_order"),
    db.from("combo_items").select("combo_id, service_id, position").eq("business_id", businessId).order("position"),
    pet ? db.from("service_pet_prices").select("service_id, price").eq("business_id", businessId) : Promise.resolve({ data: [] }),
    db.rpc("public_plan_info", { p_slug: b.slug }),
    pet ? loadDistricts(db, businessId) : Promise.resolve([]),
    role === "owner" ? getNixAtendente(businessId) : null,
  ]);

  const pro = allows(plan, "profissional");
  const blocked = ((infoRes.data ?? {}) as { blocked_professional_ids?: string[] }).blocked_professional_ids ?? [];
  const rows = (svcRes.data ?? []) as SvcRow[];
  const nameOf = new Map(rows.map((s) => [s.id, s.name]));
  const pros = ((proRes.data ?? []) as unknown as ProRow[]).filter((p) => !blocked.includes(p.id));
  const does = (p: ProRow, id: string) => (p.professional_services ?? []).some((l) => l.service_id === id);

  const minPet = new Map<string, number>();
  for (const r of (petRes.data ?? []) as { service_id: string; price: number | null }[]) {
    if (r.price != null) minPet.set(r.service_id, Math.min(Number(r.price), minPet.get(r.service_id) ?? Infinity));
  }
  const priceLabel = (s: SvcRow) => {
    const base = Number(s.price);
    const m = minPet.get(s.id);
    if (m != null) return `a partir de ${brl(base > 0 ? Math.min(base, m) : m)}, conforme o porte e a pelagem`;
    return base > 0 ? brl(base) : "sob consulta";
  };

  const services = rows.filter((s) => s.kind !== "combo" || pro).map((s) => {
    const ids = s.kind === "combo" ? ((comboRes.data ?? []) as { combo_id: string; service_id: string }[]).filter((i) => i.combo_id === s.id).map((i) => i.service_id) : [];
    const who = pros.filter((p) => (ids.length ? ids.every((id) => does(p, id)) : does(p, s.id)));
    return {
      id: s.id, name: s.name, category: s.kind === "combo" ? "Combos" : s.category ?? "", description: (s.description ?? "").trim(),
      duration: duration(s.duration_min), price: priceLabel(s),
      items: ids.map((id) => nameOf.get(id) ?? "").filter(Boolean),
      // quando todos fazem, não repete a equipe em cada serviço
      pros: who.length < pros.length ? who.map((p) => p.name) : [],
    };
  });

  const hourRows = (hourRes.data ?? []) as { weekday: number; open_time: string | null; close_time: string | null; closed: boolean }[];
  const hours = WEEK.flatMap((d) => {
    const h = hourRows.find((x) => x.weekday === d);
    return h ? [{ day: WEEKDAYS[d], text: h.closed || !h.open_time || !h.close_time ? "fechado" : `${h.open_time.slice(0, 5)} às ${h.close_time.slice(0, 5)}` }] : [];
  });

  const dm = (iso: string) => iso.split("-").reverse().join("/");
  const blocks = (blockRes.data ?? []) as BlockRow[];
  const span = (x: BlockRow) => (x.time_start && x.time_end ? `${shortHour(x.time_start)} às ${shortHour(x.time_end)}` : "");
  const days = (x: BlockRow) => dayRanges(x.weekdays.map((d) => WEEK.indexOf(d)).sort((i, j) => i - j));

  return {
    name: b.name,
    kind: niches.find((n) => n.id === b.subcategory)?.name ?? segmentLabel(b.segment),
    pet,
    tagline: (b.tagline ?? "").trim(),
    description: (b.description ?? "").trim(),
    address: [b.address, [b.city, b.state].filter(Boolean).join("/")].filter(Boolean).join(", "),
    instagram: (b.instagram ?? "").replace(/^@/, ""),
    whatsapp: b.whatsapp ? maskPhone(String(b.whatsapp).replace(/^55(?=\d{10,11}$)/, "")) : "",
    timezone: tz,
    hours,
    hasHours: hours.some((h) => h.text !== "fechado"),
    pauses: blocks.filter((x) => x.recurring && x.date_start <= today).map((x) => [days(x), span(x)].filter(Boolean).join(", ")),
    closures: blocks.filter((x) => !x.recurring).map((x) => [x.date_start === x.date_end ? dm(x.date_start) : `${dm(x.date_start)} a ${dm(x.date_end)}`, span(x)].filter(Boolean).join(", ")),
    link: {
      url: vitrineUrl(b.slug),
      mode: !plan.linkOn || !b.is_published ? "desligado" : pro ? "online" : "cartao",
      nix: nixEnabled() && nix?.state === "ativo",
    },
    autoConfirm: isConfirmMode(b.online_confirm_mode ?? "") ? b.online_confirm_mode : "manual",
    noticeMin: Number(b.booking_notice_min ?? 0),
    services,
    pros: pros.map((p) => ({ name: p.name, role: p.role ?? "", specialties: p.specialties ?? [] })),
    packages: pro
      ? ((packRes.data ?? []) as unknown as PackRow[]).map((p) => ({
          id: p.id, name: p.name, price: brl(p.price), validity: p.validity_days ? `${p.validity_days} dias` : "",
          contents: [...(p.package_template_items ?? [])].sort((x, y) => x.position - y.position).map((i) => `${i.sessions}x ${nameOf.get(i.service_id) ?? "serviço"}`).join(" + "),
        }))
      : [],
    districts: districts.filter((d) => d.active).map((d) => ({ name: d.name, ida: brl(d.fee_ida), volta: brl(d.fee_volta), idaVolta: brl(d.fee_ida_volta) })),
  };
}

/** ready = false: a migration 109 ainda não foi aplicada (a tela mostra a prévia, sem salvar) */
export async function loadAgentProfile(businessId: string): Promise<{ answers: AgentAnswers; pasted: Record<string, string>; ready: boolean }> {
  const { data, error } = await createClient().from("whatsapp_agent_profiles").select("answers, pasted").eq("business_id", businessId).maybeSingle();
  return { answers: parseAgentAnswers(data?.answers), pasted: (data?.pasted ?? {}) as Record<string, string>, ready: !error };
}
