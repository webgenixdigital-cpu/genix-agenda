-- =====================================================================
-- 85 — Bairros do leva e traz (com preço) e endereço do tutor em partes
--
-- Pedido (08/12/2026, nicho banho e tosa):
--   * cadastro de BAIRROS com o valor da ida (busca), da volta (entrega) e
--     de ida e volta. A taxa do leva e traz passa a vir do bairro do tutor
--     (continua editável em cada agendamento);
--   * endereço do tutor separado: CEP, rua, número, complemento e bairro.
--
-- Compatibilidade: customers.address (texto) CONTINUA sendo o endereço que
-- o motorista, o quadro do leva e traz e o mapa leem. Quando a rua é
-- preenchida, o gatilho compose_customer_address monta esse texto:
--   “Rua X, 123 - apto 4 - Centro - CEP 37500-000”.
-- Sem rua (cadastros antigos), o texto antigo fica como está (“endereço
-- antigo” na tela, até alguém preencher as partes). Nenhum dado é apagado.
--
--   * transport_districts: 1 linha por bairro do espaço; nome único por
--     espaço (sem diferenciar maiúsculas). Leitura: membros do espaço.
--     Escrita: só a matriz (is_business_owner). Bairro desativado continua
--     ligado aos tutores, mas some da lista para novos cadastros.
--   * customers.address_district_id: o bairro da lista (taxa);
--     customers.address_district: o nome (sempre gravado; serve também
--     para “outro bairro” fora da lista). Renomear o bairro atualiza o
--     nome nos tutores ligados (e o texto montado).
--
-- Aditiva; reversão comentada no final.
-- =====================================================================

begin;

-- =====================================================================
-- PARTE 1 — Bairros
-- =====================================================================
create table if not exists transport_districts (
  id              uuid primary key default gen_random_uuid(),
  business_id     uuid not null references businesses(id) on delete cascade,
  name            text not null check (length(btrim(name)) between 2 and 60),
  fee_ida         numeric(10,2) not null default 0 check (fee_ida >= 0 and fee_ida <= 9999),
  fee_volta       numeric(10,2) not null default 0 check (fee_volta >= 0 and fee_volta <= 9999),
  fee_ida_volta   numeric(10,2) not null default 0 check (fee_ida_volta >= 0 and fee_ida_volta <= 9999),
  active          boolean not null default true,
  created_at      timestamptz not null default now()
);

create unique index if not exists transport_districts_name_uq
  on transport_districts (business_id, lower(btrim(name)));

alter table transport_districts enable row level security;

drop policy if exists "membro le bairros" on transport_districts;
drop policy if exists "matriz gerencia bairros" on transport_districts;
create policy "membro le bairros" on transport_districts for select to authenticated
  using (is_business_member(business_id));
create policy "matriz gerencia bairros" on transport_districts for all to authenticated
  using (is_business_owner(business_id)) with check (is_business_owner(business_id));

comment on table transport_districts is
  '85: bairros do leva e traz com o valor da ida (busca), volta (entrega) e ida e volta';


-- =====================================================================
-- PARTE 2 — Endereço do tutor em partes
-- =====================================================================
alter table customers add column if not exists address_cep          text;
alter table customers add column if not exists address_street       text;
alter table customers add column if not exists address_number       text;
alter table customers add column if not exists address_complement   text;
alter table customers add column if not exists address_district     text;
alter table customers add column if not exists address_district_id  uuid
  references transport_districts(id) on delete set null;

create index if not exists idx_customers_district on customers (address_district_id)
  where address_district_id is not null;

-- bairro da lista precisa ser do mesmo espaço do cliente
create or replace function compose_customer_address()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  d transport_districts;
begin
  if new.address_district_id is not null then
    select * into d from transport_districts where id = new.address_district_id;
    if not found or d.business_id <> new.business_id then
      raise exception 'BAIRRO_INVALIDO';
    end if;
    new.address_district := d.name;
  end if;

  new.address_cep        := nullif(btrim(new.address_cep), '');
  new.address_street     := nullif(btrim(new.address_street), '');
  new.address_number     := nullif(btrim(new.address_number), '');
  new.address_complement := nullif(btrim(new.address_complement), '');
  new.address_district   := nullif(btrim(new.address_district), '');

  -- com rua: o texto lido pelo motorista e pelo mapa é montado aqui
  if new.address_street is not null then
    new.address := concat_ws(' - ',
      new.address_street || coalesce(', ' || new.address_number, ''),
      new.address_complement,
      new.address_district,
      'CEP ' || new.address_cep);
  end if;
  return new;
end;
$$;
revoke all on function compose_customer_address() from public, anon, authenticated;

drop trigger if exists trg_compose_customer_address on customers;
create trigger trg_compose_customer_address
before insert or update of address_cep, address_street, address_number, address_complement, address_district, address_district_id
on customers
for each row execute function compose_customer_address();

-- renomear o bairro: atualiza o nome (e o texto montado) dos tutores ligados
create or replace function district_renamed()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.name is distinct from old.name then
    update customers
       set address_district = new.name
     where address_district_id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function district_renamed() from public, anon, authenticated;

drop trigger if exists trg_district_renamed on transport_districts;
create trigger trg_district_renamed
after update of name on transport_districts
for each row execute function district_renamed();

commit;


-- =====================================================================
-- Conferência (depois do commit)
-- =====================================================================
-- select column_name from information_schema.columns
--  where table_name = 'customers' and column_name like 'address_%' order by 1;
-- select count(*) from transport_districts;   -- 0 até a matriz cadastrar


-- =====================================================================
-- REVERSÃO (o texto customers.address montado continua como está)
-- =====================================================================
-- begin;
-- drop trigger if exists trg_district_renamed on transport_districts;
-- drop trigger if exists trg_compose_customer_address on customers;
-- drop function if exists district_renamed();
-- drop function if exists compose_customer_address();
-- alter table customers
--   drop column if exists address_district_id,
--   drop column if exists address_district,
--   drop column if exists address_complement,
--   drop column if exists address_number,
--   drop column if exists address_street,
--   drop column if exists address_cep;
-- drop table if exists transport_districts;
-- commit;
