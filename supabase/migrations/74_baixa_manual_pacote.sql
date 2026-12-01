-- =====================================================================
-- GENIX AGENDA — 74: baixa e devolução MANUAL de sessão de pacote
-- (continuação da 73, "Editar pacote" na ficha do cliente)
--
-- • Dar baixa: 1 sessão usada FORA da agenda (data, observação opcional).
--   Conta no saldo como uma sessão usada: package_item_used, o gatilho dos
--   itens do agendamento (37) e as duas views de saldo passam a somar as
--   baixas não devolvidas. Até o total do serviço (SEM_SALDO).
-- • Devolver: desfaz uma baixa manual (reverted_at). Sessão consumida por
--   atendimento concluído NÃO volta por aqui (a tela manda reabrir na agenda,
--   para caixa e custo ficarem certos).
-- • Ciclo completo = concluídas + baixas (package_done_count): renovação (72)
--   e edição (73) passam a contar as baixas. Baixa que fecha o ciclo com
--   auto_renew renova na hora; devolução que reabre um ciclo já renovado
--   desfaz o ciclo novo se ele estiver vazio (package_renew_undo); as duas com
--   a proteção da 72 (erro anotado, a baixa/devolução vale).
-- • Matriz e recepção, Profissional+, pacote não cancelado. Evento em
--   customer_package_events a cada baixa/devolução.
-- • As views de saldo são recriadas com as MESMAS colunas; grants ficam (create
--   or replace mantém a ACL) e as opções (security_invoker etc.) são guardadas
--   antes e devolvidas depois.
--
-- Só acrescenta. Todo DELETE/UPDATE com WHERE (pg-safeupdate).
-- Rode inteira de uma vez, ANTES do merge. Reversão no final.
-- =====================================================================

begin;


-- =====================================================================
-- PARTE 1 — Baixas manuais
-- =====================================================================
create table if not exists customer_package_usages (
  id                       uuid primary key default gen_random_uuid(),
  customer_package_item_id uuid not null references customer_package_items(id) on delete cascade,
  customer_package_id      uuid not null references customer_packages(id) on delete cascade,
  business_id              uuid not null references businesses(id) on delete cascade,
  used_on                  date not null,
  note                     text check (note is null or char_length(note) <= 200),
  actor_id                 uuid references auth.users(id) on delete set null,
  created_at               timestamptz not null default now(),
  reverted_at              timestamptz,
  reverted_by              uuid references auth.users(id) on delete set null
);

create index if not exists idx_customer_package_usages_item
  on customer_package_usages (customer_package_item_id) where reverted_at is null;
create index if not exists idx_customer_package_usages_pkg
  on customer_package_usages (customer_package_id, used_on);

alter table customer_package_usages enable row level security;
drop policy if exists "ve baixas do pacote" on customer_package_usages;
create policy "ve baixas do pacote" on customer_package_usages
  for select to authenticated
  using (exists (select 1 from customer_packages cp
                  where cp.id = customer_package_id and can_see_customer(cp.customer_id, cp.business_id)));
revoke all on customer_package_usages from anon;
revoke insert, update, delete on customer_package_usages from authenticated;
-- escrita só pelas funções abaixo

-- baixas ativas de um serviço do pacote
create or replace function package_usage_count(p_item uuid)
returns int
language sql stable security definer set search_path = public
as $$
  select count(*)::int from customer_package_usages
   where customer_package_item_id = p_item and reverted_at is null;
$$;

revoke all on function package_usage_count(uuid) from public, anon, authenticated;

-- usado/reservado = agenda (pendente, confirmado, concluído) + baixas ativas
create or replace function package_item_used(p_item uuid, p_ignore_booking uuid default null)
returns int
language sql stable security definer set search_path = public
as $$
  select (select count(*)::int
            from booking_items i
            join bookings b on b.id = i.booking_id
           where i.customer_package_item_id = p_item
             and b.status in ('pending', 'confirmed', 'completed')
             and b.id is distinct from p_ignore_booking)
         + package_usage_count(p_item);
$$;

revoke all on function package_item_used(uuid, uuid) from public, anon, authenticated;

-- ciclo: sessões concluídas na agenda + baixas ativas
create or replace function package_done_count(p_package uuid)
returns int
language sql stable security definer set search_path = public
as $$
  select (select count(*)::int
            from booking_items i
            join customer_package_items x on x.id = i.customer_package_item_id
            join bookings b on b.id = i.booking_id
           where x.customer_package_id = p_package and b.status = 'completed')
         + (select count(*)::int from customer_package_usages m
             where m.customer_package_id = p_package and m.reverted_at is null);
$$;

revoke all on function package_done_count(uuid) from public, anon, authenticated;


-- =====================================================================
-- PARTE 2 — Views de saldo (cópia da 37 + baixas), opções preservadas
-- =====================================================================
create temp table _v74_view_opts on commit drop as
  select c.relname::text as relname, c.reloptions
    from pg_class c
   where c.relnamespace = 'public'::regnamespace
     and c.relname in ('customer_package_item_balance', 'customer_package_balance');

-- por serviço do pacote
create or replace view customer_package_item_balance as
select
  pi.id, pi.customer_package_id, cp.business_id, cp.customer_id, cp.name as package_name,
  pi.service_id, pi.service_name, pi.sessions_total, pi.value_total, pi.position,
  cp.expires_at, cp.sold_at,
  (coalesce(u.used, 0) + coalesce(mu.n, 0))::int              as used,
  greatest(pi.sessions_total - coalesce(u.used, 0) - coalesce(mu.n, 0), 0)::int as remaining,
  case
    when cp.status = 'cancelled' then 'cancelled'
    when cp.expires_at is not null and cp.expires_at < (now() at time zone 'America/Sao_Paulo')::date then 'expired'
    when coalesce(t.used, 0) + coalesce(tu.n, 0) >= cp.sessions_total then 'finished'
    else 'active'
  end                                                          as package_status
from customer_package_items pi
join customer_packages cp on cp.id = pi.customer_package_id
left join lateral (
  select count(*) as used
    from booking_items i join bookings b on b.id = i.booking_id
   where i.customer_package_item_id = pi.id and b.status in ('pending', 'confirmed', 'completed')
) u on true
left join lateral (
  select count(*) as used
    from booking_items i
    join customer_package_items x on x.id = i.customer_package_item_id
    join bookings b on b.id = i.booking_id
   where x.customer_package_id = cp.id and b.status in ('pending', 'confirmed', 'completed')
) t on true
left join lateral (  -- 74: baixas manuais ativas deste serviço
  select count(*) as n from customer_package_usages m
   where m.customer_package_item_id = pi.id and m.reverted_at is null
) mu on true
left join lateral (  -- 74: baixas manuais ativas do pacote
  select count(*) as n from customer_package_usages m
   where m.customer_package_id = cp.id and m.reverted_at is null
) tu on true
where can_see_customer(cp.customer_id, cp.business_id);

-- por pacote
create or replace view customer_package_balance as
select
  cp.id, cp.business_id, cp.customer_id, cp.template_id, cp.service_id, cp.service_name,
  cp.name, cp.sessions_total, cp.price, cp.sold_at, cp.expires_at, cp.status,
  (coalesce(u.used, 0) + coalesce(mu.n, 0))::int              as used,
  greatest(cp.sessions_total - coalesce(u.used, 0) - coalesce(mu.n, 0), 0)::int as remaining,
  case
    when cp.status = 'cancelled' then 'cancelled'
    when cp.expires_at is not null and cp.expires_at < (now() at time zone 'America/Sao_Paulo')::date then 'expired'
    when coalesce(u.used, 0) + coalesce(mu.n, 0) >= cp.sessions_total then 'finished'
    else 'active'
  end                                                          as effective_status
from customer_packages cp
left join lateral (
  select count(*) as used
    from booking_items i
    join customer_package_items x on x.id = i.customer_package_item_id
    join bookings b on b.id = i.booking_id
   where x.customer_package_id = cp.id and b.status in ('pending', 'confirmed', 'completed')
) u on true
left join lateral (  -- 74: baixas manuais ativas
  select count(*) as n from customer_package_usages m
   where m.customer_package_id = cp.id and m.reverted_at is null
) mu on true
where can_see_customer(cp.customer_id, cp.business_id);

-- devolve as opções que as views tinham (create or replace sem "with" as limpa)
do $$
declare
  r record;
begin
  for r in select * from _v74_view_opts where reloptions is not null loop
    execute format('alter view %I set (%s)', r.relname, array_to_string(r.reloptions, ', '));
  end loop;
end $$;


-- =====================================================================
-- PARTE 3 — Gatilho dos itens do agendamento (cópia da 37): saldo com baixas
-- =====================================================================
create or replace function validate_booking_item_package()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  pi customer_package_items;
  cp customer_packages;
  bk bookings;
begin
  if new.customer_package_item_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.customer_package_item_id is not distinct from old.customer_package_item_id then
    return new;
  end if;

  select * into pi from customer_package_items where id = new.customer_package_item_id;
  if not found then raise exception 'PACOTE_INVALIDO'; end if;
  select * into cp from customer_packages where id = pi.customer_package_id for update;
  select * into bk from bookings where id = new.booking_id;

  if cp.business_id <> new.business_id
     or cp.customer_id is distinct from bk.customer_id
     or pi.service_id is distinct from new.service_id
     or new.combo_group is not null
     or cp.status <> 'active' then
    raise exception 'PACOTE_INVALIDO';
  end if;

  if bk.status <> 'cancelled' then
    if cp.expires_at is not null and bk.booking_date > cp.expires_at then
      raise exception 'PACOTE_VENCIDO';
    end if;
    if (select count(*) from booking_items i
          join bookings b on b.id = i.booking_id
         where i.customer_package_item_id = pi.id
           and b.status in ('pending', 'confirmed', 'completed')
           and i.id <> new.id) + package_usage_count(pi.id) >= pi.sessions_total then   -- 74
      raise exception 'PACOTE_SEM_SALDO';
    end if;
  end if;

  new.paid_by_package := true;
  return new;
end;
$$;


-- =====================================================================
-- PARTE 4 — Renovação (cópia da 72) e edição (cópia da 73) contam as baixas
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
  v_last   date;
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

  -- datas fixas: cada série do ciclo anterior continua
  for s in select * from booking_series bs where bs.customer_package_id = cp.id order by bs.created_at, bs.id loop
    select array_agg(b.id order by b.booking_date, b.start_time), max(b.booking_date), count(*)
      into v_olds, v_last, v_cnt
      from bookings b
     where b.series_id = s.id and b.customer_package_id = cp.id and (p_force or b.status <> 'cancelled');
    continue when coalesce(v_cnt, 0) = 0;
    if p_force then v_last := greatest(v_last, v_today); end if;

    insert into booking_series (business_id, professional_id, service_id, customer_package_id,
                                frequency, start_date, start_time, occurrences, created_by, service_ids)
    values (cp.business_id, s.professional_id, s.service_id, v_new, s.frequency,
            case s.frequency when 'weekly' then v_last + 7 when 'biweekly' then v_last + 14
                             else (v_last + interval '1 month')::date end,
            s.start_time, least(v_cnt, 52), auth.uid(), s.service_ids)
    returning id into v_sid;

    for v_k in 1 .. least(v_cnt, 52) loop
      v_day := case s.frequency when 'weekly' then v_last + 7 * v_k when 'biweekly' then v_last + 14 * v_k
                                else (v_last + make_interval(months => v_k))::date end;

      -- serviços da visita k do ciclo anterior, na ordem do modelo vigente, cortados pelo saldo
      v_ids := '{}';
      for r in
        select ti.service_id
          from package_template_items ti
         where ti.template_id = t.id
           and ti.service_id in (select i.service_id
                                   from booking_items i
                                   join customer_package_items x on x.id = i.customer_package_item_id
                                  where i.booking_id = v_olds[v_k] and x.customer_package_id = cp.id)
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

create or replace function package_renew_undo(p_old uuid)
returns text
language plpgsql volatile security definer set search_path = public
as $$
declare
  n customer_packages;
begin
  select * into n from customer_packages where renewed_from = p_old for update;
  if not found then return null; end if;

  if coalesce(n.amount_paid, 0) > 0
     or exists (select 1 from cash_entries ce where ce.customer_package_id = n.id)
     or exists (select 1 from bookings b where b.customer_package_id = n.id and b.status = 'completed')
     or exists (select 1 from customer_package_usages m where m.customer_package_id = n.id and m.reverted_at is null)  -- 74
     or exists (select 1
                  from booking_items i
                  join customer_package_items x on x.id = i.customer_package_item_id
                  join bookings b on b.id = i.booking_id
                 where x.customer_package_id = n.id
                   and (b.customer_package_id is distinct from n.id or b.status = 'completed'))
     or exists (select 1 from bookings b
                 where b.customer_package_id = n.id and b.status <> 'cancelled'
                   and (b.series_id is null
                        or not exists (select 1 from booking_series bs
                                        where bs.id = b.series_id and bs.customer_package_id = n.id))) then
    return 'mantida';
  end if;

  delete from bookings b where b.customer_package_id = n.id;
  delete from booking_series bs where bs.customer_package_id = n.id;
  delete from customer_packages x where x.id = n.id;
  return 'desfeita';
end;
$$;

create or replace function edit_customer_package(p_package uuid, p_price numeric, p_items jsonb)
returns json
language plpgsql volatile security definer set search_path = public
as $$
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
  v_price := coalesce(round(p_price, 2), cp.price);
  if v_price < 0 or v_price > 99999999 then raise exception 'PRECO_INVALIDO'; end if;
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
                 when v_i = v_n  then v_price - v_acc
                 when v_wsum > 0 then round(v_price * r.per * r.sessions_total / v_wsum, 2)
                 else round(v_price * r.sessions_total / v_total, 2)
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


-- =====================================================================
-- PARTE 5 — Dar baixa
-- Devolve {id, renewed}. Erros: NAO_ENCONTRADO | SEM_PERMISSAO |
-- PLANO_PROFISSIONAL | PACOTE_CANCELADO | DATA_INVALIDA | PACOTE_VENCIDO |
-- SEM_SALDO | DADOS_INVALIDOS
-- =====================================================================
create or replace function package_usage_add(p_item uuid, p_used_on date, p_note text default null)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  x       customer_package_items;
  cp      customer_packages;
  v_role  text;
  v_today date;
  v_sold  date;
  v_note  text := nullif(btrim(coalesce(p_note, '')), '');
  v_id    uuid;
  v_renew uuid;
begin
  select * into x from customer_package_items where id = p_item;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  select * into cp from customer_packages where id = x.customer_package_id for update;
  perform 1 from customer_package_items where id = x.id for update;
  v_role := member_role_of(cp.business_id);
  if coalesce(v_role in ('owner', 'reception'), false) = false then raise exception 'SEM_PERMISSAO'; end if;
  if not plan_allows(cp.business_id, 'profissional') then raise exception 'PLANO_PROFISSIONAL'; end if;
  if cp.status = 'cancelled' then raise exception 'PACOTE_CANCELADO'; end if;
  if v_note is not null and char_length(v_note) > 200 then raise exception 'DADOS_INVALIDOS'; end if;

  select (now() at time zone coalesce(timezone, 'America/Sao_Paulo'))::date,
         (cp.sold_at at time zone coalesce(timezone, 'America/Sao_Paulo'))::date
    into v_today, v_sold
    from businesses where id = cp.business_id;
  if p_used_on is null or p_used_on > v_today or p_used_on < v_sold then raise exception 'DATA_INVALIDA'; end if;
  if cp.expires_at is not null and p_used_on > cp.expires_at then raise exception 'PACOTE_VENCIDO'; end if;
  if package_item_used(x.id, null) >= x.sessions_total then raise exception 'SEM_SALDO'; end if;

  insert into customer_package_usages (customer_package_item_id, customer_package_id, business_id, used_on, note, actor_id)
  values (x.id, cp.id, cp.business_id, p_used_on, v_note, auth.uid())
  returning id into v_id;

  insert into customer_package_events (customer_package_id, business_id, actor_id, actor_role, actor_name, action, details)
  values (cp.id, cp.business_id, auth.uid(), v_role, package_actor_name(cp.business_id), 'edited',
          jsonb_build_object('usage', jsonb_strip_nulls(jsonb_build_object(
            'action', 'baixa', 'usage_id', v_id, 'item_id', x.id, 'service', x.service_name,
            'used_on', p_used_on, 'note', v_note))));

  -- fechou o ciclo: renova na hora (mesma proteção do gatilho da 72)
  if cp.auto_renew and package_done_count(cp.id) >= cp.sessions_total then
    begin
      v_renew := package_renew(cp.id);
    exception
      when others then
        v_renew := null;
        update customer_packages
           set renewal_failed = 'ERRO',
               renewal_note = coalesce(renewal_note, '{}'::jsonb)
                              || jsonb_build_object('error', left(sqlerrm, 300), 'error_at', now(), 'error_in', 'baixa')
         where id = cp.id;
    end;
  end if;

  return json_build_object('id', v_id, 'renewed', v_renew);
end;
$$;

revoke all on function package_usage_add(uuid, date, text) from public, anon;
grant execute on function package_usage_add(uuid, date, text) to authenticated;


-- =====================================================================
-- PARTE 6 — Devolver uma baixa manual
-- Devolve {renewal: 'desfeita' | 'mantida' | null}.
-- Erros: NAO_ENCONTRADO | SEM_PERMISSAO | PLANO_PROFISSIONAL | PACOTE_CANCELADO | BAIXA_INVALIDA
-- =====================================================================
create or replace function package_usage_revert(p_usage uuid)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  u        customer_package_usages;
  cp       customer_packages;
  v_role   text;
  v_renew  text := null;
begin
  select * into u from customer_package_usages where id = p_usage;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  select * into cp from customer_packages where id = u.customer_package_id for update;
  select * into u from customer_package_usages where id = p_usage for update;
  v_role := member_role_of(cp.business_id);
  if coalesce(v_role in ('owner', 'reception'), false) = false then raise exception 'SEM_PERMISSAO'; end if;
  if not plan_allows(cp.business_id, 'profissional') then raise exception 'PLANO_PROFISSIONAL'; end if;
  if cp.status = 'cancelled' then raise exception 'PACOTE_CANCELADO'; end if;
  if u.reverted_at is not null then raise exception 'BAIXA_INVALIDA'; end if;

  update customer_package_usages
     set reverted_at = now(), reverted_by = auth.uid()
   where id = u.id;

  insert into customer_package_events (customer_package_id, business_id, actor_id, actor_role, actor_name, action, details)
  values (cp.id, cp.business_id, auth.uid(), v_role, package_actor_name(cp.business_id), 'edited',
          jsonb_build_object('usage', jsonb_strip_nulls(jsonb_build_object(
            'action', 'devolucao', 'usage_id', u.id, 'item_id', u.customer_package_item_id,
            'used_on', u.used_on, 'note', u.note))));

  -- o ciclo deixou de estar completo e já tinha renovado: desfaz o novo se estiver vazio
  if exists (select 1 from customer_packages n where n.renewed_from = cp.id)
     and package_done_count(cp.id) < cp.sessions_total then
    begin
      v_renew := package_renew_undo(cp.id);
    exception
      when others then
        v_renew := 'mantida';
        update customer_packages
           set renewal_note = coalesce(renewal_note, '{}'::jsonb)
                              || jsonb_build_object('error', left(sqlerrm, 300), 'error_at', now(), 'error_in', 'devolver')
         where id = cp.id;
    end;
  end if;

  return json_build_object('renewal', v_renew);
end;
$$;

revoke all on function package_usage_revert(uuid) from public, anon;
grant execute on function package_usage_revert(uuid) to authenticated;

commit;


-- =====================================================================
-- REVERSÃO (só com autorização)
-- 1) rodar de novo, nesta ordem: as views e validate_booking_item_package e
--    package_item_used da 37; package_renew_core e package_renew_undo da 72;
--    edit_customer_package da 73 (guardando e devolvendo as opções das views
--    como na PARTE 2 acima);
-- 2) depois:
-- begin;
-- drop function if exists package_usage_revert(uuid);
-- drop function if exists package_usage_add(uuid, date, text);
-- drop function if exists package_done_count(uuid);
-- drop function if exists package_usage_count(uuid);
-- drop table if exists customer_package_usages;
-- commit;
