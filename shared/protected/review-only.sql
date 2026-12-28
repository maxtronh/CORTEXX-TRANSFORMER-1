-- REVIEW ONLY: supply the authorized owner email via a trusted database session setting cortex.owner_email; no default.
-- REVIEW ONLY. New table only. Abort on any collision or ambiguous identity.
begin;
create table public.cortex_source_status (
  owner_id uuid not null references auth.users(id) on delete cascade,
  project_id smallint not null check (project_id between 1 and 20),
  source text not null check (source ~ '^[A-Za-z0-9_.-]{1,64}$'),
  provenance text not null check (provenance in ('observed','fixture','unknown')),
  observed_at timestamptz,
  retrieved_at timestamptz,
  fresh_until timestamptz,
  primary key (owner_id, project_id, source, provenance),
  constraint evidence_dates check (
    case when provenance='observed' then
      observed_at is not null and retrieved_at is not null
      and isfinite(observed_at) and isfinite(retrieved_at) and observed_at<=retrieved_at
      and (fresh_until is null or (isfinite(fresh_until) and fresh_until>=observed_at))
    else observed_at is null and retrieved_at is null and fresh_until is null end
  )
);
alter table public.cortex_source_status enable row level security;
alter table public.cortex_source_status force row level security;
revoke all on public.cortex_source_status from public, anon, authenticated, service_role;
do $pin$
declare owner_uuid uuid;
  owner_email text := lower(nullif(current_setting('cortex.owner_email', true), ''));
begin
  select u.id into strict owner_uuid from auth.users u
  where lower(u.email)=owner_email and u.email_confirmed_at is not null
    and u.is_anonymous is false and u.deleted_at is null
    and exists (select 1 from auth.identities i where i.user_id=u.id and i.provider='google');
  execute format($policy$
    create policy cortex_owner_read on public.cortex_source_status
    for select to authenticated using (
      owner_id=%L::uuid and owner_id=(select auth.uid())
      and (select auth.jwt()->>'is_anonymous')='false'
      and (select auth.jwt()->'app_metadata'->>'provider')='google'
      and lower((select auth.jwt()->>'email'))=%L
    )
  $policy$,owner_uuid,owner_email);
end
$pin$;
grant select (project_id, source, provenance, observed_at, retrieved_at, fresh_until)
  on public.cortex_source_status to authenticated;
commit;
