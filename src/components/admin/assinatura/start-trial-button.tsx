"use client";

// Botão do teste (79/81/96/97): "Testar todas as funções por X dias" (contas antigas) ou "Antecipar o plano
// Profissional/Equipe por 7 dias" (conta nova: perde os dias da etapa atual que faltam).
// Aparece só quando o banco diz que o espaço pode começar o teste (trial_available).
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Gift, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { startTrial } from "@/app/admin/(painel)/assinatura/actions";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/use-confirm";
import { PRO_DAYS, TRIAL_CTA, TRIAL_DAYS } from "@/content/planos";
import type { NextTrialStage } from "@/lib/plan";
import { cn } from "@/lib/utils";

const endLabel = (iso: string | null | undefined, days: number) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(
    iso ? new Date(iso) : new Date(Date.now() + days * 86_400_000)
  );

export function StartTrialButton({
  className,
  size = "default",
  testid = "btn-comecar-teste",
  days = TRIAL_DAYS,
  anticipate = null,
}: {
  className?: string;
  size?: "default" | "sm";
  testid?: string;
  /** dias que o teste vai durar (trialDaysFor) */
  days?: number;
  /** 96/97: próxima etapa do período grátis (nextTrialStage); left = dias da etapa atual que serão perdidos */
  anticipate?: NextTrialStage | null;
}) {
  const [pending, start] = useTransition();
  const [ask, confirmDialog] = useConfirm();
  const router = useRouter();

  return (
    <>
    <Button
      className={cn(size === "sm" ? "h-11 px-4 text-sm" : "h-12 text-base", "whitespace-normal text-center", className)}
      disabled={pending}
      data-testid={testid}
      onClick={async () => {
        const ok = anticipate
          ? await ask(TRIAL_CTA.anticipateConfirm(anticipate, anticipate.left), {
              title: TRIAL_CTA.anticipateTitle(anticipate),
              confirmLabel: TRIAL_CTA.anticipateLabel,
              testId: `confirmar-antecipar-${anticipate.next}`,
            })
          : await ask(TRIAL_CTA.confirm(days), { title: "Começar o teste", confirmLabel: "Começar agora", testId: "confirmar-comecar-teste" });
        if (!ok) return;
        start(async () => {
          const r = await startTrial();
          if (!r) return; // demonstração
          if (r.ok) {
            toast.success(
              r.plan === "profissional"
                ? TRIAL_CTA.startedPro(endLabel(null, PRO_DAYS), endLabel(r.trialEndsAt, PRO_DAYS + TRIAL_DAYS))
                : TRIAL_CTA.started(endLabel(r.trialEndsAt, days))
            );
            router.refresh();
          } else toast.error(r.error);
        });
      }}
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gift className="mr-2 h-4 w-4 shrink-0" />}
      {anticipate ? TRIAL_CTA.anticipateButton(anticipate) : TRIAL_CTA.button(days)}
    </Button>
    {confirmDialog}
    </>
  );
}
