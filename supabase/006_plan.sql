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
-- 수학 두 카드 합계: 월·일 40분, 화·수·토 60분, 목 30분, 금 50분 (반씩 나눔)
insert into public.plan_items (child_id, weekday, sort, subject, title, target_amount, unit, study_min, break_min, fill_daily)
select '00000000-0000-4000-a000-000000000001', v.* from (values
  (1,1,'수학','수학 6-2 현행',2,'쪽',20,10,true), (1,2,'수학','수학 중1 선행',2,'쪽',20,10,true),
  (1,3,'영어','영어 문법 개념·문제 풀이',20,'분',20,10,false), (1,5,'영어','영단어 12개 익히고 예문에 써보기',12,'단어',30,10,false),
  (2,1,'수학','수학 6-2 현행',2,'쪽',30,10,true), (2,2,'수학','수학 중1 선행',2,'쪽',30,10,true),
  (2,4,'국어 독해','국어 독해 1지문 풀고 근거에 밑줄',1,'지문',20,10,false), (2,5,'영어','영단어 12개 익히고 예문에 써보기',12,'단어',30,10,false),
  (3,1,'수학','수학 6-2 현행',2,'쪽',30,10,true), (3,2,'수학','수학 중1 선행',2,'쪽',30,10,true),
  (3,3,'영어','영어 문법 개념·문제 풀이',25,'분',25,10,false), (3,5,'영어','영단어 12개 익히고 예문에 써보기',12,'단어',30,10,false),
  (4,1,'수학','수학 6-2 현행',2,'쪽',15,10,true), (4,2,'수학','수학 중1 선행',2,'쪽',15,10,true),
  (4,5,'영어','영단어 12개 익히고 예문에 써보기',12,'단어',30,10,false),
  (5,1,'수학','수학 6-2 현행',2,'쪽',25,10,true), (5,2,'수학','수학 중1 선행',2,'쪽',25,10,true),
  (5,3,'영어','영어 문법 오답 복습',25,'분',25,10,false), (5,5,'영어','영단어 12개 익히고 예문에 써보기',12,'단어',30,10,false),
  (6,1,'수학','수학 6-2 현행',2,'쪽',30,10,true), (6,2,'수학','수학 중1 선행',2,'쪽',30,10,true),
  (6,4,'국어 독해','국어 독해 1지문 풀고 근거에 밑줄',1,'지문',20,10,false), (6,5,'영어','영단어 12개 익히고 예문에 써보기',12,'단어',30,10,false),
  (7,1,'수학','수학 6-2 현행',2,'쪽',20,10,true), (7,2,'수학','수학 중1 선행',2,'쪽',20,10,true),
  (7,5,'영어','영단어 12개 익히고 예문에 써보기',12,'단어',30,10,false)
) as v(weekday, sort, subject, title, target_amount, unit, study_min, break_min, fill_daily)
where exists (select 1 from public.children where id = '00000000-0000-4000-a000-000000000001')
  and not exists (select 1 from public.plan_items where child_id = '00000000-0000-4000-a000-000000000001');
