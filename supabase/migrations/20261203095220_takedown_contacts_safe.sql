-- Claimant contacts were defined but not present on the live database, so a Pro
-- detection crashed before it could fill the Spotify notice.

create table if not exists public.takedown_contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 60),
  contact jsonb not null check (jsonb_typeof(contact) = 'object' and pg_column_size(contact) < 4000),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists takedown_contacts_owner_idx on public.takedown_contacts (owner_id);
create unique index if not exists takedown_contacts_one_default on public.takedown_contacts (owner_id) where is_default;

alter table public.takedown_contacts enable row level security;

drop policy if exists takedown_contacts_select on public.takedown_contacts;
drop policy if exists takedown_contacts_insert on public.takedown_contacts;
drop policy if exists takedown_contacts_update on public.takedown_contacts;
drop policy if exists takedown_contacts_delete on public.takedown_contacts;
drop policy if exists takedown_contacts_select on public.takedown_contacts;
create policy takedown_contacts_select on public.takedown_contacts for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists takedown_contacts_insert on public.takedown_contacts;
create policy takedown_contacts_insert on public.takedown_contacts for insert to authenticated with check (owner_id = (select auth.uid()));
drop policy if exists takedown_contacts_update on public.takedown_contacts;
create policy takedown_contacts_update on public.takedown_contacts for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
drop policy if exists takedown_contacts_delete on public.takedown_contacts;
create policy takedown_contacts_delete on public.takedown_contacts for delete to authenticated using (owner_id = (select auth.uid()));

create or replace function public.takedown_contacts_one_default() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.is_default then
    update public.takedown_contacts set is_default = false where owner_id = new.owner_id and id <> new.id and is_default;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists takedown_contacts_default on public.takedown_contacts;
create trigger takedown_contacts_default before insert or update on public.takedown_contacts for each row execute function public.takedown_contacts_one_default();

create or replace function public.shield_queue_spotify(p_work uuid, p_context text, p_url text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  w record;
  existing uuid;
  contact jsonb := '{}'::jsonb;
  who_name text;
  link text;
  notice uuid;
begin
  if auth.uid() is null then return null; end if;
  select id, owner_id, title, artist, isrc, upc, pro into w from public.shield_works where id = p_work;
  if w.id is null or not coalesce(w.pro, false) then return null; end if;
  link := nullif(btrim(coalesce(p_url, '')), '');
  if link is not null and link !~* '^https://open\.spotify\.com/track/[A-Za-z0-9]+' then
    link := null;
  end if;
  select id into existing
  from public.takedown_notices
  where shield_work = p_work and platform = 'spotify' and created_at > now() - interval '1 day'
  order by created_at desc
  limit 1;
  if existing is not null then
    if link is not null then
      update public.takedown_notices
      set infringing = array[link], updated_at = now()
      where id = existing and status = 'draft';
    end if;
    return existing;
  end if;
  if to_regclass('public.takedown_contacts') is not null then
    execute 'select c.contact from public.takedown_contacts c where c.owner_id = $1 order by c.is_default desc, c.created_at desc limit 1'
      into contact
      using w.owner_id;
  end if;
  select coalesce(p.display_name, p.username, 'Rights holder') into who_name
  from public.profiles p where p.id = w.owner_id;
  if link is null and w.isrc is not null then
    link := 'https://open.spotify.com/search/' || replace(w.isrc, ' ', '');
  end if;
  if link is null then
    link := 'https://open.spotify.com/search/' || replace(w.title, ' ', '%20');
  end if;
  insert into public.takedown_notices (
    owner_id, platform, status, work_title, work_artist, isrc, upc, infringing, description, contact, signature, shield_work
  ) values (
    w.owner_id,
    'spotify',
    'draft',
    left(w.title, 300),
    nullif(left(coalesce(w.artist, ''), 300), ''),
    case when w.isrc ~ '^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$' then w.isrc else null end,
    case when w.upc ~ '^[0-9]{8,14}$' then w.upc else null end,
    array[left(link, 1000)],
    left(format('Nexus Shield 360 Pro detected this recording in a %s upload. The ISRC is registered to the rights holder and was not licensed for this copy. Please remove it from Spotify.', coalesce(nullif(btrim(p_context), ''), 'upload')), 5000),
    coalesce(contact, '{}'::jsonb),
    case
      when char_length(btrim(coalesce(contact->>'name', ''))) >= 2 then left(btrim(contact->>'name'), 200)
      when char_length(btrim(who_name)) >= 2 then left(btrim(who_name), 200)
      else 'Rights holder'
    end,
    w.id
  )
  returning id into notice;
  perform public.bot_say(
    '00000000-0000-4000-8000-00000000b001',
    public.dm_between('00000000-0000-4000-8000-00000000b001', w.owner_id),
    format('🛡️ A Spotify takedown notice for “%s” is filled in Studio → Takedowns. Review it and send it to Spotify.', w.title)
  );
  return notice;
end;
$$;

revoke all on function public.shield_queue_spotify(uuid, text, text) from public, anon;
grant execute on function public.shield_queue_spotify(uuid, text, text) to authenticated;
