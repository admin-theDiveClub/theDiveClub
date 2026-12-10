-- Tournament tables (migration 20261202063345, UV 2 Dec): the tables a
-- tournament uses, handed out as matches become ready and as matches finish,
-- and the director's own choice for a match.
begin;
\ir _helpers.psql
select plan(25);

select tests.create_user('Tt Dee') as dee \gset
select tests.create_user('Tt Stranger') as stranger \gset

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Table Night', tests.rules()) as t \gset
-- Eight confirmed and the draw filled: four first-round matches.
select count(*) from public.tdc_add_walk_in_entrants(:'t',
	array['Ann', 'Ben', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t', true);
select tests.sign_out();
-- Tables need a venue (UV, 3 Dec): the tournament is played at one.
insert into public.tbl_venues (name, slug) values ('Tt Club', 'tt-club') returning id as venue \gset
insert into public.tbl_competition_venues (competition_id, venue_id, position) values (:'t', :'venue', 1);

select f.id as f1 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.round = 1 and f.position = 1 \gset
select f.id as f2 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.round = 1 and f.position = 2 \gset
select f.id as f3 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.round = 1 and f.position = 3 \gset
select f.id as f4 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.round = 1 and f.position = 4 \gset
select f.id as sf1 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.round = 2 and f.position = 1 \gset

create function pg_temp.tbl(p uuid) returns integer language sql security definer as
	$$ select table_no from public.tbl_tournament_fixtures where id = p $$;
create function pg_temp.manual(p uuid) returns boolean language sql security definer as
	$$ select table_manual from public.tbl_tournament_fixtures where id = p $$;
create function pg_temp.in_use(p_t uuid, p_table integer) returns integer language sql security definer as
	$$ select count(*)::integer from public.tbl_tournament_fixtures
		where tournament_id = p_t and table_no = p_table and not private.tdc_fixture_finished(id) $$;

-- 1. Setting the tables.
select tests.sign_in(:'stranger');
select throws_ok(format('select public.tdc_set_tournament_tables(%L, %L)', :'t', '{1,2}'),
	'Only the people running this tournament can set its tables.', 'a stranger cannot set the tables');
select tests.sign_in(:'dee');
select throws_ok(format('select public.tdc_set_tournament_tables(%L, %L)', :'t', '{0,2}'),
	'A table number is from 1 to 999.', 'a table 0 is refused');
select is(public.tdc_set_tournament_tables(:'t', '{3,1,2,3}'), '{1,2,3}'::integer[],
	'the list is kept sorted, each table once');

-- 2. Handed out at once, in the draw's order, as far as they go.
select is(array[pg_temp.tbl(:'f1'), pg_temp.tbl(:'f2'), pg_temp.tbl(:'f3')], '{1,2,3}'::integer[],
	'the first three matches get tables 1, 2 and 3');
select is(pg_temp.tbl(:'f4'), null, 'the fourth waits: no table is free');
select is(pg_temp.tbl(:'sf1'), null, 'a match whose players are not known gets none');
select is((select table_no from public.tdc_tournament_draw(:'t') where fixture_id = :'f2'), 2,
	'the draw read carries the table');

-- 3. A match being played keeps its table; a finished one hands it on.
select public.tdc_create_fixture_match(:'f2') as m2 \gset
select public.tdc_resolve_draw(:'t');
select is(pg_temp.tbl(:'f4'), null, 'a started match still holds its table');
select tests.sign_out();
update public.tbl_matches set status = 'complete' where id = :'m2';
select tests.sign_in(:'dee');
select public.tdc_resolve_draw(:'t');
select is(pg_temp.tbl(:'f4'), 2, 'once it is finished its table goes to the match waiting');
select is(pg_temp.tbl(:'f2'), 2, 'and the finished match keeps its number, as where it was played');

-- An award frees a table too.
select tests.sign_out();
update public.tbl_fixtures
	set advanced_entry_id = home_entry_id, advance_reason = 'walkover' where id = :'f1';
select tests.sign_in(:'dee');
select public.tdc_resolve_draw(:'t');
select is(pg_temp.tbl(:'sf1'), null, 'the semi-final still waits for its second player');
select is(pg_temp.in_use(:'t', 1), 0,
	'and table 1 is free, with nobody waiting');

-- 4. The director's choice.
select throws_like(format('select public.tdc_set_fixture_table(%L, 3)', :'f4'),
	'Table 3 is in use: % v %. Swap the two matches'' tables?',
	'a table in use is refused once, naming the match on it');
select throws_ok(format('select public.tdc_set_fixture_table(%L, 3)', :'f4'), 'TDCTS', null,
	'with the code the page asks on');
select public.tdc_set_fixture_table(:'f4', 3, p_swap => true);
select is(array[pg_temp.tbl(:'f4'), pg_temp.tbl(:'f3')], '{3,2}'::integer[],
	'sent again with swap, the two matches swap tables');
select ok(pg_temp.manual(:'f4'),
	'the one the director set is marked set by hand');

select public.tdc_set_fixture_table(:'f4', null);
select is(pg_temp.tbl(:'f4'), null, 'no table: the match is held without one');
select public.tdc_resolve_draw(:'t');
select is(pg_temp.tbl(:'f4'), null, 'and auto leaves it alone');

select public.tdc_set_fixture_table(:'f4', p_auto => true);
select ok(pg_temp.tbl(:'f4') in (1, 3), 'back to automatic, it gets a free table');
select ok(not pg_temp.manual(:'f4'),
	'and is no longer marked set by hand');

select lives_ok(format('select public.tdc_set_fixture_table(%L, 12)', :'f3'),
	'a table outside the list may be chosen');

-- 5. A new list is used from the start for matches not yet started.
select public.tdc_set_fixture_table(:'f4', p_auto => true);
select public.tdc_set_tournament_tables(:'t', '{7,8}');
select is(pg_temp.tbl(:'f4'), 7, 'a match not started takes a table from the new list');
select is(pg_temp.tbl(:'f3'), 12, 'one set by hand keeps its table');

-- 6. A slot emptied gives its auto table back.
select tests.sign_out();
update public.tbl_fixtures set away_entry_id = null where id = :'f4';
select tests.sign_in(:'dee');
select public.tdc_resolve_draw(:'t');
select is(pg_temp.tbl(:'f4'), null, 'a match no longer ready gives its table back');

-- 7. Nothing written from the browser.
select tests.sign_in(:'stranger');
select throws_ok(format('select public.tdc_set_fixture_table(%L, 1)', :'f1'),
	'Only the people running this tournament can set its tables.', 'a stranger cannot set a match''s table');

select * from finish();
rollback;
