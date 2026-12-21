-- =====================================================================
-- 104 — Nix atendente: pedido da Nix no Básico (cartão de visita)
-- A trava da 59b (guard_online_booking_plan) recusa todo agendamento
-- 'online' sem vitrine de agendamento (Grátis/Básico). Com o adicional
-- Nix atendente (103), o pedido montado pela Nix (via_nix = true) pode
-- entrar mesmo no cartão de visita, sempre aguardando, desde que a Nix
-- atendente do espaço não esteja desligada. O resto não muda.
-- Aditiva e reversível (REVERTER no fim). Rodar ANTES do merge.
-- =====================================================================
begin;

create or replace function guard_online_booking_plan()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.source = 'online'
     and not vitrine_online_allowed(new.business_id)
     and not (coalesce(new.via_nix, false) and nix_atendente_state(new.business_id) <> 'desligado') then
    raise exception 'AGENDA_INDISPONIVEL';
  end if;
  return new;
end;
$$;

commit;

-- =====================================================================
-- CONFERIR (depois de rodar)
-- =====================================================================
-- select pg_get_functiondef('guard_online_booking_plan()'::regprocedure);   -- com o trecho via_nix

-- =====================================================================
-- REVERTER (volta ao corpo da 59b)
-- =====================================================================
-- create or replace function guard_online_booking_plan()
-- returns trigger
-- language plpgsql security definer set search_path = public
-- as $$
-- begin
--   if new.source = 'online' and not vitrine_online_allowed(new.business_id) then
--     raise exception 'AGENDA_INDISPONIVEL';
--   end if;
--   return new;
-- end;
-- $$;
