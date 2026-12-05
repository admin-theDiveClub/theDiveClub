-- The season's own name (migration 20261205002739; the tournament page's
-- Season name card, docs/design/competition-page.md §8.0 c).
--
--   a series follows its first tournament's name until it has its own
--   tdc_set_series_name: whoever runs the tournament, 2 to 120 characters;
--     the name kept when the first tournament is renamed; empty gives it back
--   refused to someone who does not run it, and to someone signed out
-- The tables are looked at as the test's own superuser (tests.sign_out): a
-- player reads them only through the functions.
begin;
\ir _helpers.psql
select plan(10);

select tests.create_user('Season Dee') as dee \gset
select tests.create_user('Season Stranger') as stranger \gset

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Friday Nine', tests.rules()) as cup \gset
select public.tdc_set_tournament_recurring(:'cup', true);
select tests.sign_out();
select series_id as series from public.tbl_competitions where id = :'cup' \gset

select is((select name from public.tbl_series where id = :'series'), 'Friday Nine', 'a series starts with its first tournament''s name');
select tests.sign_in(:'dee');
select public.tdc_update_tournament(:'cup', p_name => 'Friday Nine-ball');
select tests.sign_out();
select is((select name from public.tbl_series where id = :'series'), 'Friday Nine-ball', 'and follows it while it has none of its own');

select tests.sign_in(:'dee');
select public.tdc_set_series_name(:'cup', '  Summer Fridays  ');
select tests.sign_out();
select is((select name || ' ' || name_own from public.tbl_series where id = :'series'), 'Summer Fridays true', 'named on its own, trimmed');
select tests.sign_in(:'dee');
select public.tdc_update_tournament(:'cup', p_name => 'Friday Nine-ball, week 1');
select is((public.tdc_competition_view(:'cup'))->'series'->>'name', 'Summer Fridays', 'its own name kept when the first tournament is renamed, as the page reads it');
select throws_ok($$ select public.tdc_set_series_name('$$ || :'cup' || $$', 'S') $$, 'P0001', 'A season''s name is 2 to 120 characters.', 'too short refused');
select throws_ok($$ select public.tdc_set_series_name('$$ || :'cup' || $$', repeat('x', 121)) $$, 'P0001', 'A season''s name is 2 to 120 characters.', 'too long refused');

select public.tdc_set_series_name(:'cup', '');
select tests.sign_out();
select is((select name || ' ' || name_own from public.tbl_series where id = :'series'), 'Friday Nine-ball, week 1 false', 'empty gives the name back to the first tournament''s');
select tests.sign_in(:'dee');
select public.tdc_update_tournament(:'cup', p_name => 'Friday Nine-ball, week 2');
select tests.sign_out();
select is((select name from public.tbl_series where id = :'series'), 'Friday Nine-ball, week 2', 'and follows it again');

select tests.sign_in(:'stranger');
select throws_ok($$ select public.tdc_set_series_name('$$ || :'cup' || $$', 'Taken over') $$, 'P0001', 'Only the people running this tournament can name its season.', 'refused to someone who does not run it');
select tests.sign_in_anon();
select throws_ok($$ select public.tdc_set_series_name('$$ || :'cup' || $$', 'Anon') $$, '42501', null, 'not for the signed out');
select tests.sign_out();

select * from finish();
rollback;
