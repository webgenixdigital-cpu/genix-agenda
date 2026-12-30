-- =====================================================================
-- 111 — Ajustar as datas da renovação pela ficha do cliente
--
-- Data da renovação que não coube (horário ocupado, bloqueado ou de outro
-- pacote) pode ir para outro dia/horário, direto na ficha do cliente:
-- * package_hold_slots / package_hold_nearest: horários livres com o tempo certo;
-- * package_hold_move: troca só aquela data, ou o horário fixo da renovação.
-- A renovação (72/110) marca a sessão na data trocada.
-- * vagou um horário: quem esperava por ele tenta de novo na hora;
-- * ciclo já concluído que não renovou deixa de segurar horário.
--
-- Precisa da 110. Só acrescenta; nenhum agendamento muda.
-- Rode inteira de uma vez, ANTES do merge. Conferência e reversão no final.
-- =====================================================================

begin;

-- =====================================================================
-- PARTE 1 — Datas trocadas
-- A chave é a data FIXA do cliente (e pet): vale antes e depois de renovar.
-- =====================================================================
create table if not exists package_hold_moves (
  id                 uuid primary key default gen_random_uuid(),
  business_id        uuid not null references businesses(id) on delete cascade,
  customer_id        uuid not null references customers(id) on delete cascade,
  pet_id             uuid references pets(id) on delete cascade,
  professional_id    uuid not null references professionals(id) on delete cascade,
  from_date          date not null,
  from_time          time not null,
  to_professional_id uuid not null references professionals(id) on delete cascade,
  to_date            date not null,
  to_time            time not null,
  fit                boolean not null default false,   -- fora do expediente, escolhido à mão
  created_by         uuid references auth.users(id) on delete set null,
  created_at         timestamptz not null default now()
);
create unique index if not exists idx_package_hold_moves_from
  on package_hold_moves (customer_id, coalesce(pet_id, '00000000-0000-0000-0000-000000000000'::uuid), professional_id, from_date, from_time);

-- só pelas funções abaixo
alter table package_hold_moves enable row level security;
revoke all on package_hold_moves from anon, authenticated;

-- a data fixa de onde a reserva veio (igual à própria quando não foi trocada)
alter table package_holds
  add column if not exists from_professional_id uuid references professionals(id) on delete cascade,
  add column if not exists from_date date,
  add column if not exists from_time time;

-- horário fixo novo a partir da renovação (as sessões já marcadas não mudam)
alter table booking_series add column if not exists next_start date;

-- “Esta e as próximas” no Remarcar redefine o dia fixo: vale o mais recente
create or replace function booking_series_clear_next()
returns trigger
language plpgsql set search_path = public
as $$
begin
  new.next_start := null;
  return new;
end;
$$;
revoke all on function booking_series_clear_next() from public, anon, authenticated;
drop trigger if exists trg_booking_series_clear_next on booking_series;
create trigger trg_booking_series_clear_next
before update of start_date on booking_series
for each row execute function booking_series_clear_next();


-- =====================================================================
-- PARTE 2 — Datas da série (corpo da 110)
-- =====================================================================
create or replace function package_series_dates(p_series uuid, p_force boolean, p_count int)
returns date[]
language plpgsql stable security definer set search_path = public
as $$
declare
  s       booking_series;
  v_ids   uuid[] := package_series_visits(p_series, p_force);
  v_now   timestamp;
  v_last  date;
  v_fixed date;
  v_step  int;
  v_base  date;
  v_day   int;
  v_d     date;
  v_i     int := 0;
  v_out   date[] := '{}';
  v_days  date[];
begin
  if v_ids is null then return v_out; end if;
  select * into s from booking_series where id = p_series;
  select now() at time zone coalesce(timezone, 'America/Sao_Paulo') into v_now from businesses where id = s.business_id;
  -- 111: sessão que nasceu numa data trocada conta pela data fixa dela (a troca não muda a cadência)
  select array_agg(coalesce(m.from_date, b.booking_date)) into v_days
    from bookings b
    left join package_hold_moves m
      on m.customer_id = b.customer_id and m.pet_id is not distinct from b.pet_id
     and m.to_professional_id = b.professional_id and m.to_date = b.booking_date and m.to_time = b.start_time
   where b.id = any (v_ids);
  select max(x) into v_last from unnest(v_days) x;

  -- 111: horário fixo novo a partir da renovação
  if s.next_start is not null then
    v_day := extract(day from s.next_start)::int;
    while coalesce(array_length(v_out, 1), 0) < p_count loop
      if s.frequency in ('weekly', 'biweekly') then
        v_d := s.next_start + v_i * case s.frequency when 'weekly' then 7 else 14 end;
      else
        v_base := (date_trunc('month', s.next_start) + make_interval(months => v_i))::date;
        v_d := least(v_base + v_day - 1, (v_base + interval '1 month')::date - 1);
      end if;
      v_i := v_i + 1;
      if v_d > v_last and v_d + s.start_time > v_now then v_out := v_out || v_d; end if;
    end loop;
    return v_out;
  end if;

  if s.frequency in ('weekly', 'biweekly') then
    v_step := case s.frequency when 'weekly' then 7 else 14 end;
    v_fixed := case when exists (select 1 from unnest(v_days) x
                                    where extract(dow from x) = extract(dow from s.start_date))
                    then s.start_date else v_last end;
    -- dia fixo mais perto da última visita (até 3 dias antes ou depois)
    v_base := v_last + ((extract(dow from v_fixed)::int - extract(dow from v_last)::int + 10) % 7 - 3);
    while coalesce(array_length(v_out, 1), 0) < p_count loop
      v_i := v_i + 1;
      v_d := v_base + v_i * v_step;
      if v_d > v_last and v_d + s.start_time > v_now then v_out := v_out || v_d; end if;
    end loop;
  else
    -- mensal: mesmo dia do mês; mês curto = último dia (regra da 20)
    v_day := extract(day from case when exists (
               select 1 from unnest(v_days) x
                where x = least(date_trunc('month', x)::date + extract(day from s.start_date)::int - 1,
                                (date_trunc('month', x) + interval '1 month')::date - 1))
             then s.start_date else v_last end)::int;
    -- parte do mês em que o dia fixo fica mais perto da última visita
    select m.d into v_base
      from (select date_trunc('month', v_last)::date + make_interval(months => g) as d from generate_series(-1, 1) g) m
     order by abs(least(m.d::date + v_day - 1, (m.d + interval '1 month')::date - 1) - v_last) limit 1;
    while coalesce(array_length(v_out, 1), 0) < p_count loop
      v_i := v_i + 1;
      v_d := least((v_base + make_interval(months => v_i))::date + v_day - 1,
                   (v_base + make_interval(months => v_i + 1))::date - 1);
      if v_d > v_last and v_d + s.start_time > v_now then v_out := v_out || v_d; end if;
    end loop;
  end if;
  return v_out;
end;
$$;

revoke all on function package_series_dates(uuid, boolean, int) from public, anon, authenticated;


-- =====================================================================
-- PARTE 3 — Refazer as reservas (corpo da 110) com as datas trocadas
-- =====================================================================
create or replace function package_holds_refresh(p_package uuid)
returns int
language plpgsql volatile security definer set search_path = public
as $$
declare
  cp      customer_packages;
  t       package_templates;
  s       booking_series;
  c_name  text;
  v_pet   text;
  v_today date;
  v_until date;
  v_prev  date;     -- última data do ciclo anterior (validade do modelo)
  v_max   date;
  v_saldo jsonb;
  v_olds  uuid[];
  v_cnt   int;
  v_n     int;
  v_dates date[];
  v_day   date;
  v_ids   uuid[];
  v_names text;
  v_dur   int;
  v_size  text;
  v_coat  text;
  v_issue text;
  v_endm  int;
  v_end   time;
  v_c     int;
  v_k     int;
  v_more  boolean;
  v_made  int := 0;
  v_prof  text;
  r       record;
  v_row   package_holds;
  mv      package_hold_moves;
  x_prof  uuid;     -- 111: profissional, data e horário de verdade (trocados ou os fixos)
  x_day   date;
  x_time  time;
begin
  delete from package_holds h where h.customer_package_id = p_package;

  select * into cp from customer_packages where id = p_package;
  if not found or cp.status = 'cancelled' or not cp.auto_renew or cp.schedule_mode <> 'fixed'
     or exists (select 1 from customer_packages x where x.renewed_from = cp.id)
     or not coalesce((select package_auto_renew from businesses where id = cp.business_id), false)
     or not plan_allows(cp.business_id, 'profissional')
     -- 111: ciclo já fechado sem renovar (ex.: concluído antes de ligar a renovação) não renova mais sozinho
     or (package_done_count(cp.id) >= cp.sessions_total and cp.renewal_failed is null) then
    return 0;
  end if;
  select * into t from package_templates where id = cp.template_id;
  if not found or not t.active then return 0; end if;

  select name into c_name from customers where id = cp.customer_id;
  select name into v_pet from pets where id = cp.pet_id;
  select (now() at time zone coalesce(timezone, 'America/Sao_Paulo'))::date into v_today
    from businesses where id = cp.business_id;
  v_until := v_today + 90;
  select greatest(max(booking_date), v_today) into v_prev
    from bookings where customer_package_id = cp.id and status <> 'cancelled';

  for v_c in 0 .. 51 loop          -- ciclos à frente
    v_more := false;
    v_max  := null;
    select coalesce(jsonb_object_agg(i.service_id::text, i.sessions), '{}'::jsonb) into v_saldo
      from package_template_items i where i.template_id = t.id;

    for s in select * from booking_series bs where bs.customer_package_id = cp.id order by bs.created_at, bs.id loop
      v_olds := package_series_visits(s.id, false);
      v_cnt  := coalesce(array_length(v_olds, 1), 0);
      continue when v_cnt = 0;
      v_n     := least(greatest(v_cnt, s.occurrences), 52);
      v_dates := (package_series_dates(s.id, false, v_n * (v_c + 1)))[v_n * v_c + 1 : v_n * (v_c + 1)];

      for v_k in 1 .. v_n loop
        v_day := v_dates[v_k];
        exit when v_c > 0 and v_day > v_until;
        v_more := true;

        -- mesmos serviços da visita correspondente (regra da renovação, 72)
        v_ids := array(
          select ti.service_id from package_template_items ti
           where ti.template_id = t.id
             and coalesce((v_saldo->>ti.service_id::text)::int, 0) > 0
             and ti.service_id in (select i.service_id from booking_items i
                                     join customer_package_items x on x.id = i.customer_package_item_id
                                    where i.booking_id = v_olds[(v_k - 1) % v_cnt + 1] and x.customer_package_id = cp.id)
           order by ti.position);
        continue when coalesce(array_length(v_ids, 1), 0) = 0;
        for r in select unnest(v_ids) as sid loop
          v_saldo := jsonb_set(v_saldo, array[r.sid::text], to_jsonb((v_saldo->>r.sid::text)::int - 1));
        end loop;
        v_max := greatest(v_max, v_day);

        continue when exists (select 1 from package_hold_releases rl
                               where rl.customer_id = cp.customer_id and rl.professional_id = s.professional_id
                                 and rl.hold_date = v_day and rl.start_time = s.start_time);

        -- 111: data trocada na ficha do cliente
        select * into mv from package_hold_moves m
         where m.customer_id = cp.customer_id and m.pet_id is not distinct from cp.pet_id
           and m.professional_id = s.professional_id and m.from_date = v_day and m.from_time = s.start_time;
        x_prof := coalesce(mv.to_professional_id, s.professional_id);
        x_day  := coalesce(mv.to_date, v_day);
        x_time := coalesce(mv.to_time, s.start_time);
        select name into v_prof from professionals where id = x_prof;

        -- tempo do porte/pelagem do atendimento correspondente (89)
        select bv.size, bv.coat into v_size, v_coat from booking_variant(v_olds[(v_k - 1) % v_cnt + 1]) bv;
        select string_agg(sv.name, ' + ' order by array_position(v_ids, sv.id)),
               sum(coalesce(variant_total_duration(sv.id, v_size, v_coat), sv.duration_min))::int
          into v_names, v_dur
          from services sv where sv.id = any (v_ids);

        v_endm := extract(hour from x_time)::int * 60 + extract(minute from x_time)::int + v_dur;
        continue when v_dur is null or v_endm >= 24 * 60;
        v_end := make_time(v_endm / 60, v_endm % 60, 0);

        v_issue := case
          when exists (select 1 from unnest(v_ids) u(sid) where not professional_does_service(x_prof, u.sid))
            then 'PROFISSIONAL_INDISPONIVEL'
          when t.validity_days is not null and x_day > v_prev + t.validity_days then 'PACOTE_VENCIDO'
          else booking_slot_issue_except(cp.business_id, x_prof, v_ids[1], x_day, x_time, null, v_dur, coalesce(mv.fit, false))
        end;
        -- depois do próximo ciclo, a data que não coube nem aparece
        continue when v_issue is not null and v_c > 0;

        v_row := row(gen_random_uuid(), cp.business_id, cp.id, s.id, cp.customer_id, x_prof,
                     c_name, v_pet, t.name, v_names, coalesce(v_prof, ''), cp.cycle_n + 1 + v_c,
                     x_day, x_time, v_end, tsrange(x_day + x_time, x_day + v_end, '[)'), v_issue, now(),
                     s.professional_id, v_day, s.start_time);
        begin
          insert into package_holds values (v_row.*);
          if v_issue is null then v_made := v_made + 1; end if;
        exception
          when exclusion_violation then   -- outro pacote reservou ao mesmo tempo
            if v_c = 0 then
              v_row.issue := 'RESERVADO';
              insert into package_holds values (v_row.*);
            end if;
        end;
      end loop;
    end loop;

    exit when not v_more;
    v_prev := coalesce(v_max, v_prev);
  end loop;
  return v_made;
end;
$$;

revoke all on function package_holds_refresh(uuid) from public, anon, authenticated;

-- pacotes com data esperando um horário que estes pacotes estão segurando
create or replace function package_holds_waiting(p_packages uuid[])
returns uuid[]
language sql stable security definer set search_path = public
as $$
  select coalesce(array_agg(distinct w.customer_package_id), '{}')
    from package_holds h
    join package_holds w on w.professional_id = h.professional_id and w.hold_date = h.hold_date
                        and w.issue = 'RESERVADO' and w.period && h.period
   where h.customer_package_id = any (p_packages) and h.issue is null
     and w.customer_package_id <> all (p_packages);
$$;
revoke all on function package_holds_waiting(uuid[]) from public, anon, authenticated;

create or replace function package_holds_touch()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_ids  uuid[] := '{}';
  v_done text;
  v_id   uuid;
  v_all  uuid;
  v_next uuid[] := '{}';
begin
  if tg_table_name = 'businesses' then
    v_all := new.id;
  elsif tg_table_name = 'customer_packages' then
    v_ids := array_remove(array[new.id, new.renewed_from], null);
  elsif tg_table_name = 'booking_series' then
    v_ids := array_remove(array[new.customer_package_id], null);
  else   -- bookings
    if tg_op <> 'INSERT' then v_ids := array_remove(v_ids || old.customer_package_id, null); end if;
    if tg_op <> 'DELETE' then
      v_ids := array_remove(v_ids || new.customer_package_id, null);
      -- entrou por cima de uma reserva: quem tinha a reserva confere de novo
      if new.status in ('pending', 'confirmed') then
        v_ids := v_ids || array(select distinct h.customer_package_id from package_holds h
                                 where h.professional_id = new.professional_id and h.hold_date = new.booking_date
                                   and h.issue is null and h.period && new.period);
      end if;
    end if;
  end if;

  if v_all is not null then
    begin
      perform package_holds_refresh_all(v_all);
    exception when others then raise warning 'reservas não refeitas: %', sqlerrm;
    end;
    return null;
  end if;

  -- 111: vagou (agendamento mudou/cancelou ou o pacote soltou a reserva)? Quem esperava o horário tenta de novo
  if tg_table_name = 'bookings' and tg_op <> 'INSERT' then
    v_next := array(select distinct h.customer_package_id from package_holds h
                     where h.professional_id = old.professional_id and h.hold_date = old.booking_date
                       and h.issue = 'OCUPADO' and h.period && old.period);
  end if;
  v_next := v_next || package_holds_waiting(v_ids);

  for v_id in select x from (select x, 1 as o from unnest(v_ids) x union all select x, 2 from unnest(v_next) x) q
               group by x order by min(o), x loop
    v_done := coalesce(current_setting('genix.holds_done', true), '');
    continue when position(v_id::text in v_done) > 0;
    begin
      perform package_holds_refresh(v_id);
    exception when others then raise warning 'reserva do pacote % não refeita: %', v_id, sqlerrm;
    end;
    perform set_config('genix.holds_done', v_done || ',' || v_id::text, true);
  end loop;
  return null;
end;
$$;

revoke all on function package_holds_touch() from public, anon, authenticated;

drop trigger if exists trg_package_holds_series on booking_series;
create constraint trigger trg_package_holds_series
after update of start_date, start_time, professional_id, frequency, next_start on booking_series
deferrable initially deferred
for each row execute function package_holds_touch();


-- =====================================================================
-- PARTE 4 — Horários livres para uma data da renovação
-- Mesmas peças do Novo agendamento, com o tempo da reserva; a própria data
-- não atrapalha, as outras reservas sim. Só matriz e recepção.
-- =====================================================================
create or replace function package_hold_slots(p_package uuid, p_from date, p_ftime text, p_day date)
returns table (slot_time text, professional_ids uuid[])
language plpgsql stable security definer set search_path = public
as $$
declare
  o      package_holds;
  b      businesses;
  h      business_hours;
  s      booking_series;
  v_sids uuid[];
  v_dur  int;
  v_now  timestamp;
  v_open int;
  v_shut int;
  v_m    int;
  t      time;
  v_end  time;
  ids    uuid[];
begin
  -- pela data FIXA (o id da reserva muda quando ela é refeita)
  select * into o from package_holds ph
   where ph.customer_package_id = p_package and ph.from_date = p_from and to_char(ph.from_time, 'HH24:MI') = left(p_ftime, 5)
   limit 1;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if not coalesce(member_role_of(o.business_id) in ('owner', 'reception'), false) then raise exception 'SEM_PERMISSAO'; end if;
  select * into b from businesses where id = o.business_id;
  select * into s from booking_series where id = o.series_id;
  v_sids := coalesce(nullif(s.service_ids, '{}'), array[s.service_id]);
  v_dur  := (extract(epoch from (o.end_time - o.start_time)) / 60)::int;
  v_now  := now() at time zone b.timezone;

  select * into h from business_hours bh where bh.business_id = o.business_id and bh.weekday = extract(dow from p_day)::int;
  if not found or h.closed then return; end if;
  v_open := extract(hour from h.open_time)::int * 60 + extract(minute from h.open_time)::int;
  v_shut := least(extract(hour from h.close_time)::int * 60 + extract(minute from h.close_time)::int, 24 * 60 - 1);

  v_m := v_open;
  while v_m + v_dur <= v_shut loop
    t     := make_time(v_m / 60, v_m % 60, 0);
    v_end := make_time((v_m + v_dur) / 60, (v_m + v_dur) % 60, 0);
    if p_day + t > v_now then
      select array_agg(p.id order by p.sort_order, p.name) into ids
        from professionals p
       where p.business_id = o.business_id and p.active
         and not exists (select 1 from unnest(v_sids) u(sid) where not professional_does_service(p.id, u.sid))
         and not slot_has_block(o.business_id, p.id, p_day, t, v_end)
         and not exists (select 1 from package_holds x
                          where x.professional_id = p.id and x.hold_date = p_day and x.issue is null and x.id <> o.id
                            and x.period && tsrange(p_day + t, p_day + v_end, '[)'))
         and not exists (select 1 from bookings bk
                          where bk.professional_id = p.id and bk.status in ('pending', 'confirmed')
                            and bk.period && tsrange(p_day + t, p_day + v_end, '[)'));
      if ids is not null then
        slot_time := to_char(t, 'HH24:MI');
        professional_ids := ids;
        return next;
      end if;
    end if;
    v_m := v_m + greatest(b.slot_step_min, 5);
  end loop;
end;
$$;
revoke all on function package_hold_slots(uuid, date, text, date) from public, anon;
grant execute on function package_hold_slots(uuid, date, text, date) to authenticated;

-- os mais próximos: mesmo dia primeiro, depois os dias em volta (até 7)
create or replace function package_hold_nearest(p_package uuid, p_from date, p_ftime text)
returns table (day date, slot_time text, professional_ids uuid[])
language plpgsql stable security definer set search_path = public
as $$
declare
  o package_holds;
begin
  -- pela data FIXA (o id da reserva muda quando ela é refeita)
  select * into o from package_holds ph
   where ph.customer_package_id = p_package and ph.from_date = p_from and to_char(ph.from_time, 'HH24:MI') = left(p_ftime, 5)
   limit 1;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if not coalesce(member_role_of(o.business_id) in ('owner', 'reception'), false) then raise exception 'SEM_PERMISSAO'; end if;
  return query
    select q.d, q.st, q.pids from (
      select g.d, sl.slot_time as st, sl.professional_ids as pids,
             abs(g.d - o.hold_date) as dist,
             abs(extract(epoch from (sl.slot_time::time - o.start_time))) as tdist,
             row_number() over (partition by g.d order by abs(extract(epoch from (sl.slot_time::time - o.start_time))), sl.slot_time) as n
        from (select o.hold_date + i as d from generate_series(-7, 7) i) g
        cross join lateral package_hold_slots(p_package, p_from, p_ftime, g.d) sl
       where o.issue is not null or (sl.slot_time::time, g.d) is distinct from (o.start_time, o.hold_date)
    ) q
    where q.n <= case when q.dist = 0 then 4 else 2 end
    order by q.dist, q.tdist, q.d
    limit 8;
end;
$$;
revoke all on function package_hold_nearest(uuid, date, text) from public, anon;
grant execute on function package_hold_nearest(uuid, date, text) to authenticated;


-- =====================================================================
-- PARTE 5 — Trocar a data (matriz e recepção)
-- p_all = false: só esta data. p_all = true: o horário fixo a partir da
-- renovação (todas as datas andam os mesmos dias; sessões já marcadas não mudam).
-- Se a data escolhida não couber, nada é gravado.
-- Devolve {ok, reserved, pending} das datas do pacote.
-- Erros: NAO_ENCONTRADO | SEM_PERMISSAO | DADOS_INVALIDOS | os motivos do horário
-- =====================================================================
create or replace function package_hold_move(
  p_package uuid, p_from date, p_ftime text, p_professional uuid, p_date date, p_time text, p_all boolean default false, p_fit boolean default false
)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  o       package_holds;
  cp      customer_packages;
  v_first date;
  v_next  uuid[];
  v_id    uuid;
  v_issue text;
  v_from  date;
  v_ftime time;
  v_fprof uuid;
begin
  if p_date is null or p_time is null or p_time !~ '^([01]\d|2[0-3]):[0-5]\d$' then raise exception 'DADOS_INVALIDOS'; end if;
  -- pela data FIXA (o id da reserva muda quando ela é refeita)
  select * into o from package_holds ph
   where ph.customer_package_id = p_package and ph.from_date = p_from and to_char(ph.from_time, 'HH24:MI') = left(p_ftime, 5)
   limit 1;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if not coalesce(member_role_of(o.business_id) in ('owner', 'reception'), false) then raise exception 'SEM_PERMISSAO'; end if;
  if not exists (select 1 from professionals p where p.id = p_professional and p.business_id = o.business_id and p.active) then
    raise exception 'PROFISSIONAL_INDISPONIVEL';
  end if;
  select * into cp from customer_packages where id = o.customer_package_id for update;

  v_next := package_holds_waiting(array[cp.id]);

  if p_all then
    -- a primeira data da renovação anda os mesmos dias que a escolhida
    v_first := (package_series_dates(o.series_id, false, 1))[1];
    v_from  := p_date; v_ftime := p_time::time; v_fprof := p_professional;
    -- o horário fixo novo substitui as trocas avulsas do antigo
    delete from package_hold_moves m
     where m.customer_id = o.customer_id and m.pet_id is not distinct from cp.pet_id
       and m.professional_id = o.from_professional_id and m.from_time = o.from_time
       and m.from_date >= v_first;
    update booking_series
       set next_start = v_first + (p_date - o.from_date), start_time = p_time::time, professional_id = p_professional
     where id = o.series_id;
  else
    v_from := o.from_date; v_ftime := o.from_time; v_fprof := o.from_professional_id;
    delete from package_hold_moves m
     where m.customer_id = o.customer_id and m.pet_id is not distinct from cp.pet_id
       and m.professional_id = v_fprof and m.from_date = v_from and m.from_time = v_ftime;
    if (p_professional, p_date, p_time::time) is distinct from (v_fprof, v_from, v_ftime) then
      insert into package_hold_moves (business_id, customer_id, pet_id, professional_id, from_date, from_time,
                                      to_professional_id, to_date, to_time, fit, created_by)
      values (o.business_id, o.customer_id, cp.pet_id, v_fprof, v_from, v_ftime,
              p_professional, p_date, p_time::time, coalesce(p_fit, false), auth.uid());
    end if;
  end if;

  perform package_holds_refresh(cp.id);

  -- a data escolhida ficou mesmo reservada?
  select coalesce(h.issue, 'OK') into v_issue from package_holds h
   where h.customer_package_id = cp.id and h.from_professional_id = v_fprof
     and h.from_date = v_from and h.from_time = v_ftime
   limit 1;
  if v_issue is distinct from 'OK' then raise exception '%', coalesce(v_issue, 'INDISPONIVEL'); end if;

  -- o horário antigo vagou: quem esperava por ele tenta de novo
  foreach v_id in array v_next loop
    perform package_holds_refresh(v_id);
  end loop;

  return (select json_build_object('ok', true,
                                   'reserved', count(*) filter (where h.issue is null),
                                   'pending',  count(*) filter (where h.issue is not null))
            from package_holds h where h.customer_package_id = cp.id);
end;
$$;
revoke all on function package_hold_move(uuid, date, text, uuid, date, text, boolean, boolean) from public, anon;
grant execute on function package_hold_move(uuid, date, text, uuid, date, text, boolean, boolean) to authenticated;


-- “Liberar horário” (110) também numa data trocada
create or replace function package_hold_release(p_package uuid, p_date date, p_time text)
returns boolean
language plpgsql volatile security definer set search_path = public
as $$
declare
  h      package_holds;
  v_next uuid[];
  v_id   uuid;
begin
  select * into h from package_holds
   where customer_package_id = p_package and hold_date = p_date
     and to_char(start_time, 'HH24:MI') = left(p_time, 5) and issue is null
   limit 1;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if coalesce(member_role_of(h.business_id) in ('owner', 'reception'), false) = false then raise exception 'SEM_PERMISSAO'; end if;

  insert into package_hold_releases (business_id, customer_id, professional_id, hold_date, start_time, released_by)
  values (h.business_id, h.customer_id, h.from_professional_id, h.from_date, h.from_time, auth.uid())
  on conflict do nothing;
  v_next := array(select distinct w.customer_package_id from package_holds w
                   where w.professional_id = h.professional_id and w.hold_date = h.hold_date
                     and w.issue = 'RESERVADO' and w.period && h.period and w.customer_package_id <> p_package);
  delete from package_holds x where x.id = h.id;
  foreach v_id in array v_next loop
    perform package_holds_refresh(v_id);
  end loop;
  return true;
end;
$$;
revoke all on function package_hold_release(uuid, date, text) from public, anon;
grant execute on function package_hold_release(uuid, date, text) to authenticated;


-- =====================================================================
-- PARTE 6 — Renovação (corpo da 110): marca na data trocada
-- =====================================================================
create or replace function package_renew_core(p_old uuid, p_force boolean)
returns uuid
language plpgsql volatile security definer set search_path = public
as $$
declare
  cp       customer_packages;
  t        package_templates;
  c        customers;
  v_tz     text;
  v_today  date;
  v_done   int;
  v_n      int;
  v_total  int;
  v_wsum   numeric;
  v_names  text;
  v_i      int := 0;
  v_acc    numeric := 0;
  v_val    numeric;
  v_new    uuid;
  v_pend   boolean;
  v_exp    date;
  v_saldo  jsonb := '{}'::jsonb;
  v_taken  tsrange[] := '{}';
  v_made   int := 0;
  v_skip   jsonb := '[]'::jsonb;
  v_sid    uuid;
  v_cnt    int;
  v_olds   uuid[];
  v_k      int;
  v_day    date;
  v_ids    uuid[];
  v_names2 text;
  v_dur    int;
  v_issue  text;
  v_range  tsrange;
  v_bk     uuid;
  v_endm   int;
  v_pos    int;
  v_j      int;
  v_n_vis  int;      -- 110: visitas desta série no ciclo novo
  v_dates  date[];   -- 110: datas da série (as mesmas que estavam reservadas)
  s        booking_series;
  s0       services;
  sx       services;
  p        professionals;
  r        record;
  mv       package_hold_moves;   -- 111: data trocada
  x_prof   uuid;
  x_day    date;
  x_time   time;
  x_fit    boolean;
begin
  select * into cp from customer_packages where id = p_old for update;
  if not found or cp.status = 'cancelled' or not cp.auto_renew then return null; end if;
  if exists (select 1 from customer_packages x where x.renewed_from = cp.id) then return null; end if;
  if not coalesce((select package_auto_renew from businesses where id = cp.business_id), false) then return null; end if;

  -- ciclo completo: todas as sessões do pacote concluídas
  v_done := package_done_count(cp.id);   -- 74: concluídas + baixas manuais
  if v_done < cp.sessions_total and not p_force then return null; end if;

  if not plan_allows(cp.business_id, 'profissional') then
    update customer_packages set renewal_failed = 'PLANO' where id = cp.id;
    return null;
  end if;
  select * into t from package_templates where id = cp.template_id;
  if not found or not t.active then
    update customer_packages set renewal_failed = 'MODELO_INATIVO' where id = cp.id;
    return null;
  end if;

  select count(*), coalesce(sum(i.sessions), 0), coalesce(sum(sv.price * i.sessions), 0),
         string_agg(sv.name, ' + ' order by i.position, sv.name)
    into v_n, v_total, v_wsum, v_names
    from package_template_items i join services sv on sv.id = i.service_id
   where i.template_id = t.id;
  if v_n = 0 or v_total < 1 or v_total > 100 then
    update customer_packages set renewal_failed = 'MODELO_INVALIDO' where id = cp.id;
    return null;
  end if;

  select * into c from customers where id = cp.customer_id;
  select coalesce(timezone, 'America/Sao_Paulo') into v_tz from businesses where id = cp.business_id;
  v_today := (now() at time zone v_tz)::date;
  v_pend  := t.price > 0;
  v_exp   := case when t.validity_days is null then null else v_today + t.validity_days end;

  -- pacote novo (como sell_package_core, sem caixa: nasce Pagamento pendente)
  if v_pend then perform set_config('genix.payment_edit', '1', true); end if;
  insert into customer_packages (business_id, customer_id, template_id, service_id, service_name, name,
                                 sessions_total, price, expires_at, created_by, schedule_mode,
                                 payment_status, pet_id, auto_renew, cycle_n, renewed_from)
  values (cp.business_id, cp.customer_id, t.id, case when v_n = 1 then t.service_id end, v_names, t.name,
          v_total, t.price, v_exp, auth.uid(), cp.schedule_mode,
          case when v_pend then 'pending' end, cp.pet_id, true, cp.cycle_n + 1, cp.id)
  returning id into v_new;
  if v_pend then perform set_config('genix.payment_edit', '', true); end if;

  for r in
    select sv.id, sv.name, sv.price, i.sessions
      from package_template_items i join services sv on sv.id = i.service_id
     where i.template_id = t.id
     order by i.position, sv.name
  loop
    v_i := v_i + 1;
    v_val := case
               when v_i = v_n  then t.price - v_acc
               when v_wsum > 0 then round(t.price * r.price * r.sessions / v_wsum, 2)
               else round(t.price * r.sessions / v_total, 2)
             end;
    v_val := greatest(v_val, 0);
    v_acc := v_acc + v_val;
    insert into customer_package_items (customer_package_id, business_id, service_id, service_name,
                                        sessions_total, value_total, position)
    values (v_new, cp.business_id, r.id, r.name, r.sessions, v_val, (v_i - 1)::smallint);
    v_saldo := v_saldo || jsonb_build_object(r.id::text, r.sessions);
  end loop;

  update customer_packages set renewal_failed = null where id = cp.id and renewal_failed is not null;

  -- pacote sem datas fixas: tudo "a agendar"
  if cp.schedule_mode <> 'fixed' then
    update customer_packages set renewal_note = jsonb_build_object('created', 0, 'skipped', '[]'::jsonb)
     where id = v_new;
    return v_new;
  end if;

  -- 110: as datas reservadas deste pacote viram as sessões do ciclo novo
  delete from package_holds h where h.customer_package_id = cp.id;

  -- datas fixas: cada série do ciclo anterior continua
  for s in select * from booking_series bs where bs.customer_package_id = cp.id order by bs.created_at, bs.id loop
    -- 110: visitas, quantidade e datas pelas mesmas funções das reservas
    v_olds  := package_series_visits(s.id, p_force);
    v_cnt   := coalesce(array_length(v_olds, 1), 0);
    continue when v_cnt = 0;
    v_n_vis := least(greatest(v_cnt, s.occurrences), 52);
    v_dates := package_series_dates(s.id, p_force, v_n_vis);

    insert into booking_series (business_id, professional_id, service_id, customer_package_id,
                                frequency, start_date, start_time, occurrences, created_by, service_ids)
    values (cp.business_id, s.professional_id, s.service_id, v_new, s.frequency,
            v_dates[1], s.start_time, v_n_vis, auth.uid(), s.service_ids)
    returning id into v_sid;

    for v_k in 1 .. v_n_vis loop
      v_day := v_dates[v_k];
      -- 111: data trocada na ficha do cliente (a mesma que estava reservada)
      select * into mv from package_hold_moves m
       where m.customer_id = cp.customer_id and m.pet_id is not distinct from cp.pet_id
         and m.professional_id = s.professional_id and m.from_date = v_day and m.from_time = s.start_time;
      x_prof := coalesce(mv.to_professional_id, s.professional_id);
      x_day  := coalesce(mv.to_date, v_day);
      x_time := coalesce(mv.to_time, s.start_time);
      x_fit  := coalesce(mv.fit, false);

      -- serviços da visita k do ciclo anterior, na ordem do modelo vigente, cortados pelo saldo
      v_ids := '{}';
      for r in
        select ti.service_id
          from package_template_items ti
         where ti.template_id = t.id
           and ti.service_id in (select i.service_id
                                   from booking_items i
                                   join customer_package_items x on x.id = i.customer_package_item_id
                                  where i.booking_id = v_olds[(v_k - 1) % v_cnt + 1] and x.customer_package_id = cp.id)
         order by ti.position
      loop
        if coalesce((v_saldo->>r.service_id::text)::int, 0) > 0 then
          v_ids := v_ids || r.service_id;
        end if;
      end loop;
      continue when coalesce(array_length(v_ids, 1), 0) = 0;

      select string_agg(sv.name, ' + ' order by array_position(v_ids, sv.id)), sum(sv.duration_min)::int
        into v_names2, v_dur
        from services sv where sv.id = any(v_ids);

      v_issue := null;
      if not exists (select 1 from professionals pr where pr.id = x_prof
                        and pr.business_id = cp.business_id and pr.active) then
        v_issue := 'PROFISSIONAL_INDISPONIVEL';
      elsif exists (select 1 from unnest(v_ids) u(sid) where not professional_does_service(x_prof, u.sid)) then
        v_issue := 'PROFISSIONAL_NAO_FAZ';
      elsif v_exp is not null and x_day > v_exp then
        v_issue := 'PACOTE_VENCIDO';
      else
        v_issue := booking_slot_issue_except(cp.business_id, x_prof, v_ids[1], x_day, x_time,
                                             null, v_dur, x_fit);
      end if;
      if v_issue is null then
        v_range := tsrange(x_day + x_time, x_day + x_time + make_interval(mins => v_dur), '[)');
        if exists (select 1 from unnest(v_taken) tk(rg) where tk.rg && v_range) then
          v_issue := 'OCUPADO_NA_VENDA';
        end if;
      end if;

      v_bk := null;
      if v_issue is null then
        begin
          select * into s0 from services where id = v_ids[1];
          select * into p from professionals where id = x_prof;
          v_endm := extract(hour from x_time)::int * 60 + extract(minute from x_time)::int + s0.duration_min;

          insert into bookings (business_id, service_id, professional_id, service_name, price, duration_min,
                                professional_name, customer_name, customer_phone, customer_phone_country,
                                booking_date, start_time, end_time, status, source,
                                customer_package_id, series_id, pet_id)
          values (cp.business_id, s0.id, p.id, s0.name, s0.price, s0.duration_min,
                  p.name, c.name, c.phone, c.phone_country,
                  x_day, x_time, make_time(v_endm / 60 % 24, v_endm % 60, 0), 'confirmed', 'manual',
                  v_new, v_sid, cp.pet_id)
          returning id into v_bk;

          if array_length(v_ids, 1) > 1 then
            v_pos := 0;
            for v_j in 2 .. array_length(v_ids, 1) loop
              select * into sx from services where id = v_ids[v_j];
              v_pos := v_pos + 1;
              insert into booking_items (booking_id, business_id, service_id, service_name, price, duration_min,
                                         position, extends_time, paid_by_package, added_by, customer_package_item_id)
              values (v_bk, cp.business_id, sx.id, sx.name, sx.price, sx.duration_min,
                      v_pos, true, true, auth.uid(),
                      (select id from customer_package_items
                        where customer_package_id = v_new and service_id = sx.id order by position limit 1));
            end loop;
            perform recalc_booking(v_bk);
          end if;
        exception
          when exclusion_violation then v_bk := null; v_issue := 'OCUPADO';
          when others then
            v_bk := null;
            v_issue := case when sqlerrm like 'PACOTE_%' or sqlerrm in ('MEIA_NOITE')
                            then split_part(sqlerrm, ' ', 1) else 'RECUSADO' end;
        end;
      end if;

      if v_bk is not null then
        v_made := v_made + 1;
        v_taken := v_taken || v_range;
        for v_j in 1 .. array_length(v_ids, 1) loop
          v_saldo := jsonb_set(v_saldo, array[v_ids[v_j]::text], to_jsonb((v_saldo->>v_ids[v_j]::text)::int - 1));
        end loop;
        -- visita nos próximos 2 dias: sem a mensagem automática de confirmação
        if x_day <= v_today + 2 then
          insert into whatsapp_reminder_sends (business_id, booking_id, kind, booking_date, start_time, attempt,
                                               variant, status, reason, finished_at)
          values (cp.business_id, v_bk, 'confirmation', x_day, x_time, 1, 0, 'skipped', 'RENOVACAO', now())
          on conflict do nothing;
        end if;
      else
        v_skip := v_skip || jsonb_build_object('date', x_day, 'time', to_char(x_time, 'HH24:MI'),
                                               'services', v_names2, 'issue', v_issue);
      end if;
    end loop;
  end loop;

  -- série sem nenhuma visita não fica guardada
  delete from booking_series bs
   where bs.customer_package_id = v_new
     and not exists (select 1 from bookings b where b.series_id = bs.id);

  update customer_packages set renewal_note = jsonb_build_object('created', v_made, 'skipped', v_skip)
   where id = v_new;
  return v_new;
end;
$$;

revoke all on function package_renew_core(uuid, boolean) from public, anon, authenticated;


-- =====================================================================
-- PARTE 7 — Refazer as reservas com a regra nova
-- =====================================================================
select package_holds_refresh_all() as datas_reservadas;

notify pgrst, 'reload schema';

commit;


-- =====================================================================
-- CONFERÊNCIA (só leitura; rode depois)
-- =====================================================================
select b.name as espaco,
       count(distinct h.customer_package_id) as pacotes,
       count(*) filter (where h.issue is null) as datas_reservadas,
       count(*) filter (where h.issue is not null) as nao_couberam
  from package_holds h join businesses b on b.id = h.business_id
 group by b.name order by b.name;


-- =====================================================================
-- REVERSÃO (não roda junto). Nenhum agendamento é tocado.
--   recriar package_series_dates, package_holds_refresh, package_holds_touch,
--   package_hold_release, package_renew_core e trg_package_holds_series pela 110;
--   drop function package_hold_move(uuid, date, text, uuid, date, text, boolean, boolean),
--     package_hold_nearest(uuid, date, text), package_hold_slots(uuid, date, text, date), package_holds_waiting(uuid[]);
--   drop trigger trg_booking_series_clear_next on booking_series;
--   drop function booking_series_clear_next();
--   drop table package_hold_moves;
--   alter table package_holds drop column from_professional_id, drop column from_date, drop column from_time;
--   alter table booking_series drop column next_start;
--   select package_holds_refresh_all();
-- =====================================================================
