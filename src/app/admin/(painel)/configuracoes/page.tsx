import { Ajuda } from "@/components/ajuda";
import { getOnboarding } from "@/lib/onboarding";
import { ReviewOnboardingLink } from "@/components/admin/configuracoes/review-onboarding-link";
import { SettingsHashRedirect } from "@/components/admin/configuracoes/settings-hash-redirect";
import { FunctionCard, FunctionGrid } from "@/components/admin/function-card";
import { RoutineCards, TeamAccountCards } from "@/components/admin/hub-cards";
import { PET_NICHE_ID } from "@/lib/pets";
import { SETTINGS_GROUPS, loadSettings } from "./sections";

export const dynamic = "force-dynamic";

// Configurações (reorganização, etapa 3): tudo em cards. Rotina e Equipe e conta levam às telas que
// saíram do menu; as seções do espaço abrem em /admin/configuracoes/<seção>.
export default async function ConfiguracoesPage() {
  const { business, role, b, plan, sections } = await loadSettings();

  // "Rever configuração inicial" só quando o cartão do Início teria algo a mostrar
  const onboarding = role === "viewer" || !plan.internal ? await getOnboarding(business as never, plan) : null;
  const canReviewOnboarding = !!onboarding && onboarding.doneCount < onboarding.total;

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 md:space-y-8 md:p-8">
      <SettingsHashRedirect ids={sections.map((s) => s.id)} />
      <header className="text-center">
        <h1 className="text-3xl md:text-4xl">Configurações <Ajuda id="configuracoes" className="-ml-2" /></h1>
        <p className="mt-1 text-sm text-muted-foreground">Como seu espaço aparece na vitrine e como os clientes agendam.</p>
        {canReviewOnboarding && <ReviewOnboardingLink />}
      </header>

      {role !== "owner" && (
        <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-center text-sm text-amber-900">
          Você pode ver as configurações, mas só o dono do espaço consegue salvar alterações.
        </p>
      )}

      {SETTINGS_GROUPS.map((g) => (
        <FunctionGrid key={g.id} title={g.title} testId={`grupo-config-${g.id}`}>
          {sections
            .filter((s) => s.group === g.id)
            .map((s) => (
              <FunctionCard
                key={s.id}
                href={`/admin/configuracoes/${s.id}`}
                icon={s.icon}
                title={s.title}
                hint={s.summary}
                lockedLabel={s.lockedLabel}
                testId={`card-config-${s.id}`}
              />
            ))}
        </FunctionGrid>
      ))}

      <RoutineCards role={role} kind={plan.accessKind} petMode={b.subcategory === PET_NICHE_ID} />
      <TeamAccountCards role={role} />
    </main>
  );
}
