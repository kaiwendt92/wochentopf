-- Einkaufsmengen nach Tageszielen. Nur wer den Schalter im eigenen Profil einschaltet (ziele.teilen), zählt mit.
-- Der Haushalt erfährt nur Anzahl und Summe, keine Namen und keine Makroziele. Zu zweit lässt sich daraus trotzdem auf
-- die andere Person schließen, das steht am Schalter.
begin;

-- Kalorien am Tag, die auf die geplanten Mahlzeiten entfallen. null = zählt als normale Portion.
create function intern.mengen_kcal(p jsonb) returns numeric
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p -> 'on' = 'true'::jsonb and p -> 'teilen' = 'true'::jsonb and jsonb_typeof(p -> 'kcal') = 'number' and jsonb_typeof(p -> 'share') = 'number'
    then case when (p ->> 'kcal')::numeric between 1200 and 9999 and (p ->> 'share')::numeric between 10 and 100
      then (p ->> 'kcal')::numeric * (p ->> 'share')::numeric / 100 end end
$$;
revoke all on function intern.mengen_kcal(jsonb) from public, anon, authenticated;

create or replace trigger nach_profilaenderung after update on public.profile for each row
  when ((old.allergien, old.abneigungen, old.ernaehrungsform, old.kein_schwein, intern.mengen_kcal(old.ziele))
    is distinct from (new.allergien, new.abneigungen, new.ernaehrungsform, new.kein_schwein, intern.mengen_kcal(new.ziele)))
  execute function intern.nach_profilaenderung();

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
    'noPork', (select bool_or(p.kein_schwein) from p),
    'mengen', (select jsonb_build_object('n', count(k), 'kcal', coalesce(round(sum(k)), 0)) from (select intern.mengen_kcal(p.ziele) k from p) x)) into v;
  return v;
end $$;

commit;
