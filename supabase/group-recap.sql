-- Gruppen-Check-in (Freunde verlinken, Bestätigung per „Bist du hier?“) und Jahresrückblick (Recap).
-- Im SQL-Editor ausführen; danach hardening.sql nicht noch einmal nötig (Rechte stehen unten).

-- Neue Mitteilungsarten
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('friend_request', 'friend_accepted', 'pub_approved', 'pub_rejected', 'friend_checkin', 'review', 'weekend', 'cheers', 'tag', 'recap'));

-- Verlinkungen: offen = wartet auf „Ja, ich bin hier“, bestaetigt = Besuch gutgeschrieben.
-- Nicht bestätigte Verlinkungen verfallen nach 3 Stunden und werden dann gelöscht (= zurückgezogen).
create table if not exists public.checkin_tags (
  id uuid primary key default gen_random_uuid(),
  checkin_id uuid not null references public.checkins(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'offen' check (status in ('offen', 'bestaetigt')),
  result_checkin uuid references public.checkins(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '3 hours',
  unique (checkin_id, user_id)
);
create index if not exists checkin_tags_user on public.checkin_tags (user_id, status);
alter table public.checkin_tags enable row level security;
drop policy if exists checkin_tags_select on public.checkin_tags;
create policy checkin_tags_select on public.checkin_tags for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.checkins c where c.id = checkin_id and c.user_id = auth.uid()));
-- geschrieben wird nur über die Funktionen unten

-- Freunde zu meinem Check-in verlinken (höchstens 8, nur Freunde, nur in den ersten 3 Stunden)
create or replace function public.tag_friends(p_checkin uuid, p_users uuid[]) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  ci checkins;
  me profiles;
  pub_name text;
  u uuid;
  existing checkins;
  n integer := 0;
begin
  if uid is null then return 0; end if;
  select * into ci from checkins where id = p_checkin and user_id = uid and created_at > now() - interval '3 hours';
  if not found then return 0; end if;
  select * into me from profiles where id = uid;
  select name into pub_name from pubs where id = ci.pub_id;
  foreach u in array coalesce(p_users, '{}') loop
    exit when n >= 8;
    continue when u = uid or not are_friends(uid, u) or is_blocked(uid, u);
    perform pg_advisory_xact_lock(hashtext(u::text));
    select * into existing from checkins where user_id = u and pub_id = ci.pub_id and created_at > now() - interval '12 hours' order by created_at desc limit 1;
    if found then
      -- war schon selbst da: nichts doppelt, Verlinkung gilt als bestätigt
      insert into checkin_tags (checkin_id, user_id, status, result_checkin) values (p_checkin, u, 'bestaetigt', existing.id) on conflict do nothing;
    else
      insert into checkin_tags (checkin_id, user_id) values (p_checkin, u) on conflict do nothing;
      if found then
        perform notify_add(u, 'tag', jsonb_build_object('user_id', uid, 'username', me.username, 'pub_id', ci.pub_id, 'pub_name', pub_name));
      end if;
    end if;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Offene Verlinkungen an mich (abgelaufene verschwinden dabei)
create or replace function public.pending_tags() returns table (id uuid, username text, pub_id uuid, pub_name text, expires_at timestamptz)
language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  delete from checkin_tags t where t.user_id = auth.uid() and t.status = 'offen' and t.expires_at <= now();
  return query
    select t.id, p.username, c.pub_id, b.name, t.expires_at
    from checkin_tags t
    join checkins c on c.id = t.checkin_id
    join profiles p on p.id = c.user_id
    join pubs b on b.id = c.pub_id
    where t.user_id = auth.uid() and t.status = 'offen'
    order by t.created_at;
end;
$$;

-- „Ja, ich bin hier“: schreibt den Besuch gut (ohne Standort), aber nie doppelt
create or replace function public.confirm_tag(p_id uuid) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  t checkin_tags;
  pub uuid;
  existing checkins;
  nid uuid;
begin
  if uid is null then return false; end if;
  perform pg_advisory_xact_lock(hashtext(uid::text));
  select * into t from checkin_tags where id = p_id and user_id = uid and status = 'offen' and expires_at > now();
  if not found then return false; end if;
  select pub_id into pub from checkins where id = t.checkin_id;
  select * into existing from checkins where user_id = uid and pub_id = pub and created_at > now() - interval '12 hours' order by created_at desc limit 1;
  if found then
    update checkin_tags set status = 'bestaetigt', result_checkin = existing.id where id = t.id;
  else
    insert into checkins (user_id, pub_id, accuracy) values (uid, pub, 0) returning id into nid; -- der Trigger unten setzt alle offenen Verlinkungen dieser Kneipe auf bestätigt
  end if;
  return true;
end;
$$;

-- „Nein“: Verlinkung ist zurückgezogen
create or replace function public.decline_tag(p_id uuid) returns void
language sql volatile security definer set search_path = public as $$
  delete from checkin_tags where id = p_id and user_id = auth.uid() and status = 'offen';
$$;

-- Jeder neue Check-in (egal wie) erledigt offene Verlinkungen derselben Kneipe: es gibt nie zwei Besuche
create or replace function public.trg_resolve_tags() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update checkin_tags t set status = 'bestaetigt', result_checkin = new.id
  from checkins c
  where t.user_id = new.user_id and t.status = 'offen' and c.id = t.checkin_id and c.pub_id = new.pub_id;
  return new;
end;
$$;
drop trigger if exists resolve_tags on public.checkins;
create trigger resolve_tags after insert on public.checkins for each row execute function public.trg_resolve_tags();

-- Recap: einmal pro Jahr an alle, die in dem Jahr mindestens einmal eingecheckt haben
create or replace function public.recap_broadcast(p_year integer) returns integer
language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  insert into broadcasts (period) values ('recap-' || p_year) on conflict do nothing;
  if not found then return 0; end if;
  insert into notifications (user_id, kind, data)
  select p.id, 'recap', jsonb_build_object('year', p_year)
  from profiles p
  where notify_wants(p.id, 'recap')
    and exists (select 1 from checkins c where c.user_id = p.id and c.created_at >= make_date(p_year, 1, 1) and c.created_at < make_date(p_year + 1, 1, 1));
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Rechte
revoke execute on function public.tag_friends(uuid, uuid[]), public.pending_tags(), public.confirm_tag(uuid), public.decline_tag(uuid), public.trg_resolve_tags(), public.recap_broadcast(integer) from public, anon, authenticated;
grant execute on function public.tag_friends(uuid, uuid[]), public.pending_tags(), public.confirm_tag(uuid), public.decline_tag(uuid) to authenticated;
grant execute on function public.recap_broadcast(integer) to service_role;
