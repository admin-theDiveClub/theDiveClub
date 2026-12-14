-- A sanctioned event first wherever events are listed (20261214120000; UV, 14 Dec),
-- each list saying which are: the Leagues and tournaments page signed in and out, a
-- club's page, the profile menu, a player's leagues, the owner's page. The older event
-- is the one sanctioned each time, so its date alone would have put it second.
begin;
\ir _helpers.psql
select plan(12);

select tests.create_user('Sf Site') as site \gset
select tests.create_user('Sf Dee') as dee \gset
select tests.create_user('Sf Ann') as ann \gset
select tests.player_of(:'ann') as pann \gset
select id as venue from public.tbl_venues where slug = 'the-dive-club' \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'venue', :'site', 'owner');

-- Two leagues and two tournaments, Ann in both leagues
select tests.sign_in(:'dee');
select public.tdc_create_league('Sf Old League', tests.rules('{"team_size": 1}')) as l1 \gset
select public.tdc_create_league_season(:'l1', 'Spring') as s1 \gset
select public.tdc_create_league('Sf New League', tests.rules('{"team_size": 1}')) as l2 \gset
select tests.sign_out();
select tests.runs_many(:'dee');
select tests.sign_in(:'dee');
select public.tdc_create_league_season(:'l2', 'Spring') as s2 \gset
select public.tdc_add_league_entrant(:'s1', :'pann');
select public.tdc_add_league_entrant(:'s2', :'pann');
select public.tdc_create_tournament('Sf Old Cup', tests.rules()) as t1 \gset
select public.tdc_create_tournament('Sf New Cup', tests.rules()) as t2 \gset
select tests.sign_out();
update public.tbl_competitions set is_listed = true, venue_id = :'venue' where id in (:'s1', :'s2', :'t1', :'t2');
update public.tbl_competitions set starts_on = date '2030-01-01', created_at = case when id = :'t1' then timestamptz '2026-01-02' else timestamptz '2026-01-01' end where id in (:'s1', :'t1');
update public.tbl_competitions set starts_on = date '2030-06-01', created_at = case when id = :'t2' then timestamptz '2026-06-02' else timestamptz '2026-06-01' end where id in (:'s2', :'t2');
update public.tbl_stages set starts_at = timestamptz '2030-01-01' where competition_id = :'t1';
update public.tbl_stages set starts_at = timestamptz '2030-06-01' where competition_id = :'t2';

-- Their names in the order a list gives them
create or replace function tests.names(p_sql text) returns text language plpgsql as $$
declare v text; begin execute 'select string_agg(name, '', '' order by n) from (select row_number() over () as n, * from (' || p_sql || ') q) x where name like ''Sf %''' into v; return v; end; $$;
\set listed 'select name from public.tdc_competitions_list(500)'

select tests.sign_in(:'ann');
select is(tests.names(:'listed'), 'Sf New Cup, Sf New League, Sf Old Cup, Sf Old League', 'none sanctioned: the newest first');
select is((select count(*)::integer from public.tdc_competitions_list(500) where sanctioned is not false), 0, 'and each says it is not');

select tests.sign_in(:'site');
select public.tdc_set_competition_sanctioned(:'s1', true);
select public.tdc_set_competition_sanctioned(:'t1', true);
select is(tests.names('select name from public.tdc_owner_events()'), 'Sf Old Cup, Sf Old League, Sf New Cup, Sf New League', 'the owner''s page: the sanctioned first');

select tests.sign_in(:'ann');
select is(tests.names(:'listed'), 'Sf Old Cup, Sf Old League, Sf New Cup, Sf New League', 'the list: the sanctioned first, the newest first among each');
select is((select string_agg(name, ', ' order by name) from public.tdc_competitions_list(500) where sanctioned), 'Sf Old Cup, Sf Old League', 'and it says which they are');
select is((select count(*)::integer from public.tdc_competitions_list(2) where sanctioned), 2, 'cut short, it is the sanctioned that stay');

select is((select string_agg(l->>'league_name' || ' ' || (l->>'sanctioned'), ', ' order by n) from jsonb_array_elements(public.tdc_my_active()->'leagues') with ordinality as x(l, n)),
	'Sf Old League true, Sf New League false', 'the profile menu''s leagues');
select is((select string_agg(t->>'league_name' || ' ' || (t->>'sanctioned'), ', ' order by n) from jsonb_array_elements(public.tdc_player_profile(:'pann')->'teams') with ordinality as x(t, n)),
	'Sf Old League true, Sf New League false', 'a player''s leagues');
select tests.sign_in(:'dee');
select is((select string_agg(t->>'name' || ' ' || (t->>'sanctioned'), ', ' order by n) from jsonb_array_elements(public.tdc_my_active()->'tournaments') with ordinality as x(t, n)),
	'Sf Old Cup true, Sf New Cup false', 'and its tournaments, for whoever runs them');

select tests.sign_in_anon();
select is(tests.names(:'listed'), 'Sf Old Cup, Sf Old League, Sf New Cup, Sf New League', 'signed out, the list the same');
select is((select string_agg(l->>'league_name' || ' ' || (l->>'sanctioned'), ', ' order by n) from jsonb_array_elements(public.tdc_venue_competitions(:'venue')->'leagues') with ordinality as x(l, n) where l->>'league_name' like 'Sf %'),
	'Sf Old League true, Sf New League false', 'a club''s leagues');
select is((select string_agg(t->>'name' || ' ' || (t->>'sanctioned'), ', ' order by n) from jsonb_array_elements(public.tdc_venue_competitions(:'venue')->'tournaments') with ordinality as x(t, n) where t->>'name' like 'Sf %'),
	'Sf Old Cup true, Sf New Cup false', 'and its tournaments');

select * from finish();
rollback;
