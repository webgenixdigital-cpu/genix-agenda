-- =====================================================================
-- 88 — Serviço por porte e pelagem: tempo, valor e custo (fase 6, nicho pet)
--
-- PARTE 1 — service_pet_prices (71): o preço pode ficar vazio (linha só com
--   tempo). get_pet_service_price passa a escolher CAMPO A CAMPO:
--   porte+pelagem > porte (qualquer pelagem) > serviço. Mesma assinatura.
--   get_pet_service_duration(serviço, pet) = tempo de um serviço comum, com a
--   origem; pet_service_total_duration(serviço, pet) = tempo do serviço ou do
--   combo (soma dos serviços dele) para o pet.
-- PARTE 2 — service_pet_costs: custo por porte × pelagem, NUMA TABELA SÓ DA
--   MATRIZ (service_pet_prices é pública por causa da vitrine; custo nunca
--   pode ficar lá). Grava só por save_service_pet_costs (matriz, Básico+).
-- PARTE 3 — Custo na conclusão (69): service_direct_cost(serviço, pet)
--   (porte+pelagem > porte > custo do serviço) e booking_cost_snapshot usando
--   o pet do agendamento. A margem passa a usar o custo do porte.
-- PARTE 4 — Tempo do pet no agendamento: apply_pet_prices (76) também ajusta
--   a DURAÇÃO dos itens (só quando há tempo por porte, como o preço) e o
--   recalc_booking refaz o término. Regra de segurança: o tempo maior NUNCA
--   derruba o agendamento. Se bater em outro atendimento (no_overlap /
--   encaixe sobreposto), em bloqueio que o horário antigo não pegava, na
--   meia-noite, ou se o próprio agendamento for um encaixe sobreposto, fica o
--   tempo anterior e bookings.pet_duration_wanted guarda o tempo que não coube
--   (aviso no card). Remarcar (data, horário ou profissional) tenta de novo.
--   Agendamentos que já existem NÃO mudam quando a grade muda (decisão de
--   09/12): só quando o pet é ligado/trocado ou um serviço é incluído.
-- PARTE 5 — manual_booking_slots (47) ganha p_pet: os horários livres do
--   Novo agendamento usam o tempo do pet. A versão de 4 parâmetros sai (a
--   nova aceita a chamada antiga: p_pet tem default null).
--
-- Vitrine, prévias de recorrência e de datas fixas: continuam com o tempo do
-- serviço; quando o pet entra no agendamento, vale a PARTE 4 (só se couber).
-- Demais nichos: sem pet, nada muda.
-- Aditiva; reversão comentada no final.
-- =====================================================================

begin;

-- =====================================================================
-- PARTE 1 — Preço e tempo campo a campo
-- =====================================================================
alter table service_pet_prices alter column price drop not null;
alter table service_pet_prices drop constraint if exists service_pet_prices_has_value;
alter table service_pet_prices add constraint service_pet_prices_has_value
  check (price is not null or duration_min is not null);

create or replace function public.get_pet_service_price(p_service_id uuid, p_pet_id uuid)
returns table(price numeric, duration_min smallint, source text)
language sql stable security invoker set search_path = public as $$
  with s as (select id, price, duration_min from public.services where id = p_service_id),
       p as (select size, public.pet_coat_key(coat_type) ck from public.pets where id = p_pet_id),
       ex as (select spp.price, spp.duration_min
                from public.service_pet_prices spp, p
               where spp.service_id = p_service_id and spp.size = p.size
                 and p.ck is not null and spp.coat_key = p.ck),
       an as (select spp.price, spp.duration_min
                from public.service_pet_prices spp, p
               where spp.service_id = p_service_id and spp.size = p.size and spp.coat_key is null)
  select coalesce((select ex.price from ex), (select an.price from an), s.price),
         coalesce((select ex.duration_min from ex), (select an.duration_min from an), s.duration_min),
         case when (select ex.price from ex) is not null then 'porte_pelagem'
              when (select an.price from an) is not null then 'porte'
              else 'base' end
    from s
$$;

-- tempo de um serviço comum para o pet (origem: porte_pelagem | porte | base)
create or replace function public.get_pet_service_duration(p_service_id uuid, p_pet_id uuid)
returns table(duration_min int, source text)
language sql stable security invoker set search_path = public as $$
  with s as (select id, duration_min from public.services where id = p_service_id),
       p as (select size, public.pet_coat_key(coat_type) ck from public.pets where id = p_pet_id),
       ex as (select spp.duration_min
                from public.service_pet_prices spp, p
               where spp.service_id = p_service_id and spp.size = p.size
                 and p.ck is not null and spp.coat_key = p.ck),
       an as (select spp.duration_min
                from public.service_pet_prices spp, p
               where spp.service_id = p_service_id and spp.size = p.size and spp.coat_key is null)
  select coalesce((select ex.duration_min from ex), (select an.duration_min from an), s.duration_min)::int,
         case when (select ex.duration_min from ex) is not null then 'porte_pelagem'
              when (select an.duration_min from an) is not null then 'porte'
              else 'base' end
    from s
$$;

-- tempo total do serviço ou combo para o pet (sem pet = duração do serviço)
create or replace function public.pet_service_total_duration(p_service uuid, p_pet uuid)
returns int
language plpgsql stable security definer set search_path = public as $$
declare
  s services;
  v_sum int := 0;
  r record;
begin
  select * into s from services where id = p_service;
  if not found then return null; end if;
  if p_pet is null then return s.duration_min; end if;
  if s.kind = 'combo' then
    for r in select ci.service_id from combo_items ci where ci.combo_id = s.id loop
      v_sum := v_sum + coalesce((select d.duration_min from get_pet_service_duration(r.service_id, p_pet) d), 0);
    end loop;
    return case when v_sum > 0 then v_sum else s.duration_min end;
  end if;
  return coalesce((select d.duration_min from get_pet_service_duration(s.id, p_pet) d), s.duration_min);
end;
$$;

revoke all on function get_pet_service_duration(uuid, uuid) from public, anon;
grant execute on function get_pet_service_duration(uuid, uuid) to authenticated;
revoke all on function pet_service_total_duration(uuid, uuid) from public, anon, authenticated;


-- =====================================================================
-- PARTE 2 — Custo por porte × pelagem (só a matriz)
-- =====================================================================
create table if not exists service_pet_costs (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  service_id  uuid not null references services(id) on delete cascade,
  size        text not null check (size in ('mini','pequeno','medio','grande','gigante')),
  coat_key    text check (coat_key in ('curta','media','longa','crespa','dupla')),
  cost        numeric(10,2) not null check (cost >= 0 and cost <= 99999),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now()
);
create unique index if not exists service_pet_costs_uniq
  on service_pet_costs (service_id, size, coalesce(coat_key, '*'));
create index if not exists service_pet_costs_business_idx on service_pet_costs (business_id);

alter table service_pet_costs enable row level security;
drop policy if exists "matriz ve custo pet" on service_pet_costs;
create policy "matriz ve custo pet" on service_pet_costs
  for select to authenticated
  using (coalesce(member_role_of(business_id) in ('owner', 'viewer'), false));
-- sem política de escrita: só save_service_pet_costs
revoke all on service_pet_costs from anon;
grant select on service_pet_costs to authenticated;

-- Troca a grade inteira de custos de um serviço: p_cells = [{size, coat_key, cost}]
-- (lista vazia apaga). Erros: NAO_ENCONTRADO | SEM_PERMISSAO | PLANO_BASICO | VALOR_INVALIDO
create or replace function save_service_pet_costs(p_service uuid, p_cells jsonb)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  s services;
  c jsonb;
  v_cost numeric;
begin
  select * into s from services where id = p_service;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if coalesce(member_role_of(s.business_id) = 'owner', false) = false then raise exception 'SEM_PERMISSAO'; end if;
  if not plan_allows(s.business_id, 'basico') then raise exception 'PLANO_BASICO'; end if;
  if p_cells is null or jsonb_typeof(p_cells) <> 'array' or jsonb_array_length(p_cells) > 30 then
    raise exception 'VALOR_INVALIDO';
  end if;

  for c in select * from jsonb_array_elements(p_cells) loop
    v_cost := (c->>'cost')::numeric;
    if (c->>'size') not in ('mini','pequeno','medio','grande','gigante')
       or (c->>'coat_key' is not null and (c->>'coat_key') not in ('curta','media','longa','crespa','dupla'))
       or v_cost is null or v_cost < 0 or v_cost > 99999 then
      raise exception 'VALOR_INVALIDO';
    end if;
  end loop;

  delete from service_pet_costs where service_id = s.id;
  insert into service_pet_costs (business_id, service_id, size, coat_key, cost, updated_by)
  select s.business_id, s.id, x->>'size', x->>'coat_key', round((x->>'cost')::numeric, 2), auth.uid()
    from jsonb_array_elements(p_cells) x;
exception
  when unique_violation then raise exception 'VALOR_INVALIDO';
end;
$$;
revoke all on function save_service_pet_costs(uuid, jsonb) from public, anon;
grant execute on function save_service_pet_costs(uuid, jsonb) to authenticated;


-- =====================================================================
-- PARTE 3 — Custo do pet na conclusão (69)
-- =====================================================================
create or replace function service_direct_cost(p_service uuid, p_pet uuid)
returns numeric
language plpgsql stable security definer set search_path = public
as $$
declare
  v_kind text;
  v_size text;
  v_ck   text;
  v_cost numeric;
  c      service_costs;
  v_sum  numeric := 0;
  v_one  numeric;
  r      record;
begin
  if p_service is null then return null; end if;
  if p_pet is null then return service_direct_cost(p_service); end if;
  select kind into v_kind from services where id = p_service;
  if not found then return null; end if;

  if v_kind = 'combo' then
    select * into c from service_costs where service_id = p_service;
    if c.cost_override is not null then return c.cost_override; end if;
    for r in select service_id from combo_items where combo_id = p_service loop
      v_one := service_direct_cost(r.service_id, p_pet);
      if v_one is null then return null; end if;
      v_sum := v_sum + v_one;
    end loop;
    return v_sum;
  end if;

  select size, pet_coat_key(coat_type) into v_size, v_ck from pets where id = p_pet;
  if v_size is not null then
    select pc.cost into v_cost
      from service_pet_costs pc
     where pc.service_id = p_service and pc.size = v_size
       and (pc.coat_key is null or (v_ck is not null and pc.coat_key = v_ck))
     order by (pc.coat_key is null)   -- pelagem preenchida vence
     limit 1;
    if v_cost is not null then return v_cost; end if;
  end if;
  return service_direct_cost(p_service);
end;
$$;
revoke all on function service_direct_cost(uuid, uuid) from public, anon, authenticated;

create or replace function booking_cost_snapshot(p_booking uuid)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  bk bookings;
begin
  select * into bk from bookings where id = p_booking;
  if not found then return; end if;
  delete from booking_item_costs where booking_id = bk.id;

  if exists (select 1 from booking_items where booking_id = bk.id) then
    insert into booking_item_costs (booking_item_id, booking_id, business_id, cost)
    select i.id, i.booking_id, i.business_id,
           case
             when sc.cost_override is not null and i.combo_group is not null then
               case when i.gsum > 0 then round(sc.cost_override * i.price / i.gsum, 2)
                    else round(sc.cost_override / i.gcount, 2) end
             else service_direct_cost(i.service_id, bk.pet_id)   -- 88: custo do porte do pet
           end
      from (select x.*,
                   sum(x.price) over (partition by x.combo_group) as gsum,
                   count(*)     over (partition by x.combo_group) as gcount
              from booking_items x
             where x.booking_id = bk.id) i
      left join service_costs sc on sc.service_id = i.combo_id;
  else
    insert into booking_item_costs (booking_item_id, booking_id, business_id, cost)
    values (null, bk.id, bk.business_id, service_direct_cost(bk.service_id, bk.pet_id));
  end if;
end;
$$;
revoke all on function booking_cost_snapshot(uuid) from public, anon, authenticated;


-- =====================================================================
-- PARTE 4 — Tempo do pet no agendamento
-- =====================================================================
-- tempo do porte que NÃO coube (null = tudo certo); aviso no card
alter table bookings add column if not exists pet_duration_wanted smallint;

create or replace function apply_pet_prices(p_booking uuid)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  bk      bookings;
  nb      bookings;
  g       record;
  r       record;
  v_n     int;
  v_base  numeric;
  v_pet   numeric;
  v_i     int;
  v_acc   numeric;
  v_total numeric;
  v_price numeric;
  v_changed boolean := false;
  v_dur_changed boolean := false;
  v_wanted int;
  v_old_end time;
  v_new_endm int;
begin
  select * into bk from bookings where id = p_booking;
  if not found or bk.pet_id is null or bk.status not in ('pending', 'confirmed') then return; end if;

  -- ---------------------------------------------------------------
  -- PREÇO (igual à 76)
  -- ---------------------------------------------------------------
  with novo as (
    select i.id, pp.price, pp.source
      from booking_items i
      cross join lateral get_pet_service_price(i.service_id, bk.pet_id) pp
     where i.booking_id = p_booking and i.combo_group is null and i.service_id is not null
  )
  update booking_items i
     set price = n.price
    from novo n
   where i.id = n.id and n.source <> 'base' and n.price is not null and i.price is distinct from n.price;
  if found then v_changed := true; end if;

  for g in
    select i.combo_group, i.combo_id
      from booking_items i
     where i.booking_id = p_booking and i.combo_group is not null
     group by i.combo_group, i.combo_id
  loop
    if not exists (
      select 1 from booking_items i
       cross join lateral get_pet_service_price(i.service_id, bk.pet_id) pp
       where i.booking_id = p_booking and i.combo_group = g.combo_group and pp.source <> 'base'
    ) then
      continue;
    end if;

    select coalesce(sum(s.price), 0),
           coalesce(sum((select pp.price from get_pet_service_price(i.service_id, bk.pet_id) pp)), 0),
           count(*)
      into v_base, v_pet, v_n
      from booking_items i join services s on s.id = i.service_id
     where i.booking_id = p_booking and i.combo_group = g.combo_group;
    select price into v_total from services where id = g.combo_id;
    if v_total is null or v_n = 0 then continue; end if;
    if v_base > 0 then v_total := round(v_total * v_pet / v_base, 2); end if;

    v_i := 0; v_acc := 0;
    for r in
      select i.id, i.price as old_price,
             (select pp.price from get_pet_service_price(i.service_id, bk.pet_id) pp) as pet_price,
             sum((select pp.price from get_pet_service_price(i.service_id, bk.pet_id) pp)) over () as pet_sum
        from booking_items i
       where i.booking_id = p_booking and i.combo_group = g.combo_group
       order by i.position
    loop
      v_i := v_i + 1;
      v_price := case
                   when v_i = v_n then v_total - v_acc
                   when r.pet_sum > 0 then round(v_total * r.pet_price / r.pet_sum, 2)
                   else round(v_total / v_n, 2)
                 end;
      v_price := greatest(v_price, 0);
      v_acc := v_acc + v_price;
      if r.old_price is distinct from v_price then
        update booking_items set price = v_price where id = r.id;
        v_changed := true;
      end if;
    end loop;
  end loop;

  -- ---------------------------------------------------------------
  -- TEMPO (88): cada item (comum ou de combo) com o tempo do porte, só
  -- quando há tempo por porte (source <> 'base'), como o preço.
  -- ---------------------------------------------------------------
  select coalesce(sum(coalesce(d.duration_min, i.duration_min)) filter (where i.position = 0 or i.extends_time), 0)
    into v_wanted
    from booking_items i
    left join lateral (
      select gd.duration_min from get_pet_service_duration(i.service_id, bk.pet_id) gd
       where i.service_id is not null and gd.source <> 'base'
    ) d on true
   where i.booking_id = p_booking;

  if v_wanted is distinct from bk.duration_min or bk.pet_duration_wanted is not null then
    begin
      update booking_items i
         set duration_min = d.duration_min
        from booking_items x
        cross join lateral get_pet_service_duration(x.service_id, bk.pet_id) d
       where x.booking_id = p_booking and x.service_id is not null and d.source <> 'base'
         and i.id = x.id and i.duration_min is distinct from d.duration_min::smallint;
      if found then v_dur_changed := true; end if;

      if v_dur_changed or v_changed then
        perform recalc_booking(p_booking);   -- MEIA_NOITE / 23P01 caem no exception
      end if;

      select * into nb from bookings where id = p_booking;
      if nb.duration_min > bk.duration_min then
        v_old_end  := bk.end_time;
        v_new_endm := extract(hour from nb.end_time)::int * 60 + extract(minute from nb.end_time)::int;
        if bk.overlay
           or (slot_conflicts_block(bk.business_id, bk.professional_id, bk.booking_date, bk.start_time, nb.end_time)
               and not slot_conflicts_block(bk.business_id, bk.professional_id, bk.booking_date, bk.start_time, v_old_end)) then
          raise exception 'TEMPO_NAO_COUBE';
        end if;
      end if;

      update bookings set pet_duration_wanted = null where id = p_booking and pet_duration_wanted is not null;
    exception when others then
      -- o bloco foi desfeito (tempos voltam); os preços acima ficam
      begin
        if v_changed then perform recalc_booking(p_booking); end if;
        update bookings set pet_duration_wanted = least(v_wanted, 1440)
         where id = p_booking and pet_duration_wanted is distinct from least(v_wanted, 1440);
      exception when others then
        null;   -- nunca derruba quem chamou
      end;
    end;
    return;
  end if;

  if v_changed then perform recalc_booking(p_booking); end if;
end;
$$;
revoke all on function apply_pet_prices(uuid) from public, anon, authenticated;

-- Remarcou (data, horário ou profissional) com tempo do porte pendente: tenta de novo
create or replace function trg_booking_pet_duration_retry()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.pet_duration_wanted is not null and new.pet_id is not null
     and new.status in ('pending', 'confirmed')
     and (new.booking_date, new.start_time, new.professional_id)
         is distinct from (old.booking_date, old.start_time, old.professional_id) then
    perform apply_pet_prices(new.id);
  end if;
  return null;
end;
$$;
drop trigger if exists trg_zz_booking_pet_duration_retry on bookings;
create trigger trg_zz_booking_pet_duration_retry
after update of booking_date, start_time, professional_id on bookings
for each row execute function trg_booking_pet_duration_retry();
revoke all on function trg_booking_pet_duration_retry() from public, anon, authenticated;


-- =====================================================================
-- PARTE 5 — Horários do Novo agendamento com o tempo do pet
-- =====================================================================
drop function if exists manual_booking_slots(uuid, uuid, date, text);

create or replace function manual_booking_slots(
  p_business uuid, p_service uuid, p_date date, p_time text default null, p_pet uuid default null
)
returns table (slot_time text, professional_ids uuid[])
language plpgsql stable security definer set search_path = public
as $$
declare
  b      businesses;
  s      services;
  h      business_hours;
  v_now  timestamp;
  v_mine uuid;
  v_all  boolean;
  v_dur  int;
  v_pet  uuid;
  t      time;
  v_endm int;
  v_end  time;
  ids    uuid[];
begin
  if member_role_of(p_business) is null then raise exception 'SEM_PERMISSAO'; end if;
  if p_date is null or (p_time is not null and p_time !~ '^\d{2}:\d{2}$') then raise exception 'DADOS_INVALIDOS'; end if;

  select * into b from businesses where id = p_business;
  select * into s from services where id = p_service and business_id = p_business;
  if not found or s.duration_min is null then return; end if;

  -- 88: pet só deste espaço
  select pt.id into v_pet from pets pt where pt.id = p_pet and pt.business_id = p_business;
  v_dur := coalesce(pet_service_total_duration(s.id, v_pet), s.duration_min);

  v_all  := sees_whole_agenda(p_business);
  v_mine := my_professional_id(p_business);
  v_now  := now() at time zone b.timezone;

  if p_time is not null then
    t := p_time::time;
    h := null;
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
         and professional_does_service(p.id, s.id)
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

revoke all on function manual_booking_slots(uuid, uuid, date, text, uuid) from public, anon;
grant execute on function manual_booking_slots(uuid, uuid, date, text, uuid) to authenticated;

commit;


-- =====================================================================
-- Conferência (depois do commit)
-- =====================================================================
-- select count(*) from service_pet_costs;                          -- 0 no começo
-- select * from get_pet_service_price('<serviço>', '<pet>');        -- igual a antes nos preços já cadastrados
-- select id, booking_date, start_time, duration_min, pet_duration_wanted
--   from bookings where pet_duration_wanted is not null;            -- tempos que não couberam


-- =====================================================================
-- REVERSÃO (não roda junto). Tempos já ajustados ficam como estão.
-- =====================================================================
-- begin;
-- drop trigger if exists trg_zz_booking_pet_duration_retry on bookings;
-- drop function if exists trg_booking_pet_duration_retry();
-- -- recriar apply_pet_prices, booking_cost_snapshot e manual_booking_slots(uuid,uuid,date,text)
-- -- como na 76, na 69 e na 47 (rodar os trechos desses arquivos)
-- drop function if exists manual_booking_slots(uuid, uuid, date, text, uuid);
-- drop function if exists service_direct_cost(uuid, uuid);
-- drop function if exists save_service_pet_costs(uuid, jsonb);
-- drop table if exists service_pet_costs;
-- drop function if exists pet_service_total_duration(uuid, uuid);
-- drop function if exists get_pet_service_duration(uuid, uuid);
-- -- get_pet_service_price: recriar como na 71
-- delete from service_pet_prices where price is null;   -- linhas só com tempo
-- alter table service_pet_prices drop constraint if exists service_pet_prices_has_value;
-- alter table service_pet_prices alter column price set not null;
-- alter table bookings drop column if exists pet_duration_wanted;
-- commit;
