"use client";

// Troca entre Básico, Profissional e Equipe para quem já assina (mesmo ciclo).
import { useTransition } from "react";
import { useConfirm } from "@/components/use-confirm";
import { ArrowDownRight, ArrowUpRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cancelPlanChange, changePlan } from "@/app/admin/(painel)/assinatura/actions";
import { Button } from "@/components/ui/button";
import { brl } from "@/lib/format";
import { kindOfPlanId, type PaidPlanId } from "@/lib/plan-ids";
import { PLAN_NAMES } from "@/lib/plan-features";

export function ChangePlanButton({
  target,
  current,
  direction,
  price,
  fullPrice,
  discountNote,
  cycle,
  blockedReason,
  leavesCurrentPrice,
}: {
  target: PaidPlanId;
  /** nome do plano atual (texto da confirmação) */
  current: string;
  direction: "up" | "down";
  /** valor do plano de destino no mesmo ciclo */
  price: number;
  /** cupom de lançamento (53): preço cheio e aviso ("Desconto até 09/12/2027; depois R$ 121,70") */
  fullPrice?: number;
  discountNote?: string;
  cycle: "mensal" | "anual";
  /** motivo para não permitir (ex.: Básico ou Profissional com 2+ ativos) */
  blockedReason?: string;
  /** plano atual fora da oferta de hoje (78): ao trocar, não dá para voltar ao preço atual */
  leavesCurrentPrice?: boolean;
}) {
  const [pending, start] = useTransition();
  const [ask, confirmDialog] = useConfirm();
  const up = direction === "up";
  const per = cycle === "anual" ? "/ano" : "/mês";
  const name = PLAN_NAMES[kindOfPlanId(target)];
  const targetKind = kindOfPlanId(target);
  // 78: recepção a partir do Profissional; acesso de profissional só no Equipe
  const paused =
    targetKind === "basico"
      ? " e os acessos da equipe ficam pausados"
      : targetKind === "profissional"
        ? " e os acessos de profissional ficam pausados"
        : "";

  async function run() {
    const text = up
      ? cycle === "anual"
        ? `Mudar para o ${name} (${brl(price)}${per})? Vamos gerar uma cobrança só da diferença proporcional aos dias que faltam; o ${name} é liberado quando ela for paga.`
        : `Mudar para o ${name} agora? O novo valor (${brl(price)}${per}) vale a partir da próxima cobrança.`
      : `Mudar para o ${name} (${brl(price)}${per}) na próxima renovação? Até lá, você continua no ${current}. Depois, os recursos que o ${name} não tem ficam com cadeado${paused} (nada é apagado).`;
    const discounted = fullPrice != null && fullPrice > price;
    // a nota de quem já assinou já traz o "depois R$ X"
    const note = discountNote ?? "Preço de lançamento";
    // preço travado (78) não tem "depois": o normal só aparece como referência
    const after = note.includes("depois")
      ? ""
      : note.includes("travado")
        ? ` (preço normal ${brl(fullPrice)}${per})`
        : `; depois ${brl(fullPrice)}${per}`;
    const full = discounted ? ` ${note}${after}.` : "";
    const leave = leavesCurrentPrice
      ? " Atenção: o seu plano atual não é mais vendido. Depois da troca, não dá para voltar ao preço de hoje."
      : "";
    if (!(await ask(text + full + leave, { title: `Mudar para o ${name}`, confirmLabel: "Confirmar troca", testId: "confirmar-troca-plano" }))) return;
    start(async () => {
      const r = await changePlan(target);
      if (!r) return; // demonstração: o servidor redirecionou
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      if (r.invoiceUrl) window.location.href = r.invoiceUrl;
      else toast.success(r.message ?? "Feito.");
    });
  }

  return (
    <div className="space-y-1">
      {confirmDialog}
      <Button
        variant={up ? "default" : "outline"}
        className="h-11"
        disabled={pending || !!blockedReason}
        onClick={run}
        data-testid={`btn-mudar-${targetKind}`}
      >
        {pending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : up ? (
          <>
            <ArrowUpRight className="mr-1.5 h-4 w-4" /> Mudar para o {name}
          </>
        ) : (
          <>
            <ArrowDownRight className="mr-1.5 h-4 w-4" /> Mudar para o {name}
          </>
        )}
      </Button>
      {fullPrice != null && fullPrice > price && !blockedReason && (
        <p className="text-xs text-muted-foreground" data-testid={`preco-troca-${targetKind}`}>
          <s>{brl(fullPrice)}</s> {brl(price)}
          {per}
        </p>
      )}
      {blockedReason && <p className="text-xs text-muted-foreground">{blockedReason}</p>}
      {leavesCurrentPrice && !blockedReason && (
        <p className="text-xs text-muted-foreground" data-testid={`aviso-preco-atual-${targetKind}`}>
          Ao trocar, você deixa o preço do plano atual.
        </p>
      )}
    </div>
  );
}

export function CancelPlanChangeButton({ label }: { label: string }) {
  const [pending, start] = useTransition();
  const [ask, confirmDialog] = useConfirm();
  return (
    <>
    {confirmDialog}
    <Button
      variant="ghost"
      className="h-11"
      disabled={pending}
      data-testid="btn-desistir-troca"
      onClick={async () => {
        if (!(await ask("Desistir da troca de plano?", { title: "Desistir da troca", confirmLabel: "Desistir", testId: "confirmar-desistir-troca" }))) return;
        start(async () => {
          const r = await cancelPlanChange();
          if (!r) return;
          if (r.ok) toast.success("Troca desfeita.");
          else toast.error(r.error);
        });
      }}
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : label}
    </Button>
    </>
  );
}
