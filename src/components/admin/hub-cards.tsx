import { BellRing, CalendarOff, Car, CreditCard, Users } from "lucide-react";
import { FunctionCard, FunctionGrid } from "@/components/admin/function-card";
import type { NavRole } from "@/components/admin/nav-config";
import { lockLabelFor, type PlanKind } from "@/lib/plan-features";

// Grupos de cards das telas que saíram do menu (reorganização, etapa 2). A permissão de verdade continua
// em cada tela (requireRoles) e no banco; aqui só não mostramos o que o papel não abre.

type Opts = { role: NavRole; kind: PlanKind; petMode: boolean };

/** Rotina: Lembretes, Bloqueios e Leva e traz (pet; sem o profissional) */
export function RoutineCards({ role, kind, petMode }: Opts) {
  return (
    <FunctionGrid title="Rotina" testId="grupo-rotina">
      <FunctionCard
        href="/admin/lembretes"
        icon={BellRing}
        title="Lembretes"
        hint="Fila da véspera e retornos"
        lockedLabel={lockLabelFor(kind, "/admin/lembretes")}
      />
      <FunctionCard
        href="/admin/bloqueios"
        icon={CalendarOff}
        title="Bloqueios"
        hint="Almoço, folgas, férias e feriados"
        lockedLabel={lockLabelFor(kind, "/admin/bloqueios")}
      />
      {petMode && role !== "staff" && (
        <FunctionCard href="/admin/leva-e-traz" icon={Car} title="Leva e traz" hint="Buscas e entregas do dia" />
      )}
    </FunctionGrid>
  );
}

/** Equipe e conta (matriz; a demo vê a Equipe, a Assinatura é só da matriz) */
export function TeamAccountCards({ role }: { role: NavRole }) {
  return (
    <FunctionGrid title="Equipe e conta" testId="grupo-equipe-conta">
      <FunctionCard href="/admin/profissionais" icon={Users} title="Equipe" hint="Profissionais, horários e acessos" />
      {role === "owner" && (
        <FunctionCard href="/admin/assinatura" icon={CreditCard} title="Assinatura" hint="Plano, pagamento e Indique e ganhe" />
      )}
    </FunctionGrid>
  );
}
