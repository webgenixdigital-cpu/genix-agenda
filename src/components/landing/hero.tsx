import Image from "next/image";
import { LANDING_HERO, LANDING_PHONE } from "@/content/landing";
import { HeroSignupForm } from "./hero-signup-form";
import { PhoneMock } from "./phone-mock";
import { lpKicker, lpWrap } from "./styles";

/** Foto de capa opcional (public/brand/capa-hero.webp|jpg), conferida no build pelo next.config.mjs */
const HERO_IMAGE = process.env.LANDING_HERO_IMAGE || "";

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
 * Hero (Situação), fundo escuro.
 * Com a foto de capa: só o texto (metade esquerda no desktop), a foto aparece à direita sem véu;
 * no celular/tablet o texto fica por cima com um véu escuro mais forte (contraste AA).
 * Sem a foto: texto à esquerda e celular ilustrado à direita; até 899 px, uma coluna centralizada.
 */
export function Hero() {
  const h = LANDING_HERO;
  const photo = !!HERO_IMAGE;
  return (
    <section className="relative flex items-center overflow-hidden bg-foreground py-24 text-[#f3ece4] md:min-h-[min(92vh,860px)] md:py-32">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_75%_30%,#5a3519,#1c1917_70%)]" aria-hidden>
        {photo ? (
          <>
            <Image
              src={HERO_IMAGE}
              alt=""
              fill
              priority
              sizes="100vw"
              className="object-cover object-[78%_center] min-[900px]:object-[70%_center]"
            />
            {/* celular/tablet: véu forte por igual; desktop: escuro só até ~55% da largura */}
            <div className="absolute inset-0 bg-[rgba(28,25,23,0.8)] min-[900px]:hidden" />
            <div className="absolute inset-0 hidden bg-[linear-gradient(90deg,rgba(28,25,23,0.94)_0%,rgba(28,25,23,0.9)_40%,rgba(28,25,23,0.72)_48%,rgba(28,25,23,0)_55%)] min-[900px]:block" />
          </>
        ) : (
          <div className="absolute inset-0 bg-[linear-gradient(100deg,rgba(28,25,23,0.94)_0%,rgba(28,25,23,0.82)_45%,rgba(28,25,23,0.45)_100%)]" />
        )}
      </div>

      <div
        className={`${lpWrap} relative grid items-center gap-12 text-center min-[900px]:text-left ${
          photo ? "" : "min-[900px]:grid-cols-[1.05fr_0.95fr] min-[900px]:gap-16"
        }`}
      >
        <div className={photo ? "min-[900px]:max-w-[46%]" : undefined}>
          {photo && (
            <Image
              src="/nix/poses/ajuda.webp"
              alt=""
              width={360}
              height={434}
              priority
              className="nix-float mx-auto mb-2 h-24 w-auto drop-shadow-[0_8px_16px_rgba(0,0,0,0.5)] min-[900px]:mx-0 xl:hidden"
            />
          )}
          <a
            href="#nix-em-acao"
            className={`${lpKicker} !mb-5 inline-flex min-h-11 items-center gap-2 rounded-full border border-[#F2C078]/40 bg-[#F2C078]/10 px-4 !normal-case !tracking-normal !text-[#F2C078] text-sm hover:bg-[#F2C078]/20`}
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
        {!photo && <PhoneMock />}
      </div>

      {/* com a foto de capa: a Nix entre o texto e a foto, com o balão de fala do app (só no computador) */}
      {photo && (
        <div className="absolute bottom-[9%] left-[47.5%] hidden flex-col items-start xl:flex" aria-hidden>
          <p className="lp-rise mb-2 ml-6 max-w-[172px] rounded-[16px_16px_16px_4px] border border-[#C47B47]/40 bg-[#1C1917] px-3.5 py-2.5 text-left text-[13px] italic leading-snug text-[#F5D9B4] shadow-lg" style={{ animationDelay: "1.2s" }}>
            {LANDING_PHONE.nixBubble}
          </p>
          <Image src="/nix/poses/ajuda.webp" alt="" width={360} height={434} priority className="nix-float h-40 w-auto drop-shadow-[0_10px_20px_rgba(0,0,0,0.6)] xl:h-48" />
        </div>
      )}
    </section>
  );
}
