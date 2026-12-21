"use client";

// Nix atendente (adicional da 103, etapa 2): contratar, pagar, recarga, cancelar e a chave.
// O limite interno de conversas nunca aparece: no teto a Nix só “descansa”.
import { useTransition } from "react";
import { ExternalLink, Loader2, MessageCircleHeart } from "lucide-react";
import { toast } from "sonner";
import {
  buyNixAtendenteRecharge,
  cancelNixAtendente,
  contractNixAtendente,
  openNixAtendenteInvoice,
  setNixAtendenteEnabled,
} from "@/app/admin/(painel)/assinatura/addon-actions";
import { Button } from "@/components/ui/button";
import { PanelCard } from "@/components/ui/panel-card";
import { Switch } from "@/components/ui/switch";
import { useConfirm } from "@/components/use-confirm";
import { NIX_ATENDENTE_TEXT as T } from "@/content/nix";

export type NixAtendenteCardProps = {
  status: "aguardando_pagamento" | "ativo" | "inadimplente" | "cancelado" | "encerrado" | "cortesia" | null;
  enabled: boolean;
  state: "ativo" | "dormente" | "desligado";
  cycleEndsAt: string | null;
  cancelAt: string | null;
  pendingCredit: boolean;
  /** pode contratar (plano pago, Básico em diante) */
  canContract: boolean;
  isBasic: boolean;
  monthly: string;
  topup: string;
};

type ActionResult = { ok: true; invoiceUrl?: string; message?: string } | { ok: false; error: string } | undefined;

export function NixAtendenteCard(p: NixAtendenteCardProps) {
  const [pending, start] = useTransition();
  const [ask, confirmDialog] = useConfirm();

  const run = (fn: () => Promise<ActionResult>, done?: string) =>
    start(async () => {
      const r = await fn();
      if (!r) return; // demonstração
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      if (r.invoiceUrl) {
        window.location.href = r.invoiceUrl;
        return;
      }
      toast.success(r.message ?? done ?? "Feito.");
    });

  const validCancel = p.status === "cancelado" && !!p.cancelAt && new Date(p.cancelAt) > new Date();
  const serving = p.status === "ativo" || p.status === "cortesia" || validCancel;
  const contractable = p.status === null || p.status === "encerrado" || (p.status === "cancelado" && !validCancel);

  const spin = pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null;

  const recharge = (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" data-testid="nix-atendente-dormente">
      <p className="font-medium">{T.sleeping}</p>
      <p className="mt-1">{T.sleepingText(p.status === "cortesia" || validCancel ? null : p.cycleEndsAt)}</p>
      {p.pendingCredit && <p className="mt-2 font-medium">{T.rechargePending}</p>}
      <p className="mt-3 font-medium">{T.recharge(p.topup)}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          className="h-11"
          disabled={pending}
          data-testid="btn-nix-atendente-recarga-cartao"
          onClick={() => run(() => buyNixAtendenteRecharge({ billingType: "CREDIT_CARD" }))}
        >
          {spin ?? T.rechargeCard}
        </Button>
        <Button
          variant="outline"
          className="h-11"
          disabled={pending}
          data-testid="btn-nix-atendente-recarga-pix"
          onClick={() => run(() => buyNixAtendenteRecharge({ billingType: "PIX" }))}
        >
          {spin ?? T.rechargePix}
        </Button>
      </div>
    </div>
  );

  return (
    <PanelCard
      title={T.title}
      icon={MessageCircleHeart}
      help="nix-atendente"
      bodyClassName="space-y-4 p-5"
      data-testid="nix-atendente-card"
      id="nix-atendente"
    >
      <p className="text-sm text-muted-foreground">{T.pitch}</p>

      {/* Não contratada */}
      {contractable && (
        <>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {T.bullets.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
          <p className="text-sm font-medium">{T.price(p.monthly)}</p>
          {p.isBasic && <p className="text-sm text-muted-foreground">{T.basicNote}</p>}
          {p.canContract ? (
            <Button
              className="h-11"
              disabled={pending}
              data-testid="btn-nix-atendente-contratar"
              onClick={async () => {
                if (!(await ask(T.contractConfirm(p.monthly), { title: T.contract, confirmLabel: "Ir para o pagamento", testId: "confirmar-nix-atendente-contratar" }))) return;
                run(contractNixAtendente);
              }}
            >
              {spin ?? T.contract}
            </Button>
          ) : (
            <p className="rounded-xl bg-secondary p-3 text-sm" data-testid="nix-atendente-precisa-plano">
              {T.needsPaidPlan}
            </p>
          )}
        </>
      )}

      {/* Aguardando a 1ª cobrança */}
      {p.status === "aguardando_pagamento" && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" data-testid="nix-atendente-aguardando">
          <p className="font-medium">{T.waiting}</p>
          <p className="mt-1">{T.waitingText}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button className="h-11" disabled={pending} data-testid="btn-nix-atendente-fatura" onClick={() => run(openNixAtendenteInvoice)}>
              {spin ?? (
                <>
                  {T.openInvoice} <ExternalLink className="ml-1.5 h-4 w-4" />
                </>
              )}
            </Button>
            <Button
              variant="ghost"
              className="h-11"
              disabled={pending}
              data-testid="btn-nix-atendente-desistir"
              onClick={() => run(cancelNixAtendente)}
            >
              {T.giveUp}
            </Button>
          </div>
        </div>
      )}

      {/* Mensalidade vencida */}
      {p.status === "inadimplente" && (
        <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900" data-testid="nix-atendente-inadimplente">
          <p className="font-medium">{T.overdue}</p>
          <p className="mt-1">{T.overdueText}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button className="h-11" disabled={pending} data-testid="btn-nix-atendente-fatura-vencida" onClick={() => run(openNixAtendenteInvoice)}>
              {spin ?? (
                <>
                  {T.openInvoice} <ExternalLink className="ml-1.5 h-4 w-4" />
                </>
              )}
            </Button>
            <Button
              variant="ghost"
              className="h-11"
              disabled={pending}
              data-testid="btn-nix-atendente-encerrar"
              onClick={async () => {
                if (!(await ask(T.cancelNowConfirm, { title: T.cancel, confirmLabel: T.cancel, destructive: true, testId: "confirmar-nix-atendente-encerrar" }))) return;
                run(cancelNixAtendente);
              }}
            >
              {T.cancel}
            </Button>
          </div>
        </div>
      )}

      {/* Contratada (ativa, cortesia ou cancelada ainda valendo) */}
      {serving && (
        <>
          <div className="rounded-xl bg-secondary p-4 text-sm" data-testid="nix-atendente-situacao">
            {p.status === "cortesia" ? (
              <p className="font-medium">{T.courtesy}</p>
            ) : validCancel ? (
              <p className="font-medium">{T.cancelled(p.cancelAt!)}</p>
            ) : (
              <>
                <p className="font-medium">{T.active}</p>
                {p.cycleEndsAt && <p className="mt-1 text-muted-foreground">{T.renews(p.cycleEndsAt)}</p>}
              </>
            )}
          </div>

          {p.enabled && p.state === "dormente" && recharge}

          <label className="flex items-start gap-3 text-sm" data-testid="nix-atendente-chave">
            <Switch
              checked={p.enabled}
              disabled={pending}
              data-testid="switch-nix-atendente"
              onCheckedChange={(on) => run(() => setNixAtendenteEnabled(on), on ? "Ligada." : "Desligada.")}
            />
            <span>
              <span className="font-medium">{T.switchLabel}</span>
              {!p.enabled && <span className="mt-1 block text-muted-foreground">{T.switchOff}</span>}
            </span>
          </label>

          {p.status === "ativo" && (
            <div className="border-t pt-3">
              <Button
                variant="ghost"
                className="h-11 text-destructive hover:bg-red-50 hover:text-destructive"
                disabled={pending}
                data-testid="btn-nix-atendente-cancelar"
                onClick={async () => {
                  if (!(await ask(T.cancelConfirm, { title: T.cancel, confirmLabel: T.cancel, destructive: true, testId: "confirmar-nix-atendente-cancelar" }))) return;
                  run(cancelNixAtendente);
                }}
              >
                {T.cancel}
              </Button>
            </div>
          )}
        </>
      )}
      {confirmDialog}
    </PanelCard>
  );
}
