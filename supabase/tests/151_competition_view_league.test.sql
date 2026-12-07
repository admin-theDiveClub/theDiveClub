-- A league season on the competition page (migration 20261207110424;
-- docs/design/new-ui.md §5.1, chunk P3).
--
--   tdc_competition_view answers for a season: signed in, any season; signed
--     out, only one visible to the public, otherwise null as for no such
--     season (test 069's rule)
--   a stranger: who runs it by name, picture and role, no player's id, no
--     document path, no other season that is not visible itself
--   where the one looking stands, in the league's words
--   the exact keys, so a later opening fails here
--   a season's notes: whoever runs it, 2,000 characters, blank clears, kept
--     through the season's other writes
--   a season's schedule settings: laid over those kept, a null takes one
--     away, every value checked, kept through the season's other writes
--   neither writer takes a tournament
begin;
\ir _helpers.psql
select plan(66);

select tests.create_user('Lv Dee') as dee \gset
select tests.create_user('Lv Ann') as ann \gset
select tests.create_user('Lv Bob') as bob \gset
select tests.create_user('Lv Cy') as cy \gset
select tests.create_user('Lv Ref') as ref \gset
select tests.create_user('Lv Stranger') as stranger \gset
select tests.player_of(:'dee') as pdee \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'bob') as pbob \gset
select tests.player_of(:'cy') as pcy \gset
select tests.player_of(:'ref') as pref \gset
update public.tbl_players set avatar_path = id::text || '/face.webp' where id = :'pdee';

insert into public.tbl_venues (name, slug) values ('Lv One', 'lv-one') returning id as one \gset
insert into public.tbl_venues (name, slug) values ('Lv Two', 'lv-two') returning id as two \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'one', :'dee', 'admin'), (:'two', :'dee', 'admin');

select tests.sign_in(:'dee');
select public.tdc_create_league('Lv Singles', tests.rules('{"team_size": 1}')) as league \gset
select public.tdc_create_league_season(:'league', 'Summer', p_starts_on => '2027-01-04', p_ends_on => '2027-03-29') as season \gset
select public.tdc_create_league_season(:'league', 'Winter') as winter \gset
select public.tdc_set_league_season_venues(:'season', array[:'two', :'one']::uuid[]);
select public.tdc_add_league_role(:'season', :'pref', 'referee');
select public.tdc_add_league_entrant(:'season', :'pann');
select public.tdc_add_league_entrant(:'season', :'pbob', p_status => 'interested');
select public.tdc_add_league_entrant(:'season', :'pcy');
select public.tdc_create_tournament('Lv Cup', tests.rules()) as cup \gset

-- ─── As whoever runs it ───

select public.tdc_competition_view(:'season') as v \gset
select is((:'v'::jsonb)->'competition'->>'name', 'Summer', 'the season''s name');
select is((:'v'::jsonb)->'competition'->>'competition_id', :'season', 'under its own id');
select is((:'v'::jsonb)->'series'->>'name' || ' ' || ((:'v'::jsonb)->'series'->>'called'), 'Lv Singles league', 'its league, called a league');
select is((:'v'::jsonb)->'competition'->>'i_run_it' || ' ' || ((:'v'::jsonb)->'series'->>'i_may_manage'), 'true true',
	'the director runs the season and may manage the league');
select is((:'v'::jsonb)->'competition'->>'status' || ' ' || ((:'v'::jsonb)->'competition'->>'status_manual'), 'open true',
	'taking entries, in the competition''s words, set by hand');
select is((:'v'::jsonb)->'competition'->>'would_be_status', null, 'no status of its own accord');
select is((:'v'::jsonb)->'competition'->>'starts_on' || ' ' || ((:'v'::jsonb)->'competition'->>'ends_on'), '2027-01-04 2027-03-29', 'its dates');
select is((select string_agg(e->>'name', '|' order by o) from jsonb_array_elements((:'v'::jsonb)->'competition'->'venues') with ordinality x(e, o)),
	'Lv Two|Lv One', 'the venues in the order chosen');
select is((:'v'::jsonb)->'competition'->'settings'->>'side_size' || ' ' || ((:'v'::jsonb)->'competition'->'settings'->>'play')
	|| ' ' || ((:'v'::jsonb)->'competition'->'settings'->>'entry_mode') || ' ' || ((:'v'::jsonb)->'competition'->'settings'->>'accounts_required'),
	'1 singles director_only true', 'the settings: singles, accounts only');
select is((:'v'::jsonb)->'competition'->'rules', (select rules from public.tdc_league_season_info(:'season')),
	'the ruleset as the league''s own read gives it');
select is((:'v'::jsonb)->'competition'->>'entries_count' || '/' || ((:'v'::jsonb)->'competition'->>'confirmed_count'), '3/2',
	'in the league and with a name down, and those in the league');
select is((select players || '/' || interested from public.tdc_league_join_info(:'season')), '2/1', 'as the league''s own read counts them');
select is((:'v'::jsonb)->'competition'->>'notes', null, 'no notes yet');
select is((:'v'::jsonb)->'competition'->'schedule', '{}'::jsonb, 'no schedule settings yet');
select is((:'v'::jsonb)->'stages', '[]'::jsonb, 'no nights shown yet');
select is((select string_agg(e->>'role', ',' order by o) from jsonb_array_elements((:'v'::jsonb)->'officials') with ordinality x(e, o)),
	'director,referee', 'the officials, highest rank first');
select is((:'v'::jsonb)->'officials'->0->>'display_name' || ' ' || ((:'v'::jsonb)->'officials'->0->>'role_name'), 'Lv Dee League director',
	'the director by name, as the league''s');
select is((:'v'::jsonb)->'officials'->0->>'avatar_path', :'pdee' || '/face.webp', 'with their picture');
select is((:'v'::jsonb)->'officials'->1->>'role_id', (select role_id::text from public.tdc_league_officials(:'season') where role = 'referee'),
	'and the role''s own id, which removing it takes');
select is((select string_agg(o->>'name', ',' order by o->>'name') from jsonb_array_elements((:'v'::jsonb)->'series'->'competitions') o),
	'Summer,Winter', 'the league''s seasons');
select is((:'v'::jsonb)->'me'->>'player_id' || ' ' || coalesce((:'v'::jsonb)->'me'->>'status', 'none'), :'pdee' || ' none',
	'me: the director, not in the league');
select is((select string_agg(k, ',' order by k) from jsonb_object_keys(:'v'::jsonb) k),
	'competition,me,officials,series,stages', 'the exact keys, as a tournament''s');
select is((select string_agg(k, ',' order by k) from jsonb_object_keys((:'v'::jsonb)->'competition') k),
	'competition_id,confirmed_count,ends_on,entries_count,i_run_it,my_rank,name,notes,picture_path,rules,schedule,settings,short_code,starts_on,status,status_manual,venue,venues,would_be_status',
	'the competition''s exact keys: a tournament''s, with notes and schedule');
select is((select string_agg(k, ',' order by k) from jsonb_object_keys((:'v'::jsonb)->'competition'->'settings') k),
	'accounts_required,captains_claim,entry_fee_credits,entry_mode,is_listed,join_requests,max_entries,max_reserves,paid_confirms,payment_by,play,public_shows_players,sanctioned,side_size',
	'every competition setting');
select is((select string_agg(k, ',' order by k) from jsonb_object_keys((:'v'::jsonb)->'series') k),
	'called,competitions,document_path,has_document,i_may_manage,name,picture_path,recurring,series_id,short_code,show_generated_rules',
	'the series'' exact keys: a tournament''s, with has_document');
select is((select string_agg(k, ',' order by k) from jsonb_object_keys((:'v'::jsonb)->'me') k),
	'confirmed_at,entity_id,entry_id,is_captain,member_id,player_id,status', 'me: a tournament''s keys');

-- ─── As a player in it, one with a name down, and someone in neither ───

select tests.sign_in(:'ann');
select is((public.tdc_competition_view(:'season'))->'me'->>'status', 'active', 'me: in the league');
select is((public.tdc_competition_view(:'season'))->'competition'->>'i_run_it' || ' ' || ((public.tdc_competition_view(:'season'))->'series'->>'i_may_manage'),
	'false false', 'a player neither runs it nor manages the league');
select tests.sign_in(:'bob');
select is((public.tdc_competition_view(:'season'))->'me'->>'status', 'interested', 'me: a name down');
select tests.sign_in(:'stranger');
select is((public.tdc_competition_view(:'season'))->'competition'->>'name' || ' ' || coalesce((public.tdc_competition_view(:'season'))->'me'->>'status', 'none'),
	'Summer none', 'signed in, not in it: the season is read, as the league''s own reads allow');

-- ─── A season's notes ───

select throws_ok(format($$ select public.tdc_set_league_season_notes(%L, 'Hello') $$, :'season'),
	'P0001', 'Only the people running this league can change it.', 'a stranger cannot write the notes');
select tests.sign_in(:'ann');
select throws_ok(format($$ select public.tdc_set_league_season_notes(%L, 'Hello') $$, :'season'),
	'P0001', 'Only the people running this league can change it.', 'nor a player in the league');
select tests.sign_in_anon();
select throws_ok(format($$ select public.tdc_set_league_season_notes(%L, 'Hello') $$, :'season'),
	'42501', null, 'nor somebody not signed in');
select tests.sign_in(:'dee');
select lives_ok(format($$ select public.tdc_set_league_season_notes(%L, '  No play on 15 Feb.  ') $$, :'season'), 'whoever runs it can');
select is((public.tdc_competition_view(:'season'))->'competition'->>'notes', 'No play on 15 Feb.', 'read back, trimmed');
select throws_ok(format($$ select public.tdc_set_league_season_notes(%L, %L) $$, :'season', repeat('x', 2001)),
	'P0001', 'Notes can be 2,000 characters at most.', 'more than 2,000 characters is refused in words');
select throws_ok(format($$ select public.tdc_set_league_season_notes(%L, 'Hello') $$, :'cup'),
	'P0001', 'TDC (Error): league season ' || :'cup' || ' not found.', 'a tournament has no season''s notes');

-- ─── A season's schedule settings ───

select is(public.tdc_set_league_season_schedule(:'season', '{"format": "fixed", "meets": 2, "per_night": 1}'),
	'{"format": "fixed", "meets": 2, "per_night": 1}'::jsonb, 'the Format card''s settings, given back whole');
select is(public.tdc_set_league_season_schedule(:'season', '{"weekday": 0, "every": 1, "time": "19:30", "skipped": ["2027-02-15"]}'),
	'{"format": "fixed", "meets": 2, "per_night": 1, "weekday": 0, "every": 1, "time": "19:30", "skipped": ["2027-02-15"]}'::jsonb,
	'the Season dates card''s laid over them');
select is(public.tdc_set_league_season_schedule(:'season', '{"time": null, "meets": 3}') ->> 'meets', '3', 'one setting changed');
select is((public.tdc_competition_view(:'season'))->'competition'->'schedule',
	'{"format": "fixed", "meets": 3, "per_night": 1, "weekday": 0, "every": 1, "skipped": ["2027-02-15"]}'::jsonb,
	'read back on the page''s read, a null having taken the time away');

select throws_ok(format($$ select public.tdc_set_league_season_schedule(%L, '{"meets": 5}') $$, :'season'),
	'P0001', 'Each pair meets 1 to 4 times.', 'five meetings is refused');
select throws_ok(format($$ select public.tdc_set_league_season_schedule(%L, '{"per_night": 0}') $$, :'season'),
	'P0001', 'Matches a night must be 1 to 3.', 'no matches a night is refused');
select throws_ok(format($$ select public.tdc_set_league_season_schedule(%L, '{"format": "on_the_night"}') $$, :'season'),
	'P0001', 'TDC (Error): unknown season format "on_the_night".', 'a format not built yet is refused');
select throws_ok(format($$ select public.tdc_set_league_season_schedule(%L, '{"weekday": 7}') $$, :'season'),
	'P0001', 'TDC (Error): the night of the week must be 0 (Monday) to 6 (Sunday).', 'an eighth day is refused');
select throws_ok(format($$ select public.tdc_set_league_season_schedule(%L, '{"every": 3}') $$, :'season'),
	'P0001', 'TDC (Error): nights are every week or every 2 weeks.', 'every third week is refused');
select throws_ok(format($$ select public.tdc_set_league_season_schedule(%L, '{"time": "25:00"}') $$, :'season'),
	'P0001', 'The time must be hours and minutes, as 19:30.', 'a time that is none is refused');
select throws_ok(format($$ select public.tdc_set_league_season_schedule(%L, '{"skipped": ["15 Feb"]}') $$, :'season'),
	'P0001', 'TDC (Error): "15 Feb" is not a day (yyyy-mm-dd).', 'a skipped night that is no day is refused');
select throws_ok(format($$ select public.tdc_set_league_season_schedule(%L, '{"skipped": "2027-02-15"}') $$, :'season'),
	'P0001', 'TDC (Error): the skipped nights must be a list of days.', 'the skipped nights must be a list');
select throws_ok(format($$ select public.tdc_set_league_season_schedule(%L, '{"rounds": 3}') $$, :'season'),
	'P0001', 'TDC (Error): unknown schedule setting "rounds".', 'an unknown setting is refused');
select throws_ok(format($$ select public.tdc_set_league_season_schedule(%L, '[1]') $$, :'season'),
	'P0001', 'TDC (Error): a schedule must be a json object.', 'a list is not a schedule');
select throws_ok(format($$ select public.tdc_set_league_season_schedule(%L, '{"meets": 1}') $$, :'cup'),
	'P0001', 'TDC (Error): league season ' || :'cup' || ' not found.', 'a tournament has no season''s schedule');
select tests.sign_in(:'ann');
select throws_ok(format($$ select public.tdc_set_league_season_schedule(%L, '{"meets": 1}') $$, :'season'),
	'P0001', 'Only the people running this league can change it.', 'a player cannot set the schedule');
select tests.sign_in_anon();
select throws_ok(format($$ select public.tdc_set_league_season_schedule(%L, '{"meets": 1}') $$, :'season'),
	'42501', null, 'nor somebody not signed in');

-- Kept through the season's other writes, which copy the season back whole
select tests.sign_in(:'dee');
select public.tdc_set_league_season_status(:'season', 'running');
select public.tdc_update_league_season(:'season', p_name => 'Summer Singles', p_entry_mode => 'interested');
select is((public.tdc_competition_view(:'season'))->'competition'->>'name' || ' ' || ((public.tdc_competition_view(:'season'))->'competition'->>'status')
	|| ' ' || ((public.tdc_competition_view(:'season'))->'competition'->>'notes') || ' ' || ((public.tdc_competition_view(:'season'))->'competition'->'schedule'->>'meets'),
	'Summer Singles in_progress No play on 15 Feb. 3', 'a new name and status leave the notes and the schedule as they were');
select lives_ok(format($$ select public.tdc_set_league_season_notes(%L, '   ') $$, :'season'), 'blank notes are taken');
select is((public.tdc_competition_view(:'season'))->'competition'->>'notes', null, 'and clear them');

-- ─── Signed out ───

select tests.sign_out();
update public.tbl_series set document_path = id::text || '/' || gen_random_uuid()::text || '.pdf' where id = :'league';
select tests.sign_in_anon();
select is(public.tdc_competition_view(:'season'), null, 'signed out: nothing of a season not visible to the public');
select is(public.tdc_competition_view(gen_random_uuid()), null, 'the same answer as no such season');

select tests.sign_in(:'dee');
select public.tdc_update_league_season(:'season', p_is_listed => true);
select tests.sign_in_anon();
select public.tdc_competition_view(:'season') as a \gset
select is((:'a'::jsonb)->'competition'->>'name' || ' ' || ((:'a'::jsonb)->'competition'->>'i_run_it'), 'Summer Singles false',
	'visible: a stranger reads the season, run by nobody looking');
select is((select string_agg(k, ',' order by k) from jsonb_object_keys((:'a'::jsonb)->'officials'->0) k),
	'avatar_path,display_name,role_name', 'who runs it by name, picture and role');
select ok(position(:'pdee' || '"' in :'a') = 0 and position(:'pref' in :'a') = 0 and position(:'pann' in :'a') = 0,
	'no player''s id anywhere');
select is((:'a'::jsonb)->'series'->>'document_path' || '', null, 'no document path');
select is((:'a'::jsonb)->'series'->>'has_document', 'true', 'only that there is one');
select is((select string_agg(o->>'name', ',') from jsonb_array_elements((:'a'::jsonb)->'series'->'competitions') o),
	'Summer Singles', 'the league''s other season, not visible itself, is not named');
select is((:'a'::jsonb)->'me'->>'player_id', null, 'and nobody is looking');

select tests.sign_out();
select * from finish();
rollback;
