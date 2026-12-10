-- Who breaks now when the director enters the score (migration
-- 20261202101234, UV 2 Dec): a director's score records no frames, so the
-- frame being played is the later of the frames' next and the score plus one;
-- alternate breaks take turns from the lag's winner, winner or loser breaks
-- show nobody when the frame before is known only from the score.

begin;
\ir _helpers.psql
select plan(7);

select tests.create_user('Bree Dee') as dee \gset
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Score Night', tests.rules()) as t \gset
select count(*) from public.tdc_add_walk_in_entrants(:'t', array['Ann', 'Ben', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t', true);
select tests.sign_out();
-- As test 135: round 2 cleared of anybody the draw placed there (STATUS 4fp).
update public.tbl_fixtures set home_entry_id = null where stage_id = private.tdc_tournament_stage(:'t') and round > 1 and home_source_type = 'winner_of';
update public.tbl_fixtures set away_entry_id = null where stage_id = private.tdc_tournament_stage(:'t') and round > 1 and away_source_type = 'winner_of';

select f.id as q1 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.round = 1 and f.position = 1 \gset
select f.id as q2 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.round = 1 and f.position = 2 \gset
select f.id as q3 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.round = 1 and f.position = 3 \gset
select f.id as q4 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.round = 1 and f.position = 4 \gset

select tests.sign_in(:'dee');
select public.tdc_create_fixture_match(:'q1') as m1 \gset
select public.tdc_create_fixture_match(:'q2') as m2 \gset
select public.tdc_create_fixture_match(:'q3') as m3 \gset
select public.tdc_create_fixture_match(:'q4') as m4 \gset

-- Breaks recorded: m1 and m2 alternate, home won the lag; m3 and m4 winner
-- breaks, away won the lag.
select tests.sign_out();
update public.tbl_matches set rules = rules || '{"track_breaks": true, "break_determination": "alternate"}', first_break_side = 'home' where id in (:'m1', :'m2');
update public.tbl_matches set rules = rules || '{"track_breaks": true, "break_determination": "winner_breaks"}', first_break_side = 'away' where id in (:'m3', :'m4');
select tests.sign_in(:'dee');

-- 1. The director's draft at 0-1, no frames: frame 2 is on, away breaks it.
select public.tdc_set_match_override(:'m1', 0, 1, 'Entered from Rounds', 'draft');
select is((select break_side_now from public.tdc_tournament_draw(:'t') where fixture_id = :'q1'), 'away',
	'alternate, a director''s 0-1: the other side breaks frame 2');

-- 2. Stepped up to 1-1: frame 3, home breaks it again.
select public.tdc_set_match_override(:'m1', 1, 1, 'Entered from Rounds', 'draft');
select is((select break_side_now from public.tdc_tournament_draw(:'t') where fixture_id = :'q1'), 'home',
	'alternate, a director''s 1-1: the lag''s winner breaks frame 3');

-- 3. Frames recorded past the director's score: the frames win. Two frames
-- (home then away broke), the score 1-0: frame 3, home breaks.
select tests.sign_out();
insert into public.tbl_frames (match_id, frame_no, status, break_side, winner_side, result_event) values
	(:'m2', 1, 'complete', 'home', 'home', 'win'),
	(:'m2', 2, 'complete', 'away', 'away', 'win');
select tests.sign_in(:'dee');
select public.tdc_set_match_override(:'m2', 1, 0, 'Entered from Rounds', 'draft');
select is((select break_side_now from public.tdc_tournament_draw(:'t') where fixture_id = :'q2'), 'home',
	'frames recorded past the director''s score still decide the frame');

-- 4. Winner breaks, the director's 1-0 and no frame: who won frame 1 is not
-- known, so nobody is shown.
select public.tdc_set_match_override(:'m3', 1, 0, 'Entered from Rounds', 'draft');
select is((select break_side_now from public.tdc_tournament_draw(:'t') where fixture_id = :'q3'), null,
	'winner breaks from a director''s score alone: nobody shown');

-- 5. Winner breaks with frame 1 recorded (home won it) and the director's
-- score agreeing at 1-0: the winner of frame 1 breaks frame 2.
select tests.sign_out();
insert into public.tbl_frames (match_id, frame_no, status, break_side, winner_side, result_event)
	values (:'m4', 1, 'complete', 'away', 'home', 'win');
select tests.sign_in(:'dee');
select public.tdc_set_match_override(:'m4', 1, 0, 'Entered from Rounds', 'draft');
select is((select break_side_now from public.tdc_tournament_draw(:'t') where fixture_id = :'q4'), 'home',
	'winner breaks with the frame before recorded: its winner breaks');

-- 6. The lag's other side: away won the lag on m1, the score 1-1: frame 3, away.
select tests.sign_out();
update public.tbl_matches set first_break_side = 'away' where id = :'m1';
select tests.sign_in(:'dee');
select is((select break_side_now from public.tdc_tournament_draw(:'t') where fixture_id = :'q1'), 'away',
	'alternate counts from whoever won the lag');

-- 7. The rest of the row is as before: the director's score still shown.
select is((select home_frames || '-' || away_frames from public.tdc_tournament_draw(:'t') where fixture_id = :'q1'), '1-1',
	'the director''s score is unchanged on the draw');

select * from finish();
rollback;
