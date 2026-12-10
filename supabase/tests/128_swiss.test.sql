-- Swiss (migration 20261129003000; docs/design/tournament-formats.md §6).
--
-- Round 1 top half against bottom half; each later round paired by the
-- director once the last is settled, players on the same score meeting,
-- nobody twice; an odd player out has a bye, which counts as a win.
begin;
\ir _helpers.psql
select plan(19);

create function tests.entrant(p_t uuid, p_name text)
returns uuid language sql security definer set search_path = '' as $$
	select e.id from public.tbl_tournament_entrants e join public.tbl_players p on p.id = e.player_id
	where e.tournament_id = p_t and p.display_name = p_name; $$;
create function tests.played(p_t uuid, p_a text, p_b text, p_round integer)
returns boolean language sql security definer set search_path = '' as $$
	select exists (select 1 from public.tbl_tournament_fixtures f where f.tournament_id = p_t and f.round = p_round
		and array[f.home_entrant_id, f.away_entrant_id] @> array[tests.entrant(p_t, p_a), tests.entrant(p_t, p_b)]); $$;
create function tests.in_round(p_t uuid, p_round integer)
returns integer language sql security definer set search_path = '' as $$
	select count(*)::integer from public.tbl_tournament_fixtures where tournament_id = p_t and bracket = 'group' and round = p_round; $$;
create function tests.repeats(p_t uuid)
returns integer language sql security definer set search_path = '' as $$
	select (count(*) - count(distinct least(home_entrant_id::text, away_entrant_id::text) || greatest(home_entrant_id::text, away_entrant_id::text)))::integer
	from public.tbl_tournament_fixtures where tournament_id = p_t and away_entrant_id is not null; $$;
create function tests.settle(p_t uuid)
returns void language plpgsql as $$
declare v record;
begin
	for v in select id, home_entrant_id from public.tbl_tournament_fixtures
		where tournament_id = p_t and match_id is null and advanced_entrant_id is null
			and home_entrant_id is not null and away_entrant_id is not null
	loop
		perform public.tdc_set_fixture(p_fixture_id => v.id, p_advanced_entrant_id => v.home_entrant_id, p_advance_reason => 'decision');
	end loop;
end; $$;

select tests.create_user('Sw Dee') as dee \gset
select tests.create_user('Sw Bob') as bob \gset
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Sw Night', tests.rules(), 'swiss') as t \gset
select public.tdc_add_walk_in_entrants(:'t', array['Ann','Bob','Cal','Dot','Eve','Fay']);
select public.tdc_set_seeds(:'t', array(select tests.entrant(:'t', n) from unnest(array['Ann','Bob','Cal','Dot','Eve','Fay']) with ordinality as x(n, o) order by o));
select public.tdc_generate_draw(:'t', true, true);

-- Round 1: 1 v 4, 2 v 5, 3 v 6.
select is(tests.in_round(:'t', 1), 3, 'six players: three matches in round 1');
select ok(tests.played(:'t', 'Ann', 'Dot', 1) and tests.played(:'t', 'Bob', 'Eve', 1) and tests.played(:'t', 'Cal', 'Fay', 1),
	'top half against bottom half');
select tests.sign_out();
select is(private.tdc_swiss_rounds(:'t'), 3, 'six players: three rounds by default');
select tests.sign_in(:'dee');

-- Not before the round is settled.
select throws_like(format('select public.tdc_next_swiss_round(%L)', :'t'), '%still has 3 matches%', 'the next round waits for this one');

-- Round 2: the three winners among themselves, nobody twice.
select tests.settle(:'t');
select is(public.tdc_next_swiss_round(:'t'), 2, 'round 2 paired');
select is(tests.in_round(:'t', 2), 3, 'three matches');
select is(tests.repeats(:'t'), 0, 'nobody meets anybody twice');
select ok(tests.played(:'t', 'Ann', 'Bob', 2), 'the leaders meet: Ann (seed 1) and Bob (seed 2), both on 3 points');

-- Round 3, then the end.
select tests.settle(:'t');
select is(public.tdc_next_swiss_round(:'t'), 3, 'round 3 paired');
select is(tests.repeats(:'t'), 0, 'still nobody twice');
select is((select status from public.tdc_tournament_status(:'t')), 'in_progress', 'in progress with round 3 to play');
select tests.settle(:'t');
select throws_like(format('select public.tdc_next_swiss_round(%L)', :'t'), '%All 3 rounds%', 'no fourth round');
select is((select status from public.tdc_tournament_status(:'t')), 'complete', 'every round made and settled: complete');

-- Five: a bye, and it counts as a win.
select public.tdc_create_tournament('Sw Five', tests.rules(), 'swiss') as t5 \gset
select public.tdc_add_walk_in_entrants(:'t5', array['Ivy','Jon','Kim','Lee','Max']);
select public.tdc_set_seeds(:'t5', array(select tests.entrant(:'t5', n) from unnest(array['Ivy','Jon','Kim','Lee','Max']) with ordinality as x(n, o) order by o));
select public.tdc_generate_draw(:'t5', true, true);
select is((select advanced_entrant_id from public.tbl_tournament_fixtures where tournament_id = :'t5' and advance_reason = 'bye'),
	tests.entrant(:'t5', 'Max'), 'the lowest seed has the bye in round 1');
select is((select (vars ->> 'points')::integer from public.tdc_tournament_table(:'t5') where display_name = 'Max'), 3, 'a bye is a win: 3 points');
select tests.settle(:'t5');
select public.tdc_next_swiss_round(:'t5');
select isnt((select advanced_entrant_id from public.tbl_tournament_fixtures where tournament_id = :'t5' and advance_reason = 'bye' and round = 2),
	tests.entrant(:'t5', 'Max'), 'nobody has two byes');
select tests.sign_out();

-- Only the director pairs.
select tests.sign_in(:'bob');
select throws_like(format('select public.tdc_next_swiss_round(%L)', :'t5'), '%Only the people running%', 'a player cannot pair a round');
select tests.sign_out();

-- The top N into a knockout, chosen before the draw: its format is fixed
-- once the draw is filled (20261210131229).
select tests.sign_in(:'dee');
select throws_ok(format($$ select public.tdc_set_format_options(%L, '{"knockout_top": 4}') $$, :'t'),
	'P0001', 'The draw is filled, so the format is fixed. Clear the draw first to change it.',
	'the top N is fixed once the draw is filled');
select public.tdc_create_tournament('Sw Top', tests.rules(), 'swiss') as tt \gset
select public.tdc_set_format_options(:'tt', '{"knockout_top": 4}');
select public.tdc_add_walk_in_entrants(:'tt', array['Ann','Bob','Cal','Dot','Eve','Fay']);
select public.tdc_generate_draw(:'tt', true, true);
select tests.settle(:'tt');
select is(public.tdc_make_knockout(:'tt', array[tests.entrant(:'tt', 'Ann'), tests.entrant(:'tt', 'Bob'), tests.entrant(:'tt', 'Cal'), tests.entrant(:'tt', 'Dot')]), 4,
	'the top four into a knockout');
select tests.sign_out();

select * from finish();
rollback;
