-- Matches start on their own, a setting (migration 20261205002934; the
-- tournament page's Format card, docs/design/competition-page.md §8.0 c).
--
--   on by default, and the page's read says it
--   off (tdc_set_stage_auto_start): a result still moves the winner on, but
--     the match it makes ready waits for the director
--   the next tournament carries it
--   whoever runs it only
-- The tables are looked at as the test's own superuser (tests.sign_out).
begin;
\ir _helpers.psql
select plan(9);

select tests.create_user('Auto Dee') as dee \gset
select tests.create_user('Auto Stranger') as stranger \gset

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Auto Night', tests.rules()) as t \gset
select count(*) from public.tdc_add_walk_in_entrants(:'t', array['Ann', 'Ben', 'Cat', 'Dan']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t', true);
select tests.sign_out();
-- As test 138: the final cleared of anybody the draw placed there
update public.tbl_fixtures set home_entry_id = null where stage_id = private.tdc_tournament_stage(:'t') and round > 1 and home_source_type = 'winner_of';
update public.tbl_fixtures set away_entry_id = null where stage_id = private.tdc_tournament_stage(:'t') and round > 1 and away_source_type = 'winner_of';
select f.id as s1 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 1 \gset
select f.id as s2 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 2 \gset
select f.id as fin from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 2 and f.position = 1 \gset

select tests.sign_in(:'dee');
select is((public.tdc_competition_view(:'t'))->'stages'->0->>'auto_start', 'true', 'on by default, and the page''s read says so');

-- Off: both finalists known, the final waits
select public.tdc_set_stage_auto_start(:'t', false);
select is((public.tdc_competition_view(:'t'))->'stages'->0->>'auto_start', 'false', 'turned off');
select public.tdc_create_fixture_match(:'s1') as m1 \gset
select public.tdc_create_fixture_match(:'s2') as m2 \gset
select public.tdc_set_match_override(:'m1', 5, 2, 'Entered on the draw', 'final');
select public.tdc_set_match_override(:'m2', 5, 3, 'Entered on the draw', 'final');
select public.tdc_resolve_draw(:'t');
select tests.sign_out();
select ok((select home_entrant_id is not null and away_entrant_id is not null from public.tbl_tournament_fixtures where id = :'fin'), 'the winners still move on');
select is((select match_id from public.tbl_tournament_fixtures where id = :'fin'), null, 'but the final is not started');

-- The director starts it
select tests.sign_in(:'dee');
select isnt(public.tdc_create_fixture_match(:'fin'), null, 'the director starts it');

-- The next tournament carries it
select public.tdc_set_tournament_recurring(:'t', true);
select public.tdc_next_tournament(:'t', null, 'Auto Night 2') as t2 \gset
select tests.sign_out();
select is((select auto_start from public.tbl_stages where competition_id = :'t2' and position = 1), false, 'the next tournament carries it');

-- Whoever runs it only
select tests.sign_in(:'stranger');
select throws_ok($$ select public.tdc_set_stage_auto_start('$$ || :'t' || $$', true) $$, 'P0001', 'Only the people running this tournament can change how its matches start.', 'refused to someone who does not run it');
select tests.sign_in_anon();
select throws_ok($$ select public.tdc_set_stage_auto_start('$$ || :'t' || $$', true) $$, '42501', null, 'not for the signed out');
select tests.sign_out();
select throws_ok($$ select public.tdc_set_stage_auto_start('00000000-0000-4000-8000-000000000000', true) $$, 'P0001', null, 'an unknown tournament said');

select * from finish();
rollback;
