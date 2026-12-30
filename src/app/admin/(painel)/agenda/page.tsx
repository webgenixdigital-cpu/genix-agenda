import { Ajuda } from "@/components/ajuda";
import Link from "next/link";
import { CalendarDays, Clock } from "lucide-react";
import { getAdminContext, seesWholeTeam } from "@/lib/admin";
import { allows, getPlanContext } from "@/lib/plan";
import { addDaysISO, mondayOf, todayInZone } from "@/lib/dates";
import { agendaProfessional, blockAppliesOn, loadAgenda, loadOpenPayments, loadTutorDays } from "@/lib/agenda-data";
import { monthOf, monthRange, monthTitle } from "@/lib/agenda";
import { brl, longDate } from "@/lib/format";
import { AgendaToolbar } from "@/components/admin/agenda/agenda-toolbar";
import { BlockNotice, BookingCard, VisitGroup, visitGroups } from "@/components/admin/agenda/booking-card";
import { HoldCard } from "@/components/admin/agenda/hold-card";
import { MobileCalendar, MonthCalendar } from "@/components/admin/agenda/month-calendar";
import { ViewPreference } from "@/components/admin/agenda/view-preference";
import { WeekGrid } from "@/components/admin/agenda/week-grid";
import { NewBookingDialog } from "@/components/admin/agenda/new-booking-dialog";
import { PendingPaymentsList } from "@/components/admin/agenda/pending-payments-list";
import { TutorBillsList } from "@/components/admin/agenda/tutor-bills-list";
import { TutorDayWatcher } from "@/components/admin/agenda/tutor-day-watcher";
import { PET_NICHE_ID } from "@/lib/pets";

export const dynamic = "force-dynamic";

type Props = {
  searchParams: {
    data?: string;
    status?: string;
    prof?: string;
    visao?: string;
    cancelados?: string;
    calendario?: string;
    /** "1" = lista de Pagamentos pendentes (49) */
    pagamentos?: string;
    /** "1" = abre o Novo agendamento (atalho do Início, etapa 5) */
    novo?: string;
  };
};

// 83: "in_service" = Em atendimento (confirmado com início marcado)
const STATUSES = ["pending", "confirmed", "in_service", "completed", "cancelled"];
const shortISO = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

// ---------------------------------------------------------------------
// PARTE 1 — Dados
// ---------------------------------------------------------------------
export default async function AgendaPage({ searchParams }: Props) {
  const ctx = await getAdminContext();
  const { business, role, professionalId } = ctx;
  const wholeTeam = seesWholeTeam(role);
  const plan = await getPlanContext(business.id);

  // "hoje" no fuso do espaço (o servidor da Vercel roda em UTC)
  const today = todayInZone(business.timezone);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.data ?? "") ? searchParams.data! : today;
  const view = searchParams.visao === "semana" ? "semana" : searchParams.visao === "mes" ? "mes" : "dia";
  const prof = agendaProfessional(wholeTeam, searchParams.prof, professionalId);
  const showCancelled = searchParams.cancelados === "1";

  // ------------------------- PAGAMENTOS PENDENTES (49) -------------------------
  // o banco filtra pelo papel: matriz/recepção veem tudo; profissional, só os dele
  // nicho pet (112): tudo em aberto, com leva e traz, agrupado por tutor
  const isPet = business.subcategory === PET_NICHE_ID;
  const byTutor = isPet && wholeTeam;
  const [pendingPayments, tutorDays] = await Promise.all([
    plan.tier === "completo" ? loadOpenPayments(business.id, byTutor) : Promise.resolve([]),
    // pets do mesmo tutor em horários separados no mesmo dia (a demonstração não junta)
    isPet && role !== "viewer" && searchParams.pagamentos !== "1" ? loadTutorDays(business.id, today) : Promise.resolve([]),
  ]);
  const watcher = (from: string, to: string, openOnLoad: boolean) =>
    isPet && role !== "viewer" ? <TutorDayWatcher days={tutorDays} from={from} to={to} openOnLoad={openOnLoad} today={today} /> : null;
  if (searchParams.pagamentos === "1") {
    const total = pendingPayments.reduce((s, p) => s + p.amount, 0);
    return (
      <main className="mx-auto max-w-5xl space-y-6 p-4 md:p-8">
        <header className="flex flex-col items-center gap-2 text-center">
          <h1 className="text-3xl md:text-4xl">
            Pagamentos pendentes <Ajuda id="pagamentos-pendentes" className="-ml-2" />
          </h1>
          <p className="text-sm text-muted-foreground">
            {pendingPayments.length === 0
              ? "Nenhum pagamento pendente."
              : `${pendingPayments.length} ${pendingPayments.length === 1 ? "pendente" : "pendentes"} · ${brl(total)}`}
          </p>
          <Link href="/admin/agenda" className="inline-flex h-11 items-center text-sm font-semibold text-primary" data-testid="link-voltar-agenda">
            Voltar para a Agenda
          </Link>
        </header>
        {byTutor && pendingPayments.length > 0 ? (
          <TutorBillsList items={pendingPayments} today={today} />
        ) : (
          <PendingPaymentsList items={pendingPayments} today={today} />
        )}
      </main>
    );
  }

  // ------------------------- VISÃO MÊS (md+) -------------------------
  if (view === "mes") {
    const month = monthOf(searchParams.data) ?? today.slice(0, 7);
    const data = await loadAgenda(ctx, wholeTeam, {
      ...monthRange(month),
      status: "all",
      prof,
      hideCancelled: !showCancelled,
    });
    const activeCount = data.list.filter((b) => b.status !== "cancelled" && b.booking_date.startsWith(month)).length;

    return (
      <main className="mx-auto max-w-screen-2xl space-y-8 p-4 md:p-8">
        <ViewPreference view={view} today={today} timeZone={business.timezone} />
        <header className="flex flex-col items-center gap-4 text-center">
          <div>
            <h1 className="text-3xl md:text-4xl">Agenda do mês <Ajuda id="agenda" className="-ml-2" /></h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {activeCount} {activeCount === 1 ? "atendimento" : "atendimentos"} em {monthTitle(month).replace(/ de \d+$/, "")}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <NewBookingDialog defaultDate={month === today.slice(0, 7) ? today : `${month}-01`} services={data.services} professionals={data.pros} fitAccess={allows(plan, "profissional")} packagesAccess={allows(plan, "profissional")} canSellPackages={wholeTeam} canOverlay={role === "owner" || role === "reception" || role === "staff"} />
          </div>
        </header>

        <AgendaToolbar
          view="mes"
          date={month}
          today={today}
          status="all"
          professionalId={prof}
          pendingMode={false}
          professionals={data.pros}
          showCancelled={showCancelled}
        />

        {watcher(`${month}-01`, `${month}-31`, false)}

        <MonthCalendar
          month={month}
          today={today}
          bookings={data.list}
          sessionLabel={data.sessionLabel}
          blocks={data.blocks}
          holds={data.holds}
          services={data.services}
          professionals={data.pros}
          selectedProfessional={prof === "all" ? null : prof}
          fullAccess={plan.tier === "completo"}
          businessName={business.name}
          slug={business.slug}
          reschedule={data.reschedule}
        />
      </main>
    );
  }

  // ------------------------- VISÃO SEMANA -------------------------
  if (view === "semana") {
    const weekStart = mondayOf(date);
    const weekEnd = addDaysISO(weekStart, 6);
    const data = await loadAgenda(ctx, wholeTeam, {
      from: weekStart,
      to: weekEnd,
      status: "all",
      prof,
      withHours: true,
      hideCancelled: !showCancelled,
    });
    const activeCount = data.list.filter((b) => b.status !== "cancelled").length;

    return (
      <main className="mx-auto max-w-screen-2xl space-y-8 p-4 md:p-8">
        <ViewPreference view={view} today={today} timeZone={business.timezone} />
        <header className="flex flex-col items-center gap-4 text-center">
          <div>
            <h1 className="text-3xl md:text-4xl">Agenda da semana <Ajuda id="agenda" className="-ml-2" /></h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {activeCount} {activeCount === 1 ? "atendimento" : "atendimentos"} de {shortISO(weekStart)} a {shortISO(weekEnd)}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <NewBookingDialog defaultDate={date} services={data.services} professionals={data.pros} fitAccess={allows(plan, "profissional")} packagesAccess={allows(plan, "profissional")} canSellPackages={wholeTeam} canOverlay={role === "owner" || role === "reception" || role === "staff"} />
          </div>
        </header>

        <AgendaToolbar
          view="semana"
          date={weekStart}
          today={today}
          status="all"
          professionalId={prof}
          pendingMode={false}
          professionals={data.pros}
          showCancelled={showCancelled}
        />

        {watcher(weekStart, weekEnd, false)}

        <WeekGrid
          weekStart={weekStart}
          today={today}
          bookings={data.list}
          sessionLabel={data.sessionLabel}
          blocks={data.blocks}
          holds={data.holds}
          hours={data.hours}
          slotStep={(business as { slot_step_min?: number }).slot_step_min ?? 30}
          professionals={data.pros}
          showProfessionalColors={wholeTeam && prof === "all" && data.pros.length > 1}
          selectedProfessional={prof === "all" ? null : prof}
          services={data.services}
          canEdit={role !== "viewer"}
          fullAccess={plan.tier === "completo"}
          businessName={business.name}
          slug={business.slug}
          reschedule={data.reschedule}
        />
      </main>
    );
  }

  // ------------------------- VISÃO DIA -------------------------
  const status = STATUSES.includes(searchParams.status ?? "") ? searchParams.status! : "all";
  // "Pendentes" sem data escolhida = todos os pedidos pendentes a partir de hoje
  const pendingMode = status === "pending" && !searchParams.data;
  // celular: calendário do mês em janela tela cheia (?calendario=yyyy-mm)
  const calMonth = monthOf(searchParams.calendario);

  const [{ list, sessionLabel, services, pros, blocks, holds, reschedule }, monthData] = await Promise.all([
    loadAgenda(ctx, wholeTeam, {
      from: pendingMode ? today : date,
      to: date,
      status,
      prof,
      pendingMode,
      // cancelado sai da lista do dia (continua no banco, no histórico e nos relatórios);
      // para vê-los, filtro "Cancelados"
      hideCancelled: status === "all",
    }),
    calMonth
      ? loadAgenda(ctx, wholeTeam, { ...monthRange(calMonth), status: "all", prof, hideCancelled: !showCancelled })
      : Promise.resolve(null),
  ]);
  const dayBlocks = pendingMode ? [] : blocks.filter((k) => blockAppliesOn(k, date));

  // agrupa por dia (só faz diferença no modo "pendentes")
  const byDay = list.reduce<Record<string, typeof list>>((acc, b) => {
    (acc[b.booking_date] ??= []).push(b);
    return acc;
  }, {});
  // 110: horários reservados para renovação entram na ordem do dia (fora da contagem)
  if (holds.length > 0) byDay[date] ??= [];

  const activeCount = list.filter((b) => b.status !== "cancelled").length;
  // sessão de pacote já foi paga na venda: não entra no previsto do dia
  const expected = list
    .filter((b) => b.status !== "cancelled" && !b.customer_package_id)
    .reduce((s, b) => s + Number(b.price), 0);

  const calendarHref = (() => {
    const p = new URLSearchParams();
    if (searchParams.data) p.set("data", searchParams.data);
    if (searchParams.prof) p.set("prof", searchParams.prof);
    p.set("calendario", date.slice(0, 7));
    return `/admin/agenda?${p.toString()}`;
  })();

  // -------------------------------------------------------------------
  // PARTE 2 — Página
  // -------------------------------------------------------------------
  return (
    <main className="mx-auto max-w-5xl space-y-8 p-4 md:p-8">
      <header className="flex flex-col items-center gap-4 text-center">
        <div>
          <h1 className="text-3xl md:text-4xl">{pendingMode ? "Pedidos pendentes" : "Agenda"} <Ajuda id="agenda" className="-ml-2" /></h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {pendingMode
              ? `${list.length} ${list.length === 1 ? "pedido aguardando" : "pedidos aguardando"} confirmação`
              : `${activeCount} ${activeCount === 1 ? "atendimento" : "atendimentos"}, ${brl(expected)} previstos`}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <NewBookingDialog defaultDate={date} services={services} professionals={pros} fitAccess={allows(plan, "profissional")} packagesAccess={allows(plan, "profissional")} canSellPackages={wholeTeam} canOverlay={role === "owner" || role === "reception" || role === "staff"} autoOpen={searchParams.novo === "1"} />
          <Link
            href={calendarHref}
            className="inline-flex h-11 items-center gap-2 rounded-md border bg-card px-4 text-sm font-semibold hover:bg-secondary md:hidden"
            data-testid="btn-calendario"
          >
            <CalendarDays className="h-4 w-4 text-primary" /> Calendário
          </Link>
          {pendingPayments.length > 0 && (
            <Link
              href="/admin/agenda?pagamentos=1"
              className="inline-flex h-11 items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-4 text-sm font-semibold text-amber-900 hover:bg-amber-100"
              data-testid="link-pagamentos-pendentes"
            >
              <Clock className="h-4 w-4" /> Pagamentos pendentes ({pendingPayments.length})
            </Link>
          )}
        </div>
      </header>

      <ViewPreference view={view} today={today} timeZone={business.timezone} />

      <AgendaToolbar
        view="dia"
        date={date}
        today={today}
        status={status}
        professionalId={prof}
        pendingMode={pendingMode}
        professionals={pros}
      />

      <BlockNotice blocks={dayBlocks} professionals={pros} />

      {pendingMode ? null : watcher(date, date, true)}

      {list.length === 0 && holds.length === 0 && (
        <div className="rounded-2xl border border-dashed bg-white p-10 text-center">
          <p className="font-heading text-2xl">{pendingMode ? "Nenhum pedido pendente" : "Dia livre"}</p>
          <p className="mt-2 text-muted-foreground">
            {pendingMode
              ? "Todos os pedidos da vitrine já foram respondidos."
              : "Nenhum atendimento com esses filtros. Use “Novo agendamento” para marcar um horário."}
          </p>
        </div>
      )}

      {Object.entries(byDay).map(([day, items]) => (
        <section key={day} className="space-y-3">
          {pendingMode && <h2 className="font-sans text-sm font-semibold first-letter:uppercase">{longDate(day)}</h2>}
          <ul className="space-y-3">
            {/* 99: pets da mesma visita ficam juntos, com as ações da visita inteira */}
            {[
              ...visitGroups(items).map((g) => ({ at: g[0].start_time, g, h: null })),
              ...holds.filter((h) => h.hold_date === day).map((h) => ({ at: h.start_time, g: null, h })),
            ]
              .sort((x, y) => x.at.localeCompare(y.at))
              .map(({ g, h }) =>
              h ? (
                <HoldCard key={`reserva-${h.id}`} hold={h} canRelease={role === "owner" || role === "reception"} />
              ) : g.length === 1 ? (
                <BookingCard
                  key={g[0].id}
                  booking={g[0]}
                  sessionLabel={sessionLabel[g[0].id]}
                  businessName={business.name}
                  slug={business.slug}
                  fullAccess={plan.tier === "completo"}
                  reschedule={reschedule}
                  today={today}
                />
              ) : (
                <VisitGroup key={`visita-${g[0].visit_id}`} items={g} today={today} canComplete={plan.tier === "completo"}>
                  {g.map((b) => (
                    <BookingCard
                      key={b.id}
                      booking={b}
                      sessionLabel={sessionLabel[b.id]}
                      businessName={business.name}
                      slug={business.slug}
                      fullAccess={plan.tier === "completo"}
                      reschedule={reschedule}
                      today={today}
                      inVisit
                    />
                  ))}
                </VisitGroup>
              )
            )}
          </ul>
        </section>
      ))}

      {calMonth && monthData && (
        <MobileCalendar
          month={calMonth}
          today={today}
          currentDate={date}
          bookings={monthData.list}
          sessionLabel={monthData.sessionLabel}
          blocks={monthData.blocks}
          holds={monthData.holds}
          services={monthData.services}
          professionals={monthData.pros}
          selectedProfessional={prof === "all" ? null : prof}
          professionalId={prof}
          showCancelled={showCancelled}
          fullAccess={plan.tier === "completo"}
          businessName={business.name}
          slug={business.slug}
          reschedule={monthData.reschedule}
        />
      )}
    </main>
  );
}
