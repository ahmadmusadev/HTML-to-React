-- Read-only list of teacher login accounts for one madrasa.
-- Email lives in auth.users, so a SECURITY DEFINER function is required.
-- Admins always get their own madrasa; only super_admin may choose one.
create or replace function public.list_teacher_accounts(p_madrasa_id uuid default null)
returns table (id uuid, full_name text, email text, phone text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.full_name, u.email::text, p.phone, p.created_at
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
