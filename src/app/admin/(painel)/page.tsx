import { Ajuda } from "@/components/ajuda";
import { cookies } from "next/headers";
import Link from "next/link";
import {
  Ban,
  Cake,
  CalendarCheck,
  CalendarPlus,
  MoonStar,
  HandCoins,
  MessageCircle,
  PawPrint,
  RotateCcw,
  Send,
  Sparkles,
  UserPlus,
  Wallet,
} from "lucide-react";
import { getAdminContext } from "@/lib/admin";
import { allows, getPlanContext } from "@/lib/plan";
import { loadHome, type HomeData } from "@/lib/dashboard-data";
import { OnboardingCard } from "@/components/admin/onboarding-card";
import { HOME_NOTICE_COOKIE, ONBOARDING_COOKIE, readOnboardingPref } from "@/lib/ui-prefs";
import { brl, longDate } from "@/lib/format";
import { VitrineLinkCard } from "@/components/admin/vitrine-link-card";
import { ConfirmIntroCard } from "@/components/admin/confirm-intro-card";
import { UpgradeCard } from "@/components/admin/assinatura/upgrade-card";
import { includedFrom } from "@/content/planos";
import { getPlanOffer } from "@/lib/plans-server";
import { ReferralHomeCard } from "@/components/admin/inicio/referral-home-card";
import { NixHomeCard } from "@/components/admin/inicio/nix-home-card";
import { NixFirstStepsCard } from "@/components/admin/inicio/nix-first-steps-card";
import { loadNixFirstSteps } from "@/lib/nix/first-steps";
import { HomeNotice } from "@/components/admin/inicio/home-notice";
import { QuickActions, type QuickAction } from "@/components/admin/inicio/quick-actions";
import { NeedsYou, type NeedItem } from "@/components/admin/inicio/needs-you";
import { VitrineOrders } from "@/components/admin/inicio/vitrine-orders";
import { TodayAgenda } from "@/components/admin/inicio/today-agenda";
import { nixAccess, nixActionsEnabled, nixLevelOf, nixVoiceEnabled } from "@/lib/nix/access";
import { NewsFlashes } from "@/components/admin/inicio/news-flashes";
import { NOVIDADES } from "@/content/novidades";
import { NOVIDADES_COOKIE, readDismissed, selectNovidades } from "@/lib/novidades";
import { PET_NICHE_ID } from "@/lib/pets";
import { createClient } from "@/lib/supabase/server";
import { PanelCard } from "@/components/ui/panel-card";
import type { RescheduleProps } from "@/components/admin/agenda/booking-actions";
import type { AdminContext } from "@/lib/admin";

type Role = AdminContext["role"];

export const dynamic = "force-dynamic";

// ---------------------------------------------------------------------
// PARTE 1 — O que entra em cada bloco (etapa 5 da reorganização, 19/12)
// ---------------------------------------------------------------------
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
/** "Ana, Bia e +2" */
const shortList = (names: string[], max = 2) =>
  names.length <= max
    ? names.join(names.length === 2 ? " e " : "")
    : `${names.slice(0, max).join(", ")} e +${names.length - max}`;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** Ações rápidas: cada papel vê só as suas (as telas conferem de novo) */
function quickActions(d: HomeData, role: Role, pro: boolean): QuickAction[] {
  const wholeTeam = role === "owner" || role === "reception" || role === "viewer";
  const list: QuickAction[] = [{ id: "novo-agendamento", href: "/admin/agenda?novo=1", icon: CalendarPlus, label: "Novo agendamento", short: "Agendar" }];
  if (role === "owner" || role === "reception") list.push({ id: "novo-cliente", href: "/admin/clientes?novo=1", icon: UserPlus, label: "Novo cliente" });
  if (wholeTeam && d.payments)
    list.push({ id: "receber", href: "/admin/agenda?pagamentos=1", icon: Wallet, label: "Receber pagamento", short: "Receber", badge: d.payments.count });
  if (d.remindersTomorrow !== null)
    list.push({ id: "lembretes", href: "/admin/lembretes", icon: Send, label: "Lembretes de amanhã", short: "Lembretes", badge: d.remindersTomorrow });
  if (pro) list.push({ id: "bloquear", href: "/admin/bloqueios", icon: Ban, label: "Bloquear horário", short: "Bloquear" });
  return list;
}

/** “Precisa de você”: só o que tem pendência (sem nada = “Tudo em dia”) */
function needItems(d: HomeData): NeedItem[] {
  const items: NeedItem[] = [];
  if (d.pendingConfirm > 0)
    items.push({ id: "confirmar", href: "/admin/agenda?status=pending", icon: CalendarCheck, count: d.pendingConfirm, label: plural(d.pendingConfirm, "pedido a confirmar", "pedidos a confirmar") });
  if (d.nixAsleep)
    items.push({
      id: "nix-atendente",
      href: "/admin/assinatura#nix-atendente",
      icon: MoonStar,
      label: "A Nix atendente está descansando",
      hint: d.nixAsleep === "pagamento" ? "pagamento em aberto: toque para abrir" : "toque para comprar uma recarga",
    });
  if (d.payments && d.payments.count > 0)
    items.push({
      id: "pagamentos",
      href: "/admin/agenda?pagamentos=1",
      icon: Wallet,
      count: d.payments.count,
      label: plural(d.payments.count, "pagamento a registrar", "pagamentos a registrar"),
      hint: `${brl(d.payments.total)} a receber`,
    });
  if (d.remindersTomorrow)
    items.push({ id: "lembretes", href: "/admin/lembretes", icon: Send, count: d.remindersTomorrow, label: plural(d.remindersTomorrow, "lembrete de amanhã para enviar", "lembretes de amanhã para enviar") });
  if (d.returns && d.returns.due > 0)
    items.push({ id: "retornos", href: "/admin/lembretes?dia=retornos", icon: RotateCcw, count: d.returns.due, label: plural(d.returns.due, "cliente na hora de voltar", "clientes na hora de voltar") });
  const birthdaysToday = (d.birthdays ?? []).filter((c) => c.inDays === 0);
  if (birthdaysToday.length)
    items.push({
      id: "aniversarios",
      href: birthdaysToday.length === 1 ? `/admin/clientes/${birthdaysToday[0].id}` : "/admin/clientes",
      icon: Cake,
      count: birthdaysToday.length,
      label: plural(birthdaysToday.length, "aniversariante hoje", "aniversariantes hoje"),
      hint: shortList(birthdaysToday.map((c) => firstName(c.name))),
    });
  if (d.whatsapp?.status === "disconnected")
    items.push({ id: "whatsapp", href: "/admin/configuracoes/whatsapp", icon: MessageCircle, label: "WhatsApp desconectado", hint: "toque para conectar de novo" });
  if (d.incompletePets > 0)
    items.push({ id: "pets", href: "/admin/clientes/pets-incompletos", icon: PawPrint, count: d.incompletePets, label: plural(d.incompletePets, "pet com cadastro incompleto", "pets com cadastro incompleto") });
  if (d.autoConfirmed > 0)
    items.push({
      id: "online",
      href: "/admin/agenda",
      icon: Sparkles,
      count: d.autoConfirmed,
      label: plural(d.autoConfirmed, "agendamento online novo", "agendamentos online novos"),
      hint: "confirmados sozinhos nas últimas 24 h",
      tone: "info",
    });
  return items;
}

/** Hora atual (HH:MM) no fuso do espaço: escolhe o atendimento “da vez” */
function nowInZone(tz: string) {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  } catch {
    return new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  }
}

// ---------------------------------------------------------------------
// PARTE 2 — Página
// ---------------------------------------------------------------------
type Props = { searchParams: { "bem-vindo"?: string } };

export default async function Dashboard({ searchParams }: Props) {
  const ctx = await getAdminContext();
  const { business, role, professionalId } = ctx;
  const isOwner = role === "owner";
  // plano (cache do layout) e consultas do Início na mesma rodada
  const d = await loadHome({ role, professionalId }, business as never, getPlanContext(business.id));
  const plan = d.plan;
  const pro = allows(plan, "profissional");
  const jar = cookies();

  // --- Um aviso por vez: primeiros passos com a Nix > configuração inicial > upgrade > confirmação automática > Indique e ganhe
  const onboardingPref = readOnboardingPref(jar.get(ONBOARDING_COOKIE)?.value);
  const showsOnboarding = (role === "viewer" || (isOwner && !plan.internal)) && onboardingPref !== "hidden";
  const onboarding = showsOnboarding && d.onboarding && d.onboarding.doneCount < d.onboarding.total ? d.onboarding : null;
  const welcome = searchParams["bem-vindo"] === "1";
  const snoozed = (id: string) => !!jar.get(`${HOME_NOTICE_COOKIE}${id}`);

  const biz = business as unknown as { online_confirm_mode?: string; online_confirm_reviewed_at?: string | null; referral_code?: string | null };
  // 81: Grátis/Básico — o que o Profissional e o Equipe acrescentam
  const showUpgrade = isOwner && !plan.internal && !pro;
  // confirmação automática: aviso para contas antigas
  const showConfirmIntro = isOwner && pro && biz.online_confirm_mode === "manual" && !biz.online_confirm_reviewed_at;
  // Indique e ganhe (56): só a matriz, em todos os planos
  const referralCode = isOwner ? biz.referral_code : null;
  // Primeiro acesso com a Nix (período grátis): vem antes de tudo, até concluir ou pular
  const nix = nixAccess(ctx, plan);
  const nixPassos = (business as unknown as { onboarding?: Record<string, boolean> | null }).onboarding?.nix_passos;
  const firstSteps =
    isOwner && nix.kind === "teste" && !nixPassos && nixActionsEnabled(business, role, nix)
      ? await loadNixFirstSteps(business as never, nixVoiceEnabled(nix))
      : null;
  const notice = firstSteps
    ? null
    : onboarding
      ? "onboarding"
      : ([
          showUpgrade && "upgrade",
          showConfirmIntro && "confirmacao",
          referralCode && "indique",
        ].find((id): id is string => !!id && !snoozed(id)) ?? null);
  const upgradeInc = notice === "upgrade" ? includedFrom(await getPlanOffer(business.id)) : {};

  const greeting = role === "staff" && d.meName ? firstName(d.meName) : business.name;
  // card pequeno da Nix (matriz e recepção): nível pelo plano + “Falar com a Nix”
  const nixLevel = nixLevelOf(nix);

  // Novidades da semana: filtradas por nicho (pet × outros), plano e papel; convite da Nix fixo no fim
  const isPet = business.subcategory === PET_NICHE_ID;
  const ownerLike = isOwner || role === "viewer";
  const supabase = createClient();
  const [incompletePets, waAuto] = await Promise.all([
    isPet && role !== "staff"
      ? supabase.from("pets").select("id", { count: "exact", head: true })
          .eq("business_id", business.id).eq("active", true).or("size.is.null,coat_type.is.null")
          .then((r) => r.count ?? 0)
      : 0,
    role !== "staff"
      ? supabase.from("whatsapp_settings").select("auto_enabled").eq("business_id", business.id).maybeSingle()
          .then((r) => !!(r.data as { auto_enabled?: boolean } | null)?.auto_enabled)
      : false,
  ]);
  const knownIds = new Set(NOVIDADES.map((n) => n.id));
  const dismissed = Array.from(readDismissed(cookies().get(NOVIDADES_COOKIE)?.value)).filter((id) => knownIds.has(id));
  const novidades = selectNovidades(
    {
      today: d.today,
      pet: isPet,
      papel: ownerLike ? "matriz" : role === "reception" ? "recepcao" : "profissional",
      plano: plan.accessKind,
      whatsappAuto: waAuto,
      googleReviewSet: !!(business as unknown as { google_review_url?: string | null }).google_review_url,
      petsIncompletos: incompletePets,
      nix: {
        nivel: nixLevel,
        bloqueada: nix.kind === "bloqueado",
        acoes: nixActionsEnabled(business, role, nix),
        voz: nixVoiceEnabled(nix),
      },
    },
    new Set(dismissed)
  );

  // Agenda de hoje: os botões e diálogos da Agenda (Confirmar, Concluir, Pagamento)
  const reschedule: RescheduleProps = {
    professionals: [],
    canChooseProfessional: role === "owner" || role === "reception",
    canFit: pro,
    canReopen: role === "owner" || role === "reception",
    canOverlay: (role === "owner" || role === "reception" || role === "staff") && pro,
    today: d.today,
  };

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 md:space-y-8 md:p-8">
      <header className="text-center">
        <p className="text-sm text-muted-foreground first-letter:uppercase">{longDate(d.today)}</p>
        <h1 className="mt-1 text-3xl md:text-4xl">Olá, {greeting} <Ajuda id="inicio" className="-ml-2" /></h1>
      </header>

      {firstSteps && (
        <NixFirstStepsCard {...firstSteps} welcome={welcome} ownerName={(business as { owner_name?: string | null }).owner_name} />
      )}

      <QuickActions items={quickActions(d, role, pro)} />

      {notice === "onboarding" && onboarding && (
        <OnboardingCard
          items={onboarding.items}
          doneCount={onboarding.doneCount}
          total={onboarding.total}
          initialExpanded={onboardingPref === "expanded"}
          slug={business.slug}
          welcome={welcome && !nixPassos}
          ownerName={(business as { owner_name?: string | null }).owner_name}
        />
      )}
      {notice === "upgrade" && (
        <HomeNotice id="upgrade">
          <UpgradeCard plan={plan} inc={upgradeInc} isOwner={isOwner} where="inicio" />
        </HomeNotice>
      )}
      {notice === "confirmacao" && (
        <HomeNotice id="confirmacao">
          <ConfirmIntroCard />
        </HomeNotice>
      )}
      {notice === "indique" && referralCode && (
        <HomeNotice id="indique">
          <ReferralHomeCard code={referralCode} />
        </HomeNotice>
      )}

      <NeedsYou items={needItems(d)} />

      {/* Pedidos da vitrine (matriz, recepção e demo): some quando não há nenhum esperando */}
      {d.vitrineOrders.total > 0 && (
        <VitrineOrders orders={d.vitrineOrders.list} total={d.vitrineOrders.total} businessName={business.name} />
      )}

      {/* grid-cols-1 = minmax(0, 1fr): no celular a coluna não cresce com nome/serviço comprido (rolagem lateral) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        <TodayAgenda
          bookings={d.bookings}
          nowTime={nowInZone(business.timezone || "America/Sao_Paulo")}
          businessName={business.name}
          slug={business.slug}
          fullAccess={plan.tier === "completo"}
          reschedule={reschedule}
        />

        <aside className="min-w-0 space-y-4" aria-label="Resumo">
          {d.cash && (
            <PanelCard title="Caixa de hoje" icon={Wallet} bodyClassName="p-4" data-testid="card-caixa-hoje">
              <dl className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <dt className="text-xs text-muted-foreground">Entrou</dt>
                  <dd className="mt-0.5 truncate font-heading text-base text-green-800">{brl(d.cash.income)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Saiu</dt>
                  <dd className="mt-0.5 truncate font-heading text-base text-red-800">{brl(d.cash.expense)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Saldo</dt>
                  <dd className="mt-0.5 truncate font-heading text-base">{brl(d.cash.income - d.cash.expense)}</dd>
                </div>
              </dl>
              <Link
                href="/admin/caixa"
                className="tap-target mt-2 inline-flex items-center text-sm font-semibold text-primary underline-offset-4 hover:underline"
                data-testid="link-abrir-caixa"
              >
                Abrir o caixa
              </Link>
            </PanelCard>
          )}

          {d.earnings && (
            <PanelCard title="Meus ganhos do mês" icon={HandCoins} bodyClassName="p-4" data-testid="card-meus-ganhos">
              <p className="font-heading text-2xl">{brl(d.earnings.value)}</p>
              <p className="text-sm text-muted-foreground">
                {d.earnings.commission
                  ? `${d.earnings.count} ${plural(d.earnings.count, "concluído", "concluídos")} · ${String(d.earnings.commission).replace(".", ",")}%`
                  : "percentual não definido"}
              </p>
              <Link
                href="/admin/ganhos"
                className="tap-target mt-1 inline-flex items-center text-sm font-semibold text-primary underline-offset-4 hover:underline"
                data-testid="link-meus-ganhos"
              >
                Ver detalhes
              </Link>
            </PanelCard>
          )}

          {nix.kind !== "oculto" && !firstSteps && <NixHomeCard nivel={nixLevel ?? "descansando"} matriz={isOwner} />}

          {/* Novidades da semana: por nicho, plano e papel; convite da Nix fixo no último card */}
          <NewsFlashes cards={novidades} dismissed={dismissed} coluna />

          <VitrineLinkCard slug={business.slug} cardOnly={!pro} linkOff={!plan.linkOn} compact />
        </aside>
      </div>
    </main>
  );
}
