import { LANDING_NICHES } from "@/content/landing";

/** Faixa dourada com os nichos atendidos */
export function NicheStrip() {
  return (
    <div className="bg-gradient-to-r from-[#C47B47] to-[#F2C078] py-4">
      <ul className="mx-auto flex max-w-[1120px] flex-wrap justify-center gap-x-8 gap-y-1 px-4 font-bold text-foreground">
        {LANDING_NICHES.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </div>
  );
}
