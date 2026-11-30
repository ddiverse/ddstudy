-- =====================================================================
-- 추가 기능: 틀린 문제 함께 확인하기
-- Supabase > SQL Editor 에서 한 번 Run 하세요. (schema.sql 을 다시 실행해도 같이 들어갑니다)
-- =====================================================================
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
