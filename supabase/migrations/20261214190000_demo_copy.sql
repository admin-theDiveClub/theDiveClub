-- The switch on a real event runs its demo in the phone (UV, 14 Dec;
-- docs/design/demo-in-the-phone.md, step 5): one event's rows, read once, for the
-- copy of the site a demo runs on (scripts/demo.js, tools/demo-db/demo.sql
-- tdc_demo_load). It reads, and changes nothing.
--
-- For whoever runs the event, who has the switch. What leaves the database is what
-- its pages show them already:
--   a player: their id, names, picture, kind, code and country, and whether they
--     have an account, never the account's own id: theirs is their player id here,
--     in every column that names an account. The asker's own is theirs.
--   money: an entry's payments here, and the asker's own credits at the venue it
--     is paid at. No payment account's keys, nobody else's credits, no note on any.
--   the venues anybody may see, with the asker's own roles at them.

-- Each table of the copy and which of its rows. $1 the event, $2 its series, $3 its
-- stages, $4 its sides, $5 its entries, $6 its matches, $7 the venues, $8 the venue
-- it is paid at, $9 the asker's account, $10 their player. A table holding part of
-- an event and not in this list is missing from a demo of it: the test
-- 192_demo_copy names the ones left out, and why
create function private.tdc_demo_copy_tables()
returns table (name text, which text)
language sql immutable set search_path = '' as $$
	values
		('tbl_series', 't.id = $2'),
		-- A league's other seasons too, which its page lists
		('tbl_competitions', 't.id = $1 or (t.series_id = $2 and private.tdc_is_league_season($1))'),
		('tbl_stages', 't.id = any ($3)'),
		('tbl_competition_venues', 't.competition_id = $1'),
		('tbl_competition_roles', 't.competition_id = $1'),
		('tbl_entities', 't.id = any ($4)'),
		('tbl_members', 't.competition_id = $1 or t.entity_id = any ($4)'),
		('tbl_entries', 't.id = any ($5)'),
		('tbl_entry_buy_ins', 't.entry_id = any ($5)'),
		('tbl_fixtures', 't.stage_id = any ($3)'),
		('tbl_fixture_tables', 't.fixture_id in (select f.id from public.tbl_fixtures f where f.stage_id = any ($3))'),
		('tbl_stage_tables', 't.stage_id = any ($3)'),
		('tbl_round_rules', 't.stage_id = any ($3)'),
		('tbl_standing_columns', 't.competition_id = $1'),
		('tbl_posters', 't.competition_id = $1'),
		('tbl_entity_join_requests', 't.entity_id = any ($4)'),
		('tbl_player_connect_requests', 't.competition_id = $1'),
		('tbl_matches', 't.id = any ($6)'),
		('tbl_match_side_players', 't.match_id = any ($6)'),
		('tbl_match_events', 't.match_id = any ($6)'),
		('tbl_match_result_override', 't.match_id = any ($6)'),
		('tbl_frames', 't.match_id = any ($6)'),
		('tbl_frame_participants', 't.frame_id in (select f.id from public.tbl_frames f where f.match_id = any ($6))'),
		('tbl_frame_edit', 't.match_id = any ($6)'),
		('tbl_frame_change_accept', 't.match_id = any ($6)'),
		('tbl_league_match_order', 't.match_id = any ($6)'),
		('tbl_league_match_resets', 't.match_id = any ($6) or t.fixture_id in (select f.id from public.tbl_fixtures f where f.stage_id = any ($3))'),
		('tbl_league_match_sides', 't.match_id = any ($6)'),
		('tbl_league_match_squad', 't.match_id = any ($6)'),
		-- The old tables beside them, which some functions still read
		('tbl_tournaments', 't.id = $1'),
		('tbl_tournament_venues', 't.tournament_id = $1'),
		('tbl_tournament_entrants', 't.tournament_id = $1'),
		('tbl_tournament_entrant_scorers', 't.entrant_id = any ($5)'),
		('tbl_tournament_buy_ins', 't.entrant_id = any ($5)'),
		('tbl_tournament_fixtures', 't.tournament_id = $1'),
		('tbl_tournament_posters', 't.tournament_id = $1'),
		('tbl_tournament_round_rules', 't.tournament_id = $1'),
		('tbl_leagues', 't.id = $2'),
		('tbl_league_seasons', 't.league_id = $2'),
		('tbl_seasons', 't.id in (select s.season_id from public.tbl_league_seasons s where s.league_id = $2)'),
		('tbl_league_season_venues', 't.league_season_id = $1'),
		('tbl_league_season_entrants', 't.league_season_id = $1'),
		('tbl_league_standing_columns', 't.league_season_id = $1 or t.tournament_id = $1'),
		('tbl_teams', 't.league_season_id = $1'),
		('tbl_team_join_requests', 't.team_id in (select x.id from public.tbl_teams x where x.league_season_id = $1)'),
		('tbl_league_fixtures', 't.league_season_id = $1'),
		('tbl_venues', 't.id = any ($7)'),
		('tbl_venue_tables', 't.venue_id = any ($7)'),
		('tbl_venue_hours', 't.venue_id = any ($7)'),
		('tbl_credit_prices', 't.venue_id = any ($7)'),
		('tbl_venue_staff', 't.user_id = $9'),
		('tbl_payment_connections', 't.venue_id = $8'),
		('tbl_credit_ledger', 't.entry_id = any ($5) or t.buy_in_id in (select b.id from public.tbl_entry_buy_ins b where b.entry_id = any ($5)) or (t.player_id = $10 and t.venue_id = $8)')
$$;

-- What is put over a row before it goes
create function private.tdc_demo_copy_hides(p_table text)
returns text language sql immutable set search_path = '' as $$
	select case p_table
		when 'tbl_payment_connections' then $q$ || jsonb_build_object('name', 'Demo', 'merchant_id', '1', 'merchant_key', 'demo', 'passphrase_secret_id', t.id, 'history_read_at', null)$q$
		when 'tbl_credit_ledger' then $q$ || jsonb_build_object('reason', case when t.entry_type = 'adjustment' then 'Credits' end, 'idempotency_key', 'copied:' || t.id)$q$
		else '' end
$$;

create function public.tdc_demo_copy(p_competition_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
	v_uid      uuid := (select auth.uid());
	v_me       uuid;
	v_c        public.tbl_competitions;
	v_stages   uuid[];
	v_entities uuid[];
	v_entries  uuid[];
	v_matches  uuid[];
	v_venues   uuid[];
	v_pays     uuid;
	v_players  uuid[];
	v_more     uuid[];
	v_over     text;
	v_rows     jsonb;
	v_tables   jsonb := '{}';
	x          record;
	y          record;
begin
	if v_uid is null then
		raise exception 'Sign in to try a demo.';
	end if;
	v_me := private.tdc_my_player_id();
	select * into v_c from public.tbl_competitions where id = p_competition_id;
	if v_c.id is null or not coalesce(case when private.tdc_is_league_season(v_c.id) then private.tdc_can_run_league(v_c.id) else private.tdc_can_run_tournament(v_c.id) end, false) then
		raise exception 'Only whoever runs an event can turn on its Demo mode.';
	end if;

	v_stages := array(select id from public.tbl_stages where competition_id = v_c.id);
	v_entries := array(select id from public.tbl_entries where competition_id = v_c.id);
	v_matches := array(select id from public.tbl_matches where competition_id = v_c.id
		union select match_id from public.tbl_fixtures where stage_id = any (v_stages) and match_id is not null);
	v_entities := array(select id from public.tbl_entities where competition_id = v_c.id
		union select entity_id from public.tbl_entries where competition_id = v_c.id
		union select home_entity_id from public.tbl_matches where id = any (v_matches)
		union select away_entity_id from public.tbl_matches where id = any (v_matches));
	v_venues := array(select id from public.tbl_venues where active
		union select venue_id from public.tbl_competition_venues where competition_id = v_c.id
		union select v_c.venue_id);
	v_pays := private.tdc_competition_pay_venue(v_c.id);
	v_players := array[v_me];

	for x in select * from private.tdc_demo_copy_tables() loop
		-- Every column that names an account, named by its player instead
		select coalesce(string_agg(format('%L, case when t.%I = $9 then $9 else (select p.id from public.tbl_players p where p.user_id = t.%I) end', a.attname, a.attname, a.attname), ', '), '') into v_over
		from pg_catalog.pg_constraint k
		join pg_catalog.pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
		where k.contype = 'f' and k.confrelid = 'auth.users'::regclass and k.conrelid = to_regclass('public.' || x.name);
		-- Its rows, each without what is empty in it
		execute format('select jsonb_agg((select jsonb_object_agg(e.key, e.value) from jsonb_each(to_jsonb(t) || jsonb_build_object(%s)%s) e where e.value <> ''null''::jsonb)) from public.%I t where %s',
				v_over, private.tdc_demo_copy_hides(x.name), x.name, x.which)
			into v_rows
			using v_c.id, v_c.series_id, v_stages, v_entities, v_entries, v_matches, v_venues, v_pays, v_uid, v_me;
		if v_rows is null then
			continue;
		end if;
		v_tables := v_tables || jsonb_build_object(x.name, v_rows);
		-- Everybody named in them
		for y in
			select a.attname from pg_catalog.pg_constraint k
			join pg_catalog.pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
			where k.contype = 'f' and k.confrelid = 'public.tbl_players'::regclass and k.conrelid = to_regclass('public.' || x.name)
		loop
			select array_agg(distinct (r ->> y.attname)::uuid) into v_more from jsonb_array_elements(v_rows) r where r ? y.attname;
			v_players := v_players || coalesce(v_more, '{}');
		end loop;
	end loop;

	return jsonb_build_object(
		'me', (select jsonb_build_object('id', p.id, 'user_id', p.user_id, 'display_name', p.display_name, 'first_name', p.first_name, 'last_name', p.last_name, 'avatar_path', p.avatar_path)
			from public.tbl_players p where p.id = v_me),
		'players', (select jsonb_agg(jsonb_build_object(
				'id', p.id, 'created_at', p.created_at,
				'user_id', case when p.id = v_me then p.user_id when p.user_id is not null then p.id end,
				'display_name', p.display_name, 'first_name', p.first_name, 'last_name', p.last_name,
				-- A guest's host is not copied, so neither is being one
				'player_type', p.player_type, 'avatar_path', p.avatar_path, 'short_code', p.short_code, 'nationality', p.nationality))
			from public.tbl_players p where p.id = any (v_players)),
		'tables', v_tables);
end;
$$;

revoke execute on function private.tdc_demo_copy_tables(), private.tdc_demo_copy_hides(text) from public;
revoke execute on function public.tdc_demo_copy(uuid) from public, anon;
grant execute on function public.tdc_demo_copy(uuid) to authenticated;
