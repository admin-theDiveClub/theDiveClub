-- Tables set in advance (migration 20261202073916, UV 2 Dec): a table set on a
-- match whose players are not known yet does not hold it; once ready, it takes
-- it back from an auto table on a match not started, or waits for a match
-- being played; and the director is asked about a swap only when both matches
-- are ready.
begin;
\ir _helpers.psql
select plan(12);

select tests.create_user('Ta Dee') as dee \gset
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Advance Night', tests.rules()) as t \gset
select count(*) from public.tdc_add_walk_in_entrants(:'t', array['Ann', 'Ben', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t', true);
select tests.sign_out();
-- Tables need a venue (UV, 3 Dec): the tournament is played at one.
insert into public.tbl_venues (name, slug) values ('Ta Club', 'ta-club') returning id as venue \gset
insert into public.tbl_competition_venues (competition_id, venue_id, position) values (:'t', :'venue', 1);
-- The draw follows its players one at a time and can leave a bye's player in
-- round 2 as well (STATUS 4fp, not fixed here): round 2 is cleared of
-- anybody placed there, so this test starts from a clean draw.
update public.tbl_fixtures set home_entry_id = null where stage_id = private.tdc_tournament_stage(:'t') and round > 1 and home_source_type = 'winner_of';
update public.tbl_fixtures set away_entry_id = null where stage_id = private.tdc_tournament_stage(:'t') and round > 1 and away_source_type = 'winner_of';

select f.id as q1 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.round = 1 and f.position = 1 \gset
select f.id as q2 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.round = 1 and f.position = 2 \gset
select f.id as q3 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.round = 1 and f.position = 3 \gset
select f.id as q4 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.round = 1 and f.position = 4 \gset
select f.id as s1 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.round = 2 and f.position = 1 \gset
select f.id as s2 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.round = 2 and f.position = 2 \gset
select f.id as fin from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.round = 3 \gset

create function pg_temp.tbl(p uuid) returns integer language sql security definer as
	$$ select table_no from public.tbl_tournament_fixtures where id = p $$;

select tests.sign_in(:'dee');
select public.tdc_set_tournament_tables(:'t', '{1,2,3,4}');
select is(array[pg_temp.tbl(:'q1'), pg_temp.tbl(:'q2'), pg_temp.tbl(:'q3'), pg_temp.tbl(:'q4')], '{1,2,3,4}'::integer[],
	'the quarter-finals get tables 1 to 4');

-- 1. Set in advance, no question: the semi-finals' players are not known.
select lives_ok(format('select public.tdc_set_fixture_table(%L, 4)', :'s1'),
	'a table in use may be set in advance on a match not ready, without asking');
select lives_ok(format('select public.tdc_set_fixture_table(%L, 3)', :'s2'),
	'and another');
select is(array[pg_temp.tbl(:'q3'), pg_temp.tbl(:'q4'), pg_temp.tbl(:'s1'), pg_temp.tbl(:'s2')], '{3,4,4,3}'::integer[],
	'the quarter-finals keep their tables meanwhile');

-- 2. Semi-final 1 becomes ready while quarter-final 4 has not started: it
-- takes table 4 back, and quarter-final 4 gets a freed one.
select tests.sign_out();
update public.tbl_fixtures set advanced_entry_id = home_entry_id, advance_reason = 'walkover' where id in (:'q1', :'q2');
select tests.sign_in(:'dee');
select public.tdc_resolve_draw(:'t');
select is(pg_temp.tbl(:'s1'), 4, 'ready, the match set in advance holds its table');
select is(pg_temp.tbl(:'q4'), 1, 'and the quarter-final not started moves to a free table');

-- 3. Quarter-final 4 being played on table 1: semi-final 1 (ready) asking
-- for it is asked about first.
select public.tdc_create_fixture_match(:'q4') as m4 \gset
select throws_ok(format('select public.tdc_set_fixture_table(%L, 1)', :'s1'), 'TDCTS', null,
	'both ready: a table in use asks first');

-- A table set in advance waits for a match being played.
select public.tdc_set_fixture_table(:'fin', 1);
select is(pg_temp.tbl(:'fin'), 1, 'the final may be set to the table quarter-final 4 is on');
select is(pg_temp.tbl(:'q4'), 1, 'and quarter-final 4, being played, keeps it');

-- 4. A table set in advance on an unready match does not stop auto.
select public.tdc_set_fixture_table(:'s1', p_auto => true);
select ok(pg_temp.tbl(:'s1') in (2, 4), 'back to auto, semi-final 1 gets a free table');
select public.tdc_set_tournament_tables(:'t', '{1,2,3,4,5}');
select is(pg_temp.tbl(:'fin'), 1, 'a table set in advance survives a new list');
select ok(pg_temp.tbl(:'q3') between 1 and 5, 'a match not started is given a table from the new list');

select * from finish();
rollback;
