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
