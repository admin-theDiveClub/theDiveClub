-- The new UI, chunk P5 (docs/design/new-ui.md §5.2 and §5.8; 7 Dec): team
-- leagues on the tournament page, and the two season formats left: nights
-- that are tournaments, and nights made on the night.
--
-- What is new here:
--   tbl_competitions.night_stage_id      a tournament that is a league night's draw
--   private.tdc_place_points             a season's points for finishing places
--   private.tdc_tournament_places        who finished where in a tournament
--   private.tdc_season_place_points      a season's place points, counted on read
--   tdc_league_night_draws               a season's tournament nights, for the page
--   tdc_open_league_night_draw           make (or find) a night's draw and say who is here
--   tdc_pair_league_night                pair those here, for a night made on the night
--   tdc_league_team_rosters              every team with its members in seat order
--   tdc_set_team_order                   the order of a team's rows (its seats)
-- What is patched (each from its latest text, only what is meant):
--   private.tdc_schedule_problem         the two formats and place_points
--   tdc_set_league_season_schedule       tournament nights are for singles; the Pts column
--   private.tdc_settle_league_nights     a tournament night has no fixtures of its own: kept
--   private.tdc_standing_vars            place_points, nights_played, nights_won
--   tdc_league_standings                 those three, counted
--
-- No new table, so private.tdc_merge_players is unchanged: a night's players
-- are the entrants of its tournament (tbl_entries, already merged), and who is
-- here on a made-on-the-night evening is not kept, only the matches made.
-- Choices here are Claude's (docs/DECISIONS.md, 7 Dec; new-ui.md §9).

-- ─────────────────────────────────────────────────────────────────
-- A league night's draw is a tournament of its own, tied to the night
-- ─────────────────────────────────────────────────────────────────
-- Every draw function is keyed by a tournament (one competition, one draw),
-- so the night's draw is a tournament and all of them work on it untouched.
alter table public.tbl_competitions
	add column night_stage_id uuid
		constraint tbl_competitions_night_stage_once unique
		references public.tbl_stages (id) on delete set null;

comment on column public.tbl_competitions.night_stage_id is
	'A tournament that is the draw of a league night (a stage of a season whose nights are tournaments). Null for every other competition.';

-- A season's points for finishing places: what it keeps, else these.
create function private.tdc_place_points(p_schedule jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
	select coalesce(p_schedule -> 'place_points', '{"1": 10, "2": 7, "3": 5, "4": 3, "rest": 1}'::jsonb);
$$;

revoke execute on function private.tdc_place_points(jsonb) from public, anon;
grant execute on function private.tdc_place_points(jsonb) to authenticated;

-- Who finished where in a tournament: 1, 2, 3, 4, or 5 for everybody else
-- in the draw. Nobody has a place until the winner is known.
--   A knockout: the final is the match nothing follows. Its winner is 1st
--   and its loser 2nd (a double elimination's second final, when not
--   needed, leaves the first final's loser 2nd). With a third-place match,
--   its winner is 3rd and its loser 4th. Without one, those who went out
--   one step from the final are 3rd (both semi-final losers; in a double
--   elimination the losers' final's loser), and with one such match and one
--   the step before, that one's loser is 4th.
--   No knockout (round robin, Swiss): the table's order once every match
--   is settled, by points, matches won, frame difference, frames won;
--   level players share a place.
create function private.tdc_tournament_places(p_tournament_id uuid)
returns table (player_id uuid, place integer)
language sql
stable
security definer
set search_path = ''
as $$
	with recursive fx as materialized (
		select f.id, f.bracket, f.home_entry_id, f.away_entry_id,
			f.home_source_type, f.home_source_ref, f.away_source_type, f.away_source_ref,
			o.winner_entrant_id as winner, o.loser_entrant_id as loser,
			coalesce(o.decided, false) as decided,
			private.tdc_fixture_finished(f.id) as finished
		from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		cross join lateral private.tdc_fixture_outcome(f.id) o
		where st.competition_id = p_tournament_id
			and private.tdc_is_tournament(p_tournament_id)
	),
	ko as (
		select * from fx where bracket in ('main', 'losers')
	),
	fin as (
		select k.* from ko k
		where not exists (select 1 from fx c
			where (c.home_source_type in ('winner_of', 'loser_of') and c.home_source_ref = k.id)
				or (c.away_source_type in ('winner_of', 'loser_of') and c.away_source_ref = k.id))
		order by k.id
		limit 1
	),
	-- How many wins from the final a match is
	depth (id, d) as (
		select f.id, 0 from fin f
		union
		select k.id, dp.d + 1
		from depth dp
		join fx p on p.id = dp.id
		join ko k on (p.home_source_type = 'winner_of' and p.home_source_ref = k.id)
			or (p.away_source_type = 'winner_of' and p.away_source_ref = k.id)
	),
	-- The matches whose loser is out: no match takes their loser
	elim as (
		select k.id, min(dp.d) as d
		from ko k
		join depth dp on dp.id = k.id
		where dp.d > 0
			and not exists (select 1 from fx c
				where (c.home_source_type = 'loser_of' and c.home_source_ref = k.id)
					or (c.away_source_type = 'loser_of' and c.away_source_ref = k.id))
		group by k.id
	),
	cls as (
		select e.d, count(*) as n, dense_rank() over (order by e.d) as c
		from elim e
		group by e.d
	),
	third as (
		select * from fx where bracket = 'third_place' order by id limit 1
	),
	placed as (
		select f.winner as entry_id, 1 as place from fin f where f.decided
		union all
		select coalesce(f.loser, (select x.loser from fx x
			where x.id = f.home_source_ref and f.home_source_type = 'winner_of'
				and f.away_source_type = 'loser_of' and f.away_source_ref = f.home_source_ref)), 2
		from fin f where f.decided
		union all
		select t.winner, 3 from third t where t.decided
		union all
		select t.loser, 4 from third t where t.decided
		union all
		select k.loser, case
			when c.c = 1 and c.n <= 2 then 3
			when c.c = 2 and c.n = 1 and (select c1.n from cls c1 where c1.c = 1) = 1 then 4
		end
		from elim e
		join ko k on k.id = e.id
		join cls c on c.d = e.d
		where k.decided and not exists (select 1 from third)
		union all
		select t.entrant_id, (rank() over (order by
			(t.vars ->> 'points')::numeric desc,
			(t.vars ->> 'matches_won')::numeric desc,
			((t.vars ->> 'frames_won')::numeric - (t.vars ->> 'frames_lost')::numeric) desc,
			(t.vars ->> 'frames_won')::numeric desc))::integer
		from public.tdc_tournament_table(p_tournament_id) t
		where not exists (select 1 from ko)
			and exists (select 1 from fx)
			and not exists (select 1 from fx x where not x.finished)
	),
	done as (
		select exists (select 1 from placed p where p.place = 1 and p.entry_id is not null) as yes
	),
	everyone as (
		select x.entry_id, 5 as place
		from (select home_entry_id as entry_id from fx union select away_entry_id from fx) x
		where x.entry_id is not null
	)
	select en.solo_player_id, min(p.place)::integer
	from (
		select entry_id, least(place, 5) as place from placed where entry_id is not null and place is not null
		union all
		select entry_id, place from everyone
	) p
	join public.tbl_entries e on e.id = p.entry_id
	join public.tbl_entities en on en.id = e.entity_id
	where en.solo_player_id is not null and (select yes from done)
	group by en.solo_player_id;
$$;

revoke execute on function private.tdc_tournament_places(uuid) from public, anon;
grant execute on function private.tdc_tournament_places(uuid) to authenticated;

-- A season's place points: each player's points, nights played and nights
-- won over its tournament nights. Counted on read from the nights' draws,
-- never kept (CLAUDE.md §5.1). A night left out of the table counts nothing.
create function private.tdc_season_place_points(p_league_season_id uuid)
returns table (player_id uuid, points integer, nights integer, won integer)
language sql
stable
security definer
set search_path = ''
as $$
	select pl.player_id,
		coalesce(sum((private.tdc_place_points(c.schedule)
			->> case pl.place when 5 then 'rest' else pl.place::text end)::integer), 0)::integer,
		count(*)::integer,
		(count(*) filter (where pl.place = 1))::integer
	from public.tbl_competitions c
	join public.tbl_stages st on st.competition_id = c.id and st.counts_to_table
	join public.tbl_competitions d on d.night_stage_id = st.id
	cross join lateral private.tdc_tournament_places(d.id) pl
	where c.id = p_league_season_id
		and private.tdc_is_league_season(c.id)
	group by pl.player_id;
$$;

revoke execute on function private.tdc_season_place_points(uuid) from public, anon;
grant execute on function private.tdc_season_place_points(uuid) to authenticated;

-- A season's tournament nights, for the page: each night's draw (its
-- tournament), how far it is, and who finished where; with the points a
-- place earns. Signed in, or anybody when the season is listed (as its
-- public table is, which names the players too): a stranger is given the
-- names and no player ids.
create function public.tdc_league_night_draws(p_league_season_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
	select jsonb_build_object(
		'place_points', private.tdc_place_points(c.schedule),
		'nights', coalesce((
			select jsonb_agg(jsonb_build_object(
				'stage_id', st.id,
				'round', st.position,
				'starts_at', st.starts_at,
				'tournament_id', d.id,
				'name', d.name,
				'format', ds.format,
				'players', (select count(*) from public.tbl_entries e
					where e.competition_id = d.id and e.status = 'confirmed'),
				'matches', (select count(*) from public.tbl_fixtures f
					where f.stage_id = ds.id and f.match_id is not null),
				-- Under way as the draw's own functions judge it: a match started,
				-- or one settled without a card
				'started', private.tdc_tournament_play_started(d.id),
				'places', coalesce((
					select jsonb_agg(jsonb_build_object(
						-- No player ids to a stranger (test 069's rule for a league's public reads)
						'player_id', case when (select auth.uid()) is not null then pl.player_id end,
						'display_name', p.display_name,
						'place', pl.place) order by pl.place, p.display_name)
					from private.tdc_tournament_places(d.id) pl
					join public.tbl_players p on p.id = pl.player_id), '[]'::jsonb)
			) order by st.position)
			from public.tbl_stages st
			join public.tbl_competitions d on d.night_stage_id = st.id
			join public.tbl_stages ds on ds.competition_id = d.id and ds.position = 1
			where st.competition_id = c.id), '[]'::jsonb))
	from public.tbl_competitions c
	where c.id = p_league_season_id
		and private.tdc_is_league_season(c.id)
		and ((select auth.uid()) is not null or c.is_listed);
$$;

revoke execute on function public.tdc_league_night_draws(uuid) from public;
grant execute on function public.tdc_league_night_draws(uuid) to anon, authenticated;

-- Make (or find) a night's draw and say who is here: the night's tournament,
-- with the league's rules and the format of the season's last night (a
-- knockout the first time), run by whoever opens it. p_player_ids, when
-- given, are who is here: they become its confirmed players and anybody
-- else is taken off, until play has started. Returns the tournament's id.
create function public.tdc_open_league_night_draw(
	p_league_season_id uuid,
	p_round            integer,
	p_player_ids       uuid[] default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_c     public.tbl_competitions%rowtype;
	v_me    uuid;
	v_stage public.tbl_stages%rowtype;
	v_prev  public.tbl_stages%rowtype;
	v_t     uuid;
	v_r     public.tbl_tournaments;
	v_e     record;
	v_p     uuid;
	v_sid   uuid;
begin
	select * into v_c from public.tbl_competitions c
	where c.id = p_league_season_id and private.tdc_is_league_season(c.id);

	if v_c.id is null then
		raise exception 'TDC (Error): league season % not found.', p_league_season_id;
	end if;

	if not coalesce(private.tdc_can_run_league(p_league_season_id), false) then
		raise exception 'Only the people running this league can make a night''s draw.';
	end if;

	if coalesce(v_c.schedule ->> 'format', 'fixed') <> 'tournaments' then
		raise exception 'TDC (Error): this season''s nights are not tournaments.';
	end if;

	if p_round is null or p_round < 1 then
		raise exception 'TDC (Error): a night needs a number of 1 or more.';
	end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): no player profile for this account.';
	end if;

	-- The night: a stage of the season, made here when it is new
	v_sid := private.tdc_league_night(p_league_season_id, p_round);
	select * into v_stage from public.tbl_stages where id = v_sid;
	if v_stage.starts_at is null then
		update public.tbl_stages set starts_at = now() where id = v_stage.id
		returning * into v_stage;
	end if;

	select d.id into v_t from public.tbl_competitions d where d.night_stage_id = v_stage.id;

	if v_t is null then
		-- The format of the season's last night with a draw
		select ds.* into v_prev
		from public.tbl_stages ns
		join public.tbl_competitions d on d.night_stage_id = ns.id
		join public.tbl_stages ds on ds.competition_id = d.id and ds.position = 1
		where ns.competition_id = p_league_season_id
		order by ns.position desc
		limit 1;

		v_r.created_by     := (select auth.uid());
		v_r.venue_id       := v_c.venue_id;
		v_r.name           := left((select l.name from public.tbl_series l where l.id = v_c.series_id), 100)
			|| ' · Night ' || p_round;
		v_r.format         := coalesce(v_prev.format, 'single_elimination');
		v_r.format_options := coalesce(v_prev.format_options, '{}'::jsonb);
		v_r.third_place    := coalesce(v_prev.third_place, false);
		v_r.progression    := coalesce(v_prev.progression, 'automatic');
		-- The season's rules with the night's own laid over them, as a league
		-- match's are (private.tdc_rules_for_league_fixture)
		v_r.rules          := private.tdc_rules_for_league_season(p_league_season_id)
			|| (v_stage.rules - 'sport' - 'version' - 'team_size');
		v_r.starts_at      := v_stage.starts_at;
		v_r.entry_mode     := 'td_only';
		v_r.create_matches := 'manual';
		v_r.is_listed      := false;
		perform private.tdc_check_match_rules(v_r.rules);
		v_t := private.tdc_put_tournament(v_r);

		update public.tbl_competitions set night_stage_id = v_stage.id where id = v_t;

		-- Played where the league is (as a series' next tournament takes the
		-- venues of the one before): the trigger on tbl_competition_venues
		-- copies them to the tournament's own list and its tables follow
		insert into public.tbl_competition_venues (competition_id, venue_id, position, created_by)
		select v_t, cv.venue_id, cv.position, (select auth.uid())
		from public.tbl_competition_venues cv
		where cv.competition_id = p_league_season_id;
	end if;

	-- Whoever opens it runs it (anybody running the league may)
	insert into public.tbl_competition_roles (created_by, tournament_id, competition_id, player_id, role)
	select (select auth.uid()), v_t, v_t, v_me, 'director'
	where not exists (select 1 from public.tbl_competition_roles r
		where r.competition_id = v_t and r.player_id = v_me);

	if p_player_ids is not null then
		if private.tdc_tournament_play_started(v_t) then
			raise exception 'The night is under way: change who plays on the draw''s own page.';
		end if;

		if exists (select 1 from unnest(p_player_ids) x
			where x is null or not exists (select 1 from private.tdc_season_entrants(p_league_season_id) e
				where e.player_id = x and e.status = 'active')) then
			raise exception 'Somebody marked as here is not playing in this league.';
		end if;

		-- Those no longer here come off first, so a full draw has room
		for v_e in
			select en.id from private.v_tournament_entrants en
			where en.tournament_id = v_t and en.status <> 'withdrawn'
				and not (en.player_id = any (p_player_ids))
		loop
			perform public.tdc_remove_entrant(v_e.id);
		end loop;

		for v_p in select distinct x from unnest(p_player_ids) x loop
			select en.id, en.status into v_e from private.v_tournament_entrants en
			where en.tournament_id = v_t and en.player_id = v_p;
			if not found then
				perform public.tdc_add_entrant(v_t, v_p, 'confirmed');
			elsif v_e.status <> 'confirmed' then
				perform public.tdc_set_entrant(v_e.id, 'confirmed');
			end if;
		end loop;
	end if;

	return v_t;
end;
$$;

revoke execute on function public.tdc_open_league_night_draw(uuid, integer, uuid[]) from public, anon;
grant execute on function public.tdc_open_league_night_draw(uuid, integer, uuid[]) to authenticated;

-- Pair those here, for a night made on the night: one round of matches
-- between the teams given (a singles league's team is one player), so
-- nobody meets somebody again while there is somebody they have not met.
-- Meetings are counted over the whole season. With an odd number, whoever
-- has played most tonight (then this season) sits out. The pairing is the
-- best of a number of tries, so a round that cannot avoid a repeat has as
-- few as it found. Returns { made, repeats, sat_out }.
create function public.tdc_pair_league_night(
	p_league_season_id uuid,
	p_round            integer,
	p_team_ids         uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_c      public.tbl_competitions%rowtype;
	v_ids    uuid[];
	v_stage  uuid;
	v_at     timestamptz;
	v_out    uuid;
	v_meets  jsonb;
	v_left   uuid[];
	v_try    uuid[];
	v_best   uuid[];
	v_cost   integer;
	v_tcost  integer;
	v_trep   integer;
	v_rep    integer := 0;
	v_a      uuid;
	v_b      uuid;
	v_m      integer;
	v_i      integer;
	v_made   integer := 0;
begin
	select * into v_c from public.tbl_competitions c
	where c.id = p_league_season_id and private.tdc_is_league_season(c.id);

	if v_c.id is null then
		raise exception 'TDC (Error): league season % not found.', p_league_season_id;
	end if;

	if not coalesce(private.tdc_can_run_league(p_league_season_id), false) then
		raise exception 'Only the people running this league can pair a night.';
	end if;

	if coalesce(v_c.schedule ->> 'format', 'fixed') <> 'on_the_night' then
		raise exception 'TDC (Error): this season''s matches are not made on the night.';
	end if;

	if p_round is null or p_round < 1 then
		raise exception 'TDC (Error): a night needs a number of 1 or more.';
	end if;

	select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(p_team_ids) x where x is not null;
	if cardinality(v_ids) < 2 then
		raise exception 'Pair them needs at least two who are here.';
	end if;

	if exists (select 1 from unnest(v_ids) x
		where not exists (select 1 from public.tbl_teams t
			where t.id = x and t.league_season_id = p_league_season_id)) then
		raise exception 'TDC (Error): somebody marked as here is not in this league season.';
	end if;

	select st.id, st.starts_at into v_stage, v_at
	from public.tbl_stages st
	where st.competition_id = p_league_season_id and st.position = p_round;

	-- With an odd number, one sits out
	if cardinality(v_ids) % 2 = 1 then
		select x into v_out
		from unnest(v_ids) x
		order by
			(select count(*) from public.tbl_fixtures f
				where f.stage_id = v_stage and x in (f.home_entry_id, f.away_entry_id)) desc,
			(select count(*) from public.tbl_fixtures f
				join public.tbl_stages st on st.id = f.stage_id
				where st.competition_id = p_league_season_id and x in (f.home_entry_id, f.away_entry_id)) desc,
			random()
		limit 1;
		v_ids := array_remove(v_ids, v_out);
	end if;

	-- How often each two here have met this season
	select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) into v_meets
	from (
		select least(f.home_entry_id, f.away_entry_id)::text || '|' || greatest(f.home_entry_id, f.away_entry_id)::text as k,
			count(*) as n
		from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where st.competition_id = p_league_season_id
			and f.home_entry_id = any (v_ids) and f.away_entry_id = any (v_ids)
		group by 1
	) x;

	-- The best of a number of tries: somebody at random, with whoever left
	-- they have met least. Stops at a round with no repeat.
	for v_i in 1 .. 120 loop
		v_left := v_ids;
		v_try := '{}';
		v_tcost := 0;
		v_trep := 0;
		while cardinality(v_left) > 0 loop
			select x into v_a from unnest(v_left) x order by random() limit 1;
			v_left := array_remove(v_left, v_a);
			select x, coalesce((v_meets ->> (least(v_a, x)::text || '|' || greatest(v_a, x)::text))::integer, 0)
			into v_b, v_m
			from unnest(v_left) x
			order by 2, random()
			limit 1;
			v_left := array_remove(v_left, v_b);
			v_try := v_try || v_a || v_b;
			v_tcost := v_tcost + v_m * v_m;
			v_trep := v_trep + case when v_m > 0 then 1 else 0 end;
		end loop;
		if v_cost is null or v_tcost < v_cost then
			v_best := v_try;
			v_cost := v_tcost;
			v_rep := v_trep;
		end if;
		exit when v_cost = 0;
	end loop;

	-- The night's own time, or now when the night is new
	v_at := coalesce(v_at, now());
	for v_i in 1 .. cardinality(v_best) / 2 loop
		perform public.tdc_add_league_fixture(p_league_season_id, p_round, v_best[2 * v_i - 1], v_best[2 * v_i], v_at);
		v_made := v_made + 1;
	end loop;

	return jsonb_build_object('made', v_made, 'repeats', v_rep, 'sat_out', v_out);
end;
$$;

revoke execute on function public.tdc_pair_league_night(uuid, integer, uuid[]) from public, anon;
grant execute on function public.tdc_pair_league_night(uuid, integer, uuid[]) to authenticated;

-- ─────────────────────────────────────────────────────────────────
-- Teams on the tournament page: the rows in order
-- ─────────────────────────────────────────────────────────────────

-- Every team of a season with its picture and its members in seat order
-- (those with no seat yet after them: captains, then by name). The first
-- team-size seats play and the rest are reserves. Signed in, as
-- tdc_league_season_rosters is.
create function public.tdc_league_team_rosters(p_league_season_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
	select coalesce(jsonb_agg(jsonb_build_object(
		'team_id', t.id,
		'name', t.name,
		'picture_path', t.picture_path,
		'team_limit', private.tdc_team_limit(t.id),
		'may_control', coalesce(private.tdc_can_control_team(t.id), false),
		'members', coalesce((
			select jsonb_agg(jsonb_build_object(
				'player_id', p.id,
				'display_name', p.display_name,
				'full_name', nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
				'avatar_path', p.avatar_path,
				'is_captain', m.is_captain,
				'status', m.status,
				'seat', m.seat
			) order by m.seat nulls last, m.is_captain desc, p.display_name, p.id)
			from public.tbl_members m
			join public.tbl_players p on p.id = m.player_id
			where m.entity_id = t.id and m.competition_id = p_league_season_id
				and m.status in ('active', 'inactive')), '[]'::jsonb)
	) order by t.name, t.id), '[]'::jsonb)
	from public.tbl_teams t
	where t.league_season_id = p_league_season_id
		and private.tdc_is_league_season(p_league_season_id)
		and (select auth.uid()) is not null
		and (select c.side_size from public.tbl_competitions c where c.id = p_league_season_id) > 1;
$$;

revoke execute on function public.tdc_league_team_rosters(uuid) from public, anon;
grant execute on function public.tdc_league_team_rosters(uuid) to authenticated;

-- The order of a team's rows: its seats, 1 first. The list is the whole
-- team (everybody on it, playing or away), each once. Its captain or
-- whoever runs the league (private.tdc_can_control_team).
create function public.tdc_set_team_order(p_team_id uuid, p_player_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_season uuid;
begin
	select t.league_season_id into v_season from public.tbl_teams t where t.id = p_team_id;
	if v_season is null then
		raise exception 'TDC (Error): team % not found.', p_team_id;
	end if;

	if not coalesce(private.tdc_can_control_team(p_team_id), false) then
		raise exception 'Only the league director or a captain of this team can order its players.';
	end if;

	if p_player_ids is null
		or (select count(*) from unnest(p_player_ids) x) <> (select count(distinct x) from unnest(p_player_ids) x)
		or exists (select 1 from unnest(p_player_ids) x where x is null)
		or exists (
			select 1 from (
				select m.player_id from public.tbl_members m
				where m.entity_id = p_team_id and m.competition_id = v_season
					and m.status in ('active', 'inactive')
			) a
			full join unnest(p_player_ids) b (player_id) on b.player_id = a.player_id
			where a.player_id is null or b.player_id is null
		) then
		raise exception 'The team has changed. The page will show it as it is now.';
	end if;

	update public.tbl_members m
	set seat = o.n
	from unnest(p_player_ids) with ordinality o (player_id, n)
	where m.entity_id = p_team_id and m.competition_id = v_season
		and m.player_id = o.player_id
		and m.seat is distinct from o.n;
end;
$$;

revoke execute on function public.tdc_set_team_order(uuid, uuid[]) from public, anon;
grant execute on function public.tdc_set_team_order(uuid, uuid[]) to authenticated;

-- ─────────────────────────────────────────────────────────────────
-- Patched: each from its latest text, only what is meant
-- ─────────────────────────────────────────────────────────────────

-- The two formats, and the points for finishing places (1, 2, 3, 4 and the rest).
CREATE OR REPLACE FUNCTION private.tdc_schedule_problem(p_schedule jsonb)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
	v_key  text;
	v_day  text;
begin
	if p_schedule is null or jsonb_typeof(p_schedule) <> 'object' then
		return 'TDC (Error): a schedule must be a json object.';
	end if;

	for v_key in select jsonb_object_keys(p_schedule) loop
		if v_key not in ('format', 'meets', 'per_night', 'weekday', 'every', 'time', 'skipped', 'tables', 'tables_per_match', 'place_points') then
			return format('TDC (Error): unknown schedule setting "%s".', v_key);
		end if;
	end loop;

	-- The three season formats (docs/design/new-ui.md §5.2): fixtures set in
	-- advance, nights that are tournaments, nights made on the night.
	if p_schedule ? 'format' and (jsonb_typeof(p_schedule -> 'format') <> 'string'
			or p_schedule ->> 'format' not in ('fixed', 'tournaments', 'on_the_night')) then
		return format('TDC (Error): unknown season format "%s".', p_schedule ->> 'format');
	end if;

	if p_schedule ? 'meets' and (jsonb_typeof(p_schedule -> 'meets') <> 'number'
			or p_schedule ->> 'meets' not in ('1', '2', '3', '4')) then
		return 'Each pair meets 1 to 4 times.';
	end if;

	if p_schedule ? 'per_night' and (jsonb_typeof(p_schedule -> 'per_night') <> 'number'
			or p_schedule ->> 'per_night' not in ('1', '2', '3')) then
		return 'Matches a night must be 1 to 3.';
	end if;

	-- Monday is 0, as the calendar draws the week.
	if p_schedule ? 'weekday' and (jsonb_typeof(p_schedule -> 'weekday') <> 'number'
			or p_schedule ->> 'weekday' not in ('0', '1', '2', '3', '4', '5', '6')) then
		return 'TDC (Error): the night of the week must be 0 (Monday) to 6 (Sunday).';
	end if;

	if p_schedule ? 'every' and (jsonb_typeof(p_schedule -> 'every') <> 'number'
			or p_schedule ->> 'every' not in ('1', '2')) then
		return 'TDC (Error): nights are every week or every 2 weeks.';
	end if;

	if p_schedule ? 'time' and (jsonb_typeof(p_schedule -> 'time') <> 'string'
			or p_schedule ->> 'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then
		return 'The time must be hours and minutes, as 19:30.';
	end if;

	if p_schedule ? 'skipped' then
		if jsonb_typeof(p_schedule -> 'skipped') <> 'array' then
			return 'TDC (Error): the skipped nights must be a list of days.';
		end if;
		if jsonb_array_length(p_schedule -> 'skipped') > 60 then
			return 'No more than 60 nights can be skipped.';
		end if;
		for v_day in select jsonb_array_elements_text(p_schedule -> 'skipped') loop
			if v_day is null or v_day !~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' then
				return format('TDC (Error): "%s" is not a day (yyyy-mm-dd).', v_day);
			end if;
		end loop;
	end if;

	-- The tables the nights are played on, and how many a match takes (7 Dec)
	if p_schedule ? 'tables' then
		if jsonb_typeof(p_schedule -> 'tables') <> 'array' then
			return 'TDC (Error): the tables in use must be a list of numbers.';
		end if;
		if jsonb_array_length(p_schedule -> 'tables') > 99 then
			return 'A league uses 99 tables at most.';
		end if;
		for v_day in select jsonb_array_elements_text(p_schedule -> 'tables') loop
			if v_day is null or v_day !~ '^[1-9][0-9]{0,2}$' then
				return 'Tables are numbered 1 to 999.';
			end if;
		end loop;
	end if;

	if p_schedule ? 'tables_per_match' and (jsonb_typeof(p_schedule -> 'tables_per_match') <> 'number'
			or p_schedule ->> 'tables_per_match' !~ '^([0-9]|1[0-9]|20)$') then
		return 'A match can be played on up to 20 tables.';
	end if;

	-- Points for finishing places, when nights are tournaments (7 Dec)
	if p_schedule ? 'place_points' then
		if jsonb_typeof(p_schedule -> 'place_points') <> 'object' then
			return 'TDC (Error): the points for places must be a json object.';
		end if;
		if (select count(*) from jsonb_object_keys(p_schedule -> 'place_points')) <> 5
				or not (p_schedule -> 'place_points' ?& array['1', '2', '3', '4', 'rest']) then
			return 'TDC (Error): the points for places are for 1, 2, 3, 4 and the rest.';
		end if;
		for v_key in select jsonb_object_keys(p_schedule -> 'place_points') loop
			if jsonb_typeof(p_schedule -> 'place_points' -> v_key) <> 'number'
					or p_schedule -> 'place_points' ->> v_key !~ '^(100|[1-9]?[0-9])$' then
				return 'The points for a place are a whole number from 0 to 100.';
			end if;
		end loop;
	end if;

	return null;
end;
$function$;

-- Tournament nights are for a singles league, and the season's table gets
-- its place-points column the first time the format is chosen.
CREATE OR REPLACE FUNCTION public.tdc_set_league_season_schedule(p_league_season_id uuid, p_schedule jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_now     jsonb;
	v_next    jsonb;
	v_problem text;
begin
	select schedule into v_now from public.tbl_competitions where id = p_league_season_id;
	if not found or not private.tdc_is_league_season(p_league_season_id) then
		raise exception 'TDC (Error): league season % not found.', p_league_season_id;
	end if;

	if not coalesce(private.tdc_can_run_league(p_league_season_id), false) then
		raise exception 'Only the people running this league can change it.';
	end if;

	if p_schedule is null or jsonb_typeof(p_schedule) <> 'object' then
		raise exception 'TDC (Error): a schedule must be a json object.';
	end if;

	v_next := jsonb_strip_nulls(v_now || p_schedule);
	v_problem := private.tdc_schedule_problem(v_next);
	if v_problem is not null then
		raise exception '%', v_problem;
	end if;

	-- A night as a tournament is drawn by the tournament's own draw, which
	-- has no teams yet (STATUS TP2)
	if v_next ->> 'format' = 'tournaments'
		and (select c.side_size from public.tbl_competitions c where c.id = p_league_season_id) > 1 then
		raise exception 'Nights as tournaments are for a singles league: a tournament''s draw has no teams yet.';
	end if;

	update public.tbl_competitions set schedule = v_next where id = p_league_season_id;

	-- A season of tournament nights is ranked by its place points: its
	-- players' table gets that column, ranked first, the first time
	if v_next ->> 'format' = 'tournaments' and not exists (
		select 1 from public.tbl_standing_columns sc
		where sc.competition_id = p_league_season_id and sc.scope = 'player'
			and (sc.equation @> '[{"t": "var", "v": "place_points"}]'::jsonb or lower(sc.name) = 'place pts')
	) then
		perform public.tdc_set_standing_column_rank(
			public.tdc_add_standing_column(p_league_season_id, 'player', 'Place pts',
				'[{"t": "var", "v": "place_points"}]'::jsonb, 0, true), 1);
	end if;
	return v_next;
end;
$function$;

-- A tournament night has no fixtures of its own (its draw is its
-- tournament's), so it is kept.
CREATE OR REPLACE FUNCTION private.tdc_settle_league_nights(p_league_season_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if not private.tdc_is_league_season(p_league_season_id) then
		return;
	end if;

	delete from public.tbl_stages st
	where st.competition_id = p_league_season_id
		and not exists (select 1 from public.tbl_fixtures f where f.stage_id = st.id)
		and not exists (select 1 from public.tbl_competitions d where d.night_stage_id = st.id);

	update public.tbl_stages st
	set starts_at = x.starts_at, created_at = x.created_at
	from (
		select f.stage_id, min(f.scheduled_at) as starts_at, min(f.created_at) as created_at
		from public.tbl_fixtures f
		join public.tbl_stages s on s.id = f.stage_id
		where s.competition_id = p_league_season_id
		group by f.stage_id
	) x
	where st.id = x.stage_id
		and (st.starts_at is distinct from x.starts_at or st.created_at is distinct from x.created_at);
end;
$function$;

-- A player's place points, nights played and nights won (tournament nights).
CREATE OR REPLACE FUNCTION private.tdc_standing_vars()
 RETURNS TABLE(scope text, key text, label text, ord integer)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
	select * from (values
		('player', 'frames_played',            'Frames played',        1),
		('player', 'frames_won',               'Frames won',           2),
		('player', 'frames_lost',              'Frames lost',          3),
		('player', 'frames_won_home',          'Frames won at home',   4),
		('player', 'frames_won_away',          'Frames won away',      5),
		('player', 'lags_won',                 'Lags won',             6),
		('player', 'won_with_lag',             'Won with the lag',     7),
		('player', 'won_without_lag',          'Won without the lag',  8),
		('player', 'break_and_finish',         'Break & finish',       9),
		('player', 'reverse_break_and_finish', 'Reverse B&F',         10),
		('player', 'golden_break',             'Golden breaks',       11),
		('player', 'walkovers_won',            'Walkovers won',       12),
		('player', 'matches_played',           'Matches played',      13),
		('player', 'matches_won',              'Matches won',         14),
		('player', 'matches_lost',             'Matches lost',        15),
		('player', 'matches_drawn',            'Matches drawn',       16),
		('player', 'minutes_played',           'Minutes played',      17),
		('player', 'frames_timed',             'Frames timed',        18),
		('player', 'leagues_played',           'Leagues played',      19),
		('player', 'seasons_played',           'Seasons played',      20),
		('player', 'place_points',             'Place points',        21),
		('player', 'nights_played',            'Nights played',       22),
		('player', 'nights_won',               'Nights won',          23),

		('team',   'matches_played',           'Matches played',       1),
		('team',   'matches_won',              'Matches won',          2),
		('team',   'matches_lost',             'Matches lost',         3),
		('team',   'matches_drawn',            'Matches drawn',        4),
		('team',   'matches_won_home',         'Matches won at home',  5),
		('team',   'matches_won_away',         'Matches won away',     6),
		('team',   'frames_played',            'Frames played',        7),
		('team',   'frames_won',               'Frames won',           8),
		('team',   'frames_lost',              'Frames lost',          9),
		('team',   'lags_won',                 'Lags won',            10),
		('team',   'won_with_lag',             'Won with the lag',    11),
		('team',   'won_without_lag',          'Won without the lag', 12),
		('team',   'break_and_finish',         'Break & finish',      13),
		('team',   'reverse_break_and_finish', 'Reverse B&F',         14),
		('team',   'golden_break',             'Golden breaks',       15),
		('team',   'walkovers_won',            'Walkovers won',       16),
		('team',   'walkovers_given',          'Walkovers given',     17),
		('team',   'players_used',             'Players used',        18),
		('team',   'minutes_played',           'Minutes played',      19),
		('team',   'frames_timed',             'Frames timed',        20),

		-- A tournament's table (28 Nov; round robin, groups, Swiss), counted by
		-- tdc_tournament_table from settled matches: 3 for a win, 1 for a draw.
		('entrant', 'points',                  'Points',               1),
		('entrant', 'matches_played',          'Matches played',       2),
		('entrant', 'matches_won',             'Matches won',          3),
		('entrant', 'matches_drawn',           'Matches drawn',        4),
		('entrant', 'matches_lost',            'Matches lost',         5),
		('entrant', 'frames_played',           'Frames played',        6),
		('entrant', 'frames_won',              'Frames won',           7),
		('entrant', 'frames_lost',             'Frames lost',          8),
		('entrant', 'walkovers_won',           'Walkovers won',        9)
	) v (scope, key, label, ord);
$function$;

-- The three, counted on read from the nights' draws.
CREATE OR REPLACE FUNCTION public.tdc_league_standings(p_league_season_id uuid, p_live boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with counted as (
		-- A singles night's match names players, not teams (19 Nov), so the
		-- teams come from the fixture; a team night's are the same either way.
		select m.id, coalesce(m.home_team_id, f.home_entry_id) as home_team_id,
			coalesce(m.away_team_id, f.away_entry_id) as away_team_id, m.status,
			-- A director's published score (7 Dec), and a singles match's two players
			o.home_score as set_home, o.away_score as set_away, o.reason as set_reason,
			m.home_player_id, m.away_player_id
		from public.tbl_fixtures f
		join public.tbl_stages fs on fs.id = f.stage_id
		join public.tbl_matches m on m.id = f.match_id
		left join public.tbl_match_result_override o on o.match_id = m.id and o.published_at is not null
		where fs.competition_id = p_league_season_id
			and private.tdc_is_league_season(p_league_season_id)
			and (m.status = 'complete'
				or o.match_id is not null
				-- Live (20261029194712): also a night not yet signed by both, once
				-- it has a finished frame. Never an abandoned one.
				or (p_live and m.status <> 'abandoned' and exists (
					select 1 from public.tbl_frames lf where lf.match_id = m.id and lf.status = 'complete')))
			and coalesce(m.home_team_id, f.home_entry_id) is not null
			and coalesce(m.away_team_id, f.away_entry_id) is not null
	),
	fr as (
		select f.id, f.match_id, f.winner_side, f.result_event, f.break_side,
			case when f.started_at is not null and f.ended_at is not null
				then greatest(extract(epoch from f.ended_at - f.started_at) - f.paused_seconds, 0) / 60.0
			end as minutes
		from public.tbl_frames f
		join counted c on c.id = f.match_id
		where f.status = 'complete'
			and c.set_home is null
		union all
		-- A director's published score (7 Dec; its own record, never written
		-- onto the match) stands in for the card's frames: as many to each side
		-- as the score says, a walkover's as defaults. They name no player.
		select null::uuid, c.id, g.side, case when c.set_reason = 'Walkover' then 'default' end, null, null
		from counted c
		cross join lateral (
			select 'home'::text as side from generate_series(1, c.set_home)
			union all
			select 'away'::text from generate_series(1, c.set_away)
		) g
		where c.set_home is not null
	),
	score as (
		select c.id as match_id, c.home_team_id, c.away_team_id,
			count(fr.match_id) filter (where fr.winner_side = 'home') as home_won,
			count(fr.match_id) filter (where fr.winner_side = 'away') as away_won
		from counted c
		left join fr on fr.match_id = c.id
		group by c.id, c.home_team_id, c.away_team_id
	),
	-- Each team's side of each counted match, and how it went.
	sides as (
		select match_id, home_team_id as team_id, 'home'::text as side, home_won as mine, away_won as theirs from score
		union all
		select match_id, away_team_id, 'away', away_won, home_won from score
	),
	team_frames as (
		select s.team_id, s.side, fr.*
		from sides s
		join fr on fr.match_id = s.match_id
	),
	player_frames as (
		select p.player_id, tf.*
		from team_frames tf
		join public.tbl_frame_participants p on p.frame_id = tf.id and p.side = tf.side
		union all
		-- A director's score's frames: a singles match's own two players
		select case tf.side when 'home' then c.home_player_id else c.away_player_id end, tf.*
		from team_frames tf
		join counted c on c.id = tf.match_id
		where tf.id is null
			and case tf.side when 'home' then c.home_player_id else c.away_player_id end is not null
	),
	people as (
		select e.player_id, e.team_id
		from private.tdc_season_entrants(p_league_season_id) e
		where e.status in ('active', 'inactive')
		union
		select pf.player_id, e.team_id
		from (select distinct player_id from player_frames) pf
		left join private.tdc_season_entrants(p_league_season_id) e
			on e.player_id = pf.player_id
	)
	select jsonb_build_object(
		'matches_counted', (select count(*) from counted),
		'matches_unsigned', (select count(*) from counted where counted.status <> 'complete'),
		'live', p_live,
		-- What a live page watches: every match on the season's fixtures
		-- that is not abandoned (a frame written moves its card_version).
		'watch_match_ids', coalesce((
			select jsonb_agg(m.id)
			from public.tbl_fixtures f
			join public.tbl_stages fs on fs.id = f.stage_id
			join public.tbl_matches m on m.id = f.match_id
			where fs.competition_id = p_league_season_id and m.status <> 'abandoned'
				and private.tdc_is_league_season(p_league_season_id)
		), '[]'::jsonb),
		'players', coalesce((
			select jsonb_agg(jsonb_build_object(
				'player_id', pl.id,
				'display_name', pl.display_name,
				-- 20261029203451: the Full names switch. Null when neither is set.
				'full_name', nullif(trim(concat_ws(' ', pl.first_name, pl.last_name)), ''),
				'surname', nullif(trim(pl.last_name), ''),
				'avatar_path', pl.avatar_path,
				'team_id', pe.team_id,
				-- Still in the league, or away (7 Dec): not somebody who left after playing
				'in_league', exists (select 1 from private.tdc_season_entrants(p_league_season_id) ie
					where ie.player_id = pl.id and ie.status in ('active', 'inactive')),
				'stats', jsonb_build_object(
					'frames_played', fs.played,
					'frames_won', fs.won,
					'frames_lost', fs.played - fs.won,
					'frames_won_home', fs.won_home,
					'frames_won_away', fs.won_away,
					'lags_won', fs.lags,
					'won_with_lag', fs.with_lag,
					'won_without_lag', fs.without_lag,
					'break_and_finish', fs.bf,
					'reverse_break_and_finish', fs.rbf,
					'golden_break', fs.gb,
					'walkovers_won', fs.walkovers,
					'matches_played', ms.played,
					'matches_won', ms.won,
					'matches_lost', ms.lost,
					'matches_drawn', ms.drawn,
					'minutes_played', fs.minutes,
					'frames_timed', fs.timed,
					'leagues_played', hist.leagues,
					'seasons_played', hist.seasons,
					'place_points', coalesce(np.points, 0),
					'nights_played', coalesce(np.nights, 0),
					'nights_won', coalesce(np.won, 0)
				)
			) order by pl.display_name)
			from people pe
			join public.tbl_players pl on pl.id = pe.player_id
			left join private.tdc_season_place_points(p_league_season_id) np on np.player_id = pl.id
			cross join lateral (
				select count(*) as played,
					count(*) filter (where pf.winner_side = pf.side) as won,
					count(*) filter (where pf.winner_side = pf.side and pf.side = 'home') as won_home,
					count(*) filter (where pf.winner_side = pf.side and pf.side = 'away') as won_away,
					count(*) filter (where pf.break_side = pf.side) as lags,
					count(*) filter (where pf.winner_side = pf.side and pf.break_side = pf.side) as with_lag,
					count(*) filter (where pf.winner_side = pf.side and pf.break_side <> pf.side) as without_lag,
					count(*) filter (where pf.winner_side = pf.side and pf.result_event = 'break_and_finish') as bf,
					count(*) filter (where pf.winner_side = pf.side and pf.result_event = 'reverse_break_and_finish') as rbf,
					count(*) filter (where pf.winner_side = pf.side and pf.result_event = 'golden_break') as gb,
					count(*) filter (where pf.winner_side = pf.side and pf.result_event = 'default') as walkovers,
					round(coalesce(sum(pf.minutes), 0), 1) as minutes,
					count(pf.minutes) as timed
				from player_frames pf
				where pf.player_id = pe.player_id
			) fs
			cross join lateral (
				select count(*) as played,
					count(*) filter (where s.mine > s.theirs) as won,
					count(*) filter (where s.mine < s.theirs) as lost,
					count(*) filter (where s.mine = s.theirs) as drawn
				from sides s
				where exists (
					select 1 from player_frames pf
					where pf.player_id = pe.player_id and pf.match_id = s.match_id and pf.side = s.side
				)
			) ms
			cross join lateral (
				select count(distinct ls.series_id) as leagues, count(distinct e.league_season_id) as seasons
				from private.tdc_league_entrant(pe.player_id) e
				join public.tbl_competitions ls on ls.id = e.league_season_id
				where e.status in ('active', 'inactive')
			) hist
		), '[]'::jsonb),
		'teams', coalesce((
			select jsonb_agg(jsonb_build_object(
				'team_id', t.id,
				'name', t.name,
				'picture_path', t.picture_path,
				'stats', jsonb_build_object(
					'matches_played', ms.played,
					'matches_won', ms.won,
					'matches_lost', ms.lost,
					'matches_drawn', ms.drawn,
					'matches_won_home', ms.won_home,
					'matches_won_away', ms.won_away,
					'frames_played', fs.played,
					'frames_won', fs.won,
					'frames_lost', fs.played - fs.won,
					'lags_won', fs.lags,
					'won_with_lag', fs.with_lag,
					'won_without_lag', fs.without_lag,
					'break_and_finish', fs.bf,
					'reverse_break_and_finish', fs.rbf,
					'golden_break', fs.gb,
					'walkovers_won', fs.walkovers_won,
					'walkovers_given', fs.walkovers_given,
					'players_used', pu.used,
					'minutes_played', fs.minutes,
					'frames_timed', fs.timed
				)
			) order by t.name)
			from private.tdc_season_teams(p_league_season_id) t
			cross join lateral (
				select count(*) as played,
					count(*) filter (where s.mine > s.theirs) as won,
					count(*) filter (where s.mine < s.theirs) as lost,
					count(*) filter (where s.mine = s.theirs) as drawn,
					count(*) filter (where s.mine > s.theirs and s.side = 'home') as won_home,
					count(*) filter (where s.mine > s.theirs and s.side = 'away') as won_away
				from sides s
				where s.team_id = t.id
			) ms
			cross join lateral (
				select count(*) as played,
					count(*) filter (where tf.winner_side = tf.side) as won,
					count(*) filter (where tf.break_side = tf.side) as lags,
					count(*) filter (where tf.winner_side = tf.side and tf.break_side = tf.side) as with_lag,
					count(*) filter (where tf.winner_side = tf.side and tf.break_side <> tf.side) as without_lag,
					count(*) filter (where tf.winner_side = tf.side and tf.result_event = 'break_and_finish') as bf,
					count(*) filter (where tf.winner_side = tf.side and tf.result_event = 'reverse_break_and_finish') as rbf,
					count(*) filter (where tf.winner_side = tf.side and tf.result_event = 'golden_break') as gb,
					count(*) filter (where tf.winner_side = tf.side and tf.result_event = 'default') as walkovers_won,
					count(*) filter (where tf.winner_side <> tf.side and tf.result_event = 'default') as walkovers_given,
					round(coalesce(sum(tf.minutes), 0), 1) as minutes,
					count(tf.minutes) as timed
				from team_frames tf
				where tf.team_id = t.id
			) fs
			cross join lateral (
				select count(distinct pf.player_id) as used
				from player_frames pf
				where pf.team_id = t.id
			) pu
		), '[]'::jsonb)
	);
$function$;
