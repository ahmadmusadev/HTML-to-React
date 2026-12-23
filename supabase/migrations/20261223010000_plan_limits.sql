create or replace function public.check_madrasa_student_quota()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_max int; v_count int;
begin
  if new.status in ('left', 'withdrawn', 'graduated') then return new; end if;

  if tg_op = 'UPDATE' and old.madrasa_id = new.madrasa_id
     and coalesce(old.status, 'active') not in ('left', 'withdrawn', 'graduated') then
    return new;
  end if;

  select max_students into v_max from public.madrasas
  where id = new.madrasa_id for no key update;
  v_max := coalesce(v_max, 50);

  select count(*) into v_count from public.students
  where madrasa_id = new.madrasa_id and id is distinct from new.id
    and coalesce(status, 'active') not in ('left', 'withdrawn', 'graduated');

  if v_count >= v_max then
    raise exception 'آپ کے ادارے کی منظور شدہ حد (% طلباء) مکمل ہو چکی ہے۔ مزید طلباء کے اندراج کے لیے برائے کرم اپنا پلان اپ گریڈ فرمائیں۔', v_max;
  end if;
  return new;
end $$;

create or replace function public.check_madrasa_teacher_quota()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_plan text; v_max int; v_count int;
begin
  if new.role is distinct from 'teacher' or new.madrasa_id is null then return new; end if;

  if exists (select 1 from public.profiles
             where id = new.id and role = 'teacher' and madrasa_id = new.madrasa_id) then
    return new;
  end if;

  select plan_name into v_plan from public.madrasas
  where id = new.madrasa_id for no key update;

  v_max := case coalesce(v_plan, 'free_maktab')
             when 'free_maktab' then 2
             when 'standard_madrasa' then 8
           end;
  if v_max is null then return new; end if;

  select count(*) into v_count from public.profiles
  where madrasa_id = new.madrasa_id and role = 'teacher' and id <> new.id;

  if v_count >= v_max then
    raise exception 'آپ کے پلان میں اساتذہ کے لاگ ان کی حد (%) مکمل ہو چکی ہے۔ مزید استاد شامل کرنے کے لیے پلان اپ گریڈ فرمائیں۔', v_max;
  end if;
  return new;
end $$;

create or replace trigger trg_check_teacher_quota
before insert or update of role, madrasa_id on public.profiles
for each row execute function public.check_madrasa_teacher_quota();
