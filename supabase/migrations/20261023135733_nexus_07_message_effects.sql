alter table public.messages
  add column if not exists effect text
  check (effect is null or effect in ('confetti', 'hearts', 'fireworks', 'lasers', 'balloons', 'snow'));
