// Nix, Fase 2: executor das ferramentas de CONSULTA. SÓ SERVIDOR.
// Segurança (plano §5):
//   • cliente da SESSÃO de quem pergunta (createClient): a RLS decide o que cada papel vê — nunca service role;
//   • espaço, papel e fuso vêm do servidor (NixCtx), nunca do modelo; todo filtro leva business_id;
//   • trava 2 de 3: o papel é conferido de novo aqui (o modelo pode “inventar” uma ferramenta);
//   • entradas validadas antes de qualquer consulta; erro vira texto para o modelo, nunca exceção;
//   • minimização: nome abreviado, final do telefone, sem observações, e-mail, documento, endereço ou nascimento.
import { searchCustomers } from "@/app/admin/(painel)/agenda/actions";
import { loadCashMonthly, loadCashSummary } from "@/lib/cash-data";
import { METHOD_LABEL } from "@/lib/cash";
import type { CashMethod } from "@/lib/cash";
import { todayInZone } from "@/lib/dates";
import { GOAL_LABEL, isMoneyGoal, type GoalWithProgress } from "@/lib/goals";
import { PET_NICHE_ID } from "@/lib/pets";
import { createClient } from "@/lib/supabase/server";
import { capList, cleanText, daysDiff, isIsoDate, matchByName, phoneTail, shortName } from "./minimize";
import { isToolName, toolAllowed, type NixRole, type ToolName } from "./tools";

export type NixCtx = {
  businessId: string;
  role: NixRole;
  timeZone: string;
  isPet: boolean;
  /** Fase 3: este espaço pode propor ações (só matriz, piloto; nixActionsEnabled) */
  actions: boolean;
};

export function nixCtxFrom(
  business: { id: string; timezone: string | null; subcategory?: string | null },
  role: NixRole,
  actions = false
): NixCtx {
  return {
    businessId: business.id,
    role,
    timeZone: business.timezone || "America/Sao_Paulo",
    isPet: business.subcategory === PET_NICHE_ID,
    actions: actions && role === "owner",
  };
}

/** Resultado de uma ferramenta: texto (JSON) que volta ao modelo como DADO */
export type ToolOutcome = { content: string; isError: boolean };

const MAX_AGENDA_DAYS = 14;
const MAX_CASH_DAYS = 366;
const MAX_ITEMS = 40;

const STATUS: Record<string, string> = {
  pending: "a confirmar",
  confirmed: "confirmado",
  completed: "concluído",
  cancelled: "cancelado",
};

const money = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100;
const hm = (t: string | null | undefined) => (t ? t.slice(0, 5) : null);
const ok = (data: unknown): ToolOutcome => ({ content: JSON.stringify(data), isError: false });
const err = (message: string): ToolOutcome => ({ content: JSON.stringify({ erro: message }), isError: true });

export function nowHm(timeZone: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
}

export type Db = ReturnType<typeof createClient>;
type One<T> = T | T[] | null;
const first = <T,>(v: One<T> | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

type BookingRow = {
  id: string;
  booking_date: string;
  start_time: string;
  end_time: string | null;
  customer_name: string | null;
  service_name: string | null;
  professional_name: string | null;
  price: number | null;
  status: string;
  service_started_at: string | null;
  payment_status: string | null;
  pet?: One<{ name: string | null }>;
};

const BOOKING_COLS = "id, booking_date, start_time, end_time, customer_name, service_name, professional_name, price, status, service_started_at, payment_status";

function bookingOut(b: BookingRow, isPet: boolean) {
  const emAtendimento = b.status === "confirmed" && !!b.service_started_at;
  return {
    // id: a Fase 3 usa para propor remarcar/confirmar (o executor confere que é do espaço)
    id: b.id,
    data: b.booking_date,
    inicio: hm(b.start_time),
    fim: hm(b.end_time),
    cliente: shortName(b.customer_name),
    ...(isPet ? { pet: first(b.pet)?.name ?? null } : {}),
    servico: b.service_name,
    profissional: b.professional_name,
    valor: money(b.price),
    situacao: emAtendimento ? "em atendimento" : STATUS[b.status] ?? b.status,
    ...(b.payment_status === "pending" ? { pagamento: "pendente" } : {}),
  };
}

const bookingSelect = (isPet: boolean) => (isPet ? `${BOOKING_COLS}, pet:pets(name)` : BOOKING_COLS);

export async function activeProfessionals(db: Db, bid: string) {
  const { data } = await db.from("professionals").select("id, name").eq("business_id", bid).eq("active", true).order("sort_order");
  return (data ?? []) as { id: string; name: string }[];
}

/** Profissional pelo nome: 1 achado → id; vários → opções; nenhum → erro */
export async function resolveProfessional(db: Db, bid: string, raw: unknown) {
  const name = cleanText(raw);
  if (!name) return { id: null as string | null };
  const pros = await activeProfessionals(db, bid);
  const found = matchByName(pros, name);
  if (found.length === 1) return { id: found[0].id, name: found[0].name };
  if (found.length > 1) return { options: found.map((p) => p.name) };
  return { notFound: pros.map((p) => p.name) };
}

// ---------------------------------------------------------------------
// Resumo do dia (também usado pela rota /api/nix/resumo, sem o Claude)
// ---------------------------------------------------------------------
export async function daySummary(ctx: NixCtx, date?: string) {
  const db = createClient();
  const today = todayInZone(ctx.timeZone);
  const day = date ?? today;
  const [{ data: rows, error }, { count: toConfirm }, { data: pend }] = await Promise.all([
    db
      .from("bookings")
      .select(bookingSelect(ctx.isPet))
      .eq("business_id", ctx.businessId)
      .eq("booking_date", day)
      .neq("status", "cancelled")
      .order("start_time"),
    db
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("business_id", ctx.businessId)
      .eq("status", "pending")
      .gte("booking_date", today),
    db.rpc("pending_payments", { p_business: ctx.businessId }),
  ]);
  if (error) throw new Error(`resumo: ${error.code}`);
  const list = (rows ?? []) as unknown as BookingRow[];
  const now = nowHm(ctx.timeZone);
  const next =
    day === today
      ? list.find((b) => (b.status === "pending" || b.status === "confirmed") && !b.service_started_at && hm(b.start_time)! >= now)
      : list.find((b) => b.status === "pending" || b.status === "confirmed");
  const pendingList = (pend ?? []) as { amount: number }[];
  return {
    data: day,
    hoje: day === today,
    agora: day === today ? now : null,
    atendimentos: list.length,
    concluidos: list.filter((b) => b.status === "completed").length,
    em_atendimento: list.filter((b) => b.status === "confirmed" && b.service_started_at).length,
    proximo: next ? bookingOut(next, ctx.isPet) : null,
    a_confirmar_a_partir_de_hoje: toConfirm ?? 0,
    pagamentos_pendentes: pendingList.length,
    valor_pendente: money(pendingList.reduce((s, p) => s + Number(p.amount ?? 0), 0)),
    lista: list.map((b) => bookingOut(b, ctx.isPet)),
  };
}

// ---------------------------------------------------------------------
// Cada ferramenta
// ---------------------------------------------------------------------
type Input = Record<string, unknown>;

async function consultarAgenda(ctx: NixCtx, i: Input): Promise<ToolOutcome> {
  if (!isIsoDate(i.de) || !isIsoDate(i.ate)) return err("Datas inválidas. Use AAAA-MM-DD.");
  const span = daysDiff(i.de, i.ate);
  if (span < 0) return err("A data final vem antes da inicial.");
  if (span >= MAX_AGENDA_DAYS) return err(`Consulte no máximo ${MAX_AGENDA_DAYS} dias por vez.`);
  const db = createClient();
  const pro = await resolveProfessional(db, ctx.businessId, i.profissional);
  if ("options" in pro) return ok({ profissional_ambiguo: pro.options });
  if ("notFound" in pro) return ok({ profissional_nao_encontrado: true, profissionais: pro.notFound });
  let q = db
    .from("bookings")
    .select(bookingSelect(ctx.isPet))
    .eq("business_id", ctx.businessId)
    .gte("booking_date", i.de)
    .lte("booking_date", i.ate)
    .order("booking_date")
    .order("start_time")
    .limit(MAX_ITEMS + 60);
  if (i.incluir_cancelados !== true) q = q.neq("status", "cancelled");
  if (pro.id) q = q.eq("professional_id", pro.id);
  const { data, error } = await q;
  if (error) return err("Não foi possível ler a agenda agora.");
  const rows = (data ?? []) as unknown as BookingRow[];
  const { items, mais } = capList(rows, MAX_ITEMS);
  return ok({
    de: i.de,
    ate: i.ate,
    ...(pro.id ? { profissional: pro.name } : {}),
    total: rows.length,
    atendimentos: items.map((b) => bookingOut(b, ctx.isPet)),
    ...(mais ? { e_mais: mais } : {}),
  });
}

async function horariosLivres(ctx: NixCtx, i: Input): Promise<ToolOutcome> {
  const serviceName = cleanText(i.servico);
  if (!serviceName) return err("Diga qual serviço.");
  if (!isIsoDate(i.data)) return err("Data inválida. Use AAAA-MM-DD.");
  const today = todayInZone(ctx.timeZone);
  if (i.data < today) return err("Essa data já passou.");
  if (daysDiff(today, i.data) > 366) return err("Consulte datas até 1 ano à frente.");
  const db = createClient();
  const { data: services } = await db
    .from("services")
    .select("id, name")
    .eq("business_id", ctx.businessId)
    .eq("active", true)
    .order("sort_order");
  const found = matchByName((services ?? []) as { id: string; name: string }[], serviceName);
  if (found.length === 0) return ok({ servico_nao_encontrado: true, servicos: (services ?? []).map((s) => s.name).slice(0, MAX_ITEMS) });
  if (found.length > 1) return ok({ servico_ambiguo: found.map((s) => s.name).slice(0, 15) });
  const service = found[0];

  const pro = await resolveProfessional(db, ctx.businessId, i.profissional);
  if ("options" in pro) return ok({ profissional_ambiguo: pro.options });
  if ("notFound" in pro) return ok({ profissional_nao_encontrado: true, profissionais: pro.notFound });

  const { data, error } = await db.rpc("manual_booking_slots", {
    p_business: ctx.businessId,
    p_service: service.id,
    p_date: i.data,
    p_time: null,
  });
  if (error) return err("Não foi possível ler os horários agora.");
  const pros = new Map((await activeProfessionals(db, ctx.businessId)).map((p) => [p.id, p.name]));
  const now = i.data === today ? nowHm(ctx.timeZone) : null;
  const slots = ((data ?? []) as { slot_time: string; professional_ids: string[] }[])
    .filter((s) => !now || hm(s.slot_time)! > now)
    .map((s) => ({
      horario: hm(s.slot_time),
      profissionais: s.professional_ids.filter((id) => !pro.id || id === pro.id).map((id) => pros.get(id) ?? "?"),
    }))
    .filter((s) => s.profissionais.length > 0);
  const { items, mais } = capList(slots, MAX_ITEMS);
  return ok({
    servico: service.name,
    data: i.data,
    ...(pro.id ? { profissional: pro.name } : {}),
    horarios: items,
    ...(mais ? { e_mais: mais } : {}),
    ...(ctx.isPet ? { aviso: "Horários pelo tempo padrão do serviço; o porte do pet pode mudar a duração." } : {}),
  });
}

async function buscarCliente(_ctx: NixCtx, i: Input): Promise<ToolOutcome> {
  const text = cleanText(i.texto, 40);
  if (!text) return err("Diga o nome ou parte do telefone.");
  // mesma busca da tela (RLS da sessão; banho e tosa acha também pelo nome do pet)
  const hits = await searchCustomers(text);
  return ok({
    clientes: hits.map((c) => ({
      id: c.id,
      nome: shortName(c.name),
      telefone_final: phoneTail(c.phone),
      ultima_visita: c.lastVisit,
      ...(c.pets ? { pets: c.pets } : {}),
    })),
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function fichaCliente(ctx: NixCtx, i: Input): Promise<ToolOutcome> {
  if (typeof i.cliente_id !== "string" || !UUID.test(i.cliente_id)) return err("Cliente inválido. Use o id da buscar_cliente.");
  const db = createClient();
  const { data: c } = await db
    .from("customers")
    .select("id, name, phone")
    .eq("id", i.cliente_id)
    .eq("business_id", ctx.businessId)
    .maybeSingle();
  if (!c) return err("Cliente não encontrado neste espaço.");
  const today = todayInZone(ctx.timeZone);
  const sel = bookingSelect(ctx.isPet);
  const [past, next, pkgs, open, pets] = await Promise.all([
    db.from("bookings").select(sel).eq("business_id", ctx.businessId).eq("customer_id", c.id)
      .lt("booking_date", today).order("booking_date", { ascending: false }).order("start_time", { ascending: false }).limit(5),
    db.from("bookings").select(sel).eq("business_id", ctx.businessId).eq("customer_id", c.id)
      .gte("booking_date", today).neq("status", "cancelled").order("booking_date").order("start_time").limit(5),
    db.from("customer_package_balance").select("name, remaining, sessions_total, expires_at, effective_status")
      .eq("business_id", ctx.businessId).eq("customer_id", c.id).order("sold_at", { ascending: false }).limit(10),
    db.rpc("customer_open_items", { p_customer: c.id }),
    ctx.isPet
      ? db.from("pets").select("name, species, size").eq("customer_id", c.id).order("created_at")
      : Promise.resolve({ data: null }),
  ]);
  type Pkg = { name: string; remaining: number; sessions_total: number; expires_at: string | null; effective_status: string };
  type Open = { kind: string; ref_date: string; description: string; pet_name: string | null; balance: number };
  return ok({
    nome: shortName(c.name),
    telefone_final: phoneTail(c.phone),
    ultimos: ((past.data ?? []) as unknown as BookingRow[]).map((b) => bookingOut(b, ctx.isPet)),
    proximos: ((next.data ?? []) as unknown as BookingRow[]).map((b) => bookingOut(b, ctx.isPet)),
    pacotes: ((pkgs.data ?? []) as Pkg[]).map((p) => ({
      pacote: p.name,
      restantes: p.remaining,
      total: p.sessions_total,
      validade: p.expires_at,
      situacao: p.effective_status,
    })),
    em_aberto: open.error
      ? null
      : ((open.data ?? []) as Open[]).map((o) => ({
          tipo: o.kind,
          data: o.ref_date,
          descricao: o.description,
          ...(o.pet_name ? { pet: o.pet_name } : {}),
          saldo: money(o.balance),
        })),
    ...(ctx.isPet ? { pets: ((pets.data ?? []) as { name: string; species: string | null; size: string | null }[]).map((p) => ({ nome: p.name, especie: p.species, porte: p.size })) } : {}),
  });
}

async function listarServicos(ctx: NixCtx): Promise<ToolOutcome> {
  const db = createClient();
  const { data, error } = await db
    .from("services")
    .select("name, kind, price, duration_min")
    .eq("business_id", ctx.businessId)
    .eq("active", true)
    .order("sort_order")
    .limit(120);
  if (error) return err("Não foi possível ler os serviços agora.");
  return ok({
    servicos: (data ?? []).map((s) => ({
      nome: s.name,
      ...(s.kind === "combo" ? { combo: true } : {}),
      preco: money(s.price),
      duracao_min: s.duration_min,
    })),
  });
}

async function listarProfissionais(ctx: NixCtx): Promise<ToolOutcome> {
  const pros = await activeProfessionals(createClient(), ctx.businessId);
  return ok({ profissionais: pros.map((p) => p.name) });
}

async function pagamentosPendentes(ctx: NixCtx): Promise<ToolOutcome> {
  const db = createClient();
  const { data, error } = await db.rpc("pending_payments", { p_business: ctx.businessId });
  if (error) return err("Não foi possível ler os pagamentos pendentes agora.");
  type Row = { kind: string; id: string; customer_name: string; ref_date: string; description: string; professional_name: string | null; amount: number; total: number; paid: number };
  const rows = (data ?? []) as Row[];
  const { items, mais } = capList(rows, MAX_ITEMS);
  return ok({
    quantidade: rows.length,
    valor_total_pendente: money(rows.reduce((s, r) => s + Number(r.amount ?? 0), 0)),
    pendentes: items.map((r) => ({
      // id para a propor_pagamento (Fase 3b)
      id: r.id,
      tipo: r.kind === "package" ? "pacote" : "atendimento",
      cliente: shortName(r.customer_name),
      data: r.ref_date,
      descricao: r.description,
      profissional: r.professional_name,
      falta: money(r.amount),
      total: money(r.total),
      pago: money(r.paid),
    })),
    ...(mais ? { e_mais: mais } : {}),
  });
}

async function consultarMetas(ctx: NixCtx): Promise<ToolOutcome> {
  const db = createClient();
  const { data, error } = await db.rpc("goals_with_progress", { p_business: ctx.businessId });
  if (error) return err("Não foi possível ler as metas agora.");
  const today = todayInZone(ctx.timeZone);
  return ok({
    hoje: today,
    metas: ((data ?? []) as GoalWithProgress[]).map((g) => {
      const target = Number(g.target);
      const realized = Number(g.realized);
      return {
        tipo: GOAL_LABEL[g.kind] ?? g.kind,
        em_reais: isMoneyGoal(g.kind),
        meta: money(target),
        realizado: money(realized),
        porcentagem: target > 0 ? Math.round((realized / target) * 1000) / 10 : null,
        de: g.period_start,
        ate: g.period_end,
        ...(g.professional_name ? { profissional: g.professional_name } : {}),
      };
    }),
  });
}

async function resumoCaixa(ctx: NixCtx, i: Input): Promise<ToolOutcome> {
  if (!isIsoDate(i.de) || !isIsoDate(i.ate)) return err("Datas inválidas. Use AAAA-MM-DD.");
  const span = daysDiff(i.de, i.ate);
  if (span < 0) return err("A data final vem antes da inicial.");
  if (span >= MAX_CASH_DAYS) return err(`Consulte no máximo ${MAX_CASH_DAYS} dias por vez.`);
  const s = await loadCashSummary(createClient(), ctx.businessId, { de: i.de, ate: i.ate, tipo: null });
  return ok({
    de: i.de,
    ate: i.ate,
    lancamentos: s.count,
    entradas: money(s.income),
    saidas: money(s.expense),
    saldo: money(s.income - s.expense),
    por_forma: Object.fromEntries(
      Object.entries(s.byMethod).map(([m, v]) => [METHOD_LABEL[m as CashMethod] ?? m, { entradas: money(v?.income), saidas: money(v?.expense) }])
    ),
  });
}

async function faturamentoMensal(ctx: NixCtx): Promise<ToolOutcome> {
  const rows = await loadCashMonthly(createClient(), ctx.businessId, todayInZone(ctx.timeZone));
  if (!rows) return err("Não foi possível ler o faturamento agora.");
  return ok({
    meses: rows.map((m) => ({ mes: m.month, entradas: money(m.income), saidas: money(m.expense), saldo: money(m.income - m.expense) })),
  });
}

async function resumoDoDia(ctx: NixCtx, i: Input): Promise<ToolOutcome> {
  if (i.data !== undefined && !isIsoDate(i.data)) return err("Data inválida. Use AAAA-MM-DD.");
  const day = (i.data as string | undefined) ?? undefined;
  if (day && Math.abs(daysDiff(todayInZone(ctx.timeZone), day)) > 366) return err("Consulte datas até 1 ano antes ou depois de hoje.");
  const s = await daySummary(ctx, day);
  const { items, mais } = capList(s.lista, MAX_ITEMS);
  return ok({ ...s, lista: items, ...(mais ? { e_mais: mais } : {}) });
}

const RUN: Record<ToolName, (ctx: NixCtx, i: Input) => Promise<ToolOutcome>> = {
  resumo_do_dia: resumoDoDia,
  consultar_agenda: consultarAgenda,
  horarios_livres: horariosLivres,
  buscar_cliente: buscarCliente,
  ficha_cliente: fichaCliente,
  listar_servicos: listarServicos,
  listar_profissionais: listarProfissionais,
  pagamentos_pendentes: pagamentosPendentes,
  consultar_metas: consultarMetas,
  resumo_caixa: resumoCaixa,
  faturamento_mensal: faturamentoMensal,
};

/** Roda uma ferramenta pedida pelo modelo. Nunca lança: erro vira texto para o modelo. */
export async function runTool(ctx: NixCtx, name: string, input: unknown): Promise<ToolOutcome> {
  if (!isToolName(name)) return err("Ferramenta desconhecida.");
  // trava 2: papel conferido de novo (a recepção não lê caixa, mesmo que o modelo peça)
  if (!toolAllowed(name, ctx.role)) return err("Só a matriz pode consultar o caixa.");
  if (!input || typeof input !== "object" || Array.isArray(input)) return err("Entrada inválida.");
  try {
    return await RUN[name](ctx, input as Input);
  } catch (e) {
    console.error("[nix] ferramenta", name, e instanceof Error ? e.message : e);
    return err("Não foi possível consultar agora.");
  }
}

