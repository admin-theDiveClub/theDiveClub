-- A tournament's status runs its life, and the draw locks when the first
-- round is started (migration 20261210131229, UV 10 Dec).
--
--   made: Open for entries; confirmations make no draw
--   the draw filled: Ready to start; it still shuffles; new seeds make the
--     draft draw again
--   Ready to start held by hand: the director starts round 1, nobody is told,
--     players cannot score, the director can
--   Running by hand: the held players are told, once each; players score
--   started: shuffle, moving or placing a player, clearing the draw and the
--     format are refused; a walkover is a result and stands; a winner onto
--     the place their match feeds is not a change
--   Clear to start: the draw as it was when play started, a played match
--     kept off it, unplayed ones deleted and recorded, results undone,
--     Ready to start again (Automatic)
--   Finished: nobody scores or sets a score; Automatic opens it again
begin;
\ir _helpers.psql
select plan(42);

select tests.create_user('Life Dee') as dee \gset
select tests.create_user('Life Stranger') as stranger \gset
select tests.create_user('Life Ann') as ann \gset
select tests.create_user('Life Bob') as bob \gset
select tests.create_user('Life Cat') as cat \gset
select tests.create_user('Life Dan') as dan \gset

-- ─── Made: Open for entries ───

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Life Cup', tests.rules()) as t \gset
select tests.sign_out();
select is(private.tdc_tournament_status(:'t'), 'open', 'a new tournament is Open for entries');

select tests.sign_in(:'dee');
select public.tdc_add_entrant(:'t', tests.player_of(u), 'confirmed') from unnest(array[:'ann', :'bob', :'cat', :'dan']::uuid[]) u;
select entrant_id as ea from public.tdc_tournament_entrants(:'t') where player_id = tests.player_of(:'ann') \gset
select entrant_id as eb from public.tdc_tournament_entrants(:'t') where player_id = tests.player_of(:'bob') \gset
select entrant_id as ec from public.tdc_tournament_entrants(:'t') where player_id = tests.player_of(:'cat') \gset
select entrant_id as ed from public.tdc_tournament_entrants(:'t') where player_id = tests.player_of(:'dan') \gset
select tests.sign_out();
select is((select count(*)::int from public.tbl_tournament_fixtures where tournament_id = :'t'), 0, 'four confirmed: no draw makes itself');
select is(private.tdc_tournament_status(:'t'), 'open', 'and it is still Open for entries');

-- ─── The draw filled: Ready to start ───

select tests.sign_in(:'dee');
select public.tdc_generate_draw(:'t', true);
select tests.sign_out();
select is(private.tdc_tournament_status(:'t'), 'ready', 'the draw filled: Ready to start');

select tests.sign_in(:'dee');
select lives_ok(format($$ select public.tdc_shuffle_draw(%L, true) $$, :'t'), 'Ready to start: the draw still shuffles');
select public.tdc_set_seeds(:'t', array[:'ed', :'ec', :'eb', :'ea']::uuid[]);
select tests.sign_out();
select is((select count(*)::int from public.tbl_tournament_fixtures where tournament_id = :'t' and bracket = 'main'), 3,
	'new seeds make the draft draw again, never take it away');
select is((select home_entrant_id from public.tbl_tournament_fixtures where tournament_id = :'t' and bracket = 'main' and round = 1 and position = 1),
	:'ed'::uuid, 'by the new seeds: Dan at the top');

select id as f1 from public.tbl_tournament_fixtures where tournament_id = :'t' and bracket = 'main' and round = 1 and position = 1 \gset
select id as f2 from public.tbl_tournament_fixtures where tournament_id = :'t' and bracket = 'main' and round = 1 and position = 2 \gset
select id as fin, case when home_source_ref = :'f1' then 'home' else 'away' end as fin_side
	from public.tbl_tournament_fixtures where tournament_id = :'t' and bracket = 'main' and round = 2 \gset
select string_agg(coalesce(home_entrant_id::text, '-') || ':' || coalesce(away_entrant_id::text, '-'), ',' order by bracket, round, position) as layout
	from public.tbl_tournament_fixtures where tournament_id = :'t' \gset

-- ─── Ready to start held by hand ───

select tests.sign_in(:'dee');
select public.tdc_update_tournament(:'t', p_status => 'ready');
select public.tdc_create_fixture_match(:'f1') as m1 \gset
select public.tdc_create_fixture_match(:'f2') as m2 \gset
select tests.sign_out();
select is(private.tdc_tournament_status(:'t'), 'ready', 'held at Ready to start: the director starts the first round');
select is((select count(*)::int from public.tbl_notifications where kind = 'match_ready' and match_id in (:'m1', :'m2')), 0,
	'and nobody is told');

select tests.sign_in(:'dan');
select is(public.tdc_may_edit_match(:'m1'), false, 'held at Ready to start: a player may not score');
select is(public.tdc_score_entry_note(:'m1'), 'Scores open once the tournament is running.', 'the match page says why');
select throws_like(format($$ select public.tdc_record_frame(%L, 1, '{"winner_side": "home", "result_event": "win"}') $$, :'m1'),
	'%', 'and is refused');
select tests.sign_in(:'dee');
select is(public.tdc_may_edit_match(:'m1'), true, 'the director may');

-- ─── Running: the held players are told, once each ───

select public.tdc_update_tournament(:'t', p_status => 'in_progress');
select tests.sign_out();
select is((select count(*)::int from public.tbl_notifications where kind = 'match_ready' and match_id in (:'m1', :'m2')), 4,
	'set to Running: the four players are told their matches');
select tests.sign_in(:'dee');
select public.tdc_update_tournament(:'t', p_status => 'ready');
select public.tdc_update_tournament(:'t', p_auto_status => true);
select tests.sign_out();
select is((select count(*)::int from public.tbl_notifications where kind = 'match_ready' and match_id in (:'m1', :'m2')), 4,
	'held again, then Automatic: nobody is told twice');
select is(private.tdc_tournament_status(:'t'), 'in_progress', 'Automatic: Running, a round being started');

select tests.sign_in(:'dan');
select is(public.tdc_may_edit_match(:'m1'), true, 'Running: the player may score');
select public.tdc_record_frame(:'m1', 1, '{"winner_side": "home", "result_event": "win"}');

-- ─── Started: the draw is locked ───

select tests.sign_in(:'dee');
select throws_ok(format($$ select public.tdc_shuffle_draw(%L, true) $$, :'t'),
	'P0001', 'The first round has started, so the draw is locked. Clear to start, on Run the draw, puts it back as it was.',
	'started: the draw does not shuffle');
select throws_ok(format($$ select public.tdc_swap_fixture_player(%L, 'home', %L, p_apply => true) $$, :'f2', :'ea'),
	'P0001', 'The first round has started, so the draw is locked. Clear to start, on Run the draw, puts it back as it was.',
	'nor is a player moved');
select throws_ok(format($$ select public.tdc_set_fixture(p_fixture_id => %L, p_home_entrant_id => %L) $$, :'fin', :'eb'),
	'P0001', 'The first round has started, so the draw is locked. Clear to start, on Run the draw, puts it back as it was.',
	'nor placed');
select throws_ok(format($$ select public.tdc_clear_draw(%L, true) $$, :'t'),
	'P0001', 'The first round has started, so the draw is locked. Clear to start, on Run the draw, puts it back as it was.',
	'nor is the draw cleared');
select throws_ok(format($$ select public.tdc_update_tournament(%L, p_format => 'double_elimination') $$, :'t'),
	'P0001', 'The draw is filled, so the format is fixed. Clear the draw first to change it.',
	'and the format is fixed');
select lives_ok(format($$ select public.tdc_move_through(%L, %L, %L, 'home') $$, :'fin', :'fin_side', :'f1'),
	'a winner onto the place their match feeds is not a change of the draw');
select lives_ok(format($$ select public.tdc_set_fixture(p_fixture_id => %L, p_advanced_entrant_id => (select home_entrant_id from public.tbl_tournament_fixtures where id = %L), p_advance_reason => 'walkover') $$, :'f2', :'f2'),
	'a walkover is a result, and stands');
select public.tdc_resolve_draw(:'t');   -- as the page does after every write: the winner into the final

-- ─── Clear to start ───

select tests.sign_in(:'stranger');
select throws_ok(format($$ select public.tdc_reset_draw(%L) $$, :'t'),
	'P0001', 'Only the people running this tournament can clear its draw.', 'a stranger cannot clear it to start');
select tests.sign_in(:'dee');
select public.tdc_reset_draw(:'t') as r \gset
select tests.sign_out();
select is(:'r'::jsonb, '{"matches_deleted": 0, "matches_kept": 1, "awards_cleared": 1, "places_emptied": 1, "fixtures_removed": 0}'::jsonb,
	'Clear to start: the played match kept, the walkover and the place it filled undone');
select ok(exists (select 1 from public.tbl_matches where id = :'m1')
		and not exists (select 1 from public.tbl_tournament_fixtures where match_id = :'m1'),
	'the played match is kept, off the draw');
select is((select string_agg(coalesce(home_entrant_id::text, '-') || ':' || coalesce(away_entrant_id::text, '-'), ',' order by bracket, round, position)
		from public.tbl_tournament_fixtures where tournament_id = :'t'), :'layout',
	'the draw is as it was when play started');
select is(private.tdc_tournament_status(:'t'), 'ready', 'Automatic: Ready to start again');

select tests.sign_in(:'dee');
select public.tdc_create_fixture_match(:'f1');
select public.tdc_create_fixture_match(:'f2');
select public.tdc_reset_draw(:'t') as r2 \gset
select tests.sign_out();
select is((:'r2'::jsonb ->> 'matches_deleted')::int, 2, 'started again and cleared again: the two unplayed matches are deleted');
select is((select count(*)::int from public.tbl_deleted_matches where summary like '%the draw cleared to start%'), 2, 'and recorded');

select tests.sign_in(:'dee');
select throws_ok(format($$ select public.tdc_reset_draw(%L) $$, :'t'),
	'P0001', 'Nothing has started yet, so the draw is as it was at the start.', 'with nothing started there is nothing to clear');
select lives_ok(format($$ select public.tdc_shuffle_draw(%L, true) $$, :'t'), 'cleared to start: the draw shuffles again');

-- ─── Finished ───

select public.tdc_create_fixture_match(:'f1') as m3 \gset
select public.tdc_create_fixture_match(:'f2');
select public.tdc_update_tournament(:'t', p_status => 'complete');
select is(public.tdc_may_edit_match(:'m3'), false, 'Finished: not even the director scores');
select throws_like(format($$ select public.tdc_set_match_override(%L, 1, 0, 'Entered on the draw', 'final') $$, :'m3'),
	'%', 'nor sets a score by hand');
select tests.sign_out();
select tests.sign_in((select p.user_id from public.tbl_players p where p.id = (select home_player_id from public.tbl_matches where id = :'m3')));
select is(public.tdc_may_edit_match(:'m3'), false, 'and nor does a player');
select is(public.tdc_score_entry_note(:'m3'), 'This tournament is finished, so its scores are locked.', 'and is told why');
select tests.sign_in(:'dee');
select public.tdc_update_tournament(:'t', p_auto_status => true);
select is(public.tdc_may_edit_match(:'m3'), true, 'Automatic again: Running, its scores open');
select tests.sign_out();

-- ─── Who may call what ───

select is(has_function_privilege('authenticated', 'private.tdc_draw_must_be_open(uuid)', 'execute'), false, 'the lock check is not callable by a signed-in user');
select is(has_function_privilege('authenticated', 'private.tdc_tournament_lets_score(uuid)', 'execute'), false, 'nor the scoring rule');
select is(has_function_privilege('authenticated', 'private.tdc_tell_held_matches(uuid)', 'execute'), false, 'nor telling the held players');
select is(has_function_privilege('anon', 'public.tdc_reset_draw(uuid)', 'execute'), false, 'Clear to start is not callable signed out');

select * from finish();
rollback;
