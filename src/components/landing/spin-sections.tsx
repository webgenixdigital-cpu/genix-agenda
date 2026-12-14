import Image from "next/image";
import { HelpCircle } from "lucide-react";
import {
  LANDING_IMPLICATION,
  LANDING_NEED,
  LANDING_PROBLEM,
  LANDING_SOLUTION,
  LANDING_SPIN_TAG,
} from "@/content/landing";
import { LossCalculator } from "./loss-calculator";
import { SpinQuestion } from "./spin-question";
import { lpCard, lpHeadTitle, lpKicker, lpSection, lpSeloGreen, lpWrap } from "./styles";

/** P — Problema: pergunta + 4 cards de dor */
export function ProblemSection() {
  const p = LANDING_PROBLEM;
  return (
    <section className={`${lpSection} art-bg`}>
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
    <section className={`${lpSection} art-bg-dark text-[#f3ece4]`}>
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
    <section className={`${lpSection} art-bg`}>
      <div className={lpWrap}>
        <SpinQuestion letter={p.letter} tag={LANDING_SPIN_TAG} title={p.title} />
        <div className="lp-reveal mx-auto grid max-w-[920px] overflow-hidden rounded-[28px] border text-left sm:grid-cols-2">
          <div className={`${col} art-bg-alt`}>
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
      </div>
    </section>
  );
}

/** Como resolve: 9 cards (dor em marrom + recurso + texto + etiqueta do plano) */
/** Pergunta-chave do recurso: selo verde no topo do card, levemente inclinado (alterna o lado) */
function KeyQuestion({ q, label, tilt }: { q: string; label: string; tilt: number }) {
  return (
    <p
      className={`${lpSeloGreen} -mt-[38px] mb-4 max-w-full md:-mt-[46px] ${tilt % 2 ? "rotate-1" : "-rotate-1"}`}
      data-testid="selo-pergunta-chave"
    >
      <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="sr-only">{label}: </span>
      <span>{q}</span>
    </p>
  );
}

export function SolutionSection() {
  const s = LANDING_SOLUTION;
  return (
    <section id="recursos" className={`${lpSection} scroll-mt-[72px] art-bg-alt`}>
      <div className={lpWrap}>
        <div className="lp-reveal mx-auto mb-12 max-w-[680px] text-center">
          <span className={lpKicker}>{s.kicker}</span>
          <h2 className={lpHeadTitle}>{s.title}</h2>
        </div>
        <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {/* Nix: um card como os outros, com a personagem */}
          <div className={`lp-reveal ${lpCard} relative flex flex-col items-start pr-24 md:pr-28`} data-testid="recurso-nix">
            <KeyQuestion q={s.nix.q} label={s.questionLabel} tilt={0} />
            <p className="mb-2 text-[13px] font-bold text-primary">{s.nix.from}</p>
            <h3 className="mb-2 text-[21px] font-bold">{s.nix.title}</h3>
            <p className="mb-4 text-muted-foreground">{s.nix.text}</p>
            <div className="mt-auto flex flex-wrap items-center gap-x-3">
              <span className="inline-block rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-primary">{s.nix.plan}</span>
              <a href="#nix" className="inline-flex min-h-11 items-center text-sm font-bold text-primary underline-offset-4 hover:underline" data-testid="link-recurso-nix">
                {s.nix.link} →
              </a>
            </div>
            <Image src="/nix/poses/agenda.webp" alt="" width={360} height={403} className="absolute right-2 top-4 h-24 w-auto md:h-28" />
          </div>
          {s.items.map((f, i) => (
            <div key={f.title} className={`lp-reveal ${lpCard} relative flex flex-col items-start`}>
              <KeyQuestion q={f.q} label={s.questionLabel} tilt={i + 1} />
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
