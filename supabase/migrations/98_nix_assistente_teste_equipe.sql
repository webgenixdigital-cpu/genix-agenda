-- =====================================================================
-- GENIX AGENDA — 98: Nix Assistente nos 7 dias do teste do Equipe, 10 pedidos por dia
-- Rode o arquivo inteiro no SQL Editor, ANTES do merge. Só acrescenta (1 coluna) e
-- troca 1 função; tudo em begin/commit. Reversão comentada no final.
--
-- Pedido do Leonardo (14/12/2026): no período grátis, a Nix Assistente fica
-- liberada nos 7 dias do teste do Equipe (antes: só nos 3 primeiros), com
-- limite de 10 pedidos por dia (antes: limite do Equipe pago, 40/dia).
--
-- O que faz:
--   • plans.ai_trial_full_days do Equipe: 3 → 7 (o teste do Equipe inteiro);
--   • coluna nova plans.ai_trial_full_daily_uses (pedidos/dia da Assistente
--     no teste; 0 = usa ai_daily_uses, como antes): Equipe = 10;
--   • nix_daily_limit: no teste com nível Assistente, usa a coluna nova.
--   Nada muda no teste do Profissional (Consultora, ai_trial_daily_uses = 3),
--   no plano pago nem no teto de custo do mês.
-- =====================================================================

begin;

alter table plans add column if not exists ai_trial_full_daily_uses int not null default 0;

update plans
   set ai_trial_full_days = 7,
       ai_trial_full_daily_uses = 10
 where kind = 'equipe';

create or replace function nix_daily_limit(bid uuid)
returns int
language plpgsql stable security definer set search_path = public
as $$
declare
  v_level text := nix_level(bid);
  v_kind  text;
  v_limit int;
begin
  if v_level is null then
    return 0;
  end if;
  v_kind := case v_level when 'assistente' then 'equipe' else 'profissional' end;

  if agent_access(bid) = 'teste' then
    -- teste: Assistente = pedidos/dia do teste (98; 0 = limite do Equipe pago);
    -- Consultora = os usos do teste (82)
    if v_level = 'assistente' then
      select max(coalesce(nullif(p.ai_trial_full_daily_uses, 0), p.ai_daily_uses)) into v_limit
        from plans p where p.kind = 'equipe';
    else
      select max(p.ai_trial_daily_uses) into v_limit from plans p where p.kind = 'equipe';
    end if;
    return coalesce(v_limit, 0);
  end if;

  if active_plan_grant(bid) is null then
    select p.ai_daily_uses into v_limit
      from subscriptions s join plans p on p.id = s.plan_id
     where s.business_id = bid and p.kind = v_kind;
  end if;
  if v_limit is null or v_limit <= 0 then
    select max(p.ai_daily_uses) into v_limit from plans p where p.kind = v_kind;
  end if;
  return coalesce(v_limit, 0);
end;
$$;

revoke all on function nix_daily_limit(uuid) from public, anon, authenticated;
grant execute on function nix_daily_limit(uuid) to service_role;

commit;

-- Conferência (deve mostrar o Equipe com 7 e 10):
-- select id, kind, ai_daily_uses, ai_trial_full_days, ai_trial_full_daily_uses, ai_trial_daily_uses
--   from plans where kind in ('profissional', 'equipe') order by id;

-- Reversão:
-- begin;
--   update plans set ai_trial_full_days = 3 where kind = 'equipe';
--   -- e recriar nix_daily_limit como na 95 (bloco "if v_level = 'assistente'" com ai_daily_uses)
--   alter table plans drop column if exists ai_trial_full_daily_uses;
-- commit;
