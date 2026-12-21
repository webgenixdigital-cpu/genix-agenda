import { Ajuda } from "@/components/ajuda";
import { RoutineCards } from "@/components/admin/hub-cards";
import { getAdminContext } from "@/lib/admin";
import { PET_NICHE_ID } from "@/lib/pets";
import { getPlanContext } from "@/lib/plan";

export const dynamic = "force-dynamic";

// Rotina (reorganização, etapa 2): grupo da recepção e do profissional, que não têm Configurações.
// Cada card leva à tela de sempre; a permissão continua em cada tela e no banco.
export default async function RotinaPage() {
  const { business, role } = await getAdminContext();
  const plan = await getPlanContext(business.id);
  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
      <header className="text-center">
        <h1 className="text-3xl md:text-4xl">Rotina <Ajuda id="rotina" className="-ml-2" /></h1>
        <p className="mt-1 text-sm text-muted-foreground">Lembretes, bloqueios e o que se repete no dia a dia.</p>
      </header>
      <RoutineCards role={role} kind={plan.accessKind} petMode={business.subcategory === PET_NICHE_ID} />
    </main>
  );
}
