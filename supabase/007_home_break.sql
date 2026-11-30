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
