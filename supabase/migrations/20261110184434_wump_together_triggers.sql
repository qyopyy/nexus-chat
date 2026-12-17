create or replace function public.wump_presence_enrich()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  prec text := 'approx';
begin
  new.activity := case
    when new.speed_mps is null or new.speed_mps < 0.6 then 'still'
    when new.speed_mps < 2.2 then 'walk'
    when new.speed_mps < 8 then 'bike'
    else 'drive'
  end;
  begin
    select coalesce(up.wump_precision, 'approx') into prec
    from public.user_privacy up where up.user_id = new.user_id;
  exception when others then
    prec := 'approx';
  end;
  if prec = 'city' then
    new.place_status := null;
  else
    begin
      select sp.role into new.place_status
      from public.wump_saved_places sp
      where sp.user_id = new.user_id
        and sp.role in ('home', 'work', 'school')
        and public.wump_meters(sp.lat, sp.lng, new.lat, new.lng) <= 180
      order by public.wump_meters(sp.lat, sp.lng, new.lat, new.lng)
      limit 1;
    exception when others then
      new.place_status := null;
    end;
  end if;
  return new;
end $$;
revoke all on function public.wump_presence_enrich() from public, anon, authenticated;
drop trigger if exists wump_presence_enrich on public.bump_presence;
create trigger wump_presence_enrich before insert or update on public.bump_presence for each row execute function public.wump_presence_enrich();
