"use client";

// Gráfico do Financeiro sob demanda (etapa 6): o recharts (~100 kB) só baixa quando o gráfico chega perto da tela.
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";

type Point = { label: string; entradas: number; saidas: number };

const placeholder = <Skeleton className="h-72 w-full rounded-xl" aria-label="Carregando gráfico" />;

const RevenueChart = dynamic(() => import("@/components/admin/financeiro/revenue-chart").then((m) => m.RevenueChart), {
  ssr: false,
  loading: () => placeholder,
});

export function RevenueChartLazy({ data }: { data: Point[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || visible) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "200px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);

  return <div ref={ref}>{visible ? <RevenueChart data={data} /> : placeholder}</div>;
}
