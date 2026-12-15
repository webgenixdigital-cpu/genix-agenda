-- =====================================================================
-- 99 — Vários pets do mesmo tutor: lembrete único e visita na Agenda (fase 6d.2)
--
-- PARTE 1 — guard_booking_visit (91): remarcar SÓ UM pet para outra data
--   (ou trocar o cliente) tira aquele pet da visita em vez de dar erro
--   VISITA_INVALIDA. Inclusão continua recusando visita de outro cliente/data.
--   reschedule_visit liga o sinal genix.visit_move para mover todos juntos.
-- PARTE 2 — Lembrete automático único (nicho pet). Grupo = agendamentos
--   CONFIRMADOS do mesmo cliente no mesmo dia (não só a visita, decisão de
--   15/12). Só o que começa primeiro (o “principal”) recebe confirmação,
--   antes do horário e véspera; o texto lista todos os pets do grupo.
--   whatsapp_queue_refresh e claim_auto_message ganham um invólucro (as
--   versões da 52a/45 viram *_base, sem mudar uma linha):
--     antes:  linha MESMO_TUTOR cujo agendamento virou o principal volta à fila;
--     depois: linha na fila de quem não é o principal → skipped MESMO_TUTOR;
--             confirmação do principal espera 5 min depois da ÚLTIMA mudança
--             do grupo (o 2º pet é gravado logo depois do 1º);
--     claim:  confere de novo o principal e troca service_name/professional_name
--             pela lista do grupo (“Banho (Rex) e Tosa (Mel)”). O tick não muda.
--   Fora do nicho pet nada muda. Aniversário não muda (já é por cliente).
-- PARTE 3 — Remarcar a visita inteira: visit_reschedule_slots (horários em que
--   todos cabem em sequência, ignorando a própria visita) e reschedule_visit.
--
-- Aditiva; reversão no final. Rodar inteira, ANTES do merge.
-- =====================================================================

begin;

-- =====================================================================
-- PARTE 1 — Visita: remarcar um pet só para outro dia tira ele da visita
-- =====================================================================
create or replace function guard_booking_visit()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.visit_id is null then return new; end if;
  -- reschedule_visit move todos juntos (um por vez): não confere no meio
  if coalesce(current_setting('genix.visit_move', true), '') = '1' then return new; end if;
  if exists (
    select 1 from bookings o
     where o.visit_id = new.visit_id and o.id <> new.id
       and (o.business_id <> new.business_id
            or o.customer_id is distinct from new.customer_id
            or o.booking_date <> new.booking_date)
  ) then
    -- 99: remarcar/trocar só este pet = ele sai da visita
    if tg_op = 'UPDATE' and old.visit_id is not distinct from new.visit_id then
      new.visit_id := null;
      return new;
    end if;
    raise exception 'VISITA_INVALIDA';
  end if;
  return new;
end;
$$;
revoke all on function guard_booking_visit() from public, anon, authenticated;

-- =====================================================================
-- PARTE 2 — Lembrete automático único do tutor (nicho pet)
-- =====================================================================

-- Principal do grupo: o confirmado do mesmo cliente e dia que começa primeiro.
-- Fora do nicho pet, sem cliente ou sem nenhum confirmado: o próprio agendamento.
create or replace function whatsapp_group_lead(p_booking uuid)
returns uuid
language sql stable security definer set search_path = public
as $$
  select coalesce((
    select o.id
      from bookings bk
      join businesses bz on bz.id = bk.business_id and bz.subcategory = 'pet'
      join bookings o on o.business_id = bk.business_id
                     and o.customer_id = bk.customer_id
                     and o.booking_date = bk.booking_date
                     and o.status = 'confirmed'
     where bk.id = p_booking
       and bk.customer_id is not null
     order by o.start_time, o.created_at, o.id
     limit 1
  ), p_booking);
$$;
revoke all on function whatsapp_group_lead(uuid) from public, anon, authenticated;

-- Lista do grupo (confirmados, na ordem do horário). 1 item = agendamento sozinho.
create or replace function whatsapp_group_items(p_booking uuid)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'booking_id', o.id,
           'pet', pt.name,
           'service', o.service_name,
           'professional', o.professional_name,
           'start_time', to_char(o.start_time, 'HH24:MI'),
           'price', o.price
         ) order by o.start_time, o.created_at, o.id), '[]'::jsonb)
    from bookings bk
    join businesses bz on bz.id = bk.business_id and bz.subcategory = 'pet'
    join bookings o on o.business_id = bk.business_id
                   and o.customer_id = bk.customer_id
                   and o.booking_date = bk.booking_date
                   and o.status = 'confirmed'
    left join pets pt on pt.id = o.pet_id
   where bk.id = p_booking
     and bk.customer_id is not null;
$$;
revoke all on function whatsapp_group_items(uuid) from public, anon, authenticated;

-- “A, B e C”
create or replace function pt_join(p_parts text[])
returns text
language sql immutable set search_path = public
as $$
  select case
    when coalesce(array_length(p_parts, 1), 0) = 0 then ''
    when array_length(p_parts, 1) = 1 then p_parts[1]
    else array_to_string(p_parts[1:array_length(p_parts, 1) - 1], ', ') || ' e ' || p_parts[array_length(p_parts, 1)]
  end;
$$;

-- Versões anteriores viram *_base (corpo da 52a e da 45, sem mudança)
alter function whatsapp_queue_refresh() rename to whatsapp_queue_refresh_base;
alter function claim_auto_message(uuid) rename to claim_auto_message_base;
revoke all on function whatsapp_queue_refresh_base() from public, anon, authenticated;
revoke all on function claim_auto_message_base(uuid) from public, anon, authenticated;

create or replace function whatsapp_queue_refresh()
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  r      json;
  v_back int;
  v_skip int;
begin
  -- antes: o principal mudou (ex.: o 1º pet foi cancelado) → a linha guardada
  -- do novo principal volta para a fila; a base reconfere todo o resto
  with x as (
    update whatsapp_reminder_sends s
       set status = 'queued', reason = null, finished_at = null
      from bookings bk
     where s.status = 'skipped' and s.reason = 'MESMO_TUTOR'
       and s.expires_at > now()
       and bk.id = s.booking_id and bk.status = 'confirmed'
       and bk.booking_date = s.booking_date and bk.start_time = s.start_time
       and whatsapp_group_lead(bk.id) = bk.id
    returning 1
  )
  select count(*) into v_back from x;

  r := whatsapp_queue_refresh_base();

  -- depois: só o principal do grupo fica na fila
  with x as (
    update whatsapp_reminder_sends s
       set status = 'skipped', reason = 'MESMO_TUTOR', finished_at = now()
     where s.status = 'queued'
       and s.kind in ('confirmation', 'before', 'eve')
       and s.booking_id is not null
       and whatsapp_group_lead(s.booking_id) <> s.booking_id
    returning 1
  )
  select count(*) into v_skip from x;

  -- confirmação do principal: 5 min depois da última mudança do grupo
  update whatsapp_reminder_sends s
     set due_at = whatsapp_window_start(g.anchor + interval '5 minutes', bz.timezone)
    from bookings bk
    join businesses bz on bz.id = bk.business_id and bz.subcategory = 'pet'
    cross join lateral (
      select max(e.created_at) as anchor
        from bookings o
        join booking_events e on e.booking_id = o.id
       where o.business_id = bk.business_id and o.customer_id = bk.customer_id
         and o.booking_date = bk.booking_date and o.status = 'confirmed'
         and (e.action in ('confirmed', 'rescheduled')
              or (e.action = 'created' and e.details->>'status' = 'confirmed'))
    ) g
   where s.status = 'queued' and s.kind = 'confirmation'
     and bk.id = s.booking_id and bk.customer_id is not null
     and g.anchor is not null
     and s.due_at < g.anchor + interval '5 minutes'
     and whatsapp_window_start(g.anchor + interval '5 minutes', bz.timezone) < s.expires_at;

  return json_build_object(
    'enfileiradas', coalesce((r->>'enfileiradas')::int, 0) + v_back,
    'expiradas',    coalesce((r->>'expiradas')::int, 0),
    'descartadas',  coalesce((r->>'descartadas')::int, 0) + v_skip
  );
end;
$$;
revoke all on function whatsapp_queue_refresh() from public, anon, authenticated;
grant execute on function whatsapp_queue_refresh() to service_role;

create or replace function claim_auto_message(p_business uuid)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  r       json;
  v_bk    uuid;
  v_items jsonb;
  i       int;
begin
  for i in 1..5 loop
    r := claim_auto_message_base(p_business);
    if r is null or r->>'kind' = 'birthday' then return r; end if;

    select s.booking_id into v_bk from whatsapp_reminder_sends s where s.id = (r->>'send_id')::uuid;
    if v_bk is null then return r; end if;

    -- o grupo mudou entre o refresh e a reserva: não é mais o principal
    if whatsapp_group_lead(v_bk) <> v_bk then
      update whatsapp_reminder_sends
         set status = 'skipped', reason = 'MESMO_TUTOR', finished_at = now(), claimed_at = null
       where id = (r->>'send_id')::uuid;
      continue;
    end if;

    v_items := whatsapp_group_items(v_bk);
    if jsonb_array_length(v_items) > 1 then
      return (r::jsonb || jsonb_build_object(
        'service_name', pt_join(array(
          select x->>'service' || case when x->>'pet' is not null then ' (' || (x->>'pet') || ')' else '' end
            from jsonb_array_elements(v_items) x)),
        'professional_name', pt_join(array(
          select distinct on (x->>'professional') x->>'professional'
            from jsonb_array_elements(v_items) x)),
        'items', v_items
      ))::json;
    end if;
    return r;
  end loop;
  return null;
end;
$$;
revoke all on function claim_auto_message(uuid) from public, anon, authenticated;
grant execute on function claim_auto_message(uuid) to service_role;

-- Véspera enviada pelo principal: os outros pets do grupo saem da fila manual
-- junto (reminder_sent_at), como se o lembrete tivesse ido para cada um.
alter function finish_auto_reminder(uuid, boolean, text, boolean, text) rename to finish_auto_reminder_base;
revoke all on function finish_auto_reminder_base(uuid, boolean, text, boolean, text) from public, anon, authenticated;

create or replace function finish_auto_reminder(
  p_send uuid, p_ok boolean, p_reason text default null, p_retryable boolean default false, p_message_id text default null
)
returns text
language plpgsql volatile security definer set search_path = public
as $$
declare
  r  text;
  s  whatsapp_reminder_sends;
  bk bookings;
begin
  r := finish_auto_reminder_base(p_send, p_ok, p_reason, p_retryable, p_message_id);

  select * into s from whatsapp_reminder_sends where id = p_send;
  if p_ok and s.kind = 'eve' and s.status = 'sent' and s.booking_id is not null then
    select * into bk from bookings where id = s.booking_id and reminder_sent_at is not null;
    if found and bk.customer_id is not null
       and exists (select 1 from businesses bz where bz.id = bk.business_id and bz.subcategory = 'pet') then
      perform set_config('genix.actor_role', 'automatico', true);
      update bookings o
         set reminder_sent_at = bk.reminder_sent_at
       where o.business_id = bk.business_id and o.customer_id = bk.customer_id
         and o.booking_date = bk.booking_date and o.id <> bk.id
         and o.status = 'confirmed' and o.reminder_sent_at is null;
      perform set_config('genix.actor_role', '', true);
    end if;
  end if;
  return r;
end;
$$;
revoke all on function finish_auto_reminder(uuid, boolean, text, boolean, text) from public, anon, authenticated;
grant execute on function finish_auto_reminder(uuid, boolean, text, boolean, text) to service_role;

-- =====================================================================
-- PARTE 3 — Remarcar a visita inteira
-- =====================================================================

-- Horários em que todos os pets da visita cabem em sequência (mesmo
-- profissional), com o tempo gravado de cada um; a própria visita não conta
-- como ocupada. Mesmas peças do manual_visit_slots (91).
create or replace function visit_reschedule_slots(p_booking uuid, p_date date)
returns table (slot_time text, professional_ids uuid[], total_min int)
language plpgsql stable security definer set search_path = public
as $$
declare
  bk     bookings;
  b      businesses;
  h      business_hours;
  v_now  timestamp;
  v_mine uuid;
  v_all  boolean;
  v_dur  int;
  v_ids  uuid[];
  v_svcs uuid[];
  t      time;
  v_endm int;
  v_end  time;
  ids    uuid[];
begin
  select * into bk from bookings where id = p_booking;
  if not found or bk.visit_id is null then raise exception 'NAO_ENCONTRADO'; end if;
  if member_role_of(bk.business_id) is null then raise exception 'SEM_PERMISSAO'; end if;
  if p_date is null then raise exception 'DADOS_INVALIDOS'; end if;

  select array_agg(o.id), sum(o.duration_min)::int into v_ids, v_dur
    from bookings o
   where o.visit_id = bk.visit_id and o.status in ('pending', 'confirmed');
  if v_dur is null then return; end if;

  select array_agg(distinct x.sid) into v_svcs
    from (select i.service_id as sid from booking_items i where i.booking_id = any(v_ids) and i.service_id is not null
          union
          select o.service_id from bookings o where o.id = any(v_ids) and o.service_id is not null) x;

  select * into b from businesses where id = bk.business_id;
  v_all  := sees_whole_agenda(bk.business_id);
  v_mine := my_professional_id(bk.business_id);
  v_now  := now() at time zone b.timezone;

  select * into h from business_hours where business_id = bk.business_id and weekday = extract(dow from p_date)::int;
  if not found or h.closed then return; end if;
  t := h.open_time;

  loop
    v_endm := extract(hour from t)::int * 60 + extract(minute from t)::int + v_dur;
    exit when v_endm > 24 * 60;
    exit when v_endm > extract(hour from h.close_time)::int * 60 + extract(minute from h.close_time)::int;
    v_end := make_time(v_endm / 60 % 24, v_endm % 60, 0);

    if (p_date + t) > v_now then
      select array_agg(p.id order by p.sort_order, p.name) into ids
        from professionals p
       where p.business_id = bk.business_id
         and p.active
         and (v_all or p.id = v_mine)
         and not exists (select 1 from unnest(coalesce(v_svcs, '{}')) sv where not professional_does_service(p.id, sv))
         and not slot_conflicts_block(bk.business_id, p.id, p_date, t, v_end)
         and not exists (
           select 1 from bookings o
            where o.professional_id = p.id
              and o.status in ('pending', 'confirmed')
              and not (o.id = any(v_ids))
              and o.period && tsrange(p_date + t, p_date + t + make_interval(mins => v_dur), '[)')
         );

      if ids is not null then
        slot_time        := to_char(t, 'HH24:MI');
        professional_ids := ids;
        total_min        := v_dur;
        return next;
      end if;
    end if;

    exit when t + make_interval(mins => b.slot_step_min) <= t;
    t := t + make_interval(mins => b.slot_step_min);
    exit when t >= h.close_time;
  end loop;
end;
$$;
revoke all on function visit_reschedule_slots(uuid, date) from public, anon;
grant execute on function visit_reschedule_slots(uuid, date) to authenticated;

-- Move todos os pets (pendentes/confirmados) da visita: o 1º no horário
-- escolhido e cada um no fim do anterior, com o mesmo profissional.
-- Tudo ou nada. Erros: DADOS_INVALIDOS | NAO_ENCONTRADO | SEM_PERMISSAO |
-- PLANO_CONSULTA (gatilho) | PROFISSIONAL_INDISPONIVEL | PASSADO | FECHADO |
-- FORA_EXPEDIENTE | BLOQUEIO | OCUPADO
create or replace function reschedule_visit(p_booking uuid, p_professional uuid, p_date date, p_time text)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  bk      bookings;
  o       bookings;
  p       professionals;
  v_ids   uuid[] := '{}';
  v_start time[] := '{}';
  v_endt  time[] := '{}';
  v_t     time;
  v_endm  int;
  v_issue text;
  v_fwd   boolean;
  k       int;
  n       int;
begin
  if p_time is null or p_time !~ '^\d{2}:\d{2}$' or p_date is null then raise exception 'DADOS_INVALIDOS'; end if;

  select * into bk from bookings where id = p_booking;
  if not found or bk.visit_id is null then raise exception 'NAO_ENCONTRADO'; end if;

  select * into p from professionals where id = p_professional and business_id = bk.business_id;
  if not found then raise exception 'PROFISSIONAL_INDISPONIVEL'; end if;
  if not can_manage_booking(bk.business_id, p_professional) then raise exception 'SEM_PERMISSAO'; end if;

  v_t := p_time::time;
  for o in
    select * from bookings
     where visit_id = bk.visit_id and status in ('pending', 'confirmed')
     order by booking_date, start_time, id
     for update
  loop
    if not can_manage_booking(o.business_id, o.professional_id) then raise exception 'SEM_PERMISSAO'; end if;
    -- o profissional faz o principal (combo inteiro) e os adicionais
    if exists (
      select 1 from booking_items i
       where i.booking_id = o.id and i.service_id is not null
         and not professional_does_service(p.id, i.service_id)
    ) then
      raise exception 'PROFISSIONAL_INDISPONIVEL';
    end if;

    v_issue := booking_slot_issue_except(o.business_id, p.id, o.service_id, p_date, v_t, o.id, o.duration_min, false);
    -- “ocupado” pode ser outro pet da própria visita (que também vai sair do lugar)
    if v_issue = 'OCUPADO' and not exists (
      select 1 from bookings x
       where x.professional_id = p.id
         and x.status in ('pending', 'confirmed')
         and x.visit_id is distinct from bk.visit_id
         and x.period && tsrange(p_date + v_t, p_date + v_t + make_interval(mins => o.duration_min), '[)')
    ) then
      v_issue := null;
    end if;
    if v_issue is not null then raise exception '%', v_issue; end if;

    v_endm := extract(hour from v_t)::int * 60 + extract(minute from v_t)::int + o.duration_min;
    v_ids   := v_ids || o.id;
    v_start := v_start || v_t;
    v_endt  := v_endt || make_time(v_endm / 60 % 24, v_endm % 60, 0);
    v_t     := make_time(v_endm / 60 % 24, v_endm % 60, 0);
  end loop;

  n := coalesce(array_length(v_ids, 1), 0);
  if n = 0 then raise exception 'NAO_ENCONTRADO'; end if;

  perform set_config('genix.visit_move', '1', true);
  -- a trava de conflito confere linha a linha: mover para depois começa pelo
  -- último pet; para antes, pelo primeiro. Se bater num lugar antigo da própria
  -- visita, tenta a outra ordem.
  v_fwd := not ((p_date, v_start[1]) >= (bk.booking_date, (select min(start_time) from bookings where id = any(v_ids))));
  begin
    for k in 1..n loop
      perform reschedule_visit_move(v_ids[case when v_fwd then k else n + 1 - k end], p,
                                    p_date, v_start[case when v_fwd then k else n + 1 - k end],
                                    v_endt[case when v_fwd then k else n + 1 - k end]);
    end loop;
  exception when exclusion_violation then
    begin
      for k in 1..n loop
        perform reschedule_visit_move(v_ids[case when v_fwd then n + 1 - k else k end], p,
                                      p_date, v_start[case when v_fwd then n + 1 - k else k end],
                                      v_endt[case when v_fwd then n + 1 - k else k end]);
      end loop;
    exception when exclusion_violation then
      perform set_config('genix.visit_move', '', true);
      raise exception 'OCUPADO';
    end;
  end;
  perform set_config('genix.visit_move', '', true);

  return json_build_object('ok', true, 'date', p_date, 'time', to_char(v_start[1], 'HH24:MI'),
                           'end', to_char(v_endt[n], 'HH24:MI'), 'professional', p.name, 'count', n);
end;
$$;

-- um pet da visita (interna; mesma gravação do reschedule_booking, 67)
create or replace function reschedule_visit_move(p_id uuid, p professionals, p_date date, p_start time, p_end time)
returns void
language plpgsql volatile security definer set search_path = public
as $$
begin
  update bookings
     set booking_date      = p_date,
         start_time        = p_start,
         end_time          = p_end,
         professional_id   = p.id,
         professional_name = p.name,
         reminder_sent_at  = case when p_date is distinct from booking_date or p_start is distinct from start_time
                                  then null else reminder_sent_at end
   where id = p_id;
end;
$$;
revoke all on function reschedule_visit_move(uuid, professionals, date, time, time) from public, anon, authenticated;

revoke all on function reschedule_visit(uuid, uuid, date, text) from public, anon;
grant execute on function reschedule_visit(uuid, uuid, date, text) to authenticated;

commit;


-- =====================================================================
-- REVERSÃO (não roda junto)
-- =====================================================================
-- begin;
-- drop function if exists reschedule_visit(uuid, uuid, date, text);
-- drop function if exists reschedule_visit_move(uuid, professionals, date, time, time);
-- drop function if exists visit_reschedule_slots(uuid, date);
-- drop function if exists finish_auto_reminder(uuid, boolean, text, boolean, text);
-- alter function finish_auto_reminder_base(uuid, boolean, text, boolean, text) rename to finish_auto_reminder;
-- grant execute on function finish_auto_reminder(uuid, boolean, text, boolean, text) to service_role;
-- drop function if exists claim_auto_message(uuid);
-- alter function claim_auto_message_base(uuid) rename to claim_auto_message;
-- grant execute on function claim_auto_message(uuid) to service_role;
-- drop function if exists whatsapp_queue_refresh();
-- alter function whatsapp_queue_refresh_base() rename to whatsapp_queue_refresh;
-- grant execute on function whatsapp_queue_refresh() to service_role;
-- drop function if exists pt_join(text[]);
-- drop function if exists whatsapp_group_items(uuid);
-- drop function if exists whatsapp_group_lead(uuid);
-- -- linhas MESMO_TUTOR ficam no histórico (status skipped), sem efeito
-- -- guard_booking_visit: recriar o corpo da 91
-- commit;
