-- League fixtures by hand (migration 20261130130417, UV 30 Nov).
--
--   only whoever runs the league may change or swap
--   another round: the fixture goes to the end of that round
--   no match: who plays just changes
--   a match with nothing played: taken off (kept) and the change made, and
--     the function says so; pending frames (lineups locked) are not play
--   a match with a frame played: refused, and nothing changes
--   swap: one side of one fixture for one side of another, same round only,
--     never a player against themselves
--   a date change leaves the match on
begin;
\ir _helpers.psql
select plan(20);

select tests.create_user('Edit LD') as dee \gset
select tests.create_user('Edit A1') as a1 \gset
select tests.create_user('Edit A2') as a2 \gset
select tests.create_user('Edit B1') as b1 \gset
select tests.create_user('Edit B2') as b2 \gset
select tests.create_user('Edit C1') as c1 \gset
select tests.create_user('Edit C2') as c2 \gset
select tests.create_user('Edit D1') as d1 \gset
select tests.create_user('Edit D2') as d2 \gset

select tests.sign_in(:'dee');
select public.tdc_create_league('Edit League', tests.rules('{"team_size": 2}')) as league \gset
select public.tdc_create_league_season(:'league', 'Spring') as season \gset
select public.tdc_create_team(:'season', 'Alpha') as ta \gset
select public.tdc_create_team(:'season', 'Bravo') as tb \gset
select public.tdc_create_team(:'season', 'Charlie') as tc \gset
select public.tdc_create_team(:'season', 'Delta') as td \gset
select public.tdc_add_league_entrant(:'season', tests.player_of(:'a1'), :'ta', true);
select public.tdc_add_league_entrant(:'season', tests.player_of(:'a2'), :'ta');
select public.tdc_add_league_entrant(:'season', tests.player_of(:'b1'), :'tb', true);
select public.tdc_add_league_entrant(:'season', tests.player_of(:'b2'), :'tb');
select public.tdc_add_league_entrant(:'season', tests.player_of(:'c1'), :'tc', true);
select public.tdc_add_league_entrant(:'season', tests.player_of(:'c2'), :'tc');
select public.tdc_add_league_entrant(:'season', tests.player_of(:'d1'), :'td', true);
select public.tdc_add_league_entrant(:'season', tests.player_of(:'d2'), :'td');
select public.tdc_generate_league_fixtures(:'season', 1);

-- Round 1 set by hand to Alpha v Bravo (fa) and Charlie v Delta (fb).
select id as fa from public.tbl_league_fixtures where league_season_id = :'season' and round = 1 and position = 1 \gset
select id as fb from public.tbl_league_fixtures where league_season_id = :'season' and round = 1 and position = 2 \gset
select id as fr2 from public.tbl_league_fixtures where league_season_id = :'season' and round = 2 and position = 1 \gset
select public.tdc_set_league_fixture(:'fa', p_home_team_id => :'ta', p_away_team_id => :'tb');
select public.tdc_set_league_fixture(:'fb', p_home_team_id => :'tc', p_away_team_id => :'td');
select tests.sign_out();

-- ─── Who may ───
select tests.sign_in(:'a1');
select throws_ok(format($$ select public.tdc_set_league_fixture(%L, p_round => 2) $$, :'fa'),
	'P0001', 'Only the people running this league can change a fixture.', 'a captain cannot change a fixture');
select throws_ok(format($$ select public.tdc_swap_league_fixture_sides(%L, 'home', %L, 'home') $$, :'fa', :'fb'),
	'P0001', 'Only the people running this league can change a fixture.', 'a captain cannot swap');
select tests.sign_out();

-- ─── The round ───
select tests.sign_in(:'dee');
select is(public.tdc_set_league_fixture(:'fa', p_round => 2), false, 'moving to another round takes no match off');
select is((select array[round, position] from public.tbl_league_fixtures where id = :'fa'), array[2, 3],
	'moved to round 2, it goes after round 2''s two fixtures');
select public.tdc_set_league_fixture(:'fa', p_round => 1);
select is((select round from public.tbl_league_fixtures where id = :'fa'), 1, 'and back to round 1');

-- ─── Swap, a match with nothing played ───
select public.tdc_create_league_match(:'fa') as ma \gset
select is(public.tdc_swap_league_fixture_sides(:'fa', 'home', :'fb', 'away'), 1,
	'a swap with an unplayed match on one fixture says one match was taken off');
select is((select array[home_team_id, away_team_id] from public.tbl_league_fixtures where id = :'fa'),
	array[:'td'::uuid, :'tb'::uuid], 'the first fixture now has Delta at home');
select is((select array[home_team_id, away_team_id] from public.tbl_league_fixtures where id = :'fb'),
	array[:'tc'::uuid, :'ta'::uuid], 'and the second Alpha away');
select ok((select match_id is null from public.tbl_league_fixtures where id = :'fa'), 'the match is off the fixture');
select ok(exists (select 1 from public.tbl_matches where id = :'ma'), 'and kept');

select throws_ok(format($$ select public.tdc_swap_league_fixture_sides(%L, 'home', %L, 'home') $$, :'fa', :'fr2'),
	'P0001', 'Both fixtures have to be in the same round to swap.', 'a swap across rounds is refused');
-- fa is Delta v Bravo; fb made Bravo v Alpha. Bravo for Bravo is nothing to
-- swap, and fa's away for fb's away would leave fb Bravo v Bravo.
select public.tdc_set_league_fixture(:'fb', p_home_team_id => :'tb');
select throws_ok(format($$ select public.tdc_swap_league_fixture_sides(%L, 'away', %L, 'home') $$, :'fa', :'fb'),
	'P0001', 'That is the same player in both fixtures, so there is nothing to swap.', 'the same player both sides is refused');
select throws_ok(format($$ select public.tdc_swap_league_fixture_sides(%L, 'away', %L, 'away') $$, :'fa', :'fb'),
	'P0001', 'That swap would have a player playing themselves.', 'a swap that pits a player against themselves is refused');

-- ─── Edit, a match with lineups locked but nothing played ───
select public.tdc_set_league_fixture(:'fb', p_home_team_id => :'tc', p_away_team_id => :'ta');
select public.tdc_create_league_match(:'fb') as mb \gset
select public.tdc_set_match_squad(:'mb', tests.player_of(:'c1'));
select public.tdc_set_match_squad(:'mb', tests.player_of(:'c2'));
select public.tdc_set_lineup_slot(:'mb', 1, tests.player_of(:'c1'), 'home');
select public.tdc_set_lineup_slot(:'mb', 2, tests.player_of(:'c2'), 'home');
select public.tdc_lock_lineup(:'mb', 'home');
select public.tdc_set_match_squad(:'mb', tests.player_of(:'a1'));
select public.tdc_set_match_squad(:'mb', tests.player_of(:'a2'));
select public.tdc_set_lineup_slot(:'mb', 1, tests.player_of(:'a1'), 'away');
select public.tdc_set_lineup_slot(:'mb', 2, tests.player_of(:'a2'), 'away');
select public.tdc_lock_lineup(:'mb', 'away');

select is(public.tdc_set_league_fixture(:'fb', p_scheduled_at => '2027-01-08 19:30+02'), false,
	'a date change leaves the match on');
select is((select match_id from public.tbl_league_fixtures where id = :'fb'), :'mb'::uuid, 'still on');

-- ─── A frame played ───
select public.tdc_record_frame(:'mb', 1, '{"status": "complete", "winner_side": "home", "result_event": "win"}'::jsonb);
select throws_ok(format($$ select public.tdc_set_league_fixture(%L, p_away_team_id => %L) $$, :'fb', :'tb'),
	'P0001', 'This match has been played (frames or a score are on it), so who plays cannot change. Reset the night first if it has to.',
	'a played match refuses a change of who plays');
select throws_ok(format($$ select public.tdc_swap_league_fixture_sides(%L, 'home', %L, 'home') $$, :'fa', :'fb'),
	'P0001', 'This match has been played (frames or a score are on it), so who plays cannot change. Reset the night first if it has to.',
	'and a swap with it');
select is((select array[home_team_id, away_team_id]::text || match_id::text from public.tbl_league_fixtures where id = :'fb'),
	array[:'tc'::uuid, :'ta'::uuid]::text || :'mb', 'nothing changed');

-- ─── Both lineups locked, nothing played: pending frames are not play ───
-- fa is Delta v Bravo.
select public.tdc_create_league_match(:'fa') as ma2 \gset
select public.tdc_set_match_squad(:'ma2', tests.player_of(:'d1'));
select public.tdc_set_match_squad(:'ma2', tests.player_of(:'d2'));
select public.tdc_set_lineup_slot(:'ma2', 1, tests.player_of(:'d1'), 'home');
select public.tdc_set_lineup_slot(:'ma2', 2, tests.player_of(:'d2'), 'home');
select public.tdc_lock_lineup(:'ma2', 'home');
select public.tdc_set_match_squad(:'ma2', tests.player_of(:'b1'));
select public.tdc_set_match_squad(:'ma2', tests.player_of(:'b2'));
select public.tdc_set_lineup_slot(:'ma2', 1, tests.player_of(:'b1'), 'away');
select public.tdc_set_lineup_slot(:'ma2', 2, tests.player_of(:'b2'), 'away');
select public.tdc_lock_lineup(:'ma2', 'away');
select is(public.tdc_set_league_fixture(:'fa', p_away_team_id => :'ta'), true,
	'locked lineups and nothing played: the match is taken off and the change made, and it says so');
select is((select array[home_team_id, away_team_id]::text || coalesce(match_id::text, 'none') from public.tbl_league_fixtures where id = :'fa'),
	array[:'td'::uuid, :'ta'::uuid]::text || 'none', 'Delta v Alpha, no match');

select tests.sign_out();
select * from finish();
rollback;
