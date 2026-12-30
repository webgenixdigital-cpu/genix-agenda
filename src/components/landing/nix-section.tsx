import Image from "next/image";
import Link from "next/link";
import { LANDING_NIX } from "@/content/landing";
import { NIX_PROMO } from "@/content/nix";
import { NixDay } from "@/components/landing/nix-day";
import { SectionHead } from "@/components/landing/section-head";
import { lpBtnGold, lpSection, lpWrap } from "@/components/landing/styles";
import { cn } from "@/lib/utils";

/** Fundo de cada estado da Nix, pelo id em LANDING_NIX.plans (degradês e relevo em globals.css) */
const PLAN_CARD: Record<string, string> = {
  basico: "nix-card-descansando",
  consultora: "nix-card-consultora",
  assistente: "nix-card-assistente",
};

/** A Nix (fundo escuro), logo depois do hero: um dia com ela, “Nada muda sem você” e a Nix de cada plano */
export function NixSection() {
  const n = LANDING_NIX;
  const [safeTitle, safeText] = NIX_PROMO.segurancaDestaque;
  return (
    <section id="nix" className={`${lpSection} scroll-mt-[72px] art-bg-dark text-background`} data-testid="secao-nix">
      <div className={lpWrap}>
        <SectionHead title={n.title} text={n.lead} dark />

        <NixDay />

        <p className="mx-auto mt-9 max-w-[720px] text-center text-[#F5D9B4]" data-testid="nix-seguranca">
          <b>{safeTitle}.</b> {safeText}
        </p>
        <div className="mt-7 text-center">
          <Link href="/cadastro" className={lpBtnGold} data-testid="btn-nix-comecar">
            {n.cta}
          </Link>
        </div>

        <h3 className="mb-6 mt-16 text-center text-[length:clamp(24px,3vw,32px)] font-bold text-[#FAF7F2]">{n.plansTitle}</h3>
        <ul className="mx-auto grid grid-cols-1 max-w-[560px] gap-9 lg:max-w-none lg:grid-cols-3 lg:gap-7">
          {n.plans.map((l) => (
            <li key={l.id} className="lp-reveal" data-testid={`nix-nivel-${l.id}`}>
              <div
                className={cn(
                  "nix-card-3d h-full rounded-[24px] p-6 transition-transform duration-300 motion-safe:hover:-translate-y-1.5",
                  PLAN_CARD[l.id]
                )}
              >
                <div className="flex items-center gap-4">
                  <Image
                    src={`/nix/poses/${l.pose}.webp`}
                    alt=""
                    width={360}
                    height={440}
                    className="h-[124px] w-auto shrink-0 drop-shadow-[0_10px_10px_rgba(28,25,23,0.35)]"
                  />
                  <div>
                    <p className="text-sm font-bold">{l.plano}</p>
                    <h4 className="text-[22px] font-bold leading-tight">{l.nome}</h4>
                  </div>
                </div>
                <p className="mt-4">{l.texto}</p>
              </div>
            </li>
          ))}
        </ul>

        <p className="mx-auto mt-9 max-w-[720px] text-center text-sm text-stone-300" data-testid="nix-teste">{NIX_PROMO.teste}</p>
      </div>
    </section>
  );
}
