import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Ajuda } from "@/components/ajuda";
import { requireRoles } from "@/lib/admin";
import { createClient } from "@/lib/supabase/server";
import { PET_NICHE_ID } from "@/lib/pets";
import { PetsIncompleteList, type IncompletePet } from "@/components/admin/clientes/pets-incomplete-list";

// 90: pets sem porte ou sem pelagem (cadastros antigos/importados), para completar em sequência
export default async function PetsIncompletosPage() {
  const { business, role } = await requireRoles(["owner", "reception", "viewer"]);
  if (business.subcategory !== PET_NICHE_ID) notFound();
  const supabase = createClient();
  const { data } = await supabase
    .from("pets")
    .select("id, name, species, breed, size, weight_kg, coat_type, customer_id, customers(name)")
    .eq("business_id", business.id)
    .eq("active", true)
    .or("size.is.null,coat_type.is.null")
    .order("name")
    .limit(3000);

  type Row = Omit<IncompletePet, "tutor"> & { customers: { name: string } | { name: string }[] | null };
  const pets: IncompletePet[] = ((data ?? []) as unknown as Row[])
    .map(({ customers, ...p }) => ({
      ...p,
      tutor: (Array.isArray(customers) ? customers[0]?.name : customers?.name) ?? "",
    }))
    .sort((a, b) => a.tutor.localeCompare(b.tutor, "pt-BR") || a.name.localeCompare(b.name, "pt-BR"));

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 md:p-8">
      <Link
        href="/admin/clientes"
        className="tap-target inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        data-testid="link-voltar-clientes"
      >
        <ArrowLeft className="h-4 w-4" /> Clientes
      </Link>
      <header>
        <h1 className="text-3xl md:text-4xl">
          Pets com cadastro incompleto <Ajuda id="pets-incompletos" className="-ml-2" />
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Porte e pelagem definem o valor e o tempo de cada serviço. Complete aqui, um depois do outro.
        </p>
      </header>
      <PetsIncompleteList pets={pets} canEdit={role !== "viewer"} canDelete={role === "owner"} />
    </main>
  );
}
