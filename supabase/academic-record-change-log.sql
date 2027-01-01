-- Academic Records change log (additive).
-- Adds an append-only log of academic record changes, written by database triggers
-- so every change is captured no matter which client makes it.
-- Does not change existing tables, columns, rows, or policies.

create table if not exists public.academic_record_change_log (
  id uuid primary key default gen_random_uuid(),
  changed_at timestamptz not null default now(),
  actor_user_id uuid,
  actor_email text,
  actor_kind text not null default 'system',
  student_id uuid,
  school_year_record_id uuid,
  school_year text,
  grade_entry_id uuid,
  course_label text,
  event text not null,
  field_name text,
  old_value text,
  new_value text,
  missing_items text[],
  note text
);

comment on table public.academic_record_change_log is
  'Append-only history of academic record submissions, confirmations, admin reopens, and course/grade/attendance edits. Written only by triggers.';

create index if not exists academic_record_change_log_year_idx
  on public.academic_record_change_log (school_year_record_id, changed_at desc);
create index if not exists academic_record_change_log_student_idx
  on public.academic_record_change_log (student_id, changed_at desc);

alter table public.academic_record_change_log enable row level security;

revoke all on table public.academic_record_change_log from public, anon, authenticated;
grant select on table public.academic_record_change_log to authenticated;
grant select, insert on table public.academic_record_change_log to service_role;

drop policy if exists "Families read own academic record change log" on public.academic_record_change_log;
create policy "Families read own academic record change log"
on public.academic_record_change_log
for select
to authenticated
using (
  exists (
    select 1
    from public.students s
    where s.id = academic_record_change_log.student_id
      and s.family_user_id = (select auth.uid())
  )
);

drop policy if exists "Staff read all academic record change log" on public.academic_record_change_log;
create policy "Staff read all academic record change log"
on public.academic_record_change_log
for select
to authenticated
using (
  coalesce((select auth.jwt()) ->> 'email', '') = 'sjesimon@gmail.com'
  or (select public.staff_has_admin_section('families'))
  or (select public.staff_has_admin_section('academic'))
);

-- Helpers -----------------------------------------------------------------

create or replace function public.academic_record_parse_percent(v text)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  raw text;
  num numeric;
begin
  raw := replace(btrim(coalesce(v, '')), '%', '');
  if raw = '' then
    return null;
  end if;
  begin
    num := raw::numeric;
  exception when others then
    return null;
  end;
  if num < 0 or num > 100 then
    return null;
  end if;
  return round(num, 1);
end;
$$;

create or replace function public.academic_record_effective_final(s1 text, s2 text, final_grade text, grade_level text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  p1 numeric := public.academic_record_parse_percent(s1);
  p2 numeric := public.academic_record_parse_percent(s2);
  has1 boolean := btrim(coalesce(s1, '')) <> '';
  has2 boolean := btrim(coalesce(s2, '')) <> '';
  hs boolean := btrim(coalesce(grade_level, '')) in ('9', '10', '11', '12');
begin
  if p1 is not null and p2 is not null then
    return round((p1 + p2) / 2)::text;
  end if;
  if p1 is not null and not has2 then
    return trim_scale(p1)::text;
  end if;
  if p2 is not null and not has1 then
    return trim_scale(p2)::text;
  end if;
  if hs then
    return '';
  end if;
  return btrim(coalesce(final_grade, ''));
end;
$$;

-- Mirrors yearCompletionMissingItems() in assets/academic-records.js.
create or replace function public.academic_record_year_missing_items(p_year_id uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  yr public.student_school_years%rowtype;
  g record;
  missing text[] := '{}';
  named_count integer := 0;
  hs boolean;
  label text;
  name text;
  s1 text;
  s2 text;
  idx integer := 0;
begin
  select * into yr from public.student_school_years where id = p_year_id;
  if not found then
    return missing;
  end if;
  hs := btrim(coalesce(yr.grade_level, '')) in ('9', '10', '11', '12');

  select count(*) into named_count
  from public.grade_entries
  where school_year_record_id = p_year_id
    and btrim(coalesce(course_name, '')) <> '';
  if named_count = 0 then
    missing := missing || 'Add at least one course with a course name.'::text;
  end if;

  for g in
    select * from public.grade_entries
    where school_year_record_id = p_year_id
    order by sort_order, created_at
  loop
    idx := idx + 1;
    name := btrim(coalesce(g.course_name, ''));
    s1 := btrim(coalesce(g.semester_1_grade, ''));
    s2 := btrim(coalesce(g.semester_2_grade, ''));
    if name = '' and s1 = '' and s2 = '' then
      continue;
    end if;
    label := case
      when name <> '' then '"' || name || '"'
      when coalesce(g.course_type, '') <> '' then 'the ' || g.course_type || ' row'
      else 'course row ' || idx
    end;
    if name = '' then
      missing := missing || ('Enter a course name for ' || label);
    end if;
    if s1 = '' then
      missing := missing || ('Enter the Semester 1 grade for ' || label);
    end if;
    if s2 = '' then
      missing := missing || ('Enter the Semester 2 grade for ' || label);
    end if;
    if name <> '' and (s1 <> '' or s2 <> '')
       and btrim(coalesce(public.academic_record_effective_final(g.semester_1_grade, g.semester_2_grade, g.final_grade, yr.grade_level), '')) = '' then
      missing := missing || ('Enter the final grade for ' || label);
    end if;
    if hs and s2 <> '' and public.academic_record_parse_percent(s2) is null then
      missing := missing || ('Use a percentage for the Semester 2 grade for ' || label);
    end if;
  end loop;

  if yr.semester_1_attendance_days is null then
    missing := missing || 'Enter Semester 1 attendance (school days attended).'::text;
  end if;
  if yr.semester_2_attendance_days is null then
    missing := missing || 'Enter Semester 2 attendance (school days attended).'::text;
  end if;

  select coalesce(array_agg(distinct m), '{}') into missing from unnest(missing) m;
  return missing;
end;
$$;

create or replace function public.academic_record_log_write(
  p_event text,
  p_student_id uuid,
  p_year_id uuid,
  p_school_year text,
  p_grade_entry_id uuid,
  p_course_label text,
  p_field text,
  p_old text,
  p_new text,
  p_missing text[] default null,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := coalesce(auth.jwt() ->> 'email', '');
  v_kind text;
begin
  if v_uid is null then
    v_kind := 'system';
  elsif v_email = 'sjesimon@gmail.com'
     or public.staff_has_admin_section('families')
     or public.staff_has_admin_section('academic') then
    v_kind := 'staff';
  else
    v_kind := 'family';
  end if;

  insert into public.academic_record_change_log (
    actor_user_id, actor_email, actor_kind, student_id, school_year_record_id, school_year,
    grade_entry_id, course_label, event, field_name, old_value, new_value, missing_items, note
  ) values (
    v_uid, nullif(v_email, ''), v_kind, p_student_id, p_year_id, p_school_year,
    p_grade_entry_id, p_course_label, p_event, p_field, p_old, p_new, p_missing, p_note
  );
exception when others then
  -- Never block a family's save because the log failed.
  raise warning 'academic record change log failed: %', sqlerrm;
end;
$$;

-- student_school_years trigger ---------------------------------------------

create or replace function public.academic_record_log_year_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  missing text[];
  ack text;
begin
  if tg_op = 'INSERT' then
    perform public.academic_record_log_write(
      'record_created', new.student_id, new.id, new.school_year, null, null,
      null, null, null, null, new.entry_type);
    return new;
  end if;

  if tg_op = 'DELETE' then
    perform public.academic_record_log_write(
      'record_deleted', old.student_id, old.id, old.school_year, null, null,
      null, null, null, null, old.entry_type);
    return old;
  end if;

  -- Admin reopen
  if new.admin_reopened_at is not null and new.admin_reopened_at is distinct from old.admin_reopened_at then
    perform public.academic_record_log_write(
      'admin_reopened', new.student_id, new.id, new.school_year, null, null,
      'locks',
      concat_ws(', ',
        'semester_1_locked=' || old.semester_1_locked,
        'semester_2_locked=' || old.semester_2_locked,
        'year_locked=' || old.year_locked),
      concat_ws(', ',
        'semester_1_locked=' || new.semester_1_locked,
        'semester_2_locked=' || new.semester_2_locked,
        'year_locked=' || new.year_locked),
      null, new.admin_reopened_note);
  end if;

  -- Semester 1 submitted
  if new.semester_1_submitted_at is distinct from old.semester_1_submitted_at and new.semester_1_submitted_at is not null then
    perform public.academic_record_log_write(
      'semester_1_submitted', new.student_id, new.id, new.school_year, null, null,
      'semester_1_submitted_at', old.semester_1_submitted_at::text, new.semester_1_submitted_at::text,
      null, case when coalesce(new.semester_1_ack_name, '') <> '' then 'Signed by ' || new.semester_1_ack_name end);
  end if;

  -- Semester 2 submitted (new flow does not lock the year here)
  if new.semester_2_submitted_at is distinct from old.semester_2_submitted_at and new.semester_2_submitted_at is not null then
    perform public.academic_record_log_write(
      'semester_2_submitted', new.student_id, new.id, new.school_year, null, null,
      'semester_2_submitted_at', old.semester_2_submitted_at::text, new.semester_2_submitted_at::text,
      null, case when coalesce(new.semester_2_ack_name, '') <> '' then 'Signed by ' || new.semester_2_ack_name end);
  end if;

  -- Whole-year confirmation (new flow sets year_locked; old flow set semester_2_locked on Semester 2 submit)
  if (new.year_locked and not old.year_locked)
     or (new.entry_type = 'current' and new.semester_2_locked and not old.semester_2_locked and not new.year_locked
         and new.semester_2_submitted_at is not distinct from old.semester_2_submitted_at) then
    missing := public.academic_record_year_missing_items(new.id);
    ack := coalesce(nullif(new.year_ack_name, ''), nullif(new.semester_2_ack_name, ''));
    perform public.academic_record_log_write(
      case when coalesce(array_length(missing, 1), 0) > 0 then 'year_confirmed_with_missing' else 'year_confirmed' end,
      new.student_id, new.id, new.school_year, null, null,
      'year_locked',
      'year_locked=' || old.year_locked || ', semester_2_locked=' || old.semester_2_locked,
      'year_locked=' || new.year_locked || ', semester_2_locked=' || new.semester_2_locked,
      case when coalesce(array_length(missing, 1), 0) > 0 then missing end,
      case when ack is not null then 'Signed by ' || ack end);
  end if;

  -- Attendance edits
  if new.semester_1_attendance_days is distinct from old.semester_1_attendance_days then
    perform public.academic_record_log_write(
      'attendance_edited', new.student_id, new.id, new.school_year, null, null,
      'semester_1_attendance_days', old.semester_1_attendance_days::text, new.semester_1_attendance_days::text);
  end if;
  if new.semester_2_attendance_days is distinct from old.semester_2_attendance_days then
    perform public.academic_record_log_write(
      'attendance_edited', new.student_id, new.id, new.school_year, null, null,
      'semester_2_attendance_days', old.semester_2_attendance_days::text, new.semester_2_attendance_days::text);
  end if;

  -- Other lock changes not already described by a submit, confirmation, or reopen
  if new.semester_1_locked is distinct from old.semester_1_locked
     and not (new.semester_1_submitted_at is distinct from old.semester_1_submitted_at)
     and not (new.admin_reopened_at is distinct from old.admin_reopened_at)
     and not (new.year_locked and not old.year_locked) then
    perform public.academic_record_log_write(
      'lock_changed', new.student_id, new.id, new.school_year, null, null,
      'semester_1_locked', old.semester_1_locked::text, new.semester_1_locked::text);
  end if;

  return new;
end;
$$;

-- grade_entries trigger ----------------------------------------------------

create or replace function public.academic_record_log_grade_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  yr public.student_school_years%rowtype;
  year_id uuid;
  label text;
  f text;
  oldv text;
  newv text;
begin
  year_id := case when tg_op = 'DELETE' then old.school_year_record_id else new.school_year_record_id end;
  select * into yr from public.student_school_years where id = year_id;

  if tg_op = 'INSERT' then
    label := nullif(btrim(coalesce(new.course_name, '')), '');
    perform public.academic_record_log_write(
      'course_added', yr.student_id, year_id, yr.school_year, new.id, label,
      'course_name', null, label, null,
      case when coalesce(new.course_type, '') <> '' then 'Course type ' || new.course_type end);
    return new;
  end if;

  if tg_op = 'DELETE' then
    label := nullif(btrim(coalesce(old.course_name, '')), '');
    perform public.academic_record_log_write(
      'course_removed', yr.student_id, year_id, yr.school_year, old.id, label,
      'course_name', label, null, null,
      concat_ws(', ',
        case when coalesce(old.semester_1_grade, '') <> '' then 'Semester 1 ' || old.semester_1_grade end,
        case when coalesce(old.semester_2_grade, '') <> '' then 'Semester 2 ' || old.semester_2_grade end,
        case when coalesce(old.final_grade, '') <> '' then 'Final ' || old.final_grade end));
    return old;
  end if;

  label := coalesce(nullif(btrim(coalesce(new.course_name, '')), ''), nullif(btrim(coalesce(old.course_name, '')), ''));

  foreach f in array array['course_name', 'course_type', 'semester_1_grade', 'semester_2_grade', 'final_grade']
  loop
    oldv := case f
      when 'course_name' then old.course_name
      when 'course_type' then old.course_type
      when 'semester_1_grade' then old.semester_1_grade
      when 'semester_2_grade' then old.semester_2_grade
      else old.final_grade end;
    newv := case f
      when 'course_name' then new.course_name
      when 'course_type' then new.course_type
      when 'semester_1_grade' then new.semester_1_grade
      when 'semester_2_grade' then new.semester_2_grade
      else new.final_grade end;
    if nullif(btrim(coalesce(oldv, '')), '') is distinct from nullif(btrim(coalesce(newv, '')), '') then
      perform public.academic_record_log_write(
        case when f in ('course_name', 'course_type') then 'course_edited' else 'grade_edited' end,
        yr.student_id, year_id, yr.school_year, new.id, label,
        f, oldv, newv);
    end if;
  end loop;

  return new;
end;
$$;

revoke all on function public.academic_record_parse_percent(text) from public, anon, authenticated;
revoke all on function public.academic_record_effective_final(text, text, text, text) from public, anon, authenticated;
revoke all on function public.academic_record_year_missing_items(uuid) from public, anon, authenticated;
revoke all on function public.academic_record_log_write(text, uuid, uuid, text, uuid, text, text, text, text, text[], text) from public, anon, authenticated;
revoke all on function public.academic_record_log_year_changes() from public, anon, authenticated;
revoke all on function public.academic_record_log_grade_changes() from public, anon, authenticated;

drop trigger if exists academic_record_log_year_changes on public.student_school_years;
create trigger academic_record_log_year_changes
after insert or update or delete on public.student_school_years
for each row execute function public.academic_record_log_year_changes();

drop trigger if exists academic_record_log_grade_changes on public.grade_entries;
create trigger academic_record_log_grade_changes
after insert or update or delete on public.grade_entries
for each row execute function public.academic_record_log_grade_changes();
