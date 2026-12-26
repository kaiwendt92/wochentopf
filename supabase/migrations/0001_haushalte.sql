-- Wochentopf: Konten und Haushalte
--
-- Grundsätze
-- * Die Tabellen sind für die App nur lesbar. Geschrieben wird ausschließlich über Funktionen in `public`.
-- * `anon` darf nichts. `authenticated` darf nur, was unten einzeln erlaubt ist.
-- * Hilfsfunktionen liegen in `intern`. Dieses Schema gehört nicht in die Data API.
-- * Funktionen immer mit festem search_path und vollen Namen. pg_temp steht ausdrücklich am Ende,
--   sonst durchsucht Postgres es zuerst und eigene temporäre Typen könnten eingebaute verdecken.
-- * Sperrreihenfolge gegen Deadlocks: profile, haushalte, mitglieder/einladungen, dokumente.
begin;

create schema intern;
revoke all on schema intern from public;

-- ---------------------------------------------------------------- Prüfungen

-- Liste kurzer Kennungen aus data.js (Allergien, Zutaten)
create function intern.kennungen_ok(p text[], p_max int) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p is null or cardinality(p) > p_max or array_ndims(p) > 1 then false
    else not exists (select 1 from unnest(p) x where x is null or x !~ '^[a-z0-9_-]{1,40}$') end
$$;

create function intern.pfad_ok(p text) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(p ~ '^(app/(settings|plan)|items/[A-Za-z0-9._-]{1,80}|plans/[A-Za-z0-9_-]{1,40})$', false)
$$;

-- Gemessen wird die Größe in der Datenbank. Nie über ::text: 1e131071 belegt als Zahl wenige Bytes, als Text 131 KB.
create function intern.groesse_ok(p_pfad text, p jsonb) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select p is null or pg_column_size(p) <= case when p_pfad like 'items/%' then 4096 else 32768 end
$$;

-- Erst nach der Größe aufrufen. Höchstens 10 Ebenen (`**{11}` steigt nicht tiefer ab, ist also auch bei Unfug billig),
-- dann keine Zahlen, die ausgeschrieben riesig werden. Date.now() und Rundungsreste wie 5.5e-17 bleiben erlaubt.
create function intern.form_ok(p jsonb) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p is null then true when jsonb_path_exists(p, 'strict $.**{11}') then false
    else not exists (select 1 from jsonb_path_query(p, 'strict $.** ? (@.type() == "number")') z
      where abs(z::numeric) > 1e15 or scale(z::numeric) > 40) end
$$;

create function intern.ziele_ok(p jsonb) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p is null then true when jsonb_typeof(p) <> 'object' or pg_column_size(p) > 1024 then false else intern.form_ok(p) end
$$;

-- Private Angaben haben in gemeinsamen Dokumenten nichts verloren, egal wie tief sie stecken.
-- Neben den Feldnamen der App sind auch die Spaltennamen aus `profile` gesperrt.
create function intern.ohne_private_felder(p jsonb) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select p is null or not jsonb_path_exists(p, 'strict $.** ? (@.type() == "object").keyvalue().key ? (@ like_regex "^(allergies|dislikes|diet|no_?pork|prof|allergien|abneigungen|ernaehrungsform|kein_?schwein|ziele|kcal)$" flag "i")')
$$;

create function intern.name_pruefen(p text, p_max int) returns text
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare v text := btrim(p);
begin
  if v is null or v = '' or char_length(v) > p_max or v ~ '[[:cntrl:]]' then raise exception 'name_ungueltig'; end if;
  return v;
end $$;

-- ---------------------------------------------------------------- Tabellen

-- Privat je Person. Ohne diese Angaben gibt es keine Mitgliedschaft (Fremdschlüssel in mitglieder).
create table public.profile (
  user_id uuid primary key references auth.users (id) on delete cascade,
  allergien text[] not null check (intern.kennungen_ok(allergien, 50)),
  abneigungen text[] not null check (intern.kennungen_ok(abneigungen, 300)),
  ernaehrungsform text not null check (ernaehrungsform in ('alles', 'fisch', 'veggie', 'vegan')),
  kein_schwein boolean not null,
  ziele jsonb check (intern.ziele_ok(ziele)),
  einwilligung_am timestamptz not null,
  -- Beginnt mit der Uhrzeit statt mit 1: nach Löschen und Neuanlegen darf kein alter Stand zufällig passen
  version bigint not null default extract(epoch from clock_timestamp())::bigint,
  geaendert_am timestamptz not null default now()
);

create table public.haushalte (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  -- Steigt, wenn sich Regeln oder Mitglieder ändern. Sagt absichtlich nicht, bei wem und was.
  regeln_version bigint not null default 1,
  erstellt_am timestamptz not null default now()
);

create table public.mitglieder (
  -- Primärschlüssel nur auf der Person: ein Haushalt je Person
  user_id uuid primary key references public.profile (user_id) on delete cascade,
  haushalt_id uuid not null references public.haushalte (id) on delete cascade,
  anzeigename text not null check (char_length(anzeigename) between 1 and 40),
  rolle text not null default 'mitglied' check (rolle in ('verwaltung', 'mitglied')),
  beigetreten_am timestamptz not null default clock_timestamp()
);
create index on public.mitglieder (haushalt_id);
create unique index eine_verwaltung on public.mitglieder (haushalt_id) where rolle = 'verwaltung';

create table public.einladungen (
  id uuid primary key default gen_random_uuid(),
  haushalt_id uuid not null references public.haushalte (id) on delete cascade,
  code_hash bytea not null unique,
  erstellt_am timestamptz not null default now(),
  gueltig_bis timestamptz not null default now() + interval '7 days',
  eingeloest_am timestamptz,
  widerrufen_am timestamptz
);
create index on public.einladungen (haushalt_id);

-- Entspricht den Pfaden, unter denen app.js speichert. inhalt = null heißt gelöscht:
-- Realtime prüft bei DELETE keine Zeilenrechte, deshalb wird nur markiert.
create table public.dokumente (
  haushalt_id uuid not null references public.haushalte (id) on delete cascade,
  pfad text not null check (intern.pfad_ok(pfad)),
  inhalt jsonb check (jsonb_typeof(inhalt) = 'object'),
  version integer not null default 1,
  geaendert_von uuid references auth.users (id) on delete set null,
  geaendert_am timestamptz not null default now(),
  primary key (haushalt_id, pfad),
  constraint keine_privaten_felder check (intern.ohne_private_felder(inhalt)),
  constraint groesse check (case when intern.groesse_ok(pfad, inhalt) then intern.form_ok(inhalt) else false end)
);
create index on public.dokumente (geaendert_von);

create table intern.beitrittsversuche (
  user_id uuid primary key references auth.users (id) on delete cascade,
  beginn timestamptz not null,
  anzahl integer not null
);

-- ---------------------------------------------------------------- Leserechte

-- SECURITY DEFINER, damit die Regel auf `mitglieder` sich nicht selbst aufruft
create function intern.mein_haushalt() returns uuid
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select haushalt_id from public.mitglieder where user_id = (select auth.uid())
$$;
create function intern.mein_verwalteter_haushalt() returns uuid
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select haushalt_id from public.mitglieder where user_id = (select auth.uid()) and rolle = 'verwaltung'
$$;

alter table public.profile enable row level security;
alter table public.haushalte enable row level security;
alter table public.mitglieder enable row level security;
alter table public.einladungen enable row level security;
alter table public.dokumente enable row level security;
alter table intern.beitrittsversuche enable row level security;

create policy eigenes_profil on public.profile for select to authenticated using (user_id = (select auth.uid()));
create policy eigener_haushalt on public.haushalte for select to authenticated using (id = (select intern.mein_haushalt()));
create policy im_eigenen_haushalt on public.mitglieder for select to authenticated using (haushalt_id = (select intern.mein_haushalt()));
create policy nur_verwaltung on public.einladungen for select to authenticated using (haushalt_id = (select intern.mein_verwalteter_haushalt()));
create policy im_eigenen_haushalt on public.dokumente for select to authenticated using (haushalt_id = (select intern.mein_haushalt()));

-- ---------------------------------------------------------------- Interne Abläufe

create function intern.angemeldet() returns uuid
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'nicht_angemeldet'; end if;
  return auth.uid();
end $$;

-- Sperrt den Haushalt bis zum Ende der Transaktion: Schreiben und Entfernen überholen sich nicht, und die
-- Mengengrenzen stimmen auch bei gleichzeitigen Schreibern. Das dauert je Aufruf nur Millisekunden.
-- Bewusst in Kauf genommen: Wird im selben Augenblick das Konto im Dashboard gelöscht, kann Postgres einen
-- Deadlock melden und eine der beiden Seiten abbrechen. Die Daten bleiben stimmig, Wiederholen genügt.
create function intern.mitglied_pruefen(p_haushalt uuid) returns uuid
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet();
begin
  perform 1 from public.haushalte where id = p_haushalt for no key update;
  if not exists (select 1 from public.mitglieder where user_id = v_ich and haushalt_id = p_haushalt) then raise exception 'nicht_mitglied'; end if;
  return v_ich;
end $$;

create function intern.verwaltung_pruefen(p_haushalt uuid) returns uuid
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet(); v_rolle text;
begin
  perform 1 from public.haushalte where id = p_haushalt for no key update;
  select rolle into v_rolle from public.mitglieder where user_id = v_ich and haushalt_id = p_haushalt;
  if v_rolle is null then raise exception 'nicht_mitglied'; end if;
  if v_rolle <> 'verwaltung' then raise exception 'nur_verwaltung'; end if;
  return v_ich;
end $$;

-- Als Trigger, damit auch das Löschen eines Kontos im Dashboard richtig aufräumt
create function intern.nach_austritt() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform 1 from public.haushalte where id = old.haushalt_id for no key update;
  if not found then return null; end if;
  if not exists (select 1 from public.mitglieder where haushalt_id = old.haushalt_id) then
    -- Niemand käme mehr an die Daten heran, also bleibt auch nichts liegen
    delete from public.haushalte where id = old.haushalt_id;
    return null;
  end if;
  if not exists (select 1 from public.mitglieder where haushalt_id = old.haushalt_id and rolle = 'verwaltung') then
    update public.mitglieder set rolle = 'verwaltung' where user_id =
      (select user_id from public.mitglieder where haushalt_id = old.haushalt_id order by beigetreten_am, user_id limit 1);
  end if;
  -- Wer geht, könnte einen offenen Code kennen
  update public.einladungen set widerrufen_am = now()
    where haushalt_id = old.haushalt_id and eingeloest_am is null and widerrufen_am is null;
  update public.haushalte set regeln_version = regeln_version + 1 where id = old.haushalt_id;
  return null;
end $$;
create trigger nach_austritt after delete on public.mitglieder for each row execute function intern.nach_austritt();

create function intern.nach_beitritt() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  update public.haushalte set regeln_version = regeln_version + 1 where id = new.haushalt_id;
  return null;
end $$;
create trigger nach_beitritt after insert on public.mitglieder for each row execute function intern.nach_beitritt();

-- Ziele fehlen hier bewusst: sie gehen den Haushalt nichts an
create function intern.nach_profilaenderung() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  update public.haushalte set regeln_version = regeln_version + 1
    where id = (select haushalt_id from public.mitglieder where user_id = new.user_id);
  return null;
end $$;
create trigger nach_profilaenderung after update on public.profile for each row
  when ((old.allergien, old.abneigungen, old.ernaehrungsform, old.kein_schwein)
    is distinct from (new.allergien, new.abneigungen, new.ernaehrungsform, new.kein_schwein))
  execute function intern.nach_profilaenderung();

-- 12 Zeichen aus 32 = 60 Bit Zufall. Bytes 6 bis 8 einer UUID enthalten feste Bits und bleiben außen vor.
create function intern.neuer_code() returns text
language sql volatile set search_path = pg_catalog, pg_temp as $$
  select string_agg(substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', (get_byte(b.b, i) & 31) + 1, 1), '' order by i)
  from (select uuid_send(gen_random_uuid()) as b) b, unnest(array[0,1,2,3,4,5,9,10,11,12,13,14]) i
$$;

-- Verzeiht Kleinschreibung, Striche, Leerzeichen und die Verwechslung O/0, I/L/1
create function intern.code_hash(p text) returns bytea
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select sha256(convert_to(translate(regexp_replace(upper(coalesce(left(p, 100), '')), '[^0-9A-Z]', '', 'g'), 'OIL', '011'), 'UTF8'))
$$;

-- ---------------------------------------------------------------- Funktionen für die App

-- p_version: Stand, auf dem die Änderung beruht (0 = noch kein Profil). Ein Gerät mit altem Stand könnte sonst
-- unbemerkt eine Allergie löschen.
create function public.profil_speichern(p_allergien text[], p_abneigungen text[], p_ernaehrungsform text, p_kein_schwein boolean, p_ziele jsonb, p_einwilligung boolean, p_version bigint) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet(); v_ziele jsonb := nullif(p_ziele, 'null'::jsonb); v_allergien text[]; v_abneigungen text[]; v_p public.profile; v_version bigint;
begin
  if p_einwilligung is not true then raise exception 'einwilligung_fehlt'; end if;
  -- „Keine Allergien“ ist eine leere Liste. null heißt: nicht beantwortet.
  if p_allergien is null or p_abneigungen is null or p_ernaehrungsform is null or p_kein_schwein is null then raise exception 'angaben_fehlen'; end if;
  if p_version is null then raise exception 'version_fehlt'; end if;
  if not intern.kennungen_ok(p_allergien, 50) or not intern.kennungen_ok(p_abneigungen, 300)
     or p_ernaehrungsform not in ('alles', 'fisch', 'veggie', 'vegan') or not intern.ziele_ok(v_ziele)
  then raise exception 'angaben_ungueltig'; end if;
  v_allergien := array(select distinct x from unnest(p_allergien) x order by x);
  v_abneigungen := array(select distinct x from unnest(p_abneigungen) x order by x);

  if p_version = 0 then
    insert into public.profile (user_id, allergien, abneigungen, ernaehrungsform, kein_schwein, ziele, einwilligung_am)
    values (v_ich, v_allergien, v_abneigungen, p_ernaehrungsform, p_kein_schwein, v_ziele, now())
    on conflict do nothing returning version into v_version;
    if found then return jsonb_build_object('status', 'gespeichert', 'version', v_version); end if;
  end if;
  select * into v_p from public.profile where user_id = v_ich for no key update;
  if not found then return jsonb_build_object('status', 'konflikt', 'version', 0, 'profil', null); end if;
  -- Wiederholung nach verlorener Antwort ist kein Konflikt
  if (v_p.allergien, v_p.abneigungen, v_p.ernaehrungsform, v_p.kein_schwein, v_p.ziele)
     is not distinct from (v_allergien, v_abneigungen, p_ernaehrungsform, p_kein_schwein, v_ziele)
  then return jsonb_build_object('status', 'gespeichert', 'version', v_p.version); end if;
  if v_p.version <> p_version then
    return jsonb_build_object('status', 'konflikt', 'version', v_p.version, 'profil', jsonb_build_object('allergien', v_p.allergien,
      'abneigungen', v_p.abneigungen, 'ernaehrungsform', v_p.ernaehrungsform, 'kein_schwein', v_p.kein_schwein, 'ziele', v_p.ziele));
  end if;
  update public.profile set allergien = v_allergien, abneigungen = v_abneigungen, ernaehrungsform = p_ernaehrungsform,
    kein_schwein = p_kein_schwein, ziele = v_ziele, version = version + 1, geaendert_am = now()
    where user_id = v_ich returning version into v_version;
  return jsonb_build_object('status', 'gespeichert', 'version', v_version);
end $$;

-- Widerruf der Einwilligung. Erst austreten, sonst fehlten dem Haushalt unbemerkt Regeln.
create function public.profil_loeschen() returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet();
begin
  perform 1 from public.profile where user_id = v_ich for update;
  if exists (select 1 from public.mitglieder where user_id = v_ich) then raise exception 'bereits_im_haushalt'; end if;
  delete from public.profile where user_id = v_ich;
  return jsonb_build_object('status', 'geloescht');
end $$;

create function public.haushalt_anlegen(p_name text, p_anzeigename text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet(); v_id uuid; v_name text := intern.name_pruefen(p_name, 60); v_anzeige text := intern.name_pruefen(p_anzeigename, 40);
begin
  perform 1 from public.profile where user_id = v_ich for no key update;
  if not found then raise exception 'profil_fehlt'; end if;
  if exists (select 1 from public.mitglieder where user_id = v_ich) then raise exception 'bereits_im_haushalt'; end if;
  insert into public.haushalte (name) values (v_name) returning id into v_id;
  insert into public.mitglieder (user_id, haushalt_id, anzeigename, rolle) values (v_ich, v_id, v_anzeige, 'verwaltung');
  return jsonb_build_object('status', 'angelegt', 'haushalt_id', v_id);
end $$;

-- Der Code verlässt die Datenbank genau einmal, gespeichert ist nur der Hash
create function public.einladung_erstellen(p_haushalt uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_code text := intern.neuer_code(); v_e public.einladungen;
begin
  perform intern.verwaltung_pruefen(p_haushalt);
  delete from public.einladungen where haushalt_id = p_haushalt and gueltig_bis < now() - interval '30 days';
  if (select count(*) from public.einladungen where haushalt_id = p_haushalt and eingeloest_am is null and widerrufen_am is null and gueltig_bis > now()) >= 5
     -- Auch widerrufene zählen, sonst ließe sich die Grenze durch Anlegen und Widerrufen umgehen
     or (select count(*) from public.einladungen where haushalt_id = p_haushalt and erstellt_am > now() - interval '1 hour') >= 20
  then raise exception 'zu_viele_einladungen'; end if;
  insert into public.einladungen (haushalt_id, code_hash) values (p_haushalt, intern.code_hash(v_code)) returning * into v_e;
  return jsonb_build_object('status', 'erstellt', 'id', v_e.id, 'gueltig_bis', v_e.gueltig_bis,
    'code', substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4) || '-' || substr(v_code, 9, 4));
end $$;

create function public.einladung_widerrufen(p_haushalt uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform intern.verwaltung_pruefen(p_haushalt);
  update public.einladungen set widerrufen_am = now()
    where id = p_id and haushalt_id = p_haushalt and eingeloest_am is null and widerrufen_am is null;
  if not found then raise exception 'einladung_unbekannt'; end if;
  return jsonb_build_object('status', 'widerrufen');
end $$;

-- Die Versuchsgrenze gilt je Konto. Ein Zweitkonto hat eigene Versuche, aber Konten legt nur der Betreiber an,
-- und gegen 60 Bit Zufall helfen auch viele Versuche nicht.
-- Falsche Codes kommen als Rückgabe, nicht als Fehler: ein Fehler würde den gezählten Versuch zurückrollen.
create function public.haushalt_beitreten(p_code text, p_anzeigename text, p_einwilligung boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet(); v_anzeige text := intern.name_pruefen(p_anzeigename, 40);
  v_hash bytea := intern.code_hash(p_code); v_anzahl int; v_haushalt uuid; v_einladung uuid;
begin
  if p_einwilligung is not true then raise exception 'einwilligung_fehlt'; end if;
  perform 1 from public.profile where user_id = v_ich for no key update;
  if not found then raise exception 'profil_fehlt'; end if;
  if exists (select 1 from public.mitglieder where user_id = v_ich) then raise exception 'bereits_im_haushalt'; end if;

  insert into intern.beitrittsversuche as v (user_id, beginn, anzahl) values (v_ich, now(), 1)
  on conflict (user_id) do update set
    beginn = case when v.beginn < now() - interval '1 hour' then now() else v.beginn end,
    anzahl = case when v.beginn < now() - interval '1 hour' then 1 else least(v.anzahl + 1, 1000) end
  returning anzahl into v_anzahl;
  if v_anzahl > 5 then return jsonb_build_object('status', 'zu_viele_versuche'); end if;

  select haushalt_id into v_haushalt from public.einladungen where code_hash = v_hash;
  perform 1 from public.haushalte where id = v_haushalt for no key update;
  update public.einladungen set eingeloest_am = now()
    where code_hash = v_hash and eingeloest_am is null and widerrufen_am is null and gueltig_bis > clock_timestamp()
    returning id into v_einladung;
  if v_einladung is null then return jsonb_build_object('status', 'code_ungueltig'); end if;
  if (select count(*) from public.mitglieder where haushalt_id = v_haushalt) >= 10 then raise exception 'haushalt_voll'; end if;

  insert into public.mitglieder (user_id, haushalt_id, anzeigename) values (v_ich, v_haushalt, v_anzeige);
  update public.profile set einwilligung_am = now() where user_id = v_ich;
  delete from intern.beitrittsversuche where user_id = v_ich;
  return jsonb_build_object('status', 'beigetreten', 'haushalt_id', v_haushalt);
end $$;

-- Geht das letzte Mitglied, werden alle Daten des Haushalts gelöscht. Das muss ausdrücklich bestätigt sein.
create function public.haushalt_verlassen(p_haushalt uuid, p_loeschen_bestaetigt boolean default false) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet(); v_letztes boolean;
begin
  perform 1 from public.haushalte where id = p_haushalt for no key update;
  if not exists (select 1 from public.mitglieder where user_id = v_ich and haushalt_id = p_haushalt) then raise exception 'nicht_mitglied'; end if;
  v_letztes := not exists (select 1 from public.mitglieder where haushalt_id = p_haushalt and user_id <> v_ich);
  if v_letztes and p_loeschen_bestaetigt is not true then raise exception 'letztes_mitglied'; end if;
  delete from public.mitglieder where user_id = v_ich;
  return jsonb_build_object('status', 'verlassen', 'haushalt_geloescht', v_letztes);
end $$;

-- Nur die Verwaltung: sonst könnte, wer über einen verirrten Code hereinkam, alle anderen hinauswerfen
create function public.mitglied_entfernen(p_haushalt uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if p_user = intern.verwaltung_pruefen(p_haushalt) then raise exception 'eigene_mitgliedschaft'; end if;
  delete from public.mitglieder where user_id = p_user and haushalt_id = p_haushalt;
  if not found then raise exception 'mitglied_unbekannt'; end if;
  return jsonb_build_object('status', 'entfernt');
end $$;

-- Vereinigung aller Profile, ohne Namen, Kennungen und Ziele. Feldnamen wie in app.js.
create function public.haushalt_regeln(p_haushalt uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare v jsonb;
begin
  if not exists (select 1 from public.mitglieder where user_id = intern.angemeldet() and haushalt_id = p_haushalt) then raise exception 'nicht_mitglied'; end if;
  with p as (select x.* from public.profile x join public.mitglieder m using (user_id) where m.haushalt_id = p_haushalt)
  select jsonb_build_object(
    'version', (select regeln_version from public.haushalte where id = p_haushalt),
    'allergies', to_jsonb(array(select distinct a from p, unnest(p.allergien) a order by a)),
    'dislikes', to_jsonb(array(select distinct a from p, unnest(p.abneigungen) a order by a)),
    -- jede Stufe ist in der vorigen enthalten, die strengste erfüllt alle
    'diet', (array['alles', 'fisch', 'veggie', 'vegan'])[(select max(array_position(array['alles', 'fisch', 'veggie', 'vegan'], p.ernaehrungsform)) from p)],
    'noPork', (select bool_or(p.kein_schwein) from p)) into v;
  return v;
end $$;

-- Einziger Schreibweg für Dokumente. p_inhalt null löscht (Markierung).
-- app/plan nur mit der Version, auf der die Änderung beruht (0 = es gab noch keinen Plan).
-- Bei anderen Pfaden gilt ohne p_version die letzte Änderung.
create function public.dokument_speichern(p_haushalt uuid, p_pfad text, p_inhalt jsonb, p_version integer default null) returns jsonb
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
    if (select count(*) from public.dokumente where haushalt_id = p_haushalt and inhalt is not null and starts_with(pfad, v_art)) >= (case v_art when 'plans/' then 500 else 3000 end)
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

-- ---------------------------------------------------------------- Rechte

-- Supabase vergibt für neue Objekte in public teils Vorgaberechte, deshalb erst alles entziehen
revoke all on public.profile, public.haushalte, public.mitglieder, public.einladungen, public.dokumente from public, anon, authenticated;
revoke all on all tables in schema intern from public, anon, authenticated;
revoke all on all functions in schema intern from public, anon, authenticated;
revoke all on function
  public.profil_speichern(text[], text[], text, boolean, jsonb, boolean, bigint), public.profil_loeschen(),
  public.haushalt_anlegen(text, text), public.einladung_erstellen(uuid), public.einladung_widerrufen(uuid, uuid),
  public.haushalt_beitreten(text, text, boolean), public.haushalt_verlassen(uuid, boolean), public.mitglied_entfernen(uuid, uuid),
  public.haushalt_regeln(uuid), public.dokument_speichern(uuid, text, jsonb, integer)
from public, anon, authenticated;

grant usage on schema public to authenticated;
grant select on public.profile, public.haushalte, public.mitglieder, public.dokumente to authenticated;
grant select (id, haushalt_id, erstellt_am, gueltig_bis, eingeloest_am, widerrufen_am) on public.einladungen to authenticated;
-- Werden von den Leseregeln aufgerufen, geben nur den eigenen Haushalt preis
grant execute on function intern.mein_haushalt(), intern.mein_verwalteter_haushalt() to authenticated;
grant execute on function
  public.profil_speichern(text[], text[], text, boolean, jsonb, boolean, bigint), public.profil_loeschen(),
  public.haushalt_anlegen(text, text), public.einladung_erstellen(uuid), public.einladung_widerrufen(uuid, uuid),
  public.haushalt_beitreten(text, text, boolean), public.haushalt_verlassen(uuid, boolean), public.mitglied_entfernen(uuid, uuid),
  public.haushalt_regeln(uuid), public.dokument_speichern(uuid, text, jsonb, integer)
to authenticated;

-- ---------------------------------------------------------------- Realtime

-- Nur diese beiden Tabellen. DELETE wird gar nicht erst gesendet, weil Zeilenrechte dort nicht greifen
-- (betrifft Aufräumen alter Markierungen und das Löschen eines Haushalts).
do $$ begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then create publication supabase_realtime; end if;
end $$;
alter publication supabase_realtime set (publish = 'insert, update');
alter publication supabase_realtime add table public.haushalte, public.dokumente;

commit;
