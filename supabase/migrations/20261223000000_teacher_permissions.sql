drop policy if exists "Teacher view fees in own madrasa" on public.fees;
drop policy if exists "Teacher delete own tasks" on public.institution_tasks;
drop policy if exists "Teacher view institution_tasks in own madrasa" on public.institution_tasks;
drop policy if exists "Teacher insert own tasks in madrasa" on public.institution_tasks;
drop policy if exists "Teacher update own or assigned tasks" on public.institution_tasks;

do $$
declare
  t text;
  c text := $c$public.get_user_role() = 'teacher' and madrasa_id = public.get_user_madrasa_id()$c$;
begin
  foreach t in array array['student_attendance','monthly_evaluations','monthly_literacy',
    'daily_academic_records','hifz_records','student_para_records','hifz_completion_forms',
    'hifz_half_year_records','exam_miqdar','exam_results'] loop
    execute format('drop policy if exists %I on public.%I', 'Teacher manage '||t||' in own madrasa', t);
    execute format('drop policy if exists %I on public.%I', 'teacher_select_'||t, t);
    execute format('drop policy if exists %I on public.%I', 'teacher_insert_'||t, t);
    execute format('drop policy if exists %I on public.%I', 'teacher_update_'||t, t);
    execute format('create policy %I on public.%I for select using (%s)', 'teacher_select_'||t, t, c);
    if t not in ('student_para_records','hifz_completion_forms') then
      execute format('create policy %I on public.%I for insert with check (%s)', 'teacher_insert_'||t, t, c);
      execute format('create policy %I on public.%I for update using (%s) with check (%s)', 'teacher_update_'||t, t, c, c);
    end if;
  end loop;

  foreach t in array array['staff','staff_attendance'] loop
    execute format('drop policy if exists %I on public.%I', t||'_select_own_madrasa', t);
    execute format($f$create policy %I on public.%I for select using (
      public.get_user_role() = 'super_admin'
      or (public.get_user_role() = 'admin' and madrasa_id = public.get_user_madrasa_id()))$f$,
      t||'_select_own_madrasa', t);
  end loop;
end $$;
