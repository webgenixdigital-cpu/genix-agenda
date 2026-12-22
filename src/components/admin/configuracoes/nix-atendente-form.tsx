"use client";

// Chave da Nix atendente em Configurações (103, etapa 4). Contratar, recarregar, pagar e cancelar
// continuam na Assinatura; aqui é só ligar e desligar a Nix na vitrine.
import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { setNixAtendenteEnabled } from "@/app/admin/(painel)/assinatura/addon-actions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { NIX_ATENDENTE_TEXT as T } from "@/content/nix";

export type NixAtendenteSituation = "sem-adicional" | "aguardando" | "vencida" | "dormente" | "atendendo" | "desligada" | "indisponivel";

export function NixAtendenteForm({ situation, enabled, showBilling }: { situation: NixAtendenteSituation; enabled: boolean; showBilling: boolean }) {
  const [pending, start] = useTransition();
  const [on, setOn] = useState(enabled);
  const contracted = situation !== "sem-adicional" && situation !== "aguardando";

  function change(next: boolean) {
    setOn(next);
    start(async () => {
      const r = await setNixAtendenteEnabled(next);
      if (!r) return; // demonstração: o servidor redirecionou
      if (r.ok) toast.success(next ? "Nix ligada na sua vitrine" : "Nix desligada na sua vitrine");
      else {
        setOn(!next);
        toast.error(r.error);
      }
    });
  }

  // com a chave desligada o banco sempre responde “desligado”; o aviso só vale com ela ligada
  const note = on ? T.settings.note[situation] : contracted ? T.switchOff : T.settings.note[situation];
  const cta = T.settings.cta[situation];

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{T.pitch}</p>
      {contracted && (
        <div className="flex items-start justify-between gap-3 rounded-xl border p-3">
          <div className="min-w-0">
            <Label htmlFor="nix-atendente-config">{T.switchLabel}</Label>
            <p className="mt-1 text-xs text-muted-foreground" data-testid="config-nix-atendente-situacao">
              {note}
            </p>
          </div>
          <Switch
            id="nix-atendente-config"
            className="tap-target mt-1"
            checked={on}
            disabled={pending}
            onCheckedChange={change}
            data-testid="switch-config-nix-atendente"
          />
        </div>
      )}
      {!contracted && <p className="rounded-xl bg-secondary p-3 text-sm">{note}</p>}
      {showBilling && (
        <Button asChild variant={contracted && situation === "atendendo" ? "outline" : "default"} className="h-11">
          <Link href="/admin/assinatura#nix-atendente" data-testid="link-config-nix-assinatura">
            {cta}
          </Link>
        </Button>
      )}
    </div>
  );
}
