-- =====================================================================
-- 93 — Corrige /genix → Nix (genix_nix_overview, 82)
--
-- A aba mostrava “A migration 82 ainda não foi aplicada”, mas o erro real era
-- 42804: businesses.slug é citext e a função declara text na coluna 3.
-- Correção: devolve name e slug convertidos para text. Mesma assinatura,
-- mesmas permissões; nada mais muda. O código da tela passa a mostrar o erro
-- real (só o “não encontrada” continua como “migration não aplicada”).
--
-- Aditiva; pode rodar antes ou depois do merge. Reversão: não precisa
-- (a versão da 82 é a que falhava).
-- =====================================================================

begin;

create or replace function genix_nix_overview()
returns table (
  business_id uuid,
  name        text,
  slug        text,
  spent       numeric,
  cap         numeric,
  pct         numeric,
  requests    bigint,
  reached_on  date,
  anormal     boolean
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
    select b.id, b.name, b.slug, nix_today(b.id) as today, nix_monthly_cap(b.id) as cap
      from businesses b
     where exists (select 1 from ai_usage u where u.business_id = b.id and u.day >= current_date - 40)
  ),
  days as (
    select x.id, u.day, u.requests,
           sum(u.cost_brl) over (partition by x.id order by u.day) as acc,
           u.cost_brl
      from base x
      join ai_usage u on u.business_id = x.id
                     and u.day >= date_trunc('month', x.today)::date and u.day <= x.today
  )
  select x.id, x.name::text, x.slug::text,
         coalesce(sum(d.cost_brl), 0)::numeric(10,4),
         x.cap,
         case when x.cap > 0 then round(coalesce(sum(d.cost_brl), 0) / x.cap * 100, 1) else null end,
         coalesce(sum(d.requests), 0)::bigint,
         min(d.day) filter (where x.cap > 0 and d.acc >= x.cap),
         coalesce(extract(day from min(d.day) filter (where x.cap > 0 and d.acc >= x.cap)) < 10, false)
    from base x
    join days d on d.id = x.id
   group by x.id, x.name, x.slug, x.cap
   order by 6 desc nulls last, 4 desc;
end;
$$;

revoke all on function genix_nix_overview() from public, anon;
grant execute on function genix_nix_overview() to authenticated;

commit;
