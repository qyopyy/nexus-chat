-- unindexed_foreign_keys: add a covering index for every public FK that lacks one (faster joins + cascades)
do $$
declare r record; n int := 0; idx text;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conname,
           array_agg(a.attname order by k.ord) as cols,
           c.conkey
    from pg_constraint c
    join pg_namespace ns on ns.oid = c.connamespace
    cross join lateral unnest(c.conkey) with ordinality k(attnum, ord)
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
    where c.contype = 'f' and ns.nspname = 'public'
      and not exists (
        select 1 from pg_index i
        where i.indrelid = c.conrelid
          and (i.indkey::int2[])[0:array_length(c.conkey,1)-1] = c.conkey
      )
    group by c.conrelid, c.conname, c.conkey
  loop
    idx := left(replace(r.tbl::text, 'public.', '') || '_' || array_to_string(r.cols, '_') || '_fk_idx', 63);
    execute format('create index if not exists %I on %s (%s)', idx, r.tbl,
                   (select string_agg(format('%I', x), ', ') from unnest(r.cols) x));
    n := n + 1;
  end loop;
  raise notice 'created % FK indexes', n;
end $$;
