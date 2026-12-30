-- =====================================================================
-- GENIX AGENDA — 110: horário fixo RESERVADO para a renovação do pacote
--
-- Pedido (30/12/2026): pacote com renovação automática e datas fixas já
-- segura, na agenda, as datas depois da última sessão comprada. A reserva
-- não é um agendamento: aparece com cor própria (“Reservado, aguardando a
-- renovação do pacote”), ninguém marca por cima, e não entra em caixa,
-- relatórios, saldo nem WhatsApp. Quando o pacote renova, as datas
-- reservadas viram as sessões do ciclo novo e as seguintes ficam reservadas.
--
-- * package_holds: 1 linha por data (só o banco escreve). Vale o próximo
--   ciclo inteiro e, se ele for curto, as datas até 90 dias à frente.
--   issue null = reservada; com motivo = não deu para reservar (aviso na
--   ficha do cliente; tenta de novo toda noite).
-- * Dia e horário: os FIXOS da série. Uma sessão mudada só naquele dia não
--   muda o dia fixo; “Esta e as próximas” muda. A renovação (72/100) passa a
--   usar as mesmas datas, pula as que já passaram e marca a quantidade de
--   visitas da série (antes, uma sessão cancelada diminuía o ciclo seguinte).
-- * Ocupa o horário em tudo que já conferia bloqueio (vitrine, Novo
--   agendamento, Remarcar, recorrência, venda de pacote, Nix), porque entra
--   em slot_conflicts_block. O próprio pacote pode remarcar sobre a reserva
--   dele. Motivo novo: RESERVADO.
-- * package_hold_release: matriz/recepção liberam uma data.
--
-- Precisa da 100. Só acrescenta; nenhum agendamento muda.
-- Todo DELETE/UPDATE com WHERE (pg-safeupdate).
-- Rode inteira de uma vez, ANTES do merge. Conferência e reversão no final.
-- =====================================================================

begin;

-- =====================================================================
-- PARTE 1 — Tabelas
-- =====================================================================
create table if not exists package_holds (
  id                  uuid primary key default gen_random_uuid(),
  business_id         uuid not null references businesses(id) on delete cascade,
  customer_package_id uuid not null references customer_packages(id) on delete cascade,
  series_id           uuid not null references booking_series(id) on delete cascade,
  customer_id         uuid not null references customers(id) on delete cascade,
  professional_id     uuid not null references professionals(id) on delete cascade,
  customer_name       text not null,
  pet_name            text,
  package_name        text not null,
  service_name        text not null,
  professional_name   text not null,
  cycle_n             int  not null,
  hold_date           date not null,
  start_time          time not null,
  end_time            time not null,
  period              tsrange not null,
  -- null = reservada; senão, por que não deu (OCUPADO, BLOQUEIO, FECHADO...)
  issue               text,
  created_at          timestamptz not null default now(),
  constraint package_holds_no_overlap exclude using gist (professional_id with =, period with &&) where (issue is null)
);
create index if not exists idx_package_holds_date on package_holds (business_id, hold_date);
create index if not exists idx_package_holds_prof on package_holds (professional_id, hold_date) where issue is null;
create index if not exists idx_package_holds_package on package_holds (customer_package_id);

-- data liberada à mão: não volta a ser reservada para este cliente
create table if not exists package_hold_releases (
  business_id     uuid not null references businesses(id) on delete cascade,
  customer_id     uuid not null references customers(id) on delete cascade,
  professional_id uuid not null references professionals(id) on delete cascade,
  hold_date       date not null,
  start_time      time not null,
  released_by     uuid references auth.users(id) on delete set null,
  released_at     timestamptz not null default now(),
  primary key (customer_id, professional_id, hold_date, start_time)
);

-- leitura igual à da agenda; escrita só pelas funções abaixo
alter table package_holds enable row level security;
alter table package_hold_releases enable row level security;
revoke all on package_holds, package_hold_releases from anon, authenticated;
grant select on package_holds to authenticated;
drop policy if exists "ve reservas" on package_holds;
create policy "ve reservas" on package_holds
  for select to authenticated
  using (sees_whole_agenda(business_id) or professional_id = my_professional_id(business_id));


-- =====================================================================
-- PARTE 2 — O horário está bloqueado OU reservado?
-- slot_conflicts_block guarda a assinatura: quem já conferia bloqueio passa
-- a respeitar a reserva sem mudar.
-- =====================================================================
create or replace function slot_has_block(p_business uuid, p_professional uuid, p_date date, p_start time, p_end time)
returns boolean
language sql stable security definer set search_path = public
as $$   -- corpo da 03
  select exists (
    select 1 from schedule_blocks k
     where k.business_id = p_business
       and (k.professional_id is null or k.professional_id = p_professional)
       and p_date between k.date_start and k.date_end
       and (not k.recurring or extract(dow from p_date)::int = any(k.weekdays))
       and (k.time_start is null or (p_start < k.time_end and p_end > k.time_start))
  );
$$;

create or replace function slot_has_hold(
  p_business uuid, p_professional uuid, p_date date, p_start time, p_end time, p_except uuid[] default '{}'
)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from package_holds h
     where h.business_id = p_business
       and h.professional_id = p_professional
       and h.hold_date = p_date
       and h.issue is null
       and p_start < h.end_time and p_end > h.start_time
       and h.customer_package_id <> all (coalesce(p_except, '{}'))
  );
$$;

create or replace function slot_conflicts_block(p_business uuid, p_professional uuid, p_date date, p_start time, p_end time)
returns boolean
language sql stable security definer set search_path = public
as $$
  select slot_has_block(p_business, p_professional, p_date, p_start, p_end)
      or slot_has_hold(p_business, p_professional, p_date, p_start, p_end);
$$;

-- pacotes de um agendamento (pelo agendamento ou pelos serviços dele)
create or replace function booking_packages(p_booking uuid)
returns uuid[]
language sql stable security definer set search_path = public
as $$
  select coalesce(array_agg(distinct x), '{}') from (
    select b.customer_package_id as x from bookings b where b.id = p_booking and b.customer_package_id is not null
    union
    select ci.customer_package_id from booking_items i
      join customer_package_items ci on ci.id = i.customer_package_item_id
     where i.booking_id = p_booking
  ) t;
$$;

revoke all on function slot_has_block(uuid, uuid, date, time, time) from public, anon, authenticated;
revoke all on function slot_has_hold(uuid, uuid, date, time, time, uuid[]) from public, anon, authenticated;
revoke all on function booking_packages(uuid) from public, anon, authenticated;

-- regra de conflito (corpo da 32): separa BLOQUEIO de RESERVADO
create or replace function booking_slot_issue_except(
  p_business uuid, p_professional uuid, p_service uuid, p_date date, p_start time,
  p_ignore uuid default null, p_duration int default null, p_skip_hours boolean default false
)
returns text
language plpgsql stable security definer set search_path = public
as $$
declare
  b       businesses;
  s       services;
  h       business_hours;
  v_dur   int;
  v_endm  int;
  v_end   time;
begin
  select * into b from businesses where id = p_business;
  if p_service is not null then
    select * into s from services where id = p_service and business_id = p_business;
    if not found then return 'PROFISSIONAL_INDISPONIVEL'; end if;
  end if;
  v_dur := coalesce(p_duration, s.duration_min);
  if v_dur is null then return 'PROFISSIONAL_INDISPONIVEL'; end if;

  if (p_date + p_start) <= (now() at time zone b.timezone) then return 'PASSADO'; end if;

  v_endm := extract(hour from p_start)::int * 60 + extract(minute from p_start)::int + v_dur;
  if v_endm >= 24 * 60 then return 'FORA_EXPEDIENTE'; end if;
  v_end := make_time(v_endm / 60 % 24, v_endm % 60, 0);

  if not p_skip_hours then
    select * into h from business_hours where business_id = p_business and weekday = extract(dow from p_date)::int;
    if not found or h.closed then return 'FECHADO'; end if;
    if p_start < h.open_time or v_endm > extract(hour from h.close_time)::int * 60 + extract(minute from h.close_time)::int then
      return 'FORA_EXPEDIENTE';
    end if;
  end if;

  -- profissional ativo e que faz o serviço (combo: todos os serviços) — 32_combos
  if not exists (
    select 1 from professionals p
    where p.id = p_professional and p.business_id = p_business and p.active
      and (p_service is null or professional_does_service(p.id, p_service))
  ) then
    return 'PROFISSIONAL_INDISPONIVEL';
  end if;

  if slot_has_block(p_business, p_professional, p_date, p_start, v_end) then return 'BLOQUEIO'; end if;
  -- 110: horário reservado para a renovação de outro pacote (o do próprio agendamento não atrapalha)
  if slot_has_hold(p_business, p_professional, p_date, p_start, v_end, booking_packages(p_ignore)) then return 'RESERVADO'; end if;

  if exists (
    select 1 from bookings bk
    where bk.professional_id = p_professional
      and bk.status in ('pending', 'confirmed')
      and bk.id is distinct from p_ignore
      and bk.period && tsrange(p_date + p_start, p_date + p_start + make_interval(mins => v_dur), '[)')
  ) then
    return 'OCUPADO';
  end if;

  return null;
end;
$$;


-- =====================================================================
-- PARTE 3 — Visitas e datas da série (reserva e renovação usam as mesmas)
-- =====================================================================
create or replace function package_series_visits(p_series uuid, p_force boolean)
returns uuid[]
language sql stable security definer set search_path = public
as $$
  select array_agg(b.id order by b.booking_date, b.start_time)
    from bookings b
    join booking_series s on s.id = b.series_id
   where s.id = p_series and b.customer_package_id = s.customer_package_id
     and (p_force or b.status <> 'cancelled'
          -- 100: data tirada pela baixa manual continua sendo uma data da série
          or exists (select 1 from customer_package_usages u
                      where u.cancelled_booking_id = b.id and u.cancel_mode = 'cancelada'));
$$;

-- As próximas p_count datas depois da última visita, no dia FIXO da série e só
-- no futuro. Dia fixo = o da start_date; se nenhuma visita está nele, o da última.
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
begin
  if v_ids is null then return v_out; end if;
  select * into s from booking_series where id = p_series;
  select now() at time zone coalesce(timezone, 'America/Sao_Paulo') into v_now from businesses where id = s.business_id;
  select max(booking_date) into v_last from bookings where id = any (v_ids);

  if s.frequency in ('weekly', 'biweekly') then
    v_step := case s.frequency when 'weekly' then 7 else 14 end;
    v_fixed := case when exists (select 1 from bookings b where b.id = any (v_ids)
                                    and extract(dow from b.booking_date) = extract(dow from s.start_date))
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
               select 1 from bookings b
                where b.id = any (v_ids)
                  and b.booking_date = least(date_trunc('month', b.booking_date)::date + extract(day from s.start_date)::int - 1,
                                             (date_trunc('month', b.booking_date) + interval '1 month')::date - 1))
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

revoke all on function package_series_visits(uuid, boolean) from public, anon, authenticated;
revoke all on function package_series_dates(uuid, boolean, int) from public, anon, authenticated;


-- =====================================================================
-- PARTE 4 — Refazer as reservas de um pacote (interna)
-- Pacote que não vai renovar (parado, cancelado, já renovado, sem a chave do
-- espaço, sem plano, modelo inativo, sem datas fixas) fica sem reserva.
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
begin
  delete from package_holds h where h.customer_package_id = p_package;

  select * into cp from customer_packages where id = p_package;
  if not found or cp.status = 'cancelled' or not cp.auto_renew or cp.schedule_mode <> 'fixed'
     or exists (select 1 from customer_packages x where x.renewed_from = cp.id)
     or not coalesce((select package_auto_renew from businesses where id = cp.business_id), false)
     or not plan_allows(cp.business_id, 'profissional') then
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
      select name into v_prof from professionals where id = s.professional_id;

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

        -- tempo do porte/pelagem do atendimento correspondente (89)
        select bv.size, bv.coat into v_size, v_coat from booking_variant(v_olds[(v_k - 1) % v_cnt + 1]) bv;
        select string_agg(sv.name, ' + ' order by array_position(v_ids, sv.id)),
               sum(coalesce(variant_total_duration(sv.id, v_size, v_coat), sv.duration_min))::int
          into v_names, v_dur
          from services sv where sv.id = any (v_ids);

        v_endm := extract(hour from s.start_time)::int * 60 + extract(minute from s.start_time)::int + v_dur;
        continue when v_dur is null or v_endm >= 24 * 60;
        v_end := make_time(v_endm / 60, v_endm % 60, 0);

        v_issue := case
          when exists (select 1 from unnest(v_ids) u(sid) where not professional_does_service(s.professional_id, u.sid))
            then 'PROFISSIONAL_INDISPONIVEL'
          when t.validity_days is not null and v_day > v_prev + t.validity_days then 'PACOTE_VENCIDO'
          else booking_slot_issue_except(cp.business_id, s.professional_id, v_ids[1], v_day, s.start_time, null, v_dur, false)
        end;
        -- depois do próximo ciclo, a data que não coube nem aparece
        continue when v_issue is not null and v_c > 0;

        v_row := row(gen_random_uuid(), cp.business_id, cp.id, s.id, cp.customer_id, s.professional_id,
                     c_name, v_pet, t.name, v_names, coalesce(v_prof, ''), cp.cycle_n + 1 + v_c,
                     v_day, s.start_time, v_end, tsrange(v_day + s.start_time, v_day + v_end, '[)'), v_issue, now());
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

-- todas (relógio da madrugada e a carga desta migration): estende os 90 dias,
-- tenta de novo o que não coube e limpa quem perdeu o plano. O pacote mais antigo vem antes.
create or replace function package_holds_refresh_all(p_business uuid default null)
returns int
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_id uuid;
  v_n  int := 0;
begin
  for v_id in
    select cp.id from customer_packages cp
     where (p_business is null or cp.business_id = p_business)
       and ((cp.auto_renew and cp.status <> 'cancelled' and cp.schedule_mode = 'fixed'
             and not exists (select 1 from customer_packages x where x.renewed_from = cp.id))
            or exists (select 1 from package_holds h where h.customer_package_id = cp.id))
     order by cp.created_at, cp.id
  loop
    begin
      v_n := v_n + package_holds_refresh(v_id);
    exception when others then
      raise warning 'reserva do pacote % não refeita: %', v_id, sqlerrm;
    end;
  end loop;
  return v_n;
end;
$$;

revoke all on function package_holds_refresh_all(uuid) from public, anon, authenticated;


-- =====================================================================
-- PARTE 5 — Gatilhos: a reserva acompanha a agenda
-- Adiados para o fim da transação: a venda e a renovação terminam de criar as
-- sessões antes de a reserva ser feita, e cada pacote é refeito 1 vez só.
-- Erro aqui nunca derruba a operação (a madrugada refaz).
-- =====================================================================
create or replace function package_holds_touch()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_ids  uuid[] := '{}';
  v_done text;
  v_id   uuid;
  v_all  uuid;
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

  for v_id in select distinct x from unnest(v_ids) x order by x loop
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

drop trigger if exists trg_package_holds_booking on bookings;
create constraint trigger trg_package_holds_booking
after insert or delete or update of status, booking_date, start_time, end_time, professional_id, customer_package_id on bookings
deferrable initially deferred
for each row execute function package_holds_touch();

drop trigger if exists trg_package_holds_package on customer_packages;
create constraint trigger trg_package_holds_package
after insert or update of status, auto_renew, pet_id, pet_size, pet_coat, renewed_from on customer_packages
deferrable initially deferred
for each row execute function package_holds_touch();

drop trigger if exists trg_package_holds_series on booking_series;
create constraint trigger trg_package_holds_series
after update of start_date, start_time, professional_id, frequency on booking_series
deferrable initially deferred
for each row execute function package_holds_touch();

drop trigger if exists trg_package_holds_business on businesses;
create constraint trigger trg_package_holds_business
after update of package_auto_renew on businesses
deferrable initially deferred
for each row when (old.package_auto_renew is distinct from new.package_auto_renew)
execute function package_holds_touch();


-- =====================================================================
-- PARTE 6 — Liberar uma data (matriz e recepção)
-- O horário volta a ficar livre e não é reservado de novo para este cliente.
-- Se continuar livre quando o pacote renovar, a sessão entra nele normalmente.
-- Erros: NAO_ENCONTRADO | SEM_PERMISSAO
-- =====================================================================
create or replace function package_hold_release(p_package uuid, p_date date, p_time text)
returns boolean
language plpgsql volatile security definer set search_path = public
as $$
declare
  h package_holds;
begin
  select * into h from package_holds
   where customer_package_id = p_package and hold_date = p_date
     and to_char(start_time, 'HH24:MI') = left(p_time, 5) and issue is null
   limit 1;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if coalesce(member_role_of(h.business_id) in ('owner', 'reception'), false) = false then raise exception 'SEM_PERMISSAO'; end if;

  insert into package_hold_releases (business_id, customer_id, professional_id, hold_date, start_time, released_by)
  values (h.business_id, h.customer_id, h.professional_id, h.hold_date, h.start_time, auth.uid())
  on conflict do nothing;
  delete from package_holds x where x.id = h.id;
  return true;
end;
$$;
revoke all on function package_hold_release(uuid, date, text) from public, anon;
grant execute on function package_hold_release(uuid, date, text) to authenticated;


-- =====================================================================
-- PARTE 7 — Renovação (corpo da 100): usa as datas reservadas
-- Muda só: solta as reservas antes de marcar; visitas, quantidade e datas
-- pelas funções da PARTE 3.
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
      if not exists (select 1 from professionals pr where pr.id = s.professional_id
                        and pr.business_id = cp.business_id and pr.active) then
        v_issue := 'PROFISSIONAL_INDISPONIVEL';
      elsif exists (select 1 from unnest(v_ids) u(sid) where not professional_does_service(s.professional_id, u.sid)) then
        v_issue := 'PROFISSIONAL_NAO_FAZ';
      elsif v_exp is not null and v_day > v_exp then
        v_issue := 'PACOTE_VENCIDO';
      else
        v_issue := booking_slot_issue_except(cp.business_id, s.professional_id, v_ids[1], v_day, s.start_time,
                                             null, v_dur, false);
      end if;
      if v_issue is null then
        v_range := tsrange(v_day + s.start_time, v_day + s.start_time + make_interval(mins => v_dur), '[)');
        if exists (select 1 from unnest(v_taken) tk(rg) where tk.rg && v_range) then
          v_issue := 'OCUPADO_NA_VENDA';
        end if;
      end if;

      v_bk := null;
      if v_issue is null then
        begin
          select * into s0 from services where id = v_ids[1];
          select * into p from professionals where id = s.professional_id;
          v_endm := extract(hour from s.start_time)::int * 60 + extract(minute from s.start_time)::int + s0.duration_min;

          insert into bookings (business_id, service_id, professional_id, service_name, price, duration_min,
                                professional_name, customer_name, customer_phone, customer_phone_country,
                                booking_date, start_time, end_time, status, source,
                                customer_package_id, series_id, pet_id)
          values (cp.business_id, s0.id, p.id, s0.name, s0.price, s0.duration_min,
                  p.name, c.name, c.phone, c.phone_country,
                  v_day, s.start_time, make_time(v_endm / 60 % 24, v_endm % 60, 0), 'confirmed', 'manual',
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
        if v_day <= v_today + 2 then
          insert into whatsapp_reminder_sends (business_id, booking_id, kind, booking_date, start_time, attempt,
                                               variant, status, reason, finished_at)
          values (cp.business_id, v_bk, 'confirmation', v_day, s.start_time, 1, 0, 'skipped', 'RENOVACAO', now())
          on conflict do nothing;
        end if;
      else
        v_skip := v_skip || jsonb_build_object('date', v_day, 'time', to_char(s.start_time, 'HH24:MI'),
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


-- =====================================================================
-- PARTE 8 — “Esta e as próximas” (corpo da 87): o dia fixo também muda
-- =====================================================================
create or replace function reschedule_booking_following(
  p_booking uuid, p_professional uuid, p_date date, p_time text, p_fit boolean default false
)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  bk       bookings;
  v_delta  int;
  v_moved  int := 0;
  v_skip   jsonb := '[]'::jsonb;
  v_anchor json;
  f        record;
  v_ids    uuid[];
  v_i      int;
  v_pkgs   uuid[];
begin
  if p_time is null or p_time !~ '^\d{2}:\d{2}$' or p_date is null then raise exception 'DADOS_INVALIDOS'; end if;

  select * into bk from bookings where id = p_booking for update;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if bk.status not in ('pending', 'confirmed') then raise exception 'STATUS_INVALIDO'; end if;
  -- pacotes da sessão: o do agendamento e os dos serviços (sessão ligada só pelos itens)
  select array_agg(distinct x) into v_pkgs from (
    select bk.customer_package_id as x where bk.customer_package_id is not null
    union
    select ci.customer_package_id from booking_items i
      join customer_package_items ci on ci.id = i.customer_package_item_id
     where i.booking_id = bk.id
  ) t;
  if bk.series_id is null and v_pkgs is null then raise exception 'SEM_PROXIMAS'; end if;
  if not can_manage_booking(bk.business_id, bk.professional_id) then raise exception 'SEM_PERMISSAO'; end if;

  v_delta := p_date - bk.booking_date;

  -- as próximas, na ordem em que vão andar
  select array_agg(x.id order by
           case when v_delta >= 0 then -extract(epoch from (x.booking_date + x.start_time)) else extract(epoch from (x.booking_date + x.start_time)) end)
    into v_ids
    from bookings x
   where x.business_id = bk.business_id
     and x.id <> bk.id
     and x.status in ('pending', 'confirmed')
     and (x.booking_date, x.start_time) > (bk.booking_date, bk.start_time)
     and case when bk.series_id is not null then x.series_id = bk.series_id
              else x.customer_package_id = any (v_pkgs)
                   or exists (select 1 from booking_items i
                                join customer_package_items ci on ci.id = i.customer_package_item_id
                               where i.booking_id = x.id and ci.customer_package_id = any (v_pkgs)) end;

  -- para trás: a escolhida anda primeiro (abre espaço para as seguintes)
  if v_delta < 0 then
    v_anchor := reschedule_booking(bk.id, p_professional, p_date, p_time, p_fit);
  end if;

  if v_ids is not null then
    for v_i in 1 .. cardinality(v_ids) loop
      select id, booking_date, start_time into f from bookings where id = v_ids[v_i] for update;
      begin
        perform reschedule_booking(f.id, p_professional, f.booking_date + v_delta, p_time, p_fit);
        v_moved := v_moved + 1;
      exception
        when others then
          v_skip := v_skip || jsonb_build_object(
            'date', f.booking_date, 'time', to_char(f.start_time, 'HH24:MI'),
            'new_date', f.booking_date + v_delta, 'issue', sqlerrm);
      end;
    end loop;
  end if;

  -- para frente (ou mesmo dia): a escolhida anda por último
  if v_delta >= 0 then
    v_anchor := reschedule_booking(bk.id, p_professional, p_date, p_time, p_fit);
  end if;

  if bk.series_id is not null then
    update booking_series
       set start_time = p_time::time, professional_id = p_professional,
           start_date = p_date   -- 110: o dia fixo da série também muda
     where id = bk.series_id;
  end if;

  return json_build_object(
    'ok', true,
    'date', v_anchor->>'date',
    'time', v_anchor->>'time',
    'professional', v_anchor->>'professional',
    'moved', v_moved,
    'skipped', (select coalesce(jsonb_agg(s order by s->>'date'), '[]'::jsonb) from jsonb_array_elements(v_skip) s)
  );
end;
$$;


-- =====================================================================
-- PARTE 9 — Relógio da madrugada (03:40 de Brasília) e carga inicial
-- =====================================================================
select cron.schedule('reservas-renovacao', '40 6 * * *', $cron$ select public.package_holds_refresh_all() $cron$);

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
--   select cron.unschedule('reservas-renovacao');
--   drop trigger trg_package_holds_booking on bookings;
--   drop trigger trg_package_holds_package on customer_packages;
--   drop trigger trg_package_holds_series on booking_series;
--   drop trigger trg_package_holds_business on businesses;
--   recriar slot_conflicts_block (03), booking_slot_issue_except (32),
--   package_renew_core (100) e reschedule_booking_following (87);
--   drop function package_hold_release(uuid, date, text), package_holds_touch(),
--     package_holds_refresh_all(uuid), package_holds_refresh(uuid),
--     package_series_dates(uuid, boolean, int), package_series_visits(uuid, boolean),
--     booking_packages(uuid), slot_has_hold(uuid, uuid, date, time, time, uuid[]),
--     slot_has_block(uuid, uuid, date, time, time);
--   drop table package_hold_releases, package_holds;
-- =====================================================================
