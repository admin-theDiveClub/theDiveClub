-- The break event of the frame in play cleared (20261209112347): the chosen
-- one tapped again on the match page (UV, 9 Dec) saves null, which empties
-- the event, its frame and its card version together; still only for the
-- frame in play, by whoever may score the match.
begin;
\ir _helpers.psql
select plan(6);

select tests.create_user('Clear Alice') as alice \gset
select tests.create_user('Clear Bob') as bob \gset
select tests.create_user('Clear Stranger') as stranger \gset
select tests.player_of(:'bob') as bob_p \gset

select tests.sign_in(:'alice');
select public.tdc_create_match(:'bob_p', tests.rules('{"track_breaks": true}'), 'home') as m \gset
select public.tdc_set_break_in_play(:'m', 1, 'scratch');

select lives_ok(format($$ select public.tdc_set_break_in_play(%L, 1, null) $$, :'m'), 'a player clears the break event of frame 1');
select tests.sign_out();
select results_eq(
	format($$ select break_in_play, break_in_play_frame_no, break_in_play_card_version from public.tbl_matches where id = %L $$, :'m'),
	$$ values (null::text, null::integer, null::integer) $$,
	'the event, its frame and its card version all go');

select tests.sign_in(:'alice');
select lives_ok(format($$ select public.tdc_set_break_in_play(%L, 1, null) $$, :'m'), 'clearing it again changes nothing and is not refused');
select lives_ok(format($$ select public.tdc_set_break_in_play(%L, 1, 'in') $$, :'m'), 'a break event can be tapped again after');

select tests.sign_in(:'stranger');
select throws_ok(format($$ select public.tdc_set_break_in_play(%L, 1, null) $$, :'m'),
	'P0001', 'Only the people scoring this match can enter its break event.', 'somebody not in the match cannot clear it');
select tests.sign_in(:'alice');
select throws_ok(format($$ select public.tdc_set_break_in_play(%L, 2, null) $$, :'m'),
	'TDC01', 'Someone else has scored this match: frame 1 is the one in play.', 'only the frame in play is cleared');

select * from finish();
rollback;
