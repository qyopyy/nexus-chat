-- Scam reports for a link, a profile handle, or a file name.
-- Not applied to the live database. Reporters see their own rows. Staff (rank 2+) see all.
-- This does not contact Apple, Google, or a third-party antivirus.

create table if not exists public.scam_reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('link', 'profile', 'file')),
  target text not null check (char_length(target) between 1 and 500),
  note text check (note is null or char_length(note) <= 1000),
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  created_at timestamptz not null default now()
);

create index if not exists scam_reports_open_idx on public.scam_reports (created_at desc) where status = 'open';
alter table public.scam_reports enable row level security;
revoke all on public.scam_reports from anon, authenticated;
grant select on public.scam_reports to authenticated;

drop policy if exists scam_reports_read on public.scam_reports;
create policy scam_reports_read on public.scam_reports
  for select to authenticated
  using (reporter_id = (select auth.uid()) or public.my_rank() >= 2);

create or replace function public.file_scam_report(p_kind text, p_target text, p_note text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  rid bigint;
  clean text := left(btrim(coalesce(p_target, '')), 500);
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_kind not in ('link', 'profile', 'file') then raise exception 'Unknown report'; end if;
  if char_length(clean) < 1 then raise exception 'Say what you are reporting'; end if;
  if (select count(*) from public.scam_reports where reporter_id = auth.uid() and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'You have sent a lot of reports. Try again in a bit.';
  end if;
  insert into public.scam_reports (reporter_id, kind, target, note)
  values (auth.uid(), p_kind, clean, nullif(left(btrim(coalesce(p_note, '')), 1000), ''))
  returning id into rid;
  return rid;
end;
$$;

revoke all on function public.file_scam_report(text, text, text) from public, anon;
grant execute on function public.file_scam_report(text, text, text) to authenticated;
