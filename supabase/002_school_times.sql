-- =====================================================================
-- 추가 기능: 아이별 요일마다 하교 시간
-- Supabase > SQL Editor 에서 한 번 Run 하세요. (schema.sql 을 다시 실행해도 같이 들어갑니다)
-- =====================================================================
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
