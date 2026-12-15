-- When each person entered (migration 20261215080000).
--
-- UV, 15 Dec: one Entries pop-up, "the entire list should be ordered by time
-- of input", and nobody moves in it as their status changes. So the time must
-- be the entry's own and stay the same through every change of status.
begin;
\ir _helpers.psql
select plan(7);

select tests.create_user('Ea Dee') as dee \gset
select tests.create_user('Ea Ann') as ann \gset
select tests.create_user('Ea Bob') as bob \gset

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Ea Cup', tests.rules()) as t \gset
select public.tdc_add_entrant(:'t', tests.player_of(:'bob'), 'interested');
select public.tdc_add_entrant(:'t', tests.player_of(:'ann'), 'interested');
select public.tdc_create_league('Ea League', tests.rules('{"team_size": 1}')) as league \gset
select public.tdc_create_league_season(:'league', 'Summer') as season \gset
select public.tdc_add_league_entrant(:'season', tests.player_of(:'bob'), p_status => 'interested');
select public.tdc_add_league_entrant(:'season', tests.player_of(:'ann'), p_status => 'interested');
select tests.sign_out();

-- One transaction has one time, so Bob's is put an hour back to tell them apart
update public.tbl_entries set created_at = created_at - interval '1 hour'
	where id in (select e.id from public.tbl_entries e join public.tbl_entities x on x.id = e.entity_id
		cross join lateral private.tdc_side_person(x.id) p
		where e.competition_id in (:'t', :'season') and p.id = tests.player_of(:'bob'));
update public.tbl_league_season_entrants set created_at = created_at - interval '1 hour'
	where league_season_id = :'season' and player_id = tests.player_of(:'bob')
		and created_at > now() - interval '30 minutes';

select tests.sign_in(:'dee');
select is((select string_agg(display_name, ', ' order by entered_at) from public.tdc_tournament_entrants(:'t')),
	'Ea Bob, Ea Ann', 'a tournament''s entries say who entered first');
select is((select string_agg(display_name, ', ' order by entered_at) from public.tdc_league_season_entrants(:'season')),
	'Ea Bob, Ea Ann', 'and a league''s');

create temp table before as
	select entrant_id, entered_at from public.tdc_tournament_entrants(:'t')
	union all select entrant_id, entered_at from public.tdc_league_season_entrants(:'season');

select public.tdc_set_entrant(entrant_id, p_status => 'confirmed', p_paid => true) from public.tdc_tournament_entrants(:'t');
select public.tdc_set_entrant(entrant_id, p_status => 'withdrawn') from public.tdc_tournament_entrants(:'t');
select public.tdc_set_league_entrants_status(array_agg(entrant_id), 'active') from public.tdc_league_season_entrants(:'season');
select public.tdc_set_league_entrant(entrant_id, p_status => 'withdrawn') from public.tdc_league_season_entrants(:'season');

select is((select count(*)::int from public.tdc_tournament_entrants(:'t') e join before b using (entrant_id)
	where e.status = 'withdrawn' and e.entered_at = b.entered_at), 2, 'confirmed, paid and withdrawn, the time is the same');
select is((select count(*)::int from public.tdc_league_season_entrants(:'season') e join before b using (entrant_id)
	where e.status = 'withdrawn' and e.entered_at = b.entered_at), 2, 'and in a league');
select tests.sign_out();

-- The functions were made again: still the runner's alone
select tests.sign_in(:'ann');
select is((select count(*)::int from public.tdc_tournament_entrants(:'t')), 0, 'a player reads no entrant list');
select is((select count(*)::int from public.tdc_league_season_entrants(:'season')), 0, 'nor a league''s');
select tests.sign_out();
select ok(not has_function_privilege('anon', 'public.tdc_tournament_entrants(uuid)', 'execute')
	and not has_function_privilege('anon', 'public.tdc_league_season_entrants(uuid)', 'execute'), 'signed out, neither can be called');

select * from finish();
rollback;
