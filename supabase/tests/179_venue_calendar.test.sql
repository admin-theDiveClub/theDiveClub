-- A club's calendar (migration venue_calendar, 13 Dec): the days its listed
-- leagues and tournaments are played there, by state, in its own timezone, signed out too.
begin;
\ir _helpers.psql
select plan(15);

select tests.create_user('Vk Owner') as owner \gset
insert into public.tbl_venues (name, slug) values ('Dates Club', 'dates-club') returning id as club \gset
insert into public.tbl_venues (name, slug) values ('Other Club', 'other-club') returning id as other \gset
insert into public.tbl_venues (name, slug, active) values ('Dark Club', 'dark-club', false) returning id as dark \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'club', :'owner', 'owner'), (:'other', :'owner', 'owner'), (:'dark', :'owner', 'owner');

select tests.sign_in(:'owner');
select public.tdc_create_league('Dated League', tests.rules('{"team_size": 2}'), :'club') as l1 \gset
select public.tdc_create_league_season(:'l1', 'Spring') as s1 \gset
select public.tdc_create_league('Planned League', tests.rules('{"team_size": 2}'), :'club') as l2 \gset
select public.tdc_create_league_season(:'l2', 'Spring') as s2 \gset
select public.tdc_create_league('Hidden League', tests.rules('{"team_size": 2}'), :'club') as l3 \gset
select public.tdc_create_league_season(:'l3', 'Spring') as s3 \gset
select public.tdc_create_tournament('Shown Night', tests.rules(), 'single_elimination', :'club') as t1 \gset
select public.tdc_create_tournament('Called Off', tests.rules(), 'single_elimination', :'club') as t2 \gset
select public.tdc_create_team(:'s1', 'Team ' || n) from generate_series(1, 6) n;
select public.tdc_add_league_fixture(:'s1', 1, (select id from public.tbl_teams where league_season_id = :'s1' and name = 'Team 1'),
	(select id from public.tbl_teams where league_season_id = :'s1' and name = 'Team 2'));
select public.tdc_add_league_fixture(:'s1', 1, (select id from public.tbl_teams where league_season_id = :'s1' and name = 'Team 3'),
	(select id from public.tbl_teams where league_season_id = :'s1' and name = 'Team 4'), '2027-01-14 19:00+02');
select public.tdc_add_league_fixture(:'s1', 1, (select id from public.tbl_teams where league_season_id = :'s1' and name = 'Team 5'),
	(select id from public.tbl_teams where league_season_id = :'s1' and name = 'Team 6'), '2027-01-15 19:00+02', p_venue_id => :'other');
select tests.sign_out();

select is((select public.tdc_venue_calendar(:'club')), '{"upcoming": [], "running": [], "finished": [], "other": [], "plans": []}'::jsonb, 'nothing listed: nothing marked');

update public.tbl_competitions set is_listed = true where id in (:'s1', :'s2', :'t1', :'t2');
update public.tbl_competitions set is_listed = false where id = :'s3';
update public.tbl_competitions set status = 'cancelled', status_manual = true where id = :'t2';
delete from public.tbl_competition_venues where competition_id in (:'s1', :'s2', :'s3', :'t1', :'t2');
update public.tbl_competitions set status = 'in_progress' where id = :'s1';
update public.tbl_competitions set starts_on = '2027-01-05', ends_on = '2027-03-30' where id in (:'s1', :'s2', :'s3');
update public.tbl_competitions set status = 'open' where id = :'s2';
update public.tbl_competitions set schedule = '{"weekday": 1, "every": 2, "skipped": ["2027-01-19"]}' where id = :'s2';

-- The dated league: 23:30 at the club (21:30 in UTC); a night with no match yet;
-- a match moved to its own day; a match and a night at another club
update public.tbl_stages set starts_at = '2027-01-12 23:30+02' where competition_id = :'s1' and position = 1;
insert into public.tbl_stages (competition_id, position, name, format, starts_at) values
	(:'s1', 102, 'Two', 'fixed', '2027-01-19 00:30+02');
insert into public.tbl_stages (competition_id, position, name, format, starts_at, venue_id) values
	(:'s1', 103, 'Three', 'fixed', '2027-01-26 19:00+02', :'other');
insert into public.tbl_stages (competition_id, position, name, format, starts_at) values
	(:'s3', 101, 'One', 'fixed', '2027-02-01 19:00+02');
update public.tbl_stages set starts_at = '2027-01-16 10:00+02' where competition_id = :'t1' and position = 1;
update public.tbl_stages set starts_at = '2027-01-18 10:00+02' where competition_id = :'t2' and position = 1;

select tests.sign_in_anon();
select public.tdc_venue_calendar(:'club') as cal \gset
select is(:'cal'::jsonb -> 'running', '["2027-01-12", "2027-01-14", "2027-01-19"]'::jsonb,
	'a night with a match, a match on its own day and a night not yet paired, as days at the club');
select ok(not (:'cal'::jsonb -> 'running') ? '2027-01-15', 'a match at another club is not marked');
select ok(not (:'cal'::jsonb -> 'running') ? '2027-01-26', 'nor a night at another club');
select ok(not (:'cal'::jsonb -> 'running') ? '2027-02-01', 'nor a league that is not listed');
select is(public.tdc_venue_calendar(:'other') -> 'running', '["2027-01-15", "2027-01-26"]'::jsonb, 'they are the other club''s');
select is(:'cal'::jsonb -> 'upcoming', '["2027-01-16"]'::jsonb, 'a tournament not started, its first day');
select is(:'cal'::jsonb -> 'other', '["2027-01-18"]'::jsonb, 'a cancelled one is in no other state');
select is(:'cal'::jsonb -> 'plans', '[{"state": "upcoming", "first": "2027-01-05", "last": "2027-03-30", "weekday": 1, "every": 2, "skipped": ["2027-01-19"]}]'::jsonb,
	'a league with nothing dated: its dates and its night of the week, and that league alone');
select is(public.tdc_venue_calendar(:'dark'), null, 'a closed club answers nobody signed out');

select tests.sign_in(:'owner');
select isnt(public.tdc_venue_calendar(:'dark'), null, 'but does its owner');
select tests.sign_out();

-- A tournament with a day and no time; then a league played at another club's
update public.tbl_stages set starts_at = null where competition_id = :'t1';
update public.tbl_competitions set starts_on = '2027-01-17' where id = :'t1';
select is(public.tdc_venue_calendar(:'club') -> 'upcoming', '["2027-01-17"]'::jsonb, 'a tournament with a day and no time yet');
update public.tbl_competitions set status = 'complete' where id = :'s1';
select is(public.tdc_venue_calendar(:'club') -> 'finished', '["2027-01-12", "2027-01-14", "2027-01-19"]'::jsonb, 'a season over: its nights are finished');
insert into public.tbl_competition_venues (competition_id, venue_id, position) values (:'s2', :'other', 1);
select is(public.tdc_venue_calendar(:'club') -> 'plans', '[]'::jsonb, 'played at another club: not marked at the one it belongs to');
select is(jsonb_array_length(public.tdc_venue_calendar(:'other') -> 'plans'), 1, 'but where it is played');

select * from finish();
rollback;
