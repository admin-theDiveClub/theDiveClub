-- Who breaks now, on the draw (migration 20261202093417, UV 2 Dec):
-- tdc_tournament_draw's break_side_now is the side breaking the frame being
-- played, by the match's break rule and its frames; null where breaks are not
-- recorded, decided at the table, the match is over or there is no match.
begin;
\ir _helpers.psql
select plan(9);

select tests.create_user('Bree Dee') as dee \gset
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Break Night', tests.rules()) as t \gset
select count(*) from public.tdc_add_walk_in_entrants(:'t', array['Ann', 'Ben', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t', true);
select tests.sign_out();
-- As test 134: round 2 cleared of anybody the draw placed there (STATUS 4fp).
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

-- 1. Breaks not recorded: nobody.
select tests.sign_out();
update public.tbl_matches set first_break_side = 'home' where id = :'m1';
select tests.sign_in(:'dee');
select is((select break_side_now from public.tdc_tournament_draw(:'t') where fixture_id = :'q1'), null,
	'a match not recording breaks has no breaker');

-- 2. Alternate, the lag won by home, no frame yet: home breaks frame 1.
select tests.sign_out();
update public.tbl_matches set rules = rules || '{"track_breaks": true, "break_determination": "alternate"}' where id in (:'m1', :'m2', :'m3');
update public.tbl_matches set rules = rules || '{"break_determination": "winner_breaks"}', first_break_side = 'away' where id = :'m2';
update public.tbl_matches set rules = rules || '{"break_determination": "lag_each_frame"}', first_break_side = 'home' where id = :'m3';
select tests.sign_in(:'dee');
select is((select break_side_now from public.tdc_tournament_draw(:'t') where fixture_id = :'q1'), 'home',
	'before the first frame, the lag''s winner breaks');

-- 3. Frame 1 finished (home broke and won): alternate, away breaks frame 2.
select tests.sign_out();
insert into public.tbl_frames (match_id, frame_no, status, break_side, winner_side, result_event)
	values (:'m1', 1, 'complete', 'home', 'home', 'win');
select tests.sign_in(:'dee');
select is((select break_side_now from public.tdc_tournament_draw(:'t') where fixture_id = :'q1'), 'away',
	'alternate: the other side breaks the next frame');

-- 4. Frame 2 being played with its breaker set at the table: that side.
select tests.sign_out();
insert into public.tbl_frames (match_id, frame_no, status, break_side, break_side_manual)
	values (:'m1', 2, 'in_progress', 'home', true);
select tests.sign_in(:'dee');
select is((select break_side_now from public.tdc_tournament_draw(:'t') where fixture_id = :'q1'), 'home',
	'a breaker set on the frame being played is the one shown');

-- 5. Winner breaks: away won the lag, home won frame 1, home breaks frame 2.
select tests.sign_out();
insert into public.tbl_frames (match_id, frame_no, status, break_side, winner_side, result_event)
	values (:'m2', 1, 'complete', 'away', 'home', 'win');
select tests.sign_in(:'dee');
select is((select break_side_now from public.tdc_tournament_draw(:'t') where fixture_id = :'q2'), 'home',
	'winner breaks: the last frame''s winner breaks');

-- 6. A lag each frame: decided at the table, nobody shown.
select is((select break_side_now from public.tdc_tournament_draw(:'t') where fixture_id = :'q3'), null,
	'a lag each frame has no breaker to show');

-- 7. No match yet: nobody.
select is((select break_side_now from public.tdc_tournament_draw(:'t') where fixture_id = :'q4'), null,
	'a fixture with no match has no breaker');

-- 8. The match over: nobody.
select tests.sign_out();
update public.tbl_matches set status = 'complete' where id = :'m2';
select tests.sign_in(:'dee');
select is((select break_side_now from public.tdc_tournament_draw(:'t') where fixture_id = :'q2'), null,
	'a finished match has no breaker');

-- 9. The rest of the draw is as before: the lag's winner still read.
select is((select first_break_side from public.tdc_tournament_draw(:'t') where fixture_id = :'q1'), 'home',
	'first_break_side is unchanged');

select * from finish();
rollback;
