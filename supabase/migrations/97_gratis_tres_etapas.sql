-- =====================================================================
-- GENIX AGENDA — 97: 21 dias grátis em 3 etapas = 7 Básico + 7 Profissional + 7 Equipe
-- Roda POR CIMA da 96 (que já está no banco). Rode o arquivo inteiro no SQL Editor,
-- ANTES do merge. Tudo em begin/commit; pode rodar de novo sem erro.
--
-- Regra (Leonardo, 14/12/2026, substitui os 14 Básico + 7 Equipe da 96):
--   • cadastro novo: 21 dias grátis. Dias 1 a 7 no Grátis com as funções do Básico;
--     dias 8 a 14 no teste do PROFISSIONAL; dias 15 a 21 no teste do EQUIPE. As
--     viradas são sozinhas (relógio da 96, a cada 10 min). Depois, só consulta;
--   • ANTECIPAR: no Básico, “Antecipar o Profissional” (perde os dias do Básico que
--     faltam: 7 dias de Profissional a partir do toque + 7 de Equipe); no Profissional,
--     “Antecipar o Equipe” (perde os dias do Profissional que faltam: 7 dias de Equipe
--     a partir do toque, e o grátis termina junto);
--   • a Nix: Consultora no teste do Profissional (usos do teste, 3/dia); Assistente
--     nos 3 primeiros dias do Equipe e Consultora depois (como a 95);
--   • assinou antes do fim: como a 96 (end_free_period, agora limpa as 2 datas);
--   • contas criadas com a 96 (14 + 7) ainda no Básico passam para as 3 etapas
--     (Profissional no dia 8, Equipe no dia 15, fim no dia 21: mesmas datas finais);
--   • contas antigas (45 dias) e testes já começados não mudam.
-- Novas colunas em subscriptions:
--   trial_plan       'profissional' | 'equipe' (null = Equipe, testes anteriores à 97)
--   pro_scheduled_at quando o teste do Profissional começa (null = sem etapa Profissional)
--   (trial_scheduled_at, da 96, segue = quando o teste do Equipe começa)
-- Reversão comentada no final.
-- =====================================================================

begin;


-- =====================================================================
-- PARTE 1 — Colunas novas
-- =====================================================================
alter table subscriptions add column if not exists trial_plan text;
alter table subscriptions add column if not exists pro_scheduled_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'subscriptions_trial_plan_check') then
    alter table subscriptions add constraint subscriptions_trial_plan_check
      check (trial_plan is null or trial_plan in ('profissional', 'equipe'));
  end if;
end $$;


-- =====================================================================
-- PARTE 2 — Qual plano o espaço usa (corpo da 81 + plano do teste)
-- =====================================================================
create or replace function plan_kind(bid uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select case
    when active_plan_grant(bid) is not null then active_plan_grant(bid)
    when billing_tier(bid) = 'gratis' then 'gratis'
    else coalesce(
      (select p.kind
         from subscriptions s join plans p on p.id = s.plan_id
        where s.business_id = bid and s.status <> 'trialing'),
      -- 97: teste = plano da etapa (null = Equipe, como antes)
      (select coalesce(s.trial_plan, 'equipe')
         from subscriptions s
        where s.business_id = bid and s.status = 'trialing'),
      'equipe'
    )
  end;
$$;


-- =====================================================================
-- PARTE 3 — Nix: teste do Profissional = Consultora (resto igual à 95)
-- =====================================================================
create or replace function nix_level(bid uuid)
returns text
language plpgsql stable security definer set search_path = public
as $$
declare
  v_grant   text;
  v_status  text;
  v_trial   timestamptz;
  v_started timestamptz;
  v_tplan   text;
  v_kind    text;
  v_found   boolean;
  v_full    int;
begin
  -- 1) cortesia: Equipe = Assistente; Profissional = Consultora
  v_grant := active_plan_grant(bid);
  if v_grant is not null then
    return case v_grant when 'equipe' then 'assistente' when 'profissional' then 'consultora' end;
  end if;

  select s.status::text, s.trial_ends_at, s.trial_started_at, s.trial_plan, p.kind, true
    into v_status, v_trial, v_started, v_tplan, v_kind, v_found
    from subscriptions s left join plans p on p.id = s.plan_id
   where s.business_id = bid;

  -- 2) conta sem assinatura = sem Nix (contas de teste da Genix recebem cortesia)
  if not coalesce(v_found, false) then
    return null;
  end if;

  -- 3) teste valendo
  if v_status = 'trialing' and v_trial > now() then
    -- 97: etapa do Profissional = Consultora
    if v_tplan = 'profissional' then
      return 'consultora';
    end if;
    -- Equipe: Assistente nos primeiros dias (desde o início da etapa); depois, Consultora
    select max(p.ai_trial_full_days) into v_full from plans p where p.kind = 'equipe';
    if now() < coalesce(v_started, v_trial - interval '15 days') + make_interval(days => coalesce(v_full, 0)) then
      return 'assistente';
    end if;
    return 'consultora';
  end if;

  -- 4) assinatura paga ou em atraso, enquanto o sistema ainda trata o espaço no plano
  if v_status in ('active', 'past_due') then
    if v_kind = 'equipe' and plan_kind(bid) = 'equipe' then
      return 'assistente';
    end if;
    if v_kind = 'profissional' and plan_kind(bid) = 'profissional' then
      return 'consultora';
    end if;
  end if;

  return null;
end;
$$;

revoke all on function nix_level(uuid) from public, anon, authenticated;
grant execute on function nix_level(uuid) to service_role;


-- =====================================================================
-- PARTE 4 — Cadastro: Básico (1–7), Profissional (8–14), Equipe (15–21)
-- =====================================================================
create or replace function create_business_for_user(
  p_owner_name    text,
  p_business_name text,
  p_segment       business_segment,
  p_whatsapp      text,
  p_slug_base     text,
  p_niche         text default null
)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_wa    text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  v_base  text := left(regexp_replace(lower(coalesce(p_slug_base, '')), '[^a-z0-9-]', '', 'g'), 34);
  v_slug  text;
  v_n     int := 1;
  v_biz   uuid;
  v_niche text;
begin
  if v_uid is null then raise exception 'NAO_AUTENTICADO'; end if;
  if exists (select 1 from business_members where user_id = v_uid) then
    raise exception 'JA_POSSUI_ESPACO';
  end if;
  if char_length(trim(coalesce(p_owner_name, ''))) < 2
     or char_length(trim(coalesce(p_business_name, ''))) < 2
     or char_length(v_wa) not between 10 and 11 then
    raise exception 'DADOS_INVALIDOS';
  end if;

  -- nicho só vale se existir, estiver ativo e for do mesmo segmento
  select id into v_niche from niches where id = p_niche and active and segment = p_segment;

  v_base := trim(both '-' from v_base);
  if char_length(v_base) < 3 or slug_is_reserved(v_base) then   -- 62: lista única
    v_base := 'espaco-' || substr(replace(v_uid::text, '-', ''), 1, 6);
  end if;
  v_slug := v_base;
  while exists (select 1 from businesses where slug = v_slug) loop
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n;
  end loop;

  insert into businesses (owner_id, owner_name, slug, name, segment, subcategory, phone, whatsapp,
                          whatsapp_message, terms_accepted_at, hero_image)
  values (v_uid, trim(p_owner_name), v_slug, trim(p_business_name), p_segment, v_niche,
          '(' || left(v_wa, 2) || ') ' || substr(v_wa, 3, char_length(v_wa) - 6) || '-' || right(v_wa, 4),
          '55' || v_wa,
          'Olá! Vim pela sua vitrine e gostaria de agendar um horário.',
          now(), null)
  returning id into v_biz;

  update professionals set name = trim(p_owner_name)
   where business_id = v_biz and user_id = v_uid;

  -- 97: nasce no Grátis com as funções do Básico (status 'expired', como na 81); o teste do
  -- Profissional começa no dia 8 e o do Equipe no dia 15 (start_scheduled_trials); fim no dia 21
  insert into subscriptions (business_id, status, trial_ends_at, free_ends_at, pro_scheduled_at, trial_scheduled_at)
  values (v_biz, 'expired', now(), now() + interval '21 days', now() + interval '7 days', now() + interval '14 days');

  return json_build_object('business_id', v_biz, 'slug', v_slug);
end;
$$;

revoke all on function create_business_for_user(text, text, business_segment, text, text, text) from public, anon;
grant execute on function create_business_for_user(text, text, business_segment, text, text, text) to authenticated;

-- Contas criadas com a 96 (14 + 7) que ainda estão no Básico: Profissional no dia 8.
-- Reconhecidas pelo formato da 96: Equipe agendado = fim do grátis − 7 dias.
update subscriptions s
   set pro_scheduled_at = s.free_ends_at - interval '14 days'
 where s.status = 'expired'
   and s.trial_started_at is null
   and s.pro_scheduled_at is null
   and s.trial_scheduled_at is not null
   and s.trial_scheduled_at > now()
   and s.free_ends_at > now()
   and abs(extract(epoch from (s.free_ends_at - s.trial_scheduled_at)) - 7 * 86400) < 3600
   and s.asaas_subscription_id is null
   and s.plan_id is null;


-- =====================================================================
-- PARTE 5 — Botão: antecipar a próxima etapa (ou começar o teste, conta antiga)
-- =====================================================================
create or replace function trial_available(bid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select active_plan_grant(bid) is null
     and exists (
       select 1 from subscriptions s
        where s.business_id = bid
          and s.asaas_subscription_id is null
          and s.plan_id is null
          and (
                -- 97: etapa do Básico com o Profissional agendado = antecipar o Profissional
                (s.status = 'expired' and s.trial_started_at is null and s.pro_scheduled_at > now())
                -- 97: etapa do Profissional com o Equipe agendado = antecipar o Equipe
             or (s.status = 'trialing' and s.trial_plan = 'profissional'
                 and s.trial_ends_at > now() and s.trial_scheduled_at > now())
                -- 96: Básico com só o Equipe agendado = antecipar o Equipe
             or (s.status = 'expired' and s.trial_started_at is null and s.pro_scheduled_at is null
                 and s.trial_scheduled_at > now())
                -- contas antigas (sem agendamento): botão até faltarem 3 dias (81)
             or (s.status = 'expired' and s.trial_started_at is null and s.pro_scheduled_at is null
                 and s.trial_scheduled_at is null and s.free_ends_at > now() + interval '3 days')
          )
     );
$$;
revoke all on function trial_available(uuid) from public, anon;
grant execute on function trial_available(uuid) to authenticated, service_role;

create or replace function start_trial(p_business uuid)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_status text;
  v_tplan  text;
  v_free   timestamptz;
  v_pro    timestamptz;
  v_sched  timestamptz;
  v_end    timestamptz;
  v_plan   text;
begin
  if not coalesce(is_business_owner(p_business), false) then raise exception 'SEM_PERMISSAO'; end if;

  select status::text, trial_plan, free_ends_at, pro_scheduled_at, trial_scheduled_at
    into v_status, v_tplan, v_free, v_pro, v_sched
    from subscriptions where business_id = p_business for update;
  if not trial_available(p_business) then raise exception 'TESTE_INDISPONIVEL'; end if;

  if v_status = 'expired' and v_pro is not null then
    -- 97: ANTECIPAR O PROFISSIONAL: 7 dias de Profissional a partir de agora e mais 7 de Equipe;
    -- os dias do Básico que faltavam são perdidos
    v_plan := 'profissional';
    v_end  := now() + interval '14 days';
    update subscriptions
       set status             = 'trialing',
           trial_plan         = 'profissional',
           trial_started_at   = now(),
           trial_ends_at      = v_end,
           free_ends_at       = v_end,
           pro_scheduled_at   = null,
           trial_scheduled_at = now() + interval '7 days'
     where business_id = p_business;
  elsif v_status = 'trialing' then
    -- 97: ANTECIPAR O EQUIPE (etapa do Profissional): 7 dias de Equipe a partir de agora;
    -- os dias do Profissional que faltavam são perdidos (o grátis termina junto)
    v_plan := 'equipe';
    v_end  := now() + interval '7 days';
    update subscriptions
       set trial_plan         = 'equipe',
           trial_started_at   = now(),
           trial_ends_at      = v_end,
           free_ends_at       = v_end,
           trial_scheduled_at = null
     where business_id = p_business;
  elsif v_sched is not null then
    -- 96: ANTECIPAR O EQUIPE (Básico com só o Equipe agendado)
    v_plan := 'equipe';
    v_end  := now() + interval '7 days';
    update subscriptions
       set status             = 'trialing',
           trial_plan         = 'equipe',
           trial_started_at   = now(),
           trial_ends_at      = v_end,
           free_ends_at       = v_end,
           trial_scheduled_at = null
     where business_id = p_business;
  else
    -- conta antiga: 7 dias de Equipe; nunca passa do fim do Grátis (81)
    v_plan := 'equipe';
    v_end  := least(now() + interval '7 days', v_free);
    update subscriptions
       set status           = 'trialing',
           trial_plan       = 'equipe',
           trial_started_at = now(),
           trial_ends_at    = v_end
     where business_id = p_business;
  end if;

  return json_build_object('trial_ends_at', v_end, 'plan', v_plan,
                           'days', ceil(extract(epoch from (v_end - now())) / 86400)::int);
end;
$$;
revoke all on function start_trial(uuid) from public, anon;
grant execute on function start_trial(uuid) to authenticated;


-- =====================================================================
-- PARTE 6 — Relógio (mesmo job da 96): liga o Profissional e depois o Equipe
-- =====================================================================
create or replace function start_scheduled_trials()
returns int
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_n int;
  v_t int := 0;
begin
  -- a) Básico → Profissional (dia 8); vai até o fim do grátis, o Equipe entra pelo passo b
  update subscriptions s
     set status           = 'trialing',
         trial_plan       = 'profissional',
         trial_started_at = now(),
         trial_ends_at    = s.free_ends_at,
         pro_scheduled_at = null
   where s.pro_scheduled_at <= now()
     and s.status = 'expired'
     and s.trial_started_at is null
     and s.asaas_subscription_id is null
     and s.plan_id is null
     and s.free_ends_at > now()
     and active_plan_grant(s.business_id) is null;
  get diagnostics v_n = row_count;
  v_t := v_t + v_n;

  -- b) Profissional → Equipe (dia 15); trial_started_at recomeça (dias de Assistente da Nix)
  update subscriptions s
     set trial_plan         = 'equipe',
         trial_started_at   = now(),
         trial_scheduled_at = null
   where s.trial_scheduled_at <= now()
     and s.status = 'trialing'
     and s.trial_plan = 'profissional'
     and s.trial_ends_at > now()
     and s.asaas_subscription_id is null
     and s.plan_id is null
     and active_plan_grant(s.business_id) is null;
  get diagnostics v_n = row_count;
  v_t := v_t + v_n;

  -- c) 96: Básico com só o Equipe agendado → Equipe
  update subscriptions s
     set status             = 'trialing',
         trial_plan         = 'equipe',
         trial_started_at   = now(),
         trial_ends_at      = least(now() + interval '7 days', s.free_ends_at),
         trial_scheduled_at = null
   where s.trial_scheduled_at <= now()
     and s.pro_scheduled_at is null
     and s.status = 'expired'
     and s.trial_started_at is null
     and s.asaas_subscription_id is null
     and s.plan_id is null
     and s.free_ends_at > now()
     and active_plan_grant(s.business_id) is null;
  get diagnostics v_n = row_count;
  v_t := v_t + v_n;

  return v_t;
end;
$$;
revoke all on function start_scheduled_trials() from public, anon, authenticated;
grant execute on function start_scheduled_trials() to service_role;

-- mesmo relógio da 96 (cron.schedule com o mesmo nome só atualiza)
select cron.schedule('teste-equipe-agendado', '*/10 * * * *', $cron$ select public.start_scheduled_trials() $cron$);


-- =====================================================================
-- PARTE 7 — Assinou antes do fim: encerra também a etapa agendada do Profissional
-- =====================================================================
create or replace function end_free_period(bid uuid)
returns boolean
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_n int;
begin
  update subscriptions
     set trial_ends_at      = least(trial_ends_at, now()),
         free_ends_at       = least(free_ends_at, now()),
         trial_scheduled_at = null,
         pro_scheduled_at   = null
   where business_id = bid
     and (trial_ends_at > now() or free_ends_at > now()
          or trial_scheduled_at is not null or pro_scheduled_at is not null);
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;
revoke all on function end_free_period(uuid) from public, anon, authenticated;
grant execute on function end_free_period(uuid) to service_role;

commit;


-- =====================================================================
-- CONFERÊNCIA — rode DEPOIS
-- =====================================================================
-- 1) Colunas e relógio:
-- select column_name from information_schema.columns
--  where table_name = 'subscriptions' and column_name in ('trial_plan', 'pro_scheduled_at');  -- 2 linhas
-- select jobname, schedule, active from cron.job where jobname = 'teste-equipe-agendado';     -- */10, true
--
-- 2) Contas novas (crie uma de teste com um e-mail seu). Esperado:
--    dias 1–7:  status expired, etapa_pro = cadastro + 7, etapa_equipe = cadastro + 14,
--               fim_gratis = cadastro + 21, tipo = gratis, basico = true, pode_antecipar = true;
--    dias 8–14: status trialing, trial_plan profissional, tipo = profissional, nivel_nix = consultora,
--               pode_antecipar = true (antecipar o Equipe);
--    dias 15–21: trial_plan equipe, tipo = equipe, nivel_nix = assistente (3 dias), depois consultora.
-- select b.slug, b.created_at::date, s.status, s.trial_plan, s.pro_scheduled_at, s.trial_scheduled_at,
--        s.trial_started_at, s.trial_ends_at, s.free_ends_at, plan_kind(b.id) as tipo,
--        plan_allows(b.id, 'basico') as basico, plan_allows(b.id, 'profissional') as profissional,
--        trial_available(b.id) as pode_antecipar, nix_level(b.id) as nivel_nix
--   from businesses b join subscriptions s on s.business_id = b.id
--  order by b.created_at desc limit 5;
--
-- 3) Contas que já existem: só as criadas com a 96 ainda no Básico ganham pro_scheduled_at;
--    nenhuma outra data muda.
-- select b.slug, s.status, s.trial_plan, s.pro_scheduled_at, s.trial_scheduled_at, s.free_ends_at::date
--   from businesses b join subscriptions s on s.business_id = b.id
--  where not coalesce(b.is_demo, false) order by b.created_at desc;


-- =====================================================================
-- REVERSÃO (rodar inteira; antes, volte o código se for o caso)
-- Volta à 96 (14 Básico + 7 Equipe). Testes do Profissional em andamento viram Equipe.
-- =====================================================================
-- begin;
-- update subscriptions set trial_plan = null where trial_plan is not null;
-- update subscriptions set pro_scheduled_at = null where pro_scheduled_at is not null;
-- -- rodar de novo a 96 inteira (create_business_for_user, trial_available, start_trial,
-- -- start_scheduled_trials, end_free_period), o plan_kind da PARTE 1 da 81 e a PARTE 2 da 95 (nix_level)
-- -- as colunas trial_plan e pro_scheduled_at podem ficar (sem uso)
-- commit;
