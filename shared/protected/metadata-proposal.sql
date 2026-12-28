-- REVIEW ONLY: supply the authorized owner email via a trusted database session setting cortex.owner_email; no default.
-- REVIEW ONLY. Do not execute until separate owner review & approval.
-- Incremental owner-only metadata population proposal for newly verified official archives
-- (P08 water extent, P13 snow/glacier, P16 ocean sea-level departure, P20 ESA WorldCover).
-- Assumes public.cortex_source_status already exists from review-only.sql (8 observed, 12 unknown).
-- Preserves RLS owner-read-only boundary; replaces only the matching 'unknown' placeholders
-- or inserts new observed records pinned to the single verified non-anonymous Google owner.

begin;
do $propose$
declare owner_uuid uuid;
  owner_email text := lower(nullif(current_setting('cortex.owner_email', true), ''));
begin
  select u.id into strict owner_uuid from auth.users u
  where lower(u.email)=owner_email and u.email_confirmed_at is not null
    and u.is_anonymous is false and u.deleted_at is null
    and exists (select 1 from auth.identities i where i.user_id=u.id and i.provider='google');

  -- Clear 'unknown' placeholder rows ONLY for the 4 newly verified modules (never touches 07,10,11,12,14,18,19).
  delete from public.cortex_source_status
  where owner_id=owner_uuid and project_id in (8, 13, 16, 20) and provenance='unknown';

  insert into public.cortex_source_status (owner_id, project_id, source, provenance, observed_at, retrieved_at, fresh_until) values
    (owner_uuid, 8,  'OPERA_DSWX_HLS_V1',      'observed', '2024-01-13T05:22:59+00:00', '2026-12-24T05:16:27+00:00', null),
    (owner_uuid, 13, 'NASA_POWER_MOD10A1_061', 'observed', '2024-02-07T00:00:00+00:00', '2026-12-24T05:16:38+00:00', null),
    (owner_uuid, 16, 'NOAA_COOPS_MONTHLY_MSL', 'observed', '2023-12-01T00:00:00+00:00', '2026-12-24T05:16:41+00:00', null),
    (owner_uuid, 20, 'ESA_WORLDCOVER_N21E078', 'observed', '2021-12-31T23:59:59+00:00', '2026-12-24T05:16:43+00:00', null)
  on conflict (owner_id, project_id, source, provenance) do nothing;
end
$propose$;
commit;
