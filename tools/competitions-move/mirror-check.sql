-- The mirror's check (migration 20261203093325): the new tables hold what the
-- move would make of the old ones. The move's own checks (checks.sql part B),
-- read for a database the old functions keep writing: pairs are the moved
-- pair entities only, a season's side size is its team size in force (a
-- league match's, its frozen team size), a
-- doubles social match's sides are the pairs made for it, and a fixture with
-- a side empty holds no match. Since stage 3 a moved table is written new
-- first and copied back (league fixtures since 20261203152746, tournament
-- fixtures since 20261203155247, tables included whether or not the
-- competition is played at a venue); the same lines prove the copy.
--
-- Raises, naming every check that fails; says nothing when all pass. Read-only.
-- tools/competitions-move/mirror-tests.py runs it at the end of every test
-- file; it can also be run on its own:
--
--   docker exec -i supabase_db_theDiveClub psql -U postgres -d postgres < tools/competitions-move/mirror-check.sql

-- A test may end signed in: the check reads as the database's owner.
reset role;

do $mirror$
declare
	v_fail text;
begin
	set local timezone to 'UTC';

	with
	pairs as (
		select p.id from public.tbl_players p
		join public.tbl_entities e on e.id = p.id and e.kind = 'pair'
	),
	team_seasons as (
		select ls.id from public.tbl_league_seasons ls where private.tdc_mirror_team_size(ls.id) > 1
	),
	side_of_player as (
		select p.id as player_id, coalesce(pr.id, so.id) as entity_id
		from public.tbl_players p
		left join public.tbl_entities pr on pr.id = p.id and pr.kind = 'pair'
		left join public.tbl_entities so on so.solo_player_id = p.id
	),
	side_of_team as (
		select tm.id as team_id, coalesce(en.id, (
			select so.id from public.tbl_league_season_entrants e
			join public.tbl_entities so on so.solo_player_id = e.player_id where e.team_id = tm.id
			order by e.created_at, e.id limit 1)) as entity_id
		from public.tbl_teams tm left join public.tbl_entities en on en.id = tm.id
	),
	doubles_sides as (
		select match_id, side, array_agg(player_id order by seat) as seats
		from public.tbl_match_side_players group by match_id, side
	),
	played_at as (
		select distinct on (competition_id) competition_id, venue_id
		from public.tbl_competition_venues order by competition_id, position
	),
	c(name, expected, got) as (
		-- Counts, mapped
		select 'series = leagues + tournament series',
			(select count(*) from public.tbl_leagues) + (select count(distinct coalesce(series_id, id)) from public.tbl_tournaments),
			(select count(*) from public.tbl_series)
		union all select 'competitions = seasons + tournaments',
			(select count(*) from public.tbl_league_seasons) + (select count(*) from public.tbl_tournaments),
			(select count(*) from public.tbl_competitions)
		union all select 'competitions: a season''s name, status, venue, side size and settings',
			(select count(*) from public.tbl_league_seasons),
			(select count(*) from public.tbl_league_seasons ls
				join public.tbl_leagues l on l.id = ls.league_id
				join public.tbl_seasons s on s.id = ls.season_id
				join public.tbl_competitions c on c.id = ls.id
				where c.series_id = ls.league_id and c.name = ls.name and c.venue_id is not distinct from l.venue_id
					and c.status = case ls.status when 'taking_entries' then 'open' when 'running' then 'in_progress'
						when 'on_break' then 'on_break' when 'finished' then 'complete' end
					and c.starts_on is not distinct from s.starts_on and c.ends_on is not distinct from s.ends_on
					and c.side_size = private.tdc_mirror_team_size(ls.id)
					and c.entry_mode = case ls.entry_mode when 'ld_only' then 'director_only' else ls.entry_mode end
					and c.paid_confirms = ls.paid_confirms and c.is_listed = ls.is_listed
					and c.public_shows_players = ls.public_shows_players
					and c.next_match_number = l.next_match_number)
		union all select 'competitions: a tournament''s name, status, venue, settings, code and picture',
			(select count(*) from public.tbl_tournaments),
			(select count(*) from public.tbl_tournaments t join public.tbl_competitions c on c.id = t.id
				where c.series_id = coalesce(t.series_id, t.id) and c.name = t.name and c.status = t.status
					and c.status_manual = t.status_manual and c.venue_id is not distinct from t.venue_id
					and c.starts_on is not distinct from (t.starts_at at time zone 'Africa/Johannesburg')::date
					and c.entry_mode = case t.entry_mode when 'td_only' then 'director_only' else t.entry_mode end
					and c.paid_confirms = t.paid_confirms and c.is_listed = t.is_listed
					and c.max_entries is not distinct from t.max_entrants and c.entry_fee_credits = t.entry_fee_credits
					and c.sanctioned = t.sanctioned and c.picture_path is not distinct from t.picture_path
					and c.short_code = t.short_code and c.short_code_by is not distinct from t.short_code_by
					and c.next_match_number = t.next_match_number)
		union all select 'stages = league rounds + tournaments',
			(select count(*) from (select distinct league_season_id, round from public.tbl_league_fixtures) r) + (select count(*) from public.tbl_tournaments),
			(select count(*) from public.tbl_stages)
		union all select 'stages: a tournament''s format and settings',
			(select count(*) from public.tbl_tournaments),
			(select count(*) from public.tbl_tournaments t join public.tbl_stages st on st.competition_id = t.id and st.position = 1
				where st.name = t.name and st.format = t.format and st.format_options = t.format_options
					and st.third_place = t.third_place and st.progression = t.progression
					and st.auto_draw = t.auto_draw and st.starts_at is not distinct from t.starts_at)
		union all select 'team entities = teams of team seasons',
			(select count(*) from public.tbl_teams where league_season_id in (select id from team_seasons)),
			(select count(*) from public.tbl_teams tm join public.tbl_entities e on e.id = tm.id and e.kind = 'team'
				where e.name = tm.name and e.competition_id = tm.league_season_id
					and e.picture_path is not distinct from tm.picture_path)
		union all select 'every player but a moved pair has one solo entity, its one member',
			(select count(*) from public.tbl_players where id not in (select id from pairs)),
			(select count(*) from public.tbl_entities e join public.tbl_players p on p.id = e.solo_player_id
				where (select count(*) from public.tbl_members m where m.entity_id = e.id) = 1
					and exists (select 1 from public.tbl_members m where m.entity_id = e.id and m.player_id = p.id))
		union all select 'team members = team season entrants, same ids',
			(select count(*) from public.tbl_league_season_entrants where league_season_id in (select id from team_seasons)),
			(select count(*) from public.tbl_members m join public.tbl_league_season_entrants e on e.id = m.id
				and e.player_id = m.player_id and e.league_season_id = m.competition_id and e.team_id is not distinct from m.entity_id
				and e.is_captain = m.is_captain and e.status = m.status
				and e.confirmed_at is not distinct from m.confirmed_at and e.paid_at is not distinct from m.paid_at)
		union all select 'no member of a competition beyond its team season entrants',
			(select count(*) from public.tbl_league_season_entrants where league_season_id in (select id from team_seasons)),
			(select count(*) from public.tbl_members m join public.tbl_entities e on e.id = m.entity_id where e.kind = 'team')
				+ (select count(*) from public.tbl_members m where m.entity_id is null)
		union all select 'entries = team-season teams + singles entrants + tournament entrants',
			(select count(*) from public.tbl_teams where league_season_id in (select id from team_seasons))
				+ (select count(*) from public.tbl_league_season_entrants where league_season_id not in (select id from team_seasons))
				+ (select count(*) from public.tbl_tournament_entrants),
			(select count(*) from public.tbl_entries)
		union all select 'tournament entries: same id, entity, status, seed, paid',
			(select count(*) from public.tbl_tournament_entrants),
			(select count(*) from public.tbl_tournament_entrants te join public.tbl_entries en on en.id = te.id
				join side_of_player sp on sp.player_id = te.player_id and sp.entity_id = en.entity_id
				where en.competition_id = te.tournament_id and en.status = te.status
					and en.seed is not distinct from te.seed and en.paid_at is not distinct from te.paid_at)
		union all select 'singles season entries: their team of one''s id, their solo entity, their status',
			(select count(*) from public.tbl_league_season_entrants where league_season_id not in (select id from team_seasons)),
			(select count(*) from public.tbl_league_season_entrants e join public.tbl_entries en on en.id = private.tdc_mirror_entry_key(e.id)
				join public.tbl_entities so on so.id = en.entity_id and so.solo_player_id = e.player_id
				where e.league_season_id not in (select id from team_seasons) and en.competition_id = e.league_season_id
					and en.status = case e.status when 'active' then 'confirmed' else e.status end
					and en.paid_at is not distinct from e.paid_at and en.confirmed_at is not distinct from e.confirmed_at)
		-- Fixtures
		union all select 'league fixtures: same id, sides, match, night, number, tables',
			(select count(*) from public.tbl_league_fixtures),
			(select count(*) from public.tbl_league_fixtures f join public.tbl_fixtures x on x.id = f.id
				join public.tbl_stages st on st.id = x.stage_id
				where st.competition_id = f.league_season_id and st.position = f.round
					and x.home_entry_id = f.home_team_id and x.away_entry_id is not distinct from f.away_team_id
					and x.match_id is not distinct from case when f.away_team_id is not null then f.match_id end
					and x.match_number is not distinct from f.match_number
					and x.position = f.position and x.scheduled_at is not distinct from f.scheduled_at
					and x.external_ref is not distinct from f.external_ref and x.venue_id is not distinct from f.venue_id
					and (select coalesce(array_agg(vt.number order by vt.number), '{}') from public.tbl_fixture_tables ft
						join public.tbl_venue_tables vt on vt.id = ft.table_id where ft.fixture_id = x.id)
						= (select coalesce(array_agg(distinct n order by n), '{}') from unnest(f.table_numbers) n))
		union all select 'tournament fixtures: same id, slot, sources, sides, award, match, number, table',
			(select count(*) from public.tbl_tournament_fixtures),
			(select count(*) from public.tbl_tournament_fixtures f join public.tbl_fixtures x on x.id = f.id
				join public.tbl_stages st on st.id = x.stage_id
				where st.competition_id = f.tournament_id and x.bracket = f.bracket and x.round = f.round
					and x.position = f.position and x.pool is not distinct from f.pool
					and x.home_source_type is not distinct from replace(f.home_source_type, 'entrant', 'entry')
					and x.away_source_type is not distinct from replace(f.away_source_type, 'entrant', 'entry')
					and x.home_source_ref is not distinct from f.home_source_ref and x.away_source_ref is not distinct from f.away_source_ref
					and x.home_entry_id is not distinct from f.home_entrant_id and x.away_entry_id is not distinct from f.away_entrant_id
					and x.advanced_entry_id is not distinct from f.advanced_entrant_id and x.advance_reason is not distinct from f.advance_reason
					and x.match_id is not distinct from case when f.home_entrant_id is not null and f.away_entrant_id is not null then f.match_id end
					and x.match_number is not distinct from f.match_number
					-- Aggregates, which always answer one row: the planner may test these
					-- on every fixture, and a league fixture may have several tables.
					and (select count(*) from public.tbl_fixture_tables ft where ft.fixture_id = x.id) <= 1
					and (select min(vt.number) from public.tbl_fixture_tables ft join public.tbl_venue_tables vt on vt.id = ft.table_id
						where ft.fixture_id = x.id) is not distinct from f.table_no
					and coalesce((select bool_and(ft.manual) from public.tbl_fixture_tables ft where ft.fixture_id = x.id), x.no_table) = f.table_manual
					and x.notes is not distinct from f.notes)
		union all select 'fixtures = league fixtures + tournament fixtures',
			(select count(*) from public.tbl_league_fixtures) + (select count(*) from public.tbl_tournament_fixtures),
			(select count(*) from public.tbl_fixtures)
		-- Matches
		union all select 'matches: both sides an entity, the right one',
			(select count(*) from public.tbl_matches),
			(select count(*) from public.tbl_matches m
				where m.home_entity_id is not distinct from case
						when m.home_side_kind = 'team' then (select entity_id from side_of_team where team_id = m.home_team_id)
						when exists (select 1 from doubles_sides d where d.match_id = m.id and d.side = 'home' and cardinality(d.seats) > 1)
							then (select e.id from public.tbl_entities e where e.id = m.home_entity_id and e.kind = 'pair'
								and (select array_agg(player_id order by seat) from public.tbl_members where entity_id = e.id)
									= (select d.seats from doubles_sides d where d.match_id = m.id and d.side = 'home'))
						else (select entity_id from side_of_player where player_id = m.home_player_id) end
					and m.away_entity_id is not distinct from case
						when m.away_side_kind = 'team' then (select entity_id from side_of_team where team_id = m.away_team_id)
						when exists (select 1 from doubles_sides d where d.match_id = m.id and d.side = 'away' and cardinality(d.seats) > 1)
							then (select e.id from public.tbl_entities e where e.id = m.away_entity_id and e.kind = 'pair'
								and (select array_agg(player_id order by seat) from public.tbl_members where entity_id = e.id)
									= (select d.seats from doubles_sides d where d.match_id = m.id and d.side = 'away'))
						else (select entity_id from side_of_player where player_id = m.away_player_id) end)
		union all select 'matches: the competition and stage of their fixture',
			(select count(*) from public.tbl_matches m where exists (select 1 from public.tbl_fixtures x where x.match_id = m.id)),
			(select count(*) from public.tbl_matches m join public.tbl_fixtures x on x.match_id = m.id
				join public.tbl_stages st on st.id = x.stage_id
				where m.stage_id = st.id and m.competition_id = st.competition_id)
		union all select 'matches: a tournament match in its tournament',
			(select count(*) from public.tbl_matches where tournament_id is not null),
			(select count(*) from public.tbl_matches where tournament_id is not null and competition_id = tournament_id)
		union all select 'matches: a team match in its teams'' season',
			(select count(*) from public.tbl_matches where home_side_kind = 'team'),
			(select count(*) from public.tbl_matches m join public.tbl_teams tm on tm.id = m.home_team_id where m.competition_id = tm.league_season_id)
		union all select 'matches: a social match in no competition, one a side or together',
			(select count(*) from public.tbl_matches m where m.tournament_id is null and m.home_side_kind = 'player'
				and not exists (select 1 from public.tbl_tournament_fixtures f where f.match_id = m.id)
				and not exists (select 1 from public.tbl_league_fixtures f where f.match_id = m.id)),
			(select count(*) from public.tbl_matches m where m.competition_id is null and m.stage_id is null
				and ((m.side_size = 1 and m.play = 'singles'
						and not exists (select 1 from doubles_sides d where d.match_id = m.id and cardinality(d.seats) > 1))
					or (m.play = 'together'
						and m.side_size = (select cardinality(d.seats) from doubles_sides d where d.match_id = m.id and d.side = 'home'))))
		union all select 'matches: side size and play from their competition (a league match''s from its frozen team size)',
			(select count(*) from public.tbl_matches where competition_id is not null),
			(select count(*) from public.tbl_matches m join public.tbl_competitions c on c.id = m.competition_id
				left join public.tbl_league_seasons ls on ls.id = c.id
				where (ls.id is null and m.side_size = c.side_size and m.play = c.play)
					or (ls.id is not null and m.side_size = greatest(private.tdc_team_size(m.rules), 1)
						and m.play = case when private.tdc_team_size(m.rules) > 1 then 'frame_by_frame' else 'singles' end))
		union all select 'deleted matches: sides as entities',
			(select count(*) from public.tbl_deleted_matches where home_player_id is not null and away_player_id is not null),
			(select count(*) from public.tbl_deleted_matches d
				where d.home_entity_id = (select entity_id from side_of_player where player_id = d.home_player_id)
					and d.away_entity_id = (select entity_id from side_of_player where player_id = d.away_player_id))
		-- Codes, pictures, rules
		union all select 'every league''s name, code, picture and document on its series',
			(select count(*) from public.tbl_leagues),
			(select count(*) from public.tbl_leagues l join public.tbl_series s on s.id = l.id
				where s.name = l.name and s.called = 'league' and s.recurring
					and s.short_code = l.short_code and s.short_code_by is not distinct from l.short_code_by
					and s.picture_path is not distinct from l.picture_path
					and s.document_path is not distinct from l.document_path
					and s.show_generated_rules = l.show_generated_rules)
		union all select 'a league''s rules in force are today''s',
			(select count(*) from public.tbl_league_seasons),
			(select count(*) from public.tbl_league_seasons ls join public.tbl_leagues l on l.id = ls.league_id
				join public.tbl_competitions c on c.id = ls.id join public.tbl_series s on s.id = c.series_id
				where (s.rules || c.rules) - 'version' - 'sport' = (l.rules || ls.rules_overrides) - 'version' - 'team_size')
		union all select 'a tournament''s rules in force are today''s',
			(select count(*) from public.tbl_tournaments),
			(select count(*) from public.tbl_tournaments t join public.tbl_competitions c on c.id = t.id
				join public.tbl_series s on s.id = c.series_id
				where (s.rules || c.rules) - 'version' - 'sport' = t.rules - 'version' - 'team_size')
		union all select 'a round''s own rules are today''s',
			(select count(*) from public.tbl_tournament_round_rules),
			(select count(*) from public.tbl_tournament_round_rules r join public.tbl_stages st on st.competition_id = r.tournament_id and st.position = 1
				join public.tbl_round_rules x on x.stage_id = st.id and x.bracket = r.bracket and x.round = r.round
				where x.rules = r.rules - 'version' - 'team_size')
		-- The satellites
		union all select 'competition venues',
			(select count(*) from public.tbl_league_season_venues) + (select count(*) from public.tbl_tournament_venues),
			(select count(*) from public.tbl_competition_venues cv
				where exists (select 1 from public.tbl_league_season_venues v where v.league_season_id = cv.competition_id and v.venue_id = cv.venue_id and v.position = cv.position)
					or exists (select 1 from public.tbl_tournament_venues v where v.tournament_id = cv.competition_id and v.venue_id = cv.venue_id and v.position = cv.position))
		union all select 'round rules', (select count(*) from public.tbl_tournament_round_rules), (select count(*) from public.tbl_round_rules)
		union all select 'standing columns, same ids', (select count(*) from public.tbl_league_standing_columns),
			(select count(*) from public.tbl_standing_columns s join public.tbl_league_standing_columns o on o.id = s.id
				where s.competition_id = coalesce(o.league_season_id, o.tournament_id) and s.equation = o.equation
					and s.position = o.position and s.name = o.name and s.decimals = o.decimals
					and s.rank_priority is not distinct from o.rank_priority and s.higher_first = o.higher_first
					and s.scope = case o.scope when 'player' then 'player' else 'entry' end)
		union all select 'standing columns: no others', (select count(*) from public.tbl_league_standing_columns),
			(select count(*) from public.tbl_standing_columns)
		union all select 'posters', (select count(*) from public.tbl_tournament_posters),
			(select count(*) from public.tbl_posters p join public.tbl_tournament_posters o on o.tournament_id = p.competition_id
				and o.snapshot = p.snapshot and o.is_public = p.is_public and o.generated_at = p.generated_at)
		union all select 'posters: no others', (select count(*) from public.tbl_tournament_posters), (select count(*) from public.tbl_posters)
		union all select 'join requests', (select count(*) from public.tbl_team_join_requests),
			(select count(*) from public.tbl_entity_join_requests j join public.tbl_team_join_requests o on o.id = j.id
				and o.team_id = j.entity_id and o.player_id = j.player_id)
		union all select 'join requests: no others', (select count(*) from public.tbl_team_join_requests), (select count(*) from public.tbl_entity_join_requests)
		union all select 'buy-ins', (select count(*) from public.tbl_tournament_buy_ins),
			(select count(*) from public.tbl_entry_buy_ins b join public.tbl_tournament_buy_ins o on o.id = b.id
				and o.entrant_id = b.entry_id and o.paid_at is not distinct from b.paid_at)
		union all select 'buy-ins: no others', (select count(*) from public.tbl_tournament_buy_ins), (select count(*) from public.tbl_entry_buy_ins)
		union all select 'officials: every role in its competition', (select count(*) from public.tbl_competition_roles),
			(select count(*) from public.tbl_competition_roles where competition_id = coalesce(tournament_id, league_season_id))
		union all select 'notifications: every tournament one in its competition', (select count(*) from public.tbl_notifications where tournament_id is not null),
			(select count(*) from public.tbl_notifications where tournament_id is not null and competition_id = tournament_id)
		union all select 'notifications: league ones naming a season, in it',
			(select count(*) from public.tbl_notifications n where n.tournament_id is null
				and substring(n.link from '[?&]s=([0-9a-f-]{36})')::uuid in (select id from public.tbl_league_seasons)),
			(select count(*) from public.tbl_notifications n where n.tournament_id is null and n.competition_id is not null)
		union all select 'connect requests: in their tournament', (select count(*) from public.tbl_player_connect_requests where tournament_id is not null),
			(select count(*) from public.tbl_player_connect_requests where competition_id is not distinct from tournament_id)
				- (select count(*) from public.tbl_player_connect_requests where tournament_id is null)
		union all select 'a venue''s tables cover its count',
			(select coalesce(sum(table_count), 0) from public.tbl_venues),
			(select count(*) from public.tbl_venues v join public.tbl_venue_tables vt on vt.venue_id = v.id and vt.number <= coalesce(v.table_count, 0))
		union all select 'a tournament''s listed tables, in order (where it has a venue)',
			(select coalesce(sum(cardinality(t.tables)), 0) from public.tbl_tournaments t
				where exists (select 1 from played_at pa where pa.competition_id = t.id)),
			(select count(*) from public.tbl_tournaments t
				cross join lateral unnest(t.tables) with ordinality n(number, o)
				join played_at pa on pa.competition_id = t.id
				join public.tbl_stages st on st.competition_id = t.id and st.position = 1
				join public.tbl_stage_tables sx on sx.stage_id = st.id and sx.position = n.o
				join public.tbl_venue_tables vt on vt.id = sx.table_id and vt.number = n.number and vt.venue_id = pa.venue_id)
		union all select 'stage tables: no others',
			(select coalesce(sum(cardinality(t.tables)), 0) from public.tbl_tournaments t
				where exists (select 1 from played_at pa where pa.competition_id = t.id)),
			(select count(*) from public.tbl_stage_tables)
		-- The rules lookups read the new tables (step 4 stage 2, area 1): the
		-- version 3 ruleset they rebuild is the old tables' own.
		union all select 'a league season''s ruleset, rebuilt',
			(select count(*) from public.tbl_league_seasons),
			(select count(*) from public.tbl_league_seasons ls
				join public.tbl_leagues l on l.id = ls.league_id
				where private.tdc_rules_for_league_season(ls.id) = l.rules || ls.rules_overrides)
		union all select 'a tournament''s ruleset, rebuilt',
			(select count(*) from public.tbl_tournaments),
			(select count(*) from public.tbl_tournaments t
				where private.tdc_rules_for_round(t.id, '-', -1) = t.rules)
		union all select 'a round''s ruleset, rebuilt',
			(select count(*) from public.tbl_tournament_round_rules),
			(select count(*) from public.tbl_tournament_round_rules r
				where private.tdc_rules_for_round(r.tournament_id, r.bracket, r.round) = r.rules)
	)
	select string_agg(name || ' (expected ' || expected || ', got ' || got || ')', '; ' order by name) into v_fail
	from c where expected is distinct from got;

	if v_fail is not null then
		raise exception 'TDC (Error): the mirror does not hold: %', v_fail;
	end if;
end;
$mirror$;
