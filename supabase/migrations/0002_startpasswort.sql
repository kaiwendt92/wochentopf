-- Neues Startpasswort für jemanden, der seins vergessen hat. Nur für den Betreiber im SQL Editor:
--   select intern.passwort_zuruecksetzen('name@example.org');
-- Gibt das Startpasswort einmal aus, meldet die Person überall ab und bittet sie danach um ein eigenes Passwort.
create function intern.passwort_zuruecksetzen(p_email text) returns text
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare v_id uuid; v_neu text := intern.neuer_code();
begin
  v_neu := substr(v_neu, 1, 4) || '-' || substr(v_neu, 5, 4) || '-' || substr(v_neu, 9, 4);
  update auth.users set encrypted_password = extensions.crypt(v_neu, extensions.gen_salt('bf', 10)),
    raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) - 'eigenes_passwort', updated_at = now()
    where lower(email) = lower(btrim(p_email)) returning id into strict v_id;
  delete from auth.sessions where user_id = v_id;
  return v_neu;
exception when no_data_found then raise exception 'Kein Konto mit dieser Adresse';
end $$;
revoke all on function intern.passwort_zuruecksetzen(text) from public, anon, authenticated;
