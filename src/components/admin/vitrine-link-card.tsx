"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import Link from "next/link";
import { Check, Copy, Lock, QrCode, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PanelCard } from "@/components/ui/panel-card";
import { vitrineUrl } from "@/lib/vitrine-url";
import { VitrinePlanNote } from "@/components/admin/vitrine-plan-note";
import { PLAN_PROMISE } from "@/content/planos";

/**
 * cardOnly (59): Básico — o link é um cartão de visita; linkOff (79): Grátis — sem link público.
 * compact (Início, etapa 5): uma linha com Copiar e Compartilhar; o QR code fica em Configurações → Link.
 */
export function VitrineLinkCard({
  slug,
  cardOnly = false,
  linkOff = false,
  compact = false,
}: {
  slug: string;
  cardOnly?: boolean;
  linkOff?: boolean;
  compact?: boolean;
}) {
  const [url, setUrl] = useState(() => vitrineUrl(slug));
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setUrl(vitrineUrl(slug, window.location.origin));
  }, [slug]);

  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    toast.success("Link copiado");
    setTimeout(() => setCopied(false), 2000);
  }

  async function share() {
    const text = cardOnly ? "Veja meus serviços e horários:" : "Agende seu horário pelo meu link:";
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ text, url });
      } catch {
        // a pessoa fechou a janela de compartilhar: nada a fazer
      }
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, "_blank", "noopener");
  }

  if (compact && !linkOff) {
    return (
      <section
        aria-label={cardOnly ? "Seu cartão de visita" : "Link da sua vitrine"}
        className="rounded-2xl border bg-card p-3"
        data-testid="card-link-vitrine"
      >
        <div className="flex items-center gap-2">
          <QrCode className="size-4 shrink-0 text-primary" aria-hidden />
          <p className="min-w-0 flex-1 truncate text-sm font-medium" title={url}>
            {url.replace(/^https?:\/\//, "")}
          </p>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Button variant="outline" className="h-11" onClick={copy} data-testid="btn-copiar-link">
            {copied ? <Check className="mr-1.5 h-4 w-4" /> : <Copy className="mr-1.5 h-4 w-4" />}
            {copied ? "Copiado" : "Copiar"}
          </Button>
          <Button variant="outline" className="h-11" onClick={share} data-testid="btn-compartilhar-link">
            <Share2 className="mr-1.5 h-4 w-4" /> Compartilhar
          </Button>
        </div>
        <Link
          href="/admin/configuracoes/link"
          className="tap-target mt-1 inline-flex items-center text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          data-testid="link-qr-code"
        >
          Ver QR code e mais opções
        </Link>
      </section>
    );
  }

  if (linkOff) {
    return (
      <PanelCard as="div" title="Seu link público" icon={Lock} data-testid="card-link-desligado">
        <p className="copy text-sm text-muted-foreground">{PLAN_PROMISE.linkOff}</p>
        <Link
          href="/admin/assinatura"
          className="tap-target mt-2 inline-flex items-center font-semibold text-primary underline-offset-4 hover:underline"
          data-testid="link-ligar-link-publico"
        >
          Ver planos
        </Link>
      </PanelCard>
    );
  }

  return (
    <PanelCard
      as="div"
      title={cardOnly ? "Seu cartão de visita" : "Link da sua vitrine"}
      icon={QrCode}
      help={cardOnly ? "vitrine-carrinho" : undefined}
      data-testid="card-link-vitrine"
    >
      <p className="text-sm text-muted-foreground">Coloque na bio do Instagram e no status do WhatsApp.</p>

      <div className="mt-4 flex justify-center rounded-xl bg-white p-4">
        <QRCodeSVG value={url} size={148} fgColor="#1C1917" />
      </div>

      <p className="mt-4 truncate rounded-lg bg-secondary px-3 py-2 text-sm">{url}</p>
      <Button variant="outline" className="mt-2 h-11 w-full" onClick={copy} data-testid="btn-copiar-link">
        {copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
        {copied ? "Copiado" : "Copiar link"}
      </Button>
      {cardOnly && <VitrinePlanNote className="mt-4" compact />}
    </PanelCard>
  );
}