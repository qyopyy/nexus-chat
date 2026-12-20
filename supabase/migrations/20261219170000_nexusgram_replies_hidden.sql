-- NexusGram comment replies and posts a person hid from their own feed.

alter table public.gram_comments
  add column if not exists parent_id bigint references public.gram_comments (id) on delete cascade;

create index if not exists gram_comments_parent_idx on public.gram_comments (parent_id);

grant insert (parent_id) on public.gram_comments to authenticated;
grant select (parent_id) on public.gram_comments to anon, authenticated;

create or replace function public.gram_comment_parent()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  parent_post uuid;
  parent_parent bigint;
begin
  if new.parent_id is null then
    return new;
  end if;
  select post_id, parent_id into parent_post, parent_parent
  from public.gram_comments
  where id = new.parent_id;
  if parent_post is null or parent_post is distinct from new.post_id then
    raise exception 'Reply must belong to the same post';
  end if;
  -- Keep threads one level deep.
  if parent_parent is not null then
    new.parent_id := parent_parent;
  end if;
  return new;
end;
$$;

revoke all on function public.gram_comment_parent() from public, anon;
grant execute on function public.gram_comment_parent() to authenticated;

drop trigger if exists gram_comment_parent on public.gram_comments;
create trigger gram_comment_parent
  before insert or update of parent_id, post_id on public.gram_comments
  for each row execute function public.gram_comment_parent();

create table if not exists public.gram_hidden (
  user_id uuid not null references public.profiles (id) on delete cascade,
  post_id uuid not null references public.gram_posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

alter table public.gram_hidden enable row level security;

drop policy if exists "gram hidden read" on public.gram_hidden;
create policy "gram hidden read" on public.gram_hidden
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "gram hidden insert" on public.gram_hidden;
create policy "gram hidden insert" on public.gram_hidden
  for insert to authenticated
  with check (user_id = (select auth.uid()) and not public.is_banned());

drop policy if exists "gram hidden delete" on public.gram_hidden;
create policy "gram hidden delete" on public.gram_hidden
  for delete to authenticated
  using (user_id = (select auth.uid()));

grant select, insert, delete on public.gram_hidden to authenticated;
