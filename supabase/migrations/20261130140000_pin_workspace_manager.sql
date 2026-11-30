begin;

-- Restrict Workspace administration to the explicitly authorized manager account.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and id = '9c5def37-f52f-4716-ac2c-41c73bd172ef'::uuid
      and role = 'admin'
      and approved is true
      and coalesce(active, true) is true
  );
$function$;

-- Reuse the same allowlist for this policy, which previously checked role directly.
drop policy if exists "Approved admins can delete completed urgent tasks"
  on public.urgent_tasks;

create policy "Approved admins can delete completed urgent tasks"
  on public.urgent_tasks
  for delete
  to authenticated
  using (completed is true and public.is_admin());

commit;
