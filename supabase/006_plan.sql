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
