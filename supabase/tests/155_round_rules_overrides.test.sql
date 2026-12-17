-- A round's own rules are overrides of the tournament's (migration
-- 20261208135705, UV 8 Dec; docs/design/competitions.md §5). Until then a
-- round with its own win condition kept a whole copy of the tournament's
-- ruleset, so a later change to the tournament's breaks, timing or approval
-- never reached it.
--
--   a round's row holds only what differs from the tournament's rules
--   every read still gives the round's rules whole (private.tdc_rules_for_round,
--     tdc_round_rules, the old table's copy, the poster's snapshot)
--   a later change to the tournament's rules reaches the round, a match of
--     the round not yet played and one made afterwards, each keeping the
--     round's own race
--   a key the round set itself stands when the tournament changes that key
--   a rule equal to the tournament's leaves the round with none of its own
--   a whole copy, as rows were kept before, still reads as it did, and is
--     reduced when the round is saved again
--   clearing a round's rule gives it the tournament's
-- The tables are looked at as the test's own superuser (tests.sign_out).
begin;
\ir _helpers.psql
select plan(22);

-- The tournament's whole ruleset sent back with one key changed, as the page does
create function tests.keep_rule(p_tournament uuid, p_key text, p_value jsonb)
returns jsonb
language plpgsql
as $$
declare
	v_rules jsonb;
begin
	select rules into v_rules from public.tbl_tournaments where id = p_tournament;
	return public.tdc_update_tournament(p_tournament, p_rules => jsonb_set(v_rules, array[p_key], p_value));
end;
$$;
create function tests.round_row(p_tournament uuid, p_bracket text, p_round integer)
returns jsonb
language sql
as $$
	select r.rules from public.tbl_round_rules r
	join public.tbl_stages st on st.id = r.stage_id
	where st.competition_id = p_tournament and st.position = 1 and r.bracket = p_bracket and r.round = p_round;
$$;
create function tests.old_row(p_tournament uuid, p_bracket text, p_round integer)
returns jsonb
language sql
as $$
	select o.rules from public.tbl_tournament_round_rules o
	where o.tournament_id = p_tournament and o.bracket = p_bracket and o.round = p_round;
$$;

select tests.create_user('Over Dee') as dee \gset

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Over Night', tests.rules()) as t \gset
select count(*) from public.tdc_add_walk_in_entrants(:'t', array['Ann', 'Ben', 'Cat', 'Dan']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t', true);
-- Round 1 a race to 7, sent as the page sends it: the whole ruleset
select public.tdc_set_round_rules(:'t', 1, tests.rules('{"win_condition_target": 7}'), p_apply => true) ->> 'applied';
select (select rules from public.tdc_round_rules(:'t') where bracket = 'main' and round = 1) as read1 \gset
select tests.sign_out();

-- 1 to 4: kept as what differs, read whole
select is(tests.round_row(:'t', 'main', 1), '{"win_condition_target": 7}'::jsonb, 'a round''s row holds only what differs from the tournament''s rules');
select is(private.tdc_rules_for_round(:'t', 'main', 1), private.tdc_rules_v4(tests.rules('{"win_condition_target": 7}')), 'its rules are still read whole: the tournament''s with its own laid over');
select is(:'read1'::jsonb, private.tdc_rules_v4(tests.rules('{"win_condition_target": 7}')), 'tdc_round_rules gives them whole too');
select is(tests.old_row(:'t', 'main', 1), private.tdc_rules_v4(tests.rules('{"win_condition_target": 7}')), 'and the old table holds them whole');

-- 5 to 10: the tournament's rules change afterwards
select f.id as s1 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 1 \gset
select f.id as s2 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 2 \gset
select tests.sign_in(:'dee');
select public.tdc_create_fixture_match(:'s1') as m1 \gset
select tests.keep_rule(:'t', 'dispute_window_hours', '12') ->> 'matches_updated' as refrozen \gset
select tests.keep_rule(:'t', 'referee_required', 'true');
select public.tdc_create_fixture_match(:'s2') as m2 \gset
select tests.sign_out();
select is(private.tdc_rules_for_round(:'t', 'main', 1) - 'win_condition_target', (select rules - 'win_condition_target' from public.tbl_tournaments where id = :'t'),
	'a later change to the tournament''s rules reaches the round');
select is(private.tdc_rules_for_round(:'t', 'main', 1) ->> 'win_condition_target', '7', 'which keeps its own race');
select is(:'refrozen'::integer, 1, 'the round''s match not yet played is given the rules again');
select is((select jsonb_build_array(rules -> 'dispute_window_hours', rules -> 'referee_required', rules -> 'win_condition_target') from public.tbl_matches where id = :'m1'),
	'[12, true, 7]'::jsonb, 'it takes the tournament''s change and keeps the round''s race');
select is((select jsonb_build_array(rules -> 'dispute_window_hours', rules -> 'referee_required', rules -> 'win_condition_target') from public.tbl_matches where id = :'m2'),
	'[12, true, 7]'::jsonb, 'a match made afterwards plays both');
select is(tests.old_row(:'t', 'main', 1), private.tdc_rules_for_round(:'t', 'main', 1), 'the old table''s copy follows the tournament''s change');

-- 11 to 13: the key the round set stands when the tournament changes that key
select tests.sign_in(:'dee');
select tests.keep_rule(:'t', 'win_condition_target', '9');
select tests.sign_out();
select is(private.tdc_rules_for_round(:'t', 'main', 1) ->> 'win_condition_target', '7', 'the tournament''s race changed: the round keeps its own');
select is(private.tdc_rules_for_round(:'t', 'main', 2) ->> 'win_condition_target', '9', 'a round with none of its own takes the tournament''s');
select is(tests.round_row(:'t', 'main', 1), '{"win_condition_target": 7}'::jsonb, 'and the round''s row is untouched');

-- 14 and 15: the poster's snapshot gives the round's rules whole, through its filter
select (private.tdc_poster_snapshot(:'t', false, false) -> 'round_rules') as rr \gset
select is((:'rr'::jsonb #>> '{0,rules,win_condition_target}'), '7', 'the poster''s snapshot names the round''s race');
select ok((:'rr'::jsonb #> '{0,rules}') ? 'discipline' and not (:'rr'::jsonb #> '{0,rules}') ? 'approval_mode',
	'with the rest of its rules, through the player-facing filter');

-- 16 and 17: a rule equal to the tournament's is no rule of the round's own
select tests.sign_in(:'dee');
select public.tdc_set_round_rules(:'t', 1, (select rules from public.tbl_tournaments where id = :'t'), p_apply => true) ->> 'applied';
select (select count(*) from public.tdc_round_rules(:'t')) as n_read \gset
select tests.sign_out();
select is(tests.round_row(:'t', 'main', 1), null, 'a rule that differs in nothing leaves the round with none of its own');
select is(:'n_read'::integer, 0, 'and tdc_round_rules lists no round');

-- 18 to 20: a whole copy, as rows were kept before 8 Dec, still reads as it
-- did; saved again it is reduced
insert into public.tbl_round_rules (stage_id, bracket, round, rules)
	select st.id, 'main', 2, tests.rules('{"win_condition_target": 5}') - 'team_size' - 'version'
	from public.tbl_stages st where st.competition_id = :'t' and st.position = 1;
select is(private.tdc_rules_for_round(:'t', 'main', 2), private.tdc_rules_v4(tests.rules('{"win_condition_target": 5}')), 'a whole copy still reads as the copy');
select tests.sign_in(:'dee');
select public.tdc_set_round_rules(:'t', 2, (select rules from public.tbl_tournaments where id = :'t') || '{"win_condition_target": 5}'::jsonb, p_apply => true) ->> 'applied';
select tests.sign_out();
select is(tests.round_row(:'t', 'main', 2), '{"win_condition_target": 5}'::jsonb, 'saved again, it holds only what differs');
select is(private.tdc_rules_for_round(:'t', 'main', 2) - 'win_condition_target', (select rules - 'win_condition_target' from public.tbl_tournaments where id = :'t'),
	'and the rest is the tournament''s as it is now');

-- 21 and 22: cleared, the round plays the tournament's
select tests.sign_in(:'dee');
select public.tdc_clear_round_rules(:'t', 2);
select tests.sign_out();
select is(private.tdc_rules_for_round(:'t', 'main', 2), (select rules from public.tbl_tournaments where id = :'t'), 'cleared, the round plays the tournament''s rules');
select is(tests.old_row(:'t', 'main', 2), null, 'and the old table holds no row for it');

select * from finish();
rollback;
