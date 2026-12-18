-- Härtung der Funktionen. Einmal im SQL-Editor ausführen (zuletzt, nach allen anderen Dateien). Mehrfach gefahrlos.
--
-- Problem: In Supabase darf jede neue Funktion standardmäßig von jedem aufgerufen werden, auch ohne Anmeldung.
-- So konnte jeder zum Beispiel notify_add() aufrufen und beliebigen Personen Mitteilungen (und Push) schicken,
-- oder mit are_friends()/is_blocked() ausspähen, wer mit wem befreundet ist.

-- 1. Niemand ohne Anmeldung ruft Funktionen auf, außer Verbindungstest und „Benutzername frei?“ bei der Registrierung
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname, p.prorettype
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f'
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    if f.proname in ('ping', 'username_available') then
      execute format('grant execute on function %s to anon, authenticated', f.sig);
    end if;
    -- Hilfsfunktionen nur für den Server selbst (Trigger und andere Funktionen); Clients sollen sie nie direkt aufrufen
    if f.proname in ('notify_add', 'notify_wants', 'prune_edit_history', 'handle_new_user', 'import_now', 'import_country', 'import_pubs', 'finish_pub_import', 'weekend_broadcast')
       or f.prorettype = 'trigger'::regtype then
      execute format('revoke execute on function %s from authenticated', f.sig);
    end if;
  end loop;
end $$;

-- 2. are_friends/is_blocked dürfen nur Fragen über die angemeldete Person beantworten (sonst lässt sich ausspähen, wer mit wem befreundet ist)
create or replace function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select a = b or (
    (auth.uid() is null or auth.uid() in (a, b))
    and exists (
      select 1 from friendships
      where status = 'angenommen'
        and ((user_id = a and other_id = b) or (user_id = b and other_id = a))
    )
  );
$$;

create or replace function public.is_blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select (auth.uid() is null or auth.uid() in (a, b))
    and exists (select 1 from blocks where (user_id = a and blocked_id = b) or (user_id = b and blocked_id = a));
$$;

revoke execute on function public.are_friends(uuid, uuid), public.is_blocked(uuid, uuid) from public, anon;
grant execute on function public.are_friends(uuid, uuid), public.is_blocked(uuid, uuid) to authenticated;
