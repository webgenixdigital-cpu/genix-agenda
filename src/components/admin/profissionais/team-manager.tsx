"use client";

import { useState, useTransition } from "react";
import { useConfirm } from "@/components/use-confirm";
import Link from "next/link";
import { Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteProfessional, toggleProfessional } from "@/app/admin/(painel)/profissionais/actions";
import { ProfessionalDialog, type EditablePro } from "@/components/admin/profissionais/professional-dialog";
import { ProAccess, type AccessInfo } from "@/components/admin/profissionais/team-access";
import { confirmTeamBilling } from "@/components/admin/profissionais/billing-confirm";
import { Button } from "@/components/ui/button";
import { PanelCard } from "@/components/ui/panel-card";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

type Row = EditablePro & { active: boolean; user_id?: string | null };
type ServiceOption = { id: string; name: string; category: string | null };

export function TeamManager({
  team,
  services,
  canAddMore = true,
  access = {},
  ownerUserId,
  canInvite = false,
  partnerSalon = false,
  businessId,
  readOnly = false,
  teamFeatures = true,
}: {
  team: Row[];
  services: ServiceOption[];
  /** plano Grátis com 1 profissional ativo = false */
  canAddMore?: boolean;
  /** acessos por id do profissional */
  access?: Record<string, AccessInfo>;
  ownerUserId?: string;
  canInvite?: boolean;
  /** espaço usa salão-parceiro: mostra a opção "parceiro" */
  partnerSalon?: boolean;
  businessId: string;
  /** demonstração: envio de foto abre o convite */
  readOnly?: boolean;
  /** plano Equipe: comissão e salão-parceiro no cadastro */
  teamFeatures?: boolean;
}) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<EditablePro | null>(null);
  const [pending, start] = useTransition();
  const [ask, confirmDialog] = useConfirm();

  const serviceName = (id: string) => services.find((s) => s.id === id)?.name;

  function toggle(p: Row, active: boolean) {
    start(async () => {
      const billing = await confirmTeamBilling(active ? 1 : -1, ask);
      if (!billing?.proceed) return;
      const r = await toggleProfessional(p.id, active, billing.ack);
      if (!r) return; // demonstração: o servidor redirecionou
      if (r.ok) toast.success(active ? `${p.name} está ativo` : `${p.name} foi desativado`);
      else toast.error(r.error);
    });
  }

  async function remove(p: Row) {
    if (!(await ask(`Excluir ${p.name}?`, { title: "Excluir profissional", confirmLabel: "Excluir", destructive: true, testId: "confirmar-excluir-profissional" }))) return;
    start(async () => {
      if (p.active) {
        const billing = await confirmTeamBilling(-1, ask);
        if (!billing?.proceed) return;
      }
      const r = await deleteProfessional(p.id);
      if (!r) return; // demonstração: o servidor redirecionou
      if (r.ok) toast.success("Profissional excluído");
      else toast.error(r.error);
    });
  }

  return (
    <>
      {confirmDialog}
      <div className="flex justify-end">
        {canAddMore ? (
          <Button
            className="h-11"
            onClick={() => {
              setEditing(null);
              setDialogOpen(true);
            }}
            data-testid="btn-novo-profissional"
          >
            <Plus className="mr-1.5 h-4 w-4" /> Novo profissional
          </Button>
        ) : (
          <Button asChild variant="outline" className="h-11" data-testid="btn-equipe-completo">
            <Link href="/admin/assinatura">
              <Lock className="mr-1.5 h-4 w-4" /> Mais profissionais no plano Equipe
            </Link>
          </Button>
        )}
      </div>

      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {team.map((p) => (
          <PanelCard
            key={p.id}
            as="li"
            headingLevel={3}
            title={p.active ? p.name : `${p.name} (inativo)`}
            className={cn("flex flex-col", !p.active && "bg-stone-50")}
            bodyClassName="flex flex-1 flex-col p-5"
            data-testid={`profissional-${p.id}`}
            actions={
              <Button
                variant="band"
                size="sm"
                className="w-9 border-0 px-0"
                aria-label={`Editar ${p.name}`}
                onClick={() => {
                  setEditing(p);
                  setDialogOpen(true);
                }}
                data-testid={`btn-editar-profissional-${p.id}`}
              >
                <Pencil />
              </Button>
            }
          >
            <div className="flex items-start gap-4">
              <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full bg-secondary font-heading text-xl text-primary">
                {p.photo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.photo_url} alt={p.name} className="h-full w-full object-cover" />
                ) : (
                  p.name.charAt(0)
                )}
              </div>
              <div className="min-w-0 flex-1">
                {p.role && <p className="text-sm text-primary">{p.role}</p>}
                {p.commission_pct > 0 && (
                  <p className="text-xs text-muted-foreground">Comissão de {String(p.commission_pct).replace(".", ",")}%</p>
                )}
                {partnerSalon && p.is_partner && (
                  <span className="mt-1 inline-block rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-primary" data-testid={`selo-parceiro-${p.id}`}>
                    Parceiro
                  </span>
                )}
              </div>
            </div>

            <p className="mt-3 text-sm text-muted-foreground">
              {p.serviceIds.length === 0
                ? "Faz todos os serviços"
                : `Faz: ${p.serviceIds.map(serviceName).filter(Boolean).join(", ")}`}
            </p>

            <div className="mt-3 border-t pt-3">
              <ProAccess
                professionalId={p.id}
                professionalName={p.name}
                info={access[p.id]}
                isOwner={!!ownerUserId && p.user_id === ownerUserId}
                canInvite={canInvite && p.active}
              />
            </div>

            <div className="mt-auto flex items-center justify-between border-t pt-3">
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <Switch checked={p.active} disabled={pending} onCheckedChange={(v) => toggle(p, v)} data-testid={`switch-profissional-${p.id}`} />
                {p.active ? "Ativo" : "Inativo"}
              </label>
              <Button
                variant="ghost"
                size="sm"
                className="h-10 text-muted-foreground hover:bg-red-50 hover:text-destructive"
                disabled={pending}
                onClick={() => remove(p)}
                data-testid={`btn-excluir-profissional-${p.id}`}
              >
                <Trash2 className="mr-1.5 h-4 w-4" /> Excluir
              </Button>
            </div>
          </PanelCard>
        ))}
      </ul>

      <ProfessionalDialog open={dialogOpen} onOpenChange={setDialogOpen} pro={editing} services={services} partnerSalon={partnerSalon}
        businessId={businessId} readOnly={readOnly} teamFeatures={teamFeatures} />
    </>
  );
}
