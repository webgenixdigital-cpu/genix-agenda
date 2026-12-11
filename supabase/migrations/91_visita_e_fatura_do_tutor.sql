-- =====================================================================
-- 91 — Vários pets na mesma visita e fatura única do tutor (fase 6d)
--
-- PARTE 1 — bookings.visit_id: cada pet continua sendo 1 agendamento
--   (preço, pacote, comissão, histórico por pet); os da mesma visita ficam
--   ligados. Gatilho confere: mesmo espaço, mesmo cliente e mesma data.
-- PARTE 2 — manual_visit_slots(espaço, data, itens, horário?): horários em
--   que TODOS os pets cabem em sequência com o mesmo profissional (tempo
--   somado pelo porte/pelagem de cada um, 89). Mesmas peças do
--   manual_booking_slots (expediente, passo, bloqueios, ocupados, “faz o
--   serviço” para todos os serviços).
-- PARTE 3 — guard_manual_booking_plan (cópia da 67) + exceção: o 2º pet em
--   diante, começando exatamente no fim do anterior da mesma visita (mesmo
--   profissional), não é “encaixe” — vale em todos os planos.
-- PARTE 4 — Leva e traz avulso no caixa: cash_entries.transport_booking_id
--   (taxa do agendamento, categoria leva_e_traz, fora do booking_id para não
--   misturar com o cobrado do atendimento). Só agendamentos criados a partir
--   desta migration (feature_starts) entram como “a receber”.
-- PARTE 5 — Recebimento único: cash_entries.receipt_id liga os lançamentos
--   do mesmo recebimento (gatilho lê o sinal genix.receipt_id).
--   customer_open_items(cliente): o que está em aberto (atendimentos e
--   pacotes pendentes, leva e traz avulso). register_customer_payment:
--   reparte as formas de pagamento do mais antigo para o mais novo e usa
--   register_booking_payment / register_package_payment (68) — mesmas regras,
--   eventos e caixa de sempre.
--
-- Aditiva; reversão no final. Rodar inteira, ANTES do merge.
-- =====================================================================

begin;

-- =====================================================================
-- PARTE 1 — Visita
-- =====================================================================
alter table bookings add column if not exists visit_id uuid;
create index if not exists bookings_visit_idx on bookings (visit_id) where visit_id is not null;

create or replace function guard_booking_visit()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.visit_id is null then return new; end if;
  if exists (
    select 1 from bookings o
     where o.visit_id = new.visit_id and o.id <> new.id
       and (o.business_id <> new.business_id
            or o.customer_id is distinct from new.customer_id
            or o.booking_date <> new.booking_date)
  ) then
    raise exception 'VISITA_INVALIDA';
  end if;
  return new;
end;
$$;
revoke all on function guard_booking_visit() from public, anon, authenticated;

-- nome com "zz": gatilhos BEFORE rodam em ordem alfabética, e este precisa
-- rodar DEPOIS do trg_link_booking_customer (que preenche o customer_id)
drop trigger if exists trg_guard_booking_visit on bookings;
drop trigger if exists trg_zz_guard_booking_visit on bookings;
create trigger trg_zz_guard_booking_visit
before insert or update of visit_id, customer_id, booking_date on bookings
for each row execute function guard_booking_visit();


-- =====================================================================
-- PARTE 2 — Horários da visita (só leitura)
-- p_items: [{"service": uuid, "pet": uuid|null, "size": text|null, "coat": text|null}] (1 a 6)
-- =====================================================================
create or replace function manual_visit_slots(
  p_business uuid, p_date date, p_items jsonb, p_time text default null
)
returns table (slot_time text, professional_ids uuid[], total_min int)
language plpgsql stable security definer set search_path = public
as $$
declare
  b      businesses;
  h      business_hours;
  v_now  timestamp;
  v_mine uuid;
  v_all  boolean;
  v_dur  int := 0;
  v_svcs uuid[] := '{}';
  e      jsonb;
  s      services;
  v_size text;
  v_coat text;
  t      time;
  v_endm int;
  v_end  time;
  ids    uuid[];
begin
  if member_role_of(p_business) is null then raise exception 'SEM_PERMISSAO'; end if;
  if p_date is null or (p_time is not null and p_time !~ '^\d{2}:\d{2}$') then raise exception 'DADOS_INVALIDOS'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 6 then
    raise exception 'DADOS_INVALIDOS';
  end if;

  select * into b from businesses where id = p_business;

  for e in select x from jsonb_array_elements(p_items) x loop
    select * into s from services where id = (e->>'service')::uuid and business_id = p_business;
    if not found or s.duration_min is null then return; end if;
    v_size := nullif(e->>'size', '');
    v_coat := case when v_size is null then null else nullif(e->>'coat', '') end;
    if v_size is null and nullif(e->>'pet', '') is not null then
      select pt.size, pet_coat_key(pt.coat_type) into v_size, v_coat
        from pets pt where pt.id = (e->>'pet')::uuid and pt.business_id = p_business;
    end if;
    if v_size is not null and v_size not in ('mini','pequeno','medio','grande','gigante') then
      raise exception 'DADOS_INVALIDOS';
    end if;
    v_dur  := v_dur + coalesce(variant_total_duration(s.id, v_size, v_coat), s.duration_min);
    v_svcs := v_svcs || s.id;
  end loop;

  v_all  := sees_whole_agenda(p_business);
  v_mine := my_professional_id(p_business);
  v_now  := now() at time zone b.timezone;

  if p_time is not null then
    t := p_time::time;
  else
    select * into h from business_hours where business_id = p_business and weekday = extract(dow from p_date)::int;
    if not found or h.closed then return; end if;
    t := h.open_time;
  end if;

  loop
    v_endm := extract(hour from t)::int * 60 + extract(minute from t)::int + v_dur;
    exit when v_endm > 24 * 60;
    exit when p_time is null
          and v_endm > extract(hour from h.close_time)::int * 60 + extract(minute from h.close_time)::int;
    v_end := make_time(v_endm / 60 % 24, v_endm % 60, 0);

    if p_time is not null or (p_date + t) > v_now then
      select array_agg(p.id order by p.sort_order, p.name) into ids
        from professionals p
       where p.business_id = p_business
         and p.active
         and (v_all or p.id = v_mine)
         and not exists (select 1 from unnest(v_svcs) sv where not professional_does_service(p.id, sv))
         and not slot_conflicts_block(p_business, p.id, p_date, t, v_end)
         and not exists (
           select 1 from bookings bk
            where bk.professional_id = p.id
              and bk.status in ('pending', 'confirmed')
              and bk.period && tsrange(p_date + t, p_date + t + make_interval(mins => v_dur), '[)')
         );

      if ids is not null then
        slot_time        := to_char(t, 'HH24:MI');
        professional_ids := ids;
        total_min        := v_dur;
        return next;
      end if;
    end if;

    exit when p_time is not null;
    exit when t + make_interval(mins => b.slot_step_min) <= t;
    t := t + make_interval(mins => b.slot_step_min);
    exit when t >= h.close_time;
  end loop;
end;
$$;

revoke all on function manual_visit_slots(uuid, date, jsonb, text) from public, anon;
grant execute on function manual_visit_slots(uuid, date, jsonb, text) to authenticated;


-- =====================================================================
-- PARTE 3 — Encaixe (cópia da 67) + o pet seguinte da mesma visita
-- =====================================================================
create or replace function guard_manual_booking_plan()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.source in ('manual', 'whatsapp')
     and not coalesce(new.overlay, false)
     and auth.uid() is not null
     and not plan_allows(new.business_id, 'profissional')   -- 67
     and not exists (
       select 1 from manual_booking_slots(new.business_id, new.service_id, new.booking_date) m
        where m.slot_time = to_char(new.start_time, 'HH24:MI')
          and new.professional_id = any(m.professional_ids)
     )
     -- 91: pet seguinte da visita, logo depois do anterior, com o mesmo profissional
     and not (
       new.visit_id is not null and exists (
         select 1 from bookings o
          where o.visit_id = new.visit_id and o.id <> new.id
            and o.professional_id = new.professional_id
            and o.booking_date = new.booking_date
            and o.status in ('pending', 'confirmed')
            and o.end_time = new.start_time
       )
     ) then
    raise exception 'PLANO_PROFISSIONAL_ENCAIXE';   -- 67
  end if;
  return new;
end;
$$;


-- =====================================================================
-- PARTE 4 — Leva e traz avulso no caixa
-- =====================================================================
create table if not exists feature_starts (
  key        text primary key,
  starts_at  timestamptz not null
);
alter table feature_starts enable row level security;   -- sem políticas: só funções e SQL Editor
insert into feature_starts (key, starts_at) values ('leva_e_traz_avulso_caixa', now())
on conflict (key) do nothing;

alter table cash_entries
  add column if not exists transport_booking_id uuid references bookings(id) on delete set null;
create index if not exists cash_entries_transport_booking_idx
  on cash_entries (transport_booking_id) where transport_booking_id is not null;

-- taxa avulsa do agendamento (pacote com leva e traz fixo cobra no pacote, 86)
create or replace function booking_transport_due(p_booking uuid)
returns numeric
language sql stable security definer set search_path = public
as $$
  select case
           when b.transport is null or b.transport = 'nenhum' or coalesce(b.transport_fee, 0) <= 0 then 0
           when b.customer_package_id is not null and exists (
             select 1 from customer_packages cp
              where cp.id = b.customer_package_id and coalesce(cp.transport, 'nenhum') <> 'nenhum') then 0
           else b.transport_fee
         end
    from bookings b
   where b.id = p_booking;
$$;
revoke all on function booking_transport_due(uuid) from public, anon, authenticated;


-- =====================================================================
-- PARTE 5 — Recebimento único do tutor
-- =====================================================================
alter table cash_entries add column if not exists receipt_id uuid;
create index if not exists cash_entries_receipt_idx on cash_entries (receipt_id) where receipt_id is not null;

create or replace function cash_entry_receipt_tag()
returns trigger
language plpgsql set search_path = public
as $$
begin
  if new.receipt_id is null then
    new.receipt_id := nullif(current_setting('genix.receipt_id', true), '')::uuid;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_cash_entry_receipt_tag on cash_entries;
create trigger trg_cash_entry_receipt_tag
before insert on cash_entries
for each row execute function cash_entry_receipt_tag();

-- O que está em aberto do cliente (matriz, recepção e demo)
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
     and v_start is not null and b.created_at >= v_start
     and booking_transport_due(b.id) - coalesce(x.paid, 0) > 0
  order by 3, 4;
end;
$$;

revoke all on function customer_open_items(uuid) from public, anon;
grant execute on function customer_open_items(uuid) to authenticated;

-- Receber de uma vez. p_items: [{"kind": "booking|package|transport", "id": uuid}];
-- p_payments: [{method, amount}] (1 a 4). Reparte do mais antigo para o mais novo.
-- Erros: NAO_ENCONTRADO | SEM_PERMISSAO | PLANO_GRATIS | DADOS_INVALIDOS |
--        VALOR_ACIMA_DO_SALDO | DATA_INVALIDA (+ os das funções da 68)
create or replace function register_customer_payment(p_customer uuid, p_items jsonb, p_payments jsonb, p_date date)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  c         customers;
  v_today   date;
  v_total   numeric;
  v_due     numeric := 0;
  v_receipt uuid := gen_random_uuid();
  it        record;
  pay       jsonb := '[]'::jsonb;   -- fila das formas: [{method, amount}]
  parts     jsonb;
  need      numeric;
  take      numeric;
  head      jsonb;
  v_n       int := 0;
  v_paid    numeric;
begin
  select * into c from customers where id = p_customer;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if coalesce(member_role_of(c.business_id) in ('owner', 'reception'), false) = false then raise exception 'SEM_PERMISSAO'; end if;
  if access_tier(c.business_id) <> 'completo' then raise exception 'PLANO_GRATIS'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception 'DADOS_INVALIDOS';
  end if;
  v_total := payment_parts_total(p_payments);
  select (now() at time zone coalesce(timezone, 'America/Sao_Paulo'))::date into v_today from businesses where id = c.business_id;
  if p_date is null or p_date > v_today or p_date < v_today - 3650 then raise exception 'DATA_INVALIDA'; end if;

  -- itens escolhidos que estão mesmo em aberto (e são deste cliente), do mais antigo ao mais novo
  create temp table if not exists _rcp (kind text, id uuid, ref_date date, balance numeric) on commit drop;
  delete from _rcp where true;
  insert into _rcp (kind, id, ref_date, balance)
  select o.kind, o.id, o.ref_date, o.balance
    from customer_open_items(c.id) o
    join (select distinct x->>'kind' as kind, (x->>'id')::uuid as id from jsonb_array_elements(p_items) x) s
      on s.kind = o.kind and s.id = o.id;
  if (select count(*) from _rcp) <> (select count(distinct (x->>'kind', x->>'id')) from jsonb_array_elements(p_items) x) then
    raise exception 'DADOS_INVALIDOS';   -- item de outro cliente, já pago ou inexistente
  end if;
  select coalesce(sum(balance), 0) into v_due from _rcp;
  if v_total > v_due then raise exception 'VALOR_ACIMA_DO_SALDO'; end if;

  perform set_config('genix.receipt_id', v_receipt::text, true);
  pay := p_payments;

  for it in select * from _rcp order by ref_date, kind, id loop
    exit when jsonb_array_length(pay) = 0;
    need  := it.balance;
    parts := '[]'::jsonb;
    while need > 0 and jsonb_array_length(pay) > 0 loop
      head := pay->0;
      take := least(need, (head->>'amount')::numeric);
      parts := parts || jsonb_build_array(jsonb_build_object('method', head->>'method', 'amount', take));
      need := need - take;
      if take < (head->>'amount')::numeric then
        pay := jsonb_set(pay, '{0,amount}', to_jsonb((head->>'amount')::numeric - take));
      else
        pay := pay - 0;
      end if;
    end loop;
    continue when jsonb_array_length(parts) = 0;

    if it.kind = 'booking' then
      perform register_booking_payment(it.id, parts, p_date);
    elsif it.kind = 'package' then
      perform register_package_payment(it.id, parts, p_date);
    else
      insert into cash_entries (business_id, transport_booking_id, kind, category, method, description, amount, entry_date, created_by)
      select c.business_id, it.id, 'income', 'leva_e_traz', (x->>'method')::payment_method,
             'Leva e traz — ' || c.name, (x->>'amount')::numeric, p_date, auth.uid()
        from jsonb_array_elements(parts) x;
    end if;
    v_n := v_n + 1;
  end loop;

  perform set_config('genix.receipt_id', '', true);
  select coalesce(sum(amount), 0) into v_paid from cash_entries where receipt_id = v_receipt and kind = 'income';

  return json_build_object('ok', true, 'receipt_id', v_receipt, 'items', v_n, 'paid', v_paid, 'remaining', v_due - v_total);
end;
$$;

revoke all on function register_customer_payment(uuid, jsonb, jsonb, date) from public, anon;
grant execute on function register_customer_payment(uuid, jsonb, jsonb, date) to authenticated;

commit;


-- =====================================================================
-- REVERSÃO (não roda junto)
-- =====================================================================
-- begin;
-- drop function if exists register_customer_payment(uuid, jsonb, jsonb, date);
-- drop function if exists customer_open_items(uuid);
-- drop trigger if exists trg_cash_entry_receipt_tag on cash_entries;
-- drop function if exists cash_entry_receipt_tag();
-- drop function if exists booking_transport_due(uuid);
-- drop index if exists cash_entries_receipt_idx;
-- drop index if exists cash_entries_transport_booking_idx;
-- alter table cash_entries drop column if exists receipt_id, drop column if exists transport_booking_id;
-- drop table if exists feature_starts;
-- -- guard_manual_booking_plan: recriar o corpo da 67
-- drop function if exists manual_visit_slots(uuid, date, jsonb, text);
-- drop trigger if exists trg_zz_guard_booking_visit on bookings;
-- drop function if exists guard_booking_visit();
-- drop index if exists bookings_visit_idx;
-- alter table bookings drop column if exists visit_id;
-- commit;
