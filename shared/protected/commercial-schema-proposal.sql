-- REVIEW ONLY. Do not run against Supabase until separately approved.
-- Dedicated, non-login service grant groups; no application credentials are created.
-- Run as a trusted migration owner, never as an API-facing role.
begin;
create schema cortex_commercial;
revoke all on schema cortex_commercial from public, anon, authenticated, service_role;
create role cortex_session_worker nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create role cortex_retention_worker nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;

create table cortex_commercial.tenants (
 id uuid primary key,
 name text not null check (length(name) between 1 and 100),
 created_at timestamptz not null default now(),
 active boolean not null default true
);
create table cortex_commercial.memberships (
 tenant_id uuid not null references cortex_commercial.tenants(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 member_role text not null check (member_role in ('owner','operator','viewer')),
 active boolean not null default true,
 primary key (tenant_id,user_id)
);
create table cortex_commercial.sessions (
 token_digest bytea primary key check (octet_length(token_digest)=32),
 tenant_id uuid not null,
 user_id uuid not null,
 issued_at timestamptz not null default now(),
 expires_at timestamptz not null,
 revoked_at timestamptz,
 foreign key (tenant_id,user_id) references cortex_commercial.memberships(tenant_id,user_id) on delete cascade,
 check (isfinite(issued_at) and isfinite(expires_at) and expires_at>issued_at
        and expires_at<=issued_at+interval '1 hour'),
 check (revoked_at is null or (isfinite(revoked_at) and revoked_at>=issued_at))
);
create index on cortex_commercial.sessions(expires_at);
create table cortex_commercial.oauth_flows (
 flow_digest bytea primary key check (octet_length(flow_digest)=32),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 claimed_at timestamptz,
 check (isfinite(expires_at) and expires_at>created_at and expires_at<=created_at+interval '5 minutes'),
 check (claimed_at is null or (claimed_at>=created_at and claimed_at<expires_at))
);
create index on cortex_commercial.oauth_flows(expires_at);
create table cortex_commercial.audit_events (
 event_id bigint generated always as identity primary key,
 tenant_id uuid not null references cortex_commercial.tenants(id) on delete cascade,
 actor_id uuid references auth.users(id) on delete set null,
 occurred_at timestamptz not null default now(),
 event_kind text not null check (event_kind in ('session_started','session_revoked','source_check','module_check','access_denied')),
 outcome text not null check (outcome in ('ok','blocked','unavailable')),
 module_id smallint check (module_id between 1 and 20),
 check (isfinite(occurred_at))
);
create index on cortex_commercial.audit_events(tenant_id,occurred_at);
create index on cortex_commercial.audit_events(occurred_at);
-- No raw tokens, IP addresses, email, request bodies, location history, or free-text payloads.
-- Dedicated migration/table owner is the only role allowed unrestricted maintenance.
do $policy$
declare t text;
begin
 foreach t in array array['tenants','memberships','sessions','oauth_flows','audit_events'] loop
   execute format('alter table cortex_commercial.%I enable row level security',t);
   execute format('alter table cortex_commercial.%I force row level security',t);
   execute format('revoke all on table cortex_commercial.%I from public, anon, authenticated, service_role, cortex_session_worker, cortex_retention_worker',t);
   execute format('create policy migration_owner on cortex_commercial.%I to %I using (true) with check (true)',t,current_user);
 end loop;
end
$policy$;
revoke all on all sequences in schema cortex_commercial from public, anon, authenticated, service_role;

-- Trust only verified, non-anonymous Google account identities; membership is database-owned.
-- All functions explicitly qualify objects, pin search_path, and revoke public EXECUTE.
create function cortex_commercial._member_role(p_tenant uuid,p_user uuid) returns text
language sql stable security definer set search_path=pg_catalog
as $$
 select m.member_role from cortex_commercial.memberships m
 join cortex_commercial.tenants t on t.id=m.tenant_id
 join auth.users u on u.id=m.user_id
 where m.tenant_id=p_tenant and m.user_id=p_user and m.active and t.active
 and u.is_anonymous is false and u.email_confirmed_at is not null and u.deleted_at is null
 and exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='google');
$$;

create function cortex_commercial.my_role(p_tenant uuid) returns text
language sql stable security definer set search_path=pg_catalog
as $$
 select cortex_commercial._member_role(p_tenant,auth.uid())
 where auth.jwt()->>'is_anonymous'='false'
 and auth.jwt()->'app_metadata'->>'provider'='google';
$$;

create policy tenant_member_read on cortex_commercial.tenants for select to authenticated
using (cortex_commercial.my_role(id) is not null);
create policy membership_self_read on cortex_commercial.memberships for select to authenticated
using (user_id=(select auth.uid()) and cortex_commercial.my_role(tenant_id) is not null);
create policy audit_owner_operator_read on cortex_commercial.audit_events for select to authenticated
using (cortex_commercial.my_role(tenant_id) in ('owner','operator'));

grant usage on schema cortex_commercial to authenticated,cortex_session_worker,cortex_retention_worker;
grant select(id,name,active) on cortex_commercial.tenants to authenticated;
grant select(tenant_id,member_role,active) on cortex_commercial.memberships to authenticated;
grant select(event_id,tenant_id,occurred_at,event_kind,outcome,module_id) on cortex_commercial.audit_events to authenticated;
-- Do not expose actor IDs or session digests, even to dashboard users.

create function cortex_commercial.register_flow(p_digest bytea) returns boolean
language plpgsql security definer set search_path=pg_catalog
as $$
declare at_time timestamptz:=clock_timestamp();
begin
 if p_digest is null or octet_length(p_digest)<>32 then return false; end if;
 insert into cortex_commercial.oauth_flows(flow_digest,created_at,expires_at)
 values (p_digest,at_time,at_time+interval '5 minutes') on conflict do nothing;
 return found;
end
$$;
create function cortex_commercial.claim_flow(p_digest bytea) returns boolean
language plpgsql security definer set search_path=pg_catalog
as $$
declare at_time timestamptz:=clock_timestamp();
begin
 update cortex_commercial.oauth_flows set claimed_at=at_time
 where flow_digest=p_digest and claimed_at is null and expires_at>at_time;
 return found;
end
$$;
-- Called only after trusted server verification of Supabase PKCE token/user identity.
-- Require digest of fresh high-entropy opaque token generated server-side (never JWT/access token).
create function cortex_commercial.issue_session(p_digest bytea,p_tenant uuid,p_user uuid,p_ttl integer)
returns boolean language plpgsql security definer set search_path=pg_catalog
as $$
declare at_time timestamptz:=clock_timestamp();
begin
 if p_ttl is null or p_ttl<1 or p_ttl>3600 or p_digest is null or octet_length(p_digest)<>32
    or cortex_commercial._member_role(p_tenant,p_user) is null then return false; end if;
 insert into cortex_commercial.sessions(token_digest,tenant_id,user_id,issued_at,expires_at)
 values (p_digest,p_tenant,p_user,at_time,at_time+make_interval(secs=>p_ttl)) on conflict do nothing;
 if not found then return false; end if;
 insert into cortex_commercial.audit_events(tenant_id,actor_id,event_kind,outcome)
 values (p_tenant,p_user,'session_started','ok');
 return true;
end
$$;
create function cortex_commercial.session_role(p_digest bytea,p_tenant uuid,p_user uuid)
returns text language sql volatile security definer set search_path=pg_catalog
as $$
 select cortex_commercial._member_role(s.tenant_id,s.user_id)
 from cortex_commercial.sessions s
 where s.token_digest=p_digest and s.tenant_id=p_tenant and s.user_id=p_user
 and s.expires_at>clock_timestamp() and s.revoked_at is null;
$$;
create function cortex_commercial.revoke_session(p_digest bytea,p_tenant uuid,p_user uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog
as $$
begin
 update cortex_commercial.sessions set revoked_at=clock_timestamp()
 where token_digest=p_digest and tenant_id=p_tenant and user_id=p_user and revoked_at is null;
 if not found then return false; end if;
 insert into cortex_commercial.audit_events(tenant_id,actor_id,event_kind,outcome)
 values (p_tenant,p_user,'session_revoked','ok');
 return true;
end
$$;
-- Session-scoped operational events only. No arbitrary tenant/actor claims or free text.
create function cortex_commercial.record_check(p_digest bytea,p_tenant uuid,p_user uuid,
 p_kind text,p_outcome text,p_module smallint) returns boolean
language plpgsql security definer set search_path=pg_catalog
as $$
begin
 if coalesce(cortex_commercial.session_role(p_digest,p_tenant,p_user),'') not in ('owner','operator')
    or p_kind is null or p_kind not in ('source_check','module_check')
    or p_outcome is null or p_outcome not in ('ok','blocked','unavailable')
    or (p_module is not null and (p_module<1 or p_module>20)) then return false; end if;
 insert into cortex_commercial.audit_events(tenant_id,actor_id,event_kind,outcome,module_id)
 values (p_tenant,p_user,p_kind,p_outcome,p_module);
 return true;
end
$$;

-- Retention chosen for review (document regulatory/contract review before enabling).
create function cortex_commercial.purge_expired() returns void
language plpgsql security definer set search_path=pg_catalog
as $$
begin
 delete from cortex_commercial.oauth_flows where expires_at<clock_timestamp()-interval '1 day';
 delete from cortex_commercial.sessions where expires_at<clock_timestamp()-interval '1 day';
 delete from cortex_commercial.audit_events where occurred_at<clock_timestamp()-interval '90 days';
end
$$;

revoke all on all functions in schema cortex_commercial from public,anon,authenticated,service_role,cortex_session_worker,cortex_retention_worker;
grant execute on function cortex_commercial.my_role(uuid) to authenticated;
grant execute on function cortex_commercial.register_flow(bytea),cortex_commercial.claim_flow(bytea),
 cortex_commercial.issue_session(bytea,uuid,uuid,integer),
 cortex_commercial.session_role(bytea,uuid,uuid),cortex_commercial.revoke_session(bytea,uuid,uuid),
 cortex_commercial.record_check(bytea,uuid,uuid,text,text,smallint) to cortex_session_worker;
grant execute on function cortex_commercial.purge_expired() to cortex_retention_worker;
commit;
