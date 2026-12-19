import { attendeeName, tutorLine } from "@/lib/pets";
import { Ajuda } from "@/components/ajuda";
import { cookies } from "next/headers";
import Link from "next/link";
import {
  Cake,
  CalendarCheck,
  CalendarDays,
  HandCoins,
  MessageCircle,
  RotateCcw,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { getAdminContext } from "@/lib/admin";
import { allows, getPlanContext } from "@/lib/plan";
import { loadHome, type HomeData } from "@/lib/dashboard-data";
import { OnboardingCard } from "@/components/admin/onboarding-card";
import { ONBOARDING_COOKIE, readOnboardingPref } from "@/lib/ui-prefs";
import { brl, longDate } from "@/lib/format";
import { StatusBadge } from "@/components/admin/status-badge";
import { VitrineLinkCard } from "@/components/admin/vitrine-link-card";
import { ConfirmIntroCard } from "@/components/admin/confirm-intro-card";
import { UpgradeCard } from "@/components/admin/assinatura/upgrade-card";
import { includedFrom } from "@/content/planos";
import { getPlanOffer } from "@/lib/plans-server";
import { HomeTile, type HomeTileTone } from "@/components/admin/inicio/home-tile";
import { ReferralHomeCard } from "@/components/admin/inicio/referral-home-card";
import { NixHomeCard } from "@/components/admin/inicio/nix-home-card";
import { nixAccess, nixActionsEnabled, nixLevelOf, nixVoiceEnabled } from "@/lib/nix/access";
import { NewsFlashes } from "@/components/admin/inicio/news-flashes";
import { NOVIDADES } from "@/content/novidades";
import { NOVIDADES_COOKIE, readDismissed, selectNovidades } from "@/lib/novidades";
import { PET_NICHE_ID } from "@/lib/pets";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { PanelCard } from "@/components/ui/panel-card";
import type { BookingStatus } from "@/lib/types";
import type { LucideIcon } from "lucide-react";

export const dynamic = "force-dynamic";

// ---------------------------------------------------------------------
// PARTE 1 — Quadros (cada um só para quem tem permissão)
// ---------------------------------------------------------------------
type Tile = {
  id: string;
  href: string;
  icon: LucideIcon;
  title: string;
  value: string;
  hint: string;
  tone?: HomeTileTone;
  textValue?: boolean;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
/** "Ana, Bia e +2" */
const shortList = (names: string[], max = 2) =>
  names.length <= max
    ? names.join(names.length === 2 ? " e " : "")
    : `${names.slice(0, max).join(", ")} e +${names.length - max}`;

// 4c (14/12): sem os quadros Plano, Próximo bloqueio/feriado e Falta configurar (pedido do Leonardo)
function buildTiles(d: HomeData): Tile[] {
  const tiles: Tile[] = [];

  // Hoje
  const t = d.todayTile;
  tiles.push(
    t.pendingConfirm > 0
      ? {
          id: "hoje",
          href: "/admin/agenda?status=pending",
          icon: CalendarCheck,
          title: "Hoje",
          value: String(t.count),
          hint: `${plural(t.count, "atendimento", "atendimentos")} · ${t.pendingConfirm} a confirmar`,
          tone: "alerta",
        }
      : {
          id: "hoje",
          href: "/admin/agenda",
          icon: CalendarCheck,
          title: "Hoje",
          value: String(t.count),
          hint: t.count === 0 ? "nenhum atendimento hoje" : `${plural(t.count, "atendimento", "atendimentos")} · ${t.done} concluído${t.done === 1 ? "" : "s"}`,
          tone: t.count === 0 ? "calmo" : "normal",
        }
  );

  // Pagamentos pendentes
  if (d.payments) {
    tiles.push(
      d.payments.count > 0
        ? {
            id: "pagamentos",
            href: "/admin/agenda?pagamentos=1",
            icon: Wallet,
            title: "Pagamentos pendentes",
            value: String(d.payments.count),
            hint: `${brl(d.payments.total)} a receber`,
            tone: "alerta",
          }
        : {
            id: "pagamentos",
            href: "/admin/agenda?pagamentos=1",
            icon: Wallet,
            title: "Pagamentos pendentes",
            value: "Tudo em dia",
            hint: "nenhum pagamento a registrar",
            tone: "calmo",
            textValue: true,
          }
    );
  }

  // Caixa do mês (dono)
  if (d.cash) {
    tiles.push({
      id: "caixa",
      href: "/admin/financeiro",
      icon: TrendingUp,
      title: "Caixa do mês",
      value: brl(d.cash.income),
      hint: d.cash.income || d.cash.expense ? `Saldo ${brl(d.cash.income - d.cash.expense)}` : "nenhuma entrada ainda",
      tone: d.cash.income || d.cash.expense ? "normal" : "calmo",
      textValue: true,
    });
  }

  // Meus ganhos (profissional)
  if (d.earnings) {
    const pct = String(d.earnings.commission).replace(".", ",");
    tiles.push({
      id: "ganhos",
      href: "/admin/ganhos",
      icon: HandCoins,
      title: "Meus ganhos",
      value: brl(d.earnings.value),
      hint: d.earnings.commission
        ? `${plural(d.earnings.count, "concluído", "concluídos")} no mês · ${pct}%`
        : "percentual não definido",
      tone: d.earnings.count ? "normal" : "calmo",
      textValue: true,
    });
  }

  // WhatsApp automático (dono)
  if (d.whatsapp) {
    const w = d.whatsapp;
    tiles.push(
      w.status === "disconnected"
        ? {
            id: "whatsapp",
            href: "/admin/configuracoes/whatsapp",
            icon: MessageCircle,
            title: "WhatsApp",
            value: "Desconectado",
            hint: "toque para conectar de novo",
            tone: "alerta",
            textValue: true,
          }
        : w.status === "connected"
          ? {
              id: "whatsapp",
              href: "/admin/configuracoes/whatsapp",
              icon: MessageCircle,
              title: "WhatsApp",
              value: "Conectado",
              hint: w.autoEnabled ? `${plural(w.sentToday, "mensagem enviada", "mensagens enviadas")} hoje` : "envio automático desligado",
              textValue: true,
            }
          : {
              id: "whatsapp",
              href: "/admin/configuracoes/whatsapp",
              icon: MessageCircle,
              title: "WhatsApp",
              value: "Não conectado",
              hint: "conecte pelo QR code",
              textValue: true,
            }
    );
  }

  // Aniversários (dono e recepção)
  if (d.birthdays) {
    const list = d.birthdays;
    const names = list.map((c) => `${firstName(c.name)}${c.inDays === 0 ? " (hoje)" : ""}`);
    tiles.push(
      list.length > 0
        ? {
            id: "aniversarios",
            href: list.length === 1 ? `/admin/clientes/${list[0].id}` : "/admin/clientes",
            icon: Cake,
            title: "Aniversários",
            value: String(list.length),
            hint: shortList(names),
          }
        : {
            id: "aniversarios",
            href: "/admin/clientes",
            icon: Cake,
            title: "Aniversários",
            value: "Nenhum",
            hint: "nos próximos 7 dias",
            tone: "calmo",
            textValue: true,
          }
    );
  }

  // Retornos (dono e recepção, planos pagos)
  if (d.returns) {
    const { due, soon } = d.returns;
    tiles.push(
      due > 0
        ? {
            id: "retornos",
            href: "/admin/lembretes?dia=retornos",
            icon: RotateCcw,
            title: "Retornos",
            value: String(due),
            hint: `na hora de voltar${soon ? ` · +${soon} em 7 dias` : ""}`,
          }
        : {
            id: "retornos",
            href: "/admin/lembretes?dia=retornos",
            icon: RotateCcw,
            title: "Retornos",
            value: "Tudo em dia",
            hint: soon ? `${soon} nos próximos 7 dias` : "ninguém na fila",
            tone: "calmo",
            textValue: true,
          }
    );
  }

  return tiles;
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

  // Configuração inicial: matriz (e a demo, só para ver); "Ocultar" fica no cookie deste navegador
  const onboardingPref = readOnboardingPref(cookies().get(ONBOARDING_COOKIE)?.value);
  const showsOnboarding = (role === "viewer" || (isOwner && !plan.internal)) && onboardingPref !== "hidden";
  const onboarding = showsOnboarding ? d.onboarding : null;
  const welcome = searchParams["bem-vindo"] === "1";

  // Confirmação automática: aviso para contas antigas
  const biz = business as unknown as { online_confirm_mode?: string; online_confirm_reviewed_at?: string | null };
  const showConfirmIntro = isOwner && allows(plan, "profissional") && biz.online_confirm_mode === "manual" && !biz.online_confirm_reviewed_at;

  // Indique e ganhe (56): só a matriz, em todos os planos (inclusive Grátis, teste e só consulta).
  // Sem código (não deveria existir: coluna not null) o card não aparece; nada é gerado aqui.
  const referralCode = isOwner ? (business as unknown as { referral_code?: string | null }).referral_code : null;

  const tiles = buildTiles(d);

  // 81: card de upgrade no Grátis e no Básico (o que o Profissional e o Equipe acrescentam)
  const showUpgrade = isOwner && !plan.internal && !allows(plan, "profissional");
  const upgradeInc = showUpgrade ? includedFrom(await getPlanOffer(business.id)) : {};
  const greeting = role === "staff" && d.meName ? firstName(d.meName) : business.name;
  // 4c: card da Nix (matriz e recepção): Consultora/Assistente com atalhos; Grátis e Básico, descansando
  const nix = nixAccess(ctx, plan);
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
    ownerLike
      ? !!d.whatsapp?.autoEnabled
      : role === "reception"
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

  return (
    <main className="mx-auto max-w-6xl space-y-8 p-4 md:space-y-10 md:p-8">
      <header className="text-center">
        <p className="text-sm text-muted-foreground first-letter:uppercase">{longDate(d.today)}</p>
        <h1 className="mt-1 text-3xl md:text-4xl">Olá, {greeting} <Ajuda id="inicio" className="-ml-2" /></h1>
      </header>

      {onboarding && onboarding.doneCount < onboarding.total && (
        <OnboardingCard
          items={onboarding.items}
          doneCount={onboarding.doneCount}
          total={onboarding.total}
          initialExpanded={onboardingPref === "expanded"}
          slug={business.slug}
          welcome={welcome}
          ownerName={(business as { owner_name?: string | null }).owner_name}
        />
      )}

      {/* 81: Grátis/Básico — o que o Profissional e o Equipe acrescentam + teste do Equipe (1 vez) */}
      {showUpgrade && <UpgradeCard plan={plan} inc={upgradeInc} isOwner={isOwner} where="inicio" />}

      {showConfirmIntro && <ConfirmIntroCard />}

      {d.autoConfirmed > 0 && (
        <Link
          href="/admin/agenda"
          className="flex items-center justify-between gap-4 rounded-2xl border border-green-200 bg-green-50 p-4 text-green-900 transition-colors hover:bg-green-100"
          data-testid="linha-confirmados-automaticamente"
        >
          <span>
            <strong>{d.autoConfirmed}</strong>{" "}
            {d.autoConfirmed === 1
              ? "novo agendamento online confirmado automaticamente (24 h)"
              : "novos agendamentos online confirmados automaticamente (24 h)"}
          </span>
          <span className="text-sm font-semibold underline">Ver agenda</span>
        </Link>
      )}

      {/* 4c: a Nix em destaque, acima dos quadros */}
      {/* Grátis e Básico: a Nix aparece descansando (ao toque, avisa que precisa mudar de plano) */}
      {nix.kind !== "oculto" && (
        <NixHomeCard
          nivel={nixLevel ?? "descansando"}
          voz={nixVoiceEnabled(nix)}
          acoes={nixActionsEnabled(business, role, nix)}
          matriz={isOwner}
        />
      )}

      {/* Novidades da semana (componente isolado: a etapa 5 da reorganização só muda esta linha de lugar) */}
      <NewsFlashes cards={novidades} dismissed={dismissed} />

      {/* Quadros: no computador (lg+) todos numa linha só, encolhendo para caber */}
      <section aria-label="Resumo" className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-flow-col lg:auto-cols-[minmax(0,1fr)] lg:grid-cols-none lg:gap-2 xl:gap-3" data-testid="quadros-inicio">
        {tiles.map((t) => (
          <HomeTile key={t.id} {...t} />
        ))}
      </section>

      {referralCode && <ReferralHomeCard code={referralCode} />}

      {/* grid-cols-1 = minmax(0, 1fr): no celular a coluna não cresce com nome/serviço comprido (rolagem lateral) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_300px]">
        {/* Agenda de hoje */}
        <PanelCard
          title="Agenda de hoje"
          icon={CalendarDays}
          bodyClassName="p-0"
          data-testid="card-agenda-hoje"
          actions={
            <Button asChild variant="band" size="sm">
              <Link href="/admin/agenda" data-testid="btn-abrir-agenda">
                Abrir agenda
              </Link>
            </Button>
          }
        >

          {d.bookings.length === 0 ? (
            <p className="p-8 text-center text-muted-foreground">
              Nenhum atendimento hoje. Compartilhe o link da vitrine para receber agendamentos.
            </p>
          ) : (
            <ul className="divide-y">
              {d.bookings.map((b) => (
                <li key={b.id} className="flex items-center gap-4 p-4 md:px-5" data-testid={`agenda-hoje-${b.id}`}>
                  <div className="w-14 shrink-0 text-center">
                    <p className="font-semibold">{b.start_time.slice(0, 5)}</p>
                    <p className="text-xs text-muted-foreground">{b.end_time.slice(0, 5)}</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{attendeeName(b)}</p>
                    {tutorLine(b) && <p className="truncate text-xs text-muted-foreground">{tutorLine(b)}</p>}
                    <p className="truncate text-sm text-muted-foreground">
                      {b.service_name} com {b.professional_name}
                    </p>
                  </div>
                  <StatusBadge status={b.status as BookingStatus} startedTime={b.started_time} />
                </li>
              ))}
            </ul>
          )}
        </PanelCard>

        <VitrineLinkCard slug={business.slug} cardOnly={!allows(plan, "profissional")} linkOff={!plan.linkOn} />
      </div>
    </main>
  );
}
