-- =====================================================================
-- GENIX AGENDA — 79: Grátis de 90 dias + botão do teste (PARTE A)
-- Rode o arquivo inteiro no SQL Editor, ANTES do merge. Só acrescenta:
-- o código atual continua funcionando com ela e NINGUÉM perde nada.
-- Tudo em begin/commit. Pode rodar de novo sem erro.
-- A PARTE B (79b_gratis_90_dias_ativar.sql) roda DEPOIS do deploy.
--
-- O que faz:
--   • subscriptions.trial_started_at: quando o dono clicou em
--     "Acessar todas as funções grátis por 15 dias";
--   • trial_available(bid): o espaço ainda pode começar o teste?
--     (conta que nasceu sem teste, nunca testou, nunca assinou, sem cortesia).
--     Contas de antes da 79b já tiveram o teste no cadastro: não aparece;
--   • start_trial(bid): só a matriz, 1 vez por espaço. Equipe por 15 dias a
--     partir do clique; o Grátis nunca termina no meio do teste;
--   • public_link_allowed(bid): o link público (/v/slug e subdomínio) está
--     no ar? Nesta parte devolve SEMPRE true (nada muda). A PARTE B troca
--     para "a partir do Básico" (o Grátis fica sem link público);
--   • public_plan_info ganha 'link_off' (corpo da 59b + 1 campo);
--   • sitemap_vitrines(): as vitrines que vão para o Google (publicadas,
--     fora a demo e as ocultas, e com o link no ar).
-- Reversão comentada no final.
-- =====================================================================

begin;


-- =====================================================================
-- PARTE 1 — Coluna nova
-- =====================================================================
alter table subscriptions add column if not exists trial_started_at timestamptz;


-- =====================================================================
-- PARTE 2 — Teste do Equipe pelo botão
-- =====================================================================
create or replace function trial_available(bid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select active_plan_grant(bid) is null
     and exists (
       select 1 from subscriptions s
        where s.business_id = bid
          and s.status = 'expired'              -- 79b: conta nova nasce no Grátis
          and s.trial_ends_at is null           -- nunca teve teste (contas antigas têm a data)
          and s.trial_started_at is null
          and s.asaas_subscription_id is null   -- nunca assinou
          and s.plan_id is null
     );
$$;
revoke all on function trial_available(uuid) from public, anon;
grant execute on function trial_available(uuid) to authenticated, service_role;

create or replace function start_trial(p_business uuid)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_end timestamptz := now() + interval '15 days';
begin
  if not coalesce(is_business_owner(p_business), false) then raise exception 'SEM_PERMISSAO'; end if;

  -- trava a linha: dois cliques ao mesmo tempo não começam dois testes
  perform 1 from subscriptions where business_id = p_business for update;
  if not trial_available(p_business) then raise exception 'TESTE_INDISPONIVEL'; end if;

  update subscriptions
     set status           = 'trialing',
         trial_started_at = now(),
         trial_ends_at    = v_end,
         -- o Grátis nunca termina no meio do teste
         free_ends_at     = greatest(coalesce(free_ends_at, now()), v_end)
   where business_id = p_business;

  return json_build_object('trial_ends_at', v_end);
end;
$$;
revoke all on function start_trial(uuid) from public, anon;
grant execute on function start_trial(uuid) to authenticated;


-- =====================================================================
-- PARTE 3 — Link público (nesta parte: sempre no ar)
-- =====================================================================
create or replace function public_link_allowed(bid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select true;   -- 79b: plan_allows(bid, 'basico')
$$;
grant execute on function public_link_allowed(uuid) to anon, authenticated, service_role;


-- =====================================================================
-- PARTE 4 — Informações públicas (corpo da 59b) + 'link_off'
-- =====================================================================
create or replace function public_plan_info(p_slug text, p_date date default null)
returns json
language plpgsql stable security definer set search_path = public
as $$
declare
  v_id     uuid;
  v_tier   text;
  v_only   uuid;
  v_kind   text;
  v_online boolean;
begin
  select id into v_id from businesses where slug = p_slug and is_published;
  if v_id is null then return null; end if;

  v_tier   := access_tier(v_id);
  v_kind   := plan_kind(v_id);
  v_online := vitrine_online_allowed(v_id);

  if plan_max_professionals(v_id) = 1 then
    select id into v_only from professionals
     where business_id = v_id and active order by sort_order, name limit 1;
  end if;

  return json_build_object(
    'tier',                     v_tier,
    'show_badge',               v_tier = 'gratis',
    'only_professional_id',     v_only,
    'day_full',                 false,
    'blocked_professional_ids', billing_blocked_professionals(v_id),
    'kind',                     v_kind,
    'online_closed',            not v_online,             -- 59: sem agendamento online
    'card_only',                not v_online,             -- 59: vitrine = cartão de visita
    'link_off',                 not public_link_allowed(v_id)   -- 79: página neutra
  );
end;
$$;
grant execute on function public_plan_info(text, date) to anon, authenticated;


-- =====================================================================
-- PARTE 5 — Vitrines do sitemap (mesmo filtro do sitemap.ts + link no ar)
-- =====================================================================
create or replace function sitemap_vitrines()
returns table (slug text, updated_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select b.slug, b.updated_at
    from businesses b
   where b.is_published
     and not coalesce(b.is_demo, false)
     and not coalesce(b.search_hidden, false)
     and public_link_allowed(b.id)
   order by b.slug;
$$;
grant execute on function sitemap_vitrines() to anon, authenticated, service_role;

commit;


-- =====================================================================
-- CONFERÊNCIA — rode ANTES e DEPOIS desta parte; as colunas da 1ª consulta
-- precisam sair iguais (nada muda para ninguém nesta parte)
-- =====================================================================
-- select b.slug, b.created_at::date as cadastro, s.status, s.trial_ends_at::date as fim_teste,
--        s.free_ends_at::date as fim_gratis, access_tier(b.id) as acesso, plan_kind(b.id) as plano,
--        free_period_over(b.id) as so_consulta, (public_plan_info(b.slug)->>'card_only') as cartao
--   from businesses b left join subscriptions s on s.business_id = b.id
--  where not coalesce(b.is_demo, false) order by b.slug;
--
-- -- só DEPOIS: esperado link_no_ar = true e pode_testar = false para todos
-- select b.slug, public_link_allowed(b.id) as link_no_ar, trial_available(b.id) as pode_testar,
--        (public_plan_info(b.slug)->>'link_off') as link_off
--   from businesses b where not coalesce(b.is_demo, false) order by b.slug;
-- select count(*) from sitemap_vitrines();   -- igual ao número de vitrines do /sitemap.xml de hoje


-- =====================================================================
-- REVERSÃO (antes, volte o código se for o caso)
-- =====================================================================
-- begin;
-- drop function if exists sitemap_vitrines();
-- -- public_plan_info: rodar de novo a PARTE 2 da 59b_vitrine_profissional_ativar.sql
-- drop function if exists public_link_allowed(uuid);   -- só depois de voltar public_plan_info
-- drop function if exists start_trial(uuid);
-- drop function if exists trial_available(uuid);
-- alter table subscriptions drop column if exists trial_started_at;
-- commit;
-- =====================================================================
