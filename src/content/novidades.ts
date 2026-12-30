// Novidades da semana no Início (flashs). Textos aprovados pelo Leonardo em 18/12/2026.
//
// Como publicar uma rodada nova:
//  1. Acrescente os flashs em NOVIDADES (mais novos primeiro), cada um com `ate` = último dia no ar
//     (7 dias depois da publicação) e o filtro: `nicho`, `plano` mínimo e `papeis`.
//  2. `textos(ctx)` devolve o texto do papel/nicho de quem está vendo, ou null para esconder.
//  3. Nunca escreva novidade do nicho pet sem `nicho: "pet"` (manicure não pode ver pet).
// O convite da Nix (NIX_CONVITE) é fixo: fica sempre no último card para Grátis e Básico (matriz).
// Seleção em lib/novidades.ts; tela em components/admin/inicio/news-flashes.tsx.

import type { NixOpenDetail } from "@/content/nix";

export type NovidadePapel = "matriz" | "recepcao" | "profissional";
export type NovidadePlano = "gratis" | "basico" | "profissional" | "equipe";

/** O que a tela sabe de quem está vendo (montado no Início) */
export type NovidadeCtx = {
  today: string;
  pet: boolean;
  papel: NovidadePapel;
  /** plano de acesso (Grátis no prazo = Básico) */
  plano: NovidadePlano;
  whatsappAuto: boolean;
  googleReviewSet: boolean;
  petsIncompletos: number;
  nix: { nivel: "consultora" | "assistente" | null; bloqueada: boolean; acoes: boolean; voz: boolean };
};

export type NovidadeIcone = "agenda" | "menu" | "estrela" | "whatsapp" | "pacote" | "nix" | "pet" | "fatura" | "carro";

export type NovidadeAcao = { label: string; href: string } | { label: string; nix: NixOpenDetail };

export type NovidadeTexto = { titulo: string; texto: string; acao?: NovidadeAcao };

export type Novidade = {
  id: string;
  /** data da novidade (aparece no card) */
  data: string;
  /** último dia no ar (inclusive) */
  ate: string;
  icone: NovidadeIcone;
  /** "pet" = só nicho pet; "sem-pet" = todos menos pet; ausente = todos */
  nicho?: "pet" | "sem-pet";
  plano?: Exclude<NovidadePlano, "gratis">;
  papeis?: NovidadePapel[];
  textos: (c: NovidadeCtx) => NovidadeTexto | null;
};

const AGENDA = { label: "Abrir a agenda", href: "/admin/agenda" };
const CLIENTES = { label: "Ver clientes", href: "/admin/clientes" };

// Rodada de 18/12/2026 (novidades de 11/12 a 18/12), no ar até 26/12
const ATE_1 = "2026-12-26";

export const NOVIDADES: Novidade[] = [
  {
    id: "2026-12-pet-tutor-unico",
    data: "2026-12-30",
    ate: "2027-01-06",
    icone: "fatura",
    nicho: "pet",
    plano: "basico",
    papeis: ["matriz", "recepcao"],
    textos: () => ({
      titulo: "Pets do mesmo tutor, uma conta só",
      texto:
        "A agenda avisa quando pets do mesmo tutor estão em horários separados no mesmo dia e ajuda a juntar. No Concluir e em Pagamentos pendentes, dá para receber tudo dele de uma vez.",
      acao: AGENDA,
    }),
  },
  {
    id: "2026-12-pet-leva-traz-a-parte",
    data: "2026-12-29",
    ate: "2027-01-05",
    icone: "carro",
    nicho: "pet",
    plano: "basico",
    papeis: ["matriz", "recepcao"],
    textos: () => ({
      titulo: "Leva e traz sempre somado na conta",
      texto:
        "No pacote, o leva e traz agora soma no total, só pelas visitas em que for usado. No avulso, ele soma na comanda do dia. O que ficar sem pagar aparece no “Em aberto” da ficha do tutor, inclusive de visitas antigas.",
      acao: CLIENTES,
    }),
  },
  {
    id: "2026-12-menu-novo",
    data: "2026-12-18",
    ate: ATE_1,
    icone: "menu",
    textos: (c) =>
      c.papel === "matriz"
        ? {
            titulo: "Menu novo, mais fácil de achar",
            texto:
              "O menu ficou mais curto e as funções de cada área viraram cards. Lembretes, Bloqueios, Equipe e Assinatura agora ficam em Configurações. No celular, o menu fica na parte de baixo.",
            acao: { label: "Ver Configurações", href: "/admin/configuracoes" },
          }
        : {
            titulo: "Menu novo, mais fácil de achar",
            texto: c.pet
              ? "O menu ficou mais curto. Lembretes, Bloqueios e Leva e traz agora ficam em Rotina. No celular, o menu fica na parte de baixo."
              : "O menu ficou mais curto. Lembretes e Bloqueios agora ficam em Rotina. No celular, o menu fica na parte de baixo.",
            acao: { label: "Ver Rotina", href: "/admin/rotina" },
          },
  },
  {
    id: "2026-12-whatsapp-1-por-dia",
    data: "2026-12-18",
    ate: ATE_1,
    icone: "whatsapp",
    plano: "profissional",
    papeis: ["matriz", "recepcao"],
    textos: (c) =>
      !c.whatsappAuto
        ? null
        : {
            titulo: "Uma mensagem por cliente por dia",
            texto: c.pet
              ? "Cada tutor recebe no máximo uma confirmação ou lembrete por dia. Com vários pets no mesmo dia, vai uma mensagem só com a lista, por exemplo “Banho (Rex) e Tosa (Mel)”."
              : "Cada cliente recebe no máximo uma confirmação ou lembrete de véspera por dia. Quem tem dois horários no mesmo dia recebe uma mensagem só, com tudo junto.",
            acao: { label: "Ver lembretes", href: "/admin/lembretes" },
          },
  },
  {
    id: "2026-12-avaliacao-google",
    data: "2026-12-17",
    ate: ATE_1,
    icone: "estrela",
    plano: "profissional",
    textos: (c) =>
      c.papel === "matriz"
        ? {
            titulo: "Avaliações agora vão para o Google",
            texto:
              "Cole o link de avaliação do seu Perfil da Empresa em Configurações → Avaliações no Google. O botão “Avaliação” do atendimento concluído passa a mandar esse link pelo WhatsApp, e as notas aparecem para quem procura você no Google.",
            acao: { label: "Colar meu link", href: "/admin/configuracoes/avaliacoes" },
          }
        : c.googleReviewSet
          ? {
              titulo: "Avaliações agora vão para o Google",
              texto: "O botão “Avaliação” do atendimento concluído agora leva o cliente direto para avaliar o espaço no Google.",
              acao: AGENDA,
            }
          : null,
  },
  {
    id: "2026-12-baixa-pacote",
    data: "2026-12-16",
    ate: ATE_1,
    icone: "pacote",
    plano: "profissional",
    papeis: ["matriz", "recepcao"],
    textos: () => ({
      titulo: "Baixa de pacote com tudo agendado",
      texto:
        "Se todas as sessões do pacote já estão marcadas e você dá baixa manual, o sistema tira o serviço da última data agendada (ou cancela essa data, se só tinha ele). O saldo do pacote fica sempre certo.",
      acao: CLIENTES,
    }),
  },
  {
    id: "2026-12-nix-assistente",
    data: "2026-12-14",
    ate: ATE_1,
    icone: "nix",
    papeis: ["matriz", "recepcao"],
    textos: (c) =>
      c.nix.nivel !== "assistente"
        ? null
        : c.papel === "matriz" && c.nix.acoes
          ? {
              titulo: "A Nix agenda por você, até por voz",
              texto: c.nix.voz
                ? "Peça “agende a Ana amanhã às 15h para corte”, digitando ou pelo microfone. A Nix monta o pedido e só faz depois que você toca em Confirmar."
                : "Peça “agende a Ana amanhã às 15h para corte”. A Nix monta o pedido e só faz depois que você toca em Confirmar.",
              acao: { label: "Falar com a Nix", nix: {} },
            }
          : c.nix.voz
            ? {
                titulo: "Fale com a Nix pelo microfone",
                texto: "Agora dá para falar com a Nix pelo microfone e ouvir a resposta.",
                acao: { label: "Falar com a Nix", nix: {} },
              }
            : null,
  },
  {
    id: "2026-12-nix-consultora",
    data: "2026-12-12",
    ate: ATE_1,
    icone: "nix",
    papeis: ["matriz", "recepcao"],
    textos: (c) =>
      c.nix.nivel !== "consultora"
        ? null
        : {
            titulo: "A Nix agora consulta seu espaço",
            texto:
              c.papel === "matriz"
                ? "Pergunte “quem vem amanhã?” ou “quanto entrou esta semana?” e a Nix responde com os dados do seu espaço. Ela só consulta, não muda nada."
                : "Pergunte “quem vem amanhã?” ou “quem ainda não confirmou?” e a Nix responde com os dados da agenda.",
            acao: { label: "Perguntar à Nix", nix: {} },
          },
  },
  {
    id: "2026-12-agenda-compacta",
    data: "2026-12-12",
    ate: ATE_1,
    icone: "agenda",
    textos: () => ({
      titulo: "Agenda do dia mais limpa",
      texto:
        "Os cards do Dia agora mostram só o essencial: horário, cliente, serviço e a ação principal. Toque no card para ver os detalhes e todas as ações.",
      acao: AGENDA,
    }),
  },

  // ---------------------------------------------------------------- só nicho pet
  {
    id: "2026-12-pet-porte-pelagem",
    data: "2026-12-11",
    ate: ATE_1,
    icone: "pet",
    nicho: "pet",
    textos: (c) =>
      c.papel === "matriz"
        ? {
            titulo: "Preço e tempo por porte e pelagem",
            texto:
              "Em Serviços, cada banho ou tosa pode ter tempo, valor e custo por porte e pelagem. No agendamento você escolhe a opção e o valor e a duração já vêm certos.",
            acao: { label: "Ver serviços", href: "/admin/servicos" },
          }
        : {
            titulo: "Preço e tempo por porte e pelagem",
            texto: "No Novo agendamento, escolha o porte e a pelagem: o valor e o tempo do serviço já vêm certos.",
            acao: AGENDA,
          },
  },
  {
    id: "2026-12-pet-incompletos",
    data: "2026-12-11",
    ate: ATE_1,
    icone: "pet",
    nicho: "pet",
    papeis: ["matriz", "recepcao"],
    textos: (c) =>
      c.petsIncompletos <= 0
        ? null
        : {
            titulo: "Pets com cadastro incompleto",
            texto: `Todo pet agora precisa de porte e tipo de pelagem. Você tem ${
              c.petsIncompletos === 1 ? "1 pet" : `${c.petsIncompletos} pets`
            } para completar: a lista abre um depois do outro e sugere o porte pelo peso.`,
            acao: { label: "Completar agora", href: "/admin/clientes/pets-incompletos" },
          },
  },
  {
    id: "2026-12-pet-visita",
    data: "2026-12-15",
    ate: ATE_1,
    icone: "pet",
    nicho: "pet",
    textos: () => ({
      titulo: "Vários pets na mesma visita",
      texto:
        "No Novo agendamento, use “Outros pets no mesmo horário” para marcar o banho do Rex e a tosa da Mel de uma vez. Na Agenda, eles aparecem juntos e dá para remarcar, concluir ou cancelar a visita inteira.",
      acao: AGENDA,
    }),
  },
  {
    id: "2026-12-pet-fatura-tutor",
    data: "2026-12-11",
    ate: ATE_1,
    icone: "fatura",
    nicho: "pet",
    plano: "basico",
    papeis: ["matriz", "recepcao"],
    textos: () => ({
      titulo: "Fatura do tutor",
      texto:
        "Na ficha do tutor, o bloco “Em aberto” junta atendimentos, pacotes e leva e traz que faltam pagar. Toque em “Receber” e registre tudo de uma vez.",
      acao: CLIENTES,
    }),
  },
  {
    id: "2026-12-pet-leva-traz-concluir",
    data: "2026-12-12",
    ate: ATE_1,
    icone: "carro",
    nicho: "pet",
    plano: "basico",
    textos: () => ({
      titulo: "Leva e traz no Concluir",
      texto: "Ao concluir o atendimento, a taxa de leva e traz que falta já entra na conta, com desconto próprio se você precisar.",
      acao: AGENDA,
    }),
  },
];

/** Convite fixo da Nix: último card para a matriz no Grátis e no Básico, em toda rodada */
export const NIX_CONVITE: Omit<Novidade, "data" | "ate"> = {
  id: "nix-convite",
  icone: "nix",
  papeis: ["matriz"],
  textos: (c) =>
    !c.nix.bloqueada
      ? null
      : {
          titulo: "Conheça a Nix",
          texto:
            "A Nix é a assistente do Genix Agenda: tira dúvidas, consulta sua agenda e, no Equipe, agenda por você. Ela está disponível a partir do Profissional.",
          acao: { label: "Ver planos", href: "/admin/assinatura" },
        },
};

export const NOVIDADES_TEXT = {
  titulo: "Novidades da semana",
  verTodas: (n: number) => `Ver todas (${n})`,
  verMenos: "Ver menos",
  dispensar: "Dispensar novidade",
  fixo: "Sempre aqui",
} as const;
