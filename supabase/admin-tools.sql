-- Admin: Änderungen von Admins gelten sofort, erledigte Anfragen verschwinden (nur die letzten 5 bleiben als Verlauf),
-- Nutzerverwaltung (sperren, löschen).
-- Einmal im SQL-Editor ausführen (nach admin-security.sql, push.sql, edit-history.sql). Kann gefahrlos mehrfach ausgeführt werden.

-- 1. Entscheidungszeitpunkt und Verlauf --------------------------------------------------------------
alter table public.pub_edits add column if not exists decided_at timestamptz;
update public.pub_edits set decided_at = created_at where status <> 'offen' and decided_at is null;

create or replace function public.trg_edit_decided() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'offen' and new.status <> 'offen' then
    new.decided_at := now();
    -- eigene Entscheidung eines Admins: keine Rückmeldung an sich selbst
    if new.reviewed_by is not null and new.reviewed_by = new.user_id then new.seen_at := now(); end if;
  end if;
  return new;
end;
$$;
drop trigger if exists edit_decided on public.pub_edits;
create trigger edit_decided before update on public.pub_edits
  for each row execute function public.trg_edit_decided();

-- Erledigte Anfragen löschen: nur die neuesten 5 bleiben. Ausnahme: Rückmeldungen, die die vorschlagende
-- Person noch nicht gesehen hat (jünger als 14 Tage), damit niemand die Antwort auf seinen Vorschlag verpasst.
create or replace function public.prune_edit_history() returns void
language sql security definer set search_path = public as $$
  delete from pub_edits e
  where e.status <> 'offen'
    and e.id not in (select id from pub_edits where status <> 'offen' order by coalesce(decided_at, created_at) desc limit 5)
    and (e.seen_at is not null or coalesce(e.decided_at, e.created_at) < now() - interval '14 days');
$$;
create or replace function public.trg_prune_edits() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform prune_edit_history();
  return null;
end;
$$;
drop trigger if exists prune_edits on public.pub_edits;
create trigger prune_edits after update on public.pub_edits
  for each statement execute function public.trg_prune_edits();

-- 2. Admin-Änderungen gelten sofort -------------------------------------------------------------------
-- Neue Kneipe, Änderung oder „geschlossen“ von einem Admin: wird gleich angenommen (kein Prüfen, keine Mitteilung an Admins).
create or replace function public.trg_admin_autoapprove() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'offen' and exists (select 1 from profiles where id = new.user_id and is_admin) and auth.uid() = new.user_id then
    perform review_edit(new.id, true);
  end if;
  return null;
end;
$$;
drop trigger if exists zz_admin_autoapprove on public.pub_edits;
create trigger zz_admin_autoapprove after insert on public.pub_edits
  for each row execute function public.trg_admin_autoapprove();

-- Mitteilungen: Admins nicht über eigene Vorschläge informieren, nichts an sich selbst nach der eigenen Entscheidung
create or replace function public.trg_notify_edit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  who text;
  pub_name text;
  a uuid;
begin
  pub_name := coalesce(new.vorschlag ->> 'name', (select name from pubs where id = new.pub_id), '');
  if tg_op = 'INSERT' then
    if exists (select 1 from profiles where id = new.user_id and is_admin) then return new; end if;
    select username into who from profiles where id = new.user_id;
    for a in select id from profiles where is_admin and id <> new.user_id loop
      perform notify_add(a, 'review', jsonb_build_object('edit_id', new.id, 'edit_kind', new.kind, 'pub_name', pub_name, 'username', who));
    end loop;
  elsif old.status = 'offen' and new.status in ('angenommen', 'abgelehnt') and new.reviewed_by is distinct from new.user_id then
    perform notify_add(new.user_id, case when new.status = 'angenommen' then 'pub_approved' else 'pub_rejected' end,
      jsonb_build_object('edit_id', new.id, 'edit_kind', new.kind, 'pub_id', new.pub_id, 'pub_name', pub_name));
  end if;
  return new;
end;
$$;

-- 3. Nutzerverwaltung ---------------------------------------------------------------------------------
alter table public.profiles add column if not exists banned boolean not null default false;

create or replace function public.admin_users(p_q text default '', p_before timestamptz default null)
returns table (id uuid, username text, first_name text, last_name text, city text, avatar_path text,
               created_at timestamptz, is_admin boolean, banned boolean, checkins integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Nur für Admins.' using errcode = '42501'; end if;
  return query
    select p.id, p.username, p.first_name, p.last_name, p.city, p.avatar_path, p.created_at, p.is_admin, p.banned,
           (select count(*)::int from checkins c where c.user_id = p.id)
    from profiles p
    where (p_before is null or p.created_at < p_before)
      and (length(trim(coalesce(p_q, ''))) = 0
           or lower(p.username) like '%' || lower(trim(leading '@' from trim(p_q))) || '%'
           or lower(p.first_name || ' ' || p.last_name) like '%' || lower(trim(p_q)) || '%')
    order by p.created_at desc
    limit 30;
end;
$$;

-- Konto sperren: Anmeldung gesperrt, Sitzungen beendet (das Konto und seine Daten bleiben erhalten)
create or replace function public.admin_set_ban(p_user uuid, p_ban boolean) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'Nur für Admins.' using errcode = '42501'; end if;
  if p_user = auth.uid() then raise exception 'Du kannst dich nicht selbst sperren.'; end if;
  if exists (select 1 from profiles where id = p_user and is_admin) then raise exception 'Admins lassen sich nur in Supabase sperren.'; end if;
  update profiles set banned = p_ban where id = p_user;
  update auth.users set banned_until = case when p_ban then now() + interval '100 years' else null end where id = p_user;
  if p_ban then delete from auth.sessions where user_id = p_user; end if;
end;
$$;

-- Konto endgültig löschen: Profil, Check-ins, Freundschaften, Vorschläge (Fremdschlüssel mit on delete cascade)
create or replace function public.admin_delete_user(p_user uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'Nur für Admins.' using errcode = '42501'; end if;
  if p_user = auth.uid() then raise exception 'Dein eigenes Konto löschst du in den Einstellungen.'; end if;
  if exists (select 1 from profiles where id = p_user and is_admin) then raise exception 'Admins lassen sich nur in Supabase löschen.'; end if;
  delete from auth.users where id = p_user;
  if not found then raise exception 'Dieses Konto gibt es nicht mehr.'; end if;
end;
$$;

-- Verlauf leeren: alle entschiedenen Anfragen und erledigten Meldungen löschen (offene bleiben), damit die Tabellen nicht ständig wachsen
create or replace function public.admin_clear_history() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer; m integer;
begin
  if not is_admin() then raise exception 'Nur für Admins.' using errcode = '42501'; end if;
  delete from pub_edits where status <> 'offen';
  get diagnostics n = row_count;
  delete from reports where status <> 'offen';
  get diagnostics m = row_count;
  return n + m;
end;
$$;
revoke all on function public.admin_clear_history() from public, anon;
grant execute on function public.admin_clear_history() to authenticated;

revoke all on function public.admin_users(text, timestamptz) from public, anon;
revoke all on function public.admin_set_ban(uuid, boolean) from public, anon;
revoke all on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_users(text, timestamptz) to authenticated;
grant execute on function public.admin_set_ban(uuid, boolean) to authenticated;
grant execute on function public.admin_delete_user(uuid) to authenticated;
