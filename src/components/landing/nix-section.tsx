import Image from "next/image";
import { Check, Mic, ShieldCheck } from "lucide-react";
import { NIX_PROMO } from "@/content/nix";
import { lpKicker, lpSection, lpWrap } from "@/components/landing/styles";
import { cn } from "@/lib/utils";

// 4c: seção da Nix na landing (fundo escuro, como o balão de fala da personagem no app)
export function NixSection() {
  const n = NIX_PROMO;
  return (
    <section id="nix" className={`${lpSection} scroll-mt-[72px] bg-foreground text-background`} data-testid="secao-nix">
      <div className={lpWrap}>
        <div className="lp-reveal mx-auto mb-12 flex max-w-[720px] flex-col items-center text-center">
          <Image
            src="/nix/nix.webp"
            alt="Nix, a assistente da agenda"
            width={256}
            height={256}
            className="nix-float mb-4 h-28 w-28 object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.45)] md:h-36 md:w-36"
          />
          <span className={cn(lpKicker, "text-[#F2C078]")}>{n.kicker}</span>
          <h2 className="text-[length:clamp(30px,4.2vw,44px)] font-bold leading-[1.15] text-[#FAF7F2]">{n.title}</h2>
          <p className="mt-4 text-lg leading-relaxed text-stone-300">{n.lead}</p>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* exemplo de conversa por voz */}
          <div className="lp-reveal flex flex-col gap-3 rounded-[20px] border border-stone-700 bg-stone-900/60 p-6" aria-label="Exemplo de pedido por voz">
            <div className="ml-auto flex max-w-[90%] items-start gap-2 rounded-2xl bg-primary px-4 py-3 text-primary-foreground">
              <Mic className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>{n.exemplo.pedido}</span>
            </div>
            <div className="flex max-w-[95%] items-end gap-2">
              <Image src="/nix/poses/falando.webp" alt="" width={329} height={440} className="h-16 w-auto shrink-0 object-contain" />
              <p className="rounded-2xl border border-[#C47B47]/40 bg-[#1C1917] px-4 py-3 italic text-[#F5D9B4]">{n.exemplo.resposta}</p>
            </div>
          </div>

          {n.niveis.map((l) => (
            <div
              key={l.id}
              className={`lp-reveal flex flex-col rounded-[20px] border p-6 md:p-8 ${
                l.id === "assistente" ? "border-[#F2C078]/60 bg-[#FAF7F2] text-foreground" : "border-stone-700 bg-stone-900/60"
              }`}
              data-testid={`nix-nivel-${l.id}`}
            >
              <Image src={`/nix/poses/${l.pose}.webp`} alt="" width={360} height={440} className="mb-3 h-24 w-auto self-center object-contain" />
              <span
                className={`mb-3 w-fit rounded-full px-2.5 py-1 text-xs font-bold ${
                  l.id === "assistente" ? "bg-primary text-primary-foreground" : "bg-stone-800 text-[#F2C078]"
                }`}
              >
                {l.plano}
              </span>
              <h3 className="mb-2 text-[22px] font-bold">{l.nome}</h3>
              <p className={`mb-4 ${l.id === "assistente" ? "text-muted-foreground" : "text-stone-300"}`}>{l.texto}</p>
              <ul className="space-y-2 text-sm">
                {l.itens.map((i) => (
                  <li key={i} className="flex gap-2">
                    <Check className={`mt-0.5 h-4 w-4 shrink-0 ${l.id === "assistente" ? "text-primary" : "text-[#F2C078]"}`} aria-hidden />
                    {i}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* resposta ao medo de deixar uma IA mexer na agenda */}
        <div
          className="lp-reveal mx-auto mt-8 flex max-w-[860px] flex-col items-center gap-4 rounded-[20px] border border-[#F2C078]/50 bg-stone-900/60 p-6 text-center sm:flex-row sm:text-left md:p-8"
          data-testid="nix-seguranca"
        >
          <Image src="/nix/poses/confirmando.webp" alt="" width={319} height={440} className="h-28 w-auto shrink-0 object-contain" />
          <div>
            <h3 className="mb-2 flex items-center justify-center gap-2 text-[22px] font-bold text-[#FAF7F2] sm:justify-start">
              <ShieldCheck className="h-5 w-5 shrink-0 text-[#F2C078]" aria-hidden />
              {n.segurancaDestaque[0]}
            </h3>
            <p className="text-stone-300">{n.segurancaDestaque[1]}</p>
          </div>
        </div>

        <p className="lp-reveal mx-auto mt-10 max-w-[680px] text-center font-medium text-[#F5D9B4]" data-testid="nix-teste">
          {n.teste}
        </p>
      </div>
    </section>
  );
}
