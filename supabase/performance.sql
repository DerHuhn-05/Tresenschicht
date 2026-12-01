-- Indizes für die Abfragen, die die App heute macht. Einmal im SQL-Editor ausführen; kann gefahrlos
-- mehrfach ausgeführt werden. Bei wenigen Nutzern merkt man noch nichts, ab ein paar tausend Check-ins schon.

-- Check-ins einer Kneipe (Freunde, die hier waren) und eigene Check-ins in einer Kneipe (12-Stunden-Regel)
create index if not exists checkins_pub_time on public.checkins (pub_id, created_at desc);
create index if not exists checkins_user_pub on public.checkins (user_id, pub_id, created_at desc);

-- Offene Freundschaftsanfragen an mich und Freundschaften in beide Richtungen
create index if not exists friendships_other_status on public.friendships (other_id, status);

-- Prüfliste (offene Vorschläge, älteste zuerst) und eigene Vorschläge (Rückmeldung)
create index if not exists pub_edits_open on public.pub_edits (created_at) where status = 'offen';
create index if not exists pub_edits_user on public.pub_edits (user_id, created_at desc);
create index if not exists pub_edits_pub on public.pub_edits (pub_id);

-- Sperren in Gegenrichtung (is_blocked prüft beide Seiten)
create index if not exists blocks_blocked on public.blocks (blocked_id);

-- Merkliste: Löschen einer Kneipe und „wer hat gemerkt“
create index if not exists bookmarks_pub on public.bookmarks (pub_id);

-- Fotos und Meldungen
create index if not exists photos_user on public.photos (user_id);
create index if not exists checkin_details_photo on public.checkin_details (photo_id);
create index if not exists reports_checkin on public.reports (checkin_id);
create index if not exists reports_open on public.reports (created_at) where status = 'offen';

-- Mitteilungen: ungelesene zählen, Geräte einer Person
create index if not exists notifications_unread on public.notifications (user_id) where read_at is null;
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);

-- Länderkreise auf der Karte (Anzahl aktiver Kneipen je Land)
create index if not exists pubs_country_active on public.pubs (country) where status = 'aktiv';

-- Admins (Mitteilung bei neuen Vorschlägen)
create index if not exists profiles_admins on public.profiles (id) where is_admin;

-- Statistiken auffrischen, damit Postgres die neuen Indizes gleich richtig einsetzt
analyze public.checkins, public.friendships, public.pub_edits, public.blocks, public.bookmarks,
        public.photos, public.checkin_details, public.reports, public.notifications, public.push_subscriptions,
        public.pubs, public.profiles;

-- Ladezeiten echter Nutzer (anonym): eine Zeile je Sitzung, nur einfügen, lesen nur im SQL-Editor
create table if not exists public.perf_samples (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  data jsonb not null
);
alter table public.perf_samples enable row level security;
drop policy if exists perf_insert on public.perf_samples;
create policy perf_insert on public.perf_samples for insert to authenticated with check (pg_column_size(data) < 20000);
create index if not exists perf_samples_time on public.perf_samples (created_at desc);

-- Nach 12 Monaten löschen (so steht es in der Datenschutzerklärung)
create or replace function public.trg_perf_cleanup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from perf_samples where created_at < now() - interval '12 months';
  return null;
end;
$$;
drop trigger if exists perf_cleanup on public.perf_samples;
create trigger perf_cleanup after insert on public.perf_samples for each statement execute function public.trg_perf_cleanup();

-- Auswertung der letzten 7 Tage: im SQL-Editor  select * from perf_overview;
create or replace view public.perf_overview with (security_invoker = true) as
with s as (select * from perf_samples where created_at > now() - interval '7 days')
select 'Sitzungen' as wert, count(*)::text as median, null::text as p90 from s
union all
select 'Erster Inhalt (FCP, ms)', percentile_cont(0.5) within group (order by (data ->> 'fcp')::numeric)::int::text,
       percentile_cont(0.9) within group (order by (data ->> 'fcp')::numeric)::int::text from s where data ? 'fcp'
union all
select 'Größter Inhalt (LCP, ms)', percentile_cont(0.5) within group (order by (data ->> 'lcp')::numeric)::int::text,
       percentile_cont(0.9) within group (order by (data ->> 'lcp')::numeric)::int::text from s where data ->> 'lcp' is not null
union all
select 'Karte sichtbar (ms)', percentile_cont(0.5) within group (order by (data -> 'marks' ->> 'map')::numeric)::int::text,
       percentile_cont(0.9) within group (order by (data -> 'marks' ->> 'map')::numeric)::int::text from s where data -> 'marks' ? 'map'
union all
select 'Server ' || k || ' (p95 ms)', percentile_cont(0.5) within group (order by (v ->> 'p95')::numeric)::int::text,
       percentile_cont(0.9) within group (order by (v ->> 'p95')::numeric)::int::text
from s, jsonb_each(s.data -> 'api') as e(k, v) where v ->> 'p95' is not null group by k;
revoke all on public.perf_overview from anon, authenticated;
