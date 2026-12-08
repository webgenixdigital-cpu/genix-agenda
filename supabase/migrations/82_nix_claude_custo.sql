-- =====================================================================
-- GENIX AGENDA — 82: Nix com Claude — teto de custo mensal e teste
-- Aditiva. Rodar ANTES do merge (a rota /api/nix usa as funções daqui).
-- Pode rodar de novo sem erro. Tudo em begin/commit.
--
-- O que faz:
--   • plans.ai_monthly_cost_brl: teto de CUSTO REAL da Nix por espaço e
--     mês-calendário (fuso do espaço). Equipe (inclusive o antigo
--     Completo mensal/anual): R$ 7,50; os outros: 0;
--   • plans.ai_trial_daily_uses: usos por dia no teste de 15 dias
--     (1 uso = 1 mensagem enviada). Equipe: 3;
--   • agent_access(bid): o teste passa a liberar a Nix O TESTE TODO
--     (antes: só nos 3 últimos dias). O resto da regra não muda;
--   • ai_usage ganha custo (R$), tokens (entrada, saída, cache lido,
--     cache gravado), segundos de áudio (Fase 4), modelo e `pending`
--     (reservas abertas, para devolver o uso quando o Claude falha);
--   • nix_rate: até 10 pedidos por minuto por usuário (proteção técnica);
--   • nix_usage_check(bid): confere papel, plano, limite por minuto, teto
--     do mês e os usos do dia no teste, e RESERVA 1 uso de forma atômica;
--   • nix_usage_add(bid, ok, custo, tokens..., modelo): grava custo e
--     tokens na linha do dia; com ok = false devolve o uso reservado;
--   • genix_nix_overview(): gasto do mês por espaço (só administrador
--     da plataforma), para a aba Nix do /genix.
--
-- Segurança: tudo security definer com search_path fixo; check/add
-- conferem que auth.uid() é matriz ou recepção do espaço. A rota NÃO usa
-- service role. ai_usage segue só leitura para a matriz (60); nix_rate
-- sem nenhuma política (só as funções mexem).
--
-- As funções da 60 (ai_usage_hit, ai_usage_refund, ai_usage_tokens)
-- ficam no banco, sem uso pelo código novo; podem sair numa migration
-- futura, DEPOIS do deploy.
-- Reversão comentada no final.
-- =====================================================================

begin;


-- =====================================================================
-- PARTE 1 — Limites por plano
-- =====================================================================
alter table plans add column if not exists ai_monthly_cost_brl numeric(6,2) not null default 0;
alter table plans add column if not exists ai_trial_daily_uses int not null default 0;

update plans set ai_monthly_cost_brl = 7.50
 where kind = 'equipe' and ai_monthly_cost_brl = 0;
update plans set ai_trial_daily_uses = 3
 where kind = 'equipe' and ai_trial_daily_uses = 0;


-- =====================================================================
-- PARTE 2 — Custo e tokens por dia
-- =====================================================================
alter table ai_usage add column if not exists cost_brl           numeric(10,4) not null default 0;
alter table ai_usage add column if not exists input_tokens       int not null default 0;
alter table ai_usage add column if not exists output_tokens      int not null default 0;
alter table ai_usage add column if not exists cache_read_tokens  int not null default 0;
alter table ai_usage add column if not exists cache_write_tokens int not null default 0;
alter table ai_usage add column if not exists audio_seconds      int not null default 0;
alter table ai_usage add column if not exists model              text;
alter table ai_usage add column if not exists pending            int not null default 0;


-- =====================================================================
-- PARTE 3 — Proteção técnica: 10 pedidos por minuto por usuário
-- =====================================================================
create table if not exists nix_rate (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  window_start timestamptz not null default now(),
  hits         int not null default 0
);

alter table nix_rate enable row level security;
-- sem políticas: só nix_usage_check grava e lê


-- =====================================================================
-- PARTE 4 — Quem tem a Nix: teste liberado o teste todo
-- (mesma função da 60; só muda o item 3)
-- =====================================================================
create or replace function agent_access(bid uuid)
returns text
language plpgsql stable security definer set search_path = public
as $$
declare
  v_grant  text;
  v_status text;
  v_trial  timestamptz;
  v_kind   text;
  v_found  boolean;
begin
  -- 1) cortesia: Equipe libera; cortesia de outro plano não
  v_grant := active_plan_grant(bid);
  if v_grant is not null then
    return case when v_grant = 'equipe' then 'pago' else null end;
  end if;

  select s.status::text, s.trial_ends_at, p.kind, true
    into v_status, v_trial, v_kind, v_found
    from subscriptions s left join plans p on p.id = s.plan_id
   where s.business_id = bid;

  -- 2) conta sem assinatura = bloqueada (contas de teste da Genix recebem cortesia Equipe)
  if not coalesce(v_found, false) then
    return null;
  end if;

  -- 3) teste valendo: liberado o teste todo, com usos por dia (82)
  if v_status = 'trialing' and v_trial > now() then
    return 'teste';
  end if;

  -- 4) assinatura de plano Equipe (Equipe ou antigo Completo) paga ou em atraso,
  --    enquanto o sistema ainda trata o espaço como Equipe (carência do past_due)
  if v_kind = 'equipe' and v_status in ('active', 'past_due') and plan_kind(bid) = 'equipe' then
    return 'pago';
  end if;

  return null;
end;
$$;

revoke all on function agent_access(uuid) from public, anon, authenticated;
grant execute on function agent_access(uuid) to service_role;


-- =====================================================================
-- PARTE 5 — Limites do espaço (internas)
-- =====================================================================
-- Teto do mês em R$: o do plano Equipe assinado; cortesia ou teste: o maior do Equipe
create or replace function nix_monthly_cap(bid uuid)
returns numeric
language plpgsql stable security definer set search_path = public
as $$
declare
  v_cap numeric;
begin
  if active_plan_grant(bid) is null then
    select p.ai_monthly_cost_brl into v_cap
      from subscriptions s join plans p on p.id = s.plan_id
     where s.business_id = bid and p.kind = 'equipe' and s.status::text <> 'trialing';
  end if;
  if v_cap is null then
    select max(p.ai_monthly_cost_brl) into v_cap from plans p where p.kind = 'equipe';
  end if;
  return coalesce(v_cap, 0);
end;
$$;

revoke all on function nix_monthly_cap(uuid) from public, anon, authenticated;
grant execute on function nix_monthly_cap(uuid) to service_role;

-- Dia de hoje no fuso do espaço
create or replace function nix_today(bid uuid)
returns date
language sql stable security definer set search_path = public
as $$
  select (now() at time zone coalesce(
    (select b.timezone from businesses b where b.id = bid), 'America/Sao_Paulo'))::date;
$$;

revoke all on function nix_today(uuid) from public, anon, authenticated;
grant execute on function nix_today(uuid) to service_role;


-- =====================================================================
-- PARTE 6 — Conferir e reservar 1 uso (antes de chamar o Claude)
-- Devolve jsonb:
--   permitido        boolean
--   motivo           null | 'TETO' | 'USOS_HOJE'
--   modo             'pago' | 'teste'
--   percentual       0–100+ (só para a matriz; recepção recebe null)
--   gasto_mes, teto  R$ (só para a matriz; recepção recebe null)
--   usos_hoje, limite_usos_hoje   (só no teste; null no pago)
-- Erros: SEM_PERMISSAO, PLANO_EQUIPE, LIMITE_MINUTO
-- =====================================================================
create or replace function nix_usage_check(p_business uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_role   text;
  v_access text;
  v_day    date;
  v_month  date;
  v_spent  numeric;
  v_cap    numeric;
  v_limit  int;
  v_hits   int;
  v_used   int;
  v_pct    numeric;
  v_owner  boolean;
begin
  v_role := member_role_of(p_business);
  if v_uid is null or coalesce(v_role in ('owner', 'reception'), false) = false then
    raise exception 'SEM_PERMISSAO';
  end if;
  v_owner := v_role = 'owner';

  v_access := agent_access(p_business);
  if v_access is null then
    raise exception 'PLANO_EQUIPE';
  end if;

  -- proteção técnica (atômica): 10 por minuto por usuário
  insert into nix_rate as r (user_id, window_start, hits) values (v_uid, now(), 1)
  on conflict (user_id) do update
     set window_start = case when r.window_start <= now() - interval '1 minute' then now() else r.window_start end,
         hits         = case when r.window_start <= now() - interval '1 minute' then 1 else r.hits + 1 end
   where r.window_start <= now() - interval '1 minute' or r.hits < 10
  returning r.hits into v_hits;
  if v_hits is null then
    raise exception 'LIMITE_MINUTO';
  end if;

  v_day   := nix_today(p_business);
  v_month := date_trunc('month', v_day)::date;
  v_cap   := nix_monthly_cap(p_business);

  select coalesce(sum(u.cost_brl), 0) into v_spent
    from ai_usage u
   where u.business_id = p_business and u.day >= v_month and u.day <= v_day;

  v_pct := case when v_cap > 0 then round(v_spent / v_cap * 100, 1) else 100 end;

  if v_access = 'teste' then
    select max(p.ai_trial_daily_uses) into v_limit from plans p where p.kind = 'equipe';
    v_limit := coalesce(v_limit, 0);
  end if;

  -- teto do mês atingido: pausa até o dia 1º (nada é reservado)
  if v_cap <= 0 or v_spent >= v_cap then
    select coalesce(u.requests, 0) into v_used
      from ai_usage u where u.business_id = p_business and u.day = v_day;
    return jsonb_build_object(
      'permitido', false, 'motivo', 'TETO', 'modo', v_access,
      'percentual', case when v_owner then v_pct end,
      'gasto_mes', case when v_owner then v_spent end,
      'teto', case when v_owner then v_cap end,
      'usos_hoje', case when v_access = 'teste' then coalesce(v_used, 0) end,
      'limite_usos_hoje', case when v_access = 'teste' then v_limit end);
  end if;

  -- reserva atômica: no teste, só enquanto estiver abaixo do limite do dia
  insert into ai_usage as u (business_id, day, requests, pending) values (p_business, v_day, 1, 1)
  on conflict (business_id, day) do update
     set requests = u.requests + 1, pending = u.pending + 1
   where v_access <> 'teste' or u.requests < v_limit
  returning u.requests into v_used;

  if v_used is null or (v_access = 'teste' and v_used > v_limit) then
    -- v_used > v_limit só acontece com limite 0 na primeira linha do dia: desfaz
    if v_used is not null then
      update ai_usage set requests = requests - 1, pending = greatest(pending - 1, 0)
       where business_id = p_business and day = v_day;
    end if;
    return jsonb_build_object(
      'permitido', false, 'motivo', 'USOS_HOJE', 'modo', v_access,
      'percentual', case when v_owner then v_pct end,
      'gasto_mes', case when v_owner then v_spent end,
      'teto', case when v_owner then v_cap end,
      'usos_hoje', v_limit, 'limite_usos_hoje', v_limit);
  end if;

  return jsonb_build_object(
    'permitido', true, 'motivo', null, 'modo', v_access,
    'percentual', case when v_owner then v_pct end,
    'gasto_mes', case when v_owner then v_spent end,
    'teto', case when v_owner then v_cap end,
    'usos_hoje', case when v_access = 'teste' then v_used end,
    'limite_usos_hoje', case when v_access = 'teste' then v_limit end);
end;
$$;

revoke all on function nix_usage_check(uuid) from public, anon;
grant execute on function nix_usage_check(uuid) to authenticated;


-- =====================================================================
-- PARTE 7 — Gravar custo e tokens (depois do Claude)
-- O custo entra SEMPRE (mesmo com falha no meio: o que foi gerado é cobrado).
-- p_ok = false devolve o uso reservado, mas só se houver reserva aberta
-- (pending > 0): chamar direto pelo navegador não cria usos de graça.
-- Valores com trava (custo 0–5 por chamada; tokens 0–2 milhões).
-- Devolve o percentual do mês (só para a matriz; recepção: null).
-- =====================================================================
create or replace function nix_usage_add(
  p_business    uuid,
  p_ok          boolean,
  p_cost_brl    numeric,
  p_input       int,
  p_output      int,
  p_cache_read  int,
  p_cache_write int,
  p_model       text
)
returns numeric
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_role  text;
  v_day   date;
  v_month date;
  v_cost  numeric := least(greatest(coalesce(p_cost_brl, 0), 0), 5);
  v_cap   numeric;
  v_spent numeric;
  v_rday  date;
begin
  v_role := member_role_of(p_business);
  if auth.uid() is null or coalesce(v_role in ('owner', 'reception'), false) = false then
    raise exception 'SEM_PERMISSAO';
  end if;

  v_day := nix_today(p_business);

  insert into ai_usage as u (business_id, day, cost_brl, input_tokens, output_tokens,
                             cache_read_tokens, cache_write_tokens, tokens, model)
  values (p_business, v_day, v_cost,
          least(greatest(coalesce(p_input, 0), 0), 2000000),
          least(greatest(coalesce(p_output, 0), 0), 2000000),
          least(greatest(coalesce(p_cache_read, 0), 0), 2000000),
          least(greatest(coalesce(p_cache_write, 0), 0), 2000000),
          least(greatest(coalesce(p_input, 0) + coalesce(p_output, 0)
                + coalesce(p_cache_read, 0) + coalesce(p_cache_write, 0), 0), 2000000),
          left(p_model, 60))
  on conflict (business_id, day) do update
     set cost_brl           = u.cost_brl + excluded.cost_brl,
         input_tokens       = u.input_tokens + excluded.input_tokens,
         output_tokens      = u.output_tokens + excluded.output_tokens,
         cache_read_tokens  = u.cache_read_tokens + excluded.cache_read_tokens,
         cache_write_tokens = u.cache_write_tokens + excluded.cache_write_tokens,
         tokens             = u.tokens + excluded.tokens,
         model              = coalesce(excluded.model, u.model);

  -- fecha a reserva (a do dia; se virou a meia-noite no meio, a de ontem)
  select max(u.day) into v_rday
    from ai_usage u
   where u.business_id = p_business and u.pending > 0 and u.day >= v_day - 1;
  if v_rday is not null then
    update ai_usage
       set pending  = pending - 1,
           requests = case when coalesce(p_ok, true) then requests else greatest(requests - 1, 0) end
     where business_id = p_business and day = v_rday and pending > 0;
  end if;

  if v_role <> 'owner' then
    return null;
  end if;
  v_month := date_trunc('month', v_day)::date;
  v_cap   := nix_monthly_cap(p_business);
  select coalesce(sum(u.cost_brl), 0) into v_spent
    from ai_usage u where u.business_id = p_business and u.day >= v_month and u.day <= v_day;
  return case when v_cap > 0 then round(v_spent / v_cap * 100, 1) else 100 end;
end;
$$;

revoke all on function nix_usage_add(uuid, boolean, numeric, int, int, int, int, text) from public, anon;
grant execute on function nix_usage_add(uuid, boolean, numeric, int, int, int, int, text) to authenticated;


-- =====================================================================
-- PARTE 8 — /genix: gasto do mês por espaço (só administrador)
-- reached_on = 1º dia em que o acumulado do mês chegou ao teto;
-- anormal = chegou ao teto antes do dia 10.
-- =====================================================================
create or replace function genix_nix_overview()
returns table (
  business_id uuid,
  name        text,
  slug        text,
  spent       numeric,
  cap         numeric,
  pct         numeric,
  requests    bigint,
  reached_on  date,
  anormal     boolean
)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
begin
  if not coalesce(is_platform_admin(), false) then
    raise exception 'SEM_PERMISSAO';
  end if;

  return query
  with base as (
    select b.id, b.name, b.slug, nix_today(b.id) as today, nix_monthly_cap(b.id) as cap
      from businesses b
     where exists (select 1 from ai_usage u where u.business_id = b.id and u.day >= current_date - 40)
  ),
  days as (
    select x.id, u.day, u.requests,
           sum(u.cost_brl) over (partition by x.id order by u.day) as acc,
           u.cost_brl
      from base x
      join ai_usage u on u.business_id = x.id
                     and u.day >= date_trunc('month', x.today)::date and u.day <= x.today
  )
  select x.id, x.name, x.slug,
         coalesce(sum(d.cost_brl), 0)::numeric(10,4),
         x.cap,
         case when x.cap > 0 then round(coalesce(sum(d.cost_brl), 0) / x.cap * 100, 1) else null end,
         coalesce(sum(d.requests), 0)::bigint,
         min(d.day) filter (where x.cap > 0 and d.acc >= x.cap),
         coalesce(extract(day from min(d.day) filter (where x.cap > 0 and d.acc >= x.cap)) < 10, false)
    from base x
    join days d on d.id = x.id
   group by x.id, x.name, x.slug, x.cap
   order by 6 desc nulls last, 4 desc;
end;
$$;

revoke all on function genix_nix_overview() from public, anon;
grant execute on function genix_nix_overview() to authenticated;

commit;


-- =====================================================================
-- CONFERIR (antes e depois de rodar)
-- =====================================================================
-- 1) Limites por plano (Equipe e antigo Completo: 7,50 e 3; os outros: 0):
-- select id, kind, ai_monthly_cost_brl, ai_trial_daily_uses from plans order by kind, id;
--
-- 2) Quem recebe a Nix agora (teste o teste todo):
-- select b.name, s.status, s.trial_ends_at, agent_access(b.id) as nix
--   from businesses b left join subscriptions s on s.business_id = b.id
--  where agent_access(b.id) is not null order by 2, 1;
--
-- 3) Gasto do mês por espaço (o mesmo da aba Nix do /genix):
-- select b.name, sum(u.cost_brl) as gasto, sum(u.requests) as perguntas,
--        sum(u.cache_read_tokens) as cache_lido, sum(u.input_tokens) as entrada,
--        sum(u.output_tokens) as saida,
--        round(sum(u.cost_brl) / nullif(sum(u.requests), 0), 4) as custo_medio
--   from ai_usage u join businesses b on b.id = u.business_id
--  where u.day >= date_trunc('month', current_date)
--  group by b.name order by gasto desc;
--
-- 4) TESTE DO TETO (só na sua conta de teste; troque o slug). Simula gasto
--    acima do teto lançando R$ 7,50 no dia de hoje; para desfazer, rode o
--    segundo comando.
-- update ai_usage set cost_brl = cost_brl + 7.50
--  where business_id = (select id from businesses where slug = 'SEU-SLUG') and day = current_date;
-- update ai_usage set cost_brl = greatest(cost_brl - 7.50, 0)
--  where business_id = (select id from businesses where slug = 'SEU-SLUG') and day = current_date;


-- =====================================================================
-- REVERSÃO (rodar inteira; antes, volte o código)
-- Volta o agent_access da 60 (teste só nos 3 últimos dias).
-- =====================================================================
-- begin;
-- drop function if exists genix_nix_overview();
-- drop function if exists nix_usage_add(uuid, boolean, numeric, int, int, int, int, text);
-- drop function if exists nix_usage_check(uuid);
-- drop function if exists nix_today(uuid);
-- drop function if exists nix_monthly_cap(uuid);
-- drop table if exists nix_rate;
-- alter table ai_usage drop column if exists pending;
-- alter table ai_usage drop column if exists model;
-- alter table ai_usage drop column if exists audio_seconds;
-- alter table ai_usage drop column if exists cache_write_tokens;
-- alter table ai_usage drop column if exists cache_read_tokens;
-- alter table ai_usage drop column if exists output_tokens;
-- alter table ai_usage drop column if exists input_tokens;
-- alter table ai_usage drop column if exists cost_brl;
-- alter table plans drop column if exists ai_trial_daily_uses;
-- alter table plans drop column if exists ai_monthly_cost_brl;
-- create or replace function agent_access(bid uuid) ... (copiar a PARTE 2 da migration 60)
-- commit;
