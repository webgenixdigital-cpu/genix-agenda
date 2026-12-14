import Image from "next/image";
import {
  LANDING_IMPLICATION,
  LANDING_NEED,
  LANDING_PROBLEM,
  LANDING_SOLUTION,
  LANDING_SPIN_TAG,
} from "@/content/landing";
import { LossCalculator } from "./loss-calculator";
import { SpinQuestion } from "./spin-question";
import { lpCard, lpHeadTitle, lpKicker, lpSection, lpWrap } from "./styles";

/** P — Problema: pergunta + 4 cards de dor */
export function ProblemSection() {
  const p = LANDING_PROBLEM;
  return (
    <section className={lpSection}>
      <div className={lpWrap}>
        <SpinQuestion letter={p.letter} tag={LANDING_SPIN_TAG} title={p.title} text={p.text} />
        <div className="grid gap-6 sm:grid-cols-2">
          {p.pains.map((d) => (
            <div key={d.title} className={`lp-reveal ${lpCard}`}>
              <h3 className="mb-2 text-[21px] font-bold">{d.title}</h3>
              <p className="text-muted-foreground">{d.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** I — Implicação (fundo escuro): pergunta + calculadora de faltas */
export function ImplicationSection() {
  const p = LANDING_IMPLICATION;
  return (
    <section className={`${lpSection} bg-foreground text-[#f3ece4]`}>
      <div className={lpWrap}>
        <SpinQuestion letter={p.letter} tag={LANDING_SPIN_TAG} title={p.title} text={p.text} dark />
        <LossCalculator />
      </div>
    </section>
  );
}

/** N — Necessidade: pergunta + Hoje × Com a Genix Agenda */
export function NeedSection() {
  const p = LANDING_NEED;
  const col = "p-8 md:p-12";
  return (
    <section className={lpSection}>
      <div className={lpWrap}>
        <SpinQuestion letter={p.letter} tag={LANDING_SPIN_TAG} title={p.title} />
        <div className="lp-reveal mx-auto grid max-w-[920px] overflow-hidden rounded-[28px] border text-left sm:grid-cols-2">
          <div className={`${col} bg-secondary`}>
            <h3 className="mb-6 text-2xl font-bold">{p.before.title}</h3>
            <ul className="grid gap-4">
              {p.before.items.map((i) => (
                <li key={i} className="flex gap-3">
                  <span className="font-bold text-[#b4553b]" aria-hidden>✕</span>
                  {i}
                </li>
              ))}
            </ul>
          </div>
          <div className={`${col} bg-white`}>
            <h3 className="mb-6 text-2xl font-bold">{p.after.title}</h3>
            <ul className="grid gap-4">
              {p.after.items.map((i) => (
                <li key={i} className="flex gap-3">
                  <span className="font-bold text-[#2f7a4b]" aria-hidden>✓</span>
                  {i}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="lp-reveal mt-10 text-center text-lg">
          {p.bridge[0]}{" "}
          <a href="#nix-em-acao" className="inline-flex min-h-11 items-center font-bold text-primary underline-offset-4 hover:underline" data-testid="link-necessidade-nix">
            {p.bridge[1]} →
          </a>
        </p>
      </div>
    </section>
  );
}

/** Como resolve: 9 cards (dor em marrom + recurso + texto + etiqueta do plano) */
export function SolutionSection() {
  const s = LANDING_SOLUTION;
  return (
    <section id="recursos" className={`${lpSection} scroll-mt-[72px] bg-secondary`}>
      <div className={lpWrap}>
        <div className="lp-reveal mx-auto mb-12 max-w-[680px] text-center">
          <span className={lpKicker}>{s.kicker}</span>
          <h2 className={lpHeadTitle}>{s.title}</h2>
        </div>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {/* Nix em destaque: 2 colunas, fundo escuro, com a personagem */}
          <div
            className="lp-reveal relative flex flex-col items-start overflow-hidden rounded-[20px] bg-foreground p-6 pr-32 text-left text-background sm:col-span-2 md:p-8 md:pr-48"
            data-testid="recurso-nix"
          >
            <p className="mb-2 text-[13px] font-bold text-[#F2C078]">{s.nix.from}</p>
            <h3 className="mb-2 text-[24px] font-bold text-[#FAF7F2]">{s.nix.title}</h3>
            <p className="mb-4 text-stone-300">{s.nix.text}</p>
            <div className="mt-auto flex flex-wrap items-center gap-3">
              <span className="inline-block rounded-full bg-stone-800 px-2.5 py-1 text-xs font-bold text-[#F2C078]">{s.nix.plan}</span>
              <a href="#nix" className="inline-flex min-h-11 items-center text-sm font-bold text-[#F2C078] underline-offset-4 hover:underline" data-testid="link-recurso-nix">
                {s.nix.link} →
              </a>
            </div>
            <Image
              src="/nix/poses/agenda.webp"
              alt=""
              width={360}
              height={401}
              className="absolute -right-2 bottom-2 h-36 w-auto drop-shadow-[0_8px_16px_rgba(0,0,0,0.5)] md:right-2 md:h-48"
            />
          </div>
          {s.items.map((f) => (
            <div key={f.title} className={`lp-reveal ${lpCard} flex flex-col items-start`}>
              <p className="mb-2 text-[13px] font-bold text-primary">{f.from}</p>
              <h3 className="mb-2 text-[21px] font-bold">{f.title}</h3>
              <p className="mb-4 text-muted-foreground">{f.text}</p>
              <span className="mt-auto inline-block rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-primary">{f.plan}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
