"use client";

// 101: link de avaliação do Google. O botão “Avaliação” do card concluído
// manda este link ao cliente pelo WhatsApp.
import { useState, useTransition } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { updateGoogleReviewUrl } from "@/app/admin/(painel)/configuracoes/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { googleReviewUrlProblem, normalizeGoogleReviewUrl } from "@/lib/review-link";

/** Abre o link numa janela pequena por cima da tela (no celular, o navegador decide) */
function openSmall(url: string) {
  const w = 480;
  const h = 720;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - w) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - h) / 2));
  const win = window.open(url, "avaliacao-google", `popup=yes,width=${w},height=${h},left=${left},top=${top}`);
  if (!win) window.open(url, "_blank", "noopener,noreferrer");
}

export function GoogleReviewForm({ initial, readOnly }: { initial: string | null; readOnly: boolean }) {
  const [pending, start] = useTransition();
  const [value, setValue] = useState(initial ?? "");
  const [saved, setSaved] = useState(initial);

  const normalized = normalizeGoogleReviewUrl(value);
  const problem = value.trim() ? googleReviewUrlProblem(normalized) : null;

  function save() {
    start(async () => {
      const r = await updateGoogleReviewUrl(value);
      if (!r) return; // demonstração: o servidor redirecionou
      if (r.ok) {
        setSaved(normalized);
        setValue(normalized ?? "");
        toast.success(normalized ? "Link de avaliação salvo" : "Link de avaliação removido");
      } else toast.error(r.error);
    });
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="google-review-url">Link de avaliação do Google</Label>
        <Input
          id="google-review-url"
          type="url"
          inputMode="url"
          placeholder="https://g.page/r/…/review"
          className="h-11"
          value={value}
          disabled={readOnly}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={!!problem}
          data-testid="input-google-review-url"
        />
        {problem ? (
          <p className="text-xs text-destructive">{problem}</p>
        ) : (
          <p className="text-xs text-muted-foreground">
            No Google, abra o Perfil da Empresa, toque em “Pedir avaliações” e copie o link. Com ele salvo, o botão
            “Avaliação” dos atendimentos concluídos manda esse link ao cliente pelo WhatsApp.
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          className="h-11"
          disabled={readOnly || pending || !!problem || (normalized ?? null) === (saved ?? null)}
          data-testid="btn-salvar-google-review"
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar"}
        </Button>
        {saved && (
          <Button type="button" variant="outline" className="h-11" onClick={() => openSmall(saved)} data-testid="btn-testar-google-review">
            <ExternalLink className="h-4 w-4" /> Testar o link
          </Button>
        )}
      </div>
    </form>
  );
}
