-- =====================================================================
-- 84 — Tipo de tosa no serviço (banho e tosa)
--
-- Pedido (08/12/2026): a Agenda mostra a tesoura nos atendimentos com tosa,
-- separando tosa COMPLETA de tosa HIGIÊNICA.
--
--   * services.grooming: null (sem tosa) | 'higienica' | 'completa'.
--     Marcado no cadastro do serviço (só no nicho pet). A escrita segue a
--     RLS de services de sempre (só a matriz).
--   * O agendamento “tem tosa” pela leitura dos itens (booking_items →
--     services.grooming): completa > higiênica. Nada novo em bookings.
--   * Marcação automática (aprovada pelo Leonardo): só espaços do nicho pet,
--     só serviços comuns (kind = 'servico') ainda sem marca e com “tosa” no
--     nome; “higi” no nome = higiênica, senão completa.
--     Ex.: “Banho + tosa higiênica” → higiênica; “Banho e tosa” → completa.
--     Depois a matriz confere em Serviços.
--
-- Aditiva; reversão comentada no final.
-- =====================================================================

begin;

alter table services add column if not exists grooming text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'services_grooming_valid') then
    alter table services add constraint services_grooming_valid
      check (grooming is null or grooming in ('higienica', 'completa'));
  end if;
end $$;

comment on column services.grooming is
  '84: tipo de tosa do serviço (banho e tosa): null | higienica | completa';

-- marcação automática pelo nome (só nicho pet, só quem ainda não tem marca)
update services s
   set grooming = case when s.name ilike '%higi%' then 'higienica' else 'completa' end
  from businesses b
 where b.id = s.business_id
   and b.subcategory = 'pet'
   and s.kind = 'servico'
   and s.grooming is null
   and s.name ilike '%tosa%';

commit;


-- =====================================================================
-- Conferência (depois do commit): serviços marcados por espaço
-- =====================================================================
-- select b.name as espaco, s.name as servico, s.grooming
--   from services s join businesses b on b.id = s.business_id
--  where s.grooming is not null
--  order by b.name, s.name;


-- =====================================================================
-- REVERSÃO
-- =====================================================================
-- begin;
-- alter table services drop constraint if exists services_grooming_valid;
-- alter table services drop column if exists grooming;
-- commit;
