-- =====================================================================
-- 가족 계정 등록 + 예시 과제
-- 1) 아래 세 이메일을 실제 구글 계정 주소로 바꾸세요. (소문자로)
-- 2) Supabase 대시보드 > SQL Editor 에서 Run 하세요.
-- 이메일을 나중에 바꿀 때도 이 파일을 고쳐서 다시 실행하면 됩니다.
-- =====================================================================

insert into public.children (id, name, default_study_min, default_break_min, sort) values
  ('00000000-0000-4000-a000-000000000001', '도진', 45, 10, 1),
  ('00000000-0000-4000-a000-000000000002', '도연', 45, 10, 2)
on conflict (id) do nothing;

-- ▼▼▼ 여기 이메일 세 개를 바꾸세요 ▼▼▼
insert into public.family_members (email, role, child_id, display_name) values
  (lower('parent@gmail.com'), 'parent', null, '엄마'),
  (lower('dojin@gmail.com'),  'child', '00000000-0000-4000-a000-000000000001', '도진'),
  (lower('doyeon@gmail.com'), 'child', '00000000-0000-4000-a000-000000000002', '도연')
on conflict (email) do update
  set role = excluded.role, child_id = excluded.child_id, display_name = excluded.display_name;
-- ▲▲▲ 여기까지 ▲▲▲
-- 예전에 잘못 넣은 이메일 지우기:  delete from public.family_members where email = 'wrong@gmail.com';

-- 예시 과제 (오늘 한국 날짜 기준, 아이마다 아직 과제가 하나도 없을 때만 넣음). 앱에서 수정·삭제 가능.
insert into public.tasks (child_id, task_date, subject, title, target_amount, unit, study_min, break_min, sort)
select v.child_id::uuid, (now() at time zone 'Asia/Seoul')::date, v.subject, v.title, v.target, v.unit, v.smin, v.bmin, v.sort
from (values
  ('00000000-0000-4000-a000-000000000001', '수학',     '수학 6문제 풀기',        6,  '문제', 45, 10, 1),
  ('00000000-0000-4000-a000-000000000001', '영어',     '영어 단어 20개 외우기',  20, '단어', 20, 10, 2),
  ('00000000-0000-4000-a000-000000000001', '국어 독해', '국어 독해 2지문 풀기',   2,  '지문', 40, 10, 3),
  ('00000000-0000-4000-a000-000000000002', '수학',     '수학 6문제 풀기',        6,  '문제', 40, 10, 1),
  ('00000000-0000-4000-a000-000000000002', '영어',     '영어 단어 5개 읽기',     5,  '단어', 15, 10, 2),
  ('00000000-0000-4000-a000-000000000002', '책 읽기',  '책 15분 읽기',           15, '분',   15, 10, 3)
) as v(child_id, subject, title, target, unit, smin, bmin, sort)
where not exists (select 1 from public.tasks t where t.child_id = v.child_id::uuid);
