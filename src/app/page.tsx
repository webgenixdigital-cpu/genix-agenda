import type { Metadata } from "next";
import { LANDING_PLANS, LANDING_SCREENS, LANDING_SEO } from "@/content/landing";
import { getLaunchOffer, getPublicPlans } from "@/lib/plans-server";
import { ClosingCta, LandingFaq, LandingFooter } from "@/components/landing/landing-closing";
import { LandingHeader } from "@/components/landing/landing-header";
import { LandingPricing } from "@/components/landing/landing-pricing";
import { ReferralSection } from "@/components/landing/referral-section";
import { Hero } from "@/components/landing/hero";
import { NicheStrip } from "@/components/landing/niche-strip";
import { NixSection } from "@/components/landing/nix-section";
import { RevealObserver } from "@/components/landing/reveal-observer";
import { AgendaSection, MoneySection, MoreSection, PriceSection, ScreenSection } from "@/components/landing/screen-sections";
import { PainsSection, SystemTour } from "@/components/landing/system-tour";
import { lpHeadTitle, lpKicker, lpSection, lpWrap } from "@/components/landing/styles";
import { Testimonials } from "@/components/landing/testimonials";

// Landing page do produto com as telas do painel (22/12/2026) e a Nix logo depois do hero (campanha, 26/12).
// Copy em src/content/landing.ts; preços da tabela plans (migrations 28a/28b/52) e lançamento de launch_offer() (53).

export const metadata: Metadata = {
  title: LANDING_SEO.title,
  description: LANDING_SEO.description,
  alternates: { canonical: "/" },
};

// Cache de 1 hora: só lê dados públicos (plans) com o cliente sem cookies.
export const revalidate = 3600;

export default async function Home() {
  const [plans, offer] = await Promise.all([getPublicPlans(), getLaunchOffer()]);

  return (
    <>
      <LandingHeader />
      <main className="overflow-x-clip">
        <Hero />
        <NicheStrip />
        <NixSection />
        <SystemTour />
        <PainsSection />
        <AgendaSection />
        <ScreenSection screen={LANDING_SCREENS.inicio} />
        <ScreenSection screen={LANDING_SCREENS.lembretes} flip alt />
        <MoneySection />
        <PriceSection />
        <ScreenSection screen={LANDING_SCREENS.vitrine} alt />
        <MoreSection />
        <Testimonials />

        <section id="planos" className={`${lpSection} scroll-mt-[72px] art-bg`}>
          <div className={lpWrap}>
            <div className="lp-reveal mx-auto mb-12 max-w-[680px] text-center">
              <span className={lpKicker}>{LANDING_PLANS.kicker}</span>
              <h2 className={lpHeadTitle}>{LANDING_PLANS.title}</h2>
            </div>
            <LandingPricing plans={plans} offer={offer} />
          </div>
        </section>

        <ReferralSection />
        <LandingFaq offer={offer} />
        <ClosingCta />
      </main>
      <LandingFooter />
      <RevealObserver />
    </>
  );
}
