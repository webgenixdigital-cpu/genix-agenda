"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { HOME_NOTICE_COOKIE, HOME_NOTICE_SNOOZE_DAYS } from "@/lib/ui-prefs";

/**
 * Aviso do Início (etapa 5): aparece um por vez, na ordem que o servidor escolhe.
 * “Ver depois” guarda no navegador por alguns dias e o próximo aviso da fila aparece.
 */
export function HomeNotice({ id, children }: { id: string; children: React.ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const later = () => {
    const secure = window.location.protocol === "https:" ? "; secure" : "";
    document.cookie = `${HOME_NOTICE_COOKIE}${id}=1; path=/admin; max-age=${HOME_NOTICE_SNOOZE_DAYS * 86_400}; samesite=lax${secure}`;
    start(() => router.refresh());
  };
  return (
    <div className="space-y-1" data-testid={`aviso-inicio-${id}`}>
      {children}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={later}
          disabled={pending}
          className="tap-target px-2 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50"
          data-testid={`btn-aviso-ver-depois-${id}`}
        >
          Ver depois
        </button>
      </div>
    </div>
  );
}
