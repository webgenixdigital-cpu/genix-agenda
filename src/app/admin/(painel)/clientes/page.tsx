import { Ajuda } from "@/components/ajuda";
import Link from "next/link";
import { ChevronRight, PawPrint, Search } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getAdminContext } from "@/lib/admin";
import { brl } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { customerSearchFilter } from "@/lib/customer-search";
import { PET_NICHE_ID, petsSuffix } from "@/lib/pets";
import { customerIdsByPetName, petNamesByCustomer } from "@/lib/pet-search";
import { CustomerDialog } from "@/components/admin/clientes/customer-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const dynamic = "force-dynamic";

type Props = { searchParams: { q?: string; novo?: string } };
type Summary = { customer_id: string; visits: number; last_visit: string | null; next_visit: string | null; total: number };

const br = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");

// ---------------------------------------------------------------------
// PARTE 1 — Dados (o banco já limita aos clientes que o papel pode ver)
// ---------------------------------------------------------------------
export default async function ClientesPage({ searchParams }: Props) {
  const { business, role } = await getAdminContext();
  const supabase = createClient();
  const q = (searchParams.q ?? "").replace(/[,()%]/g, " ").trim().slice(0, 60);
  const filter = customerSearchFilter(q, 4);

  let query = supabase.from("customers").select("id, name, phone, phone_country").eq("business_id", business.id).order("name").limit(300);
  if (filter) query = query.ilike(filter.column, filter.pattern);

  // 84: banho e tosa — o nome digitado também acha o tutor pelo nome do pet
  const isPet = business.subcategory === PET_NICHE_ID;
  const [{ data: customers }, { data: summary }, petOwnerIds] = await Promise.all([
    query,
    supabase.rpc("customer_summary", { bid: business.id }),
    isPet && filter?.column === "name" ? customerIdsByPetName(supabase, business.id, filter.pattern, 100) : Promise.resolve([] as string[]),
  ]);

  const stats = new Map(((summary ?? []) as Summary[]).map((s) => [s.customer_id, s]));
  let list = customers ?? [];
  const missing = petOwnerIds.filter((id) => !list.some((c) => c.id === id));
  if (missing.length) {
    const { data: byPet } = await supabase
      .from("customers").select("id, name, phone, phone_country").eq("business_id", business.id).in("id", missing);
    list = [...list, ...(byPet ?? [])].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }
  const pets = isPet ? await petNamesByCustomer(supabase, business.id, list.map((c) => c.id)) : null;
  const canCreate = role === "owner" || role === "reception";
  // 90: quantos pets ainda sem porte/pelagem (atalho para completar em sequência)
  const { count: incompletePets } =
    isPet && role !== "staff"
      ? await supabase.from("pets").select("id", { count: "exact", head: true })
          .eq("business_id", business.id).eq("active", true).or("size.is.null,coat_type.is.null")
      : { count: 0 };

  // -------------------------------------------------------------------
  // PARTE 2 — Página
  // -------------------------------------------------------------------
  return (
    <main className="mx-auto max-w-5xl space-y-8 p-4 md:p-8">
      <header className="flex flex-col items-center gap-4 text-center">
        <div>
          <h1 className="text-3xl md:text-4xl">Clientes <Ajuda id="clientes" className="-ml-2" /></h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {role === "staff" ? "Clientes que você já atendeu ou tem agendados." : "Todos os clientes que já agendaram no espaço."}
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {canCreate && <CustomerDialog autoOpen={searchParams.novo === "1"} />}
          {!!incompletePets && (
            <Button asChild variant="outline" className="h-11 border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100">
              <Link href="/admin/clientes/pets-incompletos" data-testid="link-pets-incompletos">
                <PawPrint className="mr-1.5 h-4 w-4" /> {incompletePets} {incompletePets === 1 ? "pet incompleto" : "pets incompletos"}
              </Link>
            </Button>
          )}
        </div>
      </header>

      <form action="/admin/clientes" className="flex max-w-md gap-2" role="search">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q} placeholder={isPet ? "Tutor, pet ou WhatsApp" : "Nome ou WhatsApp"} className="h-11 bg-white pl-9" data-testid="input-busca-cliente" />
        </div>
        <Button type="submit" variant="outline" className="h-11">Buscar</Button>
      </form>

      {list.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-white p-10 text-center">
          <p className="font-heading text-2xl">{q ? "Nenhum cliente encontrado" : "Nenhum cliente ainda"}</p>
          <p className="mt-2 text-muted-foreground">Os clientes entram aqui sozinhos a cada agendamento.</p>
        </div>
      ) : (
        <ul className="divide-y rounded-2xl border bg-card">
          {list.map((c) => {
            const s = stats.get(c.id);
            return (
              <li key={c.id}>
                <Link href={`/admin/clientes/${c.id}`} className="flex items-center gap-3 p-4 hover:bg-secondary/50 md:px-5" data-testid={`cliente-${c.id}`}>
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-secondary font-heading text-lg text-primary">
                    {c.name.charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate">
                      <span className="font-semibold">{c.name}</span>
                      {pets?.get(c.id)?.length ? <span className="text-muted-foreground">{petsSuffix(pets.get(c.id))}</span> : null}
                    </p>
                    <p className="text-sm text-muted-foreground">{formatPhone(c.phone, c.phone_country)}</p>
                  </div>
                  <div className="hidden text-right text-sm sm:block">
                    <p>{s?.visits ?? 0} {s?.visits === 1 ? "visita" : "visitas"} · {brl(s?.total ?? 0)}</p>
                    <p className="text-xs text-muted-foreground">
                      {s?.next_visit ? `Próximo: ${br(s.next_visit)}` : `Última: ${br(s?.last_visit ?? null)}`}
                    </p>
                  </div>
                  <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {list.length === 300 && <p className="text-center text-sm text-muted-foreground">Mostrando os 300 primeiros. Use a busca para encontrar outros.</p>}
    </main>
  );
}
