"use client";

// 72: chave do espaço "Pacotes com renovação automática" (desligada por padrão).
// Sem ela, o "Renovar automaticamente" nem aparece no modelo nem na venda.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { updatePackageAutoRenew } from "@/app/admin/(painel)/configuracoes/actions";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

export function PackageRenewForm({ initial, readOnly }: { initial: boolean; readOnly: boolean }) {
  const [pending, start] = useTransition();
  const [on, setOn] = useState(initial);

  function change(next: boolean) {
    setOn(next);
    start(async () => {
      const r = await updatePackageAutoRenew(next);
      if (!r) return; // demonstração: o servidor redirecionou
      if (r.ok) toast.success(next ? "Renovação automática ligada" : "Renovação automática desligada");
      else {
        setOn(!next);
        toast.error(r.error);
      }
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3 rounded-xl border p-3">
        <div className="min-w-0">
          <Label htmlFor="pacote-renovacao">Pacotes com renovação automática</Label>
          <p className="text-xs text-muted-foreground">
            Bom para cliente fixo (ex.: banho toda semana). Ao concluir a última sessão do pacote, o próximo nasce sozinho,
            com as datas seguintes já marcadas e o pagamento pendente.
          </p>
        </div>
        <Switch
          id="pacote-renovacao"
          className="tap-target mt-1"
          checked={on}
          disabled={readOnly || pending}
          onCheckedChange={change}
          data-testid="switch-pacotes-renovacao"
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Ligar aqui não renova nada sozinho: você escolhe, no modelo do pacote e em cada venda, quais pacotes renovam.
        Desligar para todas as renovações; os pacotes atuais continuam valendo.
      </p>
    </div>
  );
}
