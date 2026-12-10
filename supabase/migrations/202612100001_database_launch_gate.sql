-- Keep pre-launch restrictions enforceable through the Supabase API itself.
-- The application LAUNCH_GATE must also be explicitly disabled after review.
create table if not exists public.launch_control (
  singleton boolean primary key default true check (singleton),
  launch_gate boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.launch_control (singleton, launch_gate)
values (true, true)
on conflict (singleton) do nothing;

alter table public.launch_control enable row level security;
revoke all on public.launch_control from anon, authenticated;

create or replace function public.is_launch_gate_enabled()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((select control.launch_gate from public.launch_control control where control.singleton), true);
$$;
revoke all on function public.is_launch_gate_enabled() from public;
grant execute on function public.is_launch_gate_enabled() to authenticated;

-- Providers have no download route for credential evidence. Keep evidence
-- viewable only by compliance staff through the audited signed-URL flow.
drop policy if exists "verification_evidence_read_owner_admin" on storage.objects;
create policy "verification_evidence_read_owner_admin" on storage.objects
  for select to authenticated using (
    bucket_id = 'doorstep-verification-evidence'
    and public.is_compliance_admin()
  );

drop policy if exists "worker_verifications_submit_owner" on public.worker_verifications;
create policy "worker_verifications_submit_owner" on public.worker_verifications
  for insert to authenticated with check (
    not public.is_launch_gate_enabled()
    and provider_id = (select auth.uid())
    and kind in ('qualification', 'professional_licence', 'reference')
    and status = 'pending' and reviewed_at is null
    and (evidence_path is null or evidence_path like (provider_id::text || '/' || kind || '/%'))
    and exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'provider')
  );

drop policy if exists "verification_evidence_insert_provider" on storage.objects;
create policy "verification_evidence_insert_provider" on storage.objects
  for insert to authenticated with check (
    not public.is_launch_gate_enabled()
    and bucket_id = 'doorstep-verification-evidence'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and (storage.foldername(name))[2] in ('qualification', 'professional_licence', 'reference')
    and exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'provider')
  );
