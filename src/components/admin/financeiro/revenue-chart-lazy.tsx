"use client";

// Gráfico "Últimos 6 meses" carregado sob demanda: o recharts (~97 kB gzip) só baixa
// depois que o Caixa já está na tela. Enquanto carrega, um bloco da mesma altura (sem pular layout).

import dynamic from "next/dynamic";

type Point = { label: string; entradas: number; saidas: number };

export const RevenueChart = dynamic<{ data: Point[] }>(
  () => import("@/components/admin/financeiro/revenue-chart").then((m) => m.RevenueChart),
  {
    ssr: false,
    loading: () => (
      <div className="h-72 w-full animate-pulse rounded-xl bg-secondary/40" aria-busy="true" aria-label="Carregando o gráfico" />
    ),
  }
);
