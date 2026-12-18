-- Every new match frozen as ruleset version 4, and three more sports
-- (migration 20261217090000; docs/design/competitions.md §1.1 and §5).
--
--   a new match is version 4 with its sport, whatever version a page sent
--   snooker, padel and soccer: their own disciplines, pool's switches off
--   a match's settings saved keep its sport, and a version 3 match is saved as 4
--   the guard: version 4 only, the sport never changes, a rotation fits
--   a match's team size comes from its columns
--   a league's rules are version 4 with the team size beside them
begin;
\ir _helpers.psql
select plan(26);

select tests.create_user('Four Alice') as alice \gset
select tests.create_user('Four Bob') as bob \gset
select tests.player_of(:'bob') as bob_p \gset

-- ─── New matches, and their settings saved ───
select tests.sign_in(:'alice');
select public.tdc_create_match(:'bob_p', tests.rules()) as m1 \gset
select public.tdc_create_match(:'bob_p', tests.rules4()) as m2 \gset
select public.tdc_create_match(:'bob_p', tests.rules4()) as m7 \gset
select public.tdc_create_match(:'bob_p', tests.rules4()) as m9 \gset
select public.tdc_create_match(:'bob_p', tests.rules4('{"sport": "snooker", "discipline": "ten_red"}')) as sn \gset
select public.tdc_create_match(:'bob_p', tests.rules4('{"sport": "padel", "discipline": "padel", "win_condition_type": "fixed_frames", "win_condition_target": 24}')) as pa \gset
select public.tdc_create_match(:'bob_p', tests.rules4('{"sport": "soccer", "discipline": "ea_fc", "win_condition_type": "timed", "draws_allowed": true}')) as so \gset

-- Each sport's own
select throws_ok(format($$ select public.tdc_create_match(%L, tests.rules4('{"sport": "soccer"}')) $$, :'bob_p'),
	'P0001', 'TDC (Error): unknown discipline "8ball".', 'a sport takes its own disciplines, not pool''s');
select throws_ok(format($$ select public.tdc_create_match(%L, tests.rules4('{"sport": "snooker", "discipline": "snooker", "break_finish_enabled": true}')) $$, :'bob_p'),
	'P0001', 'TDC (Error): break and finish is pool''s: it is off in snooker.', 'break and finish is pool''s alone');
select throws_ok(format($$ select public.tdc_create_match(%L, tests.rules('{"sport": "padel"}')) $$, :'bob_p'),
	'P0001', 'TDC (Error): the ruleset has unknown setting(s) sport.', 'version 3 is cue sports'' alone: it cannot name a sport');
select throws_ok(format($$ select public.tdc_create_match(%L, tests.rules('{"version": 2}')) $$, :'bob_p'),
	'P0001', 'TDC (Error): unknown ruleset version "2".', 'only version 3 is converted: an older one is still refused');
select lives_ok(format($$ select public.tdc_create_match(%L, tests.rules4('{"win_condition_type": "fixed_frames", "win_condition_target": 64}')) $$, :'bob_p'),
	'64 frames, eight a side everybody against everybody, is a target');

select public.tdc_update_match_settings(:'m7', tests.rules4('{"win_condition_target": 7}'), null) is not null as saved \gset
select public.tdc_update_match_settings(:'m9', tests.rules('{"win_condition_target": 9}'), null) is not null as saved \gset
select public.tdc_update_match_settings(:'sn', tests.rules4('{"discipline": "six_red"}') || '{"sport": "padel"}', null) is not null as saved \gset
select tests.sign_out();

select is((select rules from public.tbl_matches where id = :'m1'), private.tdc_rules_v4(tests.rules()),
	'a page''s version 3 is frozen as version 4, every setting as given');
select is((select (rules->>'version') || ' ' || (rules->>'sport') from public.tbl_matches where id = :'m1'), '4 cue_sports', 'with its sport');
select ok(not (select rules ? 'team_size' from public.tbl_matches where id = :'m1'), 'and no team size: the match''s columns say it');
select is((select rules from public.tbl_matches where id = :'m2'), tests.rules4(), 'version 4 is frozen as given');
select is((select string_agg(rules->>'sport' || '/' || (rules->>'discipline'), ' ' order by rules->>'sport')
		from public.tbl_matches where id in (:'pa', :'so')),
	'padel/padel soccer/ea_fc', 'a padel and a soccer match, each with its discipline');
select is((select (rules->>'version') || ' ' || (rules->>'win_condition_target') from public.tbl_matches where id = :'m7'), '4 7',
	'its settings saved take the change and keep version 4');
select is((select (rules->>'version') || ' ' || (rules->>'win_condition_target') from public.tbl_matches where id = :'m9'), '4 9',
	'a page''s version 3 is saved as version 4');
select is((select (rules->>'sport') || ' ' || (rules->>'discipline') from public.tbl_matches where id = :'sn'), 'snooker six_red',
	'a snooker match keeps its sport whatever is sent');

-- A match frozen at version 3, as every match before 17 Dec is
alter table public.tbl_matches disable trigger tbl_matches_rules_guard;
update public.tbl_matches set rules = tests.rules() where id = :'m2';
alter table public.tbl_matches enable trigger tbl_matches_rules_guard;
select tests.sign_in(:'alice');
select public.tdc_update_match_settings(:'m2', tests.rules('{"win_condition_target": 3}'), null) is not null as saved \gset
select tests.sign_out();
select is((select rules from public.tbl_matches where id = :'m2'), private.tdc_rules_v4(tests.rules('{"win_condition_target": 3}')),
	'a version 3 match takes the change, saved as version 4');

-- ─── The guard ───
select throws_ok(format($$ update public.tbl_matches set rules = tests.rules() where id = %L $$, :'m1'),
	'P0001', 'TDC (Error): a match''s rules are written as version 4.', 'a match''s rules are never written as version 3');
select throws_ok(format($$ update public.tbl_matches set rules = rules || '{"sport": "padel", "discipline": "padel"}' where id = %L $$, :'m1'),
	'P0001', 'TDC (Error): a match''s sport never changes.', 'nor given another sport');
select throws_ok(format($$ update public.tbl_matches set rules = rules || '{"rotation": [[1, 2], [2, 1]]}' where id = %L $$, :'m1'),
	'P0001', 'TDC (Error): the rotation table has 2 sessions, but the match plays 0 a side.',
	'and a rotation table must fit the players a side');
select throws_ok(format($$ update public.tbl_matches set rules = rules || '{"discipline": "9-ball"}' where id = %L $$, :'m1'),
	'P0001', 'TDC (Error): unknown discipline "9-ball".', 'whatever writes them, they are checked whole');

-- ─── A match's team size, from its columns ───
select is((select private.tdc_match_team_size(m) from public.tbl_matches m where m.id = :'m1'), 0, 'a singles match has no sessions');
select is(private.tdc_match_team_size(jsonb_populate_record(null::public.tbl_matches, '{"side_size": 5, "play": "frame_by_frame"}')),
	5, 'a frame-by-frame match plays its side size in sessions');

-- ─── Version 4 itself ───
select is(private.tdc_rules_v4(tests.rules('{"version": 1}')), tests.rules('{"version": 1}'), 'a version older than 3 is given back, for the check to refuse');
select is(private.tdc_rules_v4(tests.rules4('{"team_size": 2}')), tests.rules4(), 'version 4 leaves out a league''s team size');

-- ─── A league's rules ───
select lives_ok($$ select private.tdc_check_league_rules(tests.rules4('{"sport": "padel", "discipline": "padel", "team_size": 2}')) $$,
	'a league''s rules are version 4 with the team size beside them');
select throws_ok($$ select private.tdc_check_league_rules(tests.rules4('{"team_size": 11}')) $$,
	'P0001', 'TDC (Error): team_size must be 1 (singles) or a whole number from 2 to 10.', 'checked as a team size');
select throws_ok($$ select private.tdc_check_league_rules(tests.rules4('{"team_size": 3, "rotation": [[1, 2], [2, 1]]}')) $$,
	'P0001', 'TDC (Error): the rotation table must have one row for each of the 3 sessions.', 'and the rotation table fits it');
select throws_ok($$ select private.tdc_check_league_rules(tests.rules4()) $$,
	'P0001', 'A league needs a team size: 1 for singles, or 2 to 10 players a side in each session.', 'a league has one');

select * from finish();
rollback;
