-- One event card for each event at the top (migration 20261219140106): the list
-- read says each row's series, so a league's seasons and a tournament's nights
-- go under one card.
begin;
\ir _helpers.psql
select plan(4);

select tests.create_user('Cards Dee') as dee \gset
select tests.runs_many(:'dee');
select tests.sign_in(:'dee');
select 'Cards League ' || md5(random()::text) as league_name \gset
select public.tdc_create_league(:'league_name', tests.rules('{"team_size": 1}')) as l \gset
select public.tdc_create_league_season(:'l', 'Spring') as spring \gset
select public.tdc_create_league_season(:'l', 'Autumn') as autumn \gset
select public.tdc_create_tournament('Cards One-off', tests.rules()) as t \gset
select tests.sign_out();
select series_id as ts from public.tbl_competitions where id = :'t' \gset
select tests.sign_in(:'dee');

select is((select series_id from public.tdc_competitions_list(500) where id = :'spring'), :'l'::uuid,
	'a league season says its league');
select is((select series_id from public.tdc_competitions_list(500) where id = :'autumn'), :'l'::uuid,
	'and every season of it the same one');
select is((select series_id from public.tdc_competitions_list(500) where id = :'t'),
	:'ts'::uuid,
	'a tournament says its series');
select isnt((select series_id from public.tdc_competitions_list(500) where id = :'t'), :'l'::uuid,
	'which is not the league''s');
select tests.sign_out();

select * from finish();
rollback;
