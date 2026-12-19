do $$ declare c text; begin
  select conname into c from pg_constraint where conrelid = 'public.message_reactions'::regclass and pg_get_constraintdef(oid) like '%char_length(emoji) <= 16%';
  if c is not null then execute format('alter table public.message_reactions drop constraint %I', c); end if;
end $$;
alter table public.message_reactions add constraint message_reactions_emoji_len check (char_length(emoji) <= 80);
