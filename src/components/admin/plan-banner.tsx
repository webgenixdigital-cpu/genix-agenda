import Link from "next/link";
import { AlertTriangle, Gift, Sparkles } from "lucide-react";
import { nextTrialStage, PLAN_NAMES, recommendedKind, type PlanContext } from "@/lib/plan";
import { FREE_WARN_DAYS, PLAN_PROMISE, TRIAL_CTA, trialDaysFor } from "@/content/planos";
import { StartTrialButton } from "@/components/admin/assinatura/start-trial-button";
import { cn } from "@/lib/utils";

const dm = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(new Date(iso));

/** 81: "Ativar o Básico" abre a Assinatura com o Básico já escolhido */
function ActivateBasic({ testid }: { testid: string }) {
  return (
    <Link
      href="/admin/assinatura?plano=basico#assinar"
      className="tap-target inline-flex items-center font-semibold text-primary underline"
      data-testid={testid}
    >
      Ativar o Básico
    </Link>
  );
}

export function PlanBanner({
  plan,
  activePros,
}: {
  plan: PlanContext;
  /** profissionais ativos: define a oferta do fim do teste */
  activePros: number;
}) {
  // 107: mensalidade vencida tem a janela da Nix (RenewalDialog)
  if (plan.internal || plan.status === "active" || plan.paymentOverdue) return null;

  // 97: etapa que dá para antecipar (Básico → Profissional, Profissional → Equipe, 96: Básico → Equipe)
  const stage = nextTrialStage(plan);

  // 97: teste do Profissional valendo, com o Equipe agendado
  if (plan.trialDaysLeft !== null && stage?.from === "profissional") {
    return (
      <div
        className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-b bg-secondary px-4 py-2.5 text-center text-sm md:px-8"
        data-testid="faixa-teste-profissional"
      >
        <p className="flex items-center gap-2">
          <Gift className="h-4 w-4 shrink-0 text-primary" />
          <span>
            <strong>Teste grátis do plano Profissional: {TRIAL_CTA.stageLeft(stage.left)}.</strong>{" "}
            {TRIAL_CTA.scheduledTeam(dm(stage.at))}
          </span>
        </p>
        <Link href="/admin/assinatura" className="font-semibold text-primary underline" data-testid="link-faixa-planos">
          Ver planos
        </Link>
        {plan.trialAvailable && <StartTrialButton size="sm" testid="btn-antecipar-equipe-faixa" anticipate={stage} />}
      </div>
    );
  }

  // Teste valendo (Equipe; 97: ou Profissional sem etapa seguinte)
  if (plan.trialDaysLeft !== null) {
    const urgent = plan.trialDaysLeft <= 3;
    const days = plan.trialDaysLeft === 1 ? "falta 1 dia" : `faltam ${plan.trialDaysLeft} dias`;
    const offer = recommendedKind(activePros);
    // Grátis (funções do Básico) que sobra depois do teste: contas antigas; nas novas (96) o teste vai até o fim
    const freeAfter =
      plan.freeEndsAt && new Date(plan.freeEndsAt).getTime() > new Date(plan.trialEndsAt ?? 0).getTime() ? dm(plan.freeEndsAt) : null;
    return (
      <div
        className={cn(
          "flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-b px-4 py-2.5 text-center text-sm md:px-8",
          urgent ? "border-amber-300 bg-amber-50 text-amber-900" : "bg-secondary text-foreground"
        )}
        data-testid="faixa-teste"
      >
        <p className="flex items-center gap-2">
          <Gift className="h-4 w-4 shrink-0 text-primary" />
          <span>
            <strong>Teste grátis do plano {PLAN_NAMES[plan.trialPlan]}:</strong> {days}.
            {urgent &&
              ` Para continuar com tudo, inclusive a vitrine de agendamento online, assine o ${PLAN_NAMES[offer]}; ${
                freeAfter
                  ? `senão, sua conta volta ao Grátis, com as funções do Básico, até ${freeAfter}.`
                  : "senão, o painel fica só para consulta até você assinar. Nada é apagado."
              }`}
          </span>
        </p>
        <Link href="/admin/assinatura" className="font-semibold text-primary underline" data-testid="link-faixa-planos">
          {urgent ? `Continuar no ${PLAN_NAMES[offer]}` : "Ver planos"}
        </Link>
      </div>
    );
  }

  // Grátis vencido (59): painel só consulta; link em modo consulta por mais 7 dias (81)
  if (plan.billing === "gratis" && plan.freeOver) {
    const graceOn = !!plan.freeLinkUntil && new Date(plan.freeLinkUntil).getTime() > Date.now();
    return (
      <div
        className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-center text-sm text-amber-900 md:px-8"
        data-testid="faixa-gratis-encerrado"
      >
        <p className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            <strong>{PLAN_PROMISE.freeOverTitle}</strong> {PLAN_PROMISE.freeOverPanel}{" "}
            {graceOn && plan.freeLinkUntil ? PLAN_PROMISE.linkGrace(dm(plan.freeLinkUntil)) : ""} {PLAN_PROMISE.pixHint}
          </span>
        </p>
        <ActivateBasic testid="link-faixa-assinar-basico" />
      </div>
    );
  }

  // Plano Grátis (81/96/97: funções do Básico; conta nova: dias 1 a 7, depois o Profissional e o Equipe)
  if (plan.billing === "gratis") {
    // 96/97: com uma etapa agendada, o aviso do fim fica para a faixa do teste
    const pending = !!stage;
    const soon = !pending && plan.freeDaysLeft !== null && plan.freeDaysLeft <= FREE_WARN_DAYS;
    return (
      <div
        className={cn(
          "flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-b px-4 py-2.5 text-center text-sm md:px-8",
          soon ? "border-amber-300 bg-amber-50 text-amber-900" : "bg-secondary"
        )}
        data-testid="faixa-gratis"
      >
        <p className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 shrink-0 text-primary" />
          <span>
            <strong>
              {soon && plan.freeDaysLeft !== null
                ? `Seu Grátis termina em ${plan.freeDaysLeft === 1 ? "1 dia" : `${plan.freeDaysLeft} dias`}${plan.freeEndsAt ? ` (${dm(plan.freeEndsAt)})` : ""}.`
                : `Plano Grátis${plan.freeDaysLeft !== null ? ` · ${plan.freeDaysLeft === 1 ? "falta 1 dia" : `faltam ${plan.freeDaysLeft} dias`}` : ""}.`}
            </strong>{" "}
            {stage
              ? stage.next === "profissional"
                ? TRIAL_CTA.scheduledPro(dm(stage.at))
                : TRIAL_CTA.scheduled(dm(stage.at))
              : PLAN_PROMISE.basicSame}
          </span>
        </p>
        <ActivateBasic testid="link-faixa-ativar-basico" />
        {plan.trialAvailable && (
          <StartTrialButton
            size="sm"
            testid={stage ? `btn-antecipar-${stage.next}-faixa` : "btn-comecar-teste-faixa"}
            days={trialDaysFor(plan.freeDaysLeft)}
            anticipate={stage}
          />
        )}
      </div>
    );
  }

  return null;
}
