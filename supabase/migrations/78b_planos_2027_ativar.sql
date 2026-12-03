-- =====================================================================
-- GENIX AGENDA — 78: Planos 2027 (PARTE B — ativar a venda)
-- ⚠️ Rodar DEPOIS do deploy do código novo (e depois da 78a).
-- Não tira acesso de ninguém: só liga a venda das linhas 2027 e grava o
-- corte "conta antiga". Vem depois do deploy porque o código antigo lê
-- todas as linhas ativas e mostraria os preços novos misturados.
-- Pode rodar de novo sem erro (o corte só é gravado na 1ª vez).
--
-- O que faz:
--   • ativa as linhas 2027 (lançamento até 31/01/2027; cheio a partir de 01/02);
--   • corte das contas antigas = agora: espaços criados ANTES deste momento
--     ainda veem a oferta antiga (Básico 28,70; Profissional e Equipe com o
--     LANCAMENTO2026) até 31/12/2026 23:59 (SP). Contas novas só veem 2027;
--   • o cupom LANCAMENTO2026 NÃO muda (continua até 31/12/2026).
-- Reversão comentada no final.
-- =====================================================================

begin;

update plans set active = true where version = 2027;

update plans
   set sell_to_created_before = now()
 where version = 2026 and sell_to_created_before is null;

commit;


-- =====================================================================
-- CONFERÊNCIA (uma consulta por vez)
-- =====================================================================
-- select id, active, base_price, list_price, sell_from, sell_until, sell_to_created_before
--   from plans where version is not null order by version, kind, billing_cycle;
-- select plan_offer();   -- visitante: só as linhas 2027l (lançamento)
-- select b.slug, plan_kind(b.id), plan_max_professionals(b.id), billing_quote(b.id)->>'total'
--   from businesses b where not coalesce(b.is_demo, false) order by b.slug;   -- iguais ao "antes"


-- =====================================================================
-- REVERSÃO
-- =====================================================================
-- begin;
-- update plans set active = false where version = 2027
--   and not exists (select 1 from subscriptions s where s.plan_id = plans.id or s.scheduled_plan_id = plans.id);
-- update plans set sell_to_created_before = null where version = 2026;
-- commit;
-- =====================================================================
