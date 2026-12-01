-- =====================================================================
-- GENIX AGENDA — 73: editar pacote VENDIDO direto da ficha do cliente
--
-- Matriz e recepção (as mesmas que vendem/cancelam), Profissional e Equipe:
--   • sessões por serviço: entre o reservado/usado (pendente, confirmado ou
--     concluído) e 100; total até 100. Só os serviços que o pacote já tem.
--   • preço: nunca abaixo do JÁ PAGO = soma das entradas do caixa ligadas ao
--     pacote (cash_entries.customer_package_id e customer_packages.cash_entry_id).
--     Pago na hora (payment_status null) conta igual. Pago não cobre o preço
--     novo → Pagamento pendente com a DIFERENÇA; cobre → pago. amount_paid é
--     acertado junto. O caixa não muda (nada lançado nem apagado).
--     O rateio por serviço (value_total) é refeito na mesma proporção da venda.
--   • pet (banho e tosa): troca o pet do pacote e das sessões ainda não
--     concluídas; as concluídas mantêm o pet.
--   • renovação: set_package_auto_renew (72), sem mudança.
-- Se a edição deixar o ciclo completo (concluídas = total) e o pacote renova
-- sozinho, a renovação acontece na hora, com a mesma proteção da 72 (erro
-- anotado no pacote, a edição não falha).
-- Histórico: customer_package_events (1 linha por edição com antes/depois).
--
-- Só acrescenta. Todo DELETE/UPDATE com WHERE (pg-safeupdate).
-- Rode inteira de uma vez, ANTES do merge. Reversão no final.
-- =====================================================================

begin;


-- =====================================================================
-- PARTE 1 — Histórico das edições
-- =====================================================================
create table if not exists customer_package_events (
  id                  uuid primary key default gen_random_uuid(),
  customer_package_id uuid not null references customer_packages(id) on delete cascade,
  business_id         uuid not null references businesses(id) on delete cascade,
  actor_id            uuid references auth.users(id) on delete set null,
  actor_role          text,
  actor_name          text,
  action              text not null check (action in ('edited')),
  details             jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now()
);

create index if not exists idx_customer_package_events_pkg
  on customer_package_events (customer_package_id, created_at desc);

alter table customer_package_events enable row level security;
drop policy if exists "ve historico do pacote" on customer_package_events;
create policy "ve historico do pacote" on customer_package_events
  for select to authenticated
  using (exists (select 1 from customer_packages cp
                  where cp.id = customer_package_id and can_see_customer(cp.customer_id, cp.business_id)));
revoke all on customer_package_events from anon;
revoke insert, update, delete on customer_package_events from authenticated;
-- escrita só pelas funções abaixo (sem política de insert/update/delete)

-- nome de quem editou (guardado no evento: o histórico mostra mesmo se o acesso sair)
create or replace function package_actor_name(p_business uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select coalesce(nullif(trim(m.display_name), ''), nullif(trim(u.raw_user_meta_data->>'full_name'), ''))
    from business_members m
    left join auth.users u on u.id = m.user_id
   where m.business_id = p_business and m.user_id = auth.uid();
$$;

revoke all on function package_actor_name(uuid) from public, anon, authenticated;

-- já pago = entradas do caixa ligadas ao pacote (inclusive a da venda paga na hora)
create or replace function package_paid_total(p_package uuid)
returns numeric
language sql stable security definer set search_path = public
as $$
  select coalesce(sum(ce.amount), 0)
    from cash_entries ce
   where ce.kind = 'income'
     and (ce.customer_package_id = p_package
          or ce.id = (select cp.cash_entry_id from customer_packages cp where cp.id = p_package));
$$;

revoke all on function package_paid_total(uuid) from public, anon, authenticated;


-- =====================================================================
-- PARTE 2 — Editar sessões por serviço e preço
-- p_items = [{"item_id": uuid, "sessions": int}] (só os que mudam, ou todos)
-- p_price = null mantém o preço.
-- Devolve {changed, price, paid, remaining, payment_status, renewed}
-- Erros: NAO_ENCONTRADO | SEM_PERMISSAO | PLANO_PROFISSIONAL | PACOTE_CANCELADO
--        DADOS_INVALIDOS | SESSOES_INVALIDAS | SESSOES_ABAIXO_DO_USADO
--        PRECO_INVALIDO | PRECO_ABAIXO_DO_PAGO
-- =====================================================================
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
  select count(*) into v_done
    from booking_items i
    join customer_package_items xi on xi.id = i.customer_package_item_id
    join bookings b on b.id = i.booking_id
   where xi.customer_package_id = cp.id and b.status = 'completed';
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

revoke all on function edit_customer_package(uuid, numeric, jsonb) from public, anon;
grant execute on function edit_customer_package(uuid, numeric, jsonb) to authenticated;


-- =====================================================================
-- PARTE 3 — Trocar o pet do pacote (banho e tosa)
-- Sessões pendentes/confirmadas passam para o pet novo; concluídas mantêm.
-- O gatilho da 64 recusa pet de outro tutor ou de outro espaço.
-- Devolve quantas sessões mudaram. Erros: NAO_ENCONTRADO | SEM_PERMISSAO |
-- PLANO_PROFISSIONAL | PACOTE_CANCELADO
-- =====================================================================
create or replace function change_package_pet(p_package uuid, p_pet uuid)
returns int
language plpgsql volatile security definer set search_path = public
as $$
declare
  cp     customer_packages;
  v_role text;
  v_n    int := 0;
begin
  select * into cp from customer_packages where id = p_package for update;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  v_role := member_role_of(cp.business_id);
  if coalesce(v_role in ('owner', 'reception'), false) = false then raise exception 'SEM_PERMISSAO'; end if;
  if not plan_allows(cp.business_id, 'profissional') then raise exception 'PLANO_PROFISSIONAL'; end if;
  if cp.status = 'cancelled' then raise exception 'PACOTE_CANCELADO'; end if;
  if p_pet is not distinct from cp.pet_id then return 0; end if;

  update customer_packages set pet_id = p_pet where id = cp.id;

  update bookings b set pet_id = p_pet
   where b.customer_package_id = cp.id
     and b.business_id = cp.business_id
     and b.status in ('pending', 'confirmed')
     and b.pet_id is distinct from p_pet;
  get diagnostics v_n = row_count;

  insert into customer_package_events (customer_package_id, business_id, actor_id, actor_role, actor_name, action, details)
  values (cp.id, cp.business_id, auth.uid(), v_role, package_actor_name(cp.business_id), 'edited',
          jsonb_build_object('pet', jsonb_build_object('from', cp.pet_id, 'to', p_pet), 'bookings', v_n));
  return v_n;
end;
$$;

revoke all on function change_package_pet(uuid, uuid) from public, anon;
grant execute on function change_package_pet(uuid, uuid) to authenticated;

commit;


-- =====================================================================
-- REVERSÃO (só com autorização). Edições já feitas continuam valendo.
-- =====================================================================
-- begin;
-- drop function if exists change_package_pet(uuid, uuid);
-- drop function if exists edit_customer_package(uuid, numeric, jsonb);
-- drop function if exists package_paid_total(uuid);
-- drop function if exists package_actor_name(uuid);
-- drop table if exists customer_package_events;   -- (os revokes saem junto com a tabela)
-- commit;
