-- Profilbild speichern, Admin-Status absichern, Admin-Bereich.
-- Einmal im SQL-Editor ausführen. Kann gefahrlos mehrfach ausgeführt werden.

-- 1. Profilbild: Supabase Storage braucht zum Hochladen auch eine Lese-Erlaubnis im Ordner „avatars“
--    (fehlte bisher, deshalb schlug das Speichern mit einer Sicherheitsmeldung fehl).
drop policy if exists avatars_read on storage.objects;
create policy avatars_read on storage.objects for select to authenticated using (bucket_id = 'avatars');

-- 2. Admin-Status: nur in Supabase änderbar (SQL-Editor, Table Editor, Service-Schlüssel), nie aus der App.
--    a) Spalten-Rechte: angemeldete Nutzer dürfen nur diese Spalten ihres Profils ändern, nie is_admin
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (username, first_name, last_name, city, avatar_path, notify) on public.profiles to authenticated;

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

--    b) zweite Sicherung: Trigger lehnt jede Änderung von is_admin ab, die nicht aus Supabase selbst kommt
create or replace function public.trg_protect_admin() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.is_admin is distinct from (case when tg_op = 'INSERT' then false else old.is_admin end)
     and current_user not in ('postgres', 'supabase_admin', 'service_role')
     and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Der Admin-Status lässt sich nur in Supabase ändern.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists protect_admin on public.profiles;
create trigger protect_admin before insert or update of is_admin on public.profiles
  for each row execute function public.trg_protect_admin();

-- 3. Admin-Bereich: Admins sehen alle Profile (Name des Absenders in der Prüfliste); Vorschläge sehen sie schon
drop policy if exists profiles_admin_read on public.profiles;
create policy profiles_admin_read on public.profiles for select to authenticated using (is_admin());
