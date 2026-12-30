"use client";

// 86 — Leva e traz fixo no pacote (banho e tosa): campos usados na venda e no
// botão “Leva e traz fixo” do card. 108: o valor soma no total do pacote
// (serviços + leva e traz das visitas usadas); quem calcula o total é o banco.
import { AddressFields } from "@/components/admin/clientes/address-fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { districtFee, feeInput, type AddressValue, type District, type TransportKind } from "@/lib/address";
import { brl } from "@/lib/format";
import { cn } from "@/lib/utils";

export type PackageTransportValue = {
  transport: TransportKind;
  /** taxa por visita ("15,00") */
  fee: string;
};

export const NO_PACKAGE_TRANSPORT: PackageTransportValue = { transport: "nenhum", fee: "" };

const OPTIONS: { value: TransportKind; label: string }[] = [
  { value: "nenhum", label: "Não" },
  { value: "busca", label: "Só ida (busca)" },
  { value: "entrega", label: "Só volta (entrega)" },
  { value: "busca_entrega", label: "Ida e volta" },
];

/** "15,00" → 15 (NaN se inválido) */
export const moneyNumber = (raw: string) => {
  const n = Number((raw || "0").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN;
};

const onlyMoney = (s: string) => s.replace(/[^\d,.]/g, "").slice(0, 9);

/** Problema antes de salvar (null = ok) */
export function packageTransportProblem(v: PackageTransportValue): string | null {
  if (v.transport === "nenhum") return null;
  const fee = moneyNumber(v.fee);
  if (Number.isNaN(fee) || fee > 9999) return "Taxa por visita inválida.";
  return null;
}

export function PackageTransportFields({
  value,
  onChange,
  address,
  onAddress,
  districts,
  sessions,
  price,
  testPrefix,
}: {
  value: PackageTransportValue;
  onChange: (v: PackageTransportValue) => void;
  address: AddressValue;
  onAddress: (a: AddressValue) => void;
  districts: District[];
  /** visitas do pacote na venda (null = pacote já vendido: o banco conta as visitas) */
  sessions: number | null;
  /** preço dos serviços do pacote (null = não mostra a soma) */
  price: number | null;
  testPrefix: string;
}) {
  const autoFee = (transport: TransportKind, a: AddressValue) => {
    const f = districtFee(districts.find((d) => d.id === a.districtId), transport);
    return f == null ? null : f > 0 ? feeInput(f) : "";
  };

  const pick = (transport: TransportKind) => {
    if (transport === "nenhum") return onChange({ ...NO_PACKAGE_TRANSPORT });
    onChange({ transport, fee: autoFee(transport, address) ?? value.fee });
  };
  const changeAddress = (a: AddressValue) => {
    onAddress(a);
    if (a.districtId !== address.districtId && value.transport !== "nenhum") {
      const f = autoFee(value.transport, a);
      if (f != null) onChange({ ...value, fee: f });
    }
  };

  const fee = moneyNumber(value.fee);

  return (
    <div className="space-y-3" data-testid={`${testPrefix}-leva-traz`}>
      <div className="flex flex-wrap gap-2">
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value.transport === o.value}
            onClick={() => pick(o.value)}
            className={cn(
              "min-h-11 rounded-full border px-4 text-sm font-medium",
              value.transport === o.value ? "border-primary bg-primary text-primary-foreground" : "bg-white",
            )}
            data-testid={`btn-${testPrefix}-leva-traz-${o.value}`}
          >
            {o.label}
          </button>
        ))}
      </div>

      {value.transport !== "nenhum" && (
        <>
          <p className="text-sm font-medium">Endereço do tutor</p>
          <AddressFields value={address} onChange={changeAddress} districts={districts} testPrefix={`input-${testPrefix}-endereco`} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${testPrefix}-taxa`}>Taxa por visita (R$)</Label>
              <Input
                id={`${testPrefix}-taxa`}
                className="h-11"
                inputMode="decimal"
                placeholder="0,00"
                value={value.fee}
                onChange={(e) => onChange({ ...value, fee: onlyMoney(e.target.value) })}
                data-testid={`input-${testPrefix}-taxa`}
              />
            </div>
          </div>
          {fee > 0 ? (
            <p className="text-xs text-muted-foreground">
              {sessions != null && price != null ? (
                <>
                  Total do pacote: {brl(price)} dos serviços + {brl(fee * sessions)} de leva e traz ({sessions}{" "}
                  {sessions === 1 ? "visita" : "visitas"} × {brl(fee)}) = <strong>{brl(price + fee * sessions)}</strong>.{" "}
                </>
              ) : (
                <>O valor soma no total do pacote. </>
              )}
              Só entra o que for usado: se uma visita não tiver leva e traz, o total diminui.
            </p>
          ) : (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" data-testid={`aviso-${testPrefix}-sem-taxa`}>
              Sem taxa, o leva e traz fica isento e não soma no total do pacote.
            </p>
          )}
        </>
      )}
    </div>
  );
}
