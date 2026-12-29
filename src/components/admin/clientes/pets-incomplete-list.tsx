"use client";

// 90: lista dos pets sem porte ou sem pelagem. Cada linha salva sozinha (completePet)
// e some da lista; o porte já vem sugerido pelo peso quando existe.
// “Excluir” (só a matriz): removeIncompletePet apaga ou, com histórico, arquiva.
import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Check, Loader2, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { canRemoveTutorToo, completePet, removeIncompletePet } from "@/app/admin/(painel)/clientes/pet-actions";
import { usePlanFlags } from "@/components/admin/plan-flags";
import { useConfirm } from "@/components/use-confirm";
import { PetSizeCoatFields } from "@/components/pet-size-coat-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { petHref, petSizeCoatProblem, petSizeFromWeight } from "@/lib/pets";

export type IncompletePet = {
  id: string;
  name: string;
  species: string;
  breed: string | null;
  size: string | null;
  weight_kg: number | null;
  coat_type: string | null;
  customer_id: string;
  tutor: string;
};

const PAGE = 30;
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function PetsIncompleteList({
  pets,
  canEdit,
  canDelete,
}: {
  pets: IncompletePet[];
  canEdit: boolean;
  canDelete: boolean;
}) {
  const { readOnly } = usePlanFlags();
  const [ask, confirmDialog] = useConfirm();
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const [removing, startRemove] = useTransition();
  const [checking, setChecking] = useState(false);
  const withTutor = useRef(false);
  const [done, setDone] = useState<Set<string>>(() => new Set());
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);

  const left = useMemo(() => pets.filter((p) => !done.has(p.id) && !removed.has(p.id)), [pets, done, removed]);
  const shown = useMemo(() => {
    const t = norm(q.trim());
    return t ? left.filter((p) => norm(`${p.name} ${p.tutor} ${p.breed ?? ""}`).includes(t)) : left;
  }, [left, q]);

  async function remove(p: IncompletePet) {
    setChecking(true);
    const offerTutor = await canRemoveTutorToo(p.id).catch(() => false);
    setChecking(false);
    withTutor.current = false; // a caixinha começa sempre desmarcada
    const yes = await ask(
      offerTutor ? (
        <>
          {`${p.name} nunca teve atendimento nem pacote: o cadastro é apagado de vez.`}
          <label className="mt-3 flex min-h-11 items-center gap-3 rounded-lg bg-secondary p-3 text-left text-foreground">
            <input
              type="checkbox"
              className="h-5 w-5 shrink-0 accent-primary"
              onChange={(e) => {
                withTutor.current = e.target.checked;
              }}
              data-testid="check-excluir-tutor-junto"
            />
            <span>Excluir também o tutor {p.tutor}, com nome e telefone. Não dá para desfazer.</span>
          </label>
        </>
      ) : (
        `${p.name} sai da lista e não aparece mais para agendar. Se já teve atendimento ou pacote, o histórico fica guardado. Se não teve, o cadastro é apagado de vez.\n\nO cadastro do tutor (${p.tutor}) continua em Clientes.`
      ),
      { title: `Excluir ${p.name}?`, confirmLabel: "Excluir", destructive: true, testId: "confirmar-excluir-pet-incompleto" }
    );
    if (!yes) return;
    const tutorToo = offerTutor && withTutor.current;
    startRemove(async () => {
      const r = await removeIncompletePet(p.id, tutorToo);
      if (!r) return; // demonstração: o servidor redirecionou
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(
        r.mode === "com_tutor"
          ? `${p.name} e o tutor ${p.tutor} foram excluídos`
          : r.mode === "arquivado"
            ? `${p.name} saiu da lista; o histórico foi guardado`
            : `${p.name} excluído`
      );
      setRemoved((d) => new Set(d).add(p.id));
    });
  }

  if (pets.length === 0 || left.length === 0) {
    return (
      <p className="rounded-2xl border bg-card p-6 text-center text-sm" data-testid="pets-incompletos-vazio">
        <Check className="mx-auto mb-2 h-6 w-6 text-primary" />
        Todos os pets ativos estão com porte e pelagem.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm" data-testid="pets-incompletos-total">
          Faltam <strong>{left.length}</strong> {left.length === 1 ? "pet" : "pets"}
          {done.size > 0 && <span className="text-muted-foreground"> · {done.size} completados agora</span>}
          {removed.size > 0 && <span className="text-muted-foreground"> · {removed.size} excluídos agora</span>}
        </p>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setLimit(PAGE);
            }}
            placeholder="Pet, tutor ou raça"
            className="h-11 bg-white pl-9"
            data-testid="input-busca-pet-incompleto"
          />
        </div>
      </div>

      <ul className="space-y-3">
        {shown.slice(0, limit).map((p) => (
          <PetRow
            key={p.id}
            pet={p}
            canEdit={canEdit}
            onDone={() => setDone((d) => new Set(d).add(p.id))}
            onRemove={canDelete && !readOnly ? () => remove(p) : undefined}
            removing={removing || checking}
          />
        ))}
      </ul>

      {shown.length > limit && (
        <Button variant="outline" className="h-11 w-full" onClick={() => setLimit((l) => l + PAGE)} data-testid="btn-mais-pets-incompletos">
          Mostrar mais ({shown.length - limit} restantes)
        </Button>
      )}
      {shown.length === 0 && <p className="text-center text-sm text-muted-foreground">Nenhum pet encontrado com essa busca.</p>}
      {confirmDialog}
    </div>
  );
}

function PetRow({
  pet,
  canEdit,
  onDone,
  onRemove,
  removing,
}: {
  pet: IncompletePet;
  canEdit: boolean;
  onDone: () => void;
  onRemove?: () => void;
  removing: boolean;
}) {
  const [size, setSize] = useState(pet.size ?? petSizeFromWeight(pet.weight_kg));
  const [coat, setCoat] = useState(pet.coat_type ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ready = !petSizeCoatProblem(size, coat);

  function save() {
    const problem = petSizeCoatProblem(size, coat);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    start(async () => {
      const r = await completePet(pet.id, size, coat);
      if (!r) return; // demonstração: o servidor redirecionou
      if (!r.ok) {
        setError(r.error);
        return;
      }
      toast.success(`${pet.name} completo`);
      onDone();
    });
  }

  const extra = [pet.breed, pet.weight_kg ? `${String(pet.weight_kg).replace(".", ",")} kg` : null].filter(Boolean).join(" · ");
  return (
    <li className="rounded-2xl border bg-card p-4" data-testid={`pet-incompleto-${pet.id}`}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3">
        <Link href={petHref(pet.customer_id, pet.id)} className="font-medium hover:underline" data-testid={`link-pet-incompleto-${pet.id}`}>
          {pet.name}
        </Link>
        <span className="text-sm text-muted-foreground">Tutor: {pet.tutor}</span>
        {extra && <span className="w-full text-xs text-muted-foreground">{extra}</span>}
      </div>
      {canEdit ? (
        <div className="space-y-3">
          <PetSizeCoatFields size={size} coatType={coat} onSize={setSize} onCoatType={setCoat} idPrefix={`pi-${pet.id}`} />
          {error && <p className="rounded-lg bg-red-50 p-2 text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button className="h-11 flex-1 sm:flex-none" disabled={pending || removing || !ready} onClick={save} data-testid={`btn-salvar-pet-incompleto-${pet.id}`}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar"}
            </Button>
            {onRemove && (
              <Button
                type="button"
                variant="outline"
                className="h-11 flex-1 text-destructive sm:flex-none"
                disabled={pending || removing}
                onClick={onRemove}
                aria-label={`Excluir ${pet.name}`}
                data-testid={`btn-excluir-pet-incompleto-${pet.id}`}
              >
                <Trash2 className="mr-1.5 h-4 w-4" /> Excluir
              </Button>
            )}
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Porte: {pet.size ?? "—"} · Pelagem: {pet.coat_type ?? "—"}</p>
      )}
    </li>
  );
}
