"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Info, MessageCircle } from "lucide-react";
import type { NavRole } from "@/components/admin/nav-config";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { NIX_OPEN_EVENT, NIX_TEXT, type NixOpenDetail } from "@/content/nix";
import { SUPPORT_MAX, SUPPORT_TEXT, SUPPORT_WHATSAPP, supportFaqFor, supportMessage } from "@/content/suporte";
import { formatPhone } from "@/lib/phone";
import { whatsappLink } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Nix neste acesso: nível, "descansando" (Grátis e Básico) ou null (sem Nix: profissional, demo, desligada) */
export type SupportNix = "consultora" | "assistente" | "descansando" | null;

type View = "inicio" | "faq" | "mensagem";

const ROW =
  "flex min-h-[76px] w-full items-center gap-3 rounded-xl border bg-card p-3 text-left transition-colors hover:border-primary/40 hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const ROW_ICON = "grid h-12 w-12 shrink-0 place-items-center rounded-full";

function RowText({ title, hint }: { title: string; hint: string }) {
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{title}</span>
        <span className="block text-sm text-muted-foreground">{hint}</span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
    </>
  );
}

/** Suporte: Nix, perguntas frequentes e mensagem para o WhatsApp oficial (content/suporte.ts). Não grava nada. */
export function SupportPanel({
  open,
  onOpenChange,
  businessName,
  slug,
  role,
  nix,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  businessName: string;
  slug: string;
  role: NavRole;
  nix: SupportNix;
}) {
  const [view, setView] = useState<View>("inicio");
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  // a Nix também é uma folha lateral: só abre depois que esta terminou de fechar
  const nixNext = useRef(false);

  const t = SUPPORT_TEXT;
  const ready = text.trim().length > 0;
  const href = whatsappLink(SUPPORT_WHATSAPP, supportMessage({ businessName, slug, role, text })) ?? "#";
  const title = view === "faq" ? t.faq.titulo : view === "mensagem" ? t.mensagem.titulo : t.titulo;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 p-0 sm:max-w-md"
        onCloseAutoFocus={(e) => {
          // fechou: a próxima abertura começa do início (o texto escrito continua guardado)
          setView("inicio");
          setSent(false);
          if (!nixNext.current) return;
          nixNext.current = false;
          e.preventDefault();
          window.dispatchEvent(new CustomEvent<NixOpenDetail>(NIX_OPEN_EVENT, { detail: {} }));
        }}
        data-testid="suporte-painel"
      >
        <div className="border-b px-4 py-3 pr-14">
          {view !== "inicio" && (
            <button
              type="button"
              onClick={() => setView("inicio")}
              className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary"
              data-testid="btn-suporte-voltar"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden /> {t.voltar}
            </button>
          )}
          <SheetTitle className="font-heading text-2xl">{title}</SheetTitle>
          <SheetDescription>
            {view === "faq" ? t.faq.hint : view === "mensagem" ? t.mensagem.hint : t.subtitulo}
          </SheetDescription>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {view === "inicio" && (
            <div className="space-y-3">
              {nix && (
                <button
                  type="button"
                  className={ROW}
                  onClick={() => {
                    nixNext.current = true;
                    onOpenChange(false);
                  }}
                  data-testid="btn-suporte-nix"
                >
                  <span className={cn(ROW_ICON, "bg-[radial-gradient(circle_at_50%_35%,#FFF8EE,#F5D9B4)]")}>
                    <Image
                      src={nix === "descansando" ? "/nix/poses/pausada.webp" : "/nix/nix.webp"}
                      alt=""
                      width={48}
                      height={48}
                      className="h-11 w-11 object-contain"
                    />
                  </span>
                  <RowText
                    title={NIX_TEXT.nivelNome[nix === "assistente" ? "assistente" : "consultora"]}
                    hint={nix === "descansando" ? t.nix.hintDescansando : t.nix.hint}
                  />
                </button>
              )}
              <button type="button" className={ROW} onClick={() => setView("faq")} data-testid="btn-suporte-faq">
                <span className={cn(ROW_ICON, "bg-secondary text-primary")}>
                  <CircleHelp className="h-6 w-6" aria-hidden />
                </span>
                <RowText title={t.faq.titulo} hint={t.faq.hint} />
              </button>
              <button type="button" className={ROW} onClick={() => setView("mensagem")} data-testid="btn-suporte-mensagem">
                <span className={cn(ROW_ICON, "bg-whatsapp text-white")}>
                  <MessageCircle className="h-6 w-6" aria-hidden />
                </span>
                <RowText title={t.mensagem.titulo} hint={t.mensagem.hint} />
              </button>
            </div>
          )}

          {view === "faq" && (
            <div className="space-y-2">
              {supportFaqFor(role).map((f) => (
                <details key={f.id} className="group rounded-xl border bg-card" data-testid={`suporte-faq-${f.id}`}>
                  <summary
                    className="flex min-h-[52px] cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-3 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden"
                    data-testid={`btn-suporte-faq-${f.id}`}
                  >
                    <span className="flex-1">{f.q}</span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="px-4 pb-3 text-sm text-muted-foreground">
                    <p>{f.a}</p>
                    {f.href && (
                      <Link
                        href={f.href}
                        onClick={() => onOpenChange(false)}
                        className="inline-flex min-h-11 items-center gap-1 font-medium text-primary"
                        data-testid={`link-suporte-faq-${f.id}`}
                      >
                        {t.faq.abrir} <ArrowRight className="h-4 w-4" aria-hidden />
                      </Link>
                    )}
                  </div>
                </details>
              ))}
            </div>
          )}

          {view === "mensagem" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="suporte-mensagem">{t.mensagem.campo}</Label>
                <Textarea
                  id="suporte-mensagem"
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    setSent(false);
                  }}
                  maxLength={SUPPORT_MAX}
                  rows={6}
                  placeholder={t.mensagem.placeholder}
                  className="text-base"
                  data-testid="input-suporte-mensagem"
                />
                <p className="flex justify-between gap-3 text-xs text-muted-foreground">
                  <span>{t.mensagem.identificacao}</span>
                  <span className="shrink-0 tabular-nums">
                    {text.length}/{SUPPORT_MAX}
                  </span>
                </p>
              </div>

              <div className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-950" data-testid="suporte-observacao">
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <div>
                  <p className="font-semibold">{t.mensagem.observacaoTitulo}</p>
                  <p>{t.mensagem.observacao}</p>
                </div>
              </div>

              {ready ? (
                <Button asChild className="h-12 w-full bg-whatsapp text-base text-white hover:bg-whatsapp/90">
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setSent(true)}
                    data-testid="btn-suporte-enviar"
                  >
                    <MessageCircle className="mr-2 h-5 w-5" aria-hidden /> {t.mensagem.enviar}
                  </a>
                </Button>
              ) : (
                <Button type="button" disabled className="h-12 w-full bg-whatsapp text-base text-white" data-testid="btn-suporte-enviar">
                  <MessageCircle className="mr-2 h-5 w-5" aria-hidden /> {t.mensagem.enviar}
                </Button>
              )}
              <p className="text-center text-sm text-muted-foreground" role="status" data-testid="suporte-status">
                {sent ? t.mensagem.aberto : t.mensagem.comoEnvia}
                <span className="block">WhatsApp do suporte: {formatPhone(SUPPORT_WHATSAPP)}</span>
              </p>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
