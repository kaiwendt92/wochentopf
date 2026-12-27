-- Registrierung nur mit Einladungslink. Ein Link enthält einen einmaligen Code, entweder aus einem Haushalt (einladungen)
-- oder vom Betreiber für jemanden mit eigenem Haushalt (kontoeinladungen).
-- Die Prüfung sitzt als Trigger auf auth.users: Ohne gültigen Code entsteht kein Konto, egal was in den Einstellungen von
-- Supabase steht. Das gilt auch für „Add user“ im Dashboard.
begin;

-- Wer die App betreibt. Eintragen von Hand: insert into intern.betreiber select id from auth.users where email = '…';
create table intern.betreiber (user_id uuid primary key references auth.users (id) on delete cascade);
alter table intern.betreiber enable row level security;

create table public.kontoeinladungen (
  id uuid primary key default gen_random_uuid(),
  von uuid not null references auth.users (id) on delete cascade,
  code_hash bytea not null unique,
  erstellt_am timestamptz not null default now(),
  gueltig_bis timestamptz not null default now() + interval '7 days',
  eingeloest_am timestamptz,
  widerrufen_am timestamptz
);
create index on public.kontoeinladungen (von);
alter table public.kontoeinladungen enable row level security;
create policy eigene on public.kontoeinladungen for select to authenticated using (von = (select auth.uid()));
revoke all on public.kontoeinladungen, intern.betreiber from public, anon, authenticated;
grant select (id, erstellt_am, gueltig_bis, eingeloest_am, widerrufen_am) on public.kontoeinladungen to authenticated;

-- Mit einer Haushaltseinladung darf genau ein Konto entstehen, auch wenn der Beitritt erst später folgt
alter table public.einladungen add column konto_am timestamptz;
grant select (konto_am) on public.einladungen to authenticated;

-- Wie viele Konten über eine Person entstanden sind. Überlebt das Löschen von Haushalten, sonst ließe sich die Grenze umgehen.
create table intern.registrierungen (id bigint generated always as identity primary key, einlader uuid not null, am timestamptz not null default now());
create index on intern.registrierungen (einlader);
alter table intern.registrierungen enable row level security;
revoke all on intern.registrierungen from public, anon, authenticated;

create function public.ist_betreiber() returns boolean
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select exists (select 1 from intern.betreiber where user_id = auth.uid())
$$;

create function public.konto_einladung_erstellen() returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet(); v_code text := intern.neuer_code(); v_e public.kontoeinladungen;
begin
  perform 1 from intern.betreiber where user_id = v_ich for update;
  if not found then raise exception 'nur_betreiber'; end if;
  delete from public.kontoeinladungen where von = v_ich and gueltig_bis < now() - interval '30 days';
  if (select count(*) from public.kontoeinladungen where von = v_ich and eingeloest_am is null and widerrufen_am is null and gueltig_bis > now()) >= 20
  then raise exception 'zu_viele_links'; end if;
  insert into public.kontoeinladungen (von, code_hash) values (v_ich, intern.code_hash(v_code)) returning * into v_e;
  return jsonb_build_object('status', 'erstellt', 'id', v_e.id, 'gueltig_bis', v_e.gueltig_bis,
    'code', substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4) || '-' || substr(v_code, 9, 4));
end $$;

create function public.konto_einladung_widerrufen(p_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet();
begin
  update public.kontoeinladungen set widerrufen_am = now() where id = p_id and von = v_ich and eingeloest_am is null and widerrufen_am is null;
  if not found then raise exception 'einladung_unbekannt'; end if;
  return jsonb_build_object('status', 'widerrufen');
end $$;

-- Löst den Code im selben Schritt ein, in dem das Konto entsteht. Scheitert das Anlegen, bleibt der Code gültig.
create function intern.konto_pruefen() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_hash bytea := intern.code_hash(new.raw_user_meta_data ->> 'einladung'); v_haushalt uuid; v_einlader uuid;
begin
  -- Eine Anmeldung nach der anderen, damit die Obergrenze stimmt
  perform pg_advisory_xact_lock(hashtextextended('wochentopf_registrierung', 0));
  update public.einladungen set konto_am = now()
    where code_hash = v_hash and konto_am is null and eingeloest_am is null and widerrufen_am is null and gueltig_bis > clock_timestamp() returning haushalt_id into v_haushalt;
  if v_haushalt is not null then
    select user_id into v_einlader from public.mitglieder where haushalt_id = v_haushalt and rolle = 'verwaltung';
    delete from intern.registrierungen where am < now() - interval '30 days';
    if (select count(*) from intern.registrierungen where einlader = v_einlader) >= 10 then raise exception 'zu_viele_konten'; end if;
    insert into intern.registrierungen (einlader) values (v_einlader);
  else
    update public.kontoeinladungen set eingeloest_am = now()
      where code_hash = v_hash and eingeloest_am is null and widerrufen_am is null and gueltig_bis > clock_timestamp() returning von into v_einlader;
  end if;
  if v_einlader is null then raise exception 'einladung_ungueltig'; end if;
  -- Notbremse für ein privates Projekt
  if (select count(*) from auth.users) >= 100 then raise exception 'voll'; end if;
  new.raw_user_meta_data := new.raw_user_meta_data - 'einladung';
  return new;
end $$;
create trigger nur_mit_einladung before insert on auth.users for each row execute function intern.konto_pruefen();

-- Die Anmeldung merkt sich die Angaben der Registrierung auch hier
create function intern.code_entfernen() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  new.identity_data := new.identity_data - 'einladung';
  return new;
end $$;
create trigger ohne_code before insert or update on auth.identities for each row execute function intern.code_entfernen();

-- Vor dem Beitritt zeigen, wohin ein Link führt. Falsche Codes zählen wie Beitrittsversuche.
create function public.einladung_ansehen(p_code text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_ich uuid := intern.angemeldet(); v jsonb;
begin
  if exists (select 1 from intern.beitrittsversuche where user_id = v_ich and beginn >= now() - interval '1 hour' and anzahl >= 5) then return jsonb_build_object('status', 'zu_viele_versuche'); end if;
  select jsonb_build_object('status', 'gueltig', 'haushalt', h.name, 'von', m.anzeigename) into v from public.einladungen e
    join public.haushalte h on h.id = e.haushalt_id join public.mitglieder m on m.haushalt_id = h.id and m.rolle = 'verwaltung'
    where e.code_hash = intern.code_hash(p_code) and e.eingeloest_am is null and e.widerrufen_am is null and e.gueltig_bis > now();
  if v is not null then return v; end if;
  insert into intern.beitrittsversuche as x (user_id, beginn, anzahl) values (v_ich, now(), 1)
  on conflict (user_id) do update set
    beginn = case when x.beginn < now() - interval '1 hour' then now() else x.beginn end,
    anzahl = case when x.beginn < now() - interval '1 hour' then 1 else least(x.anzahl + 1, 1000) end;
  return jsonb_build_object('status', 'code_ungueltig');
end $$;

revoke all on function intern.konto_pruefen(), intern.code_entfernen(), public.einladung_ansehen(text), public.ist_betreiber(), public.konto_einladung_erstellen(), public.konto_einladung_widerrufen(uuid)
from public, anon, authenticated;
grant execute on function public.einladung_ansehen(text), public.ist_betreiber(), public.konto_einladung_erstellen(), public.konto_einladung_widerrufen(uuid) to authenticated;

commit;
