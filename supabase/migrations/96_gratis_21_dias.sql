-- =====================================================================
-- GENIX AGENDA — 96: 21 dias grátis = 7 dias no Equipe + 14 dias no Básico
-- Rode o arquivo inteiro no SQL Editor, ANTES do merge. Tudo em begin/commit;
-- pode rodar de novo sem erro. Não mexe em dados de contas que já existem.
--
-- Regra (Leonardo, 14/12/2026):
--   • cadastro novo: o teste do Equipe começa SOZINHO (7 dias, sem botão) e o
--     Grátis vai até o dia 21. Do 8º ao 21º dia, o Grátis com as funções do
--     Básico (o caminho de sempre depois do teste, 81). Depois, só consulta;
--   • a Nix segue a 95: Assistente nos 3 primeiros dias do teste (conta desde
--     trial_started_at, agora gravado no cadastro) e Consultora do 4º ao 7º;
--   • assinou antes do fim: a 1ª cobrança vence no dia da assinatura (código)
--     e, quando ela é PAGA, o webhook chama end_free_period: o teste e o
--     Grátis acabam na hora (o plano pago vale a partir da assinatura);
--   • contas que já existem mantêm as datas delas. Quem ainda não testou (só
--     contas antigas chegam ao botão) testa o Equipe por 7 dias (antes 15).
-- Reversão comentada no final.
-- =====================================================================

begin;


-- =====================================================================
-- PARTE 1 — Cadastro: teste de 7 dias já começado + Grátis de 21 dias
-- =====================================================================
alter table subscriptions alter column free_ends_at set default (now() + interval '21 days');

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

  -- 96: nasce no teste do Equipe por 7 dias (começa sozinho, sem botão) e o Grátis
  -- vai até o dia 21: do 8º ao 21º, as funções do Básico (14 dias de bônus)
  insert into subscriptions (business_id, status, trial_started_at, trial_ends_at, free_ends_at)
  values (v_biz, 'trialing', now(), now() + interval '7 days', now() + interval '21 days');

  return json_build_object('business_id', v_biz, 'slug', v_slug);
end;
$$;

revoke all on function create_business_for_user(text, text, business_segment, text, text, text) from public, anon;
grant execute on function create_business_for_user(text, text, business_segment, text, text, text) to authenticated;


-- =====================================================================
-- PARTE 2 — Botão do teste (só contas antigas): 7 dias
-- =====================================================================
create or replace function start_trial(p_business uuid)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_free timestamptz;
  v_end  timestamptz;
begin
  if not coalesce(is_business_owner(p_business), false) then raise exception 'SEM_PERMISSAO'; end if;

  select free_ends_at into v_free from subscriptions where business_id = p_business for update;
  if not trial_available(p_business) then raise exception 'TESTE_INDISPONIVEL'; end if;

  -- 96: 7 dias (antes 15); nunca passa do fim do Grátis (81)
  v_end := least(now() + interval '7 days', v_free);

  update subscriptions
     set status           = 'trialing',
         trial_started_at = now(),
         trial_ends_at    = v_end
   where business_id = p_business;

  return json_build_object('trial_ends_at', v_end,
                           'days', ceil(extract(epoch from (v_end - now())) / 86400)::int);
end;
$$;
revoke all on function start_trial(uuid) from public, anon;
grant execute on function start_trial(uuid) to authenticated;


-- =====================================================================
-- PARTE 3 — Assinou antes do fim: a 1ª cobrança paga encerra o grátis
-- =====================================================================
-- Chamada pelo webhook do Asaas (service role) a cada cobrança paga.
-- Só age se ainda houver teste ou Grátis no futuro; depois disso não faz nada.
-- Devolve true quando encerrou algo.
create or replace function end_free_period(bid uuid)
returns boolean
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_n int;
begin
  update subscriptions
     set trial_ends_at = least(trial_ends_at, now()),
         free_ends_at  = least(free_ends_at, now())
   where business_id = bid
     and (trial_ends_at > now() or free_ends_at > now());
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;
revoke all on function end_free_period(uuid) from public, anon, authenticated;
grant execute on function end_free_period(uuid) to service_role;

commit;


-- =====================================================================
-- CONFERÊNCIA — rode DEPOIS
-- =====================================================================
-- 1) Padrão do cadastro:
-- select column_default from information_schema.columns
--  where table_name = 'subscriptions' and column_name = 'free_ends_at';   -- now() + '21 days'
--
-- 2) Conta nova (crie uma de teste ou confira a próxima que se cadastrar). Esperado:
--    status = trialing, fim_teste = cadastro + 7, fim_gratis = cadastro + 21,
--    cobranca = completo, plano = equipe, profissional = true, pode_testar = false,
--    nivel_nix = assistente (3 primeiros dias), depois consultora.
-- select b.slug, b.created_at::date, s.status, s.trial_started_at, s.trial_ends_at, s.free_ends_at,
--        billing_tier(b.id) as cobranca, access_tier(b.id) as acesso, plan_kind(b.id) as plano,
--        plan_allows(b.id, 'profissional') as profissional, trial_available(b.id) as pode_testar,
--        nix_level(b.id) as nivel_nix
--   from businesses b join subscriptions s on s.business_id = b.id
--  order by b.created_at desc limit 5;
--
-- 3) Contas que já existem: nenhuma data muda (compare com o resultado de antes).
-- select b.slug, s.status, s.trial_ends_at::date, s.free_ends_at::date
--   from businesses b join subscriptions s on s.business_id = b.id
--  where not coalesce(b.is_demo, false) order by b.slug;
--
-- 4) A nova função existe só para o servidor:
-- select has_function_privilege('authenticated', 'end_free_period(uuid)', 'execute');   -- false


-- =====================================================================
-- REVERSÃO (rodar inteira; antes, volte o código se for o caso)
-- Contas criadas com a 96 mantêm as datas delas.
-- =====================================================================
-- begin;
-- alter table subscriptions alter column free_ends_at set default (now() + interval '45 days');
-- -- create_business_for_user e start_trial: rodar de novo as PARTES 4 e 5 da 81
-- drop function if exists end_free_period(uuid);
-- commit;
