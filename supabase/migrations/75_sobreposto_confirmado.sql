-- =====================================================================
-- 75 — Agendar sobreposto com confirmação
--
-- O horário bate com outro atendimento do mesmo profissional? A tela
-- pergunta "Agendar mesmo assim?" e grava como encaixe sobreposto
-- (bookings.overlay = true, 50). Regras do encaixe sobreposto, sem mudança:
--   * a partir do Profissional (PLANO_PROFISSIONAL_ENCAIXE, 67);
--   * matriz e recepção em qualquer agenda; profissional só na própria (51);
--   * 1 por trecho (JA_TEM_ENCAIXE); precisa de atendimento embaixo (LIVRE);
--   * bloqueio e meia-noite valem. Vitrine nunca sobrepõe (não muda).
--
-- PARTE 1 — insert_overlay_booking(p_row jsonb): grava pelo MESMO caminho do
--   agendamento manual (security invoker: RLS e todos os gatilhos de
--   bookings valem — itens, combo, pacote, cliente). Lista explícita de
--   colunas (as que o createManualBooking manda); o resto fica no default.
--   O pet entra depois, pelo mesmo update do manual (attachPet).
-- PARTE 2 — tag_overlay_created: marca o "criado" do histórico (como a 50).
-- PARTE 3 — overlay_visit_check: prévia com duração explícita (datas fixas
--   de pacote, que somam os serviços da visita).
-- PARTE 4 — create_booking_series ganha p_overlay_dates date[]: data
--   OCUPADO que está na lista entra sobreposta.
-- PARTE 5 — sell_package_fixed_visits ganha p_overlay_dates date[]: idem.
--
-- create_overlay_booking (67) continua no banco, sem uso na tela.
-- Aditiva; reversão comentada no final.
-- =====================================================================

begin;

-- =====================================================================
-- PARTE 1 — Gravar sobreposto pelo caminho normal
-- Erros: SEM_PERMISSAO | PLANO_PROFISSIONAL_ENCAIXE | DADOS_INVALIDOS |
--        motivos do overlay_slot_issue (LIVRE, JA_TEM_ENCAIXE, BLOQUEIO...)
-- =====================================================================
create or replace function insert_overlay_booking(p_row jsonb)
returns uuid
language plpgsql volatile security invoker set search_path = public
as $$
declare
  r     record;
  v_chk json;
  v_id  uuid;
begin
  select * into r from jsonb_to_record(p_row) as x(
    business_id uuid, service_id uuid, professional_id uuid, service_name text, price numeric,
    duration_min int, professional_name text, customer_name text, customer_phone text,
    customer_phone_country text, customer_notes text, booking_date date, start_time text,
    end_time text, customer_package_id uuid);

  if r.business_id is null or r.service_id is null or r.professional_id is null
     or r.booking_date is null or coalesce(r.start_time, '') !~ '^\d{2}:\d{2}$'
     or coalesce(r.end_time, '') !~ '^\d{2}:\d{2}$' then
    raise exception 'DADOS_INVALIDOS';
  end if;
  if member_role_of(r.business_id) is null then raise exception 'SEM_PERMISSAO'; end if;
  if not plan_allows(r.business_id, 'profissional') then raise exception 'PLANO_PROFISSIONAL_ENCAIXE'; end if;

  -- mesma trava do gatilho (profissional + data): conferir e gravar sem corrida
  perform pg_advisory_xact_lock(hashtextextended('genix.agenda:' || r.professional_id || ':' || r.booking_date, 0));

  -- papel, profissional, meia-noite, bloqueio, 1 por trecho, atendimento embaixo
  v_chk := overlay_booking_check(r.business_id, r.service_id, r.professional_id, r.booking_date, r.start_time, null);
  if v_chk->>'issue' is not null then raise exception '%', v_chk->>'issue'; end if;

  perform set_config('genix.overlay_edit', '1', true);
  insert into bookings (business_id, service_id, professional_id, service_name, price, duration_min,
                        professional_name, customer_name, customer_phone, customer_phone_country,
                        customer_notes, booking_date, start_time, end_time, status, source,
                        customer_package_id, overlay)
  select r.business_id, r.service_id, r.professional_id, r.service_name, r.price, r.duration_min,
         r.professional_name, r.customer_name, r.customer_phone, coalesce(r.customer_phone_country, '55'),
         r.customer_notes, r.booking_date, r.start_time::time, r.end_time::time, 'confirmed', 'manual',
         r.customer_package_id, true
  returning id into v_id;
  perform set_config('genix.overlay_edit', '', true);

  perform tag_overlay_created(v_id);
  return v_id;
end;
$$;

-- =====================================================================
-- PARTE 2 — Histórico: "criado" com {"overlay": true}
-- Só mexe em agendamento sobreposto de um espaço do qual quem chama é membro.
-- =====================================================================
create or replace function tag_overlay_created(p_booking uuid)
returns void
language plpgsql volatile security definer set search_path = public
as $$
begin
  update booking_events e
     set details = coalesce(e.details, '{}'::jsonb) || '{"overlay": true}'::jsonb
    from bookings b
   where e.booking_id = p_booking and e.action = 'created'
     and b.id = e.booking_id and b.overlay
     and member_role_of(b.business_id) is not null;
end;
$$;

-- =====================================================================
-- PARTE 3 — Prévia com duração explícita (datas fixas de pacote)
-- Mesmo retorno do overlay_booking_check (50): {issue, end, overlaps[]}
-- =====================================================================
create or replace function overlay_visit_check(
  p_business uuid, p_service uuid, p_professional uuid, p_date date, p_time text, p_duration int
)
returns json
language plpgsql stable security definer set search_path = public
as $$
declare
  v_start time;
  v_issue text;
  v_list  json;
begin
  if member_role_of(p_business) is null then raise exception 'SEM_PERMISSAO'; end if;
  if p_date is null or p_time is null or p_time !~ '^\d{2}:\d{2}$'
     or p_duration is null or p_duration <= 0 then
    raise exception 'DADOS_INVALIDOS';
  end if;
  v_start := p_time::time;

  v_issue := overlay_slot_issue(p_business, p_service, p_professional, p_date, v_start, p_duration, null);

  if v_issue is distinct from 'SEM_PERMISSAO' then
    select coalesce(json_agg(json_build_object(
             'id', o.id,
             'start', to_char(o.start_time, 'HH24:MI'),
             'end', to_char(o.end_time, 'HH24:MI'),
             'customer', o.customer_name,
             'service', o.service_name,
             'overlay', o.overlay) order by o.start_time), '[]'::json)
      into v_list
      from bookings o
     where o.professional_id = p_professional and o.business_id = p_business
       and o.status in ('pending', 'confirmed')
       and o.period && tsrange(p_date + v_start, p_date + v_start + make_interval(mins => p_duration), '[)');
  end if;

  return json_build_object(
    'issue', v_issue,
    'end', to_char(v_start + make_interval(mins => p_duration), 'HH24:MI'),
    'overlaps', coalesce(v_list, '[]'::json));
end;
$$;

-- =====================================================================
-- PARTE 4 — Recorrência: corpo da 45 + p_overlay_dates
-- Nova assinatura (parâmetro no fim, com default): a antiga sai para não
-- haver duas versões que casam com a mesma chamada.
-- =====================================================================
drop function if exists create_booking_series(uuid, uuid, uuid, date, text, text, int, text, text, text, uuid, text);

create or replace function create_booking_series(
  p_business uuid, p_professional uuid, p_service uuid, p_date date, p_time text,
  p_frequency text, p_count int,
  p_customer_name text, p_customer_phone text, p_notes text default null, p_package uuid default null,
  p_customer_country text default '55',   -- 45
  p_overlay_dates date[] default null      -- 75
)
returns table (seq int, occurs_on date, booking_id uuid, issue text)
language plpgsql volatile security definer set search_path = public
as $$
declare
  s       services;
  p       professionals;
  v_time  time;
  v_end   time;
  v_endm  int;
  v_country text := coalesce(nullif(regexp_replace(coalesce(p_customer_country, ''), '\D', '', 'g'), ''), '55');
  v_phone text := normalize_phone(p_customer_phone, v_country);
  v_name  text := trim(coalesce(p_customer_name, ''));
  v_fit   int;
  v_series uuid;
  v_id    uuid;
  v_issue text;
  v_made  int := 0;
  d       record;
begin
  if p_time !~ '^\d{2}:\d{2}$' or char_length(v_name) < 2 or not phone_is_valid(v_country, v_phone) then
    raise exception 'DADOS_INVALIDOS';
  end if;
  perform check_series_input(p_business, p_professional, p_service, p_frequency, p_count, p_package, p_customer_phone, v_country);
  -- 75: sobrepor é do encaixe sobreposto (Profissional+)
  if coalesce(array_length(p_overlay_dates, 1), 0) > 0 and not plan_allows(p_business, 'profissional') then
    raise exception 'PLANO_PROFISSIONAL_ENCAIXE';
  end if;

  select * into s from services where id = p_service;
  select * into p from professionals where id = p_professional;
  v_time := p_time::time;
  v_endm := extract(hour from v_time)::int * 60 + extract(minute from v_time)::int + s.duration_min;
  if v_endm >= 24 * 60 then raise exception 'DADOS_INVALIDOS'; end if;
  v_end := make_time(v_endm / 60 % 24, v_endm % 60, 0);

  if p_package is not null then
    perform 1 from customer_packages where id = p_package for update;
    v_fit := series_package_fit(p_package, p_service, p_frequency, p_date, p_count);
    if coalesce(v_fit, 0) < p_count then raise exception 'PACOTE_NAO_CABE:%', coalesce(v_fit, 0); end if;
  end if;

  insert into booking_series (business_id, professional_id, service_id, customer_package_id,
                              frequency, start_date, start_time, occurrences, created_by)
  values (p_business, p_professional, p_service, p_package, p_frequency, p_date, v_time, p_count, auth.uid())
  returning id into v_series;

  for d in select * from series_dates(p_frequency, p_date, p_count) order by 1 loop
    v_id := null;
    v_issue := booking_slot_issue(p_business, p_professional, p_service, d.occurs_on, v_time);

    if v_issue is null then
      begin
        insert into bookings (business_id, service_id, professional_id, service_name, price, duration_min,
                              professional_name, customer_name, customer_phone, customer_phone_country, customer_notes,
                              booking_date, start_time, end_time, status, source,
                              customer_package_id, series_id)
        values (p_business, s.id, p.id, s.name, s.price, s.duration_min,
                p.name, v_name, v_phone, v_country, nullif(trim(coalesce(p_notes, '')), ''),
                d.occurs_on, v_time, v_end, 'confirmed', 'manual',
                p_package, v_series)
        returning id into v_id;
        v_made := v_made + 1;
      exception
        when exclusion_violation then v_issue := 'OCUPADO';
        when others then
          v_issue := case when sqlerrm like 'PACOTE_%' then split_part(sqlerrm, ' ', 1) else 'RECUSADO' end;
      end;
    end if;

    -- 75: ocupado e confirmado pela tela = encaixe sobreposto
    if v_id is null and v_issue = 'OCUPADO' and d.occurs_on = any(coalesce(p_overlay_dates, '{}')) then
      perform pg_advisory_xact_lock(hashtextextended('genix.agenda:' || p.id || ':' || d.occurs_on, 0));
      v_issue := overlay_slot_issue(p_business, s.id, p.id, d.occurs_on, v_time, s.duration_min, null);
      if v_issue is null then
        begin
          perform set_config('genix.overlay_edit', '1', true);
          insert into bookings (business_id, service_id, professional_id, service_name, price, duration_min,
                                professional_name, customer_name, customer_phone, customer_phone_country, customer_notes,
                                booking_date, start_time, end_time, status, source,
                                customer_package_id, series_id, overlay)
          values (p_business, s.id, p.id, s.name, s.price, s.duration_min,
                  p.name, v_name, v_phone, v_country, nullif(trim(coalesce(p_notes, '')), ''),
                  d.occurs_on, v_time, v_end, 'confirmed', 'manual',
                  p_package, v_series, true)
          returning id into v_id;
          perform set_config('genix.overlay_edit', '', true);
          perform tag_overlay_created(v_id);
          v_made := v_made + 1;
        exception
          when others then
            v_id := null;
            v_issue := case when sqlerrm like 'PACOTE_%' then split_part(sqlerrm, ' ', 1) else 'RECUSADO' end;
        end;
      end if;
    end if;

    seq := d.seq; occurs_on := d.occurs_on; booking_id := v_id; issue := v_issue;
    return next;
  end loop;

  if v_made = 0 then
    delete from booking_series where id = v_series;
  end if;
end;
$$;

-- =====================================================================
-- PARTE 5 — Datas fixas de pacote: corpo da 48 + p_overlay_dates
-- (a data vale para todas as visitas daquele dia)
-- =====================================================================
drop function if exists sell_package_fixed_visits(uuid, uuid, text, jsonb, jsonb);

create or replace function sell_package_fixed_visits(
  p_customer uuid, p_template uuid, p_method text, p_visits jsonb, p_rules jsonb default '[]'::jsonb,
  p_overlay_dates date[] default null   -- 75
)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  c        customers;
  v_bid    uuid;
  v_pkg    uuid;
  v_exp    date;
  v_series uuid[] := '{}';
  v_sid    uuid;
  v_bk     uuid;
  v_issue  text;
  v_made   int := 0;
  v_skip   int := 0;
  v_dates  jsonb := '[]'::jsonb;
  v_endm   int;
  v_pos    int;
  v_rule   jsonb;
  v_i      int;
  v_ov     boolean;
  s0       services;
  p        professionals;
  sx       services;
  d        record;
begin
  v_bid := check_package_sale(p_customer, p_template);
  select * into c from customers where id = p_customer for update;

  if p_rules is null or jsonb_typeof(p_rules) <> 'array' or jsonb_array_length(p_rules) > 10 then
    raise exception 'REGRAS_INVALIDAS';
  end if;
  -- 75: sobrepor é do encaixe sobreposto (Profissional+)
  if coalesce(array_length(p_overlay_dates, 1), 0) > 0 and not plan_allows(v_bid, 'profissional') then
    raise exception 'PLANO_PROFISSIONAL_ENCAIXE';
  end if;

  v_pkg := sell_package_core(p_customer, p_template, p_method, 'fixed');
  select expires_at into v_exp from customer_packages where id = v_pkg;

  for v_rule in select value from jsonb_array_elements(p_rules) loop
    if coalesce(v_rule->>'frequency', '') not in ('weekly', 'biweekly', 'monthly')
       or coalesce(v_rule->>'start_date', '') !~ '^\d{4}-\d{2}-\d{2}$'
       or coalesce(v_rule->>'time', '') !~ '^\d{2}:\d{2}$'
       or coalesce(v_rule->>'professional_id', '') !~* '^[0-9a-f-]{36}$'
       or coalesce(v_rule->>'count', '') !~ '^\d{1,2}$' then
      raise exception 'REGRAS_INVALIDAS';
    end if;
    insert into booking_series (business_id, professional_id, service_id, customer_package_id,
                                frequency, start_date, start_time, occurrences, created_by, service_ids)
    values (v_bid, (v_rule->>'professional_id')::uuid, (v_rule->'service_ids'->>0)::uuid, v_pkg,
            v_rule->>'frequency', (v_rule->>'start_date')::date, (v_rule->>'time')::time,
            least(greatest((v_rule->>'count')::int, 1), 52), auth.uid(),
            array(select x::uuid from jsonb_array_elements_text(coalesce(v_rule->'service_ids', '[]'::jsonb)) x))
    returning id into v_sid;
    v_series := v_series || v_sid;
  end loop;

  for d in select * from package_plan_visits(v_bid, p_template, v_exp, p_visits) loop
    v_bk := null;
    v_issue := d.issue;
    v_ov := false;

    -- 75: ocupado e confirmado pela tela = encaixe sobreposto
    if v_issue = 'OCUPADO' and d.occurs_on = any(coalesce(p_overlay_dates, '{}')) then
      perform pg_advisory_xact_lock(hashtextextended('genix.agenda:' || d.professional_id || ':' || d.occurs_on, 0));
      v_issue := overlay_slot_issue(v_bid, d.service_ids[1], d.professional_id, d.occurs_on, d.start_time, d.duration_min, null);
      v_ov := v_issue is null;
    end if;

    if v_issue is null then
      begin
        select * into s0 from services where id = d.service_ids[1];
        select * into p from professionals where id = d.professional_id;
        v_endm := extract(hour from d.start_time)::int * 60 + extract(minute from d.start_time)::int + s0.duration_min;

        if v_ov then perform set_config('genix.overlay_edit', '1', true); end if;
        insert into bookings (business_id, service_id, professional_id, service_name, price, duration_min,
                              professional_name, customer_name, customer_phone, customer_phone_country,
                              booking_date, start_time, end_time, status, source,
                              customer_package_id, series_id, overlay)
        values (v_bid, s0.id, p.id, s0.name, s0.price, s0.duration_min,
                p.name, c.name, c.phone, c.phone_country,
                d.occurs_on, d.start_time, make_time(v_endm / 60 % 24, v_endm % 60, 0), 'confirmed', 'manual',
                v_pkg, v_series[d.rule_idx + 1], v_ov)
        returning id into v_bk;
        if v_ov then
          perform set_config('genix.overlay_edit', '', true);
          perform tag_overlay_created(v_bk);
        end if;

        if array_length(d.service_ids, 1) > 1 then
          v_pos := 0;
          for v_i in 2 .. array_length(d.service_ids, 1) loop
            select * into sx from services where id = d.service_ids[v_i];
            v_pos := v_pos + 1;
            insert into booking_items (booking_id, business_id, service_id, service_name, price, duration_min,
                                       position, extends_time, paid_by_package, added_by, customer_package_item_id)
            values (v_bk, v_bid, sx.id, sx.name, sx.price, sx.duration_min,
                    v_pos, true, true, auth.uid(),
                    (select id from customer_package_items
                      where customer_package_id = v_pkg and service_id = sx.id order by position limit 1));
          end loop;
          perform recalc_booking(v_bk);
        end if;
        v_made := v_made + 1;
      exception
        when exclusion_violation then v_bk := null; v_issue := 'OCUPADO';
        when others then
          v_bk := null;
          v_issue := case when sqlerrm like 'PACOTE_%' or sqlerrm in ('MEIA_NOITE')
                          then split_part(sqlerrm, ' ', 1) else 'RECUSADO' end;
      end;
    end if;

    if v_bk is null then v_skip := v_skip + 1; end if;
    v_dates := v_dates || jsonb_build_object(
      'idx', d.idx, 'rule', d.rule_idx, 'date', d.occurs_on, 'time', to_char(d.start_time, 'HH24:MI'),
      'services', d.service_names, 'issue', v_issue, 'booking_id', v_bk, 'overlay', v_bk is not null and v_ov);
  end loop;

  delete from booking_series bs
   where bs.id = any(v_series)
     and not exists (select 1 from bookings b where b.series_id = bs.id);

  return json_build_object('package_id', v_pkg, 'created', v_made, 'skipped', v_skip, 'dates', v_dates);
end;
$$;

-- =====================================================================
-- Permissões
-- =====================================================================
revoke all on function insert_overlay_booking(jsonb) from public, anon;
grant execute on function insert_overlay_booking(jsonb) to authenticated;
revoke all on function tag_overlay_created(uuid) from public, anon;
grant execute on function tag_overlay_created(uuid) to authenticated;
revoke all on function overlay_visit_check(uuid, uuid, uuid, date, text, int) from public, anon;
grant execute on function overlay_visit_check(uuid, uuid, uuid, date, text, int) to authenticated;
revoke all on function create_booking_series(uuid, uuid, uuid, date, text, text, int, text, text, text, uuid, text, date[]) from public, anon;
grant execute on function create_booking_series(uuid, uuid, uuid, date, text, text, int, text, text, text, uuid, text, date[]) to authenticated;
revoke all on function sell_package_fixed_visits(uuid, uuid, text, jsonb, jsonb, date[]) from public, anon;
grant execute on function sell_package_fixed_visits(uuid, uuid, text, jsonb, jsonb, date[]) to authenticated;

notify pgrst, 'reload schema';

commit;


-- =====================================================================
-- Conferência (depois do commit)
-- =====================================================================
-- select proname, pg_get_function_identity_arguments(oid)
--   from pg_proc where proname in ('insert_overlay_booking', 'tag_overlay_created', 'overlay_visit_check',
--                                  'create_booking_series', 'sell_package_fixed_visits');
-- (create_booking_series e sell_package_fixed_visits: 1 linha cada, terminando em date[])


-- =====================================================================
-- REVERSÃO
-- Reverta o código ANTES (a tela passaria p_overlay_dates e o banco não
-- acharia a função). Sobrepostos já criados continuam na agenda.
-- =====================================================================
-- begin;
-- drop function if exists insert_overlay_booking(jsonb);
-- drop function if exists tag_overlay_created(uuid);
-- drop function if exists overlay_visit_check(uuid, uuid, uuid, date, text, int);
-- drop function if exists create_booking_series(uuid, uuid, uuid, date, text, text, int, text, text, text, uuid, text, date[]);
-- drop function if exists sell_package_fixed_visits(uuid, uuid, text, jsonb, jsonb, date[]);
-- -- e rodar de novo, sem alteração:
-- --   create_booking_series + grants: 45_telefone_internacional.sql (PARTE 5)
-- --   sell_package_fixed_visits + grants: 48_pacote_servicos_por_data.sql (PARTE 3)
-- commit;
