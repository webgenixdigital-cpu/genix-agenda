import { BASIC_DAYS, FREE_DAYS, PLAN_PROMISE, PRO_DAYS, TRIAL_DAYS } from "@/content/planos";
import { NIX_PROMO } from "@/content/nix";
import Image from "next/image";
import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { redirect } from "next/navigation";
import { Check } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { SignupForm } from "./signup-form";
import { getActiveNiches } from "@/lib/niches";

export const dynamic = "force-dynamic";
export const metadata = { title: "Criar conta grátis | Genix Agenda" };

// 97: 21 dias grátis = 7 dias com as funções do Básico + 7 no Profissional + 7 no Equipe (cada etapa começa sozinha)
const PERKS = [
  `${FREE_DAYS} dias grátis, sem cartão de crédito`,
  `${BASIC_DAYS} dias com as funções do Básico: agenda, clientes, lembretes e caixa`,
  `Depois, ${PRO_DAYS} dias do Profissional, com a vitrine de agendamento online (começa sozinho)`,
  `E mais ${TRIAL_DAYS} dias do Equipe, com tudo liberado, inclusive a Nix Assistente`,
  "Passo a passo guiado para deixar tudo pronto",
  `${PLAN_PROMISE.vitrineFrom}`,
];

export default async function CadastroPage({ searchParams }: { searchParams: { nicho?: string } }) {
  // Já logado? Se já tem espaço, vai para o painel; se não, termina o cadastro.
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  let mode: "full" | "business" = "full";

  if (user) {
    const { data: membership } = await supabase
      .from("business_members").select("business_id").eq("user_id", user.id).limit(1).maybeSingle();
    if (membership) redirect("/admin");
    mode = "business";
  }

  return (
    <div className="grid min-h-svh lg:grid-cols-[1fr_1.1fr]">
      {/* ---------- LATERAL ---------- */}
      <aside className="hidden flex-col justify-between bg-foreground p-12 text-background lg:flex">
        <Link href="/" className="flex min-h-11 w-fit items-center" data-testid="link-home-aside">
          <BrandLogo tone="escuro" />
        </Link>

        <div className="mx-auto max-w-md text-center">
          <h1 className="text-5xl leading-[1.08]">Em 2 minutos sua agenda está pronta.</h1>
          <ul className="mx-auto mt-12 w-fit space-y-5 text-left">
            {PERKS.map((p) => (
              <li key={p} className="flex gap-3 text-lg text-stone-200">
                <span className="mt-1 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary">
                  <Check className="h-4 w-4 text-white" />
                </span>
                {p}
              </li>
            ))}
          </ul>
          {/* 4c: a Nix no teste do Equipe */}
          <div className="mx-auto mt-10 flex max-w-md items-center gap-4 rounded-2xl border border-[#C47B47]/40 bg-stone-900/70 p-4 text-left" data-testid="cadastro-nix">
            <Image src="/nix/nix.webp" alt="Nix, a assistente" width={128} height={128} className="nix-float h-16 w-16 shrink-0 object-contain" />
            <p className="italic text-[#F5D9B4]">{NIX_PROMO.cadastro}</p>
          </div>
        </div>

        <p className="text-sm text-stone-500">Genix Sistemas Integrativos</p>
      </aside>

      {/* ---------- FORMULÁRIO ---------- */}
      <main className="flex justify-center p-6 md:p-12">
        <div className="w-full max-w-md py-4">
          <Link href="/" className="mx-auto mb-10 flex min-h-11 w-fit items-center lg:hidden" data-testid="link-home">
            <BrandLogo priority />
          </Link>

          <h2 className="text-center text-3xl">{mode === "full" ? "Criar conta grátis" : "Falta pouco"}</h2>
          <p className="mb-10 mt-3 text-center leading-relaxed text-muted-foreground">
            {mode === "full"
              ? `${PLAN_PROMISE.free}. Sem cartão.`
              : "Sua conta foi criada. Agora conte sobre o seu espaço para concluir."}
          </p>

          <SignupForm
            mode={mode}
            defaultName={(user?.user_metadata?.full_name as string | undefined) ?? ""}
            niches={await getActiveNiches()}
            initialNiche={searchParams.nicho}
          />

          {mode === "full" && (
            <p className="mt-6 text-center text-sm text-muted-foreground">
              Já tem conta?{" "}
              <Link href="/admin/login" className="font-semibold text-primary underline" data-testid="link-ja-tenho-conta">
                Entrar
              </Link>
            </p>
          )}

          {mode === "full" && (
            <div className="mt-8 flex items-center gap-3 rounded-2xl bg-foreground p-4 lg:hidden" data-testid="cadastro-nix-celular">
              <Image src="/nix/nix.webp" alt="Nix, a assistente" width={128} height={128} className="h-14 w-14 shrink-0 object-contain" />
              <p className="text-sm italic text-[#F5D9B4]">{NIX_PROMO.cadastro}</p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
