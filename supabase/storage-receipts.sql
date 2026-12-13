-- FinTrack receipts: Storage access rules (unit 2.7).
--
-- Run by the owner in the Supabase dashboard → SQL Editor, once per project (development first, then
-- production before the merge). The `storage` schema belongs to Supabase, so this is not a Prisma
-- migration. The agent never runs it.
--
-- Before running it, create the bucket in Storage → New bucket:
--   name `receipts`, Public OFF, file size limit 5 MB,
--   allowed MIME types: image/jpeg, image/png, image/webp, application/pdf
--
-- Files live at <user_id>/<attachment_id>.<jpg|png|webp|pdf>. Each signed-in user may read, add and
-- delete only inside their own folder, and only once their session meets 2FA. There is no `update`
-- policy, so a stored file can't be overwritten or moved. The app uses the user's own session for all
-- Storage work, never a secret key. See context/feature-specs/phase-2/2.7-receipt-attachments.md → Storage Setup.
--
-- If Supabase refuses `create policy` ("must be owner of table objects"), add the three policies in
-- Storage → Policies instead, with the same operations, role and conditions.
--
-- Safe to run again: the function is replaced and each policy is dropped first.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- True when the session is at aal2, or the user has no verified 2FA factor (invariant 6). A security
-- definer function, because the `authenticated` role can't read auth.mfa_factors itself
-- (supabase/supabase pull request #42659). It only ever answers about the caller.
create or replace function private.session_meets_2fa() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = (select auth.uid()) and f.status = 'verified'
      );
$$;
revoke all on function private.session_meets_2fa() from public;
grant execute on function private.session_meets_2fa() to authenticated;

drop policy if exists "receipts_select_own" on storage.objects;
create policy "receipts_select_own" on storage.objects for select to authenticated
  using (bucket_id = 'receipts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.session_meets_2fa()));

drop policy if exists "receipts_insert_own" on storage.objects;
create policy "receipts_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.session_meets_2fa()));

drop policy if exists "receipts_delete_own" on storage.objects;
create policy "receipts_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'receipts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.session_meets_2fa()));
