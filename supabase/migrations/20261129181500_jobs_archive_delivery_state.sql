begin;

alter table public.jobs
  add column if not exists delivery_completed boolean not null default false,
  add column if not exists is_archived boolean not null default false;

update public.jobs
set delivery_completed = true,
    is_archived = true
where status = 'Teslim Edildi'
  and (delivery_completed is distinct from true or is_archived is distinct from true);

grant select (delivery_completed, is_archived)
  on table public.jobs to authenticated;
grant update (delivery_completed, is_archived)
  on table public.jobs to authenticated;

comment on column public.jobs.delivery_completed is
  'Whether the customer delivery has been completed; job workflow status remains independent.';
comment on column public.jobs.is_archived is
  'Whether the job is hidden from active work lists and shown in the archive.';

commit;
