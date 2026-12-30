import { PET_NICHE_ID } from "@/lib/pets";
import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { mainOrigin, subdomainOf, vitrineUrl } from "@/lib/vitrine-url";
import { AtSign, Clock, MapPin, MessageCircle, Star } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/site-header";
import { BookTrigger } from "@/components/vitrine/book-trigger";
import { BookingWizard } from "@/components/vitrine/booking-wizard";
import { NixVitrine } from "@/components/vitrine/nix-vitrine";
import { nixVitrineOn } from "@/lib/nix/vitrine";
import type { PetPriceCell } from "@/lib/pet-price";
import { CardCartProvider, CardServiceToggle } from "@/components/vitrine/card-cart";
import { Button } from "@/components/ui/button";
import { hasPrice } from "@/lib/cart-message";
import { brl, duration, hhmm, whatsappLink, WEEKDAYS } from "@/lib/format";
import type { Business, BusinessHour, Professional, Service } from "@/lib/types";
import { IMAGE_SIZES } from "@/lib/images";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Props = { params: { slug: string } };

// ---------------------------------------------------------------------
// PARTE 1 — Carregamento dos dados (tudo em paralelo)
// ---------------------------------------------------------------------
async function loadVitrine(slug: string) {
  const supabase = createClient();

  const { data: business } = await supabase
    .from("businesses")
    .select("id, slug, name, segment, subcategory, tagline, description, phone, whatsapp, whatsapp_message, address, city, state, instagram, logo_url, hero_image")
    .eq("slug", slug)
    .eq("is_published", true)
    .maybeSingle();

  if (!business) return null;

  const [services, professionals, hours, reviews, rating, niche, planInfo, comboItems, petPrices] = await Promise.all([
    supabase.from("services").select("id, kind, name, description, category, price, duration_min, image_url, sort_order, bookable_online")
      .eq("business_id", business.id).eq("active", true).order("sort_order"),
    supabase.from("professionals").select("id, name, role, bio, photo_url, specialties")
      .eq("business_id", business.id).eq("active", true).order("sort_order"),
    supabase.from("business_hours").select("weekday, open_time, close_time, closed")
      .eq("business_id", business.id).order("weekday"),
    supabase.from("reviews").select("id, author_name, rating, comment, created_at")
      .eq("business_id", business.id).eq("visible", true).order("created_at", { ascending: false }).limit(6),
    supabase.from("public_directory").select("rating_avg, rating_count").eq("id", business.id).maybeSingle(),
    supabase.from("niches").select("name").eq("id", business.subcategory ?? "").maybeSingle(),
    supabase.rpc("public_plan_info", { p_slug: slug }),
    supabase.from("combo_items").select("combo_id, service_id, position").eq("business_id", business.id).order("position"),
    // 89 (pet): opções por porte e pelagem, para o “a partir de” de serviço com preço normal 0
    business.subcategory === "pet"
      ? supabase.from("service_pet_prices").select("service_id, size, coat_key, price").eq("business_id", business.id)
      : Promise.resolve({ data: [] as { service_id: string; size: string; coat_key: string | null; price: number | null }[] }),
  ]);
  const fromPrice = new Map<string, number>();
  // 90: valores por porte e pelagem (públicos), para a vitrine mostrar o valor do porte escolhido
  const petCells: Record<string, PetPriceCell[]> = {};
  for (const r of (petPrices.data ?? []) as { service_id: string; size: string; coat_key: string | null; price: number | string | null }[]) {
    if (r.price == null) continue;
    (petCells[r.service_id] ??= []).push({
      size: r.size as PetPriceCell["size"],
      coat_key: (r.coat_key ?? null) as PetPriceCell["coat_key"],
      price: Number(r.price),
    });
    const v = Number(r.price);
    fromPrice.set(r.service_id, Math.min(v, fromPrice.get(r.service_id) ?? v));
  }
  const plan = planInfo.data as {
    blocked_professional_ids?: string[];
    tier?: string;
    kind?: string;
    online_closed?: boolean;
    /** 59: Grátis e Básico = cartão de visita (sem agendamento online) */
    card_only?: boolean;
    show_badge?: boolean;
    /** 79: Grátis sem link público — página neutra */
    link_off?: boolean;
  } | null;
  // extras com cobrança vencida há 15+ dias (29): fora do agendamento online
  const blocked = plan?.blocked_professional_ids ?? [];

  // combos (32): só nos planos pagos; "de R$ X" = soma dos serviços
  const rows = (services.data ?? []) as Service[];
  const priceOf = new Map(rows.map((s) => [s.id, Number(s.price)]));
  const list = rows
    // 52: combos só do Profissional em diante (sem "kind", migration 52a ainda não aplicada: plano pago)
    .filter((s) => s.kind !== "combo" || (plan?.kind ? plan.kind === "profissional" || plan.kind === "equipe" : plan?.tier === "completo"))
    .map((s) => {
      if (s.kind !== "combo") return Number(s.price) === 0 && fromPrice.has(s.id) ? { ...s, from_price: fromPrice.get(s.id) } : s;
      const ids = (comboItems.data ?? []).filter((i) => i.combo_id === s.id).map((i) => i.service_id as string);
      return { ...s, combo_service_ids: ids, normal_price: ids.reduce((t, id) => t + (priceOf.get(id) ?? 0), 0) };
    })
    // combo com serviço desativado fica inativo no banco; aqui só por garantia
    .filter((s) => s.kind !== "combo" || ((s.combo_service_ids?.length ?? 0) >= 2 && s.combo_service_ids!.every((id) => priceOf.has(id))));

  return {
    business: {
      ...business,
      ...(rating.data ?? { rating_avg: 0, rating_count: 0 }),
      niche_name: niche.data?.name ?? null,
    } as Business,
    services: list,
    petCells,
    professionals: (professionals.data ?? []) as Professional[],
    hours: (hours.data ?? []) as BusinessHour[],
    reviews: reviews.data ?? [],
    blocked,
    onlineClosed: !!plan?.online_closed,
    cardOnly: !!plan?.card_only,
    showBadge: !!plan?.show_badge,
    linkOff: !!plan?.link_off,
  };
}

function todayWeekday() {
  const d = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short" }).format(new Date());
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(d);
}

/** Fora do Google? Demonstração ou oculto pela Genix (search_hidden, migration 30) */
async function hiddenFromSearch(slug: string) {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("businesses").select("is_demo, search_hidden").eq("slug", slug).maybeSingle();
  if (!error) return !!(data?.is_demo || data?.search_hidden);
  // sem a coluna search_hidden (migration 30 ainda não aplicada): só a demonstração
  const { data: base } = await supabase.from("businesses").select("is_demo").eq("slug", slug).maybeSingle();
  return !!base?.is_demo;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [data, hidden] = await Promise.all([loadVitrine(params.slug), hiddenFromSearch(params.slug)]);
  if (!data) return { title: "Página não encontrada" };
  // 79: link desligado (Grátis) — nada do espaço e fora dos buscadores
  if (data.linkOff) return { title: "Página indisponível | Genix Agenda", robots: { index: false, follow: false } };
  const title = `${data.business.name} | ${data.cardOnly ? "Agende pelo WhatsApp" : "Agende online"}`;
  const description = data.business.tagline ?? data.business.description ?? undefined;
  // link curto: um só endereço oficial (subdomínio), igual em /v/slug e no subdomínio
  const url = vitrineUrl(data.business.slug);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      url,
      title,
      description,
      siteName: "Genix Agenda",
      locale: "pt_BR",
      ...(data.business.hero_image ? { images: [{ url: data.business.hero_image }] } : {}),
    },
    ...(hidden ? { robots: { index: false, follow: false } } : {}),
  };
}

// ---------------------------------------------------------------------
// PARTE 2 — Página neutra (79): espaço no Grátis, sem link público.
// Não mostra nada do espaço (nem nome, contato ou serviços).
// ---------------------------------------------------------------------
function LinkOffPage() {
  // no subdomínio "/" é a própria vitrine: o link vai para o site principal
  const host = headers().get("host");
  const home = subdomainOf(host) ? mainOrigin(host) : "";
  return (
    <main className="grid min-h-svh place-items-center bg-[#FAF7F2] p-4" data-testid="pagina-link-desligado">
      <div className="max-w-md rounded-2xl border bg-white p-8 text-center">
        <h1 className="font-heading text-2xl">Página indisponível no momento</h1>
        <p className="copy mt-2 text-muted-foreground">
          Este link não está ativo agora. Se você é cliente, fale com o espaço pelo contato que você já tem.
        </p>
        <a
          href={`${home}/`}
          className="tap-target mt-4 inline-flex items-center text-sm text-muted-foreground underline-offset-4 hover:underline"
          data-testid="link-genix-pagina-neutra"
        >
          Feito com Genix Agenda
        </a>
      </div>
    </main>
  );
}

// ---------------------------------------------------------------------
// PARTE 3 — Página
// ---------------------------------------------------------------------
export default async function VitrinePage({ params }: Props) {
  const data = await loadVitrine(params.slug);
  if (!data) notFound();
  if (data.linkOff) return <LinkOffPage />;

  const { business: b, services: all, petCells, professionals, hours, reviews, blocked, onlineClosed, cardOnly, showBadge } = data;
  const wa = whatsappLink(b.whatsapp, b.whatsapp_message ?? undefined);
  // 59: cartão de visita (Grátis e Básico): sem combos, sem agendamento online; tudo pelo WhatsApp
  const services = cardOnly ? all.filter((s) => s.kind !== "combo") : all;
  const online = (s: Service) => !cardOnly && s.bookable_online;
  const waBook = whatsappLink(b.whatsapp, `Olá! Vi seu link e quero agendar um horário no ${b.name}.`);
  const today = todayWeekday();
  const todayHours = hours.find((h) => h.weekday === today);
  const onlineServices = services.filter(online);
  // 103: Nix atendente (adicional ativo ou cortesia). No cartão de visita ela é a única porta de pedido online.
  const nixOn = await nixVitrineOn(b.id);
  const wizardServices = nixOn && cardOnly ? services.filter((s) => s.bookable_online) : onlineServices;

  const combos = services.filter((s) => s.kind === "combo");

  // agrupa serviços por categoria, mantendo a ordem (combos têm seção própria)
  const groups = services.filter((s) => s.kind !== "combo").reduce<Record<string, Service[]>>((acc, s) => {
    const key = s.category ?? "Serviços";
    (acc[key] ??= []).push(s);
    return acc;
  }, {});

  // aberta pelo subdomínio: "/" seria a própria vitrine, então os links vão para o site principal
  const host = headers().get("host");
  const home = subdomainOf(host) ? mainOrigin(host) : "";

  const page = (
    <>
      <SiteHeader origin={home} showDirectory={false} />

      <main className="pb-24 md:pb-0">
        {/* ---------- HERO ---------- */}
        <section className="relative isolate overflow-hidden">
          {b.hero_image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={b.hero_image}
              alt=""
              width={IMAGE_SIZES.capa.width}
              height={IMAGE_SIZES.capa.height}
              className="absolute inset-0 -z-10 h-full w-full object-cover"
              decoding="async"
              // React 18 não conhece a prop fetchPriority: atributo em minúsculas
              {...{ fetchpriority: "high" }}
            />
          )}
          <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(28,25,23,0.78)_0%,rgba(28,25,23,0.88)_100%)]" />

          <div className="mx-auto max-w-6xl px-4 py-20 text-center text-white md:px-6 md:py-24">
            <p className="text-sm font-medium text-[#F2C078]">{b.niche_name}</p>
            <h1 className="mx-auto mt-2 max-w-3xl text-4xl leading-[1.08] md:text-[56px]">{b.name}</h1>
            {b.tagline && <p className="copy mt-5 text-lg text-stone-200">{b.tagline}</p>}

            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-stone-200">
              {b.rating_count > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                  <strong className="text-white">{Number(b.rating_avg).toFixed(1)}</strong>
                  ({b.rating_count} avaliações)
                </span>
              )}
              {b.city && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4" /> {b.city}{b.state ? `, ${b.state}` : ""}
                </span>
              )}
              {todayHours && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4" />
                  {todayHours.closed
                    ? "Fechado hoje"
                    : `Hoje das ${hhmm(todayHours.open_time)} às ${hhmm(todayHours.close_time)}`}
                </span>
              )}
            </div>

            <div className="mt-10 flex flex-wrap justify-center gap-3">
              {onlineServices.length > 0 && (
                <BookTrigger size="lg" className="h-12 px-7 text-base active:scale-95" data-testid="btn-agendar-online">
                  Agendar online
                </BookTrigger>
              )}
              {cardOnly && waBook ? (
                <Button asChild size="lg" className="h-12 bg-whatsapp px-6 text-base text-white hover:bg-whatsapp-hover active:scale-95">
                  <a href={waBook} target="_blank" rel="noopener noreferrer" data-testid="btn-agendar-whatsapp-hero">
                    <MessageCircle className="mr-2 h-5 w-5" /> Agendar pelo WhatsApp
                  </a>
                </Button>
              ) : wa ? (
                <Button asChild size="lg" className="h-12 bg-whatsapp px-6 text-base text-white hover:bg-whatsapp-hover active:scale-95">
                  <a href={wa} target="_blank" rel="noopener noreferrer" data-testid="btn-whatsapp-hero">
                    <MessageCircle className="mr-2 h-5 w-5" /> Chamar no WhatsApp
                  </a>
                </Button>
              ) : null}
            </div>
          </div>
        </section>

        <div className="mx-auto grid grid-cols-1 max-w-6xl gap-12 px-4 py-16 md:px-6 md:py-20 lg:grid-cols-[1fr_320px]">
          {/* ---------- COLUNA PRINCIPAL ---------- */}
          <div className="space-y-16">
            {b.description && (
              <p className="copy text-center text-lg text-muted-foreground">{b.description}</p>
            )}

            {/* Combos (32): "de R$ X por R$ Y" */}
            {combos.length > 0 && (
              <section aria-labelledby="combos">
                <h2 id="combos" className="text-center text-3xl">Combos</h2>
                <ul className="mt-8 divide-y rounded-2xl border bg-card">
                  {combos.map((c) => {
                    const normal = c.normal_price ?? 0;
                    const saving = normal - Number(c.price);
                    const parts = (c.combo_service_ids ?? [])
                      .map((id) => services.find((s) => s.id === id)?.name)
                      .filter(Boolean)
                      .join(" + ");
                    return (
                      <li key={c.id} className="flex items-center gap-4 p-4 md:p-5" data-testid={`vitrine-combo-${c.id}`}>
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold">{c.name}</p>
                          {parts !== c.name && <p className="mt-0.5 text-sm text-muted-foreground">{parts}</p>}
                          {c.description && <p className="mt-0.5 text-sm text-muted-foreground">{c.description}</p>}
                          <p className="mt-1.5 text-sm">
                            {saving > 0 && (
                              <span className="text-muted-foreground">
                                de <span className="line-through">{brl(normal)}</span> por{" "}
                              </span>
                            )}
                            <strong>{brl(c.price)}</strong>
                            <span className="text-muted-foreground"> / {duration(c.duration_min)}</span>
                          </p>
                          {saving > 0 && (
                            <p className="mt-1 inline-block rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-semibold text-green-800">
                              Economize {brl(saving)}
                            </p>
                          )}
                        </div>
                        {c.bookable_online ? (
                          <BookTrigger
                            serviceId={c.id}
                            variant="outline"
                            className="h-11 shrink-0 active:scale-95"
                            data-testid={`btn-agendar-combo-${c.id}`}
                          >
                            Agendar
                          </BookTrigger>
                        ) : b.whatsapp ? (
                          <Button asChild variant="outline" className="h-11 shrink-0">
                            <a
                              href={whatsappLink(b.whatsapp, `Olá! Quero agendar o combo: ${c.name}`) ?? "#"}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-testid={`btn-agendar-whatsapp-combo-${c.id}`}
                            >
                              Agendar pelo WhatsApp
                            </a>
                          </Button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* Serviços */}
            <section aria-labelledby="servicos">
              <h2 id="servicos" className="text-center text-3xl">Serviços</h2>
              {services.length === 0 && (
                <p className="mt-4 text-center text-muted-foreground">Os serviços deste espaço ainda não foram cadastrados.</p>
              )}
              <div className="mt-8 space-y-10">
                {Object.entries(groups).map(([category, list]) => (
                  <div key={category}>
                    <h3 className="mb-3 font-sans text-sm font-semibold text-muted-foreground">{category}</h3>
                    <ul className="divide-y rounded-2xl border bg-card">
                      {list.map((s) => (
                        <li key={s.id} className="flex items-center gap-4 p-4 md:p-5">
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold">{s.name}</p>
                            {s.description && <p className="mt-0.5 text-sm text-muted-foreground">{s.description}</p>}
                            <p className="mt-1.5 text-sm">
                              {s.from_price !== undefined ? (
                                <strong>a partir de {brl(s.from_price)}</strong>
                              ) : cardOnly && !hasPrice(s.price) ? (
                                <span className="text-muted-foreground">Valor a combinar</span>
                              ) : (
                                <strong>{brl(s.price)}</strong>
                              )}
                              <span className="text-muted-foreground"> / {duration(s.duration_min)}</span>
                            </p>
                          </div>

                          {cardOnly && b.whatsapp ? (
                            <CardServiceToggle
                              item={{ id: s.id, name: s.name, price: Number(s.price), duration_min: s.duration_min }}
                            />
                          ) : online(s) ? (
                            <BookTrigger
                              serviceId={s.id}
                              variant="outline"
                              className="h-11 shrink-0 active:scale-95"
                              data-testid={`btn-agendar-servico-${s.id}`}
                            >
                              Agendar
                            </BookTrigger>
                          ) : b.whatsapp ? (
                            <Button asChild variant="outline" className="h-11 shrink-0">
                              <a
                                href={whatsappLink(b.whatsapp, `Olá! Quero agendar: ${s.name}`) ?? "#"}
                                target="_blank"
                                rel="noopener noreferrer"
                                data-testid={`btn-agendar-whatsapp-${s.id}`}
                              >
                                Agendar pelo WhatsApp
                              </a>
                            </Button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>

            {/* Profissionais */}
            {professionals.length > 0 && (
              <section aria-labelledby="equipe">
                <h2 id="equipe" className="text-center text-3xl">Equipe</h2>
                <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {professionals.map((p) => (
                    <div key={p.id} className="flex gap-4 rounded-2xl border bg-card p-5">
                      <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full bg-secondary font-heading text-xl text-primary">
                        {p.photo_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={p.photo_url}
                            alt={p.name}
                            width={IMAGE_SIZES.profissional.width}
                            height={IMAGE_SIZES.profissional.height}
                            className="h-full w-full object-cover"
                            loading="lazy"
                            decoding="async"
                          />
                        ) : (
                          p.name.charAt(0)
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold">{p.name}</p>
                        {p.role && <p className="text-sm text-primary">{p.role}</p>}
                        {p.bio && <p className="mt-1.5 text-sm text-muted-foreground">{p.bio}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Avaliações */}
            {reviews.length > 0 && (
              <section aria-labelledby="avaliacoes">
                <h2 id="avaliacoes" className="text-center text-3xl">O que dizem os clientes</h2>
                <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {reviews.map((r) => (
                    <figure key={r.id} className="rounded-2xl bg-secondary/70 p-5">
                      <div className="flex gap-0.5" aria-label={`${r.rating} de 5 estrelas`}>
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={cn("h-4 w-4", i < r.rating ? "fill-amber-500 text-amber-500" : "text-stone-300")}
                          />
                        ))}
                      </div>
                      {r.comment && <blockquote className="mt-3 leading-relaxed">{r.comment}</blockquote>}
                      <figcaption className="mt-3 text-sm text-muted-foreground">{r.author_name}</figcaption>
                    </figure>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* ---------- LATERAL ---------- */}
          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-2xl border bg-card p-5">
              <h2 className="font-sans text-base font-semibold">Horário de funcionamento</h2>
              <ul className="mt-3 space-y-1.5 text-sm">
                {hours.map((h) => (
                  <li
                    key={h.weekday}
                    className={cn(
                      "flex justify-between rounded-md px-2 py-1",
                      h.weekday === today && "bg-secondary font-semibold"
                    )}
                  >
                    <span>{WEEKDAYS[h.weekday]}</span>
                    <span className={cn(h.closed && "text-muted-foreground")}>
                      {h.closed ? "Fechado" : `${hhmm(h.open_time)} – ${hhmm(h.close_time)}`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {(b.address || b.instagram) && (
              <div className="space-y-3 rounded-2xl border bg-card p-5 text-sm">
                {b.address && (
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.address}, ${b.city ?? ""}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-11 gap-2 py-1 hover:underline"
                  >
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span>{b.address}{b.city ? `, ${b.city}` : ""}{b.state ? ` - ${b.state}` : ""}</span>
                  </a>
                )}
                {b.instagram && (
                  <a
                    href={`https://instagram.com/${b.instagram.replace("@", "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-11 items-center gap-2 hover:underline"
                  >
                    <AtSign className="h-4 w-4 text-primary" /> {b.instagram.replace("@", "")}
                  </a>
                )}
              </div>
            )}
          </aside>
        </div>
      </main>

      {showBadge && (
        <p className="pb-28 text-center text-xs text-muted-foreground md:pb-10" data-testid="selo-feito-com-genix">
          <Link href={home || "/"} className="tap-target inline-flex items-center hover:underline" data-testid="link-feito-com-genix">
            Feito com Genix Agenda
          </Link>
        </p>
      )}

      {(!cardOnly || nixOn) && (
      <BookingWizard
        slug={b.slug}
        businessName={b.name}
        whatsapp={b.whatsapp}
        services={wizardServices}
        nixOnly={cardOnly}
        professionals={professionals.filter((p) => !blocked.includes(p.id))}
        hours={hours}
        onlineClosed={onlineClosed}
        petMode={b.subcategory === PET_NICHE_ID}
        petCells={b.subcategory === PET_NICHE_ID ? petCells : undefined}
      />
      )}

      {nixOn && <NixVitrine slug={b.slug} businessName={b.name} cardOnly={cardOnly} />}

      {/* WhatsApp flutuante (no cartão, quem desenha é o CardCartProvider) */}
      {!cardOnly && wa && (
        <a
          href={wa}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Conversar no WhatsApp"
          data-testid="btn-whatsapp-flutuante"
          className="fixed bottom-5 right-5 z-40 grid h-14 w-14 place-items-center rounded-full bg-whatsapp text-white shadow-lg transition-transform hover:bg-whatsapp-hover active:scale-95"
        >
          <MessageCircle className="h-7 w-7" />
        </a>
      )}
    </>
  );

  // 59 + carrinho: no cartão a cliente monta o pedido (vários serviços) e manda pelo WhatsApp
  return cardOnly ? (
    <CardCartProvider whatsapp={b.whatsapp} floatingHref={wa}>
      {page}
    </CardCartProvider>
  ) : (
    page
  );
}
