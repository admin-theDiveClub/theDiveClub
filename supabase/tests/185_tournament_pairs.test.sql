-- Pairs in a tournament (20261213140000; docs/design/home-cue-sports.md, step 5):
--
--   the team size card's Save, and what it refuses
--   a player entered alone waits for a pair: never confirmed, never in the draw
--   a pair entered, named by its players, filled from those waiting
--   the draw, the lists and the table read a pair as they read a player
--   its match is a doubles match both its players may score
--   the winner goes through; a pair that has played keeps its players
--   any of its players finds the tournament under their own
begin;
\ir _helpers.psql
select plan(32);

select tests.create_user('Pr Dee') as dee \gset
select tests.create_user('Pr Ann') as ann \gset
select tests.create_user('Pr Ben') as ben \gset
select tests.create_user('Pr Eve') as eve \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'ben') as pben \gset
select tests.player_of(:'eve') as peve \gset

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Pairs Night', tests.rules(), p_entry_mode => 'interested') as t \gset
select public.tdc_add_entrant(:'t', :'pann', 'confirmed') as eann \gset

-- ─── 1. The team size ───
select throws_ok(format('select public.tdc_set_sides(%L, 3, ''doubles'')', :'t'), 'P0001', 'Doubles is played two against two.', 'doubles is two a side');
select lives_ok(format('select public.tdc_set_sides(%L, 2, ''scotch_doubles'', 0)', :'t'), 'two a side, scotch doubles');
select is((select jsonb_build_array(c #> '{settings,side_size}', c #> '{settings,play}', c #> '{settings,scotch}') from (select public.tdc_competition_view(:'t') -> 'competition' as c) x),
	'[2, "together", true]'::jsonb, 'and the page is given it');
select is((select status from public.tdc_tournament_entrants(:'t') where entrant_id = :'eann'), 'interested', 'a player confirmed alone now waits for a pair');
select throws_ok(format('select public.tdc_set_entrant(%L, ''confirmed'')', :'eann'), 'P0001',
	'Pr Ann is waiting for a pair. Put them on one first: the pair is confirmed, not each player.', 'and cannot be confirmed alone');

-- ─── 2. Somebody puts their own name down ───
select public.tdc_update_tournament(:'t', p_status => 'open');
select tests.sign_in(:'ben');
select lives_ok(format('select public.tdc_enter_tournament(%L)', :'t'), 'a player puts their own name down');
select throws_ok(format('select public.tdc_enter_tournament(%L, ''confirmed'')', :'t'), null, null, 'and cannot confirm themselves');
select throws_ok(format('select public.tdc_add_side(%L, ''X'')', :'t'), 'P0001', 'Only the people running this tournament can add entrants.', 'nor enter a pair');

-- ─── 3. The pairs ───
select tests.sign_in(:'dee');
select public.tdc_add_side(:'t', null, 'confirmed') as s1 \gset
select public.tdc_add_to_side(:'s1', :'pann');
select public.tdc_add_to_side(:'s1', :'pben');
select is((select display_name || '/' || status from public.tdc_tournament_entrants(:'t') where entrant_id = :'s1'), 'Pr Ann & Pr Ben/confirmed', 'a pair reads as its players');
select is((select count(*) from public.tdc_tournament_entrants(:'t')), 1::bigint, 'and those waiting left the list for it');
select is((select members -> 1 ->> 'display_name' from public.tdc_tournament_sides(:'t')), 'Pr Ben', 'its players, in order');
select throws_ok(format('select public.tdc_add_to_side(%L, %L)', :'s1', :'peve'), 'P0001', 'Pr Ann & Pr Ben is full.', 'a full pair takes nobody else');

select count(*) from public.tdc_add_walk_in_entrants(:'t', array['Cat', 'Dan', 'Fay', 'Gus', 'Hal', 'Ida'], 'interested');
select public.tdc_add_side(:'t', 'The Sharks', 'confirmed') as s2 \gset
select throws_ok(format('select public.tdc_add_side(%L, ''the sharks'')', :'t'), 'P0001', 'There is already a pair called the sharks.', 'no two of one name');
select public.tdc_add_side(:'t', null, 'confirmed') as s3 \gset
select public.tdc_add_side(:'t', null, 'confirmed') as s4 \gset
select public.tdc_add_to_side(s.side::uuid, e.player_id)
from (values (:'s2', 'Cat'), (:'s2', 'Dan'), (:'s3', 'Fay'), (:'s3', 'Gus'), (:'s4', 'Hal')) s(side, who)
join public.tdc_tournament_entrants(:'t') e on e.display_name = s.who;
select public.tdc_order_side(:'s2', array(select (m ->> 'player_id')::uuid from public.tdc_tournament_sides(:'t') x, jsonb_array_elements(x.members) m where x.entrant_id = :'s2' order by m ->> 'display_name' desc));
select is((select members -> 0 ->> 'display_name' from public.tdc_tournament_sides(:'t') where entrant_id = :'s2'), 'Dan', 'put in another order');

-- ─── 4. The draw ───
select public.tdc_generate_draw(:'t', true);
select is((select count(*) from public.tdc_tournament_draw(:'t') where round = 1 and home_name is not null and away_name is not null), 2::bigint, 'four pairs, two matches, Ida not in it');
select ok((select bool_or('The Sharks' in (home_name, away_name)) from public.tdc_tournament_draw(:'t')), 'a pair with a name by its name');
select throws_ok(format('select public.tdc_set_sides(%L, 1)', :'t'), 'P0001', 'The draw is filled, so the team size is fixed. Clear the draw first to change it.', 'the size is fixed once the draw is filled');

select fixture_id as f1, home_entrant_id = :'s1' as ann_home from public.tdc_tournament_draw(:'t') where round = 1 and :'s1' in (home_entrant_id, away_entrant_id) \gset
select fixture_id as f4 from public.tdc_tournament_draw(:'t') where round = 1 and :'s4' in (home_entrant_id, away_entrant_id) \gset
select throws_ok(format('select public.tdc_create_fixture_match(%L)', :'f4'), 'P0001', 'Hal needs 2 players before its match can start. Add them on its screen.', 'a pair of one cannot start');
select public.tdc_add_to_side(:'s4', (select player_id from public.tdc_tournament_entrants(:'t') where display_name = 'Ida'));
select public.tdc_update_tournament(:'t', p_status => 'in_progress');
select public.tdc_create_fixture_match(:'f1') as m \gset
select public.tdc_create_fixture_match(:'f4') as m4 \gset
select tests.sign_out();

-- ─── 5. Its match ───
select is((select side_size || '/' || play || '/' || scotch from public.tbl_matches where id = :'m'), '2/together/true', 'a scotch doubles match');
select is((select cardinality(private.tdc_match_side_players(:'m', 'home')) + cardinality(private.tdc_match_side_players(:'m', 'away'))), 4, 'two players a side');
select is((select count(*) from public.tbl_notifications where match_id = :'m' and kind = 'match_ready'), 2::bigint, 'both of a pair are told their match is ready');
select is((select count(*) from public.tbl_match_side_players where match_id = :'m'), 4::bigint, 'and the page is given all four');

select tests.sign_in(:'ben');
select ok((select :'m' in (select x.id::text from public.tdc_my_matches() x)), 'the second of a pair has the match under their own');
select ok((select i_run_it is false from public.tdc_my_tournaments() where id = :'t'), 'and the tournament');
select is((select status from public.tdc_my_entry(:'t')), 'confirmed', 'their entry is the pair''s');
select throws_ok(format('select public.tdc_withdraw_from_tournament(%L)', :'t'), 'P0001', 'You are on a pair. Ask whoever is running it to take you off.', 'one of a pair does not withdraw it');
select public.tdc_record_frame(:'m', n, jsonb_build_object('status', 'complete', 'winner_side', case when :'ann_home'::boolean then 'home' else 'away' end, 'result_event', 'win'))
from generate_series(1, 5) n;
select is((select count(*) from public.tbl_frames where match_id = :'m' and status = 'complete'), 5::bigint, 'and scores it');

-- ─── 6. Through, and fixed ───
select tests.sign_in(:'dee');
select public.tdc_submit_card(:'m');
select public.tdc_resolve_draw(:'t');
select ok((select 'Pr Ann & Pr Ben' in (home_name, away_name) from public.tdc_tournament_draw(:'t') where bracket = 'main' and round = 2), 'the winners go through');
select throws_ok(format('select public.tdc_take_off_side(%L, %L)', :'s1', :'pben'), 'P0001', 'This pair has played, so its players are fixed.', 'a pair that has played keeps its players');
select is(public.tdc_remove_entrant(:'s1'), 'withdrawn', 'and is withdrawn, not removed');

-- ─── 7. One fee a pair, off again ───
select tests.sign_out();
select is((private.tdc_thing_to_pay('entry', :'s2') ->> 'player_id')::uuid, (private.tdc_side_seats((select entity_id from public.tbl_entries where id = :'s2')))[1], 'a pair''s fee is its first player''s to pay when nobody of it asks');
select ok(not has_function_privilege('anon', 'public.tdc_set_sides(uuid, integer, text, integer)', 'execute')
	and not has_function_privilege('anon', 'public.tdc_add_side(uuid, text, text)', 'execute')
	and not has_function_privilege('anon', 'public.tdc_tournament_sides(uuid)', 'execute'), 'nobody signed out may call them');

select * from finish();
rollback;
