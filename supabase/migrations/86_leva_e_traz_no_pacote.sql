-- =====================================================================
-- 86 — Leva e traz fixo no pacote (nicho banho e tosa)
--
-- Pedido (08/12/2026):
--   * na venda do pacote, leva e traz opcional: nenhum, só ida (busca),
--     só volta (entrega) ou ida e volta;
--   * no card do pacote, “Leva e traz fixo” para ligar, trocar ou desligar
--     depois. Vale para as sessões de hoje em diante (pendentes e
--     confirmadas) e cria/tira as paradas do motorista;
--   * decisão do Leonardo: o valor do leva e traz JÁ VEM NO PREÇO do
--     pacote, mas é LANÇADO SEPARADO no caixa.
--
-- Como fica:
--   * customer_packages.transport / transport_fee (taxa por sessão, vai
--     para cada agendamento, como hoje) / transport_total (quanto do preço
--     do pacote é leva e traz; sempre menor que o preço).
--   * Só muda por set_package_transport (matriz e recepção, Profissional+,
--     pacote não cancelado). customer_packages não tem política de escrita
--     para o app: as outras funções não mexem nessas colunas.
--   * Sessão nova do pacote (Novo agendamento, datas fixas, renovação)
--     já nasce com o leva e traz do pacote e com as paradas.
--   * Renovação (72): o pacote novo herda o leva e traz do anterior.
--   * Caixa: cada entrada do pacote (venda paga na hora, Registrar
--     pagamento, pagamento em partes) é dividida na proporção
--     transport_total ÷ preço: a parte do leva e traz vira uma entrada
--     própria, categoria “Leva e traz”, ligada ao mesmo pacote e à entrada
--     de origem (cash_entries.split_of; excluir a de origem exclui a
--     parte). A soma continua igual: saldo, “Falta R$ X” e pago × pendente
--     não mudam. Mudou o leva e traz ou o preço: a divisão é refeita.
--
-- Aditiva; reversão comentada no final.
-- =====================================================================

-- valor novo de categoria do caixa (fora da transação, como na 19;
-- só é usado em tempo de execução, nunca nesta migration)
alter type cash_category add value if not exists 'leva_e_traz';

begin;

-- =====================================================================
-- PARTE 1 — Colunas
-- =====================================================================
alter table customer_packages
  add column if not exists transport       text not null default 'nenhum'
    check (transport in ('nenhum','busca','entrega','busca_entrega')),
  add column if not exists transport_fee   numeric(10,2) not null default 0
    check (transport_fee >= 0 and transport_fee <= 9999),
  add column if not exists transport_total numeric(10,2) not null default 0
    check (transport_total >= 0);

alter table cash_entries
  add column if not exists split_of uuid references cash_entries(id) on delete cascade;
create index if not exists cash_entries_split_of_idx on cash_entries (split_of) where split_of is not null;


-- =====================================================================
-- PARTE 2 — Paradas do motorista de 1 agendamento (interna)
-- Deixa as paradas iguais ao bookings.transport: tira as que sobram
-- (só as que não começaram) e cria as que faltam. Motorista: o que já
-- está nas paradas do agendamento ou, se houver só 1 ativo, ele.
-- Devolve false se uma parada que precisava sair já começou.
-- =====================================================================
create or replace function booking_transport_routes(p_booking uuid)
returns boolean
language plpgsql volatile security definer set search_path = public
as $$
declare
  b        bookings;
  v_want   text[];
  v_driver uuid;
begin
  select * into b from bookings where id = p_booking;
  if not found then return true; end if;
  v_want := case b.transport
              when 'busca_entrega' then array['busca', 'entrega']
              when 'nenhum' then array[]::text[]
              else array[b.transport]
            end;

  if exists (select 1 from transport_routes r
              where r.booking_id = b.id and not (r.kind = any (v_want))
                and r.status not in ('aguardando', 'cancelado')) then
    return false;
  end if;
  delete from transport_routes r where r.booking_id = b.id and not (r.kind = any (v_want));

  if cardinality(v_want) = 0 then return true; end if;

  select r.driver_id into v_driver from transport_routes r
   where r.booking_id = b.id and r.driver_id is not null limit 1;
  if v_driver is null then
    select min(d.id::text)::uuid into v_driver from business_drivers d
     where d.business_id = b.business_id and d.active
    having count(*) = 1;
  end if;

  insert into transport_routes (business_id, booking_id, kind, driver_id)
  select b.business_id, b.id, k, v_driver
    from unnest(v_want) k
   where not exists (select 1 from transport_routes r where r.booking_id = b.id and r.kind = k);
  return true;
end;
$$;
revoke all on function booking_transport_routes(uuid) from public, anon, authenticated;


-- =====================================================================
-- PARTE 3 — Sessão nova do pacote nasce com o leva e traz do pacote
-- Só quando o agendamento chega sem leva e traz (o Novo agendamento
-- pode gravar outro depois, pelo caminho de sempre).
-- =====================================================================
create or replace function booking_package_transport_fill()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  cp customer_packages;
begin
  if new.customer_package_id is null or new.transport <> 'nenhum'
     or new.status not in ('pending', 'confirmed') then
    return new;
  end if;
  select * into cp from customer_packages where id = new.customer_package_id;
  if found and cp.transport <> 'nenhum' then
    new.transport := cp.transport;
    new.transport_fee := cp.transport_fee;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_booking_package_transport_fill on bookings;
create trigger trg_booking_package_transport_fill
before insert on bookings
for each row execute function booking_package_transport_fill();

create or replace function booking_package_transport_routes()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.customer_package_id is not null and new.transport <> 'nenhum' then
    perform booking_transport_routes(new.id);
  end if;
  return null;
end;
$$;

drop trigger if exists trg_booking_package_transport_routes on bookings;
create trigger trg_booking_package_transport_routes
after insert on bookings
for each row execute function booking_package_transport_routes();


-- =====================================================================
-- PARTE 4 — Renovação (72): o pacote novo herda o leva e traz
-- Pacote novo sem renovação nasce sem leva e traz (a venda grava depois,
-- por set_package_transport).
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
      new.transport_total := case when old_cp.transport_total < new.price then old_cp.transport_total else 0 end;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_customer_package_transport_inherit on customer_packages;
create trigger trg_customer_package_transport_inherit
before insert on customer_packages
for each row execute function customer_package_transport_inherit();


-- =====================================================================
-- PARTE 5 — Caixa: parte do leva e traz lançada separada
-- package_transport_resplit(p): junta de volta as partes já separadas e
-- separa de novo, entrada por entrada, na proporção transport_total ÷
-- preço (arredondamento acumulado: pago tudo = exatamente o
-- transport_total). Sinal genix.transport_split evita voltar ao gatilho.
-- =====================================================================
create or replace function package_transport_resplit(p_package uuid)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  cp       customer_packages;
  e        record;
  v_flag   text := coalesce(current_setting('genix.transport_split', true), '');
  v_paid   numeric := 0;
  v_alloc  numeric := 0;
  v_share  numeric;
begin
  if p_package is null then return; end if;
  select * into cp from customer_packages where id = p_package for update;
  if not found then return; end if;

  perform set_config('genix.transport_split', '1', true);

  -- 1) junta: apaga cada parte e devolve o valor à entrada de origem
  for e in
    select c.id, c.split_of, c.amount from cash_entries c
     where c.customer_package_id = p_package and c.split_of is not null
  loop
    -- apaga antes de devolver: a conferência do saldo (68) não conta duas vezes
    delete from cash_entries where id = e.id;
    update cash_entries set amount = amount + e.amount where id = e.split_of;
  end loop;

  -- 2) separa de novo
  if cp.transport <> 'nenhum' and cp.transport_total > 0 and cp.price > 0 and cp.transport_total < cp.price then
    for e in
      select c.* from cash_entries c
       where c.customer_package_id = p_package and c.kind = 'income' and c.split_of is null
       order by c.entry_date, c.created_at, c.id
    loop
      v_paid := v_paid + e.amount;
      v_share := round(least(v_paid, cp.price) * cp.transport_total / cp.price, 2) - v_alloc;
      if v_share >= e.amount then v_share := e.amount - 0.01; end if;
      if v_share > 0 then
        update cash_entries set amount = amount - v_share where id = e.id;
        insert into cash_entries (business_id, kind, category, method, description, amount, entry_date,
                                  created_by, customer_package_id, split_of)
        values (e.business_id, 'income', 'leva_e_traz', e.method,
                left('Leva e traz · ' || coalesce(e.description, 'Pacote ' || cp.name), 200),
                v_share, e.entry_date, e.created_by, p_package, e.id);
        v_alloc := v_alloc + v_share;
      end if;
    end loop;
  end if;

  perform set_config('genix.transport_split', v_flag, true);
end;
$$;
revoke all on function package_transport_resplit(uuid) from public, anon, authenticated;

-- entrada de pacote nova ou mudada (inclusive o vínculo da venda paga na
-- hora, 68): refaz a divisão daquele pacote
create or replace function cash_entry_transport_split()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if coalesce(current_setting('genix.transport_split', true), '') = '1' then return null; end if;
  if new.split_of is not null then return null; end if;
  if tg_op = 'UPDATE' and old.customer_package_id is not null
     and old.customer_package_id is distinct from new.customer_package_id then
    perform package_transport_resplit(old.customer_package_id);
  end if;
  if new.customer_package_id is not null
     and (exists (select 1 from customer_packages cp
                   where cp.id = new.customer_package_id and cp.transport_total > 0)
          or exists (select 1 from cash_entries s where s.split_of = new.id)) then
    perform package_transport_resplit(new.customer_package_id);
  end if;
  return null;
end;
$$;

drop trigger if exists trg_cash_entry_transport_split on cash_entries;
create trigger trg_cash_entry_transport_split
after insert or update of amount, customer_package_id, kind on cash_entries
for each row execute function cash_entry_transport_split();

-- preço do pacote mudou (Editar pacote, 73): a parte do leva e traz
-- nunca passa do preço; a divisão do caixa é refeita
create or replace function customer_package_transport_price()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.transport_total >= new.price then
    new.transport_total := 0;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_customer_package_transport_price on customer_packages;
create trigger trg_customer_package_transport_price
before update of price on customer_packages
for each row execute function customer_package_transport_price();

create or replace function customer_package_transport_resplit_after()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.price is distinct from old.price or new.transport_total is distinct from old.transport_total
     or new.transport is distinct from old.transport then
    perform package_transport_resplit(new.id);
  end if;
  return null;
end;
$$;

drop trigger if exists trg_customer_package_transport_resplit on customer_packages;
create trigger trg_customer_package_transport_resplit
after update of price, transport, transport_total on customer_packages
for each row execute function customer_package_transport_resplit_after();


-- =====================================================================
-- PARTE 6 — set_package_transport (a tela chama esta)
-- p_transport: nenhum | busca | entrega | busca_entrega
-- p_fee: taxa por sessão (vai para cada agendamento)
-- p_total: quanto do preço do pacote é leva e traz (< preço)
-- Aplica nas sessões de hoje em diante (pendentes/confirmadas). Sessão
-- com busca/entrega que já começou e precisaria sair fica como está.
-- Devolve {sessions, kept}.
-- Erros: NAO_ENCONTRADO | SEM_PERMISSAO | PLANO_PROFISSIONAL |
--        PACOTE_CANCELADO | DADOS_INVALIDOS | TRANSPORTE_ACIMA_DO_PRECO
-- =====================================================================
create or replace function set_package_transport(p_package uuid, p_transport text, p_fee numeric, p_total numeric)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  cp       customer_packages;
  v_role   text;
  v_today  date;
  v_fee    numeric := case when p_transport = 'nenhum' then 0 else round(coalesce(p_fee, 0), 2) end;
  v_total  numeric := case when p_transport = 'nenhum' then 0 else round(coalesce(p_total, 0), 2) end;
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
     or v_fee < 0 or v_fee > 9999 or v_total < 0 then
    raise exception 'DADOS_INVALIDOS';
  end if;
  if v_total > 0 and v_total >= cp.price then raise exception 'TRANSPORTE_ACIMA_DO_PRECO'; end if;

  update customer_packages
     set transport = p_transport, transport_fee = v_fee, transport_total = v_total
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
            'from', cp.transport, 'to', p_transport, 'fee', v_fee, 'total', v_total,
            'sessions', v_n, 'kept', v_kept)));

  return json_build_object('sessions', v_n, 'kept', v_kept);
end;
$$;
revoke all on function set_package_transport(uuid, text, numeric, numeric) from public, anon;
grant execute on function set_package_transport(uuid, text, numeric, numeric) to authenticated;

commit;


-- =====================================================================
-- Conferência (depois do commit)
-- =====================================================================
-- select column_name from information_schema.columns
--  where table_name = 'customer_packages' and column_name like 'transport%' order by 1;
-- select enum_range(null::cash_category);   -- inclui leva_e_traz


-- =====================================================================
-- REVERSÃO (antes, junte as partes do caixa: para cada pacote com
-- transport_total > 0, rode
--   update customer_packages set transport_total = 0 where transport_total > 0;
-- o gatilho devolve as partes às entradas de origem)
-- O valor 'leva_e_traz' de cash_category não pode ser removido no
-- Postgres; fica sem uso.
-- =====================================================================
-- begin;
-- drop function if exists set_package_transport(uuid, text, numeric, numeric);
-- drop trigger if exists trg_customer_package_transport_resplit on customer_packages;
-- drop trigger if exists trg_customer_package_transport_price on customer_packages;
-- drop trigger if exists trg_cash_entry_transport_split on cash_entries;
-- drop trigger if exists trg_customer_package_transport_inherit on customer_packages;
-- drop trigger if exists trg_booking_package_transport_routes on bookings;
-- drop trigger if exists trg_booking_package_transport_fill on bookings;
-- drop function if exists customer_package_transport_resplit_after();
-- drop function if exists customer_package_transport_price();
-- drop function if exists cash_entry_transport_split();
-- drop function if exists package_transport_resplit(uuid);
-- drop function if exists customer_package_transport_inherit();
-- drop function if exists booking_package_transport_routes();
-- drop function if exists booking_package_transport_fill();
-- drop function if exists booking_transport_routes(uuid);
-- drop index if exists cash_entries_split_of_idx;
-- alter table cash_entries drop column if exists split_of;
-- alter table customer_packages
--   drop column if exists transport_total,
--   drop column if exists transport_fee,
--   drop column if exists transport;
-- commit;
