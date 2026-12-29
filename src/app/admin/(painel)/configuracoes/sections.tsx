import type { LucideIcon } from "lucide-react";
import { BadgePercent, Bot, CalendarCheck, Clock, Landmark, Link2, MessageCircle, MessageCircleHeart, Repeat, Star, Store } from "lucide-react";
import type { AjudaId } from "@/content/ajuda";
import { createClient } from "@/lib/supabase/server";
import { requireRoles } from "@/lib/admin";
import { ProfileForm } from "@/components/admin/configuracoes/profile-form";
import { getActiveNiches } from "@/lib/niches";
import { LinkForm } from "@/components/admin/configuracoes/link-form";
import { HoursForm } from "@/components/admin/configuracoes/hours-form";
import { WhatsappForm, type WhatsappPanelStatus } from "@/components/admin/configuracoes/whatsapp-form";
import { allows, getPlanContext } from "@/lib/plan";
import { defaultProviderName } from "@/lib/whatsapp/provider";
import { queueV2Enabled } from "@/lib/whatsapp/queue";
import type { WhatsappStats } from "@/components/admin/configuracoes/whatsapp-messages";
import { loadFiscal } from "@/lib/faturamento-data";
import { FiscalForm } from "@/components/admin/configuracoes/fiscal-form";
import { ConfirmModeForm } from "@/components/admin/configuracoes/confirm-mode-form";
import { DiscountForm } from "@/components/admin/configuracoes/discount-form";
import { PackageRenewForm } from "@/components/admin/configuracoes/package-renew-form";
import { GoogleReviewForm } from "@/components/admin/configuracoes/google-review-form";
import { CONFIRM_MODES, isConfirmMode, type ConfirmMode } from "@/lib/confirm-mode";
import { REGIME_LABEL } from "@/lib/faturamento";
import { hoursSummary } from "@/lib/settings-summary";
import { VitrinePlanNote } from "@/components/admin/vitrine-plan-note";
import { LockedFeatureCard } from "@/components/admin/locked-feature";
import { vitrineLabel } from "@/lib/vitrine-url";
import { getNixAtendente, nixAtendenteSales, type NixAtendenteView } from "@/lib/addons";
import { NixAtendenteForm, type NixAtendenteSituation } from "@/components/admin/configuracoes/nix-atendente-form";
import { NIX_ATENDENTE_TEXT } from "@/content/nix";
import { AgenteWhatsappForm } from "@/components/admin/configuracoes/agente-whatsapp-form";
import { loadAgentProfile, loadAgentSource } from "@/lib/agente-whatsapp-data";

// Seções de Configurações (reorganização, etapa 3, 18/12): cada uma vira um card na tela de
// Configurações e abre numa página própria (/admin/configuracoes/<id>). Os dados são lidos uma vez
// aqui: o card mostra o resumo e a página desenha só o formulário da seção aberta (render).

type FullBusiness = {
  id: string;
  slug: string;
  name: string;
  segment: string;
  subcategory: string | null;
  tagline: string | null;
  description: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  instagram: string | null;
  hero_image: string | null;
  whatsapp: string | null;
  whatsapp_message: string | null;
  custom_domain: string | null;
  is_published: boolean;
  slot_step_min: number;
  booking_notice_min: number;
  online_confirm_mode: string | null;
  staff_discount_max_pct: number | string | null;
  package_auto_renew?: boolean | null;
  google_review_url?: string | null;
};

export type SettingsGroup = "espaco" | "atendimento";

export const SETTINGS_GROUPS: { id: SettingsGroup; title: string }[] = [
  { id: "espaco", title: "Seu espaço e vitrine" },
  { id: "atendimento", title: "Atendimento e cobrança" },
];

export type SettingsSection = {
  /** trecho do endereço: /admin/configuracoes/<id> (o antigo /admin/configuracoes#<id> redireciona) */
  id: string;
  group: SettingsGroup;
  icon: LucideIcon;
  title: string;
  /** estado atual em poucas palavras (ex.: "seg a sáb, 9h–19h"); vira a frase do card */
  summary: string;
  description: string;
  /** sem o plano: selo do card (o card abre a tela com o cadeado) */
  lockedLabel?: string;
  help?: AjudaId;
  render: () => React.ReactNode | Promise<React.ReactNode>;
};

/** situação da Nix atendente numa palavra (card e tela); a regra de atender é do banco (state) */
function nixSituation(v: NixAtendenteView): NixAtendenteSituation {
  if (v.status === "aguardando_pagamento") return "aguardando";
  const over = v.status === "cancelado" && (!v.cancelAt || new Date(v.cancelAt) <= new Date());
  if (v.status === null || v.status === "encerrado" || over) return "sem-adicional";
  if (!v.enabled) return "desligada";
  if (v.state === "ativo") return "atendendo";
  if (v.state === "dormente") return v.status === "inadimplente" ? "vencida" : "dormente";
  return "indisponivel";
}

export async function loadSettings() {
  const ctx = await requireRoles(["owner", "viewer"]);
  const { business, role } = ctx;
  const b = business as unknown as FullBusiness;
  const supabase = createClient();

  const [{ data: hours }, plan, { data: wa }, fiscal, { data: waStats }, nixView] = await Promise.all([
    supabase.from("business_hours").select("weekday, closed, open_time, close_time").eq("business_id", b.id),
    getPlanContext(b.id),
    supabase.rpc("whatsapp_panel_status", { p_business: b.id }),
    loadFiscal(b.id),
    // 42: números dos últimos 7 dias por tipo (antes da migration: erro → sem o cartão)
    supabase.rpc("whatsapp_auto_stats", { p_business: b.id }),
    // Nix atendente (103): só a matriz lê a situação
    role === "owner" ? getNixAtendente(b.id) : null,
  ]);

  const waPanel = (wa as WhatsappPanelStatus | null) ?? null;
  // instância da Evolution, ou conexão nova com WHATSAPP_PROVIDER=evolution (Z-API já cadastrada continua Z-API)
  const waEvolution =
    waPanel?.provider === "evolution" ||
    (defaultProviderName() === "evolution" && !(waPanel?.provider === "zapi" && waPanel.has_instance));

  const confirmMode: ConfirmMode = isConfirmMode(b.online_confirm_mode ?? "") ? (b.online_confirm_mode as ConfirmMode) : "manual";
  const discount = Number(b.staff_discount_max_pct ?? 0);
  const hourRows = (hours ?? []).map((h) => ({
    weekday: h.weekday,
    closed: h.closed,
    open_time: h.open_time ?? "",
    close_time: h.close_time ?? "",
  }));
  // 59: vitrine com agendamento online (e a confirmação automática) só a partir do Profissional
  const pro = allows(plan, "profissional");
  const proLock = pro ? undefined : "Profissional";
  const showWhatsapp = pro && !!waPanel && (waEvolution || waPanel.genix_enabled);
  const waStatus = waPanel?.status === "connected" ? "conectado" : waPanel?.status === "disconnected" ? "desconectado" : "não conectado";

  // com a venda desligada, a seção só aparece para quem já contratou
  const nixNow = nixView ? nixSituation(nixView) : null;
  const showNix = !!nixNow && (nixAtendenteSales() || nixNow !== "sem-adicional");

  const sections: SettingsSection[] = [
    {
      id: "perfil",
      group: "espaco",
      icon: Store,
      help: "perfil-espaco",
      title: "Perfil e WhatsApp",
      summary: [b.name, [b.city, b.state].filter(Boolean).join("/")].filter(Boolean).join(" · "),
      description: "Informações exibidas na vitrine e no diretório.",
      render: async () => (
        <ProfileForm key={`p-${b.slug}`} initial={b} niches={await getActiveNiches()} readOnly={role !== "owner"} />
      ),
    },
    {
      id: "link",
      group: "espaco",
      icon: Link2,
      help: "link-vitrine",
      title: "Link da vitrine",
      summary: `${vitrineLabel(b.slug)} · ${b.is_published ? "publicada" : "não publicada"}${!plan.linkOn ? " · link desligado" : pro ? "" : " · cartão de visita"}`,
      description: "O endereço que você divulga no Instagram e no WhatsApp.",
      render: () => (
        <>
          {!pro && <VitrinePlanNote className="mb-4" linkOff={!plan.linkOn} />}
          <LinkForm key={`l-${b.slug}`} initial={{ slug: b.slug, custom_domain: b.custom_domain, is_published: b.is_published }} />
        </>
      ),
    },
    {
      id: "horarios",
      group: "espaco",
      icon: Clock,
      help: "horarios",
      title: "Horários e agendamento",
      summary: hoursSummary(hourRows),
      description: "Define os horários oferecidos na vitrine.",
      render: () => <HoursForm initial={hourRows} slotStep={b.slot_step_min} noticeMin={b.booking_notice_min} />,
    },
    // 103, etapa 4: ligar e desligar a Nix na vitrine (contratar e pagar ficam na Assinatura)
    ...(showNix && nixNow && nixView
      ? [
          {
            id: "nix-atendente",
            group: "espaco" as const,
            icon: MessageCircleHeart,
            help: "nix-atendente" as const,
            title: "Nix atendente",
            summary: NIX_ATENDENTE_TEXT.settings.summary[nixNow],
            description: "A Nix responde seus clientes na vitrine e manda os pedidos para você confirmar.",
            render: () => <NixAtendenteForm situation={nixNow} enabled={nixView.enabled} showBilling={nixAtendenteSales()} />,
          },
        ]
      : []),
    // 101: o pedido de avaliação vai para o Google (mesmo plano do pedido, 59)
    {
      id: "avaliacoes",
      group: "espaco",
      icon: Star,
      help: "avaliacao-google",
      title: "Avaliações no Google",
      summary: pro ? (b.google_review_url ? "Link salvo" : "Sem link") : "Pedido de avaliação no Google",
      lockedLabel: proLock,
      description: "O link que o botão “Avaliação” manda ao cliente depois do atendimento.",
      render: () =>
        pro ? (
          <GoogleReviewForm initial={b.google_review_url ?? null} readOnly={role !== "owner"} />
        ) : (
          <LockedFeatureCard feature="avaliacaoGoogle" />
        ),
    },
    {
      id: "confirmacao",
      group: "atendimento",
      icon: CalendarCheck,
      help: "confirmacao-automatica",
      title: "Confirmação online",
      summary: pro ? CONFIRM_MODES.find((m) => m.value === confirmMode)?.label ?? "" : "Pedidos feitos na vitrine",
      lockedLabel: proLock,
      description: "Decide se o pedido feito na vitrine já entra confirmado ou espera você confirmar.",
      render: () => (pro ? <ConfirmModeForm initial={confirmMode} /> : <LockedFeatureCard feature="vitrine" />),
    },
    // WhatsApp automático (beta), num plano pago. Evolution: o dono conecta pelo QR antes
    // da liberação da Genix (sem ela nada é enviado). Z-API: só depois da liberação.
    ...(showWhatsapp && waPanel
      ? [
          {
            id: "whatsapp",
            group: "atendimento" as const,
            icon: MessageCircle,
            help: "whatsapp-automatico" as const,
            title: "WhatsApp automático (beta)",
            summary: `${waStatus[0].toUpperCase()}${waStatus.slice(1)}, envio ${waPanel.auto_enabled ? "ligado" : "desligado"}`,
            description: "Confirmação, lembretes e parabéns enviados sozinhos do WhatsApp do seu espaço.",
            render: () => (
              <WhatsappForm
                initial={waPanel}
                selfConnect={waEvolution}
                businessName={b.name}
                canEdit={role === "owner"}
                queueV2={queueV2Enabled()}
                stats={(waStats as WhatsappStats | null) ?? null}
              />
            ),
          },
        ]
      : []),
    // 109: textos para o agente de IA do aplicativo WhatsApp Business (todos os planos; os dados só são lidos ao abrir)
    {
      id: "agente-whatsapp",
      group: "atendimento",
      icon: Bot,
      help: "agente-whatsapp",
      title: "Agente do WhatsApp",
      summary: "Textos prontos para o WhatsApp Business",
      description: "Ensine o agente de IA do seu WhatsApp Business com os dados do seu espaço.",
      render: async () => {
        const [source, profile] = await Promise.all([loadAgentSource(b.id, role), loadAgentProfile(b.id)]);
        if (!source) return <p className="text-sm">Não foi possível ler os dados do espaço. Recarregue a página.</p>;
        return (
          <AgenteWhatsappForm source={source} initial={profile.answers} initialPasted={profile.pasted} ready={profile.ready} readOnly={role !== "owner"} />
        );
      },
    },
    // 72: pacotes com renovação automática (mesmo plano dos pacotes)
    {
      id: "pacotes",
      group: "atendimento",
      icon: Repeat,
      help: "renovacao-automatica",
      title: "Renovação de pacotes",
      summary: pro ? (b.package_auto_renew ? "Ligada" : "Desligada") : "Pacote novo quando o atual termina",
      lockedLabel: proLock,
      description: "Para cliente fixo: o próximo pacote nasce sozinho quando o atual termina.",
      render: () =>
        pro ? (
          <PackageRenewForm initial={!!b.package_auto_renew} readOnly={role !== "owner"} />
        ) : (
          <LockedFeatureCard feature="pacotes" />
        ),
    },
    {
      id: "descontos",
      group: "atendimento",
      icon: BadgePercent,
      help: "descontos",
      title: "Descontos",
      summary: discount > 0 ? `Profissional pode dar até ${discount}%` : "Profissional sem desconto",
      description: "Quanto o profissional pode descontar ao editar um agendamento.",
      render: () => <DiscountForm initial={discount} readOnly={role !== "owner"} />,
    },
    {
      id: "enquadramento",
      group: "atendimento",
      icon: Landmark,
      help: "enquadramento",
      title: "Enquadramento",
      summary: fiscal.regime ? REGIME_LABEL[fiscal.regime] : "Não definido",
      description: "Usado para acompanhar os limites de faturamento e montar o relatório para o contador.",
      render: () => <FiscalForm initial={fiscal} />,
    },
  ];

  return { ...ctx, b, plan, sections };
}
