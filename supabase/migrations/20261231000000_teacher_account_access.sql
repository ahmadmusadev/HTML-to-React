-- A closed (banned) account loses data access at once, even while its token is still valid.
begin;

create or replace function public.get_user_role()
returns text language sql stable security definer set search_path = public
as $$
  select p.role from public.profiles p
  where p.id = auth.uid()
    and not exists (select 1 from auth.users u where u.id = p.id and u.banned_until > now());
$$;

create or replace function public.get_user_madrasa_id()
returns uuid language sql stable security definer set search_path = public
as $$
  select p.madrasa_id from public.profiles p
  where p.id = auth.uid()
    and not exists (select 1 from auth.users u where u.id = p.id and u.banned_until > now());
$$;

-- Return type changes, so the list function must be dropped and created again.
drop function if exists public.list_teacher_accounts(uuid);

create function public.list_teacher_accounts(p_madrasa_id uuid default null)
returns table (id uuid, full_name text, email text, phone text, created_at timestamptz, is_disabled boolean)
language sql stable security definer set search_path = public
as $$
  select p.id, p.full_name, u.email::text, p.phone, p.created_at,
         coalesce(u.banned_until > now(), false)
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.role = 'teacher'
    and (
      (public.get_user_role() = 'admin' and p.madrasa_id = public.get_user_madrasa_id())
      or (public.get_user_role() = 'super_admin' and p.madrasa_id = p_madrasa_id)
    )
  order by p.created_at;
$$;

revoke execute on function public.list_teacher_accounts(uuid) from public, anon;
grant execute on function public.list_teacher_accounts(uuid) to authenticated;

commit;
