-- =====================================================================
-- 90 — Porte e pelagem OBRIGATÓRIOS no cadastro do pet (fase 6c, nicho pet)
--
-- O porte e a pelagem definem o valor e o tempo de cada serviço (88/89).
-- A tela já exige os dois (ficha do pet, Novo agendamento, Vender pacote,
-- vitrine); este gatilho é a mesma regra no banco (RLS/regras no banco são a
-- fonte da verdade):
--   - pet NOVO cadastrado por alguém logado (painel) sem porte ou sem tipo de
--     pelagem → erro PET_PORTE_OBRIGATORIO;
--   - EDITAR um pet não pode apagar um porte/pelagem que já existia.
-- Pets antigos sem porte/pelagem continuam valendo (arquivar, editar outros
-- campos, agendar pelo caminho antigo); a tela pede para completar.
-- Sem login (service role: vitrine, scripts) o gatilho não barra: a vitrine
-- já confere na server action e nunca derruba um agendamento.
-- Aditiva; reversão no final.
-- =====================================================================

create or replace function guard_pet_size_coat()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.size is null or new.coat_type is null or btrim(new.coat_type) = '' then
      raise exception 'PET_PORTE_OBRIGATORIO';
    end if;
  elsif (old.size is not null and new.size is null)
     or (old.coat_type is not null and (new.coat_type is null or btrim(new.coat_type) = '')) then
    raise exception 'PET_PORTE_OBRIGATORIO';
  end if;
  return new;
end;
$$;

revoke all on function guard_pet_size_coat() from public, anon, authenticated;

drop trigger if exists trg_guard_pet_size_coat on pets;
create trigger trg_guard_pet_size_coat
before insert or update of size, coat_type on pets
for each row execute function guard_pet_size_coat();

-- Conferência (só leitura): pets ativos sem porte ou pelagem, por espaço
-- select b.name, count(*) from pets p join businesses b on b.id = p.business_id
--  where p.active and (p.size is null or p.coat_type is null) group by 1;

-- =====================================================================
-- REVERSÃO
-- =====================================================================
-- drop trigger if exists trg_guard_pet_size_coat on pets;
-- drop function if exists guard_pet_size_coat();
