-- Step 4 stage 2's proof on a copy of production (docs/design/competitions-functions.md):
-- every function whose reads move, called as every account (and signed out)
-- for every row it can be asked about, before the migration that moves it
-- and after. The two must give the same answers. Each area adds its
-- functions here as it moves.
--
-- Local only: it writes a scratch schema, cmp, that `npx supabase db reset`
-- removes. Load a backup first (tools/competitions-move/load-backup.py says
-- how; then run the move, 20261203090621, with psql -1), then:
--
--   docker exec -i supabase_db_theDiveClub psql -U postgres -d postgres -v label=before -q < tools/competitions-move/compare-reads.sql
--   (apply the area's migration with psql -1)
--   docker exec -i supabase_db_theDiveClub psql -U postgres -d postgres -v label=after -q < tools/competitions-move/compare-reads.sql
--
-- The second run lists every answer that changed, then a count of answers
-- per function; "0 differences" is the pass.

create schema if not exists cmp;
create table if not exists cmp.reads (
	label  text not null,
	fn     text not null,
	uid    uuid,
	args   text not null,
	result text
);
delete from cmp.reads where label = :'label';
-- An answer, or the refusal it raises: a refusal is an answer too.
create or replace function cmp.try(p_sql text)
returns text
language plpgsql
as $$
declare
	v text;
begin
	execute p_sql into v;
	return v;
exception when others then
	return 'refused: ' || sqlerrm;
end;
$$;
select set_config('cmp.label', :'label', false) \g /dev/null

do $cmp$
declare
	v_label text := current_setting('cmp.label');
	v_uid   uuid;
begin
	-- ─── Asked as someone: signed out, then every account ───
	for v_uid in select null::uuid union all select id from auth.users loop
		perform set_config('request.jwt.claims',
			coalesce(json_build_object('sub', v_uid, 'role', 'authenticated')::text, ''), true);

		-- Area 1: the permissions.
		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, f.fn, v_uid, m.id::text, f.result
		from public.tbl_matches m
		cross join lateral (values
			('can_edit_match', private.tdc_can_edit_match(m.id)::text),
			('can_delete_match', private.tdc_can_delete_match(m.id)::text),
			('can_override_match', private.tdc_can_override_match(m.id)::text),
			('score_rank', private.tdc_score_rank(m.id)::text),
			('meets_score_entry_mode', private.tdc_meets_score_entry_mode(m.id)::text)
		) f(fn, result);

		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, 'can_control_team', v_uid, t.id::text, private.tdc_can_control_team(t.id)::text
		from public.tbl_teams t;

		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, 'can_manage_league', v_uid, l.id::text, private.tdc_can_manage_league(l.id)::text
		from public.tbl_leagues l;

		-- Every competition, of both kinds, to each kind's function.
		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, f.fn, v_uid, c.id::text, f.result
		from (select id from public.tbl_league_seasons union all select id from public.tbl_tournaments) c
		cross join lateral (values
			('can_run_league', private.tdc_can_run_league(c.id)::text),
			('league_season_rank', private.tdc_league_season_rank(c.id)::text),
			('is_league_captain', private.tdc_is_league_captain(c.id)::text),
			('can_run_tournament', private.tdc_can_run_tournament(c.id)::text),
			('competition_rank', private.tdc_competition_rank(c.id)::text),
			('may_run_tournament', public.tdc_may_run_tournament(c.id)::text),
			('may_delete_tournament', public.tdc_may_delete_tournament(c.id)::text)
		) f(fn, result);

		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, 'can_edit_standings', v_uid, ls.id || ',', private.tdc_can_edit_standings(ls.id, null)::text
		from public.tbl_league_seasons ls
		union all
		select v_label, 'can_edit_standings', v_uid, ',' || t.id, private.tdc_can_edit_standings(null, t.id)::text
		from public.tbl_tournaments t;

		-- Area 2: the match core.
		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, f.fn, v_uid, m.id::text, f.result
		from public.tbl_matches m
		cross join lateral (values
			('my_player_on_match', private.tdc_my_player_on_match(m.id)::text),
			('league_match_side', private.tdc_league_match_side(m.id)),
			('card_state', cmp.try(format('select public.tdc_card_state(%L)::text', m.id))),
			('lineup_state', cmp.try(format('select public.tdc_lineup_state(%L)::text', m.id))),
			('match_lineup', cmp.try(format('select public.tdc_match_lineup(%L)::text', m.id))),
			('match_venue_list', cmp.try(format('select public.tdc_match_venue_list(%L)::text', m.id)))
		) f(fn, result);

		-- Area 3: entities and entries (a list's rows in its own order).
		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, f.fn, v_uid, ls.id::text, f.result
		from public.tbl_league_seasons ls
		cross join lateral (values
			('league_join_info', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_league_join_info(%L) x', ls.id))),
			('league_unplaced', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_league_unplaced(%L) x', ls.id))),
			('team_join_requests', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_team_join_requests(%L) x', ls.id))),
			('league_season_entrants', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_league_season_entrants(%L) x', ls.id))),
			('league_season_rosters', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_league_season_rosters(%L) x', ls.id))),
			('league_season_teams', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_league_season_teams(%L) x', ls.id))),
			('search_league_players', cmp.try(format('select string_agg(x::text, ''|'') from (select * from public.tdc_search_league_players(%L, ''an'') union all select * from public.tdc_search_league_players(%L, ''th'')) x', ls.id, ls.id)))
		) f(fn, result);

		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, f.fn, v_uid, t.id::text, f.result
		from (select id from public.tbl_tournaments union all select id from public.tbl_league_seasons) t
		cross join lateral (values
			('tournament_entrants', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_tournament_entrants(%L) x', t.id))),
			('search_entrants', cmp.try(format('select string_agg(x::text, ''|'') from (select * from public.tdc_search_entrants(%L, ''an'') union all select * from public.tdc_search_entrants(%L, ''th'')) x', t.id, t.id))),
			('my_entry', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_my_entry(%L) x', t.id))),
			('my_tournament_players', cmp.try(format('select string_agg(x::text, ''|'' order by x::text) from public.tdc_my_tournament_players(%L) x', t.id))),
			('tournament_buy_ins', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_tournament_buy_ins(%L) x', t.id))),
			('tournament_connect_requests', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_tournament_connect_requests(%L) x', t.id)))
		) f(fn, result);

		insert into cmp.reads (label, fn, uid, args, result)
		values (v_label, 'my_connect_requests', v_uid, '-',
			cmp.try('select string_agg(x::text, ''|'') from public.tdc_my_connect_requests() x'));

		-- Area 7: the player's lists, the home page, the feed, the profile,
		-- short codes.
		insert into cmp.reads (label, fn, uid, args, result)
		values
			(v_label, 'my_leagues', v_uid, '-', cmp.try('select string_agg(x::text, ''|'') from public.tdc_my_leagues(200) x')),
			(v_label, 'my_tournaments', v_uid, '-', cmp.try('select string_agg(x::text, ''|'') from public.tdc_my_tournaments(200) x')),
			(v_label, 'my_matches', v_uid, '-', cmp.try('select string_agg(x::text, ''|'' order by x::text) from public.tdc_my_matches(200) x')),
			(v_label, 'home_cards', v_uid, '-', cmp.try('select public.tdc_home_cards()::text')),
			(v_label, 'my_active', v_uid, '-', cmp.try('select public.tdc_my_active()::text')),
			(v_label, 'my_live_matches', v_uid, '-', cmp.try('select public.tdc_my_live_matches(null)::text')),
			(v_label, 'my_feed', v_uid, '-', cmp.try('select public.tdc_my_feed(200)::text')),
			(v_label, 'search_leagues', v_uid, '-', cmp.try('select string_agg(x::text, ''|'') from (select * from public.tdc_search_leagues(null, 100) union all select * from public.tdc_search_leagues(''a'', 100, null, ''running'') union all select * from public.tdc_search_leagues(null, 100, null, null, ''singles'') union all select * from public.tdc_search_leagues(null, 100, null, ''finished'', ''team'')) x')),
			(v_label, 'player_profile', v_uid, 'own', cmp.try('select public.tdc_player_profile(p.id)::text from public.tbl_players p where p.user_id = (select auth.uid())'));

		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, 'my_live_matches', v_uid, ls.id::text, cmp.try(format('select public.tdc_my_live_matches(%L)::text', ls.id))
		from public.tbl_league_seasons ls;

		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, 'venue_competitions', v_uid, v.id::text, cmp.try(format('select public.tdc_venue_competitions(%L)::text', v.id))
		from public.tbl_venues v;

		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, 'head_to_head', v_uid, p.id::text, cmp.try(format('select public.tdc_head_to_head(%L)::text', p.id))
		from public.tbl_players p
		where v_uid is not null or p.id = (select min(id::text)::uuid from public.tbl_players);

		-- Each kind of thing a link is asked of, and the wrong kind too.
		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, 'short_link', v_uid, k.kind || ',' || k.id, cmp.try(format('select public.tdc_short_link(%L, %L)::text', k.kind, k.id))
		from (
			select 'match' as kind, id from public.tbl_matches
			union all select 'tournament', id from public.tbl_tournaments
			union all select 'league', id from public.tbl_leagues
			union all select 'season', id from public.tbl_league_seasons
			union all select 'tournament', id from public.tbl_league_seasons
			union all select 'season', id from public.tbl_tournaments
		) k;

		-- Every code there is, inside matches too, and ones that are not.
		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, 'resolve_short_code', v_uid, c.code, cmp.try(format('select public.tdc_resolve_short_code(%L)::text', c.code))
		from (
			select 'T-' || t.short_code as code from public.tbl_tournaments t where t.short_code is not null
			union select 'T-' || t.short_code || '-99999' from public.tbl_tournaments t where t.short_code is not null
			union select 'L-' || l.short_code from public.tbl_leagues l where l.short_code is not null
			union select 'L-' || l.short_code || '-99999' from public.tbl_leagues l where l.short_code is not null
			union select 'T-' || t.short_code || '-' || f.match_number from public.tbl_tournament_fixtures f
				join public.tbl_tournaments t on t.id = f.tournament_id
				where f.match_number is not null and t.short_code is not null
			union select 'L-' || l.short_code || '-' || f.match_number from public.tbl_league_fixtures f
				join public.tbl_league_seasons s on s.id = f.league_season_id
				join public.tbl_leagues l on l.id = s.league_id
				where f.match_number is not null and l.short_code is not null
			union select m.short_number::text from public.tbl_matches m where m.short_number is not null
			union values ('T-ZZQQ7'), ('L-ZZQQ7'), ('T-ZZQQ7-1'), ('L-ZZQQ7-1'), ('99999999'), ('NOBODY-HERE'), ('')
		) c;

		-- The competition pages, each asked of every competition of both kinds
		-- (the poster without the moment it was asked).
		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, f.fn, v_uid, c.id::text, f.result
		from (select id from public.tbl_tournaments union all select id from public.tbl_league_seasons) c
		cross join lateral (values
			('tournament_follow', cmp.try(format('select public.tdc_tournament_follow(%L)::text', c.id))),
			('tournament_history', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_tournament_history(%L) x', c.id))),
			('tournament_poster', cmp.try(format('select string_agg(row(x.snapshot, x.is_public, x.i_run_it, x.picture_path)::text, ''|'') from public.tdc_tournament_poster(%L) x', c.id))),
			('public_draw', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_public_draw(%L) x', c.id))),
			('tournament_public', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_tournament_public(%L) x', c.id))),
			('public_league_season', cmp.try(format('select public.tdc_public_league_season(%L)::text', c.id)))
		) f(fn, result);

		insert into cmp.reads (label, fn, uid, args, result)
		values (v_label, 'open_tournaments', v_uid, '-',
			cmp.try('select string_agg(x::text, ''|'') from public.tdc_open_tournaments(200) x'));

		-- Area 4: creating and settings, asked of every competition of both kinds.
		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, f.fn, v_uid, c.id::text, f.result
		from (select id from public.tbl_tournaments union all select id from public.tbl_league_seasons) c
		cross join lateral (values
			('league_season_info', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_league_season_info(%L) x', c.id))),
			('league_season_readiness', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_league_season_readiness(%L) x', c.id))),
			('competition_officials', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_competition_officials(%L) x', c.id))),
			('round_rules', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_round_rules(%L) x', c.id))),
			('tournament_status_public', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_tournament_status(%L) x', c.id))),
			('tournament_venue_list_public', cmp.try(format('select public.tdc_tournament_venue_list(%L)::text', c.id)))
		) f(fn, result);

		-- Area 5: a competition's draw or fixtures, and who may fill each slot.
		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, f.fn, v_uid, c.id::text, f.result
		from (select id from public.tbl_tournaments union all select id from public.tbl_league_seasons) c
		cross join lateral (values
			('draw_state', cmp.try(format('select public.tdc_draw_state(%L)', c.id))),
			('tournament_draw', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_tournament_draw(%L) x', c.id))),
			('tournament_loose_matches', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_tournament_loose_matches(%L) x', c.id))),
			('league_fixtures', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_league_fixtures(%L) x', c.id)))
		) f(fn, result);

		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, f.fn, v_uid, x.id::text, f.result
		from (select id from public.tbl_tournament_fixtures union all select id from public.tbl_league_fixtures) x
		cross join lateral (values
			('fixture_candidates', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_fixture_candidates(%L) x', x.id))),
			('fixture_source_candidates', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_fixture_source_candidates(%L) x', x.id)))
		) f(fn, result);

		-- Area 6: the reads of the standings that ask who is signed in.
		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, f.fn, v_uid, c.id::text, f.result
		from (select id from public.tbl_tournaments union all select id from public.tbl_league_seasons) c
		cross join lateral (values
			('tournament_table', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_tournament_table(%L) x', c.id))),
			('league_star_average', cmp.try(format('select public.tdc_league_star_average(%L)::text', c.id))),
			('team_star_counts', cmp.try(format('select public.tdc_team_star_counts(%L)::text', c.id)))
		) f(fn, result);
	end loop;

	perform set_config('request.jwt.claims', '', true);

	-- ─── Asked of a row, by nobody in particular ───

	-- Area 1: a match's competition, and the rules cascade.
	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, f.fn, null, m.id::text, f.result
	from public.tbl_matches m
	cross join lateral (values
		('match_competition', private.tdc_match_competition(m.id)::text),
		('league_season_of_match', private.tdc_league_season_of_match(m.id)::text)
	) f(fn, result);

	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, 'rules_for_league_season', null, ls.id::text, private.tdc_rules_for_league_season(ls.id)::text
	from public.tbl_league_seasons ls;

	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, 'rules_for_round', null, concat_ws(',', r.tournament_id, r.bracket, r.round),
		private.tdc_rules_for_round(r.tournament_id, r.bracket, r.round)::text
	from (
		select tournament_id, bracket, round from public.tbl_tournament_fixtures
		union select tournament_id, bracket, round from public.tbl_tournament_round_rules
		union select id, '-', -1 from public.tbl_tournaments
	) r;

	-- Area 2: a match's sides, and which side each of its players is on
	-- (its sides' players, its teams' players, its seats, its frames').
	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, f.fn, null, m.id || ',' || s.side, f.result
	from public.tbl_matches m
	cross join (values ('home'), ('away')) s(side)
	cross join lateral (values
		('match_side_players', private.tdc_match_side_players(m.id, s.side)::text),
		('doubles_side_name', private.tdc_doubles_side_name(m.id, s.side))
	) f(fn, result);

	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, f.fn, null, mp.match_id || ',' || mp.player_id, f.result
	from (
		select m.id as match_id, x.player_id
		from public.tbl_matches m
		cross join lateral (
			select m.home_player_id union select m.away_player_id
			union select e.player_id from public.tbl_league_season_entrants e where e.team_id in (m.home_team_id, m.away_team_id)
			union select s.player_id from public.tbl_match_side_players s where s.match_id = m.id
			union select fp.player_id from public.tbl_frames fr
				join public.tbl_frame_participants fp on fp.frame_id = fr.id where fr.match_id = m.id
		) x(player_id)
		where x.player_id is not null
	) mp
	cross join lateral (values
		('side_of_player', private.tdc_side_of_player(mp.match_id, mp.player_id)),
		('side_in_match', private.tdc_side_in_match(mp.match_id, mp.player_id))
	) f(fn, result);

	-- Area 3: a team's players and limit.
	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, f.fn, null, tm.id::text, f.result
	from public.tbl_teams tm
	cross join lateral (values
		('team_active_players', private.tdc_team_active_players(tm.id)::text),
		('team_limit', private.tdc_team_limit(tm.id)::text),
		('team_roster', (select string_agg(x::text, '|') from public.tdc_team_roster(tm.id) x))
	) f(fn, result);

	-- Area 7: a code's status for each thing it could belong to.
	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, 'short_code_status', null, k.kind || ',' || k.id || ',' || c.code,
		cmp.try(format('select public.tdc_short_code_status(%L, %L, %L)', k.kind, k.id, c.code))
	from (
		select 'tournament' as kind, id from public.tbl_tournaments
		union all select 'league', id from public.tbl_leagues
		union all select 'season', id from public.tbl_league_seasons
	) k
	cross join (
		select t.short_code as code from public.tbl_tournaments t where t.short_code is not null
		union select l.short_code from public.tbl_leagues l where l.short_code is not null
		union values ('ZZQQ7'), ('A'), ('TOOLONGCODE'), ('AB-')
	) c;

	-- A poster's snapshot, with and without its names and draw.
	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, 'poster_snapshot', null, c.id || ',' || f.flags, f.result
	from (select id from public.tbl_tournaments union all select id from public.tbl_league_seasons) c
	cross join lateral (values
		('ff', cmp.try(format('select private.tdc_poster_snapshot(%L, false, false)::text', c.id))),
		('tf', cmp.try(format('select private.tdc_poster_snapshot(%L, true, false)::text', c.id))),
		('tt', cmp.try(format('select private.tdc_poster_snapshot(%L, true, true)::text', c.id)))
	) f(flags, result);

	-- Area 4: a competition's status and places, a season's readiness, a
	-- league's document folder.
	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, f.fn, null, c.id::text, f.result
	from (select id from public.tbl_tournaments union all select id from public.tbl_league_seasons) c
	cross join lateral (values
		('season_venue_list', cmp.try(format('select private.tdc_season_venue_list(%L)::text', c.id))),
		('tournament_venue_list', cmp.try(format('select private.tdc_tournament_venue_list(%L)::text', c.id))),
		('tournament_play_started', cmp.try(format('select private.tdc_tournament_play_started(%L)::text', c.id))),
		('tournament_status', cmp.try(format('select private.tdc_tournament_status(%L)::text', c.id))),
		('derived_tournament_status', cmp.try(format('select private.tdc_derived_tournament_status(%L)::text', c.id))),
		('league_ready', cmp.try(format('select private.tdc_league_ready(%L)::text', c.id)))
	) f(fn, result);

	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, 'league_document_slot_free', null, x.folder, cmp.try(format('select private.tdc_league_document_slot_free(%L)::text', x.folder))
	from (select id::text as folder from public.tbl_leagues union all select 'no-such-folder') x;

	-- Area 5: every fixture's outcome and state (a league fixture's too, which
	-- a tournament function does not find), every slot's source, every pair of
	-- a tournament's fixtures, and each competition's drift and swiss lookups.
	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, f.fn, null, x.id::text, f.result
	from (select id from public.tbl_tournament_fixtures union all select id from public.tbl_league_fixtures) x
	cross join lateral (values
		('fixture_outcome', cmp.try(format('select string_agg(o::text, ''|'') from private.tdc_fixture_outcome(%L) o', x.id))),
		('fixture_finished', cmp.try(format('select private.tdc_fixture_finished(%L)::text', x.id))),
		('fixture_has_result', cmp.try(format('select private.tdc_fixture_has_result(%L)::text', x.id))),
		('fixture_void', cmp.try(format('select private.tdc_fixture_void(%L)::text', x.id)))
	) f(fn, result);

	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, 'slot_nobody', null, concat_ws(' ', s.type, s.ref), cmp.try(format('select private.tdc_slot_nobody(%L, %L)::text', s.type, s.ref))
	from (
		select home_source_type as type, home_source_ref as ref from public.tbl_tournament_fixtures
		union select away_source_type, away_source_ref from public.tbl_tournament_fixtures
		union select t.type, f.id from public.tbl_league_fixtures f, (values ('winner_of'), ('loser_of')) t(type)
	) s;

	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, 'fixture_would_loop', null::uuid, a.id || ' ' || b.id, cmp.try(format('select private.tdc_fixture_would_loop(%L, %L)::text', a.id, b.id))
	from public.tbl_tournament_fixtures a
	join public.tbl_tournament_fixtures b on b.tournament_id = a.tournament_id
	union all
	select v_label, 'fixture_would_loop', null::uuid, a.id || ' ' || a.id, cmp.try(format('select private.tdc_fixture_would_loop(%L, %L)::text', a.id, a.id))
	from public.tbl_league_fixtures a;

	-- The swiss search is given an even list, as its callers give it (an odd
	-- one tries every pairing before it fails).
	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, f.fn, null, c.id::text, f.result
	from (select id from public.tbl_tournaments union all select id from public.tbl_league_seasons) c
	cross join lateral (select (array_agg(e.id order by e.seed nulls last, e.id))[1 : 2 * (count(*) / 2)] as list
		from public.tbl_tournament_entrants e where e.tournament_id = c.id and e.status <> 'withdrawn') l
	cross join lateral (values
		('draw_drift', cmp.try(format('select string_agg(d::text, ''|'') from private.tdc_draw_drift(%L) d', c.id))),
		('swiss_rounds', cmp.try(format('select private.tdc_swiss_rounds(%L)::text', c.id))),
		('swiss_search', cmp.try(format('select private.tdc_swiss_search(%L, %L)::text', c.id, l.list)))
	) f(fn, result);

	-- Area 6: a league season's standings, finished and live, and its public
	-- table (neither asks who is signed in).
	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, f.fn, null, c.id::text, f.result
	from (select id from public.tbl_tournaments union all select id from public.tbl_league_seasons) c
	cross join lateral (values
		('league_standings', cmp.try(format('select public.tdc_league_standings(%L, false)::text', c.id))),
		('league_standings_live', cmp.try(format('select public.tdc_league_standings(%L, true)::text', c.id))),
		('public_league_standings', cmp.try(format('select public.tdc_public_league_standings(%L)::text', c.id)))
	) f(fn, result);

	-- Every player's profile, as one account (it differs by viewer only in
	-- "is_me", which each account's own call above covers).
	perform set_config('request.jwt.claims',
		json_build_object('sub', (select min(id::text)::uuid from auth.users), 'role', 'authenticated')::text, true);
	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, 'player_profile', null, p.id::text, cmp.try(format('select public.tdc_player_profile(%L)::text', p.id))
	from public.tbl_players p;
	perform set_config('request.jwt.claims', '', true);
end;
$cmp$;

-- ─── The differences (once both runs are in) ───
with b as (select * from cmp.reads where label = 'before'),
a as (select * from cmp.reads where label = 'after')
select coalesce(b.fn, a.fn) as fn, coalesce(b.uid, a.uid) as uid, coalesce(b.args, a.args) as args,
	b.result as before, a.result as after
from b
full join a on a.fn = b.fn and a.uid is not distinct from b.uid and a.args = b.args
where :'label' = 'after'
	and (a.fn is null or b.fn is null or a.result is distinct from b.result)
order by 1, 3, 2
limit 50;

select count(*) || ' differences' as result
from (
	(select fn, uid, args, result from cmp.reads where label = 'before'
		except select fn, uid, args, result from cmp.reads where label = 'after')
	union all
	(select fn, uid, args, result from cmp.reads where label = 'after'
		except select fn, uid, args, result from cmp.reads where label = 'before')
) d
having :'label' = 'after';

select fn, count(*) as answers, count(distinct uid) as accounts
from cmp.reads where label = :'label'
group by fn order by fn;
