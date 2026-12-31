begin;

-- Exam sheet entry: per-student marks for one class exam (shashmahi / salana).
create table if not exists public.exam_sheet_marks (
  id uuid primary key default gen_random_uuid(),
  madrasa_id uuid not null references public.madrasas(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  class_id uuid references public.classes(id) on delete set null,
  exam_type text not null check (exam_type in ('shashmahi', 'salana')),
  year integer not null,
  para smallint null check (para is null or (para between 1 and 30)),
  ruku smallint null check (ruku is null or ruku >= 0),
  q1 smallint null check (q1 is null or (q1 between 0 and 15)),
  q2 smallint null check (q2 is null or (q2 between 0 and 15)),
  q3 smallint null check (q3 is null or (q3 between 0 and 15)),
  q4 smallint null check (q4 is null or (q4 between 0 and 15)),
  tajweed smallint null check (tajweed is null or (tajweed between 0 and 10)),
  duas_namaz smallint null check (duas_namaz is null or (duas_namaz between 0 and 10)),
  cleanliness smallint null check (cleanliness is null or (cleanliness between 0 and 10)),
  confidence smallint null check (confidence is null or (confidence between 0 and 10)),
  is_absent boolean not null default false,
  remarks text,
  total_hifz smallint generated always as (
    case when is_absent then null else q1 + q2 + q3 + q4 end
  ) stored,
  total_marks smallint generated always as (
    case when is_absent then null
      else q1 + q2 + q3 + q4 + tajweed + duas_namaz + cleanliness + confidence
    end
  ) stored,
  grade text generated always as (
    case
      when is_absent then null
      when (q1 + q2 + q3 + q4 + tajweed + duas_namaz + cleanliness + confidence) >= 90 then 'ممتاز'
      when (q1 + q2 + q3 + q4 + tajweed + duas_namaz + cleanliness + confidence) >= 80 then 'جید جداً'
      when (q1 + q2 + q3 + q4 + tajweed + duas_namaz + cleanliness + confidence) >= 70 then 'جید'
      when (q1 + q2 + q3 + q4 + tajweed + duas_namaz + cleanliness + confidence) >= 60 then 'مقبول'
      else 'راسب'
    end
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (madrasa_id, student_id, exam_type, year),
  check (
    (is_absent
      and q1 is null and q2 is null and q3 is null and q4 is null
      and tajweed is null and duas_namaz is null and cleanliness is null and confidence is null)
    or
    (not is_absent
      and q1 is not null and q2 is not null and q3 is not null and q4 is not null
      and tajweed is not null and duas_namaz is not null and cleanliness is not null and confidence is not null)
  )
);

create index if not exists idx_exam_sheet_marks_madrasa_class_exam_year
  on public.exam_sheet_marks (madrasa_id, class_id, exam_type, year);

-- Sheet-level fields for one class exam.
create table if not exists public.exam_sheets (
  id uuid primary key default gen_random_uuid(),
  madrasa_id uuid not null references public.madrasas(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  exam_type text not null check (exam_type in ('shashmahi', 'salana')),
  year integer not null,
  overall_report text,
  examiner_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (madrasa_id, class_id, exam_type, year)
);

alter table public.exam_sheet_marks enable row level security;
alter table public.exam_sheets enable row level security;

revoke all on public.exam_sheet_marks from anon, authenticated;
revoke all on public.exam_sheets from anon, authenticated;

grant select, insert, update, delete on public.exam_sheet_marks to authenticated;
grant select, insert, update, delete on public.exam_sheets to authenticated;

-- ============================================================================
-- exam_sheet_marks policies: admin and super_admin only, no teacher / anon.
-- ============================================================================
drop policy if exists exam_sheet_marks_select on public.exam_sheet_marks;
create policy exam_sheet_marks_select on public.exam_sheet_marks
  for select to authenticated
  using (
    public.get_user_role() in ('admin', 'super_admin')
    and madrasa_id = public.get_user_madrasa_id()
  );

drop policy if exists exam_sheet_marks_insert on public.exam_sheet_marks;
create policy exam_sheet_marks_insert on public.exam_sheet_marks
  for insert to authenticated
  with check (
    public.get_user_role() in ('admin', 'super_admin')
    and madrasa_id = public.get_user_madrasa_id()
    and (
      exam_sheet_marks.class_id is null
      or exists (
        select 1 from public.classes c
        where c.id = exam_sheet_marks.class_id
          and c.madrasa_id = exam_sheet_marks.madrasa_id
      )
    )
    and exists (
      select 1 from public.students s
      where s.id = exam_sheet_marks.student_id
        and s.madrasa_id = exam_sheet_marks.madrasa_id
    )
  );

drop policy if exists exam_sheet_marks_update on public.exam_sheet_marks;
create policy exam_sheet_marks_update on public.exam_sheet_marks
  for update to authenticated
  using (
    public.get_user_role() in ('admin', 'super_admin')
    and madrasa_id = public.get_user_madrasa_id()
  )
  with check (
    public.get_user_role() in ('admin', 'super_admin')
    and madrasa_id = public.get_user_madrasa_id()
    and (
      exam_sheet_marks.class_id is null
      or exists (
        select 1 from public.classes c
        where c.id = exam_sheet_marks.class_id
          and c.madrasa_id = exam_sheet_marks.madrasa_id
      )
    )
    and exists (
      select 1 from public.students s
      where s.id = exam_sheet_marks.student_id
        and s.madrasa_id = exam_sheet_marks.madrasa_id
    )
  );

drop policy if exists exam_sheet_marks_delete on public.exam_sheet_marks;
create policy exam_sheet_marks_delete on public.exam_sheet_marks
  for delete to authenticated
  using (
    public.get_user_role() in ('admin', 'super_admin')
    and madrasa_id = public.get_user_madrasa_id()
  );

-- ============================================================================
-- exam_sheets policies: admin and super_admin only, no teacher / anon.
-- ============================================================================
drop policy if exists exam_sheets_select on public.exam_sheets;
create policy exam_sheets_select on public.exam_sheets
  for select to authenticated
  using (
    public.get_user_role() in ('admin', 'super_admin')
    and madrasa_id = public.get_user_madrasa_id()
  );

drop policy if exists exam_sheets_insert on public.exam_sheets;
create policy exam_sheets_insert on public.exam_sheets
  for insert to authenticated
  with check (
    public.get_user_role() in ('admin', 'super_admin')
    and madrasa_id = public.get_user_madrasa_id()
    and exists (
      select 1 from public.classes c
      where c.id = exam_sheets.class_id
        and c.madrasa_id = exam_sheets.madrasa_id
    )
  );

drop policy if exists exam_sheets_update on public.exam_sheets;
create policy exam_sheets_update on public.exam_sheets
  for update to authenticated
  using (
    public.get_user_role() in ('admin', 'super_admin')
    and madrasa_id = public.get_user_madrasa_id()
  )
  with check (
    public.get_user_role() in ('admin', 'super_admin')
    and madrasa_id = public.get_user_madrasa_id()
    and exists (
      select 1 from public.classes c
      where c.id = exam_sheets.class_id
        and c.madrasa_id = exam_sheets.madrasa_id
    )
  );

drop policy if exists exam_sheets_delete on public.exam_sheets;
create policy exam_sheets_delete on public.exam_sheets
  for delete to authenticated
  using (
    public.get_user_role() in ('admin', 'super_admin')
    and madrasa_id = public.get_user_madrasa_id()
  );

commit;
