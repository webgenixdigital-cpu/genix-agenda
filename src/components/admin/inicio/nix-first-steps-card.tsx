"use client";

import { useEffect, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { addSuggestedServices, markOnboardingStep } from "@/app/admin/(painel)/onboarding/actions";
import { Ajuda } from "@/components/ajuda";
import { NIX_ANSWERED_EVENT, NIX_FIRST_STEPS, NIX_OPEN_EVENT, type NixOpenDetail } from "@/content/nix";
import type { NixFirstStep, NixFirstSteps } from "@/lib/nix/first-steps";
import { cn } from "@/lib/utils";

const abrirNix = (detail: NixOpenDetail) => window.dispatchEvent(new CustomEvent<NixOpenDetail>(NIX_OPEN_EVENT, { detail }));

const btn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 py-2 text-center text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2C078] focus-visible:ring-offset-2 focus-visible:ring-offset-foreground disabled:opacity-60";
const gold = "bg-[#F2C078] text-foreground hover:bg-[#ebb066]";
const ghost = "border border-[#F2C078]/50 text-[#F5D9B4] hover:bg-white/10";

/**
 * Primeiro acesso com a Nix (período grátis): quatro passos com a agenda da própria pessoa.
 * Cada passo é marcado pelo servidor quando acontece de verdade (lib/nix/first-steps.ts).
 */
export function NixFirstStepsCard({ steps, doneCount, ownerName, welcome }: NixFirstSteps & { ownerName?: string | null; welcome: boolean }) {
  const t = NIX_FIRST_STEPS;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"servicos" | "fim" | null>(null);
  const total = steps.length;
  const finished = doneCount === total;
  const current = steps.find((s) => !s.done && !s.blocked)?.key;
  const first = ownerName?.trim().split(/\s+/)[0];

  // a Nix respondeu: confere no servidor se algum passo foi feito
  useEffect(() => {
    const refresh = () => router.refresh();
    window.addEventListener(NIX_ANSWERED_EVENT, refresh);
    return () => window.removeEventListener(NIX_ANSWERED_EVENT, refresh);
  }, [router]);

  function run(which: "servicos" | "fim") {
    setBusy(which);
    start(async () => {
      const r = which === "servicos" ? await addSuggestedServices() : await markOnboardingStep("nix_passos");
      setBusy(null);
      if (!r) return;
      if (!r.ok) toast.error(r.error);
      else if (r.message) toast.success(r.message);
    });
  }

  function actions(s: NixFirstStep) {
    const look = s.key === current ? gold : ghost;
    if (s.key === "servicos")
      return (
        <>
          <button type="button" className={cn(btn, look)} disabled={pending} onClick={() => run("servicos")} data-testid="btn-nix-passo-servicos">
            {busy === "servicos" && <Loader2 className="h-4 w-4 animate-spin" />} {t.servicos.botao}
          </button>
          <Link href="/admin/servicos" className={cn(btn, ghost)} data-testid="link-nix-passo-servicos">
            {t.servicos.outro}
          </Link>
        </>
      );
    if (s.petHref)
      return (
        <Link href={s.petHref} className={cn(btn, look)} data-testid="link-nix-passo-pet">
          {t.agendar.botaoPet}
        </Link>
      );
    const detail: NixOpenDetail = s.key === "agendar" ? { rascunho: s.rascunho } : s.key === "dia" ? { pergunta: s.pergunta } : { gravar: true };
    return (
      <button type="button" className={cn(btn, look)} onClick={() => abrirNix(detail)} data-testid={`btn-nix-passo-${s.key}`}>
        {s.key === "dia" ? `“${s.pergunta}”` : t[s.key].botao}
      </button>
    );
  }

  return (
    <section
      className="rounded-2xl border border-[#C47B47]/40 bg-foreground p-4 text-background md:p-6"
      aria-labelledby="nix-passos-titulo"
      data-testid="card-nix-primeiros-passos"
    >
      <div className="flex items-center gap-3 md:gap-5">
        <Image
          src={finished ? "/nix/poses/concluido.webp" : "/nix/poses/agenda.webp"}
          alt=""
          width={360}
          height={440}
          priority
          className="h-28 w-auto shrink-0 object-contain md:h-36"
        />
        <div className="min-w-0 flex-1">
          {welcome && !finished && <p className="text-sm text-[#F2C078]">{t.contaCriada}</p>}
          <h2 id="nix-passos-titulo" className="text-xl leading-tight text-[#FAF7F2] md:text-2xl">
            {finished ? t.fimTitulo : t.titulo(first)}
          </h2>
          <p className="mt-1 text-sm leading-snug text-[#F5D9B4]">{finished ? t.fimTexto : t.texto}</p>
          <p className="flex items-center text-xs text-[#F5D9B4]" data-testid="nix-passos-progresso">
            {t.progresso(doneCount, total)}
            <Ajuda id="nix-primeiros-passos" className="text-[#F2C078]" />
          </p>
        </div>
      </div>

      <ol className="mt-3 space-y-2">
        {steps.map((s, i) => (
          <li
            key={s.key}
            className={cn("rounded-xl border p-3", s.key === current ? "border-[#F2C078]/70 bg-white/10" : "border-white/15")}
            data-testid={`nix-passo-${s.key}`}
            data-state={s.done ? "feito" : s.key === current ? "atual" : "pendente"}
          >
            <div className="flex gap-3">
              <span
                className={cn(
                  "grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-semibold",
                  s.done ? "bg-green-600 text-white" : s.key === current ? gold : "bg-white/15"
                )}
                aria-hidden
              >
                {s.done ? <Check className="h-4 w-4" /> : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn("pt-0.5 font-semibold", s.done && "text-[#F5D9B4]")}>
                  {t[s.key].titulo}
                  {s.done && <span className="sr-only"> (feito)</span>}
                </p>
                {!s.done && (
                  <>
                    <p className="mt-0.5 text-sm leading-snug text-[#F5D9B4]">
                      {s.blocked ? t.agendar.bloqueado : s.petHref ? t.agendar.textoPet : t[s.key].texto}
                    </p>
                    {!s.blocked && <div className="mt-2 flex flex-wrap gap-2">{actions(s)}</div>}
                  </>
                )}
              </div>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-3 flex flex-col items-center gap-2 text-center sm:flex-row sm:justify-between sm:text-left">
        <p className="text-xs leading-snug text-[#F5D9B4]">{t.rodape}</p>
        <button
          type="button"
          className={cn(btn, "shrink-0", finished ? gold : "text-[#F5D9B4] underline underline-offset-4 hover:text-[#FAF7F2]")}
          disabled={pending}
          onClick={() => run("fim")}
          data-testid="btn-nix-passos-fim"
        >
          {busy === "fim" && <Loader2 className="h-4 w-4 animate-spin" />} {finished ? t.continuar : t.pular}
        </button>
      </div>
    </section>
  );
}
