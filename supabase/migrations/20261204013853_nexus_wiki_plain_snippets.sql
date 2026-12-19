create or replace function public.wiki_plain(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(coalesce(p, ''), '<ref>.*?</ref>', '', 'g'),
          '\[\[([^\]|]*\|)?([^\]]*)\]\]', '\2', 'g'),
        '\[([^\]]*)\]\([^)]*\)', '\1', 'g'),
      '[#*>`]+', '', 'g'),
    '\s+', ' ', 'g'));
$$;
revoke all on function public.wiki_plain(text) from public, anon, authenticated;

do $$
declare
  f record;
  d text;
begin
  for f in select p.oid from pg_proc p where p.proname in ('wiki_home', 'wiki_search', 'wiki_admin_articles') and p.pronamespace = 'public'::regnamespace loop
    d := pg_get_functiondef(f.oid);
    d := replace(d, $x$regexp_replace(r.body, '[#*\[\]{}<>|]', '', 'g')$x$, $y$public.wiki_plain(r.body)$y$);
    execute d;
  end loop;
end $$;
