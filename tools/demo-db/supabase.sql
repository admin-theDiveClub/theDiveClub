-- What Supabase gives a database before the site's own migrations, as little of
-- it as they need, for the copy that runs in a phone (docs/design/demo-in-the-phone.md).
-- Nobody signs in to it, nothing is sent from it and no file is kept in it.
create role anon;
create role authenticated;
create role service_role bypassrls;
create role authenticator;
create role dashboard_user;
create role supabase_admin;
create role supabase_auth_admin;
create role supabase_storage_admin;
create schema auth;
create schema storage;
create schema extensions;
create schema realtime;
create schema vault;
create schema cron;

-- pgcrypto's two that the site calls: the engine comes without it (a megabyte more)
create function extensions.gen_random_bytes(integer) returns bytea language sql as $$ select substr(sha256(convert_to(gen_random_uuid()::text, 'UTF8')), 1, $1) $$;
create function extensions.digest(text, text) returns bytea language sql immutable as $$ select sha256(convert_to($1, 'UTF8')) $$;
-- fuzzystrmatch's two that the player search calls, as the engine comes without it.
-- The spelling distance is the real one. Sounds-alike is the word itself, so among a
-- demo's own people only a near spelling is close; the site's answer is added to theirs
create function extensions.levenshtein_less_equal(a text, b text, most integer) returns integer language plpgsql immutable as $$
declare
	was integer[] := array(select generate_series(0, length(b)));
	now_ integer[];
begin
	for i in 1..length(a) loop
		now_ := array[i];
		for j in 1..length(b) loop
			now_ := now_ || least(now_[j] + 1, was[j + 1] + 1, was[j] + case when substr(a, i, 1) = substr(b, j, 1) then 0 else 1 end);
		end loop;
		was := now_;
	end loop;
	return least(was[length(b) + 1], most + 1);
end $$;
create function extensions.dmetaphone(text) returns text language sql immutable as $$ select $1 $$;
-- A live update to other devices: there are none
create function realtime.send(jsonb, text, text, boolean default true) returns void language sql as $$ select null::void $$;

create table auth.users (
	id uuid primary key, instance_id uuid, aud text, role text, email text, encrypted_password text,
	raw_app_meta_data jsonb, raw_user_meta_data jsonb, email_confirmed_at timestamptz, last_sign_in_at timestamptz,
	created_at timestamptz default now(), updated_at timestamptz default now()
);
create table auth.sessions (id uuid primary key, user_id uuid references auth.users on delete cascade, created_at timestamptz, updated_at timestamptz, refreshed_at timestamp, not_after timestamptz, user_agent text);
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, owner_id text, created_at timestamptz default now(), metadata jsonb);
create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
grant usage on schema auth, extensions, realtime to anon, authenticated, service_role;
