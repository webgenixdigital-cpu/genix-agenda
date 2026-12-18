-- =====================================================================
-- GENIX AGENDA — 102: no máximo 1 confirmação/véspera por cliente por dia
-- (relato de clientes reais, 18/12/2026)
--
-- O QUE OS DADOS MOSTRARAM (30 dias, só leitura):
--   * Nenhuma mensagem saiu DEPOIS do cancelamento do próprio agendamento:
--     a reserva (claim) já confere o status na hora. O “recebeu confirmação
--     depois de cancelar” vem de dois caminhos:
--       a) o espaço cancela e cria OUTRO agendamento (em vez de Remarcar) →
--          sai a confirmação do agendamento novo;
--       b) a confirmação sai minutos depois de marcar (ou às 08:00, se foi
--          marcado à noite) e o espaço só cancela depois.
--   * Duas “confirmações” no mesmo dia:
--       1) confirmação + véspera do MESMO agendamento no mesmo dia (marcado
--          hoje para amanhã: a véspera sai 6 h depois da confirmação e o texto
--          da véspera também pede para confirmar);
--       2) remarcar só o horário depois da véspera: sai OUTRA véspera;
--       3) 2 agendamentos do mesmo cliente (fora do banho e tosa, a 99 só
--          juntava no nicho pet) → 2 vésperas;
--       4) cancelar e criar outro (caso a) → 2 confirmações.
--
-- REGRA NOVA (claim_auto_message, a última porta antes do envio):
--   confirmação ou véspera para um cliente (mesmo customer_id ou mesmo
--   WhatsApp) que JÁ recebeu confirmação ou véspera do espaço hoje (fuso do
--   espaço) ou nas últimas 12 h → não sai: skipped / JA_AVISADO_HOJE.
--   Vale para todos os casos acima, inclusive a 2ª tentativa e a volta de
--   uma linha MESMO_TUTOR. A véspera pulada por isso marca reminder_sent_at
--   dos agendamentos do cliente naquele dia (some da fila manual, como se
--   tivesse saído), quando o aviso de hoje foi para o mesmo dia de atendimento.
--   “Antes do horário” e aniversário não mudam.
--
-- LEMBRETE ÚNICO EM TODOS OS SEGMENTOS (99 era só pet): agendamentos
--   confirmados do mesmo cliente no mesmo dia viram 1 mensagem só, com a
--   lista dos serviços (“Corte e Escova”; no pet continua “Banho (Rex)”).
--
-- Aditiva; reversão no final. Rodar inteira no SQL Editor ANTES do merge.
-- O código do PR (timeout sem 2ª tentativa) funciona com ou sem esta migration.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1) Grupo do lembrete: todos os segmentos (corpo da 99 sem o filtro pet)
-- ---------------------------------------------------------------------
create or replace function whatsapp_group_lead(p_booking uuid)
returns uuid
language sql stable security definer set search_path = public
as $$
  select coalesce((
    select o.id
      from bookings bk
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
    join bookings o on o.business_id = bk.business_id
                   and o.customer_id = bk.customer_id
                   and o.booking_date = bk.booking_date
                   and o.status = 'confirmed'
    left join pets pt on pt.id = o.pet_id
   where bk.id = p_booking
     and bk.customer_id is not null;
$$;
revoke all on function whatsapp_group_items(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2) O cliente já foi avisado (confirmação ou véspera) hoje / nas últimas 12 h?
--    p_send = a linha que está para sair (ela mesma não conta).
--    Devolve a data de atendimento do aviso anterior (null = não foi avisado).
-- ---------------------------------------------------------------------
create or replace function whatsapp_client_notified(p_send uuid)
returns date
language sql stable security definer set search_path = public
as $$
  select o.booking_date
    from whatsapp_reminder_sends s
    join bookings   bk on bk.id = s.booking_id
    join businesses bz on bz.id = s.business_id
    join whatsapp_reminder_sends o
      on o.business_id = s.business_id
     and o.id <> s.id
     and o.kind in ('confirmation', 'eve')
     and o.status in ('sent', 'sending')
     and coalesce(o.sent_at, o.claimed_at) > now() - interval '36 hours'
    join bookings ob on ob.id = o.booking_id
   where s.id = p_send
     and s.kind in ('confirmation', 'eve')
     and ( (bk.customer_id is not null and ob.customer_id = bk.customer_id)
        or ( coalesce(ob.customer_phone_country, '55') = coalesce(bk.customer_phone_country, '55')
         and normalize_phone(ob.customer_phone, ob.customer_phone_country)
           = normalize_phone(bk.customer_phone, bk.customer_phone_country) ) )
     and ( (coalesce(o.sent_at, o.claimed_at) at time zone bz.timezone)::date = (now() at time zone bz.timezone)::date
        or coalesce(o.sent_at, o.claimed_at) > now() - interval '12 hours' )
   order by (o.booking_date = s.booking_date) desc, coalesce(o.sent_at, o.claimed_at) desc
   limit 1;
$$;
revoke all on function whatsapp_client_notified(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3) claim_auto_message: invólucro da 99 + a regra nova
-- ---------------------------------------------------------------------
create or replace function claim_auto_message(p_business uuid)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  r       json;
  v_send  uuid;
  v_kind  text;
  v_bk    uuid;
  v_items jsonb;
  v_prev  date;
  bk      bookings;
  i       int;
begin
  for i in 1..5 loop
    r := claim_auto_message_base(p_business);
    if r is null or r->>'kind' = 'birthday' then return r; end if;

    v_send := (r->>'send_id')::uuid;
    select s.booking_id, s.kind into v_bk, v_kind from whatsapp_reminder_sends s where s.id = v_send;
    if v_bk is null then return r; end if;

    -- 99: o grupo mudou entre o refresh e a reserva: não é mais o principal
    if whatsapp_group_lead(v_bk) <> v_bk then
      update whatsapp_reminder_sends
         set status = 'skipped', reason = 'MESMO_TUTOR', finished_at = now(), claimed_at = null
       where id = v_send;
      continue;
    end if;

    -- 102: 1 confirmação/véspera por cliente por dia
    if v_kind in ('confirmation', 'eve') then
      v_prev := whatsapp_client_notified(v_send);
      if v_prev is not null then
        update whatsapp_reminder_sends
           set status = 'skipped', reason = 'JA_AVISADO_HOJE', finished_at = now(), claimed_at = null
         where id = v_send;
        -- véspera pulada porque o cliente já foi avisado deste mesmo dia de
        -- atendimento: sai da fila manual também (como se tivesse saído)
        select * into bk from bookings where id = v_bk;
        if v_kind = 'eve' and v_prev = bk.booking_date then
          perform set_config('genix.actor_role', 'automatico', true);
          if bk.customer_id is not null then
            update bookings o
               set reminder_sent_at = now()
             where o.business_id = bk.business_id and o.customer_id = bk.customer_id
               and o.booking_date = bk.booking_date
               and o.status = 'confirmed' and o.reminder_sent_at is null;
          else
            update bookings o
               set reminder_sent_at = now()
             where o.id = bk.id and o.status = 'confirmed' and o.reminder_sent_at is null;
          end if;
          perform set_config('genix.actor_role', '', true);
        end if;
        continue;
      end if;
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

-- ---------------------------------------------------------------------
-- 4) whatsapp_queue_refresh: corpo da 99 sem o filtro pet na espera de
--    5 min do grupo (o resto igual)
-- ---------------------------------------------------------------------
create or replace function whatsapp_queue_refresh()
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  r      json;
  v_back int;
  v_skip int;
begin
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

  update whatsapp_reminder_sends s
     set due_at = whatsapp_window_start(g.anchor + interval '5 minutes', bz.timezone)
    from bookings bk
    join businesses bz on bz.id = bk.business_id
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

-- ---------------------------------------------------------------------
-- 5) finish_auto_reminder: véspera do principal marca os outros do grupo
--    em todos os segmentos (99 era só pet)
-- ---------------------------------------------------------------------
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
    if found and bk.customer_id is not null then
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

commit;


-- =====================================================================
-- CONFERÊNCIA (depois de rodar)
-- =====================================================================
-- select reason, count(*) from whatsapp_reminder_sends
--  where created_at > now() - interval '2 days' and status = 'skipped'
--  group by 1 order by 2 desc;           -- JA_AVISADO_HOJE aparece aqui
--
-- -- clientes com 2+ confirmações/vésperas no mesmo dia desde a 102 (esperado: 0)
-- select s.business_id, b.customer_phone, (s.sent_at at time zone 'America/Sao_Paulo')::date, count(*)
--   from whatsapp_reminder_sends s join bookings b on b.id = s.booking_id
--  where s.status = 'sent' and s.kind in ('confirmation', 'eve')
--    and s.sent_at > now() - interval '2 days'
--  group by 1, 2, 3 having count(*) > 1;


-- =====================================================================
-- REVERSÃO (não roda junto): volta para as versões da 99
-- =====================================================================
-- begin;
-- drop function if exists whatsapp_client_notified(uuid);
-- -- recriar whatsapp_group_lead, whatsapp_group_items, whatsapp_queue_refresh,
-- -- claim_auto_message e finish_auto_reminder com o corpo da
-- -- 99_visita_lembrete_unico.sql (PARTE 2), que tem o filtro pet e não tem
-- -- a regra JA_AVISADO_HOJE. As linhas JA_AVISADO_HOJE ficam no histórico.
-- commit;
