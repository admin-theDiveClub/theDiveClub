-- A tournament's Settings tab (migration 20261105130239).
--
-- UV, 5 Nov: a rule changed afterwards reaches every match not yet started,
-- as a league's does; since 9 Dec a match under way too (UV; 20261209121219,
-- tested whole in 163). Maximum entrants can go back to no limit.
begin;
\ir _helpers.psql
select plan(9);

select tests.create_user('Set Dee') as dee \gset
select tests.create_user('Set P1') as p1 \gset
select tests.create_user('Set P2') as p2 \gset
select tests.create_user('Set P3') as p3 \gset
select tests.create_user('Set P4') as p4 \gset

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Set Draw', tests.rules(), p_max_entrants => 16) as t \gset
select public.tdc_update_tournament(:'t', p_progression => 'automatic', p_create_matches => 'manual');
select public.tdc_add_entrant(:'t', tests.player_of(u), 'confirmed')
	from unnest(array[:'p1', :'p2', :'p3', :'p4']::uuid[]) u;
select public.tdc_generate_draw(:'t', p_replace => true);  -- made by seed over the draw that made itself (20261128155859)
select public.tdc_resolve_draw(:'t');
-- Start round, as the director does: no match starts by itself (20261128155859).
select public.tdc_create_fixture_match(f.id) from public.tbl_tournament_fixtures f
	where f.tournament_id = :'t' and f.round = 1 and f.home_entrant_id is not null
		and f.away_entrant_id is not null and f.match_id is null and f.advanced_entrant_id is null
	order by f.position;
select tests.sign_out();

-- Two first-round matches, each started with the tournament's race to 5.
select f.match_id as played from public.tbl_tournament_fixtures f
	where f.tournament_id = :'t' and f.round = 1 and f.position = 1 \gset
select f.match_id as fresh from public.tbl_tournament_fixtures f
	where f.tournament_id = :'t' and f.round = 1 and f.position = 2 \gset
select is((select count(*)::integer from public.tbl_matches where id in (:'played', :'fresh')), 2, 'both first-round matches exist');

-- One of them has a frame in.
select m.home_player_id as home from public.tbl_matches m where m.id = :'played' \gset
select tests.sign_in((select user_id from public.tbl_players where id = :'home'));
select public.tdc_record_frame(:'played', 1, '{"winner_side": "home", "result_event": "win"}');
select tests.sign_out();

-- A player cannot change the rules.
select tests.sign_in(:'p1');
select throws_ok(format($$ select public.tdc_update_tournament(%L, p_rules => %L) $$, :'t', tests.rules('{"win_condition_target": 7}')),
	'P0001', 'Only the people running this tournament can change it.', 'a player cannot change the tournament');
select tests.sign_out();

-- The director changes them: both follow, the played one too since 9 Dec.
select tests.sign_in(:'dee');
select public.tdc_update_tournament(:'t', p_rules => tests.rules('{"win_condition_target": 7}')) as r \gset
select tests.sign_out();
select is((:'r'::jsonb ->> 'matches_updated')::integer, 2, 'both matches took the new rules');
select is((:'r'::jsonb ->> 'matches_kept')::integer, 0, 'none kept its own');
select is((select (rules ->> 'win_condition_target')::integer from public.tbl_matches where id = :'fresh'), 7, 'the unstarted match is now a race to 7');
select is((select (rules ->> 'win_condition_target')::integer from public.tbl_matches where id = :'played'), 7, 'the match with a frame is a race to 7 too');

-- A change that is not a rule change says nothing was re-frozen.
select tests.sign_in(:'dee');
select public.tdc_update_tournament(:'t', p_name => 'Set Draw Renamed') as r2 \gset
select tests.sign_out();
select is((:'r2'::jsonb ->> 'matches_updated')::integer, 0, 'a rename touches no match');

-- Maximum entrants back to no limit.
select tests.sign_in(:'dee');
select public.tdc_update_tournament(:'t', p_clear_max_entrants => true);
select tests.sign_out();
select is((select max_entrants from public.tbl_tournaments where id = :'t'), null, 'the maximum is cleared');
select is((select name from public.tbl_tournaments where id = :'t'), 'Set Draw Renamed', 'and nothing else moved');

select * from finish();
rollback;
