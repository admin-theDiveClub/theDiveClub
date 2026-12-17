-- The match settings that had no home on the tournament page, kept in the
-- tournament's rules (docs/design/new-ui.md §3.8 and §4, chunk P2, 7 Dec):
-- Who breaks next and B&F needs the breaker (the Discipline card), When time
-- runs out (Win condition), and the approval tree's four on the Co-ordinators
-- card (Referee at every match, Scores entered by, Approval, Dispute window).
-- No migration: this proves what the page relies on.
--
--   every value each card offers is accepted by tdc_update_tournament
--     (private.tdc_check_match_rules) and read back, saved as the page saves
--     it: the tournament's whole ruleset sent back with one key changed
--   every other key is left as it was
--   the page's read (tdc_competition_view) gives them
--   a value no card offers is refused, in the database's words
--   a match made afterwards plays them, and one made before, not yet
--     played, takes them (the re-freeze)
--   the same values pass a version 4 ruleset, which checks types too
--   whoever runs it only
-- The tables are looked at as the test's own superuser (tests.sign_out).
begin;
\ir _helpers.psql
select plan(62);

-- One key of a tournament's rules changed and the rest sent back as they
-- are, as the page's commit() does; what the tournament then holds for it
create function tests.keep_rule(p_tournament uuid, p_key text, p_value jsonb)
returns jsonb
language plpgsql
as $$
declare
	v_rules jsonb;
begin
	select rules into v_rules from public.tbl_tournaments where id = p_tournament;
	perform public.tdc_update_tournament(p_tournament, p_rules => jsonb_set(v_rules, array[p_key], p_value));
	return (select rules->p_key from public.tbl_tournaments where id = p_tournament);
end;
$$;

-- Every value the three cards offer (TDCMatchDef's lists; the dispute
-- window's chips: 1h, 12h, 24h, 48h, 7 days)
create temporary table offered (n serial, k text, v jsonb) on commit drop;
insert into offered (k, v) values
	('break_determination', '"alternate"'), ('break_determination', '"winner_breaks"'), ('break_determination', '"loser_breaks"'),
	('break_determination', '"by_schedule"'), ('break_determination', '"lag_each_frame"'),
	('break_finish_requires_breaker', 'false'), ('break_finish_requires_breaker', 'true'),
	('on_time_expiry', '"stop_immediately"'), ('on_time_expiry', '"finish_current_frame"'),
	('referee_required', 'true'), ('referee_required', 'false'),
	('score_entry_mode', '"players"'), ('score_entry_mode', '"scorer"'), ('score_entry_mode', '"referee"'), ('score_entry_mode', '"td_only"'),
	('approval_mode', '"none"'), ('approval_mode', '"dispute_window"'), ('approval_mode', '"coordinator_approval"'), ('approval_mode', '"both"'),
	('dispute_window_hours', '1'), ('dispute_window_hours', '12'), ('dispute_window_hours', '24'), ('dispute_window_hours', '48'), ('dispute_window_hours', '168');
grant select on offered to authenticated;

select tests.create_user('Tree Dee') as dee \gset
select tests.create_user('Tree Stranger') as stranger \gset

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Tree Night', tests.rules()) as t \gset
select count(*) from public.tdc_add_walk_in_entrants(:'t', array['Ann', 'Ben', 'Cat', 'Dan']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t', true);

-- 1 to 24: each value kept and read back
select is(tests.keep_rule(:'t', o.k, o.v), o.v, o.k || ' ' || o.v::text || ' is kept and read back')
from offered o order by o.n;

-- 25: every other key as it was
select tests.sign_out();
select is(
	(select rules - array['break_determination', 'break_finish_requires_breaker', 'on_time_expiry', 'referee_required', 'score_entry_mode', 'approval_mode', 'dispute_window_hours']
		from public.tbl_tournaments where id = :'t'),
	private.tdc_rules_v4(tests.rules()) - array['break_determination', 'break_finish_requires_breaker', 'on_time_expiry', 'referee_required', 'score_entry_mode', 'approval_mode', 'dispute_window_hours'],
	'every other key of the rules is left as it was');

-- 26 to 28: the page's read gives them
select tests.sign_in(:'dee');
select tests.keep_rule(:'t', 'score_entry_mode', '"referee"');
select tests.keep_rule(:'t', 'approval_mode', '"both"');
select tests.keep_rule(:'t', 'break_determination', '"winner_breaks"');
select is((public.tdc_competition_view(:'t'))->'competition'->'rules'->>'score_entry_mode', 'referee', 'the page''s read gives Scores entered by');
select is((public.tdc_competition_view(:'t'))->'competition'->'rules'->>'approval_mode', 'both', 'and Approval');
select is((public.tdc_competition_view(:'t'))->'competition'->'rules'->>'break_determination', 'winner_breaks', 'and Who breaks next');

-- 29 to 32: a value no card offers is refused, in the database's words
select throws_ok($$ select tests.keep_rule('$$ || :'t' || $$', 'break_determination', '"first_breaks_all"') $$, 'P0001', 'TDC (Error): unknown break rule "first_breaks_all".', 'an unknown break rule refused');
select throws_ok($$ select tests.keep_rule('$$ || :'t' || $$', 'on_time_expiry', '"play_on"') $$, 'P0001', 'TDC (Error): unknown time expiry rule "play_on".', 'an unknown time expiry rule refused');
select throws_ok($$ select tests.keep_rule('$$ || :'t' || $$', 'score_entry_mode', '"anyone"') $$, 'P0001', 'TDC (Error): unknown score entry mode "anyone".', 'an unknown score entry mode refused');
select throws_ok($$ select tests.keep_rule('$$ || :'t' || $$', 'approval_mode', '"vote"') $$, 'P0001', 'TDC (Error): unknown approval mode "vote".', 'an unknown approval mode refused');

-- 33 to 35: a match made before the change and not yet played takes it; one
-- made afterwards plays it
select tests.sign_out();
select f.id as s1 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 1 \gset
select f.id as s2 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 2 \gset
select tests.sign_in(:'dee');
select public.tdc_create_fixture_match(:'s1') as m1 \gset
select tests.keep_rule(:'t', 'score_entry_mode', '"td_only"');
select tests.keep_rule(:'t', 'on_time_expiry', '"stop_immediately"');
select public.tdc_create_fixture_match(:'s2') as m2 \gset
select tests.sign_out();
select is((select rules->>'score_entry_mode' from public.tbl_matches where id = :'m1'), 'td_only', 'a match made before the change, not yet played, takes it');
select is((select rules->>'score_entry_mode' from public.tbl_matches where id = :'m2'), 'td_only', 'a match made afterwards plays it');
select is((select rules->>'on_time_expiry' from public.tbl_matches where id = :'m2'), 'stop_immediately', 'and When time runs out with it');

-- 36 to 59: the same values pass a version 4 ruleset, which checks types too
select lives_ok(
	format('select private.tdc_check_match_rules(%L::jsonb)', ((tests.rules() - 'team_size') || '{"version": 4, "sport": "cue_sports"}'::jsonb || jsonb_build_object(o.k, o.v))::text),
	'version 4 accepts ' || o.k || ' ' || o.v::text)
from offered o order by o.n;

-- 60: and holds the dispute window to its 336 hours
select throws_ok(
	format('select private.tdc_check_match_rules(%L::jsonb)', ((tests.rules() - 'team_size') || '{"version": 4, "sport": "cue_sports", "dispute_window_hours": 337}'::jsonb)::text),
	'P0001', 'TDC (Error): dispute_window_hours must be a whole number from 0 to 336.', 'version 4 holds the dispute window to 336 hours');

-- 61, 62: whoever runs it only
select tests.sign_in(:'stranger');
select throws_ok($$ select tests.keep_rule('$$ || :'t' || $$', 'approval_mode', '"none"') $$, 'P0001', null, 'refused to someone who does not run it');
select tests.sign_out();
select is((select rules->>'approval_mode' from public.tbl_tournaments where id = :'t'), 'both', 'and nothing changed');

select * from finish();
rollback;
