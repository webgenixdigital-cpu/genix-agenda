import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

/** “‹ Grupo” no topo de uma tela dentro de um grupo do menu (seção de Configurações, telas do Financeiro) */
export function BackLink({ href, label, testId, className }: { href: string; label: string; testId: string; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "-ml-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground",
        className
      )}
      data-testid={testId}
    >
      <ChevronLeft aria-hidden className="h-4 w-4" />
      {label}
    </Link>
  );
}
