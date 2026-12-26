-- Kinder im Haushalt: ohne eigenes Konto, angelegt von den Erwachsenen.
-- Alle Mitglieder sehen und ändern sie. Gespeichert wird nur, was die Planung braucht: Rufname, Altersgruppe,
-- Allergien und Abneigungen. Kein Geburtsdatum.
begin;

create table public.kinder (
  id uuid primary key,
  haushalt_id uuid not null references public.haushalte (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  gruppe text not null check (gruppe in ('baby', 'klein', 'vorschule', 'schule', 'gross', 'jugend')),
  allergien text[] not null check (intern.kennungen_ok(allergien, 50)),
  abneigungen text[] not null check (intern.kennungen_ok(abneigungen, 300)),
  einwilligung_am timestamptz not null default now(),
  version bigint not null default extract(epoch from clock_timestamp())::bigint,
  erstellt_am timestamptz not null default clock_timestamp(),
  geaendert_am timestamptz not null default now()
);
create index on public.kinder (haushalt_id);
alter table public.kinder enable row level security;
create policy im_eigenen_haushalt on public.kinder for select to authenticated using (haushalt_id = (select intern.mein_haushalt()));

-- p_id vergibt die App, damit eine Wiederholung nach verlorener Antwort kein zweites Kind anlegt.
-- p_version: 0 = neu, sonst der Stand, auf dem die Änderung beruht.
create function public.kind_speichern(p_haushalt uuid, p_id uuid, p_name text, p_gruppe text, p_allergien text[], p_abneigungen text[], p_einwilligung boolean, p_version bigint) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_name text; v_allergien text[]; v_abneigungen text[]; v_k public.kinder; v_version bigint;
begin
  perform intern.mitglied_pruefen(p_haushalt);
  if p_einwilligung is not true then raise exception 'einwilligung_fehlt'; end if;
  if p_id is null or p_gruppe is null or p_allergien is null or p_abneigungen is null then raise exception 'angaben_fehlen'; end if;
  if p_version is null then raise exception 'version_fehlt'; end if;
  v_name := intern.name_pruefen(p_name, 40);
  if p_gruppe not in ('baby', 'klein', 'vorschule', 'schule', 'gross', 'jugend')
     or not intern.kennungen_ok(p_allergien, 50) or not intern.kennungen_ok(p_abneigungen, 300)
  then raise exception 'angaben_ungueltig'; end if;
  v_allergien := array(select distinct x from unnest(p_allergien) x order by x);
  v_abneigungen := array(select distinct x from unnest(p_abneigungen) x order by x);

  select * into v_k from public.kinder where id = p_id and haushalt_id = p_haushalt;
  if not found then
    if p_version <> 0 then raise exception 'kind_unbekannt'; end if;
    if (select count(*) from public.kinder where haushalt_id = p_haushalt) >= 10 then raise exception 'zu_viele_kinder'; end if;
    insert into public.kinder (id, haushalt_id, name, gruppe, allergien, abneigungen)
      values (p_id, p_haushalt, v_name, p_gruppe, v_allergien, v_abneigungen)
      on conflict do nothing returning version into v_version;
    if not found then raise exception 'kind_unbekannt'; end if;
  else
    if (v_k.name, v_k.gruppe, v_k.allergien, v_k.abneigungen) is not distinct from (v_name, p_gruppe, v_allergien, v_abneigungen)
    then return jsonb_build_object('status', 'gespeichert', 'version', v_k.version); end if;
    if v_k.version <> p_version then
      return jsonb_build_object('status', 'konflikt', 'version', v_k.version, 'kind',
        jsonb_build_object('name', v_k.name, 'gruppe', v_k.gruppe, 'allergien', v_k.allergien, 'abneigungen', v_k.abneigungen));
    end if;
    update public.kinder set name = v_name, gruppe = p_gruppe, allergien = v_allergien, abneigungen = v_abneigungen,
      einwilligung_am = now(), version = version + 1, geaendert_am = now() where id = p_id returning version into v_version;
  end if;
  update public.haushalte set regeln_version = regeln_version + 1 where id = p_haushalt;
  return jsonb_build_object('status', 'gespeichert', 'version', v_version);
end $$;

create function public.kind_loeschen(p_haushalt uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform intern.mitglied_pruefen(p_haushalt);
  delete from public.kinder where id = p_id and haushalt_id = p_haushalt;
  if found then update public.haushalte set regeln_version = regeln_version + 1 where id = p_haushalt; end if;
  return jsonb_build_object('status', 'geloescht');
end $$;

-- Wie bisher, dazu Allergien und Abneigungen der Kinder. Die Ernährungsform kommt weiter nur von den Erwachsenen.
create or replace function public.haushalt_regeln(p_haushalt uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare v jsonb;
begin
  if not exists (select 1 from public.mitglieder where user_id = intern.angemeldet() and haushalt_id = p_haushalt) then raise exception 'nicht_mitglied'; end if;
  with p as (select x.* from public.profile x join public.mitglieder m using (user_id) where m.haushalt_id = p_haushalt),
    alle as (select allergien, abneigungen from p union all select allergien, abneigungen from public.kinder where haushalt_id = p_haushalt)
  select jsonb_build_object(
    'version', (select regeln_version from public.haushalte where id = p_haushalt),
    'allergies', to_jsonb(array(select distinct a from alle, unnest(alle.allergien) a order by a)),
    'dislikes', to_jsonb(array(select distinct a from alle, unnest(alle.abneigungen) a order by a)),
    'diet', (array['alles', 'fisch', 'veggie', 'vegan'])[(select max(array_position(array['alles', 'fisch', 'veggie', 'vegan'], p.ernaehrungsform)) from p)],
    'noPork', (select bool_or(p.kein_schwein) from p)) into v;
  return v;
end $$;

revoke all on public.kinder from public, anon, authenticated;
revoke all on function public.kind_speichern(uuid, uuid, text, text, text[], text[], boolean, bigint), public.kind_loeschen(uuid, uuid) from public, anon, authenticated;
grant select on public.kinder to authenticated;
grant execute on function public.kind_speichern(uuid, uuid, text, text, text[], text[], boolean, bigint), public.kind_loeschen(uuid, uuid) to authenticated;

commit;
