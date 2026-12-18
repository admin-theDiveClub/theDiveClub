-- A snooker frame's points (migration 20261218195807_snooker_frame_points):
-- each player's total, typed by hand, both or neither, the winner with more;
-- snooker's alone; a write without them leaves none.
begin;
\ir _helpers.psql
select plan(13);

select tests.create_user('Snooker Alice') as alice \gset
select tests.create_user('Snooker Bob') as bob \gset
select tests.player_of(:'bob') as bob_p \gset

select tests.sign_in(:'alice');

select public.tdc_create_match(:'bob_p', tests.rules4('{"sport": "snooker", "discipline": "snooker"}')) as m \gset

-- ─── A frame with its points ───
select lives_ok(format($$ select public.tdc_record_frame(%L, 1, '{"winner_side": "home", "result_event": "win", "home_points": 72, "away_points": 31}') $$, :'m'),
	'a frame keeps its two totals');
select is((select home_points || '–' || away_points from public.tbl_frames where match_id = :'m' and frame_no = 1), '72–31', 'kept on the frame');
select lives_ok(format($$ select public.tdc_record_frame(%L, 2, '{"winner_side": "away", "result_event": "win"}') $$, :'m'),
	'a frame without its points is as good');
select is((select home_points is null and away_points is null from public.tbl_frames where match_id = :'m' and frame_no = 2), true, 'and has none');

-- ─── What is refused ───
select throws_ok(format($$ select public.tdc_record_frame(%L, 2, '{"winner_side": "away", "result_event": "win", "home_points": 40, "away_points": 40}') $$, :'m'),
	'P0001', 'The winner of a frame has more points.', 'a level frame: never drawn');
select throws_ok(format($$ select public.tdc_record_frame(%L, 2, '{"winner_side": "away", "result_event": "win", "home_points": 60, "away_points": 12}') $$, :'m'),
	'P0001', 'The winner of a frame has more points.', 'nor the loser with more');
select throws_ok(format($$ select public.tdc_record_frame(%L, 2, '{"winner_side": "away", "result_event": "win", "away_points": 64}') $$, :'m'),
	'P0001', 'Both players'' points, or neither.', 'one total alone');
select throws_ok(format($$ select public.tdc_record_frame(%L, 2, '{"winner_side": "away", "result_event": "win", "home_points": 0, "away_points": 201}') $$, :'m'),
	'P0001', 'A frame''s points are from 0 to 200.', 'no more than 200');
select throws_ok(format($$ select public.tdc_record_frame(%L, 2, '{"winner_side": "away", "result_event": "default", "home_points": 0, "away_points": 1}') $$, :'m'),
	'P0001', 'TDC (Error): only a frame played to its end keeps its points.', 'a walkover has none');
select throws_ok(format($$ select public.tdc_record_frame(%L, 2, '{"status": "abandoned", "home_points": 10, "away_points": 1}') $$, :'m'),
	'P0001', 'TDC (Error): only a frame played to its end keeps its points.', 'nor an abandoned frame');

-- ─── Snooker's alone ───
select public.tdc_create_match(:'bob_p', tests.rules4()) as pool \gset
select throws_ok(format($$ select public.tdc_record_frame(%L, 1, '{"winner_side": "home", "result_event": "win", "home_points": 1, "away_points": 0}') $$, :'pool'),
	'P0001', 'TDC (Error): a frame''s points are kept for snooker, not for cue_sports.', 'pool keeps no points');

-- ─── A write without them leaves none ───
select lives_ok(format($$ select public.tdc_record_frame(%L, 1, '{"winner_side": "away", "result_event": "win"}') $$, :'m'),
	'the winner changed, the points not sent');
select is((select home_points is null and away_points is null from public.tbl_frames where match_id = :'m' and frame_no = 1), true, 'the frame keeps none');

select * from finish();
rollback;
