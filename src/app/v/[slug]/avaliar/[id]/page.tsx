// 101: a avaliação própria deu lugar à do Google. Links antigos, já mandados aos
// clientes, levam ao link do Google do espaço; sem link, só o agradecimento.
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { CalendarHeart, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { GOOGLE_REVIEW_URL_RE } from "@/lib/review-link";
import { IMAGE_SIZES } from "@/lib/images";

export const dynamic = "force-dynamic";
export const metadata = { title: "Obrigado pela visita", robots: { index: false } };

type Props = { params: { slug: string; id: string } };

type Ctx = {
  business_name: string;
  slug: string;
  hero_image: string | null;
  service_name: string;
  professional_name: string;
  first_name: string;
  status: string;
  already_reviewed: boolean;
  /** 101: null sem link ou sem o plano */
  google_review_url?: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AvaliarPage({ params }: Props) {
  if (!UUID.test(params.id)) notFound();

  const supabase = createClient();
  const { data } = await supabase.rpc("get_review_context", { p_booking: params.id });
  const ctx = data as Ctx | null;
  if (!ctx || ctx.slug !== params.slug) notFound();
  // o banco já só aceita links do Google; conferir de novo não custa
  if (ctx.google_review_url && GOOGLE_REVIEW_URL_RE.test(ctx.google_review_url)) redirect(ctx.google_review_url);

  return (
    <div className="min-h-svh bg-background">
      <header className="relative isolate overflow-hidden">
        {ctx.hero_image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={ctx.hero_image}
            alt=""
            width={IMAGE_SIZES.capa.width}
            height={IMAGE_SIZES.capa.height}
            className="absolute inset-0 -z-10 h-full w-full object-cover"
            decoding="async"
          />
        )}
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(28,25,23,0.78)_0%,rgba(28,25,23,0.9)_100%)]" />
        <div className="mx-auto max-w-lg px-5 pb-20 pt-12 text-center text-white">
          <CalendarHeart className="mx-auto h-8 w-8 text-[#F2C078]" />
          <p className="mt-4 text-sm text-stone-300">{ctx.business_name}</p>
          <h1 className="mt-1 text-3xl leading-tight md:text-4xl">Obrigado, {ctx.first_name}!</h1>
          <p className="mt-3 leading-relaxed text-stone-300">
            {ctx.service_name} com {ctx.professional_name}
          </p>
        </div>
      </header>

      <main className="mx-auto -mt-8 max-w-lg px-4 pb-12">
        <div className="rounded-2xl border bg-card p-6 shadow-sm md:p-8">
          <div className="text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-green-600" />
            <h2 className="mt-4 text-2xl">{ctx.already_reviewed ? "Você já avaliou este atendimento" : "Foi um prazer atender você"}</h2>
            <p className="mt-2 text-muted-foreground">Obrigado pelo carinho!</p>
            <Button asChild variant="outline" className="mt-6 h-11">
              <Link href={`/v/${ctx.slug}`} data-testid="link-avaliar-vitrine">Ver a vitrine</Link>
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
}