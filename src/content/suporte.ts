// Suporte do painel (botão no menu): textos, perguntas frequentes e o WhatsApp oficial do Genix Agenda.
// Trocou o número? Mude só SUPPORT_WHATSAPP: a tela, a mensagem e o link leem daqui.
import type { NavRole } from "@/components/admin/nav-config";
import { PLAN_PROMISE, planNote } from "@/content/planos";

/** WhatsApp oficial do sistema (provisório, 24/12/2026): país + DDD + número, só dígitos */
export const SUPPORT_WHATSAPP = "5535987096476";

export const SUPPORT_MAX = 1000;

const PAPEL: Record<NavRole, string> = {
  owner: "Matriz",
  reception: "Recepção",
  staff: "Profissional",
  viewer: "Demonstração",
};

/** Mensagem que abre no WhatsApp: quem fala + o que a pessoa escreveu */
export const supportMessage = (i: { businessName: string; slug: string; role: NavRole; text: string }) =>
  `Olá! Preciso de ajuda com o Genix Agenda.\nEspaço: ${i.businessName} (${i.slug})\nAcesso: ${PAPEL[i.role]}\n\n${i.text.trim()}`;

export const SUPPORT_TEXT = {
  menu: "Suporte",
  titulo: "Suporte",
  subtitulo: "Como podemos ajudar?",
  voltar: "Suporte",
  nix: {
    hint: "Tire dúvidas sobre o sistema na hora.",
    hintDescansando: "Descansando. Ela tira dúvidas a partir do plano Profissional.",
  },
  faq: { titulo: "Perguntas frequentes", hint: "Respostas rápidas para as dúvidas mais comuns.", abrir: "Abrir a tela" },
  mensagem: {
    titulo: "Falar com a equipe",
    hint: "Escreva sua mensagem e envie pelo WhatsApp.",
    campo: "Sua mensagem",
    placeholder: "Conte o que aconteceu ou qual é a sua dúvida.",
    observacaoTitulo: "Observação",
    observacao: "Após o recebimento da sua mensagem, nossa equipe responderá o mais breve possível com o atendimento.",
    identificacao: "O nome do seu espaço e o seu tipo de acesso vão junto. Não envie senhas nem dados de cartão.",
    enviar: "Enviar pelo WhatsApp",
    comoEnvia: "O WhatsApp abre com a mensagem pronta. Toque em enviar por lá para ela chegar até nós.",
    aberto: "Abrimos o WhatsApp com a sua mensagem. Falta só tocar em enviar por lá.",
  },
} as const;

export type SupportFaq = {
  id: string;
  q: string;
  a: string;
  /** ausente = todos os papéis */
  roles?: NavRole[];
  /** tela que resolve */
  href?: string;
};

const MATRIZ: NavRole[] = ["owner", "viewer"];
const BALCAO: NavRole[] = ["owner", "reception", "viewer"];

export const SUPPORT_FAQ: SupportFaq[] = [
  {
    id: "agendar",
    q: "Como marco um horário para um cliente?",
    a: "Na Agenda, toque em “Novo agendamento”, digite o WhatsApp do cliente e escolha o serviço, o dia, o horário livre e o profissional.",
    href: "/admin/agenda",
  },
  {
    id: "remarcar",
    q: "O cliente pediu para mudar o horário. O que faço?",
    a: "Abra o atendimento na Agenda e toque em “Remarcar”. Não precisa cancelar e marcar de novo: o histórico fica guardado e o cliente não recebe mensagens repetidas.",
    href: "/admin/agenda",
  },
  {
    id: "pagar-depois",
    q: "O cliente vai pagar depois. Como concluo o atendimento?",
    a: `No “Concluir”, toque em “Escolher depois”. O atendimento fica com o selo “Pagamento pendente” até você tocar em “Registrar pagamento”. ${planNote("financeiro")}`,
    href: "/admin/agenda",
  },
  {
    id: "reabrir",
    q: "Concluí um atendimento por engano. Dá para desfazer?",
    a: "Sim. Toque em “Reabrir” no atendimento concluído e conclua de novo com os dados certos. O lançamento automático sai do caixa. A recepção só pode reabrir atendimentos de até 30 dias.",
    roles: BALCAO,
    href: "/admin/agenda",
  },
  {
    id: "lembretes",
    q: "Como lembro os clientes do horário de amanhã?",
    a: `Na tela Lembretes, toque em “Enviar lembrete”: o WhatsApp abre com a mensagem pronta e você envia. ${planNote("lembretes")}`,
    href: "/admin/lembretes",
  },
  {
    id: "bloqueio",
    q: "Como fecho a agenda para almoço, folga ou férias?",
    a: `Na tela Bloqueios, toque em “Novo bloqueio” e escolha os dias e horários. Atendimentos já marcados não são cancelados. ${planNote("bloqueios")}`,
    href: "/admin/bloqueios",
  },
  {
    id: "whatsapp",
    q: "Por que as mensagens automáticas não estão saindo?",
    a: `Veja em Configurações › WhatsApp automático se o seu WhatsApp está conectado, se “Enviar mensagens automaticamente” está ligado e quais mensagens estão escolhidas. Elas saem das 8h às 20h, com intervalo entre uma e outra. Se aparecer que o envio precisa ser liberado, fale com a nossa equipe. ${planNote("whatsapp")}`,
    roles: MATRIZ,
    href: "/admin/configuracoes/whatsapp",
  },
  {
    id: "vitrine",
    q: "Por que o cliente não consegue agendar pelo meu link?",
    a: `${PLAN_PROMISE.vitrineFrom}. No Grátis e no Básico, o link é um cartão de visita com o botão do WhatsApp. Se você já tem a vitrine, confira os dias e horários de atendimento.`,
    roles: MATRIZ,
    href: "/admin/configuracoes/horarios",
  },
  {
    id: "equipe",
    q: "Como dou acesso para a minha equipe?",
    a: `Em Configurações › Equipe, escolha o tipo de acesso e informe o e-mail da pessoa. Ela recebe um e-mail para criar a senha. Recepção: a partir do Profissional. Acesso de cada profissional: plano Equipe.`,
    roles: MATRIZ,
    href: "/admin/profissionais",
  },
  {
    id: "gratis",
    q: "O que acontece quando o período grátis termina?",
    a: PLAN_PROMISE.freeOver,
    roles: ["owner"],
    href: "/admin/assinatura",
  },
  {
    id: "vencimento",
    q: "O que acontece se eu não pagar a renovação no prazo?",
    a: "A Nix avisa a partir de 3 dias antes. Sem pagamento até o dia do vencimento, a agenda fica bloqueada no dia seguinte. Quando o pagamento é confirmado, tudo volta na hora. Nada é apagado.",
    roles: ["owner"],
    href: "/admin/assinatura",
  },
  {
    id: "plano",
    q: "Como troco de plano?",
    a: "Em Configurações › Assinatura. No plano mensal, subir de plano vale na hora e o novo valor entra na próxima cobrança. Ir para um plano menor começa na próxima renovação.",
    roles: ["owner"],
    href: "/admin/assinatura",
  },
  {
    id: "senha",
    q: "Esqueci minha senha. Como entro?",
    a: "Na tela de entrada, use “Esqueci minha senha” e informe o seu e-mail. Você recebe um link para criar uma senha nova.",
  },
];

export const supportFaqFor = (role: NavRole) => SUPPORT_FAQ.filter((f) => !f.roles || f.roles.includes(role));
