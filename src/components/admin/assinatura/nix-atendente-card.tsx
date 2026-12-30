"use client";

// Nix atendente (adicional da 103, etapa 2): contratar, pagar, recarga, cancelar e a chave.
// O limite interno de conversas nunca aparece: no teto a Nix só “descansa”.
import { useTransition } from "react";
import Image from "next/image";
import { CalendarCheck, Clock, ExternalLink, Loader2, MessageCircleHeart, Sparkles, Zap } from "lucide-react";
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
  /** mensalidade ÷ 30 */
  perDay: string;
  topup: string;
};

const HIGHLIGHT_ICONS = [Clock, Zap, CalendarCheck];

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
          onClick={async () => {
            if (!(await ask(T.rechargeCardConfirm(p.topup), { title: T.recharge(p.topup), confirmLabel: T.rechargeCard, testId: "confirmar-nix-atendente-recarga-cartao" }))) return;
            run(() => buyNixAtendenteRecharge({ billingType: "CREDIT_CARD" }));
          }}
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
      {!contractable && <p className="text-sm text-muted-foreground">{T.pitch}</p>}

      {/* Não contratada */}
      {/* Não contratada: card de destaque com a Nix, custo por dia e 3 vantagens (pedido de 21/12) */}
      {contractable && (
        <div
          className="relative overflow-hidden rounded-2xl bg-[#1C1917] bg-none p-5 text-[#F5D9B4] sm:p-6"
          data-testid="nix-atendente-destaque"
        >
          <div className="grid grid-cols-1 items-center gap-5 sm:grid-cols-[1fr_auto]">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#F2C078]">{T.promo.kicker}</p>
              <p className="mt-1 font-heading text-2xl leading-tight text-white sm:text-3xl">{T.promo.headline}</p>
              <p className="mt-3 flex flex-wrap items-baseline gap-x-2" data-testid="nix-atendente-preco-dia">
                <span className="font-heading text-4xl font-bold text-[#F2C078]">{p.perDay}</span>
                <span className="text-sm">{T.promo.perDay}</span>
              </p>
              <p className="text-xs text-[#F5D9B4]/80">{T.promo.monthly(p.monthly)}</p>
            </div>
            <Image
              src="/nix/poses/agenda.webp"
              alt="Nix, a atendente virtual"
              width={180}
              height={180}
              className="order-first mx-auto h-36 w-36 object-contain drop-shadow-xl sm:order-none sm:h-44 sm:w-44"
            />
          </div>

          <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="nix-atendente-vantagens">
            {T.promo.highlights.map(({ title, text }, i) => {
              const Icon = HIGHLIGHT_ICONS[i] ?? Sparkles;
              return (
                <li key={title} className="rounded-xl bg-white/10 p-3">
                  <Icon className="h-5 w-5 text-[#F2C078]" aria-hidden />
                  <p className="mt-1.5 font-semibold text-white">{title}</p>
                  <p className="mt-0.5 text-sm text-[#F5D9B4]/90">{text}</p>
                </li>
              );
            })}
          </ul>

          {p.isBasic && <p className="mt-4 text-sm text-[#F5D9B4]/90">{T.basicNote}</p>}
          {p.canContract ? (
            <Button
              className="mt-4 h-12 w-full bg-[#F2C078] text-base font-semibold text-[#1C1917] hover:bg-[#F2C078]/90 sm:w-auto sm:px-8"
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
            <p className="mt-4 rounded-xl bg-white/10 p-3 text-sm" data-testid="nix-atendente-precisa-plano">
              {T.needsPaidPlan}
            </p>
          )}
        </div>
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
