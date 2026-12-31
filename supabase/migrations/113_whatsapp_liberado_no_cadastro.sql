-- =====================================================================
-- 113 — WhatsApp automático já liberado no cadastro
--
-- Antes: todo espaço novo esperava a Genix ligar “Liberado para este
-- espaço” em /genix → WhatsApp. Agora o espaço nasce liberado
-- (whatsapp_instances.genix_enabled = true), por gatilho em businesses.
--
-- Liberado NÃO é enviando. Para sair mensagem continua sendo preciso:
--   plano Profissional ou Equipe (ou os 7 dias grátis), número conectado
--   pelo QR Code e a matriz ligar o envio aceitando o aviso de risco.
-- A Genix continua podendo bloquear um espaço em /genix → WhatsApp.
--
-- Só vale para contas NOVAS. As que já existem não mudam (bloco opcional
-- no final). Demonstração não entra. Aditiva; rodar inteira, ANTES do merge.
-- =====================================================================

begin;

create or replace function whatsapp_release_on_signup()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  -- sem provider: a conexão pelo QR grava o que estiver em WHATSAPP_PROVIDER
  insert into whatsapp_instances (business_id, genix_enabled)
  values (new.id, true)
  on conflict (business_id) do nothing;
  return new;
end;
$$;

revoke all on function whatsapp_release_on_signup() from public, anon, authenticated;

drop trigger if exists trg_business_whatsapp_release on businesses;
create trigger trg_business_whatsapp_release
after insert on businesses
for each row when (not coalesce(new.is_demo, false))
execute function whatsapp_release_on_signup();

commit;

-- =====================================================================
-- CONFERÊNCIA (deve devolver 1 linha)
-- =====================================================================
-- select tgname from pg_trigger where tgname = 'trg_business_whatsapp_release';

-- =====================================================================
-- OPCIONAL (não roda junto): liberar também as contas que já existem.
-- Atenção: libera inclusive um espaço que a Genix tenha bloqueado à mão.
-- =====================================================================
-- insert into whatsapp_instances (business_id, genix_enabled)
-- select id, true from businesses where not coalesce(is_demo, false)
-- on conflict (business_id) do update set genix_enabled = true
--   where not whatsapp_instances.genix_enabled;

-- =====================================================================
-- REVERSÃO (não roda junto; os espaços já liberados continuam liberados)
-- =====================================================================
-- drop trigger if exists trg_business_whatsapp_release on businesses;
-- drop function if exists whatsapp_release_on_signup();
