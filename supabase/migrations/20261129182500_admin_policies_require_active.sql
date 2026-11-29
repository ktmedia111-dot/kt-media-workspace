begin;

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
      and role = 'admin'
      and approved is true
      and coalesce(active, true) is true
  );
$function$;

drop policy if exists "Admins can delete finance entries" on public.finance_entries;
create policy "Admins can delete finance entries"
  on public.finance_entries for delete to authenticated
  using (public.is_admin());

drop policy if exists "Admins can insert finance entries" on public.finance_entries;
create policy "Admins can insert finance entries"
  on public.finance_entries for insert to authenticated
  with check (created_by = (select auth.uid()) and public.is_admin());

drop policy if exists "Admins can read finance entries" on public.finance_entries;
create policy "Admins can read finance entries"
  on public.finance_entries for select to authenticated
  using (public.is_admin());

drop policy if exists "Admins can update finance entries" on public.finance_entries;
create policy "Admins can update finance entries"
  on public.finance_entries for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can delete finance job values" on public.finance_job_values;
create policy "Admins can delete finance job values"
  on public.finance_job_values for delete to authenticated
  using (public.is_admin());

drop policy if exists "Admins can insert finance job values" on public.finance_job_values;
create policy "Admins can insert finance job values"
  on public.finance_job_values for insert to authenticated
  with check (created_by = (select auth.uid()) and public.is_admin());

drop policy if exists "Admins can read finance job values" on public.finance_job_values;
create policy "Admins can read finance job values"
  on public.finance_job_values for select to authenticated
  using (public.is_admin());

drop policy if exists "Admins can update finance job values" on public.finance_job_values;
create policy "Admins can update finance job values"
  on public.finance_job_values for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

commit;
