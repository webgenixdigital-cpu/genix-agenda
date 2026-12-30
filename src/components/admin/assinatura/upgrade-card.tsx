// Card de upgrade (81, Briefing 04/12 seção 0): no Grátis e no Básico, mostra o que o
// Profissional e o Equipe acrescentam (lista gerada de FEATURES) e o botão do teste com os
// dias reais. Início e Assinatura.
import Link from "next/link";
import { Check, Rocket } from "lucide-react";
import { PanelCard } from "@/components/ui/panel-card";
import { StartTrialButton } from "@/components/admin/assinatura/start-trial-button";
import { PLAN_PROMISE, TRIAL_CTA, trialDaysFor, upgradeFromBasic, type Included } from "@/content/planos";
import { nextTrialStage, type PlanContext } from "@/lib/plan";

const dm = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(new Date(iso));

export function UpgradeCard({
  plan,
  inc,
  isOwner,
  where,
}: {
  plan: PlanContext;
  inc: Partial<Included>;
  isOwner: boolean;
  /** sufixo dos data-testid: "inicio" | "assinatura" */
  where: string;
}) {
  const lists = upgradeFromBasic(inc);
  const days = trialDaysFor(plan.freeDaysLeft);
  const showTrial = isOwner && plan.trialAvailable && days > 0;
  const anticipate = nextTrialStage(plan); // 96/97: conta nova, próxima etapa agendada

  return (
    <PanelCard
      title="Quer mais? Profissional e Equipe"
      icon={Rocket}
      bodyClassName="p-5"
      className="border-primary/40 bg-[#F2C078]/10"
      data-testid={`card-upgrade-${where}`}
    >
      {plan.billing === "gratis" && !plan.freeOver && <p className="copy text-sm text-muted-foreground">{PLAN_PROMISE.freeIsBasic}</p>}
      <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2">
        {(["profissional", "equipe"] as const).map((k) => (
          <div key={k} data-testid={`upgrade-lista-${k}-${where}`}>
            <p className="font-semibold">{k === "profissional" ? "O Profissional acrescenta" : "O Equipe acrescenta (além do Profissional)"}</p>
            <ul className="mt-2 grid grid-cols-1 gap-1.5 text-sm">
              {lists[k].map((item) => (
                <li key={item} className="flex gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden /> {item}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {showTrial && <p className="copy mt-4 text-sm text-muted-foreground">{anticipate
            ? anticipate.next === "profissional"
              ? TRIAL_CTA.scheduledPro(dm(anticipate.at))
              : anticipate.from === "profissional"
                ? TRIAL_CTA.scheduledTeam(dm(anticipate.at))
                : TRIAL_CTA.scheduled(dm(anticipate.at))
            : TRIAL_CTA.note}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {showTrial && <StartTrialButton
            className="w-full sm:w-auto"
            testid={anticipate ? `btn-antecipar-${anticipate.next}-${where}` : `btn-comecar-teste-${where}`}
            days={days}
            anticipate={anticipate}
          />}
        <Link
          href="/admin/assinatura#assinar"
          className="tap-target inline-flex items-center font-semibold text-primary underline-offset-4 hover:underline"
          data-testid={`link-upgrade-planos-${where}`}
        >
          Ver preços e assinar
        </Link>
      </div>
    </PanelCard>
  );
}
