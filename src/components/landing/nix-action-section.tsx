import Image from "next/image";
import { Mic } from "lucide-react";
import { LANDING_NIX_ACTION } from "@/content/landing";
import { cn } from "@/lib/utils";
import { lpKicker, lpSection, lpWrap } from "./styles";

/** Balão de fala da Nix: o mesmo do app (fundo escuro, texto bege em itálico) */
const nixBubble = "rounded-[16px_16px_16px_4px] border border-[#C47B47]/40 bg-[#1C1917] px-4 py-3 text-left text-[15px] italic leading-snug text-[#F5D9B4]";

/**
 * Nix em ação (logo depois do hero): a conversa em 4 passos, com uma pose da personagem em cada.
 * Os passos aparecem um a um ao rolar (lp-reveal); com menos movimento ficam parados (globals.css).
 */
export function NixActionSection() {
  const a = LANDING_NIX_ACTION;
  return (
    <section id="nix-em-acao" className={`${lpSection} scroll-mt-[72px] bg-foreground text-background`} data-testid="secao-nix-em-acao">
      <div className={lpWrap}>
        <div className="lp-reveal mx-auto mb-12 max-w-[720px] text-center">
          <span className={cn(lpKicker, "text-[#F2C078]")}>{a.kicker}</span>
          <h2 className="text-[length:clamp(30px,4.2vw,44px)] font-bold leading-[1.15] text-[#FAF7F2]">{a.title}</h2>
          <p className="mt-4 text-lg leading-relaxed text-stone-300">{a.lead}</p>
        </div>

        <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {a.steps.map((s, i) => (
            <li
              key={s.id}
              className="lp-reveal flex flex-col items-center rounded-[20px] border border-stone-700 bg-stone-900/60 p-5 text-center"
              data-testid={`nix-passo-${s.id}`}
            >
              <Image
                src={`/nix/poses/${s.pose}.webp`}
                alt={`Nix ${s.label.toLowerCase()}`}
                width={360}
                height={440}
                className="h-36 w-auto drop-shadow-[0_8px_16px_rgba(0,0,0,0.45)] md:h-40"
              />
              <span className="mt-3 text-xs font-bold uppercase tracking-[0.14em] text-[#F2C078]">
                {i + 1}. {s.label}
              </span>
              <div className="mt-3 flex w-full flex-1 items-start justify-center">
                {s.id === "confirmando" ? (
                  <div className="w-full rounded-2xl bg-[#FAF7F2] p-4 text-left text-foreground" aria-label={`${a.card.title}: ${a.card.lines.join(", ")}`}>
                    <p className="text-sm font-bold">{a.card.title}</p>
                    {a.card.lines.map((l) => (
                      <p key={l} className="text-sm text-muted-foreground">{l}</p>
                    ))}
                    <span className="mt-3 flex h-10 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground" aria-hidden>
                      {a.card.button}
                    </span>
                  </div>
                ) : "you" in s && s.you ? (
                  <p className="flex items-start gap-2 rounded-[16px_16px_4px_16px] bg-primary px-4 py-3 text-left text-[15px] leading-snug text-primary-foreground">
                    <Mic className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    {s.text}
                  </p>
                ) : (
                  <p className={nixBubble}>{s.text}</p>
                )}
              </div>
            </li>
          ))}
        </ol>

        <p className="lp-reveal mt-10 text-center">
          <a
            href="#nix"
            className="inline-flex min-h-11 items-center font-bold text-[#F2C078] underline-offset-4 hover:underline"
            data-testid="link-nix-planos"
          >
            {a.more} →
          </a>
        </p>
      </div>
    </section>
  );
}
