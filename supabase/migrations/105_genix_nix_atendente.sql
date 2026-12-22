-- =====================================================================
-- 105 — /genix → Nix: custo da Nix atendente (vitrine) por espaço
--
-- Função só de leitura para a administração da Genix. Soma no banco o que está
-- em nix_vitrine_chats (103) no mês atual, no fuso de cada espaço, e mostra a
-- situação do adicional, o gasto do ciclo e o saldo das recargas.
-- Não cria tabela, não muda dado e não mexe em permissão de ninguém.
-- Só administrador da plataforma recebe linhas (SEM_PERMISSAO para o resto).
--
-- Aditiva e reversível. Rodar ANTES do merge (sem ela a aba avisa que falta).
-- =====================================================================

begin;

create or replace function genix_nix_atendente_overview()
returns table (
  business_id  uuid,
  name         text,
  slug         text,
  status       text,
  state        text,
  cycle_ends   timestamptz,
  cycle_used   numeric,
  cycle_cap    numeric,
  credit_left  numeric,
  chats        bigint,
  messages     bigint,
  orders       bigint,
  spent        numeric
)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
begin
  if not coalesce(is_platform_admin(), false) then
    raise exception 'SEM_PERMISSAO';
  end if;

  return query
  with base as (
    select b.id, b.name, b.slug,
           date_trunc('month', nix_today(b.id))::timestamp
             at time zone coalesce(b.timezone, 'America/Sao_Paulo') as month_start
      from businesses b
     where exists (select 1 from business_addons x where x.business_id = b.id and x.addon = 'nix_atendente')
        or exists (select 1 from nix_vitrine_chats c
                    where c.business_id = b.id and c.started_at >= now() - interval '40 days')
  )
  select x.id, x.name::text, x.slug::text,
         ba.status, nix_atendente_state(x.id), ba.cycle_ends_at,
         -- cortesia: o ciclo é o mês; o uso gravado de um mês anterior não conta
         (case when ba.status = 'cortesia'
                    and (ba.cycle_started_at is null or ba.cycle_started_at < x.month_start)
               then 0 else coalesce(ba.cycle_used_brl, 0) end)::numeric,
         a.cycle_cost_cap_brl::numeric,
         coalesce((select sum(greatest(k.cost_brl - k.used_brl, 0)) from addon_credits k
                    where k.business_id = x.id and k.addon = 'nix_atendente' and k.status = 'pago'), 0)::numeric,
         m.chats, m.messages, m.orders, m.spent
    from base x
    join addons a on a.code = 'nix_atendente'
    left join business_addons ba on ba.business_id = x.id and ba.addon = a.code
    cross join lateral (
      select count(*)::bigint               as chats,
             coalesce(sum(c.messages), 0)::bigint as messages,
             count(c.booking_id)::bigint    as orders,
             coalesce(sum(c.cost_brl), 0)::numeric as spent
        from nix_vitrine_chats c
       where c.business_id = x.id and c.started_at >= x.month_start
    ) m
   order by m.spent desc, x.name;
end;
$$;

revoke all on function genix_nix_atendente_overview() from public, anon;
grant execute on function genix_nix_atendente_overview() to authenticated;

commit;

-- =====================================================================
-- CONFERIR (depois de rodar)
-- =====================================================================
-- select proname, prosecdef from pg_proc where proname = 'genix_nix_atendente_overview';   -- 1 linha, true
-- No SQL Editor a função responde SEM_PERMISSAO (não há login): é o esperado.

-- =====================================================================
-- REVERTER
-- =====================================================================
-- drop function if exists genix_nix_atendente_overview();
