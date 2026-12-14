-- =====================================================================
-- GENIX AGENDA — 96: 21 dias grátis = 14 dias no Básico + 7 dias no Equipe
-- Rode o arquivo inteiro no SQL Editor, ANTES do merge. Tudo em begin/commit;
-- pode rodar de novo sem erro. Não mexe em dados de contas que já existem.
--
-- Regra (Leonardo, 14/12/2026):
--   • cadastro novo: 21 dias grátis. Os 14 PRIMEIROS no Grátis com as funções
--     do Básico (o caminho da 81) e os dias 15 a 21 no teste do Equipe, que
--     começa SOZINHO (sem botão): subscriptions.trial_scheduled_at = cadastro
--     + 14 dias; um relógio do pg_cron (a cada 10 min) liga o teste nessa hora,
--     até o fim do Grátis (dia 21). Depois, só consulta (como hoje);
--   • a Nix segue a 95: Assistente nos 3 primeiros dias do teste (dias 15 a
--     17, desde trial_started_at) e Consultora nos dias 18 a 21;
--   • assinou antes do fim: a 1ª cobrança vence no dia da assinatura (código)
--     e, quando ela é PAGA, o webhook chama end_free_period: o Grátis, o teste
--     e o teste agendado acabam na hora (o plano pago vale desde a assinatura);
--   • ANTECIPAR: nos dias 1 a 14, o dono pode antecipar o Equipe pelo botão
--     (start_trial): 7 dias a partir do toque, e os dias do Básico que faltavam
--     são perdidos (o Grátis termina junto com o teste);
--   • contas que já existem mantêm as datas delas. Quem ainda não testou
--     testa o Equipe pelo botão por 7 dias (antes 15).
-- Reversão comentada no final.
-- =====================================================================

begin;


-- =====================================================================
-- PARTE 1 — Cadastro: 14 dias no Básico, depois 7 no Equipe (21 no total)
-- =====================================================================
-- quando o teste do Equipe agendado começa (null = sem teste agendado)
alter table subscriptions add column if not exists trial_scheduled_at timestamptz;

alter table subscriptions alter column free_ends_at set default (now() + interval '21 days');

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

  -- 96: nasce no Grátis com as funções do Básico (status 'expired', como na 81) e com o teste
  -- do Equipe agendado para o dia 15 (start_scheduled_trials liga; vai até o dia 21)
  insert into subscriptions (business_id, status, trial_ends_at, free_ends_at, trial_scheduled_at)
  values (v_biz, 'expired', now(), now() + interval '21 days', now() + interval '14 days');

  return json_build_object('business_id', v_biz, 'slug', v_slug);
end;
$$;

revoke all on function create_business_for_user(text, text, business_segment, text, text, text) from public, anon;
grant execute on function create_business_for_user(text, text, business_segment, text, text, text) to authenticated;


-- =====================================================================
-- PARTE 2 — Botão do teste: antecipar (conta nova) ou começar (conta antiga), 7 dias
-- =====================================================================
create or replace function trial_available(bid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select active_plan_grant(bid) is null
     and exists (
       select 1 from subscriptions s
        where s.business_id = bid
          and s.status = 'expired'                            -- conta no Grátis (79b/80)
          and s.trial_started_at is null
          and s.asaas_subscription_id is null
          and s.plan_id is null
          and (
                -- 96: conta nova com o teste agendado ainda no futuro = pode ANTECIPAR
                s.trial_scheduled_at > now()
                -- contas antigas (sem agendamento): botão até faltarem 3 dias (81)
             or (s.trial_scheduled_at is null and s.free_ends_at > now() + interval '3 days')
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
  v_free  timestamptz;
  v_sched timestamptz;
  v_end   timestamptz;
begin
  if not coalesce(is_business_owner(p_business), false) then raise exception 'SEM_PERMISSAO'; end if;

  select free_ends_at, trial_scheduled_at into v_free, v_sched
    from subscriptions where business_id = p_business for update;
  if not trial_available(p_business) then raise exception 'TESTE_INDISPONIVEL'; end if;

  if v_sched is not null then
    -- 96: ANTECIPAR (conta nova): 7 dias do Equipe a partir de agora; os dias do Básico que
    -- faltavam são perdidos: o Grátis passa a terminar junto com o teste
    v_end := now() + interval '7 days';
    update subscriptions
       set status             = 'trialing',
           trial_started_at   = now(),
           trial_ends_at      = v_end,
           free_ends_at       = v_end,
           trial_scheduled_at = null
     where business_id = p_business;
  else
    -- conta antiga: 7 dias (antes 15); nunca passa do fim do Grátis (81)
    v_end := least(now() + interval '7 days', v_free);
    update subscriptions
       set status           = 'trialing',
           trial_started_at = now(),
           trial_ends_at    = v_end
     where business_id = p_business;
  end if;

  return json_build_object('trial_ends_at', v_end,
                           'days', ceil(extract(epoch from (v_end - now())) / 86400)::int);
end;
$$;
revoke all on function start_trial(uuid) from public, anon;
grant execute on function start_trial(uuid) to authenticated;


-- =====================================================================
-- PARTE 3 — Teste agendado: liga o Equipe no dia 15 (relógio do pg_cron)
-- =====================================================================
-- Só contas no Grátis (expired), sem teste começado, sem assinatura no Asaas, sem plano e
-- sem cortesia. O teste vai até o fim do Grátis (dia 21). Devolve quantas contas ligou.
create or replace function start_scheduled_trials()
returns int
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_n int;
begin
  update subscriptions s
     set status             = 'trialing',
         trial_started_at   = now(),
         trial_ends_at      = least(now() + interval '7 days', s.free_ends_at),
         trial_scheduled_at = null
   where s.trial_scheduled_at <= now()
     and s.status = 'expired'
     and s.trial_started_at is null
     and s.asaas_subscription_id is null
     and s.plan_id is null
     and s.free_ends_at > now()
     and active_plan_grant(s.business_id) is null;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function start_scheduled_trials() from public, anon, authenticated;
grant execute on function start_scheduled_trials() to service_role;

-- relógio a cada 10 min (cron.schedule com o mesmo nome atualiza o job)
select cron.schedule('teste-equipe-agendado', '*/10 * * * *', $cron$ select public.start_scheduled_trials() $cron$);


-- =====================================================================
-- PARTE 4 — Assinou antes do fim: a 1ª cobrança paga encerra o grátis
-- =====================================================================
-- Chamada pelo webhook do Asaas (service role) a cada cobrança paga.
-- Só age se ainda houver Grátis, teste ou teste agendado; depois não faz nada.
-- Devolve true quando encerrou algo.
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
         trial_scheduled_at = null
   where business_id = bid
     and (trial_ends_at > now() or free_ends_at > now() or trial_scheduled_at is not null);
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
-- 1) Padrão do cadastro e relógio:
-- select column_default from information_schema.columns
--  where table_name = 'subscriptions' and column_name = 'free_ends_at';   -- now() + '21 days'
-- select jobname, schedule, active from cron.job where jobname = 'teste-equipe-agendado';  -- */10, true
--
-- 2) Conta nova (crie uma de teste com um e-mail seu). Esperado nos dias 1 a 14:
--    status = expired, fim_gratis = cadastro + 21, teste_agendado = cadastro + 14,
--    cobranca = gratis, acesso = completo, basico = true, profissional = false, pode_testar = true (antecipar).
--    A partir do dia 15 (até 10 min depois): status = trialing, fim_teste = cadastro + 21,
--    profissional = true, nivel_nix = assistente (3 dias), depois consultora.
-- select b.slug, b.created_at::date, s.status, s.trial_scheduled_at, s.trial_started_at, s.trial_ends_at,
--        s.free_ends_at, billing_tier(b.id) as cobranca, access_tier(b.id) as acesso,
--        plan_allows(b.id, 'basico') as basico, plan_allows(b.id, 'profissional') as profissional,
--        trial_available(b.id) as pode_testar, nix_level(b.id) as nivel_nix
--   from businesses b join subscriptions s on s.business_id = b.id
--  order by b.created_at desc limit 5;
--
-- 3) Contas que já existem: nenhuma data muda (compare com o resultado de antes).
-- select b.slug, s.status, s.trial_ends_at::date, s.free_ends_at::date, s.trial_scheduled_at
--   from businesses b join subscriptions s on s.business_id = b.id
--  where not coalesce(b.is_demo, false) order by b.slug;
--
-- 4) As funções novas só para o servidor (as duas = false):
-- select has_function_privilege('authenticated', 'end_free_period(uuid)', 'execute'),
--        has_function_privilege('authenticated', 'start_scheduled_trials()', 'execute');


-- =====================================================================
-- REVERSÃO (rodar inteira; antes, volte o código se for o caso)
-- Contas criadas com a 96 mantêm as datas delas (o teste agendado não liga mais).
-- =====================================================================
-- begin;
-- select cron.unschedule('teste-equipe-agendado');
-- alter table subscriptions alter column free_ends_at set default (now() + interval '45 days');
-- -- create_business_for_user, trial_available e start_trial: rodar de novo as PARTES 4 e 5 da 81
-- drop function if exists end_free_period(uuid);
-- drop function if exists start_scheduled_trials();
-- -- a coluna trial_scheduled_at pode ficar (sem uso)
-- commit;
