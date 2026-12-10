-- A finished match given a table afterwards (migration 20261205160104; UV,
-- 5 Dec: tables kept on matches, "retroactively").
--
--   a finished match takes a table another ready match has, without the swap
--   question and without moving that match off it
--   the number is kept on the finished match, set by hand, as the page reads it
-- The tables are looked at as the test's own superuser (pg_temp, security
-- definer).
begin;
\ir _helpers.psql
select plan(5);

select tests.create_user('Retro Dee') as dee \gset

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Retro Night', tests.rules()) as t \gset
select count(*) from public.tdc_add_walk_in_entrants(:'t', array['Ann', 'Ben', 'Cat', 'Dan']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t', true);
select tests.sign_out();
insert into public.tbl_venues (name, slug) values ('Retro Club', 'retro-club') returning id as venue \gset
insert into public.tbl_competition_venues (competition_id, venue_id, position) values (:'t', :'venue', 1);
select f.id as f1 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 1 \gset
select f.id as f2 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 2 \gset

create function pg_temp.tbl(p uuid) returns integer language sql security definer as
	$$ select table_no from public.tbl_tournament_fixtures where id = p $$;
create function pg_temp.manual(p uuid) returns boolean language sql security definer as
	$$ select table_manual from public.tbl_tournament_fixtures where id = p $$;

select tests.sign_in(:'dee');
select public.tdc_set_tournament_tables(:'t', '{1,2}');
-- The first match played and finished; the second still to play, on table 2
select public.tdc_create_fixture_match(:'f1') as m1 \gset
select public.tdc_set_match_override(:'m1', 5, 2, 'Entered on the draw', 'final');
select is(pg_temp.tbl(:'f2'), 2, 'the match still to play has table 2');

select lives_ok(format('select public.tdc_set_fixture_table(%L, 2)', :'f1'),
	'a finished match given table 2 afterwards: no swap question');
select is(pg_temp.tbl(:'f1'), 2, 'the finished match keeps table 2');
select is(pg_temp.tbl(:'f2'), 2, 'and the match still to play was not moved off it');
select is((select table_no || ' ' || table_manual from public.tdc_tournament_draw(:'t') where fixture_id = :'f1'), '2 true',
	'set by hand, as the page reads it');
select tests.sign_out();

select * from finish();
rollback;
