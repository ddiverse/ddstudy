-- =====================================================================
-- 2026-12-01 업데이트용 SQL 한 번에 실행 (기본 과제·고정 일정·집 도착·귀가 쉬기 등)
-- Supabase > SQL Editor 에 전체를 붙여넣고 Run 하세요. 여러 번 실행해도 안전합니다.
-- =====================================================================

-- ----- update_all.sql -----
-- 한 번에 실행: 권한 + 하교 시간 + 틀린 문제 + 문제집 (여러 번 실행해도 안전)
grant usage on schema public to authenticated;
grant select on public.children, public.family_members, public.tasks, public.study_logs, public.active_timers to authenticated;
grant insert, update, delete on public.tasks to authenticated;
grant update on public.children to authenticated;
create table if not exists public.school_times (
  child_id uuid not null references public.children(id) on delete cascade,
  weekday int not null check (weekday between 1 and 7),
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
create table if not exists public.wrong_items (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete set null,
  item_date date not null,
  subject text not null default '',
  source text not null,
  page text not null default '',
  problem_no text not null,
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
create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  subject text not null default '',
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

-- ----- 005_arrivals.sql -----
-- =====================================================================
-- 추가 기능: 아이가 직접 기록하는 집 도착 시간 (날짜마다 하나)
-- Supabase > SQL Editor 에서 한 번 Run 하세요. (schema.sql 을 다시 실행해도 같이 들어갑니다)
-- =====================================================================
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

-- ----- 006_plan.sql -----
-- =====================================================================
-- 추가 기능: 요일별 기본 과제 + 도진이 기본 세트
-- Supabase > SQL Editor 에서 한 번 Run 하세요. (여러 번 실행해도 안전)
-- =====================================================================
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

-- 도진이 기본 세트 (도진이 기본 과제가 하나도 없을 때만 넣어요)
-- 순서: 수학 → 영단어 → 문법/국어. 과제 사이 휴식 10분
-- 수학(6-2 현행 + 중1 선행 한 카드): 월·일 40분, 화·수·토 60분, 목 30분, 금 50분. 목·일은 복습
insert into public.plan_items (child_id, weekday, sort, subject, title, target_amount, unit, study_min, break_min, fill_daily)
select '00000000-0000-4000-a000-000000000001', v.weekday, v.sort, v.subject, v.title, v.target_amount, v.unit, v.study_min, 10, v.fill_daily
from (values
  (1,1,'수학','수학 6-2 현행 + 중1 선행',4,'쪽',40,true), (2,1,'수학','수학 6-2 현행 + 중1 선행',4,'쪽',60,true),
  (3,1,'수학','수학 6-2 현행 + 중1 선행',4,'쪽',60,true), (4,1,'수학','수학 복습 (오답·대표 문제)',5,'문제',30,true),
  (5,1,'수학','수학 6-2 현행 + 중1 선행',4,'쪽',50,true), (6,1,'수학','수학 6-2 현행 + 중1 선행',4,'쪽',60,true),
  (7,1,'수학','수학 복습 (오답·대표 문제)',5,'문제',40,true),
  (1,2,'영어','영단어 12개 익히고 예문에 써보기',12,'단어',30,false), (2,2,'영어','영단어 12개 익히고 예문에 써보기',12,'단어',30,false),
  (3,2,'영어','영단어 12개 익히고 예문에 써보기',12,'단어',30,false), (4,2,'영어','영단어 12개 익히고 예문에 써보기',12,'단어',30,false),
  (5,2,'영어','영단어 12개 익히고 예문에 써보기',12,'단어',30,false), (6,2,'영어','영단어 12개 익히고 예문에 써보기',12,'단어',30,false),
  (7,2,'영어','영단어 12개 익히고 예문에 써보기',12,'단어',30,false),
  (1,3,'영어','영어 문법 개념 1개와 문제 풀이',20,'분',20,false), (3,3,'영어','영어 문법 개념 1개와 문제 풀이',25,'분',25,false),
  (5,3,'영어','영어 문법 이번 주 오답 다시 풀기',25,'분',25,false),
  (2,3,'국어 독해','국어 독해 지문 1개, 답의 근거에 밑줄',1,'지문',20,false), (6,3,'국어 독해','국어 독해 지문 1개, 답의 근거에 밑줄',1,'지문',20,false)
) as v(weekday, sort, subject, title, target_amount, unit, study_min, fill_daily)
where exists (select 1 from public.children where id = '00000000-0000-4000-a000-000000000001')
  and not exists (select 1 from public.plan_items where child_id = '00000000-0000-4000-a000-000000000001');

-- 도진이 과제 사이 쉬는 시간 기본값 10분
update public.children set default_break_min = 10 where id = '00000000-0000-4000-a000-000000000001';

-- 도연이 기본 세트 (도연이 기본 과제가 하나도 없을 때만 넣어요)
-- 과제 사이 휴식 10분. 수학: 월·수·목·토 25분, 화·금 20분, 일 15분(이번 주 틀린 문제 복습)
insert into public.plan_items (child_id, weekday, sort, subject, title, target_amount, unit, study_min, break_min, fill_daily)
select '00000000-0000-4000-a000-000000000002', v.weekday, v.sort, v.subject, v.title, v.target_amount, v.unit, v.study_min, 10, v.fill_daily
from (values
  (1,1,'수학','수학 3-1',2,'쪽',25,true), (2,1,'수학','수학 3-1',2,'쪽',20,true), (3,1,'수학','수학 3-1',2,'쪽',25,true),
  (4,1,'수학','수학 3-1',2,'쪽',25,true), (5,1,'수학','수학 3-1',2,'쪽',20,true), (6,1,'수학','수학 3-1',2,'쪽',25,true),
  (7,1,'수학','수학 3-1 이번 주 틀린 문제 복습',5,'문제',15,true),
  (1,2,'영어','영어 파닉스 · 처음 보는 단어 3개 혼자 읽기',3,'단어',20,false), (2,2,'영어','영어 파닉스 · 처음 보는 단어 3개 혼자 읽기',3,'단어',20,false),
  (3,2,'영어','영어 파닉스 · 처음 보는 단어 3개 혼자 읽기',3,'단어',20,false), (4,2,'영어','영어 파닉스 · 처음 보는 단어 3개 혼자 읽기',3,'단어',20,false),
  (5,2,'영어','영어 파닉스 · 처음 보는 단어 3개 혼자 읽기',3,'단어',20,false),
  (6,2,'영어','영어 파닉스 · 배운 규칙 복습',20,'분',20,false), (7,2,'영어','영어 파닉스 · 배운 규칙 복습',20,'분',20,false),
  (2,3,'국어 독해','국어 독해 지문 1개 읽고 문제 풀기',1,'지문',15,false), (6,3,'국어 독해','국어 독해 지문 1개 읽고 문제 풀기',1,'지문',15,false),
  (4,4,'한자','한자 음과 뜻 읽고 써보기',10,'분',10,false), (6,4,'한자','한자 음과 뜻 읽고 써보기',10,'분',10,false),
  (4,5,'타자','컴퓨터 타자 연습',10,'분',10,false), (5,5,'타자','컴퓨터 타자 연습',10,'분',10,false),
  (1,6,'책 읽기','글책 읽고 공책에 1~2문장 쓰기',20,'분',20,false), (2,6,'책 읽기','글책 읽고 공책에 1~2문장 쓰기',20,'분',20,false),
  (3,6,'책 읽기','글책 읽고 공책에 1~2문장 쓰기',20,'분',20,false), (4,6,'책 읽기','글책 읽고 공책에 1~2문장 쓰기',20,'분',20,false),
  (5,6,'책 읽기','글책 읽고 공책에 1~2문장 쓰기',20,'분',20,false), (6,6,'책 읽기','글책 읽고 공책에 1~2문장 쓰기',20,'분',20,false),
  (7,6,'책 읽기','글책 읽고 공책에 1~2문장 쓰기',20,'분',20,false)
) as v(weekday, sort, subject, title, target_amount, unit, study_min, fill_daily)
where exists (select 1 from public.children where id = '00000000-0000-4000-a000-000000000002')
  and not exists (select 1 from public.plan_items where child_id = '00000000-0000-4000-a000-000000000002');

-- 도연이 과제 사이 쉬는 시간 기본값 10분
update public.children set default_break_min = 10 where id = '00000000-0000-4000-a000-000000000002';

-- ----- 007_home_break.sql -----
-- =====================================================================
-- 추가 기능: 평일 '집에 왔어요' 뒤 30분 쉬기
-- Supabase > SQL Editor 에서 한 번 Run 하세요. (여러 번 실행해도 안전)
-- =====================================================================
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

-- ----- 008_day_events.sql -----
-- =====================================================================
-- 추가 기능: 아이 시간표에 보일 고정 일정 (귀가·저녁·넷플릭스·취침·학원)
-- Supabase > SQL Editor 에서 한 번 Run 하세요. (여러 번 실행해도 안전)
-- =====================================================================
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
