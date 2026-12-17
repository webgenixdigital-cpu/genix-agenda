-- =====================================================================
-- GENIX AGENDA — 101: pedido de avaliação vai para o GOOGLE
-- (pedido do Leonardo, 17/12/2026)
--
-- • businesses.google_review_url: link de avaliação do Perfil da Empresa
--   no Google, informado pela matriz em Configurações. Só aceita https e
--   endereços do Google (g.page, maps.app.goo.gl, goo.gl, g.co,
--   search.google.com, maps.google.com, google.com[.br]) — o link vai
--   para os clientes pelo WhatsApp, então nada de link de outro site.
-- • save_google_review_url(espaço, link|null): só a matriz; preencher pede
--   o Profissional (mesmo plano do pedido de avaliação, 59); apagar vale
--   em qualquer plano.
-- • get_review_context devolve google_review_url (quando o plano permite
--   o pedido): os links antigos /avaliar/<id>, já mandados aos clientes,
--   passam a abrir a avaliação do Google.
-- • A página de avaliação própria deixa de existir na tela (decisão de
--   17/12). O fechamento no banco (submit_review) é a 101b, que roda
--   DEPOIS do deploy. As avaliações já recebidas continuam na vitrine.
--
-- Só acrescenta. Rode inteira de uma vez, ANTES do merge. Reversão no final.
-- =====================================================================

begin;

-- =====================================================================
-- PARTE 1 — Coluna
-- =====================================================================
alter table businesses add column if not exists google_review_url text;

alter table businesses drop constraint if exists businesses_google_review_url_check;
alter table businesses add constraint businesses_google_review_url_check check (
  google_review_url is null
  or (
    char_length(google_review_url) <= 500
    and google_review_url ~ '^https://(g\.page|maps\.app\.goo\.gl|goo\.gl|g\.co|search\.google\.com|maps\.google\.com(\.br)?|(www\.)?google\.com(\.br)?)/[^[:space:]]*$'
  )
);


-- =====================================================================
-- PARTE 2 — Gravar (Configurações)
-- Erros: SEM_PERMISSAO | PLANO_PROFISSIONAL | LINK_GOOGLE_INVALIDO
-- =====================================================================
create or replace function save_google_review_url(p_business uuid, p_url text)
returns text
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_url text := nullif(trim(coalesce(p_url, '')), '');
begin
  if coalesce(member_role_of(p_business) = 'owner', false) = false then raise exception 'SEM_PERMISSAO'; end if;
  if v_url is not null and not plan_allows(p_business, 'profissional') then
    raise exception 'PLANO_PROFISSIONAL';
  end if;
  begin
    update businesses set google_review_url = v_url where id = p_business;
  exception when check_violation then
    raise exception 'LINK_GOOGLE_INVALIDO';
  end;
  return v_url;
end;
$$;

revoke all on function save_google_review_url(uuid, text) from public, anon;
grant execute on function save_google_review_url(uuid, text) to authenticated;


-- =====================================================================
-- PARTE 3 — Links antigos (/avaliar/<id>) levam ao Google
-- (corpo da 04 + google_review_url; a assinatura não muda)
-- =====================================================================
create or replace function get_review_context(p_booking uuid)
returns json
language sql stable security definer set search_path = public
as $$
  select json_build_object(
    'business_name',     b.name,
    'slug',              b.slug,
    'hero_image',        b.hero_image,
    'service_name',      bk.service_name,
    'professional_name', bk.professional_name,
    'booking_date',      bk.booking_date,
    'first_name',        split_part(trim(bk.customer_name), ' ', 1),
    'status',            bk.status,
    'already_reviewed',  exists (select 1 from reviews r where r.booking_id = bk.id),
    'google_review_url', case when plan_allows(b.id, 'profissional') then b.google_review_url end   -- 101
  )
  from bookings bk
  join businesses b on b.id = bk.business_id
  where bk.id = p_booking;
$$;
-- (assinatura igual: os grants da 04 continuam valendo)

commit;


-- Conferência
select column_name from information_schema.columns
 where table_name = 'businesses' and column_name = 'google_review_url';
select to_regprocedure('save_google_review_url(uuid, text)') is not null as funcao_ok;


-- =====================================================================
-- REVERSÃO (só com autorização; os links gravados se perdem)
-- 1) rodar de novo get_review_context da 04 (PARTE 2);
-- 2) depois:
-- begin;
-- drop function if exists save_google_review_url(uuid, text);
-- alter table businesses drop constraint if exists businesses_google_review_url_check;
-- alter table businesses drop column if exists google_review_url;
-- commit;
-- =====================================================================
