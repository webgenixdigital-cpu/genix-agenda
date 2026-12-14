import Link from "next/link";
import { Check, Gift, HelpCircle } from "lucide-react";
import { LANDING_NAV, LANDING_REFERRAL } from "@/content/landing";
import { cn } from "@/lib/utils";
import { lpBtnSolid, lpKicker, lpSection, lpSeloGreen, lpWrap } from "./styles";

/**
 * Indique e ganhe (14/12, pedido do Leonardo: mais destaque e mais espaço na landing).
 * Texto em LANDING_REFERRAL; a regra do crédito é a da 61 (REFERRAL_TEXT). A lista à direita
 * é só ilustração do painel (sem nomes reais).
 */
export function ReferralSection() {
  const r = LANDING_REFERRAL;
  const statusTone: Record<string, string> = {
    Pagou: "bg-[#E4F2E7] text-[#1F5E3B]",
    Assinou: "bg-[#fff4e0] text-[#7a4a14]",
    Cadastrou: "bg-secondary text-muted-foreground",
  };
  return (
    <section id="indique" className={`${lpSection} scroll-mt-[72px] art-bg-alt`} data-testid="secao-indique">
      <div className={lpWrap}>
        <div className="lp-reveal relative overflow-hidden rounded-[28px] border border-[#D9A05B] bg-[#FFF8EE] p-6 md:p-12">
          {/* brilho decorativo */}
          <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#F2C078]/30 blur-3xl" />
          <div aria-hidden className="pointer-events-none absolute -bottom-28 -left-20 h-72 w-72 rounded-full bg-[#A8D5B5]/25 blur-3xl" />

          <div className="relative grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
            <div>
              <span className={lpKicker}>
                <Gift className="mr-1.5 inline h-4 w-4 align-[-3px]" aria-hidden />
                {r.kicker}
              </span>
              <p className={cn(lpSeloGreen, "mb-4 -rotate-1")}>
                <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {r.selo}
              </p>
              <h2 className="text-[length:clamp(28px,4vw,42px)] font-bold leading-[1.15]">
                {r.title[0]}
                <mark className="lp-mark">{r.title[1]}</mark>
                {r.title[2]}
              </h2>
              <p className="mt-4 max-w-[34em] text-[17px] leading-relaxed text-muted-foreground">{r.text}</p>

              <ol className="mt-8 grid gap-4 sm:grid-cols-3">
                {r.steps.map((s) => (
                  <li key={s.n} className="rounded-2xl border bg-white p-4">
                    <span className="grid h-8 w-8 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground" aria-hidden>
                      {s.n}
                    </span>
                    <p className="mt-3 font-bold">{s.title}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{s.text}</p>
                  </li>
                ))}
              </ol>

              <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
                {r.perks.map((p) => (
                  <li key={p} className="flex items-center gap-1.5">
                    <Check className="h-4 w-4 text-[#2F8A57]" aria-hidden />
                    {p}
                  </li>
                ))}
              </ul>

              <Link href={LANDING_NAV.signup.href} className={cn(lpBtnSolid, "mt-8")} data-testid="btn-indique-comecar">
                {r.cta}
              </Link>
            </div>

            {/* ilustração: a lista de indicações do painel */}
            <div className="mx-auto w-full max-w-[420px] rotate-1 rounded-[22px] border bg-white p-5 shadow-[0_30px_60px_-30px_rgba(28,25,23,0.45)]" aria-hidden>
              <p className="flex items-center gap-2 font-bold">
                <Gift className="h-4 w-4 text-primary" />
                {r.demo.title}
              </p>
              <ul className="mt-4 grid gap-3">
                {r.demo.rows.map((row) => (
                  <li key={row.name} className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{row.name}</p>
                      <p className="text-xs text-muted-foreground">{row.prize}</p>
                    </div>
                    <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-bold", statusTone[row.status])}>{row.status}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-xs text-muted-foreground">{r.demo.note}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
