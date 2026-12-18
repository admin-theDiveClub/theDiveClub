-- Padel won on sets (migration 20261218080220_padel_sets): sets are padel's,
-- best of 1, 3 or 5, with games to win one and the deciding set as rules of
-- their own; each set is counted from the games in order, and a match won on
-- sets scores its sets everywhere the score is read.
begin;
\ir _helpers.psql
select plan(15);

select tests.create_user('Sets Alice') as alice \gset
select tests.create_user('Sets Bob') as bob \gset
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
-- A match's sets as one line: 6-4h 3-6a 2-1 (the last in play)
create function pg_temp.sets(p_match uuid) returns text language sql as $$
	select string_agg(home_games || '-' || away_games || coalesce(left(winner_side, 1), '') || case when super_tiebreak then 'tb' else '' end, ' ' order by set_no)
	from private.tdc_match_sets(p_match);
$$;

select tests.sign_in(:'alice');

-- ─── The rules ───
select throws_ok(format($$ select public.tdc_create_match(%L, tests.rules4('{"win_condition_type": "sets", "win_condition_target": 3}')) $$, :'bob_p'),
	'P0001', 'TDC (Error): a match won on sets is padel''s, not cue_sports.', 'pool has no sets');
select throws_ok(format($$ select public.tdc_create_match(%L, tests.rules4('{"win_condition_type": "sets", "win_condition_target": 3, "set_games": 6, "deciding_set": "full"}')) $$, :'bob_p'),
	'P0001', 'TDC (Error): the ruleset has unknown setting(s) set_games, deciding_set.', 'nor can pool carry them');
select throws_ok(format($$ select public.tdc_create_match(%L, tests.rules4('{"sport": "padel", "discipline": "padel"}') - 'set_games') $$, :'bob_p'),
	'P0001', 'TDC (Error): the ruleset is missing set_games.', 'every padel ruleset has games to win a set');
select throws_ok(format($$ select public.tdc_create_match(%L, tests.rules4('{"sport": "padel", "discipline": "padel", "win_condition_type": "sets", "win_condition_target": 2}')) $$, :'bob_p'),
	'P0001', 'TDC (Error): a match won on sets is the best of 1, 3 or 5 sets, not 2.', 'sets are an odd number');
select throws_ok(format($$ select public.tdc_create_match(%L, tests.rules4('{"sport": "padel", "discipline": "padel", "set_games": 10}')) $$, :'bob_p'),
	'P0001', 'TDC (Error): set_games must be a whole number from 1 to 9.', 'a set is 1 to 9 games');
select throws_ok(format($$ select public.tdc_create_match(%L, tests.rules4('{"sport": "padel", "discipline": "padel", "deciding_set": "golden"}')) $$, :'bob_p'),
	'P0001', 'TDC (Error): unknown deciding set "golden".', 'the deciding set is full or a super tie-break');

-- ─── Best of 3, sets to 6, a full deciding set ───
select public.tdc_create_match(:'bob_p', tests.rules4('{"sport": "padel", "discipline": "padel", "track_breaks": false, "win_condition_type": "sets", "win_condition_target": 3}')) as m \gset
-- 6-4 home, then 3-6 away
select pg_temp.games(:'m', 'hhahahhaah' || 'aahahaaha');
select is(pg_temp.sets(:'m'), '6-4h 3-6a', 'a set is won at 6 with two clear');
select pg_temp.games(:'m', 'hahahahahah');
select is(pg_temp.sets(:'m'), '6-4h 3-6a 6-5', '6-5 is not a set');
select is((select home_score || '-' || away_score from public.tdc_match_score(:'m')), '1-1', 'the score is the sets won, not the games');
select pg_temp.games(:'m', 'a');
select is(pg_temp.sets(:'m'), '6-4h 3-6a 6-6', '6-6: the tie-break game is next');
select pg_temp.games(:'m', 'h');
select is(pg_temp.sets(:'m'), '6-4h 3-6a 7-6h', 'the tie-break game wins the set 7-6');
select is((select home_score || '-' || away_score from public.tdc_match_score(:'m')), '2-1', 'won two sets to one');

-- ─── Best of 3, short sets to 4, a super tie-break deciding set ───
select public.tdc_create_match(:'bob_p', tests.rules4('{"sport": "padel", "discipline": "padel", "track_breaks": false, "win_condition_type": "sets", "win_condition_target": 3, "set_games": 4, "deciding_set": "super_tiebreak"}')) as s \gset
select pg_temp.games(:'s', 'hhahh' || 'aaaha' || 'hahaha');
select is(pg_temp.sets(:'s'), '4-1h 1-4a 1-0htb 2-3', 'level at a set each, one game is the deciding set, a super tie-break; games after it start another');
select is((select home_score || '-' || away_score from public.tdc_match_score(:'s')), '2-1', 'the super tie-break won the match');

-- ─── A padel race still counts its games ───
select public.tdc_create_match(:'bob_p', tests.rules4('{"sport": "padel", "discipline": "padel", "track_breaks": false}')) as r \gset
select pg_temp.games(:'r', 'hhahh');
select is((select home_score || '-' || away_score from public.tdc_match_score(:'r')), '4-1', 'a race to 6 games scores its games');

select * from finish();
rollback;
