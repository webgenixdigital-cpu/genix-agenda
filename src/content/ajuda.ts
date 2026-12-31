// Textos dos botões de ajuda (?) do painel — <Ajuda id="..." />.
// Português simples, para o dono do salão. Para mudar um texto, edite aqui.
// Cada item: título, "Para que serve" (1–2 frases), "Como fazer" (passos curtos) e,
// quando fizer sentido, "Atenção" (uma ou mais linhas).

import { FREE_DAYS, NIX_TRIAL_DAILY_USES, PLAN_PROMISE, REFERRAL_TEXT, planNote } from "@/content/planos";

export type AjudaItem = {
  titulo: string;
  serve: string;
  passos: string[];
  atencao?: string[];
};

const AJUDA_TEXTOS = {
  // ------------------------------------------------------------------ telas e seções
  inicio: {
    titulo: "Início",
    serve:
      "É o resumo do seu dia: atalhos para o que se faz todo dia, o atendimento da vez, o que está esperando por você e a agenda de hoje. Cada pessoa da equipe vê só o que pode abrir.",
    passos: [
      "Use as ações rápidas do topo para agendar, cadastrar cliente, receber pagamento, mandar os lembretes de amanhã ou bloquear um horário.",
      "No quadro do atendimento da vez, o botão muda sozinho: Confirmar, Iniciar ou Concluir.",
      "“Precisa de você” mostra só o que tem pendência. Toque na linha para resolver.",
      "Na agenda de hoje, cada atendimento já tem o botão principal (Confirmar, Concluir ou Pagamento).",
      "Avisos aparecem um por vez. “Ver depois” guarda o aviso por 7 dias neste aparelho.",
      "Na coluna ao lado, “Novidades da semana” mostra as mudanças recentes do sistema que valem para o seu tipo de espaço, o seu plano e o seu acesso. Toque no X para dispensar uma novidade (ela não volta neste aparelho).",
    ],
    atencao: [
      "Os botões fazem o mesmo que na Agenda: confirmar, concluir e registrar pagamento lançam no caixa do mesmo jeito.",
    ],
  },
  "pedidos-vitrine": {
    titulo: "Pedidos da vitrine",
    serve: "Mostra os agendamentos que chegaram pelo seu link e ainda esperam a sua resposta, do mais próximo para o mais distante.",
    passos: [
      "Confira cliente, serviço, dia e horário.",
      "Toque em “Confirmar” para aceitar. Se o seu WhatsApp automático envia confirmação, ela sai como sempre.",
      "Toque em “Recusar” para liberar o horário. Depois aparece “Avisar no WhatsApp”, com a mensagem pronta para o cliente.",
    ],
    atencao: [
      "O selo “pela Nix” marca os pedidos montados pela Nix atendente. Eles sempre esperam a sua confirmação.",
      "Enquanto o pedido espera, o horário fica reservado na agenda.",
    ],
  },
  "inicio-precisa": {
    titulo: "Precisa de você",
    serve:
      "Junta numa lista curta tudo que está esperando uma ação: pedidos a confirmar, pagamentos a registrar, lembretes de amanhã ainda não enviados, retornos, aniversários de hoje, WhatsApp desconectado, Nix atendente descansando e pets com cadastro incompleto.",
    passos: [
      "Toque na linha para abrir a tela certa e resolver.",
      "Quando não há nada pendente, aparece só “Tudo em dia”.",
    ],
    atencao: ["Cada pessoa vê só o que pode resolver. A recepção não vê o caixa; o profissional vê só a própria agenda."],
  },
  agenda: {
    titulo: "Agenda",
    serve: "Mostra todos os horários marcados, por dia, semana ou mês. A Agenda sempre abre no dia de hoje.",
    passos: [
      "Escolha Dia, Semana ou Mês no topo.",
      "Use as setas ou a data para ir a outro dia; “Hoje” volta para hoje.",
      "Toque num atendimento para confirmar, remarcar, editar ou concluir.",
      "Quando o cliente chegar, toque em “Iniciar”: o card fica roxo, “Em atendimento”.",
      "Sessão de pacote tem faixa verde-água e a contagem em destaque (ex.: “Banho 3/4”).",
      "Toque no nome do cliente (ou do pet) para abrir a ficha e editar, remarcar ou ver o histórico.",
      "Na Semana, toque num horário vazio para marcar ali.",
    ],
  },
  "tipo-tosa": {
    titulo: "Tosa do serviço",
    serve:
      "Diz se o serviço tem tosa e de que tipo. A Agenda mostra a tesoura nos atendimentos com tosa, para a equipe se organizar.",
    passos: [
      "Escolha “Tosa completa” ou “Tosa higiênica” no serviço que tem tosa.",
      "Na Agenda, a tosa completa aparece com o selo cheio “Tosa”, e a higiênica com o selo contornado “Hig.”.",
      "No Mês e nos horários curtos da Semana aparece só a tesoura (com um “H” na higiênica).",
    ],
    atencao: [
      "Atendimento com mais de um serviço mostra a tosa mais completa entre eles.",
      "Serviços com “tosa” no nome já vieram marcados. Confira se o tipo está certo.",
    ],
  },
  "bairros-leva-traz": {
    titulo: "Bairros do leva e traz",
    serve:
      "Guarda o valor do leva e traz de cada bairro: só a ida (buscar o pet), só a volta (levar de volta) e ida e volta. Assim a taxa entra sozinha no agendamento.",
    passos: [
      "Toque em “Novo bairro”, digite o nome e os três valores.",
      "Na ficha do tutor, em Endereço, escolha o bairro dele.",
      "Ao marcar o leva e traz, a taxa vem do bairro e do tipo (ida, volta ou ida e volta). Você ainda pode mudar o valor ali.",
    ],
    atencao: [
      "Bairro inativo some da lista para novos cadastros, mas continua nos tutores que já estão nele.",
      "Mudar o valor do bairro não muda os agendamentos que já existem.",
    ],
  },
  "leva-traz-pacote": {
    titulo: "Leva e traz fixo no pacote",
    serve:
      "Deixa o leva e traz combinado no pacote do pet. Todas as sessões já saem com a busca e/ou a entrega marcadas, e o motorista recebe as paradas.",
    passos: [
      "Na venda do pacote, ou depois em “Leva e traz fixo” no card do pacote, escolha só ida, só volta ou ida e volta.",
      "Confira o endereço do tutor. A taxa por visita vem do bairro dele, e você pode mudar o valor.",
      "O total do pacote passa a ser o preço dos serviços mais o leva e traz das visitas.",
    ],
    atencao: [
      "Só entra o que for usado: mudou para só ida, tirou ou cancelou uma visita, o total do pacote diminui. Ele nunca fica abaixo do que já foi pago.",
      "O que faltar pagar do pacote aparece no “Em aberto” da ficha. No caixa, a parte do leva e traz entra separada, na categoria “Leva e traz”.",
      "Sem taxa, o leva e traz fica isento e não soma nada.",
      "Mudar ou tirar o leva e traz vale para as sessões de hoje em diante. Uma sessão cuja busca ou entrega já começou fica como estava.",
      "Na renovação automática, o pacote novo continua com o mesmo leva e traz.",
    ],
  },
  "remarcar-proximas": {
    titulo: "Esta e as próximas",
    serve:
      "Ao remarcar uma sessão de pacote ou de série, leva a mudança também para as sessões seguintes. É o jeito de trocar o horário fixo do cliente.",
    passos: [
      "Escolha o novo dia, horário e profissional como num Remarcar comum.",
      "Em “Aplicar em”, toque em “Esta e as próximas”.",
      "As sessões seguintes andam o mesmo número de dias que esta e ficam no novo horário e profissional. Se você mudou de segunda para terça, todas passam para terça.",
    ],
    atencao: [
      "Cada sessão passa pelas regras de sempre: expediente, bloqueios e horários ocupados. A que não couber fica como estava, e a tela mostra qual e por quê.",
      "Só mudam as sessões pendentes ou confirmadas que vêm depois desta. As anteriores e as concluídas ficam como estão.",
      "Na ficha do cliente, o botão “Horário fixo” do pacote abre este mesmo Remarcar na próxima sessão.",
      "Numa série com renovação automática, o novo horário vale também para os próximos ciclos.",
    ],
  },
  "em-atendimento": {
    titulo: "Em atendimento",
    serve:
      "Mostra para toda a equipe quem está sendo atendido agora. O card fica roxo com a hora em que o atendimento começou, no Dia, na Semana, no Mês e no Início.",
    passos: [
      "Num atendimento confirmado de hoje, toque em “Iniciar” quando o cliente chegar.",
      "Ao terminar, toque em “Concluir”, como sempre.",
      "Tocou sem querer? Use “Desfazer início”.",
      "Para ver só quem está em atendimento, use o filtro de status “Em atendimento”.",
    ],
    atencao: [
      "Só dá para iniciar atendimentos confirmados de hoje. Pendente precisa ser confirmado antes.",
      "Remarcar, voltar para pendente ou cancelar tira a marca de início.",
    ],
  },
  clientes: {
    titulo: "Clientes",
    serve: "A lista de todas as pessoas que já marcaram com você, com histórico e contato.",
    passos: ["Busque pelo nome ou pelo WhatsApp.", "Toque no cliente para abrir a ficha."],
    atencao: ["O cliente entra na lista sozinho quando marca pela vitrine ou quando você agenda para ele."],
  },
  "ficha-cliente": {
    titulo: "Ficha do cliente",
    serve: "Tudo sobre um cliente num lugar só: visitas, valores, pacotes, aniversário e anotações.",
    passos: [
      "Confira o histórico de atendimentos e o que mudou em cada um.",
      "Toque em “Editar” para corrigir nome, WhatsApp ou aniversário.",
      "Em Pacotes, veja quantas sessões o cliente já usou (e quantas faltam) ou venda um pacote novo.",
    ],
  },
  lembretes: {
    titulo: "Lembretes",
    serve: "A lista de quem tem horário amanhã (ou hoje) para você lembrar pelo WhatsApp com um toque.",
    passos: [
      "Toque em “Enviar lembrete”: o WhatsApp abre com a mensagem pronta.",
      "Envie a mensagem no WhatsApp.",
      "Pronto: o cliente sai da fila sozinho e vai para “Já lembrados”. Se foi engano, toque em “Voltar para a fila”.",
    ],
    atencao: [
      "Para mudar o texto da mensagem, toque em “Editar mensagem”.",
      "Banho e tosa: o tutor com mais de um pet no dia aparece uma vez só, com todos os pets e o total. Um toque lembra de todos.",
      "Essa lista é manual. Para enviar sozinho, veja “WhatsApp automático” em Configurações (planos Profissional e Equipe).",
      planNote("lembretes"),
    ],
  },
  retornos: {
    titulo: "Retornos",
    serve:
      "Mostra os clientes que já passaram (ou estão perto) do tempo de voltar para repetir um serviço, como manutenção de unha a cada 15 dias.",
    passos: [
      "Em Serviços, preencha o “Retorno sugerido” de cada serviço.",
      "Aqui, em “Hora de voltar” e “Nos próximos 7 dias”, toque em “Chamar para voltar”: o WhatsApp abre com a mensagem pronta.",
      "O cliente vai sozinho para “Já chamados”. Se foi engano, toque em “Voltar para a fila”.",
    ],
    atencao: [planNote("retornos")],
  },
  nix: {
    titulo: "Nix, a assistente",
    serve: "Responde dúvidas sobre o uso do Genix Agenda e consulta os dados do seu espaço numa conversa: agenda, horários livres, clientes, pacotes, pagamentos pendentes, metas e, para a matriz, o caixa.",
    passos: [
      "Toque na Nix no canto de baixo da tela. Ao abrir, ela mostra o resumo do dia.",
      "Escreva a pergunta (ex.: “quem eu atendo amanhã?”) ou toque numa sugestão e envie.",
      "Na Nix Assistente, você também pode falar: toque no microfone, diga o pedido e toque de novo para enviar (até 60 segundos). Para ouvir uma resposta, toque em “Ouvir resposta”.",
      "A conversa fica aberta enquanto você está na página; ao recarregar, começa de novo.",
    ],
    atencao: [
      "A Nix tem dois níveis. Nix Consultora (plano Profissional): tira dúvidas e consulta, sem alterar nada. Nix Assistente (plano Equipe): também executa as tarefas da agenda.",
      "Na Nix Assistente, a matriz pode pedir para a Nix agendar, remarcar, confirmar, cadastrar um cliente, cancelar, concluir (uma forma de pagamento ou “depois”), registrar um pagamento pendente ou bloquear um período. Ela só prepara: aparece um cartão com o resumo, e nada muda até você tocar no botão do cartão (vale 5 minutos). Cancelar, concluir e pagamento vêm com um cartão de alerta e o botão diz exatamente o que vai acontecer.",
      "Depois de cancelar pela Nix, o cartão mostra “Avisar pelo WhatsApp” com a mensagem pronta; o envio é seu. Pagamento dividido, desconto, receber vários itens do tutor, séries e bloqueios que se repetem continuam pelas telas.",
      "A recepção consulta agenda, clientes, pendências e metas; o caixa e as ações só a matriz.",
      "A conversa é processada pelo Claude, da Anthropic. Para responder, a Nix envia só o necessário: nome abreviado do cliente, serviço, horário e valor; nunca o telefone completo, observações ou documentos. Não envie senhas nem cartões.",
      "Comando de voz: o áudio é transcrito (Google Gemini) e descartado na hora, sem ficar guardado. O texto entendido aparece na conversa antes da resposta; confira o cartão antes de confirmar. Cada comando de voz conta 1 pedido. A resposta falada usa a voz do seu próprio celular ou computador.",
      "A Nix pode errar. Na dúvida, confira no ponto de Ajuda (?) de cada tela.",
      `Nos ${FREE_DAYS} dias grátis de conta nova, a Nix Assistente fica liberada o tempo todo, com até ${NIX_TRIAL_DAILY_USES} pedidos por dia.`,
      "Cada espaço tem um limite de pedidos por dia (Consultora 15, Assistente 40) e um limite de uso por mês. Acabou, a Nix volta no dia seguinte (ou no dia 1º); todas as funções continuam nas telas normalmente.",
    ],
  },
  "nix-primeiros-passos": {
    titulo: "Primeiros passos com a Nix",
    serve: "Mostra, com a sua própria agenda, o que a Nix Assistente faz no dia a dia do espaço.",
    passos: [
      "Adicione os serviços sugeridos ou cadastre os seus.",
      "Toque em “Pedir um agendamento”, complete o WhatsApp, envie e confirme no cartão.",
      "Toque na pergunta sobre o dia para ver a resposta da agenda.",
      "Fale um pedido pelo microfone.",
    ],
    atencao: [
      "Cada passo só é marcado quando acontece de verdade.",
      "O agendamento confirmado entra na sua agenda. Se foi só um teste, cancele depois na Agenda.",
      "“Pular” mostra a configuração inicial no lugar; a Nix continua no canto da tela.",
    ],
  },
  "nix-atendente": {
    titulo: "Nix atendente",
    serve:
      "Coloca a Nix na sua vitrine para atender seus clientes: ela tira dúvidas sobre serviços e preços, mostra os horários livres e monta o pedido de agendamento, que chega para você confirmar.",
    passos: [
      "Toque em “Contratar a Nix atendente” e pague no cartão de crédito. A cobrança é mensal e separada do seu plano.",
      "Assim que o pagamento é aprovado, a Nix começa a atender no seu link.",
      "Os pedidos feitos com a Nix chegam sempre aguardando a sua confirmação, mesmo que a sua vitrine confirme sozinha.",
      "Para tirar a Nix da vitrine sem cancelar, desligue a chave aqui ou em Configurações → Nix atendente. Para parar de pagar, toque em “Cancelar a Nix atendente”.",
      "Ao abrir a sua página, o cliente é recebido pela Nix, que se apresenta e oferece ajuda (uma vez por visita). Se ele preferir seguir sem ela, fica o botão da Nix no canto. Quando o cliente escolhe serviço, dia e horário, ela mostra o cartão “Seu pedido”; ele toca em “Enviar pedido”, preenche nome e WhatsApp e o pedido chega aguardando a sua confirmação no Início e na Agenda, com o selo “pela Nix”.",
    ],
    atencao: [
      "É um adicional para quem tem um plano pago (Básico, Profissional ou Equipe). No Básico, o link continua como cartão de visita e a Nix é quem recebe os pedidos.",
      "Se a Nix ficar descansando, ela volta sozinha na renovação do mês ou na hora, com uma recarga (cartão ou Pix).",
      "Ao cancelar, ela continua atendendo até o fim do mês já pago, sem novas cobranças.",
      "A Nix usa só o que já está público na sua vitrine. Ela não vê seus clientes, a sua agenda completa nem o seu caixa. O nome e o WhatsApp do cliente são preenchidos por ele no formulário, fora da conversa.",
    ],
  },
  metas: {
    titulo: "Metas",
    serve:
      "Mostra onde você quer chegar no período (faturamento, atendimentos, ticket médio ou clientes novos), quanto já fez e quanto precisa por dia até o fim.",
    passos: [
      "Toque em “Nova meta”, escolha o que medir e o valor.",
      "Escolha o período: “Este mês”, “Próximo mês” ou as datas que quiser (até 1 ano).",
      "No plano Equipe, escolha se a meta é do espaço todo ou de um profissional.",
      "Acompanhe aqui: “No ritmo” quer dizer que, mantendo o passo, você bate a meta no prazo.",
    ],
    atencao: [
      "Faturamento e ticket médio contam pela data do pagamento, como no Financeiro. Atendimentos contam pela data do atendimento. Quem foi atendido em 30/11 e pagou em 02/12 conta como atendimento em novembro e como dinheiro em dezembro.",
      "A meta de um profissional não conta venda de pacote nem de produto, só o que entrou pelos atendimentos dele.",
      "Cliente novo é quem fez o primeiro atendimento no período. Só ter a ficha cadastrada não conta.",
      "A recepção vê e edita as metas, mas só os totais: os lançamentos do caixa continuam só com a matriz.",
      planNote("metas"),
    ],
  },
  bloqueios: {
    titulo: "Bloqueios",
    serve: "Fecha horários na agenda (férias, folga, almoço, curso) para ninguém marcar neles pela vitrine.",
    passos: [
      "Toque em “Novo bloqueio”.",
      "Escolha o profissional (ou a equipe toda), os dias e, se quiser, só um horário.",
      "Para algo que se repete toda semana (como almoço ou folga fixa), marque os dias da semana.",
    ],
    atencao: [
      "Bloqueio não cancela atendimentos já marcados nesses horários; confira a agenda.",
      `${planNote("bloqueios")} Vale para almoço, folga fixa, férias e feriados. Sem o plano, os bloqueios que já existem continuam valendo, mas não dá para criar, mudar ou apagar.`,
    ],
  },
  servicos: {
    titulo: "Serviços",
    serve: "A lista do que você oferece, com preço e duração. É ela que aparece na vitrine.",
    passos: [
      "Toque em “Novo serviço” e preencha nome, preço e duração.",
      "Diga quais profissionais fazem cada serviço.",
      "Desmarque “aparece na vitrine” para serviços que só você agenda.",
    ],
  },
  combos: {
    titulo: "Combos",
    serve: "Junta 2 a 6 serviços num só, com preço especial (ex.: Corte + Barba).",
    passos: [
      "Toque em “Novo combo”.",
      "Escolha os serviços e o preço do combo; o tempo é a soma dos serviços.",
      "Salve: o combo aparece na vitrine e na agenda.",
    ],
    atencao: ["Só profissionais que fazem todos os serviços do combo podem atender.", planNote("combos")],
  },
  "pacotes-modelos": {
    titulo: "Pacotes",
    serve: "Cria os pacotes que você vende, como “10 drenagens” ou “4 manicures + 2 pedicures”.",
    passos: [
      "Toque em “Novo pacote”.",
      "Escolha os serviços, quantas sessões de cada, o preço fechado e a validade.",
      "Depois, venda o pacote na ficha do cliente ou no Novo agendamento.",
    ],
    atencao: ["Mudar um modelo não muda pacotes já vendidos.", planNote("pacotes")],
  },
  equipe: {
    titulo: "Equipe",
    serve: "Cadastra quem atende no seu espaço e o que cada um faz.",
    passos: [
      "Toque em “Novo profissional” e preencha nome e foto.",
      "Marque os serviços que ele faz.",
      "Para ele entrar no sistema com login próprio, use “Acessos da equipe”.",
    ],
    atencao: ["No plano Equipe, a partir do 4º profissional há um valor extra por mês."],
  },
  "acessos-equipe": {
    titulo: "Acessos da equipe",
    serve: "Dá login próprio para a recepção e para cada profissional, cada um vendo só o que precisa.",
    passos: [
      "Escolha o tipo de acesso: Recepção ou Profissional.",
      "Informe o e-mail da pessoa.",
      "Ela recebe um e-mail para criar a senha.",
    ],
    atencao: [
      "A recepção vê a agenda de todos, mas não vê financeiro nem configurações.",
      "O profissional vê só a própria agenda e os próprios clientes.",
      planNote("acessos"),
    ],
  },
  comissoes: {
    titulo: "Comissão",
    serve: "Guarda a porcentagem que o profissional recebe de cada atendimento, para calcular o que é dele.",
    passos: ["Abra o profissional em Equipe.", "Preencha a comissão em %.", "Ele acompanha o valor em “Meus ganhos”."],
    atencao: ["O valor em “Meus ganhos” é uma estimativa; o fechamento oficial é feito por você.", planNote("comissoes")],
  },
  "salao-parceiro": {
    titulo: "Salão-parceiro",
    serve:
      "Para quem trabalha com profissionais parceiros (Lei do Salão-Parceiro): separa a parte do salão e a do parceiro nos relatórios.",
    passos: [
      "Em Configurações, marque que trabalha com profissionais parceiros.",
      "Em Equipe, marque quem é parceiro.",
      "Confira os valores no Financeiro e no relatório do contador.",
    ],
    atencao: ["O sistema só organiza os valores. Contrato e impostos ficam com você e o seu contador.", planNote("parceiro")],
  },
  financeiro: {
    titulo: "Financeiro",
    serve:
      "Reúne a visão do mês (entradas, saídas, saldo e margem dos atendimentos) e os cards das funções: Preço certo, Caixa, Faturamento, Contador e Metas.",
    passos: [
      "Confira o resumo do mês logo abaixo dos cards.",
      "Toque num card para abrir a função. Para voltar, use “‹ Financeiro” no topo da tela.",
      "O caixa do dia também fica no menu, no item Caixa.",
    ],
    atencao: ["Card com cadeado é de outro plano: ele abre e mostra o que o recurso faz e qual plano libera.", planNote("financeiro")],
  },
  "financeiro-caixa": {
    titulo: "Caixa",
    serve: "Mostra tudo o que entrou e saiu: atendimentos concluídos, pacotes vendidos e lançamentos que você faz. Abre sempre no dia de hoje.",
    passos: [
      "Para ver outro período, escolha no topo (ontem, semana, mês ou um período seu).",
      "Toque em “Novo lançamento” para registrar uma entrada ou despesa avulsa.",
      "Veja os totais por forma de pagamento.",
    ],
    atencao: ["Atendimento concluído entra sozinho no caixa. Não lance de novo à mão.", planNote("financeiro")],
  },
  "faturamento-limites": {
    titulo: "Faturamento e limites",
    serve:
      "Acompanha quanto você faturou nos últimos 12 meses e avisa quando estiver chegando perto do limite do seu enquadramento (ex.: MEI).",
    passos: ["Em Configurações, escolha o enquadramento do seu espaço.", "Aqui, acompanhe o total e a barra até o limite."],
    atencao: ["É um acompanhamento para te avisar a tempo. Confirme os valores com o seu contador.", planNote("faturamento")],
  },
  contador: {
    titulo: "Relatório para o contador",
    serve: "Junta num relatório o que o contador costuma pedir: receitas, despesas e, se tiver, a parte dos parceiros.",
    passos: ["Escolha o mês ou o período.", "Imprima ou baixe a planilha.", "Envie para o seu contador."],
    atencao: [planNote("faturamento")],
  },
  "meus-ganhos": {
    titulo: "Meus ganhos",
    serve: "Mostra ao profissional quanto ele ganhou no mês com os atendimentos concluídos.",
    passos: ["Escolha o mês.", "Confira cada atendimento e o valor da sua comissão."],
    atencao: [
      "É uma estimativa a partir dos atendimentos concluídos; o fechamento oficial é com a matriz.",
      "Se faltar algum atendimento, peça para concluir na agenda.",
    ],
  },
  assinatura: {
    titulo: "Assinatura",
    serve: "Mostra seu plano, quantos dias faltam do Grátis ou do teste, a próxima cobrança, e deixa trocar de plano.",
    passos: [
      "Compare os planos na tabela: o que cada um inclui e o que não inclui.",
      "Escolha Básico, Profissional ou Equipe, mensal ou anual (o anual sai com desconto). Pagando com Pix, a liberação é na hora.",
      "Pague por Pix ou cartão.",
    ],
    atencao: [
      `Conta nova tem ${FREE_DAYS} dias grátis no plano Equipe, com tudo liberado desde o cadastro, inclusive a Nix Assistente. ${PLAN_PROMISE.freeOver}`,
      `Assinando antes, o plano começa no dia da assinatura: a 1ª cobrança vence nesse dia e, quando ela é paga, o período grátis termina.`,
      `No Grátis e no Básico, seu link é um cartão de visita com o botão do WhatsApp. ${PLAN_PROMISE.vitrineFrom}.`,
      "O Básico é para 1 profissional. O Profissional e o Equipe já incluem mais profissionais (veja na tabela) e aceitam profissional extra; acesso individual para cada profissional é do Equipe.",
      "Plano maior no mensal: muda na hora, e o novo valor vale a partir da próxima cobrança.",
      "Plano maior no anual: muda quando você pagar a diferença proporcional aos dias que faltam.",
      "Plano menor: começa na próxima renovação.",
      "A partir de 3 dias antes do vencimento, a Nix avisa a data e o valor da renovação. Sem pagamento até o dia do vencimento, a agenda fica bloqueada a partir do dia seguinte; pagou, volta na hora, e nada é apagado.",
      "Perto do vencimento, se o anual sair mais barato que 12 mensalidades suas, a janela da Nix mostra a oferta. A mudança vale quando a anuidade for paga.",
      "Contas criadas antes desta regra mantêm as datas que já tinham. Se ainda houver prazo do Grátis depois do teste, a conta volta a ele, com as funções do Básico, e nada é apagado.",
    ],
  },
  indicacao: {
    titulo: "Indique e ganhe",
    serve: "Indique o Genix Agenda para outros espaços e ganhe um crédito na sua assinatura, até 1 mês grátis, para cada um que assinar e pagar.",
    passos: [
      "Copie o seu link ou toque em “Compartilhar no WhatsApp”. A mensagem já vai pronta.",
      "A pessoa cria a conta pelo seu link. O link fica guardado no aparelho dela por 30 dias, então ela pode olhar o site antes.",
      REFERRAL_TEXT.rule,
      REFERRAL_TEXT.howMuch,
    ],
    atencao: [
      "Vale só para contas novas, criadas pelo seu link. Não dá para vincular depois do cadastro.",
      REFERRAL_TEXT.fullMonth,
      "Cada espaço indicado gera 1 crédito, uma única vez, mesmo se cancelar e assinar de novo. Cada cobrança recebe 1 crédito; os outros ficam para as cobranças seguintes.",
      "Se você ainda não assina, os créditos ficam guardados e entram depois do pagamento da sua 1ª assinatura. Se a sua próxima cobrança ainda não foi gerada, o crédito entra quando ela for gerada (cerca de 40 dias antes do vencimento).",
      "Não vale indicar a si mesmo (mesmo e-mail, WhatsApp ou CPF/CNPJ). Se o pagamento do indicado for estornado antes de você usar, o crédito é cancelado.",
      "O crédito é desconto na assinatura, não em dinheiro. O preço de lançamento continua até a mesma data.",
      REFERRAL_TEXT.legacy,
    ],
  },
  "preco-lancamento": {
    titulo: "Preço de lançamento",
    serve: "Desconto automático nos planos Profissional e Equipe para quem assinar até 31/12/2026, durante 12 meses.",
    passos: [
      "Escolha o Profissional ou o Equipe, mensal ou anual: o preço com desconto já aparece, sem digitar cupom.",
      "Os 12 meses contam a partir da primeira cobrança. No anual, o desconto vale para a primeira anuidade.",
      "Depois dos 12 meses, a cobrança volta sozinha ao preço normal. Você não precisa fazer nada.",
    ],
    atencao: [
      "O desconto é um só por espaço. Se trocar entre Profissional e Equipe, ele continua até a mesma data.",
      "No anual, a anuidade só tem desconto se o ano inteiro couber até a data final. Quem passa do mensal para o anual no meio do desconto paga o anual no preço normal.",
      "O Básico e o profissional extra do Equipe não têm desconto.",
      "Se cancelar e assinar de novo, o desconto vale só até a data final original. Se a primeira fatura nunca foi paga, o desconto é desfeito e você pode usar de novo.",
    ],
  },
  rotina: {
    titulo: "Rotina",
    serve:
      "Junta as tarefas que se repetem no dia a dia: os lembretes de amanhã e de hoje, os bloqueios de horário e, no banho e tosa, o leva e traz.",
    passos: [
      "Toque no card para abrir a tela. Para voltar, use “‹ Rotina” no topo.",
      "Os lembretes de amanhã também aparecem nas ações rápidas do Início, com quantos faltam enviar.",
    ],
    atencao: ["Card com cadeado é de outro plano: ele abre e mostra o que o recurso faz e qual plano libera."],
  },
  "perfil-espaco": {
    titulo: "Perfil e WhatsApp",
    serve:
      "São os dados que o cliente vê na sua vitrine e no diretório: nome, segmento, frase de destaque, “Sobre o espaço”, endereço, Instagram e o WhatsApp do espaço.",
    passos: [
      "Preencha o que faltar e toque em Salvar.",
      "O WhatsApp do espaço é o número do botão de contato da vitrine. A mensagem que o cliente envia ao tocar nele também é definida aqui.",
    ],
    atencao: ["Endereço e cidade ajudam o cliente a achar você no diretório e no Google."],
  },
  configuracoes: {
    titulo: "Configurações",
    serve:
      "Reúne o que não é do dia a dia, em cards: o seu espaço e a vitrine (perfil, link, horários, avaliações), o atendimento e a cobrança (confirmação, WhatsApp automático, pacotes, descontos, enquadramento), a Rotina (Lembretes e Bloqueios) e a Equipe e a Assinatura.",
    passos: [
      "Cada card mostra como está hoje (ex.: os horários, se o WhatsApp está conectado). Toque nele para abrir.",
      "Mude o que precisar e toque em Salvar. Para voltar, use “‹ Configurações” no topo da tela.",
    ],
    atencao: [
      "Card com cadeado é de outro plano: ele abre e mostra o que o recurso faz e qual plano libera.",
      "No celular, as Configurações ficam na engrenagem do topo da tela.",
    ],
  },

  // ------------------------------------------------------------------ configurações e WhatsApp
  "link-vitrine": {
    titulo: "Link da vitrine",
    serve: "É o endereço da sua página, para colocar no Instagram e mandar para os clientes.",
    passos: ["Copie o link ou baixe o QR code.", "Coloque na bio do Instagram e no WhatsApp."],
    atencao: [
      `No Grátis e no Básico: ${PLAN_PROMISE.card}`,
      `${PLAN_PROMISE.vitrineUpsell} ${planNote("vitrine")}`,
      "Se mudar o endereço, atualize onde já divulgou (Instagram, cartões, QR code impresso).",
    ],
  },
  "vitrine-carrinho": {
    titulo: "Pedido pelo WhatsApp",
    serve:
      "No cartão de visita, o cliente escolhe um ou mais serviços e manda o pedido já montado no seu WhatsApp, com os serviços, o total estimado e a duração.",
    passos: [
      "O cliente toca em “Adicionar” nos serviços que quer.",
      "Aparece uma barra com o total. Ele pode escrever o nome e toca em “Pedir pelo WhatsApp”.",
      "A mensagem chega no seu WhatsApp. Você responde com o horário que tem livre para a soma dos serviços.",
    ],
    atencao: [
      "O cartão não consulta a sua agenda: o horário é sempre combinado na conversa.",
      "Serviço com preço R$ 0,00 aparece como “Valor a combinar” e não entra no total.",
      "Nada do pedido fica salvo no sistema. Quando marcar, lance o atendimento na Agenda.",
      `${PLAN_PROMISE.vitrineUpsell} ${planNote("vitrine")}`,
    ],
  },
  horarios: {
    titulo: "Horários e agendamento",
    serve: "Diz em que dias e horários você atende e com quanto tempo de antecedência o cliente pode marcar.",
    passos: [
      "Marque os dias abertos e o horário de abrir e fechar.",
      "Escolha de quanto em quanto tempo aparecem os horários (ex.: de 30 em 30 min).",
      "Para almoço e folgas, use Bloqueios.",
    ],
  },
  "confirmacao-automatica": {
    titulo: "Confirmação dos agendamentos online",
    serve: "Decide se o que o cliente marca na vitrine já entra confirmado ou espera você confirmar.",
    passos: [
      "Tudo automático: todo agendamento da vitrine já entra confirmado.",
      "Só clientes recorrentes: confirma sozinho quem já foi atendido aqui; cliente novo espera você.",
      "Tudo manual: você confirma cada pedido.",
      "Escolha uma das opções e salve.",
    ],
    atencao: ["Pedido não confirmado aparece como “pendente” no Início e na Agenda.", planNote("confirmacao")],
  },
  descontos: {
    titulo: "Descontos",
    serve: "Define até quanto o profissional pode dar de desconto sozinho.",
    passos: ["Escolha o desconto máximo em %.", "Salve. Coloque 0 se só você e a recepção puderem dar desconto."],
  },
  enquadramento: {
    titulo: "Enquadramento e faturamento",
    serve: "Informa se o seu espaço é MEI, Simples etc., para o sistema acompanhar o limite de faturamento.",
    passos: [
      "Escolha o enquadramento.",
      "Se quiser, informe o CNPJ e a data de início das atividades.",
      "Se trabalha com parceiros, marque a opção do salão-parceiro.",
    ],
  },
  "whatsapp-automatico": {
    titulo: "WhatsApp automático (beta)",
    serve: "Envia as mensagens pelo seu próprio WhatsApp, sozinho, sem você precisar tocar em nada.",
    passos: [
      "Toque em Conectar e leia o QR code com o WhatsApp do celular do espaço.",
      "Ligue “Enviar mensagens automaticamente” e confirme que leu o aviso.",
      "Escolha quais mensagens quer enviar.",
    ],
    atencao: [
      "Para não parecer robô, o intervalo entre as mensagens varia (7 a 13 minutos), com no máximo 6 por hora, das 8h às 20h.",
      "Confirmação e lembretes saem só para agendamentos confirmados; a de aniversário não depende de agendamento.",
      "Se duas mensagens caírem perto para o mesmo cliente, a segunda é adiada para não incomodar; só é descartada se passar do prazo — e fica registrada.",
      "Cada cliente recebe no máximo uma confirmação ou lembrete de véspera por dia. Se já recebeu hoje, a próxima não sai (fica registrada). Vários horários do mesmo cliente no mesmo dia vão juntos numa mensagem só.",
      `${planNote("whatsapp")} Em teste.`,
    ],
  },
  "msg-confirmacao": {
    titulo: "Mensagem de confirmação",
    serve: "Avisa o cliente que o horário ficou confirmado.",
    passos: ["Ligue a chave.", "Ajuste o texto, se quiser."],
    atencao: [
      "Sai cerca de 5 minutos depois de o horário ficar confirmado (ou remarcado). Fora das 8h–20h, sai às 8h.",
      "Se não sair em 2 horas, é descartada.",
    ],
  },
  "msg-antes": {
    titulo: "Lembrete antes do horário",
    serve: "Lembra o cliente no próprio dia, pouco antes do atendimento.",
    passos: ["Ligue a chave.", "Escolha com quanto tempo antes: 1h, 1h30 ou 2h.", "Ajuste o texto, se quiser."],
  },
  "msg-vespera": {
    titulo: "Lembrete de véspera",
    serve: "Lembra o cliente no dia anterior ao horário.",
    passos: ["Ligue a chave.", "Ajuste os 3 textos; eles são usados um de cada vez, para variar."],
    atencao: ["Se você já lembrou o cliente pela lista manual de Lembretes, o automático não manda de novo."],
  },
  "msg-aniversario": {
    titulo: "Mensagem de aniversário",
    serve: "Manda parabéns no dia do aniversário do cliente.",
    passos: ["Cadastre o aniversário na ficha do cliente.", "Ligue a chave e ajuste o texto."],
    atencao: ["Sai uma vez por ano, num horário entre 8h e 19h."],
  },
  "texto-lembrete-manual": {
    titulo: "Mensagem do lembrete",
    serve: "Muda o texto que abre no WhatsApp quando você lembra o cliente pela lista de Lembretes.",
    passos: [
      "Toque em “Editar mensagem”.",
      "Ajuste o texto de “Amanhã” e o de “Hoje”.",
      "Use as palavras entre chaves para preencher sozinho: {primeiro_nome}, {servico}, {profissional}, {data}, {hora}, {espaco} e {total}.",
    ],
    atencao: ["Exemplo: “Oi, {primeiro_nome}! Lembrando do seu {servico} amanhã às {hora} com {profissional}.” vira “Oi, Ana! Lembrando do seu Corte amanhã às 14:00 com Bia.”"],
  },

  // ------------------------------------------------------------------ botões
  "novo-agendamento": {
    titulo: "Novo agendamento",
    serve: "Marca um horário para quem pediu por telefone, WhatsApp ou no balcão. Já entra confirmado.",
    passos: [
      "Digite o WhatsApp do cliente; se ele já existe, o nome aparece sozinho.",
      "Se ele tiver pacote, toque em “Usar pacote”.",
      "Escolha o serviço, o dia e um dos horários livres.",
      "Escolha o profissional e salve.",
    ],
    atencao: [
      "Serviço desativado sai das vendas novas, mas o cliente que já comprou o pacote continua usando: toque em “Usar pacote” e ele aparece como “pelo pacote”.",
    ],
  },
  encaixe: {
    titulo: "Encaixe",
    serve: "Marca num horário fora da lista, por exemplo antes de abrir ou depois de fechar.",
    passos: ["Marque “Encaixe”.", "Escolha o horário.", "Escolha um profissional livre e salve."],
    atencao: [
      "O encaixe ignora o horário de funcionamento, mas não passa por cima de bloqueios.",
      "No encaixe aparecem também os profissionais ocupados. Se escolher um deles, ao salvar o sistema pergunta se quer agendar por cima do outro atendimento.",
      "Também dá para marcar por cima de propósito, pelo “Encaixe sobreposto”.",
      "No Remarcar, só a matriz e a recepção podem usar.",
      `${planNote("encaixe")} No Grátis e no Básico, escolha um dos horários livres da lista.`,
    ],
  },
  "encaixe-sobreposto": {
    titulo: "Encaixe sobreposto",
    serve:
      "Marca um atendimento por cima de outro do mesmo profissional, no mesmo horário. Serve para aproveitar o tempo parado de um procedimento longo, como a pausa da progressiva ou da coloração.",
    passos: [
      "Marque “Encaixe sobreposto”.",
      "Digite o horário e escolha o profissional.",
      "Confira em “Vai ficar por cima de” qual atendimento fica embaixo e salve.",
    ],
    atencao: [
      "Use só quando der para atender os dois clientes ao mesmo tempo.",
      "Só cabe um encaixe sobreposto por vez no mesmo trecho.",
      "Precisa ter um atendimento embaixo. Se o horário estiver livre, marque normal.",
      "Bloqueios continuam valendo, e a vitrine continua vendo esse horário como ocupado.",
      "A matriz e a recepção usam em qualquer agenda; o profissional, só na própria.",
      "Na agenda ele aparece com o selo “Encaixe”, ao lado do outro atendimento. Para mudar o horário, use o Remarcar.",
      "Se o horário escolhido já estiver ocupado, o sistema pergunta se quer agendar por cima. Isso vale também para a repetição e para as datas fixas de pacote.",
      planNote("encaixe"),
    ],
  },
  "sobreposto-confirmar": {
    titulo: "Horário ocupado",
    serve:
      "Aparece quando o horário escolhido bate com outro atendimento do mesmo profissional. Você decide se agenda por cima (encaixe sobreposto) ou volta e escolhe outro horário.",
    passos: [
      "Confira quem fica embaixo: o nome do cliente e o horário dele.",
      "Toque em “Agendar sobreposto” para salvar por cima, ou em “Cancelar” para voltar.",
      "Na repetição e nas datas fixas de pacote, a lista mostra todas as datas que batem; uma confirmação vale para todas.",
    ],
    atencao: [
      "Use só quando der para atender os dois clientes ao mesmo tempo.",
      "Só cabe um encaixe sobreposto por vez no mesmo trecho. Se já tiver um, a data é pulada.",
      "O profissional só agenda por cima na própria agenda; a matriz e a recepção, em qualquer uma.",
      "A vitrine nunca agenda por cima: o cliente só vê horários livres.",
      `${planNote("encaixe")} No Grátis e no Básico, o horário ocupado continua recusado.`,
    ],
  },
  remarcar: {
    titulo: "Remarcar",
    serve: "Muda o dia ou o horário de um atendimento sem cancelar e marcar de novo.",
    passos: [
      "Toque em “Remarcar”.",
      "Escolha o novo dia e um horário livre (e outro profissional, se quiser).",
      "Confirme.",
    ],
    atencao: [
      "O histórico guarda a mudança.",
      "Se o lembrete já tinha sido enviado, ele volta para a fila de Lembretes.",
      "O cliente recebe a nova confirmação pelo WhatsApp automático, se estiver ligado — menos se ele já recebeu uma confirmação ou lembrete hoje: aí avise o novo horário você mesmo.",
      "Para mudar o horário, use “Remarcar” em vez de cancelar e marcar outro: cancelar e marcar de novo faz o cliente receber uma confirmação logo depois do cancelamento.",
    ],
  },
  repetir: {
    titulo: "Repetir este horário",
    serve: "Marca de uma vez vários atendimentos iguais: toda semana, a cada 15 dias ou todo mês.",
    passos: [
      "Preencha o agendamento normalmente.",
      "Marque “Repetir este horário” e escolha a frequência e quantas vezes.",
      "Toque em “Ver datas”, confira e crie.",
    ],
    atencao: [
      "Datas com conflito são puladas, sem criar data extra no fim.",
      `${planNote("recorrencia")} Séries criadas antes continuam marcadas, mesmo sem o plano.`,
    ],
  },
  "vender-pacote": {
    titulo: "Vender pacote",
    serve: "Registra a venda de um pacote para o cliente. O valor entra no caixa na hora.",
    passos: [
      "Escolha o pacote e a forma de pagamento.",
      "Escolha “Livre” (o cliente marca cada sessão depois) ou “Datas fixas”.",
      "Confirme a venda.",
    ],
    atencao: [planNote("pacotes")],
  },
  "datas-fixas": {
    titulo: "Datas fixas",
    serve: "Já deixa todas as sessões do pacote marcadas na agenda, escolhendo o que será feito em cada data.",
    passos: [
      "Monte a regra: profissional, primeiro dia, horário e frequência.",
      "Toque em “Gerar datas”: o sistema sugere quais serviços vão em cada data.",
      "Marque ou desmarque as caixinhas; o contador mostra quanto ainda resta.",
      "Confira os horários e venda.",
    ],
    atencao: [
      "Mais de um serviço na mesma data vira uma visita só.",
      "O que sobrar sem data fica no saldo, para marcar depois.",
      "Datas depois da validade não entram.",
    ],
  },
  "editar-pacote": {
    titulo: "Editar pacote vendido",
    serve: "Corrige um pacote que o cliente já comprou, sem cancelar e vender de novo.",
    passos: [
      "Na ficha do cliente, toque em “Editar” no pacote.",
      "Use − e + para mudar as sessões de cada serviço.",
      "Mude o preço, se precisar. Abaixo aparece quanto já foi pago e quanto fica a receber.",
      "No banho e tosa, troque o pet do pacote. Se o espaço usa renovação automática, ligue ou desligue aqui.",
      "Toque em “Salvar alterações”.",
      "Sessão feita fora da agenda? Em cada serviço, toque em “Dar baixa”, escolha a data e, se quiser, uma observação. A baixa vale na hora.",
      "Todas as sessões já estão agendadas? A baixa conta a sessão e tira o serviço da última data agendada. Antes de confirmar, aparece qual data sai.",
      "Deu baixa por engano? Toque em “Devolver” ao lado da baixa.",
    ],
    atencao: [
      "Um serviço não pode ficar com menos sessões do que já foram usadas ou marcadas na agenda.",
      "O preço nunca fica abaixo do que já foi pago. Se subir, a diferença fica como Pagamento pendente; nada muda no caixa.",
      "Trocar o pet muda as sessões ainda não realizadas; as já feitas continuam com o pet de antes.",
      "Se a mudança deixar todas as sessões concluídas e o pacote renova sozinho, o próximo ciclo nasce na hora.",
      "Fica registrado quem editou e quando.",
      "A baixa conta como sessão usada: some do saldo e aparece na lista do pacote como “Baixa manual”.",
      "Sessão de atendimento concluído não volta por “Devolver”: use “Reabrir na agenda”, que acerta o caixa junto.",
      "Exemplo: 4 banhos agendados e 1 feito (1 de 4). A baixa leva para 2 de 4 e a última data é cancelada. Se essa data tiver outro serviço junto (ex.: tosa), sai só o banho e a data continua.",
      "A data tirada pela baixa fica no histórico como cancelada, nunca apagada, e não recebe mensagem do WhatsApp. Se ainda houver sessão sem data, a baixa usa ela e a agenda não muda.",
      "Devolver a baixa devolve a sessão ao pacote, mas a data tirada não volta sozinha: agende de novo se precisar.",
      "Se a baixa completar o pacote e ele renova sozinho, o próximo ciclo nasce na hora. Devolver a baixa desfaz o ciclo novo se ele ainda estiver vazio.",
      planNote("pacotes"),
    ],
  },
  "avaliacao-google": {
    titulo: "Avaliações no Google",
    serve:
      "Leva o cliente satisfeito direto para avaliar o seu espaço no Google, onde os clientes novos procuram antes de escolher.",
    passos: [
      "No Google (app do Google ou Google Maps), abra o Perfil da Empresa do seu espaço.",
      "Toque em “Pedir avaliações” (ou “Receber mais avaliações”) e copie o link.",
      "Cole aqui em Configurações → Avaliações no Google e salve. Use “Testar o link” para conferir.",
      "Na Agenda, depois de concluir o atendimento, toque em “Avaliação”: o WhatsApp abre com a mensagem e o link prontos.",
    ],
    atencao: [
      "No celular, o link abre o Google Maps já na tela das estrelas e do comentário. O Google não deixa mostrar essa tela dentro de outro site.",
      "Regra do Google: peça a avaliação a todos os clientes. Pedir só para quem gostou, ou dar brinde ou desconto em troca, pode fazer o Google apagar avaliações do seu perfil.",
      "Sem o link salvo, o botão do card concluído manda só o agradecimento, sem pedido de avaliação.",
      "As avaliações que o seu link já recebeu continuam aparecendo nele.",
      planNote("pedidoAvaliacao"),
    ],
  },
  "renovacao-automatica": {
    titulo: "Renovação automática do pacote",
    serve:
      "Para cliente fixo (ex.: banho toda semana): quando a última sessão do pacote é concluída, o próximo pacote nasce sozinho, sem você vender de novo.",
    passos: [
      "Em Configurações, ligue “Pacotes com renovação automática”.",
      "No modelo do pacote (Serviços → Pacotes), marque “Renovar automaticamente” para ele vir marcado na venda.",
      "Na venda, deixe “Renovar automaticamente” ligado para esse cliente.",
      "Ao concluir a última sessão, o próximo ciclo nasce com o preço atual do modelo e as datas seguintes já marcadas (mesmo dia da semana, horário e profissional).",
      "No Concluir da sessão seguinte aparece “Pacote renovado — R$ X a receber”: receba ali, divida em formas ou deixe pendente.",
    ],
    atencao: [
      "O pacote novo nasce com Pagamento pendente; nada entra no caixa até você receber.",
      "As próximas datas já ficam reservadas na Agenda (rosa tracejado) até a renovação.",
      "Data com bloqueio ou horário ocupado não é marcada: aparece como aviso na ficha e a sessão fica para agendar.",
      "“Parar renovação” na ficha: o ciclo atual continua, só o próximo não nasce. Cancelar o pacote também para.",
      "Reabrir a última sessão desfaz a renovação se o ciclo novo ainda não tem sessão concluída nem pagamento; se tiver, ela é mantida.",
      "Ciclo que terminou sem todas as sessões concluídas (falta, cancelada ou pacote vencido) não renova sozinho: a ficha avisa e mostra “Renovar agora”.",
      "Se a renovação der erro, o atendimento é concluído normalmente e a ficha mostra o aviso com “Renovar agora”.",
      "Recurso dos planos Profissional e Equipe, como os pacotes.",
    ],
  },
  "ajustar-data-renovacao": {
    titulo: "Ajustar data da renovação",
    serve:
      "Escolhe outro dia ou horário para a data que não coube na agenda (horário ocupado, bloqueado ou reservado para outro pacote), sem sair da ficha do cliente.",
    passos: [
      "Toque em um dos horários livres mais próximos ou escolha o dia no calendário e depois o horário.",
      "Se outro atendimento estiver no caminho, toque em “Remarcar” na agenda do dia. O horário que ele deixar passa a aparecer livre.",
      "Escolha “Só esta data” ou “Todas as datas da renovação” e toque em “Reservar”.",
    ],
    atencao: [
      "A data trocada continua sendo uma reserva: vira sessão quando o pacote renovar.",
      "“Todas as datas da renovação” muda o horário fixo dali para frente. As sessões já agendadas ficam como estão.",
      "Em “Sessão sem data”, o botão “Agendar agora” já cria o agendamento usando o pacote.",
    ],
  },
  "reserva-renovacao": {
    titulo: "Horário reservado para a renovação",
    serve:
      "Segura o dia e o horário fixo de quem tem pacote com renovação automática, para ninguém marcar no lugar antes de o pacote renovar.",
    passos: [
      "Não precisa fazer nada: as datas depois da última sessão do pacote aparecem sozinhas na Agenda, em rosa tracejado.",
      "Ao concluir a última sessão, o pacote renova e as datas reservadas viram sessões confirmadas. As seguintes já ficam reservadas.",
      "Para usar um horário reservado com outro cliente, abra a reserva e toque em “Liberar horário”.",
    ],
    atencao: [
      "Fica reservado o próximo ciclo inteiro e, se ele for curto, as datas até 90 dias à frente.",
      "Reserva não é agendamento: não conta no caixa, no saldo do pacote nem nos relatórios, e o cliente não recebe mensagem.",
      "O horário reservado não aparece livre na vitrine, no Novo agendamento nem no Remarcar de outros clientes.",
      "Mudar uma sessão “Só esta data” não muda o horário fixo; “Esta e as próximas” muda também as reservas.",
      "Data liberada que continuar livre volta a ser marcada para o cliente quando o pacote renovar.",
      "“Parar renovação” ou cancelar o pacote libera todas as datas.",
      "Se a data já estava ocupada ou bloqueada, a ficha do cliente avisa que não deu para reservar.",
    ],
  },
  "servicos-pacote-data": {
    titulo: "Serviços do pacote nesta data",
    serve: "Muda quais serviços do pacote serão feitos numa data já marcada.",
    passos: ["Abra o atendimento e toque em “Editar”.", "Marque ou desmarque os serviços do pacote.", "Salve."],
    atencao: [
      "Não dá para passar do saldo do pacote.",
      "Se desmarcar o primeiro serviço, outro marcado vira o principal.",
      "Para não fazer nada nessa data, cancele o atendimento.",
    ],
  },
  "editar-agendamento": {
    titulo: "Editar agendamento",
    serve:
      "Troca o serviço principal, acrescenta serviços a um atendimento (ex.: chegou para corte e quer barba também) e aplica desconto.",
    passos: [
      "Toque em “Editar”.",
      "Para mudar o serviço principal, toque em “Trocar serviço”, escolha o novo e confira o novo horário de término e o valor.",
      "Em “Adicionar serviço”, escolha o serviço e decida se aumenta o tempo.",
      "Em “Desconto”, escolha R$ ou % e informe o valor.",
    ],
    atencao: [
      "Na troca, o início continua o mesmo, os serviços adicionais e o desconto ficam. Se o novo serviço não couber (horário ocupado, bloqueio ou meia-noite), nada muda: remarque ou escolha outro.",
      "Sessão de pacote: dá para trocar por outro serviço com saldo no mesmo pacote. Escolher um serviço de fora tira a sessão do pacote (o saldo volta) e ela passa a ser cobrada.",
      "Só dá para trocar o serviço de agendamentos pendentes ou confirmados. Se já foi concluído, reabra o atendimento.",
      "O profissional só dá desconto até o limite definido em Configurações. Se a troca deixar o desconto acima desse limite, peça para a matriz ou a recepção.",
    ],
  },
  concluir: {
    titulo: "Concluir atendimento",
    serve: "Marca que o atendimento foi feito e lança o valor no caixa.",
    passos: [
      "Toque em “Concluir” e confira o valor.",
      "Negociou um valor menor com o cliente? Toque em “Dar desconto” e aplique em R$ ou %.",
      "Toque na forma de pagamento: ela fica marcada e aparece o campo Valor, já com o total.",
      "Pagou em mais de uma forma (ex.: parte no débito e parte no crédito)? Mude o valor e toque em “Outra forma”.",
      "Confira o resumo (Total · Lançado · Falta) e toque em “Concluir e lançar”.",
    ],
    atencao: [
      "Tocar na forma não conclui: só o botão do final conclui e lança no caixa.",
      "Se o cliente pagou só uma parte, ponha o valor pago: o botão vira “Concluir com R$ … pendente” e o resto fica como Pagamento pendente.",
      "Sessão de pacote não entra no caixa de novo: já foi paga na venda.",
      `Depois de concluir, o botão “Avaliação” manda ao cliente o link de avaliação do Google (salvo em Configurações). ${planNote("pedidoAvaliacao")}`,
    ],
  },
  "desconto-concluir": {
    titulo: "Desconto na hora de concluir",
    serve: "Dá um desconto negociado com o cliente no momento do pagamento, sem sair do Concluir.",
    passos: [
      "No Concluir, toque em “Dar desconto”.",
      "Escolha R$ (valor) ou % (porcentagem) e informe quanto.",
      "Se quiser, escreva o motivo (ex.: “negociado na hora”). Toque em “Aplicar desconto”.",
      "O total a cobrar é refeito na hora; depois escolha a forma de pagamento e conclua.",
    ],
    atencao: [
      "O profissional só dá desconto até o limite definido em Configurações. Acima disso, peça para a matriz ou a recepção.",
      "O desconto vale só para este atendimento e fica registrado com o motivo.",
      "Sessão de pacote sem serviço adicional não mostra o desconto: não há nada a cobrar.",
    ],
  },
  "pagamento-pendente": {
    titulo: "Escolher depois (Pagamento pendente)",
    serve:
      "Conclui o atendimento mesmo sem saber ainda a forma de pagamento. Ele fica concluído, com o selo “Pagamento pendente”, até alguém registrar o pagamento.",
    passos: [
      "No Concluir, toque em “Escolher depois”.",
      "O atendimento aparece com o selo “Pagamento pendente” na Agenda e na ficha do cliente.",
      "Quando o cliente pagar, toque em “Registrar pagamento” no atendimento ou na lista “Pagamentos pendentes” da Agenda.",
      "Pagou só uma parte? Registre o que foi pago: o selo passa a mostrar “Falta R$ …” até completar.",
    ],
    atencao: [
      "Enquanto estiver pendente, só o que já foi pago entra no caixa e no faturamento.",
      "O atendimento já conta em “Meus ganhos”, com o aviso de pagamento pendente.",
      "Diferente de “Concluir sem lançar no caixa”, que conclui e não fica pendente.",
    ],
  },
  "registrar-pagamento": {
    titulo: "Registrar pagamento",
    serve:
      "Lança no caixa o pagamento de um atendimento ou pacote que ficou com “Pagamento pendente”. Aceita pagamento em partes e em mais de uma forma.",
    passos: [
      "Confira no topo o total, o que já foi pago e o que falta.",
      "Escolha a forma e confira o valor (vem o que falta; dá para pôr menos, se o cliente pagou só uma parte).",
      "Pagou em mais de uma forma? Toque em “Outra forma” e divida o valor.",
      "Confira a data (hoje, ou o dia em que o cliente pagou).",
      "Toque em “Registrar no caixa”. Pagou tudo: o selo some. Pagou uma parte: o selo mostra “Falta R$ …”.",
    ],
    atencao: [
      "Cada forma vira um lançamento no caixa, na data escolhida.",
      "Não dá para registrar mais do que falta.",
      "Para desfazer, reabra o atendimento (todos os lançamentos dele saem juntos). Excluir uma parte no Caixa volta a fatura para pendente.",
    ],
  },
  "dividir-pagamento": {
    titulo: "Dividir pagamento",
    serve:
      "Para quando o cliente paga em mais de uma forma (ex.: R$ 80 no débito e R$ 170 no crédito) ou paga só uma parte agora.",
    passos: [
      "Toque na primeira forma e ajuste o valor (ex.: 80,00 no débito).",
      "Toque em “+ Outra forma” e escolha a segunda: o valor já vem com o que falta (ex.: 170,00 no crédito).",
      "Confira o resumo: Total · Lançado · Falta.",
      "Toque no botão do final. Cada forma vira um lançamento no caixa.",
    ],
    atencao: [
      "Se a soma ficar abaixo do valor, o que falta fica como Pagamento pendente, com o selo “Falta R$ …”.",
      "A soma não pode passar do valor a pagar. Troco de dinheiro não entra: lance só o valor do atendimento.",
      "Até 4 formas por vez.",
    ],
  },
  "pagamentos-pendentes": {
    titulo: "Pagamentos pendentes",
    serve: "Lista os atendimentos concluídos e os pacotes vendidos com “Escolher depois” que ainda não foram pagos.",
    passos: [
      "Confira cliente, data, o que foi feito e o valor.",
      "Quando o cliente pagar, toque em “Registrar pagamento”.",
      "No banho e tosa, a lista vem por tutor: todos os pets, os pacotes e o leva e traz numa fatura só, com um botão “Receber”.",
    ],
    atencao: ["O profissional vê só os atendimentos dele; pacotes, só a matriz e a recepção."],
  },
  "reabrir-atendimento": {
    titulo: "Reabrir atendimento",
    serve: "Desfaz um “Concluir” feito por engano (valor ou forma de pagamento errados, cliente errado…).",
    passos: ["Toque em “Reabrir” no atendimento concluído.", "Confirme.", "Conclua de novo com os dados certos."],
    atencao: [
      "O lançamento automático desse atendimento sai do caixa (lançamentos manuais não mudam).",
      "Deixa de contar na comissão, em “Meus ganhos” e nas visitas do cliente.",
      "A sessão do pacote continua reservada para esse horário.",
      "O pedido de avaliação no Google volta a aparecer quando concluir de novo.",
      "Só a matriz e a recepção podem reabrir; a recepção, só atendimentos de até 30 dias.",
    ],
  },
  "atualizar-futuros": {
    titulo: "Atualizar os agendamentos futuros",
    serve: "Quando você muda o tempo de um serviço, escolhe se os horários já marcados também mudam.",
    passos: ["Altere a duração do serviço e salve.", "Escolha se quer atualizar os agendamentos futuros."],
    atencao: ["Os que baterem com outro horário não mudam. Para esses, remarque ou ajuste na Agenda."],
  },
  "ficha-tecnica": {
    titulo: "Ficha técnica",
    serve: "Guarda anotações do serviço para a próxima visita (ex.: cor usada, tamanho da unha, preferências).",
    passos: ["Toque em “Editar ficha técnica”.", "Preencha os campos e salve."],
    atencao: ["Não use para dados de saúde (alergias, remédios, doenças). O sistema não é feito para guardar esse tipo de informação."],
  },
  pets: {
    titulo: "Pets",
    serve: "Guarda os pets deste tutor: espécie, raça, porte, peso, pelagem e comportamento. Isso ajuda a prever o tempo do banho e da tosa.",
    passos: [
      "Toque em “Adicionar pet”.",
      "Preencha o que souber (só o nome é obrigatório). Informe sempre o peso e a pelagem: eles definem o preço e o tempo do serviço.",
      "O porte aparece sozinho pelo peso: Mini até 4 kg, Pequeno 4,1 a 9, Médio 9,1 a 16, Grande 16,1 a 25 e Gigante acima de 25 kg. Se precisar, troque na mão.",
      "Para mudar algo, toque no lápis ao lado do pet.",
    ],
    atencao: [
      "Não registre dados de saúde (doenças, remédios, alergias).",
      "Arquivar tira o pet da lista sem apagar o histórico. Excluir apaga de vez e só a matriz pode.",
      "Ao escolher o pet no agendamento, o preço de cada serviço segue o porte e a pelagem dele, se houver preço cadastrado para esse porte. Senão, vale o preço normal do serviço. Isso vale também para serviços extras, combos, repetições e pacotes.",
      "Trocar o pet de um agendamento ainda não concluído aplica o preço do porte do pet novo, se houver. Sem preço para o porte dele, o valor fica como estava. Atendimento concluído não muda.",
    ],
  },
  "leva-e-traz": {
    titulo: "Leva e traz",
    serve: "Mostra as buscas e entregas de pets do dia, com endereço do tutor, motorista e status.",
    passos: [
      "Marque o leva e traz no novo agendamento do pet.",
      "Aqui, escolha o motorista de cada parada e use as setas para montar a ordem da rota.",
      "O status muda pela lista ou pelo app do motorista e atualiza sozinho.",
    ],
    atencao: ["A taxa não faz parte do preço do serviço, do combo nem do pacote: ela soma na comanda do dia ou, quando o pacote tem leva e traz fixo, no total do pacote. Se ficar sem pagar, aparece no “Em aberto” da ficha do cliente."],
  },
  // ------------------------------------------------------------------ 69: custo e preço de venda
  "preco-pet": {
    titulo: "Por porte e pelagem",
    serve:
      "No mesmo serviço, muda o tempo, o valor e o custo conforme o porte e a pelagem do pet. Ex.: Banho de 1h por R$ 80, mas 2h e R$ 140 no Grande de pelagem longa.",
    passos: [
      "Toque em “Por porte e pelagem” e escolha a aba do porte.",
      "Preencha “Qualquer pelagem” para valer em todas as pelagens daquele porte.",
      "Se uma pelagem leva mais tempo ou custa diferente, preencha a linha dela. Ela vence o “Qualquer pelagem”.",
      "Salve. Cada linha preenchida vira uma opção do serviço. No Novo agendamento, em “Porte e pelagem”, já vem marcada a do pet, e dá para trocar. Os horários livres contam com o tempo da opção escolhida.",
    ],
    atencao: [
      "Campo vazio usa o de cima: o “Qualquer pelagem” do porte, ou o tempo, o valor e o custo normais do serviço.",
      "Serviço com valor normal R$ 0,00 aparece como “a partir de” o menor valor das opções.",
      "O porte vem do peso do pet e a pelagem, da ficha dele. Pet sem porte segue o serviço normal.",
      "Vale para os próximos agendamentos e para os já marcados que mudarem de pet. Mudar a tabela não mexe nos agendamentos que já existem. Atendimento concluído não muda.",
      "Se o tempo maior bater em outro atendimento ou bloqueio, o agendamento fica com o tempo normal e o card avisa. Na vitrine o cliente escolhe o horário antes de dizer o pet, então vale o mesmo.",
      "O custo do porte só aparece para a matriz e entra na margem do Financeiro quando o atendimento é concluído.",
      "Combos somam o tempo dos serviços que têm e seguem os preços por porte deles, na mesma proporção do desconto do combo.",
    ],
  },
  "pacote-porte": {
    titulo: "Pacote para um porte",
    serve:
      "Faz um modelo de pacote só para um porte (e, se quiser, uma pelagem). Ex.: “4 banhos — Grande” e “4 banhos — Pequeno”, cada um com o seu preço.",
    passos: [
      "Escolha o porte e, se precisar, a pelagem.",
      "Os valores dos serviços mudam para os do porte, e o preço sugerido acompanha. Ajuste o preço fechado se quiser dar desconto.",
      "Na venda, para um pet daquele porte, aparecem só os pacotes do porte dele e os de “Qualquer porte”.",
    ],
    atencao: [
      "As sessões do pacote já nascem com o porte do modelo: o tempo na agenda segue esse porte.",
      "Pacotes já vendidos não mudam. Na renovação, o próximo ciclo mantém o porte do anterior.",
    ],
  },
  "porte-obrigatorio": {
    titulo: "Porte e pelagem do pet",
    serve:
      "O porte e a pelagem dizem quanto custa e quanto tempo leva cada serviço deste pet. Por isso são obrigatórios no cadastro.",
    passos: [
      "Escolha o porte (o peso já sugere) e o tipo de pelagem.",
      "Toque em “Salvar na ficha e continuar”. O valor e o tempo do serviço passam a seguir esse porte.",
    ],
    atencao: [
      "Pets cadastrados antes desta regra aparecem como “Cadastro incompleto” até receberem porte e pelagem.",
      "Agendamentos e pacotes que já existem não mudam de valor.",
    ],
  },
  "pets-incompletos": {
    titulo: "Pets com cadastro incompleto",
    serve:
      "Lista os pets que ainda não têm porte ou pelagem, como os cadastros antigos e os importados. Sem esses dois, o pet não pode ser agendado.",
    passos: [
      "Confira o porte (quando o pet tem peso, ele já vem sugerido) e escolha a pelagem.",
      "Toque em “Salvar”. O pet sai da lista e você segue para o próximo.",
      "Use a busca para achar um pet ou tutor específico.",
      "Cliente que não volta mais? A matriz pode tocar em “Excluir” para tirar o pet da lista.",
    ],
    atencao: [
      "Agendamentos e pacotes que já existem não mudam de valor.",
      "Ao excluir, o pet que já teve atendimento ou pacote só sai das listas e o histórico fica guardado; o que nunca teve é apagado de vez.",
      "O tutor continua em Clientes. Se ele não tem outro pet, atendimento nem pacote, aparece uma caixinha para excluir o cadastro dele junto; isso não dá para desfazer.",
      "Pet com agendamento em aberto ou pacote com sessões a usar não pode ser excluído por aqui.",
      "Também dá para completar na ficha do tutor ou na hora de agendar.",
    ],
  },
  "visita-varios-pets": {
    titulo: "Vários pets no mesmo horário",
    serve:
      "Quando o tutor traz mais de um pet, você marca todos de uma vez. Cada pet ganha o seu agendamento, um depois do outro, com o mesmo profissional.",
    passos: [
      "Escolha o primeiro pet e o serviço dele como sempre.",
      "Em “Outros pets no mesmo horário”, toque nos outros pets e escolha o serviço de cada um.",
      "Os horários livres já contam o tempo somado de todos. O próximo cliente só pode ser marcado depois do último pet.",
      "Confira o resumo e confirme.",
      "Esqueceu um pet? No card do pet já marcado, toque em “Outro pet do tutor”: ele entra logo depois, com o mesmo profissional.",
    ],
    atencao: [
      "Na agenda do dia, os pets da visita ficam juntos num quadro, cada um com o próprio card, valor e porte.",
      "“Remarcar visita” e “Cancelar visita” mudam todos juntos. Para mudar só um pet, use o card dele: remarcado para outro dia, ele sai da visita.",
      "“Concluir todos” deixa o pagamento para depois e abre a ficha do tutor, onde você recebe tudo junto em “Em aberto”.",
      "O tutor recebe um lembrete só, com todos os pets do dia (fila de Lembretes e mensagens automáticas).",
    ],
  },
  "leva-e-traz-concluir": {
    titulo: "Leva e traz no Concluir",
    serve:
      "Cobra a taxa do leva e traz avulso junto com o serviço ou o combo, na mesma comanda, e permite dar um desconto só nela.",
    passos: [
      "No Concluir, confira a linha “Leva e traz” no resumo: ela já entra no total a cobrar.",
      "Para descontar, toque em “Desconto no leva e traz”, escolha R$ ou % e toque em “Aplicar desconto”.",
      "Escolha as formas de pagamento do total e conclua. O caixa lança o serviço em Atendimento e o leva e traz em Leva e traz.",
    ],
    atencao: [
      "As formas de pagamento pagam primeiro o serviço; o que sobrar vai para o leva e traz.",
      "O que faltar do leva e traz (ou tudo, em “Escolher depois”) fica no “Em aberto” da ficha do tutor.",
      "No pacote com leva e traz fixo, a taxa já está somada no total do pacote e não é cobrada de novo aqui.",
      "Leva e traz sem taxa fica isento: o sistema pede a sua confirmação antes de concluir.",
      "O profissional só dá desconto até o limite definido em Configurações.",
      "Reabrir o atendimento desfaz também o leva e traz lançado na conclusão.",
    ],
  },
  "juntar-pets-tutor": {
    titulo: "Juntar pets do mesmo tutor",
    serve:
      "Avisa quando dois ou mais pets do mesmo tutor estão em agendamentos separados no mesmo dia e deixa juntar tudo numa visita só.",
    passos: [
      "Toque em “Ver e juntar” e confira os pets, os horários e os profissionais.",
      "“Juntar e escolher um horário para todos” mostra os horários em que eles cabem um depois do outro, com o mesmo profissional.",
      "“Juntar sem mudar os horários” só liga os agendamentos: cada um continua no horário e com o profissional que já tinha.",
    ],
    atencao: [
      "Valor, pacote e leva e traz de cada pet não mudam.",
      "“Agora não” fecha a janela. Ela só volta se os horários desse tutor mudarem; o aviso na agenda continua.",
      "O sistema reconhece o tutor pelo cadastro. Se a mesma pessoa tiver dois cadastros (dois WhatsApp), os pets não são reconhecidos como do mesmo tutor.",
    ],
  },
  "fatura-tutor": {
    titulo: "Em aberto: fatura do tutor",
    serve:
      "Junta tudo o que o cliente ainda não pagou, de todos os pets: atendimentos, pacotes e leva e traz, com a data e o serviço.",
    passos: [
      "Ela aparece na ficha do tutor, em Pagamentos pendentes e no Concluir (“Concluir e receber tudo junto”).",
      "Marque o que o cliente está pagando agora (vem tudo marcado).",
      "Toque em “Receber”, escolha a forma (dá para dividir) e a data.",
      "Confirme. Cada item ganha o seu lançamento no caixa, ligados ao mesmo recebimento.",
    ],
    atencao: [
      "Se o valor for menor que o total, ele entra primeiro nos itens mais antigos. O resto continua em aberto.",
      "O leva e traz aparece aqui em toda visita concluída com taxa avulsa não paga. No pacote com leva e traz fixo, ele está somado no total do pacote.",
    ],
  },
  "tempo-pet-nao-coube": {
    titulo: "Tempo do porte não coube",
    serve:
      "Avisa que este pet leva mais tempo pelo porte, mas o horário maior bateria em outro atendimento ou num bloqueio. Para não derrubar nada, o agendamento ficou com o tempo normal do serviço.",
    passos: [
      "Toque em “Remarcar” e escolha um horário com espaço para o tempo do porte.",
      "Ao remarcar, o tempo do porte entra sozinho e o aviso some.",
    ],
    atencao: [
      "Se preferir manter o horário, o atendimento continua valendo com o tempo normal. Só confira se dá tempo na prática.",
      "Acontece mais na vitrine, porque lá o cliente escolhe o horário antes de dizer qual é o pet.",
    ],
  },
  "custo-servico": {
    titulo: "Custo deste serviço",
    serve:
      "É quanto você gasta de material em cada atendimento deste serviço. Com ele, o Financeiro mostra quanto sobra de verdade de cada atendimento.",
    passos: [
      "Em “Material e produtos”, ponha o que vai em um atendimento (ex.: esmalte, gel, lixa, luvas, tinta).",
      "Em “Outros custos diretos”, o que é gasto só por causa desse atendimento (ex.: descartáveis, lavanderia da toalha).",
      "Salve. O total e a margem aparecem embaixo.",
    ],
    atencao: [
      "Aluguel, luz e internet não entram aqui: eles são custos fixos e vão na Calculadora de preço (Financeiro → Preço).",
      "O custo vale para os próximos atendimentos concluídos. Os que já foram concluídos guardam o custo da época.",
      "Só a matriz vê e muda o custo. Recepção e profissionais não veem.",
      planNote("custo"),
    ],
  },
  "preco-de-venda": {
    titulo: "Como calcular o preço de venda",
    serve: "Mostra o que precisa entrar no preço para pagar tudo e ainda sobrar o lucro que você quer.",
    passos: [
      "CD (custo direto): produtos e materiais usados naquele serviço.",
      "CF (custo fixo por hora): some as despesas fixas do mês (aluguel, luz, água, internet, sistemas, contador, DAS, limpeza, seu pró-labore), divida pelas horas trabalhadas no mês e multiplique pela duração do serviço.",
      "IMP (imposto, %): o MEI paga o DAS, um valor fixo por mês, que entra no custo fixo (não em %). No Simples Nacional é um % do faturamento: para estética, normalmente o Anexo III, a partir de 6%, com o ISS incluso. Autônomo sem CNPJ: ISS da cidade + INSS/IR.",
      "TX (taxa, %): o que a maquininha ou o cartão cobra de cada venda.",
      "COM (comissão, %): o que vai para o profissional ou a cota do salão-parceiro (Lei 13.352/2016).",
      "ML (margem de lucro, %): quanto você quer que sobre.",
      "Preço = (CD + CF) ÷ (1 − (IMP + TX + COM + ML) ÷ 100).",
    ],
    atencao: [
      "Se a soma dos % (IMP + TX + COM + ML) passar de uns 70%, o preço fica alto demais: reveja a margem, a comissão ou os custos.",
      "Os valores de impostos mudam: confira sempre com o seu contador.",
      "Este cálculo é uma estimativa. Para impostos, confirme com seu contador.",
    ],
  },
  "margem-caixa": {
    titulo: "Margem dos atendimentos",
    serve:
      "Mostra quanto sobrou dos atendimentos concluídos no período: o valor cobrado menos o custo direto (material) de cada um.",
    passos: [
      "Receita: o valor cobrado dos atendimentos concluídos no período, mesmo os que foram pagos só em parte.",
      "Custo direto: o custo dos serviços guardado no dia da conclusão.",
      "Margem bruta: receita − custo direto.",
      "Com a Calculadora de preço salva, aparece também o lucro estimado: tira impostos, taxas da maquininha por forma de pagamento, comissões e os custos fixos do período.",
    ],
    atencao: [
      "Atendimento sem custo cadastrado não entra na conta (não vale como zero): ele aparece no aviso, com o link para cadastrar em Serviços.",
      "Sessão de pacote entra com o custo do material: o dinheiro do pacote entrou no dia da venda.",
      "“A receber” é o que falta pagar dos atendimentos com Pagamento pendente.",
      "“Outras entradas do período” (venda de pacote, produtos, lançamentos avulsos) aparecem no saldo do Caixa, mas não entram na margem nem no lucro estimado. Toque na linha para ver por categoria.",
      planNote("custo"),
    ],
  },
  "margem-outras-entradas": {
    titulo: "Outras entradas do período",
    serve:
      "Estas entradas aparecem no saldo do Caixa, mas não entram na margem nem no lucro estimado, que medem só os atendimentos.",
    passos: [],
  },
  "preco-calculadora": {
    titulo: "Preço certo",
    serve:
      "Mostra quanto sobrou no mês, quanto sobra em cada serviço e ajuda a descobrir quanto cobrar, com o custo real de cada atendimento.",
    passos: [
      "1. Quanto sobrou este mês: a margem dos atendimentos concluídos (valor cobrado menos o custo do material).",
      "2. Quanto sobra em cada serviço: cada serviço com um selo (prejuízo, margem baixa ou saudável). Sem custo, toque em “Informar custo”.",
      "3. Quanto cobrar: preencha uma vez o enquadramento, os custos fixos, as horas e as taxas e toque em “Salvar configurações”. Depois escolha um serviço e veja o preço sugerido ou o lucro com o preço de hoje.",
      "Gostou do custo? Toque em “Usar este custo no serviço” para gravar no cadastro.",
    ],
    atencao: [
      "Este cálculo é uma estimativa. Para impostos, confirme com seu contador.",
      `A margem e a lista por serviço valem a partir do Básico. ${planNote("calculadora")}`,
    ],
  },
  "preco-lucro-servico": {
    titulo: "Lucro por serviço",
    serve: "Mostra quanto sobra de cada serviço ativo, com um selo de cor para achar rápido o que precisa de atenção.",
    passos: [
      "Vermelho (prejuízo): o serviço custa mais do que você cobra.",
      "Amarelo (margem baixa): sobra menos de 15% do preço.",
      "Verde (saudável): sobra 15% ou mais.",
      "“Informar custo”: o serviço ainda não tem o custo do material; abra e preencha.",
    ],
    atencao: [
      "Sem a base do cálculo salva, a conta é a margem bruta (preço menos material). Com a base, entram também o custo fixo pelo tempo, impostos, a taxa média da maquininha e a comissão.",
    ],
  },
  "preco-enquadramento": {
    titulo: "Enquadramento",
    serve: "Como o seu negócio paga imposto: isso muda o % de imposto sugerido. Na dúvida, pergunte ao contador.",
    passos: ["MEI: 0% (o DAS entra nos custos fixos).", "Simples Nacional: começa em 6% (pode mudar).", "Autônomo ou “Não sei”: informe o % que o contador passar."],
  },
  "preco-cd": {
    titulo: "CD · Custo direto",
    serve: "Os produtos e materiais gastos em um atendimento deste serviço.",
    passos: [],
  },
  "preco-cf": {
    titulo: "CF · Custo fixo",
    serve: "As contas do mês que você paga mesmo sem atender, divididas pelas horas trabalhadas e multiplicadas pela duração do serviço.",
    passos: [],
  },
  "preco-horas": {
    titulo: "Horas trabalhadas no mês",
    serve: "Quantas horas por mês o espaço fica aberto atendendo. A sugestão vem dos horários de funcionamento, sem o almoço fixo.",
    passos: [],
  },
  "preco-imp": {
    titulo: "IMP · Imposto",
    serve: "O % de imposto sobre o que você fatura. No MEI fica 0%, porque o DAS já está nos custos fixos.",
    passos: [],
  },
  "preco-tx": {
    titulo: "TX · Taxa da maquininha",
    serve: "O % que a maquininha ou o banco cobra em cada venda, por forma de pagamento. Pix e dinheiro costumam ser 0%.",
    passos: [],
  },
  "preco-com": {
    titulo: "COM · Comissão",
    serve: "O % que vai para o profissional ou a cota do salão-parceiro em cada atendimento.",
    passos: [],
  },
  "preco-ml": {
    titulo: "ML · Margem de lucro",
    serve: "Quanto você quer que sobre do preço depois de pagar tudo.",
    passos: [],
  },
} satisfies Record<string, AjudaItem>;

export type AjudaId = keyof typeof AJUDA_TEXTOS;
export const AJUDA: Record<AjudaId, AjudaItem> = AJUDA_TEXTOS;
