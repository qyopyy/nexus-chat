create extension if not exists pgcrypto with schema extensions;

drop function if exists public.create_channel(uuid, text, text);

-- spaces appearance + vanity
alter table public.spaces
  add column if not exists icon_url text,
  add column if not exists banner_url text,
  add column if not exists background_url text,
  add column if not exists vanity_code text,
  add column if not exists description text;

do $$ begin
  alter table public.spaces add constraint spaces_vanity_unique unique (vanity_code);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.spaces add constraint spaces_vanity_format
    check (vanity_code is null or vanity_code ~ '^[a-z0-9-]{3,32}$');
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.spaces add constraint spaces_description_len
    check (description is null or char_length(description) <= 300);
exception when duplicate_object then null;
end $$;

alter table public.conversations
  add column if not exists is_private boolean not null default false,
  add column if not exists password_hash text,
  add column if not exists topic text,
  add column if not exists nsfw boolean not null default false;

do $$ begin
  alter table public.conversations add constraint conversations_topic_len
    check (topic is null or char_length(topic) <= 200);
exception when duplicate_object then null;
end $$;

create table if not exists public.space_channel_unlocks (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
alter table public.space_channel_unlocks enable row level security;
drop policy if exists unlocks_select on public.space_channel_unlocks;
create policy unlocks_select on public.space_channel_unlocks for select to authenticated
  using (user_id = auth.uid());

create table if not exists public.space_invites (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  code text not null unique,
  label text,
  created_by uuid references public.profiles (id) on delete set null,
  max_uses int check (max_uses is null or max_uses > 0),
  uses int not null default 0 check (uses >= 0),
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists space_invites_space_idx on public.space_invites (space_id) where revoked_at is null;
alter table public.space_invites enable row level security;
drop policy if exists invites_member_select on public.space_invites;
create policy invites_member_select on public.space_invites for select to authenticated
  using (exists (select 1 from public.space_members sm where sm.space_id = space_invites.space_id and sm.user_id = auth.uid()));

create table if not exists public.space_roles (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  color text not null default '#99aab5',
  position int not null default 0,
  perms jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (space_id, name)
);
create index if not exists space_roles_space_idx on public.space_roles (space_id, position desc);
alter table public.space_roles enable row level security;
drop policy if exists roles_member_select on public.space_roles;
create policy roles_member_select on public.space_roles for select to authenticated
  using (exists (select 1 from public.space_members sm where sm.space_id = space_roles.space_id and sm.user_id = auth.uid()));

create table if not exists public.space_member_roles (
  space_id uuid not null references public.spaces (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role_id uuid not null references public.space_roles (id) on delete cascade,
  primary key (space_id, user_id, role_id)
);
alter table public.space_member_roles enable row level security;
drop policy if exists member_roles_select on public.space_member_roles;
create policy member_roles_select on public.space_member_roles for select to authenticated
  using (exists (select 1 from public.space_members sm where sm.space_id = space_member_roles.space_id and sm.user_id = auth.uid()));
