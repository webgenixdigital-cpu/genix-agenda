"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Links antigos /admin/configuracoes#<seção> (e-mails, favoritos) abrem a tela própria da seção (etapa 3)
export function SettingsHashRedirect({ ids }: { ids: string[] }) {
  const router = useRouter();
  useEffect(() => {
    const hash = decodeURIComponent(window.location.hash.slice(1));
    if (hash && ids.includes(hash)) router.replace(`/admin/configuracoes/${hash}`);
  }, [ids, router]);
  return null;
}
