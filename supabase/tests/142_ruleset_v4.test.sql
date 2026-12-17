-- Ruleset version 4 (migration 20261203083452, docs/design/competitions.md
-- §1.1 and §5): the sport first, version 3's keys without team_size, and
-- every key type-checked. Version 3 is unchanged for the matches frozen
-- under it, type checks and all.
begin;
\ir _helpers.psql
select plan(24);

-- A complete version 4 cue sports ruleset: version 3's without team_size.
create function pg_temp.v4(p_overrides jsonb default '{}')
returns jsonb language sql immutable as $$
	select (tests.rules() - 'team_size') || '{"version": 4, "sport": "cue_sports"}'::jsonb || p_overrides;
$$;

create function pg_temp.check_sql(p_rules jsonb)
returns text language sql immutable as $$
	select format('select private.tdc_check_match_rules(%L::jsonb)', p_rules);
$$;

-- ─── Accepted ───
select lives_ok(pg_temp.check_sql(pg_temp.v4()), 'a complete version 4 cue sports ruleset is accepted');

select lives_ok(
	pg_temp.check_sql(pg_temp.v4('{"rotation": [[1,2,3],[2,3,1],[3,1,2]]}')),
	'a rotation table is checked for its own shape, with no team size to go by');

select lives_ok(pg_temp.check_sql(tests.rules()), 'version 3 is still accepted');

select lives_ok(
	pg_temp.check_sql(tests.rules('{"track_breaks": "yes", "shot_clock_seconds": "45"}')),
	'and still does not type-check its version 1 keys: it is frozen as it was');

-- ─── The sport ───
select throws_ok(
	pg_temp.check_sql(pg_temp.v4() - 'sport'),
	'P0001', 'TDC (Error): the ruleset is missing sport.',
	'version 4 names its sport');

select throws_ok(
	pg_temp.check_sql(pg_temp.v4('{"sport": "racing"}')),
	'P0001', 'TDC (Error): unknown sport "racing".',
	'a sport this site does not know yet is refused');

select throws_ok(
	pg_temp.check_sql(pg_temp.v4('{"version": "4"}')),
	'P0001', 'TDC (Error): the ruleset version must be the number 4.',
	'the version is a number');

select throws_like(
	pg_temp.check_sql(pg_temp.v4('{"team_size": 2}')),
	'TDC (Error): the ruleset has unknown setting(s) team_size%',
	'team size is the competition''s now, not the ruleset''s');

select throws_ok(
	pg_temp.check_sql(pg_temp.v4() - 'golden_break_enabled'),
	'P0001', 'TDC (Error): the ruleset is missing golden_break_enabled.',
	'every cue sports key is still required');

select throws_ok(
	pg_temp.check_sql(pg_temp.v4('{"discipline": "snooker"}')),
	'P0001', 'TDC (Error): unknown discipline "snooker".',
	'the discipline is one of cue sports''');

-- ─── Switches ───
select throws_ok(
	pg_temp.check_sql(pg_temp.v4('{"track_breaks": "yes"}')),
	'P0001', 'TDC (Error): track_breaks must be true or false.',
	'a switch is true or false');

select throws_ok(
	pg_temp.check_sql(pg_temp.v4('{"referee_required": 1, "draws_allowed": null}')),
	'P0001', 'TDC (Error): draws_allowed, referee_required must be true or false.',
	'every switch that is not is named');

select throws_ok(
	pg_temp.check_sql(pg_temp.v4('{"strict_frame_order": "no"}')),
	'P0001', 'TDC (Error): strict_frame_order must be true or false.',
	'strict frame order as before');

-- ─── Numbers ───
select throws_ok(
	pg_temp.check_sql(pg_temp.v4('{"win_condition_target": -1}')),
	'P0001', 'TDC (Error): win_condition_target must be a whole number from 0 to 100.',
	'the target is at least 0, no target');

select throws_ok(
	pg_temp.check_sql(pg_temp.v4('{"win_condition_target": 101}')),
	'P0001', 'TDC (Error): win_condition_target must be a whole number from 0 to 100.',
	'and at most 100, ten a side everybody against everybody');

select throws_ok(
	pg_temp.check_sql(pg_temp.v4('{"win_condition_target": 5.5}')),
	'P0001', 'TDC (Error): win_condition_target must be a whole number from 0 to 100.',
	'and whole');

select throws_ok(
	pg_temp.check_sql(pg_temp.v4('{"win_condition_target": "5"}')),
	'P0001', 'TDC (Error): win_condition_target must be a whole number from 0 to 100.',
	'and a number, not text');

select throws_ok(
	pg_temp.check_sql(pg_temp.v4('{"max_match_minutes": 601}')),
	'P0001', 'TDC (Error): max_match_minutes must be a whole number from 0 to 600.',
	'the match clock');

select throws_ok(
	pg_temp.check_sql(pg_temp.v4('{"shot_clock_seconds": 9}')),
	'P0001', 'TDC (Error): shot_clock_seconds must be a whole number from 10 to 120.',
	'the shot clock');

select throws_ok(
	pg_temp.check_sql(pg_temp.v4('{"dispute_window_hours": 337}')),
	'P0001', 'TDC (Error): dispute_window_hours must be a whole number from 0 to 336.',
	'the dispute window');

-- ─── The rotation table ───
select throws_ok(
	pg_temp.check_sql(pg_temp.v4('{"rotation": [[1]]}')),
	'P0001', 'TDC (Error): the rotation table must have one row for each session, from 2 to 10.',
	'a rotation table is for two a side or more');

select throws_ok(
	pg_temp.check_sql(pg_temp.v4('{"rotation": "cyclic"}')),
	'P0001', 'TDC (Error): the rotation table must have one row for each session, from 2 to 10.',
	'and is a table');

select throws_ok(
	pg_temp.check_sql(pg_temp.v4('{"rotation": [[2,1],[1,2]]}')),
	'P0001', 'TDC (Error): session 1 of the rotation table is the captains'' own order — H1 v A1, H2 v A2 and so on.',
	'its rows are checked as version 3''s are');

select lives_ok(
	pg_temp.check_sql(pg_temp.v4('{"rotation": null}')),
	'no table is the cyclic shift, as before');

select * from finish();
rollback;
