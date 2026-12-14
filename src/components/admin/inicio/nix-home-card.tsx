"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { MessageCircle, Mic } from "lucide-react";
import { NIX_OPEN_EVENT, NIX_PROMO, NIX_TEXT, type NixOpenDetail } from "@/content/nix";

const abrirNix = (detail: NixOpenDetail = {}) => window.dispatchEvent(new CustomEvent<NixOpenDetail>(NIX_OPEN_EVENT, { detail }));

const chip =
  "inline-flex min-h-11 items-center rounded-full border border-[#F2C078]/40 bg-[#F2C078]/10 px-4 text-sm font-medium text-[#FAF7F2] transition-colors hover:bg-[#F2C078]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2C078]";
const mainBtn =
  "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[#F2C078] px-5 font-semibold text-foreground transition-colors hover:bg-[#ebb066] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2C078] focus-visible:ring-offset-2 focus-visible:ring-offset-foreground";
const outlineBtn =
  "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full border border-[#F2C078]/60 px-5 font-semibold text-[#F2C078] transition-colors hover:bg-[#F2C078]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2C078]";
const box = "rounded-2xl border border-[#C47B47]/40 bg-foreground p-4 text-background md:p-5";

/**
 * Card da Nix no Início, pelo plano:
 *  • descansando (Grátis e Básico): pose “pausada”; ao toque, ela avisa que precisa mudar de plano;
 *  • Consultora (Profissional): perguntas rápidas que abrem a conversa e já perguntam (1 uso cada);
 *  • Assistente (Equipe): atalhos que só começam o pedido (o cartão de confirmação continua obrigatório) + voz.
 */
export function NixHomeCard({
  nivel,
  voz = false,
  acoes = false,
  matriz = false,
}: {
  nivel: "descansando" | "consultora" | "assistente";
  voz?: boolean;
  /** ações liberadas para quem está vendo (matriz + Assistente + chave ligada) */
  acoes?: boolean;
  matriz?: boolean;
}) {
  const t = NIX_PROMO.inicio;
  const [acordada, setAcordada] = useState(false);

  if (nivel === "descansando") {
    return (
      <section className={box} aria-label={t.descansandoTitulo} data-testid="card-nix-inicio">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <Image src="/nix/poses/pausada.webp" alt="" width={360} height={440} className="h-20 w-auto shrink-0 object-contain opacity-90 md:h-24" />
            <div className="min-w-0">
              <p className="font-heading text-xl text-[#FAF7F2]">{t.descansandoTitulo}</p>
              <p className="mt-1 text-sm italic text-[#F5D9B4]">{t.descansandoTexto}</p>
            </div>
          </div>
          {!acordada && (
            <button type="button" onClick={() => setAcordada(true)} className={mainBtn} aria-expanded={acordada} data-testid="btn-nix-acordar">
              {t.acordar}
            </button>
          )}
        </div>
        {acordada && (
          <div className="mt-4 rounded-[16px_16px_16px_4px] border border-[#C47B47]/40 bg-[#1C1917] p-3 text-sm italic leading-snug text-[#F5D9B4]" role="status" data-testid="nix-descansando-fala">
            <p>{matriz ? t.descansandoFala : t.descansandoFalaRecepcao}</p>
            {matriz && (
              <Link href="/admin/assinatura" className={`${mainBtn} mt-3 not-italic`} data-testid="link-nix-ver-planos-inicio">
                {t.verPlanos}
              </Link>
            )}
          </div>
        )}
      </section>
    );
  }

  const assistente = nivel === "assistente" && acoes;
  return (
    <section className={`${box} space-y-4`} aria-label={t.titulo} data-testid="card-nix-inicio">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <Image
            src={nivel === "assistente" ? "/nix/poses/agenda.webp" : "/nix/poses/ajuda.webp"}
            alt=""
            width={360}
            height={440}
            className="nix-float h-20 w-auto shrink-0 object-contain md:h-24"
          />
          <div className="min-w-0">
            <p className="font-heading text-xl text-[#FAF7F2]">
              {t.titulo}{" "}
              <span className="ml-1 align-middle font-sans text-xs font-semibold uppercase tracking-wide text-[#F2C078]">{NIX_TEXT.nivelNome[nivel]}</span>
            </p>
            <p className="mt-1 text-sm italic text-[#F5D9B4]">{nivel === "assistente" ? t.assistente : t.consultora}</p>
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          {voz && (
            <button type="button" onClick={() => abrirNix({ gravar: true })} className={mainBtn} data-testid="btn-nix-inicio-voz">
              <Mic className="h-4 w-4" /> {t.falarVoz}
            </button>
          )}
          <button
            type="button"
            onClick={() => abrirNix()}
            className={voz ? outlineBtn : mainBtn}
            data-testid="btn-nix-inicio"
          >
            <MessageCircle className="h-4 w-4" /> {t.falar}
          </button>
        </div>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#F2C078]">{assistente ? t.atalhosTitulo : t.perguntasTitulo}</p>
        <div className="flex flex-wrap gap-2">
          {assistente
            ? t.atalhos.map((a, i) => (
                <button key={a.label} type="button" onClick={() => abrirNix({ rascunho: a.texto })} className={chip} data-testid={`btn-nix-atalho-${i}`}>
                  {a.label}
                </button>
              ))
            : t.perguntas.map((p, i) => (
                <button key={p} type="button" onClick={() => abrirNix({ pergunta: p })} className={chip} data-testid={`btn-nix-pergunta-${i}`}>
                  {p}
                </button>
              ))}
        </div>
      </div>
    </section>
  );
}
