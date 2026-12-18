-- The tournament page's read, tdc_competition_view (migration
-- 20261204175408; docs/design/competition-page.md, step 1).
--
--   signed in: any tournament, its banner and tiles, the officials with their
--     pictures, the venues in order, the draw's state, where the caller stands
--   signed out: only a tournament visible to the public; otherwise null, as
--     for no such tournament
--   a league season is answered too since 7 Dec (migration 20261207110424),
--     by its own rule: test 151
--   the exact keys, so a later opening fails here
begin;
\ir _helpers.psql
select plan(32);

select tests.create_user('View Dee') as dee \gset
select tests.create_user('View Ann') as ann \gset
select tests.create_user('View Bob') as bob \gset
select tests.create_user('View Ref') as ref \gset
select tests.create_user('View Stranger') as stranger \gset
select tests.player_of(:'dee') as pdee \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'bob') as pbob \gset
update public.tbl_players set avatar_path = id::text || '/face.webp' where id = :'pdee';

insert into public.tbl_venues (name, slug) values ('View One', 'view-one') returning id as one \gset
insert into public.tbl_venues (name, slug) values ('View Two', 'view-two') returning id as two \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'one', :'dee', 'admin'), (:'two', :'dee', 'admin');

select tests.sign_in(:'dee');
select public.tdc_create_tournament('View Cup', tests.rules()) as cup \gset
select public.tdc_create_tournament('View Open', tests.rules(), p_is_listed => true) as open \gset
select public.tdc_set_tournament_venues(:'cup', array[:'two', :'one']::uuid[]);
select public.tdc_add_competition_role(:'cup', tests.player_of(:'ref'), 'referee');
select public.tdc_add_entrant(:'cup', :'pann', 'confirmed');
select public.tdc_add_entrant(:'cup', :'pbob', 'interested');

-- As the director
select public.tdc_competition_view(:'cup') as v \gset
select is((:'v'::jsonb)->'competition'->>'name', 'View Cup', 'the name');
select is((:'v'::jsonb)->'competition'->>'i_run_it', 'true', 'the director runs it');
select is((select string_agg(e->>'name', '|' order by o) from jsonb_array_elements((:'v'::jsonb)->'competition'->'venues') with ordinality x(e, o)),
	'View Two|View One', 'the venues in the order chosen');
select is((select string_agg(e->>'role', ',' order by o) from jsonb_array_elements((:'v'::jsonb)->'officials') with ordinality x(e, o)),
	'director,referee', 'the officials, highest rank first');
select is((:'v'::jsonb)->'officials'->0->>'display_name', 'View Dee', 'the director by name');
select is((:'v'::jsonb)->'officials'->0->>'avatar_path', :'pdee' || '/face.webp', 'with their picture');
select is((:'v'::jsonb)->'officials'->0->>'role_name', 'Tournament director', 'and the role''s name');
select is(jsonb_array_length((:'v'::jsonb)->'stages'), 1, 'one stage');
select is((:'v'::jsonb)->'stages'->0->>'format', 'single_elimination', 'its format');
select is((:'v'::jsonb)->'stages'->0->>'state', 'none', 'no draw yet, with one confirmed');
select is((:'v'::jsonb)->'competition'->'settings'->>'side_size' || ' ' || ((:'v'::jsonb)->'competition'->'settings'->>'play')
	|| ' ' || ((:'v'::jsonb)->'competition'->'settings'->>'entry_mode'), '1 singles director_only', 'the settings');
select is((:'v'::jsonb)->'competition'->'rules'->>'win_condition_type' || ' ' || ((:'v'::jsonb)->'competition'->'rules'->>'version')
	|| ' ' || ((:'v'::jsonb)->'competition'->'rules'->>'sport'), 'race_to 4 cue_sports', 'the ruleset, version 4');
select is((:'v'::jsonb)->'competition'->>'entries_count' || '/' || ((:'v'::jsonb)->'competition'->>'confirmed_count'), '2/1',
	'entries and the confirmed counted');
select is((:'v'::jsonb)->'competition'->>'status', (select status from public.tdc_tournament_status(:'cup')),
	'the status as today''s read gives it');
select is((:'v'::jsonb)->'competition'->>'would_be_status', (select would_be from public.tdc_tournament_status(:'cup')),
	'and what Automatic would say');
select is((:'v'::jsonb)->'series'->>'called' || ' ' || ((:'v'::jsonb)->'series'->>'recurring')
	|| ' ' || jsonb_array_length((:'v'::jsonb)->'series'->'competitions'), 'tournament false 1', 'the series');
select is((:'v'::jsonb)->'me'->>'player_id', :'pdee', 'me: the director''s player');
select is((:'v'::jsonb)->'me'->>'entry_id', null, 'not entered');
select is((select string_agg(k, ',' order by k) from jsonb_object_keys(:'v'::jsonb) k),
	'competition,me,officials,series,stages', 'the exact keys');
select is((select string_agg(k, ',' order by k) from jsonb_object_keys((:'v'::jsonb)->'competition') k),
	'competition_id,confirmed_count,ends_on,entries_count,fee_count,i_run_it,my_rank,name,picture_path,rules,settings,short_code,starts_on,status,status_manual,venue,venues,would_be_status',
	'the competition''s exact keys');
select is((select string_agg(k, ',' order by k) from jsonb_object_keys((:'v'::jsonb)->'competition'->'settings') k),
	'accounts_required,captains_claim,credit_price,cuescore_id,entry_fee_cash,entry_fee_credits,entry_fee_currency,entry_fee_in,entry_mode,is_listed,join_requests,max_entries,max_reserves,paid_confirms,payment_by,play,prize,public_shows_players,sanctioned,scotch,side_size',
	'every competition setting');

-- As an entrant, and as someone not in it
select tests.sign_in(:'ann');
select is((public.tdc_competition_view(:'cup'))->'competition'->>'i_run_it', 'false', 'an entrant does not run it');
select is((public.tdc_competition_view(:'cup'))->'me'->>'status', 'confirmed', 'me: confirmed');
select isnt((public.tdc_competition_view(:'cup'))->'me'->>'entity_id', null, 'through their own entity');
select tests.sign_in(:'bob');
select is((public.tdc_competition_view(:'cup'))->'me'->>'status', 'interested', 'me: interested');
select tests.sign_in(:'stranger');
select is((public.tdc_competition_view(:'cup'))->'me'->>'entry_id' || '', null, 'signed in, not entered: seen, no entry');

-- The draw's state follows play
select tests.sign_in(:'dee');
select public.tdc_set_entrant(entrant_id, p_status => 'confirmed') from public.tdc_tournament_entrants(:'cup') where player_id = :'pbob';
select public.tdc_generate_draw(:'cup', true);  -- no draw makes itself (20261210131229)
select is((public.tdc_competition_view(:'cup'))->'stages'->0->>'state', 'draft', 'a draw filled: draft');
select public.tdc_create_fixture_match(fixture_id) from public.tdc_tournament_draw(:'cup') where round = 1 and home_entrant_id is not null and away_entrant_id is not null;
select is((public.tdc_competition_view(:'cup'))->'stages'->0->>'state', 'live', 'a match started: live');

-- Signed out
select tests.sign_in_anon();
select is(public.tdc_competition_view(:'cup'), null, 'signed out: nothing of a tournament not public');
select is((public.tdc_competition_view(:'open'))->'competition'->>'name' || ' ' || ((public.tdc_competition_view(:'open'))->'competition'->>'i_run_it'),
	'View Open false', 'a public one, run by nobody looking');
select is(public.tdc_competition_view(gen_random_uuid()), null, 'no such tournament: null');

-- A league season is read here too (7 Dec), under its own id: test 151
select tests.sign_in(:'dee');
select public.tdc_create_league('View League', tests.rules('{"team_size": 1}')) as league \gset
select public.tdc_create_league_season(:'league', 'Spring') as season \gset
select is((public.tdc_competition_view(:'season'))->'series'->>'called', 'league', 'a league season answers, called a league');
select tests.sign_out();

select * from finish();
rollback;
