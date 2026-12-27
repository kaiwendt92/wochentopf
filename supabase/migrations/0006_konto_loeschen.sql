-- Konto selbst löschen. Räumt alles auf, was an der Person hängt: Profil, Mitgliedschaft, Anmeldung und Sitzungen.
-- Ist sie allein im Haushalt, wird er mit allen Daten gelöscht. Das muss ausdrücklich bestätigt sein.
begin;

-- Wer nur ein entsperrtes Gerät in der Hand hat, soll kein Konto löschen können. Die Datenbank verlangt deshalb eine
-- Anmeldung mit Passwort in den letzten 5 Minuten. Der Zeitpunkt steht signiert im Zugriffstoken (amr).
create function intern.frisch_angemeldet() returns boolean
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce((select max(case when jsonb_typeof(x -> 'timestamp') = 'number' then (x ->> 'timestamp')::numeric end)
    from jsonb_array_elements(case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) x
    where x ->> 'method' = 'password') > extract(epoch from now()) - 300, false)
$$;

-- p_ich: Kennung, für die die App die Löschung zeigt. Meldet sich in einem anderen Fenster gerade jemand anderes an,
-- trifft es so nie das falsche Konto.
create function public.konto_loeschen(p_ich uuid, p_haushalt_loeschen boolean default false) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet(); v_haushalt uuid; v_letztes boolean := false;
begin
  if p_ich is distinct from v_ich then raise exception 'nicht_angemeldet'; end if;
  if not intern.frisch_angemeldet() then raise exception 'neu_anmelden'; end if;
  -- Reihenfolge wie überall: profile, haushalte, mitglieder
  perform 1 from public.profile where user_id = v_ich for update;
  select haushalt_id into v_haushalt from public.mitglieder where user_id = v_ich;
  if v_haushalt is not null then
    perform 1 from public.haushalte where id = v_haushalt for no key update;
    v_letztes := not exists (select 1 from public.mitglieder where haushalt_id = v_haushalt and user_id <> v_ich);
    if v_letztes and p_haushalt_loeschen is not true then raise exception 'letztes_mitglied'; end if;
    -- Der Trigger nach_austritt gibt die Verwaltung weiter, widerruft Einladungen und löscht einen leeren Haushalt
    delete from public.mitglieder where user_id = v_ich;
  end if;
  delete from auth.users where id = v_ich;
  return jsonb_build_object('status', 'geloescht', 'haushalt_geloescht', v_letztes);
end $$;

revoke all on function intern.frisch_angemeldet() from public, anon, authenticated;
revoke all on function public.konto_loeschen(uuid, boolean) from public, anon, authenticated;
grant execute on function public.konto_loeschen(uuid, boolean) to authenticated;

commit;
