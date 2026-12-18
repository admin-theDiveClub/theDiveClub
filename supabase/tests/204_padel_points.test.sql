-- Padel's points and who serves (migration 20261218083812_padel_points): a
-- game's points kept on its frame and, while it is played, on the match; at
-- 40–40 a rule of padel's own; a game's kind from its set; each side's first
-- server a seat.
begin;
\ir _helpers.psql
select plan(28);

select tests.create_user('Points Alice') as alice \gset
select tests.create_user('Points Bob') as bob \gset
select tests.create_user('Points Carol') as carol \gset
select tests.player_of(:'bob') as bob_p \gset

-- Games in order from the next number: h a home game, a an away one
create function pg_temp.games(p_match uuid, p_seq text) returns void language plpgsql as $$
declare
	v_no integer := coalesce((select max(frame_no) from public.tbl_frames where match_id = p_match), 0);
	v_i integer;
begin
	for v_i in 1 .. length(p_seq) loop
		perform public.tdc_record_frame(p_match, v_no + v_i,
			jsonb_build_object('winner_side', case substr(p_seq, v_i, 1) when 'h' then 'home' else 'away' end, 'result_event', 'win'));
	end loop;
end $$;

select tests.sign_in(:'alice');

-- ─── The rule at 40–40 ───
select throws_ok(format($$ select public.tdc_create_match(%L, tests.rules4('{"deuce_rule": "advantage"}')) $$, :'bob_p'),
	'P0001', 'TDC (Error): the ruleset has unknown setting(s) deuce_rule.', 'pool has no rule at 40–40');
select throws_ok(format($$ select public.tdc_create_match(%L, tests.rules4('{"sport": "padel", "discipline": "padel"}') - 'deuce_rule') $$, :'bob_p'),
	'P0001', 'TDC (Error): the ruleset is missing deuce_rule.', 'every padel ruleset has one');
select throws_ok(format($$ select public.tdc_create_match(%L, tests.rules4('{"sport": "padel", "discipline": "padel", "deuce_rule": "silver_point"}')) $$, :'bob_p'),
	'P0001', 'TDC (Error): unknown rule at 40–40 "silver_point".', 'advantage, golden point or star point');

-- ─── A game won ───
select is(private.tdc_padel_game_won('hhhh', 'game', 'advantage'), 'home', 'four points to love');
select is(private.tdc_padel_game_won('hhh', 'game', 'advantage'), null, '40–0 is still on');
select is(private.tdc_padel_game_won('hhhaaah', 'game', 'advantage'), null, 'advantage is not the game');
select is(private.tdc_padel_game_won('hhhaaahh', 'game', 'advantage'), 'home', 'two clear after deuce');
select is(private.tdc_padel_game_won('hhhaaaa', 'game', 'golden_point'), 'away', 'golden point: the point at 40–40 wins');
select is(private.tdc_padel_game_won('hhhaaahaah', 'game', 'star_point'), null, 'star point: advantage twice is still advantage');
select is(private.tdc_padel_game_won('hhhaaahaahh', 'game', 'star_point'), 'home', 'star point: the third deuce''s point wins');
select is(private.tdc_padel_game_won('hhhaaahaahh', 'game', 'advantage'), null, 'with advantage the same points are still on');
select is(private.tdc_padel_game_won('hhhhhha', 'tiebreak', 'advantage'), null, 'a tie-break is to 7');
select is(private.tdc_padel_game_won('hhhhhhah', 'tiebreak', 'advantage'), 'home', '7–1 wins the tie-break');
select is(private.tdc_padel_game_won('hhhhhhhhhah', 'super', 'advantage'), 'home', 'a super tie-break is to 10');
select throws_ok($$ select private.tdc_padel_game_won('hhhhh', 'game', 'advantage') $$,
	'P0001', 'This game was won at point 4, so the points after it cannot be part of it.', 'no point after the game is won');

-- ─── The kind of game, from its set ───
select public.tdc_create_match(:'bob_p', tests.rules4('{"sport": "padel", "discipline": "padel", "track_breaks": false, "win_condition_type": "sets", "win_condition_target": 3, "set_games": 2, "deciding_set": "super_tiebreak"}')) as s \gset
select pg_temp.games(:'s', 'haha');
select is(private.tdc_padel_game_kind(:'s', 5), 'tiebreak', 'at set_games all, the tie-break game');
select pg_temp.games(:'s', 'h' || 'aa');
select is(private.tdc_padel_game_kind(:'s', 8), 'super', 'a set each: the deciding set is a super tie-break');
select is(private.tdc_padel_game_kind(:'s', 2), 'game', 'counted from the frames before it alone');

-- ─── A frame with its points ───
select public.tdc_create_match(:'bob_p', tests.rules4('{"sport": "padel", "discipline": "padel", "track_breaks": false, "deuce_rule": "golden_point"}')) as m \gset
select lives_ok(format($$ select public.tdc_record_frame(%L, 1, '{"winner_side": "away", "result_event": "win", "points": "hhhaaaa"}') $$, :'m'),
	'a game won keeps its points');
select is((select points from public.tbl_frames where match_id = :'m' and frame_no = 1), 'hhhaaaa', 'kept on the frame');
select throws_ok(format($$ select public.tdc_record_frame(%L, 2, '{"winner_side": "home", "result_event": "win", "points": "hhh"}') $$, :'m'),
	'P0001', 'These points do not win the game for the side given as its winner.', 'a game not yet won is not a frame');
select throws_ok(format($$ select public.tdc_record_frame(%L, 2, '{"winner_side": "home", "result_event": "win", "points": "aaaa"}') $$, :'m'),
	'P0001', 'These points do not win the game for the side given as its winner.', 'nor one won by the other side');

-- ─── The points in play ───
select card_version as v from public.tbl_matches where id = :'m' \gset
select lives_ok(format($$ select public.tdc_set_points_in_play(%L, 2, 'hah') $$, :'m'), 'a point is saved as it is played');
select is((select points_in_play || ' ' || points_in_play_frame_no || ' ' || (card_version = :v and points_in_play_card_version = :v)
	from public.tbl_matches where id = :'m'), 'hah 2 true', 'on the match, for the game in play, without moving the card');
select throws_ok(format($$ select public.tdc_set_points_in_play(%L, 2, 'hahhh') $$, :'m'),
	'P0001', 'TDC (Error): these points win the game, which is saved as its frame.', 'the winning point is the frame, not a point in play');
select throws_ok(format($$ select public.tdc_set_points_in_play(%L, 3, 'h') $$, :'m'),
	'TDC01', 'Someone else has scored this match: game 2 is the one in play.', 'only the game in play');

-- ─── The first servers ───
select throws_ok(format($$ select public.tdc_set_first_servers(%L, 2::smallint, 1::smallint) $$, :'m'),
	'P0001', 'TDC (Error): that side has one player, who serves.', 'a side of one has no second server');

select tests.sign_in(:'carol');
select throws_ok(format($$ select public.tdc_set_points_in_play(%L, 2, 'h') $$, :'m'),
	'P0001', 'Only the people scoring this match can enter its points.', 'only the people scoring the match');

select * from finish();
rollback;
