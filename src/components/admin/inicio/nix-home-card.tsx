"use client";

import Image from "next/image";
import { MessageCircle, Mic } from "lucide-react";
import { NIX_OPEN_EVENT, NIX_PROMO, NIX_TEXT } from "@/content/nix";

// 4c: card da Nix no Início (abre a conversa; o resumo do dia aparece ao abrir, sem gastar uso)
export function NixHomeCard({ nivel, voz = false }: { nivel: "consultora" | "assistente"; voz?: boolean }) {
  const t = NIX_PROMO.inicio;
  return (
    <section
      className="flex flex-col gap-4 rounded-2xl border border-[#C47B47]/40 bg-foreground p-4 text-background sm:flex-row sm:items-center md:p-5"
      aria-label={t.titulo}
      data-testid="card-nix-inicio"
    >
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <Image src="/nix/nix.webp" alt="" width={128} height={128} className="nix-float h-16 w-16 shrink-0 object-contain md:h-20 md:w-20" />
        <div className="min-w-0">
          <p className="font-heading text-xl text-[#FAF7F2]">
            {t.titulo} <span className="ml-1 align-middle text-xs font-sans font-semibold uppercase tracking-wide text-[#F2C078]">{NIX_TEXT.nivelNome[nivel]}</span>
          </p>
          <p className="mt-1 text-sm italic text-[#F5D9B4]">{nivel === "assistente" ? t.assistente : t.consultora}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => window.dispatchEvent(new CustomEvent(NIX_OPEN_EVENT))}
        className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[#F2C078] px-5 font-semibold text-foreground transition-colors hover:bg-[#ebb066] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2C078] focus-visible:ring-offset-2 focus-visible:ring-offset-foreground"
        data-testid="btn-nix-inicio"
      >
        {voz ? <Mic className="h-4 w-4" /> : <MessageCircle className="h-4 w-4" />} {t.falar}
      </button>
    </section>
  );
}
