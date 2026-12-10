-- A match's own win condition before the match is made (migration
-- 20261205003207; the tournament page's match card, docs/design/
-- competition-page.md §8.0 c).
--
--   tdc_set_fixture_rules keeps the win condition alone on the place, checked
--     as a whole ruleset over the round's; null clears it
--   the match made there plays it, laid over the round's
--   refused once the match is made, to someone who does not run it, and for
--     keys other than the win condition
--   tdc_fixture_rules gives each place's own to anyone signed in
-- The tables are looked at as the test's own superuser (tests.sign_out).
begin;
\ir _helpers.psql
select plan(9);

select tests.create_user('Rule Dee') as dee \gset
select tests.create_user('Rule Stranger') as stranger \gset

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Rule Night', tests.rules()) as t \gset
select count(*) from public.tdc_add_walk_in_entrants(:'t', array['Ann', 'Ben', 'Cat', 'Dan']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t', true);
select tests.sign_out();
select f.id as s1 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 1 \gset
select f.id as s2 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 2 \gset
select f.id as fin from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 2 and f.position = 1 \gset

select tests.sign_in(:'dee');
select public.tdc_set_fixture_rules(:'s1', '{"win_condition_type": "best_of", "win_condition_target": 7, "max_match_minutes": 0}');
select is((select rules->>'win_condition_type' || ' ' || (rules->>'win_condition_target') from public.tdc_fixture_rules(:'t') where fixture_id = :'s1'), 'best_of 7', 'the place keeps its own win condition, as the page reads it');
select is((select count(*)::integer from public.tdc_fixture_rules(:'t')), 1, 'and no other place has one');

select public.tdc_create_fixture_match(:'s1') as m1 \gset
select public.tdc_create_fixture_match(:'s2') as m2 \gset
select tests.sign_out();
select is((select rules->>'win_condition_type' || ' ' || (rules->>'win_condition_target') from public.tbl_matches where id = :'m1'), 'best_of 7', 'the match made there plays it');
select is((select rules->>'discipline' from public.tbl_matches where id = :'m1'), (tests.rules())->>'discipline', 'over the round''s other rules');
select is((select rules->>'win_condition_type' from public.tbl_matches where id = :'m2'), (tests.rules())->>'win_condition_type', 'a place without one plays its round''s');

select tests.sign_in(:'dee');
select throws_ok($$ select public.tdc_set_fixture_rules('$$ || :'s1' || $$', '{"win_condition_type": "race_to", "win_condition_target": 3}') $$, 'P0001',
	'This match has started: its win condition is set on the match itself.', 'refused once the match is made');
select throws_ok($$ select public.tdc_set_fixture_rules('$$ || :'fin' || $$', '{"discipline": "9ball"}') $$, 'P0001',
	'TDC (Error): a match''s own rules are its win condition alone.', 'only the win condition');

select tests.sign_in(:'stranger');
select throws_ok($$ select public.tdc_set_fixture_rules('$$ || :'fin' || $$', null) $$, 'P0001',
	'Only the people running this tournament can set a match''s win condition.', 'refused to someone who does not run it');
select tests.sign_in_anon();
select throws_ok($$ select * from public.tdc_fixture_rules('$$ || :'t' || $$') $$, '42501', null, 'not read signed out');
select tests.sign_out();

select * from finish();
rollback;
