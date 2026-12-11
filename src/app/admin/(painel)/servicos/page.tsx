import { Ajuda } from "@/components/ajuda";
import { createClient } from "@/lib/supabase/server";
import { requireRoles } from "@/lib/admin";
import { allows, getPlanContext } from "@/lib/plan";
import { ServicesManager } from "@/components/admin/servicos/services-manager";
import { PackageTemplates } from "@/components/admin/servicos/package-templates";
import { CombosManager, type ComboRow } from "@/components/admin/servicos/combos-manager";
import { LockedFeatureCard } from "@/components/admin/locked-feature";
import { PET_NICHE_ID } from "@/lib/pets";
import type { PetCostCell, PetPriceCell } from "@/lib/pet-price";

export const dynamic = "force-dynamic";

type PetRow = { service_id: string; size: string; coat_key: string | null; price: number | string | null; duration_min: number | null };
type TemplateRow = {
  id: string;
  name: string;
  price: number | string;
  validity_days: number | null;
  active: boolean;
  auto_renew: boolean;
  pet_size?: PetCostCell["size"] | null;
  pet_coat?: PetCostCell["coat_key"];
  package_template_items: { service_id: string; sessions: number; position: number }[] | null;
};
type PetCostRow = { service_id: string; size: string; coat_key: string | null; cost: number | string };

export default async function ServicosPage() {
  const { business } = await requireRoles(["owner", "viewer"]);
  const supabase = createClient();

  const isPet = business.subcategory === PET_NICHE_ID;
  const [{ data }, { data: templates }, { data: comboItems }, plan, { data: costRows }, { data: petRows }, { data: petCostRows }] = await Promise.all([
    supabase
      .from("services")
      .select("id, kind, name, description, category, price, duration_min, return_after_days, grooming, active, bookable_online, show_in_catalog, sort_order")
      .eq("business_id", business.id)
      .order("active", { ascending: false })
      .order("sort_order"),
    supabase
      .from("package_templates")
      // 89: “Para qual porte” só no pet (as colunas vêm da migration 89)
      .select(`id, name, price, validity_days, active, auto_renew, ${isPet ? "pet_size, pet_coat, " : ""}package_template_items(service_id, sessions, position)`)
      .eq("business_id", business.id)
      .order("active", { ascending: false })
      .order("sort_order"),
    supabase.from("combo_items").select("combo_id, service_id, position").eq("business_id", business.id).order("position"),
    getPlanContext(business.id),
    // 69: custo direto (só a matriz e a demo leem; antes da migration, vem vazio)
    supabase.from("service_costs").select("service_id, cost_material, cost_other, cost_override").eq("business_id", business.id),
    // pet: preços por porte × pelagem (71)
    isPet
      ? supabase.from("service_pet_prices").select("service_id, size, coat_key, price, duration_min").eq("business_id", business.id)
      : Promise.resolve({ data: [] as PetRow[] }),
    // 88: custo por porte × pelagem (só a matriz e a demo leem; antes da migration, vem vazio)
    isPet
      ? supabase.from("service_pet_costs").select("service_id, size, coat_key, cost").eq("business_id", business.id)
      : Promise.resolve({ data: [] as PetCostRow[] }),
  ]);
  const petById = new Map<string, PetPriceCell[]>();
  for (const r of (petRows ?? []) as PetRow[]) {
    petById.set(r.service_id, [
      ...(petById.get(r.service_id) ?? []),
      {
        size: r.size as PetPriceCell["size"],
        coat_key: r.coat_key as PetPriceCell["coat_key"],
        price: r.price == null ? null : Number(r.price),
        duration_min: r.duration_min ?? null,
      },
    ]);
  }
  const petCostById = new Map<string, PetCostCell[]>();
  for (const r of (petCostRows ?? []) as PetCostRow[]) {
    petCostById.set(r.service_id, [
      ...(petCostById.get(r.service_id) ?? []),
      { size: r.size as PetCostCell["size"], coat_key: r.coat_key as PetCostCell["coat_key"], cost: Number(r.cost) },
    ]);
  }
  const costAllowed = allows(plan, "basico");
  type CostRow = { service_id: string; cost_material: number | null; cost_other: number | null; cost_override: number | null };
  const costById = new Map(((costRows ?? []) as CostRow[]).map((c) => [c.service_id, c]));
  const n = (v: number | string | null | undefined) => (v == null ? null : Number(v));
  const all = (data ?? []).map((s) => {
    const c = costById.get(s.id);
    return {
      ...s, price: Number(s.price), cost_material: n(c?.cost_material), cost_other: n(c?.cost_other), cost_override: n(c?.cost_override),
      ...(isPet ? { pet_prices: petById.get(s.id) ?? [], pet_costs: petCostById.get(s.id) ?? [] } : {}),
    };
  });
  const directCost = (s: { cost_material: number | null; cost_other: number | null }) =>
    s.cost_material == null && s.cost_other == null ? null : (s.cost_material ?? 0) + (s.cost_other ?? 0);
  // combos (32_combos) ficam numa seção própria; a lista e os pacotes são só de serviços
  const services = all.filter((s) => s.kind !== "combo");
  const combos: ComboRow[] = all
    .filter((s) => s.kind === "combo")
    .map((c) => ({
      ...c,
      serviceIds: (comboItems ?? []).filter((i) => i.combo_id === c.id).map((i) => i.service_id as string),
    }));

  return (
    <main className="mx-auto max-w-4xl space-y-8 p-4 md:p-8">
      <header className="text-center">
        <h1 className="text-3xl md:text-4xl">Serviços <Ajuda id="servicos" className="-ml-2" /></h1>
        <p className="mx-auto mt-1 max-w-lg text-sm text-muted-foreground">
          O que você oferece, com preço e duração. A duração define quanto tempo o horário ocupa na agenda.
        </p>
      </header>
      <ServicesManager services={services} costAllowed={costAllowed} />

      {allows(plan, "profissional") ? (
        <CombosManager
          combos={combos}
          costAllowed={costAllowed}
          services={services.map((s) => ({ id: s.id, name: s.name, price: s.price, duration_min: s.duration_min, active: s.active, cost: directCost(s) }))}
        />
      ) : (
        <LockedFeatureCard feature="combos" />
      )}

      {allows(plan, "profissional") ? (
        <PackageTemplates
          templates={((templates ?? []) as unknown as TemplateRow[]).map(({ package_template_items: items, ...t }) => ({
            ...t,
            price: Number(t.price),
            items: [...(items ?? [])]
              .sort((a, b) => a.position - b.position)
              .map((i) => ({ service_id: i.service_id as string, sessions: i.sessions })),
          }))}
          services={services
            .filter((s) => s.active)
            .map((s) => ({ id: s.id, name: s.name, price: s.price, pet_prices: "pet_prices" in s ? s.pet_prices : undefined }))}
          renewEnabled={!!(business as { package_auto_renew?: boolean }).package_auto_renew}
        />
      ) : (
        <LockedFeatureCard feature="pacotes" />
      )}
    </main>
  );
}
