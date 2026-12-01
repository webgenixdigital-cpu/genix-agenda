"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, QrCode } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PanelCard } from "@/components/ui/panel-card";
import { vitrineUrl } from "@/lib/vitrine-url";
import { VitrinePlanNote } from "@/components/admin/vitrine-plan-note";

/** cardOnly (59): Grátis e Básico — o link é um cartão de visita */
export function VitrineLinkCard({ slug, cardOnly = false }: { slug: string; cardOnly?: boolean }) {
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