begin;

drop policy if exists "jobs read authenticated" on public.jobs;
create policy "jobs read approved active members"
  on public.jobs for select to authenticated
  using (
    exists (
      select 1
      from public.profiles
      where id = (select auth.uid())
        and approved is true
        and coalesce(active, true) is true
    )
  );

drop policy if exists "jobs insert authenticated" on public.jobs;
create policy "jobs insert approved active members"
  on public.jobs for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1
      from public.profiles
      where id = (select auth.uid())
        and approved is true
        and coalesce(active, true) is true
    )
  );

commit;
