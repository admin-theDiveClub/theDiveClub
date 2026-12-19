-- One event card for each event at the top (migration 20261219140106): the list
-- read says each row's series, so a league's seasons and a tournament's nights
-- go under one card. A card with no picture shows its venue's (20261219142821):
-- the championship's read says each event's venues, as the list does.
begin;
\ir _helpers.psql
select plan(6);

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

-- ─── A venue's picture, on the championship's page ───
select id as dive, id::text || '/cards.jpg' as dive_pic from public.tbl_venues where slug = 'the-dive-club' \gset
update public.tbl_venues set picture_path = :'dive_pic' where id = :'dive';
delete from public.tbl_competition_venues where competition_id = :'t';
insert into public.tbl_competition_venues (competition_id, venue_id, position) values (:'t', :'dive', 1);
insert into public.tbl_championships (name) values ('Cards Championship') returning id as ch \gset
update public.tbl_series set championship_id = :'ch' where id = :'ts';
select tests.sign_in(:'dee');
select is(public.tdc_championship_view(:'ch') #>> '{series,0,events,0,venues,0,picture_path}', :'dive_pic',
	'the championship''s read says an event''s venue, its picture with it');
select is((select venues -> 0 ->> 'picture_path' from public.tdc_competitions_list(500) where id = :'t'), :'dive_pic',
	'as the list says it');
select tests.sign_out();

select * from finish();
rollback;
