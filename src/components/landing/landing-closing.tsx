import Image from "next/image";
import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { LANDING_CLOSING, LANDING_FAQ, LANDING_FAQ_LAUNCH, LANDING_FOOTER, LANDING_NAV } from "@/content/landing";
import { LEGAL } from "@/lib/legal";
import { offerEndLabel, type LaunchOffer } from "@/lib/plans-public";
import { MicroList } from "./hero";
import { lpBtnGold, lpHeadTitle, lpKicker, lpSection, lpWrap } from "./styles";

/**
 * Perguntas frequentes (acordeão nativo, alinhado à esquerda).
 * A do preço de lançamento só entra com o cupom no prazo (launch_offer() já devolve null depois dele).
 */
export function LandingFaq({ offer = null }: { offer?: LaunchOffer | null }) {
  const f = LANDING_FAQ;
  const items = [...f.items];
  if (offer) items.splice(f.launchIndex, 0, LANDING_FAQ_LAUNCH(offerEndLabel(offer), offer.duration_months));
  return (
    <section id="duvidas" className={`${lpSection} scroll-mt-[72px] art-bg`}>
      <div className={lpWrap}>
        <div className="lp-reveal mx-auto mb-12 max-w-[680px] text-center">
          <span className={lpKicker}>{f.kicker}</span>
          <h2 className={lpHeadTitle}>{f.title}</h2>
        </div>
        <div className="mx-auto max-w-[760px]">
          {items.map((item, i) => (
            <details key={item.q} className="group border-b py-4">
              <summary
                className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 text-lg font-bold [&::-webkit-details-marker]:hidden"
                data-testid={`faq-pergunta-${i + 1}`}
              >
                {item.q}
                <span className="shrink-0 text-2xl leading-none text-primary transition-transform group-open:rotate-45" aria-hidden>
                  +
                </span>
              </summary>
              <p className="mt-2 text-muted-foreground">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Fechamento (fundo escuro): pergunta final + chamada, com a tela Início e a Nix */
export function ClosingCta() {
  const c = LANDING_CLOSING;
  return (
    <section className="overflow-hidden pt-16 art-bg-dark text-[#f3ece4] md:pt-24" data-testid="secao-fechamento">
      <div className={`${lpWrap} grid grid-cols-1 items-center gap-10 text-center min-[761px]:grid-cols-[1.1fr_0.9fr] min-[761px]:text-left`}>
        <div>
          <h2 className="text-[length:clamp(32px,4.6vw,54px)] font-bold leading-[1.12] text-white">{c.title}</h2>
          <p className="mb-7 mt-5 text-[19px] text-[#F5D9B4]">{c.nix}</p>
          <Link href={LANDING_NAV.signup.href} className={lpBtnGold} data-testid="btn-final-teste">
            {c.cta}
          </Link>
          <MicroList items={c.micro} className="text-stone-300 min-[761px]:justify-start" checkClassName="text-[#F2C078]" />
        </div>
        <Image src="/landing/fecho.webp" alt={c.alt} width={1120} height={1520} sizes="(min-width: 761px) 460px, 380px" className="mx-auto h-auto w-full max-w-[380px] min-[761px]:max-w-none" />
      </div>
    </section>
  );
}

/** Rodapé: logo + © + links discretos (Termos, Privacidade, Contato) */
export function LandingFooter() {
  const f = LANDING_FOOTER;
  const link = "inline-flex min-h-11 items-center hover:text-foreground";
  return (
    <footer className="art-bg border-t py-12 text-center">
      <div className={`${lpWrap} flex flex-col items-center gap-4`}>
        <BrandLogo className="h-[30px]" />
        <p className="text-sm text-muted-foreground">{f.copyright(new Date().getFullYear())}</p>
        <nav className="flex flex-wrap justify-center gap-x-5 text-xs text-muted-foreground" aria-label={f.ariaLabel}>
          {f.links.map((l) => (
            <Link key={l.href} href={l.href} className={link} data-testid={l.testid}>
              {l.label}
            </Link>
          ))}
          <a href={`mailto:${LEGAL.emailContato}`} className={link} data-testid="link-rodape-contato">
            {f.contact}
          </a>
        </nav>
      </div>
    </footer>
  );
}
