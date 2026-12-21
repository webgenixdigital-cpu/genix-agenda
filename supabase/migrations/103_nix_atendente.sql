-- =====================================================================
-- GENIX AGENDA — 103: Nix atendente (adicional de R$ 19,90/mês), etapa 1: banco
-- Decisões do Leonardo (18/12/2026):
--   * A Nix atende o cliente final na vitrine: tira dúvidas, mostra horários
--     livres e monta um PEDIDO que o próprio cliente envia. O pedido entra
--     SEMPRE como aguardando (pending), qualquer que seja a confirmação
--     automática do espaço, e a matriz/recepção confirmam no painel.
--   * É um ADICIONAL contratável no Básico, Profissional e Equipe PAGOS
--     (Grátis e teste ficam de fora; cortesia só pela Genix). No Básico o
--     link continua cartão de visita: a Nix só manda pedidos (aguardando).
--   * Cobrança: assinatura PRÓPRIA no Asaas, só cartão, só mensal (etapa 2).
--   * Limite interno NÃO divulgado: R$ 6,00 de custo por ciclo pago. No teto
--     a Nix fica DORMENTE e volta com a renovação paga ou com uma RECARGA
--     (R$ 9,90 = +R$ 3,00 de custo, sem prazo).
--
-- O QUE ESTA MIGRATION FAZ (nada aparece na tela ainda):
--   1) addons (catálogo, só servidor) + addon_offer() (preço público);
--   2) business_addons (1 por espaço e adicional) + addon_credits (recargas);
--   3) nix_atendente_state(bid): 'ativo' | 'dormente' | 'desligado';
--   4) nix_vitrine_chats + nix_vitrine_start/check/add (conversas da vitrine,
--      sem guardar texto; custo e tokens por conversa; só service role);
--   5) bookings.via_nix + create_public_booking(..., p_nix_chat): pedido da
--      Nix sempre aguardando; no Básico com a Nix ativa usa nix_available_slots;
--   6) funções da cobrança (etapa 2): addon_cycle_open, addon_credit_paid,
--      addon_credit_refund, save_nix_atendente_enabled.
--
-- O custo da vitrine NÃO entra em ai_usage (chave business_id + day e tetos
-- da Nix do painel): fica em nix_vitrine_chats, separado.
-- Toda escrita em função usa WHERE (pg-safeupdate).
-- Aditiva; reversão no final. Rodar inteira no SQL Editor ANTES do merge.
-- O código atual (createPublicBooking com 9 parâmetros nomeados) continua
-- funcionando: os parâmetros novos têm default.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1) Catálogo de adicionais (valores internos: só servidor)
-- ---------------------------------------------------------------------
create table if not exists addons (
  code                text primary key,
  name                text not null,
  monthly_price       numeric(10,2) not null check (monthly_price > 0),
  cycle_cost_cap_brl  numeric(6,2)  not null check (cycle_cost_cap_brl >= 0),
  daily_chats         int           not null check (daily_chats >= 0),
  topup_price         numeric(10,2) not null check (topup_price > 0),
  topup_cost_brl      numeric(6,2)  not null check (topup_cost_brl > 0),
  active              boolean not null default true,
  created_at          timestamptz not null default now()
);

alter table addons enable row level security;
-- sem políticas: o teto de custo não é divulgado; preço público por addon_offer()

insert into addons (code, name, monthly_price, cycle_cost_cap_brl, daily_chats, topup_price, topup_cost_brl)
values ('nix_atendente', 'Nix atendente', 19.90, 6.00, 30, 9.90, 3.00)
on conflict (code) do nothing;

create or replace function addon_offer()
returns table (code text, name text, monthly_price numeric, topup_price numeric)
language sql stable security definer set search_path = public
as $$
  select a.code, a.name, a.monthly_price, a.topup_price
    from addons a where a.active order by a.code;
$$;
revoke all on function addon_offer() from public;
grant execute on function addon_offer() to anon, authenticated, service_role;


-- ---------------------------------------------------------------------
-- 2) Adicional de cada espaço + recargas
-- status: aguardando_pagamento (contratou, 1ª cobrança aberta) | ativo |
--         inadimplente (cobrança vencida/recusada) | cancelado (vale até
--         cancel_at) | encerrado | cortesia (Genix, sem cobrança; ciclo = mês)
-- enabled: chave da matriz em Configurações → Vitrine (nasce ligada)
-- ---------------------------------------------------------------------
create table if not exists business_addons (
  business_id            uuid not null references businesses(id) on delete cascade,
  addon                  text not null references addons(code),
  status                 text not null default 'aguardando_pagamento'
                         check (status in ('aguardando_pagamento', 'ativo', 'inadimplente',
                                           'cancelado', 'encerrado', 'cortesia')),
  enabled                boolean not null default true,
  asaas_subscription_id  text unique,
  cycle_started_at       timestamptz,
  cycle_ends_at          timestamptz,
  cycle_used_brl         numeric(10,4) not null default 0,
  cancel_at              timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  primary key (business_id, addon)
);

alter table business_addons enable row level security;
drop policy if exists "matriz ve adicionais" on business_addons;
create policy "matriz ve adicionais" on business_addons
  for select to authenticated
  using (coalesce(member_role_of(business_id) = 'owner', false) or is_platform_admin());
-- sem políticas de escrita: só funções e service role

create table if not exists addon_credits (
  id               uuid primary key default gen_random_uuid(),
  business_id      uuid not null references businesses(id) on delete cascade,
  addon            text not null references addons(code),
  price            numeric(10,2) not null,
  cost_brl         numeric(6,2)  not null check (cost_brl > 0),
  used_brl         numeric(10,4) not null default 0,
  status           text not null default 'aguardando_pagamento'
                   check (status in ('aguardando_pagamento', 'pago', 'estornado', 'cancelado')),
  asaas_payment_id text unique,
  created_at       timestamptz not null default now(),
  paid_at          timestamptz
);
create index if not exists idx_addon_credits_business on addon_credits (business_id, addon, status, paid_at);

alter table addon_credits enable row level security;
drop policy if exists "matriz ve recargas" on addon_credits;
create policy "matriz ve recargas" on addon_credits
  for select to authenticated
  using (coalesce(member_role_of(business_id) = 'owner', false) or is_platform_admin());


-- ---------------------------------------------------------------------
-- 3) Situação da Nix atendente
-- 'ativo'     = aparece na vitrine e conversa;
-- 'dormente'  = contratada, mas sem saldo no ciclo + recargas, ou cobrança
--               vencida (aparece descansando; volta com pagamento/recarga);
-- 'desligado' = sem adicional, chave desligada, plano Grátis/teste ou
--               plano abaixo do Básico.
-- Plano pago = cortesia de plano (plan_grants) ou assinatura não-teste com
-- acesso (billing_tier 'completo'); adicional em cortesia só pede o Básico.
-- ---------------------------------------------------------------------
create or replace function nix_atendente_balance(bid uuid)
returns numeric
language sql stable security definer set search_path = public
as $$
  select greatest(coalesce(a.cycle_cost_cap_brl, 0) - coalesce(ba.cycle_used_brl, 0), 0)
       + coalesce((select sum(greatest(c.cost_brl - c.used_brl, 0))
                     from addon_credits c
                    where c.business_id = bid and c.addon = 'nix_atendente' and c.status = 'pago'), 0)
    from addons a
    left join business_addons ba on ba.addon = a.code and ba.business_id = bid
   where a.code = 'nix_atendente';
$$;
revoke all on function nix_atendente_balance(uuid) from public, anon, authenticated;
grant execute on function nix_atendente_balance(uuid) to service_role;

create or replace function nix_atendente_state(bid uuid)
returns text
language plpgsql stable security definer set search_path = public
as $$
declare
  ba      business_addons;
  v_paid  boolean;
  v_month timestamptz;
begin
  select * into ba from business_addons where business_id = bid and addon = 'nix_atendente';
  if not found or not ba.enabled
     or ba.status in ('aguardando_pagamento', 'encerrado')
     or (ba.status = 'cancelado' and coalesce(ba.cancel_at, now()) <= now()) then
    return 'desligado';
  end if;

  if not coalesce(plan_allows(bid, 'basico'), false) then return 'desligado'; end if;
  if ba.status <> 'cortesia' then
    v_paid := active_plan_grant(bid) is not null
              or (billing_tier(bid) = 'completo'
                  and exists (select 1 from subscriptions s
                               where s.business_id = bid and s.status in ('active', 'past_due', 'canceled')));
    if not v_paid then return 'desligado'; end if;
  end if;

  if ba.status = 'inadimplente' then return 'dormente'; end if;
  -- rede de segurança: ciclo pago acabou há mais de 3 dias sem renovação registrada
  if ba.status = 'ativo' and ba.cycle_ends_at is not null and ba.cycle_ends_at < now() - interval '3 days' then
    return 'dormente';
  end if;

  -- cortesia: ciclo = mês-calendário no fuso do espaço (o uso de um mês anterior não conta)
  if ba.status = 'cortesia' then
    v_month := date_trunc('month', nix_today(bid))::timestamp
               at time zone coalesce((select b.timezone from businesses b where b.id = bid), 'America/Sao_Paulo');
    if ba.cycle_started_at is null or ba.cycle_started_at < v_month then
      return case when nix_atendente_balance(bid) + ba.cycle_used_brl > 0 then 'ativo' else 'dormente' end;
    end if;
  end if;

  return case when nix_atendente_balance(bid) > 0 then 'ativo' else 'dormente' end;
end;
$$;
revoke all on function nix_atendente_state(uuid) from public, anon, authenticated;
grant execute on function nix_atendente_state(uuid) to service_role;

-- a matriz lê a situação do próprio espaço (painel, etapa 4)
create or replace function my_nix_atendente()
returns json
language plpgsql stable security definer set search_path = public
as $$
declare
  v_bid uuid;
  ba    business_addons;
  a     addons;
  v_cap numeric;
begin
  select m.business_id into v_bid from business_members m where m.user_id = auth.uid() and m.role = 'owner';
  if v_bid is null then return null; end if;
  select * into a from addons where code = 'nix_atendente';
  select * into ba from business_addons where business_id = v_bid and addon = 'nix_atendente';
  v_cap := coalesce(a.cycle_cost_cap_brl, 0)
         + coalesce((select sum(c.cost_brl) from addon_credits c
                      where c.business_id = v_bid and c.addon = 'nix_atendente' and c.status = 'pago'
                        and c.used_brl < c.cost_brl), 0);
  return json_build_object(
    'status',        ba.status,
    'enabled',       coalesce(ba.enabled, false),
    'state',         nix_atendente_state(v_bid),
    'cycle_ends_at', ba.cycle_ends_at,
    'cancel_at',     ba.cancel_at,
    -- uso em % (sem R$: o teto não é divulgado)
    'used_pct',      case when v_cap > 0
                          then least(round((1 - nix_atendente_balance(v_bid) / v_cap) * 100), 100)
                          else null end
  );
end;
$$;
revoke all on function my_nix_atendente() from public, anon;
grant execute on function my_nix_atendente() to authenticated, service_role;


-- ---------------------------------------------------------------------
-- 4) Conversas da vitrine (sem texto; só contagem, custo e tokens)
-- ---------------------------------------------------------------------
create table if not exists nix_vitrine_chats (
  id                 uuid primary key default gen_random_uuid(),
  business_id        uuid not null references businesses(id) on delete cascade,
  ip_hash            text not null check (char_length(ip_hash) between 16 and 128),
  started_at         timestamptz not null default now(),
  last_at            timestamptz not null default now(),
  messages           int not null default 0,
  pending            int not null default 0,
  cost_brl           numeric(10,4) not null default 0,
  input_tokens       int not null default 0,
  output_tokens      int not null default 0,
  cache_read_tokens  int not null default 0,
  cache_write_tokens int not null default 0,
  model              text,
  booking_id         uuid references bookings(id) on delete set null
);
create index if not exists idx_nix_vitrine_chats_business on nix_vitrine_chats (business_id, started_at);
create index if not exists idx_nix_vitrine_chats_ip on nix_vitrine_chats (ip_hash, started_at);

alter table nix_vitrine_chats enable row level security;
drop policy if exists "matriz ve conversas da vitrine" on nix_vitrine_chats;
create policy "matriz ve conversas da vitrine" on nix_vitrine_chats
  for select to authenticated
  using (coalesce(member_role_of(business_id) = 'owner', false) or is_platform_admin());

-- limites técnicos (não são do plano)
--   conversa: 12 mensagens, 30 min para conversar
--   IP: 6 conversas novas e 20 mensagens por hora
--   espaço: addons.daily_chats conversas por dia (fuso do espaço)

-- Abre a conversa (depois do Turnstile, na server action)
create or replace function nix_vitrine_start(p_slug text, p_ip_hash text)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_bid   uuid;
  v_state text;
  v_daily int;
  v_count int;
  v_tz    text;
  v_id    uuid;
begin
  if p_ip_hash is null or char_length(p_ip_hash) not between 16 and 128 then
    raise exception 'DADOS_INVALIDOS';
  end if;
  select b.id, b.timezone into v_bid, v_tz from businesses b where b.slug = p_slug and b.is_published;
  if v_bid is null then return json_build_object('ok', false, 'motivo', 'DESLIGADA'); end if;

  v_state := nix_atendente_state(v_bid);
  if v_state <> 'ativo' then
    return json_build_object('ok', false, 'motivo', case when v_state = 'dormente' then 'DORMENTE' else 'DESLIGADA' end);
  end if;

  perform pg_advisory_xact_lock(hashtext('nix_vitrine:' || v_bid::text));

  select count(*) into v_count from nix_vitrine_chats
   where ip_hash = p_ip_hash and started_at > now() - interval '1 hour';
  if v_count >= 6 then return json_build_object('ok', false, 'motivo', 'LIMITE_IP'); end if;

  select a.daily_chats into v_daily from addons a where a.code = 'nix_atendente';
  select count(*) into v_count from nix_vitrine_chats
   where business_id = v_bid
     and started_at >= (nix_today(v_bid)::timestamp at time zone coalesce(v_tz, 'America/Sao_Paulo'));
  if v_count >= coalesce(v_daily, 0) then return json_build_object('ok', false, 'motivo', 'LIMITE_DIA'); end if;

  insert into nix_vitrine_chats (business_id, ip_hash) values (v_bid, p_ip_hash) returning id into v_id;
  return json_build_object('ok', true, 'chat_id', v_id);
end;
$$;
revoke all on function nix_vitrine_start(text, text) from public, anon, authenticated;
grant execute on function nix_vitrine_start(text, text) to service_role;

-- Reserva 1 mensagem antes do Claude
create or replace function nix_vitrine_check(p_chat uuid)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  c       nix_vitrine_chats;
  v_state text;
  v_count int;
begin
  select * into c from nix_vitrine_chats where id = p_chat for update;
  if not found then return json_build_object('ok', false, 'motivo', 'CONVERSA_INVALIDA'); end if;
  if c.started_at < now() - interval '30 minutes' then
    return json_build_object('ok', false, 'motivo', 'CONVERSA_EXPIRADA');
  end if;
  if c.messages >= 12 then return json_build_object('ok', false, 'motivo', 'LIMITE_CONVERSA'); end if;

  v_state := nix_atendente_state(c.business_id);
  if v_state <> 'ativo' then
    return json_build_object('ok', false, 'motivo', case when v_state = 'dormente' then 'DORMENTE' else 'DESLIGADA' end);
  end if;

  select coalesce(sum(x.messages), 0) into v_count from nix_vitrine_chats x
   where x.ip_hash = c.ip_hash and x.last_at > now() - interval '1 hour';
  if v_count >= 20 then return json_build_object('ok', false, 'motivo', 'LIMITE_IP'); end if;

  update nix_vitrine_chats
     set messages = messages + 1, pending = pending + 1, last_at = now()
   where id = c.id;
  return json_build_object('ok', true, 'business_id', c.business_id, 'messages', c.messages + 1);
end;
$$;
revoke all on function nix_vitrine_check(uuid) from public, anon, authenticated;
grant execute on function nix_vitrine_check(uuid) to service_role;

-- Grava o custo depois do Claude e desconta do ciclo e, passado o teto, das recargas
-- (mais antiga primeiro). p_ok = false devolve a mensagem reservada.
create or replace function nix_vitrine_add(
  p_chat        uuid,
  p_ok          boolean,
  p_cost_brl    numeric,
  p_input       int,
  p_output      int,
  p_cache_read  int,
  p_cache_write int,
  p_model       text
)
returns text
language plpgsql volatile security definer set search_path = public
as $$
declare
  c       nix_vitrine_chats;
  ba      business_addons;
  v_cost  numeric := least(greatest(coalesce(p_cost_brl, 0), 0), 5);
  v_cap   numeric;
  v_room  numeric;
  v_rest  numeric;
  v_take  numeric;
  v_month timestamptz;
  r       record;
begin
  select * into c from nix_vitrine_chats where id = p_chat for update;
  if not found then raise exception 'CONVERSA_INVALIDA'; end if;

  update nix_vitrine_chats
     set pending            = greatest(pending - 1, 0),
         messages           = case when coalesce(p_ok, true) or pending = 0 then messages else greatest(messages - 1, 0) end,
         cost_brl           = cost_brl + v_cost,
         input_tokens       = input_tokens + least(greatest(coalesce(p_input, 0), 0), 2000000),
         output_tokens      = output_tokens + least(greatest(coalesce(p_output, 0), 0), 2000000),
         cache_read_tokens  = cache_read_tokens + least(greatest(coalesce(p_cache_read, 0), 0), 2000000),
         cache_write_tokens = cache_write_tokens + least(greatest(coalesce(p_cache_write, 0), 0), 2000000),
         model              = coalesce(left(p_model, 60), model),
         last_at            = now()
   where id = c.id;

  if v_cost > 0 then
    select * into ba from business_addons
     where business_id = c.business_id and addon = 'nix_atendente' for update;
    if found then
      -- cortesia: vira o mês = ciclo novo
      if ba.status = 'cortesia' then
        v_month := date_trunc('month', nix_today(c.business_id))::timestamp
                   at time zone coalesce((select b.timezone from businesses b where b.id = c.business_id), 'America/Sao_Paulo');
        if ba.cycle_started_at is null or ba.cycle_started_at < v_month then
          update business_addons
             set cycle_started_at = v_month, cycle_used_brl = 0, updated_at = now()
           where business_id = ba.business_id and addon = ba.addon;
          ba.cycle_used_brl := 0;
        end if;
      end if;

      select a.cycle_cost_cap_brl into v_cap from addons a where a.code = 'nix_atendente';
      v_room := greatest(coalesce(v_cap, 0) - ba.cycle_used_brl, 0);
      v_take := least(v_room, v_cost);
      v_rest := v_cost - v_take;

      update business_addons
         set cycle_used_brl = cycle_used_brl + v_take, updated_at = now()
       where business_id = ba.business_id and addon = ba.addon;

      for r in
        select id, cost_brl - used_brl as room from addon_credits
         where business_id = c.business_id and addon = 'nix_atendente' and status = 'pago' and used_brl < cost_brl
         order by paid_at, created_at
         for update
      loop
        exit when v_rest <= 0;
        v_take := least(r.room, v_rest);
        update addon_credits set used_brl = used_brl + v_take where id = r.id;
        v_rest := v_rest - v_take;
      end loop;

      -- sobra (última conversa passou do saldo): fica no ciclo, acima do teto
      if v_rest > 0 then
        update business_addons
           set cycle_used_brl = cycle_used_brl + v_rest, updated_at = now()
         where business_id = ba.business_id and addon = ba.addon;
      end if;
    end if;
  end if;

  return nix_atendente_state(c.business_id);
end;
$$;
revoke all on function nix_vitrine_add(uuid, boolean, numeric, int, int, int, int, text) from public, anon, authenticated;
grant execute on function nix_vitrine_add(uuid, boolean, numeric, int, int, int, int, text) to service_role;


-- ---------------------------------------------------------------------
-- 5) Pedido pela Nix
-- ---------------------------------------------------------------------
alter table bookings add column if not exists via_nix boolean not null default false;

-- Horários para a Nix: os mesmos da vitrine; no Básico (cartão de visita)
-- também, quando a Nix atendente está ativa ou dormente. Só service role.
create or replace function nix_available_slots(p_slug text, p_service_id uuid, p_date date, p_professional_id uuid default null)
returns table (slot_time text, professional_ids uuid[])
language plpgsql stable security definer set search_path = public
as $$
declare
  v_id uuid;
begin
  select id into v_id from businesses where slug = p_slug and is_published;
  if v_id is null then return; end if;
  if not vitrine_online_allowed(v_id) and nix_atendente_state(v_id) = 'desligado' then return; end if;
  return query
    select g.slot_time, g.professional_ids
      from get_available_slots_52(p_slug, p_service_id, p_date, p_professional_id) g;
end;
$$;
revoke all on function nix_available_slots(text, uuid, date, uuid) from public, anon, authenticated;
grant execute on function nix_available_slots(text, uuid, date, uuid) to service_role;

-- create_public_booking: corpo da 45 + p_nix_chat.
-- Com p_nix_chat (conversa da Nix do MESMO espaço, aberta há até 2 h e ainda
-- sem pedido): horários por nix_available_slots, status sempre 'pending',
-- via_nix = true e a conversa guarda o agendamento (1 pedido por conversa).
drop function if exists create_public_booking(text, uuid, date, text, text, text, text, uuid, text);

create or replace function create_public_booking(
  p_slug             text,
  p_service_id       uuid,
  p_date             date,
  p_time             text,          -- 'HH:MM'
  p_customer_name    text,
  p_customer_phone   text,
  p_customer_notes   text default null,
  p_professional_id  uuid default null,
  p_customer_country text default '55',   -- 45: código do país (só dígitos)
  p_nix_chat         uuid default null    -- 103: pedido montado pela Nix atendente
)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  b          businesses;
  s          services;
  p          professionals;
  ids        uuid[];
  v_phone    text;
  v_country  text := coalesce(nullif(regexp_replace(coalesce(p_customer_country, ''), '\D', '', 'g'), ''), '55');
  v_name     text;
  v_start    time;
  v_end      time;
  v_id       uuid;
  v_count    int;
  v_status   booking_status := 'pending';
  v_reason   text;
  v_customer uuid;
  v_via_nix  boolean := false;
begin
  select * into b from businesses where slug = p_slug and is_published;
  if not found then raise exception 'ESTABELECIMENTO_NAO_ENCONTRADO'; end if;

  -- 103: conversa da Nix válida? (trava a linha: 1 pedido por conversa)
  if p_nix_chat is not null then
    perform 1 from nix_vitrine_chats c
     where c.id = p_nix_chat and c.business_id = b.id and c.booking_id is null
       and c.started_at > now() - interval '2 hours'
     for update;
    if not found then raise exception 'CONVERSA_INVALIDA'; end if;
    if nix_atendente_state(b.id) = 'desligado' then raise exception 'AGENDA_INDISPONIVEL'; end if;
    v_via_nix := true;
  end if;

  select * into s from services
   where id = p_service_id and business_id = b.id and active and bookable_online;
  if not found then raise exception 'SERVICO_INVALIDO'; end if;

  v_name  := trim(coalesce(p_customer_name, ''));
  -- 45: Brasil tira o 55 (12–13 dígitos); outros países tiram o próprio código
  v_phone := normalize_phone(p_customer_phone, v_country);
  if char_length(v_name) not between 2 and 80
     or not phone_is_valid(v_country, v_phone)
     or char_length(coalesce(p_customer_notes, '')) > 500 then
    raise exception 'DADOS_INVALIDOS';
  end if;

  -- limites por telefone (proteção contra robôs) — 22_protecao_vitrine
  -- trava por telefone: dois envios simultâneos não furam o limite
  perform pg_advisory_xact_lock(hashtext('public_booking:' || case when v_country = '55' then v_phone else v_country || ':' || v_phone end));

  select count(*) into v_count from bookings
   where business_id = b.id and customer_phone = v_phone and customer_phone_country = v_country
     and source = 'online' and status in ('pending', 'confirmed')
     and booking_date >= (now() at time zone b.timezone)::date;
  if v_count >= 3 then raise exception 'LIMITE_ESPACO'; end if;

  -- na plataforma toda, contando cancelados
  select count(*) into v_count from bookings
   where customer_phone = v_phone and customer_phone_country = v_country and source = 'online'
     and created_at >= now() - interval '24 hours';
  if v_count >= 5 then raise exception 'LIMITE_DIARIO'; end if;

  -- o horário ainda está livre? (mesma regra da vitrine; 103: Nix no Básico)
  if v_via_nix then
    select g.professional_ids into ids
      from nix_available_slots(p_slug, p_service_id, p_date, p_professional_id) g
     where g.slot_time = p_time;
  else
    select g.professional_ids into ids
      from get_available_slots(p_slug, p_service_id, p_date, p_professional_id) g
     where g.slot_time = p_time;
  end if;
  if ids is null then raise exception 'HORARIO_INDISPONIVEL'; end if;

  select * into p from professionals where id = ids[1];   -- "qualquer" = primeiro livre

  v_start := p_time::time;
  v_end   := v_start + make_interval(mins => s.duration_min);

  -- confirmação automática — 25_confirmacao_automatica
  -- 103: pedido da Nix fica SEMPRE aguardando (decisão de 18/12)
  if v_via_nix then
    null;
  elsif b.online_confirm_mode = 'todos' then
    v_status := 'confirmed';
    v_reason := 'todos';
  elsif b.online_confirm_mode = 'recorrentes' then
    select c.id into v_customer from customers c
     where c.business_id = b.id and c.phone_country = v_country and c.phone = v_phone;
    if v_customer is not null
       and exists (select 1 from bookings x where x.customer_id = v_customer and x.status = 'completed') then
      v_status := 'confirmed';
      v_reason := 'cliente_recorrente';
    end if;
  end if;

  begin
    insert into bookings (business_id, service_id, professional_id, service_name, price, duration_min,
      professional_name, customer_name, customer_phone, customer_phone_country, customer_notes,
      booking_date, start_time, end_time, status, source, auto_confirm_reason, via_nix)
    values (b.id, s.id, p.id, s.name, s.price, s.duration_min,
      p.name, v_name, v_phone, v_country, nullif(trim(p_customer_notes), ''),
      p_date, v_start, v_end, v_status, 'online', v_reason, v_via_nix)
    returning id into v_id;
  exception when exclusion_violation then
    -- outra pessoa pegou o horário no mesmo instante
    raise exception 'HORARIO_INDISPONIVEL';
  end;

  if v_via_nix then
    update nix_vitrine_chats set booking_id = v_id where id = p_nix_chat;
  end if;

  return json_build_object(
    'id',                v_id,
    'business_name',     b.name,
    'business_whatsapp', b.whatsapp,
    'service_name',      s.name,
    'price',             s.price,
    'duration_min',      s.duration_min,
    'professional_name', p.name,
    'date',              p_date,
    'start_time',        to_char(v_start, 'HH24:MI'),
    'end_time',          to_char(v_end, 'HH24:MI'),
    'customer_name',     v_name,
    'status',            v_status,
    'via_nix',           v_via_nix
  );
end;
$$;

revoke execute on function create_public_booking(text, uuid, date, text, text, text, text, uuid, text, uuid) from public, anon, authenticated;
grant execute on function create_public_booking(text, uuid, date, text, text, text, text, uuid, text, uuid) to service_role;


-- ---------------------------------------------------------------------
-- 6) Cobrança (usadas na etapa 2 pelo webhook; só service role) e chave
-- ---------------------------------------------------------------------
-- Cobrança do adicional paga: ciclo novo (uso zerado) até o próximo vencimento
create or replace function addon_cycle_open(p_business uuid, p_addon text, p_cycle_ends_at timestamptz, p_subscription text default null)
returns void
language plpgsql volatile security definer set search_path = public
as $$
begin
  if not exists (select 1 from addons where code = p_addon) then raise exception 'ADICIONAL_INVALIDO'; end if;
  insert into business_addons as ba (business_id, addon, status, asaas_subscription_id,
                                     cycle_started_at, cycle_ends_at, cycle_used_brl)
  values (p_business, p_addon, 'ativo', p_subscription, now(), p_cycle_ends_at, 0)
  on conflict (business_id, addon) do update
     set status                = case when ba.status = 'cancelado' then 'cancelado' else 'ativo' end,
         asaas_subscription_id = coalesce(excluded.asaas_subscription_id, ba.asaas_subscription_id),
         cycle_started_at      = now(),
         cycle_ends_at         = excluded.cycle_ends_at,
         cycle_used_brl        = 0,
         updated_at            = now();
end;
$$;
revoke all on function addon_cycle_open(uuid, text, timestamptz, text) from public, anon, authenticated;
grant execute on function addon_cycle_open(uuid, text, timestamptz, text) to service_role;

-- Recarga paga (idempotente pelo id do pagamento no Asaas)
create or replace function addon_credit_paid(p_payment text)
returns boolean
language plpgsql volatile security definer set search_path = public
as $$
begin
  update addon_credits
     set status = 'pago', paid_at = coalesce(paid_at, now())
   where asaas_payment_id = p_payment and status = 'aguardando_pagamento';
  return found;
end;
$$;
revoke all on function addon_credit_paid(text) from public, anon, authenticated;
grant execute on function addon_credit_paid(text) to service_role;

-- Recarga estornada: o que não foi usado sai do saldo
create or replace function addon_credit_refund(p_payment text)
returns boolean
language plpgsql volatile security definer set search_path = public
as $$
begin
  update addon_credits
     set status = 'estornado'
   where asaas_payment_id = p_payment and status in ('aguardando_pagamento', 'pago');
  return found;
end;
$$;
revoke all on function addon_credit_refund(text) from public, anon, authenticated;
grant execute on function addon_credit_refund(text) to service_role;

-- Chave da matriz (Configurações → Vitrine)
create or replace function save_nix_atendente_enabled(p_business uuid, p_enabled boolean)
returns void
language plpgsql volatile security definer set search_path = public
as $$
begin
  if auth.uid() is null or coalesce(member_role_of(p_business) = 'owner', false) = false then
    raise exception 'SEM_PERMISSAO';
  end if;
  update business_addons
     set enabled = coalesce(p_enabled, false), updated_at = now()
   where business_id = p_business and addon = 'nix_atendente';
  if not found then raise exception 'ADICIONAL_NAO_CONTRATADO'; end if;
end;
$$;
revoke all on function save_nix_atendente_enabled(uuid, boolean) from public, anon;
grant execute on function save_nix_atendente_enabled(uuid, boolean) to authenticated, service_role;

commit;


-- =====================================================================
-- CONFERIR (depois de rodar)
-- =====================================================================
-- select * from addons;                                                  -- 1 linha (nix_atendente)
-- select pg_get_function_identity_arguments('create_public_booking'::regproc);  -- termina com p_nix_chat uuid
-- select column_name from information_schema.columns where table_name = 'bookings' and column_name = 'via_nix';
-- select nix_atendente_state(id) from businesses limit 3;                -- 'desligado'
--
-- PILOTO (cortesia, só depois do merge da etapa 3; trocar o slug se preciso):
-- insert into business_addons (business_id, addon, status)
-- select id, 'nix_atendente', 'cortesia' from businesses where slug = '<slug do Alecrim Pet>'
-- on conflict (business_id, addon) do update set status = 'cortesia', updated_at = now();


-- =====================================================================
-- REVERTER (na ordem; o create_public_booking volta ao corpo da 45)
-- =====================================================================
-- begin;
-- drop function if exists create_public_booking(text, uuid, date, text, text, text, text, uuid, text, uuid);
-- -- (recriar create_public_booking da 45: PARTE 4 de 45_telefone_internacional.sql, com os grants)
-- drop function if exists save_nix_atendente_enabled(uuid, boolean);
-- drop function if exists addon_credit_refund(text);
-- drop function if exists addon_credit_paid(text);
-- drop function if exists addon_cycle_open(uuid, text, timestamptz, text);
-- drop function if exists nix_available_slots(text, uuid, date, uuid);
-- drop function if exists nix_vitrine_add(uuid, boolean, numeric, int, int, int, int, text);
-- drop function if exists nix_vitrine_check(uuid);
-- drop function if exists nix_vitrine_start(text, text);
-- drop function if exists my_nix_atendente();
-- drop function if exists nix_atendente_state(uuid);
-- drop function if exists nix_atendente_balance(uuid);
-- drop function if exists addon_offer();
-- drop table if exists nix_vitrine_chats;
-- drop table if exists addon_credits;
-- drop table if exists business_addons;
-- drop table if exists addons;
-- alter table bookings drop column if exists via_nix;
-- commit;
