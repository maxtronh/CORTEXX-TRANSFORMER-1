-- Owner-only durable runtime security state schema (non-public, non-multi-tenant).
-- Deploy only as trusted migration owner; application runtime uses narrow worker role only.
begin;

create schema cortex_security;
revoke all on schema cortex_security from public, anon, authenticated, service_role;

create role cortex_security_worker nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create role cortex_security_retention nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;

create table cortex_security.oauth_flows (
  flow_digest bytea primary key check (octet_length(flow_digest) = 32),
  created_at timestamptz not null,
  expires_at timestamptz not null,
  claimed_at timestamptz,
  check (isfinite(created_at) and isfinite(expires_at) and expires_at > created_at
         and expires_at <= created_at + interval '10 minutes'),
  check (claimed_at is null or (isfinite(claimed_at) and claimed_at >= created_at and claimed_at < expires_at))
);
create index on cortex_security.oauth_flows (expires_at);

-- Never store raw JWTs, session cookies, or upstream bearer tokens; only SHA-256 of session JTI.
create table cortex_security.revoked_tokens (
  token_digest bytea primary key check (octet_length(token_digest) = 32),
  revoked_at timestamptz not null,
  expires_at timestamptz not null,
  check (isfinite(revoked_at) and isfinite(expires_at) and expires_at > revoked_at
         and expires_at <= revoked_at + interval '24 hours')
);
create index on cortex_security.revoked_tokens (expires_at);

create table cortex_security.rate_limits (
  bucket text not null check (bucket ~ '^[a-z0-9_]{1,32}$'),
  actor_digest bytea not null check (octet_length(actor_digest) = 32),
  window_started_at timestamptz not null,
  window_ends_at timestamptz not null,
  hits integer not null check (hits between 1 and 100000),
  primary key (bucket, actor_digest),
  check (isfinite(window_started_at) and isfinite(window_ends_at) and window_ends_at > window_started_at
         and window_ends_at <= window_started_at + interval '1 hour')
);
create index on cortex_security.rate_limits (window_ends_at);

create table cortex_security.provider_checks (
  slug text primary key check (slug ~ '^[0-9]{2}-[a-z0-9-]{1,40}$'),
  state text not null check (state in ('response_received', 'archive_fallback', 'quality_hold', 'unavailable')),
  checked_at timestamptz not null check (isfinite(checked_at)),
  observed_at text check (observed_at is null or observed_at ~ '^[0-9T:+.Z -]{4,35}$'),
  retrieved_at timestamptz check (retrieved_at is null or isfinite(retrieved_at))
);

do $lockdown$
declare t text;
begin
  foreach t in array array['oauth_flows', 'revoked_tokens', 'rate_limits', 'provider_checks'] loop
    execute format('alter table cortex_security.%I enable row level security', t);
    execute format('alter table cortex_security.%I force row level security', t);
    execute format(
      'revoke all on table cortex_security.%I from public, anon, authenticated, service_role, cortex_security_worker, cortex_security_retention',
      t
    );
    execute format(
      'create policy migration_owner on cortex_security.%I to %I using (true) with check (true)',
      t,
      current_user
    );
  end loop;
end
$lockdown$;

grant usage on schema cortex_security to cortex_security_worker, cortex_security_retention;

create function cortex_security.health_check() returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select true;
$$;

create function cortex_security.register_flow(p_digest bytea, p_ttl integer) returns boolean
language plpgsql security definer set search_path = pg_catalog
as $$
declare at_time timestamptz := clock_timestamp();
begin
  if p_digest is null or octet_length(p_digest) <> 32 or p_ttl is null or p_ttl < 1 or p_ttl > 600 then
    return false;
  end if;
  insert into cortex_security.oauth_flows (flow_digest, created_at, expires_at)
  values (p_digest, at_time, at_time + make_interval(secs => p_ttl))
  on conflict do nothing;
  return found;
end
$$;

create function cortex_security.claim_flow(p_digest bytea) returns boolean
language plpgsql security definer set search_path = pg_catalog
as $$
declare at_time timestamptz := clock_timestamp();
begin
  if p_digest is null or octet_length(p_digest) <> 32 then
    return false;
  end if;
  update cortex_security.oauth_flows
  set claimed_at = at_time
  where flow_digest = p_digest and claimed_at is null and expires_at > at_time;
  return found;
end
$$;

-- Inserts unexpired revocation digest without ever evicting active non-expired revocations.
create function cortex_security.revoke_token(p_digest bytea, p_ttl integer) returns boolean
language plpgsql security definer set search_path = pg_catalog
as $$
declare at_time timestamptz := clock_timestamp();
begin
  if p_digest is null or octet_length(p_digest) <> 32 or p_ttl is null or p_ttl < 1 or p_ttl > 86400 then
    return false;
  end if;
  insert into cortex_security.revoked_tokens (token_digest, revoked_at, expires_at)
  values (p_digest, at_time, at_time + make_interval(secs => p_ttl))
  on conflict do nothing;
  return found;
end
$$;

create function cortex_security.is_revoked(p_digest bytea) returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select case
    when p_digest is null or octet_length(p_digest) <> 32 then true
    else exists(
      select 1 from cortex_security.revoked_tokens
      where token_digest = p_digest and expires_at > clock_timestamp()
    )
  end;
$$;

-- Atomic fixed-window rate limiter using row-level locking on conflict.
create function cortex_security.consume_rate_limit(
  p_bucket text,
  p_actor_digest bytea,
  p_limit integer,
  p_window_s integer
) returns jsonb
language plpgsql security definer set search_path = pg_catalog
as $$
declare
  at_time timestamptz := clock_timestamp();
  v_ends timestamptz;
  v_hits integer;
  v_retry integer;
begin
  if p_bucket is null or p_bucket !~ '^[a-z0-9_]{1,32}$'
     or p_actor_digest is null or octet_length(p_actor_digest) <> 32
     or p_limit is null or p_limit < 1 or p_limit > 1000
     or p_window_s is null or p_window_s < 1 or p_window_s > 3600 then
    raise exception 'invalid_rate_limit_args';
  end if;

  insert into cortex_security.rate_limits (bucket, actor_digest, window_started_at, window_ends_at, hits)
  values (p_bucket, p_actor_digest, at_time, at_time + make_interval(secs => p_window_s), 1)
  on conflict (bucket, actor_digest) do nothing;
  if found then
    return jsonb_build_object('allowed', true, 'retry_after', 0);
  end if;

  select window_ends_at, hits into v_ends, v_hits
  from cortex_security.rate_limits
  where bucket = p_bucket and actor_digest = p_actor_digest
  for update;

  if not found then
    insert into cortex_security.rate_limits (bucket, actor_digest, window_started_at, window_ends_at, hits)
    values (p_bucket, p_actor_digest, at_time, at_time + make_interval(secs => p_window_s), 1)
    on conflict (bucket, actor_digest) do update
      set window_started_at = case when cortex_security.rate_limits.window_ends_at <= at_time then at_time else cortex_security.rate_limits.window_started_at end,
          window_ends_at = case when cortex_security.rate_limits.window_ends_at <= at_time then at_time + make_interval(secs => p_window_s) else cortex_security.rate_limits.window_ends_at end,
          hits = case when cortex_security.rate_limits.window_ends_at <= at_time then 1 else cortex_security.rate_limits.hits + 1 end;
    return jsonb_build_object('allowed', true, 'retry_after', 0);
  end if;

  if v_ends <= at_time then
    update cortex_security.rate_limits
    set window_started_at = at_time,
        window_ends_at = at_time + make_interval(secs => p_window_s),
        hits = 1
    where bucket = p_bucket and actor_digest = p_actor_digest;
    return jsonb_build_object('allowed', true, 'retry_after', 0);
  end if;

  if v_hits >= p_limit then
    v_retry := greatest(1, ceil(extract(epoch from (v_ends - at_time)))::integer);
    return jsonb_build_object('allowed', false, 'retry_after', v_retry);
  end if;

  update cortex_security.rate_limits
  set hits = v_hits + 1
  where bucket = p_bucket and actor_digest = p_actor_digest;
  return jsonb_build_object('allowed', true, 'retry_after', 0);
end
$$;

create function cortex_security.upsert_provider_check(
  p_slug text,
  p_state text,
  p_observed_at text,
  p_retrieved_at timestamptz
) returns boolean
language plpgsql security definer set search_path = pg_catalog
as $$
declare at_time timestamptz := clock_timestamp();
begin
  if p_slug is null or p_slug !~ '^[0-9]{2}-[a-z0-9-]{1,40}$'
     or p_state is null or p_state not in ('response_received', 'archive_fallback', 'quality_hold', 'unavailable')
     or (p_observed_at is not null and p_observed_at !~ '^[0-9T:+.Z -]{4,35}$')
     or (p_retrieved_at is not null and not isfinite(p_retrieved_at)) then
    return false;
  end if;
  insert into cortex_security.provider_checks (slug, state, checked_at, observed_at, retrieved_at)
  values (p_slug, p_state, at_time, p_observed_at, p_retrieved_at)
  on conflict (slug) do update
    set state = excluded.state,
        checked_at = at_time,
        observed_at = excluded.observed_at,
        retrieved_at = excluded.retrieved_at;
  return true;
end
$$;

create function cortex_security.get_provider_checks()
returns table(slug text, state text, checked_at timestamptz, observed_at text, retrieved_at timestamptz)
language sql stable security definer set search_path = pg_catalog
as $$
  select c.slug, c.state, c.checked_at, c.observed_at, c.retrieved_at
  from cortex_security.provider_checks c
  order by c.slug;
$$;

-- Retention sweep deletes ONLY expired records, never active non-expired revocations.
create function cortex_security.purge_expired() returns integer
language plpgsql security definer set search_path = pg_catalog
as $$
declare
  at_time timestamptz := clock_timestamp();
  d1 integer;
  d2 integer;
  d3 integer;
begin
  delete from cortex_security.oauth_flows where expires_at <= at_time;
  get diagnostics d1 = row_count;
  delete from cortex_security.revoked_tokens where expires_at <= at_time;
  get diagnostics d2 = row_count;
  delete from cortex_security.rate_limits where window_ends_at <= at_time;
  get diagnostics d3 = row_count;
  return d1 + d2 + d3;
end
$$;

revoke all on all functions in schema cortex_security
  from public, anon, authenticated, service_role, cortex_security_worker, cortex_security_retention;

grant execute on function
  cortex_security.health_check(),
  cortex_security.register_flow(bytea, integer),
  cortex_security.claim_flow(bytea),
  cortex_security.revoke_token(bytea, integer),
  cortex_security.is_revoked(bytea),
  cortex_security.consume_rate_limit(text, bytea, integer, integer),
  cortex_security.upsert_provider_check(text, text, text, timestamptz),
  cortex_security.get_provider_checks()
to cortex_security_worker;

grant execute on function cortex_security.purge_expired() to cortex_security_retention;

commit;
