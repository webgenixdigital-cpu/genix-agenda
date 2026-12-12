import Link from "next/link";
import { CalendarCheck, MessageCircle, Search } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PLAN_PROMISE } from "@/content/planos";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { BusinessCard } from "@/components/business-card";
import { Button } from "@/components/ui/button";
import { CitySearch } from "@/components/espacos/city-search";
import { normalizeText } from "@/lib/niche-match";
import type { Metadata } from "next";
import type { DirectoryItem } from "@/lib/types";

export const metadata: Metadata = {
  title: "Encontre um espaço na sua cidade | Genix Agenda",
  description:
    "Veja quais salões, barbearias, espaços de estética e outros profissionais usam a Genix Agenda na sua cidade e agende online.",
  alternates: { canonical: "/espacos" },
};

export const dynamic = "force-dynamic";

/** `onde` = parâmetro antigo (links já divulgados); vira a cidade */
type Props = { searchParams: { cidade?: string; onde?: string } };

/** Máximo de espaços por busca */
const LIMIT = 60;

/** Só as colunas que o card usa (a visão é pública, mas não mandamos nada além do necessário) */
const COLUMNS =
  "id, slug, name, segment, subcategory, tagline, city, state, hero_image, logo_url, whatsapp, whatsapp_message, rating_avg, rating_count, min_price, service_count, niche_name, niche_icon";

const HOW = [
  { icon: Search, title: "Escolha o espaço", text: "Veja serviços, preços, equipe e avaliações de quem já foi." },
  { icon: CalendarCheck, title: "Marque o horário", text: "Só aparecem horários livres de verdade. Leva menos de 1 minuto." },
  { icon: MessageCircle, title: "Confirme no WhatsApp", text: "O espaço confirma e você recebe tudo pelo WhatsApp." },
];

// ---------------------------------------------------------------------
// PARTE 1 — Dados
// ---------------------------------------------------------------------
export default async function EspacosPage({ searchParams }: Props) {
  const raw = (searchParams.cidade ?? searchParams.onde ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  const term = normalizeText(raw);
  const searched = term.length >= 2;

  let items: DirectoryItem[] = [];
  let error = false;

  if (searched) {
    const supabase = createClient();
    // 1) cidades das vitrines publicadas; a comparação ignora acentos e maiúsculas ("sao paulo" = "São Paulo")
    const { data: cityRows, error: e1 } = await supabase.from("public_directory").select("city").not("city", "is", null);
    const cities = Array.from(new Set((cityRows ?? []).map((r) => r.city as string))).filter((c) =>
      normalizeText(c).includes(term),
    );
    error = !!e1;

    // 2) espaços dessas cidades (sem texto do usuário no filtro: só nomes de cidade que já existem)
    if (!error && cities.length) {
      const { data, error: e2 } = await supabase
        .from("public_directory")
        .select(COLUMNS)
        .in("city", cities)
        .order("rating_avg", { ascending: false })
        .order("rating_count", { ascending: false })
        .order("name")
        .limit(LIMIT);
      error = !!e2;
      items = (data ?? []) as unknown as DirectoryItem[];
    }
  }

  // -------------------------------------------------------------------
  // PARTE 2 — Página
  // -------------------------------------------------------------------
  return (
    <>
      <SiteHeader />

      <main>
        {/* ---------- HERO + BUSCA POR CIDADE ---------- */}
        <section className="border-b bg-secondary/60">
          <div className="mx-auto max-w-6xl px-4 py-20 text-center md:px-6 md:py-24">
            <h1 className="mx-auto max-w-2xl text-4xl leading-[1.08] md:text-[56px]">
              Veja quais espaços usam a Genix Agenda na sua cidade
            </h1>
            <p className="copy mt-5 text-lg text-muted-foreground">
              Salões, barbearias, estética, unhas, cílios e muito mais. Digite a cidade e agende online.
            </p>
            <CitySearch initial={raw} />
          </div>
        </section>

        {/* ---------- RESULTADOS (só depois da busca) ---------- */}
        {searched && (
          <section id="resultados" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 md:px-6 md:py-20" aria-live="polite">
            {error ? (
              <p className="rounded-xl border border-destructive/40 bg-white p-4 text-center text-sm text-destructive">
                Não foi possível buscar os espaços agora. Tente de novo em alguns segundos.
              </p>
            ) : items.length === 0 ? (
              <div className="rounded-2xl border border-dashed bg-white p-10 text-center" data-testid="busca-cidade-vazia">
                <p className="font-heading text-2xl">Ainda não há espaços cadastrados em “{raw}”</p>
                <p className="mt-2 text-muted-foreground">Confira se o nome da cidade está certo ou tente uma cidade vizinha.</p>
              </div>
            ) : (
              <>
                <div className="mb-8 text-center">
                  <h2 className="text-3xl">Espaços em “{raw}”</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {items.length === 1 ? "1 espaço encontrado" : `${items.length} espaços encontrados`}
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2 md:gap-8 lg:grid-cols-3">
                  {items.map((b) => <BusinessCard key={b.id} b={b} />)}
                </div>
              </>
            )}
          </section>
        )}

        {/* ---------- COMO AGENDAR ---------- */}
        <section className="border-y bg-secondary/50">
          <div className="mx-auto max-w-6xl px-4 py-20 text-center md:px-6 md:py-24">
            <h2 className="text-3xl md:text-[42px]">Como agendar</h2>
            <ol className="mt-10 grid gap-8 md:grid-cols-3">
              {HOW.map(({ icon: Icon, title, text }, i) => (
                <li key={title} className="rounded-2xl bg-white p-6 md:p-7">
                  <span className="flex items-center justify-center gap-3">
                    <span className="grid h-11 w-11 place-items-center rounded-full bg-primary text-primary-foreground">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="font-heading text-3xl text-primary/40">{i + 1}</span>
                  </span>
                  <p className="mt-4 text-lg font-semibold">{title}</p>
                  <p className="copy mt-2 text-muted-foreground">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ---------- FAIXA PROFISSIONAL ---------- */}
        <section className="bg-foreground text-background">
          <div className="mx-auto flex max-w-6xl flex-col items-center gap-8 px-4 py-16 text-center md:px-6 md:py-20">
            <div>
              <h2 className="text-3xl">Você atende com hora marcada?</h2>
              <p className="copy mt-3 text-stone-300">
                {PLAN_PROMISE.free}, sem cartão. Quando quiser, teste {PLAN_PROMISE.trial}.
              </p>
            </div>
            <Button asChild size="lg" className="h-12 shrink-0 px-7 text-base" data-testid="btn-home-profissional">
              <Link href="/">Conhecer o Genix Agenda</Link>
            </Button>
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
