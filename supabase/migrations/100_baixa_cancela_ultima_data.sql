-- =====================================================================
-- GENIX AGENDA — 100: baixa manual consome o pacote e tira a ÚLTIMA data
-- agendada (pedido do Leonardo, 16/12/2026; continuação da 74)
--
-- Exemplo: pacote de 4 banhos, todos agendados, 1 feito (1/4). O banho foi
-- feito fora da agenda → “Dar baixa” → 2/4 e a última data agendada sai.
--
-- • package_usage_add (mesma assinatura): se ainda há sessão LIVRE do serviço
--   (sem data), nada muda (decisão de 16/12: só mexe na agenda quando tudo
--   já está agendado). Sem sessão livre, a baixa tira o serviço da última
--   data agendada (pendente/confirmada) desse serviço do pacote, na MESMA
--   operação (falhou = a baixa não é gravada):
--     - a data só tem esse serviço → agendamento CANCELADO (nunca apagado;
--       histórico “Cancelado · pela baixa manual do pacote”);
--     - a data tem outros serviços → sai só esse serviço (como “remover
--       serviço”); se ele era o principal, outro serviço do mesmo pacote
--       vira o principal (package_visit_set_services, 48);
--     - data em que não dá para tirar (principal + serviço avulso, combo)
--       → tenta a data anterior; nenhuma serve → BAIXA_SEM_DATA.
-- • customer_package_usages ganha cancelled_booking_id e cancel_mode
--   ('cancelada' | 'servico_removido'): a tela mostra e a devolução avisa.
-- • Renovação (72/74): data cancelada pela baixa continua contando no
--   tamanho da série (o próximo ciclo nasce com as mesmas datas).
-- • package_usage_revert: a sessão volta ao saldo; a data tirada NÃO volta
--   sozinha (o horário pode ter sido ocupado); devolve a data para a tela
--   avisar.
--
-- Só acrescenta. Todo DELETE/UPDATE com WHERE (pg-safeupdate).
-- Rode inteira de uma vez, ANTES do merge. Reversão no final.
-- =====================================================================

begin;

-- =====================================================================
-- PARTE 1 — Baixa ligada à data que ela tirou da agenda
-- =====================================================================
alter table customer_package_usages
  add column if not exists cancelled_booking_id uuid references bookings(id) on delete set null,
  add column if not exists cancel_mode text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'customer_package_usages_cancel_mode_check') then
    alter table customer_package_usages
      add constraint customer_package_usages_cancel_mode_check
      check (cancel_mode is null or cancel_mode in ('cancelada', 'servico_removido'));
  end if;
end $$;

create index if not exists idx_customer_package_usages_booking
  on customer_package_usages (cancelled_booking_id) where cancelled_booking_id is not null;


-- =====================================================================
-- PARTE 2 — Renovação (cópia da 74): data cancelada pela baixa conta na série
-- (única mudança: a condição do "where b.series_id = s.id ...")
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
     where b.series_id = s.id and b.customer_package_id = cp.id
       and (p_force or b.status <> 'cancelled'
            -- 100: data tirada pela baixa manual continua sendo uma data da série
            or exists (select 1 from customer_package_usages u
                        where u.cancelled_booking_id = b.id and u.cancel_mode = 'cancelada'));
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


-- =====================================================================
-- PARTE 3 — Tirar o serviço da última data agendada (interna)
-- Devolve {booking_id, date, time, mode} ou null (nenhuma data serve).
-- Chamada só de dentro da package_usage_add (sem grant).
-- =====================================================================
create or replace function package_usage_free_last_date(p_item uuid, p_usage uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  x       customer_package_items;
  bk      bookings;
  it      booking_items;
  v_keep  uuid[];
  v_mode  text;
  v_ev    uuid;
begin
  select * into x from customer_package_items where id = p_item;
  if not found then return null; end if;

  for bk in
    select b.* from bookings b
     where b.status in ('pending', 'confirmed')
       and exists (select 1 from booking_items i where i.booking_id = b.id and i.customer_package_item_id = x.id)
     order by b.booking_date desc, b.start_time desc, b.created_at desc
  loop
    perform 1 from bookings where id = bk.id for update;
    -- o item deste serviço do pacote (o de maior posição, se houver dois)
    select * into it from booking_items
     where booking_id = bk.id and customer_package_item_id = x.id
     order by position desc limit 1;
    v_mode := null;

    if not exists (select 1 from booking_items where booking_id = bk.id and id <> it.id) then
      -- só esse serviço: cancela a data inteira
      update bookings set status = 'cancelled' where id = bk.id and status in ('pending', 'confirmed');
      select id into v_ev from booking_events
       where booking_id = bk.id and action = 'cancelled' order by created_at desc limit 1;
      if v_ev is not null then
        update booking_events
           set details = details || jsonb_build_object('reason', 'baixa_manual', 'usage_id', p_usage)
         where id = v_ev;
      end if;
      v_mode := 'cancelada';

    elsif it.position > 0 and it.combo_group is null then
      -- adicional: sai só ele (como o "remover serviço" da 31)
      delete from booking_items where id = it.id;
      perform recalc_booking(bk.id);
      insert into booking_events (booking_id, business_id, action, actor_id, actor_role, details)
      values (bk.id, bk.business_id, 'item_removed', auth.uid(), coalesce(member_role_of(bk.business_id), 'sistema'),
              jsonb_build_object('service', it.service_name, 'price', it.price, 'duration', it.duration_min,
                                 'extended', it.extends_time, 'combo', false,
                                 'reason', 'baixa_manual', 'usage_id', p_usage));
      v_mode := 'servico_removido';

    elsif it.position = 0 and it.combo_group is null and bk.customer_package_id = x.customer_package_id
          and not exists (select 1 from booking_items o
                           where o.booking_id = bk.id and o.id <> it.id
                             and (o.combo_group is not null
                                  or o.customer_package_item_id is null
                                  or o.customer_package_item_id not in (select pi.id from customer_package_items pi
                                                                         where pi.customer_package_id = x.customer_package_id)
                                  or o.customer_package_item_id = x.id)) then
      -- principal com outros serviços do MESMO pacote: o próximo vira o principal (48)
      select array_agg(distinct pi.service_id) into v_keep
        from booking_items o join customer_package_items pi on pi.id = o.customer_package_item_id
       where o.booking_id = bk.id and o.id <> it.id;
      begin
        perform package_visit_set_services(bk.id, v_keep);
        update booking_events
           set details = details || jsonb_build_object('reason', 'baixa_manual', 'usage_id', p_usage)
         where id = (select id from booking_events
                      where booking_id = bk.id and action = 'package_services' order by created_at desc limit 1);
        v_mode := 'servico_removido';
      exception
        when others then v_mode := null;   -- não deu (bloqueio, vencido...): tenta a data anterior
      end;
    end if;

    if v_mode is not null then
      return jsonb_build_object('booking_id', bk.id, 'date', bk.booking_date,
                                'time', to_char(bk.start_time, 'HH24:MI'), 'mode', v_mode);
    end if;
  end loop;

  return null;
end;
$$;

revoke all on function package_usage_free_last_date(uuid, uuid) from public, anon, authenticated;


-- =====================================================================
-- PARTE 4 — Dar baixa (cópia da 74 + última data)
-- Devolve {id, renewed, cancelled: {booking_id, date, time, mode} | null}.
-- Erros: NAO_ENCONTRADO | SEM_PERMISSAO | PLANO_PROFISSIONAL |
-- PACOTE_CANCELADO | DATA_INVALIDA | PACOTE_VENCIDO | SEM_SALDO |
-- BAIXA_SEM_DATA | DADOS_INVALIDOS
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
  v_id    uuid := gen_random_uuid();
  v_renew uuid;
  v_freed jsonb := null;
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

  -- 100: sem sessão livre → tira o serviço da última data agendada
  if package_item_used(x.id, null) >= x.sessions_total then
    if not exists (select 1 from booking_items i join bookings b on b.id = i.booking_id
                    where i.customer_package_item_id = x.id and b.status in ('pending', 'confirmed')) then
      raise exception 'SEM_SALDO';
    end if;
    v_freed := package_usage_free_last_date(x.id, v_id);
    if v_freed is null then raise exception 'BAIXA_SEM_DATA'; end if;
    if package_item_used(x.id, null) >= x.sessions_total then raise exception 'SEM_SALDO'; end if;
  end if;

  insert into customer_package_usages (id, customer_package_item_id, customer_package_id, business_id, used_on, note, actor_id,
                                       cancelled_booking_id, cancel_mode)
  values (v_id, x.id, cp.id, cp.business_id, p_used_on, v_note, auth.uid(),
          (v_freed->>'booking_id')::uuid, v_freed->>'mode');

  insert into customer_package_events (customer_package_id, business_id, actor_id, actor_role, actor_name, action, details)
  values (cp.id, cp.business_id, auth.uid(), v_role, package_actor_name(cp.business_id), 'edited',
          jsonb_build_object('usage', jsonb_strip_nulls(jsonb_build_object(
            'action', 'baixa', 'usage_id', v_id, 'item_id', x.id, 'service', x.service_name,
            'used_on', p_used_on, 'note', v_note, 'freed', v_freed))));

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

  return json_build_object('id', v_id, 'renewed', v_renew, 'cancelled', v_freed);
end;
$$;
-- (assinatura igual: os grants da 74 continuam valendo)


-- =====================================================================
-- PARTE 5 — Devolver (cópia da 74 + a data que a baixa tirou)
-- Devolve {renewal: 'desfeita' | 'mantida' | null,
--          freed: {booking_id, date, time, mode} | null}.
-- A data tirada NÃO volta sozinha: a tela avisa para agendar de novo.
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
  v_freed  jsonb := null;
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

  if u.cancelled_booking_id is not null then
    select jsonb_build_object('booking_id', b.id, 'date', b.booking_date,
                              'time', to_char(b.start_time, 'HH24:MI'), 'mode', u.cancel_mode)
      into v_freed
      from bookings b where b.id = u.cancelled_booking_id;
  end if;

  insert into customer_package_events (customer_package_id, business_id, actor_id, actor_role, actor_name, action, details)
  values (cp.id, cp.business_id, auth.uid(), v_role, package_actor_name(cp.business_id), 'edited',
          jsonb_build_object('usage', jsonb_strip_nulls(jsonb_build_object(
            'action', 'devolucao', 'usage_id', u.id, 'item_id', u.customer_package_item_id,
            'used_on', u.used_on, 'note', u.note, 'freed', v_freed))));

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

  return json_build_object('renewal', v_renew, 'freed', v_freed);
end;
$$;
-- (assinatura igual: os grants da 74 continuam valendo)

commit;


-- Conferência
select column_name from information_schema.columns
 where table_name = 'customer_package_usages' and column_name in ('cancelled_booking_id', 'cancel_mode')
 order by 1;


-- =====================================================================
-- REVERSÃO (só com autorização; as datas já tiradas continuam como estão)
-- 1) rodar de novo, da 74: package_renew_core (PARTE 4), package_usage_add
--    (PARTE 5) e package_usage_revert (PARTE 6);
-- 2) depois:
-- begin;
-- drop function if exists package_usage_free_last_date(uuid, uuid);
-- drop index if exists idx_customer_package_usages_booking;
-- alter table customer_package_usages drop constraint if exists customer_package_usages_cancel_mode_check;
-- alter table customer_package_usages drop column if exists cancel_mode;
-- alter table customer_package_usages drop column if exists cancelled_booking_id;
-- commit;
-- =====================================================================
