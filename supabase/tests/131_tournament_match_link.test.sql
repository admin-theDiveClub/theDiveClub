-- Tournament matches keep their tournament off the draw (migration
-- 20261130132015, UV 30 Nov).
--
--   a match made on a fixture carries its tournament
--   taken off, it keeps it, with the round and bracket it was in
--   the director's list shows it; a stranger cannot read it
--   put back on an open fixture of the round: on again, no longer loose
--   refused onto a fixture with other players, or the players reversed
--   a redraw leaves the match linked, its old round recorded
--   delete: refused with frames, allowed without, recorded in
--     tbl_deleted_matches; a stranger refused
begin;
\ir _helpers.psql
select plan(17);

select tests.create_user('Tml Dee') as dee \gset
select tests.create_user('Tml Stranger') as stranger \gset
select tests.create_user('Tml Ann') as ann \gset
select tests.create_user('Tml Bob') as bob \gset
select tests.create_user('Tml Cat') as cat \gset
select tests.create_user('Tml Dan') as dan \gset

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Tml Cup', tests.rules()) as t \gset
select public.tdc_add_entrant(:'t', tests.player_of(:'ann'), 'confirmed') as ea \gset
select public.tdc_add_entrant(:'t', tests.player_of(:'bob'), 'confirmed') as eb \gset
select public.tdc_add_entrant(:'t', tests.player_of(:'cat'), 'confirmed') as ec \gset
select public.tdc_add_entrant(:'t', tests.player_of(:'dan'), 'confirmed') as ed \gset
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t', true);

select id as f1 from public.tbl_tournament_fixtures where tournament_id = :'t' and bracket = 'main' and round = 1 and position = 1 \gset
select id as f2 from public.tbl_tournament_fixtures where tournament_id = :'t' and bracket = 'main' and round = 1 and position = 2 \gset
select public.tdc_create_fixture_match(:'f1') as m \gset

select is((select tournament_id from public.tbl_matches where id = :'m'), :'t'::uuid,
	'a match made on a fixture carries its tournament');

select public.tdc_detach_fixture_match(:'f1');
select is((select array[tournament_id::text, loose_round::text, loose_bracket] from public.tbl_matches where id = :'m'),
	array[:'t', '1', 'main'], 'taken off, it keeps its tournament, with round 1 of the main bracket');
select is((select count(*)::int from public.tdc_tournament_loose_matches(:'t')), 1, 'the director''s list shows it');
select ok((select home_entrant_id is not null and away_entrant_id is not null from public.tdc_tournament_loose_matches(:'t')),
	'with both players'' entries');

select tests.sign_in(:'stranger');
select throws_ok(format($$ select * from public.tdc_tournament_loose_matches(%L) $$, :'t'),
	'P0001', 'Only the people running this tournament can see its matches off the draw.', 'a stranger cannot read it');
select throws_ok(format($$ select public.tdc_delete_loose_tournament_match(%L) $$, :'m'),
	'P0001', 'Only the people running this tournament can delete its matches.', 'nor delete it');

-- ─── Putting it back ───
select tests.sign_in(:'dee');
select throws_ok(format($$ select public.tdc_put_back_tournament_match(%L, %L) $$, :'m', :'f2'),
	'P0001', 'That fixture has other players in it.', 'refused onto a fixture with other players');
-- Fixture 1 with its players swapped round.
select home_entrant_id as h1, away_entrant_id as a1 from public.tbl_tournament_fixtures where id = :'f1' \gset
select public.tdc_set_fixture(:'f1', p_home_entrant_id => :'a1', p_away_entrant_id => :'h1');
select throws_ok(format($$ select public.tdc_put_back_tournament_match(%L, %L) $$, :'m', :'f1'),
	'P0001', 'That fixture has the two players the other way round.', 'refused onto the players reversed');
select public.tdc_set_fixture(:'f1', p_clear_home => true, p_clear_away => true);
select lives_ok(format($$ select public.tdc_put_back_tournament_match(%L, %L) $$, :'m', :'f1'),
	'put back on an emptied fixture of its round');
select is((select match_id from public.tbl_tournament_fixtures where id = :'f1'), :'m'::uuid, 'on again');
select is((select array[home_entrant_id, away_entrant_id] from public.tbl_tournament_fixtures where id = :'f1'),
	array[:'h1'::uuid, :'a1'::uuid], 'with its players, home on home');
select ok((select loose_round is null and loose_bracket is null from public.tbl_matches where id = :'m'), 'no longer loose');
select is((select count(*)::int from public.tdc_tournament_loose_matches(:'t')), 0, 'and off the list');

-- ─── A redraw ───
select public.tdc_record_frame(:'m', 1, '{"status": "complete", "winner_side": "home", "result_event": "win"}'::jsonb);
-- Since 20261210131229 a started draw is locked: Clear to start keeps the
-- played match off it, then the draw is cleared.
select public.tdc_reset_draw(:'t');
select public.tdc_clear_draw(:'t', p_detach_matches => true);
select is((select array[tournament_id::text, loose_round::text] from public.tbl_matches where id = :'m'),
	array[:'t', '1'], 'a cleared draw leaves the match linked, its old round recorded');

-- ─── Deleting ───
select throws_ok(format($$ select public.tdc_delete_loose_tournament_match(%L) $$, :'m'),
	'P0001', 'That match has frames or a score on it, so it is kept: it was played.', 'refused with frames');
select public.tdc_generate_draw(:'t');
select id as g1 from public.tbl_tournament_fixtures where tournament_id = :'t' and bracket = 'main' and round = 1 and position = 2 \gset
select public.tdc_create_fixture_match(:'g1') as m2 \gset
select public.tdc_detach_fixture_match(:'g1');
select lives_ok(format($$ select public.tdc_delete_loose_tournament_match(%L) $$, :'m2'),
	'a loose match with nothing on it is deleted');
select tests.sign_out();
select ok(not exists (select 1 from public.tbl_matches where id = :'m2')
	and exists (select 1 from public.tbl_deleted_matches where match_id = :'m2'), 'gone, and recorded');

select * from finish();
rollback;
