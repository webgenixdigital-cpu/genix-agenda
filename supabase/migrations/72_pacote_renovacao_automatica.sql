-- =====================================================================
-- GENIX AGENDA — 72: pacote com RENOVAÇÃO AUTOMÁTICA (pensado para pet shop)
--
-- Opt-in em 2 níveis:
--   1) espaço: businesses.package_auto_renew (Configurações, desligado);
--   2) modelo (padrão) e pacote vendido: auto_renew (desligado).
-- Sem (1) nada renova, mesmo com (2) ligado.
--
-- Gatilho: ao CONCLUIR a sessão que completa o ciclo (itens concluídos do
-- pacote = sessions_total), nasce o próximo pacote: mesmo modelo, preço e
-- itens VIGENTES do modelo, mesmo cliente/pet, cycle_n + 1, renewed_from =
-- pacote anterior (índice único: nunca renova duas vezes), pagamento
-- PENDENTE (regra da 49/68), sem caixa.
-- Datas fixas: cada série do ciclo anterior continua (mesma frequência,
-- horário, profissional e a mesma quantidade de visitas, com os mesmos
-- serviços da visita correspondente, cortados pelo saldo do modelo). Data
-- com problema (bloqueio, ocupado, expediente, validade...) não é agendada:
-- vai para renewal_note e a sessão fica "a agendar" no saldo.
-- Visitas criadas para os próximos 2 dias não geram a mensagem automática
-- de confirmação do WhatsApp (o cliente já sabe da sessão).
--
-- Reabrir uma sessão do ciclo completo desfaz a renovação se nada do ciclo
-- novo foi concluído nem pago (apaga o pacote novo e as visitas criadas);
-- senão mantém (a tela avisa).
-- A renovação NUNCA derruba a conclusão: erro inesperado é engolido pelo
-- gatilho e fica anotado no pacote (renewal_failed = 'ERRO').
-- Ciclo que terminou sem todas as sessões concluídas (vencido, falta,
-- cancelada): "Renovar agora" (package_renew_now, matriz/recepção).
-- Concluir: complete_booking ganha p_package_payments (pagar o pacote
-- pendente da sessão no mesmo fluxo de formas).
--
-- Plano: o mesmo dos pacotes (Profissional e Equipe; teste e cortesia liberam).
-- Só acrescenta. Todo DELETE/UPDATE com WHERE (pg-safeupdate).
-- Rode inteira de uma vez, ANTES do merge. Reversão no final.
-- =====================================================================

begin;


-- =====================================================================
-- PARTE 1 — Colunas
-- =====================================================================
alter table businesses        add column if not exists package_auto_renew boolean not null default false;
alter table package_templates add column if not exists auto_renew boolean not null default false;

alter table customer_packages add column if not exists auto_renew         boolean not null default false;
alter table customer_packages add column if not exists cycle_n            int not null default 1;
alter table customer_packages add column if not exists renewed_from       uuid references customer_packages(id) on delete set null;
alter table customer_packages add column if not exists renewal_stopped_at timestamptz;
-- no pacote NOVO: {"created": n, "skipped": [{date, time, services, issue}]}
alter table customer_packages add column if not exists renewal_note       jsonb;
-- no pacote ANTIGO, quando era para renovar e não deu: MODELO_INATIVO | PLANO | MODELO_INVALIDO | ERRO
alter table customer_packages add column if not exists renewal_failed     text;

alter table customer_packages drop constraint if exists customer_packages_cycle_n_valid;
alter table customer_packages add constraint customer_packages_cycle_n_valid check (cycle_n between 1 and 10000);

create unique index if not exists uq_customer_packages_renewed_from
  on customer_packages (renewed_from) where renewed_from is not null;


-- =====================================================================
-- PARTE 2 — Ligar/desligar
-- Erros: NAO_ENCONTRADO | SEM_PERMISSAO | PLANO_PROFISSIONAL | RENOVACAO_DESLIGADA | PACOTE_CANCELADO
-- Desligar vale sempre (inclusive sem plano); ligar exige a chave do espaço e o plano.
-- =====================================================================
create or replace function save_package_settings(p_business uuid, p_auto_renew boolean)
returns boolean
language plpgsql volatile security definer set search_path = public
as $$
begin
  if coalesce(member_role_of(p_business) = 'owner', false) = false then raise exception 'SEM_PERMISSAO'; end if;
  if coalesce(p_auto_renew, false) and not plan_allows(p_business, 'profissional') then
    raise exception 'PLANO_PROFISSIONAL';
  end if;
  update businesses set package_auto_renew = coalesce(p_auto_renew, false) where id = p_business;
  return coalesce(p_auto_renew, false);
end;
$$;

revoke all on function save_package_settings(uuid, boolean) from public, anon;
grant execute on function save_package_settings(uuid, boolean) to authenticated;

create or replace function set_template_auto_renew(p_template uuid, p_on boolean)
returns boolean
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_bid uuid;
begin
  select business_id into v_bid from package_templates where id = p_template;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if coalesce(member_role_of(v_bid) = 'owner', false) = false then raise exception 'SEM_PERMISSAO'; end if;
  if coalesce(p_on, false) then
    if not plan_allows(v_bid, 'profissional') then raise exception 'PLANO_PROFISSIONAL'; end if;
    if not coalesce((select package_auto_renew from businesses where id = v_bid), false) then
      raise exception 'RENOVACAO_DESLIGADA';
    end if;
  end if;
  update package_templates set auto_renew = coalesce(p_on, false) where id = p_template;
  return coalesce(p_on, false);
end;
$$;

revoke all on function set_template_auto_renew(uuid, boolean) from public, anon;
grant execute on function set_template_auto_renew(uuid, boolean) to authenticated;

-- "Parar renovação" (p_on = false): o ciclo atual continua.
create or replace function set_package_auto_renew(p_package uuid, p_on boolean)
returns boolean
language plpgsql volatile security definer set search_path = public
as $$
declare
  cp customer_packages;
begin
  select * into cp from customer_packages where id = p_package for update;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if coalesce(member_role_of(cp.business_id) in ('owner', 'reception'), false) = false then raise exception 'SEM_PERMISSAO'; end if;
  if coalesce(p_on, false) then
    if cp.status = 'cancelled' then raise exception 'PACOTE_CANCELADO'; end if;
    if not plan_allows(cp.business_id, 'profissional') then raise exception 'PLANO_PROFISSIONAL'; end if;
    if not coalesce((select package_auto_renew from businesses where id = cp.business_id), false) then
      raise exception 'RENOVACAO_DESLIGADA';
    end if;
  end if;
  update customer_packages
     set auto_renew = coalesce(p_on, false),
         renewal_stopped_at = case when coalesce(p_on, false) then null else now() end
   where id = p_package;
  return coalesce(p_on, false);
end;
$$;

revoke all on function set_package_auto_renew(uuid, boolean) from public, anon;
grant execute on function set_package_auto_renew(uuid, boolean) to authenticated;


-- =====================================================================
-- PARTE 3 — Cancelar pacote (cópia da 37) também para a renovação
-- =====================================================================
create or replace function cancel_customer_package(p_package uuid, p_cancel_future boolean default false)
returns int
language plpgsql volatile security definer set search_path = public
as $$
declare
  cp      customer_packages;
  v_now   timestamp;
  v_count int := 0;
begin
  select * into cp from customer_packages where id = p_package for update;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if coalesce(member_role_of(cp.business_id) in ('owner', 'reception'), false) = false then raise exception 'SEM_PERMISSAO'; end if;

  if p_cancel_future then
    select now() at time zone timezone into v_now from businesses where id = cp.business_id;
    update bookings b
       set status = 'cancelled'
     where b.customer_package_id = p_package
       and b.status in ('pending', 'confirmed')
       and (b.booking_date + b.start_time) > v_now;
    get diagnostics v_count = row_count;
  end if;

  update customer_packages
     set status = 'cancelled',
         auto_renew = false,                                            -- 72
         renewal_stopped_at = case when cp.auto_renew then now() else renewal_stopped_at end
   where id = p_package;
  return v_count;
end;
$$;
-- (assinatura igual: os grants da 37 continuam valendo)


-- =====================================================================
-- PARTE 4 — Renovar (interna: o gatilho e package_renew_now chamam)
-- Devolve o id do pacote novo, ou null quando não renova.
-- p_force (Renovar agora): não exige o ciclo completo; as datas novas partem
-- da última data da série ou de hoje, o que for maior, e repetem todas as
-- visitas da série (inclusive as canceladas).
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
  select count(*) into v_done
    from booking_items i
    join customer_package_items x on x.id = i.customer_package_item_id
    join bookings b on b.id = i.booking_id
   where x.customer_package_id = cp.id and b.status = 'completed';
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

revoke all on function package_renew_core(uuid, boolean) from public, anon, authenticated;

-- gatilho: só com o ciclo completo
create or replace function package_renew(p_old uuid)
returns uuid
language sql volatile security definer set search_path = public
as $$ select package_renew_core(p_old, false); $$;

revoke all on function package_renew(uuid) from public, anon, authenticated;


-- =====================================================================
-- PARTE 4b — "Renovar agora": ciclo que terminou sem todas as sessões
-- concluídas (vencido, ou sem sessão marcada e com saldo sobrando), ou
-- renovação que falhou. Matriz e recepção.
-- Erros: NAO_ENCONTRADO | SEM_PERMISSAO | PACOTE_CANCELADO | PLANO_PROFISSIONAL
--        RENOVACAO_DESLIGADA | RENOVACAO_PARADA | JA_RENOVADO | CICLO_EM_ANDAMENTO
--        MODELO_INATIVO | MODELO_INVALIDO
-- =====================================================================
create or replace function package_renew_now(p_package uuid)
returns uuid
language plpgsql volatile security definer set search_path = public
as $$
declare
  cp      customer_packages;
  v_today date;
  v_new   uuid;
  v_fail  text;
begin
  select * into cp from customer_packages where id = p_package for update;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if coalesce(member_role_of(cp.business_id) in ('owner', 'reception'), false) = false then raise exception 'SEM_PERMISSAO'; end if;
  if cp.status = 'cancelled' then raise exception 'PACOTE_CANCELADO'; end if;
  if not plan_allows(cp.business_id, 'profissional') then raise exception 'PLANO_PROFISSIONAL'; end if;
  if not coalesce((select package_auto_renew from businesses where id = cp.business_id), false) then
    raise exception 'RENOVACAO_DESLIGADA';
  end if;
  if not cp.auto_renew then raise exception 'RENOVACAO_PARADA'; end if;
  if exists (select 1 from customer_packages x where x.renewed_from = cp.id) then raise exception 'JA_RENOVADO'; end if;

  -- o ciclo não vai completar sozinho: vencido, ou nenhuma sessão marcada (pendente/confirmada)
  select (now() at time zone coalesce(timezone, 'America/Sao_Paulo'))::date into v_today
    from businesses where id = cp.business_id;
  if cp.renewal_failed is null
     and not (cp.expires_at is not null and cp.expires_at < v_today)
     and exists (select 1
                   from booking_items i
                   join customer_package_items x on x.id = i.customer_package_item_id
                   join bookings b on b.id = i.booking_id
                  where x.customer_package_id = cp.id and b.status in ('pending', 'confirmed')) then
    raise exception 'CICLO_EM_ANDAMENTO';
  end if;

  v_new := package_renew_core(cp.id, true);
  if v_new is null then
    select renewal_failed into v_fail from customer_packages where id = cp.id;
    raise exception '%', coalesce(v_fail, 'MODELO_INATIVO');
  end if;
  return v_new;
end;
$$;

revoke all on function package_renew_now(uuid) from public, anon;
grant execute on function package_renew_now(uuid) to authenticated;


-- =====================================================================
-- PARTE 5 — Desfazer a renovação (interna: só o gatilho chama)
-- 'desfeita' | 'mantida' | null (não havia renovação)
-- Mantém se o ciclo novo já tem: sessão concluída, pagamento, sessão
-- marcada à mão fora das séries da renovação, ou serviço dele usado como
-- adicional em outro agendamento.
-- =====================================================================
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

revoke all on function package_renew_undo(uuid) from public, anon, authenticated;


-- =====================================================================
-- PARTE 6 — Gatilho: concluir renova; sair de concluído desfaz
-- Vale para qualquer caminho (complete_booking, reopen_booking...).
-- =====================================================================
create or replace function booking_package_renewal()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_pkg uuid;
begin
  if new.status is not distinct from old.status then return null; end if;
  if new.status <> 'completed' and old.status <> 'completed' then return null; end if;

  for v_pkg in
    select distinct x.customer_package_id
      from booking_items i
      join customer_package_items x on x.id = i.customer_package_item_id
     where i.booking_id = new.id
    union
    select new.customer_package_id where new.customer_package_id is not null
  loop
    -- a renovação nunca derruba a conclusão/reabertura: erro fica anotado no pacote
    begin
      if new.status = 'completed' then
        perform package_renew(v_pkg);
      else
        perform package_renew_undo(v_pkg);
      end if;
    exception
      when others then
        update customer_packages
           set renewal_failed = case when new.status = 'completed' then 'ERRO' else renewal_failed end,
               renewal_note = coalesce(renewal_note, '{}'::jsonb)
                              || jsonb_build_object('error', left(sqlerrm, 300), 'error_at', now(),
                                                    'error_in', case when new.status = 'completed' then 'renovar' else 'desfazer' end)
         where id = v_pkg;
    end;
  end loop;
  return null;
end;
$$;

revoke all on function booking_package_renewal() from public, anon, authenticated;

drop trigger if exists trg_booking_package_renewal on bookings;
create trigger trg_booking_package_renewal
after update of status on bookings
for each row execute function booking_package_renewal();


-- =====================================================================
-- PARTE 7 — complete_booking (cópia da 68) + p_package_payments
-- p_package_payments [{method, amount}] (1 a 4): paga, no mesmo passo, o
-- pacote PENDENTE desta sessão (bookings.customer_package_id). Só matriz
-- e recepção (como register_package_payment); data = a do atendimento
-- (ou hoje, se ele for no futuro). Sem o parâmetro, nada muda.
-- Erros novos: PACOTE_SEM_PENDENCIA | SEM_PERMISSAO | PLANO_GRATIS | VALOR_ACIMA_DO_SALDO
-- =====================================================================
drop function if exists complete_booking(uuid, text, jsonb);

create or replace function complete_booking(
  p_booking uuid, p_method text default null, p_payments jsonb default null, p_package_payments jsonb default null
)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  bk       bookings;
  cp       customer_packages;
  c        customers;
  v_cash   boolean := false;
  v_charge numeric;
  v_later  boolean := false;
  v_total  numeric;
  v_id     uuid;
  v_res    jsonb;
  v_rem    numeric;
  v_first  uuid;
  v_date   date;
  e        jsonb;
begin
  select * into bk from bookings where id = p_booking for update;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if not can_manage_booking(bk.business_id, bk.professional_id) then raise exception 'SEM_PERMISSAO'; end if;
  if bk.status = 'completed' then raise exception 'JA_CONCLUIDO'; end if;
  if p_method is not null and p_method not in ('pix', 'dinheiro', 'credito', 'debito', 'pendente') then
    raise exception 'FORMA_INVALIDA';
  end if;
  if p_payments is not null and p_method is not null then raise exception 'DADOS_INVALIDOS'; end if;

  -- 72: confere o pacote ANTES de concluir (a conclusão pode renová-lo)
  if p_package_payments is not null then
    select * into cp from customer_packages where id = bk.customer_package_id for update;
    if not found or cp.payment_status is distinct from 'pending' or cp.status = 'cancelled' then
      raise exception 'PACOTE_SEM_PENDENCIA';
    end if;
    if coalesce(member_role_of(cp.business_id) in ('owner', 'reception'), false) = false then raise exception 'SEM_PERMISSAO'; end if;
    if access_tier(cp.business_id) <> 'completo' then raise exception 'PLANO_GRATIS'; end if;
  end if;

  update bookings set status = 'completed' where id = p_booking;

  v_charge := booking_charge(bk.id);

  if p_method = 'pendente' then
    -- 49: "Escolher depois" — sem lançamento, fica Pagamento pendente
    if v_charge > 0 and access_tier(bk.business_id) = 'completo' then
      perform set_config('genix.payment_edit', '1', true);
      update bookings set payment_status = 'pending' where id = bk.id;
      perform set_config('genix.payment_edit', '', true);
      v_later := true;
    end if;
    v_res := jsonb_build_object('ok', true, 'cash', false, 'pending', v_later);

  elsif p_payments is not null then
    -- 68: pagamento dividido (uma ou mais formas; pode ser parcial)
    if v_charge <= 0 or access_tier(bk.business_id) <> 'completo' then raise exception 'DADOS_INVALIDOS'; end if;
    v_total := payment_parts_total(p_payments);
    if v_total > v_charge then raise exception 'VALOR_ACIMA_DO_SALDO'; end if;
    if v_total < v_charge then
      perform set_config('genix.payment_edit', '1', true);
      update bookings set payment_status = 'pending' where id = bk.id;
      perform set_config('genix.payment_edit', '', true);
      v_later := true;
    end if;
    for e in select x from jsonb_array_elements(p_payments) x loop
      insert into cash_entries (business_id, booking_id, kind, category, method, description, amount, entry_date, created_by)
      values (bk.business_id, bk.id, 'income', 'atendimento', (e->>'method')::payment_method,
              bk.service_name || ' — ' || bk.customer_name, (e->>'amount')::numeric, bk.booking_date, auth.uid())
      returning id into v_id;
      insert into booking_events (booking_id, business_id, action, actor_id, actor_role, details)
      values (bk.id, bk.business_id, 'payment_registered', auth.uid(), coalesce(member_role_of(bk.business_id), 'sistema'),
              jsonb_build_object('amount', (e->>'amount')::numeric, 'method', e->>'method', 'entry_date', bk.booking_date,
                                 'cash_entry_id', v_id, 'source', 'conclusao'));
    end loop;
    v_res := jsonb_build_object('ok', true, 'cash', true, 'pending', v_later, 'remaining', v_charge - v_total);

  else
    -- uma forma, valor cheio (como sempre): só no plano pago, com valor > 0
    if p_method is not null and v_charge > 0 and access_tier(bk.business_id) = 'completo' then
      insert into cash_entries (business_id, booking_id, kind, category, method, description, amount, entry_date, created_by)
      values (bk.business_id, bk.id, 'income', 'atendimento', p_method::payment_method,
              bk.service_name || ' — ' || bk.customer_name, v_charge, bk.booking_date, auth.uid());
      v_cash := true;
    end if;
    v_res := jsonb_build_object('ok', true, 'cash', v_cash, 'pending', false);
  end if;

  -- 72: pagamento do pacote pendente (como register_package_payment, PARTE 8 da 68)
  if p_package_payments is not null then
    v_total := payment_parts_total(p_package_payments);
    select cp.price - coalesce(sum(amount), 0) into v_rem
      from cash_entries where customer_package_id = cp.id and kind = 'income';
    if v_total > v_rem then raise exception 'VALOR_ACIMA_DO_SALDO'; end if;
    select * into c from customers where id = cp.customer_id;
    v_date := least(bk.booking_date, (now() at time zone coalesce(
                (select timezone from businesses where id = cp.business_id), 'America/Sao_Paulo'))::date);
    for e in select x from jsonb_array_elements(p_package_payments) x loop
      insert into cash_entries (business_id, customer_package_id, kind, category, method, description, amount, entry_date, created_by)
      values (cp.business_id, cp.id, 'income', 'pacote', (e->>'method')::payment_method,
              'Pacote ' || cp.name || ' — ' || coalesce(c.name, 'cliente'), (e->>'amount')::numeric, v_date, auth.uid())
      returning id into v_id;
      v_first := coalesce(v_first, v_id);
    end loop;
    if cp.cash_entry_id is null then
      update customer_packages set cash_entry_id = v_first where id = cp.id;
    end if;
    v_res := v_res || jsonb_build_object('package_paid', v_total, 'package_remaining', v_rem - v_total);
  end if;

  return v_res::json;
end;
$$;

revoke all on function complete_booking(uuid, text, jsonb, jsonb) from public, anon;
grant execute on function complete_booking(uuid, text, jsonb, jsonb) to authenticated;


-- =====================================================================
-- PARTE 8 — Pacote pendente de uma sessão (só leitura, para o Concluir)
-- null = a sessão não é de pacote com pagamento pendente.
-- Quem vê: quem vê o agendamento. can_pay = matriz/recepção no plano pago.
-- =====================================================================
create or replace function booking_package_due(p_booking uuid)
returns json
language plpgsql stable security definer set search_path = public
as $$
declare
  bk     bookings;
  cp     customer_packages;
  v_role text;
begin
  select * into bk from bookings where id = p_booking;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  v_role := member_role_of(bk.business_id);
  if v_role is null
     or not (sees_whole_agenda(bk.business_id) or bk.professional_id = my_professional_id(bk.business_id)) then
    raise exception 'SEM_PERMISSAO';
  end if;
  if bk.customer_package_id is null then return null; end if;
  select * into cp from customer_packages where id = bk.customer_package_id;
  if not found or cp.payment_status is distinct from 'pending' or cp.status = 'cancelled' then return null; end if;
  return json_build_object(
    'package_id', cp.id, 'name', cp.name, 'cycle_n', cp.cycle_n, 'renewed', cp.renewed_from is not null,
    'total', cp.price, 'paid', cp.amount_paid, 'remaining', greatest(cp.price - cp.amount_paid, 0),
    'can_pay', v_role in ('owner', 'reception') and access_tier(bk.business_id) = 'completo');
end;
$$;

revoke all on function booking_package_due(uuid) from public, anon;
grant execute on function booking_package_due(uuid) to authenticated;

commit;


-- =====================================================================
-- REVERSÃO (só com autorização). Pacotes já renovados continuam valendo.
-- =====================================================================
-- begin;
-- drop trigger if exists trg_booking_package_renewal on bookings;
-- drop function if exists booking_package_renewal();
-- drop function if exists package_renew_undo(uuid);
-- drop function if exists package_renew_now(uuid);
-- drop function if exists package_renew(uuid);
-- drop function if exists package_renew_core(uuid, boolean);
-- drop function if exists booking_package_due(uuid);
-- drop function if exists set_package_auto_renew(uuid, boolean);
-- drop function if exists set_template_auto_renew(uuid, boolean);
-- drop function if exists save_package_settings(uuid, boolean);
-- -- complete_booking: rodar de novo a PARTE 6 da 68 (depois de
-- --   drop function if exists complete_booking(uuid, text, jsonb, jsonb);)
-- -- cancel_customer_package: rodar de novo a da 37 (PARTE 7)
-- drop index if exists uq_customer_packages_renewed_from;
-- alter table customer_packages drop constraint if exists customer_packages_cycle_n_valid;
-- alter table customer_packages drop column if exists renewal_failed;
-- alter table customer_packages drop column if exists renewal_note;
-- alter table customer_packages drop column if exists renewal_stopped_at;
-- alter table customer_packages drop column if exists renewed_from;
-- alter table customer_packages drop column if exists cycle_n;
-- alter table customer_packages drop column if exists auto_renew;
-- alter table package_templates drop column if exists auto_renew;
-- alter table businesses drop column if exists package_auto_renew;
-- commit;
