create or replace function public.protect_madrasa_plan_cols()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null
     and (new.plan_name, new.max_students, new.status)
         is distinct from (old.plan_name, old.max_students, old.status)
     and public.get_user_role() is distinct from 'super_admin' then
    raise exception 'پلان، طلبہ حد اور ادارے کی حالت صرف سپر ایڈمن بدل سکتا ہے۔';
  end if;
  return new;
end $$;

create or replace trigger madrasas_protect_plan_trg
before update on public.madrasas
for each row execute function public.protect_madrasa_plan_cols();

create or replace function public.protect_super_admin_insert()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null
     and new.role = 'super_admin'
     and public.get_user_role() is distinct from 'super_admin' then
    raise exception 'سپر ایڈمن صرف سپر ایڈمن بنا سکتا ہے۔';
  end if;
  return new;
end $$;

create or replace trigger profiles_protect_insert_trg
before insert on public.profiles
for each row execute function public.protect_super_admin_insert();

do $$
declare d text;
begin
  d := pg_get_functiondef('public.delete_madrasa_completely(uuid)'::regprocedure);
  d := replace(d, $q$get_user_role() != 'super_admin'$q$, $q$get_user_role() IS DISTINCT FROM 'super_admin'$q$);
  if position($q$IS DISTINCT FROM 'super_admin'$q$ in d) = 0 then
    raise exception 'delete_madrasa_completely: expected role check not found';
  end if;
  execute d;
end $$;
