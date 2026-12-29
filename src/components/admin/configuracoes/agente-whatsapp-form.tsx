"use client";

// Agente do WhatsApp (109): completa o que falta, copia cada texto para o aplicativo e testa.
// Os textos vêm de buildAgentPack, a mesma função do PDF.
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Check, Copy, FileDown, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { saveAgentAnswers, saveAgentPasted } from "@/app/admin/(painel)/configuracoes/agente-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  AGENT_EXTRAS_MAX, AGENT_TEXT_MAX, AGENT_TONES, buildAgentPack, textHash, type AgentAnswers, type AgentSource,
} from "@/lib/agente-whatsapp";

type TextKey = "pagamento" | "cancelamento" | "atraso" | "sinal" | "comoChegar" | "promocoes" | "equipeHorario" | "regras";
const FIELDS: { key: TextKey; label: string; placeholder: string }[] = [
  { key: "pagamento", label: "Formas de pagamento", placeholder: "Ex.: Pix, dinheiro, débito e crédito em até 3x." },
  { key: "cancelamento", label: "Regra de cancelamento", placeholder: "Ex.: Avise com 12 horas de antecedência." },
  { key: "atraso", label: "Tolerância de atraso", placeholder: "Ex.: Esperamos até 15 minutos." },
  { key: "sinal", label: "Sinal para reservar", placeholder: "Ex.: Não pedimos sinal." },
  { key: "equipeHorario", label: "Quando a equipe responde", placeholder: "Ex.: De terça a sábado, das 9h às 18h." },
  { key: "comoChegar", label: "Como chegar e estacionamento", placeholder: "Ex.: Ao lado da farmácia. Há vagas na rua." },
  { key: "promocoes", label: "Promoções valendo agora", placeholder: "Ex.: Às terças, 10% na escova. Válido até 31/01." },
  { key: "regras", label: "Outras regras para o agente", placeholder: "Uma por linha. Ex.: Avisar que crianças vêm com um responsável." },
];

const pill = "tap-target rounded-full border px-4 py-2 text-sm font-medium transition-colors aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground";

export function AgenteWhatsappForm({ source, initial, initialPasted, readOnly, ready }: {
  source: AgentSource;
  initial: AgentAnswers;
  initialPasted: Record<string, string>;
  readOnly: boolean;
  ready: boolean;
}) {
  const [a, setA] = useState(initial);
  const [saved, setSaved] = useState(() => JSON.stringify(initial));
  const [pasted, setPasted] = useState(initialPasted);
  const [tab, setTab] = useState("completar");
  const [pending, start] = useTransition();
  const pack = useMemo(() => buildAgentPack(source, a), [source, a]);
  const dirty = JSON.stringify(a) !== saved;
  const locked = readOnly || !ready;
  const set = <K extends keyof AgentAnswers>(k: K, v: AgentAnswers[K]) => setA((p) => ({ ...p, [k]: v }));

  function save() {
    start(async () => {
      const next = { ...a, extras: a.extras.filter((e) => e.q.trim() || e.a.trim()) };
      const r = await saveAgentAnswers(next);
      if (!r) return; // demonstração: o servidor redirecionou
      if (r.ok) {
        setA(next);
        setSaved(JSON.stringify(next));
        toast.success("Informações do agente salvas");
      } else toast.error(r.error);
    });
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copiado. Agora cole no WhatsApp.");
    } catch {
      toast.error("Não foi possível copiar. Selecione o texto e copie manualmente.");
    }
  }

  function mark(key: string, text: string) {
    const before = pasted;
    const next = { ...pasted, [key]: textHash(text) };
    setPasted(next);
    start(async () => {
      const r = await saveAgentPasted(next);
      if (r && !r.ok) {
        setPasted(before);
        toast.error(r.error);
      }
    });
  }

  const state = (key: string, text: string) => (!pasted[key] ? "novo" : pasted[key] === textHash(text) ? "ok" : "mudou");
  const every: [string, string][] = [
    ...pack.blocks.map((b): [string, string] => [b.key, b.text]),
    ...pack.catalog.map((c): [string, string] => [c.key, c.name + c.description]),
    ...pack.faqs.map((f): [string, string] => [f.key, f.q + f.a]),
  ];
  const changed = every.filter(([k, t]) => state(k, t) === "mudou").length;

  const status = (key: string, text: string) => {
    const s = state(key, text);
    return s === "ok" ? (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"><Check className="size-3.5" /> No WhatsApp</span>
    ) : s === "mudou" ? (
      <span className="text-xs font-medium text-amber-800">Mudou, cole de novo</span>
    ) : null;
  };
  // função (e não componente): os botões não remontam a cada tecla
  const actions = (key: string, text: string, copies: [string, string][]) => (
    <div className="flex flex-wrap gap-2">
      {copies.map(([label, t]) => (
        <Button key={label} type="button" variant="outline" className="h-11" onClick={() => copy(t)} data-testid={`btn-copiar-${key}-${label === "Descrição" ? "descricao" : label.toLowerCase()}`}><Copy className="h-4 w-4" /> {label}</Button>
      ))}
      <Button type="button" variant="ghost" className="h-11" disabled={locked || dirty || pending || state(key, text) === "ok"} onClick={() => mark(key, text)} data-testid={`btn-colei-${key}`}>Já colei</Button>
    </div>
  );

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        Os textos já usam os dados do seu espaço: {source.services.length} {source.services.length === 1 ? "serviço" : "serviços"}, {source.pros.length}{" "}
        {source.pros.length === 1 ? "profissional" : "profissionais"}, horários e link público. Quando você muda algo no sistema, eles mudam junto.
      </p>
      {!ready && <p className="rounded-xl bg-secondary p-3 text-sm">Esta função está sendo ativada. Você já pode ver e copiar os textos, mas ainda não dá para salvar.</p>}
      {changed > 0 && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-testid="agente-mudou">
          {changed === 1 ? "1 texto mudou" : `${changed} textos mudaram`} depois que você colou. Atualize no WhatsApp e envie o PDF novo.
        </p>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="grid h-auto w-full grid-cols-3">
          <TabsTrigger className="h-11" value="completar" data-testid="aba-agente-completar">Completar</TabsTrigger>
          <TabsTrigger className="h-11" value="copiar" data-testid="aba-agente-copiar">Copiar</TabsTrigger>
          <TabsTrigger className="h-11" value="testar" data-testid="aba-agente-testar">Testar</TabsTrigger>
        </TabsList>

        <TabsContent value="completar" className="mt-5 space-y-6">
          {pack.missing.length > 0 && (
            <div className="rounded-xl bg-secondary p-4 text-sm" data-testid="agente-falta">
              <p className="font-medium">Falta para o agente responder melhor</p>
              <ul className="mt-1 flex flex-wrap gap-x-4">
                {pack.missing.map((m) => (
                  <li key={m.label}>
                    {m.href.startsWith("#") ? (
                      <a className="inline-flex min-h-11 items-center underline underline-offset-4" href={m.href} data-testid={`link-agente-falta-${m.href.slice(8).toLowerCase()}`}>{m.label}</a>
                    ) : (
                      <Link className="inline-flex min-h-11 items-center underline underline-offset-4" href={m.href} data-testid={`link-agente-falta-${m.href.split("/").pop()}`}>{m.label}</Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <fieldset disabled={locked} className="space-y-6">
            <div className="space-y-2" role="group" aria-label="Tom de voz">
              <p className="text-sm font-medium">Tom de voz</p>
              <div className="flex flex-wrap gap-2">
                {AGENT_TONES.map((t) => (
                  <button key={t.value} type="button" className={pill} aria-pressed={a.tom === t.value} onClick={() => set("tom", t.value)} data-testid={`btn-agente-tom-${t.value}`}>{t.label}</button>
                ))}
              </div>
            </div>
            <div className="space-y-2" role="group" aria-label="Preços">
              <p className="text-sm font-medium">O agente pode informar preços?</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={pill} aria-pressed={a.precos !== "nao"} onClick={() => set("precos", "sim")} data-testid="btn-agente-precos-sim">Sim, os cadastrados</button>
                <button type="button" className={pill} aria-pressed={a.precos === "nao"} onClick={() => set("precos", "nao")} data-testid="btn-agente-precos-nao">Não, chamar a equipe</button>
              </div>
              {a.precos === "nao" && source.link.mode !== "desligado" && <p className="text-xs text-muted-foreground">Os preços continuam visíveis no seu link público.</p>}
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              {FIELDS.map((f) => (
                <div key={f.key} className="scroll-mt-24 space-y-1.5" id={`agente-${f.key}`}>
                  <Label htmlFor={`campo-agente-${f.key}`}>{f.label}</Label>
                  <Textarea id={`campo-agente-${f.key}`} rows={3} maxLength={AGENT_TEXT_MAX} placeholder={f.placeholder} value={a[f.key]} onChange={(e) => set(f.key, e.target.value)} data-testid={`input-agente-${f.key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`} />
                </div>
              ))}
            </div>

            <div className="space-y-3">
              <p className="text-sm font-medium">Perguntas que só o seu espaço recebe</p>
              {a.extras.map((e, i) => (
                <div key={i} className="space-y-2 rounded-xl border p-3">
                  <Input aria-label={`Pergunta ${i + 1}`} className="h-11" maxLength={200} placeholder="Pergunta do cliente" value={e.q}
                    onChange={(ev) => set("extras", a.extras.map((x, j) => (j === i ? { ...x, q: ev.target.value } : x)))} data-testid={`input-agente-pergunta-${i + 1}`} />
                  <Textarea aria-label={`Resposta ${i + 1}`} rows={2} maxLength={AGENT_TEXT_MAX} placeholder="Resposta pronta" value={e.a}
                    onChange={(ev) => set("extras", a.extras.map((x, j) => (j === i ? { ...x, a: ev.target.value } : x)))} data-testid={`input-agente-resposta-${i + 1}`} />
                  <Button type="button" variant="ghost" className="h-11" onClick={() => set("extras", a.extras.filter((_, j) => j !== i))} data-testid={`btn-agente-remover-${i + 1}`}><Trash2 className="h-4 w-4" /> Remover</Button>
                </div>
              ))}
              {a.extras.length < AGENT_EXTRAS_MAX && (
                <Button type="button" variant="outline" className="h-11" onClick={() => set("extras", [...a.extras, { q: "", a: "" }])} data-testid="btn-agente-adicionar-pergunta"><Plus className="h-4 w-4" /> Adicionar pergunta</Button>
              )}
            </div>
          </fieldset>

          <div className="flex flex-wrap gap-2">
            <Button type="button" className="h-11" disabled={locked || pending || !dirty} onClick={save} data-testid="btn-salvar-agente">
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar"}
            </Button>
            <Button type="button" variant="outline" className="h-11" onClick={() => setTab("copiar")} data-testid="btn-agente-ver-textos">Ver os textos prontos</Button>
          </div>
        </TabsContent>

        <TabsContent value="copiar" className="mt-5 space-y-8">
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>No celular principal, abra o WhatsApp Business em Ferramentas → Agente de IA.</li>
            <li>Baixe o PDF e envie em Conhecimento. Ele leva todas as informações de uma vez.</li>
            <li>Cole os textos abaixo nas telas indicadas.</li>
            <li>Deixe desligada a opção de agendar pelo Google Agenda. Ela não enxerga a sua agenda daqui e pode marcar dois clientes no mesmo horário.</li>
          </ol>
          <div className="space-y-2">
            {dirty ? (
              <p className="rounded-xl bg-secondary p-3 text-sm">Salve em Completar para baixar o PDF com as suas alterações.</p>
            ) : (
              <Button asChild className="h-11"><a href="/admin/agente-whatsapp/pdf" data-testid="btn-pdf-agente"><FileDown className="h-4 w-4" /> Baixar PDF</a></Button>
            )}
          </div>

          <section className="space-y-3" aria-label="Textos">
            <h2 className="text-xl">Textos do agente</h2>
            {pack.blocks.map((b) => (
              <div key={b.key} className="space-y-3 rounded-xl border p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div><h3 className="font-sans text-sm font-semibold">{b.title}</h3><p className="text-xs text-muted-foreground">Tela: {b.where}</p></div>
                  {status(b.key, b.text)}
                </div>
                <p className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words text-sm">{b.text}</p>
                {actions(b.key, b.text, [["Copiar", b.text]])}
              </div>
            ))}
          </section>

          <section className="space-y-2" aria-label="Perguntas e respostas">
            <h2 className="text-xl">Perguntas e respostas</h2>
            <p className="text-sm text-muted-foreground">Vão para Respostas de exemplo. Comece pelas primeiras.</p>
            {pack.faqs.map((f) => (
              <details key={f.key} className="rounded-xl border px-4">
                <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 py-2 text-sm font-medium">{f.q}{status(f.key, f.q + f.a)}</summary>
                <div className="space-y-3 pb-4">
                  <p className="whitespace-pre-wrap break-words text-sm">{f.a}</p>
                  {actions(f.key, f.q + f.a, [["Pergunta", f.q], ["Resposta", f.a]])}
                </div>
              </details>
            ))}
          </section>

          {pack.catalog.length > 0 && (
            <section className="space-y-2" aria-label="Catálogo">
              <h2 className="text-xl">Catálogo</h2>
              <p className="text-sm text-muted-foreground">Opcional. Um item para cada serviço, em Ferramentas → Catálogo.</p>
              {pack.catalog.map((c) => (
                <details key={c.key} className="rounded-xl border px-4">
                  <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 py-2 text-sm font-medium">{c.name}{status(c.key, c.name + c.description)}</summary>
                  <div className="space-y-3 pb-4">
                    <p className="whitespace-pre-wrap break-words text-sm">{c.description}</p>
                    {actions(c.key, c.name + c.description, [["Nome", c.name], ["Descrição", c.description]])}
                  </div>
                </details>
              ))}
            </section>
          )}
        </TabsContent>

        <TabsContent value="testar" className="mt-5 space-y-3">
          <p className="text-sm text-muted-foreground">No WhatsApp, toque em Testar sua IA e mande estas mensagens antes de ligar o agente para os clientes.</p>
          {pack.tests.map((t, i) => (
            <div key={t.q} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
              <div className="min-w-0 flex-1 basis-60"><p className="text-sm font-medium">{t.q}</p><p className="mt-0.5 text-sm text-muted-foreground">Certo: {t.expect}</p></div>
              <Button type="button" variant="outline" className="h-11" onClick={() => copy(t.q)} data-testid={`btn-copiar-teste-${i + 1}`}><Copy className="h-4 w-4" /> Copiar</Button>
            </div>
          ))}
        </TabsContent>
      </Tabs>
    </div>
  );
}
