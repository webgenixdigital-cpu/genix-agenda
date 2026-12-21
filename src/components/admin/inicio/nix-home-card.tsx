"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { NIX_OPEN_EVENT, NIX_PROMO, NIX_TEXT, type NixOpenDetail } from "@/content/nix";

const abrirNix = (detail: NixOpenDetail = {}) => window.dispatchEvent(new CustomEvent<NixOpenDetail>(NIX_OPEN_EVENT, { detail }));

const mainBtn =
  "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[#F2C078] px-4 text-sm font-semibold text-foreground transition-colors hover:bg-[#ebb066] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2C078] focus-visible:ring-offset-2 focus-visible:ring-offset-foreground";
const box = "rounded-2xl border border-[#C47B47]/40 bg-foreground px-3 py-2 text-background";

/**
 * Card da Nix no Início, pequeno (pedido do Leonardo, 19/12): só o nível pelo plano
 * (“Nix Consultora” / “Nix Assistente”) e “Falar com a Nix”. As perguntas rápidas, os atalhos e a
 * voz continuam dentro da conversa. Grátis e Básico: “Nix descansando”; o toque mostra o aviso.
 */
export function NixHomeCard({
  nivel,
  matriz = false,
}: {
  nivel: "descansando" | "consultora" | "assistente";
  matriz?: boolean;
}) {
  const t = NIX_PROMO.inicio;
  const [acordada, setAcordada] = useState(false);
  const descansando = nivel === "descansando";

  return (
    <section className={box} aria-label={descansando ? t.descansandoTitulo : NIX_TEXT.nivelNome[nivel]} data-testid="card-nix-inicio">
      <div className="flex items-center gap-3">
        <Image
          src={descansando ? "/nix/poses/pausada.webp" : nivel === "assistente" ? "/nix/poses/agenda.webp" : "/nix/poses/ajuda.webp"}
          alt=""
          width={360}
          height={440}
          className={`h-[5.5rem] w-auto shrink-0 object-contain ${descansando ? "opacity-90" : ""}`}
        />
        <div className="min-w-0 flex-1">
          <p className="font-heading text-lg leading-tight text-[#FAF7F2]" data-testid="nix-inicio-nivel">
            {descansando ? t.descansandoTitulo : NIX_TEXT.nivelNome[nivel]}
          </p>
          {descansando ? (
            !acordada && (
              <button type="button" onClick={() => setAcordada(true)} className={`${mainBtn} mt-2`} aria-expanded={acordada} data-testid="btn-nix-acordar">
                {t.acordar}
              </button>
            )
          ) : (
            <button type="button" onClick={() => abrirNix()} className={`${mainBtn} mt-2`} data-testid="btn-nix-inicio">
              <MessageCircle className="h-4 w-4" /> {t.falar}
            </button>
          )}
        </div>
      </div>
      {descansando && acordada && (
        <div className="mb-1 mt-2 text-sm italic leading-snug text-[#F5D9B4]" role="status" data-testid="nix-descansando-fala">
          <p>{matriz ? t.descansandoFala : t.descansandoFalaRecepcao}</p>
          {matriz && (
            <Link href="/admin/assinatura" className={`${mainBtn} mt-2 not-italic`} data-testid="link-nix-ver-planos-inicio">
              {t.verPlanos}
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
