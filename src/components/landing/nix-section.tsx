import Image from "next/image";
import Link from "next/link";
import { LANDING_NIX } from "@/content/landing";
import { NIX_PROMO } from "@/content/nix";
import { NixDay } from "@/components/landing/nix-day";
import { SectionHead } from "@/components/landing/section-head";
import { lpBtnGold, lpSection, lpWrap } from "@/components/landing/styles";
import { cn } from "@/lib/utils";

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
        <ul className="mx-auto grid max-w-[560px] gap-5 lg:max-w-none lg:grid-cols-3">
          {n.plans.map((l) => {
            const destaque = l.id === "assistente";
            return (
              <li
                key={l.id}
                className={cn("lp-reveal rounded-[22px] border p-6", destaque ? "border-[#F2C078] bg-[#FAF7F2] text-foreground" : "border-stone-600")}
                data-testid={`nix-nivel-${l.id}`}
              >
                <div className="flex items-center gap-4">
                  <Image src={`/nix/poses/${l.pose}.webp`} alt="" width={360} height={440} className="h-[104px] w-auto shrink-0" />
                  <div>
                    <p className={cn("text-sm font-bold", destaque ? "text-primary" : "text-[#F2C078]")}>{l.plano}</p>
                    <h4 className="text-[22px] font-bold">{l.nome}</h4>
                  </div>
                </div>
                <p className={cn("mt-3", destaque ? "text-muted-foreground" : "text-stone-300")}>{l.texto}</p>
              </li>
            );
          })}
        </ul>

        <p className="mx-auto mt-9 max-w-[720px] text-center text-sm text-stone-300" data-testid="nix-teste">{NIX_PROMO.teste}</p>
      </div>
    </section>
  );
}
