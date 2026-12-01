// 75: agendar sobreposto com confirmação — só servidor (server actions da Agenda e da ficha).
// O horário bateu com outro atendimento: dá para agendar por cima (encaixe sobreposto, 50)?
import type { createClient } from "@/lib/supabase/server";

/** quem fica embaixo (mesmo formato do overlay_booking_check) */
export type OverlapItem = { id: string; start: string; end: string; customer: string; service: string; overlay: boolean };

/**
 * Devolve quem fica embaixo quando dá para sobrepor; null = fica só o erro de ocupado
 * (plano abaixo do Profissional, JA_TEM_ENCAIXE, BLOQUEIO, SEM_PERMISSAO...).
 * duration: duração somada (datas fixas de pacote); sem ela vale a do serviço.
 */
export async function overlapToConfirm(
  supabase: ReturnType<typeof createClient>,
  businessId: string,
  q: { serviceId: string; professionalId: string; date: string; time: string; duration?: number | null }
): Promise<OverlapItem[] | null> {
  const { data: allowed } = await supabase.rpc("plan_allows", { bid: businessId, p_min: "profissional" });
  if (!allowed) return null;
  const { data, error } = q.duration
    ? await supabase.rpc("overlay_visit_check", {
        p_business: businessId, p_service: q.serviceId, p_professional: q.professionalId,
        p_date: q.date, p_time: q.time, p_duration: q.duration,
      })
    : await supabase.rpc("overlay_booking_check", {
        p_business: businessId, p_service: q.serviceId, p_professional: q.professionalId,
        p_date: q.date, p_time: q.time, p_booking: null,
      });
  if (error || !data) return null;
  const r = data as { issue: string | null; overlaps: OverlapItem[] | null };
  const under = (r.overlaps ?? []).filter((o) => !o.overlay);
  return r.issue === null && under.length > 0 ? under : null;
}
