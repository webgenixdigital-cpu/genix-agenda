"use client";

// 90: bloco "Complete o cadastro" para pet antigo sem porte ou pelagem (Novo agendamento e Vender pacote).
import { useEffect, useState, useTransition } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { completePet } from "@/app/admin/(painel)/clientes/pet-actions";
import { Ajuda } from "@/components/ajuda";
import { Button } from "@/components/ui/button";
import { PetSizeCoatFields } from "@/components/pet-size-coat-fields";
import { petSizeCoatProblem } from "@/lib/pets";

export { PetSizeCoatFields };

/** Pet sem porte ou pelagem: pede os 2 campos e grava na ficha antes de seguir */
export function PetCompleteBlock({
  pet,
  onDone,
}: {
  pet: { id: string; name: string; size?: string | null; coat_type?: string | null };
  onDone: (size: string, coatType: string) => void;
}) {
  const [size, setSize] = useState(pet.size ?? "");
  const [coatType, setCoatType] = useState(pet.coat_type ?? "");
  const [pending, start] = useTransition();
  useEffect(() => {
    setSize(pet.size ?? "");
    setCoatType(pet.coat_type ?? "");
  }, [pet.id, pet.size, pet.coat_type]);

  function save() {
    const problem = petSizeCoatProblem(size, coatType);
    if (problem) {
      toast.error(problem);
      return;
    }
    start(async () => {
      const r = await completePet(pet.id, size, coatType);
      if (!r) return; // demonstração
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(`Cadastro de ${pet.name} completo`);
      onDone(r.size, r.coatType);
    });
  }

  return (
    <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-3" data-testid={`completar-pet-${pet.id}`}>
      <p className="flex items-start gap-1.5 text-sm text-amber-900">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Complete o cadastro de <strong>{pet.name}</strong>: o porte e a pelagem definem o valor e o tempo do serviço.
        </span>
        <Ajuda id="porte-obrigatorio" className="-my-2 ml-auto" />
      </p>
      <PetSizeCoatFields size={size} coatType={coatType} onSize={setSize} onCoatType={setCoatType} idPrefix={`completar-pet-${pet.id}`} />
      <Button type="button" className="h-11 w-full" disabled={pending} onClick={save} data-testid="btn-completar-pet">
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar na ficha e continuar"}
      </Button>
    </div>
  );
}
