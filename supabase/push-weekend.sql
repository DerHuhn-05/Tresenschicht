-- Mitteilungen, Teil 2: Wochenend-Sprüche alle zwei Wochen, „Freund hat eingecheckt“ standardmäßig an.
-- Einmal im SQL-Editor ausführen (nach push.sql). Kann gefahrlos mehrfach ausgeführt werden.

-- neue Art „weekend“
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('friend_request', 'friend_accepted', 'pub_approved', 'pub_rejected', 'friend_checkin', 'review', 'weekend'));

-- Standard jetzt: alles an. Wer etwas in den Einstellungen ausgeschaltet hat, behält das.
create or replace function public.notify_wants(p_user uuid, p_kind text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((p.notify ->> (case when p_kind = 'pub_rejected' then 'pub_approved' else p_kind end))::boolean, true)
  from profiles p where p.id = p_user;
$$;

-- Jede Wochenend-Runde nur einmal, auch wenn die Funktion mehrfach aufgerufen wird
create table if not exists public.broadcasts (
  period text primary key,
  sent_at timestamptz not null default now()
);
alter table public.broadcasts enable row level security; -- keine Richtlinien: nur der Service-Schlüssel

create or replace function public.weekend_broadcast(p_period text, p_data jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  insert into broadcasts (period) values (p_period) on conflict do nothing;
  if not found then return 0; end if;
  insert into notifications (user_id, kind, data)
  select p.id, 'weekend', p_data from profiles p where notify_wants(p.id, 'weekend');
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.weekend_broadcast(text, jsonb) from public, anon, authenticated;
grant execute on function public.weekend_broadcast(text, jsonb) to service_role;
