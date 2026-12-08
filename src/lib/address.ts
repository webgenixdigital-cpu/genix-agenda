// 85: endereço do tutor em partes (CEP, rua, número, complemento, bairro) e bairros do
// leva e traz com o valor da ida (busca), volta (entrega) e ida e volta.
// Puro (serve no servidor e no navegador). O texto customers.address, que o motorista
// e o mapa leem, é montado pelo banco (gatilho compose_customer_address).
import type { createClient } from "@/lib/supabase/server";

export type District = {
  id: string;
  name: string;
  fee_ida: number;
  fee_volta: number;
  fee_ida_volta: number;
  active: boolean;
};

export type AddressValue = {
  cep: string;
  street: string;
  number: string;
  complement: string;
  /** bairro da lista; "" = nenhum; OTHER_DISTRICT = “outro bairro” (nome digitado) */
  districtId: string;
  /** nome do bairro digitado quando não é da lista */
  district: string;
  ref: string;
  /** endereço antigo (texto único, antes da 85); só leitura, até alguém preencher a rua */
  legacy?: string | null;
};

export const OTHER_DISTRICT = "outro";
/** id de verdade do bairro da lista (ou null) */
const listId = (v: AddressValue) => (v.districtId && v.districtId !== OTHER_DISTRICT ? v.districtId : null);

export const EMPTY_ADDRESS: AddressValue = { cep: "", street: "", number: "", complement: "", districtId: "", district: "", ref: "" };

/** Colunas lidas de customers */
export const ADDRESS_SELECT =
  "address, address_ref, address_cep, address_street, address_number, address_complement, address_district, address_district_id";

export type AddressRow = {
  address: string | null;
  address_ref: string | null;
  address_cep?: string | null;
  address_street?: string | null;
  address_number?: string | null;
  address_complement?: string | null;
  address_district?: string | null;
  address_district_id?: string | null;
};

export function addressFromRow(r: AddressRow | null | undefined): AddressValue {
  if (!r) return { ...EMPTY_ADDRESS };
  return {
    cep: r.address_cep ?? "",
    street: r.address_street ?? "",
    number: r.address_number ?? "",
    complement: r.address_complement ?? "",
    districtId: r.address_district_id ?? (r.address_district ? OTHER_DISTRICT : ""),
    district: r.address_district_id ? "" : r.address_district ?? "",
    ref: r.address_ref ?? "",
    legacy: r.address_street ? null : r.address,
  };
}

/** "37500000" → "37500-000" */
export function maskCep(raw: string) {
  const d = raw.replace(/\D/g, "").slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

/** Tem endereço para o motorista? (rua nova ou o texto antigo) */
export const addressReady = (v: AddressValue) => v.street.trim().length >= 2 || !!v.legacy?.trim();

/** Problema no endereço (null = ok). required: leva e traz marcado */
export function addressProblem(v: AddressValue, required: boolean): string | null {
  const cep = v.cep.replace(/\D/g, "");
  if (cep && cep.length !== 8) return "CEP com 8 números.";
  if (v.street.length > 120 || v.number.length > 20 || v.complement.length > 60 || v.district.length > 60 || v.ref.length > 120) {
    return "Endereço muito longo.";
  }
  if (required && !addressReady(v)) return "Informe a rua do tutor para o leva e traz.";
  if (v.street.trim() && !listId(v) && !v.district.trim()) return "Escolha o bairro do tutor.";
  return null;
}

/** Colunas a gravar em customers. Sem rua: só a referência (o texto antigo fica como está). */
export function addressColumns(v: AddressValue) {
  const base = { address_ref: v.ref.trim() || null };
  if (!v.street.trim()) return base;
  const cep = v.cep.replace(/\D/g, "");
  return {
    ...base,
    address_cep: cep ? maskCep(cep) : null,
    address_street: v.street.trim(),
    address_number: v.number.trim() || null,
    address_complement: v.complement.trim() || null,
    address_district_id: listId(v),
    // bairro da lista: o banco grava o nome dele
    address_district: listId(v) ? null : v.district.trim() || null,
  };
}

export type TransportKind = "nenhum" | "busca" | "entrega" | "busca_entrega";

/** Valor do bairro para o tipo de leva e traz (null = sem bairro da lista) */
export function districtFee(d: District | null | undefined, transport: TransportKind): number | null {
  if (!d || transport === "nenhum") return null;
  return Number(transport === "busca" ? d.fee_ida : transport === "entrega" ? d.fee_volta : d.fee_ida_volta);
}

/** 12.5 → "12,50" (campo da taxa) */
export const feeInput = (n: number) => n.toFixed(2).replace(".", ",");

/** Bairros do espaço (ativos e inativos; a tela mostra os ativos e o atual) */
export async function loadDistricts(supabase: ReturnType<typeof createClient>, businessId: string): Promise<District[]> {
  const { data } = await supabase
    .from("transport_districts")
    .select("id, name, fee_ida, fee_volta, fee_ida_volta, active")
    .eq("business_id", businessId)
    .order("name");
  return ((data ?? []) as District[]).map((d) => ({
    ...d,
    fee_ida: Number(d.fee_ida),
    fee_volta: Number(d.fee_volta),
    fee_ida_volta: Number(d.fee_ida_volta),
  }));
}
