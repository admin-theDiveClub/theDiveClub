-- The knockout after the groups fills itself (migration 20261215110000; UV, 4 Dec):
-- a place when every match of its group is settled, a group at a time, and its
-- matches start by themselves. A result changed afterwards is the draw's drift.
begin;
\ir _helpers.psql
select plan(27);

create function tests.entrant(p_t uuid, p_name text)
returns uuid language sql security definer set search_path = '' as $$
	select e.id from public.tbl_tournament_entrants e join public.tbl_players p on p.id = e.player_id
	where e.tournament_id = p_t and p.display_name = p_name; $$;
-- Every match of a group to whoever is first by name, one left out if asked
create function tests.settle_pool(p_t uuid, p_pool integer, p_leave integer default 0)
returns void language plpgsql as $$
declare v record;
begin
	for v in select f.id, case when hp.display_name < ap.display_name then f.home_entrant_id else f.away_entrant_id end as won
		from public.tbl_tournament_fixtures f
		join public.tbl_tournament_entrants h on h.id = f.home_entrant_id join public.tbl_players hp on hp.id = h.player_id
		join public.tbl_tournament_entrants a on a.id = f.away_entrant_id join public.tbl_players ap on ap.id = a.player_id
		where f.tournament_id = p_t and f.pool = p_pool and f.advanced_entrant_id is null
		order by f.round, f.position offset p_leave
	loop
		perform public.tdc_set_fixture(p_fixture_id => v.id, p_advanced_entrant_id => v.won, p_advance_reason => 'walkover');
	end loop;
	perform public.tdc_resolve_draw(p_t);
end; $$;
-- A knockout match as "home v away", a dot for an empty place, and a star once started
create function tests.ko(p_t uuid, p_round integer, p_pos integer, p_bracket text default 'main')
returns text language sql security definer set search_path = '' as $$
	select coalesce((select p.display_name from public.tbl_tournament_entrants e join public.tbl_players p on p.id = e.player_id where e.id = f.home_entrant_id), '.')
		|| ' v ' || coalesce((select p.display_name from public.tbl_tournament_entrants e join public.tbl_players p on p.id = e.player_id where e.id = f.away_entrant_id), '.')
		|| case when f.match_id is not null then ' *' else '' end
	from public.tbl_tournament_fixtures f
	where f.tournament_id = p_t and f.bracket = p_bracket and f.round = p_round and f.position = p_pos; $$;
create function tests.ko_count(p_t uuid)
returns integer language sql security definer set search_path = '' as $$
	select count(*)::integer from public.tbl_tournament_fixtures where tournament_id = p_t and bracket <> 'group'; $$;
grant execute on all functions in schema tests to authenticated;

select tests.create_user('Tk Dee') as dee \gset
select tests.create_user('Tk Max') as max \gset
select tests.sign_in(:'dee');

-- ─── Two groups of four, two through ───
-- Seeds 1 to 8 in a snake: A is Ann, Dot, Eve, Hal; B is Bob, Cal, Fay, Gus.
select public.tdc_create_tournament('Tk Night', tests.rules(), 'groups_knockout') as t \gset
select public.tdc_add_walk_in_entrants(:'t', array['Ann','Bob','Cal','Dot','Eve','Fay','Gus','Hal']);
select public.tdc_set_seeds(:'t', array(select tests.entrant(:'t', n) from unnest(array['Ann','Bob','Cal','Dot','Eve','Fay','Gus','Hal']) with ordinality as x(n, o) order by o));
select public.tdc_generate_draw(:'t', true, true);

select tests.settle_pool(:'t', 1, 1);
select is(tests.ko_count(:'t'), 0, 'a group with a match still to settle fills nothing');
select tests.settle_pool(:'t', 1);
select is(tests.ko_count(:'t'), 3, 'the first group settled: the knockout is made');
select is(tests.ko(:'t', 1, 1), 'Ann v .', 'A1 is in, B2 still to come');
select is(tests.ko(:'t', 1, 2), '. v Dot', 'A2 is in, B1 still to come');
select is((select home_source from public.tdc_tournament_draw(:'t') where bracket = 'main' and round = 1 and "position" = 2), 'group_position', 'an empty place says it waits for a group');
select is((select advance_reason from public.tbl_tournament_fixtures where tournament_id = :'t' and bracket = 'main' and round = 1 and position = 1), null, 'a place waited for is not a bye');
select is((select status from public.tdc_tournament_status(:'t')), 'in_progress', 'the tournament is in progress');

select tests.settle_pool(:'t', 2);
select is(tests.ko(:'t', 1, 1), 'Ann v Cal *', 'the second group settled: A1 meets B2, started by itself');
select is(tests.ko(:'t', 1, 2), 'Bob v Dot *', 'and B1 meets A2, started by itself');
select is(tests.ko(:'t', 2, 1), '. v .', 'the final waits for its winners');
select is((public.tdc_cascade_draw(:'t', false) -> 'changes'), '[]'::jsonb, 'nothing has drifted');
select throws_like(format($$ select public.tdc_make_knockout(%L, array[%L, %L]::uuid[]) $$, :'t', tests.entrant(:'t', 'Ann'), tests.entrant(:'t', 'Bob')),
	'%has started%', 'started, it is not made by hand');

-- A group result changed after its knockout match has started: asked about
-- (the rehearsal names it), nothing moved until it is applied.
select f.id as ad from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'group'
	and array[f.home_entrant_id, f.away_entrant_id] @> array[tests.entrant(:'t', 'Ann'), tests.entrant(:'t', 'Dot')] \gset
select f.id as ae from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'group'
	and array[f.home_entrant_id, f.away_entrant_id] @> array[tests.entrant(:'t', 'Ann'), tests.entrant(:'t', 'Eve')] \gset
select public.tdc_set_fixture(p_fixture_id => :'ad', p_advanced_entrant_id => tests.entrant(:'t', 'Dot'), p_advance_reason => 'walkover');
select public.tdc_resolve_draw(:'t');
select is(tests.ko(:'t', 1, 1), 'Ann v Cal *', 'a started match is not changed by itself');
select is((select jsonb_array_length(public.tdc_cascade_draw(:'t', false) -> 'detached')), 2, 'bringing the draw up to date names the two matches it would take off');
select public.tdc_cascade_draw(:'t', true);
select is(tests.ko(:'t', 1, 1), 'Dot v Cal', 'applied, Dot is A1, the match waiting to be started, as any the draw takes back');
select is(tests.ko(:'t', 1, 2), 'Bob v Ann', 'and Ann A2');

-- ─── Nothing started by itself, then laid by hand ───
select public.tdc_create_tournament('Tk Hold', tests.rules(), 'groups_knockout') as h \gset
select public.tdc_set_stage_auto_start(:'h', false);
select public.tdc_add_walk_in_entrants(:'h', array['Ann','Bob','Cal','Dot','Eve','Fay','Gus','Hal']);
select public.tdc_set_seeds(:'h', array(select tests.entrant(:'h', n) from unnest(array['Ann','Bob','Cal','Dot','Eve','Fay','Gus','Hal']) with ordinality as x(n, o) order by o));
select public.tdc_generate_draw(:'h', true, true);
select tests.settle_pool(:'h', 1);
select tests.settle_pool(:'h', 2);
select is(tests.ko(:'h', 1, 1), 'Ann v Cal', 'filled, waiting for Start round');
-- A result cleared: its group is not settled, so its places empty
select f.id as hx from public.tbl_tournament_fixtures f where f.tournament_id = :'h' and f.bracket = 'group' and f.pool = 1 and f.round = 1 and f.position = 1 \gset
select public.tdc_clear_fixture_result(:'hx', false);
select is((select jsonb_array_length(public.tdc_cascade_draw(:'h', true) -> 'detached')), 0, 'nothing started, nothing taken off');
select is(tests.ko(:'h', 1, 1), '. v Cal', 'the group''s place empties until it is settled again');
select tests.settle_pool(:'h', 1);
select is(tests.ko(:'h', 1, 1), 'Ann v Cal', 'and fills again');
select public.tdc_make_knockout(:'h', array[tests.entrant(:'h', 'Eve'), tests.entrant(:'h', 'Fay')]);
select public.tdc_resolve_draw(:'h');
select is(tests.ko(:'h', 1, 1), 'Eve v Fay', 'laid by hand, it stands in place of the filling');
select is((public.tdc_cascade_draw(:'h', false) -> 'changes'), '[]'::jsonb, 'and nothing has drifted');

-- ─── Three groups, one through: the first has a bye ───
select public.tdc_create_tournament('Tk Three', tests.rules(), 'groups_knockout') as b \gset
select public.tdc_set_format_options(:'b', '{"groups": 3, "through": 1}');
select public.tdc_add_walk_in_entrants(:'b', array['Ann','Bob','Cal','Dot','Eve','Fay']);
select public.tdc_set_seeds(:'b', array(select tests.entrant(:'b', n) from unnest(array['Ann','Bob','Cal','Dot','Eve','Fay']) with ordinality as x(n, o) order by o));
select public.tdc_generate_draw(:'b', true, true);
select tests.settle_pool(:'b', 1);
select is(tests.ko(:'b', 2, 1), 'Ann v .', 'group A''s winner goes through on the bye');
select tests.settle_pool(:'b', 2);
select is(tests.ko(:'b', 1, 2), 'Bob v .', 'group B''s winner waits for C''s');
select tests.settle_pool(:'b', 3);
select is(tests.ko(:'b', 1, 2), 'Bob v Cal *', 'C''s arrives and the match starts');

-- ─── A round robin's top two (another director: three events at once is the most) ───
select tests.sign_out();
select tests.sign_in(:'max');
select public.tdc_create_tournament('Tk Table', tests.rules(), 'round_robin') as r \gset
select public.tdc_set_format_options(:'r', '{"knockout_top": 2}');
select public.tdc_add_walk_in_entrants(:'r', array['Max','Ned','Oz']);
select public.tdc_generate_draw(:'r', true, true);
select tests.settle_pool(:'r', 1, 1);
select is(tests.ko_count(:'r'), 0, 'a table with a match to settle has no final');
select tests.settle_pool(:'r', 1);
select is(tests.ko(:'r', 1, 1), 'Max v Ned *', 'every match settled: its top two into a final');
select tests.sign_out();

select * from finish();
rollback;
