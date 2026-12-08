-- =====================================================================
-- 83 — “Em atendimento” (início do atendimento na Agenda)
--
-- Pedido (08/12/2026): botão “Iniciar” ao lado de “Concluir” e card com cor
-- própria enquanto o cliente está sendo atendido.
--
-- Decisão: NÃO é um status novo no enum booking_status. Dezenas de regras
-- dependem de status in ('pending','confirmed') (no_overlap, horários da
-- vitrine e do manual, remarcar, pacotes, fila do WhatsApp, renovação).
-- O agendamento continua 'confirmed' e ganha a marca de início:
--   * bookings.service_started_at (null = não iniciado) e service_started_by;
--   * start_booking_service(id): só 'confirmed', só quem pode mexer no
--     agendamento (can_manage_booking: matriz, recepção, profissional na
--     própria agenda; demonstração não), só hoje ou antes (fuso do espaço);
--   * undo_booking_service_start(id): desfaz um início por engano;
--   * gatilho guard_booking_service_start: a marca só muda pelas duas
--     funções (sinal genix.service_start). Voltar a pendente, cancelar,
--     reabrir (sair de completed) ou remarcar (data, horário, profissional)
--     LIMPA a marca. Concluir mantém (tempo real de atendimento no futuro).
--   * histórico em booking_events: 'started' e 'start_undone'.
-- Todos os planos. O Grátis vencido continua só consulta (o gatilho
-- guard_free_read_only da 59b barra o update com PLANO_CONSULTA).
-- Nenhuma regra de horário, vitrine, WhatsApp ou caixa muda.
--
-- Aditiva; reversão comentada no final.
-- =====================================================================

begin;

-- =====================================================================
-- PARTE 1 — Colunas
-- =====================================================================
alter table bookings add column if not exists service_started_at timestamptz;
alter table bookings add column if not exists service_started_by uuid;

comment on column bookings.service_started_at is
  '83: início do atendimento (“Em atendimento”); só muda por start_booking_service / undo_booking_service_start';


-- =====================================================================
-- PARTE 2 — Guarda: a marca só muda pelas funções; remarcar/voltar limpa
-- =====================================================================
create or replace function guard_booking_service_start()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    -- agendamento novo nunca nasce iniciado
    new.service_started_at := null;
    new.service_started_by := null;
    return new;
  end if;

  -- saiu do confirmado para qualquer coisa que não seja concluir, ou foi remarcado: limpa
  if (new.status is distinct from old.status and new.status <> 'completed')
     or new.booking_date is distinct from old.booking_date
     or new.start_time is distinct from old.start_time
     or new.professional_id is distinct from old.professional_id then
    new.service_started_at := null;
    new.service_started_by := null;
    return new;
  end if;

  if coalesce(current_setting('genix.service_start', true), '') = '1' then
    return new;
  end if;

  if new.service_started_at is distinct from old.service_started_at
     or new.service_started_by is distinct from old.service_started_by then
    raise exception 'SEM_PERMISSAO';
  end if;
  return new;
end;
$$;
revoke all on function guard_booking_service_start() from public, anon, authenticated;

drop trigger if exists trg_guard_booking_service_start on bookings;
create trigger trg_guard_booking_service_start
before insert or update on bookings
for each row execute function guard_booking_service_start();


-- =====================================================================
-- PARTE 3 — Iniciar
-- =====================================================================
create or replace function start_booking_service(p_booking uuid)
returns timestamptz
language plpgsql volatile security definer set search_path = public
as $$
declare
  bk    bookings;
  v_tz  text;
  v_now timestamptz := now();
begin
  select * into bk from bookings where id = p_booking for update;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if not can_manage_booking(bk.business_id, bk.professional_id) then raise exception 'SEM_PERMISSAO'; end if;
  if bk.status <> 'confirmed' then raise exception 'STATUS_INVALIDO'; end if;
  if bk.service_started_at is not null then raise exception 'JA_INICIADO'; end if;

  select coalesce(b.timezone, 'America/Sao_Paulo') into v_tz from businesses b where b.id = bk.business_id;
  if bk.booking_date > (v_now at time zone v_tz)::date then raise exception 'DATA_FUTURA'; end if;

  perform set_config('genix.service_start', '1', true);
  update bookings
     set service_started_at = v_now, service_started_by = auth.uid()
   where id = bk.id;
  perform set_config('genix.service_start', '', true);

  insert into booking_events (booking_id, business_id, action, actor_id, actor_role, details)
  values (bk.id, bk.business_id, 'started', auth.uid(), member_role_of(bk.business_id),
          jsonb_build_object('at', to_char(v_now at time zone v_tz, 'HH24:MI')));

  return v_now;
end;
$$;
revoke all on function start_booking_service(uuid) from public, anon;
grant execute on function start_booking_service(uuid) to authenticated;


-- =====================================================================
-- PARTE 4 — Desfazer o início
-- =====================================================================
create or replace function undo_booking_service_start(p_booking uuid)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  bk bookings;
begin
  select * into bk from bookings where id = p_booking for update;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if not can_manage_booking(bk.business_id, bk.professional_id) then raise exception 'SEM_PERMISSAO'; end if;
  if bk.status <> 'confirmed' or bk.service_started_at is null then raise exception 'NAO_INICIADO'; end if;

  perform set_config('genix.service_start', '1', true);
  update bookings
     set service_started_at = null, service_started_by = null
   where id = bk.id;
  perform set_config('genix.service_start', '', true);

  insert into booking_events (booking_id, business_id, action, actor_id, actor_role, details)
  values (bk.id, bk.business_id, 'start_undone', auth.uid(), member_role_of(bk.business_id), '{}'::jsonb);
end;
$$;
revoke all on function undo_booking_service_start(uuid) from public, anon;
grant execute on function undo_booking_service_start(uuid) to authenticated;

commit;


-- =====================================================================
-- Conferência (depois do commit)
-- =====================================================================
-- select column_name from information_schema.columns
--  where table_name = 'bookings' and column_name like 'service_started%';
-- select tgname from pg_trigger where tgname = 'trg_guard_booking_service_start';


-- =====================================================================
-- REVERSÃO (o histórico 'started'/'start_undone' fica em booking_events)
-- =====================================================================
-- begin;
-- drop trigger if exists trg_guard_booking_service_start on bookings;
-- drop function if exists guard_booking_service_start();
-- drop function if exists start_booking_service(uuid);
-- drop function if exists undo_booking_service_start(uuid);
-- alter table bookings drop column if exists service_started_at;
-- alter table bookings drop column if exists service_started_by;
-- commit;
