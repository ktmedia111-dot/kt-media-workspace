-- WhatsApp mesaj kayıtları (tüm cihazlarda ortak "gönderildi" işareti)
-- ve sabah hatırlatma bildirimi ayarı.
begin;

create table if not exists public.job_messages (
  job_id bigint not null references public.jobs(id) on delete cascade,
  kind text not null check (kind in ('hatirlat', 'teslim', 'odeme', 'ekip')),
  sent_at timestamptz not null default now(),
  sent_by uuid default auth.uid(),
  primary key (job_id, kind)
);

comment on table public.job_messages is
  'Hangi işe hangi WhatsApp mesajının gönderildiği. Mesaj metni ve tutar saklanmaz.';

alter table public.job_messages enable row level security;
grant select, insert, update, delete on table public.job_messages to authenticated;

drop policy if exists "job_messages read approved active members" on public.job_messages;
create policy "job_messages read approved active members"
  on public.job_messages for select to authenticated
  using (exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and approved is true and coalesce(active, true) is true
  ));

drop policy if exists "job_messages write approved active members" on public.job_messages;
create policy "job_messages write approved active members"
  on public.job_messages for insert to authenticated
  with check (
    sent_by = (select auth.uid())
    and exists (
      select 1 from public.profiles
      where id = (select auth.uid()) and approved is true and coalesce(active, true) is true
    )
  );

drop policy if exists "job_messages update approved active members" on public.job_messages;
create policy "job_messages update approved active members"
  on public.job_messages for update to authenticated
  using (exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and approved is true and coalesce(active, true) is true
  ))
  with check (sent_by = (select auth.uid()));

drop policy if exists "job_messages delete approved active members" on public.job_messages;
create policy "job_messages delete approved active members"
  on public.job_messages for delete to authenticated
  using (exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and approved is true and coalesce(active, true) is true
  ));

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.app_settings enable row level security;
grant select, insert, update on table public.app_settings to authenticated;

drop policy if exists "app_settings read approved active members" on public.app_settings;
create policy "app_settings read approved active members"
  on public.app_settings for select to authenticated
  using (exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and approved is true and coalesce(active, true) is true
  ));

drop policy if exists "app_settings admins insert" on public.app_settings;
create policy "app_settings admins insert"
  on public.app_settings for insert to authenticated
  with check (public.is_admin());

drop policy if exists "app_settings admins update" on public.app_settings;
create policy "app_settings admins update"
  on public.app_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Çekime kaç gün kala hatırlatılacağı (sabah bildirimi ve panodaki liste)
insert into public.app_settings (key, value) values ('reminder_days', '2'::jsonb)
  on conflict (key) do nothing;

commit;
