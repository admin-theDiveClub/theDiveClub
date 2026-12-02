-- A player moved into a round already under way starts their match
-- (migration 20261202101645, UV 2 Dec): tdc_resolve_draw starts a match a
-- result has just made ready when another match of its round is started;
-- a round with nothing started, and a match the director is holding back,
-- are left alone.

begin;
\ir _helpers.psql
select plan(8);

select tests.create_user('Ria Dee') as dee \gset
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Arrival Night', tests.rules()) as t \gset
select count(*) from public.tdc_add_walk_in_entrants(:'t', array['Ann', 'Ben', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal']);
select tests.sign_out();
-- As test 135: round 2 cleared of anybody the draw placed there (STATUS 4fp).
update public.tbl_tournament_fixtures set home_entrant_id = null where tournament_id = :'t' and round > 1 and home_source_type = 'winner_of';
update public.tbl_tournament_fixtures set away_entrant_id = null where tournament_id = :'t' and round > 1 and away_source_type = 'winner_of';

select f.id as q1 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 1 \gset
select f.id as q2 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 2 \gset
select f.id as q3 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 3 \gset
select f.id as q4 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 4 \gset
select f.id as s1 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 2 and f.position = 1 \gset
select f.id as s2 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 2 and f.position = 2 \gset

-- Three quarter-finals started; the fourth held back (no table yet).
select tests.sign_in(:'dee');
select public.tdc_create_fixture_match(:'q1') as m1 \gset
select public.tdc_create_fixture_match(:'q2') as m2 \gset
select public.tdc_create_fixture_match(:'q3') as m3 \gset

-- 1. Resolving starts nothing the director is holding back.
select public.tdc_resolve_draw(:'t');
select is((select match_id from public.tbl_tournament_fixtures where id = :'q4'), null,
	'a match ready from the draw and held back is not started');

-- 2-3. Both first semi-final players arrive while round 2 has nothing
-- started: the semi-final is ready but not started.
select public.tdc_set_match_override(:'m1', 5, 2, 'Entered on the draw', 'final');
select public.tdc_set_match_override(:'m2', 5, 3, 'Entered on the draw', 'final');
select public.tdc_resolve_draw(:'t');
select ok((select home_entrant_id is not null and away_entrant_id is not null from public.tbl_tournament_fixtures where id = :'s1'),
	'both semi-final 1 players have arrived');
select is((select match_id from public.tbl_tournament_fixtures where id = :'s1'), null,
	'a round with nothing started is not started by an arrival');

-- The director starts semi-final 1, and the fourth quarter-final.
select public.tdc_create_fixture_match(:'s1') as ms1 \gset
select public.tdc_create_fixture_match(:'q4') as m4 \gset

-- 4. One player arrives in semi-final 2: not ready, not started.
select public.tdc_set_match_override(:'m3', 5, 1, 'Entered on the draw', 'final');
select public.tdc_resolve_draw(:'t');
select is((select match_id from public.tbl_tournament_fixtures where id = :'s2'), null,
	'one player arriving does not start the match');

-- 5-6. The second arrives, round 2 being under way: semi-final 2 starts, and
-- resolve counts it.
select public.tdc_set_match_override(:'m4', 2, 5, 'Entered on the draw', 'final');
select is((public.tdc_resolve_draw(:'t')->>'matches_created')::integer, 1,
	'resolve says it started one match');
select isnt((select match_id from public.tbl_tournament_fixtures where id = :'s2'), null,
	'the second arrival in a started round starts the match');

-- 7. The started match is a real one between the two arrivals.
select ok((select m.home_player_id is not null and m.away_player_id is not null
		from public.tbl_tournament_fixtures f join public.tbl_matches m on m.id = f.match_id
		where f.id = :'s2'),
	'the match has both players');

-- 8. Resolving again starts nothing more.
select is((public.tdc_resolve_draw(:'t')->>'matches_created')::integer, 0,
	'a second resolve starts nothing');

select * from finish();
rollback;
