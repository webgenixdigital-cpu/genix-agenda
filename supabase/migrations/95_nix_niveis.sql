-- =====================================================================
-- GENIX AGENDA — 95: Nix em dois níveis (Consultora × Assistente)
-- Aditiva. Rodar ANTES do merge. Pode rodar de novo sem erro. Tudo em begin/commit.
--
-- Decisão de 14/12/2026 (plano-nix-fase4-niveis-voz.md):
--   • Nix CONSULTORA (dúvidas + consultas, sem executar nada): plano Profissional;
--   • Nix ASSISTENTE (consultas + ações com confirmação + voz): plano Equipe;
--   • teste de 15 dias: Assistente nos 3 PRIMEIROS dias; do 4º ao 15º, Consultora
--     com 3 perguntas por dia (substitui “3 usos por dia o teste todo”, 82);
--   • limite DIÁRIO por espaço em todos os níveis (antes só no teste):
--     Profissional 15/dia e teto R$ 4,00/mês; Equipe 40/dia e teto R$ 12,00/mês
--     (era R$ 7,50). O teto do mês continua como rede de segurança.
--
-- O que muda:
--   • plans.ai_daily_uses (usos por dia do plano pago) e
--     plans.ai_trial_full_days (dias de Assistente no começo do teste);
--   • nix_level(bid): 'assistente' | 'consultora' | null (regra única);
--   • agent_access(bid): continua 'pago' | 'teste' | null, agora a partir do
--     nix_level (o Profissional passa a ter acesso);
--   • nix_monthly_cap(bid): teto do nível (Equipe ou Profissional);
--   • nix_daily_limit(bid): limite do dia do nível;
--   • nix_usage_check(bid): limite diário em todos os níveis e devolve `nivel`;
--   • nix_action_propose / nix_action_claim (94): ações só no nível Assistente.
--
-- Erros iguais aos de antes (o código atual continua funcionando até o merge):
-- sem acesso = PLANO_EQUIPE (o código novo mostra “a partir do Profissional”).
-- Segurança: tudo security definer com search_path fixo; as internas sem
-- grant para authenticated. Reversão comentada no final.
-- =====================================================================

begin;


-- =====================================================================
-- PARTE 1 — Limites por plano
-- =====================================================================
alter table plans add column if not exists ai_daily_uses      int not null default 0;
alter table plans add column if not exists ai_trial_full_days int not null default 0;

update plans set ai_daily_uses = 15, ai_monthly_cost_brl = 4.00
 where kind = 'profissional' and ai_daily_uses = 0;
update plans set ai_daily_uses = 40, ai_trial_full_days = 3,
       ai_monthly_cost_brl = case when ai_monthly_cost_brl in (0, 7.50) then 12.00 else ai_monthly_cost_brl end
 where kind = 'equipe' and ai_daily_uses = 0;


-- =====================================================================
-- PARTE 2 — Nível da Nix do espaço (regra única)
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
  v_kind    text;
  v_found   boolean;
  v_full    int;
begin
  -- 1) cortesia: Equipe = Assistente; Profissional = Consultora
  v_grant := active_plan_grant(bid);
  if v_grant is not null then
    return case v_grant when 'equipe' then 'assistente' when 'profissional' then 'consultora' end;
  end if;

  select s.status::text, s.trial_ends_at, s.trial_started_at, p.kind, true
    into v_status, v_trial, v_started, v_kind, v_found
    from subscriptions s left join plans p on p.id = s.plan_id
   where s.business_id = bid;

  -- 2) conta sem assinatura = sem Nix (contas de teste da Genix recebem cortesia)
  if not coalesce(v_found, false) then
    return null;
  end if;

  -- 3) teste valendo: Assistente nos primeiros dias; depois, Consultora
  if v_status = 'trialing' and v_trial > now() then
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
-- PARTE 3 — agent_access: mesmo retorno de antes ('pago' | 'teste' | null)
-- =====================================================================
create or replace function agent_access(bid uuid)
returns text
language plpgsql stable security definer set search_path = public
as $$
begin
  if nix_level(bid) is null then
    return null;
  end if;
  if active_plan_grant(bid) is null and exists (
    select 1 from subscriptions s
     where s.business_id = bid and s.status::text = 'trialing' and s.trial_ends_at > now()
  ) then
    return 'teste';
  end if;
  return 'pago';
end;
$$;

revoke all on function agent_access(uuid) from public, anon, authenticated;
grant execute on function agent_access(uuid) to service_role;


-- =====================================================================
-- PARTE 4 — Teto do mês e limite do dia (internas)
-- =====================================================================
create or replace function nix_monthly_cap(bid uuid)
returns numeric
language plpgsql stable security definer set search_path = public
as $$
declare
  v_level text := nix_level(bid);
  v_kind  text;
  v_cap   numeric;
begin
  -- sem nível (ex.: plano caiu): o teto do Equipe, para o /genix continuar mostrando o gasto
  v_kind := case when v_level = 'consultora' then 'profissional' else 'equipe' end;
  if active_plan_grant(bid) is null then
    select p.ai_monthly_cost_brl into v_cap
      from subscriptions s join plans p on p.id = s.plan_id
     where s.business_id = bid and p.kind = v_kind and s.status::text <> 'trialing';
  end if;
  if v_cap is null then
    select max(p.ai_monthly_cost_brl) into v_cap from plans p where p.kind = v_kind;
  end if;
  return coalesce(v_cap, 0);
end;
$$;

revoke all on function nix_monthly_cap(uuid) from public, anon, authenticated;
grant execute on function nix_monthly_cap(uuid) to service_role;

create or replace function nix_daily_limit(bid uuid)
returns int
language plpgsql stable security definer set search_path = public
as $$
declare
  v_level text := nix_level(bid);
  v_kind  text;
  v_limit int;
begin
  if v_level is null then
    return 0;
  end if;
  v_kind := case v_level when 'assistente' then 'equipe' else 'profissional' end;

  if agent_access(bid) = 'teste' then
    -- teste: dias de Assistente = limite do Equipe; depois, os usos do teste (82)
    if v_level = 'assistente' then
      select max(p.ai_daily_uses) into v_limit from plans p where p.kind = 'equipe';
    else
      select max(p.ai_trial_daily_uses) into v_limit from plans p where p.kind = 'equipe';
    end if;
    return coalesce(v_limit, 0);
  end if;

  if active_plan_grant(bid) is null then
    select p.ai_daily_uses into v_limit
      from subscriptions s join plans p on p.id = s.plan_id
     where s.business_id = bid and p.kind = v_kind;
  end if;
  if v_limit is null or v_limit <= 0 then
    select max(p.ai_daily_uses) into v_limit from plans p where p.kind = v_kind;
  end if;
  return coalesce(v_limit, 0);
end;
$$;

revoke all on function nix_daily_limit(uuid) from public, anon, authenticated;
grant execute on function nix_daily_limit(uuid) to service_role;


-- =====================================================================
-- PARTE 5 — Conferir e reservar 1 uso (antes de chamar o Claude)
-- Igual à 82, com o limite do dia em todos os níveis e o campo `nivel`.
-- Devolve jsonb:
--   permitido, motivo (null | 'TETO' | 'USOS_HOJE'), modo ('pago' | 'teste'),
--   nivel ('assistente' | 'consultora'),
--   percentual, gasto_mes, teto (só para a matriz; recepção recebe null),
--   usos_hoje, limite_usos_hoje
-- Erros: SEM_PERMISSAO, PLANO_EQUIPE (= sem Nix neste plano), LIMITE_MINUTO
-- =====================================================================
create or replace function nix_usage_check(p_business uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_role   text;
  v_access text;
  v_level  text;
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

  v_level  := nix_level(p_business);
  v_access := agent_access(p_business);
  if v_level is null or v_access is null then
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
  v_limit := nix_daily_limit(p_business);

  select coalesce(sum(u.cost_brl), 0) into v_spent
    from ai_usage u
   where u.business_id = p_business and u.day >= v_month and u.day <= v_day;

  v_pct := case when v_cap > 0 then round(v_spent / v_cap * 100, 1) else 100 end;

  -- teto do mês atingido: pausa até o dia 1º (nada é reservado)
  if v_cap <= 0 or v_spent >= v_cap then
    select coalesce(u.requests, 0) into v_used
      from ai_usage u where u.business_id = p_business and u.day = v_day;
    return jsonb_build_object(
      'permitido', false, 'motivo', 'TETO', 'modo', v_access, 'nivel', v_level,
      'percentual', case when v_owner then v_pct end,
      'gasto_mes', case when v_owner then v_spent end,
      'teto', case when v_owner then v_cap end,
      'usos_hoje', coalesce(v_used, 0), 'limite_usos_hoje', v_limit);
  end if;

  -- reserva atômica, só enquanto estiver abaixo do limite do dia
  insert into ai_usage as u (business_id, day, requests, pending) values (p_business, v_day, 1, 1)
  on conflict (business_id, day) do update
     set requests = u.requests + 1, pending = u.pending + 1
   where u.requests < v_limit
  returning u.requests into v_used;

  if v_used is null or v_used > v_limit then
    -- v_used > v_limit só acontece com limite 0 na primeira linha do dia: desfaz
    if v_used is not null then
      update ai_usage set requests = requests - 1, pending = greatest(pending - 1, 0)
       where business_id = p_business and day = v_day;
    end if;
    return jsonb_build_object(
      'permitido', false, 'motivo', 'USOS_HOJE', 'modo', v_access, 'nivel', v_level,
      'percentual', case when v_owner then v_pct end,
      'gasto_mes', case when v_owner then v_spent end,
      'teto', case when v_owner then v_cap end,
      'usos_hoje', v_limit, 'limite_usos_hoje', v_limit);
  end if;

  return jsonb_build_object(
    'permitido', true, 'motivo', null, 'modo', v_access, 'nivel', v_level,
    'percentual', case when v_owner then v_pct end,
    'gasto_mes', case when v_owner then v_spent end,
    'teto', case when v_owner then v_cap end,
    'usos_hoje', v_used, 'limite_usos_hoje', v_limit);
end;
$$;

revoke all on function nix_usage_check(uuid) from public, anon;
grant execute on function nix_usage_check(uuid) to authenticated;


-- =====================================================================
-- PARTE 6 — Ações (94) só no nível Assistente
-- Mesmas funções da 94; só muda a conferência de acesso.
-- =====================================================================
create or replace function nix_action_propose(
  p_business   uuid,
  p_tool       text,
  p_payload    jsonb,
  p_summary    text,
  p_risk       smallint,
  p_nonce_hash text
)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid  uuid := auth.uid();
  v_open int;
  v_id   uuid;
  v_exp  timestamptz := now() + interval '5 minutes';
  g      record;
begin
  -- só a MATRIZ age pela Nix (recepção: dúvidas e consultas; decisão de 07/12)
  if v_uid is null or coalesce(member_role_of(p_business) = 'owner', false) = false then
    raise exception 'SEM_PERMISSAO';
  end if;
  -- 95: ações só no nível Assistente (Equipe e os primeiros dias do teste)
  if coalesce(nix_level(p_business) = 'assistente', false) = false then
    raise exception 'PLANO_EQUIPE';
  end if;

  -- as vencidas desta pessoa deixam de contar (e ficam registradas)
  for g in
    update nix_pending_actions
       set status = 'expirada', decided_at = now()
     where user_id = v_uid and status = 'pendente' and expires_at <= now()
    returning id, business_id, tool, summary
  loop
    perform nix_audit(g.business_id, g.id, g.tool, 'expirada', g.summary);
  end loop;

  select count(*) into v_open
    from nix_pending_actions
   where user_id = v_uid and status = 'pendente';
  if v_open >= 3 then
    raise exception 'LIMITE_PENDENTES';
  end if;

  insert into nix_pending_actions (business_id, user_id, tool, payload, summary, risk, nonce_hash, expires_at)
  values (p_business, v_uid, p_tool, p_payload, p_summary, p_risk, p_nonce_hash, v_exp)
  returning id into v_id;

  perform nix_audit(p_business, v_id, p_tool, 'proposta', p_summary);
  return jsonb_build_object('id', v_id, 'expires_at', v_exp);
end;
$$;

revoke all on function nix_action_propose(uuid, text, jsonb, text, smallint, text) from public, anon;
grant execute on function nix_action_propose(uuid, text, jsonb, text, smallint, text) to authenticated;

create or replace function nix_action_claim(p_id uuid, p_nonce_hash text)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  r     nix_pending_actions%rowtype;
begin
  if v_uid is null then
    raise exception 'SEM_PERMISSAO';
  end if;

  update nix_pending_actions a
     set status = 'executando', decided_at = now()
   where a.id = p_id
     and a.user_id = v_uid
     and a.status = 'pendente'
     and a.expires_at > now()
     and a.nonce_hash = p_nonce_hash
     and member_role_of(a.business_id) = 'owner'
     and nix_level(a.business_id) = 'assistente'
  returning a.* into r;

  if r.id is not null then
    return jsonb_build_object('business_id', r.business_id, 'tool', r.tool, 'payload', r.payload, 'summary', r.summary);
  end if;

  -- não deu: devolve o motivo (sem exceção, para não desfazer o registro da vencida)
  -- e sem revelar ação de outra pessoa
  select * into r from nix_pending_actions a where a.id = p_id and a.user_id = v_uid;
  if r.id is null then
    return jsonb_build_object('erro', 'NAO_ENCONTRADA');
  end if;
  if r.status <> 'pendente' then
    return jsonb_build_object('erro', 'JA_DECIDIDA');
  end if;
  if r.expires_at <= now() then
    update nix_pending_actions set status = 'expirada', decided_at = now() where id = r.id and status = 'pendente';
    perform nix_audit(r.business_id, r.id, r.tool, 'expirada', r.summary);
    return jsonb_build_object('erro', 'VENCIDA');
  end if;
  if r.nonce_hash <> p_nonce_hash then
    return jsonb_build_object('erro', 'CODIGO_INVALIDO');
  end if;
  return jsonb_build_object('erro', 'SEM_PERMISSAO');
end;
$$;

revoke all on function nix_action_claim(uuid, text) from public, anon;
grant execute on function nix_action_claim(uuid, text) to authenticated;

commit;


-- =====================================================================
-- Conferir depois de rodar:
-- select id, kind, ai_daily_uses, ai_monthly_cost_brl, ai_trial_daily_uses, ai_trial_full_days
--   from plans order by kind, id;
-- select b.slug, plan_kind(b.id) as plano, nix_level(b.id) as nivel, agent_access(b.id) as modo,
--        nix_daily_limit(b.id) as por_dia, nix_monthly_cap(b.id) as teto
--   from businesses b where nix_level(b.id) is not null order by 3, 1;
--
-- REVERSÃO (volta à regra da 82 + 94: Nix só no Equipe, teste todo com 3/dia):
-- rodar de novo as PARTES 4, 5 e 6 da 82 e as PARTES 3 e 4 da 94; depois
--   update plans set ai_monthly_cost_brl = 7.50 where kind = 'equipe';
--   update plans set ai_monthly_cost_brl = 0 where kind = 'profissional';
--   drop function if exists nix_daily_limit(uuid);
--   drop function if exists nix_level(uuid);
--   alter table plans drop column if exists ai_daily_uses;
--   alter table plans drop column if exists ai_trial_full_days;
-- =====================================================================
