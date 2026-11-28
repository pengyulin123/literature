-- 墨积 · 文学积累 —— Supabase 建表脚本
-- 用法：Supabase 控制台 → SQL Editor → New query → 粘贴整段 → Run
-- 与 WorkBuddy 云服务版字段完全一致，只有 owner_id 的类型不同（uuid vs text）。

create table if not exists public.entries (
  id           bigint      generated always as identity primary key,
  owner_id     uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  kind         text        not null default 'excerpt',
  title        text        not null default '',
  content      text        not null default '',
  source       text        not null default '',
  author       text        not null default '',
  category     text        not null default '',
  tags         text[]      not null default '{}',
  rating       integer,
  status       text        not null default '',
  familiarity  integer     not null default 0,
  review_at    timestamptz,
  review_count integer     not null default 0,
  note         text        not null default '',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint entries_kind_check check (kind in ('excerpt', 'book', 'material')),
  constraint entries_rating_check check (rating is null or rating between 1 and 5)
);

create index if not exists entries_owner_kind_created_idx
  on public.entries (owner_id, kind, created_at desc);
create index if not exists entries_tags_idx
  on public.entries using gin (tags);

comment on table public.entries is '文学积累：摘录、书单、素材与复习卡片';

alter table public.entries enable row level security;

-- 私有知识库：只有本人能读写自己的行
drop policy if exists entries_select_own on public.entries;
create policy entries_select_own on public.entries
  for select to authenticated using (owner_id = auth.uid());

drop policy if exists entries_insert_own on public.entries;
create policy entries_insert_own on public.entries
  for insert to authenticated with check (owner_id = auth.uid());

drop policy if exists entries_update_own on public.entries;
create policy entries_update_own on public.entries
  for update to authenticated using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists entries_delete_own on public.entries;
create policy entries_delete_own on public.entries
  for delete to authenticated using (owner_id = auth.uid());

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.entries to authenticated;
