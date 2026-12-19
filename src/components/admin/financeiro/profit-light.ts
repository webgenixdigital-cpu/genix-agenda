import type { Light } from "@/lib/pricing";

/** Cores do selo de lucro (Preço certo: lista por serviço e resultado da calculadora) */
export const LIGHT_CLASS: Record<Light, string> = {
  prejuizo: "border-red-200 bg-red-50 text-red-900",
  baixa: "border-amber-200 bg-amber-50 text-amber-900",
  saudavel: "border-green-200 bg-green-50 text-green-900",
};
