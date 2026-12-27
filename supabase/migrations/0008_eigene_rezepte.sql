-- Wochentopf: eigene Rezepte und Zutaten eines Haushalts
--
-- Sie liegen als Dokumente unter `rezepte/<id>` und `zutaten/<id>`, mit denselben Rechten wie Plan und Liste:
-- lesen und schreiben dürfen alle im Haushalt, sonst niemand. Ihre Kennungen beginnen mit `e-`, so können sie nie eine Zutat
-- oder ein Rezept der App überdecken. Den Inhalt prüft die App bei jedem Lesen (`eigenZutat`, `eigenRezept` in data.js).
begin;

create or replace function intern.pfad_ok(p text) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(p ~ '^(app/(settings|plan)|items/[A-Za-z0-9._-]{1,80}|plans/[A-Za-z0-9_-]{1,40}|(rezepte|zutaten)/e-[a-z0-9]{6,30})$', false)
$$;

create or replace function intern.groesse_ok(p_pfad text, p jsonb) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select p is null or pg_column_size(p) <= case when p_pfad like 'items/%' or p_pfad like 'zutaten/%' then 4096 else 32768 end
$$;

-- Unverändert bis auf die Höchstzahlen: 300 Rezepte und 500 Zutaten je Haushalt. Gelöschte (`weg`) zählen dabei nicht, zusammen mit ihnen sind es höchstens 3000.
create or replace function public.dokument_speichern(p_haushalt uuid, p_pfad text, p_inhalt jsonb, p_version integer default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.mitglied_pruefen(p_haushalt); v_neu jsonb := nullif(p_inhalt, 'null'::jsonb); v_art text; v_d public.dokumente; v_version int;
begin
  if not intern.pfad_ok(p_pfad) then raise exception 'pfad_ungueltig'; end if;
  if not intern.groesse_ok(p_pfad, v_neu) then raise exception 'zu_gross'; end if;
  if jsonb_typeof(v_neu) <> 'object' or v_neu is null and p_pfad like 'app/%' then raise exception 'inhalt_ungueltig'; end if;
  if not intern.form_ok(v_neu) then raise exception 'inhalt_ungueltig'; end if;
  if not intern.ohne_private_felder(v_neu) then raise exception 'private_felder'; end if;
  if p_pfad = 'app/plan' and p_version is null then raise exception 'version_fehlt'; end if;

  -- Ab hier ist der Haushalt gesperrt (mitglied_pruefen), es schreibt niemand sonst
  select * into v_d from public.dokumente where haushalt_id = p_haushalt and pfad = p_pfad;
  if not found and v_neu is null then return jsonb_build_object('status', 'gespeichert', 'version', 0); end if;
  if not found and coalesce(p_version, 0) <> 0 then return jsonb_build_object('status', 'konflikt', 'version', 0, 'inhalt', null); end if;

  if v_neu is not null and v_d.inhalt is null then
    -- Gezählt wird nur, was es noch gibt. Löschmarkierungen haben eine eigene Grenze, dort weichen die ältesten.
    -- Gefahrlos: verbundene Geräte kennen die Löschung schon, andere laden beim Verbinden ohnehin alles neu.
    v_art := split_part(p_pfad, '/', 1) || '/';
    if (select count(*) from public.dokumente where haushalt_id = p_haushalt and inhalt is not null and starts_with(pfad, v_art)
        and (v_art not in ('rezepte/', 'zutaten/') or inhalt -> 'weg' is distinct from 'true'::jsonb)) >= (case v_art when 'plans/' then 500 when 'rezepte/' then 300 when 'zutaten/' then 500 else 3000 end)
      or (select count(*) from public.dokumente where haushalt_id = p_haushalt and inhalt is not null and starts_with(pfad, v_art)) >= 3000
    then raise exception 'zu_viele_dokumente'; end if;
    delete from public.dokumente where haushalt_id = p_haushalt and inhalt is null and pfad <> p_pfad and (geaendert_am < now() - interval '30 days'
      or pfad in (select pfad from public.dokumente where haushalt_id = p_haushalt and inhalt is null order by geaendert_am desc, pfad offset 1000));
  end if;
  if v_d.pfad is null then
    insert into public.dokumente (haushalt_id, pfad, inhalt, geaendert_von) values (p_haushalt, p_pfad, v_neu, v_ich) returning version into v_version;
    return jsonb_build_object('status', 'gespeichert', 'version', v_version);
  end if;

  -- Wiederholung nach verlorener Antwort ist kein Konflikt
  if v_d.inhalt is not distinct from v_neu then return jsonb_build_object('status', 'gespeichert', 'version', v_d.version); end if;
  if p_version is not null and p_version <> v_d.version then
    return jsonb_build_object('status', 'konflikt', 'version', v_d.version, 'inhalt', v_d.inhalt);
  end if;
  update public.dokumente set inhalt = v_neu, version = version + 1, geaendert_von = v_ich, geaendert_am = now()
    where haushalt_id = p_haushalt and pfad = p_pfad returning version into v_version;
  return jsonb_build_object('status', 'gespeichert', 'version', v_version);
end $$;

commit;
