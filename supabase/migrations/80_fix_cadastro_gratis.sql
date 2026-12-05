-- =====================================================================
-- GENIX AGENDA — 80: correção do cadastro da 79b (URGENTE)
-- Rode o arquivo inteiro no SQL Editor JÁ (não depende de deploy).
-- Só troca 2 funções; não mexe em dados. Pode rodar de novo sem erro.
--
-- Problema: a 79b gravava trial_ends_at = null no cadastro, mas a coluna
-- é NOT NULL (05). Todo cadastro novo falhava com "Sua conta foi criada,
-- mas o espaço não". Quem tentou já tem o login: depois desta correção é só
-- tocar em "Concluir cadastro" (ou entrar de novo) que o espaço é criado.
--
-- Correção:
--   • create_business_for_user grava trial_ends_at = now() (teste "vencido
--     na hora"; status 'expired' = Grátis), como no plano aprovado;
--   • trial_available deixa de exigir trial_ends_at null: a conta nova é a
--     única com status 'expired' (as antigas ficam 'trialing' depois do teste),
--     sem trial_started_at, sem assinatura no Asaas e sem plano.
-- Reversão: não há o que reverter (voltar à 79b quebra o cadastro de novo).
-- =====================================================================

begin;

create or replace function trial_available(bid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select active_plan_grant(bid) is null
     and exists (
       select 1 from subscriptions s
        where s.business_id = bid
          and s.status = 'expired'              -- 79b/80: conta nova nasce no Grátis
          and s.trial_started_at is null        -- nunca começou o teste pelo botão
          and s.asaas_subscription_id is null   -- nunca assinou
          and s.plan_id is null
     );
$$;
revoke all on function trial_available(uuid) from public, anon;
grant execute on function trial_available(uuid) to authenticated, service_role;

create or replace function create_business_for_user(
  p_owner_name    text,
  p_business_name text,
  p_segment       business_segment,
  p_whatsapp      text,
  p_slug_base     text,
  p_niche         text default null
)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_wa    text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  v_base  text := left(regexp_replace(lower(coalesce(p_slug_base, '')), '[^a-z0-9-]', '', 'g'), 34);
  v_slug  text;
  v_n     int := 1;
  v_biz   uuid;
  v_niche text;
begin
  if v_uid is null then raise exception 'NAO_AUTENTICADO'; end if;
  if exists (select 1 from business_members where user_id = v_uid) then
    raise exception 'JA_POSSUI_ESPACO';
  end if;
  if char_length(trim(coalesce(p_owner_name, ''))) < 2
     or char_length(trim(coalesce(p_business_name, ''))) < 2
     or char_length(v_wa) not between 10 and 11 then
    raise exception 'DADOS_INVALIDOS';
  end if;

  -- nicho só vale se existir, estiver ativo e for do mesmo segmento
  select id into v_niche from niches where id = p_niche and active and segment = p_segment;

  v_base := trim(both '-' from v_base);
  if char_length(v_base) < 3 or slug_is_reserved(v_base) then   -- 62: lista única
    v_base := 'espaco-' || substr(replace(v_uid::text, '-', ''), 1, 6);
  end if;
  v_slug := v_base;
  while exists (select 1 from businesses where slug = v_slug) loop
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n;
  end loop;

  insert into businesses (owner_id, owner_name, slug, name, segment, subcategory, phone, whatsapp,
                          whatsapp_message, terms_accepted_at, hero_image)
  values (v_uid, trim(p_owner_name), v_slug, trim(p_business_name), p_segment, v_niche,
          '(' || left(v_wa, 2) || ') ' || substr(v_wa, 3, char_length(v_wa) - 6) || '-' || right(v_wa, 4),
          '55' || v_wa,
          'Olá! Vim pela sua vitrine e gostaria de agendar um horário.',
          now(), null)
  returning id into v_biz;

  update professionals set name = trim(p_owner_name)
   where business_id = v_biz and user_id = v_uid;

  -- 79: nasce no Grátis por 90 dias, sem teste (trial_ends_at = agora); o teste começa pelo botão
  insert into subscriptions (business_id, status, trial_ends_at, free_ends_at)
  values (v_biz, 'expired', now(), now() + interval '90 days');   -- 80: trial_ends_at é NOT NULL

  return json_build_object('business_id', v_biz, 'slug', v_slug);
end;
$$;

revoke all on function create_business_for_user(text, text, business_segment, text, text, text) from public, anon;
grant execute on function create_business_for_user(text, text, business_segment, text, text, text) to authenticated;

commit;


-- =====================================================================
-- CONFERÊNCIA (depois)
-- =====================================================================
-- -- 1) o insert novo: deve mostrar "now()" no lugar do null
-- select position('''expired'', now(), now()' in prosrc) > 0 as corrigido
--   from pg_proc where proname = 'create_business_for_user';
-- -- 2) contas que já existem continuam sem o botão (todas false)
-- select b.slug, trial_available(b.id) as pode_testar
--   from businesses b where not coalesce(b.is_demo, false) order by b.slug;
-- -- 3) depois de concluir um cadastro novo: status expired, fim_teste = hoje,
-- --    fim_gratis = hoje + 90, pode_testar = true
-- select b.slug, s.status, s.trial_ends_at, s.free_ends_at, trial_available(b.id) as pode_testar
--   from businesses b join subscriptions s on s.business_id = b.id
--  order by b.created_at desc limit 3;
-- =====================================================================
