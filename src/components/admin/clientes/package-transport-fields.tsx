"use client";

// 86 — Leva e traz fixo no pacote (banho e tosa): campos usados na venda e no
// botão “Leva e traz fixo” do card. O valor vem DENTRO do preço do pacote e é
// lançado à parte no caixa (categoria “Leva e traz”).
import { AddressFields } from "@/components/admin/clientes/address-fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { districtFee, feeInput, type AddressValue, type District, type TransportKind } from "@/lib/address";
import { brl } from "@/lib/format";
import { cn } from "@/lib/utils";

export type PackageTransportValue = {
  transport: TransportKind;
  /** taxa por sessão ("15,00") */
  fee: string;
  /** parte do preço do pacote que é leva e traz ("60,00") */
  total: string;
  /** a pessoa mexeu no total: a sugestão para de recalcular */
  totalTouched: boolean;
};

export const NO_PACKAGE_TRANSPORT: PackageTransportValue = { transport: "nenhum", fee: "", total: "", totalTouched: false };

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
export function packageTransportProblem(v: PackageTransportValue, price: number | null): string | null {
  if (v.transport === "nenhum") return null;
  const fee = moneyNumber(v.fee);
  const total = moneyNumber(v.total);
  if (Number.isNaN(fee) || fee > 9999) return "Taxa por sessão inválida.";
  if (Number.isNaN(total)) return "Valor do leva e traz no pacote inválido.";
  if (price != null && total > 0 && total >= price) return "O leva e traz no pacote precisa ser menor que o preço do pacote.";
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
  /** sessões do pacote (sugestão do total = taxa × sessões) */
  sessions: number;
  /** preço do pacote (null = ainda sem modelo escolhido) */
  price: number | null;
  testPrefix: string;
}) {
  const suggest = (fee: string) => {
    const n = moneyNumber(fee);
    return Number.isNaN(n) || n <= 0 || sessions <= 0 ? "" : feeInput(n * sessions);
  };
  const withFee = (next: PackageTransportValue, fee: string): PackageTransportValue => ({
    ...next,
    fee,
    total: next.totalTouched ? next.total : suggest(fee),
  });
  const autoFee = (transport: TransportKind, a: AddressValue) => {
    const f = districtFee(districts.find((d) => d.id === a.districtId), transport);
    return f == null ? null : f > 0 ? feeInput(f) : "";
  };

  const pick = (transport: TransportKind) => {
    if (transport === "nenhum") return onChange({ ...NO_PACKAGE_TRANSPORT });
    onChange(withFee({ ...value, transport }, autoFee(transport, address) ?? value.fee));
  };
  const changeAddress = (a: AddressValue) => {
    onAddress(a);
    if (a.districtId !== address.districtId && value.transport !== "nenhum") {
      const f = autoFee(value.transport, a);
      if (f != null) onChange(withFee(value, f));
    }
  };

  const fee = moneyNumber(value.fee);
  const total = moneyNumber(value.total);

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
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${testPrefix}-taxa`}>Taxa por sessão (R$)</Label>
              <Input
                id={`${testPrefix}-taxa`}
                className="h-11"
                inputMode="decimal"
                placeholder="0,00"
                value={value.fee}
                onChange={(e) => onChange(withFee(value, onlyMoney(e.target.value)))}
                data-testid={`input-${testPrefix}-taxa`}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${testPrefix}-total`}>Leva e traz no preço (R$)</Label>
              <Input
                id={`${testPrefix}-total`}
                className="h-11"
                inputMode="decimal"
                placeholder="0,00"
                value={value.total}
                onChange={(e) => onChange({ ...value, total: onlyMoney(e.target.value), totalTouched: true })}
                data-testid={`input-${testPrefix}-total`}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {!Number.isNaN(fee) && fee > 0 && sessions > 0 && (
              <>Sugestão: {sessions} {sessions === 1 ? "sessão" : "sessões"} × {brl(fee)} = {brl(fee * sessions)}. </>
            )}
            Esse valor já está dentro do preço do pacote
            {price != null && !Number.isNaN(total) && total > 0 && total < price ? ` (${brl(price - total)} dos serviços + ${brl(total)} de leva e traz)` : ""}
            {" "}e entra separado no caixa, como “Leva e traz”.
          </p>
        </>
      )}
    </div>
  );
}
