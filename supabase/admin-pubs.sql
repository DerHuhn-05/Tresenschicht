-- Admins bearbeiten und löschen Kneipen direkt in der App.
-- Einmal im SQL-Editor ausführen. Kann gefahrlos mehrfach ausgeführt werden.

create or replace function public.admin_update_pub(
  p_id uuid, p_name text, p_type text, p_address text, p_city text, p_opening_hours text, p_status text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Nur für die Prüfung freigeschaltete Konten.' using errcode = '42501'; end if;
  if length(trim(coalesce(p_name, ''))) = 0 then raise exception 'Der Name fehlt.'; end if;
  if p_type not in ('kneipe', 'bar', 'biergarten') then raise exception 'Unbekannte Art.'; end if;
  if p_status not in ('aktiv', 'geschlossen', 'zu_pruefen') then raise exception 'Unbekannter Status.'; end if;
  update pubs set
    name = left(trim(p_name), 80), type = p_type,
    address = left(trim(coalesce(p_address, '')), 160), city = left(trim(coalesce(p_city, '')), 80),
    opening_hours = nullif(left(trim(coalesce(p_opening_hours, '')), 120), ''),
    status = p_status, updated_at = now()
  where id = p_id;
  if not found then raise exception 'Diese Kneipe gibt es nicht mehr.'; end if;
end;
$$;

-- Löscht die Kneipe samt aller Check-ins und Vorschläge dazu (Fremdschlüssel mit on delete cascade)
create or replace function public.admin_delete_pub(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Nur für die Prüfung freigeschaltete Konten.' using errcode = '42501'; end if;
  delete from pubs where id = p_id;
  if not found then raise exception 'Diese Kneipe gibt es nicht mehr.'; end if;
end;
$$;

revoke all on function public.admin_update_pub(uuid, text, text, text, text, text, text) from public, anon;
revoke all on function public.admin_delete_pub(uuid) from public, anon;
grant execute on function public.admin_update_pub(uuid, text, text, text, text, text, text) to authenticated;
grant execute on function public.admin_delete_pub(uuid) to authenticated;
