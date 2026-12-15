-- Groups then knockout (migration 20261129001000; docs/design/tournament-formats.md §5).
--
-- Snake-seeded groups, each a round robin; the director makes the knockout
-- from whoever came through, firsts against seconds crossed.
begin;
\ir _helpers.psql
select plan(21);

create function tests.fx(p_t uuid, p_bracket text)
returns integer language sql security definer set search_path = '' as $$
	select count(*)::integer from public.tbl_tournament_fixtures where tournament_id = p_t and bracket = p_bracket; $$;
create function tests.entrant(p_t uuid, p_name text)
returns uuid language sql security definer set search_path = '' as $$
	select e.id from public.tbl_tournament_entrants e join public.tbl_players p on p.id = e.player_id
	where e.tournament_id = p_t and p.display_name = p_name; $$;
create function tests.pool_of(p_t uuid, p_name text)
returns integer language sql security definer set search_path = '' as $$
	select min(f.pool)::integer from public.tbl_tournament_fixtures f
	where f.tournament_id = p_t and f.bracket = 'group' and tests.entrant(p_t, p_name) in (f.home_entrant_id, f.away_entrant_id); $$;
create function tests.settle(p_t uuid, p_bracket text)
returns void language plpgsql as $$
declare v record;
begin
	for v in select id, home_entrant_id from public.tbl_tournament_fixtures
		-- A started match too (20261202120620: a match starts when a result
		-- gives it both players); an award on an unplayed one replaces it.
		where tournament_id = p_t and bracket = p_bracket and advanced_entrant_id is null
			and home_entrant_id is not null and away_entrant_id is not null order by round, position
	loop
		perform public.tdc_set_fixture(p_fixture_id => v.id, p_advanced_entrant_id => v.home_entrant_id, p_advance_reason => 'decision');
	end loop;
	perform public.tdc_resolve_draw(p_t);
end; $$;

select tests.create_user('Gk Dee') as dee \gset
select tests.create_user('Gk Bob') as bob \gset
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Gk Night', tests.rules(), 'groups_knockout') as t \gset
-- Its matches held for the director, so the knockout the tables fill (test 196)
-- can still be made by hand.
select public.tdc_set_stage_auto_start(:'t', false);

-- Three confirmed: two groups need four.
select public.tdc_add_walk_in_entrants(:'t', array['Ann','Bob','Cal']);
select is(tests.fx(:'t', 'group'), 0, 'three players: no groups yet');

-- Eight, seeded 1 to 8: two groups of four, snake-seeded.
select public.tdc_add_walk_in_entrants(:'t', array['Dot','Eve','Fay','Gus','Hal']);
select public.tdc_set_seeds(:'t', array(select tests.entrant(:'t', n) from unnest(array['Ann','Bob','Cal','Dot','Eve','Fay','Gus','Hal']) with ordinality as x(n, o) order by o));
select public.tdc_generate_draw(:'t', true, true);
select is(tests.fx(:'t', 'group'), 12, 'two groups of four: twelve matches');
select is((select count(distinct pool)::integer from public.tbl_tournament_fixtures where tournament_id = :'t'), 2, 'in two groups');
select is(array[tests.pool_of(:'t', 'Ann'), tests.pool_of(:'t', 'Bob'), tests.pool_of(:'t', 'Cal'), tests.pool_of(:'t', 'Dot'),
	tests.pool_of(:'t', 'Eve'), tests.pool_of(:'t', 'Fay'), tests.pool_of(:'t', 'Gus'), tests.pool_of(:'t', 'Hal')],
	array[1, 2, 2, 1, 1, 2, 2, 1], 'snake-seeded: 1 A, 2 B, 3 B, 4 A, 5 A…');

-- Four groups: the draw cleared, as its format is fixed once it is filled
-- (20261210131229), and made again.
select public.tdc_clear_draw(:'t');
select public.tdc_set_format_options(:'t', '{"groups": 4}');
select public.tdc_generate_draw(:'t', true, true);
select is((select count(distinct pool)::integer from public.tbl_tournament_fixtures where tournament_id = :'t'), 4, 'four groups when the director says so');
select public.tdc_clear_draw(:'t');
select public.tdc_set_format_options(:'t', '{"groups": 2}');
select public.tdc_generate_draw(:'t', true, true);
select is(tests.fx(:'t', 'group'), 12, 'back to two');

-- The groups played; complete is not reached before the knockout.
select tests.settle(:'t', 'group');
select is((select status from public.tdc_tournament_status(:'t')), 'in_progress', 'groups done, knockout to come: in progress');

-- The knockout: A1, B1, then A2, B2 (as the page ranks them).
select public.tdc_make_knockout(:'t', array[tests.entrant(:'t', 'Ann'), tests.entrant(:'t', 'Bob'), tests.entrant(:'t', 'Dot'), tests.entrant(:'t', 'Cal')]);
select is(tests.fx(:'t', 'main'), 3, 'four through: a four-place knockout');
select ok(exists (select 1 from public.tbl_tournament_fixtures where tournament_id = :'t' and bracket = 'main' and round = 1
	and array[home_entrant_id, away_entrant_id] @> array[tests.entrant(:'t', 'Ann'), tests.entrant(:'t', 'Cal')]),
	'crossed: A1 meets B2');
select ok(exists (select 1 from public.tbl_tournament_fixtures where tournament_id = :'t' and bracket = 'main' and round = 1
	and array[home_entrant_id, away_entrant_id] @> array[tests.entrant(:'t', 'Bob'), tests.entrant(:'t', 'Dot')]),
	'and B1 meets A2');
select is(tests.fx(:'t', 'group'), 12, 'the groups stay');

-- The knockout's format is fixed with the rest once the draw is filled
-- (20261210131229): chosen before the draw (below).
select throws_ok(format($$ select public.tdc_set_format_options(%L, '{"knockout_format": "double_elimination"}') $$, :'t'),
	'P0001', 'The draw is filled, so the format is fixed. Clear the draw first to change it.',
	'the knockout''s format is fixed once the draw is filled');

-- Played to the end.
select tests.settle(:'t', 'main');
select tests.settle(:'t', 'main');
select is((select status from public.tdc_tournament_status(:'t')), 'complete', 'the knockout''s final decides it');

-- Double elimination for the knockout, chosen before the draw.
select public.tdc_create_tournament('Gk Double', tests.rules(), 'groups_knockout') as td \gset
select public.tdc_set_format_options(:'td', '{"knockout_format": "double_elimination"}');
select public.tdc_set_stage_auto_start(:'td', false);
select public.tdc_add_walk_in_entrants(:'td', array['Ann','Bob','Cal','Dot','Eve','Fay','Gus','Hal']);
select public.tdc_generate_draw(:'td', true, true);
select tests.settle(:'td', 'group');
select public.tdc_make_knockout(:'td', array[tests.entrant(:'td', 'Ann'), tests.entrant(:'td', 'Bob'), tests.entrant(:'td', 'Dot'), tests.entrant(:'td', 'Cal')]);
select is(tests.fx(:'td', 'losers'), 2, 'a double-elimination knockout has its losers'' side');
select tests.settle(:'td', 'main');
select tests.settle(:'td', 'losers');
select tests.settle(:'td', 'main');
select tests.settle(:'td', 'losers');
select tests.settle(:'td', 'main');
select is((select status from public.tdc_tournament_status(:'td')), 'complete', 'the knockout''s grand final decides it');

-- Started: not made again.
select throws_like(format($$ select public.tdc_make_knockout(%L, array[%L, %L]::uuid[]) $$, :'td', tests.entrant(:'td', 'Ann'), tests.entrant(:'td', 'Bob')),
	'%has started%', 'a started knockout is not made again');

-- The list is checked.
select public.tdc_create_tournament('Gk Two', tests.rules(), 'groups_knockout') as t2 \gset
select public.tdc_add_walk_in_entrants(:'t2', array['Ivy','Jon','Kim','Lee']);
select throws_like(format($$ select public.tdc_make_knockout(%L, array[%L, %L]::uuid[]) $$, :'t2', tests.entrant(:'t2', 'Ivy'), tests.entrant(:'t2', 'Ivy')),
	'%twice%', 'a player twice is refused');
select throws_like(format($$ select public.tdc_make_knockout(%L, array[%L, %L]::uuid[]) $$, :'t2', tests.entrant(:'t2', 'Ivy'), tests.entrant(:'t', 'Ann')),
	'%played in the groups%', 'somebody not in the groups is refused');

-- A round robin's top N, only when the director chose it.
select public.tdc_create_tournament('Gk Table', tests.rules(), 'round_robin') as t3 \gset
select public.tdc_add_walk_in_entrants(:'t3', array['Max','Ned','Oz']);
select throws_like(format($$ select public.tdc_make_knockout(%L, array[%L, %L]::uuid[]) $$, :'t3', tests.entrant(:'t3', 'Max'), tests.entrant(:'t3', 'Ned')),
	'%no knockout%', 'a round robin with no top N has no knockout');
select public.tdc_set_format_options(:'t3', '{"knockout_top": 2}');
select public.tdc_generate_draw(:'t3', true, true);
select is(public.tdc_make_knockout(:'t3', array[tests.entrant(:'t3', 'Max'), tests.entrant(:'t3', 'Ned')]), 2, 'its top two into a final');
select tests.sign_out();

select tests.sign_in(:'bob');
select throws_like(format($$ select public.tdc_make_knockout(%L, array[%L, %L]::uuid[]) $$, :'t3', tests.entrant(:'t3', 'Max'), tests.entrant(:'t3', 'Ned')),
	'%Only the people running%', 'a player cannot make the knockout');
select tests.sign_out();

select * from finish();
rollback;
