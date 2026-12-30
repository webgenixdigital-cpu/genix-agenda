import Link from "next/link";
import { LANDING_NAV, LANDING_REFERRAL } from "@/content/landing";
import { cn } from "@/lib/utils";
import { lpBtnSolid, lpSection, lpSeloGreen, lpWrap } from "./styles";

/** Indique e ganhe: chamada à esquerda, 3 passos à direita. A regra do crédito é a da 61 (REFERRAL_TEXT). */
export function ReferralSection() {
  const r = LANDING_REFERRAL;
  return (
    <section id="indique" className={`${lpSection} scroll-mt-[72px] art-bg-alt`} data-testid="secao-indique">
      <div className={cn(lpWrap, "grid grid-cols-1 items-center gap-8 min-[761px]:grid-cols-[1fr_1.2fr] min-[761px]:gap-16")}>
        <div>
          <p className={cn(lpSeloGreen, "mb-4 -rotate-1 text-sm")}>{r.selo}</p>
          <h2 className="text-[length:clamp(28px,4vw,44px)] font-bold leading-[1.15]">{r.title}</h2>
          <p className="mb-7 mt-4 text-muted-foreground">{r.text}</p>
          <Link href={LANDING_NAV.signup.href} className={lpBtnSolid} data-testid="btn-indique-comecar">
            {r.cta}
          </Link>
        </div>
        <ol>
          {r.steps.map((s) => (
            <li key={s.title} className="border-b border-[#d9b98f] py-5">
              <h3 className="text-[22px] font-bold">{s.title}</h3>
              <p className="mt-1 text-muted-foreground">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
