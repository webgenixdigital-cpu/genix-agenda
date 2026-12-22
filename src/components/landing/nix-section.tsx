import Image from "next/image";
import { Mic } from "lucide-react";
import { LANDING_NIX } from "@/content/landing";
import { NIX_PROMO } from "@/content/nix";
import { SectionHead } from "@/components/landing/section-head";
import { lpSection, lpWrap } from "@/components/landing/styles";
import { cn } from "@/lib/utils";

/** Balão de fala da Nix: o mesmo do app (fundo escuro, texto bege) */
const nixBubble = "w-full rounded-[16px_16px_16px_4px] border border-[#C47B47]/40 bg-[#120f0e] px-4 py-3 text-left text-[15px] leading-snug text-[#F5D9B4]";

/** A Nix (fundo escuro): como ela trabalha (4 passos), a Nix de cada plano e “Nada muda sem você” */
export function NixSection() {
  const n = LANDING_NIX;
  const [safeTitle, safeText] = NIX_PROMO.segurancaDestaque;
  return (
    <section id="nix" className={`${lpSection} scroll-mt-[72px] art-bg-dark text-background`} data-testid="secao-nix">
      <div className={lpWrap}>
        <SectionHead title={n.title} text={n.lead} dark />

        <ol className="mb-14 grid grid-cols-2 gap-x-4 gap-y-9 lg:grid-cols-4 lg:gap-x-6">
          {n.steps.map((s) => (
            <li key={s.id} className="lp-reveal flex flex-col items-center text-center" data-testid={`nix-passo-${s.id}`}>
              <Image src={`/nix/poses/${s.pose}.webp`} alt="" width={360} height={440} className="h-[136px] w-auto md:h-[170px]" />
              <h3 className="mb-2.5 mt-3 text-xl font-bold text-[#F2C078]">{s.label}</h3>
              {s.id === "confirmando" ? (
                <div className="w-full rounded-2xl bg-[#FAF7F2] p-4 text-left text-foreground">
                  <p className="text-[15px] font-bold">{n.card.title}</p>
                  {n.card.lines.map((l) => (
                    <p key={l} className="text-[15px]">{l}</p>
                  ))}
                  <span className="mt-3 flex h-10 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground" aria-hidden>
                    {n.card.button}
                  </span>
                </div>
              ) : "you" in s && s.you ? (
                <p className="flex w-full items-start gap-2 rounded-[16px_16px_4px_16px] bg-primary px-4 py-3 text-left text-[15px] leading-snug text-primary-foreground">
                  <Mic className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  {s.text}
                </p>
              ) : (
                <p className={nixBubble}>{s.text}</p>
              )}
            </li>
          ))}
        </ol>

        <ul className="mx-auto grid max-w-[560px] gap-5 lg:max-w-none lg:grid-cols-3">
          {n.plans.map((l) => {
            const destaque = l.id === "assistente";
            return (
              <li
                key={l.id}
                className={cn("lp-reveal rounded-[22px] border p-6", destaque ? "border-[#F2C078] bg-[#FAF7F2] text-foreground" : "border-stone-600")}
                data-testid={`nix-nivel-${l.id}`}
              >
                <div className="flex items-center gap-4">
                  <Image src={`/nix/poses/${l.pose}.webp`} alt="" width={360} height={440} className="h-[104px] w-auto shrink-0" />
                  <div>
                    <p className={cn("text-sm font-bold", destaque ? "text-primary" : "text-[#F2C078]")}>{l.plano}</p>
                    <h3 className="text-[22px] font-bold">{l.nome}</h3>
                  </div>
                </div>
                <p className={cn("mt-3", destaque ? "text-muted-foreground" : "text-stone-300")}>{l.texto}</p>
              </li>
            );
          })}
        </ul>

        <p className="mx-auto mt-9 max-w-[720px] text-center text-[#F5D9B4]" data-testid="nix-seguranca">
          <b>{safeTitle}.</b> {safeText}
        </p>
        <p className="mx-auto mt-4 max-w-[720px] text-center text-sm text-stone-300" data-testid="nix-teste">{NIX_PROMO.teste}</p>
      </div>
    </section>
  );
}
