import Image from "next/image";
import { LANDING_CALC, LANDING_PAINS, LANDING_TOUR } from "@/content/landing";
import { LossCalculator } from "./loss-calculator";
import { SectionHead } from "./section-head";
import { lpCard, lpSection, lpWrap } from "./styles";

/** Abertura das telas: Lembretes, Início e Financeiro, com a Nix. No celular a imagem passa da borda (a seção corta). */
export function SystemTour() {
  const t = LANDING_TOUR;
  return (
    <section id="sistema" className="scroll-mt-[72px] overflow-hidden pt-16 art-bg md:pt-24" data-testid="secao-sistema">
      <div className={lpWrap}>
        <SectionHead title={t.title} text={t.lead} />
        <Image
          src="/landing/trio.webp"
          alt={t.alt}
          width={2660}
          height={1800}
          sizes="(min-width: 1080px) 1080px, (min-width: 761px) 100vw, 134vw"
          className="-ml-[28%] h-auto w-[134%] max-w-none min-[761px]:mx-auto min-[761px]:w-full min-[761px]:max-w-[1080px]"
        />
      </div>
    </section>
  );
}

/** Dores (cada card leva à tela que resolve) + calculadora de faltas */
export function PainsSection() {
  const p = LANDING_PAINS;
  return (
    <section className={`${lpSection} art-bg-alt`} data-testid="secao-dores">
      <div className={lpWrap}>
        <SectionHead title={p.title} text={p.lead} />
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {p.items.map((d) => (
            <a
              key={d.href}
              href={d.href}
              className={`${lpCard} flex flex-col gap-2 !p-6 transition-transform duration-200 hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
              data-testid={`link-dor-${d.href.slice(1)}`}
            >
              <h3 className="text-[21px] font-bold">{d.title}</h3>
              <p className="text-muted-foreground">{d.text}</p>
              <span className="mt-auto pt-1 text-[15px] font-bold text-primary">{d.link} →</span>
            </a>
          ))}
        </div>
        <LossCalculator title={LANDING_CALC.title} />
      </div>
    </section>
  );
}
