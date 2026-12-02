-- =====================================================================
-- 77 — Índice para "horário ocupado" (desempenho; só aditiva)
--
-- Problema (varredura de desempenho, docs/desempenho-fase1.md, item X1):
-- as buscas de horário livre/ocupado perguntam
--     professional_id = X and status in ('pending','confirmed')
--     and period && tsrange(...)
-- e o único índice com (professional_id, period) é o no_overlap, que é
-- PARCIAL com "and not overlay" (50). Como o encaixe sobreposto também
-- ocupa o horário, essas consultas não podem ter "not overlay" e por isso
-- não usam índice nenhum: leem todos os pending/confirmed da PLATAFORMA
-- inteira, uma vez por horário × profissional.
--
-- Funções que passam a usar o índice (nenhuma muda):
--   get_available_slots_52 (vitrine), manual_booking_slots (Novo agendamento),
--   booking_slot_issue_except (Remarcar e recorrência), booking_add_item,
--   package_visit_set_services, overlay_booking_check.
--
-- Medido no PGlite (300 espaços, 197 mil agendamentos):
--   horários da vitrine (1 dia): 465 ms → 34 ms.
--
-- Mesmo formato do no_overlap (gist com btree_gist, instalado na 01),
-- só sem a condição de overlay. Não muda regra, dado nem permissão.
--
-- COMO RODAR NO SQL EDITOR: este arquivo tem UM comando só. Rode sozinho
-- (sem outros comandos junto): "concurrently" não trava a tabela bookings
-- enquanto o índice é criado, mas não pode rodar dentro de transação.
-- Se o editor recusar com "cannot run inside a transaction block", rode a
-- versão sem "concurrently" que está no fim (trava escrita em bookings por
-- alguns segundos; a tabela ainda é pequena).
-- =====================================================================

create index concurrently if not exists idx_bookings_busy
  on public.bookings using gist (professional_id, period)
  where status in ('pending', 'confirmed');

-- ---------------------------------------------------------------------
-- Alternativa (só se a de cima for recusada):
--   create index if not exists idx_bookings_busy
--     on public.bookings using gist (professional_id, period)
--     where status in ('pending', 'confirmed');
--
-- Conferência (opcional, só leitura):
--   select indexname, indexdef from pg_indexes where indexname = 'idx_bookings_busy';
--
-- Reversão:
--   drop index concurrently if exists public.idx_bookings_busy;
-- ---------------------------------------------------------------------
