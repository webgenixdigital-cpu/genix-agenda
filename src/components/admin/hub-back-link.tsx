"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { hubOf, type NavRole } from "@/components/admin/nav-config";

/** “‹ Configurações” no topo das telas que saíram do menu e moram num grupo (Bloqueios, Equipe, Metas...) */
export function HubBackLink({ role }: { role: NavRole }) {
  const pathname = usePathname();
  const hub = hubOf(role, pathname);
  if (!hub) return null;
  return (
    <div className="mx-auto max-w-6xl px-2 pt-2 md:px-6 md:pt-4">
      <Link
        href={hub.href}
        className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground"
        data-testid="link-voltar-grupo"
      >
        <ChevronLeft aria-hidden className="h-4 w-4" />
        {hub.label}
      </Link>
    </div>
  );
}
