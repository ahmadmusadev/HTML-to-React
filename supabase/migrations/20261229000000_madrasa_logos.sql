begin;

create table if not exists public.madrasa_logos (
  madrasa_id uuid primary key references public.madrasas(id) on delete cascade,
  logo_data text null check (logo_data is null or (logo_data like 'data:image/%' and length(logo_data) <= 700000)),
  updated_at timestamptz not null default now()
);

alter table public.madrasa_logos enable row level security;
revoke all on public.madrasa_logos from anon, authenticated;
grant select, insert, update on public.madrasa_logos to authenticated;

drop policy if exists madrasa_logos_select on public.madrasa_logos;
create policy madrasa_logos_select on public.madrasa_logos
  for select to authenticated
  using (madrasa_id = public.get_user_madrasa_id() or public.get_user_role() = 'super_admin');

drop policy if exists madrasa_logos_insert on public.madrasa_logos;
create policy madrasa_logos_insert on public.madrasa_logos
  for insert to authenticated
  with check ((madrasa_id = public.get_user_madrasa_id() and public.get_user_role() = 'admin') or public.get_user_role() = 'super_admin');

drop policy if exists madrasa_logos_update on public.madrasa_logos;
create policy madrasa_logos_update on public.madrasa_logos
  for update to authenticated
  using ((madrasa_id = public.get_user_madrasa_id() and public.get_user_role() = 'admin') or public.get_user_role() = 'super_admin')
  with check ((madrasa_id = public.get_user_madrasa_id() and public.get_user_role() = 'admin') or public.get_user_role() = 'super_admin');

commit;
