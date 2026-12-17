-- new games on the leaderboards
alter table public.game_scores drop constraint game_scores_game_check;
alter table public.game_scores add constraint game_scores_game_check check (game = any (array['streets','blocks','snake','2048','beatbird','geo','swing','four']));

-- "X is playing … — Join?" invites between friends
create table public.game_invites (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  to_id uuid not null references public.profiles(id) on delete cascade,
  game text not null check (game in ('streets','geo','four')),
  code text not null check (code ~ '^[A-Z2-9]{6}$'),
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  check (from_id <> to_id)
);
create index game_invites_to on public.game_invites (to_id, created_at desc);
create index game_invites_from on public.game_invites (from_id, created_at desc);
alter table public.game_invites enable row level security;
create policy "invites read own" on public.game_invites for select to authenticated using (to_id = (select auth.uid()) or from_id = (select auth.uid()));
create policy "invites send to friends" on public.game_invites for insert to authenticated
  with check (from_id = (select auth.uid()) and public.are_friends(from_id, to_id));
create policy "invites answer" on public.game_invites for update to authenticated using (to_id = (select auth.uid()));
revoke insert, update on public.game_invites from authenticated, anon;
grant select on public.game_invites to authenticated;
grant insert (from_id, to_id, game, code) on public.game_invites to authenticated;
grant update (status) on public.game_invites to authenticated;

create or replace function public.game_invite_limit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.game_invites where from_id = new.from_id and created_at > now() - interval '10 minutes') >= 40 then
    raise exception 'Slow down — too many game invites';
  end if;
  if exists (select 1 from public.game_invites where from_id = new.from_id and to_id = new.to_id and code = new.code) then
    raise exception 'Already invited';
  end if;
  return new;
end $$;
create trigger game_invite_limit before insert on public.game_invites for each row execute function public.game_invite_limit();
alter publication supabase_realtime add table public.game_invites;

-- chat polls
create table public.polls (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  question text not null check (char_length(btrim(question)) between 1 and 200),
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 10),
  multi boolean not null default false,
  closes_at timestamptz,
  created_at timestamptz not null default now()
);
create index polls_conv on public.polls (conversation_id);
alter table public.polls enable row level security;
create policy "polls read members" on public.polls for select to authenticated using (public.is_conversation_member(conversation_id));
create policy "polls create members" on public.polls for insert to authenticated with check (author_id = (select auth.uid()) and public.is_conversation_member(conversation_id));
create policy "polls close own" on public.polls for update to authenticated using (author_id = (select auth.uid()));
revoke insert, update on public.polls from authenticated, anon;
grant select on public.polls to authenticated;
grant insert (conversation_id, author_id, question, options, multi, closes_at) on public.polls to authenticated;
grant update (closes_at) on public.polls to authenticated;

create table public.poll_votes (
  poll_id uuid not null references public.polls(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  option smallint not null check (option between 0 and 9),
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id, option)
);
alter table public.poll_votes enable row level security;
create policy "votes read members" on public.poll_votes for select to authenticated
  using (exists (select 1 from public.polls p where p.id = poll_id and public.is_conversation_member(p.conversation_id)));
create policy "votes cast" on public.poll_votes for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.polls p where p.id = poll_id and public.is_conversation_member(p.conversation_id)
      and option < jsonb_array_length(p.options) and (p.closes_at is null or p.closes_at > now())));
create policy "votes retract" on public.poll_votes for delete to authenticated using (user_id = (select auth.uid()));
revoke insert, update on public.poll_votes from authenticated, anon;
grant select, delete on public.poll_votes to authenticated;
grant insert (poll_id, user_id, option) on public.poll_votes to authenticated;

-- single-choice polls: one vote per person
create or replace function public.poll_single_vote() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not (select multi from public.polls where id = new.poll_id) then
    delete from public.poll_votes where poll_id = new.poll_id and user_id = new.user_id;
  end if;
  return new;
end $$;
revoke execute on function public.poll_single_vote() from public, anon, authenticated;
create trigger poll_single_vote before insert on public.poll_votes for each row execute function public.poll_single_vote();
alter publication supabase_realtime add table public.poll_votes;
