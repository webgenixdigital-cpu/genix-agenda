"use client";

import { useState } from "react";
import { LANDING_CALC } from "@/content/landing";

/** R$ sem centavos, como no protótipo ("R$ 8.320") */
const brl0 = (n: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0, minimumFractionDigits: 0 }).format(n);

const inputCls =
  "h-[52px] w-full rounded-[14px] border-0 bg-white px-4 text-lg text-foreground outline-none focus-visible:ring-2 focus-visible:ring-[#F2C078]";

/** Calculadora de faltas: faltas/semana × valor médio × 52 = perda por ano (e por mês) */
export function LossCalculator({ title }: { title: string }) {
  const c = LANDING_CALC;
  const [misses, setMisses] = useState(String(c.defaultMisses));
  const [price, setPrice] = useState(String(c.defaultPrice));

  const num = (s: string) => Math.max(0, Number(s.replace(",", ".")) || 0);
  const year = num(misses) * num(price) * c.weeksPerYear;

  return (
    <div className="lp-reveal mt-12 grid grid-cols-1 items-center gap-x-12 gap-y-6 rounded-[26px] art-bg-dark p-6 text-[#f3ece4] min-[761px]:grid-cols-2 md:p-11" data-testid="calculadora-faltas">
      <div className="grid gap-5">
      <h3 className="text-[length:clamp(24px,3vw,32px)] font-bold leading-tight text-white">{title}</h3>
      <div>
        <label htmlFor="calc-faltas" className="mb-2 block text-sm text-stone-300">{c.missesLabel}</label>
        <input
          id="calc-faltas"
          type="number"
          inputMode="numeric"
          min={0}
          max={500}
          value={misses}
          onChange={(e) => setMisses(e.target.value)}
          className={inputCls}
          data-testid="input-calc-faltas"
        />
      </div>
      <div>
        <label htmlFor="calc-valor" className="mb-2 block text-sm text-stone-300">{c.priceLabel}</label>
        <input
          id="calc-valor"
          type="number"
          inputMode="decimal"
          min={0}
          max={100000}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          className={inputCls}
          data-testid="input-calc-valor"
        />
      </div>
      </div>
      <div aria-live="polite">
        <p className="mb-2 text-sm text-stone-300">{c.resultLabel}</p>
        <p className="break-words font-heading text-[length:clamp(46px,7vw,76px)] leading-none text-[#F2C078]" data-testid="calc-perda-ano">
          {brl0(year)}
        </p>
        <p className="mt-2 text-sm text-stone-300">
          {brl0(year / 12)} {c.perMonth}
        </p>
      </div>
    </div>
  );
}
