"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { AlertTriangle, Check, Loader2, MessageCircle, Mic, SendHorizontal, Square, Volume2, X } from "lucide-react";
import { LockedFeatureCard } from "@/components/admin/locked-feature";
import { Ajuda } from "@/components/ajuda";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { NIX_ANSWERED_EVENT, NIX_ERRORS, NIX_OPEN_EVENT, NIX_PROMO, NIX_TEXT, type NixOpenDetail } from "@/content/nix";
import { cn } from "@/lib/utils";
import { canRecord, canSpeak, MAX_SECONDS, recorderMime, speak, stopSpeaking, toWav } from "./nix-voice";

/** Poses da Nix nos estados da conversa (public/nix/poses) */
type Pose = "ouvindo" | "pensando" | "concluido" | "alerta" | "pausada";
function NixPose({ pose, className }: { pose: Pose; className?: string }) {
  return (
    <Image
      src={`/nix/poses/${pose}.webp`}
      alt=""
      width={360}
      height={440}
      className={cn("h-12 w-auto shrink-0 object-contain", className)}
      data-testid={`nix-pose-${pose}`}
    />
  );
}

type Mode = "bloqueado" | "teste" | "pago";
/** Fase 3: cartão de ação (o código secreto só existe aqui e na confirmação) */
type Card = {
  id: string;
  nonce: string;
  resumo: string;
  risco: 1 | 2 | 3;
  expira: string;
  status: "pendente" | "enviando" | "executada" | "recusada" | "vencida" | "erro";
  mensagem?: string;
  link?: string | null;
  /** 3b: texto do botão de confirmar (risco alto) */
  botao?: string;
  /** 3b: depois de cancelar, link wa.me com o aviso pronto (a matriz envia se quiser) */
  whatsapp?: string | null;
};
type Msg = { role: "user" | "assistant"; text: string; cards?: Card[] };
type Evento =
  | { t: "d"; x: string }
  | { t: "tool"; label: string }
  | { t: "acao"; card: Omit<Card, "status"> }
  /** 4b: o que a Nix entendeu do áudio (vira a pergunta da pessoa) */
  | { t: "voz"; texto: string }
  | { t: "fim"; restantes: number | null; percentual: number | null }
  | { t: "erro"; error: string };

/** Resumo do dia (Fase 2, /api/nix/resumo; sem Claude, não gasta uso) */
type Resumo = {
  atendimentos: number;
  concluidos: number;
  emAtendimento: number;
  proximo: { inicio: string | null; cliente: string; servico: string | null } | null;
  aConfirmar: number;
  pagamentosPendentes: number;
};

const MAX = 1000;
const MAX_HISTORY_MSGS = 20; // 10 trocas, igual ao limite da rota
const AVISO_PCT = 80;
const BALAO_KEY = "genix-nix-balao"; // guarda o dia em que o balão já apareceu
const BALAO_ATRASO_MS = 1500;
const BALAO_DURACAO_MS = 10000;

const hora = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(iso));

const CARD_STATUS: Record<Card["status"], string> = {
  pendente: "esperando confirmação",
  enviando: "confirmando",
  executada: "feito",
  recusada: "cancelado pela pessoa",
  vencida: "venceu sem confirmação",
  erro: "não deu certo",
};

/** O que vai para o modelo no histórico: o texto + o que aconteceu com cada cartão */
const historyText = (m: Msg) =>
  [m.text, ...(m.cards ?? []).map((c) => NIX_TEXT.acao.historico(c.resumo, c.mensagem ? `${CARD_STATUS[c.status]}: ${c.mensagem}` : CARD_STATUS[c.status]))]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 4000);

function ActionCardView({
  card,
  onDecide,
  onNavigate,
}: {
  card: Card;
  onDecide: (decisao: "confirmar" | "cancelar") => void;
  onNavigate: () => void;
}) {
  const busy = card.status === "enviando";
  const open = card.status === "pendente" || busy;
  const alto = card.risco === 3;
  // só aceita link do WhatsApp (o servidor monta com whatsappLink)
  const wa = card.whatsapp && card.whatsapp.startsWith("https://wa.me/") ? card.whatsapp : null;
  return (
    <div
      className={cn(
        "mt-2 rounded-xl border bg-card p-3 text-sm text-foreground",
        alto ? "border-destructive/50" : "border-primary/30"
      )}
      data-testid="nix-acao"
    >
      {alto && open ? (
        <p className="flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-destructive" data-testid="nix-acao-alerta">
          <AlertTriangle className="h-3.5 w-3.5" /> {NIX_TEXT.acao.tituloAlto}
        </p>
      ) : (
        <p className="text-xs font-medium uppercase tracking-wide text-primary">{NIX_TEXT.acao.titulo}</p>
      )}
      <p className="mt-1 font-medium">{card.resumo}</p>
      {open ? (
        <>
          <p className="mt-1 text-xs text-muted-foreground">{NIX_TEXT.acao.valeAte(hora(card.expira))}</p>
          <div className="mt-2 flex gap-2">
            <Button
              type="button"
              variant={alto ? "destructive" : "default"}
              className="h-auto min-h-11 flex-1 whitespace-normal"
              disabled={busy}
              onClick={() => onDecide("confirmar")}
              data-testid="nix-acao-confirmar"
            >
              {busy ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <Check className="h-4 w-4 shrink-0" />}{" "}
              {card.botao ?? NIX_TEXT.acao.confirmar}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1"
              disabled={busy}
              onClick={() => onDecide("cancelar")}
              data-testid="nix-acao-cancelar"
            >
              {NIX_TEXT.acao.cancelar}
            </Button>
          </div>
        </>
      ) : (
        <div className="mt-2" data-testid="nix-acao-resultado">
          {card.status === "executada" ? (
            <p className="flex items-center gap-2 font-medium text-emerald-700">
              <NixPose pose="concluido" />
              <span>
                <Check className="mr-1 inline h-4 w-4" />
                {card.mensagem ?? NIX_TEXT.acao.feito}
              </span>
            </p>
          ) : card.status === "recusada" ? (
            <p className="text-muted-foreground">{NIX_TEXT.acao.cancelado}</p>
          ) : (
            <p className="text-destructive">{card.mensagem ?? NIX_TEXT.acao.vencido}</p>
          )}
          {card.status === "executada" && wa && (
            <a
              href={wa}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-md bg-whatsapp px-3 font-medium text-white"
              data-testid="link-nix-acao-whatsapp"
            >
              <MessageCircle className="h-4 w-4" /> {NIX_TEXT.acao.avisarWhatsapp}
            </a>
          )}
          {card.link && (
            <Link
              href={card.link}
              onClick={onNavigate}
              className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-2"
              data-testid="link-nix-acao"
            >
              {NIX_TEXT.acao.verNaTela}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

const br = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(iso));
/** “16/12 às 09:30” */
const brHora = (iso: string) => `${br(iso)} às ${hora(iso)}`;

/**
 * Texto da Nix: só **negrito** vira <strong>; listas com "* " / "- " viram "• "; "#" de título sai.
 * Sem HTML vindo do modelo (React escapa o resto).
 */
/** caminho do painel citado pela Nix (/admin/agenda?data=…) vira link; nada fora do /admin */
const ADMIN_PATH = /(\/admin(?:\/[\w-]+)*(?:\?[\w=&.-]*[\w=&-])?)/g;

function withLinks(part: string, key: string) {
  const pieces = part.split(ADMIN_PATH);
  if (pieces.length === 1) return part;
  return pieces.map((p, k) =>
    k % 2 === 1 ? (
      <Link key={`${key}-${k}`} href={p} className="font-medium text-primary underline underline-offset-2" data-testid="link-nix-tela">
        {p}
      </Link>
    ) : (
      p
    )
  );
}

function NixText({ text }: { text: string }) {
  const lines = text
    .split("\n")
    .map((l) => l.replace(/^\s*#{1,6}\s+/, "").replace(/^(\s*)[*-]\s+/, "$1• "));
  return (
    <>
      {lines.map((line, i) => (
        <span key={i}>
          {line.split(/(\*\*[^*]+\*\*)/g).map((part, j) =>
            part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
              <strong key={j}>{part.slice(2, -2)}</strong>
            ) : (
              withLinks(part, `${i}-${j}`)
            )
          )}
          {i < lines.length - 1 && "\n"}
        </span>
      ))}
    </>
  );
}

export function NixChat({
  mode,
  trialEndsAt,
  nivel = null,
  assistenteAte = null,
  matriz = false,
  consultas = false,
  acoes = false,
  voz = false,
}: {
  mode: Mode;
  trialEndsAt?: string | null;
  /** 95: Consultora (Profissional) ou Assistente (Equipe; primeiros dias do teste) */
  nivel?: "consultora" | "assistente" | null;
  /** teste: até quando vale a Assistente */
  assistenteAte?: string | null;
  /** quem fala é a matriz (o convite para o Equipe só aparece para ela) */
  matriz?: boolean;
  /** Fase 2: consultas aos dados ligadas (NIX_TOOLS_ENABLED) */
  consultas?: boolean;
  /** Fase 3: ações com confirmação liberadas para este espaço (só a matriz) */
  acoes?: boolean;
  /** 4b: comando de voz e “Ouvir resposta” (nível Assistente, NIX_VOICE_ENABLED) */
  voz?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  /** “Consultando a agenda…” enquanto uma ferramenta roda */
  const [toolLabel, setToolLabel] = useState<string | null>(null);
  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  /** % do teto do mês (só a matriz recebe) */
  const [pct, setPct] = useState<number | null>(null);
  /** teto do mês atingido: pausa até o dia 1º */
  const [paused, setPaused] = useState(false);
  /** aviso de limite (teto ou usos do dia), com convite para o Equipe no teste */
  const [limit, setLimit] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  /** 4b: gravação do comando de voz */
  const [rec, setRec] = useState<"parado" | "gravando" | "ouvindo">("parado");
  const [recSecs, setRecSecs] = useState(0);
  const recRef = useRef<{ mr: MediaRecorder; stream: MediaStream; timer: ReturnType<typeof setInterval>; chunks: Blob[] } | null>(null);
  /** mensagem sendo lida em voz alta (índice) */
  const [speaking, setSpeaking] = useState<number | null>(null);
  const [speakOk, setSpeakOk] = useState(false);
  useEffect(() => setSpeakOk(voz && canSpeak()), [voz]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [msgs, sending]);

  /** pergunta escrita (texto) ou comando de voz (áudio, 4b) */
  async function send(question: string | Blob) {
    const audio = typeof question === "string" ? null : question;
    const q = typeof question === "string" ? question.trim().slice(0, MAX) : "";
    if ((!q && !audio) || sending || paused) return;
    setError(null);
    setLimit(null);
    stopSpeaking();
    setSpeaking(null);
    if (!audio) setText("");
    // últimas 10 trocas (pergunta + resposta); a lista sempre alterna, então começa por uma pergunta
    const history = msgs.slice(-MAX_HISTORY_MSGS).map((m) => ({ role: m.role, text: historyText(m) }));
    // no áudio, a pergunta aparece quando chega a transcrição ({t:"voz"})
    let asked = !audio;
    if (!audio) setMsgs((m) => [...m, { role: "user", text: q }]);
    setSending(true);
    let got = "";
    let gotCard = false;
    const devolver = (msg: string) => {
      setError(msg);
      // a pergunta volta para o campo, para tentar de novo
      setMsgs((m) => (got || gotCard || !asked ? m : m.slice(0, -1)));
      if (!got && !gotCard && !audio) setText(q);
    };
    try {
      let init: RequestInit;
      if (audio) {
        const form = new FormData();
        form.append("audio", audio, audio.type === "audio/wav" ? "pedido.wav" : "pedido");
        form.append("history", JSON.stringify(history));
        init = { method: "POST", body: form };
      } else {
        init = {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: q, history }),
        };
      }
      const res = await fetch("/api/nix", init);
      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => null)) as
          | { error?: string; motivo?: "TETO" | "USOS_HOJE"; percentual?: number | null }
          | null;
        if (data?.motivo === "TETO") {
          setPaused(true);
          if (typeof data.percentual === "number") setPct(data.percentual);
        }
        if (data?.motivo === "USOS_HOJE") setLeft(0);
        if (data?.motivo) {
          setLimit(data.error ?? NIX_ERRORS.indisponivel);
          if (asked) setMsgs((m) => m.slice(0, -1));
          return;
        }
        devolver(data?.error ?? NIX_ERRORS.indisponivel);
        return;
      }

      // NDJSON: uma linha por evento; o texto aparece enquanto chega
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let fim = false;
      const handle = (ev: Evento) => {
        if (ev.t === "tool") {
          setToolLabel(ev.label);
          return;
        }
        if (ev.t !== "d") setToolLabel(null);
        if (ev.t === "voz") {
          if (!asked && ev.texto) {
            asked = true;
            setRec("parado");
            setMsgs((m) => [...m, { role: "user", text: ev.texto }]);
          }
          return;
        }
        if (ev.t === "acao") {
          gotCard = true;
          const card: Card = { ...ev.card, status: "pendente" };
          setMsgs((m) =>
            m[m.length - 1]?.role === "assistant"
              ? [...m.slice(0, -1), { ...m[m.length - 1], cards: [...(m[m.length - 1].cards ?? []), card] }]
              : [...m, { role: "assistant", text: "", cards: [card] }]
          );
          return;
        }
        if (ev.t === "d") {
          setToolLabel(null);
          got += ev.x;
          const textNow = got;
          setMsgs((m) =>
            m[m.length - 1]?.role === "assistant"
              ? [...m.slice(0, -1), { ...m[m.length - 1], text: textNow }]
              : [...m, { role: "assistant", text: textNow }]
          );
        } else if (ev.t === "fim") {
          fim = true;
          if (typeof ev.restantes === "number") setLeft(ev.restantes);
          if (typeof ev.percentual === "number") setPct(ev.percentual);
          window.dispatchEvent(new Event(NIX_ANSWERED_EVENT));
        } else if (ev.t === "erro") {
          fim = true;
          devolver(ev.error);
        }
      };
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          try {
            handle(JSON.parse(line) as Evento);
          } catch {
            // linha incompleta/estranha: ignora
          }
        }
      }
      if (!fim && !got && !gotCard) devolver(NIX_ERRORS.falhou);
    } catch {
      devolver(NIX_ERRORS.conexao);
    } finally {
      setSending(false);
      setToolLabel(null);
      if (audio) setRec("parado");
    }
  }

  /** 4b: microfone — 1º toque grava, 2º toque (ou 60 s) envia */
  async function toggleRecording() {
    if (rec === "gravando") {
      recRef.current?.mr.stop();
      return;
    }
    if (rec !== "parado" || sending || paused) return;
    setError(null);
    setLimit(null);
    if (!canRecord()) {
      setError(NIX_ERRORS.semMicrofone);
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError(NIX_ERRORS.microfone);
      return;
    }
    stopSpeaking();
    setSpeaking(null);
    const mime = recorderMime();
    const mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    const chunks: Blob[] = [];
    const started = Date.now();
    const timer = setInterval(() => {
      const secs = Math.floor((Date.now() - started) / 1000);
      setRecSecs(secs);
      if (secs >= MAX_SECONDS && mr.state === "recording") mr.stop();
    }, 250);
    recRef.current = { mr, stream, timer, chunks };
    mr.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    mr.onstop = async () => {
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      recRef.current = null;
      const raw = new Blob(chunks, { type: mr.mimeType || mime || "audio/webm" });
      // menos de 1 s: toque sem querer
      if (!raw.size || Date.now() - started < 800) {
        setRec("parado");
        return;
      }
      setRec("ouvindo");
      await send(await toWav(raw));
    };
    setRecSecs(0);
    setRec("gravando");
    mr.start();
  }

  // fechou a Nix ou saiu da tela: para o microfone e a leitura
  useEffect(() => {
    if (open) return;
    const r = recRef.current;
    if (r) {
      r.mr.onstop = null;
      clearInterval(r.timer);
      if (r.mr.state !== "inactive") r.mr.stop();
      r.stream.getTracks().forEach((t) => t.stop());
      recRef.current = null;
      setRec("parado");
    }
    stopSpeaking();
    setSpeaking(null);
  }, [open]);
  useEffect(() => () => stopSpeaking(), []);

  /** Fase 3: confirmar/cancelar um cartão (não chama o Claude, não gasta uso) */
  function patchCard(id: string, patch: Partial<Card>) {
    setMsgs((m) => m.map((msg) => (msg.cards?.some((c) => c.id === id) ? { ...msg, cards: msg.cards.map((c) => (c.id === id ? { ...c, ...patch } : c)) } : msg)));
  }
  async function decide(card: Card, decisao: "confirmar" | "cancelar") {
    if (card.status !== "pendente") return;
    if (decisao === "confirmar" && Date.parse(card.expira) <= Date.now()) {
      patchCard(card.id, { status: "vencida" });
      return;
    }
    patchCard(card.id, { status: "enviando" });
    try {
      const res = await fetch("/api/nix/acao", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: card.id, nonce: card.nonce, decisao }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok: boolean; status?: string; message?: string; error?: string; link?: string | null; whatsapp?: string | null }
        | null;
      if (data?.ok) {
        patchCard(card.id, decisao === "cancelar" ? { status: "recusada" } : { status: "executada", mensagem: data.message, link: data.link, whatsapp: data.whatsapp });
        // a tela de trás (Agenda, Clientes) mostra a mudança
        if (decisao === "confirmar") router.refresh();
      } else {
        patchCard(card.id, { status: "erro", mensagem: data?.error ?? NIX_ERRORS.falhou });
      }
    } catch {
      patchCard(card.id, { status: "erro", mensagem: NIX_ERRORS.conexao });
    }
  }

  const locked = mode === "bloqueado";

  // Fase 2: resumo do dia a cada abertura (sem Claude; falhou = só não aparece)
  useEffect(() => {
    if (!open || !consultas || locked) return;
    let alive = true;
    fetch("/api/nix/resumo", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { resumo: Resumo | null } | null) => {
        if (alive) setResumo(d?.resumo ?? null);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [open, consultas, locked]);

  // Balão de fala: aparece 1 vez por dia (neste navegador), some sozinho e ao abrir a Nix.
  const [bubble, setBubble] = useState(false);
  useEffect(() => {
    let hoje = "";
    try {
      hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
      if (localStorage.getItem(BALAO_KEY) === hoje) return;
    } catch {
      return; // sem localStorage (modo privado restrito): não mostra
    }
    const show = setTimeout(() => {
      setBubble(true);
      try {
        localStorage.setItem(BALAO_KEY, hoje);
      } catch {
        // ignora
      }
    }, BALAO_ATRASO_MS);
    const hide = setTimeout(() => setBubble(false), BALAO_ATRASO_MS + BALAO_DURACAO_MS);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, []);
  useEffect(() => {
    if (open) setBubble(false);
  }, [open]);
  // 4c: o card do Início abre a Nix; pode já perguntar (Consultora), deixar o pedido escrito (Assistente:
  // nada acontece sem o cartão de confirmação) ou começar a gravar a voz
  const fromCard = useRef<(d: NixOpenDetail) => void>(() => undefined);
  fromCard.current = (d) => {
    setOpen(true);
    if (locked) return;
    if (d.pergunta) send(d.pergunta);
    else if (d.rascunho) {
      setText(d.rascunho);
      setTimeout(() => {
        const el = inputRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }, 300);
    } else if (d.gravar && voz) toggleRecording();
  };
  useEffect(() => {
    const abrir = (e: Event) => fromCard.current((e as CustomEvent<NixOpenDetail | undefined>).detail ?? {});
    window.addEventListener(NIX_OPEN_EVENT, abrir);
    return () => window.removeEventListener(NIX_OPEN_EVENT, abrir);
  }, []);

  return (
    <>
      {bubble && !locked && (
        <div
          role="status"
          className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] right-[100px] z-40 flex max-w-[min(12rem,calc(100vw-7rem))] items-start gap-0.5 rounded-xl border border-[#C47B47]/40 bg-[#1C1917] py-1.5 pl-2.5 pr-0.5 text-xs italic text-[#F5D9B4] shadow-lg animate-in fade-in slide-in-from-right-2 lg:bottom-8 lg:right-[108px]"
          data-testid="nix-balao"
        >
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="text-left leading-snug"
            data-testid="btn-nix-balao"
          >
            {NIX_TEXT.balao}
          </button>
          <button
            type="button"
            onClick={() => setBubble(false)}
            aria-label="Fechar o balão da Nix"
            className="tap-target shrink-0 rounded-full p-1 text-[#F5D9B4]/70 hover:text-[#F5D9B4]"
            data-testid="btn-nix-balao-fechar"
          >
            <X className="h-3 w-3" />
          </button>
          {/* ponta do balão, apontando para a personagem */}
          <span
            aria-hidden
            className="absolute -right-[6px] bottom-3.5 h-2.5 w-2.5 rotate-45 border-r border-t border-[#C47B47]/40 bg-[#1C1917]"
          />
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={locked ? "Nix descansando (acorda no plano Profissional)" : "Abrir a Nix, assistente"}
        className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-40 h-[72px] w-[72px] rounded-full border border-primary/25 bg-[radial-gradient(circle_at_50%_35%,#FFF8EE,#F5D9B4)] shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-95 lg:bottom-6 lg:right-6"
        data-testid="btn-nix"
      >
        {/* Grátis e Básico: a Nix descansando (parada, sem balão), no lugar do cadeado */}
        <span className={cn("pointer-events-none absolute -left-2 -top-3 block h-[88px] w-[88px]", !locked && "nix-float")}>
          <Image
            src={locked ? "/nix/poses/pausada.webp" : "/nix/nix.webp"}
            alt=""
            width={256}
            height={256}
            className="h-full w-full object-contain drop-shadow-[0_2px_3px_rgba(28,25,23,0.25)]"
          />
        </span>
      </button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md" data-testid="nix-painel">
          <div className="border-b px-4 py-3 pr-14">
            <SheetTitle className="flex items-center gap-2 font-heading text-2xl">
              <Image src="/nix/nix.webp" alt="" width={40} height={40} className="h-10 w-10 object-contain" /> Nix
              <Ajuda id="nix" className="-ml-1" />
            </SheetTitle>
            <SheetDescription>
              {!locked && nivel ? (
                <span className="font-medium text-primary" data-testid="nix-nivel">
                  {NIX_TEXT.nivelNome[nivel]} ·{" "}
                </span>
              ) : null}
              {NIX_TEXT.subtitulo}
            </SheetDescription>
          </div>

          {locked ? (
            <div className="space-y-4 p-4">
              <div className="flex items-start gap-3" data-testid="nix-descansando">
                <NixPose pose="pausada" className="h-24" />
                <p className="rounded-[16px_16px_16px_4px] border border-[#C47B47]/40 bg-[#1C1917] p-3 text-sm italic leading-snug text-[#F5D9B4]">
                  {matriz ? NIX_PROMO.inicio.descansandoFala : NIX_PROMO.inicio.descansandoFalaRecepcao}
                </p>
              </div>
              {matriz && <LockedFeatureCard feature="nix" />}
            </div>
          ) : (
            <>
              {mode === "teste" && trialEndsAt && (
                <div className="border-b bg-amber-50 px-4 py-2 text-sm text-amber-900" data-testid="nix-faixa-teste">
                  {nivel === "assistente" && assistenteAte
                    ? NIX_TEXT.faixaTesteAssistente(brHora(assistenteAte))
                    : nivel === "consultora"
                      ? NIX_TEXT.faixaTesteConsultora(br(trialEndsAt))
                      : NIX_TEXT.faixaTeste(br(trialEndsAt))}{" "}
                  <Link href="/admin/assinatura" className="inline-flex min-h-11 items-center font-semibold underline" onClick={() => setOpen(false)}>
                    {NIX_TEXT.continuarEquipe}
                  </Link>
                  {left !== null && (
                    <span className="block text-xs" data-testid="nix-usos-restantes">
                      {NIX_TEXT.usosRestantes(left)}
                    </span>
                  )}
                </div>
              )}

              {mode === "pago" && nivel === "consultora" && matriz && (
                <div className="border-b bg-secondary/60 px-4 py-2 text-sm" data-testid="nix-faixa-consultora">
                  {NIX_TEXT.faixaConsultora}{" "}
                  <Link
                    href="/admin/assinatura"
                    className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                    onClick={() => setOpen(false)}
                    data-testid="link-nix-ver-planos"
                  >
                    {NIX_TEXT.verPlanos}
                  </Link>
                </div>
              )}
              {mode === "pago" && left !== null && left <= 5 && (
                <p className="border-b px-4 py-2 text-xs text-muted-foreground" data-testid="nix-usos-restantes-pago">
                  {NIX_TEXT.usosRestantes(left)}
                </p>
              )}
              {pct !== null && pct >= AVISO_PCT && (
                <div className="border-b bg-secondary/60 px-4 py-2 text-sm" data-testid="nix-aviso-80">
                  <p>{NIX_TEXT.aviso80(pct)}</p>
                  <div
                    className="mt-1 h-1.5 overflow-hidden rounded-full bg-border"
                    role="progressbar"
                    aria-label="Uso da Nix no mês"
                    aria-valuenow={Math.min(Math.round(pct), 100)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(pct, 100)}%` }} />
                  </div>
                </div>
              )}

              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4" data-testid="nix-mensagens">
                {msgs.length === 0 && (
                  <div className="space-y-3">
                    <p className="text-sm text-muted-foreground">
                      {acoes ? NIX_TEXT.boasVindasAcoes : consultas ? NIX_TEXT.boasVindasConsultas : NIX_TEXT.boasVindas}
                    </p>
                    {consultas && resumo && (
                      <div className="rounded-xl border bg-card p-3 text-sm" data-testid="nix-resumo-dia">
                        <p className="font-medium">{NIX_TEXT.resumoTitulo}</p>
                        <p className="text-muted-foreground">{NIX_TEXT.resumoLinha(resumo)}</p>
                      </div>
                    )}
                    <div className="flex flex-col gap-2">
                      {(acoes ? NIX_TEXT.sugestoesAcoes : consultas ? NIX_TEXT.sugestoesConsultas : NIX_TEXT.sugestoes).map((s, i) => (
                        <Button
                          key={s}
                          type="button"
                          variant="outline"
                          className="h-auto min-h-11 justify-start whitespace-normal text-left"
                          onClick={() => send(s)}
                          disabled={sending || paused}
                          data-testid={`btn-nix-sugestao-${i}`}
                        >
                          {s}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
                {msgs.map((m, i) => (
                  <div
                    key={i}
                    className={cn(
                      "max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm",
                      m.role === "user" ? "ml-auto bg-primary text-primary-foreground" : "bg-secondary text-foreground"
                    )}
                  >
                    {m.role === "assistant" ? <NixText text={m.text} /> : m.text}
                    {m.role === "assistant" && speakOk && m.text.trim() && !(sending && i === msgs.length - 1) && (
                      <button
                        type="button"
                        onClick={() => {
                          if (speaking === i) {
                            stopSpeaking();
                            setSpeaking(null);
                          } else {
                            setSpeaking(i);
                            speak(m.text, () => setSpeaking((cur) => (cur === i ? null : cur)));
                          }
                        }}
                        className="mt-1 flex min-h-11 items-center gap-1 text-xs font-medium text-primary"
                        data-testid={`btn-nix-ouvir-${i}`}
                      >
                        {speaking === i ? <Square className="h-3.5 w-3.5" /> : <Volume2 className="h-4 w-4" />}
                        {speaking === i ? NIX_TEXT.voz.pararOuvir : NIX_TEXT.voz.ouvir}
                      </button>
                    )}
                    {m.cards?.map((c) => (
                      <ActionCardView key={c.id} card={c} onDecide={(d) => decide(c, d)} onNavigate={() => setOpen(false)} />
                    ))}
                  </div>
                ))}
                {sending && (toolLabel || msgs[msgs.length - 1]?.role !== "assistant") && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="nix-pensando">
                    <NixPose pose={rec === "ouvindo" ? "ouvindo" : "pensando"} />
                    <Loader2 className="h-4 w-4 animate-spin" />{" "}
                    {toolLabel ?? (rec === "ouvindo" ? NIX_TEXT.voz.transcrevendo : NIX_TEXT.pensando)}
                  </div>
                )}
                <div ref={endRef} />
              </div>

              <form
                className="space-y-2 border-t p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  send(text);
                }}
              >
                {limit && (
                  <div className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900" data-testid="nix-limite">
                    <p className="flex items-center gap-2">
                      <NixPose pose="pausada" />
                      <span>{limit}</span>
                    </p>
                    {mode === "teste" && (
                      <Link
                        href="/admin/assinatura?plano=equipe"
                        className="inline-flex min-h-11 items-center font-semibold underline"
                        onClick={() => setOpen(false)}
                        data-testid="link-nix-equipe"
                      >
                        {NIX_TEXT.continuarEquipe}
                      </Link>
                    )}
                  </div>
                )}
                {error && (
                  <p className="flex items-center gap-2 rounded-lg bg-red-50 p-2 text-sm text-destructive" data-testid="nix-erro">
                    <NixPose pose="alerta" />
                    <span>{error}</span>
                  </p>
                )}
                {voz && rec === "gravando" && (
                  <p className="flex items-center gap-2 rounded-lg bg-red-50 p-2 text-sm text-red-800" role="status" data-testid="nix-gravando">
                    <NixPose pose="ouvindo" />
                    <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-red-600" />
                    {NIX_TEXT.voz.gravando(recSecs)}
                  </p>
                )}
                <div className="flex items-end gap-2">
                  <Textarea
                    ref={inputRef}
                    value={text}
                    onChange={(e) => setText(e.target.value.slice(0, MAX))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        send(text);
                      }
                    }}
                    rows={2}
                    placeholder={NIX_TEXT.placeholder}
                    disabled={paused || rec !== "parado"}
                    aria-label="Pergunta para a Nix"
                    className="min-h-11 flex-1 resize-none"
                    data-testid="input-nix"
                  />
                  {voz && (
                    <Button
                      type="button"
                      size="icon"
                      variant={rec === "gravando" ? "destructive" : "outline"}
                      className="h-11 w-11 shrink-0"
                      disabled={paused || (sending && rec !== "gravando") || rec === "ouvindo"}
                      onClick={toggleRecording}
                      aria-label={rec === "gravando" ? NIX_TEXT.voz.parar : NIX_TEXT.voz.gravar}
                      aria-pressed={rec === "gravando"}
                      data-testid="btn-nix-microfone"
                    >
                      {rec === "gravando" ? <Square className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                    </Button>
                  )}
                  <Button
                    type="submit"
                    size="icon"
                    className="h-11 w-11 shrink-0"
                    disabled={sending || paused || !text.trim()}
                    aria-label="Enviar"
                    data-testid="btn-nix-enviar"
                  >
                    <SendHorizontal className="h-5 w-5" />
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {voz ? `${NIX_TEXT.voz.dica} ` : ""}
                  {NIX_TEXT.rodape}
                </p>
              </form>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
