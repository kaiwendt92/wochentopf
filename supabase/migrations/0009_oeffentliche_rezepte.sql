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
create index on intern.rezepte (geaendert_am desc, id);
alter table intern.rezepte enable row level security;
revoke all on intern.rezepte from public, anon, authenticated;

create function intern.rezept_ok(p jsonb) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p is null or jsonb_typeof(p) <> 'object' or pg_column_size(p) > 65536 then false
    when not intern.form_ok(p) or not intern.ohne_private_felder(p) then false
    when (select count(*) from jsonb_object_keys(p)) <> 2 or jsonb_typeof(p -> 'rezept') is distinct from 'object' or jsonb_typeof(p -> 'zutaten') is distinct from 'object' then false
    when (select count(*) from jsonb_object_keys(p -> 'zutaten')) > 40 or jsonb_typeof(p #> '{rezept,n}') is distinct from 'string' then false
    else char_length(btrim(p #>> '{rezept,n}')) between 1 and 80 and p #>> '{rezept,n}' !~ '[<>[:cntrl:]]' end
$$;

-- Dieselbe Quelle noch einmal ersetzt die eigene Veröffentlichung. Ausgeblendetes kommt so nicht zurück.
create function public.rezept_veroeffentlichen(p_haushalt uuid, p_quelle text, p_inhalt jsonb, p_selbst_verfasst boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.mitglied_pruefen(p_haushalt); v_name text; v_r intern.rezepte;
begin
  if p_selbst_verfasst is not true then raise exception 'bestaetigung_fehlt'; end if;
  if p_quelle is null or p_quelle !~ '^e-[a-z0-9]{6,30}$' or not intern.rezept_ok(p_inhalt) then raise exception 'inhalt_ungueltig'; end if;
  perform pg_advisory_xact_lock(hashtextextended('wochentopf_rezepte' || v_ich::text, 0));
  select anzeigename into v_name from public.mitglieder where user_id = v_ich;
  select * into v_r from intern.rezepte where von = v_ich and quelle = p_quelle;
  if found then
    if v_r.ausgeblendet_am is not null then raise exception 'rezept_ausgeblendet'; end if;
    update intern.rezepte set inhalt = p_inhalt, von_name = v_name, geaendert_am = now(), bestaetigt_am = now() where id = v_r.id returning * into v_r;
  else
    if (select count(*) from intern.rezepte where von = v_ich) >= 100 then raise exception 'zu_viele_rezepte'; end if;
    insert into intern.rezepte (von, von_name, quelle, inhalt) values (v_ich, v_name, p_quelle, p_inhalt) returning * into v_r;
  end if;
  return jsonb_build_object('status', 'veroeffentlicht', 'id', v_r.id, 'geaendert_am', v_r.geaendert_am);
end $$;

-- Ausgeblendetes lässt sich nicht zurückziehen, sonst könnte es neu veröffentlicht werden
create function public.rezept_zurueckziehen(p_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet();
begin
  if exists (select 1 from intern.rezepte where id = p_id and von = v_ich and ausgeblendet_am is not null) then raise exception 'rezept_ausgeblendet'; end if;
  delete from intern.rezepte where id = p_id and von = v_ich and ausgeblendet_am is null;
  if not found then raise exception 'rezept_unbekannt'; end if;
  return jsonb_build_object('status', 'zurueckgezogen');
end $$;

create function public.rezept_ausblenden(p_id uuid, p_aus boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet();
begin
  if not exists (select 1 from intern.betreiber where user_id = v_ich) then raise exception 'nur_betreiber'; end if;
  if p_aus is null then raise exception 'inhalt_ungueltig'; end if;
  update intern.rezepte set ausgeblendet_am = case when p_aus then coalesce(ausgeblendet_am, now()) end where id = p_id;
  if not found then raise exception 'rezept_unbekannt'; end if;
  return jsonb_build_object('status', case when p_aus then 'ausgeblendet' else 'sichtbar' end);
end $$;

-- p_art: 'alle' (sichtbare), 'mein' (eigene), 'aus' (ausgeblendete, nur Betreiber). 20 je Abruf.
create function public.rezepte_stoebern(p_suche text default '', p_art text default 'alle', p_ab integer default 0) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet(); v_betreiber boolean := exists (select 1 from intern.betreiber where user_id = v_ich); v_suche text := lower(left(btrim(coalesce(p_suche, '')), 60)); v_l jsonb;
begin
  if p_art is null or p_art not in ('alle', 'mein', 'aus') or p_ab is null or p_ab not between 0 and 100000 then raise exception 'inhalt_ungueltig'; end if;
  if p_art = 'aus' and not v_betreiber then raise exception 'nur_betreiber'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'von', r.von_name, 'inhalt', r.inhalt, 'geaendert_am', r.geaendert_am, 'mein', r.von = v_ich, 'aus', r.ausgeblendet_am is not null) order by r.geaendert_am desc, r.id), '[]') into v_l
  from (select * from intern.rezepte where case p_art when 'mein' then von = v_ich when 'aus' then ausgeblendet_am is not null else ausgeblendet_am is null end
      and (v_suche = '' or strpos(lower(inhalt #>> '{rezept,n}'), v_suche) > 0)
    order by geaendert_am desc, id limit 21 offset p_ab) r;
  return jsonb_build_object('rezepte', v_l - 20, 'mehr', jsonb_array_length(v_l) > 20, 'betreiber', v_betreiber);
end $$;

-- Stand des eigenen Rezepts, id ist null, wenn es nicht öffentlich ist
create function public.rezept_stand(p_quelle text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet();
begin
  return coalesce((select jsonb_build_object('id', id, 'geaendert_am', geaendert_am, 'aus', ausgeblendet_am is not null) from intern.rezepte where von = v_ich and quelle = p_quelle), '{"id": null}');
end $$;

revoke all on function intern.rezept_ok(jsonb), public.rezept_veroeffentlichen(uuid, text, jsonb, boolean), public.rezept_zurueckziehen(uuid), public.rezept_ausblenden(uuid, boolean), public.rezepte_stoebern(text, text, integer), public.rezept_stand(text)
from public, anon, authenticated;
grant execute on function public.rezept_veroeffentlichen(uuid, text, jsonb, boolean), public.rezept_zurueckziehen(uuid), public.rezept_ausblenden(uuid, boolean), public.rezepte_stoebern(text, text, integer), public.rezept_stand(text) to authenticated;

commit;
