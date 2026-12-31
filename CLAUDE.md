# Genix Agenda — manual do projeto

> Leia este arquivo inteiro antes de qualquer tarefa. Ele registra as decisões de produto,
> as regras de segurança e os padrões do código. Em caso de dúvida, **pergunte antes de mudar**.

## 1. O que é

SaaS brasileiro (pt-BR) de **vitrine digital + agenda online + gestão** para quem atende com hora marcada:
beleza, estética e outros profissionais. Produto da Genix Sistemas Integrativos (Web Genix Digital).

- Produção: https://genixagenda.com.br (Vercel) · Repositório: github.com/webgenixdigital-cpu/genix-agenda
- Posicionamento: "Sua agenda cheia, sem viver no WhatsApp."
- Dono do produto: Leonardo. Prefere instruções passo a passo, uma etapa por vez, com aprovação antes de seguir.

## 2. Stack (não mudar sem justificativa e aprovação)

| Item | Versão / detalhe |
|---|---|
| Next.js | **14.2.x**, App Router, `src/` (migração para versão mais nova é etapa futura planejada) |
| React / TS | React 18, TypeScript strict |
| UI | Tailwind **3**, shadcn **2.3.0** (componentes em `src/components/ui`), lucide-react **1.x** |
| Banco/Auth | Supabase (Postgres + RLS + Auth), `@supabase/ssr` |
| Outros | recharts, sonner, date-fns, qrcode.react |
| Pagamentos | Asaas (assinaturas: Pix e cartão; boleto desativado por decisão) |
| E-mail | Resend via SMTP do Supabase, remetente `agenda@genixagenda.com.br` |
| Hospedagem | Vercel, domínio `genixagenda.com.br` (o `www` redireciona para o domínio sem www) |

Comandos: `npm run dev` · `npx tsc --noEmit` · `npm run lint` · `npm run build`.
**Antes de todo commit:** `tsc` e `lint` sem erros.

**Auditoria de responsividade** (Playwright, só leitura):
- `npm run test:responsivo` faz o `next build` e sobe o `next start` na porta 3100. Antes, pare o `npm run dev`, porque o build reescreve a `.next`.
- `BASE_URL=http://localhost:3000 npm run test:responsivo:rapido` mede um servidor que já está rodando, sem build.
- O que ele faz:
  - abre as rotas públicas sem login e o painel pela `/demo` (viewer);
  - mede cada rota em 360, 390, 768, 1024 e 1440 px: rolagem lateral, elementos fora da tela, texto cortado e alvos menores que 44 px;
  - abre os diálogos principais em 360 e 768 px, e o assistente da vitrine até “Seus dados”, medindo também o Turnstile. Nunca salva nada.
- Um teste por rota × largura e por diálogo × tamanho, com reporter `line` (progresso ao vivo). Cada espera dura no máximo 12 s: se o gatilho ou o diálogo não aparece, o item vira “não auditado (sem dados)” e o script segue.
- Saída em `responsivo-report/` (ignorada pelo Git): `relatorio-<rótulo>.md`, o `.json` e `prints/<rótulo>/`. Só há print quando a tela tem problema de layout.
- Envs opcionais:
  - `RESPONSIVO_ROTULO` (ex.: `antes`/`depois`);
  - `RESPONSIVO_ROTAS=agenda,ficha,/espacos` roda só o que contém um desses trechos no nome ou na URL;
  - `RESPONSIVO_LARGURAS=360,768` roda só essas larguras.

    Entre uma correção e outra, rode só o que ainda tem problema, na largura afetada, com `test:responsivo:rapido` depois de um `next build`. A rodada completa fica para o final, porque é ela que gera a tabela “depois” do PR;
  - `RESPONSIVO_AVALIAR_URL`, um link `/v/<slug>/avaliar/<id>` para medir a tela de avaliação.
- `/genix` e “Meus ganhos” aparecem como “não auditado” porque a demo não tem esses papéis.
- Meta: **zero rolagem lateral** em todas as rotas e larguras.

## 3. Variáveis de ambiente

| Variável | Onde | Observação |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | navegador + servidor | públicas |
| `SUPABASE_SERVICE_ROLE_KEY` | **só servidor** | usada em `src/lib/supabase/admin.ts` (webhook, convites) |
| `DEMO_EMAIL` / `DEMO_PASSWORD` | só servidor | login da demonstração pública (`/demo`) |
| `ASAAS_API_URL` / `ASAAS_API_KEY` / `ASAAS_WEBHOOK_TOKEN` | só servidor | local = **sandbox**; Vercel = produção |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | navegador | Cloudflare Turnstile (site key pública); local usa as chaves de teste da Cloudflare |
| `TURNSTILE_SECRET_KEY` | **só servidor** | valida o token na server action da vitrine; local usa a secret de teste da Cloudflare |
| `CRON_SECRET` | **só servidor** | protege `/api/whatsapp/tick`; o mesmo valor fica no Vault do Supabase (`supabase/manual/whatsapp-cron.sql`) |
| `WHATSAPP_PROVIDER` | só servidor | `evolution` ou `zapi` (padrão `zapi`): provider das conexões **novas**; cada linha de `whatsapp_instances` guarda o seu |
| `EVOLUTION_API_URL` / `EVOLUTION_API_KEY` | **só servidor** | Evolution API v2 self-hosted (`https://wa.genixagenda.com.br`); a chave global só cria/apaga instâncias, o resto usa o token da instância (coluna `token`, sem grant para `authenticated`) |
| `WHATSAPP_SEND_ENABLED` | só servidor | `1` liga os envios automáticos; sem ela nada sai (local fica desligado: o banco é o mesmo da produção) |
| `WHATSAPP_QUEUE_V2` | só servidor | `1` = fila nova da 42 (confirmação, antes do horário, véspera, aniversário); sem ela ou `0` = caminho antigo, só véspera. É a chave de volta: desligar na Vercel + redeploy, sem SQL. Lógica em `lib/whatsapp/queue.ts` |
| `PLANS_PREVIEW` | só servidor, **só local** | `1` no `.env.local` + `npm run dev`: tabela de preços, Assinatura e actions tratam os planos novos (`gratis`, `basico_*`, `profissional_*`, `equipe_*`) como ativos mesmo com `active = false`, para testar no sandbox do Asaas antes da parte B (28b, 52b). Nunca liga com `NODE_ENV=production` (`next build`/`start`, Vercel); **não cadastrar na Vercel**. Lógica em `lib/plans-server.ts` |
| `NIX_ENABLED` | só servidor | `1` liga a Nix (assistente, 60/82); sem ela o botão some e `/api/nix` responde 503. Na transição, sem `NIX_ENABLED` vale o antigo `AGENTE_ENABLED=1`. Local pode ligar só com a sua conta de teste (o banco é o da produção) |
| `ANTHROPIC_API_KEY` | **só servidor** | chave da API da Anthropic (Console; chave de produção na Vercel e de testes no local). Sem ela a Nix fica desligada |
| `NIX_MODEL` | só servidor | opcional; padrão `claude-haiku-5-5` (`lib/nix/claude.ts`). Trocar aqui + redeploy; modelo novo precisa de preço em `lib/nix/pricing.ts` |
| `NIX_USD_BRL` | só servidor | opcional; câmbio para o custo da Nix em R$ (padrão 5,60) |
| `NIX_TOOLS_ENABLED` | só servidor | `1` liga a Fase 2 da Nix (consultas aos dados do espaço, só leitura); sem ela a Nix só tira dúvidas. É a chave de volta: desligar na Vercel + redeploy |
| `NIX_ACTIONS_ENABLED` / `NIX_ACTIONS_BUSINESSES` | só servidor | Fase 3 da Nix (ações com confirmação, 94/95): `1` liga para a matriz no nível Assistente (Equipe). A lista (opcional, separada por vírgula) restringe a **slugs** piloto (ex.: `webgenix`); vazia ou ausente = todos os espaços Assistente. Precisa da `NIX_TOOLS_ENABLED`. Chave de volta: tirar e redeploy |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | **só servidor** | sem uso no chat desde a 82; só a transcrição do comando de voz da Nix (4b; modelo padrão `gemini-3.6-flash`, `lib/nix/voice.ts`) |
| `NIX_VOICE_ENABLED` | só servidor | `1` liga o comando de voz e o “Ouvir resposta” da Nix (4b, nível Assistente); precisa da `GEMINI_API_KEY`. Chave de volta: tirar e redeploy |
| `NIX_VOICE_USD_IN` / `NIX_VOICE_USD_OUT` | só servidor | opcionais; preço de referência da transcrição (US$ por 1 milhão de tokens; padrão 1 e 3) para o teto do mês |
| `NIX_ATENDENTE_ENABLED` | só servidor | `1` mostra o card “Nix atendente” na Assinatura e libera contratar/recarga (103, etapa 2). Ligar só quando a Nix estiver na vitrine (etapa 3). Desligar esconde a venda; quem já contratou continua sendo cobrado pelo Asaas |

- Nunca prefixar segredos com `NEXT_PUBLIC_`. Nunca importar `lib/supabase/admin.ts` em componente `"use client"`.
- No `.env.local`, a chave do Asaas começa com `$`: escrever `ASAAS_API_KEY=\$aact_...` (na Vercel, sem a barra).
- Local e produção usam **o mesmo banco Supabase**: testar assinatura no localhost só com contas próprias.

## 4. Decisões de produto (respeitar sempre)

- **Freemium — 4 planos** (migrations 28a/28b, 52a/52b, 79, 81, 96, 97 e **106**): toda conta nova tem **7 dias grátis
  direto no plano Equipe**, com tudo liberado e a **Nix Assistente desde o cadastro** (10 pedidos/dia, 98) — decisão de
  24/12/2026, para a campanha de lançamento apostar na Nix. O cadastro (`create_business_for_user`, 106) grava
  `status = 'trialing'`, `trial_plan = 'equipe'` e `trial_ends_at` = `free_ends_at` = cadastro + 7. Depois, só consulta
  (não volta ao Básico). A Nix atendente (adicional pago) fica fora do período grátis.
  **Regra anterior (96/97, 21 dias em 3 etapas: 7 Básico + 7 Profissional + 7 Equipe):** só para contas criadas antes da
  106, que mantêm as datas. Seguem no banco e no código para elas: `pro_scheduled_at`, `trial_scheduled_at`, o job
  `teste-equipe-agendado` (`start_scheduled_trials`), **antecipar** (`start_trial`, `nextTrialStage`,
  `TRIAL_CTA.anticipate*`/`scheduled*`) e `PRO_DAYS`. Em 24/12 não havia nenhuma conta nessas etapas.
  Contas da 96 ainda no Básico foram convertidas na 97; contas anteriores à 96 mantêm as datas (45 dias) e quem não
  testou ainda tem o botão (`start_trial`, 7 dias de Equipe, `least` com o fim do Grátis; recusado faltando < 3 dias).
  **Assinou antes do fim:** a 1ª cobrança vence no dia da assinatura e, paga, o webhook chama `end_free_period`
  (Grátis, testes e etapas agendadas acabam na hora). A oferta do fim do teste segue a equipe ativa
  (1 profissional → Profissional; 2+ → Equipe). Nada é apagado.
  Constantes em `planos.ts`: `TRIAL_DAYS` = `FREE_DAYS` = 7; `NIX_TRIAL_DAILY_USES` = 10. Nos cartões de preço, o selo
  do período grátis fica no Equipe (`TRIAL_CARD`). A coluna Grátis da tabela só aparece para contas antigas nesse prazo.
  - **Vencimento e bloqueio (107, 26/12/2026; substitui os 5 dias de tolerância da 38):** de 3 dias antes até o dia do
    vencimento, a Nix avisa a matriz (1 vez por dia) com data, valor e fatura; no dia seguinte, sem pagamento, o espaço fica
    **bloqueado**: janela que não fecha em todo o painel, menos na Assinatura (`RenewalDialog`, textos em
    `content/renovacao.ts`). No banco, `payment_overdue(bid)` (pela data `current_period_end`, não pelo aviso
    `PAYMENT_OVERDUE`; cortesia nunca bloqueia) entra em `billing_tier`, `access_tier`, `free_period_over` e
    `public_link_allowed` (link 7 dias em consulta). No código: `plan.paymentOverdue`. **“Pago até” = vencimento da
    cobrança em aberto mais antiga** (`paidThrough`, `lib/renewal.ts`), nunca o `nextDueDate` (o Asaas gera 40 dias antes).
    `syncPaidPeriod` confere no Asaas ao abrir a janela, em “Já paguei” e no “Sincronizar agora” do /genix.
    **Mensal → anual** pela janela: avulsa do ano (`createAnnualCharge`, campos `upgrade_*`); só vira anual quando paga
    (`convertToAnnual`, no webhook); pagar a mensalidade antes cancela a anuidade. A oferta só aparece quando o anual
    sai mais barato que as próximas 12 mensalidades daquele espaço (`costOf12Months`).
  - **Cobrança × acesso (81):** `billing_tier` = situação de cobrança (corpo antigo do `access_tier`: pago/teste/cortesia
    × grátis); `access_tier` = acesso (Grátis com `free_ends_at > now()` = `completo`). `plan_kind` segue `gratis`
    (selo, nome, teto, Nix) e `plan_allows` trata o Grátis no prazo como Básico (`free_period_active`). Faixas e textos
    do Grátis: `plan.billing`; travas: `allows(plan, …)` (usa `plan.accessKind`). Link público: Básico em diante e
    Grátis até 7 dias depois do fim (`public_link_allowed`, modo consulta); depois, página neutra. E-mails D-7/D-3/D-0:
    etapa A2 (separada).
  Ordem: Grátis < Básico < Profissional < Equipe (`plan_rank`/`plan_allows` no banco; `planAllows`/`allows` no código).
  - **Vitrine só a partir do Profissional (59):** o teste do Equipe libera tudo, **inclusive a vitrine de agendamento
    online**. No Grátis e no Básico o link `/v/[slug]` é um **cartão de visita** (serviços e preços sem combos/pacotes,
    endereço, horários, avaliações já recebidas, botão “Agendar pelo WhatsApp”; `public_plan_info.card_only`), fora do
    diretório (`/espacos`, `/explorar`) e dentro do sitemap. Regra única no banco: `vitrine_online_allowed(bid)`
    (= `plan_allows(bid, 'profissional')`; cortesia e teste liberam). O limite de 6/dia do Grátis deixou de existir.
  - **Grátis** (`subscriptions.free_ends_at`, 81/96): contas novas = cadastro + 7 dias, junto com o teste do Equipe (106);
    contas anteriores mantêm a data gravada. **Mesmas funções do Básico** (caixa, fila de véspera, custo/margem, link em
    cartão de visita), **1 profissional**, com o selo "Feito com Genix Agenda". Painel: mensagem fixa “O plano Básico mantém
    exatamente as mesmas funções…” + “Ativar o Básico” (`/admin/assinatura?plano=basico`) e card de upgrade
    (`upgradeFromBasic`). **Fim do prazo** (`free_period_over`): painel **SÓ CONSULTA** — vê agenda, clientes e histórico e pode
    **cancelar**; não cria, edita, remarca, confirma nem conclui agendamentos, nem cria/edita clientes (gatilho
    `guard_free_read_only`, erro `PLANO_CONSULTA`; na tela `usePlanFlags().readOnly`). Nada é apagado.
  - **Preços 2027 (78a/78b, valem para quem assina agora):** a tabela abaixo (Básico 28,70 / Profissional 62,70 / Equipe
    121,70) é a **oferta 2026**, só para contas criadas antes de 04/12/2026 e vendida até 31/12/2026. Conta nova vê as linhas
    `*_2027l_*` (lançamento, travado enquanto mantiver a assinatura, vendido até 31/01/2027): **Básico 48,70** (cheio 59,90),
    **Profissional 92,70** (cheio 119,80) com **2 profissionais incluídos** + recepção, **Equipe 198,90** (cheio 299,50) com
    **5 incluídos**; extra 48,70/mês (543,49/ano) no Profissional e no Equipe; anual = 12 × mensal − 7%. De 01/02/2027:
    linhas `*_2027_*` (preço cheio). Valores sempre do banco (`plan_offer`); a landing nunca fixa número.
  - **Básico** (R$ 28,70/mês | R$ 287,00/ano): Grátis sem prazo e sem selo + **fila manual de véspera** e financeiro
    (caixa, pagar depois, faturamento, contador). 1 profissional. Link = cartão de visita. **Sem** encaixe, bloqueios
    e recorrência (67): no Básico, como no Grátis, o manual só usa os horários da lista.
  - **Profissional** (R$ 62,70/mês | R$ 627,00/ano): Básico + **vitrine com agendamento online 24h, confirmação
    automática, diretório, pedido de avaliação** (`submit_review`), **encaixe e encaixe sobreposto** (inclusive no
    Remarcar), **bloqueios** (almoço, folga fixa, férias, feriados), **recorrência** (67), retornos, pacotes, combos,
    metas e WhatsApp automático. 1 profissional; sem acessos de equipe nem profissional extra.
  - **Transição da 67:** bloqueios, séries e encaixes que já existem continuam valendo (agenda e vitrine respeitam);
    sem o plano não dá para criar, mudar nem apagar bloqueio (a tela de Bloqueios fica só consulta), nem criar
    encaixe/série. Remarcar comum e “cancelar as próximas” da série seguem em todos os planos.
  - **Equipe** (R$ 121,70/mês | R$ 1.217,00/ano): até 3 profissionais + R$ 18,70/mês (R$ 187,00/ano) por extra; acessos
    da equipe (recepção, profissional, "Meus ganhos"), comissões e salão-parceiro (o relatório e o registro na
    conclusão só contam o parceiro no Equipe, 59).
  - **Anual = 10 × mensal** ("2 meses grátis no plano anual"). Assinantes do antigo Completo (`mensal`/`anual`) contam
    como Equipe e mantêm o valor contratado.
  - Valores vêm da tabela `plans` e da função `subscription_quote` (não fixar no código). **Fonte única do que cada
    plano inclui: `src/content/planos.ts`** (`FEATURES` com o plano mínimo de cada recurso, `PLAN_CARDS`,
    `PLAN_PROMISE`, `planFeatureRows`, `planTag`, `planNote`). Leem dele: tabela da Assinatura, cartões da `/` e da
    `/para`, etiquetas da landing e dos blocos de benefícios, cadeados (`LOCKED_FEATURES.minPlan`), menu
    (`lockedHrefsFor`), ajuda, FAQ, banners, cadastro, `/espacos`. Mudou o plano de um recurso? Mude lá **e** no banco.
  - Banco: `access_tier` (`completo`|`gratis`) separa pago × grátis (o que é "a partir do Básico" usa ele);
    `plan_kind` diz qual plano; `plan_allows(bid, 'profissional')` trava pacotes, combos, WhatsApp automático,
    encaixe (gatilho `guard_manual_booking_plan`), encaixe sobreposto, `p_fit` do Remarcar, recorrência
    (`check_series_input`) e as políticas de escrita de `schedule_blocks` (67, erros `PLANO_PROFISSIONAL_ENCAIXE` /
    `PLANO_PROFISSIONAL_RECORRENCIA`); `plan_allows(bid, 'basico')` trava
    a fila de véspera (gatilho `guard_reminder_plan`); erros `PLANO_BASICO` / `PLANO_PROFISSIONAL` /
    `PLANO_EQUIPE` / `LIMITE_PLANO_BASICO`. `plan_max_professionals` e o gatilho de `business_members` (só Equipe tem
    acessos) travam no banco. Acessos de equipe num plano sem equipe ficam **pausados**, nunca apagados.
  - Troca de plano (entre os 3 pagos, mesmo ciclo): upgrade mensal na hora (novo valor na próxima cobrança); upgrade
    anual com cobrança avulsa proporcional; downgrade só no próximo ciclo (`subscriptions.scheduled_plan_id`);
    Básico e Profissional exigem 1 profissional ativo.
  - **Cupom de lançamento (53):** `LANCAMENTO2026`, **automático** (sem digitar), para Profissional e Equipe assinados
    até 31/12/2026 23:59 (SP), inclusive contas que já existem (a partir da próxima cobrança). Por **12 meses** a partir do
    1º vencimento: Pro 48,70/mês ou 487/ano; Equipe 98,70/mês ou 987/ano (1ª anuidade); depois volta sozinho ao cheio.
    Extra do Equipe e Básico sem desconto. **1 por espaço**: trocar Pro ↔ Equipe mantém a data final; ir para o Básico
    perde; cancelar e assinar de novo mantém a data final; 1ª fatura nunca paga = desconto `anulado` (pode usar de novo;
    nunca anula um desconto já reaproveitado, 54). **Anual** (54): só com desconto se o ano inteiro couber até a data
    final (vencimento + 12 meses ≤ `ends_on`); mensal → anual no meio do desconto = anual cheio.
    Selo “Preço de lançamento até 31/12/2026 · por 12 meses” na Assinatura, `/` e `/para`; quem assinou vê
    “Desconto até dd/mm/aaaa; depois R$ X”. O código fica no banco para campanhas futuras (digitadas).
  - **Indique e ganhe (56):** card na Assinatura (só a matriz) com o link `/cadastro?ind=CODIGO`
    (`businesses.referral_code`, fixo), copiar, WhatsApp com mensagem pronta e a lista (nome do espaço, data, situação:
    cadastrou / assinou / pagou / prêmio). Vínculo **só no cadastro** (até 2 h, sem assinatura; cookie `genix_ind` de
    30 dias gravado no middleware). Autoindicação barrada (mesmo dono, e-mail, WhatsApp; CPF/CNPJ conferido no Asaas no
    pagamento). Prêmio: o indicado **paga** a 1ª cobrança de um plano pago → quem indicou ganha um **crédito
    proporcional** (61): o MENOR valor entre a mensalidade paga de fato pelo indicado (com cupom; anual = pago ÷ 12,
    para baixo no centavo) e a mensalidade de quem indicou (preço do vencimento da cobrança; anual = renovação ÷ 12).
    Crédito ≥ mensalidade, ou cobrança que ficaria abaixo de R$ 5 → **1 mês grátis** (adia 1 mês, como na 56); menor →
    reduz a próxima cobrança pendente; cobrança ainda não gerada → guarda e aplica no `PAYMENT_CREATED`. Prêmios gerados
    antes da 61 (`kind = 'mes'`) continuam 1 mês grátis. 1 prêmio por indicado; 1 crédito por cobrança; sem limite;
    acumulam e saem **em sequência**; quem não tem assinatura paga guarda até a 1ª cobrança paga; estorno da 1ª cobrança
    do indicado antes do uso cancela. Com o cupom (#50): a data final do desconto não muda, o preço segue o vencimento.
    Textos: `REFERRAL_TEXT` em `src/content/planos.ts` (Início, Assinatura, landing, Ajuda, Termos).
- **Sem área da saúde nesta fase:** nada de prontuário, anamnese, alergias, medicamentos, gestação, dados clínicos.
  O segmento `psicologia_terapias` existe no banco mas **não é oferecido**. Campos de ficha técnica nunca de saúde.
  Os Termos/Privacidade publicados afirmam isso.
- **Segmentos fixos** (`beleza`, `estetica`, `outros`) e **nichos administrados pela Genix** (tabela `niches`, tela `/genix`).
  Categorias de **serviço** são livres por espaço.
- **Papéis** (`business_members.role`):
  - `owner` (Matriz): tudo.
  - `reception` (Recepção): agenda e clientes de todos; **sem** financeiro, serviços, equipe, configurações, assinatura.
  - `staff` (Profissional): só a própria agenda, bloqueios, clientes que já atendeu e "Meus ganhos". Preço/duração definidos pela matriz.
  - `viewer` (Demonstração): só leitura.
  - **1 login = 1 espaço** (índice único em `business_members.user_id`). Acessos individuais são recurso do Completo.
- **Demo pública** (`/demo`) entra no Lumina como `viewer`; ao salvar, o servidor redireciona com `?demo=bloqueado`.
- **Buscadores (Google, 30):** `sitemap.ts` lista estáticas, nichos ativos (`/para`, `/explorar`) e vitrines publicadas que não são demo nem `businesses.search_hidden`; `robots.ts` bloqueia painel, `/genix`, `/api`, `/auth`, `/demo`, cadastro/senha e `/v/*/avaliar`. `search_hidden` só a Genix muda (`/genix?aba=buscadores`; gatilho no banco); contas novas nascem visíveis. Vitrine oculta/demo e o painel têm `noindex`.
- **Link curto por subdomínio (62):** `https://<slug>.genixagenda.com.br` (domínio curinga na Vercel). O middleware faz
  **rewrite** de `/` → `/v/<slug>` e de `/avaliar/<id>` → `/v/<slug>/avaliar/<id>`, para qualquer método (inclusive o POST
  das server actions); `/_next`, `/api` e arquivos seguem sem rewrite; o resto (e subdomínio reservado) vai em 308 para o
  domínio principal. No subdomínio **não roda `updateSession`**: sem sessão e sem cookie. `/v/<slug>` continua valendo;
  o canonical é o subdomínio. Tudo que divulga o link usa `vitrineUrl`/`vitrineLabel` (`lib/vitrine-url.ts`, com
  `RESERVED_SUBDOMAINS`/`RESERVED_SLUGS`; no banco, `slug_is_reserved` + gatilho `guard_business_slug`, erro
  `SLUG_RESERVADO`). Local: `http://<slug>.localhost:3000`.
- **Avaliações no Google (101, decisão de 17/12):** o pedido pós-atendimento leva ao **Google**, não mais à página
  própria. A matriz cola o link de avaliação do Perfil da Empresa em Configurações → Avaliações no Google
  (`businesses.google_review_url`, grava só `save_google_review_url`; trava `businesses_google_review_url_check` e
  `lib/review-link.ts`: só https e domínios do Google). O botão “Avaliação” do card concluído manda esse link pelo
  WhatsApp (`usePlanFlags().googleReviewUrl`); sem link, só o agradecimento. Do Profissional em diante (59). O Google
  não deixa embutir a tela (iframe): no celular o link abre o Maps na tela das estrelas. Links antigos
  `/v/<slug>/avaliar/<id>` redirecionam para o Google (`get_review_context.google_review_url`) ou mostram só o
  agradecimento. `submit_review` recusa tudo desde a 101b (`AVALIACAO_DESLIGADA`); as avaliações já recebidas
  (`reviews`) continuam na vitrine em todos os planos. Regra do Google: pedir a todos, sem filtro por nota nem brinde.
- **WhatsApp:** links `wa.me` (fila de um toque) + **lembrete automático beta** (Profissional e Equipe; conta nova já **nasce
  liberada** desde a 113, gatilho `trg_business_whatsapp_release` em `businesses`; para enviar ainda é preciso conectar o QR e a matriz
  ligar aceitando o risco; a Genix bloqueia ou libera por espaço em `/genix?aba=whatsapp`; credenciais só no servidor; camada `lib/whatsapp/provider.ts`; relógio pg_cron →
  `/api/whatsapp/tick`). Provider padrão **Evolution API** (33): o dono conecta pelo QR em Configurações (instância
  `genix_<12 hex do uuid>`), mas sem a liberação nada sai; Z-API segue como alternativa. Ritmo por número (6/h; intervalo sorteado 7–13 min + 0–59 s em
  `whatsapp_instances.next_send_at`, 35, com piso de 7 min; relógio a cada minuto),
  08:00–20:00 no `businesses.timezone`, só `confirmed`; 3 textos em rodízio A → B → C (34: `template_c`,
  `next_variant` 0–2; aceite do risco só no primeiro “ligar”); envio "desconectado" desfaz a reserva (fica na fila). API oficial com cota mensal — etapa futura, como outra implementação do provider.
  - **Tipos de mensagem (42, com `WHATSAPP_QUEUE_V2=1`):** confirmação (5 min após ficar `confirmed` ou remarcado;
    fora da janela vai para as 08:00; vale 2 h e nunca passa do horário), antes do horário (1h/1h30/2h; vale até o
    horário), véspera (A/B/C; vale até 2 h antes) e aniversário (`customers.birth_date`, 29/02 → 28/02; horário
    sorteado 08–19h; vale até 20:00; 1 por ano). Cada tipo liga/desliga em Configurações (véspera ligada, novos
    desligados). Fila gravada em `whatsapp_reminder_sends` (`kind`, `queued`/`skipped`, `due_at`, `expires_at`,
    `priority`, `claimed_at`): `whatsapp_queue_refresh` (a cada minuto) → `claim_auto_message` →
    `finish_auto_reminder`. Prioridade confirmação → antes → véspera → aniversário; ritmo da 35 para todos juntos;
    perdeu a validade = `EXPIRADA` (conta no painel e na ficha); 1 mensagem a cada 6 h por agendamento + horário:
    a seguinte **é adiada** para 6 h depois (44) e só vira `DISPENSADA` se não couber na validade; cancelado/remarcado não sai.
    Véspera (44): sai no mínimo 5 min depois do último “ficou confirmado” (a confirmação vai antes); nunca some sem
    registro (`JA_LEMBRADO` se a fila manual já lembrou; `EXPIRADA` se não coube); véspera desligada = sem linha.
    `save_whatsapp_messages` grava só os campos enviados (a tela manda só o que mudou).
  - **1 aviso por cliente por dia (102, 18/12, relato de clientes):** confirmação ou véspera para um cliente (mesmo
    `customer_id` ou mesmo WhatsApp) que já recebeu confirmação/véspera do espaço hoje (fuso do espaço) ou nas últimas 12 h
    não sai: `skipped`/`JA_AVISADO_HOJE` (`whatsapp_client_notified`, conferido no `claim_auto_message`). Véspera pulada
    assim marca `reminder_sent_at` dos agendamentos do cliente naquele dia. O lembrete único da 99 vale em **todos os
    segmentos** (mesmo cliente + mesmo dia = 1 mensagem com a lista). Timeout/rede no envio **não** tem 2ª tentativa
    (a mensagem pode ter saído). Cancelar e marcar outro gera confirmação nova: para mudar horário, Remarcar.
- Recebimento de **sinal via Pix** do cliente final: decisão adiada (avaliar subcontas Asaas).

## 5. Segurança e banco

- **RLS é a fonte da verdade.** Toda regra de permissão deve existir no banco, não só na tela.
- Funções de apoio: `member_role_of`, `my_professional_id`, `sees_whole_agenda`, `can_manage_booking`,
  `is_business_owner`, `access_tier` (`completo`|`gratis`), `plan_kind` (`gratis`|`basico`|`profissional`|`equipe`),
  `plan_rank`, `plan_allows(bid, mínimo)`, `free_period_over`, `plan_max_professionals`, `free_daily_limit`,
  `can_use_full_features`, `is_platform_admin`, `vitrine_online_allowed` (59).
- **Cortesia (38):** `plan_grants` (1 linha por espaço, `kind` `profissional`|`equipe`, `expires_at` null = vitalícia;
  sem política de escrita, só SQL Editor/service role). `active_plan_grant(bid)` vem antes de tudo em `access_tier`
  e `plan_kind`: teste vencido, webhook e cron não rebaixam. No código, `getPlanContext().grant` (conta sem cobrança).
- Operações sensíveis via funções `security definer`: `get_available_slots`, `create_public_booking`,
  `complete_booking` (status + caixa), `create_business_for_user`, `submit_review`, `public_plan_info`.
- Trava de conflito de horário: constraint `no_overlap` em `bookings`. Caixa: 1 lançamento por parte do pagamento (68), nunca acima do cobrado.
- **Novo agendamento (47):** ordem Cliente (WhatsApp primeiro) → Pacote → Serviço → Data/horário → Profissional → Obs/Repetir.
  Horários por `manual_booking_slots(bid, serviço, data, horário?)` (só leitura): mesmas peças da vitrine (expediente,
  passo, `professional_does_service`, `slot_conflicts_block` — almoço e folga fixa são bloqueios recorrentes —, ocupados),
  sem as regras só da vitrine (antecedência, limite do Grátis, `bookable_online`). Com horário = **encaixe** (sem expediente
  nem “passado”, como o manual sempre foi). Staff só vê a própria agenda; a gravação continua em `createManualBooking`.
- **Pacote com serviço desativado (29/12):** desativar um serviço tira ele das vendas novas, mas o pacote já vendido
  continua valendo. No Novo agendamento, “Usar pacote” põe o serviço desativado na lista (“pelo pacote”; preço e tempo vêm de
  `lookupCustomer().packages[].items`); sem o pacote ele sai (nunca cobrado avulso). Não filtrar `services.active` no uso de
  pacote. Ainda exigem serviço ativo no banco: `booking_add_item` e `booking_change_service`.
- **Encaixe sobreposto (50):** atendimento por cima de outro do mesmo profissional (tempo de produto agindo). `bookings.overlay`
  (só muda por `create_overlay_booking` / `reschedule_overlay`, sinal `genix.overlay_edit`; gatilho `guard_booking_overlay`);
  `no_overlap` ganhou `and not overlay`. Dono e recepção em qualquer agenda; profissional na própria; viewer não (papel só em `overlay_slot_issue`, 51); a partir do **Profissional** (67, `PLANO_PROFISSIONAL_ENCAIXE`; era Básico na 52b).
  Precisa de atendimento embaixo (`LIVRE`), 1 por trecho (`JA_TEM_ENCAIXE`); bloqueio, meia-noite e “faz o serviço” valem.
  Para o resto ele é **ocupado**: vitrine, horários do manual, remarcar, recorrência e pacote já contam todo pending/confirmed,
  e o gatilho barra normal que ganhe sobreposição **nova** com um sobreposto (erro 23P01, igual à trava). Remarcar comum
  (ou mover na mão) um sobreposto o torna normal; na grade ele não se arrasta. Prévia `overlay_booking_check`
  (`OverlayPreview`); selo “Encaixe” (Layers2, borda tracejada). Cópia de segurança em `backup.bookings_50`.
- **Sobreposto com confirmação (75):** horário ocupado no manual vira pergunta, não só erro: “Esse horário sobrepõe o
  atendimento de {cliente} ({início}–{fim}). Agendar mesmo assim?” [Cancelar] [Agendar sobreposto]
  (`OverlapConfirmDialog`, ajuda `sobreposto-confirmar`). Mesmas regras do encaixe sobreposto (Profissional+, 1 por trecho,
  staff só na própria agenda); Grátis/Básico continuam com o erro de ocupado; vitrine nunca sobrepõe.
  - **Avulso:** no encaixe, a lista de profissionais mostra também os ocupados. O 23P01 do `createManualBooking` devolve
    `overlap` (`overlapToConfirm`, `lib/overlap.ts`, só servidor). Confirmou → `createManualBooking({overlay: true})`
    → `insert_overlay_booking(p_row jsonb)` (security **invoker**: RLS e gatilhos valem; colunas explícitas, nunca
    `jsonb_populate_record` com `select *`, que anula os defaults; pet pelo mesmo `attachPet`).
    `createOverlayBooking` (a chave “Encaixe sobreposto”) usa o mesmo caminho; `create_overlay_booking` fica sem uso.
  - **Recorrência e datas fixas:** a prévia traz `overlaps` nas datas `OCUPADO` (`overlay_booking_check` ou
    `overlay_visit_check`, este com a duração somada da visita). Uma confirmação para a lista →
    `create_booking_series(..., p_overlay_dates)` / `sell_package_fixed_visits(..., p_overlay_dates)`: data ocupada
    da lista passa por `overlay_slot_issue` e entra com `overlay = true` (senão é pulada como antes).
    Histórico “criado” com `{overlay: true}` via `tag_overlay_created`.
- **Pacote com datas fixas, serviços por data (48):** as regras geram as datas e a tela sugere a distribuição
  (`suggestVisits`, `lib/package-plan.ts`); cada data tem caixinhas por serviço, contador “X de N restantes”, aviso do que
  sobra sem data e troca de dia/horário só daquela data. Banco: `preview_package_sale_visits` / `sell_package_fixed_visits`
  (lista de visitas; confere saldo → `SALDO_EXCEDIDO`, validade, horário pela duração somada; data sem serviço é ignorada;
  data com problema é pulada). Depois da venda, em **qualquer** sessão de pacote: `package_visit_options` +
  `package_visit_set_services` (matriz, recepção e o profissional da própria data). Se o item 0 for desmarcado, outro
  serviço marcado do mesmo pacote vira o principal (histórico `package_services`; a troca pelo Editar é a 57).
  `sell_package_fixed`/`preview_package_sale` (39/45) continuam no banco, sem uso na tela.
- **Preço do pet no agendamento (76):** agendamento com pet tem o preço de cada item refeito pelo banco com
  `get_pet_service_price(serviço, pet)` (71: porte+pelagem > porte), por `apply_pet_prices`, **só quando há preço por
  porte** (`source <> 'base'`; combo: só se algum serviço dele tiver). Sem preço por porte o item fica como está — nunca
  volta ao preço atual do serviço (preserva ajuste manual e preço antigo); tabela vazia = nada muda. Trocar de um pet
  com preço para um sem mantém o preço anterior. Gatilhos:
  AFTER UPDATE OF `pet_id` em `bookings` e AFTER INSERT em `booking_items`; depois `recalc_booking`.
  Vale para todo caminho (manual, sobreposto, recorrência, datas fixas, renovação, adicional, troca de serviço,
  `set_package_pet`/`change_package_pet`). Combo: preço do combo × (soma dos preços do pet ÷ soma dos preços base),
  dividido na proporção. Só pending/confirmed (concluído/cancelado não muda); sem pet nada muda.
- **Tempo e custo por porte e pelagem (88):** `service_pet_prices` vale **campo a campo** (preço pode ser null; linha só
  com tempo) — porte+pelagem > porte > serviço (`get_pet_service_price`, `get_pet_service_duration`,
  `pet_service_total_duration` com combo = soma). `apply_pet_prices` também ajusta a **duração** dos itens (só quando há
  tempo por porte) e o `recalc_booking` refaz o término, **sem nunca derrubar o agendamento**: se o tempo maior bater
  em outro atendimento (23P01), em bloqueio que o horário antigo não pegava, na meia-noite, ou se for encaixe
  sobreposto, fica o tempo anterior e `bookings.pet_duration_wanted` guarda o que não coube (aviso no card, ajuda
  `tempo-pet-nao-coube`); remarcar (data/horário/profissional) tenta de novo (`trg_zz_booking_pet_duration_retry`).
  Mudar a grade **não** mexe nos agendamentos que já existem. `manual_booking_slots(..., p_pet)`: horários do Novo
  agendamento com o tempo do pet. Vitrine e prévias de recorrência/datas fixas usam o tempo do serviço. Custo por porte
  em `service_pet_costs` (**só matriz/demo leem**; a tabela de preços é pública), grava `save_service_pet_costs`
  (matriz, Básico+); `service_direct_cost(serviço, pet)` e `booking_cost_snapshot` usam o pet → margem certa.
- **Tela por porte e pelagem (pet, 88):** no cadastro do serviço (só no nicho pet), `PetPriceGrid`
  (`components/admin/servicos/pet-price-grid.tsx`): uma aba por porte; dentro, “Qualquer pelagem” + 5 pelagens, cada
  uma com tempo, valor e custo (custo só com `costAllowed`); campo vazio = o de cima ou o do serviço.
  Grava em `service_pet_prices` pela `saveService` (`petPrices`, só a diferença; RLS: só a matriz) e o custo por
  `save_service_pet_costs` (`petCosts`). No Novo agendamento, `petPricesFor(pet)` mostra valor e tempo do pet **antes**
  de salvar, e `listManualSlots(..., petId)` usa o tempo do porte. Conta pura em `lib/pet-price.ts`
  (`petServicePrice`, `petServiceDuration`, espelhos do banco). Ajuda `preco-pet`.
- **Porte e pelagem escolhidos (89):** cada linha da grade é uma **opção** do serviço. `get_service_variant(serviço,
  porte, pelagem)` (campo a campo; `get_pet_service_price/duration` usam ela com a ficha do pet). `bookings.pet_size/pet_coat`
  = opção do atendimento (Novo agendamento: “Porte e pelagem”, já marcado com o do pet; grava no `attachPet`);
  `booking_variant(id)` = escolhida > do pacote da sessão (`customer_packages.pet_size/pet_coat`, via
  `customer_package_id` ou itens) > ficha do pet; `apply_pet_prices` e a foto do custo (`service_variant_cost`) usam ela.
  Modelo de pacote: `package_templates.pet_size/pet_coat` (“Para qual porte”, `set_template_variant`); venda copia
  do modelo e a renovação do ciclo anterior (gatilho); a venda mostra só os modelos do porte do pet (+ “ver outros”).
  `manual_booking_slots(..., p_pet, p_size, p_coat)`. Serviço com preço 0 e opções = “a partir de R$ X” (lista de
  Serviços, Novo agendamento, vitrine `from_price`). Conta pura: `variantOptions`/`variantTerms`/`variantRange`.
- **Porte e pelagem obrigatórios (90, nicho pet):** pet novo sempre com porte e tipo de pelagem (ficha, Novo agendamento,
  Vender pacote, vitrine). Regra em `petSizeCoatProblem`/`petIncomplete` (`lib/pets.ts`); no banco, gatilho
  `guard_pet_size_coat` (logado: insert sem os dois ou update que apaga = `PET_PORTE_OBRIGATORIO`; sem login/vitrine não
  barra). Pet antigo incompleto: selo “Cadastro incompleto” na ficha e `PetCompleteBlock` (`completePet`) no Novo
  agendamento e no Vender pacote, que só seguem com o pet completo. Campos `PetSizeCoatFields`
  (`components/pet-size-coat-fields.tsx`, serve painel e vitrine). Ordem: tutor com WhatsApp primeiro; pet Nome → Espécie
  → Raça → Peso/Porte/Pelagem → resto em “Mais detalhes”; Novo agendamento Tutor → Pet → Pacote → Serviço → Data →
  Profissional → Leva e traz → Obs, com **resumo + “Confirmar agendamento”** (avulso e sobreposto) e o Vender pacote com
  **resumo + “Confirmar venda”**. Vitrine pet: pede porte e pelagem, mostra o valor do porte e a confirmação lê o valor
  refeito pelo banco. Lista para completar em sequência: `/admin/clientes/pets-incompletos` (matriz, recepção, demo só vê; atalho “N pets incompletos” em Clientes; `PetsIncompleteList`, salva por `completePet`, porte sugerido pelo peso; “Excluir” só da matriz, `removeIncompletePet`: agendamento em aberto ou pacote ativo recusa, com histórico arquiva, sem vínculo apaga; o tutor fica, salvo a caixinha da confirmação, oferecida só quando ele não tem outro pet, atendimento nem pacote, `canRemoveTutorToo`). Confirmações: `useConfirm()` (`components/use-confirm.tsx`) com o `ConfirmDialog` — **nunca
  `window.confirm()`**.
- **Vários pets na mesma visita e fatura do tutor (91, nicho pet):** 1 agendamento por pet, ligados por
  `bookings.visit_id` (gatilho `guard_booking_visit`: mesmo espaço, cliente e data, senão `VISITA_INVALIDA`). Novo
  agendamento: “Outros pets no mesmo horário” (pet + serviço de cada um); horários por `manual_visit_slots(bid, data,
  [{service, pet, size, coat}], horário?)` com o tempo somado e o mesmo profissional fazendo tudo; a tela cria em
  sequência (`createManualBooking({visitId})`, cada pet no término do anterior; se um falhar, os anteriores ficam e
  aparece aviso). O pet seguinte da visita não conta como encaixe (`guard_manual_booking_plan`). Remarcar/cancelar
  por card ou pela visita inteira (99). **Fatura do tutor:** `customer_open_items(cliente)` (matriz, recepção, demo) lista atendimentos concluídos
  com pagamento pendente, pacotes pendentes e leva e traz não pago (`booking_transport_due`; ligado por
  `cash_entries.transport_booking_id`; regra da 108). `register_customer_payment(cliente, itens, partes, data)` (matriz/recepção,
  plano pago) reparte do mais antigo ao mais novo chamando `register_booking_payment`/`register_package_payment`;
  todos os lançamentos ganham o mesmo `cash_entries.receipt_id` (GUC `genix.receipt_id`). Ficha: bloco “Em aberto”
  (`OpenItemsCard`) + “Receber”. Ajudas `visita-varios-pets` e `fatura-tutor`.
- **Juntar pets do mesmo tutor e fatura única em toda tela (112, pedido de 30/12, nicho pet):** `tutorDays` (`lib/tutor-day.ts`,
  puro) acha, de hoje em diante, o mesmo `customer_id` com 2+ pets ativos no mesmo dia que não são uma visita só. `TutorDayWatcher`
  (nas 3 visões da Agenda, fora das listas; demo não) mostra a faixa do período e abre a janela sozinho na visão Dia ou quando o caso
  acabou de surgir, esperando outra janela fechar; “Agora não” fica no aparelho (`localStorage`, volta se o horário mudar).
  `joinTutorDay` só grava o `visit_id` (horário, valor e pacote não mudam); “escolher um horário para todos” abre depois o
  Remarcar visita (99). Fatura: `TutorReceiveDialog` (`components/admin/clientes/tutor-receive-dialog.tsx`) é o **único** diálogo de
  receber do tutor (ficha, Pagamentos pendentes e Concluir). Concluir: bloco “Mesmo tutor” (`getTutorBill`, matriz e recepção) com
  “Concluir e receber tudo junto” = conclui como pendente e abre a fatura relida. Pagamentos pendentes: 1 cartão por tutor
  (`TutorBillsList`) por `business_open_items(bid)` (112, só leitura; a regra do que está em aberto segue só em
  `customer_open_items`), com o leva e traz; o Início conta por ela também. Sem a 112, vale a lista antiga. O tutor é o
  cadastro: dois cadastros da mesma pessoa não se juntam. Ajuda `juntar-pets-tutor`.
- **Lembrete único e visita na Agenda (99, nicho pet):** grupo do lembrete = agendamentos **confirmados do mesmo
  cliente no mesmo dia** (não só a visita; decisão de 15/12). Automático: `whatsapp_group_lead(id)` (o que começa
  primeiro) é o único que recebe confirmação/antes/véspera; os outros viram `skipped`/`MESMO_TUTOR` e voltam à fila se
  passarem a ser o principal (ex.: o 1º foi cancelado). `whatsapp_queue_refresh`, `claim_auto_message` e
  `finish_auto_reminder` são invólucros das versões anteriores (`*_base`, corpo da 52a/45/42 sem mudança): o claim troca
  `service_name`/`professional_name` pela lista do grupo (“Banho (Rex) e Tosa (Mel)”, `pt_join`; `items` =
  `whatsapp_group_items`), a confirmação do principal espera 5 min depois da última mudança do grupo e a véspera enviada
  marca `reminder_sent_at` dos outros pets. Fila manual: 1 cartão por tutor (`groupByTutor`/`groupMessageData`,
  `lib/reminder-groups.ts`; texto padrão do grupo com o total; `markReminderSent(ids)`). Agenda (Dia): pets da mesma
  visita num quadro (`VisitGroup`/`visitGroups` em `booking-card.tsx`, ações em `visit-actions.tsx`): “Remarcar visita”
  (`visit_reschedule_slots` ignora a própria visita; `reschedule_visit` move todos em sequência, tudo ou nada, sinal
  `genix.visit_move`), “Concluir todos” (`completeVisit`, pagamento “depois” → ficha do tutor), “Cancelar visita” e
  “Pet nesta visita”/“Outro pet do tutor” (`addPetToVisit`: no fim do último, mesmo profissional; agendamento sozinho
  vira visita). Remarcar **só um** pet para outro dia tira ele da visita (`guard_booking_visit` não dá mais
  `VISITA_INVALIDA` no update). Semana/Mês seguem 1 card por pet. Ajudas `visita-varios-pets` e `lembretes`.
- **Leva e traz sempre somado à parte (108, decisão de 29/12; substitui a 86):** nunca “já vem no preço”. **Pacote** com leva e traz
  fixo: `customer_packages.price` = **total** (serviços + leva e traz) e `transport_total` = a parte somada (serviços =
  `price − transport_total`). Só o usado: `package_transport_refresh(p)` soma a taxa das visitas não canceladas com
  `bookings.transport_in_package` + `transport_fee` × visitas sem data (0 no pacote vencido), nunca abaixo do já pago;
  gatilhos `trg_zz_package_transport_refresh` em `bookings`, `booking_items`, `customer_package_items` e
  `customer_package_usages`. Essas visitas têm `booking_transport_due` = 0 (não cobram de novo no Concluir). **Avulso** (inclusive em
  visita de pacote sem leva e traz fixo): na comanda do dia (92). `edit_customer_package(p_price)` = preço dos **serviços**. Venda
  paga na hora: a action lança também o leva e traz (`register_package_payment`). Sem taxa = isento, com confirmação antes. “Em
  aberto” mostra toda visita avulsa não paga, sem data de corte. Cópias em `backup.customer_packages_108`/`cash_entries_108`.
- **Leva e traz no Concluir (92, nicho pet):** a comanda do Concluir soma serviço + leva e traz que falta
  (`booking_transport_due` = taxa − `bookings.transport_discount` − já recebido, `booking_transport_paid`; 0 quando
  `transport_in_package`, 108). Linha e dados por `booking_transport_charge`; desconto próprio (R$ ou %) só por
  `booking_set_transport_discount` (pending/confirmed, `can_manage_booking`, profissional até `staff_discount_max_pct` da
  taxa; gatilho `guard_booking_transport_discount`, sinal `genix.transport_edit`; insert nasce 0). `complete_booking`
  (mesma assinatura): as formas pagam primeiro o serviço e o resto vai para `leva_e_traz` com `transport_booking_id` +
  evento `transport_paid` (`source` conclusao); faltou = “Em aberto” do tutor (`transport_billed` inclui agendamentos
  anteriores à 91). Reabrir: gatilho `trg_booking_transport_reopen` apaga só os lançamentos da conclusão (mexido no caixa =
  `CAIXA_EDITADO`); os recebidos pela fatura ficam. Tela: `TransportDiscountEditor`, ajuda `leva-e-traz-concluir`.
- **Renovação automática de pacote (72, Profissional+, opcional; pensado para pet shop):** opt-in em 2 níveis —
  `businesses.package_auto_renew` (Configurações, `save_package_settings`, desligado) e `auto_renew` no modelo
  (`set_template_auto_renew`, padrão da venda) e no pacote vendido (`set_package_auto_renew`; false = “Parar renovação”,
  o ciclo atual segue; `cancel_customer_package` também desliga). Sem a chave do espaço o campo nem aparece e nada renova.
  Gatilho `trg_booking_package_renewal` (AFTER UPDATE OF status em `bookings`): virar `completed` com todos os itens do
  pacote concluídos → `package_renew` (interna) cria o próximo: modelo e preço **vigentes**, mesmo cliente/pet,
  `cycle_n + 1`, `renewed_from` (índice único = nunca duplica), `payment_status = 'pending'`, sem caixa. Datas fixas:
  cada `booking_series` do ciclo anterior continua (frequência, horário, profissional, nº de visitas; serviços da visita
  k anterior cortados pelo saldo do modelo); data com problema vai para `renewal_note.skipped` e fica “sem data”.
  Visita criada para os próximos 2 dias ganha linha `skipped`/`RENOVACAO` de confirmação (o WhatsApp não confirma).
  Não renovou por plano/modelo inativo → `renewal_failed`. Sair de `completed` (Reabrir) → `package_renew_undo`:
  apaga o pacote novo, as visitas e a série se nada foi concluído/pago nem marcado à mão; senão mantém
  (`reopenBooking` devolve `renewal: desfeita|mantida`). Concluir: `complete_booking(id, método, partes, p_package_payments)`
  recebe o pacote pendente da sessão (matriz/recepção; `booking_package_due` alimenta o bloco “Pacote renovado — R$ X
  a receber”). Renovação **nunca derruba a conclusão**: o gatilho engole o erro (subbloco) e anota
  `renewal_failed = 'ERRO'` + `renewal_note.error`. Ciclo que terminou incompleto (vencido, ou sem sessão marcada) ou
  renovação que falhou: “Renovar agora” na ficha → `package_renew_now` (matriz/recepção; `package_renew_core(p, true)`,
  datas a partir da última da série ou de hoje; erros `CICLO_EM_ANDAMENTO`, `JA_RENOVADO`, `RENOVACAO_PARADA`...).
  Ajuda `renovacao-automatica`.
- **Horário fixo reservado para a renovação (110, pedido de 30/12):** pacote com `auto_renew` e datas fixas segura na agenda as datas
  depois da última sessão: `package_holds` (1 linha por data; `issue` null = reservada, senão o motivo de não caber, aviso na ficha).
  **Não é agendamento** (fora de caixa, saldo, relatórios e WhatsApp). Vale o próximo ciclo inteiro e, se curto, até 90 dias à
  frente. Só o banco escreve: `package_holds_refresh(pacote)`, por gatilhos **adiados para o fim da transação** (`package_holds_touch`
  em `bookings`, `customer_packages`, `booking_series`, `businesses`) e pelo cron `reservas-renovacao` (03:40). Ocupa o horário por
  `slot_conflicts_block` (= `slot_has_block` or `slot_has_hold`); `booking_slot_issue_except` separa `RESERVADO` de `BLOQUEIO` e ignora a
  reserva do próprio pacote (Remarcar). **Datas da renovação = datas reservadas** (`package_series_visits`/`package_series_dates`,
  usadas também pelo `package_renew_core`): dia fixo = o da `booking_series.start_date` (sessão mudada só naquele dia não muda;
  “Esta e as próximas” muda), só datas futuras, quantidade = `occurrences` da série. Liberar uma data: `package_hold_release`
  (matriz/recepção; guarda em `package_hold_releases` para não voltar). Tela: rosa tracejado (`HOLD_STYLE`), `HoldCard`/`HoldDetails`
  (`components/admin/agenda/hold-card.tsx`) em Dia, Semana e Mês. Ajuda `reserva-renovacao`.
- **Ajustar datas da renovação pela ficha (111, pedido de 30/12):** cada data reservada ou que não coube abre o `AdjustDateDialog`
  (`components/admin/clientes/adjust-date-dialog.tsx`; actions em `clientes/hold-actions.ts`; matriz/recepção, Profissional+): horários
  mais próximos (`package_hold_nearest`, ±7 dias), calendário com os livres do dia (`package_hold_slots`, tempo da reserva), agenda do dia
  com “Remarcar” de quem está no caminho. `package_hold_move(pacote, data fixa, hora fixa, profissional, data, hora, p_all, p_fit)`: só a
  data → `package_hold_moves` (chave = data FIXA + cliente + pet; a renovação marca na data trocada e a cadência não muda); `p_all` →
  `booking_series.next_start` + horário (vale da renovação em diante; “Esta e as próximas” limpa). Não coube = nada é gravado. A reserva
  é sempre achada pela data fixa (`package_holds.from_*`): o `id` muda quando ela é refeita. Vagou um horário (agendamento ou reserva) →
  quem esperava tenta de novo na hora (`package_holds_waiting`). Ciclo já concluído que não renovou não segura horário. “Sessão sem
  data” → “Agendar agora” no mesmo diálogo (`createManualBooking` com o pacote). Ajuda `ajustar-data-renovacao`.
- **Editar pacote vendido (73):** botão “Editar” no card da ficha (`EditPackageDialog`, matriz/recepção,
  Profissional+, não cancelado). `edit_customer_package(p, preço|null, [{item_id, sessions}])`: sessões por serviço
  entre o reservado (`package_item_used`) e 100, total ≤ 100 (`SESSOES_ABAIXO_DO_USADO`/`SESSOES_INVALIDAS`);
  preço nunca abaixo do **já pago** = `package_paid_total` (entradas `income` com `customer_package_id` ou o
  `cash_entry_id` da venda; pago na hora com `amount_paid` 0 conta igual) → `PRECO_ABAIXO_DO_PAGO`; pago < preço =
  `pending` com a diferença, senão `paid`/null; `amount_paid` acertado junto; caixa não muda; rateio de
  `value_total` na proporção da venda. Edição que fecha o ciclo com `auto_renew` renova na hora (protegida como a
  72). `change_package_pet` troca o pet do pacote e das sessões pending/confirmed. Renovação pelo
  `set_package_auto_renew`. Histórico `customer_package_events` (“Editado em dd/mm por Fulano”). Ajuda `editar-pacote`.
- **Baixa manual de sessão (74):** `customer_package_usages` (1 linha por sessão usada fora da agenda; `reverted_at` =
  devolvida; RLS só leitura para quem vê o cliente, escrita só pelas funções). `package_usage_add(item, data, obs)`
  (matriz/recepção, Profissional+, não cancelado; data entre a venda e hoje; até o total → `SEM_SALDO`) e
  `package_usage_revert(baixa)` (`BAIXA_INVALIDA`). Saldo = agenda + baixas ativas em `package_item_used`, no
  gatilho dos itens (`validate_booking_item_package`) e nas 2 views de saldo (recriadas guardando grants/opções).
  Ciclo = `package_done_count` (concluídas + baixas) na renovação (72) e na edição (73); baixa que fecha o ciclo
  renova; devolver num ciclo já renovado chama `package_renew_undo` (desfaz se vazio), os dois protegidos. Evento em
  `customer_package_events`. Sessão de atendimento concluído volta só reabrindo na agenda.
  - **Baixa com tudo agendado (100, decisão de 16/12):** sem sessão livre, `package_usage_add` tira o serviço da
    **última data agendada** (pending/confirmed) na mesma operação (`package_usage_free_last_date`): data só com esse
    serviço = **cancelada** (nunca apagada; evento `cancelled` com `reason: baixa_manual`); com outros serviços = sai só
    ele (adicional removido; se era o principal e o resto é do mesmo pacote, `package_visit_set_services`); data em que
    não dá (principal + avulso, combo) = tenta a anterior, nenhuma = `BAIXA_SEM_DATA`. Com sessão livre nada muda na
    agenda. `customer_package_usages.cancelled_booking_id`/`cancel_mode` (`cancelada`|`servico_removido`); a renovação
    conta a data cancelada pela baixa no tamanho da série. Devolver a baixa **não** traz a data de volta (a tela avisa).
- **Pagamento pendente (49):** “Escolher depois” no Concluir (`complete_booking(id, 'pendente')`) e na venda de pacote
  (`sell_package_core(..., 'pendente', ...)`): concluído/vendido e usável, sem caixa, `payment_status = 'pending'`
  (`bookings` e `customer_packages`; null = como sempre; `'paid'` = pago depois). Só muda pelas funções (gatilhos
  `guard_*_payment_status`, sinal `genix.payment_edit`); sair de `completed` limpa. Registrar: `register_booking_payment`
  (quem conclui: `can_manage_booking`) e `register_package_payment` (matriz/recepção), com forma, valor e data → 1 lançamento.
  `reopen_booking` (49) desfaz o lançamento do pago depois conferindo com o evento `payment_registered`. Lista:
  `pending_payments` (Agenda `?pagamentos=1`). Comissão/“Meus ganhos” contam (com aviso); faturamento/contador só o caixa.
  Grátis: sem pendência (não há caixa). Diálogo: `RegisterPaymentDialog` (provider da Agenda, tipo `payment`).
- **Pagamento parcial e dividido (68):** cada parte = 1 lançamento ligado ao atendimento (`booking_id`) ou ao pacote
  (`cash_entries.customer_package_id`); saiu o índice único da 07. `complete_booking(id, null, p_payments)` e
  `register_*_payment(id, p_payments, data)` recebem `[{method, amount}]` (1 a 4, `payment_parts_total`); soma acima do
  saldo = `VALOR_ACIMA_DO_SALDO`; abaixo = fica `pending` com o saldo. `amount_paid` (bookings/customer_packages) e a
  virada pending ↔ paid são do gatilho do caixa (`payment_sync_*`; excluir uma parte volta a pendente); o gatilho
  BEFORE recusa qualquer gravação que passe do cobrado (`booking_charge`). Concluir em dobro = `JA_CONCLUIDO`.
  Cada parte gera evento `payment_registered` com `cash_entry_id` (`source` conclusao|registro); `reopen_booking`
  confere e apaga todas. `pending_payments` devolve saldo (`amount`), `total` e `paid`; `payment_balance` alimenta o
  diálogo. Relatórios que juntam caixa e atendimento somam por atendimento (metas: ticket médio; `billing_monthly`:
  parceiro arredondado no total). Tela: `PaymentSplit` (`components/admin/payment-split.tsx`), selo “Falta R$ X”.
- **Custo do serviço, margem e calculadora (69):** custo **fora** de `services` (lida sem login pela vitrine):
  `service_costs` (`cost_material`, `cost_other`, `cost_override` só combo; null = não informado), leitura só matriz e
  demo, escrita só `save_service_cost` (matriz + `plan_allows(bid,basico)`). `service_direct_cost`: serviço = material +
  outros; combo = valor próprio ou soma dos itens. Foto na conclusão: `booking_item_costs` (1 por item; sem itens, 1 pelo
  `bookings.service_id`; índices únicos parciais), gatilho `booking_cost_on_status` (concluir grava, reabrir apaga; o
  passado fica “sem custo”). `finance_margin_summary`: concluídos pela data do atendimento, receita = `booking_charge`
  (cobrado, não o lançamento), sem custo fora da conta + aviso, pacote (custo conta) e “a receber”; “Outras entradas do período” (70: `other_income`/`other_by_category` = entradas
  do caixa sem `booking_id` pela `entry_date`, fora da margem e do lucro; toque abre a divisão); lucro estimado só com
  `pricing_settings` + Profissional: imposto %, taxa por forma sobre os lançamentos, comissão (Equipe: `commission_pct`
  sobre `bookings.price`, parceiro pelo `partner_pct`) e fixos × dias ÷ 30. Calculadora: `/admin/financeiro/preco`
  (Profissional+), `pricing_settings` (1 por espaço, `save_pricing_settings`), `pricing_suggestions` (média das saídas de
  3 meses, horas pelo expediente − almoço fixo, comissão média no Equipe). Contas puras em `lib/pricing.ts`; recursos
  `custo` (Básico) e `calculadora` (Profissional) em `planos.ts`.
- **Serviços do agendamento (31):** `booking_items` (item `position 0` = serviço principal; só sai pela troca da 57 ou pelo pacote da 48). Em `bookings`,
  `service_name`/`price`/`duration_min`/`end_time` são o **total** (“Corte + Barba”, soma − desconto), mantidos só por
  `recalc_booking`; editar só por `booking_add_item`, `booking_remove_item`, `booking_set_discount` (gatilho
  `guard_booking_totals` barra update direto; as funções ligam `genix.booking_edit`). Caixa = cobrado
  (`price` − itens `paid_by_package`). Limite de desconto do profissional: `businesses.staff_discount_max_pct`.
- **Trocar o serviço principal (57):** `booking_change_service(id, serviço, item_do_pacote?, desvincular?)`, botão “Trocar
  serviço” no Editar (`ChangeMainService`, com prévia do término e do valor). Só pending/confirmed (concluído: “Reabra o
  atendimento”), quem pode editar, todos os planos. Sai o item 0 (ou o combo inteiro dele), entra o novo na posição 0;
  adicionais e desconto ficam, início igual, `recalc_booking` refaz preço/duração. Confere meia-noite, bloqueio no trecho
  novo, ocupado (`no_overlap` + gatilho do encaixe sobreposto) e, se ele mesmo for sobreposto, `overlay_slot_issue`;
  encurtar não confere nada (como remover adicional). Profissional: desconto que passe do limite com o novo valor = recusa.
  Pacote: item 0 pago pelo pacote só troca por serviço com saldo do **mesmo** pacote; serviço de fora exige desvincular
  (`PACOTE_DESVINCULAR`; sai do pacote, passa a ser cobrado). Serviço → combo a partir do Profissional; combo nunca pelo
  pacote. Histórico `service_changed` (de/para, `package: kept|unlinked`); não gera `confirmed`/`rescheduled` (WhatsApp
  não reenvia a confirmação; véspera e antes do horário leem `bookings.service_name` na hora do envio).
  `booking_edit_info` traz `main_service_id`, `main_package_id` e `package_options[].package_id`.
- **Combos (32, Profissional e Equipe):** linha em `services` com `kind = 'combo'` (preço especial, duração = soma) +
  `combo_items`; grava só por `save_combo` (gatilho `guard_service_combo`). Agendar combo: `bookings.service_id` = combo e
  o gatilho do item 0 abre um item por serviço (`add_service_items`, preço proporcional, `combo_group`).
  `professional_does_service` exige todos os serviços do combo. Serviço desativado/excluído → combo inativo.
- Clientes (`customers`) identificados por país + WhatsApp normalizado (único por `business_id, phone_country, phone`);
  trigger liga cada agendamento ao cliente.
- **Telefone internacional (45):** `customers.phone_country` / `bookings.customer_phone_country` (código do país, só
  dígitos, padrão `'55'`) e `customers.phone_e164` (gerada, usada na busca). `phone` é sempre o número **nacional**:
  Brasil 10–11 dígitos com DDD (regra de sempre); outros 4–14, país + número ≤ 15. `normalize_phone(p, país)` tira o
  55 de 12–13 dígitos (Brasil) ou o próprio código do país (com `+`/`00`, ou ≥ 8 dígitos restantes num total ≥ 11);
  `phone_is_valid(país, telefone)`. Funções com telefone recebem o país com `default '55'`. Fila do WhatsApp devolve
  `phone_country`; o envio é país + número. O telefone/WhatsApp **do espaço** continua só Brasil.
  `customers.birth_date` (41) é opcional; a ficha mostra a data e o selo “Aniversário hoje” (fuso do espaço), nunca a idade.
- **Texto da fila manual (41):** `manual_reminder_texts` (1 linha por espaço, “Amanhã”/“Hoje”, null = padrão); todos os
  papéis leem, grava só `save_manual_reminder_texts` (matriz e recepção). Variáveis do automático + `{total}`
  (`MANUAL_TEMPLATE_VARS`); montagem em `manualReminderText` (`lib/messages.ts`).
  `booking_events` registra o histórico automaticamente (criado, confirmado, remarcado...).
- Webhook Asaas: `/api/asaas/webhook`, valida header `asaas-access-token`, idempotente (`asaas_webhook_events`).
- **Cobrança do profissional extra (29):** valor sempre por `billing_quote` (servidor) / `subscription_quote` (painel).
  Toda mudança na equipe ativa passa por `syncSubscriptionBilling` (`lib/billing.ts`); o gatilho em `professionals`
  marca a assinatura `billing_sync_status = 'pendente'`. Mensal: muda o valor; anual: avulsa proporcional
  (`externalReference: extra:`) + renovação. Falha do Asaas nunca bloqueia: fica pendente (/genix → Assinaturas).
  Avulsa vencida: bloqueia ativações; após 15 dias os extras não pagos saem do agendamento online.
- **Cupom de lançamento (53):** `coupons` + `coupon_prices` (preço por plano), `subscription_discounts` (1 por espaço,
  `ativo`|`encerrado`|`anulado`, `starts_on` = 1º vencimento com desconto, `ends_on` = 1º SEM desconto) e
  `subscription_discount_log` (auditoria: aplicado, reaproveitado, troca_plano, valor, virada, anulado); `encerrado` só
  registra a virada, o preço segue a data (54). Escrita só pelo
  servidor: `subscription_discount_claim` / `subscription_discount_void` (service role). O preço depende do
  **VENCIMENTO**: `billing_quote(bid, plano, profissionais, p_ref)` (sem `p_ref` = próxima cobrança). O Asaas gera cada
  cobrança **40 dias antes**, então **nunca usar `updatePendingPayments`**: `applySubscriptionValues` (`lib/billing.ts`)
  põe na assinatura o valor do `nextDueDate` e ajusta cada cobrança PENDING pelo próprio `dueDate`. O `discount` do Asaas
  é desconto por pagamento antecipado (não serve). A virada para o cheio acontece no webhook (`PAYMENT_CREATED` compara
  com o vencimento da cobrança; `PAYMENT_CONFIRMED` confere o próximo vencimento) ou no “Sincronizar agora” do /genix;
  sem cron. Público: `launch_offer()` (anon) → `getLaunchOffer()`; `useOfferOpen` esconde a oferta quando o prazo passa.
- **Indicação (56):** `referrals` (1 por indicado; `cadastrou`|`assinou`|`pagou`|`premio`|`bloqueado`) e `referral_rewards`
  (1 por indicação; `guardado`|`aplicado`|`cancelado`|`bloqueado`, com cobrança afetada e `due_before`/`due_after`).
  Vínculo: `referral_attach(código)` (o próprio usuário, via `attachReferral` do cadastro). O resto só pelo servidor:
  `referral_mark_subscribed`, `referral_on_first_payment`, `referral_cancel_by_payment`, `referral_rewards_claim`/
  `unclaim`; leitura `my_referrals()` (matriz) e `genix_referrals_overview()` (/genix → Indicações). Mês grátis =
  **adiar** (o Asaas não aceita cobrança zerada): `applyReferralRewards` (`lib/referral.ts`) move cada cobrança PENDING e
  o `nextDueDate` N meses, ajusta `current_period_end` e chama `applySubscriptionValues` (preço pelo novo vencimento).
  Falha no meio do adiamento não devolve o prêmio (evita adiar duas vezes): fica anotado para conferir no /genix.
  Webhook: pago → `onReferredPaid` + `applyReferralRewards`; `PAYMENT_REFUNDED`/`DELETED`/`CHARGEBACK` → cancela.
- **Crédito proporcional (61):** `referral_rewards.kind` (`mes` = regra da 56 | `credito`), `referred_monthly`,
  `applied_as` (`reducao`|`adiamento`), `credit_amount`, `payment_value_before/after`. `referral_on_first_payment` com
  5 parâmetros (`p_value` = valor pago; a de 4 parâmetros fica até o deploy e pode sair numa migration futura);
  `referral_rewards_claim` só pega `mes`; créditos saem um por vez (`referral_credit_claim`, `skip locked`), a redução é
  gravada ANTES do Asaas (`referral_credit_reserve_payment`, índice único = **1 crédito por cobrança**) e desfeita se o
  Asaas recusar (`referral_credit_release`). Conta pura em `lib/referral-credit.ts` (`decideCredit`,
  `expectedPaymentValue`). **Valor esperado de uma cobrança = preço do vencimento − créditos ligados a ela**
  (`referral_credit_for_payments` → `referralCreditsFor`): usado em `applySubscriptionValues` e na rede de segurança do
  `PAYMENT_CREATED`, que depois chama `applyReferralRewards` (crédito guardado entra na cobrança nova). Valor sempre
  absoluto: sincronizar, trocar de plano ou adiar não apagam nem duplicam o crédito; nunca abaixo de R$ 5.
- **Nix, assistente (60; Claude desde a 82):** botão flutuante no painel (`components/admin/nix/nix-chat.tsx`) → `/api/nix`
  (Claude, `@anthropic-ai/sdk` com versão exata; modelo `NIX_MODEL`, padrão Haiku 5.5, effort `low`, streaming NDJSON).
  Só **matriz e recepção**; desde a 95, **Profissional** (Consultora) e **Equipe** (Assistente), regras nos “Níveis”
  abaixo; Grátis e Básico veem a Nix **descansando** (pose `pausada`, sem balão; ao toque ela avisa que precisa mudar de plano); staff e demo não veem.
  Regra em `nixAccess` (`lib/nix/access.ts`) e no banco (`agent_access`). **Teto de custo real por espaço e mês** (fuso do
  espaço): `plans.ai_monthly_cost_brl` (95: Profissional R$ 4,00, Equipe R$ 12,00); ao chegar a 100% pausa até o dia 1º; a partir de 80% a matriz vê
  aviso em %/barra (sem R$). Rota **sem service role**: `nix_usage_check` (security definer; papel, plano, 10/min por
  usuário em `nix_rate`, teto, usos do dia; **reserva** 1 uso) antes do Claude e `nix_usage_add` (custo e tokens na linha
  do dia de `ai_usage`; `p_ok = false` devolve o uso só se houver reserva aberta) depois. Custo pelo `usage` em
  `lib/nix/pricing.ts` × `NIX_USD_BRL`. Prompt (`lib/nix/prompt.ts`): parte fixa cacheada (regras + mapa das telas +
  planos públicos + Ajuda) e, depois do ponto de cache, espaço, data/hora, papel e preços do espaço (`plan_offer`).
  Textos em `src/content/nix.ts`. /genix → Nix (`genix_nix_overview`: acima de 80%, 100% com a data, antes do dia 10 =
  possível uso anormal; 93 = slug citext). Fase 1 tira dúvidas.
  - **Fase 2, consultas (só leitura, `NIX_TOOLS_ENABLED=1`, sem migration):** ferramentas em `lib/nix/tools.ts`
    (`toolsFor(papel)`: a recepção não recebe `resumo_caixa`/`faturamento_mensal`) e executor em `lib/nix/executor.ts`
    (`runTool`: confere o papel de novo, valida entradas — agenda até 14 dias, caixa até 366 —, usa o `createClient()` da
    sessão, sempre com `business_id`; nunca service role). Minimização em `lib/nix/minimize.ts`: nome abreviado
    (`shortName`), final do telefone, sem observações/e-mail/documento/endereço/nascimento; listas até 40 itens.
    A rota faz até 4 rodadas de consulta (4 por rodada; a última com `tool_choice: none`), soma o custo de todas e
    manda `{t:"tool",label}` (“Consultando…”). Resultado das ferramentas = DADO (regra no prompt). Resumo do dia ao abrir:
    `/api/nix/resumo` (`daySummary`, sem Claude, não gasta uso). Caminhos `/admin/...` na resposta viram link.
    Plano: `plano-nix-fase2-consultas.md` nos arquivos do projeto.
  - **Fase 3a, ações com confirmação (94; `NIX_ACTIONS_ENABLED=1` + slug em `NIX_ACTIONS_BUSINESSES`; só a matriz):**
    o modelo só PROPÕE (`propor_agendamento`, `propor_remarcacao`, `propor_confirmacao`, `propor_cadastro_cliente` em
    `lib/nix/tools.ts`); `lib/nix/actions.ts` valida com a sessão (mesmos horários do Novo agendamento/Remarcar, sem
    encaixe; pet completo no banho e tosa) e grava a pendente por `nix_action_propose` (matriz, `agent_access`, até 3
    pendentes, 5 min, hash do nonce). A rota manda `{t:"acao",card}`; o nonce só vai para a tela. Só `/api/nix/acao`
    executa: `nix_action_claim` (mesma pessoa, nonce, validade, uso único) → a MESMA server action da tela
    (`createManualBooking`, `rescheduleBooking`, `updateBookingStatus`, `createCustomer`) → `nix_action_finish`. Sem
    ferramenta de confirmar (o modelo não se autoconfirma); 1 cartão por pergunta; confirmar não gasta uso.
    `nix_audit_log` só inclusão (proposta/executada/recusada/expirada/erro, sem texto da conversa; a matriz lê).
    Plano: `plano-nix-fase3-acoes.md` nos arquivos do projeto.
  - **Fase 3b, risco alto (sem migration; mesma base e mesmo piloto):** `propor_cancelamento` (1 agendamento
    pending/confirmed de hoje em diante → `updateBookingStatus`; o resultado traz link wa.me com o aviso pronto, a
    matriz envia se quiser), `propor_conclusao` (hoje ou antes; 1 forma ou “depois” → `completeBooking`; valor =
    `payment_balance` + leva e traz que falta, guardado no payload: se mudou até o toque, nada é feito),
    `propor_pagamento` (item da `pending_payments`, 1 forma, até o saldo, data ≤ hoje → `registerBookingPayment` /
    `registerPackagePayment`) e `propor_bloqueio` (sem repetição, até 60 dias seguidos, avisa quantos atendimentos já
    marcados continuam → `createBlock`). Risco 3 = cartão de alerta e botão que diz o que faz (`card.botao`). Fora:
    pagamento dividido, desconto, fatura do tutor, série/visita inteira, reabrir, bloqueio recorrente e apagar bloqueio.
    Plano: `plano-nix-fase3b-acoes.md` nos arquivos do projeto.
  - **Níveis (95, 14/12/2026):** `nix_level(bid)` = regra única: **Consultora** (dúvidas + consultas, nada executa) no
    **Profissional** (inclusive cortesia Profissional) e **Assistente** (+ ações e, na 4b, voz) no **Equipe**; teste do
    Equipe (os 7 dias grátis desde o cadastro, 106) = Assistente nos `plans.ai_trial_full_days` (7 desde a 98 = o teste inteiro, com `ai_trial_full_daily_uses` = 10/dia) primeiros dias (desde `trial_started_at`; teste antigo = fim − 15
    dias) e Consultora depois, com `ai_trial_daily_uses` (3). Grátis e Básico: cadeado. `agent_access` continua
    'pago'|'teste'|null a partir do nível. Limite **por dia** em todos os níveis (`plans.ai_daily_uses`: Profissional 15,
    Equipe 40; `nix_daily_limit`) + teto do mês como rede (`ai_monthly_cost_brl`: 4,00 / 12,00; `nix_monthly_cap` pelo
    nível). `nix_usage_check` devolve `nivel`; `nix_action_propose/claim` exigem `assistente` (erro `PLANO_EQUIPE`).
    No código: `nixAccess` devolve `level` (espelho; `NIX_TRIAL_FULL_DAYS` em `planos.ts`), `nixLevelOf`, e
    `nixActionsEnabled(business, papel, acesso)` = matriz + Assistente + `NIX_ACTIONS_ENABLED=1`
    (`NIX_ACTIONS_BUSINESSES` vazia = todos; com slugs = piloto). Recursos `nix` (Profissional) e `nixAssistente`
    (Equipe) em `planos.ts`. Plano: `plano-nix-fase4-niveis-voz.md` nos arquivos do projeto.
  - **Comando de voz (4b, sem migration; `NIX_VOICE_ENABLED=1` + `GEMINI_API_KEY`):** só no nível Assistente
    (`nixVoiceEnabled`; matriz e recepção — a voz é só outro jeito de perguntar, as ações seguem só da matriz). Microfone
    na conversa (1º toque grava, 2º ou 60 s envia; `components/admin/nix/nix-voice.ts` converte para WAV 16 kHz mono).
    A MESMA rota `/api/nix` recebe multipart (`audio` + `history`): `nix_usage_check` reserva 1 uso, confere
    `nivel = 'assistente'` no banco, transcreve com o Gemini (`lib/nix/voice.ts`, até 2,2 MB, áudio só em memória e
    descartado; falhou = devolve o uso) e segue como pergunta escrita; 1º evento `{t:"voz",texto}`. Custo da transcrição
    entra no teto do mês. “Ouvir resposta” = `speechSynthesis` do aparelho (sem custo, nada sai). Privacidade e Ajuda citam o Gemini.
  - **Destaque (4c, sem migration):** textos em `NIX_PROMO` (`content/nix.ts`, planos por `planTag`). Landing: seção
    `#nix` (`components/landing/nix-section.tsx`, fundo escuro, Consultora × Assistente, exemplo de voz) + link no menu;
    cartões de preço citam a Nix (`PLAN_CARDS`). Cadastro: bloco da Nix no teste (lateral e celular). Início: `NixHomeCard` **pequeno** (pedido de 19/12,
    matriz e recepção): só o nível pelo plano (“Nix Consultora” / “Nix Assistente”) + “Falar com a Nix”; Grátis/Básico
    **descansando** (“Acordar a Nix” mostra o aviso + “Ver planos” só para a matriz). Perguntas rápidas, atalhos e voz
    ficam dentro da conversa. Abrir de outro lugar: evento `NIX_OPEN_EVENT` com `NixOpenDetail` (`pergunta` | `rascunho` | `gravar`). Poses na conversa
    (`NixPose`): ouvindo (gravando/transcrevendo), pensando (“Consultando…”), concluído (ação feita), pausada (limite e
    descansando), alerta (erro). Personagem flutuante maior (72 px).
    **Landing com a Nix (14/12, 2ª versão):** a página vende o sistema completo e a Nix é a colaboradora interna.
    Hero: “Sua agenda cheia, sem viver no WhatsApp.”, com a ilustração da
    equipe (22/12, aprovada pelo Leonardo): a Nix com a agenda aberta à frente, Camila, Roger, Bianca e Julia em volta
    (`HeroArt` em `hero.tsx`; `public/brand/hero-equipe.webp` e `hero-equipe-celular.webp`, fundo transparente). O texto e o
    cadastro são HTML, nunca dentro da imagem. A `LANDING_HERO_IMAGE` segue sem uso. Recursos: card da Nix do mesmo tamanho dos outros.
    “Conheça a Nix” (`#nix`, `nix-section.tsx`): 4 passos (ouvindo → pensando → confirmando → concluída), a Nix de cada
    plano (descansando no Básico, Consultora no Profissional, Assistente no Equipe), “Nada muda sem
    você” e o teste. 4 perguntas no FAQ e a Nix no fechamento. Textos em `content/landing.ts` (`LANDING_HERO.art`,
    `LANDING_NIX`). Poses em `public/nix/poses/*.webp` (originais nos arquivos do projeto). Sem comparação com
    concorrentes nem “única no mercado” (decisão do Leonardo).
    **Landing com as telas do painel (22/12, protótipo aprovado pelo Leonardo; substitui o SPIN e os cards de recurso):**
    ordem: hero (sem selo nem linha do teste) → faixa de nichos → `SystemTour` (3 celulares) → `PainsSection` (4 dores que
    levam à tela que resolve + calculadora de faltas) → `AgendaSection` (dia, mês e dia aberto, em destaque) → `ScreenSection` Início e Lembretes → `MoneySection` (Em aberto e
    Financeiro) → `PriceSection` (Preço certo) → `ScreenSection` vitrine → `MoreSection` → Nix (`#nix`, compacta) →
    depoimentos, planos, `#indique`, FAQ e fechamento. Textos em `content/landing.ts`. Mockups em `public/landing/*.webp`:
    telas **redesenhadas com dados fictícios (“Studio Aurora”)**; nunca usar captura de espaço real. Mudou a tela do painel?
    Refazer o mockup (fonte em `landing/fonte-mockups/` nos arquivos do projeto).
    **Campanha com a Nix no começo (26/12, entrega 3 dos 7 dias grátis):** hero “Você atende. A Nix cuida da agenda.” (o slogan
    foi para o texto de apoio) e a seção `#nix` logo depois da faixa de nichos: `NixDay` (`nix-day.tsx`, 4 momentos do dia em abas,
    conversas com os mesmos cartões do painel), “Nada muda sem você”, cadastro e a Nix de cada plano. Substitui os 4 passos.
    Cards da “Nix de cada plano” (27/12): degradê por estado com relevo 3D (`.nix-card-3d` + `.nix-card-*` em `globals.css`).
    Mudou o texto dos cartões em `lib/nix/actions.ts`? Atualize os exemplos em `LANDING_NIX.day`.
    **Planos e Indique (14/12, 3ª versão):** cartões de preço da `/` e da `/para` sem o cartão do Grátis: o período
    grátis aparece no cartão do Equipe (`TRIAL_CARD`, selo verde, 106). “Indique e ganhe” virou seção própria `#indique`
    depois dos planos (`referral-section.tsx`, `LANDING_REFERRAL`, link no menu). Cada card de recurso tem uma
    pergunta-chave (`LANDING_SOLUTION.items[].q`) num selo verde (`lpSeloGreen` em `components/landing/styles.ts`).
  Plano das fases: `docs/agente-genix-plano.md` e o plano da Nix com Claude nos arquivos do projeto. As funções `ai_usage_hit/refund/tokens` (60) ficaram sem uso.
  - **Nix atendente (103, decisão de 18/12; etapa 1 = só banco):** a Nix atende o **cliente final na vitrine** (dúvidas,
    horários livres) e monta um **pedido** que o próprio cliente envia; pedido da Nix entra **sempre aguardando**
    (`bookings.via_nix`), qualquer que seja o `online_confirm_mode`. É um **adicional** (`addons`, código
    `nix_atendente`, R$ 19,90/mês) contratável no Básico, Profissional e Equipe **pagos** (Grátis e teste fora; cortesia
    só pela Genix em `business_addons.status = 'cortesia'`, ciclo = mês). Cobrança: assinatura **própria** no Asaas,
    só cartão, só mensal (etapa 2). No Básico o link segue cartão de visita; com o adicional a Nix manda pedidos
    (`nix_available_slots`). Teto interno de custo por ciclo pago (`addons.cycle_cost_cap_brl`, R$ 6,00) **não é
    divulgado**; no teto, ou com a cobrança vencida, `nix_atendente_state` = `dormente` (volta com a renovação paga,
    `addon_cycle_open`, ou com recarga `addon_credits`, R$ 9,90 = +R$ 3,00, `addon_credit_paid`). Conversas em
    `nix_vitrine_chats` (sem texto; custo/tokens por conversa, **fora** de `ai_usage`): `nix_vitrine_start` (depois do
    Turnstile; 6 conversas/h por IP, `addons.daily_chats` por dia) → `nix_vitrine_check` (12 mensagens, 30 min, 20/h por
    IP) → `nix_vitrine_add` (desconta do ciclo, depois das recargas). `create_public_booking(..., p_nix_chat)`: conversa
    do mesmo espaço, até 2 h, 1 pedido por conversa (`CONVERSA_INVALIDA`). Tudo só service role, exceto `addon_offer()`
    (preço público), `my_nix_atendente()` (matriz, uso em %) e `save_nix_atendente_enabled` (chave da matriz).
    **Cobrança (etapa 2, sem migration):** server actions em `admin/(painel)/assinatura/addon-actions.ts` (só a matriz,
    `canContractAddon` em `lib/addons.ts`): contratar = assinatura **própria** no Asaas (CREDIT_CARD, MONTHLY, vence hoje,
    `externalReference` `addon:nix_atendente:<bid>`, mesmo cliente Asaas do plano) + linha `aguardando_pagamento`;
    cancelar = DELETE no Asaas, ativa vira `cancelado` com `cancel_at` = fim do ciclo pago, senão `encerrado`; recarga =
    avulsa cartão ou Pix (`addon_credit:<id>`, 1 aguardando por vez; no cartão, cobra na hora pelo `creditCardToken` da última mensalidade paga da assinatura da Nix, com confirmação; sem token ou recusado = fatura). Card de venda em destaque (21/12): Nix em evidência, custo por dia (mensal ÷ 30) e 3 vantagens (`NIX_ATENDENTE_TEXT.promo`). Webhook: pago → `addon_cycle_open` até o próximo
    vencimento; vencida/estorno → `inadimplente` (dormente); assinatura removida → cancelado/encerrado; recarga paga →
    `addon_credit_paid`, estornada → `addon_credit_refund`. Card `NixAtendenteCard` na Assinatura (só com
    `NIX_ATENDENTE_ENABLED=1`), ajuda `nix-atendente`, textos `NIX_ATENDENTE_TEXT` (`content/nix.ts`; nunca citar o limite).
    **Vitrine (etapa 3, migration 104):** botão `NixVitrine` (`components/vitrine/nix-vitrine.tsx`) só quando
    `nixVitrineOn` (`lib/nix/vitrine.ts`: `NIX_ENABLED` + chave + `nix_atendente_state = 'ativo'`; dormente = sem botão).
    Server actions sem login em `v/[slug]/nix-actions.ts`: `startNixVitrine` (Turnstile → `nix_vitrine_start`, IP só em
    hash sha256 com sal `NIX_VITRINE_SALT`/secret do Turnstile; saudação fixa, sem IA) e `askNixVitrine` (resposta inteira,
    três pontinhos; `nix_vitrine_check` → Claude → `nix_vitrine_add`). `lib/nix/vitrine.ts` relê os dados **públicos** do
    espaço pelo `business_id` da conversa (serviços `S1..`, profissionais `P1..`, expediente, endereço) e tem 2 ferramentas:
    `horarios_livres` (`nix_available_slots`, hoje a +60 dias) e `montar_pedido` (confere o horário; 1 cartão por conversa).
    O cartão “Seu pedido” dispara `NIX_BOOK_EVENT` e o `BookingWizard` abre direto em “Seus dados” (`nixChat` →
    `createPublicBooking` → `p_nix_chat`; erro `CONVERSA_INVALIDA`). No cartão de visita o wizard é montado só para a Nix
    (`nixOnly`). 104: `guard_online_booking_plan` deixa entrar `via_nix` quando a Nix atendente não está desligada (Básico).
    Turnstile do servidor em `lib/turnstile.ts`. Textos `NIX_VITRINE_TEXT`; Privacidade cita a Nix da vitrine.
    **Recepção (22/12, pedido do Leonardo):** ao abrir a vitrine a Nix se apresenta (`Welcome` em `nix-vitrine.tsx`, textos em
    `NIX_VITRINE_TEXT.welcome`), 1 vez por visita (`sessionStorage`), sem travar a página e sem gastar IA. Tom em toda a
    conversa: cordial, respeitoso, educado, confiante e proativo, sem pressão (bloco “Seu jeito de atender” do prompt).
    Nome do espaço sempre com “de” (o gênero não é conhecido).
    **Painel (etapa 4, migration 105):** Início ganha “Pedidos da vitrine” (`VitrineOrders`,
    `components/admin/inicio/vitrine-orders.tsx`; matriz, recepção e demo): agendamentos `online` ainda `pending` de hoje em
    diante, 5 mais próximos + “Ver todos”, com Confirmar e Recusar (`updateBookingStatus`; recusar = cancelar, e o aviso
    traz o wa.me pronto de `declinedRequestMessage`, nada sai sozinho). “Precisa de você” mostra “A Nix atendente está
    descansando” só para a matriz (`nixAsleep`). Selo `NixBadge` (“pela Nix”, `bookings.via_nix`) no card da Agenda, no
    detalhe da Semana e no Início. Chave em `/admin/configuracoes/nix-atendente` (`NixAtendenteForm`; só a matriz, some sem a
    venda ligada para quem nunca contratou); contratar, recarga e pagamento seguem na Assinatura. /genix → Nix:
    `genix_nix_atendente_overview()` (105, só leitura, só administrador da plataforma) = conversas, pedidos e custo do mês,
    ciclo e recarga por espaço, separado do custo da Nix do painel.
    Análise e etapas: https://claude.ai/artifact/HrRNg8jAYjMNvNp6WFQYsg
- **Metas (58, Profissional e Equipe):** `business_goals` (faturamento, atendimentos, ticket médio, clientes novos; período
  até 366 dias; `professional_id` só no Equipe). Tela `/admin/metas` (fora do Financeiro): matriz e recepção criam/editam,
  demo só lê, staff não vê. Escrita só por `save_goal` / `delete_goal` (conferem que a meta é do `p_business`);
  leitura `goals_with_progress` devolve **só totais** (a recepção continua sem ler `cash_entries`). Faturamento = entradas
  do caixa pela data do pagamento; atendimentos = concluídos pela data do atendimento; ticket médio = média das entradas
  ligadas a atendimento; cliente novo = 1º atendimento concluído do espaço no período. Meta de profissional: só entradas de
  atendimentos dele (sem pacote/produto). Ritmo em dias corridos (`goalPace`, `lib/goals.ts`).
- Migrations em `supabase/migrations` (01→17, já aplicadas). Novas: `18_...` em diante, **aditivas e reversíveis**.
  Nada destrutivo sem autorização. **Nunca rodar `supabase/seed` em produção.**

## 6. Padrões do código

- Textos da interface **em pt-BR**; moeda `brl()`, datas no fuso `America/Sao_Paulo` (`lib/dates.ts`).
- Telefone de **cliente**: campo `PhoneInput` de `components/phone-input-lazy.tsx` (seletor de país, Brasil primeiro;
  carrega a libphonenumber sob demanda), exibição `formatPhone(phone, país)` e wa.me `whatsappLink(número, texto, país)`.
  `lib/phone.ts` é leve (sem libphonenumber; pode ir para qualquer tela); `lib/phone-intl.ts` usa a libphonenumber
  (server actions: `parseCustomerPhone`). Telefone do espaço: `maskPhone()`.
- Todo botão, link, input e aba interativo com `data-testid` em kebab-case.
- **Ajuda (?):** `<Ajuda id="..." />` (`components/ajuda.tsx`): Popover no computador, folha de baixo no celular,
  botão de 44 × 44 px (ícone pequeno), `aria-label` “Ajuda: <título>”, fecha com Esc. Textos só em `src/content/ajuda.ts`
  (título, “Para que serve”, “Como fazer”, “Atenção”), em linguagem do dono do salão. Tela ou botão novo com efeito não
  óbvio ganha um ponto de ajuda. Fora de `<label>` quando possível; dentro de rótulo, o toque no “?” só abre a ajuda.
- Painel: páginas leem com `getAdminContext()`; páginas exclusivas usam `requireRoles([...])`;
  **server actions de escrita usam `getEditorContext()`** (bloqueia a demo).
- Server actions retornam `{ ok: true } | { ok: false; error: string }` com mensagem amigável em pt-BR.
- No cliente, depois de `await` de uma action: `if (!r) return;` (a demo redireciona e a action devolve `undefined`).
- **Card da lista do Dia (compacto):** `BookingCard` = resumo em 2 linhas (horário, nome, selos em ícone, status,
  serviço · profissional · valor) + ação principal (`BookingActions mode="primary"`: Confirmar, Concluir ou Pagamento);
  tocar no card ou na seta (`AgendaCardExpand`) abre tutor, telefone, origem, observação e todas as ações em 2 fileiras
  de `ActionTile` (a 2ª: Leva e traz, Desfazer início, Cancelar série; “Dar baixa” no pacote fica só na ficha do cliente). Semana e Mês usam o `BookingActions` completo.
- Toque mínimo de 44 px; mobile-first; diálogos com `max-h-[92svh] overflow-y-auto`.
- **Novidades da semana no Início (18/12):** flashs em `src/content/novidades.ts` (`NOVIDADES`, mais novos primeiro;
  cada um com `data`, `ate` = último dia no ar, filtro `nicho` (`pet`/`sem-pet`), `plano` mínimo, `papeis` e
  `textos(ctx)` por papel/nicho, null = esconde). Seleção pura em `lib/novidades.ts` (`selectNovidades`), tela
  `NewsFlashes` (`components/admin/inicio/news-flashes.tsx`): 3 visíveis + “Ver todas”, X dispensa (cookie
  `genix_novidades_ok`, lido no servidor). O convite da Nix (`NIX_CONVITE`) fica **sempre no último card** para a
  matriz no Grátis e no Básico, em toda rodada. Novidade do pet sempre com `nicho: "pet"` (manicure não vê pet).
- **Suporte no menu (24/12):** botão no rodapé do menu lateral e no “⋮” do celular, para todos os papéis e planos
  (`SupportPanel`, `components/admin/support-panel.tsx`, baixado no 1º toque): Nix (abre a conversa por `NIX_OPEN_EVENT`; segue o
  plano, no Grátis/Básico aparece descansando; some para profissional e demo), perguntas frequentes por papel e “Falar com a
  equipe” (abre o WhatsApp com a mensagem pronta; nada é gravado nem enviado pelo sistema). Textos, FAQ e o número oficial em
  `src/content/suporte.ts`: trocar o WhatsApp é mudar só `SUPPORT_WHATSAPP`. Mudou uma regra citada no FAQ? Atualize lá.
- **Cards de função (reorganização do painel, 18/12):** atalhos para as seções de um grupo (Financeiro, Configurações,
  Rotina) são `FunctionCard` dentro de `FunctionGrid` (`components/admin/function-card.tsx`), nunca barra horizontal de
  abas. Visual `.fn-card` em `globals.css`: degradê terracota clara `#C47B47` → dourado `#F2C078`, texto grafite (branco
  não passa no contraste), selo do ícone em cima e o ícone grande vazando pelo canto. `lockedLabel` = selo do plano
  (card apagado, continua clicável), `featured` = 2 colunas (Preço certo), `current` = seção aberta. Filtros e troca
  de visão (Dia/Semana/Mês, período do caixa) continuam como botões compactos. Plano:
  https://claude.ai/artifact/UpPLsvSF3AiwoucvQBymsM
- Design: fundo `#FAF7F2`, texto `#1C1917`, primária terracota `#99582A`, destaque `#C47B47`/`#F2C078`;
  **visual artístico (14/12, pedido do Leonardo):** degradê creme com brilho dourado e verde-sálvia (`.art-bg`,
  `.art-bg-alt`, `.art-bg-dark`, `.art-card` na landing; `.art-panel` no fundo do painel e `.art-panel-card` no `Card`/
  `PanelCard` quando o card não pede outro `bg-`), em `globals.css`; selos verdes `lpSeloGreen`. Fundo de cor própria
  num card: passe a classe `bg-…` (o degradê sai sozinho); fundo escuro sobre `lpCard`: `bg-none`.
  títulos Playfair Display, texto DM Sans (via `next/font`). WhatsApp verde `bg-whatsapp`.
- Em JSX, aspas no texto devem ser tipográficas (“ ”) — o lint barra aspas retas.

## 7. Armadilhas já conhecidas

- **lucide-react 1.x removeu ícones de marcas** (ex.: `Instagram`) e alguns aliases. Confirmar que o ícone existe.
- Asaas não segue redirecionamentos: webhook sempre em `https://genixagenda.com.br/...` (sem `www`).
- Asaas: sem chave Pix ativa, cobrança Pix vira boleto. Produção precisa da chave Pix cadastrada.
- Supabase Auth: "Confirm email" desligado (acesso livre); confirmação posterior via `signInWithOtp` + `/auth/confirm`.
  Templates (Reset, Magic Link, Invite) usam `{{ .RedirectTo }}?token_hash=...&type=...`.
- Variáveis novas na Vercel só valem após **redeploy**.
- **Funções chamadas pelo app: todo DELETE/UPDATE precisa de WHERE** (pg-safeupdate do Supabase; o PGlite não pega).
  Vale para rpc e gatilho disparado pelo app, inclusive tabela temporária (`delete from _tmp where true`). No SQL Editor
  a trava não existe, então a função “funciona” lá e falha na tela com `21000 DELETE requires a WHERE clause` (69).
- **Classes Tailwind não podem ficar em `src/lib`**: a pasta não está no `content` do `tailwind.config.ts`, e a classe some do CSS de produção. Strings de classe (mapas de cor/status) moram em `src/components`.
- Responsividade: o `DialogContent` base já tem `max-h-[92svh]`, rolagem interna, margem lateral e X de 44 px. Para alvo pequeno que não pode crescer (switch, aba, botão `sm`, link curto), use `.tap-target` (`globals.css`). **Sem rolagem lateral (30/12, pedido do Leonardo):** nem na página nem dentro de janela ou tabela; o que não cabe desce para a linha de baixo. Todo `grid` com texto dentro leva a coluna de base explícita (`grid grid-cols-1 sm:grid-cols-2`): sem ela a coluna cresce até o maior texto numa linha só e um nome longo de serviço alarga a janela (o `DialogContent` já tem `grid-cols-[minmax(0,1fr)]`). Ao testar, use nomes longos. Tabela larga vira cartões com `.stack-table` + `data-label` (relatório do contador). Semana da Agenda: lista por dia (`WeekDayList`) abaixo de 1024 px; no computador os dias dividem a largura e coluna estreita mostra ícones no lugar dos selos. Exceção: o carrossel de celulares da landing. Menu do painel (reorganização, etapa 2): itens por papel em `components/admin/nav-config.ts` (`NAV`, `HUB_CHILDREN`, `activeNavHref`, `hubOf`). Matriz/demo: Início, Agenda, Caixa, Clientes, Serviços, Financeiro, Configurações; recepção: Início, Agenda, Clientes, Metas, Rotina; profissional: Início, Agenda, Clientes, Meus ganhos, Rotina. Lembretes, Bloqueios, Leva e traz, Equipe e Assinatura saíram do menu e são cards (`components/admin/hub-cards.tsx`) em Configurações ou em `/admin/rotina`; **Configurações (etapa 3):** só cards; cada seção do espaço abre em `/admin/configuracoes/<seção>` (`configuracoes/sections.tsx` = lista única com grupo, ícone, resumo do card, selo de plano e `render`; `[secao]/page.tsx` desenha uma). O antigo `/admin/configuracoes#<seção>` redireciona (`SettingsHashRedirect`); seção que o plano não mostra volta para os cards. Links novos usam o caminho, nunca o `#`; Metas da matriz fica no Financeiro. **Financeiro e Caixa (etapa 4):** o caixa do dia é `/admin/caixa` (abre em Hoje, filtros `?de=&ate=&tipo=&limite=`, `cashHref`); `/admin/financeiro` = cards (Preço certo em destaque, Caixa, Faturamento, Contador, Metas) + resumo do mês e gráfico; **Preço certo (4b)** `/admin/financeiro/preco` (Básico+): 1) margem do mês (`MarginCard`), 2) lucro por serviço com selo (`ServiceProfitList`, conta `serviceProfit` em `lib/pricing.ts`: margem bruta sem a base; lucro real com `pricing_settings` + horas, Profissional+; “Informar custo” abre a calculadora com `?servico=<id>#passo-5`), 3) progresso dos 4 passos da base + calculadora (Profissional+, senão `LockedFeatureCard calculadora`); `/admin/financeiro` com filtro do caixa redireciona para `/admin/caixa`. **Início (etapa 5):** **primeiros passos com a Nix
  (26/12, sem migration):** no período grátis no nível Assistente, só a matriz, o card `NixFirstStepsCard` vem antes de tudo e toma o lugar
  dos avisos e do card pequeno da Nix até a pessoa concluir ou pular (`businesses.onboarding.nix_passos`). Quatro passos marcados só quando
  acontecem (`lib/nix/first-steps.ts`): serviço ativo; agendamento da Nix confirmado (`nix_audit_log`); `nix_dia` e `nix_voz`,
  anotados pela rota `/api/nix` depois de uma resposta boa. O exemplo usa um horário livre de verdade; no banho e tosa pede antes o tutor
  com pet completo; sem voz ligada são 3 passos. Textos `NIX_FIRST_STEPS`, ajuda `nix-primeiros-passos`. De cima para baixo: ações rápidas por papel (`QuickActions`: Novo agendamento
  `/admin/agenda?novo=1`, Novo cliente `/admin/clientes?novo=1` — o diálogo abre sozinho com `autoOpen` e limpa o
  parâmetro —, Receber pagamento, Lembretes de amanhã, Bloquear horário), **um aviso por vez** (configuração inicial >
  upgrade > confirmação automática > Indique e ganhe; “Ver depois” = cookie `genix_aviso_<id>` por 7 dias, `HomeNotice`),
  “Precisa de você” (`NeedsYou`, só o que tem pendência; vazio = “Tudo em dia”), “Pedidos da vitrine” (só quando há pedido esperando), “Agora” + Agenda de hoje com a ação
  principal (`TodayAgenda`: `BookingActions mode="primary"` dentro de um `BookingDialogsProvider` próprio; Iniciar no
  “Agora”) e, ao lado, Caixa de hoje (matriz/demo) ou Meus ganhos (profissional), a Nix pequena e o link da vitrine
  compacto (`VitrineLinkCard compact`; QR em Configurações → Link). Dados em `loadHome` (`lib/dashboard-data.ts`, uma rodada).
  **Velocidade (etapa 6):** toda rota do painel tem `loading.tsx` com um esqueleto de
  `components/admin/page-skeletons.tsx` (`HomeSkeleton`, `ListSkeleton`, `HubSkeleton`, `DetailSkeleton`, `CashSkeleton`,
  `ProfileSkeleton`; o `Link` do Next pré-carrega esse esqueleto). Tela nova do painel = `loading.tsx` com um deles.
  Gráfico do Financeiro por `RevenueChartLazy` (recharts só baixa quando o gráfico chega perto da tela); Remarcar e
  Registrar pagamento do `BookingDialogsProvider` por `next/dynamic` (baixam ao abrir o 1º diálogo).
  Telas internas do Financeiro e seções de Configurações usam `BackLink` (`components/admin/back-link.tsx`). Quem grava no caixa revalida `/admin/financeiro` **e** `/admin/caixa`. Tela de um grupo marca o item do grupo e ganha “‹ grupo” (`HubBackLink` no layout). Os endereços não mudaram. Abaixo de 1024 px: barra fixa de baixo com até 6 itens, sem rolagem lateral (`BottomNav` em `admin-sidebar.tsx`; o conteúdo tem `pb` para ela e o botão da Nix fica acima); Configurações vai para a engrenagem do topo e Suporte/Vitrine/Sair para o menu “⋮” (`MobileTopActions`). A partir de 1024 px, menu lateral recolhível.
- **Lista desenhada no servidor + estado no navegador:** no Next 14 a `key` posta num componente de servidor (ex.: `BookingCard`)
  **não chega** aos componentes de navegador dentro dele: o React guarda o estado pela POSIÇÃO na lista. Diálogo aberto
  dentro de um item trocava de agendamento quando a lista mudava. Regras: diálogo de ação não mora dentro do item
  (Agenda: `BookingDialogsProvider` no `agenda/layout.tsx`, com cópia do agendamento); componente de navegador dentro
  de item de lista ganha `key` pelo id; nunca esconder/marcar item mexendo no elemento (`classList`) — use estado do React.

## 8. Mapa rápido

```
src/app/                     páginas públicas: / (landing com as telas do painel: copy em src/content/landing.ts,
                             componentes em src/components/landing; mockups em public/landing),
                             /espacos (diretório para clientes: ?q, ?nicho, ?seg), /explorar/[nicho], /para/[nicho],
                             /v/[slug], /v/[slug]/avaliar/[id], /cadastro, /esqueci-senha, /redefinir-senha, /termos,
                             /privacidade · sitemap.ts e robots.ts (buscadores) · /profissional → 301 para "/" (redirects no next.config.mjs)
                             rotas: /demo, /demo/sair, /auth/confirm (route.ts)
src/app/admin/login/         login do painel (page.tsx, login-form.tsx); admin/actions.ts na raiz
src/app/admin/(painel)/      layout.tsx e page.tsx (Início) na raiz; pastas com page.tsx + actions.ts:
                             agenda, clientes (+ [id]/page.tsx), lembretes, bloqueios, servicos, financeiro, metas,
                             assinatura, configuracoes; profissionais (+ access-actions.ts);
                             caixa, ganhos e rotina (só page.tsx); onboarding (só actions.ts)
src/app/genix/               administração da plataforma (page.tsx, actions.ts, field-actions.ts, search-actions.ts...)
src/app/api/asaas/webhook/   webhook de pagamento
src/app/api/nix/              Nix (assistente): POST com a pergunta → resposta do Claude em streaming (só matriz/recepção, teto no banco);
                             resumo/ (GET, resumo do dia sem Claude, Fase 2); acao/ (POST, confirmar/cancelar cartão, Fase 3)
src/components/              admin/* (por tela do painel), genix/, vitrine/, marketing/, auth/, ui/ (shadcn)
                             + componentes soltos (site-header, site-footer, business-card, niche-*, plans-comparison...)
src/content/                 textos: ajuda.ts, suporte.ts (Suporte e FAQ do painel), landing.ts, planos.ts (o que cada plano inclui)
src/lib/                     admin, asaas, billing (cobrança do extra), referral (indicação), referral-public, cash, cpf-cnpj, dates, format, legal, messages, niches, onboarding,
                             plan (servidor), plan-features (ordem dos planos, cadeados), plan-ids, plans-public, plans-server, segments, types, utils;
                             supabase/{client,server,admin,public,middleware} (public = sem cookies, só dados públicos)
src/middleware.ts            sessão do Supabase e proteção das rotas
supabase/                    migrations, seed (não rodar em produção), manual
supabase-templates/          modelos de e-mail do Supabase
```

## 9. Roadmap pendente (em ordem)


1. **N3.2 Retornos:** prazo de retorno por serviço (`services.return_after_days`) e fila "hora de voltar" com WhatsApp pronto.
2. **N4 Pacotes e recorrência:** pacotes de sessões (ex.: 10 drenagens) e agendamentos recorrentes.
3. **Agenda 2.0:** visão semanal/grade, **Remarcar** (botão com horários livres; arrastar só no desktop),
   busca de cliente no agendamento manual (feito: 47, WhatsApp primeiro + horários livres), proteção da vitrine contra robôs (Cloudflare Turnstile + limite por telefone).
4. **Confirmação automática:** 3 opções prontas (tudo automático / só clientes recorrentes / tudo manual), com motivo visível.
5. **Otimização e responsividade:**
   - `next/image` no lugar de `<img>` + upload de fotos no Supabase Storage (redimensionadas, WebP/AVIF);
   - carregar sob demanda bibliotecas pesadas (recharts e diálogos do Início: feito na etapa 6; falta o calendário da Agenda);
   - cache/ISR nas páginas públicas que hoje são `force-dynamic` (`loading.tsx` no painel: feito na etapa 6);
   - testes E2E (Playwright) em iPhone/Safari, Android, tablet e desktop; meta alta no Lighthouse;
   - avaliar atualização do Next.js depois que os testes E2E existirem.
6. Depois: WhatsApp API oficial (cota no Completo), comanda/comissões, lista de espera, sinal via Pix,
   busca de clientes sem acentos (unaccent + coluna name_search),
   cache da /para/[nicho] (cliente público sem cookies, como a /).
   (Diálogo de confirmação próprio no lugar do window.confirm(): feito na 90.)

## 10. Como trabalhar neste projeto

1. Inspecionar antes de alterar; reutilizar componentes e funções existentes; evitar duplicidade.
2. Uma etapa por vez: explicar o plano, implementar, rodar `tsc` + `lint` (+ `build` em mudanças grandes), testar, resumir.
3. Mudança de banco = nova migration numerada + instruções para rodar no SQL Editor.
4. Não simular integrações como reais. Não expor segredos. Não criar dados fictícios em produção.

## 11. Fluxo de Git

1. Nunca fazer push direto no main nem fazer merge de PR — o merge é sempre do Leonardo.
2. Uma etapa = um branch (feat/..., fix/..., docs/...) = um PR.
3. Antes de abrir o PR: npx tsc --noEmit, npm run lint e npm run build sem erros.
4. Migration nova: SQL completo na descrição do PR. Regra geral: rodar ANTES do merge. Exceção: migration que REMOVE permissão usada pelo código atual (revoke) roda DEPOIS do deploy do código novo — o PR deve dizer isso em destaque.
5. Nunca commitar .env*, chaves ou dados de clientes.
