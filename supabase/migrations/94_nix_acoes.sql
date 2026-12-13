-- =====================================================================
-- 94 — Nix, Fase 3a: ações com confirmação (aditiva e reversível)
-- =====================================================================
-- A Nix (o modelo) NUNCA grava nada. Quando a matriz pede uma ação, o servidor valida e grava
-- aqui uma AÇÃO PENDENTE (com resumo, validade de 5 min e o hash de um código secreto que só vai
-- para a tela). Só o toque da mesma pessoa em “Confirmar” executa, uma única vez, chamando a
-- mesma server action da tela (RLS, gatilhos e travas de plano valem igual).
--
--   • nix_pending_actions: sem política de escrita; leitura só das próprias.
--   • nix_audit_log: só inclusão (pelas funções), sem conteúdo da conversa; a matriz lê o do espaço.
--   • nix_action_propose / nix_action_claim / nix_action_finish / nix_action_reject: security definer,
--     conferem auth.uid(), papel MATRIZ e o acesso à Nix (agent_access).
--
-- Reverter:
--   drop function if exists nix_action_reject(uuid);
--   drop function if exists nix_action_finish(uuid, boolean, text);
--   drop function if exists nix_action_claim(uuid, text);
--   drop function if exists nix_action_propose(uuid, text, jsonb, text, smallint, text);
--   drop function if exists nix_audit(uuid, uuid, text, text, text);
--   drop table if exists nix_audit_log;
--   drop table if exists nix_pending_actions;
-- =====================================================================


-- ---------------------------------------------------------------------
-- PARTE 1 — Ações pendentes
-- ---------------------------------------------------------------------
create table if not exists nix_pending_actions (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  tool        text not null check (tool ~ '^[a-z_]{3,40}$'),
  payload     jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 4000),
  summary     text not null check (char_length(summary) between 3 and 500),
  risk        smallint not null check (risk between 1 and 3),
  nonce_hash  text not null check (nonce_hash ~ '^[0-9a-f]{64}$'),
  status      text not null default 'pendente'
              check (status in ('pendente', 'executando', 'executada', 'recusada', 'expirada', 'erro')),
  result      text check (char_length(result) <= 300),
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now(),
  decided_at  timestamptz
);

create index if not exists nix_pending_actions_user_idx
  on nix_pending_actions (user_id, status, expires_at);

alter table nix_pending_actions enable row level security;

drop policy if exists nix_pending_actions_select_own on nix_pending_actions;
create policy nix_pending_actions_select_own on nix_pending_actions
  for select to authenticated
  using (user_id = auth.uid());
-- sem políticas de insert/update/delete: só as funções abaixo gravam

revoke all on nix_pending_actions from anon;
revoke insert, update, delete on nix_pending_actions from authenticated;
grant select on nix_pending_actions to authenticated;


-- ---------------------------------------------------------------------
-- PARTE 2 — Auditoria (só inclusão)
-- ---------------------------------------------------------------------
create table if not exists nix_audit_log (
  id          bigint generated always as identity primary key,
  business_id uuid not null references businesses(id) on delete cascade,
  user_id     uuid references auth.users(id) on delete set null,
  action_id   uuid,
  tool        text not null,
  kind        text not null check (kind in ('proposta', 'executada', 'recusada', 'expirada', 'erro')),
  summary     text check (char_length(summary) <= 500),
  created_at  timestamptz not null default now()
);

create index if not exists nix_audit_log_business_idx on nix_audit_log (business_id, created_at desc);

alter table nix_audit_log enable row level security;

drop policy if exists nix_audit_log_select_owner on nix_audit_log;
create policy nix_audit_log_select_owner on nix_audit_log
  for select to authenticated
  using (member_role_of(business_id) = 'owner');
-- sem políticas de escrita: só nix_audit (interna) inclui; ninguém altera nem apaga

revoke all on nix_audit_log from anon;
revoke insert, update, delete on nix_audit_log from authenticated;
grant select on nix_audit_log to authenticated;

create or replace function nix_audit(p_business uuid, p_action uuid, p_tool text, p_kind text, p_summary text)
returns void
language sql volatile security definer set search_path = public
as $$
  insert into nix_audit_log (business_id, user_id, action_id, tool, kind, summary)
  values (p_business, auth.uid(), p_action, p_tool, p_kind, left(p_summary, 500));
$$;

revoke all on function nix_audit(uuid, uuid, text, text, text) from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- PARTE 3 — Propor (o servidor já validou os dados com a sessão de quem pede)
-- ---------------------------------------------------------------------
create or replace function nix_action_propose(
  p_business   uuid,
  p_tool       text,
  p_payload    jsonb,
  p_summary    text,
  p_risk       smallint,
  p_nonce_hash text
)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid  uuid := auth.uid();
  v_open int;
  v_id   uuid;
  v_exp  timestamptz := now() + interval '5 minutes';
  g      record;
begin
  -- só a MATRIZ age pela Nix (recepção: dúvidas e consultas; decisão de 07/12)
  if v_uid is null or coalesce(member_role_of(p_business) = 'owner', false) = false then
    raise exception 'SEM_PERMISSAO';
  end if;
  if agent_access(p_business) is null then
    raise exception 'PLANO_EQUIPE';
  end if;

  -- as vencidas desta pessoa deixam de contar (e ficam registradas)
  for g in
    update nix_pending_actions
       set status = 'expirada', decided_at = now()
     where user_id = v_uid and status = 'pendente' and expires_at <= now()
    returning id, business_id, tool, summary
  loop
    perform nix_audit(g.business_id, g.id, g.tool, 'expirada', g.summary);
  end loop;

  select count(*) into v_open
    from nix_pending_actions
   where user_id = v_uid and status = 'pendente';
  if v_open >= 3 then
    raise exception 'LIMITE_PENDENTES';
  end if;

  insert into nix_pending_actions (business_id, user_id, tool, payload, summary, risk, nonce_hash, expires_at)
  values (p_business, v_uid, p_tool, p_payload, p_summary, p_risk, p_nonce_hash, v_exp)
  returning id into v_id;

  perform nix_audit(p_business, v_id, p_tool, 'proposta', p_summary);
  return jsonb_build_object('id', v_id, 'expires_at', v_exp);
end;
$$;

revoke all on function nix_action_propose(uuid, text, jsonb, text, smallint, text) from public, anon;
grant execute on function nix_action_propose(uuid, text, jsonb, text, smallint, text) to authenticated;


-- ---------------------------------------------------------------------
-- PARTE 4 — Confirmar (uso único: pendente → executando numa operação só)
-- ---------------------------------------------------------------------
create or replace function nix_action_claim(p_id uuid, p_nonce_hash text)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  r     nix_pending_actions%rowtype;
begin
  if v_uid is null then
    raise exception 'SEM_PERMISSAO';
  end if;

  update nix_pending_actions a
     set status = 'executando', decided_at = now()
   where a.id = p_id
     and a.user_id = v_uid
     and a.status = 'pendente'
     and a.expires_at > now()
     and a.nonce_hash = p_nonce_hash
     and member_role_of(a.business_id) = 'owner'
     and agent_access(a.business_id) is not null
  returning a.* into r;

  if r.id is not null then
    return jsonb_build_object('business_id', r.business_id, 'tool', r.tool, 'payload', r.payload, 'summary', r.summary);
  end if;

  -- não deu: devolve o motivo (sem exceção, para não desfazer o registro da vencida)
  -- e sem revelar ação de outra pessoa
  select * into r from nix_pending_actions a where a.id = p_id and a.user_id = v_uid;
  if r.id is null then
    return jsonb_build_object('erro', 'NAO_ENCONTRADA');
  end if;
  if r.status <> 'pendente' then
    return jsonb_build_object('erro', 'JA_DECIDIDA');
  end if;
  if r.expires_at <= now() then
    update nix_pending_actions set status = 'expirada', decided_at = now() where id = r.id and status = 'pendente';
    perform nix_audit(r.business_id, r.id, r.tool, 'expirada', r.summary);
    return jsonb_build_object('erro', 'VENCIDA');
  end if;
  if r.nonce_hash <> p_nonce_hash then
    return jsonb_build_object('erro', 'CODIGO_INVALIDO');
  end if;
  return jsonb_build_object('erro', 'SEM_PERMISSAO');
end;
$$;

revoke all on function nix_action_claim(uuid, text) from public, anon;
grant execute on function nix_action_claim(uuid, text) to authenticated;


-- ---------------------------------------------------------------------
-- PARTE 5 — Resultado e recusa
-- ---------------------------------------------------------------------
create or replace function nix_action_finish(p_id uuid, p_ok boolean, p_result text)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  r nix_pending_actions%rowtype;
begin
  update nix_pending_actions
     set status = case when p_ok then 'executada' else 'erro' end,
         result = left(p_result, 300)
   where id = p_id and user_id = auth.uid() and status = 'executando'
  returning * into r;
  if r.id is null then
    raise exception 'NAO_ENCONTRADA';
  end if;
  perform nix_audit(r.business_id, r.id, r.tool, case when p_ok then 'executada' else 'erro' end,
                    case when p_ok then r.summary else r.summary || ' — ' || coalesce(left(p_result, 200), 'erro') end);
end;
$$;

revoke all on function nix_action_finish(uuid, boolean, text) from public, anon;
grant execute on function nix_action_finish(uuid, boolean, text) to authenticated;

create or replace function nix_action_reject(p_id uuid)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  r nix_pending_actions%rowtype;
begin
  update nix_pending_actions
     set status = 'recusada', decided_at = now()
   where id = p_id and user_id = auth.uid() and status = 'pendente'
  returning * into r;
  if r.id is null then
    raise exception 'JA_DECIDIDA';
  end if;
  perform nix_audit(r.business_id, r.id, r.tool, 'recusada', r.summary);
end;
$$;

revoke all on function nix_action_reject(uuid) from public, anon;
grant execute on function nix_action_reject(uuid) to authenticated;
