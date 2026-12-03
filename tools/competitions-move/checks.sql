-- The competitions move's checks (docs/design/competitions.md §9.6; the move
-- is migration 20261203090621). Read-only: safe on production.
--
-- Part A, fingerprints: a row count and an md5 of every table the move must
-- not change. Run it before the move and after; every line must match. The
-- columns the redesign added (the new links) and the walk-ins the move makes
-- for the pairs' seats are left out, and the 6 frames on pairs are checked in
-- part B instead.
--
-- Part B, old against new: every count mapped, and every fixture, match
-- side, entry, short code, picture, table and ruleset carried over. Every
-- row must say ok. Run after the move.
--
-- Rehearsal: rebuild the local copy, load a production backup into it
-- (tools/competitions-move/load-backup.py says how), run part A, run the
-- migration with psql -1, run parts A and B. At the switch: part A on
-- production before the push and after it, then part B. Before the push the
-- new tables do not exist, so that run takes part A with the walk-ins' list
-- empty (the move has made none yet): pair_seat_walk_ins becomes
-- `select null::uuid as player_id where false`. Every column the push adds to
-- a table part A reads is one it already leaves out.
--
--   docker exec -i supabase_db_theDiveClub psql -U postgres -d postgres -At < tools/competitions-move/checks.sql

set timezone to 'UTC';

-- ─── Part A: what the move must not change ───
-- The walk-ins the move makes: a pair's seat held by nobody linked to the pair.
with pair_seat_walk_ins as (
	select m.player_id from public.tbl_members m
	join public.tbl_entities e on e.id = m.entity_id and e.kind = 'pair'
	where not exists (
		select 1 from public.tbl_tournament_entrant_scorers s
		join public.tbl_tournament_entrants te on te.id = s.entrant_id
		where te.player_id = e.id and s.player_id = m.player_id)
),
pair_frames as (
	select distinct fp.frame_id from public.tbl_frame_participants fp
	join public.tbl_players p on p.id = fp.player_id
	where p.id in (select player_id from pair_seat_walk_ins)
		or (p.player_type = 'walk_in' and p.user_id is null and p.display_name ~ '^[^&]+ & [^&]+$')
),
fp as (
	select 'A tbl_leagues' t, count(*) n, md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) h from public.tbl_leagues x
	union all select 'A tbl_seasons', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_seasons x
	union all select 'A tbl_league_seasons', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_league_seasons x
	union all select 'A tbl_league_season_entrants', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_league_season_entrants x
	union all select 'A tbl_teams', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_teams x
	union all select 'A tbl_league_fixtures', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_league_fixtures x
	union all select 'A tbl_tournaments', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_tournaments x
	union all select 'A tbl_tournament_entrants', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_tournament_entrants x
	union all select 'A tbl_tournament_fixtures', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_tournament_fixtures x
	union all select 'A tbl_tournament_round_rules', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_tournament_round_rules x
	union all select 'A tbl_tournament_posters', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_tournament_posters x
	union all select 'A tbl_tournament_venues', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_tournament_venues x
	union all select 'A tbl_league_season_venues', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_league_season_venues x
	union all select 'A tbl_league_standing_columns', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_league_standing_columns x
	union all select 'A tbl_tournament_entrant_scorers', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_tournament_entrant_scorers x
	union all select 'A tbl_team_join_requests', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_team_join_requests x
	union all select 'A tbl_tournament_buy_ins', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_tournament_buy_ins x
	union all select 'A tbl_league_match_squad', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_league_match_squad x
	union all select 'A tbl_league_match_order', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_league_match_order x
	union all select 'A tbl_league_match_sides', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_league_match_sides x
	union all select 'A tbl_league_match_resets', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_league_match_resets x
	union all select 'A tbl_frames', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_frames x
	union all select 'A tbl_frame_participants (all but the pairs'' frames)', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_frame_participants x where x.frame_id not in (select frame_id from pair_frames)
	union all select 'A tbl_match_events', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_match_events x
	union all select 'A tbl_match_result_override', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_match_result_override x
	union all select 'A tbl_frame_edit', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_frame_edit x
	union all select 'A tbl_matches (its old columns)', count(*), md5(coalesce(string_agg((to_jsonb(x) - array['home_entity_id', 'away_entity_id', 'side_size', 'play', 'competition_id', 'stage_id'])::text, '|' order by (to_jsonb(x) - array['home_entity_id', 'away_entity_id', 'side_size', 'play', 'competition_id', 'stage_id'])::text), '')) from public.tbl_matches x
	union all select 'A tbl_competition_roles (its old columns)', count(*), md5(coalesce(string_agg((to_jsonb(x) - 'competition_id')::text, '|' order by (to_jsonb(x) - 'competition_id')::text), '')) from public.tbl_competition_roles x
	union all select 'A tbl_notifications (its old columns)', count(*), md5(coalesce(string_agg((to_jsonb(x) - 'competition_id')::text, '|' order by (to_jsonb(x) - 'competition_id')::text), '')) from public.tbl_notifications x
	union all select 'A tbl_deleted_matches (its old columns)', count(*), md5(coalesce(string_agg((to_jsonb(x) - array['home_entity_id', 'away_entity_id'])::text, '|' order by (to_jsonb(x) - array['home_entity_id', 'away_entity_id'])::text), '')) from public.tbl_deleted_matches x
	union all select 'A tbl_players (but the seats'' new walk-ins)', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_players x where x.id not in (select player_id from pair_seat_walk_ins)
	union all select 'A tbl_player_identifiers', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_player_identifiers x
	union all select 'A tbl_credit_ledger', count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) from public.tbl_credit_ledger x
)
select t || ' | ' || n || ' | ' || h from fp order by t;

-- ─── Part B: old against new ───
with
pairs as (
	select p.id from public.tbl_players p
	where p.player_type = 'walk_in' and p.user_id is null and p.display_name ~ '^[^&]+ & [^&]+$'
),
team_seasons as (
	select ls.id from public.tbl_league_seasons ls join public.tbl_leagues l on l.id = ls.league_id
	where private.tdc_team_size(l.rules) > 1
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
		join public.tbl_entities so on so.solo_player_id = e.player_id where e.team_id = tm.id)) as entity_id
	from public.tbl_teams tm left join public.tbl_entities en on en.id = tm.id
),
c(name, expected, got) as (
	-- Counts, mapped
	select 'B series = leagues + tournament series + one-off tournaments',
		(select count(*) from public.tbl_leagues) + (select count(distinct series_id) from public.tbl_tournaments)
			+ (select count(*) from public.tbl_tournaments where series_id is null),
		(select count(*) from public.tbl_series)
	union all select 'B competitions = seasons + tournaments',
		(select count(*) from public.tbl_league_seasons) + (select count(*) from public.tbl_tournaments),
		(select count(*) from public.tbl_competitions)
	union all select 'B stages = league rounds + tournaments',
		(select count(*) from (select distinct league_season_id, round from public.tbl_league_fixtures) r) + (select count(*) from public.tbl_tournaments),
		(select count(*) from public.tbl_stages)
	union all select 'B team entities = teams of team seasons',
		(select count(*) from public.tbl_teams where league_season_id in (select id from team_seasons)),
		(select count(*) from public.tbl_entities where kind = 'team')
	union all select 'B pair entities = pair records',
		(select count(*) from pairs), (select count(*) from public.tbl_entities where kind = 'pair')
	union all select 'B every player but the pairs has one solo entity',
		(select count(*) from public.tbl_players where id not in (select id from pairs)),
		(select count(*) from public.tbl_entities e join public.tbl_players p on p.id = e.solo_player_id
			where (select count(*) from public.tbl_members m where m.entity_id = e.id and m.player_id = p.id) = 1)
	union all select 'B pair seats: two each',
		(select count(*) * 2 from pairs), (select count(*) from public.tbl_members m join public.tbl_entities e on e.id = m.entity_id and e.kind = 'pair')
	union all select 'B pair seats: every linked account seated in its pair',
		(select count(*) from public.tbl_tournament_entrant_scorers s join public.tbl_tournament_entrants e on e.id = s.entrant_id where e.player_id in (select id from pairs)),
		(select count(*) from public.tbl_tournament_entrant_scorers s join public.tbl_tournament_entrants e on e.id = s.entrant_id
			join public.tbl_members m on m.entity_id = e.player_id and m.player_id = s.player_id)
	union all select 'B team members = team season entrants, same ids',
		(select count(*) from public.tbl_league_season_entrants where league_season_id in (select id from team_seasons)),
		(select count(*) from public.tbl_members m join public.tbl_league_season_entrants e on e.id = m.id
			and e.player_id = m.player_id and e.league_season_id = m.competition_id and e.team_id is not distinct from m.entity_id
			and e.is_captain = m.is_captain and e.status = m.status)
	union all select 'B entries = team-season teams + singles entrants + tournament entrants',
		(select count(*) from public.tbl_teams where league_season_id in (select id from team_seasons))
			+ (select count(*) from public.tbl_league_season_entrants where league_season_id not in (select id from team_seasons))
			+ (select count(*) from public.tbl_tournament_entrants),
		(select count(*) from public.tbl_entries)
	union all select 'B tournament entries: same id, entity, status, seed, paid',
		(select count(*) from public.tbl_tournament_entrants),
		(select count(*) from public.tbl_tournament_entrants te join public.tbl_entries en on en.id = te.id
			join side_of_player sp on sp.player_id = te.player_id and sp.entity_id = en.entity_id
			where en.competition_id = te.tournament_id and en.status = te.status
				and en.seed is not distinct from te.seed and en.paid_at is not distinct from te.paid_at)
	union all select 'B singles season entries: their team of one''s id, their solo entity',
		(select count(*) from public.tbl_league_season_entrants where league_season_id not in (select id from team_seasons)),
		(select count(*) from public.tbl_league_season_entrants e join public.tbl_entries en on en.id = coalesce(e.team_id, e.id)
			join public.tbl_entities so on so.id = en.entity_id and so.solo_player_id = e.player_id
			where e.league_season_id not in (select id from team_seasons) and en.competition_id = e.league_season_id)
	-- Fixtures
	union all select 'B league fixtures: same id, sides, match, night, number, tables',
		(select count(*) from public.tbl_league_fixtures),
		(select count(*) from public.tbl_league_fixtures f join public.tbl_fixtures x on x.id = f.id
			join public.tbl_stages st on st.id = x.stage_id
			where st.competition_id = f.league_season_id and st.position = f.round
				and x.home_entry_id = f.home_team_id and x.away_entry_id is not distinct from f.away_team_id
				and x.match_id is not distinct from f.match_id and x.match_number is not distinct from f.match_number
				and x.position = f.position and x.scheduled_at is not distinct from f.scheduled_at
				and x.external_ref is not distinct from f.external_ref and x.venue_id is not distinct from f.venue_id
				and (select coalesce(array_agg(vt.number order by vt.number), '{}') from public.tbl_fixture_tables ft
					join public.tbl_venue_tables vt on vt.id = ft.table_id where ft.fixture_id = x.id)
					= (select coalesce(array_agg(n order by n), '{}') from unnest(f.table_numbers) n))
	union all select 'B tournament fixtures: same id, slot, sources, sides, award, match, number, table',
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
				and x.match_id is not distinct from f.match_id and x.match_number is not distinct from f.match_number
				-- Aggregates, which always answer one row: the planner may test these
				-- on every fixture, and a league fixture may have several tables.
				and (select count(*) from public.tbl_fixture_tables ft where ft.fixture_id = x.id) <= 1
				and (select min(vt.number) from public.tbl_fixture_tables ft join public.tbl_venue_tables vt on vt.id = ft.table_id
					where ft.fixture_id = x.id) is not distinct from f.table_no
				and coalesce((select bool_and(ft.manual) from public.tbl_fixture_tables ft where ft.fixture_id = x.id), f.table_manual) = f.table_manual)
	-- Matches
	union all select 'B matches: both sides an entity, the right one',
		(select count(*) from public.tbl_matches),
		(select count(*) from public.tbl_matches m
			where m.home_entity_id = case m.home_side_kind
					when 'player' then (select entity_id from side_of_player where player_id = m.home_player_id)
					else (select entity_id from side_of_team where team_id = m.home_team_id) end
				and m.away_entity_id = case m.away_side_kind
					when 'player' then (select entity_id from side_of_player where player_id = m.away_player_id)
					else (select entity_id from side_of_team where team_id = m.away_team_id) end)
	union all select 'B matches: the competition and stage of their fixture',
		(select count(*) from public.tbl_matches m where exists (select 1 from public.tbl_fixtures x where x.match_id = m.id)),
		(select count(*) from public.tbl_matches m join public.tbl_fixtures x on x.match_id = m.id
			join public.tbl_stages st on st.id = x.stage_id
			where m.stage_id = st.id and m.competition_id = st.competition_id)
	union all select 'B matches: a tournament match in its tournament',
		(select count(*) from public.tbl_matches where tournament_id is not null),
		(select count(*) from public.tbl_matches where tournament_id is not null and competition_id = tournament_id)
	union all select 'B matches: a team match in its teams'' season',
		(select count(*) from public.tbl_matches where home_side_kind = 'team'),
		(select count(*) from public.tbl_matches m join public.tbl_teams tm on tm.id = m.home_team_id where m.competition_id = tm.league_season_id)
	union all select 'B matches: a social match in no competition, one a side',
		(select count(*) from public.tbl_matches m where m.tournament_id is null and m.home_side_kind = 'player'
			and not exists (select 1 from public.tbl_tournament_fixtures f where f.match_id = m.id)
			and not exists (select 1 from public.tbl_league_fixtures f where f.match_id = m.id)),
		(select count(*) from public.tbl_matches m where m.competition_id is null and m.side_size = 1 and m.play = 'singles')
	union all select 'B matches: side size and play from their competition (a league match''s from its frozen team size)',
		(select count(*) from public.tbl_matches where competition_id is not null),
		(select count(*) from public.tbl_matches m join public.tbl_competitions c on c.id = m.competition_id
			left join public.tbl_league_seasons ls on ls.id = c.id
			where (ls.id is null and m.side_size = c.side_size and m.play = c.play)
				or (ls.id is not null and m.side_size = greatest(private.tdc_team_size(m.rules), 1)
					and m.play = case when private.tdc_team_size(m.rules) > 1 then 'frame_by_frame' else 'singles' end))
	union all select 'B deleted matches: sides as entities',
		(select count(*) from public.tbl_deleted_matches),
		(select count(*) from public.tbl_deleted_matches d
			where d.home_entity_id = (select entity_id from side_of_player where player_id = d.home_player_id)
				and d.away_entity_id = (select entity_id from side_of_player where player_id = d.away_player_id))
	-- Frames on pairs
	union all select 'B no frame names a pair record any more', 0,
		(select count(*) from public.tbl_frame_participants where player_id in (select id from pairs))
	union all select 'B the pairs'' frames: two a side, a pair''s seats in seat order',
		(select count(*) * 2 from (select distinct fp.frame_id, fp.side from public.tbl_frame_participants fp
			join public.tbl_members m on m.player_id = fp.player_id and m.seat = fp.play_order
			join public.tbl_entities e on e.id = m.entity_id and e.kind = 'pair') g),
		(select count(*) from public.tbl_frame_participants fp
			where (fp.frame_id, fp.side) in (select fp2.frame_id, fp2.side from public.tbl_frame_participants fp2
				join public.tbl_members m on m.player_id = fp2.player_id and m.seat = fp2.play_order
				join public.tbl_entities e on e.id = m.entity_id and e.kind = 'pair'))
	-- Codes, pictures, rules
	union all select 'B every league''s code on its series',
		(select count(*) from public.tbl_leagues),
		(select count(*) from public.tbl_leagues l join public.tbl_series s on s.id = l.id
			where s.short_code = l.short_code and s.short_code_by is not distinct from l.short_code_by)
	union all select 'B every tournament''s code on its competition',
		(select count(*) from public.tbl_tournaments),
		(select count(*) from public.tbl_tournaments t join public.tbl_competitions c on c.id = t.id
			where c.short_code = t.short_code and c.short_code_by is not distinct from t.short_code_by)
	union all select 'B pictures: league on series, tournament on competition, team on entity',
		(select count(*) from public.tbl_leagues where picture_path is not null)
			+ (select count(*) from public.tbl_tournaments where picture_path is not null)
			+ (select count(*) from public.tbl_teams where picture_path is not null and league_season_id in (select id from team_seasons)),
		(select count(*) from public.tbl_leagues l join public.tbl_series s on s.id = l.id where s.picture_path = l.picture_path)
			+ (select count(*) from public.tbl_tournaments t join public.tbl_competitions c on c.id = t.id where c.picture_path = t.picture_path)
			+ (select count(*) from public.tbl_teams tm join public.tbl_entities e on e.id = tm.id where e.picture_path = tm.picture_path)
	union all select 'B league documents on their series',
		(select count(*) from public.tbl_leagues where document_path is not null),
		(select count(*) from public.tbl_leagues l join public.tbl_series s on s.id = l.id where s.document_path = l.document_path)
	union all select 'B a league''s rules in force are today''s, its team size the side size',
		(select count(*) from public.tbl_league_seasons),
		(select count(*) from public.tbl_league_seasons ls join public.tbl_leagues l on l.id = ls.league_id
			join public.tbl_competitions c on c.id = ls.id join public.tbl_series s on s.id = c.series_id
			where (s.rules || c.rules) - 'version' - 'sport' = (l.rules || ls.rules_overrides) - 'version' - 'team_size'
				and c.side_size = private.tdc_team_size(l.rules))
	union all select 'B a tournament''s rules in force are today''s',
		(select count(*) from public.tbl_tournaments),
		(select count(*) from public.tbl_tournaments t join public.tbl_competitions c on c.id = t.id
			join public.tbl_series s on s.id = c.series_id
			where (s.rules || c.rules) - 'version' - 'sport' = t.rules - 'version' - 'team_size')
	union all select 'B a round''s own rules are today''s',
		(select count(*) from public.tbl_tournament_round_rules),
		(select count(*) from public.tbl_tournament_round_rules r join public.tbl_stages st on st.competition_id = r.tournament_id
			join public.tbl_round_rules x on x.stage_id = st.id and x.bracket = r.bracket and x.round = r.round
			where x.rules = r.rules - 'version' - 'team_size')
	union all select 'B every match''s frozen rules untouched (version 3)',
		(select count(*) from public.tbl_matches), (select count(*) from public.tbl_matches where rules->>'version' = '3')
	-- The satellites
	union all select 'B competition venues', (select count(*) from public.tbl_league_season_venues) + (select count(*) from public.tbl_tournament_venues),
		(select count(*) from public.tbl_competition_venues)
	union all select 'B round rules', (select count(*) from public.tbl_tournament_round_rules), (select count(*) from public.tbl_round_rules)
	union all select 'B standing columns, same ids', (select count(*) from public.tbl_league_standing_columns),
		(select count(*) from public.tbl_standing_columns s join public.tbl_league_standing_columns o on o.id = s.id
			where s.competition_id = coalesce(o.league_season_id, o.tournament_id) and s.equation = o.equation and s.position = o.position)
	union all select 'B posters', (select count(*) from public.tbl_tournament_posters),
		(select count(*) from public.tbl_posters p join public.tbl_tournament_posters o on o.tournament_id = p.competition_id and o.snapshot = p.snapshot)
	union all select 'B join requests', (select count(*) from public.tbl_team_join_requests), (select count(*) from public.tbl_entity_join_requests)
	union all select 'B buy-ins', (select count(*) from public.tbl_tournament_buy_ins), (select count(*) from public.tbl_entry_buy_ins)
	union all select 'B officials: every role in its competition', (select count(*) from public.tbl_competition_roles),
		(select count(*) from public.tbl_competition_roles where competition_id = coalesce(tournament_id, league_season_id))
	union all select 'B notifications: every tournament one in its competition', (select count(*) from public.tbl_notifications where tournament_id is not null),
		(select count(*) from public.tbl_notifications where tournament_id is not null and competition_id = tournament_id)
	union all select 'B notifications: league ones naming a season, in it',
		(select count(*) from public.tbl_notifications n where n.tournament_id is null
			and substring(n.link from '[?&]s=([0-9a-f-]{36})')::uuid in (select id from public.tbl_league_seasons)),
		(select count(*) from public.tbl_notifications n where n.tournament_id is null and n.competition_id is not null)
	union all select 'B venue tables cover every number used',
		(select count(*) from (
			select f.id, n from public.tbl_league_fixtures f, unnest(f.table_numbers) n
			union all select f.id, f.table_no from public.tbl_tournament_fixtures f where f.table_no is not null) u),
		(select count(*) from public.tbl_fixture_tables)
	union all select 'B a tournament''s listed tables, in order',
		(select coalesce(sum(cardinality(tables)), 0) from public.tbl_tournaments),
		(select count(*) from public.tbl_tournaments t
			cross join lateral unnest(t.tables) with ordinality n(number, o)
			join public.tbl_stages st on st.competition_id = t.id
			join public.tbl_stage_tables sx on sx.stage_id = st.id and sx.position = n.o
			join public.tbl_venue_tables vt on vt.id = sx.table_id and vt.number = n.number)
)
select case when expected = got then 'ok  ' else 'FAIL' end || ' | ' || name || ' | ' || expected || ' | ' || got
from c;
