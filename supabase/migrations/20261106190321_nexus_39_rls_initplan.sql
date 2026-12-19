-- auth_rls_initplan: evaluate auth.uid()/auth.jwt()/auth.role() once per query instead of once per row.
do $$
declare
  r record;
  q text; w text; nq text; nw text;
  n int := 0;
  fix text;
begin
  for r in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (coalesce(qual,'') ~ 'auth\.(uid|jwt|role)\(\)' or coalesce(with_check,'') ~ 'auth\.(uid|jwt|role)\(\)')
  loop
    q := r.qual; w := r.with_check;
    nq := q; nw := w;
    -- protect already-wrapped calls, wrap the rest, restore
    foreach fix in array array['uid','jwt','role'] loop
      if nq is not null then
        nq := replace(nq, format('( SELECT auth.%s() AS %s)', fix, fix), format('@@%s@@', fix));
        nq := replace(nq, format('auth.%s()', fix), format('( SELECT auth.%s() AS %s)', fix, fix));
        nq := replace(nq, format('@@%s@@', fix), format('( SELECT auth.%s() AS %s)', fix, fix));
      end if;
      if nw is not null then
        nw := replace(nw, format('( SELECT auth.%s() AS %s)', fix, fix), format('@@%s@@', fix));
        nw := replace(nw, format('auth.%s()', fix), format('( SELECT auth.%s() AS %s)', fix, fix));
        nw := replace(nw, format('@@%s@@', fix), format('( SELECT auth.%s() AS %s)', fix, fix));
      end if;
    end loop;
    if nq is distinct from q or nw is distinct from w then
      if nq is not null and nw is not null then
        execute format('alter policy %I on %I.%I using (%s) with check (%s)', r.policyname, r.schemaname, r.tablename, nq, nw);
      elsif nq is not null then
        execute format('alter policy %I on %I.%I using (%s)', r.policyname, r.schemaname, r.tablename, nq);
      else
        execute format('alter policy %I on %I.%I with check (%s)', r.policyname, r.schemaname, r.tablename, nw);
      end if;
      n := n + 1;
    end if;
  end loop;
  raise notice 'rewrote % policies', n;
end $$;
