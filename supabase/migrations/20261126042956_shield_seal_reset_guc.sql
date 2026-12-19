CREATE OR REPLACE FUNCTION public.shield_seal(p_work uuid)
 RETURNS TABLE(seal text, sealed_at timestamptz)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
declare
  w public.shield_works;
  h text;
  ts timestamptz := now();
begin
  select * into w from public.shield_works where id = p_work and owner_id = auth.uid();
  if not found then raise exception 'Song not found'; end if;
  h := encode(sha256(convert_to(public.shield_canon(w), 'UTF8')), 'hex');
  perform set_config('shield.sealing', '1', true);
  update public.shield_works set meta_seal = h, sealed_at = ts where id = p_work;
  perform set_config('shield.sealing', '', true);
  insert into public.shield_seals (work_id, owner_id, seal, snapshot, created_at)
  values (p_work, w.owner_id, h, jsonb_build_object('title', w.title, 'artist', w.artist, 'isrc', w.isrc, 'upc', w.upc, 'sha256', w.sha256, 'credits', w.credits), ts);
  return query select h, ts;
end;
$$;
