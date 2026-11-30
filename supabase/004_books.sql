-- =====================================================================
-- 추가 기능: 부모가 아이별 문제집 등록 → 아이는 골라서 쪽·번호만 적기
-- Supabase > SQL Editor 에서 한 번 Run 하세요. (schema.sql 을 다시 실행해도 같이 들어갑니다)
-- =====================================================================
create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  subject text not null default '',   -- 비우면 모든 과목에서 보임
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
