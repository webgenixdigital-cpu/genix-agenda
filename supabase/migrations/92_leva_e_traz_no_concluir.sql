-- =====================================================================
-- 92 — Leva e traz avulso na comanda do Concluir (nicho pet)
--
-- Antes: o Concluir cobrava só o serviço (booking_charge). A taxa do leva e
-- traz avulso (bookings.transport_fee, 63) ficava fora; da 91 em diante ela
-- só aparecia no “Em aberto” da ficha do tutor.
--
-- PARTE 1 — bookings.transport_discount (R$) + transport_billed (a taxa já
--   foi apresentada num Concluir). Desconto só muda pela função da PARTE 2
--   (gatilho guard_booking_transport_discount, sinal genix.transport_edit).
--   booking_transport_due (91) passa a descontar: taxa − desconto.
-- PARTE 2 — booking_set_transport_discount(id, 'valor'|'percentual'|null, valor)
--   quem edita o agendamento (can_manage_booking), só pending/confirmed;
--   profissional até staff_discount_max_pct da taxa (como o do serviço, 31).
-- PARTE 3 — booking_transport_charge(id): dados da linha “Leva e traz” do
--   Concluir (taxa, desconto, a receber, já recebido, limite do profissional).
-- PARTE 4 — complete_booking (cópia da 72), mesma assinatura: o valor a
--   receber passa a ser serviço + leva e traz. As formas de pagamento pagam
--   primeiro o serviço e o resto vai para o leva e traz (categoria
--   leva_e_traz, cash_entries.transport_booking_id, evento transport_paid).
--   O que faltar do leva e traz fica no “Em aberto” do tutor.
-- PARTE 5 — customer_open_items (cópia da 91): leva e traz também dos
--   agendamentos antigos que passaram pelo Concluir novo (transport_billed).
-- PARTE 6 — Reabrir: gatilho apaga os lançamentos de leva e traz feitos na
--   conclusão (os recebidos depois pela fatura do tutor ficam). Lançamento
--   mexido no caixa = CAIXA_EDITADO (igual ao do serviço).
--
-- Aditiva; reversão no final. Rodar inteira, ANTES do merge.
-- =====================================================================

begin;

-- =====================================================================
-- PARTE 1 — Colunas, trava e taxa com desconto
-- =====================================================================
alter table bookings
  add column if not exists transport_discount numeric(10,2) not null default 0,
  add column if not exists transport_billed boolean not null default false;
alter table bookings drop constraint if exists bookings_transport_discount_valid;
alter table bookings add constraint bookings_transport_discount_valid check (transport_discount >= 0);

create or replace function guard_booking_transport_discount()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.transport_discount is distinct from old.transport_discount
     and coalesce(current_setting('genix.transport_edit', true), '') <> '1' then
    raise exception 'DESCONTO_SO_PELA_FUNCAO';
  end if;
  return new;
end;
$$;
revoke all on function guard_booking_transport_discount() from public, anon, authenticated;

drop trigger if exists trg_guard_booking_transport_discount on bookings;
create trigger trg_guard_booking_transport_discount
before update of transport_discount on bookings
for each row execute function guard_booking_transport_discount();

-- novo agendamento nunca nasce com desconto no leva e traz
create or replace function reset_booking_transport_discount()
returns trigger
language plpgsql set search_path = public
as $$
begin
  new.transport_discount := 0;
  new.transport_billed := false;
  return new;
end;
$$;
drop trigger if exists trg_reset_booking_transport_discount on bookings;
create trigger trg_reset_booking_transport_discount
before insert on bookings
for each row execute function reset_booking_transport_discount();

-- taxa avulsa do agendamento, já com o desconto (pacote com leva e traz fixo cobra no pacote, 86)
create or replace function booking_transport_due(p_booking uuid)
returns numeric
language sql stable security definer set search_path = public
as $$
  select case
           when b.transport is null or b.transport = 'nenhum' or coalesce(b.transport_fee, 0) <= 0 then 0
           when b.customer_package_id is not null and exists (
             select 1 from customer_packages cp
              where cp.id = b.customer_package_id and coalesce(cp.transport, 'nenhum') <> 'nenhum') then 0
           else greatest(b.transport_fee - coalesce(b.transport_discount, 0), 0)
         end
    from bookings b
   where b.id = p_booking;
$$;
revoke all on function booking_transport_due(uuid) from public, anon, authenticated;

-- já recebido do leva e traz deste agendamento
create or replace function booking_transport_paid(p_booking uuid)
returns numeric
language sql stable security definer set search_path = public
as $$
  select coalesce(sum(amount), 0) from cash_entries
   where transport_booking_id = p_booking and kind = 'income';
$$;
revoke all on function booking_transport_paid(uuid) from public, anon, authenticated;


-- =====================================================================
-- PARTE 2 — Desconto no leva e traz (R$ ou %); p_kind null remove
-- Erros: NAO_ENCONTRADO | SEM_PERMISSAO | STATUS_INVALIDO | SEM_LEVA_E_TRAZ
--        DESCONTO_INVALIDO | DESCONTO_ACIMA_LIMITE:<limite>
-- =====================================================================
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
  if bk.customer_package_id is not null and exists (
       select 1 from customer_packages cp
        where cp.id = bk.customer_package_id and coalesce(cp.transport, 'nenhum') <> 'nenhum') then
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
revoke all on function booking_set_transport_discount(uuid, text, numeric) from public, anon;
grant execute on function booking_set_transport_discount(uuid, text, numeric) to authenticated;


-- =====================================================================
-- PARTE 3 — Linha “Leva e traz” do Concluir (só leitura)
-- fee 0 = sem leva e traz avulso (sem linha). discount_limit: null = sem
-- limite (matriz/recepção); número = % do profissional.
-- =====================================================================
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
     and not (bk.customer_package_id is not null and exists (
                select 1 from customer_packages cp
                 where cp.id = bk.customer_package_id and coalesce(cp.transport, 'nenhum') <> 'nenhum')) then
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
revoke all on function booking_transport_charge(uuid) from public, anon;
grant execute on function booking_transport_charge(uuid) to authenticated;


-- =====================================================================
-- PARTE 4 — complete_booking (cópia da 72) + leva e traz
-- Mesma assinatura e grants. Valor a receber = booking_charge + leva e
-- traz que falta (taxa − desconto − já recebido), só no plano pago.
--   'pendente'    → nada no caixa; leva e traz fica no “Em aberto”.
--   p_payments    → soma até serviço + leva e traz; paga primeiro o serviço
--                   (abaixo dele = Pagamento pendente), o resto vai para o
--                   leva e traz (o que faltar fica no “Em aberto”).
--   p_method      → uma forma, valor cheio: serviço + leva e traz.
-- =====================================================================
create or replace function complete_booking(
  p_booking uuid, p_method text default null, p_payments jsonb default null, p_package_payments jsonb default null
)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  bk       bookings;
  cp       customer_packages;
  c        customers;
  v_cash   boolean := false;
  v_charge numeric;
  v_later  boolean := false;
  v_total  numeric;
  v_id     uuid;
  v_res    jsonb;
  v_rem    numeric;
  v_first  uuid;
  v_date   date;
  e        jsonb;
  v_paid_tier boolean;
  v_tdue   numeric := 0;   -- leva e traz que falta receber
  v_svc    numeric;        -- quanto das formas vai para o serviço
  v_need   numeric;
  v_take   numeric;
  v_tpaid  numeric := 0;
begin
  select * into bk from bookings where id = p_booking for update;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if not can_manage_booking(bk.business_id, bk.professional_id) then raise exception 'SEM_PERMISSAO'; end if;
  if bk.status = 'completed' then raise exception 'JA_CONCLUIDO'; end if;
  if p_method is not null and p_method not in ('pix', 'dinheiro', 'credito', 'debito', 'pendente') then
    raise exception 'FORMA_INVALIDA';
  end if;
  if p_payments is not null and p_method is not null then raise exception 'DADOS_INVALIDOS'; end if;

  -- 72: confere o pacote ANTES de concluir (a conclusão pode renová-lo)
  if p_package_payments is not null then
    select * into cp from customer_packages where id = bk.customer_package_id for update;
    if not found or cp.payment_status is distinct from 'pending' or cp.status = 'cancelled' then
      raise exception 'PACOTE_SEM_PENDENCIA';
    end if;
    if coalesce(member_role_of(cp.business_id) in ('owner', 'reception'), false) = false then raise exception 'SEM_PERMISSAO'; end if;
    if access_tier(cp.business_id) <> 'completo' then raise exception 'PLANO_GRATIS'; end if;
  end if;

  v_paid_tier := access_tier(bk.business_id) = 'completo';
  -- 92: leva e traz avulso (só no plano pago, que tem caixa)
  if v_paid_tier then
    v_tdue := greatest(booking_transport_due(bk.id) - booking_transport_paid(bk.id), 0);
  end if;

  update bookings set status = 'completed', transport_billed = (transport_billed or v_tdue > 0) where id = p_booking;

  v_charge := booking_charge(bk.id);

  if p_method = 'pendente' then
    -- 49: "Escolher depois" — sem lançamento, fica Pagamento pendente
    if v_charge > 0 and v_paid_tier then
      perform set_config('genix.payment_edit', '1', true);
      update bookings set payment_status = 'pending' where id = bk.id;
      perform set_config('genix.payment_edit', '', true);
      v_later := true;
    end if;
    v_res := jsonb_build_object('ok', true, 'cash', false, 'pending', v_later);

  elsif p_payments is not null then
    -- 68: pagamento dividido (uma ou mais formas; pode ser parcial)
    if (v_charge + v_tdue) <= 0 or not v_paid_tier then raise exception 'DADOS_INVALIDOS'; end if;
    v_total := payment_parts_total(p_payments);
    if v_total > v_charge + v_tdue then raise exception 'VALOR_ACIMA_DO_SALDO'; end if;
    if v_total < v_charge then
      perform set_config('genix.payment_edit', '1', true);
      update bookings set payment_status = 'pending' where id = bk.id;
      perform set_config('genix.payment_edit', '', true);
      v_later := true;
    end if;
    v_svc := v_charge;   -- quanto ainda vai para o serviço
    for e in select x from jsonb_array_elements(p_payments) x loop
      v_need := (e->>'amount')::numeric;
      -- parte do serviço
      v_take := least(v_need, v_svc);
      if v_take > 0 then
        insert into cash_entries (business_id, booking_id, kind, category, method, description, amount, entry_date, created_by)
        values (bk.business_id, bk.id, 'income', 'atendimento', (e->>'method')::payment_method,
                bk.service_name || ' — ' || bk.customer_name, v_take, bk.booking_date, auth.uid())
        returning id into v_id;
        insert into booking_events (booking_id, business_id, action, actor_id, actor_role, details)
        values (bk.id, bk.business_id, 'payment_registered', auth.uid(), coalesce(member_role_of(bk.business_id), 'sistema'),
                jsonb_build_object('amount', v_take, 'method', e->>'method', 'entry_date', bk.booking_date,
                                   'cash_entry_id', v_id, 'source', 'conclusao'));
        v_svc := v_svc - v_take;
        v_need := v_need - v_take;
      end if;
      -- o resto da forma vai para o leva e traz
      if v_need > 0 then
        insert into cash_entries (business_id, transport_booking_id, kind, category, method, description, amount, entry_date, created_by)
        values (bk.business_id, bk.id, 'income', 'leva_e_traz', (e->>'method')::payment_method,
                'Leva e traz — ' || bk.customer_name, v_need, bk.booking_date, auth.uid())
        returning id into v_id;
        insert into booking_events (booking_id, business_id, action, actor_id, actor_role, details)
        values (bk.id, bk.business_id, 'transport_paid', auth.uid(), coalesce(member_role_of(bk.business_id), 'sistema'),
                jsonb_build_object('amount', v_need, 'method', e->>'method', 'entry_date', bk.booking_date,
                                   'cash_entry_id', v_id, 'source', 'conclusao'));
        v_tpaid := v_tpaid + v_need;
      end if;
    end loop;
    v_res := jsonb_build_object('ok', true, 'cash', true, 'pending', v_later,
                                'remaining', greatest(v_charge - (v_total - v_tpaid), 0),
                                'transport_paid', v_tpaid, 'transport_remaining', v_tdue - v_tpaid);

  else
    -- uma forma, valor cheio (como sempre): só no plano pago, com valor > 0
    if p_method is not null and v_paid_tier then
      if v_charge > 0 then
        insert into cash_entries (business_id, booking_id, kind, category, method, description, amount, entry_date, created_by)
        values (bk.business_id, bk.id, 'income', 'atendimento', p_method::payment_method,
                bk.service_name || ' — ' || bk.customer_name, v_charge, bk.booking_date, auth.uid());
        v_cash := true;
      end if;
      if v_tdue > 0 then
        insert into cash_entries (business_id, transport_booking_id, kind, category, method, description, amount, entry_date, created_by)
        values (bk.business_id, bk.id, 'income', 'leva_e_traz', p_method::payment_method,
                'Leva e traz — ' || bk.customer_name, v_tdue, bk.booking_date, auth.uid())
        returning id into v_id;
        insert into booking_events (booking_id, business_id, action, actor_id, actor_role, details)
        values (bk.id, bk.business_id, 'transport_paid', auth.uid(), coalesce(member_role_of(bk.business_id), 'sistema'),
                jsonb_build_object('amount', v_tdue, 'method', p_method, 'entry_date', bk.booking_date,
                                   'cash_entry_id', v_id, 'source', 'conclusao'));
        v_tpaid := v_tdue;
        v_cash := true;
      end if;
    end if;
    v_res := jsonb_build_object('ok', true, 'cash', v_cash, 'pending', false, 'transport_paid', v_tpaid);
  end if;

  -- 72: pagamento do pacote pendente (como register_package_payment, PARTE 8 da 68)
  if p_package_payments is not null then
    v_total := payment_parts_total(p_package_payments);
    select cp.price - coalesce(sum(amount), 0) into v_rem
      from cash_entries where customer_package_id = cp.id and kind = 'income';
    if v_total > v_rem then raise exception 'VALOR_ACIMA_DO_SALDO'; end if;
    select * into c from customers where id = cp.customer_id;
    v_date := least(bk.booking_date, (now() at time zone coalesce(
                (select timezone from businesses where id = cp.business_id), 'America/Sao_Paulo'))::date);
    for e in select x from jsonb_array_elements(p_package_payments) x loop
      insert into cash_entries (business_id, customer_package_id, kind, category, method, description, amount, entry_date, created_by)
      values (cp.business_id, cp.id, 'income', 'pacote', (e->>'method')::payment_method,
              'Pacote ' || cp.name || ' — ' || coalesce(c.name, 'cliente'), (e->>'amount')::numeric, v_date, auth.uid())
      returning id into v_id;
      v_first := coalesce(v_first, v_id);
    end loop;
    if cp.cash_entry_id is null then
      update customer_packages set cash_entry_id = v_first where id = cp.id;
    end if;
    v_res := v_res || jsonb_build_object('package_paid', v_total, 'package_remaining', v_rem - v_total);
  end if;

  return v_res::json;
end;
$$;
-- (assinatura igual à da 72: os grants continuam valendo)


-- =====================================================================
-- PARTE 5 — customer_open_items (cópia da 91): leva e traz também dos
-- agendamentos antigos que passaram pelo Concluir novo (transport_billed)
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
  c       customers;
  v_start timestamptz;
begin
  select * into c from customers where customers.id = p_customer;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if coalesce(member_role_of(c.business_id) in ('owner', 'reception', 'viewer'), false) = false then
    raise exception 'SEM_PERMISSAO';
  end if;
  select starts_at into v_start from feature_starts where key = 'leva_e_traz_avulso_caixa';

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
     and (b.transport_billed or (v_start is not null and b.created_at >= v_start))
     and booking_transport_due(b.id) - coalesce(x.paid, 0) > 0
  order by 3, 4;
end;
$$;
-- (assinatura igual à da 91: os grants continuam valendo)


-- =====================================================================
-- PARTE 6 — Reabrir: desfaz o leva e traz lançado na conclusão
-- Só os lançamentos com evento transport_paid (source conclusao) do mesmo
-- cash_entry_id; os recebidos depois (fatura do tutor) ficam.
-- =====================================================================
create or replace function booking_transport_reopen()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  ce   cash_entries;
  v_ev jsonb;
begin
  if old.status <> 'completed' or new.status = 'completed' then return new; end if;
  for ce in
    select x.* from cash_entries x
     where x.transport_booking_id = new.id
       and exists (select 1 from booking_events e
                    where e.booking_id = new.id and e.action = 'transport_paid'
                      and e.details->>'source' = 'conclusao'
                      and e.details->>'cash_entry_id' = x.id::text)
     for update
  loop
    select e.details into v_ev from booking_events e
     where e.booking_id = new.id and e.action = 'transport_paid'
       and e.details->>'cash_entry_id' = ce.id::text
     order by e.created_at desc limit 1;
    if ce.kind <> 'income' or ce.category <> 'leva_e_traz'
       or ce.amount <> (v_ev->>'amount')::numeric
       or ce.method::text <> v_ev->>'method'
       or ce.entry_date <> (v_ev->>'entry_date')::date then
      raise exception 'CAIXA_EDITADO';
    end if;
    delete from cash_entries where id = ce.id;
  end loop;
  return new;
end;
$$;
revoke all on function booking_transport_reopen() from public, anon, authenticated;

drop trigger if exists trg_booking_transport_reopen on bookings;
create trigger trg_booking_transport_reopen
after update of status on bookings
for each row execute function booking_transport_reopen();

commit;


-- =====================================================================
-- REVERSÃO (não roda junto)
-- =====================================================================
-- begin;
-- drop trigger if exists trg_booking_transport_reopen on bookings;
-- drop function if exists booking_transport_reopen();
-- drop function if exists booking_transport_charge(uuid);
-- drop function if exists booking_set_transport_discount(uuid, text, numeric);
-- drop trigger if exists trg_reset_booking_transport_discount on bookings;
-- drop function if exists reset_booking_transport_discount();
-- drop trigger if exists trg_guard_booking_transport_discount on bookings;
-- drop function if exists guard_booking_transport_discount();
-- -- complete_booking: rodar de novo a PARTE 7 da 72
-- -- customer_open_items e booking_transport_due: rodar de novo as da 91
-- drop function if exists booking_transport_paid(uuid);
-- alter table bookings drop constraint if exists bookings_transport_discount_valid;
-- alter table bookings drop column if exists transport_discount, drop column if exists transport_billed;
-- commit;
