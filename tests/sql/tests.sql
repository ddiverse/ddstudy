\set ON_ERROR_STOP 1
create or replace function pg_temp.ok(c boolean, msg text) returns text language plpgsql as $$
begin if c is not true then raise exception 'FAIL: %', msg; end if; return 'PASS: ' || msg; end $$;
\pset tuples_only on
\pset format unaligned

-- ===== 부모 =====
set role authenticated;
set request.jwt.claims = '{"email":"MOM@test.com"}';
select pg_temp.ok((get_me()->>'role') = 'parent', '부모 로그인 → parent 역할(대소문자 무시)');
select pg_temp.ok(jsonb_array_length(get_me()->'children') = 2, '부모는 두 아이 모두 보임');
insert into tasks (child_id, task_date, subject, title, target_amount, unit, study_min, break_min)
values ('00000000-0000-4000-a000-000000000001', (now() at time zone 'Asia/Seoul')::date, '수학', '수학 추가 3문제', 3, '문제', 45, 10);
select pg_temp.ok((select count(*) from tasks where title='수학 추가 3문제') = 1, '부모가 도진이 과제 추가');

-- ===== 도진 =====
set request.jwt.claims = '{"email":"dojin@test.com"}';
select pg_temp.ok((get_me()->>'role') = 'child' and jsonb_array_length(get_me()->'children') = 1, '도진 로그인 → 자기 정보만');
select pg_temp.ok(jsonb_array_length(get_day('00000000-0000-4000-a000-000000000001', (now() at time zone 'Asia/Seoul')::date)->'tasks') = 4, '도진은 부모가 추가한 과제 포함 4개를 봄');

-- 4/6 기록 → 일부 완료
create temp table t_ids as select id from tasks where child_id='00000000-0000-4000-a000-000000000001' and title='수학 6문제 풀기';
grant all on t_ids to authenticated;
select pg_temp.ok((start_study((select id from t_ids))->>'ok')::boolean, '공부 시작');
select pg_temp.ok((start_study((select id from t_ids))->>'reason') = 'timer_exists', '타이머는 한 번에 하나만');
select pg_temp.ok((start_break((select id from t_ids))->>'reason') = 'timer_exists', '공부 중에는 휴식 타이머도 못 켬');
-- 10분 지난 것처럼
reset role; update active_timers set run_started_at = now() - interval '10 minutes' where child_id='00000000-0000-4000-a000-000000000001'; set role authenticated;
select pg_temp.ok((set_timer_state((select id from active_timers), 'pause')->'timer'->>'elapsed_before')::int between 599 and 601, '일시정지 시 10분 경과 저장');
-- 일시정지 상태로 1시간이 지나도 경과 시간 그대로
reset role; update active_timers set updated_at = now() - interval '1 hour', created_at = now() - interval '2 hour' where child_id='00000000-0000-4000-a000-000000000001'; set role authenticated;
select pg_temp.ok((select _elapsed(a) from active_timers a) between 599 and 601, '일시정지 중에는 시간이 흐르지 않음');
select pg_temp.ok((set_timer_state((select id from active_timers), 'resume')->'timer'->>'status') = 'running', '이어서 하기');
-- 다시 1시간 지나도(잠금) 최대 45분까지만
reset role; update active_timers set run_started_at = now() - interval '1 hour' where child_id='00000000-0000-4000-a000-000000000001'; set role authenticated;
select pg_temp.ok((select _elapsed(a) from active_timers a) = 2700, '잠금 중 지난 추가 시간은 45분 이상 쌓이지 않음');
select pg_temp.ok((set_timer_state((select id from active_timers), 'stop')->'timer'->>'status') = 'stopped', '공부 끝내기 → 분량 입력 대기');
select pg_temp.ok((record_study((select id from active_timers), 4)->'task'->>'done_amount')::int = 4, '4/6 기록');
select pg_temp.ok((select done_amount = 4 and study_seconds = 2700 from tasks where id=(select id from t_ids)), '45분 공부 · 4/6문제 저장');
select pg_temp.ok((select count(*) from active_timers) = 0, '기록 후 타이머 정리');
-- 이어서 2문제 → 6/6
select pg_temp.ok((start_study((select id from t_ids))->>'ok')::boolean, '일부 완료 과제 다시 시작');
reset role; update active_timers set run_started_at = now() - interval '5 minutes'; set role authenticated;
select pg_temp.ok((record_study((select id from active_timers), 2)->'task'->>'done_amount')::int = 6, '2문제 추가 → 6/6 완료');
select pg_temp.ok((select study_seconds between 2999 and 3001 from tasks where id=(select id from t_ids)), '공부 시간 누적 50분');
-- 휴식
select pg_temp.ok((start_break((select id from t_ids))->'timer'->>'duration_seconds')::int = 600, '휴식 10분 시작');
select pg_temp.ok((record_study((select id from active_timers), 3)->>'reason') = 'already_saved', '휴식 타이머로 분량 저장 불가');
select pg_temp.ok((finish_break((select id from active_timers))->>'ok')::boolean, '휴식 끝');
-- 아이는 과제를 직접 고칠 수 없음
update tasks set done_amount = 999 where id=(select id from t_ids);
select pg_temp.ok((select done_amount from tasks where id=(select id from t_ids)) = 6, '아이는 과제 숫자를 직접 고칠 수 없음(RLS)');

-- ===== 도연 : 도진 것에 접근 불가 =====
set request.jwt.claims = '{"email":"doyeon@test.com"}';
select pg_temp.ok((select count(*) from tasks where child_id='00000000-0000-4000-a000-000000000001') = 0, '도연은 도진 과제를 조회할 수 없음');
select pg_temp.ok((select count(*) from study_logs where child_id='00000000-0000-4000-a000-000000000001') = 0, '도연은 도진 기록을 조회할 수 없음');
do $$ begin
  perform get_day('00000000-0000-4000-a000-000000000001', current_date);
  raise exception 'FAIL: get_day 가 막히지 않음';
exception when insufficient_privilege then null; end $$;
select 'PASS: 도연은 도진 하루 화면(get_day) 호출 불가';
do $$ begin
  perform start_study((select id from t_ids));
  raise exception 'FAIL: start_study 가 막히지 않음';
exception when insufficient_privilege then null; end $$;
select 'PASS: 도연은 도진 과제로 타이머를 켤 수 없음';
select pg_temp.ok(jsonb_array_length(get_me()->'children') = 1 and (get_me()->'children'->0->>'name') = '도연', '도연은 자기 정보만 받음');

-- ===== 등록 안 된 계정 =====
set request.jwt.claims = '{"email":"stranger@gmail.com"}';
select pg_temp.ok((get_me()->>'registered')::boolean = false, '등록 안 된 계정은 not registered');
select pg_temp.ok((select count(*) from tasks) = 0, '등록 안 된 계정은 과제 0개');
insert into tasks (child_id, task_date, subject, title, target_amount, unit, study_min, break_min)
select '00000000-0000-4000-a000-000000000001', current_date, 'x','x',1,'문제',1,1 where false;
do $$ begin
  insert into tasks (child_id, task_date, subject, title, target_amount, unit, study_min, break_min)
  values ('00000000-0000-4000-a000-000000000001', current_date, 'x','x',1,'문제',1,1);
  raise exception 'FAIL: 낯선 계정이 과제를 추가함';
exception when insufficient_privilege then null; end $$;
select 'PASS: 등록 안 된 계정은 과제 추가 불가';

-- ===== 로그인 안 한 상태(anon) =====
reset role; set role anon;
do $$ begin
  perform get_me();
  raise exception 'FAIL: anon 이 get_me 호출';
exception when insufficient_privilege then null; end $$;
select 'PASS: 로그인 안 하면 함수 호출 불가';
reset role;

-- ===== 하교 시간 =====
set role authenticated;
set request.jwt.claims = '{"email":"mom@test.com"}';
insert into school_times values ('00000000-0000-4000-a000-000000000001', 1, '15:10'), ('00000000-0000-4000-a000-000000000002', 1, '13:40');
select pg_temp.ok((select count(*) from school_times) = 2, '부모가 하교 시간 저장');
set request.jwt.claims = '{"email":"doyeon@test.com"}';
select pg_temp.ok((select count(*) from school_times) = 1 and (select dismiss_time from school_times) = '13:40', '도연은 자기 하교 시간만 보임');
do $$ begin
  insert into school_times values ('00000000-0000-4000-a000-000000000002', 2, '12:00');
  raise exception 'FAIL: 아이가 하교 시간 저장';
exception when insufficient_privilege then null; end $$;
select 'PASS: 아이는 하교 시간을 바꿀 수 없음';
reset role;

-- ===== 틀린 문제 =====
set role authenticated;
set request.jwt.claims = '{"email":"doyeon@test.com"}';
select pg_temp.ok(add_wrong_items((select id from tasks where child_id='00000000-0000-4000-a000-000000000002' and subject='수학' limit 1), '매쓰플랫', '', array['3',' 7 ','','12']) = 3, '도연이 틀린 문제 3개 기록(빈 번호 무시)');
select pg_temp.ok((select count(*) from wrong_items where status='pending') = 3, '도연은 자기 틀린 문제를 볼 수 있음');
update wrong_items set status = 'ok';
select pg_temp.ok((select count(*) from wrong_items where status='pending') = 3, '아이는 확인 상태를 바꿀 수 없음');
do $$ begin
  perform add_wrong_items((select id from tasks where child_id='00000000-0000-4000-a000-000000000001' limit 1), '쎈', '12', array['1']);
  raise exception 'FAIL: 도연이 도진 과제에 틀린 문제 기록';
exception when insufficient_privilege then null; end $$;
select 'PASS: 도연은 도진 과제에 틀린 문제를 적을 수 없음';
set request.jwt.claims = '{"email":"dojin@test.com"}';
select pg_temp.ok((select count(*) from wrong_items) = 0, '도진은 도연 틀린 문제를 볼 수 없음');
set request.jwt.claims = '{"email":"mom@test.com"}';
update wrong_items set status = 'retry', checked_at = now() where problem_no = '7';
update wrong_items set status = 'ok', checked_at = now() where problem_no in ('3', '12');
select pg_temp.ok((select count(*) from wrong_items where status='retry') = 1 and (select count(*) from wrong_items where status='ok') = 2, '부모가 확인 완료·다시 풀기 표시');
reset role;

-- ===== 문제집 =====
set role authenticated;
set request.jwt.claims = '{"email":"mom@test.com"}';
insert into books (child_id, subject, name) values ('00000000-0000-4000-a000-000000000002', '수학', '쎈 수학 3-1'), ('00000000-0000-4000-a000-000000000001', '수학', '최상위 6-1');
select pg_temp.ok((select count(*) from books) = 2, '부모가 아이별 문제집 등록');
set request.jwt.claims = '{"email":"doyeon@test.com"}';
select pg_temp.ok((select count(*) from books) = 1 and (select name from books) = '쎈 수학 3-1', '도연은 자기 문제집만 보임');
do $$ begin
  insert into books (child_id, subject, name) values ('00000000-0000-4000-a000-000000000002', '수학', '몰래');
  raise exception 'FAIL: 아이가 문제집 등록';
exception when insufficient_privilege then null; end $$;
select 'PASS: 아이는 문제집을 등록할 수 없음';
reset role;

-- ===== 집 도착 시간 =====
set role authenticated;
set request.jwt.claims = '{"email":"doyeon@test.com"}';
select pg_temp.ok((set_arrival('00000000-0000-4000-a000-000000000002') ->> 'arrive_date')::date = (now() at time zone 'Asia/Seoul')::date, '도연이 지금 시각으로 오늘 도착 기록');
select pg_temp.ok((set_arrival('00000000-0000-4000-a000-000000000002', '15:42') ->> 'arrived_at') = '15:42:00', '도연이 도착 시간을 직접 고침');
select pg_temp.ok((select count(*) from arrivals) = 1, '하루에 한 번만 남음(덮어쓰기)');
do $$ begin
  perform set_arrival('00000000-0000-4000-a000-000000000001');
  raise exception 'FAIL: 도연이 도진 도착 기록';
exception when insufficient_privilege then null; end $$;
select 'PASS: 도연은 도진 도착 시간을 기록할 수 없음';
update arrivals set arrived_at = '09:00';
select pg_temp.ok((select arrived_at from arrivals) = '15:42', '아이는 지난 기록을 직접 수정할 수 없음(함수로 오늘만)');
set request.jwt.claims = '{"email":"dojin@test.com"}';
select pg_temp.ok((select count(*) from arrivals) = 0, '도진은 도연 도착 시간을 볼 수 없음');
set request.jwt.claims = '{"email":"mom@test.com"}';
select pg_temp.ok((select count(*) from arrivals) = 1, '부모는 도착 시간을 봄');
reset role;

-- ===== 요일별 기본 과제 =====
\i supabase/006_plan.sql
\i supabase/006_plan.sql
select pg_temp.ok((select count(*) from plan_items where child_id = '00000000-0000-4000-a000-000000000001') = 19, '006 두 번 실행해도 도진 기본 세트 19장만');
select pg_temp.ok((select count(*) from plan_items where child_id = '00000000-0000-4000-a000-000000000002') = 27, '도연 기본 세트 27장');
select pg_temp.ok((select sum(study_min) from plan_items where child_id = '00000000-0000-4000-a000-000000000002' and weekday = 4) = 85, '도연 목요일 공부 합계 85분');
select pg_temp.ok((select sum(study_min) from plan_items where child_id = '00000000-0000-4000-a000-000000000001' and weekday = 1) = 90
  and (select sum(study_min) from plan_items where child_id = '00000000-0000-4000-a000-000000000001' and weekday = 3) = 115, '도진 월 공부 90분(+쉬기 20 = 3:30~5:20), 수 115분');
set role authenticated;
set request.jwt.claims = '{"email":"doyeon@test.com"}';
select pg_temp.ok((select count(*) from plan_items) = 27, '도연은 자기 기본 과제만 봄 (도진 것은 안 보임)');
do $$ begin
  insert into plan_items (child_id, weekday, subject, title, target_amount, unit, study_min, break_min) values ('00000000-0000-4000-a000-000000000002', 1, '수학', '몰래', 1, '쪽', 10, 5);
  raise exception 'FAIL: 아이가 기본 과제 등록';
exception when insufficient_privilege then null; end $$;
select 'PASS: 아이는 기본 과제를 만들 수 없음';
set request.jwt.claims = '{"email":"mom@test.com"}';
update plan_items set study_min = 22 where weekday = 1 and title = '영어 문법 개념 1개와 문제 풀이';
select pg_temp.ok((select study_min from plan_items where weekday = 1 and title = '영어 문법 개념 1개와 문제 풀이') = 22, '부모가 기본 과제 수정');
reset role;

-- ===== 평일 '집에 왔어요' 뒤 30분 쉬기 =====
delete from active_timers;
delete from arrivals;
insert into arrivals (child_id, arrive_date, arrived_at) values
  ('00000000-0000-4000-a000-000000000002', (now() at time zone 'Asia/Seoul')::date, ((now() at time zone 'Asia/Seoul') - interval '10 minutes')::time),
  ('00000000-0000-4000-a000-000000000001', (now() at time zone 'Asia/Seoul')::date, ((now() at time zone 'Asia/Seoul') - interval '40 minutes')::time);
set role authenticated;
set request.jwt.claims = '{"email":"doyeon@test.com"}';
do $$ begin
  perform start_home_break('00000000-0000-4000-a000-000000000001');
  raise exception 'FAIL: 도연이가 도진이 쉬기를 켬';
exception when insufficient_privilege then null; end $$;
select 'PASS: 도연은 도진 쉬기 타이머를 켤 수 없음';
select case when extract(isodow from now() at time zone 'Asia/Seoul') > 5 then
    pg_temp.ok((start_home_break('00000000-0000-4000-a000-000000000002')->>'reason') = 'weekend', '주말에는 귀가 쉬기를 켜지 않음')
  else
    pg_temp.ok((select (r->>'ok')::boolean and (r->'timer'->>'kind') = 'break' and (r->'timer'->>'task_id') is null
                  and (r->'timer'->>'duration_seconds')::int = 1800 and (r->'timer'->>'elapsed_before')::int between 595 and 605
                from (select start_home_break('00000000-0000-4000-a000-000000000002') r) x),
               '평일 10분 전 도착 → 30분 쉬기 중 20분 남음')
  end;
select case when extract(isodow from now() at time zone 'Asia/Seoul') > 5 then 'PASS: (주말이라 생략)' else
  pg_temp.ok((start_home_break('00000000-0000-4000-a000-000000000002')->>'reason') = 'timer_exists', '귀가 쉬기도 한 번에 하나만') end;
set request.jwt.claims = '{"email":"dojin@test.com"}';
select case when extract(isodow from now() at time zone 'Asia/Seoul') > 5 then 'PASS: (주말이라 생략)' else
  pg_temp.ok((start_home_break('00000000-0000-4000-a000-000000000001')->>'reason') = 'over', '도착 후 30분이 지났으면 쉬기를 켜지 않음') end;
select case when extract(isodow from now() at time zone 'Asia/Seoul') > 5 then 'PASS: (주말이라 생략)' else
  pg_temp.ok((select count(*) from active_timers) = 0, '도진은 도연 타이머를 볼 수 없음') end;
set request.jwt.claims = '{"email":"doyeon@test.com"}';
select pg_temp.ok((finish_break((select id from active_timers limit 1))->>'ok')::boolean or not exists (select 1 from active_timers), '쉬기 끝내기');
reset role;

-- ===== 고정 일정 (시간표) =====
\i supabase/008_day_events.sql
\i supabase/008_day_events.sql
select pg_temp.ok((select count(*) from day_events where child_id = '00000000-0000-4000-a000-000000000001') = 27, '008 두 번 실행해도 도진 고정 일정 27개만');
select pg_temp.ok((select count(*) from day_events where child_id = '00000000-0000-4000-a000-000000000002') = 19, '도연 고정 일정 19개');
set role authenticated;
set request.jwt.claims = '{"email":"doyeon@test.com"}';
select pg_temp.ok((select count(*) from day_events) = 19, '도연은 자기 일정만 봄');
do $$ begin
  insert into day_events (child_id, weekday, kind, title, start_time) values ('00000000-0000-4000-a000-000000000002', 1, 'fun', '몰래', '10:00');
  raise exception 'FAIL: 아이가 일정 등록';
exception when insufficient_privilege then null; end $$;
select 'PASS: 아이는 고정 일정을 바꿀 수 없음';
reset role;
