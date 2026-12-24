-- =====================================================================
-- GENIX AGENDA — 106: 7 dias grátis direto no plano Equipe, com a Nix Assistente
-- Rode o arquivo inteiro no SQL Editor e faça o merge do PR LOGO EM SEGUIDA (o site e o
-- banco precisam dizer o mesmo prazo). Tudo em begin/commit; pode rodar de novo sem erro.
--
-- Regra (Leonardo, 24/12/2026, substitui os 21 dias em 3 etapas da 97):
--   • cadastro novo: 7 dias no teste do EQUIPE desde o cadastro, com tudo liberado e a
--     Nix Assistente (10 pedidos por dia, como a 98 já deixou). Depois, só consulta;
--   • contas que já existem NÃO mudam: nenhuma linha é alterada. O relógio da 97
--     (teste-equipe-agendado) continua, para contas criadas na regra anterior.
-- O que faz: troca só a função create_business_for_user (corpo da 97; muda o insert
-- em subscriptions). Reversão comentada no final.
-- =====================================================================

begin;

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

  -- 106: nasce no teste do Equipe por 7 dias (Nix Assistente desde o cadastro); o teste e o
  -- período grátis terminam juntos e, sem assinatura, o painel fica só para consulta
  insert into subscriptions (business_id, status, trial_plan, trial_started_at, trial_ends_at, free_ends_at)
  values (v_biz, 'trialing', 'equipe', now(), now() + interval '7 days', now() + interval '7 days');

  return json_build_object('business_id', v_biz, 'slug', v_slug);
end;
$$;

revoke all on function create_business_for_user(text, text, business_segment, text, text, text) from public, anon;
grant execute on function create_business_for_user(text, text, business_segment, text, text, text) to authenticated;

commit;


-- =====================================================================
-- CONFERÊNCIA — rode DEPOIS
-- =====================================================================
-- 1) A função nova está no banco (esperado: true):
-- select pg_get_functiondef('create_business_for_user(text,text,business_segment,text,text,text)'::regprocedure)
--        like '%106: nasce no teste do Equipe%' as ok;
--
-- 2) Depois de criar uma conta de teste sua. Esperado: trialing, equipe, 7 dias nas duas datas,
--    tipo = equipe, nivel_nix = assistente, pedidos_dia = 10, pode_testar = false:
-- select b.slug, s.status, s.trial_plan, s.trial_ends_at, s.free_ends_at, plan_kind(b.id) as tipo,
--        nix_level(b.id) as nivel_nix, nix_daily_limit(b.id) as pedidos_dia, trial_available(b.id) as pode_testar
--   from businesses b join subscriptions s on s.business_id = b.id
--  order by b.created_at desc limit 1;


-- =====================================================================
-- REVERSÃO: volta o cadastro para os 21 dias da 97 (contas já criadas ficam com as datas delas)
-- =====================================================================
-- Rode de novo só a função create_business_for_user da PARTE 4 da 97 (com o revoke e o grant).
