-- Rangliste: du und deine Freunde, nach Kneipen, Städten oder Ländern.
-- Einmal im SQL-Editor ausführen. Kann gefahrlos mehrfach ausgeführt werden.
-- Es erscheinen nur du und angenommene Freunde (gesperrte nicht), nur Zahlen, nichts Neues, was Freunde nicht schon sehen dürfen.

create or replace function public.leaderboard() returns table (
  id uuid, username text, avatar_path text, first_name text, last_name text,
  pubs integer, cities integer, countries integer, checkins integer
)
language sql stable security definer set search_path = public as $$
  with circle as (
    select auth.uid() as uid
    union
    select case when f.user_id = auth.uid() then f.other_id else f.user_id end
    from friendships f
    where f.status = 'angenommen' and (f.user_id = auth.uid() or f.other_id = auth.uid())
  )
  select p.id, p.username, p.avatar_path, p.first_name, p.last_name,
    count(distinct c.pub_id)::int,
    count(distinct nullif(pb.city, ''))::int,
    count(distinct pb.country)::int,
    count(c.id)::int
  from circle
  join profiles p on p.id = circle.uid
  left join checkins c on c.user_id = p.id
  left join pubs pb on pb.id = c.pub_id
  where p.id = auth.uid() or not is_blocked(auth.uid(), p.id)
  group by p.id;
$$;

revoke all on function public.leaderboard() from public, anon;
grant execute on function public.leaderboard() to authenticated;
