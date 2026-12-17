-- =====================================================================
-- GENIX AGENDA — 101b: avaliação própria desligada no banco
-- (decisão do Leonardo, 17/12/2026: só Google)
--
-- ⚠ RODAR SÓ DEPOIS DO DEPLOY do código da 101. Antes do deploy, a página
-- antiga de avaliação ainda mostra o formulário e daria erro.
--
-- submit_review passa a recusar tudo (AVALIACAO_DESLIGADA). As avaliações
-- já recebidas (tabela reviews) continuam guardadas e aparecendo na
-- vitrine. Nada é apagado.
-- =====================================================================

begin;

create or replace function submit_review(p_booking uuid, p_rating int, p_comment text default null)
returns json
language plpgsql volatile security definer set search_path = public
as $$
begin
  raise exception 'AVALIACAO_DESLIGADA';   -- 101b: o pedido de avaliação vai para o Google
end;
$$;
-- (assinatura igual: os grants da 04 continuam valendo)

commit;


-- =====================================================================
-- REVERSÃO: rodar de novo submit_review da 59b (PARTE 5), que volta a
-- aceitar avaliações a partir do Profissional.
-- =====================================================================
