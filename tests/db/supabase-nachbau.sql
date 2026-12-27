-- Das Nötigste von Supabase: Rollen, auth-Schema, Vorgaberechte und Publikation.
-- `postgres` ist wie dort kein Superuser. Die Vorgaberechte sind absichtlich großzügig,
-- damit ein vergessenes REVOKE in der Migration auffällt.
do $$ declare r text; begin
  foreach r in array array['anon', 'authenticated', 'service_role', 'supabase_auth_admin', 'postgres'] loop
    if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I', r); end if;
  end loop;
end $$;
alter role service_role bypassrls;
do $$ begin if not (select rolsuper from pg_roles where rolname = 'postgres') then alter role postgres bypassrls createrole; end if; end $$;

create schema auth authorization supabase_auth_admin;
create table auth.users (id uuid primary key, email text, encrypted_password text, raw_user_meta_data jsonb, updated_at timestamptz);
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id) on delete cascade);
create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id) on delete cascade, identity_data jsonb not null);
create schema extensions;
create extension pgcrypto schema extensions;
alter table auth.users owner to supabase_auth_admin;
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim', true), ''), nullif(current_setting('request.jwt.claims', true), ''))::jsonb
$$;
grant usage on schema auth to anon, authenticated, service_role, postgres;
alter table auth.identities owner to supabase_auth_admin;
grant all on auth.users, auth.sessions, auth.identities to postgres;
grant usage on schema extensions to postgres;

do $$ begin execute format('grant create on database %I to postgres', current_database()); end $$;
grant all on schema public to postgres;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;

set role postgres;
create publication supabase_realtime;
reset role;
