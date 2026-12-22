import { getImageProps } from "next/image";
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

/**
 * Ilustração do hero: a Nix com a agenda aberta à frente e a equipe em volta (cabelo, barbearia, estética e unhas).
 * A imagem é mais larga que a área útil: as laterais passam da borda em telas estreitas (a seção corta) e aparecem nas largas.
 * O computador e o celular usam recortes diferentes; o navegador baixa só o da largura atual.
 */
function HeroArt() {
  const alt = LANDING_HERO.art.alt;
  const {
    props: { srcSet: desktop },
  } = getImageProps({ src: "/brand/hero-equipe.webp", alt, width: 1960, height: 1440, sizes: "(min-width: 1900px) 1166px, 62vw", quality: 85 });
  const {
    props: { srcSet: mobile, ...img },
  } = getImageProps({ src: "/brand/hero-equipe-celular.webp", alt, width: 1890, height: 1440, sizes: "(min-width: 560px) 706px, 126vw", quality: 85, priority: true });
  return (
    <picture>
      <source media="(min-width: 900px)" srcSet={desktop} sizes="(min-width: 1900px) 1166px, 62vw" />
      {/* eslint-disable-next-line jsx-a11y/alt-text -- o alt vem do getImageProps */}
      <img {...img} srcSet={mobile} className="-ml-[7.3%] h-auto w-[126%] max-w-none min-[900px]:ml-0 min-[900px]:w-full" data-testid="img-hero-equipe" />
    </picture>
  );
}

/**
 * Hero (fundo escuro): título e cadastro à esquerda, ilustração à direita até a borda da tela.
 * Até 899 px, uma coluna: texto em cima, ilustração embaixo.
 */
export function Hero() {
  const h = LANDING_HERO;
  return (
    <section className="relative overflow-hidden bg-[#1c1917] pt-12 text-[#f3ece4] min-[900px]:flex min-[900px]:min-h-[max(660px,min(92vh,900px))] min-[900px]:items-center min-[900px]:py-16">
      <div
        className="absolute inset-0 bg-[radial-gradient(circle_at_50%_70%,#6b3d1b_0,#3a2415_38%,#1c1917_72%)] min-[900px]:bg-[radial-gradient(circle_at_72%_45%,#6b3d1b_0,#3a2415_38%,#1c1917_72%)]"
        aria-hidden
      />

      <div className={`${lpWrap} relative z-10`}>
        <div className="text-center min-[900px]:w-[46%] min-[900px]:text-left">
          <a
            href="#nix"
            className={`${lpKicker} !mb-5 inline-flex min-h-11 items-center gap-2 rounded-full border border-[#F2C078]/40 bg-[#F2C078]/10 px-4 text-sm !normal-case !tracking-normal !text-[#F2C078] hover:bg-[#F2C078]/20`}
            data-testid="link-hero-nix"
          >
            <span className="size-2 shrink-0 rounded-full bg-[#F2C078]" aria-hidden />
            {h.kicker}
          </a>
          <h1 className="font-bold text-[length:clamp(36px,4.4vw,60px)] leading-[1.12] tracking-[-0.01em] text-white">
            {h.title[0]}
            <em className="text-[#F2C078]">{h.title[1]}</em>
            {h.title[2]}
          </h1>
          <p className="mx-auto mb-7 mt-5 max-w-[24em] text-[19px] leading-relaxed text-[#e2d6c9] min-[900px]:mx-0">{h.lead}</p>
          <HeroSignupForm />
          <MicroList items={h.micro} className="text-[#cbbfb3] min-[900px]:justify-start" checkClassName="text-[#F2C078]" />
          <p className="mx-auto mt-4 max-w-[34em] text-sm font-medium text-[#F5D9B4] min-[900px]:mx-0" data-testid="hero-nix-teste">{h.nixTrial}</p>
        </div>
      </div>

      <div className="relative mx-auto mt-8 w-full max-w-[560px] min-[900px]:absolute min-[900px]:bottom-0 min-[900px]:left-[calc(50%-4.8vw)] min-[900px]:mt-0 min-[900px]:w-[62vw] min-[900px]:max-w-[1166px]">
        <HeroArt />
      </div>
    </section>
  );
}
