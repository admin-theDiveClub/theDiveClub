-- The demo's own, in a phone's copy alone: after the site's tables and functions
-- (make.mjs; scripts/demo-db.js and demo.js call these).

-- A new account's player, as the site makes it; not for tdc_demo_add's, who has one
create trigger on_auth_user_created_create_player after insert on auth.users
	for each row when (coalesce(current_setting('tdc.demo_adds', true), '') = '')
	execute function public.tdc_create_player_for_new_user();

-- One thing a page asks, { n, fn, args } or { n, read }: what public.tdc_demo does
-- with each, with nothing to undo, as nobody else is here. n gives it its own ids,
-- the same whenever it is run again. → { data, wrote } or { error }
create function public.tdc_demo_ask(p_ask jsonb)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare
	v_got     record;
	v_message text;
	v_code    text;
	v_detail  text;
	v_hint    text;
begin
	perform set_config('tdc.demo', (p_ask->>'n')::bigint || ':0', true);
	perform setseed((((p_ask->>'n')::bigint * 7919) % 100003) / 100003.0);
	if p_ask ? 'read' then
		return jsonb_build_object('data', private.tdc_demo_read(p_ask->'read'), 'wrote', false);
	end if;
	select * into v_got from private.tdc_demo_call(p_ask->>'fn', p_ask->'args');
	return jsonb_build_object('data', v_got.answer, 'wrote', v_got.wrote);
exception when others then
	get stacked diagnostics v_message = message_text, v_code = returned_sqlstate, v_detail = pg_exception_detail, v_hint = pg_exception_hint;
	return jsonb_build_object('error', jsonb_build_object('message', v_message, 'code', v_code, 'details', nullif(v_detail, ''), 'hint', nullif(v_hint, '')));
end;
$$;

-- Somebody real brought in, by their own id, with an account, as everybody the
-- site's search finds has: { id, user_id, display_name, first_name, last_name, avatar_path }
create function public.tdc_demo_add(p_person jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
	v_user uuid := coalesce((p_person->>'user_id')::uuid, gen_random_uuid());
begin
	if exists (select 1 from public.tbl_players where id = (p_person->>'id')::uuid) then return; end if;
	perform set_config('tdc.demo_adds', 'on', true);
	insert into auth.users (id, aud, role, email, email_confirmed_at) values (v_user, 'authenticated', 'authenticated', v_user || '@demo.invalid', now());
	insert into public.tbl_players (id, user_id, display_name, first_name, last_name, avatar_path, player_type)
	values ((p_person->>'id')::uuid, v_user, p_person->>'display_name', p_person->>'first_name', p_person->>'last_name', p_person->>'avatar_path', 'member');
	perform set_config('tdc.demo_adds', '', true);
end;
$$;

-- The site's venues (tdc_venues), so an event can be played at one. In a demo any of
-- them may be chosen, and an entry paid on the site there: whoever it is for is on
-- each one's staff, and each sells credits (R1 each) with online payments on
create function public.tdc_demo_venues(p_venues jsonb, p_user_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
	insert into public.tbl_venues (id, name, slug, area, city, address, picture_path, table_count, phone, timezone, sells_credits)
	select v.id, v.name, v.slug, v.area, v.city, v.address, v.picture_path, v.table_count, v.phone, coalesce(v.timezone, 'Africa/Johannesburg'), true
	from jsonb_to_recordset(p_venues) as v(id uuid, name text, slug text, area text, city text, address text, picture_path text, table_count integer, phone text, timezone text);
	insert into public.tbl_venue_staff (venue_id, user_id, role) select id, p_user_id, 'admin' from public.tbl_venues;
	insert into public.tbl_credit_prices (venue_id, cents_per_credit, min_credits, max_credits, step_credits) select id, 100, 1, 100000, 1 from public.tbl_venues;
	insert into public.tbl_payment_connections (venue_id, name, mode, state, merchant_id, merchant_key, passphrase_secret_id, is_default, checked_at)
	select id, 'Demo', 'live', 'live', '1', 'demo', gen_random_uuid(), true, now() from public.tbl_venues;
end;
$$;

-- A real event, for a demo of it (the switch on its Status card): what
-- public.tdc_demo_copy read on the site, put in as it is, ids and all. The site's own
-- triggers and checks between tables wait meanwhile: each row went through them there.
-- A table here without its column, or the other way round, is the site a build ahead
create function public.tdc_demo_load(p_copy jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
	x record;
begin
	perform set_config('session_replication_role', 'replica', true);
	insert into auth.users (id, aud, role, email, email_confirmed_at)
	select (p ->> 'user_id')::uuid, 'authenticated', 'authenticated', (p ->> 'user_id') || '@demo.invalid', now()
	from jsonb_array_elements(p_copy -> 'players') p where p ? 'user_id' and p ->> 'user_id' is not null;
	for x in select 'tbl_players' as name, p_copy -> 'players' as list union all select t.key, t.value from jsonb_each(p_copy -> 'tables') t loop
		execute format('insert into public.%I overriding system value select * from jsonb_populate_recordset(null::public.%I, $1)', x.name, x.name) using x.list;
	end loop;
	perform set_config('session_replication_role', 'origin', true);
	-- The next match's number follows the event's
	perform setval(pg_get_serial_sequence('public.tbl_matches', 'short_number'), (select coalesce(max(short_number), 0) + 1 from public.tbl_matches), false);
end;
$$;

-- What the database refuses in a demo, less paying: it is pretended here (UV, 14 Dec)
alter function private.tdc_demo_off(text) rename to tdc_demo_off_there;
create function private.tdc_demo_off(p_fn text)
returns boolean language sql immutable set search_path = '' as $$
	select p_fn not in ('tdc_start_online_payment', 'tdc_pay_with_credits', 'tdc_refund_to_credits') and private.tdc_demo_off_there(p_fn);
$$;

-- Pay: paid at once, and no money moves. What is short is added as credits, then the
-- site's own payment from credits does the rest. → its { words, payment }
create or replace function public.tdc_start_online_payment(p_kind text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
	v_me    uuid := private.tdc_my_player_id();
	v_t     jsonb := private.tdc_thing_to_pay(p_kind, p_id);
	v_venue uuid := (v_t->>'venue_id')::uuid;
	v_short integer;
begin
	if v_t->>'why_not' is null then
		v_short := (v_t->>'fee')::integer - private.tdc_credit_balance(v_venue, v_me);
		if v_short > 0 then
			insert into public.tbl_credit_ledger (venue_id, player_id, amount, entry_type, reason, idempotency_key)
			values (v_venue, v_me, v_short, 'adjustment', 'A demo: no money moved', 'demo:' || gen_random_uuid());
		end if;
	end if;
	return public.tdc_pay_with_credits(p_kind, p_id);
end;
$$;

-- A picture or a document kept in the phone (demo.js, files), as the storage server
-- would have noted it: a league's document is checked against this
create function public.tdc_demo_file(p_bucket text, p_path text, p_type text, p_size bigint)
returns void language sql volatile security definer set search_path = '' as $$
	insert into storage.objects (bucket_id, name, metadata) values (p_bucket, p_path, jsonb_build_object('mimetype', p_type, 'size', p_size));
$$;
