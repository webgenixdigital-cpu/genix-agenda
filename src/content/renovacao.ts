// Renovação da assinatura (107): o que a Nix diz ao dono do espaço, sempre com cordialidade.
// Aviso: de 3 dias antes até o dia do vencimento. Bloqueio: do dia seguinte em diante, até pagar.
import { blockDate, brDate, type RenewalNoticeData } from "@/lib/renewal-public";
import { brl } from "@/lib/format";

const fee = (r: Pick<RenewalNoticeData, "cycle">) => (r.cycle === "anual" ? "anuidade" : "mensalidade");
const when = (days: number, due: string) =>
  days === 0 ? `hoje, ${brDate(due)}` : days === 1 ? `amanhã, ${brDate(due)}` : `em ${days} dias, no dia ${brDate(due)}`;

export const RENEWAL_TEXT = {
  notice: {
    title: "Sua renovação está chegando",
    hello: (name: string, r: RenewalNoticeData, days: number) =>
      `Oi, ${name}! Aqui é a Nix. Passei para lembrar que a ${fee(r)} do seu plano ${r.planName} vence ${when(days, r.dueDate)}.`,
    warn: (r: RenewalNoticeData) =>
      `Para a sua agenda seguir aberta, o pagamento precisa ser feito até ${brDate(r.dueDate)}. Sem ele, a agenda fica bloqueada a partir de ${brDate(blockDate(r.dueDate))}, e eu não quero que isso atrapalhe o seu dia.`,
    warnCard: (r: RenewalNoticeData) =>
      `A cobrança é feita sozinha no seu cartão; só confira se ele está válido e com limite. Se ela não for aprovada até ${brDate(r.dueDate)}, a agenda fica bloqueada a partir de ${brDate(blockDate(r.dueDate))}.`,
    later: "Agora não",
  },
  blocked: {
    title: "Sua agenda está bloqueada",
    hello: (name: string, r: RenewalNoticeData) =>
      `Oi, ${name}! Aqui é a Nix. Ainda não encontrei o pagamento da ${fee(r)} do seu plano ${r.planName}, que venceu em ${brDate(r.dueDate)}. Por isso, a agenda ficou bloqueada.`,
    warn: "Não se preocupe: seus agendamentos, clientes e histórico estão guardados. Assim que o pagamento for confirmado, tudo volta a funcionar, e eu volto a trabalhar com você.",
    signOut: "Sair",
    plan: "Ver minha assinatura",
    support: "Falar com a equipe",
    supportMessage: "Minha agenda está bloqueada por falta de pagamento e preciso de ajuda.",
  },
  due: "Vencimento",
  value: "Valor",
  pay: "Pagar agora",
  /** cartão: a fatura serve para antecipar ou pagar de outro jeito */
  openInvoice: "Abrir a fatura",
  paid: "Já paguei",
  checking: "Conferindo…",
  noInvoice: "Não consegui abrir a sua fatura agora. Toque em “Já paguei” para tentar de novo ou fale com a equipe.",
  confirmed: "Pagamento confirmado. Obrigada! Sua agenda está em dia.",
  notFound: "Ainda não recebi a confirmação do pagamento. O Pix costuma cair em instantes; no cartão pode levar alguns minutos.",
  offline: "Não consegui conferir agora. Verifique a internet e tente de novo.",
  annual: {
    title: (r: RenewalNoticeData) => `Plano ${r.planName} anual`,
    price: (total: number) => `${brl(total)} por ano`,
    save: (total: number, twelve: number) => {
      const pct = Math.round(((twelve - total) / twelve) * 100);
      return `Economia de ${brl(twelve - total)}${pct >= 1 ? ` (${pct}% de desconto)` : ""} em relação a 12 mensalidades, que somam ${brl(twelve)}.`;
    },
    how: "Você paga 1 vez e fica 1 ano sem se preocupar com a mensalidade. A mensalidade em aberto é cancelada quando o anual for pago.",
    cta: "Quero o anual",
    ctaOpen: "Pagar o anual",
  },
} as const;
