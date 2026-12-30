-- =====================================================================
-- 112 — Pagamentos pendentes por tutor (nicho pet)
--
-- business_open_items(espaço): tudo o que está em aberto no espaço, por
--   cliente, com o nome do pet: atendimentos, pacotes e leva e traz avulso.
--   A regra do que está em aberto continua única: customer_open_items (108),
--   a mesma da ficha. Aqui só se escolhe de quais clientes ler.
--   Atendimento pendente sem cliente ligado também entra (customer_id nulo).
--
-- Só leitura (matriz, recepção e demo). Não muda dados, tabelas nem funções
-- que já existem. Aditiva; reversão no final. Rodar inteira, ANTES do merge
-- (sem ela a tela usa a lista antiga, sem o leva e traz).
-- =====================================================================

begin;

create or replace function business_open_items(p_business uuid)
returns table (
  customer_id            uuid,
  customer_name          text,
  customer_phone         text,
  customer_phone_country text,
  kind                   text,      -- booking | package | transport
  id                     uuid,
  ref_date               date,
  description            text,
  pet_name               text,
  total                  numeric,
  paid                   numeric,
  balance                numeric
)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
begin
  if coalesce(member_role_of(p_business) in ('owner', 'reception', 'viewer'), false) = false then
    raise exception 'SEM_PERMISSAO';
  end if;

  return query
  with who as (
    select b.customer_id as cid
      from bookings b
     where b.business_id = p_business and b.status = 'completed' and b.customer_id is not null
       and (b.payment_status = 'pending'
            or (coalesce(b.transport_fee, 0) > 0 and not b.transport_in_package
                and booking_transport_due(b.id) - booking_transport_paid(b.id) > 0))
    union
    select cp.customer_id
      from customer_packages cp
     where cp.business_id = p_business and cp.payment_status = 'pending' and cp.status <> 'cancelled'
  )
  select c.id, c.name, c.phone, c.phone_country,
         o.kind, o.id, o.ref_date, o.description, o.pet_name, o.total, o.paid, o.balance
    from who
    join customers c on c.id = who.cid and c.business_id = p_business
    cross join lateral customer_open_items(c.id) o
  union all
  select null::uuid, b.customer_name, b.customer_phone, b.customer_phone_country,
         'booking'::text, b.id, b.booking_date, b.service_name, null::text,
         booking_charge(b.id), b.amount_paid, greatest(booking_charge(b.id) - b.amount_paid, 0)
    from bookings b
   where b.business_id = p_business and b.customer_id is null
     and b.status = 'completed' and b.payment_status = 'pending'
     and booking_charge(b.id) - b.amount_paid > 0
   order by 7, 2;
end;
$$;

revoke all on function business_open_items(uuid) from public, anon;
grant execute on function business_open_items(uuid) to authenticated;

commit;

-- =====================================================================
-- REVERSÃO (não roda junto)
-- =====================================================================
-- drop function if exists business_open_items(uuid);
