-- Round robin (migration 20261128233000; docs/design/tournament-formats.md §4).
--
-- UV, 28 Nov: the director chooses how many times each pair meets; 3/1/0, a
-- draw only where the match rules allow draws; tie-breaks are the
-- director's (the standings builder, for a tournament).
begin;
\ir _helpers.psql
select plan(24);

create function tests.pairs(p_t uuid)
returns integer language sql security definer set search_path = '' as $$
	select count(distinct least(home_entrant_id::text, away_entrant_id::text) || greatest(home_entrant_id::text, away_entrant_id::text))::integer
	from public.tbl_tournament_fixtures where tournament_id = p_t and bracket = 'group'; $$;
create function tests.fx(p_t uuid)
returns integer language sql security definer set search_path = '' as $$ select count(*)::integer from public.tbl_tournament_fixtures where tournament_id = p_t; $$;
-- The fixture between two players, by their names.
create function tests.between(p_t uuid, p_a text, p_b text)
returns uuid language sql security definer set search_path = '' as $$
	select f.id from public.tbl_tournament_fixtures f
	join public.tbl_tournament_entrants he on he.id = f.home_entrant_id join public.tbl_players hp on hp.id = he.player_id
	join public.tbl_tournament_entrants ae on ae.id = f.away_entrant_id join public.tbl_players ap on ap.id = ae.player_id
	where f.tournament_id = p_t and ((hp.display_name = p_a and ap.display_name = p_b) or (hp.display_name = p_b and ap.display_name = p_a))
	order by f.round limit 1; $$;
create function tests.pts(p_t uuid, p_name text, p_key text default 'points')
returns integer language sql as $$
	select (vars ->> p_key)::integer from public.tdc_tournament_table(p_t) where display_name = p_name; $$;

select tests.create_user('Rr Dee') as dee \gset
select tests.create_user('Rr Bob') as bob \gset
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Rr Night', tests.rules('{"draws_allowed": true}'), 'round_robin') as t \gset

-- A tournament has its table's columns from the start.
select is((select count(*)::integer from public.tbl_league_standing_columns where tournament_id = :'t'), 8, 'a new tournament has its table''s eight columns');
select is((select name from public.tbl_league_standing_columns where tournament_id = :'t' and rank_priority = 1), 'Points', 'ranked by Points first');

-- One confirmed: no draw. Five, the draw filled (no draw makes itself since
-- 20261210131229): everybody plays everybody once.
select public.tdc_add_walk_in_entrants(:'t', array['Ann']);
select is(tests.fx(:'t'), 0, 'one player: no draw');
select public.tdc_add_walk_in_entrants(:'t', array['Bob','Cal','Dot','Eve']);
select public.tdc_generate_draw(:'t', true);
select is(tests.fx(:'t'), 10, 'five players: ten matches');
select is(tests.pairs(:'t'), 10, 'each pair once');
select is((select max(round) from public.tbl_tournament_fixtures where tournament_id = :'t'), 5, 'in five rounds, one resting each');
select is((select count(*)::integer from (
	select round, e from public.tbl_tournament_fixtures f, lateral (values (f.home_entrant_id), (f.away_entrant_id)) v(e)
	where f.tournament_id = :'t' group by round, e having count(*) > 1) x), 0, 'nobody plays twice in a round');
select is((select count(distinct pool)::integer from public.tbl_tournament_fixtures where tournament_id = :'t'), 1, 'all in pool 1');

-- A sixth confirmed: made again.
select public.tdc_add_walk_in_entrants(:'t', array['Fay']);
select is(tests.fx(:'t'), 15, 'six players: fifteen matches');
select is((select max(round) from public.tbl_tournament_fixtures where tournament_id = :'t'), 5, 'in five rounds, nobody resting');

-- Twice each: thirty, the second meeting the other way round. The draw is
-- cleared first: its format is fixed once it is filled (20261210131229).
select public.tdc_clear_draw(:'t');
select public.tdc_set_format_options(:'t', '{"meetings": 2}');
select public.tdc_generate_draw(:'t', true, true);
select is(tests.fx(:'t'), 30, 'meeting twice: thirty matches');
select is(tests.pairs(:'t'), 15, 'still fifteen pairs');
select is((select count(*)::integer from public.tbl_tournament_fixtures a join public.tbl_tournament_fixtures b
	on b.tournament_id = a.tournament_id and b.home_entrant_id = a.away_entrant_id and b.away_entrant_id = a.home_entrant_id
	where a.tournament_id = :'t'), 30, 'every match has its return, home and away swapped');
select public.tdc_clear_draw(:'t');
select public.tdc_set_format_options(:'t', '{"meetings": 1}');
select public.tdc_generate_draw(:'t', true, true);

-- Results: a win by a director's score, a draw, a walkover.
select public.tdc_set_match_override(public.tdc_create_fixture_match(tests.between(:'t', 'Ann', 'Bob')),
	(case when (select hp.display_name from public.tbl_tournament_fixtures f join public.tbl_tournament_entrants he on he.id = f.home_entrant_id
		join public.tbl_players hp on hp.id = he.player_id where f.id = tests.between(:'t', 'Ann', 'Bob')) = 'Ann' then 5 else 2 end),
	(case when (select hp.display_name from public.tbl_tournament_fixtures f join public.tbl_tournament_entrants he on he.id = f.home_entrant_id
		join public.tbl_players hp on hp.id = he.player_id where f.id = tests.between(:'t', 'Ann', 'Bob')) = 'Ann' then 2 else 5 end),
	'Entered on the draw', 'final');
select public.tdc_set_match_override(public.tdc_create_fixture_match(tests.between(:'t', 'Ann', 'Cal')), 3, 3, 'Entered on the draw', 'final');
select public.tdc_set_fixture(p_fixture_id => tests.between(:'t', 'Ann', 'Dot'),
	p_advanced_entrant_id => (select e.id from public.tbl_tournament_entrants e join public.tbl_players p on p.id = e.player_id
		where e.tournament_id = :'t' and p.display_name = 'Ann'),
	p_advance_reason => 'walkover');

select is(tests.pts(:'t', 'Ann'), 7, 'Ann: a win, a draw and a walkover make 7 points');
select is(tests.pts(:'t', 'Ann', 'matches_played'), 3, 'three played');
select is(tests.pts(:'t', 'Ann', 'frames_won'), 8, 'frames won 5 + 3 (a walkover has none)');
select is(tests.pts(:'t', 'Ann', 'walkovers_won'), 1, 'one walkover');
select is(tests.pts(:'t', 'Cal', 'matches_drawn'), 1, 'Cal drew');
select is(tests.pts(:'t', 'Bob', 'matches_lost'), 1, 'Bob lost');
select is((select status from public.tdc_tournament_status(:'t')), 'in_progress', 'in progress while matches are left');

-- Play has started: a new confirmation no longer makes it again.
select public.tdc_add_walk_in_entrants(:'t', array['Gus']);
select is(tests.fx(:'t'), 15, 'once play starts, the draw is the director''s');

-- The builder: the director adds a column to the tournament's table.
select ok(public.tdc_add_standing_column(:'t', 'entrant', 'Win %', '[{"t":"var","v":"matches_won"},{"t":"op","v":"/"},{"t":"var","v":"matches_played"},{"t":"op","v":"*"},{"t":"num","v":100}]', 0, true) is not null,
	'a column added to the tournament''s table');
select tests.sign_out();

-- Nobody else may change it.
select tests.sign_in(:'bob');
select throws_like(format($$ select public.tdc_add_standing_column(%L, 'entrant', 'X', '[{"t":"var","v":"points"}]', 0, true) $$, :'t'),
	'%Only whoever runs this tournament%', 'a player cannot change the table');
select tests.sign_out();

-- Every match settled: complete.
select tests.sign_in(:'dee');
select public.tdc_set_fixture(p_fixture_id => f.id, p_advanced_entrant_id => f.home_entrant_id, p_advance_reason => 'decision')
from public.tbl_tournament_fixtures f
where f.tournament_id = :'t' and f.match_id is null and f.advanced_entrant_id is null;
select is((select status from public.tdc_tournament_status(:'t')), 'complete', 'every match settled: complete');
select tests.sign_out();

select * from finish();
rollback;
