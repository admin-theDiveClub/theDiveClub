-- With auto-progress on, a match a result gives both players starts by
-- itself, in any round (migration 20261202120620, UV 2 Dec; it replaces
-- 20261202101645's "only in a round already under way"). A match ready from
-- the draw and held back by the director is left alone; two players who both
-- had byes wait for play to start, then start too (20261215110000, UV 4 Dec);
-- manual progression starts nothing.
begin;
\ir _helpers.psql
select plan(13);

select tests.create_user('Ria Dee') as dee \gset

-- ─── Eight players, auto-progress ───
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Arrival Night', tests.rules()) as t \gset
select count(*) from public.tdc_add_walk_in_entrants(:'t', array['Ann', 'Ben', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t', true);
select tests.sign_out();
-- As test 135: round 2 cleared of anybody the draw placed there (STATUS 4fp).
update public.tbl_fixtures set home_entry_id = null where stage_id = private.tdc_tournament_stage(:'t') and round > 1 and home_source_type = 'winner_of';
update public.tbl_fixtures set away_entry_id = null where stage_id = private.tdc_tournament_stage(:'t') and round > 1 and away_source_type = 'winner_of';

select f.id as q1 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 1 \gset
select f.id as q2 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 2 \gset
select f.id as q3 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 3 \gset
select f.id as q4 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 4 \gset
select f.id as s1 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 2 and f.position = 1 \gset
select f.id as s2 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 2 and f.position = 2 \gset
select f.id as fin from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 3 and f.position = 1 \gset

-- Three quarter-finals started; the fourth held back (no table yet).
select tests.sign_in(:'dee');
select public.tdc_create_fixture_match(:'q1') as m1 \gset
select public.tdc_create_fixture_match(:'q2') as m2 \gset
select public.tdc_create_fixture_match(:'q3') as m3 \gset

-- 1. Resolving starts nothing the director is holding back.
select public.tdc_resolve_draw(:'t');
select is((select match_id from public.tbl_tournament_fixtures where id = :'q4'), null,
	'a match ready from the draw and held back is not started');

-- 2-4. Both semi-final 1 players arrive with nothing in round 2 started: it
-- starts, between the two of them.
select public.tdc_set_match_override(:'m1', 5, 2, 'Entered on the draw', 'final');
select public.tdc_set_match_override(:'m2', 5, 3, 'Entered on the draw', 'final');
select is((public.tdc_resolve_draw(:'t')->>'matches_created')::integer, 1,
	'resolve says it started one match');
select isnt((select match_id from public.tbl_tournament_fixtures where id = :'s1'), null,
	'the first match of a new round starts when both players are known');
select ok((select m.home_player_id is not null and m.away_player_id is not null
		from public.tbl_tournament_fixtures f join public.tbl_matches m on m.id = f.match_id
		where f.id = :'s1'),
	'the match has both players');

-- 5. Resolving again starts nothing more.
select is((public.tdc_resolve_draw(:'t')->>'matches_created')::integer, 0,
	'a second resolve starts nothing');

-- 6. One player arrives in semi-final 2: not ready, not started.
select public.tdc_set_match_override(:'m3', 5, 1, 'Entered on the draw', 'final');
select public.tdc_resolve_draw(:'t');
select is((select match_id from public.tbl_tournament_fixtures where id = :'s2'), null,
	'one player arriving does not start the match');

-- 7. The held-back quarter-final is started and won: semi-final 2 starts.
select public.tdc_create_fixture_match(:'q4') as m4 \gset
select public.tdc_set_match_override(:'m4', 2, 5, 'Entered on the draw', 'final');
select public.tdc_resolve_draw(:'t');
select isnt((select match_id from public.tbl_tournament_fixtures where id = :'s2'), null,
	'the second arrival starts the match');

-- 8. Both semi-finals won: the final starts.
select f.match_id as ms1 from public.tbl_tournament_fixtures f where f.id = :'s1' \gset
select f.match_id as ms2 from public.tbl_tournament_fixtures f where f.id = :'s2' \gset
select public.tdc_set_match_override(:'ms1', 5, 4, 'Entered on the draw', 'final');
select public.tdc_set_match_override(:'ms2', 3, 5, 'Entered on the draw', 'final');
select public.tdc_resolve_draw(:'t');
select isnt((select match_id from public.tbl_tournament_fixtures where id = :'fin'), null,
	'the final starts when both finalists are known');
select tests.sign_out();

-- ─── Five players: three byes ───
-- Semi-final 1: Ann's bye against the one quarter-final played. Semi-final
-- 2: two byes.
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Bye Night', tests.rules()) as b \gset
select count(*) from public.tdc_add_walk_in_entrants(:'b', array['Ann', 'Ben', 'Cat', 'Dan', 'Eve']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'b', true);
select tests.sign_out();
update public.tbl_fixtures set home_entry_id = null where stage_id = private.tdc_tournament_stage(:'b') and round > 1 and home_source_type = 'winner_of';
update public.tbl_fixtures set away_entry_id = null where stage_id = private.tdc_tournament_stage(:'b') and round > 1 and away_source_type = 'winner_of';
select f.id as bq2 from public.tbl_tournament_fixtures f where f.tournament_id = :'b' and f.bracket = 'main' and f.round = 1 and f.position = 2 \gset
select f.id as bs1 from public.tbl_tournament_fixtures f where f.tournament_id = :'b' and f.bracket = 'main' and f.round = 2 and f.position = 1 \gset
select f.id as bs2 from public.tbl_tournament_fixtures f where f.tournament_id = :'b' and f.bracket = 'main' and f.round = 2 and f.position = 2 \gset

-- 9-10. The byes go through; the two bye players' semi-final waits.
select tests.sign_in(:'dee');
select public.tdc_resolve_draw(:'b');
select ok((select home_entrant_id is not null and away_entrant_id is not null from public.tbl_tournament_fixtures where id = :'bs2'),
	'both bye players are in semi-final 2');
select is((select match_id from public.tbl_tournament_fixtures where id = :'bs2'), null,
	'two players who both had byes wait while nothing has started');

-- 11. Ann (a bye) waits in semi-final 1; the quarter-final's winner
-- arrives and the match starts.
select public.tdc_create_fixture_match(:'bq2') as bm2 \gset
select public.tdc_resolve_draw(:'b');
select isnt((select match_id from public.tbl_tournament_fixtures where id = :'bs2'), null,
	'the first round started, the two who both had byes start by themselves');
select public.tdc_set_match_override(:'bm2', 5, 0, 'Entered on the draw', 'final');
select public.tdc_resolve_draw(:'b');
select isnt((select match_id from public.tbl_tournament_fixtures where id = :'bs1'), null,
	'a bye''s player starts when the winner arrives');
select tests.sign_out();

-- ─── Manual progression ───
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Hand Night', tests.rules()) as h \gset
select count(*) from public.tdc_add_walk_in_entrants(:'h', array['Ann', 'Ben', 'Cat', 'Dan']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'h', true);
select tests.sign_out();
update public.tbl_stages set progression = 'manual' where competition_id = :'h' and position = 1;
update public.tbl_fixtures set home_entry_id = null where stage_id = private.tdc_tournament_stage(:'h') and round > 1 and home_source_type = 'winner_of';
update public.tbl_fixtures set away_entry_id = null where stage_id = private.tdc_tournament_stage(:'h') and round > 1 and away_source_type = 'winner_of';
select f.id as hq1 from public.tbl_tournament_fixtures f where f.tournament_id = :'h' and f.bracket = 'main' and f.round = 1 and f.position = 1 \gset
select f.id as hq2 from public.tbl_tournament_fixtures f where f.tournament_id = :'h' and f.bracket = 'main' and f.round = 1 and f.position = 2 \gset

-- 12. Both semi-finals won: nothing starts.
select tests.sign_in(:'dee');
select public.tdc_create_fixture_match(:'hq1') as hm1 \gset
select public.tdc_create_fixture_match(:'hq2') as hm2 \gset
select public.tdc_set_match_override(:'hm1', 5, 2, 'Entered on the draw', 'final');
select public.tdc_set_match_override(:'hm2', 5, 3, 'Entered on the draw', 'final');
select is((public.tdc_resolve_draw(:'h')->>'matches_created')::integer, 0,
	'with manual progression nothing starts');
select tests.sign_out();

select * from finish();
rollback;
