-- =====================================================================
-- GENIX AGENDA — 81: Grátis de 45 dias com o acesso do Básico
-- Rode o arquivo inteiro no SQL Editor, ANTES do merge. Só LIBERA acesso
-- (o código atual continua funcionando). Tudo em begin/commit; pode rodar
-- de novo sem erro. Pré-requisito: 80 (fix do cadastro) já rodada.
--
-- Regra (Briefing FINAL 04/12/2026):
--   • Grátis e Básico continuam planos SEPARADOS: plan_kind segue 'gratis'
--     (selo, 1 profissional, nomes, Nix). A situação de COBRANÇA passa a
--     ser lida por billing_tier (o corpo de sempre do access_tier);
--   • durante o prazo (free_ends_at > agora), o Grátis tem EXATAMENTE os
--     acessos do Básico: access_tier = 'completo' e plan_allows(bid,
--     'basico') = true. Depois do prazo: painel só consulta (59b);
--   • link público: Básico em diante, Grátis no prazo e mais 7 dias depois
--     do fim (vitrine em modo consulta); depois, página neutra (79);
--   • cadastro novo: Grátis por 45 dias (antes 90). Contas que já existem
--     NÃO mudam de data;
--   • teste do Equipe pelo botão: termina no máximo no fim do Grátis
--     (least) e só é oferecido faltando 3 dias ou mais.
-- Reversão comentada no final.
-- =====================================================================

begin;


-- =====================================================================
-- PARTE 1 — Cobrança × acesso
-- =====================================================================
-- 1.1 billing_tier: situação de cobrança (corpo do access_tier da 38)
create or replace function billing_tier(bid uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select case
    when active_plan_grant(bid) is not null then 'completo'
    else coalesce(
      (select case
                when s.status = 'active' then 'completo'
                when s.status = 'trialing' and s.trial_ends_at > now() then 'completo'
                when s.status = 'past_due' and coalesce(s.current_period_end, now()) > now() - interval '5 days' then 'completo'
                when s.status = 'canceled' and s.current_period_end > now() then 'completo'
                else 'gratis'
              end
         from subscriptions s where s.business_id = bid),
      'completo'
    )
  end;
$$;
revoke all on function billing_tier(uuid) from public, anon;
grant execute on function billing_tier(uuid) to authenticated, service_role;

-- 1.2 Grátis dentro do prazo (45 dias; contas antigas: a data delas)
create or replace function free_period_active(bid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select billing_tier(bid) = 'gratis'
     and exists (select 1 from subscriptions s where s.business_id = bid and s.free_ends_at > now());
$$;
revoke all on function free_period_active(uuid) from public, anon;
grant execute on function free_period_active(uuid) to authenticated, service_role;

-- 1.3 access_tier: acesso. Grátis no prazo = 'completo' (nível Básico)
create or replace function access_tier(bid uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select case
    when x.t = 'gratis'
         and exists (select 1 from subscriptions s where s.business_id = bid and s.free_ends_at > now())
      then 'completo'
    else x.t
  end
  from (select billing_tier(bid) as t) x;
$$;
grant execute on function access_tier(uuid) to authenticated;

-- 1.4 fim do Grátis: pela cobrança (o prazo é do Grátis)
create or replace function free_period_over(bid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select billing_tier(bid) = 'gratis'
     and coalesce((select s.free_ends_at <= now() from subscriptions s where s.business_id = bid), false);
$$;
grant execute on function free_period_over(uuid) to authenticated;

-- 1.5 plan_kind: corpo da 38 com billing_tier (o Grátis continua 'gratis')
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
      'equipe'
    )
  end;
$$;
grant execute on function plan_kind(uuid) to authenticated;

-- 1.6 plan_allows: Grátis no prazo conta como Básico (nunca acima dele)
create or replace function plan_allows(bid uuid, p_min text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select plan_rank(case when x.k = 'gratis' and free_period_active(bid) then 'basico' else x.k end)
         >= plan_rank(p_min)
  from (select plan_kind(bid) as k) x;
$$;
grant execute on function plan_allows(uuid, text) to authenticated;


-- =====================================================================
-- PARTE 2 — Caixa (políticas da 10): access_tier avaliado 1× por consulta
-- =====================================================================
drop policy if exists "matriz lanca caixa" on cash_entries;
create policy "matriz lanca caixa" on cash_entries
  for insert to authenticated
  with check (member_role_of(business_id) = 'owner' and (select access_tier(business_id)) = 'completo');

drop policy if exists "matriz altera caixa" on cash_entries;
create policy "matriz altera caixa" on cash_entries
  for update to authenticated
  using (member_role_of(business_id) = 'owner' and (select access_tier(business_id)) = 'completo');

drop policy if exists "matriz exclui caixa" on cash_entries;
create policy "matriz exclui caixa" on cash_entries
  for delete to authenticated
  using (member_role_of(business_id) = 'owner' and (select access_tier(business_id)) = 'completo');


-- =====================================================================
-- PARTE 3 — Link público: Básico em diante + Grátis no prazo e 7 dias depois
-- =====================================================================
create or replace function public_link_allowed(bid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(plan_allows(bid, 'basico'), false)
      or (billing_tier(bid) = 'gratis'
          and exists (select 1 from subscriptions s
                       where s.business_id = bid and s.free_ends_at > now() - interval '7 days'));
$$;
grant execute on function public_link_allowed(uuid) to anon, authenticated, service_role;

-- selo do Grátis pela cobrança (corpo da 79a; só muda a linha do v_tier)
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

  v_tier   := billing_tier(v_id);                          -- 81: selo só no Grátis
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
-- PARTE 4 — Teste do Equipe dentro do Grátis
-- =====================================================================
create or replace function trial_available(bid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select active_plan_grant(bid) is null
     and exists (
       select 1 from subscriptions s
        where s.business_id = bid
          and s.status = 'expired'                            -- conta nova (79b/80)
          and s.trial_started_at is null
          and s.asaas_subscription_id is null
          and s.plan_id is null
          and s.free_ends_at > now() + interval '3 days'     -- 81: faltando 3 dias ou mais
     );
$$;
revoke all on function trial_available(uuid) from public, anon;
grant execute on function trial_available(uuid) to authenticated, service_role;

create or replace function start_trial(p_business uuid)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_free timestamptz;
  v_end  timestamptz;
begin
  if not coalesce(is_business_owner(p_business), false) then raise exception 'SEM_PERMISSAO'; end if;

  select free_ends_at into v_free from subscriptions where business_id = p_business for update;
  if not trial_available(p_business) then raise exception 'TESTE_INDISPONIVEL'; end if;

  -- 81: nunca passa do fim do Grátis (e não estende o Grátis)
  v_end := least(now() + interval '15 days', v_free);

  update subscriptions
     set status           = 'trialing',
         trial_started_at = now(),
         trial_ends_at    = v_end
   where business_id = p_business;

  return json_build_object('trial_ends_at', v_end,
                           'days', ceil(extract(epoch from (v_end - now())) / 86400)::int);
end;
$$;
revoke all on function start_trial(uuid) from public, anon;
grant execute on function start_trial(uuid) to authenticated;


-- =====================================================================
-- PARTE 5 — Cadastro: Grátis de 45 dias (corpo da 80)
-- =====================================================================
alter table subscriptions alter column free_ends_at set default (now() + interval '45 days');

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

  -- 81: nasce no Grátis por 45 dias, sem teste (trial_ends_at = agora); o teste começa pelo botão
  insert into subscriptions (business_id, status, trial_ends_at, free_ends_at)
  values (v_biz, 'expired', now(), now() + interval '45 days');   -- 81: Grátis de 45 dias (trial_ends_at NOT NULL, 80)

  return json_build_object('business_id', v_biz, 'slug', v_slug);
end;
$$;

revoke all on function create_business_for_user(text, text, business_segment, text, text, text) from public, anon;
grant execute on function create_business_for_user(text, text, business_segment, text, text, text) to authenticated;

commit;


-- =====================================================================
-- CONFERÊNCIA — rode ANTES e DEPOIS
-- =====================================================================
-- 1) Por espaço. Esperado DEPOIS:
--    • assinantes e cortesias: acesso, plano, teto e próxima cobrança IGUAIS a antes;
--    • Grátis (alana, andressa, barbearia-do-leo, marilash, janubarber): cobranca = gratis,
--      acesso = completo, plano = gratis, basico = true, link = true, so_consulta = false;
--    • nenhuma data (fim_teste, fim_gratis) muda.
-- select b.slug, s.status, s.trial_ends_at::date as fim_teste, s.free_ends_at::date as fim_gratis,
--        billing_tier(b.id) as cobranca, access_tier(b.id) as acesso, plan_kind(b.id) as plano,
--        plan_allows(b.id, 'basico') as basico, plan_allows(b.id, 'profissional') as profissional,
--        free_period_over(b.id) as so_consulta, public_link_allowed(b.id) as link,
--        trial_available(b.id) as pode_testar, plan_max_professionals(b.id) as teto,
--        (billing_quote(b.id)->>'total') as proxima_cobranca
--   from businesses b left join subscriptions s on s.business_id = b.id
--  where not coalesce(b.is_demo, false) order by b.slug;
-- (ANTES da 81 as colunas cobranca, basico e profissional ainda não existem/mudam: rode sem elas)
--
-- 2) Fim do teste volta ao Grátis com acesso de Básico (não ao só consulta).
--    Teste vencido + Grátis valendo: billing_tier = gratis, access_tier = completo,
--    plan_kind = gratis, basico = true, profissional = false, so_consulta = false.
--    (Confira com a conta de teste depois que o teste dela vencer.)
-- select b.slug, s.status, s.trial_ends_at, s.free_ends_at, billing_tier(b.id), access_tier(b.id),
--        plan_kind(b.id), plan_allows(b.id,'basico'), plan_allows(b.id,'profissional'), free_period_over(b.id)
--   from businesses b join subscriptions s on s.business_id = b.id
--  where s.status = 'trialing' and s.trial_ends_at <= now() and s.free_ends_at > now();
--
-- 3) plan_allows(bid,'gratis') é sempre true (rank 0 >= 0), inclusive depois dos 45 dias:
-- select count(*) filter (where not plan_allows(b.id, 'gratis')) as deveria_ser_zero
--   from businesses b where not coalesce(b.is_demo, false);
--
-- 4) Contagens de pagantes: nenhuma função genix_* nem tela do /genix usa access_tier
--    (usam status da assinatura / plan_kind). Lista de quem ainda chama access_tier:
-- select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--  where n.nspname = 'public' and p.prosrc ilike '%access_tier%' order by 1;
--    Esperado (todas nível Básico = acesso): booking_package_due, business_is_active,
--    can_use_full_features, complete_booking, register_booking_payment, register_package_payment
--    (+ eventuais corpos antigos sobrecarregados; nenhuma genix_*).
--
-- 5) Padrão do cadastro:
-- select column_default from information_schema.columns
--  where table_name = 'subscriptions' and column_name = 'free_ends_at';   -- now() + '45 days'


-- =====================================================================
-- REVERSÃO (rodar inteira; antes, volte o código se for o caso)
-- Testes começados com a 81 (fim = least) e contas criadas com 45 dias NÃO mudam.
-- =====================================================================
-- begin;
-- create or replace function access_tier(bid uuid) returns text
-- language sql stable security definer set search_path = public
-- as $$ select billing_tier(bid); $$;               -- mesmo resultado do corpo da 38
-- create or replace function plan_allows(bid uuid, p_min text) returns boolean
-- language sql stable security definer set search_path = public
-- as $$ select plan_rank(plan_kind(bid)) >= plan_rank(p_min); $$;   -- 52a
-- create or replace function public_link_allowed(bid uuid) returns boolean
-- language sql stable security definer set search_path = public
-- as $$ select coalesce(plan_allows(bid, 'basico'), false); $$;      -- 79b
-- -- trial_available e create_business_for_user: rodar de novo a 80_fix_cadastro_gratis.sql
-- -- start_trial: rodar de novo só a função start_trial da PARTE 2 da 79a
-- alter table subscriptions alter column free_ends_at set default (now() + interval '90 days');
-- -- plan_kind, free_period_over, public_plan_info e as políticas do caixa podem ficar:
-- -- com access_tier = billing_tier elas dão o mesmo resultado de antes da 81.
-- commit;
-- =====================================================================
