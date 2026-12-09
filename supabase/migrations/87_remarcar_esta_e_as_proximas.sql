-- =====================================================================
-- 87 — Remarcar “Esta e as próximas” e horário fixo do pacote
--
-- Pedido (08/12/2026, todos os nichos):
--   * ao remarcar uma sessão de pacote ou de série recorrente, perguntar
--     “Só esta data” ou “Esta e as próximas (replicar para as datas
--     futuras)”;
--   * no pacote, poder mudar o horário fixo (dia, horário e profissional
--     das próximas sessões).
--
-- reschedule_booking_following(p_booking, p_professional, p_date, p_time, p_fit):
--   * a sessão escolhida vai para p_date/p_time/p_professional pelas
--     mesmas regras do Remarcar (reschedule_booking, 21/31/67): se ela não
--     couber, nada muda (erro igual ao do Remarcar);
--   * as PRÓXIMAS (mesma série; sem série, mesmo pacote — ligado pelo
--     agendamento OU pelos serviços do pacote, booking_items), pendentes ou
--     confirmadas, depois da escolhida, andam o mesmo número de dias e
--     ficam no novo horário e profissional. Cada uma passa pelas mesmas
--     regras; a que não couber fica como estava e volta na lista
--     “skipped” (data, horário, motivo);
--   * a ordem evita uma sessão bater na vizinha que ainda vai mudar:
--     andando para frente, da última para a primeira; para trás, da
--     primeira para a última;
--   * a série (booking_series) guarda o novo horário e profissional: a
--     renovação automática (72) continua dali.
-- Devolve {date, time, professional, moved, skipped}.
--
-- Sem tabela nova. Aditiva; reversão comentada no final.
-- =====================================================================

begin;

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
       set start_time = p_time::time, professional_id = p_professional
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
revoke all on function reschedule_booking_following(uuid, uuid, date, text, boolean) from public, anon;
grant execute on function reschedule_booking_following(uuid, uuid, date, text, boolean) to authenticated;

commit;


-- =====================================================================
-- Conferência (depois do commit)
-- =====================================================================
-- select proname from pg_proc where proname = 'reschedule_booking_following';


-- =====================================================================
-- REVERSÃO
-- =====================================================================
-- drop function if exists reschedule_booking_following(uuid, uuid, date, text, boolean);
