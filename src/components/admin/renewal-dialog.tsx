"use client";

// Janela da Nix sobre a renovação (107), só para a matriz:
//   • aviso: de 3 dias antes até o dia do vencimento, 1 vez por dia (fecha em “Agora não”);
//   • bloqueio: do dia seguinte em diante. Não fecha; cobre o painel todo, menos a Assinatura,
//     para dar para pagar, trocar ou cancelar. Quem trava de verdade é o banco (payment_overdue).
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CalendarClock, ExternalLink, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { signOut } from "@/app/admin/actions";
import { checkRenewal, startAnnual } from "@/app/admin/(painel)/assinatura/renewal-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { RENEWAL_TEXT as T } from "@/content/renovacao";
import { SUPPORT_WHATSAPP, supportMessage } from "@/content/suporte";
import { todayISO } from "@/lib/dates";
import { brl, whatsappLink } from "@/lib/format";
import { brDate, renewalStage, type RenewalNoticeData, type RenewalStage } from "@/lib/renewal-public";

const SUBSCRIPTION_PATH = "/admin/assinatura";
const seenKey = (due: string) => `genix-renovacao-${due}`;

function seenToday(due: string) {
  try {
    return localStorage.getItem(seenKey(due)) === todayISO();
  } catch {
    return false;
  }
}
function markSeen(due: string) {
  try {
    localStorage.setItem(seenKey(due), todayISO());
  } catch {
    /* sem armazenamento: aparece de novo na próxima visita */
  }
}

/** Oferta do anual: usada na janela e na Assinatura */
export function AnnualOffer({ data, className }: { data: RenewalNoticeData; className?: string }) {
  const [pending, start] = useTransition();
  if (!data.annual) return null;
  const { total, twelveMonths, invoiceUrl } = data.annual;
  return (
    <section className={`rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950 ${className ?? ""}`} data-testid="oferta-anual">
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        <Sparkles className="h-4 w-4 shrink-0" aria-hidden /> {T.annual.title(data)}
      </p>
      <p className="mt-1 font-heading text-2xl" data-testid="oferta-anual-valor">{T.annual.price(total)}</p>
      <p className="mt-1 text-sm font-medium" data-testid="oferta-anual-economia">{T.annual.save(total, twelveMonths)}</p>
      <p className="mt-1 text-sm">{T.annual.how}</p>
      {invoiceUrl ? (
        <Button asChild variant="outline" className="mt-3 h-11 w-full border-emerald-300 bg-white" data-testid="btn-pagar-anual">
          <a href={invoiceUrl} target="_blank" rel="noopener noreferrer">
            {T.annual.ctaOpen} <ExternalLink className="ml-1.5 h-4 w-4" aria-hidden />
          </a>
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="mt-3 h-11 w-full border-emerald-300 bg-white"
          disabled={pending}
          data-testid="btn-quero-anual"
          onClick={() =>
            start(async () => {
              const r = await startAnnual();
              if (!r) return;
              if (r.ok) window.location.href = r.invoiceUrl;
              else toast.error(r.error);
            })
          }
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Aguarde" /> : T.annual.cta}
        </Button>
      )}
    </section>
  );
}

export function RenewalDialog({ data, businessName, slug }: { data: RenewalNoticeData; businessName: string; slug: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [stage, setStage] = useState<RenewalStage>(null);
  const [open, setOpen] = useState(false);
  const [checking, startCheck] = useTransition();
  /** o que o Asaas respondeu (fatura e valor reais desta cobrança) */
  const [live, setLive] = useState<{ value: number | null; invoiceUrl: string | null } | null>(null);
  const autoChecked = useRef(false);
  const wentToPay = useRef(false);

  // só no navegador: a data de hoje e o “já vi hoje” não existem no servidor
  useEffect(() => {
    const s = renewalStage(data.dueDate, todayISO());
    setStage(s);
    const onSubscription = pathname === SUBSCRIPTION_PATH;
    setOpen(!!s && !onSubscription && (s.kind === "bloqueio" || !seenToday(data.dueDate)));
  }, [data.dueDate, pathname]);

  const check = useCallback(
    (manual: boolean) =>
      startCheck(async () => {
        const r = await checkRenewal().catch(() => ({ ok: false as const, error: T.offline }));
        if (!r) return;
        if (!r.ok) {
          if (manual) toast.error(r.error);
          return;
        }
        const c = r.check;
        // mudou o vencimento em aberto = esta cobrança foi paga (ou adiada)
        if (!c || (c.dueDate !== null && c.dueDate > data.dueDate)) {
          setOpen(false);
          if (c) toast.success(T.confirmed);
          router.refresh();
          return;
        }
        setLive({ value: c.value, invoiceUrl: c.invoiceUrl });
        if (manual) toast.info(T.notFound);
      }),
    [data.dueDate, router]
  );

  // ao abrir, confere no Asaas 1 vez: quem já pagou nunca fica preso, e a fatura é sempre a certa
  useEffect(() => {
    if (!open || autoChecked.current) return;
    autoChecked.current = true;
    check(false);
  }, [open, check]);

  // abriu a fatura e voltou para cá: confere de novo sem precisar tocar em “Já paguei”
  useEffect(() => {
    if (!open) return;
    const back = () => {
      if (document.visibilityState !== "visible" || !wentToPay.current) return;
      wentToPay.current = false;
      check(false);
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [open, check]);

  if (!stage) return null;
  const blocked = stage.kind === "bloqueio";
  const value = live?.value ?? data.value;
  const invoiceUrl = live?.invoiceUrl ?? data.invoiceUrl;
  const support = whatsappLink(
    SUPPORT_WHATSAPP,
    supportMessage({ businessName, slug, role: "owner", text: T.blocked.supportMessage })
  );

  const close = () => {
    if (blocked) return;
    markSeen(data.dueDate);
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent
        // bloqueio: sem o X (o único botão que é filho direto da janela)
        className={blocked ? "[&>button]:hidden" : undefined}
        onEscapeKeyDown={(e) => blocked && e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
        data-testid={blocked ? "janela-agenda-bloqueada" : "janela-renovacao"}
      >
        <div className="flex items-end gap-3 pr-8">
          <Image
            src={blocked ? "/nix/poses/pausada.webp" : "/nix/poses/falando.webp"}
            alt=""
            width={360}
            height={440}
            className="h-24 w-auto shrink-0 object-contain"
          />
          <DialogTitle className="font-heading text-2xl leading-tight">{blocked ? T.blocked.title : T.notice.title}</DialogTitle>
        </div>

        <DialogDescription asChild>
          <div className="space-y-2 text-sm text-foreground">
            <p>{blocked ? T.blocked.hello(businessName, data) : T.notice.hello(businessName, data, stage.days)}</p>
            <p>{blocked ? T.blocked.warn : data.card ? T.notice.warnCard(data) : T.notice.warn(data)}</p>
          </div>
        </DialogDescription>

        <dl className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-xl bg-secondary px-3 py-2" data-testid="renovacao-vencimento">
            <dt className="flex items-center gap-1 text-xs text-muted-foreground">
              <CalendarClock className="h-3.5 w-3.5" aria-hidden /> {T.due}
            </dt>
            <dd className="font-semibold">{brDate(data.dueDate)}</dd>
          </div>
          <div className="rounded-xl bg-secondary px-3 py-2" data-testid="renovacao-valor">
            <dt className="text-xs text-muted-foreground">{T.value}</dt>
            <dd className="font-semibold">{value != null ? brl(value) : "—"}</dd>
          </div>
        </dl>

        <div className="grid grid-cols-1 gap-2">
          {invoiceUrl ? (
            <Button asChild className="h-12 w-full text-base" data-testid="btn-pagar-renovacao">
              <a href={invoiceUrl} target="_blank" rel="noopener noreferrer" onClick={() => (wentToPay.current = true)}>
                {data.card && !blocked ? T.openInvoice : T.pay} <ExternalLink className="ml-1.5 h-4 w-4" aria-hidden />
              </a>
            </Button>
          ) : checking ? (
            <Button disabled className="h-12 w-full text-base">
              <Loader2 className="h-4 w-4 animate-spin" aria-label={T.checking} />
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="renovacao-sem-fatura">{T.noInvoice}</p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-11" disabled={checking} onClick={() => check(true)} data-testid="btn-ja-paguei">
              {checking ? T.checking : T.paid}
            </Button>
            {blocked ? (
              <Button asChild variant="outline" className="h-auto min-h-11 whitespace-normal text-center" data-testid="btn-bloqueio-assinatura">
                <Link href={SUBSCRIPTION_PATH}>{T.blocked.plan}</Link>
              </Button>
            ) : (
              <Button type="button" variant="ghost" className="h-11" onClick={close} data-testid="btn-renovacao-depois">
                {T.notice.later}
              </Button>
            )}
          </div>
        </div>

        <AnnualOffer data={data} />

        {blocked && (
          <div className="flex flex-wrap items-center justify-center gap-x-5 text-sm">
            {support && (
              <a href={support} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-primary underline" data-testid="link-bloqueio-suporte">
                {T.blocked.support}
              </a>
            )}
            <button type="button" className="inline-flex min-h-11 items-center text-muted-foreground underline" onClick={() => void signOut()} data-testid="btn-bloqueio-sair">
              {T.blocked.signOut}
            </button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
