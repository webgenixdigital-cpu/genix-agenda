-- =====================================================================
-- GENIX AGENDA — 79: Grátis de 90 dias + botão do teste (PARTE B)
-- ⚠️ Rodar DEPOIS do deploy do código novo (e depois da 79a).
-- ⚠️ Ela TIRA acesso: o Grátis fica sem link público (página neutra) e as
--    contas novas deixam de ganhar o teste automático. Rode logo depois do
--    deploy: até ela rodar, o cadastro ainda dá os 15 dias automáticos.
-- Pode rodar de novo sem erro (a PARTE 3 só ESTENDE datas). Tudo em begin/commit.
--
-- O que faz:
--   1. link público (/v/slug e subdomínio) só a partir do Básico: o Grátis
--      vê a página neutra, fica fora do sitemap (o diretório já não tinha);
--      o teste e a cortesia continuam com o link;
--   2. cadastro sem teste automático: a conta nasce no Grátis por 90 dias
--      (status 'expired', sem data de teste) e o teste do Equipe começa
--      pelo botão (start_trial, 79a);
--   3. contas que já existem, sem plano pago e sem cortesia:
--        • em teste agora → terminam o teste e ganham 90 dias de Grátis
--          contados do FIM do teste;
--        • no Grátis (valendo ou vencido) → 90 dias a partir de agora;
--      Ninguém perde prazo: quem já tinha uma data MAIOR (os 6 meses da 52)
--      fica com ela (greatest). Assinantes, cancelados com período aberto e
--      cortesias não mudam;
--   4. padrão de free_ends_at = 90 dias.
-- O pedido de avaliação (submit_review) já é só do Profissional (59): sem mudança.
-- Reversão comentada no final.
-- =====================================================================

begin;


-- =====================================================================
-- PARTE 1 — Link público a partir do Básico
-- (public_plan_info.link_off e sitemap_vitrines leem daqui, 79a)
-- =====================================================================
create or replace function public_link_allowed(bid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(plan_allows(bid, 'basico'), false);
$$;
grant execute on function public_link_allowed(uuid) to anon, authenticated, service_role;


-- =====================================================================
-- PARTE 2 — Cadastro sem teste automático (corpo da 62 + subscriptions nova)
-- =====================================================================
alter table subscriptions alter column free_ends_at set default (now() + interval '90 days');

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

  -- 79: nasce no Grátis por 90 dias; o teste do Equipe começa pelo botão (start_trial)
  insert into subscriptions (business_id, status, trial_ends_at, free_ends_at)
  values (v_biz, 'expired', null, now() + interval '90 days');

  return json_build_object('business_id', v_biz, 'slug', v_slug);
end;
$$;

revoke all on function create_business_for_user(text, text, business_segment, text, text, text) from public, anon;
grant execute on function create_business_for_user(text, text, business_segment, text, text, text) to authenticated;


-- =====================================================================
-- PARTE 3 — 90 dias para as contas que já existem (só estende)
-- =====================================================================
update subscriptions s
   set free_ends_at = greatest(
         coalesce(s.free_ends_at, now()),
         case when s.status = 'trialing' and s.trial_ends_at > now()
              then s.trial_ends_at + interval '90 days'   -- termina o teste, depois 90 dias
              else now() + interval '90 days'
         end)
 where active_plan_grant(s.business_id) is null
   and (access_tier(s.business_id) = 'gratis'
        or (s.status = 'trialing' and s.trial_ends_at > now()));

commit;


-- =====================================================================
-- CONFERÊNCIA — rode ANTES e DEPOIS desta parte
-- Esperado DEPOIS:
--   • Grátis e teste: fim_gratis = maior entre a data de antes e (hoje + 90)
--     (em teste: fim do teste + 90); so_consulta = false para todos eles;
--   • link_off = true só no Grátis (teste, cortesia e planos pagos = false);
--   • assinantes e cortesias: nenhuma coluna muda.
-- =====================================================================
-- select b.slug, s.status, s.trial_ends_at::date as fim_teste, s.free_ends_at::date as fim_gratis,
--        access_tier(b.id) as acesso, plan_kind(b.id) as plano, free_period_over(b.id) as so_consulta,
--        (public_plan_info(b.slug)->>'link_off') as link_off, trial_available(b.id) as pode_testar,
--        (billing_quote(b.id)->>'total') as proxima_cobranca
--   from businesses b left join subscriptions s on s.business_id = b.id
--  where not coalesce(b.is_demo, false) order by b.slug;
--
-- select column_default from information_schema.columns
--  where table_name = 'subscriptions' and column_name = 'free_ends_at';   -- now() + '90 days'
-- select count(*) from sitemap_vitrines();   -- caem só as vitrines do Grátis


-- =====================================================================
-- REVERSÃO DA PARTE B (rodar inteira; antes, volte o código se for o caso)
-- As datas estendidas na PARTE 3 NÃO voltam (ninguém perde prazo).
-- =====================================================================
-- begin;
-- create or replace function public_link_allowed(bid uuid)
-- returns boolean language sql stable security definer set search_path = public
-- as $$ select true; $$;
-- alter table subscriptions alter column free_ends_at set default (now() + interval '6 months');
-- -- create_business_for_user: rodar de novo a PARTE 3 da 62_slug_subdominio.sql
-- -- contas criadas depois da 79b continuam no Grátis, com o botão do teste
-- commit;
-- =====================================================================
