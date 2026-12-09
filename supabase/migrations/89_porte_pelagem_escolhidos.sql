-- =====================================================================
-- 89 — Porte e pelagem ESCOLHIDOS no agendamento e no pacote (fase 6b, nicho pet)
--
-- Cada linha da grade porte × pelagem (71/88) vira uma OPÇÃO do serviço.
--
-- PARTE 1 — get_service_variant(serviço, porte, pelagem): preço, tempo e
--   origem campo a campo (porte+pelagem > porte > serviço) para um porte e
--   pelagem dados. get_pet_service_price / get_pet_service_duration (88)
--   passam a usá-la com o porte e a pelagem do pet (mesmo resultado).
-- PARTE 2 — bookings.pet_size / pet_coat: a opção escolhida no atendimento
--   (null = segue a ficha do pet, como na 88). booking_variant(id) = escolha
--   do atendimento > opção do pacote da sessão (customer_package_id ou itens)
--   > ficha do pet. apply_pet_prices (88) usa booking_variant; roda também
--   sem pet quando há opção escolhida. Gatilhos: AFTER UPDATE OF pet_id,
--   pet_size, pet_coat em bookings; o de itens (76) roda com pet OU opção.
--   Mesma regra de segurança da 88: o tempo maior nunca derruba nada.
-- PARTE 3 — package_templates.pet_size / pet_coat (“Para qual porte”), gravado
--   por set_template_variant (matriz, Profissional+). customer_packages ganha
--   os mesmos campos, copiados do modelo na venda e do ciclo anterior na
--   renovação (gatilho BEFORE INSERT).
-- PARTE 4 — Custo: service_variant_cost(serviço, porte, pelagem) e a foto da
--   conclusão (69/88) pela opção do atendimento.
-- PARTE 5 — manual_booking_slots ganha p_size / p_coat (opção escolhida no
--   Novo agendamento). A versão de 5 parâmetros (88) sai; a nova aceita as
--   chamadas antigas (defaults null).
--
-- Agendamentos e pacotes que já existem: nada muda (campos novos nascem null).
-- Aditiva; reversão comentada no final.
-- =====================================================================

begin;

-- =====================================================================
-- PARTE 1 — Opção (porte, pelagem) de um serviço
-- =====================================================================
create or replace function public.get_service_variant(p_service_id uuid, p_size text, p_coat text)
returns table(price numeric, duration_min int, price_source text, duration_source text)
language sql stable security invoker set search_path = public as $$
  with s as (select id, price, duration_min from public.services where id = p_service_id),
       ex as (select spp.price, spp.duration_min
                from public.service_pet_prices spp
               where spp.service_id = p_service_id and spp.size = p_size
                 and p_coat is not null and spp.coat_key = p_coat),
       an as (select spp.price, spp.duration_min
                from public.service_pet_prices spp
               where spp.service_id = p_service_id and spp.size = p_size and spp.coat_key is null)
  select coalesce((select ex.price from ex), (select an.price from an), s.price),
         coalesce((select ex.duration_min from ex), (select an.duration_min from an), s.duration_min)::int,
         case when (select ex.price from ex) is not null then 'porte_pelagem'
              when (select an.price from an) is not null then 'porte'
              else 'base' end,
         case when (select ex.duration_min from ex) is not null then 'porte_pelagem'
              when (select an.duration_min from an) is not null then 'porte'
              else 'base' end
    from s
$$;
revoke all on function get_service_variant(uuid, text, text) from public, anon;
grant execute on function get_service_variant(uuid, text, text) to authenticated;

-- 88 → mesma resposta, agora pela get_service_variant
create or replace function public.get_pet_service_price(p_service_id uuid, p_pet_id uuid)
returns table(price numeric, duration_min smallint, source text)
language sql stable security invoker set search_path = public as $$
  select v.price, v.duration_min::smallint, v.price_source
    from public.services s
    left join public.pets p on p.id = p_pet_id
    cross join lateral public.get_service_variant(s.id, p.size, public.pet_coat_key(p.coat_type)) v
   where s.id = p_service_id
$$;

create or replace function public.get_pet_service_duration(p_service_id uuid, p_pet_id uuid)
returns table(duration_min int, source text)
language sql stable security invoker set search_path = public as $$
  select v.duration_min, v.duration_source
    from public.services s
    left join public.pets p on p.id = p_pet_id
    cross join lateral public.get_service_variant(s.id, p.size, public.pet_coat_key(p.coat_type)) v
   where s.id = p_service_id
$$;

-- tempo total do serviço ou combo para uma opção (sem porte = duração do serviço)
create or replace function public.variant_total_duration(p_service uuid, p_size text, p_coat text)
returns int
language plpgsql stable security definer set search_path = public as $$
declare
  s services;
  v_sum int := 0;
  r record;
begin
  select * into s from services where id = p_service;
  if not found then return null; end if;
  if p_size is null then return s.duration_min; end if;
  if s.kind = 'combo' then
    for r in select ci.service_id from combo_items ci where ci.combo_id = s.id loop
      v_sum := v_sum + coalesce((select v.duration_min from get_service_variant(r.service_id, p_size, p_coat) v), 0);
    end loop;
    return case when v_sum > 0 then v_sum else s.duration_min end;
  end if;
  return coalesce((select v.duration_min from get_service_variant(s.id, p_size, p_coat) v), s.duration_min);
end;
$$;
revoke all on function variant_total_duration(uuid, text, text) from public, anon, authenticated;


-- =====================================================================
-- PARTE 2 — Opção escolhida no atendimento
-- =====================================================================
alter table bookings add column if not exists pet_size text;
alter table bookings add column if not exists pet_coat text;
alter table bookings drop constraint if exists bookings_pet_size_check;
alter table bookings add constraint bookings_pet_size_check
  check (pet_size is null or pet_size in ('mini','pequeno','medio','grande','gigante'));
alter table bookings drop constraint if exists bookings_pet_coat_check;
alter table bookings add constraint bookings_pet_coat_check
  check (pet_coat is null or (pet_size is not null and pet_coat in ('curta','media','longa','crespa','dupla')));

alter table package_templates add column if not exists pet_size text;
alter table package_templates add column if not exists pet_coat text;
alter table package_templates drop constraint if exists package_templates_pet_size_check;
alter table package_templates add constraint package_templates_pet_size_check
  check (pet_size is null or pet_size in ('mini','pequeno','medio','grande','gigante'));
alter table package_templates drop constraint if exists package_templates_pet_coat_check;
alter table package_templates add constraint package_templates_pet_coat_check
  check (pet_coat is null or (pet_size is not null and pet_coat in ('curta','media','longa','crespa','dupla')));

alter table customer_packages add column if not exists pet_size text;
alter table customer_packages add column if not exists pet_coat text;
alter table customer_packages drop constraint if exists customer_packages_pet_size_check;
alter table customer_packages add constraint customer_packages_pet_size_check
  check (pet_size is null or pet_size in ('mini','pequeno','medio','grande','gigante'));
alter table customer_packages drop constraint if exists customer_packages_pet_coat_check;
alter table customer_packages add constraint customer_packages_pet_coat_check
  check (pet_coat is null or (pet_size is not null and pet_coat in ('curta','media','longa','crespa','dupla')));

-- opção que vale para o atendimento: escolhida > do pacote da sessão > ficha do pet
create or replace function booking_variant(p_booking uuid, out size text, out coat text)
language plpgsql stable security definer set search_path = public as $$
declare
  bk bookings;
begin
  select * into bk from bookings where id = p_booking;
  if not found then return; end if;
  if bk.pet_size is not null then
    size := bk.pet_size; coat := bk.pet_coat; return;
  end if;
  select cp.pet_size, cp.pet_coat into size, coat
    from customer_packages cp
   where cp.pet_size is not null
     and (cp.id = bk.customer_package_id
          or cp.id in (select ci.customer_package_id
                         from booking_items i
                         join customer_package_items ci on ci.id = i.customer_package_item_id
                        where i.booking_id = bk.id))
   limit 1;
  if size is not null then return; end if;
  if bk.pet_id is not null then
    select p.size, pet_coat_key(p.coat_type) into size, coat from pets p where p.id = bk.pet_id;
  end if;
end;
$$;
revoke all on function booking_variant(uuid) from public, anon, authenticated;

create or replace function apply_pet_prices(p_booking uuid)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  bk      bookings;
  nb      bookings;
  g       record;
  r       record;
  v_size  text;
  v_coat  text;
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
begin
  select * into bk from bookings where id = p_booking;
  if not found or bk.status not in ('pending', 'confirmed') then return; end if;
  select bv.size, bv.coat into v_size, v_coat from booking_variant(p_booking) bv;
  if v_size is null then return; end if;   -- sem porte: nada muda

  -- PREÇO (76/88): só quando a opção tem preço próprio
  with novo as (
    select i.id, v.price, v.price_source
      from booking_items i
      cross join lateral get_service_variant(i.service_id, v_size, v_coat) v
     where i.booking_id = p_booking and i.combo_group is null and i.service_id is not null
  )
  update booking_items i
     set price = n.price
    from novo n
   where i.id = n.id and n.price_source <> 'base' and n.price is not null and i.price is distinct from n.price;
  if found then v_changed := true; end if;

  for g in
    select i.combo_group, i.combo_id
      from booking_items i
     where i.booking_id = p_booking and i.combo_group is not null
     group by i.combo_group, i.combo_id
  loop
    if not exists (
      select 1 from booking_items i
       cross join lateral get_service_variant(i.service_id, v_size, v_coat) v
       where i.booking_id = p_booking and i.combo_group = g.combo_group and v.price_source <> 'base'
    ) then
      continue;
    end if;

    select coalesce(sum(s.price), 0),
           coalesce(sum((select v.price from get_service_variant(i.service_id, v_size, v_coat) v)), 0),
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
             (select v.price from get_service_variant(i.service_id, v_size, v_coat) v) as pet_price,
             sum((select v.price from get_service_variant(i.service_id, v_size, v_coat) v)) over () as pet_sum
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

  -- TEMPO (88): mesma regra de segurança
  select coalesce(sum(coalesce(d.duration_min, i.duration_min)) filter (where i.position = 0 or i.extends_time), 0)
    into v_wanted
    from booking_items i
    left join lateral (
      select v.duration_min from get_service_variant(i.service_id, v_size, v_coat) v
       where i.service_id is not null and v.duration_source <> 'base'
    ) d on true
   where i.booking_id = p_booking;

  if v_wanted is distinct from bk.duration_min or bk.pet_duration_wanted is not null then
    begin
      update booking_items i
         set duration_min = v.duration_min
        from booking_items x
        cross join lateral get_service_variant(x.service_id, v_size, v_coat) v
       where x.booking_id = p_booking and x.service_id is not null and v.duration_source <> 'base'
         and i.id = x.id and i.duration_min is distinct from v.duration_min::smallint;
      if found then v_dur_changed := true; end if;

      if v_dur_changed or v_changed then
        perform recalc_booking(p_booking);
      end if;

      select * into nb from bookings where id = p_booking;
      if nb.duration_min > bk.duration_min then
        if bk.overlay
           or (slot_conflicts_block(bk.business_id, bk.professional_id, bk.booking_date, bk.start_time, nb.end_time)
               and not slot_conflicts_block(bk.business_id, bk.professional_id, bk.booking_date, bk.start_time, bk.end_time)) then
          raise exception 'TEMPO_NAO_COUBE';
        end if;
      end if;

      update bookings set pet_duration_wanted = null where id = p_booking and pet_duration_wanted is not null;
    exception when others then
      begin
        if v_changed then perform recalc_booking(p_booking); end if;
        update bookings set pet_duration_wanted = least(v_wanted, 1440)
         where id = p_booking and pet_duration_wanted is distinct from least(v_wanted, 1440);
      exception when others then
        null;
      end;
    end;
    return;
  end if;

  if v_changed then perform recalc_booking(p_booking); end if;
end;
$$;
revoke all on function apply_pet_prices(uuid) from public, anon, authenticated;

-- gatilho do atendimento: troca de pet OU de opção
create or replace function trg_booking_pet_price()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if (new.pet_id is not null and new.pet_id is distinct from old.pet_id)
     or (new.pet_size, new.pet_coat) is distinct from (old.pet_size, old.pet_coat) then
    perform apply_pet_prices(new.id);
  end if;
  return null;
end;
$$;
drop trigger if exists trg_zz_booking_pet_price on bookings;
create trigger trg_zz_booking_pet_price
after update of pet_id, pet_size, pet_coat on bookings
for each row execute function trg_booking_pet_price();

-- gatilho dos itens (76): com pet, opção escolhida ou pacote com opção
create or replace function trg_booking_item_pet_price()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if exists (select 1 from bookings b
              where b.id = new.booking_id
                and (b.pet_id is not null or b.pet_size is not null or b.customer_package_id is not null
                     or new.customer_package_item_id is not null)) then
    perform apply_pet_prices(new.booking_id);
  end if;
  return null;
end;
$$;

-- remarcar com tempo pendente (88): vale também sem pet
create or replace function trg_booking_pet_duration_retry()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.pet_duration_wanted is not null
     and new.status in ('pending', 'confirmed')
     and (new.booking_date, new.start_time, new.professional_id)
         is distinct from (old.booking_date, old.start_time, old.professional_id) then
    perform apply_pet_prices(new.id);
  end if;
  return null;
end;
$$;


-- =====================================================================
-- PARTE 3 — “Para qual porte” no modelo e no pacote vendido
-- =====================================================================
-- Erros: NAO_ENCONTRADO | SEM_PERMISSAO | PLANO_PROFISSIONAL | DADOS_INVALIDOS
create or replace function set_template_variant(p_template uuid, p_size text, p_coat text)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  t package_templates;
begin
  select * into t from package_templates where id = p_template;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if coalesce(member_role_of(t.business_id) = 'owner', false) = false then raise exception 'SEM_PERMISSAO'; end if;
  if not plan_allows(t.business_id, 'profissional') then raise exception 'PLANO_PROFISSIONAL'; end if;
  if (p_size is not null and p_size not in ('mini','pequeno','medio','grande','gigante'))
     or (p_coat is not null and (p_size is null or p_coat not in ('curta','media','longa','crespa','dupla'))) then
    raise exception 'DADOS_INVALIDOS';
  end if;
  update package_templates set pet_size = p_size, pet_coat = p_coat where id = t.id;
end;
$$;
revoke all on function set_template_variant(uuid, text, text) from public, anon;
grant execute on function set_template_variant(uuid, text, text) to authenticated;

-- venda: copia do modelo; renovação: copia do ciclo anterior
create or replace function customer_package_variant_inherit()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_size text;
  v_coat text;
begin
  if new.renewed_from is not null then
    select cp.pet_size, cp.pet_coat into v_size, v_coat from customer_packages cp where cp.id = new.renewed_from;
  end if;
  if v_size is null and new.template_id is not null then
    select t.pet_size, t.pet_coat into v_size, v_coat from package_templates t where t.id = new.template_id;
  end if;
  new.pet_size := v_size;
  new.pet_coat := v_coat;
  return new;
end;
$$;
drop trigger if exists trg_customer_package_variant_inherit on customer_packages;
create trigger trg_customer_package_variant_inherit
before insert on customer_packages
for each row execute function customer_package_variant_inherit();
revoke all on function customer_package_variant_inherit() from public, anon, authenticated;


-- =====================================================================
-- PARTE 4 — Custo pela opção
-- =====================================================================
create or replace function service_variant_cost(p_service uuid, p_size text, p_coat text)
returns numeric
language plpgsql stable security definer set search_path = public
as $$
declare
  v_kind text;
  v_cost numeric;
  c      service_costs;
  v_sum  numeric := 0;
  v_one  numeric;
  r      record;
begin
  if p_service is null then return null; end if;
  if p_size is null then return service_direct_cost(p_service); end if;
  select kind into v_kind from services where id = p_service;
  if not found then return null; end if;

  if v_kind = 'combo' then
    select * into c from service_costs where service_id = p_service;
    if c.cost_override is not null then return c.cost_override; end if;
    for r in select service_id from combo_items where combo_id = p_service loop
      v_one := service_variant_cost(r.service_id, p_size, p_coat);
      if v_one is null then return null; end if;
      v_sum := v_sum + v_one;
    end loop;
    return v_sum;
  end if;

  select pc.cost into v_cost
    from service_pet_costs pc
   where pc.service_id = p_service and pc.size = p_size
     and (pc.coat_key is null or (p_coat is not null and pc.coat_key = p_coat))
   order by (pc.coat_key is null)
   limit 1;
  return coalesce(v_cost, service_direct_cost(p_service));
end;
$$;
revoke all on function service_variant_cost(uuid, text, text) from public, anon, authenticated;

create or replace function booking_cost_snapshot(p_booking uuid)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  bk bookings;
  v_size text;
  v_coat text;
begin
  select * into bk from bookings where id = p_booking;
  if not found then return; end if;
  select bv.size, bv.coat into v_size, v_coat from booking_variant(p_booking) bv;
  delete from booking_item_costs where booking_id = bk.id;

  if exists (select 1 from booking_items where booking_id = bk.id) then
    insert into booking_item_costs (booking_item_id, booking_id, business_id, cost)
    select i.id, i.booking_id, i.business_id,
           case
             when sc.cost_override is not null and i.combo_group is not null then
               case when i.gsum > 0 then round(sc.cost_override * i.price / i.gsum, 2)
                    else round(sc.cost_override / i.gcount, 2) end
             else service_variant_cost(i.service_id, v_size, v_coat)
           end
      from (select x.*,
                   sum(x.price) over (partition by x.combo_group) as gsum,
                   count(*)     over (partition by x.combo_group) as gcount
              from booking_items x
             where x.booking_id = bk.id) i
      left join service_costs sc on sc.service_id = i.combo_id;
  else
    insert into booking_item_costs (booking_item_id, booking_id, business_id, cost)
    values (null, bk.id, bk.business_id, service_variant_cost(bk.service_id, v_size, v_coat));
  end if;
end;
$$;
revoke all on function booking_cost_snapshot(uuid) from public, anon, authenticated;


-- =====================================================================
-- PARTE 5 — Horários do Novo agendamento pela opção escolhida
-- =====================================================================
drop function if exists manual_booking_slots(uuid, uuid, date, text, uuid);

create or replace function manual_booking_slots(
  p_business uuid, p_service uuid, p_date date, p_time text default null, p_pet uuid default null,
  p_size text default null, p_coat text default null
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
  v_size text := p_size;
  v_coat text := p_coat;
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

  -- opção escolhida > ficha do pet (só pet deste espaço)
  if v_size is null and p_pet is not null then
    select pt.size, pet_coat_key(pt.coat_type) into v_size, v_coat
      from pets pt where pt.id = p_pet and pt.business_id = p_business;
  end if;
  if v_size is not null and v_size not in ('mini','pequeno','medio','grande','gigante') then
    raise exception 'DADOS_INVALIDOS';
  end if;
  v_dur := coalesce(variant_total_duration(s.id, v_size, v_coat), s.duration_min);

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

revoke all on function manual_booking_slots(uuid, uuid, date, text, uuid, text, text) from public, anon;
grant execute on function manual_booking_slots(uuid, uuid, date, text, uuid, text, text) to authenticated;

commit;


-- =====================================================================
-- REVERSÃO (não roda junto). Preços e tempos já ajustados ficam.
-- =====================================================================
-- begin;
-- -- recriar da 88: get_pet_service_price, get_pet_service_duration, apply_pet_prices,
-- -- trg_booking_pet_price (+ gatilho só "of pet_id"), trg_booking_item_pet_price (76),
-- -- trg_booking_pet_duration_retry, booking_cost_snapshot e manual_booking_slots(uuid,uuid,date,text,uuid)
-- drop function if exists manual_booking_slots(uuid, uuid, date, text, uuid, text, text);
-- drop trigger if exists trg_customer_package_variant_inherit on customer_packages;
-- drop function if exists customer_package_variant_inherit();
-- drop function if exists set_template_variant(uuid, text, text);
-- drop function if exists service_variant_cost(uuid, text, text);
-- drop function if exists booking_variant(uuid);
-- drop function if exists variant_total_duration(uuid, text, text);
-- drop function if exists get_service_variant(uuid, text, text);
-- alter table customer_packages drop column if exists pet_coat, drop column if exists pet_size;
-- alter table package_templates drop column if exists pet_coat, drop column if exists pet_size;
-- alter table bookings drop column if exists pet_coat, drop column if exists pet_size;
-- commit;
