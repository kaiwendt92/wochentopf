-- Wochentopf: öffentliche Rezepte
--
-- Veröffentlicht wird eine Momentaufnahme aus dem Haushalt samt der eigenen Zutaten, die das Rezept braucht. Wer sie übernimmt,
-- bekommt eine unabhängige Kopie. Die Tabelle liegt in `intern`, gelesen und geschrieben wird nur über die Funktionen unten.
-- Kennungen von Personen gibt keine davon heraus. Mit dem Konto verschwinden auch die Veröffentlichungen einer Person.
begin;

create table intern.rezepte (
  id uuid primary key default gen_random_uuid(),
  von uuid not null references auth.users (id) on delete cascade,
  von_name text not null,
  quelle text not null,
  inhalt jsonb not null,
  erstellt_am timestamptz not null default now(),
  geaendert_am timestamptz not null default now(),
  -- Zeitpunkt, zu dem bestätigt wurde, dass der Text selbst verfasst ist
  bestaetigt_am timestamptz not null default now(),
  ausgeblendet_am timestamptz,
  unique (von, quelle)
);
create index on intern.rezepte (geaendert_am desc, id desc);
create index on intern.rezepte (quelle);
alter table intern.rezepte enable row level security;
-- Wer hier steht, darf nichts mehr veröffentlichen. Setzt und löst der Betreiber beim Ausblenden.
create table intern.rezeptsperren (user_id uuid primary key references auth.users (id) on delete cascade, am timestamptz not null default now());
alter table intern.rezeptsperren enable row level security;
revoke all on intern.rezepte, intern.rezeptsperren from public, anon, authenticated;

create function intern.rezept_ok(p jsonb) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p is null or jsonb_typeof(p) <> 'object' or pg_column_size(p) > 65536 then false
    when not intern.form_ok(p) or not intern.ohne_private_felder(p) then false
    when (select count(*) from jsonb_object_keys(p)) <> 2 or jsonb_typeof(p -> 'rezept') is distinct from 'object' or jsonb_typeof(p -> 'zutaten') is distinct from 'object' then false
    when (select count(*) from jsonb_object_keys(p -> 'zutaten')) > 40 or jsonb_typeof(p #> '{rezept,n}') is distinct from 'string' then false
    -- Dieselben Grenzen wie im Haushalt, sonst ließe es sich nicht übernehmen
    when pg_column_size(p -> 'rezept') > 32768 or exists (select 1 from jsonb_each(p -> 'zutaten') z where jsonb_typeof(z.value) <> 'object' or pg_column_size(z.value) > 4096) then false
    else char_length(btrim(p #>> '{rezept,n}')) between 1 and 80 and p #>> '{rezept,n}' !~ '[<>[:cntrl:]]' end
$$;

-- Dieselbe Quelle noch einmal ersetzt die eigene Veröffentlichung. Ausgeblendetes kommt so nicht zurück, auch nicht über andere im Haushalt.
create function public.rezept_veroeffentlichen(p_haushalt uuid, p_quelle text, p_inhalt jsonb, p_selbst_verfasst boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.mitglied_pruefen(p_haushalt); v_name text; v_r intern.rezepte;
begin
  if p_selbst_verfasst is not true then raise exception 'bestaetigung_fehlt'; end if;
  if p_quelle is null or p_quelle !~ '^e-[a-z0-9]{6,30}$' or not intern.rezept_ok(p_inhalt) then raise exception 'inhalt_ungueltig'; end if;
  perform pg_advisory_xact_lock(hashtextextended('wochentopf_rezepte' || v_ich::text, 0));
  if exists (select 1 from intern.rezeptsperren where user_id = v_ich) then raise exception 'rezepte_gesperrt'; end if;
  if exists (select 1 from intern.rezepte where quelle = p_quelle and ausgeblendet_am is not null) then raise exception 'rezept_ausgeblendet'; end if;
  select anzeigename into v_name from public.mitglieder where user_id = v_ich;
  select * into v_r from intern.rezepte where von = v_ich and quelle = p_quelle;
  if found then
    update intern.rezepte set inhalt = p_inhalt, von_name = v_name, geaendert_am = now(), bestaetigt_am = now() where id = v_r.id returning * into v_r;
  else
    if (select count(*) from intern.rezepte where von = v_ich) >= 100 then raise exception 'zu_viele_rezepte'; end if;
    insert into intern.rezepte (von, von_name, quelle, inhalt) values (v_ich, v_name, p_quelle, p_inhalt) returning * into v_r;
  end if;
  return jsonb_build_object('status', 'veroeffentlicht', 'id', v_r.id, 'geaendert_am', v_r.geaendert_am);
end $$;

-- Bei Ausgeblendetem bleibt nur eine leere Marke, sonst könnte es neu veröffentlicht werden
create function public.rezept_zurueckziehen(p_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet();
begin
  delete from intern.rezepte where id = p_id and von = v_ich and ausgeblendet_am is null;
  if not found then
    update intern.rezepte set inhalt = '{}', von_name = '' where id = p_id and von = v_ich and inhalt <> '{}';
    if not found then raise exception 'rezept_unbekannt'; end if;
  end if;
  return jsonb_build_object('status', 'zurueckgezogen');
end $$;

-- p_sperren: Die Person darf danach nichts mehr veröffentlichen. Einblenden hebt das wieder auf.
create function public.rezept_ausblenden(p_id uuid, p_aus boolean, p_sperren boolean default false) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet(); v_von uuid;
begin
  if not exists (select 1 from intern.betreiber where user_id = v_ich) then raise exception 'nur_betreiber'; end if;
  if p_aus is null then raise exception 'inhalt_ungueltig'; end if;
  update intern.rezepte set ausgeblendet_am = case when p_aus then coalesce(ausgeblendet_am, now()) end where id = p_id and inhalt <> '{}' returning von into v_von;
  if not found then raise exception 'rezept_unbekannt'; end if;
  if not p_aus then delete from intern.rezeptsperren where user_id = v_von;
  elsif p_sperren then insert into intern.rezeptsperren (user_id) values (v_von) on conflict do nothing; end if;
  return jsonb_build_object('status', case when p_aus then 'ausgeblendet' else 'sichtbar' end);
end $$;

-- p_art: 'alle' (sichtbare), 'mein' (eigene), 'aus' (ausgeblendete, nur Betreiber). 20 je Abruf.
-- Weiter geht es ab dem letzten Eintrag (p_vor, p_vor_id), so verschiebt Neues die Seiten nicht.
create function public.rezepte_stoebern(p_suche text default '', p_art text default 'alle', p_vor timestamptz default null, p_vor_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet(); v_betreiber boolean := exists (select 1 from intern.betreiber where user_id = v_ich); v_suche text := lower(left(btrim(coalesce(p_suche, '')), 60)); v_l jsonb;
begin
  if p_art is null or p_art not in ('alle', 'mein', 'aus') or (p_vor is null) <> (p_vor_id is null) then raise exception 'inhalt_ungueltig'; end if;
  if p_art = 'aus' and not v_betreiber then raise exception 'nur_betreiber'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'von', r.von_name, 'inhalt', r.inhalt, 'geaendert_am', r.geaendert_am, 'mein', r.von = v_ich, 'aus', r.ausgeblendet_am is not null)
      || case when r.von = v_ich then jsonb_build_object('erstellt_am', r.erstellt_am, 'bestaetigt_am', r.bestaetigt_am) else '{}' end order by r.geaendert_am desc, r.id desc), '[]') into v_l
  from (select * from intern.rezepte where case p_art when 'mein' then von = v_ich when 'aus' then ausgeblendet_am is not null else ausgeblendet_am is null end
      and inhalt <> '{}' and (p_vor is null or (geaendert_am, id) < (p_vor, p_vor_id)) and (v_suche = '' or strpos(lower(inhalt #>> '{rezept,n}'), v_suche) > 0)
    order by geaendert_am desc, id desc limit 21) r;
  return jsonb_build_object('rezepte', v_l - 20, 'mehr', jsonb_array_length(v_l) > 20, 'betreiber', v_betreiber);
end $$;

-- Vor dem Übernehmen: der aktuelle Stand, sofern man ihn noch sehen darf
create function public.rezept_holen(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet(); v jsonb;
begin
  select inhalt into v from intern.rezepte where id = p_id and inhalt <> '{}'
    and (ausgeblendet_am is null or von = v_ich or exists (select 1 from intern.betreiber where user_id = v_ich));
  if v is null then raise exception 'rezept_unbekannt'; end if;
  return v;
end $$;

-- Stand des eigenen Rezepts. andere: Anzeigename, wenn es schon jemand aus demselben Haushalt veröffentlicht hat. id ist null, wenn es nicht öffentlich ist
create function public.rezept_stand(p_quelle text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet();
begin
  return coalesce((select jsonb_build_object('id', id, 'geaendert_am', geaendert_am, 'aus', ausgeblendet_am is not null) from intern.rezepte where von = v_ich and quelle = p_quelle and inhalt <> '{}'), '{"id": null}')
    || jsonb_build_object('andere', (select m.anzeigename from intern.rezepte r join public.mitglieder m on m.user_id = r.von
      where r.quelle = p_quelle and r.von <> v_ich and r.inhalt <> '{}' and m.haushalt_id = (select haushalt_id from public.mitglieder where user_id = v_ich) limit 1));
end $$;

revoke all on function intern.rezept_ok(jsonb), public.rezept_veroeffentlichen(uuid, text, jsonb, boolean), public.rezept_zurueckziehen(uuid), public.rezept_ausblenden(uuid, boolean, boolean), public.rezepte_stoebern(text, text, timestamptz, uuid), public.rezept_holen(uuid), public.rezept_stand(text)
from public, anon, authenticated;
grant execute on function public.rezept_veroeffentlichen(uuid, text, jsonb, boolean), public.rezept_zurueckziehen(uuid), public.rezept_ausblenden(uuid, boolean, boolean), public.rezepte_stoebern(text, text, timestamptz, uuid), public.rezept_holen(uuid), public.rezept_stand(text) to authenticated;

commit;
