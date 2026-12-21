"use client";

// Nix atendente na vitrine (103, etapa 3): botão flutuante + conversa com o cliente final.
// A resposta chega inteira (server action, sem streaming); enquanto isso, três pontinhos.
// O cartão “Seu pedido” abre o agendamento da vitrine já em “Seus dados” (NIX_BOOK_EVENT).
import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarCheck, Loader2, SendHorizontal } from "lucide-react";
import { askNixVitrine, startNixVitrine } from "@/app/v/[slug]/nix-actions";
import { NIX_BOOK_EVENT, type NixBookDetail } from "@/components/vitrine/book-trigger";
import { TurnstileWidget } from "@/components/vitrine/booking-wizard";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { NIX_VITRINE_TEXT as T } from "@/content/nix";
import type { VitrineCard } from "@/lib/nix/vitrine";
import { cn } from "@/lib/utils";

type Msg = { role: "user" | "assistant"; text: string; card?: VitrineCard; error?: boolean };

export function NixVitrine({ slug, businessName }: { slug: string; businessName: string }) {
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState("");
  const [chatId, setChatId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [ended, setEnded] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const onToken = useCallback((t: string) => setToken(t), []);

  // Turnstile resolvido → abre a conversa (sem custo de IA: a saudação é fixa)
  useEffect(() => {
    if (!open || chatId || !token || starting || ended) return;
    setStarting(true);
    setStartError(null);
    startNixVitrine({ slug, token }).then((r) => {
      setStarting(false);
      if (!r) return;
      if (!r.ok) {
        setStartError(r.error);
        setToken("");
        return;
      }
      setChatId(r.chatId);
      setMsgs([{ role: "assistant", text: T.hello(businessName) }]);
    });
  }, [open, chatId, token, starting, ended, slug, businessName]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, busy]);

  async function send(raw: string) {
    const message = raw.trim();
    if (!message || !chatId || busy || ended) return;
    // a saudação fixa não vai para o modelo; erros também não
    const history = msgs.filter((m, i) => i > 0 && !m.error).map((m) => ({ role: m.role, text: m.text }));
    setMsgs((m) => [...m, { role: "user", text: message }]);
    setText("");
    setBusy(true);
    const r = await askNixVitrine({ slug, chatId, history, message });
    setBusy(false);
    if (!r) return;
    if (!r.ok) {
      setMsgs((m) => [...m, { role: "assistant", text: r.error, error: true }]);
      if (r.ended) setEnded(true);
      return;
    }
    setMsgs((m) => [...m, { role: "assistant", text: r.text, card: r.card }]);
  }

  function sendCard(card: VitrineCard) {
    if (!chatId) return;
    const detail: NixBookDetail = {
      chatId,
      serviceId: card.serviceId,
      date: card.date,
      time: card.time,
      professionalId: card.professionalId,
    };
    setOpen(false);
    // espera o diálogo da Nix fechar antes de abrir o agendamento
    setTimeout(() => window.dispatchEvent(new CustomEvent(NIX_BOOK_EVENT, { detail })), 150);
  }

  const canType = !!chatId && !ended;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-24 right-4 z-40 flex items-center gap-2 rounded-full bg-[#1C1917] py-1.5 pl-1.5 pr-4 text-sm font-semibold text-[#F5D9B4] shadow-lg transition-transform active:scale-95"
        aria-label={T.button}
        data-testid="btn-nix-vitrine"
      >
        <span className="grid h-11 w-11 place-items-center overflow-hidden rounded-full bg-[#F5D9B4]">
          <Image src="/nix/nix.webp" alt="" width={44} height={44} className="h-11 w-11 object-cover" />
        </span>
        <span className="hidden sm:inline">{T.button}</span>
        <span className="sm:hidden">Nix</span>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[92svh] w-[calc(100%-1rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-2xl p-0">
          <DialogHeader className="flex-row items-center gap-3 space-y-0 border-b p-4 pr-14 text-left">
            <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-full bg-[#F5D9B4]">
              <Image src="/nix/nix.webp" alt="" width={48} height={48} className="h-12 w-12 object-cover" />
            </span>
            <div className="min-w-0">
              <DialogTitle className="font-heading text-xl">{T.title}</DialogTitle>
              <DialogDescription className="text-xs">{T.subtitle(businessName)}</DialogDescription>
            </div>
          </DialogHeader>

          <div className="min-h-[240px] flex-1 space-y-3 overflow-y-auto p-4" data-testid="nix-vitrine-conversa" aria-live="polite">
            {!chatId && (
              <div className="space-y-3 text-sm" data-testid="nix-vitrine-inicio">
                <p className="text-muted-foreground">{T.robot}</p>
                {!ended && open && <TurnstileWidget onToken={onToken} />}
                {starting && (
                  <p className="flex items-center gap-2 text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> {T.start}…
                  </p>
                )}
                {startError && (
                  <p className="rounded-lg bg-red-50 p-3 text-destructive" data-testid="nix-vitrine-erro-inicio">
                    {startError}
                  </p>
                )}
              </div>
            )}

            {msgs.map((m, i) => (
              <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm",
                    m.role === "user"
                      ? "rounded-br-sm bg-primary text-primary-foreground"
                      : m.error
                        ? "rounded-bl-sm bg-red-50 text-destructive"
                        : "rounded-bl-sm bg-secondary"
                  )}
                >
                  {m.text}
                  {m.card && <OrderCard card={m.card} onSend={() => sendCard(m.card!)} />}
                </div>
              </div>
            ))}

            {busy && (
              <div className="flex justify-start" data-testid="nix-vitrine-pensando">
                <span className="flex items-center gap-1 rounded-2xl rounded-bl-sm bg-secondary px-4 py-3" aria-label={T.thinking}>
                  {[0, 1, 2].map((d) => (
                    <span
                      key={d}
                      className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground/70"
                      style={{ animationDelay: `${d * 150}ms` }}
                    />
                  ))}
                </span>
              </div>
            )}

            {chatId && msgs.length === 1 && !busy && (
              <div className="flex flex-wrap gap-2" data-testid="nix-vitrine-sugestoes">
                {T.suggestions.map((q, i) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => send(q)}
                    className="min-h-11 rounded-full border bg-card px-3 text-sm hover:border-primary"
                    data-testid={`nix-vitrine-sugestao-${i + 1}`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
            {ended && <p className="text-center text-xs text-muted-foreground">{T.ended}</p>}
            <div ref={endRef} />
          </div>

          <form
            className="border-t p-3"
            onSubmit={(e) => {
              e.preventDefault();
              send(text);
            }}
          >
            <div className="flex items-end gap-2">
              <Textarea
                value={text}
                onChange={(e) => setText(e.target.value.slice(0, 500))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send(text);
                  }
                }}
                rows={1}
                placeholder={T.placeholder}
                disabled={!canType || busy}
                className="max-h-28 min-h-11 resize-none text-base"
                aria-label={T.placeholder}
                data-testid="nix-vitrine-input"
              />
              <Button
                type="submit"
                size="icon"
                className="h-11 w-11 shrink-0"
                disabled={!canType || busy || !text.trim()}
                aria-label={T.send}
                data-testid="nix-vitrine-enviar"
              >
                <SendHorizontal className="h-5 w-5" />
              </Button>
            </div>
            <p className="mt-1.5 text-[11px] text-muted-foreground">{T.privacy}</p>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function OrderCard({ card, onSend }: { card: VitrineCard; onSend: () => void }) {
  const day = format(new Date(`${card.date}T12:00:00`), "EEEE, dd/MM", { locale: ptBR });
  return (
    <div className="mt-3 rounded-xl border bg-card p-3 text-foreground" data-testid="nix-vitrine-cartao">
      <p className="flex items-center gap-1.5 font-semibold">
        <CalendarCheck className="h-4 w-4 text-primary" /> {T.cardTitle}
      </p>
      <p className="mt-1.5 font-medium">{card.serviceName}</p>
      <p className="text-muted-foreground first-letter:uppercase">
        {day} às {card.time}, {T.cardWith(card.professionalName)}
      </p>
      <p className="text-muted-foreground">{card.price}</p>
      <p className="mt-1.5 text-xs text-muted-foreground">{T.cardWaiting}</p>
      <Button type="button" className="mt-3 h-11 w-full" onClick={onSend} data-testid="btn-nix-vitrine-enviar-pedido">
        {T.cardSend}
      </Button>
    </div>
  );
}
