-- =====================================================================
-- 108 — Leva e traz sempre somado à parte (nicho banho e tosa)
--
-- Decisão do Leonardo (29/12/2026), substitui a de 08/12 (86, “já vem no
-- preço”):
--   * PACOTE com leva e traz fixo: total = serviços + leva e traz. Entra só
--     o que for usado: a taxa de cada visita marcada ou feita (ida, volta ou
--     ida e volta) + a previsão das visitas ainda sem data. Mudou, tirou ou
--     cancelou o leva e traz de uma visita: o total do pacote acompanha.
--   * AVULSO (serviço, combo ou visita de pacote sem leva e traz fixo):
--     continua na comanda do dia, no Concluir (92).
--   * O que não for pago aparece no “Em aberto” da ficha.
--   * Sem taxa = isento (R$ 0,00).
--
-- Como fica: customer_packages.price passa a ser o TOTAL do pacote e
-- transport_total é a parte do leva e traz somada nele (preço dos serviços =
-- price − transport_total). Por isso venda, pagamento, pendências, fatura do
-- tutor, renovação e caixa seguem com as mesmas funções. No caixa, a parte do
-- leva e traz continua separada na categoria “Leva e traz” (86).
--
-- PARTE 1  bookings.transport_in_package: o leva e traz desta visita está no
--          total do pacote (não cobra de novo no Concluir)
-- PARTE 2  package_transport_refresh + gatilhos: total sempre atualizado.
--          Nunca baixa do que já foi pago (devolução é combinada fora).
-- PARTE 3  set_package_transport e renovação (cópias da 86)
-- PARTE 4  Concluir e desconto (cópias da 92), pacote a receber (72)
-- PARTE 5  Em aberto da ficha (cópia da 92) sem a data de corte da 91
-- PARTE 6  edit_customer_package (cópia da 74): preço editado = serviços
-- PARTE 7  Pacotes já vendidos (com cópia de segurança em backup.*_108)
--
-- Rodar inteira, ANTES do merge. Reversão no final.
-- =====================================================================

begin;

-- =====================================================================
-- PARTE 1 — A visita sabe se o leva e traz dela está no total do pacote
-- =====================================================================
alter table bookings add column if not exists transport_in_package boolean not null default false;

create or replace function booking_package_transport_fill()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  cp customer_packages;
begin
  new.transport_in_package := false;
  if new.customer_package_id is null then return new; end if;
  select * into cp from customer_packages where id = new.customer_package_id;
  if not found or cp.transport = 'nenhum' then return new; end if;
  new.transport_in_package := true;
  if new.transport = 'nenhum' and new.status in ('pending', 'confirmed') then
    new.transport := cp.transport;
    new.transport_fee := cp.transport_fee;
  end if;
  return new;
end;
$$;

-- a marca não muda pela tela: só pela venda/“Leva e traz fixo” ou quando a visita entra/sai do pacote
create or replace function guard_booking_transport_package()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.customer_package_id is distinct from old.customer_package_id then
    new.transport_in_package := new.customer_package_id is not null and exists (
      select 1 from customer_packages cp where cp.id = new.customer_package_id and cp.transport <> 'nenhum');
  elsif new.transport_in_package is distinct from old.transport_in_package
        and coalesce(current_setting('genix.transport_package', true), '') <> '1' then
    new.transport_in_package := old.transport_in_package;
  end if;
  return new;
end;
$$;
revoke all on function guard_booking_transport_package() from public, anon, authenticated;

-- visitas que já existem (antes de ligar os gatilhos)
drop trigger if exists trg_guard_booking_transport_package on bookings;
update bookings b set transport_in_package = true
  from customer_packages cp
 where cp.id = b.customer_package_id and cp.transport <> 'nenhum' and not b.transport_in_package;

create trigger trg_guard_booking_transport_package
before update of transport_in_package, customer_package_id on bookings
for each row execute function guard_booking_transport_package();


-- =====================================================================
-- PARTE 2 — Total do pacote = serviços + leva e traz usado ou previsto
-- =====================================================================
create or replace function package_transport_refresh(p_package uuid)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  cp      customer_packages;
  v_serv  numeric;
  v_total numeric;
  v_rest  int := 0;
  v_paid  numeric;
  v_flag  text := coalesce(current_setting('genix.payment_edit', true), '');
begin
  if p_package is null then return; end if;
  -- quase todo pacote não tem leva e traz: sai sem travar a linha
  if not exists (select 1 from customer_packages where id = p_package and status <> 'cancelled'
                    and (transport <> 'nenhum' or transport_total > 0)) then
    return;
  end if;
  select * into cp from customer_packages where id = p_package for update;
  v_serv := cp.price - cp.transport_total;

  -- visitas marcadas ou feitas
  select coalesce(sum(greatest(b.transport_fee - coalesce(b.transport_discount, 0), 0)), 0) into v_total
    from bookings b
   where b.customer_package_id = cp.id and b.transport_in_package
     and b.transport <> 'nenhum' and b.status in ('pending', 'confirmed', 'completed');

  -- previsão das visitas ainda sem data (pacote vencido não prevê mais nada)
  if cp.transport <> 'nenhum' and cp.transport_fee > 0
     and (cp.expires_at is null or cp.expires_at >= (now() at time zone 'America/Sao_Paulo')::date) then
    select greatest(coalesce(max(i.sessions_total - package_item_used(i.id, null)), 0), 0) into v_rest
      from customer_package_items i where i.customer_package_id = cp.id;
    v_total := v_total + v_rest * cp.transport_fee;
  end if;

  -- nunca abaixo do que já entrou no caixa
  v_paid  := package_paid_total(cp.id);
  v_total := greatest(v_total, v_paid - v_serv);
  if v_total = cp.transport_total then return; end if;

  perform set_config('genix.payment_edit', '1', true);
  update customer_packages
     set price = v_serv + v_total, transport_total = v_total, amount_paid = v_paid,
         payment_status = case
           when v_paid < v_serv + v_total then 'pending'
           when cp.payment_status is null then null
           else 'paid' end
   where id = cp.id;
  perform set_config('genix.payment_edit', v_flag, true);
end;
$$;
revoke all on function package_transport_refresh(uuid) from public, anon, authenticated;

create or replace function package_transport_refresh_trg()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_old uuid;
  v_new uuid;
begin
  if tg_table_name = 'booking_items' then
    if tg_op <> 'INSERT' then
      select customer_package_id into v_old from customer_package_items where id = old.customer_package_item_id;
    end if;
    if tg_op <> 'DELETE' then
      select customer_package_id into v_new from customer_package_items where id = new.customer_package_item_id;
    end if;
  else   -- bookings, customer_package_items, customer_package_usages
    if tg_op <> 'INSERT' then v_old := old.customer_package_id; end if;
    if tg_op <> 'DELETE' then v_new := new.customer_package_id; end if;
  end if;
  perform package_transport_refresh(v_new);
  if v_old is distinct from v_new then perform package_transport_refresh(v_old); end if;
  return null;
end;
$$;
revoke all on function package_transport_refresh_trg() from public, anon, authenticated;

drop trigger if exists trg_zz_package_transport_refresh on bookings;
create trigger trg_zz_package_transport_refresh
after insert or delete or update of status, transport, transport_fee, transport_discount, transport_in_package, customer_package_id
on bookings for each row execute function package_transport_refresh_trg();

drop trigger if exists trg_zz_package_transport_refresh on booking_items;
create trigger trg_zz_package_transport_refresh
after insert or delete or update of customer_package_item_id
on booking_items for each row execute function package_transport_refresh_trg();

drop trigger if exists trg_zz_package_transport_refresh on customer_package_items;
create trigger trg_zz_package_transport_refresh
after insert or delete or update of sessions_total
on customer_package_items for each row execute function package_transport_refresh_trg();

drop trigger if exists trg_zz_package_transport_refresh on customer_package_usages;
create trigger trg_zz_package_transport_refresh
after insert or delete or update of reverted_at
on customer_package_usages for each row execute function package_transport_refresh_trg();

-- 86: zerava o leva e traz quando ele passava do preço; agora ele é somado
drop trigger if exists trg_customer_package_transport_price on customer_packages;
drop function if exists customer_package_transport_price();


-- =====================================================================
-- PARTE 3 — Leva e traz fixo do pacote (p_total é aceito e ignorado) e renovação
-- =====================================================================
create or replace function customer_package_transport_inherit()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  old_cp customer_packages;
begin
  new.transport := 'nenhum';
  new.transport_fee := 0;
  new.transport_total := 0;
  if new.renewed_from is not null then
    select * into old_cp from customer_packages where id = new.renewed_from;
    if found and old_cp.transport <> 'nenhum' then
      new.transport := old_cp.transport;
      new.transport_fee := old_cp.transport_fee;
    end if;
  end if;
  return new;
end;
$$;

create or replace function set_package_transport(p_package uuid, p_transport text, p_fee numeric, p_total numeric)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  cp       customer_packages;
  v_role   text;
  v_today  date;
  v_fee    numeric := case when p_transport = 'nenhum' then 0 else round(coalesce(p_fee, 0), 2) end;
  v_total  numeric;
  v_price  numeric;
  v_n      int := 0;
  v_kept   int := 0;
  b        record;
begin
  select * into cp from customer_packages where id = p_package for update;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  v_role := member_role_of(cp.business_id);
  if coalesce(v_role in ('owner', 'reception'), false) = false then raise exception 'SEM_PERMISSAO'; end if;
  if not plan_allows(cp.business_id, 'profissional') then raise exception 'PLANO_PROFISSIONAL'; end if;
  if cp.status = 'cancelled' then raise exception 'PACOTE_CANCELADO'; end if;
  if p_transport is null or p_transport not in ('nenhum', 'busca', 'entrega', 'busca_entrega')
     or v_fee < 0 or v_fee > 9999 then
    raise exception 'DADOS_INVALIDOS';
  end if;

  update customer_packages
     set transport = p_transport, transport_fee = v_fee
   where id = cp.id;

  select (now() at time zone coalesce(timezone, 'America/Sao_Paulo'))::date into v_today
    from businesses where id = cp.business_id;

  perform set_config('genix.transport_package', '1', true);
  for b in
    select x.id, x.transport_in_package as old_in, x.transport as old_transport, x.transport_fee as old_fee from bookings x
     where x.customer_package_id = cp.id
       and x.status in ('pending', 'confirmed')
       and x.booking_date >= v_today
     order by x.booking_date, x.start_time
     for update
  loop
    update bookings set transport = p_transport, transport_fee = v_fee, transport_in_package = (p_transport <> 'nenhum') where id = b.id;
    if booking_transport_routes(b.id) then
      v_n := v_n + 1;
    else
      -- a busca/entrega já começou: volta como estava
      update bookings set transport = b.old_transport, transport_fee = b.old_fee, transport_in_package = b.old_in where id = b.id;
      perform booking_transport_routes(b.id);
      v_kept := v_kept + 1;
    end if;
  end loop;
  perform set_config('genix.transport_package', '', true);

  perform package_transport_refresh(cp.id);
  select transport_total, price into v_total, v_price from customer_packages where id = cp.id;

  insert into customer_package_events (customer_package_id, business_id, actor_id, actor_role, actor_name, action, details)
  values (cp.id, cp.business_id, auth.uid(), v_role, package_actor_name(cp.business_id), 'edited',
          jsonb_build_object('transport', jsonb_build_object(
            'from', cp.transport, 'to', p_transport, 'fee', v_fee, 'total', v_total,
            'sessions', v_n, 'kept', v_kept)));

  return json_build_object('sessions', v_n, 'kept', v_kept, 'transport_total', v_total, 'total', v_price);
end;
$$;


-- =====================================================================
-- PARTE 4 — Concluir: visita com leva e traz no pacote não cobra de novo
-- =====================================================================
create or replace function booking_transport_due(p_booking uuid)
returns numeric
language sql stable security definer set search_path = public
as $$
  select case
           when b.transport is null or b.transport = 'nenhum' or coalesce(b.transport_fee, 0) <= 0 then 0
           when b.transport_in_package then 0
           else greatest(b.transport_fee - coalesce(b.transport_discount, 0), 0)
         end
    from bookings b
   where b.id = p_booking;
$$;

create or replace function booking_set_transport_discount(p_booking uuid, p_kind text, p_value numeric)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  bk       bookings;
  v_role   text;
  v_fee    numeric;
  v_lim    numeric;
  v_cap    numeric;
  v_amount numeric;
begin
  select * into bk from bookings where id = p_booking for update;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if not can_manage_booking(bk.business_id, bk.professional_id) then raise exception 'SEM_PERMISSAO'; end if;
  if bk.status not in ('pending', 'confirmed') then raise exception 'STATUS_INVALIDO'; end if;

  -- taxa cheia (sem o desconto atual)
  v_fee := coalesce(bk.transport_fee, 0);
  if bk.transport is null or bk.transport = 'nenhum' or v_fee <= 0 then raise exception 'SEM_LEVA_E_TRAZ'; end if;
  if bk.transport_in_package then
    raise exception 'SEM_LEVA_E_TRAZ';
  end if;

  v_role := member_role_of(bk.business_id);
  if v_role = 'staff' then
    select staff_discount_max_pct into v_lim from businesses where id = bk.business_id;
    v_lim := coalesce(v_lim, 0);
    v_cap := round(v_fee * v_lim / 100, 2);
    if bk.transport_discount > v_cap then raise exception 'DESCONTO_ACIMA_LIMITE:%', v_lim; end if;
  end if;

  if p_kind is null then
    v_amount := 0;
  else
    if p_kind not in ('valor', 'percentual') or p_value is null or p_value <= 0
       or (p_kind = 'percentual' and p_value > 100) or p_value > 99999999 then
      raise exception 'DESCONTO_INVALIDO';
    end if;
    v_amount := case p_kind when 'percentual' then round(v_fee * p_value / 100, 2) else least(round(p_value, 2), v_fee) end;
    if v_role = 'staff' and v_amount > v_cap then raise exception 'DESCONTO_ACIMA_LIMITE:%', v_lim; end if;
  end if;

  if v_amount = coalesce(bk.transport_discount, 0) then return json_build_object('ok', true, 'discount', v_amount); end if;

  perform set_config('genix.transport_edit', '1', true);
  update bookings set transport_discount = v_amount where id = bk.id;
  perform set_config('genix.transport_edit', '', true);

  insert into booking_events (booking_id, business_id, action, actor_id, actor_role, details)
  values (bk.id, bk.business_id,
          case when v_amount > 0 then 'transport_discount_set' else 'transport_discount_removed' end,
          auth.uid(), coalesce(v_role, 'sistema'),
          jsonb_build_object('kind', p_kind, 'input', round(p_value, 2), 'amount', v_amount,
                             'before', bk.transport_discount, 'fee', v_fee));

  return json_build_object('ok', true, 'discount', v_amount);
end;
$$;

create or replace function booking_transport_charge(p_booking uuid)
returns json
language plpgsql stable security definer set search_path = public
as $$
declare
  bk     bookings;
  v_role text;
  v_fee  numeric := 0;
  v_due  numeric;
  v_paid numeric;
  v_lim  numeric;
begin
  select * into bk from bookings where id = p_booking;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  v_role := member_role_of(bk.business_id);
  if not (can_manage_booking(bk.business_id, bk.professional_id) or coalesce(v_role = 'viewer', false)) then
    raise exception 'SEM_PERMISSAO';
  end if;

  v_due := booking_transport_due(bk.id);
  -- taxa cheia; 0 = sem leva e traz avulso (sem linha no Concluir)
  if bk.transport is not null and bk.transport <> 'nenhum' and coalesce(bk.transport_fee, 0) > 0
     and not bk.transport_in_package then
    v_fee := bk.transport_fee;
  end if;
  v_paid := booking_transport_paid(bk.id);
  if v_role = 'staff' then
    select staff_discount_max_pct into v_lim from businesses where id = bk.business_id;
    v_lim := coalesce(v_lim, 0);
  end if;

  return json_build_object(
    'transport',      bk.transport,
    'fee',            v_fee,
    'discount',       case when v_fee > 0 then coalesce(bk.transport_discount, 0) else 0 end,
    'due',            v_due,
    'paid',           v_paid,
    'remaining',      greatest(v_due - v_paid, 0),
    'discount_limit', v_lim,
    'in_package',     bk.transport_in_package,
    'package_fee',    case when bk.transport_in_package and bk.transport <> 'nenhum' then coalesce(bk.transport_fee, 0) else 0 end
  );
end;
$$;

CREATE OR REPLACE FUNCTION public.booking_package_due(p_booking uuid)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  bk     bookings;
  cp     customer_packages;
  v_role text;
begin
  select * into bk from bookings where id = p_booking;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  v_role := member_role_of(bk.business_id);
  if v_role is null
     or not (sees_whole_agenda(bk.business_id) or bk.professional_id = my_professional_id(bk.business_id)) then
    raise exception 'SEM_PERMISSAO';
  end if;
  if bk.customer_package_id is null then return null; end if;
  select * into cp from customer_packages where id = bk.customer_package_id;
  if not found or cp.payment_status is distinct from 'pending' or cp.status = 'cancelled' then return null; end if;
  return json_build_object(
    'package_id', cp.id, 'name', cp.name, 'cycle_n', cp.cycle_n, 'renewed', cp.renewed_from is not null,
    'total', cp.price, 'paid', cp.amount_paid, 'remaining', greatest(cp.price - cp.amount_paid, 0),
    'transport_total', cp.transport_total,
    'can_pay', v_role in ('owner', 'reception') and access_tier(bk.business_id) = 'completo');
end;
$$;


-- =====================================================================
-- PARTE 5 — Em aberto da ficha: toda visita concluída com taxa avulsa não paga
-- =====================================================================
create or replace function customer_open_items(p_customer uuid)
returns table (
  kind        text,      -- booking | package | transport
  id          uuid,
  ref_date    date,
  description text,
  pet_name    text,
  total       numeric,
  paid        numeric,
  balance     numeric
)
language plpgsql stable security definer set search_path = public
as $$
declare
  c customers;
begin
  select * into c from customers where customers.id = p_customer;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if coalesce(member_role_of(c.business_id) in ('owner', 'reception', 'viewer'), false) = false then
    raise exception 'SEM_PERMISSAO';
  end if;

  return query
  select 'booking'::text, b.id, b.booking_date, b.service_name, pt.name,
         booking_charge(b.id), b.amount_paid, greatest(booking_charge(b.id) - b.amount_paid, 0)
    from bookings b left join pets pt on pt.id = b.pet_id
   where b.customer_id = c.id and b.business_id = c.business_id
     and b.status = 'completed' and b.payment_status = 'pending'
     and booking_charge(b.id) - b.amount_paid > 0
  union all
  select 'package'::text, cp.id, (cp.sold_at at time zone 'America/Sao_Paulo')::date, 'Pacote ' || cp.name || case when cp.transport_total > 0 then ' + leva e traz' else '' end, pt.name,
         cp.price, cp.amount_paid, greatest(cp.price - cp.amount_paid, 0)
    from customer_packages cp left join pets pt on pt.id = cp.pet_id
   where cp.customer_id = c.id and cp.business_id = c.business_id
     and cp.payment_status = 'pending' and cp.status <> 'cancelled'
     and cp.price - cp.amount_paid > 0
  union all
  select 'transport'::text, b.id, b.booking_date, 'Leva e traz', pt.name,
         booking_transport_due(b.id), coalesce(x.paid, 0), booking_transport_due(b.id) - coalesce(x.paid, 0)
    from bookings b
    left join pets pt on pt.id = b.pet_id
    left join lateral (select sum(ce.amount) as paid from cash_entries ce
                        where ce.transport_booking_id = b.id and ce.kind = 'income') x on true
   where b.customer_id = c.id and b.business_id = c.business_id
     and b.status = 'completed'
     and booking_transport_due(b.id) - coalesce(x.paid, 0) > 0
  order by 3, 4;
end;
$$;


-- =====================================================================
-- PARTE 6 — Editar pacote: o preço editado é o dos serviços
-- =====================================================================
CREATE OR REPLACE FUNCTION public.edit_customer_package(p_package uuid, p_price numeric, p_items jsonb)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  cp       customer_packages;
  v_role   text;
  v_paid   numeric;
  v_price  numeric;
  v_total  int;
  v_items  jsonb := '[]'::jsonb;
  v_status text;
  v_n      int;
  v_wsum   numeric;
  v_i      int := 0;
  v_acc    numeric := 0;
  v_val    numeric;
  v_done   int;
  v_renew  uuid;
  v_changed boolean := false;
  v_serv   numeric;   -- 108: preço só dos serviços (sem o leva e traz)
  e        jsonb;
  x        customer_package_items;
  r        record;
begin
  select * into cp from customer_packages where id = p_package for update;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  v_role := member_role_of(cp.business_id);
  if coalesce(v_role in ('owner', 'reception'), false) = false then raise exception 'SEM_PERMISSAO'; end if;
  if not plan_allows(cp.business_id, 'profissional') then raise exception 'PLANO_PROFISSIONAL'; end if;
  if cp.status = 'cancelled' then raise exception 'PACOTE_CANCELADO'; end if;
  if p_items is not null and jsonb_typeof(p_items) <> 'array' then raise exception 'DADOS_INVALIDOS'; end if;

  -- 1) sessões por serviço
  for e in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if coalesce(e->>'item_id', '') !~* '^[0-9a-f-]{36}$' or coalesce(e->>'sessions', '') !~ '^\d{1,3}$' then
      raise exception 'DADOS_INVALIDOS';
    end if;
    select * into x from customer_package_items
     where id = (e->>'item_id')::uuid and customer_package_id = cp.id
       for update;
    if not found then raise exception 'DADOS_INVALIDOS'; end if;
    if (e->>'sessions')::int < 1 or (e->>'sessions')::int > 100 then raise exception 'SESSOES_INVALIDAS'; end if;
    if (e->>'sessions')::int < package_item_used(x.id, null) then raise exception 'SESSOES_ABAIXO_DO_USADO'; end if;
    if (e->>'sessions')::int <> x.sessions_total then
      v_items := v_items || jsonb_build_object('item_id', x.id, 'service', x.service_name,
                                               'from', x.sessions_total, 'to', (e->>'sessions')::int);
      update customer_package_items set sessions_total = (e->>'sessions')::int where id = x.id;
    end if;
  end loop;

  select coalesce(sum(sessions_total), 0)::int into v_total
    from customer_package_items where customer_package_id = cp.id;
  if v_total < 1 or v_total > 100 then raise exception 'SESSOES_INVALIDAS'; end if;
  if v_total <> cp.sessions_total then
    update customer_packages set sessions_total = v_total where id = cp.id;
  end if;

  -- 2) preço
  -- 108: p_price é o preço dos SERVIÇOS; o leva e traz soma por cima. Relê o
  -- pacote: mudar as sessões pode ter mudado o leva e traz previsto.
  select * into cp from customer_packages where id = p_package;
  v_serv := coalesce(round(p_price, 2), cp.price - cp.transport_total);
  if v_serv < 0 or v_serv > 99999999 then raise exception 'PRECO_INVALIDO'; end if;
  v_price := v_serv + cp.transport_total;
  v_paid := package_paid_total(cp.id);
  if v_price < v_paid then raise exception 'PRECO_ABAIXO_DO_PAGO'; end if;

  if jsonb_array_length(v_items) > 0 or v_price <> cp.price then
    v_changed := true;

    -- rateio na mesma proporção da venda (valor por sessão de cada serviço × sessões novas)
    select count(*) into v_n from customer_package_items i where i.customer_package_id = cp.id;
    -- pesos: valor por sessão ANTES (value_total ÷ sessões antigas) × sessões novas
    v_wsum := 0;
    for r in
      select i.id, i.sessions_total,
             i.value_total / greatest(coalesce((select (it->>'from')::int from jsonb_array_elements(v_items) it
                                                 where (it->>'item_id')::uuid = i.id), i.sessions_total), 1) as per
        from customer_package_items i where i.customer_package_id = cp.id
    loop
      v_wsum := v_wsum + r.per * r.sessions_total;
    end loop;
    for r in
      select i.id, i.sessions_total,
             i.value_total / greatest(coalesce((select (it->>'from')::int from jsonb_array_elements(v_items) it
                                                 where (it->>'item_id')::uuid = i.id), i.sessions_total), 1) as per
        from customer_package_items i where i.customer_package_id = cp.id
       order by i.position, i.id
    loop
      v_i := v_i + 1;
      v_val := case
                 when v_i = v_n  then v_serv - v_acc
                 when v_wsum > 0 then round(v_serv * r.per * r.sessions_total / v_wsum, 2)
                 else round(v_serv * r.sessions_total / v_total, 2)
               end;
      v_val := greatest(v_val, 0);
      v_acc := v_acc + v_val;
      update customer_package_items set value_total = v_val where id = r.id;
    end loop;

    -- situação do pagamento pelo que já entrou no caixa
    v_status := case
                  when v_paid >= v_price and cp.payment_status is null then null
                  when v_paid >= v_price then 'paid'
                  else 'pending'
                end;
    perform set_config('genix.payment_edit', '1', true);
    update customer_packages
       set price = v_price, payment_status = v_status, amount_paid = v_paid
     where id = cp.id;
    perform set_config('genix.payment_edit', '', true);

    insert into customer_package_events (customer_package_id, business_id, actor_id, actor_role, actor_name, action, details)
    values (cp.id, cp.business_id, auth.uid(), v_role, package_actor_name(cp.business_id), 'edited',
            jsonb_strip_nulls(jsonb_build_object(
              'price', case when v_price <> cp.price then jsonb_build_object('from', cp.price, 'to', v_price) end,
              'sessions', case when jsonb_array_length(v_items) > 0 then v_items end,
              'paid', v_paid)));
  else
    v_status := cp.payment_status;
  end if;

  -- 3) ciclo completo depois da edição: renova na hora (mesma proteção do gatilho da 72)
  v_done := package_done_count(cp.id);   -- 74: concluídas + baixas manuais
  if v_changed and v_done >= v_total and cp.auto_renew then
    begin
      v_renew := package_renew(cp.id);
    exception
      when others then
        v_renew := null;
        update customer_packages
           set renewal_failed = 'ERRO',
               renewal_note = coalesce(renewal_note, '{}'::jsonb)
                              || jsonb_build_object('error', left(sqlerrm, 300), 'error_at', now(), 'error_in', 'editar')
         where id = cp.id;
    end;
  end if;

  return json_build_object('changed', v_changed, 'price', v_price, 'paid', v_paid,
                           'remaining', greatest(v_price - v_paid, 0), 'payment_status', v_status,
                           'renewed', v_renew);
end;
$$;
-- (assinaturas iguais: os grants continuam valendo)


-- =====================================================================
-- PARTE 7 — Pacotes já vendidos
-- =====================================================================
create schema if not exists backup;
revoke all on schema backup from public, anon, authenticated;

create table if not exists backup.customer_packages_108 as
select id, business_id, price, amount_paid, payment_status, transport, transport_fee, transport_total, now() as copied_at
  from customer_packages where transport <> 'nenhum' or transport_total > 0;
create table if not exists backup.cash_entries_108 as
select c.*, now() as copied_at from cash_entries c
 where c.customer_package_id in (select id from backup.customer_packages_108);
alter table backup.customer_packages_108 enable row level security;
alter table backup.cash_entries_108 enable row level security;
revoke all on backup.customer_packages_108, backup.cash_entries_108 from public, anon, authenticated;

do $$
declare
  o record;
begin
  for o in
    select b.* from backup.customer_packages_108 b
      join customer_packages n on n.id = b.id
     where n.status <> 'cancelled'
       -- só na primeira vez: rodar de novo não soma em dobro
       and n.price = b.price and n.transport_total = b.transport_total
  loop
    -- pacote já pago que tinha o leva e traz dentro do preço: o total pago vale (decisão do Leonardo).
    -- Os outros: o preço era só dos serviços; o leva e traz soma por cima.
    if not (o.transport_total > 0 and o.amount_paid >= o.price) then
      update customer_packages set transport_total = 0 where id = o.id and transport_total > 0;
    end if;
    perform package_transport_refresh(o.id);
  end loop;

  -- confere antes de gravar: se algo não bater, nada muda
  if exists (select 1 from backup.customer_packages_108 b join customer_packages n on n.id = b.id
              where n.price < b.price or package_paid_total(n.id) > n.price) then
    raise exception '108: o total de um pacote ficou errado';
  end if;
  if (select coalesce(sum(amount), 0) from backup.cash_entries_108)
     <> (select coalesce(sum(amount), 0) from cash_entries
          where customer_package_id in (select id from backup.customer_packages_108)) then
    raise exception '108: o total do caixa mudou';
  end if;
end;
$$;

commit;


-- =====================================================================
-- CONFERÊNCIA (só leitura; rode depois)
-- =====================================================================
select b.name as espaco, count(*) as pacotes_com_leva_e_traz,
       count(*) filter (where n.price > o.price) as total_aumentou,
       coalesce(sum(n.price - o.price), 0) as somado,
       count(*) filter (where o.amount_paid >= o.price and n.price > o.price) as pagos_que_ficaram_com_saldo
  from backup.customer_packages_108 o
  join customer_packages n on n.id = o.id
  join businesses b on b.id = n.business_id
 group by b.name order by b.name;


-- =====================================================================
-- REVERSÃO (não roda junto; só vale enquanto não houver pagamento novo nos
-- pacotes da cópia)
--   drop trigger trg_zz_package_transport_refresh on bookings;   (e nas outras 3 tabelas)
--   update customer_packages p set price = o.price, transport_total = o.transport_total,
--          payment_status = o.payment_status, amount_paid = o.amount_paid
--     from backup.customer_packages_108 o where o.id = p.id;
--   rodar de novo as funções da 86, 92, 72 (booking_package_due) e 74 (edit_customer_package)
-- =====================================================================
