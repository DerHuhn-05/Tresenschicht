-- Kneipen-Rangliste: die 5 Personen mit den meisten Check-ins in einer Kneipe (alle Nutzer), mit Markierung für Freunde.
-- Einmal im SQL-Editor ausführen. Kann gefahrlos mehrfach ausgeführt werden.
-- Fremde erscheinen nur mit Benutzername und Profilbild plus Anzahl (wie in der Suche); Klarnamen nur bei dir selbst und Freunden.
-- Gesperrte (blocked) Beziehungen und gesperrte Konten fehlen.

alter table public.profiles add column if not exists banned boolean not null default false;

create or replace function public.pub_top(p_pub uuid) returns table (
  id uuid, username text, avatar_path text, first_name text, last_name text,
  checkins integer, is_friend boolean, is_self boolean
)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.avatar_path,
    case when fr.other is not null or p.id = auth.uid() then p.first_name end,
    case when fr.other is not null or p.id = auth.uid() then p.last_name end,
    count(*)::int, fr.other is not null, p.id = auth.uid()
  from checkins c
  join profiles p on p.id = c.user_id
  left join lateral (
    select 1 as other from friendships f
    where f.status = 'angenommen' and ((f.user_id = auth.uid() and f.other_id = p.id) or (f.other_id = auth.uid() and f.user_id = p.id))
    limit 1
  ) fr on true
  where c.pub_id = p_pub
    and auth.uid() is not null
    and coalesce(p.banned, false) = false
    and (p.id = auth.uid() or not is_blocked(auth.uid(), p.id))
  group by p.id, fr.other
  order by count(*) desc, max(c.created_at) desc
  limit 5;
$$;

revoke all on function public.pub_top(uuid) from public, anon;
grant execute on function public.pub_top(uuid) to authenticated;
