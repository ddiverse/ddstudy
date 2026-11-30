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
