-- A tournament of teams' Individual table (migration 20261220110304_tournament_players):
-- tdc_tournament_players is signed in only, as the draw is, and reads a tournament alone.
-- Its counts are the profile's (players.md, "How it counts"); the page check
-- competition-team-view compares them with a real import's.
begin;
\ir _helpers.psql
select plan(5);

select tests.create_user('Tpl Dee') as dee \gset
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Tpl Cup', tests.rules()) as t \gset
select public.tdc_create_league_with_season('Tpl League', tests.rules('{"team_size": 1}')) as l \gset
select tests.sign_out();

select ok(not has_function_privilege('anon', 'public.tdc_tournament_players(uuid)', 'execute'), 'a stranger may not read it');
select ok(has_function_privilege('authenticated', 'public.tdc_tournament_players(uuid)', 'execute'), 'anybody signed in may');

select tests.sign_in(:'dee');
select is(public.tdc_tournament_players(:'t'), '[]'::jsonb, 'a tournament nobody has played in has nobody');
select is(public.tdc_tournament_players(:'l'), '[]'::jsonb, 'a league is no tournament: nothing');
select is(public.tdc_tournament_players(gen_random_uuid()), '[]'::jsonb, 'an id that is nothing: nothing');
select tests.sign_out();

select * from finish();
rollback;
