"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { AlertTriangle, Check, Mic } from "lucide-react";
import { LANDING_NIX } from "@/content/landing";
import { NIX_TEXT } from "@/content/nix";
import { cn } from "@/lib/utils";

/**
 * “Um dia com a Nix”: quatro momentos da rotina; o toque troca a conversa ao lado.
 * As quatro conversas ficam empilhadas na mesma célula (a altura não muda na troca) e no HTML da página.
 * Os cartões repetem os do painel (lib/nix/actions.ts); aqui são ilustração, sem botão de verdade.
 */
export function NixDay() {
  const d = LANDING_NIX.day;
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKey(e: React.KeyboardEvent) {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (active + step + d.moments.length) % d.moments.length;
    setActive(next);
    tabs.current[next]?.focus();
  }

  return (
    <div className="lp-reveal grid grid-cols-1 items-center gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-12" data-testid="nix-dia">
      <div role="tablist" aria-label={d.label} onKeyDown={onKey} className="grid grid-cols-2 gap-3 lg:grid-cols-1">
        {d.moments.map((m, i) => (
          <button
            key={m.id}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`nix-dia-aba-${m.id}`}
            aria-selected={i === active}
            aria-controls={`nix-dia-${m.id}`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            className={cn(
              "rounded-2xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2C078] lg:px-6",
              i === active ? "border-[#F2C078] bg-white/10" : "border-stone-600 hover:border-[#F2C078]/60"
            )}
            data-testid={`btn-nix-dia-${m.id}`}
          >
            <span className="block text-sm font-bold text-[#F2C078]">{m.time}</span>
            <span className="mt-0.5 block font-bold leading-snug text-[#FAF7F2] lg:text-xl">{m.title}</span>
            <span className="mt-1 hidden text-[15px] leading-snug text-stone-300 lg:block">{m.text}</span>
          </button>
        ))}
      </div>

      <div className="grid">
        {d.moments.map((m, i) => (
          <div
            key={m.id}
            role="tabpanel"
            id={`nix-dia-${m.id}`}
            aria-labelledby={`nix-dia-aba-${m.id}`}
            className={cn("col-start-1 row-start-1 flex min-w-0 flex-col", i !== active && "invisible")}
          >
            <p className="mb-3 text-[15px] leading-snug text-stone-300 lg:hidden">{m.text}</p>
            <div className="flex flex-1 flex-col justify-center gap-4 rounded-[24px] bg-[#FAF7F2] p-4 text-foreground md:p-7">
              <p className="ml-auto flex max-w-[85%] items-start gap-2 rounded-[16px_16px_4px_16px] bg-primary px-4 py-3 leading-snug text-primary-foreground">
                {m.voice && <Mic className="mt-0.5 h-4 w-4 shrink-0" aria-label={d.voiceLabel} />}
                {m.you}
              </p>
              <div className="flex items-end gap-2 md:gap-4">
                <Image src={`/nix/poses/${m.pose}.webp`} alt="" width={360} height={440} className="h-[104px] w-auto shrink-0 md:h-[160px]" />
                <div className="min-w-0 flex-1 rounded-[16px_16px_16px_4px] bg-secondary px-4 py-3 leading-snug">
                  <p>{m.nix}</p>
                  {m.card && (
                    <div className={cn("mt-3 rounded-xl border bg-card p-3", m.card.alert ? "border-destructive/50" : "border-primary/30")}>
                      <p className={cn("flex items-center gap-1 text-xs font-bold", m.card.alert ? "text-destructive" : "text-primary")}>
                        {m.card.alert && <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                        {m.card.alert ? NIX_TEXT.acao.tituloAlto : NIX_TEXT.acao.titulo}
                      </p>
                      <p className="mt-1 text-[15px] font-medium">{m.card.summary}</p>
                      <span
                        className={cn(
                          "mt-3 flex min-h-10 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-center text-sm font-bold",
                          m.card.alert ? "bg-destructive text-destructive-foreground" : "bg-primary text-primary-foreground"
                        )}
                      >
                        <Check className="h-4 w-4 shrink-0" aria-hidden /> {m.card.button}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
