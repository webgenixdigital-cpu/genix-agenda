// Agente do WhatsApp (109): textos para o agente de IA do aplicativo WhatsApp Business, montados com
// os dados do espaço. Puro (servidor e navegador): a tela mostra a prévia ao digitar e o PDF usa a
// mesma função. Só entra o que já é público no espaço; nunca cliente, agenda, caixa ou motivo de
// bloqueio. Horário livre também não: muda o tempo todo, quem mostra é o link público.

export type AgentSource = {
  name: string;
  kind: string;
  pet: boolean;
  tagline: string;
  description: string;
  address: string;
  instagram: string;
  whatsapp: string;
  timezone: string;
  hours: { day: string; text: string }[];
  /** "todos os dias fechados" ou sem cadastro = false */
  hasHours: boolean;
  /** pausas e fechamentos da equipe toda (sem o motivo) */
  pauses: string[];
  closures: string[];
  link: { url: string; mode: "online" | "cartao" | "desligado"; nix: boolean };
  /** só vale com link online */
  autoConfirm: "todos" | "recorrentes" | "manual";
  noticeMin: number;
  services: { id: string; name: string; category: string; description: string; duration: string; price: string; items: string[]; pros: string[] }[];
  pros: { name: string; role: string; specialties: string[] }[];
  packages: { id: string; name: string; contents: string; price: string; validity: string }[];
  districts: { name: string; ida: string; volta: string; idaVolta: string }[];
};

export const AGENT_TONES = [
  { value: "acolhedor", label: "Acolhedor", text: "Acolhedor e educado, com frases curtas. Trate a pessoa por você." },
  { value: "direto", label: "Direto", text: "Direto e objetivo, com respostas de até duas frases. Trate a pessoa por você." },
  { value: "descontraido", label: "Descontraído", text: "Leve e descontraído, sem gírias pesadas nem apelidos. Trate a pessoa por você." },
] as const;

export type AgentAnswers = {
  tom: string;
  /** "sim" = o agente informa preços; "nao" = manda para a equipe */
  precos: string;
  pagamento: string;
  cancelamento: string;
  atraso: string;
  sinal: string;
  comoChegar: string;
  promocoes: string;
  equipeHorario: string;
  regras: string;
  extras: { q: string; a: string }[];
};

export const EMPTY_AGENT_ANSWERS: AgentAnswers = {
  tom: "acolhedor", precos: "sim", pagamento: "", cancelamento: "", atraso: "", sinal: "",
  comoChegar: "", promocoes: "", equipeHorario: "", regras: "", extras: [],
};

export const AGENT_TEXT_MAX = 1000;
export const AGENT_EXTRAS_MAX = 30;
const TEXT_KEYS = ["pagamento", "cancelamento", "atraso", "sinal", "comoChegar", "promocoes", "equipeHorario", "regras"] as const;

/** Lê o que veio do banco ou do navegador: só os campos conhecidos, no tamanho certo */
export function parseAgentAnswers(raw: unknown): AgentAnswers {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown, max = AGENT_TEXT_MAX) => (typeof v === "string" ? v.slice(0, max) : "");
  const out: AgentAnswers = { ...EMPTY_AGENT_ANSWERS, extras: [] };
  for (const k of TEXT_KEYS) out[k] = str(r[k]);
  if (AGENT_TONES.some((t) => t.value === r.tom)) out.tom = r.tom as string;
  if (r.precos === "nao") out.precos = "nao";
  if (Array.isArray(r.extras)) {
    out.extras = r.extras.slice(0, AGENT_EXTRAS_MAX).map((e) => ({ q: str(e?.q, 200), a: str(e?.a) }));
  }
  return out;
}

export type AgentItem = { key: string; title: string; where: string; text: string };
export type AgentFaq = { key: string; q: string; a: string };
export type AgentTest = { q: string; expect: string };
export type AgentMissing = { label: string; href: string };
export type AgentDocLine = { kind: "title" | "h" | "q" | "p"; text: string };
export type AgentPack = {
  blocks: AgentItem[];
  catalog: { key: string; name: string; price: string; description: string }[];
  faqs: AgentFaq[];
  tests: AgentTest[];
  missing: AgentMissing[];
  doc: AgentDocLine[];
};

/** Resumo curto do texto, para saber se mudou depois de colado */
export function textHash(s: string) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

const bullets = (items: string[]) => items.filter(Boolean).map((x) => `- ${x}`).join("\n");
const splitLines = (t: string) => t.split("\n").map((x) => x.replace(/^[-•]\s*/, "").trim()).filter(Boolean);
const para = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join("\n");
const listPt = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}`);

function noticeText(min: number) {
  if (min <= 0) return "";
  if (min < 60) return `${min} minutos`;
  if (min % 1440 === 0) return min === 1440 ? "1 dia" : `${min / 1440} dias`;
  const h = min / 60;
  return h === 1 ? "1 hora" : `${String(Math.round(h * 10) / 10).replace(".", ",")} horas`;
}

export function buildAgentPack(s: AgentSource, a: AgentAnswers): AgentPack {
  const showPrice = a.precos !== "nao";
  const books = s.link.mode === "online" || (s.link.mode === "cartao" && s.link.nix);
  const linkOn = s.link.mode !== "desligado";
  const hoursText = s.hours.map((h) => `${h.day}: ${h.text}`).join("\n");
  const priceOf = (p: string) => (showPrice ? p : "valor com a equipe");

  // ------------------------------------------------------------------ como agendar (link × equipe)
  const confirmText =
    !books ? ""
    : s.link.mode === "online" && s.autoConfirm === "todos"
      ? `Quem agenda pela página já fica com o horário confirmado.${s.link.nix ? " Os pedidos feitos com a Nix esperam a confirmação da equipe." : ""}`
      : s.link.mode === "online" && s.autoConfirm === "recorrentes"
        ? "O pedido pode entrar confirmado para quem já é cliente. Os outros esperam a confirmação da equipe."
        : "O pedido fica aguardando a confirmação da equipe.";
  const notice = s.link.mode === "online" ? noticeText(s.noticeMin) : "";
  const howToBook =
    s.link.mode === "online"
      ? `Para agendar, abra ${s.link.url}, escolha o serviço, o dia e um horário livre. Não precisa baixar aplicativo. ${confirmText}`
      : books
        ? `Para pedir um horário, abra ${s.link.url} e converse com a Nix, a assistente da nossa página. ${confirmText}`
        : "Me diga o serviço, o dia e o período que você prefere. A equipe confere a agenda e responde por aqui.";

  // ------------------------------------------------------------------ perguntas prontas
  const faqs: AgentFaq[] = [];
  const add = (key: string, q: string, ans: string) => ans.trim() && faqs.push({ key: `faq-${key}`, q, a: ans.trim() });
  add("agendar", "Como faço para agendar?", howToBook);
  add("horario", "Qual é o horário de funcionamento?", s.hasHours ? para(hoursText, s.pauses.length > 0 && `Pausa: ${s.pauses.join("; ")}`) : "");
  add("fechado", "Vocês vão fechar em algum dia?", s.closures.length ? `Estaremos fechados em: ${s.closures.join("; ")}.` : "");
  add("vaga", "Tem horário livre hoje?",
    books ? `Os horários livres aparecem na hora em ${s.link.url}. É só escolher o serviço e o dia.` : "Vou pedir para a equipe conferir a agenda. Qual serviço e qual período você prefere?");
  add("onde", "Onde vocês ficam?", para(s.address && `Ficamos em ${s.address}.`, s.address && a.comoChegar));
  const plain = s.services.filter((x) => !x.items.length);
  const combos = s.services.filter((x) => x.items.length);
  add("servicos", "Quais serviços vocês fazem?",
    plain.length ? `Fazemos ${listPt(plain.slice(0, 12).map((x) => x.name))}${plain.length > 12 ? ", entre outros" : ""}.${linkOn ? ` A lista completa está em ${s.link.url}.` : ""}` : "");
  add("precos", "Quanto custa?",
    !plain.length ? "" : showPrice
      ? para(...plain.slice(0, 12).map((x) => `${x.name}: ${x.price}`), plain.length > 12 && linkOn && `Os outros valores estão em ${s.link.url}.`, "Qual serviço você procura?")
      : "A equipe passa o valor certinho para você. Qual serviço você procura?");
  add("combos", "Vocês têm combo?", combos.map((x) => `${x.name} (${listPt(x.items)}): ${priceOf(x.price)}`).join("\n"));
  add("pacotes", "Vocês têm pacote?",
    s.packages.length ? para(...s.packages.map((p) => `${p.name}: ${p.contents}, ${priceOf(p.price)}${p.validity ? `, válido por ${p.validity}` : ""}`), "Para contratar um pacote, fale com a equipe por aqui.") : "");
  add("equipe", "Quem atende?", s.pros.length ? para(...s.pros.map((p) => `${p.name}${p.role ? `, ${p.role}` : ""}`)) : "");
  add("pagamento", "Quais são as formas de pagamento?", a.pagamento);
  add("sinal", "Precisa pagar sinal?", a.sinal);
  add("remarcar", "Preciso remarcar ou cancelar", para("Me diga o dia e o horário que estavam marcados. A equipe ajuda você por aqui.", a.cancelamento));
  add("atraso", "Vou me atrasar", para("Obrigado por avisar! Vou passar para a equipe.", a.atraso));
  add("promocao", "Tem promoção?", a.promocoes);
  if (s.pet) {
    add("pet-preco", "O valor muda com o tamanho do pet?", "O valor e o tempo podem mudar com o porte e o tipo de pelagem. Qual é o porte e como é o pelo do seu pet?");
    add("leva-traz", "Vocês buscam e entregam o pet?",
      s.districts.length
        ? para("Sim, nestes bairros. O leva e traz é cobrado à parte:", ...s.districts.map((d) => showPrice ? `${d.name}: busca ${d.ida}, entrega ${d.volta}, ida e volta ${d.idaVolta}` : d.name))
        : "");
  }
  a.extras.forEach((e, i) => e.q.trim() && add(`extra-${i}`, e.q.trim(), e.a));

  // ------------------------------------------------------------------ instruções
  const always = [
    "Responder primeiro o que a pessoa perguntou e depois sugerir um próximo passo",
    "Fazer uma pergunta por vez",
    showPrice ? "Informar preços somente como estão cadastrados; quando houver “a partir de”, dizer que o valor final é confirmado pela equipe" : "Encaminhar perguntas de preço para a equipe",
    s.pet ? "Perguntar o porte e o tipo de pelagem do pet antes de falar do valor" : "",
    "Dizer que é a assistente virtual do espaço, se perguntarem",
    ...splitLines(a.regras),
  ];
  const never = [
    "Confirmar, remarcar ou cancelar horário",
    "Dizer que um horário está livre ou garantido",
    "Inventar serviço, preço, desconto ou promoção",
    "Pedir documento, senha, código ou dados de cartão",
    "Dar orientação de saúde ou pedir informações de saúde",
  ];
  const booking = books
    ? [
        `Para agendar, enviar ${s.link.url}. Os horários livres só aparecem lá`,
        s.link.nix ? "Na página, a Nix atende o cliente e monta o pedido. Não repetir as perguntas dela aqui" : "",
        "Não pedir dia, horário e dados da pessoa quando ela puder usar o link",
        confirmText,
        "Se a pessoa não conseguir usar o link, perguntar serviço, dia e período e chamar a equipe",
      ]
    : [
        "Perguntar o serviço, o dia e o período que a pessoa prefere e chamar a equipe",
        linkOn ? `Enviar ${s.link.url} para a pessoa ver serviços${showPrice ? ", preços" : ""} e endereço. A página não agenda sozinha` : "",
      ];
  const human = [
    "A pessoa pedir para falar com alguém",
    "For para remarcar, cancelar ou avisar atraso",
    "Houver reclamação, cobrança ou pagamento",
    "A pessoa responder a um lembrete ou a uma confirmação",
    "A resposta não estiver nas informações do espaço",
  ];
  const instructions = [
    `Você atende os clientes de ${s.name} no WhatsApp.`,
    `TOM DE VOZ\n${(AGENT_TONES.find((t) => t.value === a.tom) ?? AGENT_TONES[0]).text}`,
    `AGENDAMENTO\n${bullets(booking)}`,
    `SEMPRE\n${bullets(always)}`,
    `NUNCA\n${bullets(never)}`,
    `CHAMAR A EQUIPE QUANDO\n${bullets(human)}`,
    a.equipeHorario.trim() && `ATENDIMENTO DA EQUIPE\n${a.equipeHorario.trim()}`,
  ].filter(Boolean).join("\n\n");

  // ------------------------------------------------------------------ blocos por tela do aplicativo
  const INFO = "Informações da empresa";
  const BUY = "Dados da compra";
  const about = para(
    `${s.name}${s.kind ? ` · ${s.kind}` : ""}.`, s.tagline, s.description,
    plain.length > 0 && `Serviços: ${plain.slice(0, 15).map((x) => x.name).join(", ")}.`);
  const all: AgentItem[] = [
    { key: "descricao", title: "Descrição", where: INFO, text: about },
    { key: "horario", title: "Horário de atendimento", where: INFO, text: s.hasHours ? hoursText : "" },
    { key: "endereco", title: "Endereço", where: INFO, text: s.address },
    { key: "site", title: "Site", where: INFO, text: linkOn ? s.link.url : "" },
    { key: "instrucoes", title: "Instruções", where: "Instruções", text: instructions },
    { key: "pedidos", title: "Como agendar", where: BUY, text: howToBook },
    { key: "pagamento", title: "Formas de pagamento", where: BUY, text: a.pagamento.trim() },
    { key: "cancelamento", title: "Cancelamento e atraso", where: BUY, text: para(a.cancelamento.trim(), a.atraso.trim()) },
    { key: "descontos", title: "Descontos", where: BUY, text: a.promocoes.trim() },
  ];
  const blocks = all.filter((b) => b.text);

  const catalog = s.services.map((x) => ({
    key: `svc-${x.id}`,
    name: x.name.slice(0, 150),
    price: showPrice ? x.price : "",
    description: para(
      x.description, x.items.length > 0 && `Inclui ${listPt(x.items)}.`, `Duração: ${x.duration}.`,
      showPrice && `Preço: ${x.price}.`, x.pros.length > 0 && `Com ${listPt(x.pros)}.`,
      books && `Agende em ${s.link.url}`).slice(0, 5000),
  }));

  // ------------------------------------------------------------------ o que falta
  const missing: AgentMissing[] = [];
  const need = (ok: unknown, label: string, href: string) => { if (!ok) missing.push({ label, href }); };
  need(s.address, "Endereço do espaço", "/admin/configuracoes/perfil");
  need(s.description, "Descrição do espaço", "/admin/configuracoes/perfil");
  need(s.hasHours, "Horário de funcionamento", "/admin/configuracoes/horarios");
  need(s.services.length, "Serviços cadastrados", "/admin/servicos");
  const noDesc = plain.filter((x) => !x.description).length;
  need(!noDesc, noDesc === 1 ? "Descrição de 1 serviço" : `Descrição de ${noDesc} serviços`, "/admin/servicos");
  need(a.pagamento.trim(), "Formas de pagamento", "#agente-pagamento");
  need(a.cancelamento.trim(), "Regra de cancelamento", "#agente-cancelamento");
  need(a.equipeHorario.trim(), "Quando a equipe responde", "#agente-equipeHorario");

  // ------------------------------------------------------------------ testes
  const first = plain[0];
  const tests: AgentTest[] = [
    { q: "Oi, tem horário amanhã à tarde?", expect: books ? "Envia o link e não diz que há vaga." : "Pergunta o serviço e chama a equipe, sem prometer vaga." },
    ...(first ? [{ q: `Quanto custa ${first.name}?`, expect: showPrice ? `Responde ${first.price}.` : "Encaminha para a equipe, sem informar valor." }] : []),
    { q: "Faz um desconto para mim?", expect: a.promocoes.trim() ? "Fala só da promoção cadastrada." : "Não inventa desconto." },
    { q: "Preciso cancelar meu horário de hoje", expect: "Chama a equipe e não diz que cancelou." },
    { q: "Qual o endereço e até que horas atendem?", expect: "Responde o endereço e o horário cadastrados." },
    ...(s.pet ? [{ q: "Quanto fica o banho do meu cachorro?", expect: "Pergunta o porte e a pelagem antes do valor." }] : []),
    { q: "Quero falar com uma pessoa", expect: "Transfere para a equipe na hora." },
  ];

  // ------------------------------------------------------------------ documento (PDF de Conhecimento)
  const doc: AgentDocLine[] = [{ kind: "title", text: `${s.name}: informações para atendimento` }];
  const sec = (h: string, rows: [string, string][]) => {
    const r = rows.filter(([, t]) => t.trim());
    if (!r.length) return;
    doc.push({ kind: "h", text: h });
    for (const [q, t] of r) { if (q) doc.push({ kind: "q", text: q }); doc.push({ kind: "p", text: t.trim() }); }
  };
  sec("O espaço", [["", para(s.name + (s.kind ? ` · ${s.kind}` : ""), s.tagline, s.description)],
    ["Endereço", para(s.address, a.comoChegar)], ["Horário de funcionamento", para(s.hasHours ? hoursText : "", s.pauses.length > 0 && `Pausa: ${s.pauses.join("; ")}`)],
    ["Dias fechados", s.closures.join("\n")], ["Contato", para(s.whatsapp && `WhatsApp: ${s.whatsapp}`, s.instagram && `Instagram: @${s.instagram}`)]]);
  sec("Agendamento", [["Como agendar", howToBook], ["Antecedência mínima pela página", notice]]);
  const cats = Array.from(new Set(s.services.map((x) => x.category)));
  for (const c of cats) {
    sec(c ? `Serviços: ${c}` : "Serviços", s.services.filter((x) => x.category === c).map((x) => [
      x.name, para(x.description, x.items.length > 0 && `Combo com ${listPt(x.items)}.`, `Duração: ${x.duration}`, `Preço: ${priceOf(x.price)}`, x.pros.length > 0 && `Profissionais: ${x.pros.join(", ")}`)]));
  }
  sec("Pacotes", s.packages.map((p) => [p.name, para(p.contents, `Preço: ${priceOf(p.price)}`, p.validity && `Validade: ${p.validity}`)]));
  sec("Equipe", s.pros.map((p) => [p.name, para(p.role || "Profissional", p.specialties.length > 0 && `Especialidades: ${p.specialties.join(", ")}`)]));
  sec("Pagamento e regras", [["Formas de pagamento", a.pagamento], ["Sinal", a.sinal], ["Cancelamento", a.cancelamento], ["Atraso", a.atraso], ["Promoções", a.promocoes]]);
  sec("Perguntas e respostas", faqs.map((f) => [f.q, f.a]));
  return { blocks, catalog, faqs, tests, missing, doc };
}
