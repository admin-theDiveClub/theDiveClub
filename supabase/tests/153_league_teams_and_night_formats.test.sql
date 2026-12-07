-- Team leagues on the tournament page and the two season formats left
-- (migration 20261207154642; docs/design/new-ui.md §5.2 and §5.8, chunk P5).
--
--   the schedule settings take the formats "tournaments" and "on_the_night"
--     and the points for finishing places; tournament nights are for a
--     singles league; the season's table gets its Place pts column
--   tdc_open_league_night_draw: a night's draw is a tournament tied to the
--     night, run by whoever opens it, with those here as its players; only
--     whoever runs the league; who is here cannot change once it is under way
--   private.tdc_tournament_places and the season's place points: 1st, 2nd,
--     both semi-final losers 3rd; counted on read into tdc_league_standings
--     and the public standings; a night left out of the table counts nothing
--   tdc_league_night_draws: the nights, their places, the points a place earns
--   a tournament night is kept when the season's nights are settled
--   tdc_pair_league_night: nobody meets twice until everybody has; one sits
--     out of an odd number, and not the same one next time
--   tdc_league_team_rosters and tdc_set_team_order: a team's rows in order
begin;
\ir _helpers.psql
select plan(60);

-- Plays every match of a knockout that has both its players, the home side
-- winning, until none is left.
create or replace function tests.finish_knockout(p_tournament uuid)
returns integer
language plpgsql
security definer
as $$
declare
	v record;
	v_n integer := 0;
begin
	loop
		select f.id, f.home_entrant_id into v
		from private.v_tournament_fixtures f
		where f.tournament_id = p_tournament and f.home_entrant_id is not null and f.away_entrant_id is not null
			and f.advanced_entrant_id is null
		order by f.bracket, f.round, f.position
		limit 1;
		exit when not found or v_n > 40;
		perform public.tdc_set_fixture(p_fixture_id => v.id, p_advanced_entrant_id => v.home_entrant_id, p_advance_reason => 'decision');
		perform public.tdc_resolve_draw(p_tournament);
		v_n := v_n + 1;
	end loop;
	return v_n;
end;
$$;

-- How many different pairs a season's fixtures hold, and how many fixtures.
create or replace function tests.pairs_of(p_season uuid)
returns text
language sql
security definer
as $$
	select count(distinct least(f.home_entry_id, f.away_entry_id)::text || greatest(f.home_entry_id, f.away_entry_id)::text)
		|| ' pairs in ' || count(*) || ' fixtures'
	from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	where st.competition_id = p_season;
$$;

-- One value read as the database's owner (a table no player reads directly),
-- still signed in as whoever the test is.
create or replace function tests.one(p_sql text)
returns text
language plpgsql
security definer
as $$
declare
	v text;
begin
	execute p_sql into v;
	return v;
end;
$$;

grant execute on all functions in schema tests to anon, authenticated;

select tests.create_user('Nf Dee') as dee \gset
select tests.create_user('Nf Ann') as ann \gset
select tests.create_user('Nf Bob') as bob \gset
select tests.create_user('Nf Cy') as cy \gset
select tests.create_user('Nf Dan') as dan \gset
select tests.create_user('Nf Eve') as eve \gset
select tests.create_user('Nf Out') as outsider \gset
select tests.player_of(:'dee') as pdee \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'bob') as pbob \gset
select tests.player_of(:'cy') as pcy \gset
select tests.player_of(:'dan') as pdan \gset
select tests.player_of(:'eve') as peve \gset
select tests.player_of(:'outsider') as pout \gset

-- Where the league is played (only a venue's owner or admin may list it)
insert into public.tbl_venues (name, slug) values ('Nf Club', 'nf-club') returning id as club \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'club', :'dee', 'admin');

select tests.sign_in(:'dee');
-- A singles league whose nights are tournaments
select public.tdc_create_league('Nf Knockouts', tests.rules('{"team_size": 1}')) as league \gset
select public.tdc_create_league_season(:'league', 'Summer') as season \gset
select public.tdc_update_league_season(:'season', p_is_listed => true);
select public.tdc_add_league_entrant(:'season', :'pann');
select public.tdc_add_league_entrant(:'season', :'pbob');
select public.tdc_add_league_entrant(:'season', :'pcy');
select public.tdc_add_league_entrant(:'season', :'pdan');
-- A singles league made on the night
select public.tdc_create_league('Nf Socials', tests.rules('{"team_size": 1}')) as league2 \gset
select public.tdc_create_league_season(:'league2', 'Summer') as social \gset
select public.tdc_add_league_entrant(:'social', :'pann');
select public.tdc_add_league_entrant(:'social', :'pbob');
select public.tdc_add_league_entrant(:'social', :'pcy');
select public.tdc_add_league_entrant(:'social', :'pdan');
select public.tdc_add_league_entrant(:'social', :'peve');
-- A team league: teams of two with one reserve
select public.tdc_create_league('Nf Teams', tests.rules('{"team_size": 2}')) as league3 \gset
select public.tdc_create_league_season(:'league3', 'Summer') as teams \gset
select public.tdc_update_league_season(:'teams', p_max_reserves => 1);
select public.tdc_add_league_entrant(:'teams', :'pann');
select public.tdc_add_league_entrant(:'teams', :'pbob');
select public.tdc_add_league_entrant(:'teams', :'pcy');
select public.tdc_add_league_entrant(:'teams', :'pdan');
select public.tdc_create_team(:'teams', 'Alpha') as alpha \gset
select public.tdc_create_team(:'teams', 'Bravo') as bravo \gset
select public.tdc_team_claim_player(:'alpha', :'pann');
select public.tdc_team_claim_player(:'alpha', :'pbob');
select public.tdc_team_claim_player(:'alpha', :'pcy');
select public.tdc_team_claim_player(:'bravo', :'pdan');
select public.tdc_team_set_captain(:'alpha', :'pbob', true);

-- ─── The schedule settings: the formats and the points for places ───

select throws_like(format($$ select public.tdc_set_league_season_schedule(%L, '{"format": "ladder"}') $$, :'season'),
	'%unknown season format "ladder"%', 'a format nobody knows is refused');
select throws_like(format($$ select public.tdc_set_league_season_schedule(%L, '{"place_points": {"1": 10, "2": 7, "3": 5}}') $$, :'season'),
	'%for 1, 2, 3, 4 and the rest%', 'points for only some of the places are refused');
select throws_like(format($$ select public.tdc_set_league_season_schedule(%L, '{"place_points": {"1": 101, "2": 7, "3": 5, "4": 3, "rest": 1}}') $$, :'season'),
	'%whole number from 0 to 100%', 'more than 100 points for a place is refused');
select throws_like(format($$ select public.tdc_set_league_season_schedule(%L, '{"format": "tournaments"}') $$, :'teams'),
	'%for a singles league%', 'a team league''s nights cannot be tournaments');
select lives_ok(format($$ select public.tdc_set_league_season_schedule(%L, '{"format": "on_the_night"}') $$, :'teams'),
	'a team league''s matches can be made on the night');

select throws_like(format($$ select public.tdc_open_league_night_draw(%L, 1) $$, :'season'),
	'%nights are not tournaments%', 'no night''s draw while the season''s fixtures are set in advance');
select lives_ok(format($$ select public.tdc_set_league_season_schedule(%L, '{"format": "tournaments"}') $$, :'season'),
	'a singles league''s nights can be tournaments');
select is(tests.one(format($$ select name || ' ranked ' || rank_priority from public.tbl_standing_columns
		where competition_id = %L and scope = 'player' and equation @> '[{"v": "place_points"}]' $$, :'season')),
	'Place pts ranked 1', 'the season''s players'' table gets its place-points column, ranked first');
select lives_ok(format($$ select public.tdc_set_league_season_schedule(%L, '{"format": "tournaments"}') $$, :'season'),
	'and choosing the format again adds no second column');
select ok(exists (select 1 from public.tdc_standing_variables() v where v.scope = 'player' and v.key = 'place_points'),
	'place points are a variable a players'' column can use');
select is((public.tdc_league_night_draws(:'season')) -> 'place_points' ->> 'rest', '1', 'with none kept, a place earns the usual points');
select lives_ok(format($$ select public.tdc_set_league_season_schedule(%L, '{"place_points": {"1": 20, "2": 10, "3": 6, "4": 4, "rest": 2}}') $$, :'season'),
	'the points for places kept');

-- ─── A night's draw ───

select tests.sign_in(:'ann');
select throws_like(format($$ select public.tdc_open_league_night_draw(%L, 1) $$, :'season'),
	'Only the people running this league can make a night''s draw.', 'a player cannot make a night''s draw');
select tests.sign_in(:'dee');
select public.tdc_set_league_season_venues(:'season', array[:'club']::uuid[]);
select throws_like(format($$ select public.tdc_open_league_night_draw(%L, 1, array[%L, %L]::uuid[]) $$, :'season', :'pann', :'pout'),
	'Somebody marked as here is not playing in this league.', 'somebody not in the league cannot be marked as here');
select public.tdc_open_league_night_draw(:'season', 1, array[:'pann', :'pbob', :'pcy', :'pdan']::uuid[]) as n1 \gset
select is(tests.one(format($$ select private.tdc_is_tournament(%L) $$, :'n1')), 'true', 'the night''s draw is a tournament of its own');
select is(tests.one(format($$ select st.competition_id from public.tbl_competitions d join public.tbl_stages st on st.id = d.night_stage_id where d.id = %L $$, :'n1')),
	:'season', 'tied to a night of the season');
select is(tests.one(format($$ select count(*) from public.tbl_entries e where e.competition_id = %L and e.status = 'confirmed' $$, :'n1')), '4',
	'those here are its confirmed players');
select is(tests.one(format($$ select private.tdc_can_run_tournament(%L) $$, :'n1')), 'true', 'whoever opened it runs it');
select is(tests.one(format($$ select string_agg(v.venue_id::text, ',') from public.tbl_tournament_venues v where v.tournament_id = %L $$, :'n1')), :'club',
	'and it is played where the league is');
select is((public.tdc_league_night_draws(:'season')) -> 'nights' -> 0 ->> 'started', 'false', 'a night with its players and no draw has not started');
select is(public.tdc_open_league_night_draw(:'season', 1), :'n1'::uuid, 'opened again, it is the same draw');
select public.tdc_open_league_night_draw(:'season', 1, array[:'pann', :'pbob', :'pcy']::uuid[]);
select is(tests.one(format($$ select count(*) from public.tbl_entries e where e.competition_id = %L and e.status = 'confirmed' $$, :'n1')), '3',
	'somebody tapped off is no longer in the night''s draw');
select public.tdc_open_league_night_draw(:'season', 1, array[:'pann', :'pbob', :'pcy', :'pdan']::uuid[]);
select is(tests.one(format($$ select count(*) from public.tbl_entries e where e.competition_id = %L and e.status = 'confirmed' $$, :'n1')), '4',
	'and tapped on again, they are back');

select tests.sign_out();
select private.tdc_settle_league_nights(:'season');
select is((select count(*)::integer from public.tbl_stages where competition_id = :'season'), 1,
	'a tournament night has no fixtures of its own, and is kept when the nights are settled');
select tests.sign_in(:'dee');

select public.tdc_generate_draw(:'n1', p_replace => true);
select is(jsonb_array_length((public.tdc_league_night_draws(:'season')) -> 'nights' -> 0 -> 'places'), 0,
	'nobody has a place before the night''s winner is known');
select is(tests.finish_knockout(:'n1'), 3, 'four players: two semi-finals and the final played');
select throws_like(format($$ select public.tdc_open_league_night_draw(%L, 1, array[%L, %L]::uuid[]) $$, :'season', :'pann', :'pbob'),
	'The night is under way%', 'who is here cannot be changed once the night is under way');
select is((public.tdc_league_night_draws(:'season')) -> 'nights' -> 0 ->> 'started', 'true',
	'and the page is told it is under way, matches settled without a card included');

select tests.sign_out();
select is((select string_agg(place::text, ',' order by place) from private.tdc_tournament_places(:'n1')), '1,2,3,3',
	'a knockout with no third-place match: 1st, 2nd, and both semi-final losers 3rd');
select is((select string_agg(points::text, ',' order by points desc) from private.tdc_season_place_points(:'season')), '20,10,6,6',
	'each place earning the season''s points');
select tests.sign_in(:'dee');

-- A second night, one of the four not there
select public.tdc_open_league_night_draw(:'season', 2, array[:'pann', :'pbob', :'pcy']::uuid[]) as n2 \gset
select isnt(:'n2'::uuid, :'n1'::uuid, 'a second night has a draw of its own');
select public.tdc_generate_draw(:'n2', p_replace => true);
select tests.finish_knockout(:'n2');
select is((select string_agg((p -> 'stats' ->> 'nights_played'), ',' order by (p -> 'stats' ->> 'nights_played') desc)
		from jsonb_array_elements((public.tdc_league_standings(:'season', false)) -> 'players') p),
	'2,2,2,1', 'the season''s standings count the nights each played: the one not there, one');
select is((select sum((p -> 'stats' ->> 'place_points')::integer)::integer
		from jsonb_array_elements((public.tdc_league_standings(:'season', false)) -> 'players') p),
	78, 'and their place points over both nights (20 + 10 + 6 + 6, then 20 + 10 + 6)');
select is((select sum((p -> 'stats' ->> 'nights_won')::integer)::integer
		from jsonb_array_elements((public.tdc_league_standings(:'season', false)) -> 'players') p),
	2, 'two nights, two winners');
select is(jsonb_array_length((public.tdc_league_night_draws(:'season')) -> 'nights'), 2, 'the page is told of both nights');
select is((public.tdc_league_night_draws(:'season')) -> 'nights' -> 1 -> 'places' -> 0 ->> 'place', '1',
	'each with who finished where, the winner first');

select tests.sign_in_anon();
select is((select sum((p -> 'stats' ->> 'place_points')::integer)::integer
		from jsonb_array_elements((public.tdc_public_league_standings(:'season')) -> 'players') p),
	78, 'the public standings of a listed season carry the place points');
select is(jsonb_array_length((public.tdc_league_night_draws(:'season')) -> 'nights'), 2, 'and its nights can be read signed out');
select is((public.tdc_league_night_draws(:'season')) -> 'nights' -> 0 -> 'places' -> 0 -> 'player_id', 'null'::jsonb, 'with the names and no player ids');
select isnt((public.tdc_league_night_draws(:'season')) -> 'nights' -> 0 -> 'places' -> 0 ->> 'display_name', null, 'the winner named, as the public table names the players');
select is(public.tdc_league_night_draws(:'social'), null, 'a season that is not listed tells nobody signed out');

select tests.sign_out();
update public.tbl_stages set counts_to_table = false where competition_id = :'season' and position = 2;
select is((select sum(points)::integer from private.tdc_season_place_points(:'season')), 42,
	'a night left out of the table counts nothing');

-- ─── Made on the night: pair those here ───

select tests.sign_in(:'dee');
select team_id as tann from public.tdc_league_season_entrants(:'social') where player_id = :'pann' \gset
select team_id as tbob from public.tdc_league_season_entrants(:'social') where player_id = :'pbob' \gset
select team_id as tcy from public.tdc_league_season_entrants(:'social') where player_id = :'pcy' \gset
select team_id as tdan from public.tdc_league_season_entrants(:'social') where player_id = :'pdan' \gset
select team_id as teve from public.tdc_league_season_entrants(:'social') where player_id = :'peve' \gset

select throws_like(format($$ select public.tdc_pair_league_night(%L, 1, array[%L, %L]::uuid[]) $$, :'social', :'tann', :'tbob'),
	'%not made on the night%', 'no pairing while the season''s fixtures are set in advance');
select public.tdc_set_league_season_schedule(:'social', '{"format": "on_the_night"}');
select tests.sign_in(:'ann');
select throws_like(format($$ select public.tdc_pair_league_night(%L, 1, array[%L, %L]::uuid[]) $$, :'social', :'tann', :'tbob'),
	'Only the people running this league can pair a night.', 'a player cannot pair a night');
select tests.sign_in(:'dee');
select throws_like(format($$ select public.tdc_pair_league_night(%L, 1, array[%L]::uuid[]) $$, :'social', :'tann'),
	'Pair them needs at least two who are here.', 'one alone cannot be paired');
select throws_like(format($$ select public.tdc_pair_league_night(%L, 1, array[%L, %L]::uuid[]) $$, :'social', :'tann', :'alpha'),
	'%not in this league season%', 'a team of another season cannot be paired');

select is((public.tdc_pair_league_night(:'social', 1, array[:'tann', :'tbob', :'tcy', :'tdan']::uuid[])) ->> 'made', '2',
	'four here: two matches');
select public.tdc_pair_league_night(:'social', 1, array[:'tann', :'tbob', :'tcy', :'tdan']::uuid[]);
select is((public.tdc_pair_league_night(:'social', 2, array[:'tann', :'tbob', :'tcy', :'tdan']::uuid[])) ->> 'repeats', '0',
	'a third round, on another night, still with no pair repeated');
select is(tests.pairs_of(:'social'), '6 pairs in 6 fixtures', 'three rounds of four: everybody has met everybody once');
select is((public.tdc_pair_league_night(:'social', 2, array[:'tann', :'tbob', :'tcy', :'tdan']::uuid[])) ->> 'repeats', '2',
	'only then does anybody meet again');
select is((select count(*)::integer from public.tdc_league_draw(:'social') where night = 1), 4,
	'the matches are fixtures of the night they were made on');

select (public.tdc_pair_league_night(:'social', 3, array[:'tann', :'tbob', :'tcy', :'tdan', :'teve']::uuid[])) ->> 'sat_out' as sat1 \gset
select ok(:'sat1' is not null, 'five here: one sits out');
select isnt((public.tdc_pair_league_night(:'social', 3, array[:'tann', :'tbob', :'tcy', :'tdan', :'teve']::uuid[])) ->> 'sat_out', :'sat1',
	'and somebody else sits out the next round');

-- ─── A team's rows in order ───

select is((select string_agg(m ->> 'display_name', ', ' order by n)
		from jsonb_array_elements(public.tdc_league_team_rosters(:'teams')) t
		cross join lateral jsonb_array_elements(t -> 'members') with ordinality as x(m, n)
		where t ->> 'name' = 'Alpha'),
	'Nf Bob, Nf Ann, Nf Cy', 'a team with no order yet: its captain, then by name');
select is((select (t ->> 'team_limit')::integer from jsonb_array_elements(public.tdc_league_team_rosters(:'teams')) t where t ->> 'name' = 'Alpha'), 3,
	'with how many it holds: two seats and a reserve');
select throws_like(format($$ select public.tdc_set_team_order(%L, array[%L, %L]::uuid[]) $$, :'alpha', :'pcy', :'pann'),
	'The team has changed.%', 'an order that is not the whole team is refused');
select tests.sign_in(:'ann');
select throws_like(format($$ select public.tdc_set_team_order(%L, array[%L, %L, %L]::uuid[]) $$, :'alpha', :'pcy', :'pann', :'pbob'),
	'Only the league director or a captain of this team can order its players.', 'a player who is not its captain cannot order a team');
select tests.sign_in(:'bob');
select lives_ok(format($$ select public.tdc_set_team_order(%L, array[%L, %L, %L]::uuid[]) $$, :'alpha', :'pcy', :'pann', :'pbob'),
	'its captain can');
select is((select string_agg(m ->> 'display_name', ', ' order by n)
		from jsonb_array_elements(public.tdc_league_team_rosters(:'teams')) t
		cross join lateral jsonb_array_elements(t -> 'members') with ordinality as x(m, n)
		where t ->> 'name' = 'Alpha'),
	'Nf Cy, Nf Ann, Nf Bob', 'and the team is read in that order, the last a reserve');
select is(jsonb_array_length(public.tdc_league_team_rosters(:'social')), 0, 'a singles league has no teams to read');

select * from finish();
rollback;
