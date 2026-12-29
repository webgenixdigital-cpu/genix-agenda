-- =====================================================================
-- 108 — Leva e traz SEMPRE à parte (nicho banho e tosa)
--
-- Decisão do Leonardo (29/12/2026), substitui a de 08/12 (86): o leva e
-- traz nunca faz parte do preço do serviço, do combo nem do pacote. Ele
-- soma na comanda de cada visita e, sem pagar, fica no “Em aberto” da
-- ficha do cliente. Vale também para os pacotes já vendidos, inclusive as
-- visitas já feitas (opção escolhida pelo Leonardo).
--
-- PARTE 1 — booking_transport_due, booking_set_transport_discount e
--   booking_transport_charge (cópias da 92) sem a exceção “pacote com leva
--   e traz fixo = 0”. O complete_booking (92) não muda: ele já soma o que
--   booking_transport_due devolver.
-- PARTE 2 — customer_open_items (cópia da 92) sem a data de corte da 91:
--   toda visita concluída com taxa não paga aparece.
-- PARTE 3 — set_package_transport e a herança da renovação (cópias da 86):
--   transport_total é sempre 0. A assinatura fica igual (p_total é aceito e
--   ignorado), então o site atual funciona entre o SQL e o deploy.
-- PARTE 4 — Dados: pacotes com transport_total > 0 voltam a 0. O gatilho
--   da 86 devolve à entrada do pacote a parte que tinha sido separada como
--   “Leva e traz” (o total do caixa NÃO muda, só a categoria), senão o leva
--   e traz contaria duas vezes. Cópia de segurança em backup.*_108.
--
-- Nada é apagado além das linhas de divisão do caixa (com cópia).
-- Rodar inteira, ANTES do merge. Reversão no final.
-- =====================================================================

begin;

-- =====================================================================
-- PARTE 1 — Taxa do leva e traz, também nas visitas de pacote
-- =====================================================================
create or replace function booking_transport_due(p_booking uuid)
returns numeric
language sql stable security definer set search_path = public
as $$
  select case
           when b.transport is null or b.transport = 'nenhum' or coalesce(b.transport_fee, 0) <= 0 then 0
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
  -- taxa cheia; 0 = sem leva e traz ou sem valor informado
  if bk.transport is not null and bk.transport <> 'nenhum' and coalesce(bk.transport_fee, 0) > 0 then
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
    'discount_limit', v_lim
  );
end;
$$;
-- (assinaturas iguais às da 92: os grants continuam valendo)


-- =====================================================================
-- PARTE 2 — Em aberto do cliente: toda visita concluída com taxa não paga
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
  select 'package'::text, cp.id, (cp.sold_at at time zone 'America/Sao_Paulo')::date, 'Pacote ' || cp.name, pt.name,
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
-- PARTE 3 — Pacote guarda só a taxa por visita; nada dentro do preço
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
     set transport = p_transport, transport_fee = v_fee, transport_total = 0
   where id = cp.id;

  select (now() at time zone coalesce(timezone, 'America/Sao_Paulo'))::date into v_today
    from businesses where id = cp.business_id;

  for b in
    select x.id, x.transport as old_transport, x.transport_fee as old_fee from bookings x
     where x.customer_package_id = cp.id
       and x.status in ('pending', 'confirmed')
       and x.booking_date >= v_today
     order by x.booking_date, x.start_time
     for update
  loop
    update bookings set transport = p_transport, transport_fee = v_fee where id = b.id;
    if booking_transport_routes(b.id) then
      v_n := v_n + 1;
    else
      -- a busca/entrega já começou: volta como estava
      update bookings set transport = b.old_transport, transport_fee = b.old_fee where id = b.id;
      perform booking_transport_routes(b.id);
      v_kept := v_kept + 1;
    end if;
  end loop;

  insert into customer_package_events (customer_package_id, business_id, actor_id, actor_role, actor_name, action, details)
  values (cp.id, cp.business_id, auth.uid(), v_role, package_actor_name(cp.business_id), 'edited',
          jsonb_build_object('transport', jsonb_build_object(
            'from', cp.transport, 'to', p_transport, 'fee', v_fee,
            'sessions', v_n, 'kept', v_kept)));

  return json_build_object('sessions', v_n, 'kept', v_kept);
end;
$$;


-- =====================================================================
-- PARTE 4 — Pacotes já vendidos: tira a parte que estava dentro do preço
-- =====================================================================
create schema if not exists backup;
revoke all on schema backup from public, anon, authenticated;

create table if not exists backup.customer_packages_108 as
select id, business_id, price, amount_paid, payment_status, transport, transport_fee, transport_total, now() as copied_at
  from customer_packages where transport_total > 0;

create table if not exists backup.cash_entries_108 as
select c.*, now() as copied_at from cash_entries c
 where c.customer_package_id in (select id from backup.customer_packages_108);

alter table backup.customer_packages_108 enable row level security;
alter table backup.cash_entries_108 enable row level security;
revoke all on backup.customer_packages_108, backup.cash_entries_108 from public, anon, authenticated;

update customer_packages set transport_total = 0 where transport_total > 0;

-- confere antes de gravar: se algo não bater, nada muda
do $$
begin
  if exists (select 1 from customer_packages where transport_total > 0)
     or exists (select 1 from cash_entries where split_of is not null) then
    raise exception '108: sobrou leva e traz dentro do preço de um pacote';
  end if;
  if exists (
    select 1 from backup.customer_packages_108 o join customer_packages n on n.id = o.id
     where n.price <> o.price or n.amount_paid is distinct from o.amount_paid
        or n.payment_status is distinct from o.payment_status) then
    raise exception '108: o pagamento de um pacote mudou';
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
select b.name as espaco,
       count(*) as visitas_em_aberto,
       sum(booking_transport_due(k.id) - booking_transport_paid(k.id)) as leva_e_traz_em_aberto
  from bookings k join businesses b on b.id = k.business_id
 where k.status = 'completed'
   and booking_transport_due(k.id) > booking_transport_paid(k.id)
 group by b.name order by b.name;


-- =====================================================================
-- REVERSÃO (não roda junto)
-- 1) rodar de novo booking_transport_due, booking_set_transport_discount,
--    booking_transport_charge e customer_open_items da 92, e
--    customer_package_transport_inherit e set_package_transport da 86;
-- 2) voltar a parte dentro do preço (o gatilho da 86 refaz a divisão):
--      update customer_packages p set transport_total = o.transport_total
--        from backup.customer_packages_108 o
--       where o.id = p.id and o.transport_total < p.price;
-- =====================================================================
