"use client";

// 85: campos do endereço do tutor (CEP, rua, número, complemento, bairro, referência).
// Usado na ficha do tutor, no Novo agendamento e no leva e traz de um agendamento.
import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { OTHER_DISTRICT, maskCep, type AddressValue, type District } from "@/lib/address";
import { brl } from "@/lib/format";

export function AddressFields({
  value: v,
  onChange,
  districts,
  testPrefix = "endereco",
}: {
  value: AddressValue;
  onChange: (v: AddressValue) => void;
  districts: District[];
  /** prefixo dos data-testid (vários formulários na mesma tela) */
  testPrefix?: string;
}) {
  const id = useId();
  const set = (patch: Partial<AddressValue>) => onChange({ ...v, ...patch });
  // ativos + o atual (mesmo desativado)
  const options = districts.filter((d) => d.active || d.id === v.districtId);
  // sem bairros cadastrados: só o nome digitado
  const other = v.districtId === OTHER_DISTRICT || options.length === 0;

  return (
    <div className="space-y-3">
      {v.legacy && !v.street && (
        <p className="rounded-lg bg-secondary px-3 py-2 text-sm" data-testid={`${testPrefix}-antigo`}>
          <span className="font-medium">Endereço antigo:</span> {v.legacy}
          <span className="block text-xs text-muted-foreground">Preencha a rua e o bairro abaixo para usar o valor do bairro.</span>
        </p>
      )}
      <div className="grid grid-cols-[1fr_6rem] gap-3">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-rua`}>Rua</Label>
          <Input id={`${id}-rua`} className="h-11" maxLength={120} placeholder="ex.: Rua das Flores" value={v.street}
            onChange={(e) => set({ street: e.target.value })} data-testid={`${testPrefix}-rua`} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-numero`}>Número</Label>
          <Input id={`${id}-numero`} className="h-11" maxLength={20} placeholder="ex.: 120" value={v.number}
            onChange={(e) => set({ number: e.target.value })} data-testid={`${testPrefix}-numero`} />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-bairro`}>Bairro</Label>
          {options.length > 0 && (
            <Select
              value={v.districtId}
              onValueChange={(x) => set({ districtId: x, district: x === OTHER_DISTRICT ? v.district : "" })}
            >
              <SelectTrigger id={`${id}-bairro`} className="h-11" data-testid={`${testPrefix}-bairro`}>
                <SelectValue placeholder="Escolha o bairro" />
              </SelectTrigger>
              <SelectContent>
                {options.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name}
                    {d.fee_ida_volta > 0 && <span className="text-muted-foreground"> · ida e volta {brl(d.fee_ida_volta)}</span>}
                  </SelectItem>
                ))}
                <SelectItem value={OTHER_DISTRICT}>Outro bairro (sem valor cadastrado)</SelectItem>
              </SelectContent>
            </Select>
          )}
          {other && (
            <Input
              id={options.length === 0 ? `${id}-bairro` : undefined}
              aria-label="Nome do bairro"
              className="h-11"
              maxLength={60}
              placeholder="Nome do bairro"
              value={v.district}
              onChange={(e) => set({ district: e.target.value })}
              data-testid={`${testPrefix}-bairro-outro`}
            />
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-compl`}>Complemento (opcional)</Label>
          <Input id={`${id}-compl`} className="h-11" maxLength={60} placeholder="ex.: apto 12" value={v.complement}
            onChange={(e) => set({ complement: e.target.value })} data-testid={`${testPrefix}-complemento`} />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-ref`}>Referência (opcional)</Label>
          <Input id={`${id}-ref`} className="h-11" maxLength={120} placeholder="ex.: portão azul" value={v.ref}
            onChange={(e) => set({ ref: e.target.value })} data-testid={`${testPrefix}-referencia`} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-cep`}>CEP (opcional)</Label>
          <Input id={`${id}-cep`} className="h-11" inputMode="numeric" placeholder="00000-000" value={maskCep(v.cep)}
            onChange={(e) => set({ cep: maskCep(e.target.value) })} data-testid={`${testPrefix}-cep`} />
        </div>
      </div>
    </div>
  );
}
