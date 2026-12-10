"use client";

import { useState, useTransition } from "react";
import { useConfirm } from "@/components/use-confirm";
import { Pencil, Plus, Scissors, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteService, toggleService } from "@/app/admin/(painel)/servicos/actions";
import { ServiceDialog, type EditableService } from "@/components/admin/servicos/service-dialog";
import { Button } from "@/components/ui/button";
import { PanelCard } from "@/components/ui/panel-card";
import { Switch } from "@/components/ui/switch";
import { brl, duration } from "@/lib/format";
import { variantRange } from "@/lib/pet-price";
import { cn } from "@/lib/utils";

type Row = EditableService & { active: boolean; bookable_online: boolean; show_in_catalog: boolean };

export function ServicesManager({ services, costAllowed = false }: { services: Row[]; costAllowed?: boolean }) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<EditableService | null>(null);
  const [pending, start] = useTransition();
  const [ask, confirmDialog] = useConfirm();

  const categories = Array.from(new Set(services.map((s) => s.category).filter(Boolean))) as string[];
  const groups = services.reduce<Record<string, Row[]>>((acc, s) => {
    (acc[s.category ?? "Sem categoria"] ??= []).push(s);
    return acc;
  }, {});

  function toggle(id: string, field: "active" | "bookable_online" | "show_in_catalog", value: boolean) {
    start(async () => {
      const r = await toggleService(id, field, value);
      if (!r) return; // demonstração: o servidor redirecionou
      if (!r.ok) toast.error(r.error);
    });
  }

  async function remove(s: Row) {
    if (!(await ask(`Excluir "${s.name}"? Os agendamentos antigos continuam no histórico.`, { title: "Excluir serviço", confirmLabel: "Excluir", destructive: true, testId: "confirmar-excluir-servico" }))) return;
    start(async () => {
      const r = await deleteService(s.id);
      if (!r) return; // demonstração: o servidor redirecionou
      if (r.ok) toast.success("Serviço excluído");
      else toast.error(r.error);
    });
  }

  return (
    <>
      {confirmDialog}
      <div className="flex justify-end">
        <Button
          className="h-11"
          onClick={() => {
            setEditing(null);
            setDialogOpen(true);
          }}
          data-testid="btn-novo-servico"
        >
          <Plus className="mr-1.5 h-4 w-4" /> Novo serviço
        </Button>
      </div>

      {services.length === 0 && (
        <div className="rounded-2xl border border-dashed bg-white p-10 text-center">
          <p className="font-heading text-2xl">Nenhum serviço ainda</p>
          <p className="mt-2 text-muted-foreground">Cadastre o primeiro para começar a receber agendamentos.</p>
        </div>
      )}

      {Object.entries(groups).map(([category, list]) => (
        <PanelCard key={category} title={category} icon={Scissors} bodyClassName="p-0">
          <ul className="divide-y">
            {list.map((s) => (
              <li key={s.id} className={cn("p-4 md:p-5", !s.active && "bg-stone-50")} data-testid={`servico-${s.id}`}>
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className={cn("font-semibold", !s.active && "text-muted-foreground line-through")}>{s.name}</p>
                    <p className="text-sm">
                      <PriceLine price={s.price} dur={s.duration_min} cells={s.pet_prices} />
                      {s.return_after_days && (
                        <span className="text-muted-foreground"> · retorno em {s.return_after_days} dias</span>
                      )}
                    </p>
                    {costAllowed && (
                      <p className="mt-1 text-xs text-muted-foreground" data-testid={`custo-servico-${s.id}`}>
                        {s.cost_material == null && s.cost_other == null ? (
                          <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 font-semibold text-amber-900">Sem custo</span>
                        ) : (
                          <>Custo {brl((s.cost_material ?? 0) + (s.cost_other ?? 0))} · sobra {brl(s.price - (s.cost_material ?? 0) - (s.cost_other ?? 0))}</>
                        )}
                      </p>
                    )}
                    {s.description && <p className="mt-1 text-sm text-muted-foreground">{s.description}</p>}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-11 w-11"
                    aria-label={`Editar ${s.name}`}
                    onClick={() => {
                      setEditing(s);
                      setDialogOpen(true);
                    }}
                    data-testid={`btn-editar-servico-${s.id}`}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-11 w-11 text-muted-foreground hover:bg-red-50 hover:text-destructive"
                    aria-label={`Excluir ${s.name}`}
                    disabled={pending}
                    onClick={() => remove(s)}
                    data-testid={`btn-excluir-servico-${s.id}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>

                <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 border-t pt-3 text-sm">
                  <Toggle label="Ativo" checked={s.active} onChange={(v) => toggle(s.id, "active", v)} testId={`switch-ativo-${s.id}`} />
                  <Toggle
                    label="Agendamento online"
                    checked={s.bookable_online}
                    disabled={!s.active}
                    onChange={(v) => toggle(s.id, "bookable_online", v)}
                    testId={`switch-online-${s.id}`}
                  />
                  <Toggle
                    label="No catálogo"
                    checked={s.show_in_catalog}
                    disabled={!s.active}
                    onChange={(v) => toggle(s.id, "show_in_catalog", v)}
                    testId={`switch-catalogo-${s.id}`}
                  />
                </div>
              </li>
            ))}
          </ul>
        </PanelCard>
      ))}

      <ServiceDialog open={dialogOpen} onOpenChange={setDialogOpen} service={editing} categories={categories} costAllowed={costAllowed} />
    </>
  );
}

function Toggle(props: { label: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; testId: string }) {
  return (
    <label className={cn("flex min-h-8 cursor-pointer items-center gap-2", props.disabled && "cursor-not-allowed opacity-50")}>
      <Switch checked={props.checked} disabled={props.disabled} onCheckedChange={props.onChange} data-testid={props.testId} />
      {props.label}
    </label>
  );
}

/** 89: com opções por porte e pelagem, mostra a faixa (“a partir de” quando o valor normal é 0) */
function PriceLine({ price, dur, cells }: { price: number; dur: number; cells?: EditableService["pet_prices"] }) {
  const r = variantRange(price, dur, cells);
  if (!r) {
    return (
      <>
        <strong>{brl(price)}</strong>
        <span className="text-muted-foreground"> · {duration(dur)}</span>
      </>
    );
  }
  const n = cells?.length ?? 0;
  return (
    <>
      <strong>
        {r.minPrice === r.maxPrice ? brl(r.minPrice) : price === 0 ? `a partir de ${brl(r.minPrice)}` : `${brl(r.minPrice)} a ${brl(r.maxPrice)}`}
      </strong>
      <span className="text-muted-foreground">
        {" · "}
        {r.minDur === r.maxDur ? duration(r.minDur) : `${duration(r.minDur)} a ${duration(r.maxDur)}`}
        {" · "}
        {n} {n === 1 ? "opção" : "opções"} por porte
      </span>
    </>
  );
}
