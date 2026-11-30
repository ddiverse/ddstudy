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
