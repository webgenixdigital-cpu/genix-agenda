import Image from "next/image";
import { Check, Mic, ShieldCheck } from "lucide-react";
import { LANDING_NIX } from "@/content/landing";
import { NIX_PROMO } from "@/content/nix";
import { lpKicker, lpSection, lpWrap } from "@/components/landing/styles";
import { cn } from "@/lib/utils";

/** Balão de fala da Nix: o mesmo do app (fundo escuro, texto bege em itálico) */
const nixBubble = "rounded-[16px_16px_16px_4px] border border-[#C47B47]/40 bg-[#1C1917] px-4 py-3 text-left text-[15px] italic leading-snug text-[#F5D9B4]";
const subTitle = "mb-6 text-center font-sans text-xs font-bold uppercase tracking-[0.14em] text-[#F2C078]";

/**
 * Conheça a Nix (fundo escuro): como ela trabalha (4 passos com as poses), a Nix de cada plano
 * (descansando no Grátis/Básico, Consultora no Profissional, Assistente executiva no Equipe),
 * “Nada muda sem você” e o teste. Os passos aparecem ao rolar (lp-reveal); com menos movimento, parados.
 */
export function NixSection() {
  const n = LANDING_NIX;
  const p = NIX_PROMO;
  return (
    <section id="nix" className={`${lpSection} scroll-mt-[72px] bg-foreground text-background`} data-testid="secao-nix">
      <div className={lpWrap}>
        <div className="lp-reveal mx-auto mb-12 max-w-[720px] text-center">
          <span className={cn(lpKicker, "text-[#F2C078]")}>{n.kicker}</span>
          <h2 className="text-[length:clamp(30px,4.2vw,44px)] font-bold leading-[1.15] text-[#FAF7F2]">{n.title}</h2>
          <p className="mt-4 text-lg leading-relaxed text-stone-300">{n.lead}</p>
        </div>

        {/* 1. como ela trabalha */}
        <h3 className={subTitle}>{n.stepsTitle}</h3>
        <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {n.steps.map((s, i) => (
            <li
              key={s.id}
              className="lp-reveal flex flex-col items-center rounded-[20px] border border-stone-700 bg-stone-900/60 p-5 text-center"
              data-testid={`nix-passo-${s.id}`}
            >
              <Image src={`/nix/poses/${s.pose}.webp`} alt={`Nix ${s.label.toLowerCase()}`} width={360} height={440} className="h-36 w-auto md:h-40" />
              <span className="mt-3 text-xs font-bold uppercase tracking-[0.14em] text-[#F2C078]">
                {i + 1}. {s.label}
              </span>
              <div className="mt-3 flex w-full flex-1 items-start justify-center">
                {s.id === "confirmando" ? (
                  <div className="w-full rounded-2xl bg-[#FAF7F2] p-4 text-left text-foreground" aria-label={`${n.card.title}: ${n.card.lines.join(", ")}`}>
                    <p className="text-sm font-bold">{n.card.title}</p>
                    {n.card.lines.map((l) => (
                      <p key={l} className="text-sm text-muted-foreground">{l}</p>
                    ))}
                    <span className="mt-3 flex h-10 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground" aria-hidden>
                      {n.card.button}
                    </span>
                  </div>
                ) : "you" in s && s.you ? (
                  <p className="flex items-start gap-2 rounded-[16px_16px_4px_16px] bg-primary px-4 py-3 text-left text-[15px] leading-snug text-primary-foreground">
                    <Mic className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    {s.text}
                  </p>
                ) : (
                  <p className={nixBubble}>{s.text}</p>
                )}
              </div>
            </li>
          ))}
        </ol>

        {/* 2. a Nix de cada plano */}
        <h3 className={cn(subTitle, "mt-16")}>{n.plansTitle}</h3>
        <div className="grid gap-6 lg:grid-cols-3">
          {n.plans.map((l) => {
            const destaque = l.id === "assistente";
            const dormindo = l.id === "basico";
            // 3 fundos distintos: escuro (descansando), marrom terracota (Consultora), creme (Assistente)
            const claro = l.id === "consultora";
            return (
              <div
                key={l.id}
                className={cn(
                  "lp-reveal flex flex-col rounded-[20px] border p-6 md:p-8",
                  destaque
                    ? "border-[#F2C078]/60 bg-[#FAF7F2] text-foreground"
                    : claro
                      ? "border-[#C47B47]/60 bg-[linear-gradient(160deg,#6b3f1f,#4a2a14)] text-white"
                      : "border-stone-700 bg-stone-900/60",
                  dormindo && "opacity-90"
                )}
                data-testid={`nix-nivel-${l.id}`}
              >
                <Image
                  src={`/nix/poses/${l.pose}.webp`}
                  alt=""
                  width={360}
                  height={440}
                  className={cn("mb-3 h-28 w-auto self-center object-contain", dormindo && "grayscale-[35%]")}
                />
                <span
                  className={cn(
                    "mb-3 w-fit rounded-full px-2.5 py-1 text-xs font-bold",
                    destaque ? "bg-primary text-primary-foreground" : claro ? "bg-[#F2C078] text-foreground" : "bg-stone-800 text-[#F2C078]"
                  )}
                >
                  {l.plano}
                </span>
                <h4 className="mb-2 font-heading text-[22px] font-bold">{l.nome}</h4>
                <p className={cn(destaque ? "text-muted-foreground" : claro ? "text-[#f3e3d0]" : "text-stone-300", l.itens.length > 0 && "mb-4")}>{l.texto}</p>
                {l.itens.length > 0 && (
                  <ul className="space-y-2 text-sm">
                    {l.itens.map((i) => (
                      <li key={i} className="flex gap-2">
                        <Check className={cn("mt-0.5 h-4 w-4 shrink-0", destaque ? "text-primary" : claro ? "text-[#F2C078]" : "text-[#F2C078]")} aria-hidden />
                        {i}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>

        {/* 3. resposta ao medo de deixar uma IA mexer na agenda */}
        <div
          className="lp-reveal mx-auto mt-8 flex max-w-[860px] flex-col items-center gap-4 rounded-[20px] border border-[#F2C078]/50 bg-stone-900/60 p-6 text-center sm:flex-row sm:text-left md:p-8"
          data-testid="nix-seguranca"
        >
          <Image src="/nix/poses/confirmando.webp" alt="" width={314} height={440} className="h-28 w-auto shrink-0 object-contain" />
          <div>
            <h3 className="mb-2 flex items-center justify-center gap-2 text-[22px] font-bold text-[#FAF7F2] sm:justify-start">
              <ShieldCheck className="h-5 w-5 shrink-0 text-[#F2C078]" aria-hidden />
              {p.segurancaDestaque[0]}
            </h3>
            <p className="text-stone-300">{p.segurancaDestaque[1]}</p>
          </div>
        </div>

        <p className="lp-reveal mx-auto mt-10 max-w-[680px] text-center font-medium text-[#F5D9B4]" data-testid="nix-teste">
          {p.teste}
        </p>
      </div>
    </section>
  );
}
