import { Ajuda } from "@/components/ajuda";
import { Check, Clock, CreditCard, ExternalLink, Sparkles, XCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireRoles } from "@/lib/admin";
import { allows, getPlanContext, nextTrialStage, PLAN_NAMES, recommendedKind } from "@/lib/plan";
import {
  cycleOfBilling, cycleOfPlanId, isLegacyPlanId, kindOfPlanId, PAID_KINDS, paidRank, type Cycle, type PaidKind,
} from "@/lib/plan-ids";
import { brl } from "@/lib/format";
import { getPlanOffer, getPricing, plansPreview } from "@/lib/plans-server";
import { hasListPrice, offerEndLabel, offerOpen, type OfferPlan } from "@/lib/plans-public";
import { includedFrom, LAUNCH_TEXT, PLAN_PROMISE, TRIAL_CTA, yearlyBonus } from "@/content/planos";
import { UpgradeCard } from "@/components/admin/assinatura/upgrade-card";
import { PlansComparison } from "@/components/plans-comparison";
import { Button } from "@/components/ui/button";
import { PanelCard } from "@/components/ui/panel-card";
import {
  SubscribeForm, type Discounts, type PlanIds, type PlanLimits, type Quotes,
} from "@/components/admin/assinatura/subscribe-form";
import { CancelSubscriptionButton } from "@/components/admin/assinatura/cancel-button";
import { CancelPlanChangeButton, ChangePlanButton } from "@/components/admin/assinatura/change-plan";
import { BillingSummary, type BillingChange } from "@/components/admin/assinatura/billing-summary";
import { ReferralCard } from "@/components/admin/assinatura/referral-card";
import { NixAtendenteCard } from "@/components/admin/assinatura/nix-atendente-card";
import { addonPrice, canContractAddon, getNixAtendente, nixAtendenteSales } from "@/lib/addons";
import { AnnualOffer } from "@/components/admin/renewal-dialog";
import { loadRenewal } from "@/lib/renewal";
import type { ReferralItem, ReferralRewards } from "@/lib/referral-public";

export const dynamic = "force-dynamic";

type Quote = {
  total: number;
  professionals: number;
  extra_professionals: number;
  // cupom de lançamento (53)
  full_total: number;
  discounted: boolean;
  coupon_label: string | null;
  discount_months: number | null;
  /** 1º vencimento sem desconto (null = ainda não assinou) */
  discount_ends_on: string | null;
  /** preço cheio riscado + extras (78; null = sem lançamento travado) */
  list_total?: number | null;
};

const br = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(
    new Date(iso.length === 10 ? `${iso}T12:00:00` : iso)
  );

const METHOD_LABEL: Record<string, string> = { PIX: "Pix", BOLETO: "Boleto", CREDIT_CARD: "Cartão de crédito" };

const daysLabel = (n: number) => (n === 1 ? "falta 1 dia" : `faltam ${n} dias`);

/** "Desconto até": o dia anterior ao 1º vencimento sem desconto */
const dayBefore = (ymd: string) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

// ---------------------------------------------------------------------
// PARTE 1 — Dados
// ---------------------------------------------------------------------
export default async function AssinaturaPage({ searchParams }: { searchParams: { plano?: string } }) {
  const { business, role } = await requireRoles(["owner", "viewer"]);
  const plan = await getPlanContext(business.id);
  const supabase = createClient();

  // oferta deste espaço (78): 1 linha por plano e ciclo (contas antigas: oferta 2026 até 31/12/2026)
  const offerRows = await getPlanOffer(business.id);
  const ids = offerRows.map((r) => r.id);
  const row = (k: PaidKind, c: Cycle): OfferPlan | undefined =>
    offerRows.find((r) => r.kind === k && cycleOfBilling(r.billing_cycle) === c);
  const [quoteRows, { data: sub }, { data: changes }, pricing, { data: referralsRaw }] = await Promise.all([
    Promise.all(ids.map((id) => supabase.rpc("subscription_quote", { bid: business.id, p_plan: id }))),
    supabase
      .from("subscriptions")
      .select(
        "plan_id, amount, billing_type, asaas_subscription_id, pending_invoice_url, pending_due_date, current_period_end, scheduled_plan_id, upgrade_plan_id, upgrade_invoice_url, billing_sync_status"
      )
      .eq("business_id", business.id)
      .maybeSingle(),
    // histórico da cobrança do profissional extra (29; a RLS mostra só para a matriz)
    supabase
      .from("subscription_billing_changes")
      .select("id, kind, reason, professionals, extra_professionals, old_amount, new_amount, payment_value, payment_due_date, payment_status, invoice_url, created_at")
      .eq("business_id", business.id)
      .order("created_at", { ascending: false })
      .limit(12),
    // tabela comparativa com a oferta deste espaço (preço riscado: lançamento 2027 ou cupom da 53)
    getPricing(business.id),
    // Indique e ganhe (56): só a matriz (a função devolve null para os outros papéis)
    role === "owner" ? supabase.rpc("my_referrals") : Promise.resolve({ data: null }),
  ]);
  // Nix atendente (103): só a matriz, e só depois de liberada a venda (NIX_ATENDENTE_ENABLED)
  const [nixAtendente, nixPrice] =
    role === "owner" && nixAtendenteSales()
      ? await Promise.all([getNixAtendente(business.id), addonPrice()])
      : [null, null];
  const referrals = referralsRaw as
    | { code: string | null; rewards: Partial<Record<keyof ReferralRewards, number | string>>; items: ReferralItem[] }
    | null;
  // valor esperado da próxima cobrança (plano da renovação + extras de agora)
  const renewalPlan = sub?.scheduled_plan_id ?? sub?.plan_id ?? null;
  const { data: renewalQuote } = renewalPlan
    ? await supabase.rpc("subscription_quote", { bid: business.id, p_plan: renewalPlan })
    : { data: null };
  const rq = renewalQuote as (Quote & { included: number }) | null;
  const launchOffer = pricing.offer;
  const offer = offerOpen(launchOffer) ? launchOffer : null;
  const q: Record<string, Quote | null> = Object.fromEntries(ids.map((id, i) => [id, quoteRows[i].data as Quote | null]));
  const qOf = (k: PaidKind, c: Cycle) => {
    const r = row(k, c);
    return r ? q[r.id] ?? null : null;
  };
  // a oferta precisa ter os 3 planos nos 2 ciclos (antes da 52b/78b, ou no modo de prévia local)
  const quotesOk = PAID_KINDS.every((k) => qOf(k, "mensal") && qOf(k, "anual"));
  const preview = plansPreview();
  const quotes: Quotes | null = quotesOk
    ? (Object.fromEntries(
        PAID_KINDS.map((k) => [k, { mensal: Number(qOf(k, "mensal")!.total), anual: Number(qOf(k, "anual")!.total) }])
      ) as Quotes)
    : null;
  const planIds: PlanIds | null = quotesOk
    ? (Object.fromEntries(PAID_KINDS.map((k) => [k, { mensal: row(k, "mensal")!.id, anual: row(k, "anual")!.id }])) as PlanIds)
    : null;
  const limits: PlanLimits | null = quotesOk
    ? (Object.fromEntries(
        PAID_KINDS.map((k) => [k, { max: row(k, "mensal")!.max_professionals, included: row(k, "mensal")!.included_professionals }])
      ) as PlanLimits)
    : null;
  // preço riscado: cupom da 53 (oferta 2026) ou lançamento travado da 78 (linha com list_price)
  const discountNote = (x: Quote) =>
    x.discount_ends_on
      ? LAUNCH_TEXT.subscribed(br(dayBefore(x.discount_ends_on)), brl(Number(x.full_total)))
      : offer && offer.duration_months != null
        ? `${LAUNCH_TEXT.until(x.coupon_label ?? offer.label, offerEndLabel(offer))} · ${LAUNCH_TEXT.forMonths(x.discount_months ?? offer.duration_months)}`
        : LAUNCH_TEXT.forMonths(x.discount_months ?? 12);
  const discountOf = (x: Quote | null, r: OfferPlan | undefined): Discounts[PaidKind][Cycle] => {
    if (!x) return null;
    if (x.discounted && Number(x.full_total) > Number(x.total)) return { full: Number(x.full_total), note: discountNote(x) };
    if (r && hasListPrice(r) && x.list_total != null && Number(x.list_total) > Number(x.total)) {
      const until = r.sell_until ? ` · para quem assinar até ${br(r.sell_until)}` : "";
      return { full: Number(x.list_total), note: `${LAUNCH_TEXT.locked}${until}`, locked: true };
    }
    return null;
  };
  const discounts: Discounts | null = quotesOk
    ? (Object.fromEntries(
        PAID_KINDS.map((k) => [
          k,
          { mensal: discountOf(qOf(k, "mensal"), row(k, "mensal")), anual: discountOf(qOf(k, "anual"), row(k, "anual")) },
        ])
      ) as Discounts)
    : null;
  // tabela comparativa: lançamento 2027 sempre; cupom da 53 só para quem ainda pode usar
  const tableOffer = offer && (offer.duration_months == null || qOf("profissional", "mensal")?.discounted) ? offer : null;

  const activePros = Number(qOf("equipe", "mensal")?.professionals ?? 1);
  // fim do teste: 1 profissional → Profissional; Grátis: 1 profissional → Básico; 2+ → Equipe
  const autoKind: PaidKind = plan.trialDaysLeft !== null ? recommendedKind(activePros) : activePros <= 1 ? "basico" : "equipe";
  // 81: "Ativar o Básico" (faixa do Grátis) chega com ?plano=basico
  const asked = searchParams.plano;
  const recommended: PaidKind = asked === "basico" || asked === "profissional" || asked === "equipe" ? asked : autoKind;
  // anual: "7% de desconto" (2027) ou "2 meses grátis" (oferta 2026), pela conta dos preços
  const yearlyLabel = yearlyBonus(row("profissional", "mensal")?.base_price, row("profissional", "anual")?.base_price);
  const freeEnd = plan.freeEndsAt ? br(plan.freeEndsAt) : null;

  // cortesia (migration 38): sem cobrança, então nada de assinar, trocar ou pagar
  const hasPending = !plan.grant && !!sub?.asaas_subscription_id && plan.status !== "active" && plan.status !== "past_due";
  const isActive = !plan.grant && (plan.status === "active" || plan.status === "past_due");
  // 107: perto do vencimento ou vencida: fatura e oferta do anual
  const renewal = role === "owner" ? await loadRenewal(business.id, plan) : null;
  const isCanceledWithAccess = plan.status === "canceled" && plan.billing === "completo";

  const trialEnd = plan.trialEndsAt && plan.trialDaysLeft !== null ? br(plan.trialEndsAt) : null;
  const trialStage = nextTrialStage(plan); // 96/97: próxima etapa do período grátis
  // 96: o plano começa na assinatura; pagando a 1ª cobrança, o teste e o Grátis terminam
  const inFreeTime = plan.trialDaysLeft !== null || (plan.billing === "gratis" && !plan.freeOver);
  const firstDueLabel = inFreeTime ? `hoje. ${PLAN_PROMISE.subscribeEnds}` : "hoje";

  const currentKind = kindOfPlanId(sub?.plan_id);
  const currentCycle = cycleOfPlanId(sub?.plan_id);
  const legacy = isLegacyPlanId(sub?.plan_id);

  // -------------------------------------------------------------------
  // PARTE 2 — Status atual
  // -------------------------------------------------------------------
  let statusTitle = `Plano ${PLAN_NAMES[plan.kind]}`;
  let statusText = "Todos os recursos do seu plano liberados.";
  let StatusIcon = Check;

  if (plan.grant) {
    statusTitle = `Cortesia do plano ${PLAN_NAMES[plan.grant.kind]}`;
    statusText = plan.grant.expiresAt
      ? `Acesso liberado pela Genix, sem cobrança, até ${br(plan.grant.expiresAt)}.`
      : "Acesso vitalício liberado pela Genix, sem cobrança.";
  } else if (plan.internal) {
    statusTitle = "Conta interna";
    statusText = "Esta conta não tem cobrança.";
  } else if (isActive) {
    statusTitle = `${PLAN_NAMES[currentKind]} ${currentCycle} ativo`;
    // valor da próxima cobrança (o mesmo do quadro "Próxima cobrança"): plano da renovação, extras e
    // cupom pelo vencimento (53) — com troca agendada já vem no valor do plano novo
    const renewalAmount = rq ? Number(rq.total) : sub?.amount;
    statusText = plan.currentPeriodEnd
      ? `Próxima renovação em ${br(plan.currentPeriodEnd)}${renewalAmount ? `, no valor de ${brl(renewalAmount)}` : ""}.`
      : "Assinatura ativa.";
    if (legacy) statusText += " Você mantém o valor contratado no antigo plano Completo.";
    if (plan.paymentOverdue || plan.status === "past_due") {
      statusTitle = "Pagamento em atraso";
      statusText = plan.paymentOverdue && plan.currentPeriodEnd
        ? `A cobrança venceu em ${br(plan.currentPeriodEnd)} e a agenda está bloqueada. Assim que o pagamento for confirmado, tudo volta a funcionar. Nada foi apagado.`
        : "Regularize a fatura para não perder os recursos do seu plano.";
      StatusIcon = XCircle;
    }
  } else if (isCanceledWithAccess) {
    statusTitle = "Assinatura cancelada";
    statusText = `Você continua no ${PLAN_NAMES[currentKind]} até ${br(plan.currentPeriodEnd!)}. Depois, a conta passa para o plano Grátis.`;
    StatusIcon = XCircle;
  } else if (plan.trialDaysLeft !== null && trialStage?.from === "profissional") {
    // 97: etapa do Profissional; o Equipe entra sozinho depois
    statusTitle = "Teste grátis do plano Profissional";
    statusText = `${TRIAL_CTA.scheduledTeam(br(trialStage.at))} O período grátis termina em ${trialEnd}; depois, o painel fica só para consulta até você assinar. Nada é apagado.`;
    StatusIcon = Clock;
  } else if (plan.trialDaysLeft !== null) {
    statusTitle = `Teste grátis do plano ${PLAN_NAMES[plan.trialPlan]}`;
    statusText = `Termina em ${trialEnd} (${daysLabel(plan.trialDaysLeft)}). Para continuar com tudo, inclusive a vitrine de agendamento online, assine o ${PLAN_NAMES[recommended]}. ${
      freeEnd && plan.freeEndsAt && new Date(plan.freeEndsAt).getTime() > new Date(plan.trialEndsAt ?? 0).getTime()
        ? `Sem assinatura, sua conta volta ao Grátis, com as funções do Básico, sem perder nada, até ${freeEnd}.`
        : "Sem assinatura, o painel fica só para consulta até você assinar. Nada é apagado."
    }`;
    StatusIcon = Clock;
  } else if (plan.billing === "gratis" && plan.freeOver) {
    statusTitle = "Painel só para consulta";
    const graceOn = !!plan.freeLinkUntil && new Date(plan.freeLinkUntil).getTime() > Date.now();
    statusText = `Seu Grátis terminou${freeEnd ? ` em ${freeEnd}` : ""}. ${PLAN_PROMISE.freeOverPanel} ${
      graceOn && plan.freeLinkUntil ? PLAN_PROMISE.linkGrace(br(plan.freeLinkUntil)) : PLAN_PROMISE.linkOff
    } Nada foi apagado.`;
    StatusIcon = XCircle;
  } else if (plan.billing === "gratis") {
    statusTitle = "Plano Grátis";
    // 81/96/97: Grátis com as funções do Básico (contas novas: dias 1 a 7; antigas: a data gravada)
    // 97: conta nova com o Profissional agendado (dia 8); 96: só o Equipe agendado
    statusText = `${
      trialStage
        ? trialStage.next === "profissional"
          ? TRIAL_CTA.scheduledPro(br(trialStage.at))
          : TRIAL_CTA.scheduled(br(trialStage.at))
        : PLAN_PROMISE.basicSame
    }${
      freeEnd && plan.freeDaysLeft !== null
        ? ` O Grátis vale até ${freeEnd} (${daysLabel(plan.freeDaysLeft)}); depois, o painel fica só para consulta até você assinar.`
        : ""
    }`;
    StatusIcon = Sparkles;
  }

  // resumo do status: plano atual, prazo do Grátis/teste e próxima cobrança
  const facts: { label: string; value: string; testid: string }[] = [
    { label: "Plano atual", value: plan.paymentOverdue ? PLAN_NAMES[currentKind] : PLAN_NAMES[plan.kind], testid: "status-plano-atual" },
  ];
  if (plan.trialDaysLeft !== null && trialEnd) {
    facts.push({ label: `Teste do ${PLAN_NAMES[plan.trialPlan]}`, value: `até ${trialEnd} (${daysLabel(plan.trialDaysLeft)})`, testid: "status-dias-teste" });
  }
  if (plan.billing === "gratis" && freeEnd && !plan.paymentOverdue) {
    facts.push({
      label: "Grátis",
      value: plan.freeOver
        ? `encerrado em ${freeEnd}`
        : plan.freeDaysLeft !== null ? `até ${freeEnd} (${daysLabel(plan.freeDaysLeft)})` : `até ${freeEnd}`,
      testid: "status-dias-gratis",
    });
  }
  if (isActive && plan.currentPeriodEnd) {
    facts.push({
      label: plan.paymentOverdue ? "Cobrança vencida" : "Próxima cobrança",
      value: `${br(plan.currentPeriodEnd)}${rq ? ` · ${brl(Number(rq.total))}` : sub?.amount ? ` · ${brl(sub.amount)}` : ""}`,
      testid: "status-proxima-cobranca",
    });
  }
  // cupom de lançamento (53): até quando vale e o valor depois
  if ((isActive || hasPending) && rq?.discounted && rq.discount_ends_on) {
    facts.push({
      label: rq.coupon_label ?? "Preço de lançamento",
      value: LAUNCH_TEXT.subscribed(br(dayBefore(rq.discount_ends_on)), brl(Number(rq.full_total))),
      testid: "status-desconto",
    });
  }

  // lançamento 2027 (78): preço travado na linha enquanto mantiver a assinatura
  if ((isActive || hasPending) && rq?.list_total != null && Number(rq.list_total) > Number(rq.total)) {
    facts.push({
      label: "Preço de lançamento",
      value: `travado enquanto mantiver a assinatura (normal ${brl(Number(rq.list_total))})`,
      testid: "status-preco-travado",
    });
  }

  // troca entre Básico, Profissional e Equipe (mesmo ciclo)
  // 78: o destino é a linha da oferta de hoje; plano atual fora da oferta = perde o preço ao trocar
  const leavesCurrentPrice = !!sub?.plan_id && !ids.includes(sub.plan_id);
  const changeTargets = PAID_KINDS.filter((k) => k !== currentKind)
    .map((k) => ({
      kind: k,
      id: row(k, currentCycle)?.id ?? null,
      max: row(k, currentCycle)?.max_professionals ?? null,
      price: quotes ? quotes[k][currentCycle] : null,
      discount: discounts ? discounts[k][currentCycle] : null,
    }))
    .filter((t): t is typeof t & { id: string } => t.price !== null && t.id !== null);

  // -------------------------------------------------------------------
  // PARTE 3 — Página
  // -------------------------------------------------------------------
  return (
    <main className="mx-auto max-w-3xl space-y-8 p-4 md:p-8">
      <header className="text-center">
        <h1 className="text-3xl md:text-4xl">Assinatura <Ajuda id="assinatura" className="-ml-2" /></h1>
        <p className="mt-1 text-sm text-muted-foreground">Seu plano atual e o que cada plano inclui.</p>
      </header>

      {preview && (
        <p className="rounded-2xl border border-dashed border-amber-400 bg-amber-50 p-3 text-sm text-amber-900" data-testid="aviso-previa-planos">
          <strong>Modo de prévia local (PLANS_PREVIEW=1):</strong> planos novos liberados mesmo inativos no banco. Use só com o
          Asaas sandbox. Nunca liga em produção.
        </p>
      )}

      <PanelCard title="Seu plano" icon={StatusIcon} bodyClassName="p-5" data-testid="status-assinatura">
        <div className="min-w-0">
          <p className="font-heading text-2xl">{statusTitle}</p>
          <p className="mt-1 text-muted-foreground">{statusText}</p>
          {!plan.internal && (
            <dl className="mt-4 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
              {facts.map((f) => (
                <div key={f.label} className="rounded-xl bg-secondary px-3 py-2" data-testid={f.testid}>
                  <dt className="flex items-center text-xs text-muted-foreground">
                    {f.label}
                    {f.testid === "status-desconto" && <Ajuda id="preco-lancamento" className="-my-3 -ml-2" />}
                  </dt>
                  <dd className="font-semibold">{f.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </PanelCard>

      {/* 81: Grátis/Básico — o que o Profissional e o Equipe acrescentam + teste do Equipe (1 vez) */}
      {role === "owner" && !plan.internal && !plan.paymentOverdue && !allows(plan, "profissional") && (
        <UpgradeCard plan={plan} inc={includedFrom(offerRows)} isOwner where="assinatura" />
      )}

      {role !== "owner" && !plan.internal && (
        <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          Só o dono do espaço pode assinar, trocar de plano ou cancelar.
        </p>
      )}

      {/* Pagamento pendente */}
      {hasPending && (
        <section className="space-y-4 rounded-2xl border-2 border-amber-300 bg-amber-50 p-5" data-testid="pagamento-pendente">
          <div>
            <p className="font-heading text-2xl text-amber-950">Pagamento pendente</p>
            <p className="mt-1 text-sm text-amber-900">
              {PLAN_NAMES[currentKind]} {currentCycle} de {sub?.amount ? brl(sub.amount) : "—"}, por{" "}
              {METHOD_LABEL[sub?.billing_type ?? ""] ?? "—"}
              {sub?.pending_due_date ? `, com vencimento em ${br(sub.pending_due_date)}` : ""}. Assim que o pagamento for
              confirmado, seu plano é ativado automaticamente.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {sub?.pending_invoice_url && (
              <Button asChild className="h-11" data-testid="btn-abrir-fatura">
                <a href={sub.pending_invoice_url} target="_blank" rel="noopener noreferrer">
                  Abrir fatura <ExternalLink className="ml-1.5 h-4 w-4" />
                </a>
              </Button>
            )}
            {role === "owner" && (
              <CancelSubscriptionButton
                label="Cancelar e trocar de plano"
                confirmText="Cancelar esta cobrança pendente? Você poderá escolher outro plano em seguida."
              />
            )}
          </div>
        </section>
      )}

      {/* Equipe: profissionais que entram no valor, avulsas de extra e histórico */}
      {(isActive || hasPending) && role === "owner" && currentKind === "equipe" && !sub?.scheduled_plan_id && rq && (
        <BillingSummary
          professionals={Number(rq.professionals)}
          included={Number(rq.included)}
          extras={Number(rq.extra_professionals)}
          amount={sub?.amount != null ? Number(sub.amount) : null}
          expected={Number(rq.total)}
          syncPending={sub?.billing_sync_status === "pendente"}
          changes={((changes ?? []) as BillingChange[]).map((c) => ({
            ...c,
            old_amount: c.old_amount != null ? Number(c.old_amount) : null,
            new_amount: c.new_amount != null ? Number(c.new_amount) : null,
            payment_value: c.payment_value != null ? Number(c.payment_value) : null,
          }))}
        />
      )}

      {/* Assinatura ativa: forma de pagamento, troca de plano e cancelamento */}
      {isActive && role === "owner" && (
        <PanelCard title="Sua assinatura" icon={CreditCard} bodyClassName="space-y-4 p-5" data-testid="assinatura-ativa">
          <p className="text-sm text-muted-foreground">
            Forma de pagamento: <strong className="text-foreground">{METHOD_LABEL[sub?.billing_type ?? ""] ?? "—"}</strong>
          </p>

          {/* 107: fatura da renovação e oferta do anual */}
          {renewal?.invoiceUrl && (
            <Button asChild className="h-11" data-testid="btn-fatura-renovacao">
              <a href={renewal.invoiceUrl} target="_blank" rel="noopener noreferrer">
                {plan.paymentOverdue ? "Pagar agora" : "Abrir a fatura da renovação"} <ExternalLink className="ml-1.5 h-4 w-4" />
              </a>
            </Button>
          )}
          {renewal && !(sub?.upgrade_plan_id) && <AnnualOffer data={renewal} />}

          {/* Troca aguardando pagamento (upgrade anual) */}
          {sub?.upgrade_plan_id && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" data-testid="troca-aguardando">
              <p>
                {currentCycle === "mensal" && cycleOfPlanId(sub.upgrade_plan_id) === "anual" ? (
                  <>
                    Mudança para o <strong>{PLAN_NAMES[kindOfPlanId(sub.upgrade_plan_id)]} anual</strong> aguardando o pagamento
                    da anuidade. Até lá, vale o plano mensal: se você pagar a mensalidade, a anuidade é cancelada.
                  </>
                ) : (
                  <>
                    Mudança para o <strong>{PLAN_NAMES[kindOfPlanId(sub.upgrade_plan_id)]}</strong> aguardando o pagamento da
                    diferença proporcional. Assim que for paga, o plano novo é liberado.
                  </>
                )}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {sub.upgrade_invoice_url && (
                  <Button asChild className="h-11" data-testid="btn-fatura-troca">
                    <a href={sub.upgrade_invoice_url} target="_blank" rel="noopener noreferrer">
                      {currentCycle === "mensal" && cycleOfPlanId(sub.upgrade_plan_id) === "anual" ? "Pagar o anual" : "Pagar a diferença"} <ExternalLink className="ml-1.5 h-4 w-4" />
                    </a>
                  </Button>
                )}
                <CancelPlanChangeButton label="Desistir da mudança" />
              </div>
            </div>
          )}

          {/* Troca agendada (downgrade) */}
          {sub?.scheduled_plan_id && (
            <div className="rounded-xl bg-secondary p-4 text-sm" data-testid="troca-agendada">
              <p>
                Troca agendada: na próxima renovação{plan.currentPeriodEnd ? ` (${br(plan.currentPeriodEnd)})` : ""} você passa
                para o <strong>{PLAN_NAMES[kindOfPlanId(sub.scheduled_plan_id)]}</strong>. O que o plano novo não tem fica com
                cadeado{currentKind === "equipe" ? " e os acessos da equipe ficam pausados" : ""}, sem apagar nada.
              </p>
              <div className="mt-2">
                <CancelPlanChangeButton label={`Manter o ${PLAN_NAMES[currentKind]}`} />
              </div>
            </div>
          )}

          {plan.status === "active" && !plan.paymentOverdue && !sub?.upgrade_plan_id && !sub?.scheduled_plan_id && changeTargets.length > 0 && (
            <div className="flex flex-wrap gap-3" data-testid="trocar-plano">
              {changeTargets.map((t) => (
                <ChangePlanButton
                  key={t.id}
                  target={t.id}
                  current={PLAN_NAMES[currentKind]}
                  direction={paidRank(t.kind) > paidRank(currentKind) ? "up" : "down"}
                  price={t.price!}
                  fullPrice={t.discount?.full}
                  discountNote={t.discount?.note}
                  cycle={currentCycle}
                  blockedReason={
                    t.max != null && activePros > t.max
                      ? `Você tem ${activePros} profissionais ativos. Para o ${PLAN_NAMES[t.kind]}, deixe ${t.max === 1 ? "só 1 ativo" : `até ${t.max} ativos`}.`
                      : undefined
                  }
                  leavesCurrentPrice={leavesCurrentPrice}
                />
              ))}
            </div>
          )}

          <div className="border-t pt-3">
            <CancelSubscriptionButton
              label="Cancelar assinatura"
              confirmText="Cancelar a renovação? Você continua no plano atual até o fim do período já pago."
            />
          </div>
        </PanelCard>
      )}

      {/* Assinar */}
      {!plan.internal && !isActive && !hasPending && !isCanceledWithAccess && role === "owner" && (
        <PanelCard
          title="Escolha seu plano"
          icon={Sparkles}
          help={discounts && PAID_KINDS.some((k) => discounts[k].mensal || discounts[k].anual) ? "preco-lancamento" : undefined}
          bodyClassName="space-y-5 p-5 md:p-6"
          data-testid="escolha-plano"
          id="assinar"
        >
          <p className="text-sm text-muted-foreground">
            Você tem {activePros} {activePros === 1 ? "profissional ativo" : "profissionais ativos"}.
            {yearlyLabel ? ` Anual com ${yearlyLabel}.` : ""} {PLAN_PROMISE.pixHint}
          </p>

          {/* Cupom de lançamento (53): automático; o preço com desconto já vem nos valores abaixo */}
          {/* Indicação (56): card "Indique e ganhe" mais abaixo, para todos os estados */}

          {quotes && planIds && limits ? (
            <SubscribeForm
              quotes={quotes}
              planIds={planIds}
              limits={limits}
              discounts={discounts}
              activePros={activePros}
              equipeExtras={Number(qOf("equipe", "mensal")?.extra_professionals ?? 0)}
              recommended={recommended}
              firstDueLabel={firstDueLabel}
              yearlyLabel={yearlyLabel}
            />
          ) : (
            <p className="text-sm text-muted-foreground">Os planos ainda não estão disponíveis para assinatura. Tente de novo em instantes.</p>
          )}
        </PanelCard>
      )}

      {/* Nix atendente (103): adicional próprio, cartão, mensal */}
      {nixAtendente && nixPrice && (
        <NixAtendenteCard
          {...nixAtendente}
          canContract={canContractAddon(plan)}
          isBasic={plan.kind === "basico"}
          monthly={brl(nixPrice.monthly)}
          perDay={brl(Math.round((nixPrice.monthly / 30) * 100) / 100)}
          topup={brl(nixPrice.topup)}
        />
      )}

      {/* Indique e ganhe (56): só a matriz */}
      {role === "owner" && referrals?.code && (
        <ReferralCard
          code={referrals.code}
          businessName={business.name}
          rewards={{
            guardado: Number(referrals.rewards.guardado ?? 0),
            aplicado: Number(referrals.rewards.aplicado ?? 0),
            // antes da 61 a função não manda estes campos: tudo o que foi aplicado era mês grátis
            meses_aplicados: Number(referrals.rewards.meses_aplicados ?? referrals.rewards.aplicado ?? 0),
            credito_aplicado: Number(referrals.rewards.credito_aplicado ?? 0),
          }}
          items={referrals.items ?? []}
        />
      )}

      {/* Tabela comparativa dos planos (o que inclui e o que NÃO inclui) */}
      <section className="space-y-3" data-testid="comparar-planos">
        <h2 className="text-2xl">Compare os planos</h2>
        <PlansComparison plans={pricing.plans} current={plan.internal && !plan.grant ? null : plan.paymentOverdue ? currentKind : plan.kind} offer={tableOffer} showFree={plan.billing === "gratis" && !plan.freeOver && !plan.paymentOverdue} />
      </section>
    </main>
  );
}
