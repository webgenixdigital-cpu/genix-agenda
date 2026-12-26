-- =====================================================================
-- GENIX AGENDA — 107: agenda bloqueada 1 dia depois do vencimento sem pagamento
-- Rode o arquivo inteiro no SQL Editor e faça o merge do PR LOGO EM SEGUIDA. Tudo em
-- begin/commit; pode rodar de novo sem erro. Nada é apagado.
--
-- ATENÇÃO: ao rodar, quem já está com a mensalidade vencida e não paga fica bloqueado na
-- hora. Confira a lista antes com a consulta do final do arquivo (CONFERIR).
--
-- Regra (Leonardo, 26/12/2026; substitui os 5 dias de tolerância da 38):
--   • mensalidade (ou anuidade) paga até o dia do vencimento, 23:59 de Brasília = nada muda;
--   • no dia seguinte, sem pagamento, o espaço fica bloqueado: painel sem gravar (cancelar
--     continua liberado no banco), sem agendamento online, sem mensagens automáticas e
--     sem a Nix. O link público fica 7 dias em modo consulta;
--   • pagou, volta na hora. Cortesia (plan_grants) nunca bloqueia.
-- A conta é pela DATA (current_period_end), não pelo aviso de "vencida" do Asaas: em
-- dezembro/2026 esse aviso não chegou para nenhuma cobrança e as contas seguiam abertas.
-- O que resta do Grátis antigo (free_ends_at) não vale como acesso para quem já é assinante
-- e está em atraso.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1) A regra num lugar só. Só as funções do banco usam (sem acesso pelo app):
--    dizer quem está devendo não é informação pública.
-- ---------------------------------------------------------------------
create or replace function payment_overdue(bid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select active_plan_grant(bid) is null
     and exists (select 1 from subscriptions s
                  where s.business_id = bid
                    and s.status::text in ('active', 'past_due')
                    and s.asaas_subscription_id is not null
                    and s.current_period_end < now());
$$;
revoke all on function payment_overdue(uuid) from public, anon, authenticated;
grant execute on function payment_overdue(uuid) to service_role;

-- ---------------------------------------------------------------------
-- 2) Plano e acesso (corpos da 81; muda só a linha marcada com 107)
-- ---------------------------------------------------------------------
create or replace function billing_tier(bid uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select case
    when active_plan_grant(bid) is not null then 'completo'
    when payment_overdue(bid) then 'gratis'                      -- 107
    else coalesce(
      (select case
                when s.status = 'active' then 'completo'
                when s.status = 'trialing' and s.trial_ends_at > now() then 'completo'
                when s.status = 'past_due' and coalesce(s.current_period_end, now()) > now() - interval '5 days' then 'completo'
                when s.status = 'canceled' and s.current_period_end > now() then 'completo'
                else 'gratis'
              end
         from subscriptions s where s.business_id = bid),
      'completo'
    )
  end;
$$;

create or replace function access_tier(bid uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select case
    when x.t = 'gratis'
         and not payment_overdue(bid)                            -- 107
         and exists (select 1 from subscriptions s where s.business_id = bid and s.free_ends_at > now())
      then 'completo'
    else x.t
  end
  from (select billing_tier(bid) as t) x;
$$;

create or replace function free_period_active(bid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select billing_tier(bid) = 'gratis'
     and not payment_overdue(bid)                                -- 107
     and exists (select 1 from subscriptions s where s.business_id = bid and s.free_ends_at > now());
$$;

-- só consulta (gatilho guard_free_read_only): Grátis vencido ou mensalidade vencida
create or replace function free_period_over(bid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select payment_overdue(bid)                                    -- 107
      or (billing_tier(bid) = 'gratis'
          and coalesce((select s.free_ends_at <= now() from subscriptions s where s.business_id = bid), false));
$$;

create or replace function public_link_allowed(bid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select case
    when payment_overdue(bid) then                               -- 107: 7 dias em modo consulta
      exists (select 1 from subscriptions s
               where s.business_id = bid and s.current_period_end > now() - interval '7 days')
    else coalesce(plan_allows(bid, 'basico'), false)
      or (billing_tier(bid) = 'gratis'
          and exists (select 1 from subscriptions s
                       where s.business_id = bid and s.free_ends_at > now() - interval '7 days'))
  end;
$$;

-- ---------------------------------------------------------------------
-- 3) Acerto das datas: o Asaas gera a cobrança seguinte 40 dias antes. Quem pagava depois
--    disso ganhava 1 mês a mais no "pago até" (o código do PR corrige daqui para a frente).
--    "Pago até" = vencimento da cobrança em aberto mais antiga; a fatura guardada também.
--    Fica de fora quem teve cobrança adiada por indicação (a data do aviso não é mais a real).
-- ---------------------------------------------------------------------
with cob as (
  select s.business_id,
         (e.payload->'payment'->>'dueDate')::date as due,
         e.payload->'payment'->>'invoiceUrl'      as url
    from asaas_webhook_events e
    join subscriptions s on s.asaas_subscription_id = e.subscription_id
   where e.event = 'PAYMENT_CREATED'
     and s.status::text in ('active', 'past_due')
     and not exists (select 1 from asaas_webhook_events p
                      where p.payment_id = e.payment_id
                        and p.event in ('PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_RECEIVED_IN_CASH', 'PAYMENT_DELETED'))
     and not exists (select 1 from referral_rewards r
                      where r.referrer_business_id = s.business_id
                        and (r.applied_as = 'adiamento' or (r.kind = 'mes' and r.status = 'aplicado')))
), prox as (
  select distinct on (business_id) * from cob order by business_id, due
)
update subscriptions s
   set current_period_end  = least(s.current_period_end, (p.due + time '23:59:59') at time zone 'America/Sao_Paulo'),
       pending_due_date    = p.due,
       pending_invoice_url = coalesce(p.url, s.pending_invoice_url)
  from prox p
 where s.business_id = p.business_id
   and s.current_period_end is not null;

commit;

-- =====================================================================
-- CONFERIR (só leitura) — ANTES de rodar: quem vai ficar bloqueado
-- =====================================================================
-- select b.name, b.slug, s.plan_id, s.billing_type,
--        (s.current_period_end at time zone 'America/Sao_Paulo')::date as venceu_em
--   from subscriptions s join businesses b on b.id = s.business_id
--  where s.status::text in ('active', 'past_due') and s.asaas_subscription_id is not null
--    and s.current_period_end < now()
--    and not exists (select 1 from plan_grants g
--                     where g.business_id = b.id and (g.expires_at is null or g.expires_at > now()))
--  order by venceu_em;
--
-- Liberar UM espaço por mais alguns dias (cortesia com prazo; troque o slug, o plano e os dias):
-- insert into plan_grants (business_id, kind, reason, expires_at)
-- select id, 'profissional', 'prazo para pagar a mensalidade', now() + interval '3 days' from businesses where slug = 'SLUG'
-- on conflict (business_id) do update set kind = excluded.kind, reason = excluded.reason, expires_at = excluded.expires_at;

-- =====================================================================
-- REVERSÃO (se precisar): volta à tolerância de 5 dias, sem bloqueio. As datas acertadas ficam.
-- =====================================================================
-- create or replace function payment_overdue(bid uuid) returns boolean
-- language sql stable security definer set search_path = public as $$ select false; $$;
