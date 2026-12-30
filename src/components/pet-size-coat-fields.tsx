"use client";

// 90: Porte* e Tipo de pelagem* (obrigatórios). Usado no painel (ficha do pet, Novo agendamento) e na vitrine.
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PET_COAT_TYPES, PET_SIZES } from "@/lib/pets";

/** Porte* e Tipo de pelagem* lado a lado (sem "Não informado") */
export function PetSizeCoatFields({
  size,
  coatType,
  onSize,
  onCoatType,
  idPrefix,
}: {
  size: string;
  coatType: string;
  onSize: (v: string) => void;
  onCoatType: (v: string) => void;
  /** prefixo dos ids e data-testid (ex.: "nb-pet-novo") */
  idPrefix: string;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-porte`}>Porte *</Label>
        <Select value={size || undefined} onValueChange={onSize}>
          <SelectTrigger id={`${idPrefix}-porte`} className="h-11" data-testid={`${idPrefix}-porte`}>
            <SelectValue placeholder="Escolha o porte" />
          </SelectTrigger>
          <SelectContent>
            {PET_SIZES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-pelagem`}>Tipo de pelagem *</Label>
        <Select value={coatType || undefined} onValueChange={onCoatType}>
          <SelectTrigger id={`${idPrefix}-pelagem`} className="h-11" data-testid={`${idPrefix}-pelagem`}>
            <SelectValue placeholder="Escolha a pelagem" />
          </SelectTrigger>
          <SelectContent>
            {PET_COAT_TYPES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
