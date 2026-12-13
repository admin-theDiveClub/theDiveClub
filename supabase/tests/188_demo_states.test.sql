-- The demo's four states (20261213170000; docs/design/home-cue-sports.md §5, step 8):
--
--   a match, a team match, a tournament and a league, each at each state, made by
--   somebody with no venue, with the right amount filled in
--   outside a demo it makes nothing, and nothing it made is kept
begin;
\ir _helpers.psql
select plan(21);

select tests.create_user('Ds Dee') as dee \gset
select tests.player_of(:'dee') as pdee \gset
select count(*) as players from public.tbl_players \gset

-- One question after a demo made at a state: p_ask is the function, its %s the id made
create function tests.demo_at(p_what text, p_state text, p_ask text, p_arg text, p_rules jsonb, p_home uuid[] default '{}')
returns jsonb language plpgsql as $$
declare
	v_made jsonb := jsonb_build_object('n', 1, 'fn', 'tdc_demo_make', 'args', jsonb_build_object('p_what', p_what, 'p_state', p_state, 'p_rules', p_rules, 'p_home', p_home));
	v_got  jsonb := public.tdc_demo('[]', jsonb_build_array(v_made));
begin
	if v_got #> '{answers,0,error}' is not null then return v_got #> '{answers,0}'; end if;
	return public.tdc_demo(jsonb_build_array(v_made), jsonb_build_array(jsonb_build_object('n', 2, 'fn', p_ask, 'args', jsonb_build_object(p_arg, v_got #>> '{answers,0,data}')))) #> '{answers,0}';
end;
$$;
create function tests.demo_frames(p_what text, p_state text, p_rules jsonb, p_home uuid[] default '{}')
returns text language plpgsql as $$
declare
	v_made jsonb := jsonb_build_object('n', 1, 'fn', 'tdc_demo_make', 'args', jsonb_build_object('p_what', p_what, 'p_state', p_state, 'p_rules', p_rules, 'p_home', p_home));
	v_got  jsonb := public.tdc_demo('[]', jsonb_build_array(v_made));
	v_rows jsonb;
begin
	if v_got #> '{answers,0,error}' is not null then return v_got #>> '{answers,0,error,message}'; end if;
	v_rows := public.tdc_demo(jsonb_build_array(v_made), jsonb_build_array(jsonb_build_object('n', 2, 'read', jsonb_build_object('table', 'tbl_frames', 'cols', '["winner_side"]'::jsonb,
		'where', jsonb_build_array(jsonb_build_object('col', 'match_id', 'eq', v_got #>> '{answers,0,data}')))))) #> '{answers,0,data}';
	return (select count(*) filter (where x->>'winner_side' = 'home') || ' ' || count(*) filter (where x->>'winner_side' = 'away') || ' of ' || count(*) from jsonb_array_elements(v_rows) x);
end;
$$;
grant execute on function tests.demo_at(text, text, text, text, jsonb, uuid[]), tests.demo_frames(text, text, jsonb, uuid[]) to authenticated;
select tests.sign_in(:'dee');

-- ─── Matches ───
select is(tests.demo_frames('singles', 'blank', tests.rules('{"win_condition_target": 5}'), array[:'pdee'::uuid]), '0 0 of 0', 'a match, blank');
select is(tests.demo_frames('singles', 'running', tests.rules('{"win_condition_target": 5}'), array[:'pdee'::uuid]), '3 2 of 5', 'running: part of it played');
select is(tests.demo_frames('doubles', 'completed', tests.rules('{"win_condition_target": 5}')), '5 3 of 8', 'completed: every frame of it, doubles, with nobody chosen');
select is(tests.demo_frames('team', 'blank', tests.rules(), array[:'pdee'::uuid]), '0 0 of 0', 'a team match with one player');
select is(tests.demo_frames('team', 'players', tests.rules(), array[:'pdee'::uuid]), '0 0 of 9', 'its players in: three a side');
select is(tests.demo_frames('team', 'running', tests.rules(), array[:'pdee'::uuid]), '2 1 of 9', 'part played');
select is(tests.demo_frames('team', 'completed', tests.rules(), array[:'pdee'::uuid]), '6 3 of 9', 'all played');

-- ─── A tournament ───
select is(tests.demo_at('tournament', 'blank', 'tdc_tournament_entrants', 'p_tournament_id', tests.rules()) -> 'data', '[]'::jsonb, 'a tournament, blank');
select is((select count(*) filter (where x->>'status' = 'confirmed') || ' ' || count(*) filter (where x->>'status' = 'interested') from jsonb_array_elements(tests.demo_at('tournament', 'players', 'tdc_tournament_entrants', 'p_tournament_id', tests.rules()) -> 'data') x), '6 5', 'at its players: some confirmed, some not');
select is(jsonb_array_length(tests.demo_at('tournament', 'running', 'tdc_tournament_draw', 'p_tournament_id', tests.rules()) -> 'data'), 7, 'running: its draw');
select is((select count(*) from jsonb_array_elements(tests.demo_at('tournament', 'running', 'tdc_tournament_draw', 'p_tournament_id', tests.rules()) -> 'data') x where x->>'round' = '1' and x->>'match_id' is not null), 3::bigint, 'three of its first matches made, one left to start');
select is(tests.demo_at('tournament', 'running', 'tdc_tournament_status', 'p_tournament_id', tests.rules()) #>> '{data,0,status}', 'in_progress', 'and it says it is running');
select is((select count(*) from jsonb_array_elements(tests.demo_at('tournament', 'completed', 'tdc_tournament_draw', 'p_tournament_id', tests.rules()) -> 'data') x where x->>'match_id' is not null), 7::bigint, 'completed: every match');
select is(tests.demo_at('tournament', 'completed', 'tdc_tournament_status', 'p_tournament_id', tests.rules()) #>> '{data,0,status}', 'complete', 'and it says so');

-- ─── A league ───
select is((tests.demo_at('league', 'blank', 'tdc_competition_view', 'p_competition_id', tests.rules('{"team_size": 1}')) #>> '{data,competition,name}') is not null, true, 'a league, by somebody with no venue');
select is(jsonb_array_length(tests.demo_at('league', 'players', 'tdc_league_season_entrants', 'p_league_season_id', tests.rules('{"team_size": 1}')) -> 'data'), 9, 'at its players');
select is((select count(*) filter (where x->>'match_id' is not null) || ' of ' || count(*) from jsonb_array_elements(tests.demo_at('league', 'running', 'tdc_league_fixtures', 'p_league_season_id', tests.rules('{"team_size": 1}')) -> 'data') x), '8 of 15', 'running: two nights and part of the third');
select is((select count(*) filter (where x->>'match_id' is not null) || ' of ' || count(*) from jsonb_array_elements(tests.demo_at('league', 'completed', 'tdc_league_fixtures', 'p_league_season_id', tests.rules('{"team_size": 1}')) -> 'data') x), '15 of 15', 'completed: all of it');

-- ─── Nothing else ───
select throws_ok(format($$ select public.tdc_demo_make('tournament', 'blank', %L) $$, tests.rules()), 'P0001', 'TDC (Error): this makes a demo, and nothing else.', 'outside a demo it makes nothing');
select ok(not has_function_privilege('anon', 'public.tdc_demo_make(text, text, jsonb, text, uuid[], uuid[], text, text)', 'execute'), 'nobody signed out may ask');
select tests.sign_out();
select is((select count(*) from public.tbl_players), :players::bigint, 'and no made-up player is left');

select * from finish();
rollback;
