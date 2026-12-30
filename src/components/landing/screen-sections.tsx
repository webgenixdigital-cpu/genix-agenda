import Image from "next/image";
import { Check } from "lucide-react";
import { LANDING_AGENDA, LANDING_MONEY, LANDING_MORE, LANDING_PRICE, type LandingScreen } from "@/content/landing";
import { cn } from "@/lib/utils";
import { SectionHead } from "./section-head";
import { lpPlanTag, lpSection, lpSeloGreen, lpWrap } from "./styles";

// Telas do painel na landing (22/12): cada mockup fica ao lado da função que mostra.
// Imagens em public/landing (fundo transparente, dados fictícios); fonte dos mockups nos arquivos do projeto.

/** Agenda em destaque: 3 telas lado a lado; no celular, deslizam dentro da própria faixa (a página não rola de lado) */
export function AgendaSection() {
  const a = LANDING_AGENDA;
  return (
    <section
      id="agenda"
      className={cn(lpSection, "scroll-mt-[72px] bg-gradient-to-br from-[#f6d3a0] via-[#fbe6c8] to-[#d5e8d6]")}
      data-testid="secao-agenda"
    >
      <div className={lpWrap}>
        <SectionHead title={a.title} text={a.lead} />
        <div
          role="region"
          aria-label={a.screensLabel}
          tabIndex={0}
          className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-[761px]:mx-0 min-[761px]:grid min-[761px]:grid-cols-3 min-[761px]:gap-6 min-[761px]:overflow-visible min-[761px]:px-0 lg:gap-10"
          data-testid="telas-agenda"
        >
          {a.screens.map((s) => (
            <div key={s.image} className="w-[78%] max-w-[340px] shrink-0 snap-center min-[761px]:w-auto min-[761px]:max-w-none">
              <Image
                src={s.image}
                alt={s.alt}
                width={920}
                height={1820}
                sizes="(min-width: 1120px) 330px, (min-width: 761px) 31vw, 340px"
                className="h-auto w-full"
              />
              <h3 className="mt-3 text-[23px] font-bold leading-tight">{s.title}</h3>
              <p className="mt-2 text-[#57534e]">{s.text}</p>
            </div>
          ))}
        </div>
        <p className="mt-6 text-center">
          <span className={cn(lpPlanTag, "bg-white/75")}>{a.plan}</span>
        </p>
      </div>
    </section>
  );
}

/** Uma tela por seção: mockup de um lado, texto do outro. `flip` = mockup à direita; `alt` = fundo alternado */
export function ScreenSection({ screen: s, flip, alt }: { screen: LandingScreen; flip?: boolean; alt?: boolean }) {
  return (
    <section id={s.id} className={cn(lpSection, "scroll-mt-[72px]", alt ? "art-bg-alt" : "art-bg")} data-testid={`secao-${s.id}`}>
      <div className={cn(lpWrap, "grid items-center gap-8 min-[761px]:gap-14", flip ? "min-[761px]:grid-cols-[0.92fr_1.08fr]" : "min-[761px]:grid-cols-[1.08fr_0.92fr]")}>
        <Image
          src={s.image}
          alt={s.alt}
          width={1440}
          height={1800}
          sizes="(min-width: 1120px) 560px, (min-width: 761px) 50vw, 440px"
          className={cn("mx-auto h-auto w-full max-w-[440px] min-[761px]:max-w-none", flip && "min-[761px]:order-2")}
        />
        <div className="lp-reveal">
          <p className={cn(lpSeloGreen, "mb-4 -rotate-1 text-sm")}>{s.q}</p>
          <h2 className="text-[length:clamp(28px,3.6vw,42px)] font-bold leading-[1.15]">{s.title}</h2>
          <p className="mb-6 mt-4 text-lg leading-relaxed text-muted-foreground">{s.text}</p>
          <ul className="mb-6 grid gap-3.5">
            {s.items.map(([strong, text]) => (
              <li key={strong} className="flex gap-3">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary text-white" aria-hidden>
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
                <span>
                  <b>{strong}</b> {text}
                </span>
              </li>
            ))}
          </ul>
          <span className={lpPlanTag}>{s.plan}</span>
        </div>
      </div>
    </section>
  );
}

/** Em aberto (ficha do cliente) e Financeiro, lado a lado */
export function MoneySection() {
  const m = LANDING_MONEY;
  const panels = [
    { ...m.open, tone: "bg-gradient-to-b from-[#e4f0e4] to-[#c9e2cf]" },
    { ...m.finance, tone: "bg-gradient-to-br from-[#e2a868] to-[#f6d3a0]" },
  ];
  return (
    <section id="dinheiro" className={`${lpSection} scroll-mt-[72px] art-bg`} data-testid="secao-dinheiro">
      <div className={lpWrap}>
        <SectionHead title={m.title} />
        <div className="grid grid-cols-1 gap-6 min-[761px]:grid-cols-2">
          {panels.map((p) => (
            <div key={p.title} className={cn("flex flex-col items-start overflow-hidden rounded-[30px] px-6 pt-7 lg:px-11 lg:pt-11", p.tone)}>
              <p className={cn(lpSeloGreen, "mb-4 -rotate-1 bg-white text-sm")}>{p.q}</p>
              <h3 className="text-[length:clamp(25px,2.7vw,33px)] font-bold leading-[1.15]">{p.title}</h3>
              <p className="mb-4 mt-3">{p.text}</p>
              <span className={cn(lpPlanTag, "bg-white/75")}>{p.plan}</span>
              {/* o painel corta a base do celular */}
              <div className="mt-auto h-[clamp(440px,46vw,600px)] w-full pt-6">
                <Image src={p.image} alt={p.alt} width={1200} height={1800} sizes="(min-width: 480px) 480px, 90vw" className="mx-auto h-auto w-full max-w-[480px]" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Preço certo (fundo escuro): duas telas + 3 passos */
export function PriceSection() {
  const p = LANDING_PRICE;
  return (
    <section id="preco-certo" className={`${lpSection} scroll-mt-[72px] overflow-hidden art-bg-dark text-[#f3ece4]`} data-testid="secao-preco-certo">
      <div className={lpWrap}>
        <SectionHead title={p.title} text={p.lead} dark />
        <Image src="/landing/preco.webp" alt={p.alt} width={2260} height={1800} sizes="(min-width: 960px) 960px, 100vw" className="mx-auto mb-9 h-auto w-full max-w-[960px]" />
        <div className="grid grid-cols-1 gap-7 min-[761px]:grid-cols-3">
          {p.steps.map((s) => (
            <div key={s.title} className="lp-reveal">
              <h3 className="mb-2 text-[22px] font-bold text-[#F2C078]">{s.title}</h3>
              <p className="mb-3 text-stone-300">{s.text}</p>
              <span className={cn(lpPlanTag, "bg-[#F2C078]/15 text-[#F2C078]")}>{s.plan}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Outros recursos, em lista curta */
export function MoreSection() {
  const m = LANDING_MORE;
  return (
    <section className={`${lpSection} art-bg`} data-testid="secao-mais-recursos">
      <div className={lpWrap}>
        <SectionHead title={m.title} />
        <ul className="grid grid-cols-1 gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
          {m.items.map((i) => (
            <li key={i.title} className="border-t border-[#d9b98f] pb-6 pt-5">
              <h3 className="text-[21px] font-bold">{i.title}</h3>
              <p className="mb-2.5 mt-1.5 text-muted-foreground">{i.text}</p>
              <span className={lpPlanTag}>{i.plan}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
