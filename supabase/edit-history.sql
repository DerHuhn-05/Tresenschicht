-- Änderungsvorschläge: alter Wert wird mitgespeichert, nur der neueste Vorschlag je Person und Kneipe zählt,
-- erledigte Vorschläge werden nach 90 Tagen gelöscht.
-- Einmal im SQL-Editor ausführen. Kann gefahrlos mehrfach ausgeführt werden.

-- 1. Beim Einreichen: alten Wert merken (damit man auch nach der Entscheidung sieht, was geändert wurde)
--    und ältere offene Vorschläge derselben Person zu derselben Kneipe ersetzen.
create or replace function public.trg_edit_latest() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  p pubs;
begin
  if new.pub_id is null or new.kind not in ('aenderung', 'geschlossen') then return new; end if;

  delete from pub_edits
   where user_id = new.user_id and pub_id = new.pub_id and kind = new.kind and status = 'offen';

  if new.kind = 'aenderung' then
    select * into p from pubs where id = new.pub_id;
    if found then
      new.vorschlag := new.vorschlag - 'vorher' || jsonb_build_object('vorher', jsonb_strip_nulls(jsonb_build_object(
        'name', case when new.vorschlag ? 'name' then p.name end,
        'openingHours', case when new.vorschlag ? 'openingHours' then coalesce(p.opening_hours, '') end
      )));
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists edit_latest on public.pub_edits;
create trigger edit_latest before insert on public.pub_edits
  for each row execute function public.trg_edit_latest();

-- 2. Aufräumen: erledigte Vorschläge nach 90 Tagen löschen (offene bleiben). Fotos neuer Kneipen hängen an der Kneipe, nicht am Vorschlag.
create or replace function public.purge_old_edits() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from pub_edits where status <> 'offen' and created_at < now() - interval '90 days';
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.purge_old_edits() from public;
grant execute on function public.purge_old_edits() to authenticated, service_role;

-- täglich um 3 Uhr, falls pg_cron aktiv ist (Database → Extensions); sonst räumt der Admin-Bereich beim Öffnen auf
do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule('purge-old-edits') where exists (select 1 from cron.job where jobname = 'purge-old-edits');
  perform cron.schedule('purge-old-edits', '0 3 * * *', 'select public.purge_old_edits()');
exception when others then
  raise notice 'pg_cron nicht verfügbar, Aufräumen läuft über den Admin-Bereich: %', sqlerrm;
end $$;

select public.purge_old_edits() as geloeschte_alte_vorschlaege;
