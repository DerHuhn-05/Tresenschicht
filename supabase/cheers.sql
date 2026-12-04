-- „Prost“ auf Check-ins von Freunden: einmal pro Person und Check-in, mit Mitteilung an den Check-in-Besitzer.
-- Einmal im SQL-Editor ausführen (nach push.sql und push-weekend.sql). Kann gefahrlos mehrfach ausgeführt werden.

-- neue Art „cheers“ in den Mitteilungen
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('friend_request', 'friend_accepted', 'pub_approved', 'pub_rejected', 'friend_checkin', 'review', 'weekend', 'cheers'));

create table if not exists public.cheers (
  checkin_id uuid not null references public.checkins on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (checkin_id, user_id)   -- einmal pro Person und Check-in
);
create index if not exists cheers_user on public.cheers (user_id);

alter table public.cheers enable row level security;
revoke insert, update, delete on public.cheers from anon, authenticated;
-- sehen darf man nur die eigenen Prosts (damit die App „schon angestoßen“ zeigt) und die auf die eigenen Check-ins
drop policy if exists cheers_select on public.cheers;
create policy cheers_select on public.cheers for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from checkins c where c.id = checkin_id and c.user_id = auth.uid()));

-- Prost senden: nur an Freunde (nicht an dich selbst, nicht bei Sperre). Gibt true zurück, wenn es neu war.
create or replace function public.send_cheers(p_checkin uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  c checkins;
  me profiles;
  pub_name text;
  n integer;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet.' using errcode = '42501'; end if;
  select * into c from checkins where id = p_checkin;
  if not found then raise exception 'Diesen Check-in gibt es nicht mehr.'; end if;
  if c.user_id = auth.uid() then raise exception 'Auf deinen eigenen Check-in kannst du nicht anstoßen.'; end if;
  if is_blocked(auth.uid(), c.user_id) or not exists (
    select 1 from friendships f where f.status = 'angenommen'
      and ((f.user_id = auth.uid() and f.other_id = c.user_id) or (f.other_id = auth.uid() and f.user_id = c.user_id))
  ) then
    raise exception 'Prost geht nur bei Freunden.' using errcode = '42501';
  end if;

  insert into cheers (checkin_id, user_id) values (p_checkin, auth.uid()) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then return false; end if;

  select * into me from profiles where id = auth.uid();
  select name into pub_name from pubs where id = c.pub_id;
  perform notify_add(c.user_id, 'cheers', jsonb_build_object(
    'user_id', me.id, 'username', me.username, 'pub_id', c.pub_id, 'pub_name', pub_name, 'checkin_id', c.id));
  return true;
end;
$$;
revoke all on function public.send_cheers(uuid) from public, anon;
grant execute on function public.send_cheers(uuid) to authenticated;
