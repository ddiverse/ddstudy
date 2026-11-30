-- =====================================================================
-- 우리집 공부 (ddstudy) : Supabase 스키마
-- Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여넣고 Run 하세요.
-- 그다음 family.sql 을 (이메일을 고친 뒤) 실행하세요.
-- 여러 번 실행해도 안전하도록 작성했습니다(기존 데이터는 유지).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 테이블
-- ---------------------------------------------------------------------
create table if not exists public.children (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  default_study_min int not null default 45 check (default_study_min between 1 and 180),
  default_break_min int not null default 10 check (default_break_min between 0 and 60),
  sort int not null default 0
);

-- 미리 등록한 가족 계정(구글 이메일). 여기에 없는 계정은 아무것도 볼 수 없다.
create table if not exists public.family_members (
  email text primary key check (email = lower(email)),
  role text not null check (role in ('parent', 'child')),
  child_id uuid references public.children(id) on delete cascade,
  display_name text not null,
  check ((role = 'child') = (child_id is not null))
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  task_date date not null,
  subject text not null,
  title text not null,
  target_amount int not null check (target_amount between 1 and 10000),
  unit text not null,
  study_min int not null check (study_min between 1 and 180),
  break_min int not null check (break_min between 0 and 60),
  done_amount int not null default 0 check (done_amount >= 0),
  study_seconds int not null default 0 check (study_seconds >= 0),
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tasks_child_date on public.tasks (child_id, task_date);

-- 공부 한 번(타이머 한 번)마다 남는 기록. timer_id 가 unique 라서 같은 타이머가 두 번 저장될 수 없다.
create table if not exists public.study_logs (
  id uuid primary key default gen_random_uuid(),
  timer_id uuid not null unique,
  task_id uuid not null references public.tasks(id) on delete cascade,
  child_id uuid not null references public.children(id) on delete cascade,
  study_seconds int not null,
  amount int not null,
  created_at timestamptz not null default now()
);

-- 아이 한 명당 활성 타이머는 하나(공부/휴식 합쳐서) : child_id 가 기본키.
-- 남은 시간 = duration - (elapsed_before + (running 이면 now - run_started_at)), 0 아래로 내려가지 않음
create table if not exists public.active_timers (
  child_id uuid primary key references public.children(id) on delete cascade,
  id uuid not null unique default gen_random_uuid(),
  kind text not null check (kind in ('study', 'break')),
  task_id uuid references public.tasks(id) on delete cascade,
  status text not null check (status in ('running', 'paused', 'stopped')),
  duration_seconds int not null,
  elapsed_before int not null default 0,
  run_started_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 권한 도우미 (로그인한 구글 이메일로 가족 역할을 서버에서 확인)
-- ---------------------------------------------------------------------
create or replace function public._my_email() returns text
language sql stable as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

create or replace function public._me() returns public.family_members
language sql stable security definer set search_path = public as $$
  select * from public.family_members where email = public._my_email()
$$;

create or replace function public.is_parent() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.family_members where email = public._my_email() and role = 'parent')
$$;

create or replace function public.can_access_child(p_child uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.family_members m
    where m.email = public._my_email()
      and (m.role = 'parent' or m.child_id = p_child)
  )
$$;

-- ---------------------------------------------------------------------
-- RLS : 부모는 전부, 아이는 자기 것만 "읽기". 아이의 쓰기는 아래 함수로만.
-- ---------------------------------------------------------------------
alter table public.children enable row level security;
alter table public.family_members enable row level security;
alter table public.tasks enable row level security;
alter table public.study_logs enable row level security;
alter table public.active_timers enable row level security;

drop policy if exists children_read on public.children;
create policy children_read on public.children for select to authenticated using (public.can_access_child(id));
drop policy if exists children_parent_update on public.children;
create policy children_parent_update on public.children for update to authenticated using (public.is_parent()) with check (public.is_parent());

drop policy if exists members_read_self on public.family_members;
create policy members_read_self on public.family_members for select to authenticated using (email = public._my_email() or public.is_parent());

drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated using (public.can_access_child(child_id));
drop policy if exists tasks_parent_insert on public.tasks;
create policy tasks_parent_insert on public.tasks for insert to authenticated with check (public.is_parent());
drop policy if exists tasks_parent_update on public.tasks;
create policy tasks_parent_update on public.tasks for update to authenticated using (public.is_parent()) with check (public.is_parent());
drop policy if exists tasks_parent_delete on public.tasks;
create policy tasks_parent_delete on public.tasks for delete to authenticated using (public.is_parent());

drop policy if exists logs_read on public.study_logs;
create policy logs_read on public.study_logs for select to authenticated using (public.can_access_child(child_id));

drop policy if exists timers_read on public.active_timers;
create policy timers_read on public.active_timers for select to authenticated using (public.can_access_child(child_id));

-- 테이블 사용 권한 (새 Supabase 프로젝트는 자동으로 주지 않으므로 직접 지정). 실제 접근 범위는 위 RLS 가 결정.
grant usage on schema public to authenticated;
grant select on public.children, public.family_members, public.tasks, public.study_logs, public.active_timers to authenticated;
grant insert, update, delete on public.tasks to authenticated;
grant update on public.children to authenticated;
revoke insert, update, delete on public.study_logs, public.active_timers, public.family_members from anon, authenticated;
revoke all on public.children, public.family_members, public.tasks, public.study_logs, public.active_timers from anon;

-- ---------------------------------------------------------------------
-- 함수 (앱이 호출하는 API)
-- ---------------------------------------------------------------------

-- 내 정보 : 등록되지 않은 계정이면 not_registered
create or replace function public.get_me() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m public.family_members;
begin
  m := public._me();
  if m.email is null then
    return jsonb_build_object('registered', false, 'email', public._my_email());
  end if;
  return jsonb_build_object(
    'registered', true,
    'email', m.email,
    'role', m.role,
    'display_name', m.display_name,
    'child_id', m.child_id,
    'children', (
      select coalesce(jsonb_agg(to_jsonb(c) order by c.sort, c.name), '[]'::jsonb)
      from public.children c where public.can_access_child(c.id)
    )
  );
end $$;

-- 하루치 화면 데이터 + 서버 시각(기기 시계가 틀려도 타이머가 맞도록)
create or replace function public.get_day(p_child uuid, p_date date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_access_child(p_child) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'server_now', now(),
    'tasks', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.sort, t.created_at), '[]'::jsonb)
      from public.tasks t where t.child_id = p_child and t.task_date = p_date
    ),
    'timer', (select to_jsonb(a) from public.active_timers a where a.child_id = p_child)
  );
end $$;

-- 타이머의 지금까지 경과 초(0..duration)
create or replace function public._elapsed(a public.active_timers) returns int
language sql stable as $$
  select least(a.duration_seconds,
           a.elapsed_before + case when a.status = 'running' and a.run_started_at is not null
                                   then greatest(0, floor(extract(epoch from (now() - a.run_started_at))))::int
                                   else 0 end)
$$;

create or replace function public.start_study(p_task uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t public.tasks; a public.active_timers;
begin
  select * into t from public.tasks where id = p_task;
  if t.id is null or not public.can_access_child(t.child_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into public.active_timers (child_id, kind, task_id, status, duration_seconds, run_started_at)
  values (t.child_id, 'study', t.id, 'running', t.study_min * 60, now())
  on conflict (child_id) do nothing
  returning * into a;
  if a.id is null then
    return jsonb_build_object('ok', false, 'reason', 'timer_exists');
  end if;
  return jsonb_build_object('ok', true, 'timer', to_jsonb(a));
end $$;

create or replace function public.start_break(p_task uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t public.tasks; a public.active_timers;
begin
  select * into t from public.tasks where id = p_task;
  if t.id is null or not public.can_access_child(t.child_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into public.active_timers (child_id, kind, task_id, status, duration_seconds, run_started_at)
  values (t.child_id, 'break', t.id, 'running', greatest(t.break_min, 1) * 60, now())
  on conflict (child_id) do nothing
  returning * into a;
  if a.id is null then
    return jsonb_build_object('ok', false, 'reason', 'timer_exists');
  end if;
  return jsonb_build_object('ok', true, 'timer', to_jsonb(a));
end $$;

-- 일시정지 / 이어서 하기 / 공부 끝내기(분량 입력 대기). 이미 그 상태면 아무 일도 하지 않음(멱등).
create or replace function public.set_timer_state(p_timer uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.active_timers;
begin
  select * into a from public.active_timers where id = p_timer for update;
  if a.id is null then
    return jsonb_build_object('ok', false, 'reason', 'no_timer');
  end if;
  if not public.can_access_child(a.child_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_action = 'pause' and a.status = 'running' then
    update public.active_timers
       set elapsed_before = public._elapsed(a), run_started_at = null, status = 'paused', updated_at = now()
     where id = a.id returning * into a;
  elsif p_action = 'resume' and a.status = 'paused' then
    update public.active_timers
       set run_started_at = now(), status = 'running', updated_at = now()
     where id = a.id returning * into a;
  elsif p_action = 'stop' and a.status in ('running', 'paused') then
    update public.active_timers
       set elapsed_before = public._elapsed(a), run_started_at = null, status = 'stopped', updated_at = now()
     where id = a.id returning * into a;
  elsif p_action not in ('pause', 'resume', 'stop') then
    raise exception 'bad_action';
  end if;
  return jsonb_build_object('ok', true, 'timer', to_jsonb(a));
end $$;

-- 끝낸 분량 저장. 같은 타이머는 한 번만 저장된다(두 기기에서 동시에 눌러도).
-- 공부 시간 = 일시정지 제외 경과 시간, 최대 설정 시간까지(잠금 중 지난 시간은 더하지 않음)
create or replace function public.record_study(p_timer uuid, p_amount int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.active_timers; secs int; t public.tasks;
begin
  if p_amount is null or p_amount < 0 or p_amount > 10000 then
    raise exception 'bad_amount';
  end if;
  select * into a from public.active_timers where id = p_timer and kind = 'study' for update;
  if a.id is null then
    return jsonb_build_object('ok', false, 'reason', 'already_saved');
  end if;
  if not public.can_access_child(a.child_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  secs := public._elapsed(a);

  insert into public.study_logs (timer_id, task_id, child_id, study_seconds, amount)
  values (a.id, a.task_id, a.child_id, secs, p_amount)
  on conflict (timer_id) do nothing;
  if not found then
    delete from public.active_timers where id = a.id;
    return jsonb_build_object('ok', false, 'reason', 'already_saved');
  end if;

  update public.tasks
     set done_amount = done_amount + p_amount, study_seconds = study_seconds + secs, updated_at = now()
   where id = a.task_id returning * into t;
  delete from public.active_timers where id = a.id;
  return jsonb_build_object('ok', true, 'task', to_jsonb(t), 'study_seconds', secs, 'amount', p_amount);
end $$;

-- 휴식 끝 / 타이머 정리
create or replace function public.finish_break(p_timer uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.active_timers;
begin
  select * into a from public.active_timers where id = p_timer and kind = 'break' for update;
  if a.id is null then
    return jsonb_build_object('ok', true);
  end if;
  if not public.can_access_child(a.child_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.active_timers where id = a.id;
  return jsonb_build_object('ok', true);
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.get_me(), public.get_day(uuid, date), public.start_study(uuid),
  public.start_break(uuid), public.set_timer_state(uuid, text), public.record_study(uuid, int),
  public.finish_break(uuid), public.is_parent(), public.can_access_child(uuid), public._my_email(),
  public._me(), public._elapsed(public.active_timers)
  to authenticated;

-- ---------------------------------------------------------------------
-- 하교 시간 (002_school_times.sql 과 같은 내용)
-- ---------------------------------------------------------------------
create table if not exists public.school_times (
  child_id uuid not null references public.children(id) on delete cascade,
  weekday int not null check (weekday between 1 and 7), -- 1=월 … 7=일
  dismiss_time time not null,
  primary key (child_id, weekday)
);
alter table public.school_times enable row level security;

drop policy if exists school_read on public.school_times;
create policy school_read on public.school_times for select to authenticated using (public.can_access_child(child_id));
drop policy if exists school_parent_insert on public.school_times;
create policy school_parent_insert on public.school_times for insert to authenticated with check (public.is_parent());
drop policy if exists school_parent_update on public.school_times;
create policy school_parent_update on public.school_times for update to authenticated using (public.is_parent()) with check (public.is_parent());
drop policy if exists school_parent_delete on public.school_times;
create policy school_parent_delete on public.school_times for delete to authenticated using (public.is_parent());

grant select, insert, update, delete on public.school_times to authenticated;
revoke all on public.school_times from anon;

-- ---------------------------------------------------------------------
-- 틀린 문제 (003_wrong_items.sql 과 같은 내용)
-- ---------------------------------------------------------------------
-- 문제 하나가 한 줄. status: pending(같이 확인 전) / ok(확인 완료) / retry(다시 풀 문제) / solved(다시 풀어서 해결)
create table if not exists public.wrong_items (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete set null,
  item_date date not null,
  subject text not null default '',
  source text not null,              -- '매쓰플랫' 또는 문제집 이름
  page text not null default '',     -- 쪽 (매쓰플랫은 보통 비움)
  problem_no text not null,          -- 문제 번호
  status text not null default 'pending' check (status in ('pending', 'ok', 'retry', 'solved')),
  checked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists wrong_items_child on public.wrong_items (child_id, status, item_date);
alter table public.wrong_items enable row level security;

drop policy if exists wrong_read on public.wrong_items;
create policy wrong_read on public.wrong_items for select to authenticated using (public.can_access_child(child_id));
drop policy if exists wrong_parent_insert on public.wrong_items;
create policy wrong_parent_insert on public.wrong_items for insert to authenticated with check (public.is_parent());
drop policy if exists wrong_parent_update on public.wrong_items;
create policy wrong_parent_update on public.wrong_items for update to authenticated using (public.is_parent()) with check (public.is_parent());
drop policy if exists wrong_parent_delete on public.wrong_items;
create policy wrong_parent_delete on public.wrong_items for delete to authenticated using (public.is_parent());
grant select, insert, update, delete on public.wrong_items to authenticated;
revoke all on public.wrong_items from anon;

-- 아이가 자기 과제에 틀린 문제를 적는 함수 (번호 여러 개를 한 번에)
create or replace function public.add_wrong_items(p_task uuid, p_source text, p_page text, p_numbers text[]) returns int
language plpgsql security definer set search_path = public as $$
declare t public.tasks; n text; cnt int := 0;
begin
  select * into t from public.tasks where id = p_task;
  if t.id is null or not public.can_access_child(t.child_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if coalesce(trim(p_source), '') = '' then raise exception 'bad_source'; end if;
  foreach n in array coalesce(p_numbers, '{}') loop
    n := trim(n);
    continue when n = '' or length(n) > 20;
    insert into public.wrong_items (child_id, task_id, item_date, subject, source, page, problem_no)
    values (t.child_id, t.id, t.task_date, t.subject, left(trim(p_source), 40), left(trim(coalesce(p_page, '')), 20), n);
    cnt := cnt + 1;
    exit when cnt >= 100;
  end loop;
  return cnt;
end $$;
revoke execute on function public.add_wrong_items(uuid, text, text, text[]) from public, anon;
grant execute on function public.add_wrong_items(uuid, text, text, text[]) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.wrong_items;
    exception when duplicate_object then null;
    end;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 문제집 (004_books.sql 과 같은 내용)
-- ---------------------------------------------------------------------
create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  subject text not null default '',   -- 비우면 모든 과목에서 보임
  name text not null check (length(trim(name)) between 1 and 40),
  sort int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.books enable row level security;
drop policy if exists books_read on public.books;
create policy books_read on public.books for select to authenticated using (public.can_access_child(child_id));
drop policy if exists books_parent_insert on public.books;
create policy books_parent_insert on public.books for insert to authenticated with check (public.is_parent());
drop policy if exists books_parent_update on public.books;
create policy books_parent_update on public.books for update to authenticated using (public.is_parent()) with check (public.is_parent());
drop policy if exists books_parent_delete on public.books;
create policy books_parent_delete on public.books for delete to authenticated using (public.is_parent());
grant select, insert, update, delete on public.books to authenticated;
revoke all on public.books from anon;

-- ---------------------------------------------------------------------
-- 집 도착 시간 (005_arrivals.sql 과 같은 내용)
-- ---------------------------------------------------------------------
create table if not exists public.arrivals (
  child_id uuid not null references public.children(id) on delete cascade,
  arrive_date date not null,
  arrived_at time not null,
  updated_at timestamptz not null default now(),
  primary key (child_id, arrive_date)
);
alter table public.arrivals enable row level security;
drop policy if exists arrivals_read on public.arrivals;
create policy arrivals_read on public.arrivals for select to authenticated using (public.can_access_child(child_id));
drop policy if exists arrivals_parent_write on public.arrivals;
create policy arrivals_parent_write on public.arrivals for all to authenticated using (public.is_parent()) with check (public.is_parent());
grant select, insert, update, delete on public.arrivals to authenticated;
revoke all on public.arrivals from anon;

-- 아이(또는 부모)가 오늘(한국 날짜) 도착 시간을 기록. p_time 이 없으면 지금 시각
create or replace function public.set_arrival(p_child uuid, p_time time default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Seoul')::date;
        t time := coalesce(p_time, date_trunc('minute', (now() at time zone 'Asia/Seoul'))::time);
begin
  if not public.can_access_child(p_child) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into public.arrivals (child_id, arrive_date, arrived_at) values (p_child, d, t)
  on conflict (child_id, arrive_date) do update set arrived_at = excluded.arrived_at, updated_at = now();
  return jsonb_build_object('arrive_date', d, 'arrived_at', t);
end $$;
revoke execute on function public.set_arrival(uuid, time) from public, anon;
grant execute on function public.set_arrival(uuid, time) to authenticated;

-- ---------------------------------------------------------------------
-- 요일별 기본 과제 (006_plan.sql 과 같은 표. 도진이 기본 세트는 006 에만 있어요)
-- ---------------------------------------------------------------------
create table if not exists public.plan_items (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  weekday int not null check (weekday between 1 and 7), -- 1=월 … 7=일
  sort int not null default 0,
  subject text not null,
  title text not null check (length(trim(title)) between 1 and 80),
  target_amount int not null check (target_amount between 1 and 10000),
  unit text not null,
  study_min int not null check (study_min between 1 and 180),
  break_min int not null check (break_min between 0 and 60),
  fill_daily boolean not null default false, -- 그날 범위를 부모가 적어야 하는 카드
  created_at timestamptz not null default now()
);
create index if not exists plan_items_child on public.plan_items (child_id, weekday, sort);
alter table public.plan_items enable row level security;
drop policy if exists plan_read on public.plan_items;
create policy plan_read on public.plan_items for select to authenticated using (public.can_access_child(child_id));
drop policy if exists plan_parent_insert on public.plan_items;
create policy plan_parent_insert on public.plan_items for insert to authenticated with check (public.is_parent());
drop policy if exists plan_parent_update on public.plan_items;
create policy plan_parent_update on public.plan_items for update to authenticated using (public.is_parent()) with check (public.is_parent());
drop policy if exists plan_parent_delete on public.plan_items;
create policy plan_parent_delete on public.plan_items for delete to authenticated using (public.is_parent());
grant select, insert, update, delete on public.plan_items to authenticated;
revoke all on public.plan_items from anon;

-- ---------------------------------------------------------------------
-- 집에 온 뒤 쉬기 (007_home_break.sql 과 같은 내용)
-- ---------------------------------------------------------------------
-- 평일 '집에 왔어요' 뒤 30분 쉬기. 도착 시각부터 30분이 지나면 시작하지 않아요.
-- 공부 타이머처럼 아이 한 명당 하나뿐이라, 다른 기기에서도 같이 보이고 같이 끌 수 있어요.
create or replace function public.start_home_break(p_child uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k timestamp := now() at time zone 'Asia/Seoul';
        arr time; used int; a public.active_timers;
begin
  if not public.can_access_child(p_child) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if extract(isodow from k) > 5 then
    return jsonb_build_object('ok', false, 'reason', 'weekend');
  end if;
  select arrived_at into arr from public.arrivals where child_id = p_child and arrive_date = k::date;
  if arr is null then
    return jsonb_build_object('ok', false, 'reason', 'no_arrival');
  end if;
  used := greatest(0, floor(extract(epoch from (k::time - arr))))::int;
  if used >= 30 * 60 - 60 then
    return jsonb_build_object('ok', false, 'reason', 'over');
  end if;
  insert into public.active_timers (child_id, kind, task_id, status, duration_seconds, elapsed_before, run_started_at)
  values (p_child, 'break', null, 'running', 30 * 60, used, now())
  on conflict (child_id) do nothing
  returning * into a;
  if a.id is null then
    return jsonb_build_object('ok', false, 'reason', 'timer_exists');
  end if;
  return jsonb_build_object('ok', true, 'timer', to_jsonb(a));
end $$;
revoke execute on function public.start_home_break(uuid) from public, anon;
grant execute on function public.start_home_break(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 고정 일정 (008_day_events.sql 과 같은 내용)
-- ---------------------------------------------------------------------
create table if not exists public.day_events (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  weekday int not null check (weekday between 1 and 7), -- 1=월 … 7=일
  kind text not null check (kind in ('arrive', 'fixed', 'meal', 'fun', 'sleep')),
  title text not null check (length(trim(title)) between 1 and 40),
  note text not null default '',
  start_time time not null,
  end_time time,
  created_at timestamptz not null default now()
);
create index if not exists day_events_child on public.day_events (child_id, weekday, start_time);
alter table public.day_events enable row level security;
drop policy if exists day_events_read on public.day_events;
create policy day_events_read on public.day_events for select to authenticated using (public.can_access_child(child_id));
drop policy if exists day_events_parent_write on public.day_events;
create policy day_events_parent_write on public.day_events for all to authenticated using (public.is_parent()) with check (public.is_parent());
grant select, insert, update, delete on public.day_events to authenticated;
revoke all on public.day_events from anon;

-- 도진이 고정 일정 (하나도 없을 때만 넣어요)
insert into public.day_events (child_id, weekday, kind, title, note, start_time, end_time)
select '00000000-0000-4000-a000-000000000001', v.* from (values
  (1, 'arrive', '집에 와요', '', time '15:00', null::time),
  (1, 'fixed', '역사 수업', '5:20에 공부를 끝내고 10분 동안 출발 준비', time '17:30', time '19:10'),
  (1, 'meal', '저녁 식사', '역사 수업 끝나고 와서 먹어요', time '19:10', time '20:00'),
  (2, 'arrive', '집에 와요', '줄넘기 끝나고', time '16:10', null),
  (3, 'arrive', '집에 와요', '1:40 하교, 줄넘기 끝나고', time '16:10', null),
  (4, 'arrive', '집에 와요', '줄넘기, 논술 끝나고', time '18:00', null),
  (5, 'arrive', '집에 와요', '방과후 수업 끝나고', time '16:20', null),
  (2, 'meal', '저녁 식사', '30분~1시간', time '19:00', time '20:00'),
  (3, 'meal', '저녁 식사', '30분~1시간', time '19:00', time '20:00'),
  (4, 'meal', '저녁 식사', '30분~1시간', time '19:00', time '20:00'),
  (5, 'meal', '저녁 식사', '30분~1시간', time '19:00', time '20:00'),
  (6, 'meal', '저녁 식사', '30분~1시간', time '19:00', time '20:00'),
  (7, 'meal', '저녁 식사', '30분~1시간', time '19:00', time '20:00'),
  (1, 'fun', '넷플릭스', '', time '20:30', time '21:30'), (2, 'fun', '넷플릭스', '', time '20:30', time '21:30'),
  (3, 'fun', '넷플릭스', '', time '20:30', time '21:30'), (4, 'fun', '넷플릭스', '', time '20:30', time '21:30'),
  (5, 'fun', '넷플릭스', '', time '20:30', time '21:30'), (6, 'fun', '넷플릭스', '', time '20:30', time '21:30'),
  (7, 'fun', '넷플릭스', '', time '20:30', time '21:30'),
  (1, 'sleep', '잘 시간', '', time '22:30', null), (2, 'sleep', '잘 시간', '', time '22:30', null),
  (3, 'sleep', '잘 시간', '', time '22:30', null), (4, 'sleep', '잘 시간', '', time '22:30', null),
  (5, 'sleep', '잘 시간', '', time '22:30', null), (6, 'sleep', '잘 시간', '', time '22:30', null),
  (7, 'sleep', '잘 시간', '', time '22:30', null)
) as v(weekday, kind, title, note, start_time, end_time)
where exists (select 1 from public.children where id = '00000000-0000-4000-a000-000000000001')
  and not exists (select 1 from public.day_events where child_id = '00000000-0000-4000-a000-000000000001');

-- 도연이 고정 일정 (하나도 없을 때만 넣어요)
insert into public.day_events (child_id, weekday, kind, title, note, start_time, end_time)
select '00000000-0000-4000-a000-000000000002', v.* from (values
  (1, 'arrive', '집에 와요', '줄넘기 끝나고', time '16:00', null::time),
  (2, 'arrive', '집에 와요', '줄넘기 끝나고', time '16:00', null),
  (3, 'arrive', '집에 와요', '줄넘기 끝나고', time '16:00', null),
  (4, 'arrive', '집에 와요', '', time '13:40', null),
  (5, 'arrive', '집에 와요', '오빠와 함께', time '16:20', null),
  (1, 'meal', '저녁 식사', '30분~1시간', time '19:00', time '20:00'), (2, 'meal', '저녁 식사', '30분~1시간', time '19:00', time '20:00'),
  (3, 'meal', '저녁 식사', '30분~1시간', time '19:00', time '20:00'), (4, 'meal', '저녁 식사', '30분~1시간', time '19:00', time '20:00'),
  (5, 'meal', '저녁 식사', '30분~1시간', time '19:00', time '20:00'), (6, 'meal', '저녁 식사', '30분~1시간', time '19:00', time '20:00'),
  (7, 'meal', '저녁 식사', '30분~1시간', time '19:00', time '20:00'),
  (1, 'fun', '넷플릭스', '', time '20:30', time '21:30'), (2, 'fun', '넷플릭스', '', time '20:30', time '21:30'),
  (3, 'fun', '넷플릭스', '', time '20:30', time '21:30'), (4, 'fun', '넷플릭스', '', time '20:30', time '21:30'),
  (5, 'fun', '넷플릭스', '', time '20:30', time '21:30'), (6, 'fun', '넷플릭스', '', time '20:30', time '21:30'),
  (7, 'fun', '넷플릭스', '', time '20:30', time '21:30')
) as v(weekday, kind, title, note, start_time, end_time)
where exists (select 1 from public.children where id = '00000000-0000-4000-a000-000000000002')
  and not exists (select 1 from public.day_events where child_id = '00000000-0000-4000-a000-000000000002');

-- ---------------------------------------------------------------------
-- 실시간 동기화 : 과제와 타이머 변경을 다른 기기로 바로 보냄
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.tasks;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.active_timers;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
