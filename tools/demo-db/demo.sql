-- The demo's own, in a phone's copy alone: after the site's tables and functions
-- (make.mjs; scripts/demo-db.js and demo.js call these).

-- A new account's player, as the site makes it; not for tdc_demo_add's, who has one
create trigger on_auth_user_created_create_player after insert on auth.users
	for each row when (coalesce(current_setting('tdc.demo_adds', true), '') = '')
	execute function public.tdc_create_player_for_new_user();

-- One of the site's functions, by its name and the arguments a page gives it. Its
-- answer is as the API's, and wrote says whether it may have changed anything
create function private.tdc_demo_call(p_fn text, p_args jsonb, out answer jsonb, out wrote boolean)
language plpgsql volatile set search_path = '' as $$
declare
	v_p      record;
	v_cols   text;
	v_passes text;
	v_one    text;
	v_from   text;
	v_call   text;
begin
	p_args := coalesce(p_args, '{}'::jsonb);
	select p.oid, p.proname, p.proretset, p.provolatile, p.prorettype, p.proargtypes,
		(select array_agg(coalesce(a.name, '') order by a.n) from unnest(p.proargnames, p.proargmodes) with ordinality a(name, mode, n) where coalesce(a.mode, 'i') in ('i', 'b')) as ins,
		(select array_agg(a.name order by a.n) from unnest(p.proargnames, p.proargmodes) with ordinality a(name, mode, n) where a.mode in ('t', 'o', 'b')) as outs,
		t.typtype = 'c' or p.prorettype = 'record'::regtype as is_row
	into v_p
	from pg_catalog.pg_proc p
	join pg_catalog.pg_type t on t.oid = p.prorettype
	where p.pronamespace = 'public'::regnamespace and p.proname = p_fn and p.prokind = 'f'
		and not exists (select 1 from jsonb_object_keys(p_args) k
			where k <> all (coalesce((select array_agg(a.name) from unnest(p.proargnames, p.proargmodes) a(name, mode) where coalesce(a.mode, 'i') in ('i', 'b')), '{}')))
		and not exists (select 1 from unnest(p.proargnames, p.proargmodes) with ordinality a(name, mode, n)
			where coalesce(a.mode, 'i') in ('i', 'b') and a.n <= p.pronargs - p.pronargdefaults and not (p_args ? a.name))
	order by p.pronargs
	limit 1;
	if v_p.oid is null then
		raise exception 'Could not find the function public.% with those parameters.', p_fn using errcode = '42883';
	end if;
	wrote := v_p.provolatile = 'v';
	if wrote and private.tdc_demo_off(p_fn) then
		raise exception 'That is off in a demo: nothing here is real.';
	end if;

	select string_agg(format('%I %s', a.name, format_type(a.type, null)), ', '), string_agg(format('%I := a.%I', a.name, a.name), ', ')
	into v_cols, v_passes
	from unnest(v_p.ins, v_p.proargtypes::oid[]) a(name, type) where p_args ? a.name;
	v_from := case when v_cols is null then '' else format(' from jsonb_to_record($1) as a(%s)', v_cols) end;
	v_call := format('public.%I(%s)', p_fn, v_passes);

	if v_p.prorettype = 'void'::regtype then
		execute 'select ' || v_call || v_from using p_args;
	elsif v_p.is_row or cardinality(v_p.outs) > 0 then
		-- A row, or a table of them. One column alone comes back as its value
		v_one := case when cardinality(v_p.outs) = 1 then format('jsonb_build_object(%L, r.v)', v_p.outs[1]) else 'to_jsonb(r)' end;
		execute 'select ' || case when v_p.proretset then 'coalesce(jsonb_agg(' || v_one || '), ''[]''::jsonb)' else v_one end
			|| case when v_from = '' then ' from ' else v_from || ', lateral ' end || v_call || ' as r' || case when cardinality(v_p.outs) = 1 then '(v)' else '' end
			into answer using p_args;
	elsif v_p.proretset then
		execute 'select coalesce(jsonb_agg(to_jsonb(r.v)), ''[]''::jsonb)' || case when v_from = '' then ' from ' else v_from || ', lateral ' end || v_call || ' as r(v)' into answer using p_args;
	else
		execute 'select to_jsonb(' || v_call || ')' || v_from into answer using p_args;
	end if;
end;
$$;

-- A page's own read of a table, as scripts/demo.js takes it apart: its columns and
-- the rows linked to it, then which of them
create function private.tdc_demo_row(p_spec jsonb, p_alias text, p_table text)
returns text language plpgsql stable set search_path = '' as $$
declare
	v_parts text[] := '{}';
	x jsonb;
begin
	-- { cols: ["id", …] (empty: all), with: [{ table, by, cols, with }] }, a row
	-- as the API gives it, a linked table's row inside it under its own name.
	-- "of" instead of "by": the rows over there that point here, as a list
	if p_table !~ '^tbl_[a-z_]+$' then
		raise exception 'TDC (Error): % is not a table of the site.', p_table;
	end if;
	if jsonb_array_length(coalesce(p_spec->'cols', '[]')) = 0 then
		return format('to_jsonb(%I)', p_alias);
	end if;
	for x in select * from jsonb_array_elements(p_spec->'cols') loop
		v_parts := v_parts || format('%L, %I.%I', x #>> '{}', p_alias, x #>> '{}');
	end loop;
	for x in select * from jsonb_array_elements(coalesce(p_spec->'with', '[]')) loop
		if x ? 'of' then
			v_parts := v_parts || format('%L, (select coalesce(jsonb_agg(%s), ''[]''::jsonb) from public.%I %I where %I.%I = %I.id)', x->>'table',
				private.tdc_demo_row(x, p_alias || 'x', x->>'table'), x->>'table', p_alias || 'x', p_alias || 'x', x->>'of', p_alias);
			continue;
		end if;
		v_parts := v_parts || format('%L, (select %s from public.%I %I where %I.id = %I.%I)', x->>'table',
			private.tdc_demo_row(x, p_alias || 'x', x->>'table'), x->>'table', p_alias || 'x', p_alias || 'x', p_alias, x->>'by');
	end loop;
	return 'jsonb_build_object(' || array_to_string(v_parts, ', ') || ')';
end;
$$;

create function private.tdc_demo_read(p_spec jsonb)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
	v_table text := p_spec->>'table';
	v_row   text := private.tdc_demo_row(p_spec, 't', p_spec->>'table');
	v_where text := '';
	v_order text := '';
	v_type  text;
	v_got   jsonb;
	x       jsonb;
begin
	for x in select * from jsonb_array_elements(coalesce(p_spec->'where', '[]')) loop
		select format_type(a.atttypid, null) into v_type from pg_catalog.pg_attribute a
		where a.attrelid = to_regclass('public.' || v_table) and a.attname = x->>'col' and a.attnum > 0;
		if v_type is null then
			raise exception 'column %.% does not exist', v_table, x->>'col' using errcode = '42703';
		end if;
		v_where := v_where || case when v_where = '' then ' where ' else ' and ' end
			|| case when jsonb_typeof(x->'in') = 'array' then format('t.%I = any (%L::%s[])', x->>'col', (select coalesce(array_agg(e), '{}') from jsonb_array_elements_text(x->'in') e)::text, v_type)
				when x->'is' is null then format('t.%I = %L::%s', x->>'col', x->>'eq', v_type)
				when jsonb_typeof(x->'is') = 'null' then format('t.%I is null', x->>'col')
				else format('t.%I = %L::%s', x->>'col', x->>'is', v_type) end;
	end loop;
	for x in select * from jsonb_array_elements(coalesce(p_spec->'order', '[]')) loop
		v_order := v_order || case when v_order = '' then ' order by ' else ', ' end || format('t.%I%s', x->>'col', case when (x->>'down')::boolean then ' desc' else '' end);
	end loop;
	execute format('select coalesce(jsonb_agg(q.j), ''[]''::jsonb) from (select %s as j from public.%I t%s%s%s) q', v_row, v_table, v_where, v_order,
		case when p_spec ? 'limit' then ' limit ' || (p_spec->>'limit')::integer else '' end) into v_got;
	return v_got;
end;
$$;

grant execute on function private.tdc_demo_call(text, jsonb), private.tdc_demo_row(jsonb, text, text), private.tdc_demo_read(jsonb) to authenticated;

-- One thing a page asks, { n, fn, args } or { n, read }. n gives it its own ids
-- (private.tdc_new_id) and its own luck in a random draw, the same whenever it is
-- run again. → { data, wrote } or { error }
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

-- Off in a demo: whatever is not about an event or a match. Paying is pretended
-- (below; UV, 14 Dec), so its three are not in it
create function private.tdc_demo_off(p_fn text)
returns boolean language sql immutable set search_path = '' as $$
	select p_fn !~ '^tdc_[a-z0-9_]+$'
		or p_fn ~ '(identifier|verif|redeem|device|sign_out|credit|payment|passphrase|top_up|_shop_|_cart_|push|email|wallpaper|_staff_|place_order|my_order|claim_my_walk_in|decide_role|claim_)'
		and p_fn not in ('tdc_competition_payments', 'tdc_set_competition_payments', 'tdc_my_entry_payment', 'tdc_team_claim_player',
			'tdc_start_online_payment', 'tdc_pay_with_credits', 'tdc_refund_to_credits')
		-- Deleting an account (B9): nothing in a demo is anybody's
		or p_fn in ('tdc_request_account_deletion', 'tdc_owner_remove_name');
$$;
grant execute on function private.tdc_demo_off(text) to authenticated;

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

-- Made-up players for a demo, with an account each, as a league's must have
create function private.tdc_demo_people(p_want integer)
returns uuid[] language plpgsql volatile security definer set search_path = '' as $$
declare
	v_names text[] := array['Ava Adams', 'Ben Botha', 'Cara Cele', 'Dan Dube', 'Eva Els', 'Finn Fourie', 'Gia Govender', 'Hugo Hendricks',
		'Isla Ismail', 'Jay Jacobs', 'Kim Khumalo', 'Leo Louw', 'Mia Mokoena', 'Neo Nkosi', 'Ona Olivier', 'Pete Pillay'];
	v_user uuid;
	v_out  uuid[] := '{}';
	i      integer;
begin
	if not private.tdc_in_demo() then
		raise exception 'TDC (Error): made-up players are for a demo.';
	end if;
	for i in 1..least(p_want, cardinality(v_names)) loop
		v_user := private.tdc_new_id();
		-- Its player is made as any new account's is (tdc_create_player_for_new_user)
		insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
		values ('00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated', v_user || '@demo.invalid', '', '{}',
			jsonb_build_object('display_name', v_names[i], 'first_name', split_part(v_names[i], ' ', 1), 'last_name', split_part(v_names[i], ' ', 2)), now(), now());
		v_out := v_out || (select id from public.tbl_players where user_id = v_user);
	end loop;
	return v_out;
end;
$$;

revoke all on function private.tdc_demo_people(integer) from public, anon, authenticated;

-- A match, a tournament or a league at one of the four states of a demo, filled to
-- there by the site's own functions (a New pop-up's Demo; parts/new-event.js)
create function public.tdc_demo_make(p_what text, p_state text, p_rules jsonb, p_name text default null, p_home uuid[] default '{}', p_away uuid[] default '{}', p_home_name text default null, p_away_name text default null)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
	v_stage  integer := array_position(array['blank', 'players', 'running', 'completed'], p_state);   -- 1 to 4
	v_target integer := coalesce((p_rules ->> 'win_condition_target')::integer, 5);
	v_home   uuid[] := coalesce(p_home, '{}');
	v_away   uuid[] := coalesce(p_away, '{}');
	v_people uuid[];
	v_size   integer;
	v_id     uuid;
	v_match  uuid;
	v_f      record;
	v_n      integer := 0;
	v_all    integer;
begin
	if not private.tdc_in_demo() then
		raise exception 'TDC (Error): this makes a demo, and nothing else.';
	end if;
	if v_stage is null then
		raise exception 'TDC (Error): a demo opens blank, at its players, running or completed, not "%".', p_state;
	end if;

	-- ─── A match ───
	if p_what in ('singles', 'doubles', 'scotch_doubles', 'team') then
		v_people := private.tdc_demo_people(14);
		if p_what = 'team' then
			-- As chosen; from its players on, three a side or as many as the bigger team
			v_size := case when v_stage = 1 then 0 else greatest(3, cardinality(v_home), cardinality(v_away)) end;
			if v_stage = 1 and cardinality(v_home || v_away) = 0 then v_size := 1; end if;
		else
			v_size := case p_what when 'singles' then 1 else 2 end;
		end if;
		while cardinality(v_home) < v_size loop v_n := v_n + 1; v_home := v_home || v_people[v_n]; end loop;
		while cardinality(v_away) < v_size loop v_n := v_n + 1; v_away := v_away || v_people[v_n]; end loop;
		v_match := public.tdc_start_match(v_home, v_away, p_what, p_rules, null, null, p_home_name, p_away_name);
		if v_stage < 3 then return v_match; end if;

		if p_what = 'team' then
			-- Two frames in five played, or all of them; home takes three in every five
			select count(*) into v_all from public.tbl_frames where match_id = v_match;
			for v_n in 1..case v_stage when 3 then greatest(1, v_all * 2 / 5) else v_all end loop
				perform public.tdc_record_frame(v_match, v_n, jsonb_build_object('status', 'complete', 'winner_side', case when v_n % 5 in (1, 2, 4) then 'home' else 'away' end, 'result_event', 'win'));
			end loop;
		else
			-- 3 – 2 of a race to 5, or home there with the last frame; its scorecard not signed
			v_all := case v_stage when 3 then greatest(1, 2 * v_target - 5) else 2 * v_target - 2 end;
			for v_n in 1..v_all loop
				perform public.tdc_record_frame(v_match, v_n, jsonb_build_object('status', 'complete',
					'winner_side', case when v_n = v_all or v_n % 2 = 1 then 'home' else 'away' end, 'result_event', 'win'));
			end loop;
		end if;
		return v_match;
	end if;

	-- ─── A tournament: eight confirmed, a knockout ───
	if p_what = 'tournament' then
		v_id := public.tdc_create_tournament(p_name => coalesce(nullif(trim(p_name), ''), 'Demo tournament'), p_rules => p_rules, p_format => 'single_elimination',
			p_entry_mode => 'td_only', p_paid_confirms => true, p_progression => 'automatic', p_create_matches => 'manual', p_third_place => false, p_is_listed => false);
		if v_stage = 1 then return v_id; end if;

		v_people := private.tdc_demo_people(11);
		for i in 1..case v_stage when 2 then 10 else 8 end loop
			-- At its players: six confirmed, four interested
			perform public.tdc_add_entrant(v_id, v_people[i], case when v_stage = 2 and i > 6 then 'interested' else 'confirmed' end);
		end loop;
		if v_stage = 2 then
			perform public.tdc_add_walk_in_entrants(v_id, array['Quinn Radebe'], 'interested');
			return v_id;
		end if;

		perform public.tdc_generate_draw(v_id, true);
		loop
			-- The first that can be played and has not been; the next round's matches
			-- are made as their players come through (tdc_resolve_draw)
			select f.id, f.round into v_f from private.v_tournament_fixtures f
			where f.tournament_id = v_id and f.advanced_entrant_id is null
				and f.home_entrant_id is not null and f.away_entrant_id is not null
				and not exists (select 1 from public.tbl_matches m where m.id = f.match_id and m.status in ('in_progress', 'complete'))
			order by f.round, f.position limit 1;
			exit when v_f.id is null;
			v_n := v_n + 1;
			-- Running: two results in, a third part played, the fourth not started
			exit when v_stage = 3 and v_n = 4;
			v_match := public.tdc_create_fixture_match(v_f.id);
			if v_stage = 3 and v_n = 3 then
				for i in 1..5 loop
					perform public.tdc_record_frame(v_match, i, jsonb_build_object('status', 'complete', 'winner_side', case when i % 2 = 1 then 'home' else 'away' end, 'result_event', 'win'));
				end loop;
			else
				perform public.tdc_set_match_override(v_match, case when v_n % 3 = 0 then v_n % 4 else v_target end, case when v_n % 3 = 0 then v_target else v_n % 4 end, 'Demo result', 'final');
				perform public.tdc_resolve_draw(v_id);
			end if;
		end loop;
		return v_id;
	end if;

	-- ─── A league: six players, singles, everybody once ───
	if p_what = 'league' then
		v_id := public.tdc_create_league_with_season(coalesce(nullif(trim(p_name), ''), 'Demo league'), p_rules);
		if v_stage = 1 then return v_id; end if;

		v_people := private.tdc_demo_people(9);
		for i in 1..case v_stage when 2 then 9 else 6 end loop
			perform public.tdc_add_league_entrant(v_id, v_people[i], p_status => case when v_stage = 2 and i > 5 then 'interested' else 'active' end);
		end loop;
		if v_stage = 2 then return v_id; end if;

		-- A week apart, the third of the five this week
		perform public.tdc_generate_league_fixtures(v_id, p_first_round_at => date_trunc('hour', now()) - case v_stage when 3 then interval '14 days' else interval '35 days' end);
		perform public.tdc_set_league_season_status(v_id, 'running');
		for v_f in select f.id, st.position as round from public.tbl_fixtures f join public.tbl_stages st on st.id = f.stage_id
				where st.competition_id = v_id and f.home_entry_id is not null and f.away_entry_id is not null order by st.position, f.position loop
			v_n := v_n + 1;
			-- Running: two nights in, the third with one result and one part played
			exit when v_stage = 3 and v_n = 9;
			v_match := public.tdc_create_league_match(v_f.id);
			if v_stage = 3 and v_n = 8 then
				for i in 1..3 loop
					perform public.tdc_record_frame(v_match, i, jsonb_build_object('status', 'complete', 'winner_side', case when i % 2 = 1 then 'home' else 'away' end, 'result_event', 'win'));
				end loop;
			else
				perform public.tdc_set_match_override(v_match, case when v_n % 3 = 0 then v_n % 5 else v_target end, case when v_n % 3 = 0 then v_target else v_n % 4 end, 'Demo result', 'final');
			end if;
		end loop;
		if v_stage = 4 then perform public.tdc_set_league_season_status(v_id, 'finished'); end if;
		return v_id;
	end if;

	raise exception 'TDC (Error): there is no demo of "%".', p_what;
end;
$$;
-- A tournament an AI read off somebody's sheet (thediveclub.org/ai): p_event as
-- scripts/ai-link.js reads the link. Its players are walk-ins named as they are there, its
-- draw is the sheet's, and each score is the director's, as a sheet does not say who won
-- each frame. What is unplayed stays so. A place that names a player as well as the match
-- before it holds who the sheet prints, whoever that match sends.
--   { name, date, third_place, players: [{ no, name }], places: [{ key, bracket,
--     round, position, home, away: { type, player, of }, score, winner, why }] }, by round
create function public.tdc_demo_import(p_event jsonb, p_rules jsonb)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
	v_id     uuid;
	v_stage  uuid;
	v_player uuid;
	v_entry  uuid;
	v_place  uuid;
	v_match  uuid;
	v_who    jsonb := '{}';   -- a player's number → their entry
	v_where  jsonb := '{}';   -- a place's key → its fixture
	v_round  integer := 0;
	v_seed   integer := 0;
	x        jsonb;
begin
	if not private.tdc_in_demo() then
		raise exception 'TDC (Error): this makes a demo, and nothing else.';
	end if;

	v_id := public.tdc_create_tournament(p_name => p_event ->> 'name', p_rules => p_rules, p_format => 'single_elimination',
		-- A date with no time is midnight, as the event's own page keeps it
		p_starts_at => (p_event ->> 'date')::timestamp at time zone 'Africa/Johannesburg',
		p_entry_mode => 'td_only', p_progression => 'automatic', p_create_matches => 'manual',
		p_third_place => (p_event ->> 'third_place')::boolean, p_is_listed => false);
	v_stage := private.tdc_tournament_stage(v_id);

	-- As tdc_add_walk_in_entrants, but each name as printed, and two people of one name
	for x in select * from jsonb_array_elements(p_event -> 'players') loop
		v_seed := v_seed + 1;   -- their place in the list
		insert into public.tbl_players (display_name, player_type, created_by) values (x ->> 'name', 'walk_in', auth.uid()) returning id into v_player;
		insert into public.tbl_entries (added_by, competition_id, entity_id, status, seed)
		values (auth.uid(), v_id, private.tdc_side_entity_of(v_player), 'confirmed', v_seed) returning id into v_entry;
		v_who := v_who || jsonb_build_object(x ->> 'no', v_entry);
	end loop;

	for x in select * from jsonb_array_elements(p_event -> 'places') loop
		insert into public.tbl_fixtures (stage_id, bracket, round, position,
			home_source_type, home_source_ref, home_entry_id, away_source_type, away_source_ref, away_entry_id, advanced_entry_id, advance_reason)
		values (v_stage, x ->> 'bracket', (x ->> 'round')::integer, (x ->> 'position')::integer,
			x #>> '{home,type}', coalesce(v_where ->> (x #>> '{home,of}'), v_who ->> (x #>> '{home,player}'))::uuid, (v_who ->> (x #>> '{home,player}'))::uuid,
			x #>> '{away,type}', coalesce(v_where ->> (x #>> '{away,of}'), v_who ->> (x #>> '{away,player}'))::uuid, (v_who ->> (x #>> '{away,player}'))::uuid,
			case when x ->> 'why' = 'bye' then (v_who ->> (x ->> 'winner'))::uuid end, case when x ->> 'why' = 'bye' then 'bye' end)
		returning id into v_place;
		v_where := v_where || jsonb_build_object(x ->> 'key', v_place);
	end loop;

	-- The results, a round at a time, whoever won moved on before the next
	for x in select * from jsonb_array_elements(p_event -> 'places') loop
		if (x ->> 'round')::integer > v_round then
			v_round := (x ->> 'round')::integer;
			perform public.tdc_resolve_draw(v_id);
		end if;
		continue when x ->> 'winner' is null or x ->> 'why' = 'bye';
		v_place := (v_where ->> (x ->> 'key'))::uuid;
		if jsonb_typeof(x -> 'score') = 'array' then
			v_match := public.tdc_create_fixture_match(v_place);
			perform public.tdc_set_match_override(v_match, (x #>> '{score,0}')::integer, (x #>> '{score,1}')::integer, 'From the sheet', 'final');
		else
			perform public.tdc_set_fixture(v_place, p_advanced_entrant_id => (v_who ->> (x ->> 'winner'))::uuid, p_advance_reason => x ->> 'why');
		end if;
	end loop;
	perform public.tdc_resolve_draw(v_id);
	return v_id;
end;
$$;
grant execute on function public.tdc_demo_import(jsonb, jsonb) to authenticated;
grant execute on function public.tdc_demo_make(text, text, jsonb, text, uuid[], uuid[], text, text) to authenticated;
