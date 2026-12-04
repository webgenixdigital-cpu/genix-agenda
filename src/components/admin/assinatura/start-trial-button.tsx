"use client";

// Botão do teste do Equipe (79): "Acessar todas as funções grátis por 15 dias".
// Aparece só quando o banco diz que o espaço pode começar o teste (trial_available).
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Gift, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { startTrial } from "@/app/admin/(painel)/assinatura/actions";
import { Button } from "@/components/ui/button";
import { TRIAL_CTA, TRIAL_DAYS } from "@/content/planos";
import { cn } from "@/lib/utils";

const endLabel = () =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(
    new Date(Date.now() + TRIAL_DAYS * 86_400_000)
  );

export function StartTrialButton({
  className,
  size = "default",
  testid = "btn-comecar-teste",
}: {
  className?: string;
  size?: "default" | "sm";
  testid?: string;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <Button
      className={cn(size === "sm" ? "h-11 px-4 text-sm" : "h-12 text-base", "whitespace-normal text-center", className)}
      disabled={pending}
      data-testid={testid}
      onClick={() => {
        if (!confirm(TRIAL_CTA.confirm)) return;
        start(async () => {
          const r = await startTrial();
          if (!r) return; // demonstração
          if (r.ok) {
            toast.success(TRIAL_CTA.started(endLabel()));
            router.refresh();
          } else toast.error(r.error);
        });
      }}
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gift className="mr-2 h-4 w-4 shrink-0" />}
      {TRIAL_CTA.button}
    </Button>
  );
}
