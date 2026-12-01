-- =====================================================================
-- 76 — Preço por porte/pelagem do pet no agendamento
--
-- Bug: get_pet_service_price (71) não era aplicado em nenhum agendamento.
-- Os itens nasciam com o preço base do serviço, mesmo com o pet escolhido.
--
-- Agora o agendamento com pet tem o preço de cada serviço refeito pelo
-- banco (vale para todo caminho que grava agendamento: manual, sobreposto,
-- recorrência, datas fixas de pacote, renovação, vitrine, adicional, troca
-- de serviço, troca do pet do pacote):
--   * serviço comum: get_pet_service_price(serviço, pet).price, SÓ quando há
--     preço por porte para o pet (source <> 'base': porte+pelagem > porte);
--   * combo: SÓ se algum serviço dele tiver preço por porte para o pet:
--     preço especial do combo × (soma dos preços do pet ÷ soma dos preços
--     base dos serviços), dividido na proporção dos preços do pet.
--   * sem preço por porte (source = 'base'): o item fica como está. Nunca
--     volta ao preço ATUAL do serviço (preserva ajuste manual e agendamento
--     antigo de serviço que mudou de preço). Tabela vazia = a 76 não muda nada.
--     Efeito colateral: trocar de um pet COM preço por porte para um SEM
--     mantém o preço do anterior (o item não guarda o preço original).
-- Depois, recalc_booking refaz total e desconto.
--
-- Quando: AFTER UPDATE OF pet_id em bookings e AFTER INSERT em booking_items
-- (os itens nascem depois do agendamento). Só pending/confirmed: atendimento
-- concluído ou cancelado nunca muda de preço. Sem pet = nada muda (demais
-- nichos intactos).
-- A DURAÇÃO por porte (service_pet_prices.duration_min) NÃO é aplicada
-- aqui: mudaria o fim do horário depois de conferido o conflito.
--
-- Aditiva; reversão comentada no final.
-- =====================================================================

begin;

-- =====================================================================
-- PARTE 1 — Reprecificar os itens de um agendamento pelo pet
-- =====================================================================
create or replace function apply_pet_prices(p_booking uuid)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  bk      bookings;
  g       record;
  r       record;
  v_n     int;
  v_base  numeric;
  v_pet   numeric;
  v_i     int;
  v_acc   numeric;
  v_total numeric;
  v_price numeric;
  v_changed boolean := false;
begin
  select * into bk from bookings where id = p_booking;
  if not found or bk.pet_id is null or bk.status not in ('pending', 'confirmed') then return; end if;

  -- serviços comuns (fora de combo): só quando há preço por porte (source <> 'base').
  -- Sem preço por porte o item fica como está (nunca volta ao preço ATUAL do serviço:
  -- preservaria ajuste manual e agendamento antigo de serviço que mudou de preço).
  with novo as (
    select i.id, pp.price, pp.source
      from booking_items i
      cross join lateral get_pet_service_price(i.service_id, bk.pet_id) pp
     where i.booking_id = p_booking and i.combo_group is null and i.service_id is not null
  )
  update booking_items i
     set price = n.price
    from novo n
   where i.id = n.id and n.source <> 'base' and n.price is not null and i.price is distinct from n.price;
  if found then v_changed := true; end if;

  -- combos: preço do combo na proporção dos preços do pet
  for g in
    select i.combo_group, i.combo_id
      from booking_items i
     where i.booking_id = p_booking and i.combo_group is not null
     group by i.combo_group, i.combo_id
  loop
    -- só refaz o combo se algum serviço dele tiver preço por porte para este pet
    if not exists (
      select 1 from booking_items i
       cross join lateral get_pet_service_price(i.service_id, bk.pet_id) pp
       where i.booking_id = p_booking and i.combo_group = g.combo_group and pp.source <> 'base'
    ) then
      continue;
    end if;

    select coalesce(sum(s.price), 0),
           coalesce(sum((select pp.price from get_pet_service_price(i.service_id, bk.pet_id) pp)), 0),
           count(*)
      into v_base, v_pet, v_n
      from booking_items i join services s on s.id = i.service_id
     where i.booking_id = p_booking and i.combo_group = g.combo_group;
    select price into v_total from services where id = g.combo_id;
    if v_total is null or v_n = 0 then continue; end if;
    if v_base > 0 then v_total := round(v_total * v_pet / v_base, 2); end if;

    v_i := 0; v_acc := 0;
    for r in
      select i.id, i.price as old_price,
             (select pp.price from get_pet_service_price(i.service_id, bk.pet_id) pp) as pet_price,
             sum((select pp.price from get_pet_service_price(i.service_id, bk.pet_id) pp)) over () as pet_sum
        from booking_items i
       where i.booking_id = p_booking and i.combo_group = g.combo_group
       order by i.position
    loop
      v_i := v_i + 1;
      v_price := case
                   when v_i = v_n then v_total - v_acc
                   when r.pet_sum > 0 then round(v_total * r.pet_price / r.pet_sum, 2)
                   else round(v_total / v_n, 2)
                 end;
      v_price := greatest(v_price, 0);
      v_acc := v_acc + v_price;
      if r.old_price is distinct from v_price then
        update booking_items set price = v_price where id = r.id;
        v_changed := true;
      end if;
    end loop;
  end loop;

  if v_changed then perform recalc_booking(p_booking); end if;
end;
$$;

revoke all on function apply_pet_prices(uuid) from public, anon, authenticated;


-- =====================================================================
-- PARTE 2 — Gatilhos
-- =====================================================================
create or replace function trg_booking_pet_price()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.pet_id is not null and new.pet_id is distinct from old.pet_id then
    perform apply_pet_prices(new.id);
  end if;
  return null;
end;
$$;

drop trigger if exists trg_zz_booking_pet_price on bookings;
create trigger trg_zz_booking_pet_price
after update of pet_id on bookings
for each row execute function trg_booking_pet_price();

create or replace function trg_booking_item_pet_price()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if exists (select 1 from bookings b where b.id = new.booking_id and b.pet_id is not null) then
    perform apply_pet_prices(new.booking_id);
  end if;
  return null;
end;
$$;

drop trigger if exists trg_zz_booking_item_pet_price on booking_items;
create trigger trg_zz_booking_item_pet_price
after insert on booking_items
for each row execute function trg_booking_item_pet_price();

revoke all on function trg_booking_pet_price(), trg_booking_item_pet_price() from public, anon, authenticated;

commit;


-- =====================================================================
-- Conferência (depois do commit): agendamentos futuros com pet cujo preço
-- ainda está no base (rodam o acerto abaixo, se quiser corrigir os já criados)
-- =====================================================================
-- select b.id, b.booking_date, b.service_name, b.price
--   from bookings b
--  where b.pet_id is not null and b.status in ('pending', 'confirmed')
--    and b.booking_date >= current_date;
--
-- Acerto opcional dos já criados (só futuros, pending/confirmed):
-- select apply_pet_prices(b.id) from bookings b
--  where b.pet_id is not null and b.status in ('pending', 'confirmed')
--    and b.booking_date >= current_date;


-- =====================================================================
-- REVERSÃO (preços já refeitos continuam como estão)
-- =====================================================================
-- begin;
-- drop trigger if exists trg_zz_booking_item_pet_price on booking_items;
-- drop trigger if exists trg_zz_booking_pet_price on bookings;
-- drop function if exists trg_booking_item_pet_price();
-- drop function if exists trg_booking_pet_price();
-- drop function if exists apply_pet_prices(uuid);
-- commit;
