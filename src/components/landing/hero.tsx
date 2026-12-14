import Image from "next/image";
import { LANDING_HERO } from "@/content/landing";
import { HeroSignupForm } from "./hero-signup-form";
import { lpKicker, lpWrap } from "./styles";

/** Lista com ✓ das microgarantias (hero e fechamento) */
export function MicroList({ items, className = "", checkClassName = "text-primary" }: { items: string[]; className?: string; checkClassName?: string }) {
  return (
    <ul className={`mt-4 flex flex-wrap justify-center gap-x-6 gap-y-1 text-sm ${className}`}>
      {items.map((m) => (
        <li key={m}>
          <span className={`font-bold ${checkClassName}`} aria-hidden>✓ </span>
          {m}
        </li>
      ))}
    </ul>
  );
}

/** Balão de fala da Nix: o mesmo do app (fundo escuro, texto bege em itálico) */
const nixBubble =
  "rounded-[16px_16px_16px_4px] border border-[#C47B47]/40 bg-[#1C1917] px-3.5 py-2.5 text-left text-[13px] italic leading-snug text-[#F5D9B4] shadow-lg";

/**
 * Ilustração do hero: a Nix grande, flutuando, com uma consulta (Consultora) e um cartão de ação (Assistente).
 * No celular ela fica menor, acima do título, com um balão só.
 */
function HeroNix() {
  const n = LANDING_HERO.nix;
  return (
    <div className="relative mx-auto flex w-full max-w-[460px] justify-center" aria-hidden>
      {/* brilho dourado atrás da personagem */}
      <div className="absolute inset-[8%] bg-[radial-gradient(circle_at_50%_45%,rgba(242,192,120,0.4),transparent_65%)] blur-[30px]" />
      <Image
        src="/nix/poses/ajuda.webp"
        alt=""
        width={360}
        height={436}
        priority
        className="nix-float relative h-48 w-auto drop-shadow-[0_14px_28px_rgba(0,0,0,0.55)] min-[900px]:h-[400px] xl:h-[440px]"
      />

      {/* consulta: pergunta + resposta (no celular, só a resposta) */}
      <div className="absolute -left-[14%] top-[10%] hidden flex-col items-start gap-2 min-[900px]:flex xl:-left-[16%]">
        <p className="lp-rise max-w-[170px] rounded-[16px_16px_4px_16px] bg-primary px-3.5 py-2.5 text-[13px] text-primary-foreground shadow-lg" style={{ animationDelay: "0.6s" }}>
          {n.pergunta}
        </p>
        <p className={`lp-rise max-w-[170px] ${nixBubble}`} style={{ animationDelay: "1.2s" }}>
          {n.resposta}
        </p>
      </div>
      <p className={`lp-rise absolute -right-1 top-2 max-w-[150px] min-[900px]:hidden ${nixBubble}`} style={{ animationDelay: "0.8s" }}>
        {n.resposta}
      </p>

      {/* ação: cartão para confirmar */}
      <div
        className="lp-float absolute bottom-[8%] right-0 hidden w-[210px] rounded-2xl bg-[#FAF7F2] p-3.5 text-left text-foreground shadow-[0_20px_40px_-18px_rgba(0,0,0,0.6)] min-[900px]:block"
        style={{ animationDelay: "1.8s, 2.4s" }}
      >
        <p className="text-[13px] font-semibold">{n.card.linha}</p>
        <span className="mt-2.5 flex h-9 items-center justify-center rounded-full bg-primary text-[13px] font-bold text-primary-foreground">
          {n.card.botao}
        </span>
      </div>
    </div>
  );
}

/**
 * Hero (fundo escuro): o sistema na promessa principal e a Nix, grande, ao lado.
 * Até 899 px, uma coluna centralizada com a Nix menor acima do título.
 */
export function Hero() {
  const h = LANDING_HERO;
  return (
    <section className="relative flex items-center overflow-hidden bg-foreground py-16 text-[#f3ece4] md:min-h-[min(92vh,860px)] md:py-24">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_75%_35%,#5a3519,#1c1917_70%)]" aria-hidden />

      <div className={`${lpWrap} relative grid items-center gap-8 text-center min-[900px]:grid-cols-[1.05fr_0.95fr] min-[900px]:gap-12 min-[900px]:text-left`}>
        <div className="order-last min-[900px]:order-first">
          <a
            href="#nix"
            className={`${lpKicker} !mb-5 inline-flex min-h-11 items-center gap-2 rounded-full border border-[#F2C078]/40 bg-[#F2C078]/10 px-4 text-sm !normal-case !tracking-normal !text-[#F2C078] hover:bg-[#F2C078]/20`}
            data-testid="link-hero-nix"
          >
            <span className="size-2 shrink-0 rounded-full bg-[#F2C078]" aria-hidden />
            {h.kicker}
          </a>
          <h1 className="font-bold text-[length:clamp(36px,5.4vw,60px)] leading-[1.15] tracking-[-0.01em] text-white">
            {h.title[0]}
            <em className="text-[#F2C078]">{h.title[1]}</em>
            {h.title[2]}
          </h1>
          <p className="mx-auto mb-8 mt-6 max-w-[30em] text-[19px] leading-relaxed text-[#d8cdc1] min-[900px]:mx-0">{h.lead}</p>
          <HeroSignupForm />
          <MicroList items={h.micro} className="text-[#cbbfb3] min-[900px]:justify-start" checkClassName="text-[#F2C078]" />
          <p className="mt-4 text-sm font-medium text-[#F5D9B4]" data-testid="hero-nix-teste">{h.nixTrial}</p>
        </div>
        <HeroNix />
      </div>
    </section>
  );
}
