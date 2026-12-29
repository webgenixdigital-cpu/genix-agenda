-- =====================================================================
-- GENIX AGENDA — 109: Agente do WhatsApp (textos prontos por espaço)
--
-- Configurações → Agente do WhatsApp monta, com os dados do próprio espaço
-- (serviços, preços, horários, equipe, link), os textos que a matriz cola no
-- agente de IA do aplicativo WhatsApp Business. Aqui fica só o que o sistema
-- não sabe (pagamento, cancelamento, tom, perguntas extras) e o que já foi
-- colado, para a tela avisar quando um texto mudou.
--
-- • 1 linha por espaço. A matriz grava; matriz e demonstração leem.
-- • Nenhum dado de cliente é guardado.
--
-- Só acrescenta. Rode inteira de uma vez, ANTES do merge. Reversão no final.
-- =====================================================================

begin;

create table if not exists whatsapp_agent_profiles (
  business_id uuid primary key references businesses(id) on delete cascade,
  answers     jsonb not null default '{}'::jsonb
              check (jsonb_typeof(answers) = 'object' and octet_length(answers::text) <= 60000),
  -- chave do texto → resumo (hash) do que foi colado
  pasted      jsonb not null default '{}'::jsonb
              check (jsonb_typeof(pasted) = 'object' and octet_length(pasted::text) <= 40000),
  updated_at  timestamptz not null default now()
);

drop trigger if exists trg_whatsapp_agent_profiles_updated on whatsapp_agent_profiles;
create trigger trg_whatsapp_agent_profiles_updated before update on whatsapp_agent_profiles
for each row execute function set_updated_at();

alter table whatsapp_agent_profiles enable row level security;

drop policy if exists "matriz e demo leem o agente" on whatsapp_agent_profiles;
create policy "matriz e demo leem o agente" on whatsapp_agent_profiles
  for select to authenticated using (coalesce(member_role_of(business_id)::text in ('owner', 'viewer'), false));

drop policy if exists "matriz cria o agente" on whatsapp_agent_profiles;
create policy "matriz cria o agente" on whatsapp_agent_profiles
  for insert to authenticated with check (coalesce(member_role_of(business_id)::text = 'owner', false));

drop policy if exists "matriz altera o agente" on whatsapp_agent_profiles;
create policy "matriz altera o agente" on whatsapp_agent_profiles
  for update to authenticated
  using (coalesce(member_role_of(business_id)::text = 'owner', false))
  with check (coalesce(member_role_of(business_id)::text = 'owner', false));

revoke all on whatsapp_agent_profiles from public, anon, authenticated;
grant select, insert, update on whatsapp_agent_profiles to authenticated;

commit;

-- REVERSÃO:
-- drop table if exists whatsapp_agent_profiles;
