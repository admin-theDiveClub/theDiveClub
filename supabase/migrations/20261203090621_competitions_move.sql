-- Competitions redesign, step 3: the move (UV, 3 Dec 2026: "NOW! We are
-- switching now."). docs/design/competitions.md §9.
--
-- Copies every league, season, tournament, team, entrant, fixture and their
-- satellites into the tables of 20261203083444, and fills the links of
-- 20261203083448. Every id is kept (§0 rule 2); nothing real is deleted or
-- changed (UV, 3 Dec: "Those are real"). The old tables are only read: they
-- stay as they are until step 7 drops them.
--
-- Additive only, so the functions that still use the old tables keep
-- working: the match's new columns become required, and the lineup tables
-- are renamed, with the functions in step 4.
--
-- Row by row (§9.1):
--   tbl_leagues                  → tbl_series, same id, rules as version 4
--   a tournament series          → tbl_series, id = series_id; name, rules and
--                                  dates from the tournament whose id it is,
--                                  else the series' earliest (Annual Scotch
--                                  Doubles' first one was deleted)
--   a one-off tournament         → tbl_series, id = the tournament's id
--   tbl_league_seasons           → tbl_competitions, same id
--   tbl_tournaments              → tbl_competitions, same id; its rules
--                                  become the overrides on its series' rules
--                                  (the keys that differ), so the rules in
--                                  force are exactly today's
--   a league round               → tbl_stages, position = round, format fixed
--   a tournament                 → tbl_stages, one, its format
--   tbl_teams of a team season   → tbl_entities, same id, kind team
--   every player but the pairs   → a solo entity and its member row
--   the pair records (2 Dec)     → tbl_entities, kind pair, id = the record's;
--                                  a member per seat: the linked account whose
--                                  name matches it, else a new walk-in named
--                                  from the pair (§9.5)
--   team season entrants         → tbl_members, same id
--   singles season entrants      → tbl_entries of their solo entity; id = their
--                                  team of one's, else the entrant's own
--   a team of a team season      → tbl_entries, id = the team's
--   tbl_tournament_entrants      → tbl_entries, same id
--   tbl_league_fixtures          → tbl_fixtures, same id; a team's id is its
--                                  entry's, so every side keeps its value
--   tbl_tournament_fixtures      → tbl_fixtures, same id
--   table numbers                → the venue's tables (§8)
--   tbl_matches                  → its new columns filled; the frozen rules
--                                  are not touched
--
-- Claude's, detail (3 Dec), where §9.1 did not say:
--   - a tournament's players are public: its draw has been, with names,
--     since 27 Nov. public_shows_players is on.
--   - a singles season's reserves are 0 (they were 2, with no effect: a team
--     of one has no reserves; the new tables refuse them without teams).
--   - an empty team of one (1 on 3 Dec, its player withdrawn, named by no
--     fixture or match) is not an entry: an entry is somebody.
--   - a round's own rules stay a full ruleset (without version and team
--     size), as today: a later change to the tournament's rules does not
--     reach a round that has its own.
--   - a league fixture's tables are marked set by hand: the schedule set them
--     in advance and nothing hands them out again.
--   - a singles season entrant who is inactive or suspended stops the move:
--     an entry has no such status, and there were none on 3 Dec.
--   - tbl_player_connect_requests also names a tournament: it gets
--     competition_id here (missed by §3.8).
--   - a league match's side size is the team size frozen in its rules, not
--     its season's now: the 2 Summer Singles team matches made on 20 Nov,
--     when it had teams of 5, stay 5 a side (§9.5, "moved as they are").
--
-- The checks that prove it are in tools/competitions-move/checks.sql: run on
-- the rehearsal copy, then on production at the switch.

-- ─────────────────────────────────────────────────────────────────
-- The one link §3.8 missed
-- ─────────────────────────────────────────────────────────────────
alter table public.tbl_player_connect_requests
	add column if not exists competition_id uuid references public.tbl_competitions (id) on delete cascade;

create index if not exists tbl_player_connect_requests_competition_idx on public.tbl_player_connect_requests (competition_id);

comment on column public.tbl_player_connect_requests.competition_id is
	'The competition the ask came from (20261203090621). Replaces tournament_id.';

-- ─────────────────────────────────────────────────────────────────
-- The pair records: walk-in records named "Alice & Bob" (2 Dec stop-gap)
-- ─────────────────────────────────────────────────────────────────
create temporary table move_pairs as
select p.id, p.display_name, p.created_at, p.created_by,
	array(select trim(x) from unnest(string_to_array(p.display_name, ' & ')) x) as seats,
	(select e.tournament_id from public.tbl_tournament_entrants e where e.player_id = p.id) as tournament_id,
	(select e.id from public.tbl_tournament_entrants e where e.player_id = p.id) as entrant_id
from public.tbl_players p
where p.player_type = 'walk_in' and p.user_id is null and p.display_name ~ '^[^&]+ & [^&]+$';

-- ─────────────────────────────────────────────────────────────────
-- Series
-- ─────────────────────────────────────────────────────────────────
insert into public.tbl_series (id, created_at, created_by, name, called, recurring, rules,
	picture_path, short_code, short_code_by, document_path, show_generated_rules)
select l.id, l.created_at, l.created_by, l.name, 'league', true,
	(l.rules - 'team_size' - 'version') || '{"version": 4, "sport": "cue_sports"}',
	l.picture_path, l.short_code, l.short_code_by, l.document_path, l.show_generated_rules
from public.tbl_leagues l;

insert into public.tbl_series (id, created_at, created_by, name, called, recurring, rules)
select distinct on (t.series_id) t.series_id, t.created_at, t.created_by, t.name, 'tournament', true,
	(t.rules - 'team_size' - 'version') || '{"version": 4, "sport": "cue_sports"}'
from public.tbl_tournaments t
where t.series_id is not null
order by t.series_id, (t.id = t.series_id) desc, t.created_at, t.id;

insert into public.tbl_series (id, created_at, created_by, name, called, recurring, rules)
select t.id, t.created_at, t.created_by, t.name, 'tournament', false,
	(t.rules - 'team_size' - 'version') || '{"version": 4, "sport": "cue_sports"}'
from public.tbl_tournaments t
where t.series_id is null;

-- ─────────────────────────────────────────────────────────────────
-- Competitions
-- ─────────────────────────────────────────────────────────────────
insert into public.tbl_competitions (id, created_at, created_by, series_id, name, venue_id, status, status_manual,
	starts_on, ends_on, rules, side_size, play, accounts_required, entry_mode, paid_confirms, payment_by,
	is_listed, public_shows_players, max_entries, max_reserves, captains_claim, join_requests,
	entry_fee_credits, sanctioned, next_match_number)
select ls.id, ls.created_at, ls.created_by, ls.league_id, ls.name, l.venue_id,
	case ls.status when 'taking_entries' then 'open' when 'running' then 'in_progress'
		when 'on_break' then 'on_break' when 'finished' then 'complete' end,
	true,
	s.starts_on, s.ends_on,
	ls.rules_overrides - 'team_size' - 'version' - 'sport',
	private.tdc_team_size(l.rules),
	case when private.tdc_team_size(l.rules) = 1 then 'singles' else 'frame_by_frame' end,
	true,
	case ls.entry_mode when 'ld_only' then 'director_only' else ls.entry_mode end,
	ls.paid_confirms,
	case when private.tdc_team_size(l.rules) = 1 then 'entry' else 'member' end,
	ls.is_listed, ls.public_shows_players, null,
	case when private.tdc_team_size(l.rules) = 1 then 0 else ls.max_reserves end,
	private.tdc_team_size(l.rules) > 1, private.tdc_team_size(l.rules) > 1,
	0, false, l.next_match_number
from public.tbl_league_seasons ls
join public.tbl_leagues l on l.id = ls.league_id
join public.tbl_seasons s on s.id = ls.season_id;

-- A tournament's own rules become overrides: the keys whose value differs
-- from its series'. Series rules laid under them give today's exactly.
-- Two a side, together, where its entrants are pairs (Annual Scotch Doubles).
insert into public.tbl_competitions (id, created_at, created_by, series_id, name, venue_id, status, status_manual,
	starts_on, rules, side_size, play, accounts_required, entry_mode, paid_confirms, payment_by,
	is_listed, public_shows_players, max_entries, entry_fee_credits, sanctioned,
	picture_path, short_code, short_code_by, next_match_number)
select t.id, t.created_at, t.created_by, coalesce(t.series_id, t.id), t.name, t.venue_id, t.status, t.status_manual,
	(t.starts_at at time zone 'Africa/Johannesburg')::date,
	(select coalesce(jsonb_object_agg(e.key, e.value), '{}')
		from jsonb_each(t.rules - 'team_size' - 'version') e
		where sr.rules -> e.key is distinct from e.value),
	case when pairs.n > 0 then 2 else 1 end,
	case when pairs.n > 0 then 'together' else 'singles' end,
	false,
	case t.entry_mode when 'td_only' then 'director_only' else t.entry_mode end,
	t.paid_confirms, 'entry', t.is_listed, true, t.max_entrants, t.entry_fee_credits, t.sanctioned,
	t.picture_path, t.short_code, t.short_code_by, t.next_match_number
from public.tbl_tournaments t
join public.tbl_series sr on sr.id = coalesce(t.series_id, t.id)
cross join lateral (
	select count(*) as n from public.tbl_tournament_entrants e
	where e.tournament_id = t.id and e.player_id in (select id from move_pairs)
) pairs;

-- ─────────────────────────────────────────────────────────────────
-- Stages: a league round each, a tournament one
-- ─────────────────────────────────────────────────────────────────
insert into public.tbl_stages (competition_id, position, name, format, starts_at, created_at)
select f.league_season_id, f.round, 'Round ' || f.round, 'fixed', min(f.scheduled_at), min(f.created_at)
from public.tbl_league_fixtures f
group by f.league_season_id, f.round;

insert into public.tbl_stages (competition_id, position, name, format, format_options, third_place,
	progression, auto_draw, starts_at, created_at, created_by)
select t.id, 1, t.name, t.format, t.format_options, t.third_place, t.progression, t.auto_draw,
	t.starts_at, t.created_at, t.created_by
from public.tbl_tournaments t;

-- ─────────────────────────────────────────────────────────────────
-- Entities: teams, every player alone, the pairs
-- ─────────────────────────────────────────────────────────────────
insert into public.tbl_entities (id, created_at, created_by, kind, name, picture_path, competition_id, lineage_id)
select tm.id, tm.created_at, tm.created_by, 'team', tm.name, tm.picture_path, tm.league_season_id, tm.team_lineage_id
from public.tbl_teams tm
join public.tbl_league_seasons ls on ls.id = tm.league_season_id
join public.tbl_leagues l on l.id = ls.league_id
where private.tdc_team_size(l.rules) > 1;

with solo as (
	insert into public.tbl_entities (created_at, kind, solo_player_id)
	select p.created_at, 'solo', p.id
	from public.tbl_players p
	where p.id not in (select id from move_pairs)
		and not exists (select 1 from public.tbl_entities e where e.solo_player_id = p.id)
	returning id, solo_player_id, created_at
)
insert into public.tbl_members (created_at, player_id, entity_id)
select created_at, solo_player_id, id from solo;

insert into public.tbl_entities (id, created_at, created_by, kind, name, competition_id)
select mp.id, mp.created_at, mp.created_by, 'pair', mp.display_name, mp.tournament_id
from move_pairs mp;

-- ─────────────────────────────────────────────────────────────────
-- Members: team season entrants
-- ─────────────────────────────────────────────────────────────────
insert into public.tbl_members (id, created_at, added_by, player_id, entity_id, competition_id,
	is_captain, status, confirmed_at, paid_at)
select e.id, e.created_at, e.added_by, e.player_id, e.team_id, e.league_season_id,
	e.is_captain, e.status, e.confirmed_at, e.paid_at
from public.tbl_league_season_entrants e
join public.tbl_league_seasons ls on ls.id = e.league_season_id
join public.tbl_leagues l on l.id = ls.league_id
where private.tdc_team_size(l.rules) > 1;

-- ─────────────────────────────────────────────────────────────────
-- Members: the pairs' seats (§9.5). A linked account takes the seat its name
-- matches: the whole name ("Thai", "Big B"), its first word or its first
-- name's, the first word and the surname's initial ("Eric H"), or a seat
-- of three letters or more that starts the name ("Maq", "Ndo"). An account
-- matching neither seat, or both, takes the first seat left. Every seat
-- still empty gets a new walk-in named from it, who gets a solo entity of
-- their own by the trigger of 20261203083444.
-- ─────────────────────────────────────────────────────────────────
do $$
declare
	v_pair  record;
	v_acc   record;
	v_seat  uuid[];
	v_wait  uuid[];
	v_match integer[];
	v_i     integer;
	v_p     uuid;
begin
	for v_pair in select * from move_pairs order by created_at, id loop
		if cardinality(v_pair.seats) <> 2 then
			raise exception 'TDC (Error): the move: pair % does not name two players.', v_pair.id;
		end if;
		v_seat := array[null, null]::uuid[];
		v_wait := array[]::uuid[];

		for v_acc in
			select s.player_id, a.display_name, coalesce(a.first_name, '') as first_name
			from public.tbl_tournament_entrant_scorers s
			join public.tbl_players a on a.id = s.player_id
			where s.entrant_id = v_pair.entrant_id
			order by s.created_at, s.player_id
		loop
			select array_agg(i) into v_match
			from generate_subscripts(v_pair.seats, 1) i
			where lower(v_pair.seats[i]) in (
					lower(trim(v_acc.display_name)),
					lower(split_part(trim(v_acc.display_name), ' ', 1)),
					lower(split_part(trim(v_acc.first_name), ' ', 1)),
					lower(split_part(trim(v_acc.display_name), ' ', 1) || ' '
						|| left(regexp_replace(trim(v_acc.display_name), '^.*\s', ''), 1)))
				or (char_length(v_pair.seats[i]) >= 3 and (
					lower(split_part(trim(v_acc.display_name), ' ', 1)) like lower(v_pair.seats[i]) || '%'
					or lower(split_part(trim(v_acc.first_name), ' ', 1)) like lower(v_pair.seats[i]) || '%'));

			if cardinality(v_match) = 1 and v_seat[v_match[1]] is null then
				v_seat[v_match[1]] := v_acc.player_id;
			else
				v_wait := v_wait || v_acc.player_id;
			end if;
		end loop;

		foreach v_p in array v_wait loop
			v_i := array_position(v_seat, null);
			if v_i is null then
				raise exception 'TDC (Error): the move: pair % has more linked accounts than seats.', v_pair.id;
			end if;
			v_seat[v_i] := v_p;
		end loop;

		for v_i in 1 .. 2 loop
			if v_seat[v_i] is null then
				insert into public.tbl_players (display_name, first_name, player_type, created_by)
				values (v_pair.seats[v_i], v_pair.seats[v_i], 'walk_in', v_pair.created_by)
				returning id into v_p;
				v_seat[v_i] := v_p;
			end if;

			insert into public.tbl_members (created_at, player_id, entity_id, competition_id, seat, status)
			values (v_pair.created_at, v_seat[v_i], v_pair.id, v_pair.tournament_id, v_i,
				case when v_pair.tournament_id is not null then 'active' end);
		end loop;
	end loop;
end;
$$;

-- ─────────────────────────────────────────────────────────────────
-- Entries
-- ─────────────────────────────────────────────────────────────────
-- A team of a team season: its entry takes the team's id.
insert into public.tbl_entries (id, created_at, added_by, competition_id, entity_id, status)
select tm.id, tm.created_at, tm.created_by, tm.league_season_id, tm.id, 'confirmed'
from public.tbl_teams tm
join public.tbl_entities en on en.id = tm.id;

-- A singles season's entrant: an entry of their solo entity, with their team
-- of one's id (so every fixture keeps its values), else their own.
do $$
begin
	if exists (
		select 1 from public.tbl_league_season_entrants e
		join public.tbl_league_seasons ls on ls.id = e.league_season_id
		join public.tbl_leagues l on l.id = ls.league_id
		where private.tdc_team_size(l.rules) = 1 and e.status in ('inactive', 'suspended')
	) then
		raise exception 'TDC (Error): the move: a singles season has an inactive or suspended entrant, which an entry cannot carry.';
	end if;
end;
$$;

insert into public.tbl_entries (id, created_at, added_by, competition_id, entity_id, status, confirmed_at, paid_at)
select coalesce(e.team_id, e.id), e.created_at, e.added_by, e.league_season_id, so.id,
	case e.status when 'active' then 'confirmed' else e.status end,
	e.confirmed_at, e.paid_at
from public.tbl_league_season_entrants e
join public.tbl_league_seasons ls on ls.id = e.league_season_id
join public.tbl_leagues l on l.id = ls.league_id
join public.tbl_entities so on so.solo_player_id = e.player_id
where private.tdc_team_size(l.rules) = 1;

insert into public.tbl_entries (id, created_at, added_by, competition_id, entity_id, status, seed, paid_at)
select e.id, e.created_at, e.added_by, e.tournament_id,
	coalesce(pr.id, so.id), e.status, e.seed, e.paid_at
from public.tbl_tournament_entrants e
left join public.tbl_entities pr on pr.id = e.player_id and pr.kind = 'pair'
left join public.tbl_entities so on so.solo_player_id = e.player_id;

-- ─────────────────────────────────────────────────────────────────
-- Where competitions are played, and each venue's tables (§8)
-- ─────────────────────────────────────────────────────────────────
insert into public.tbl_competition_venues (competition_id, venue_id, position, created_at, created_by)
select league_season_id, venue_id, position, created_at, created_by from public.tbl_league_season_venues
union all
select tournament_id, venue_id, position, created_at, created_by from public.tbl_tournament_venues;

create temporary table move_played_at as
select competition_id, venue_id from (
	select competition_id, venue_id, row_number() over (partition by competition_id order by position) n
	from public.tbl_competition_venues
) v where n = 1;

-- Numbers used at each venue: league fixtures, tournament fixtures and the
-- tables a tournament listed.
create temporary table move_tables_used as
select pa.venue_id, x.number, x.competition_id
from (
	select f.league_season_id as competition_id, unnest(f.table_numbers) as number from public.tbl_league_fixtures f
	union all
	select f.tournament_id, f.table_no from public.tbl_tournament_fixtures f where f.table_no is not null
	union all
	select t.id, unnest(t.tables) from public.tbl_tournaments t
) x
left join move_played_at pa on pa.competition_id = x.competition_id;

do $$
begin
	if exists (select 1 from move_tables_used where venue_id is null) then
		raise exception 'TDC (Error): the move: a competition uses table numbers but is played at no venue.';
	end if;
end;
$$;

insert into public.tbl_venue_tables (venue_id, number)
select v.id, g.n
from public.tbl_venues v
cross join lateral generate_series(1, greatest(
	coalesce(v.table_count, 0),
	coalesce((select max(u.number) from move_tables_used u where u.venue_id = v.id), 0)
)) g(n);

-- ─────────────────────────────────────────────────────────────────
-- Fixtures
-- ─────────────────────────────────────────────────────────────────
insert into public.tbl_fixtures (id, created_at, created_by, stage_id, bracket, round, position,
	home_entry_id, away_entry_id, match_id, match_number, scheduled_at, venue_id, external_ref)
select f.id, f.created_at, f.created_by, st.id, 'main', 1, f.position,
	f.home_team_id, f.away_team_id, f.match_id, f.match_number, f.scheduled_at, f.venue_id, f.external_ref
from public.tbl_league_fixtures f
join public.tbl_stages st on st.competition_id = f.league_season_id and st.position = f.round;

insert into public.tbl_fixtures (id, created_at, stage_id, bracket, round, position, pool,
	home_source_type, home_source_ref, away_source_type, away_source_ref,
	home_entry_id, away_entry_id, match_id, advanced_entry_id, advance_reason, match_number)
select f.id, f.created_at, st.id, f.bracket, f.round, f.position, f.pool,
	case f.home_source_type when 'entrant' then 'entry' else f.home_source_type end, f.home_source_ref,
	case f.away_source_type when 'entrant' then 'entry' else f.away_source_type end, f.away_source_ref,
	f.home_entrant_id, f.away_entrant_id, f.match_id, f.advanced_entrant_id, f.advance_reason, f.match_number
from public.tbl_tournament_fixtures f
join public.tbl_stages st on st.competition_id = f.tournament_id and st.position = 1;

insert into public.tbl_fixture_tables (fixture_id, table_id, manual)
select f.id, vt.id, true
from public.tbl_league_fixtures f
cross join lateral unnest(f.table_numbers) n(number)
join move_played_at pa on pa.competition_id = f.league_season_id
join public.tbl_venue_tables vt on vt.venue_id = pa.venue_id and vt.number = n.number;

insert into public.tbl_fixture_tables (fixture_id, table_id, manual)
select f.id, vt.id, f.table_manual
from public.tbl_tournament_fixtures f
join move_played_at pa on pa.competition_id = f.tournament_id
join public.tbl_venue_tables vt on vt.venue_id = pa.venue_id and vt.number = f.table_no
where f.table_no is not null;

insert into public.tbl_stage_tables (stage_id, table_id, position)
select st.id, vt.id, n.o
from public.tbl_tournaments t
cross join lateral unnest(t.tables) with ordinality n(number, o)
join public.tbl_stages st on st.competition_id = t.id and st.position = 1
join move_played_at pa on pa.competition_id = t.id
join public.tbl_venue_tables vt on vt.venue_id = pa.venue_id and vt.number = n.number;

-- ─────────────────────────────────────────────────────────────────
-- The satellites
-- ─────────────────────────────────────────────────────────────────
insert into public.tbl_round_rules (stage_id, bracket, round, rules, created_at, created_by)
select st.id, r.bracket, r.round, r.rules - 'team_size' - 'version', r.created_at, r.created_by
from public.tbl_tournament_round_rules r
join public.tbl_stages st on st.competition_id = r.tournament_id and st.position = 1;

insert into public.tbl_standing_columns (id, created_at, created_by, competition_id, scope, position, name,
	equation, decimals, rank_priority, higher_first)
select c.id, c.created_at, c.created_by, coalesce(c.league_season_id, c.tournament_id),
	case c.scope when 'player' then 'player' else 'entry' end,
	c.position, c.name, c.equation, c.decimals, c.rank_priority, c.higher_first
from public.tbl_league_standing_columns c;

insert into public.tbl_posters (competition_id, created_at, generated_at, generated_by, is_public,
	include_entrants, include_draw, snapshot)
select tournament_id, created_at, generated_at, generated_by, is_public, include_entrants, include_draw, snapshot
from public.tbl_tournament_posters;

insert into public.tbl_entity_join_requests (id, created_at, entity_id, player_id)
select r.id, r.created_at, r.team_id, r.player_id
from public.tbl_team_join_requests r;

insert into public.tbl_entry_buy_ins (id, entry_id, paid_at, created_at, created_by)
select id, entrant_id, paid_at, created_at, created_by from public.tbl_tournament_buy_ins;

update public.tbl_competition_roles set competition_id = coalesce(tournament_id, league_season_id);

update public.tbl_player_connect_requests set competition_id = tournament_id where tournament_id is not null;

-- A league notification names its season in its link (?s=).
update public.tbl_notifications n
set competition_id = coalesce(n.tournament_id, (
	select c.id from public.tbl_competitions c
	where n.link ~ '[?&]s=[0-9a-f-]{36}'
		and c.id = substring(n.link from '[?&]s=([0-9a-f-]{36})')::uuid
));

-- ─────────────────────────────────────────────────────────────────
-- Matches: their sides as entities, their shape, their competition
-- ─────────────────────────────────────────────────────────────────
create temporary table move_side as
-- A player's side: the pair if the record is a pair, else their solo entity.
select p.id as player_id, coalesce(pr.id, so.id) as entity_id
from public.tbl_players p
left join public.tbl_entities pr on pr.id = p.id and pr.kind = 'pair'
left join public.tbl_entities so on so.solo_player_id = p.id;

create temporary table move_team_side as
-- A team's side: the team if it is an entity, else its one player alone.
select tm.id as team_id, coalesce(en.id, (
	select so.id from public.tbl_league_season_entrants e
	join public.tbl_entities so on so.solo_player_id = e.player_id
	where e.team_id = tm.id
)) as entity_id, tm.league_season_id
from public.tbl_teams tm
left join public.tbl_entities en on en.id = tm.id;

update public.tbl_matches m
set home_entity_id = case m.home_side_kind
		when 'player' then (select s.entity_id from move_side s where s.player_id = m.home_player_id)
		else (select s.entity_id from move_team_side s where s.team_id = m.home_team_id) end,
	away_entity_id = case m.away_side_kind
		when 'player' then (select s.entity_id from move_side s where s.player_id = m.away_player_id)
		else (select s.entity_id from move_team_side s where s.team_id = m.away_team_id) end,
	competition_id = coalesce(
		(select f.league_season_id from public.tbl_league_fixtures f where f.match_id = m.id),
		(select f.tournament_id from public.tbl_tournament_fixtures f where f.match_id = m.id),
		m.tournament_id,
		(select s.league_season_id from move_team_side s where s.team_id = m.home_team_id)),
	stage_id = coalesce(
		(select fx.stage_id from public.tbl_fixtures fx where fx.match_id = m.id),
		(select st.id from public.tbl_stages st where st.competition_id = m.tournament_id and st.position = 1));

-- A league match's shape is its frozen team size; any other's, its
-- competition's; a social match's, one a side.
update public.tbl_matches m
set side_size = coalesce(c.side_size, 1), play = coalesce(c.play, 'singles')
from (select m2.id,
		case when ls.id is not null then greatest(private.tdc_team_size(m2.rules), 1) else c2.side_size end as side_size,
		case when ls.id is null then c2.play when private.tdc_team_size(m2.rules) > 1 then 'frame_by_frame' else 'singles' end as play
	from public.tbl_matches m2
	left join public.tbl_competitions c2 on c2.id = m2.competition_id
	left join public.tbl_league_seasons ls on ls.id = c2.id) c
where c.id = m.id;

update public.tbl_deleted_matches d
set home_entity_id = (select s.entity_id from move_side s where s.player_id = d.home_player_id),
	away_entity_id = (select s.entity_id from move_side s where s.player_id = d.away_player_id);

-- ─────────────────────────────────────────────────────────────────
-- The frames on pair records (§9.5, UV 3 Dec: kept): each pair's row
-- becomes one per player, in seat order. The result is untouched.
-- ─────────────────────────────────────────────────────────────────
insert into public.tbl_frame_participants (frame_id, side, player_id, play_order)
select fp.frame_id, fp.side, mb.player_id, mb.seat
from public.tbl_frame_participants fp
join public.tbl_members mb on mb.entity_id = fp.player_id
where fp.player_id in (select id from move_pairs);

delete from public.tbl_frame_participants where player_id in (select id from move_pairs);

-- ─────────────────────────────────────────────────────────────────
-- Every ruleset in force is a valid version 4 ruleset: each series', and
-- each competition's, stage's and round's laid on top of it.
-- ─────────────────────────────────────────────────────────────────
select private.tdc_check_match_rules(s.rules) from public.tbl_series s;

select private.tdc_check_match_rules(s.rules || c.rules)
from public.tbl_competitions c join public.tbl_series s on s.id = c.series_id;

select private.tdc_check_match_rules(s.rules || c.rules || st.rules || r.rules)
from public.tbl_round_rules r
join public.tbl_stages st on st.id = r.stage_id
join public.tbl_competitions c on c.id = st.competition_id
join public.tbl_series s on s.id = c.series_id;

drop table move_pairs, move_played_at, move_tables_used, move_side, move_team_side;
