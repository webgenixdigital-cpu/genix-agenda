import { redirect } from "next/navigation";
import { Ajuda } from "@/components/ajuda";
import { BackLink } from "@/components/admin/back-link";
import { loadSettings } from "../sections";

export const dynamic = "force-dynamic";
// criar a instância da Evolution espera o primeiro QR (~5 s + rede)
export const maxDuration = 30;

// Uma seção de Configurações na sua própria tela (reorganização, etapa 3)
export default async function ConfiguracaoSecaoPage({ params }: { params: { secao: string } }) {
  const { role, sections } = await loadSettings();
  const s = sections.find((x) => x.id === params.secao);
  // seção que este plano não mostra (ex.: WhatsApp automático sem liberação) volta para os cards
  if (!s) redirect("/admin/configuracoes");
  const Icon = s.icon;

  return (
    <main className="mx-auto max-w-3xl space-y-5 p-4 md:p-8">
      <BackLink href="/admin/configuracoes" label="Configurações" testId="link-voltar-configuracoes" />

      <header className="flex items-start gap-3">
        <span aria-hidden className="fn-card grid size-11 shrink-0 place-items-center rounded-xl">
          <Icon className="size-5 text-[#1C1917]" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-2xl md:text-3xl">{s.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{s.description}</p>
        </div>
        {s.help && <Ajuda id={s.help} />}
      </header>

      {role !== "owner" && (
        <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-center text-sm text-amber-900">
          Você pode ver as configurações, mas só o dono do espaço consegue salvar alterações.
        </p>
      )}

      <section aria-label={s.title} className="rounded-2xl border bg-card p-4 md:p-6" data-testid={`secao-config-${s.id}`}>
        {await s.render()}
      </section>
    </main>
  );
}
