-- Visible to public starts on for a new event (20261219111020; UV, 19 Dec):
--
--   a league and its first season, asked to be visible, are; players still join
--     straight away
--   asked nothing (the demo), the season stays hidden, as before
--   a later season starts hidden
begin;
\ir _helpers.psql
select plan(4);

select tests.create_user('Vp Dee') as dee \gset

select tests.sign_in(:'dee');
select public.tdc_create_league_with_season('Vp Shown', tests.rules('{"team_size": 1}'), p_is_listed => true) as shown \gset
select public.tdc_create_league_with_season('Vp Quiet', tests.rules('{"team_size": 1}')) as quiet \gset
select tests.sign_out();

select is((select is_listed from public.tbl_league_seasons where id = :'shown'), true, 'asked to be visible: the season is');
select is((select entry_mode from public.tbl_league_seasons where id = :'shown'), 'self_confirm', 'players still join straight away');
select is((select is_listed from public.tbl_league_seasons where id = :'quiet'), false, 'asked nothing, as the demo: hidden');

select league_id as l from public.tbl_league_seasons where id = :'shown' \gset
select tests.sign_in(:'dee');
select public.tdc_create_league_season(:'l', 'Vp Next') as next \gset
select tests.sign_out();
select is((select is_listed from public.tbl_league_seasons where id = :'next'), false, 'a later season starts hidden');

select * from finish();
rollback;
