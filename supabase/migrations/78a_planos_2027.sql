-- =====================================================================
-- GENIX AGENDA — 78: Planos 2027 versionados (PARTE A)
-- Rode o arquivo inteiro no SQL Editor, ANTES do merge. Só acrescenta:
-- o código atual continua funcionando com ela. Tudo em begin/commit.
-- A PARTE B (78b_planos_2027_ativar.sql) roda DEPOIS do deploy.
--
-- Regra de ouro: NENHUMA linha de plano em uso muda de preço ou de limite.
-- Quem já assina fica na linha que assinou (preço e limites dela).
--
-- O que faz:
--   • plans ganha: list_price (preço cheio, aparece riscado), sell_from /
--     sell_until (período de venda), sell_to_created_before (linha vendida
--     só a contas criadas antes dessa data) e version;
--   • linhas antigas (basico_*, profissional_*, equipe_*): vendidas até
--     31/12/2026 23:59 (SP). A data de corte das contas antigas é gravada
--     pela PARTE B, no deploy;
--   • linhas novas, INATIVAS (a PARTE B ativa):
--       <tipo>_2027l_<ciclo>  lançamento, vendido até 31/01/2027 23:59 (SP);
--                             o preço fica travado na linha (enquanto a
--                             assinatura existir);
--       <tipo>_2027_<ciclo>   cheio, vendido a partir de 01/02/2027;
--     Básico 1 profissional sem extra; Profissional 2 incluídos; Equipe 5;
--     extra 48,70/mês ou 543,49/ano (também nas cheias);
--   • plan_offer(bid): o que o espaço pode assinar agora (1 linha por
--     tipo e ciclo: a oferta que termina primeiro vem antes);
--   • billing_quote devolve list_price / list_total (preço riscado);
--   • plan_max_professionals lê a linha assinada em todos os planos
--     (null = sem teto, extras cobrados). Para as linhas antigas o
--     resultado é o mesmo de antes (Equipe sem teto; Básico/Profissional 1);
--   • troca agendada: o teto vem da linha agendada (antes: Básico/Profissional);
--   • acesso de RECEPÇÃO a partir do Profissional (antes só Equipe).
--     Acesso de profissional (staff) continua só no Equipe.
-- Reversão comentada no final.
-- =====================================================================

begin;


-- =====================================================================
-- PARTE 1 — Colunas novas em plans
-- =====================================================================
alter table plans add column if not exists list_price             numeric(10,2);
alter table plans add column if not exists sell_from              timestamptz;
alter table plans add column if not exists sell_until             timestamptz;
alter table plans add column if not exists sell_to_created_before timestamptz;
alter table plans add column if not exists version                smallint;

-- linhas antigas pagas: só ganham o fim da venda (preço e limites iguais)
update plans
   set sell_until = '2026-12-31 23:59:59.999999-03',
       version    = 2026
 where id in ('basico_mensal', 'basico_anual', 'profissional_mensal', 'profissional_anual',
              'equipe_mensal', 'equipe_anual');


-- =====================================================================
-- PARTE 2 — Linhas 2027 (nascem INATIVAS; a PARTE B ativa)
-- Anual = 7% sobre 12 × mensal. Nix: limites copiados do Equipe atual.
-- =====================================================================
insert into plans (id, name, billing_cycle, base_price, list_price, included_professionals,
                   extra_professional_price, active, kind, max_professionals, online_daily_limit,
                   sell_from, sell_until, version, ai_daily_limit, ai_trial_daily_limit)
select v.id, v.name, v.cycle, v.price, v.list, v.incl, v.extra, false, v.kind, v.maxp, null,
       v.sfrom, v.suntil, 2027,
       case when v.kind = 'equipe' then coalesce((select max(ai_daily_limit) from plans where kind = 'equipe'), 0) else 0 end,
       case when v.kind = 'equipe' then coalesce((select max(ai_trial_daily_limit) from plans where kind = 'equipe'), 0) else 0 end
  from (values
    -- lançamento (travado), vendido até 31/01/2027 23:59 (SP)
    ('basico_2027l_mensal',       'Básico mensal',         'MONTHLY',   48.70,  59.90, 1,   0.00, 'basico',       1::smallint,    null::timestamptz,               '2027-01-31 23:59:59.999999-03'::timestamptz),
    ('basico_2027l_anual',        'Básico anual',          'YEARLY',   543.49, 668.48, 1,   0.00, 'basico',       1::smallint,    null::timestamptz,               '2027-01-31 23:59:59.999999-03'::timestamptz),
    ('profissional_2027l_mensal', 'Profissional mensal',   'MONTHLY',   92.70, 119.80, 2,  48.70, 'profissional', null::smallint, null::timestamptz,               '2027-01-31 23:59:59.999999-03'::timestamptz),
    ('profissional_2027l_anual',  'Profissional anual',    'YEARLY',  1034.53,1336.97, 2, 543.49, 'profissional', null::smallint, null::timestamptz,               '2027-01-31 23:59:59.999999-03'::timestamptz),
    ('equipe_2027l_mensal',       'Equipe mensal',         'MONTHLY',  198.90, 299.50, 5,  48.70, 'equipe',       null::smallint, null::timestamptz,               '2027-01-31 23:59:59.999999-03'::timestamptz),
    ('equipe_2027l_anual',        'Equipe anual',          'YEARLY',  2219.72,3342.42, 5, 543.49, 'equipe',       null::smallint, null::timestamptz,               '2027-01-31 23:59:59.999999-03'::timestamptz),
    -- preço cheio, vendido a partir de 01/02/2027
    ('basico_2027_mensal',        'Básico mensal',         'MONTHLY',   59.90,   null, 1,   0.00, 'basico',       1::smallint,    '2027-02-01 00:00:00-03'::timestamptz, null::timestamptz),
    ('basico_2027_anual',         'Básico anual',          'YEARLY',   668.48,   null, 1,   0.00, 'basico',       1::smallint,    '2027-02-01 00:00:00-03'::timestamptz, null::timestamptz),
    ('profissional_2027_mensal',  'Profissional mensal',   'MONTHLY',  119.80,   null, 2,  48.70, 'profissional', null::smallint, '2027-02-01 00:00:00-03'::timestamptz, null::timestamptz),
    ('profissional_2027_anual',   'Profissional anual',    'YEARLY',  1336.97,   null, 2, 543.49, 'profissional', null::smallint, '2027-02-01 00:00:00-03'::timestamptz, null::timestamptz),
    ('equipe_2027_mensal',        'Equipe mensal',         'MONTHLY',  299.50,   null, 5,  48.70, 'equipe',       null::smallint, '2027-02-01 00:00:00-03'::timestamptz, null::timestamptz),
    ('equipe_2027_anual',         'Equipe anual',          'YEARLY',  3342.42,   null, 5, 543.49, 'equipe',       null::smallint, '2027-02-01 00:00:00-03'::timestamptz, null::timestamptz)
  ) as v(id, name, cycle, price, list, incl, extra, kind, maxp, sfrom, suntil)
on conflict (id) do nothing;   -- rodar de novo não sobrescreve (nem o active)


-- =====================================================================
-- PARTE 3 — Oferta do espaço: o que pode assinar agora
-- 1 linha por tipo e ciclo, ativa, no período de venda e (linha das contas
-- antigas) só para espaço criado antes do corte. Entre duas ofertas, vem a
-- que termina primeiro (antiga até 31/12 → lançamento até 31/01 → cheia).
-- p_bid nulo (visitante) ou de outro espaço = só as linhas para todos.
-- p_preview (só service_role, modo PLANS_PREVIEW local) ignora o active.
-- =====================================================================
create or replace function plan_offer(p_bid uuid default null, p_preview boolean default false)
returns json
language sql stable security definer set search_path = public
as $$
  with who as (
    select case
             when p_bid is null then null
             when coalesce(nullif(current_setting('request.jwt.claims', true), '')::json->>'role', '') = 'service_role'
               or is_business_member(p_bid) then (select created_at from businesses where id = p_bid)
           end as created_at,
           p_preview and coalesce(nullif(current_setting('request.jwt.claims', true), '')::json->>'role', '') = 'service_role' as preview
  ),
  pick as (
    select distinct on (p.kind, p.billing_cycle)
           p.id, p.name, p.kind, p.billing_cycle, p.base_price, p.list_price,
           p.included_professionals, p.extra_professional_price, p.max_professionals,
           p.sell_until, p.version, (p.sell_to_created_before is not null) as legacy
      from plans p, who
     where p.kind in ('basico', 'profissional', 'equipe')
       and (p.active or (who.preview and p.version = 2027))
       and (p.sell_from  is null or p.sell_from  <= now())
       and (p.sell_until is null or p.sell_until >  now())
       and (p.sell_to_created_before is null
            or (who.created_at is not null and who.created_at < p.sell_to_created_before))
       -- linhas sem versão (Completo 'mensal'/'anual', 'gratis') nunca entram
       and p.version is not null
     -- prévia local: as linhas 2027 primeiro (para testar no sandbox antes da PARTE B)
     order by p.kind, p.billing_cycle,
              case when who.preview then -coalesce(p.version, 0) else 0 end,
              coalesce(p.sell_until, 'infinity'::timestamptz), p.id
  )
  select coalesce(json_agg(row_to_json(pick) order by plan_rank(pick.kind), pick.billing_cycle), '[]'::json)
    from pick;
$$;
grant execute on function plan_offer(uuid, boolean) to anon, authenticated, service_role;


-- =====================================================================
-- PARTE 4 — billing_quote (corpo da 53) + preço riscado
-- list_price = preço cheio da linha (null = sem preço riscado);
-- list_total = cheio + extras (o extra não tem preço riscado).
-- =====================================================================
create or replace function billing_quote(bid uuid, p_plan text default null, p_professionals int default null, p_ref date default null)
returns json
language sql stable security definer set search_path = public
as $$
  with s as (select * from subscriptions where business_id = bid),
  r as (
    select coalesce(
      p_ref,
      (select (current_period_end at time zone 'America/Sao_Paulo')::date from s where status in ('active', 'past_due')),
      (select pending_due_date from s),
      (select (current_period_end at time zone 'America/Sao_Paulo')::date from s),
      (now() at time zone 'America/Sao_Paulo')::date
    ) as ref
  )
  select json_build_object(
    'plan',                p.id,
    'cycle',               p.billing_cycle,
    'kind',                p.kind,
    'base_price',          (pp->>'price')::numeric,
    'full_base_price',     p.base_price,
    'included',            p.included_professionals,
    'professionals',       c.n,
    'extra_professionals', greatest(c.n - p.included_professionals, 0),
    'extra_price',         p.extra_professional_price,
    'total',               (pp->>'price')::numeric + greatest(c.n - p.included_professionals, 0) * p.extra_professional_price,
    'full_total',          p.base_price + greatest(c.n - p.included_professionals, 0) * p.extra_professional_price,
    'discounted',          (pp->>'discounted')::boolean,
    'coupon_code',         pp->>'coupon_code',
    'coupon_label',        pp->>'coupon_label',
    'discount_months',     (pp->>'discount_months')::int,
    'discount_ends_on',    pp->>'discount_ends_on',
    'ref_date',            r.ref,
    'list_price',          p.list_price,                                                                       -- 78
    'list_total',          case when p.list_price is not null
                                then p.list_price + greatest(c.n - p.included_professionals, 0) * p.extra_professional_price end,
    'max_professionals',   p.max_professionals                                                                 -- 78
  )
  from plans p,
       r,
       lateral (select plan_price_for(bid, p.id, r.ref) as pp) x,
       (select coalesce(p_professionals,
                        (select count(*)::int from professionals where business_id = bid and active)) as n) c
  where p.id = coalesce(p_plan, (select coalesce(s.scheduled_plan_id, s.plan_id) from s));
$$;
-- (grants da 53 continuam: service_role; subscription_quote chama esta)


-- =====================================================================
-- PARTE 5 — Limite de profissionais pela linha assinada
-- Antes: Equipe = sem teto; outros = max_professionals da linha (ou 1).
-- Agora: com plano assinado (fora do teste e sem cortesia), o teto é o da
-- linha (null = sem teto, extras cobrados). Equipe por teste/cortesia
-- continua sem teto; cortesia Profissional sem linha = 1.
-- Linhas antigas: Equipe max null, Profissional/Básico max 1 → igual.
-- =====================================================================
create or replace function plan_max_professionals(bid uuid)
returns int
language sql stable security definer set search_path = public
as $$
  select case
    when x.k = 'gratis' then coalesce((select max_professionals from plans where id = 'gratis'), 1)
    when active_plan_grant(bid) is null and x.row_found then x.row_max
    when x.k = 'equipe' then null
    else 1
  end
  from (
    select plan_kind(bid) as k,
           exists (select 1 from subscriptions s join plans p on p.id = s.plan_id
                    where s.business_id = bid and s.status <> 'trialing' and p.kind = plan_kind(bid)) as row_found,
           (select p.max_professionals from subscriptions s join plans p on p.id = s.plan_id
             where s.business_id = bid) as row_max
  ) x;
$$;


-- =====================================================================
-- PARTE 6 — Troca agendada: teto da linha agendada (corpo da 52a)
-- =====================================================================
create or replace function enforce_free_professional_limit()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_max   int;
  v_count int;
begin
  if not new.active then return new; end if;
  if tg_op = 'UPDATE' then
    if old.active then return new; end if;                       -- já estava ativo
  end if;

  select count(*) into v_count from professionals
   where business_id = new.business_id and active and id <> new.id;

  if billing_extra_overdue(new.business_id) then
    raise exception 'EXTRA_EM_ABERTO';
  end if;

  -- 78: troca agendada para uma linha com teto (Básico; Profissional antigo = 1)
  if exists (
    select 1 from subscriptions s join plans p on p.id = s.scheduled_plan_id
     where s.business_id = new.business_id
       and p.max_professionals is not null and v_count >= p.max_professionals
  ) then
    raise exception 'TROCA_AGENDADA';
  end if;

  v_max := plan_max_professionals(new.business_id);
  if v_max is null then return new; end if;

  if v_count >= v_max then
    if plan_kind(new.business_id) = 'gratis' then
      raise exception 'LIMITE_PLANO_GRATIS';
    elsif plan_kind(new.business_id) = 'basico' then
      raise exception 'LIMITE_PLANO_BASICO';
    else
      raise exception 'LIMITE_PLANO_PROFISSIONAL';
    end if;
  end if;
  return new;
end;
$$;


-- =====================================================================
-- PARTE 7 — Acessos: recepção a partir do Profissional; staff só Equipe
-- (corpo da 28a)
-- =====================================================================
create or replace function enforce_team_access_plan()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if (tg_op = 'INSERT' or new.role is distinct from old.role) then
    if new.role = 'staff' and plan_kind(new.business_id) <> 'equipe' then
      raise exception 'PLANO_EQUIPE';
    end if;
    if new.role = 'reception' and not plan_allows(new.business_id, 'profissional') then
      raise exception 'PLANO_PROFISSIONAL';
    end if;
  end if;
  return new;
end;
$$;

commit;


-- =====================================================================
-- CONFERÊNCIA (uma consulta por vez; rode ANTES e DEPOIS e compare)
-- =====================================================================
-- 1) Linhas de plano (as antigas não podem mudar preço nem limite)
-- select id, kind, billing_cycle, base_price, list_price, included_professionals, extra_professional_price,
--        max_professionals, active, version, sell_from, sell_until, sell_to_created_before,
--        (select count(*) from subscriptions s where s.plan_id = plans.id) as assinaturas
--   from plans order by version nulls first, kind, billing_cycle;
--
-- 2) Cada espaço: plano, teto de profissionais e valor da próxima cobrança (têm que sair IGUAIS)
-- select b.slug, s.status, s.plan_id, plan_kind(b.id) as plano, plan_max_professionals(b.id) as teto,
--        (billing_quote(b.id)->>'total') as proxima_cobranca, (billing_quote(b.id)->>'discounted') as com_desconto
--   from businesses b left join subscriptions s on s.business_id = b.id
--  where not coalesce(b.is_demo, false)
--  order by b.slug;
--
-- 3) Oferta (só DEPOIS): visitante e um espaço antigo
-- select plan_offer();
-- select plan_offer('<business_id>'::uuid);   -- no SQL Editor não há membro: devolve a oferta de visitante


-- =====================================================================
-- REVERSÃO (volte o código antes; rode inteira)
-- =====================================================================
-- begin;
-- 1) Funções com o corpo anterior: cole e rode as versões de
--    28a (enforce_team_access_plan, plan_max_professionals),
--    52a (enforce_free_professional_limit) e 53 (billing_quote).
-- 2) drop function if exists plan_offer(uuid, boolean);
-- 3) delete from plans where version = 2027
--      and not exists (select 1 from subscriptions s where s.plan_id = plans.id or s.scheduled_plan_id = plans.id);
-- 4) alter table plans drop column if exists list_price, drop column if exists sell_from,
--      drop column if exists sell_until, drop column if exists sell_to_created_before, drop column if exists version;
-- commit;
-- =====================================================================
