-- Run with `supabase test db` after applying the migrations to a local test DB.
-- Fixtures and storage rows roll back at the end of this test.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(9);

create temporary table compliance_test_fixture (
  provider_id uuid not null,
  verification_id uuid not null
);
create temporary table compliance_test_results (
  test_name text primary key,
  passed boolean not null
);
grant select on compliance_test_fixture to authenticated;
grant select, insert on compliance_test_results to authenticated;

with new_user as (
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values (
    gen_random_uuid(), '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated',
    gen_random_uuid()::text || '@compliance-test.invalid', 'test-hash',
    now(), '{"provider":"email"}'::jsonb,
    '{"role":"provider","full_name":"Test Provider","business_name":"Test Provider"}'::jsonb,
    now(), now()
  ) returning id
), new_verification as (
  insert into public.worker_verifications (provider_id, kind, issuing_authority, credential_name)
  select id, 'qualification', 'Test Authority', 'Test qualification' from new_user
  returning id, provider_id
), new_review as (
  insert into public.worker_verification_reviews
    (verification_id, reviewer_id, decision, internal_note)
  select id, provider_id, 'rejected', 'Internal staff note' from new_verification
  returning verification_id
)
insert into compliance_test_fixture (provider_id, verification_id)
select provider_id, id from new_verification;
insert into storage.objects (bucket_id, name)
select 'doorstep-verification-evidence', provider_id::text || '/qualification/private-evidence.pdf'
from compliance_test_fixture;

select set_config('request.jwt.claim.sub', (select provider_id::text from compliance_test_fixture), true);
set local role authenticated;

do $$
declare
  provider_id uuid;
  verification_count integer;
  evidence_visible integer;
  identity_row_blocked boolean := false;
  identity_file_blocked boolean := false;
  credential_row_blocked boolean := false;
  credential_file_blocked boolean := false;
begin
  select f.provider_id into provider_id from pg_temp.compliance_test_fixture f;

  select count(*) into verification_count from public.worker_verification_reviews;
  insert into pg_temp.compliance_test_results values ('internal_notes_hidden', verification_count = 0);

  insert into pg_temp.compliance_test_results
  select 'reviewer_note_not_on_provider_table', not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'worker_verifications'
      and column_name = 'reviewer_note'
  );

  select count(*) into evidence_visible from storage.objects
  where bucket_id = 'doorstep-verification-evidence'
    and name = provider_id::text || '/qualification/private-evidence.pdf';
  insert into pg_temp.compliance_test_results values ('evidence_read_blocked', evidence_visible = 0);

  begin
    insert into public.worker_verifications (provider_id, kind, credential_name, issuing_authority)
    values (provider_id, 'identity', 'Identity record', 'Test authority');
  exception when insufficient_privilege then
    identity_row_blocked := true;
  end;
  insert into pg_temp.compliance_test_results values ('identity_record_blocked', identity_row_blocked);

  begin
    insert into storage.objects (bucket_id, name)
    values ('doorstep-verification-evidence', provider_id::text || '/identity/document.jpg');
  exception when insufficient_privilege then
    identity_file_blocked := true;
  end;
  insert into pg_temp.compliance_test_results values ('identity_upload_blocked', identity_file_blocked);

  begin
    insert into public.worker_verifications (provider_id, kind, credential_name, issuing_authority)
    values (provider_id, 'qualification', 'Gated test qualification', 'Test authority');
  exception when insufficient_privilege then
    credential_row_blocked := true;
  end;
  insert into pg_temp.compliance_test_results values ('credential_submission_blocked', credential_row_blocked);

  begin
    insert into storage.objects (bucket_id, name)
    values ('doorstep-verification-evidence', provider_id::text || '/qualification/gated-document.pdf');
  exception when insufficient_privilege then
    credential_file_blocked := true;
  end;
  insert into pg_temp.compliance_test_results values ('credential_upload_blocked', credential_file_blocked);
end;
$$;

reset role;
select is(public.is_launch_gate_enabled(), true, 'database launch gate is enabled by default');
update public.launch_control set launch_gate = false, updated_at = now() where singleton;
select set_config('request.jwt.claim.sub', (select provider_id::text from compliance_test_fixture), true);
set local role authenticated;
select lives_ok(
  $$insert into public.worker_verifications (provider_id, kind, credential_name, issuing_authority)
    select provider_id, 'qualification', 'Allowed test qualification', 'Test authority' from pg_temp.compliance_test_fixture$$,
  'permitted credential submission works after the owner opens the database gate'
);
reset role;
update public.launch_control set launch_gate = true, updated_at = now() where singleton;

select ok((select passed from compliance_test_results where test_name = 'internal_notes_hidden'), 'providers cannot read internal review notes');
select ok((select passed from compliance_test_results where test_name = 'reviewer_note_not_on_provider_table'), 'internal note column is absent from provider-readable records');
select ok((select passed from compliance_test_results where test_name = 'evidence_read_blocked'), 'providers cannot read stored credential evidence directly');
select ok((select passed from compliance_test_results where test_name = 'identity_record_blocked'), 'providers cannot insert identity-verification records');
select ok((select passed from compliance_test_results where test_name = 'identity_upload_blocked'), 'providers cannot upload into the identity evidence path');
select ok((select passed from compliance_test_results where test_name = 'credential_submission_blocked'), 'providers cannot submit credentials while the launch gate is enabled');
select ok((select passed from compliance_test_results where test_name = 'credential_upload_blocked'), 'providers cannot upload credentials while the launch gate is enabled');
select * from finish();
rollback;
