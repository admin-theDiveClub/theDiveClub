-- A new frame takes the next number and no other (migration
-- 20261218062912_frames_in_order). A tap that would skip a number is refused
-- as a moved card (TDC01), so no card is left with a number missing; a frame
-- already there can still be corrected, and an old card with a number
-- missing carries on one past its highest.
begin;
\ir _helpers.psql
select plan(8);

select tests.create_user('Order Alice') as alice \gset
select tests.create_user('Order Bob') as bob \gset
select tests.player_of(:'bob') as bob_p \gset

select tests.sign_in(:'alice');
select public.tdc_create_match(:'bob_p', tests.rules()) as m \gset

select lives_ok(format($$ select public.tdc_record_frame(%L, 1, '{"winner_side": "home", "result_event": "win"}') $$, :'m'), 'frame 1');
select lives_ok(format($$ select public.tdc_record_frame(%L, 2, '{"winner_side": "away", "result_event": "win"}') $$, :'m'), 'frame 2');
select throws_ok(format($$ select public.tdc_record_frame(%L, 4, '{"winner_side": "home", "result_event": "win"}') $$, :'m'),
	'TDC01', null, 'frame 4 before frame 3 is refused as a moved card');
select throws_ok(format($$ select public.tdc_record_frame(%L, 3, '{"winner_side": "home", "result_event": "win"}', 0) $$, :'m'),
	'TDC01', null, 'the card version is still checked first');
select lives_ok(format($$ select public.tdc_record_frame(%L, 3, '{"winner_side": "home", "result_event": "win"}') $$, :'m'), 'frame 3, the next, is taken');
select lives_ok(format($$ select public.tdc_record_frame(%L, 2, '{"winner_side": "home", "result_event": "win"}') $$, :'m'), 'frame 2 can still be corrected');

select tests.sign_out();
select is((select string_agg(frame_no || winner_side, ' ' order by frame_no) from public.tbl_frames where match_id = :'m'),
	'1home 2home 3home', 'three frames in order, the correction kept');

-- A card left with a number missing before this (0180815d on production):
-- the next frame is one past its highest.
delete from public.tbl_frames where match_id = :'m' and frame_no = 2;
select tests.sign_in(:'alice');
select lives_ok(format($$ select public.tdc_record_frame(%L, 4, '{"winner_side": "away", "result_event": "win"}') $$, :'m'),
	'a card with a number missing takes one past its highest');

select * from finish();
rollback;
