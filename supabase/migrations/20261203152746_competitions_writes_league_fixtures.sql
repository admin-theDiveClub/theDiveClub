-- Competitions redesign, step 4, stage 3, the writes: row 3, first part, the
-- league fixtures (competitions-functions.md, stage 3 table, row 3;
-- STATUS-detail RD1). The table moves as rows 1 and 2 did (20261203144721,
-- whose header gives the method): every writer onto the new table, names and
-- arguments kept; the old → new trigger dropped; a trigger on the new table
-- copying every write back for the pages' direct reads until they move.
--
--   tbl_league_fixtures → tbl_fixtures, same id, in its night's stage (a
--   league round is a stage, position = round; its fixtures are round 1 of
--   it). Writers: tdc_add_league_fixture, tdc_set_league_fixture,
--   tdc_swap_league_fixture_sides, tdc_remove_league_fixture,
--   tdc_clear_league_fixtures, tdc_generate_league_fixtures,
--   tdc_detach_league_match, tdc_create_league_match (its fixture's match;
--   the match itself moves with the match core, row 3's third part) and
--   private.tdc_league_take_unplayed_match_off. Each reads its fixture from
--   the new tables too (private.tdc_league_fixture_row, the old row's shape);
--   the teams it checks are still read from tbl_teams, the record until row 4.
--   The number a fixture's match is given moves to a trigger on tbl_fixtures
--   (the counter stays on tbl_leagues, the record until row 5). tdc_league_fixtures
--   reads its tables from the new tables only.
--
-- Tables need a venue (UV, 3 Dec; DECISIONS): a fixture's tables are its
-- competition's played-at venue's (its first, as the move placed them; a
-- fixture's own venue is not asked yet, Claude's), and giving a fixture
-- tables in a season played nowhere is refused, Generate included unless it
-- is asked for 0 tables a match. When a season's venues change, its fixtures'
-- tables move by number to the new first venue; while it has none (for a
-- moment, as the venues are replaced) they stay as they are.
--
-- Claude's, detail (3 Dec):
--   - a night's stage is made with its first fixture and removed with its
--     last, its start and made-at its fixtures' earliest, as the move made
--     them (private.tdc_league_night, private.tdc_settle_league_nights).
--   - a fixture's notes are not carried (A29): a writer given any refuses
--     (no page sends them), and the copy back leaves the old row's own (the
--     11 imported on 3 Dec) as they are.
--   - the old table's own foreign keys still remove its rows: a team deleted
--     takes its fixtures there, until row 4 moves the teams. A trigger on the
--     old table removes the new row with it, as the old mirror did.
--   - a side whose entry has gone (a singles entrant removed while on
--     fixtures: the entry goes, the team of one stays) stays named in the old
--     row, as it was before this migration; the new row's side is empty, as
--     it has been since the switch. Row 4's removal rule (design §3.6: a
--     player who has played is withdrawn and kept) ends it.
--   - the match a fixture gains or loses is touched, so the match mirror
--     reads its competition and stage again from the copied row, as the old
--     table's mirror did, until the match core's writes move (row 3, third
--     part).

-- ─────────────────────────────────────────────────────────────────
-- Helpers
-- ─────────────────────────────────────────────────────────────────

-- The venue a competition's tables are at: the first place it is played.
create function private.tdc_tables_venue(p_competition_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
	select venue_id from public.tbl_competition_venues
	where competition_id = p_competition_id
	order by position
	limit 1;
$$;

-- A venue's table by number, made if the venue lacks it (any number in use
-- is a table there, as the move made every number used).
create function private.tdc_venue_table(p_venue_id uuid, p_number integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_id uuid;
begin
	select id into v_id from public.tbl_venue_tables where venue_id = p_venue_id and number = p_number;
	if v_id is null then
		insert into public.tbl_venue_tables (venue_id, number) values (p_venue_id, p_number)
		returning id into v_id;
	end if;
	return v_id;
end;
$$;

-- A fixture's tables, replaced by these numbers (null leaves them; empty
-- clears them). Tables need a venue (UV, 3 Dec).
create function private.tdc_set_fixture_tables(p_fixture_id uuid, p_numbers integer[], p_manual boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_competition uuid;
	v_venue       uuid;
begin
	if p_numbers is null then
		return;
	end if;

	select st.competition_id into v_competition
	from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	where f.id = p_fixture_id;

	delete from public.tbl_fixture_tables where fixture_id = p_fixture_id;
	if cardinality(p_numbers) = 0 then
		return;
	end if;

	v_venue := private.tdc_tables_venue(v_competition);
	if v_venue is null then
		raise exception 'Tables belong to a venue, and this % is not played at one yet. Set where it is played first.',
			case when private.tdc_is_tournament(v_competition) then 'tournament' else 'league' end;
	end if;

	insert into public.tbl_fixture_tables (fixture_id, table_id, manual)
	select p_fixture_id, private.tdc_venue_table(v_venue, n.number), p_manual
	from (select distinct unnest(p_numbers) as number) n;
end;
$$;

-- A competition's fixtures' tables, moved by number to where it is played
-- now. With nowhere (for a moment, while its venues are replaced) they stay.
create function private.tdc_move_fixture_tables(p_competition_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_venue uuid := private.tdc_tables_venue(p_competition_id);
begin
	if v_venue is null then
		return;
	end if;

	insert into public.tbl_fixture_tables (fixture_id, table_id, manual, created_at)
	select ft.fixture_id, private.tdc_venue_table(v_venue, vt.number), ft.manual, ft.created_at
	from public.tbl_fixture_tables ft
	join public.tbl_venue_tables vt on vt.id = ft.table_id
	join public.tbl_fixtures f on f.id = ft.fixture_id
	join public.tbl_stages st on st.id = f.stage_id
	where st.competition_id = p_competition_id and vt.venue_id <> v_venue
	on conflict (fixture_id, table_id) do nothing;

	delete from public.tbl_fixture_tables ft
	using public.tbl_venue_tables vt, public.tbl_fixtures f, public.tbl_stages st
	where vt.id = ft.table_id and f.id = ft.fixture_id and st.id = f.stage_id
		and st.competition_id = p_competition_id and vt.venue_id <> v_venue;
end;
$$;

-- A league night: the season's stage at that round, made if it has none.
create function private.tdc_league_night(p_league_season_id uuid, p_round integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_stage uuid;
begin
	select id into v_stage from public.tbl_stages
	where competition_id = p_league_season_id and position = p_round;
	if v_stage is null then
		insert into public.tbl_stages (competition_id, position, name, format)
		values (p_league_season_id, p_round, 'Round ' || p_round, 'fixed')
		returning id into v_stage;
	end if;
	return v_stage;
end;
$$;

-- A season's nights after its fixtures change: a night with no fixture left
-- goes; each other starts with its earliest fixture and was made with its
-- first, as the move made them. A tournament's stage is left alone.
create function private.tdc_settle_league_nights(p_league_season_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	if not private.tdc_is_league_season(p_league_season_id) then
		return;
	end if;

	delete from public.tbl_stages st
	where st.competition_id = p_league_season_id
		and not exists (select 1 from public.tbl_fixtures f where f.stage_id = st.id);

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
$$;

-- A league fixture as the old table holds it, read from the new tables: the
-- copy back's row, and the writers' own lookup. Notes are not carried.
create function private.tdc_league_fixture_row(p_id uuid)
returns public.tbl_league_fixtures
language sql
stable
security definer
set search_path = ''
as $$
	select row(x.id, x.created_at, x.created_by, st.competition_id, st.position, x.position,
		x.home_entry_id, x.away_entry_id, x.match_id, x.scheduled_at, null::text,
		coalesce((select array_agg(vt.number order by vt.number)
			from public.tbl_fixture_tables ft
			join public.tbl_venue_tables vt on vt.id = ft.table_id
			where ft.fixture_id = x.id), '{}'::integer[]),
		x.venue_id, x.match_number, x.external_ref)::public.tbl_league_fixtures
	from public.tbl_fixtures x
	join public.tbl_stages st on st.id = x.stage_id
	where x.id = p_id and private.tdc_is_league_season(st.competition_id);
$$;

-- ─────────────────────────────────────────────────────────────────
-- The writers
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tdc_add_league_fixture(p_league_season_id uuid, p_round integer, p_home_team_id uuid, p_away_team_id uuid DEFAULT NULL::uuid, p_scheduled_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_notes text DEFAULT NULL::text, p_table_numbers integer[] DEFAULT NULL::integer[], p_venue_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_pos   integer;
	v_id    uuid;
	v_stage uuid;
begin
	if not private.tdc_can_run_league(p_league_season_id) then
		raise exception 'Only the people running this league can add a fixture.';
	end if;

	if p_round is null or p_round < 1 then
		raise exception 'TDC (Error): a fixture needs a round of 1 or more.';
	end if;

	if p_home_team_id is null then
		raise exception 'A fixture needs a team. For a bye, give the team that is sitting out and leave the other side empty.';
	end if;

	-- Said here rather than left to the foreign key, which would come back as
	-- a constraint name nobody can act on.
	if not exists (select 1 from public.tbl_teams
		where id = p_home_team_id and league_season_id = p_league_season_id) then
		raise exception 'That team is not in this league season.';
	end if;
	if p_away_team_id is not null and not exists (select 1 from public.tbl_teams
		where id = p_away_team_id and league_season_id = p_league_season_id) then
		raise exception 'That team is not in this league season.';
	end if;
	if p_away_team_id = p_home_team_id then
		raise exception 'A team cannot play itself.';
	end if;

	if p_venue_id is not null then
		perform private.tdc_check_venue_list(array[p_venue_id], null);
	end if;

	-- Notes are not carried (A29): nothing shows them, and the new table has
	-- none.
	if nullif(trim(p_notes), '') is not null then
		raise exception 'TDC (Error): a fixture''s notes are no longer kept.';
	end if;

	-- The round is a night: a stage, made with its first fixture.
	v_stage := private.tdc_league_night(p_league_season_id, p_round);

	select coalesce(max(position), 0) + 1 into v_pos
	from public.tbl_fixtures
	where stage_id = v_stage;

	insert into public.tbl_fixtures
		(created_by, stage_id, round, position, home_entry_id, away_entry_id, scheduled_at, venue_id)
	values
		((select auth.uid()), v_stage, 1, v_pos,
		 p_home_team_id, p_away_team_id, p_scheduled_at, p_venue_id)
	returning id into v_id;

	-- Tables need a venue (UV, 3 Dec).
	perform private.tdc_set_fixture_tables(v_id, p_table_numbers, true);
	perform private.tdc_settle_league_nights(p_league_season_id);

	return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_clear_league_fixtures(p_league_season_id uuid, p_detach_matches boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_n      integer;
	v_played integer;
	v_signed integer;
begin
	if not private.tdc_can_run_league(p_league_season_id) then
		raise exception 'Only the people running this league can clear its fixtures.';
	end if;

	-- A signed night stays on its fixture (UV, 25 Oct), so a schedule holding
	-- one cannot be cleared or replaced, confirmed or not.
	select count(*) into v_signed
	from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	join public.tbl_matches m on m.id = f.match_id
	where st.competition_id = p_league_season_id and m.status = 'complete'
		and private.tdc_is_league_season(p_league_season_id);

	if v_signed > 0 then
		raise exception
			'% signed by both captains, so the schedule cannot be cleared or replaced. Add, move or remove the fixtures still to play instead.',
			case when v_signed = 1 then 'One match has been' else v_signed || ' matches have been' end;
	end if;

	select count(*) into v_played
	from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	where st.competition_id = p_league_season_id and f.match_id is not null
		and private.tdc_is_league_season(p_league_season_id);

	-- Same shape as tdc_clear_draw: the matches are kept, but they stop being
	-- part of a schedule, and that is worth being asked about once.
	if v_played > 0 and not p_detach_matches then
		raise exception
			'This season has already started: % % attached to the fixtures. Clearing keeps % (nothing is deleted) but takes the schedule away. Confirm to go ahead.',
			v_played,
			case when v_played = 1 then 'match is' else 'matches are' end,
			case when v_played = 1 then 'it' else 'them' end;
	end if;

	delete from public.tbl_fixtures f
	using public.tbl_stages st
	where st.id = f.stage_id and st.competition_id = p_league_season_id
		and private.tdc_is_league_season(p_league_season_id);
	get diagnostics v_n = row_count;
	perform private.tdc_settle_league_nights(p_league_season_id);
	return v_n;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_detach_league_match(p_fixture_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f public.tbl_league_fixtures%rowtype;
begin
	v_f := private.tdc_league_fixture_row(p_fixture_id);
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	if not private.tdc_can_run_league(v_f.league_season_id) then
		raise exception 'Only the people running this league can take a match off a fixture.';
	end if;

	-- A night both captains have signed is finished (UV, 25 Oct). Off its
	-- fixture, the schedule would offer to start it again and ask for the
	-- lineups of a night already played.
	if exists (select 1 from public.tbl_matches where id = v_f.match_id and status = 'complete') then
		raise exception 'Both captains have signed this match, so it stays on its fixture.';
	end if;

	-- The match is kept. It stops being part of the schedule, which is what a
	-- director wants when a night was set up against the wrong teams; deleting
	-- the record of frames that were played is never what they want.
	update public.tbl_fixtures set match_id = null where id = p_fixture_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_league_take_unplayed_match_off(p_fixture_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_match uuid;
	v_status text;
begin
	select f.match_id, m.status into v_match, v_status
	from public.tbl_fixtures f
	left join public.tbl_matches m on m.id = f.match_id
	where f.id = p_fixture_id;

	if v_match is null then
		return false;
	end if;

	if v_status = 'complete' then
		raise exception 'Both captains have signed this match, so who plays cannot change.';
	end if;
	if exists (select 1 from public.tbl_frames where match_id = v_match and status <> 'pending')
		or exists (select 1 from public.tbl_match_result_override where match_id = v_match) then
		raise exception 'This match has been played (frames or a score are on it), so who plays cannot change. Reset the night first if it has to.';
	end if;

	update public.tbl_fixtures set match_id = null where id = p_fixture_id;
	return true;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_remove_league_fixture(p_fixture_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f public.tbl_league_fixtures%rowtype;
begin
	v_f := private.tdc_league_fixture_row(p_fixture_id);
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	if not private.tdc_can_run_league(v_f.league_season_id) then
		raise exception 'Only the people running this league can remove a fixture.';
	end if;

	-- The match is the record of a game that happened. A fixture with one
	-- attached is not a scheduling mistake any more.
	if v_f.match_id is not null then
		raise exception 'This fixture has a match. Take the match off it first.';
	end if;

	delete from public.tbl_fixtures where id = p_fixture_id;
	perform private.tdc_settle_league_nights(v_f.league_season_id);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_league_fixture(p_fixture_id uuid, p_home_team_id uuid DEFAULT NULL::uuid, p_away_team_id uuid DEFAULT NULL::uuid, p_clear_away boolean DEFAULT false, p_scheduled_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_clear_schedule boolean DEFAULT false, p_notes text DEFAULT NULL::text, p_table_numbers integer[] DEFAULT NULL::integer[], p_venue_id uuid DEFAULT NULL::uuid, p_clear_venue boolean DEFAULT false, p_round integer DEFAULT NULL::integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f    public.tbl_league_fixtures%rowtype;
	v_home uuid;
	v_away uuid;
	v_round integer;
	v_pos   integer;
	v_taken boolean := false;
	v_stage uuid;
begin
	v_f := private.tdc_league_fixture_row(p_fixture_id);
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	if not private.tdc_can_run_league(v_f.league_season_id) then
		raise exception 'Only the people running this league can change a fixture.';
	end if;

	v_home := coalesce(p_home_team_id, v_f.home_team_id);
	v_away := case when p_clear_away then null else coalesce(p_away_team_id, v_f.away_team_id) end;

	if p_round is not null and p_round < 1 then
		raise exception 'TDC (Error): a fixture needs a round of 1 or more.';
	end if;
	v_round := coalesce(p_round, v_f.round);

	if v_home is null then
		raise exception 'A fixture needs a team.';
	end if;
	if v_home = v_away then
		raise exception 'A team cannot play itself.';
	end if;
	if not exists (select 1 from public.tbl_teams
		where id = v_home and league_season_id = v_f.league_season_id) then
		raise exception 'That team is not in this league season.';
	end if;
	if v_away is not null and not exists (select 1 from public.tbl_teams
		where id = v_away and league_season_id = v_f.league_season_id) then
		raise exception 'That team is not in this league season.';
	end if;

	if p_venue_id is not null and not p_clear_venue then
		perform private.tdc_check_venue_list(array[p_venue_id], array[v_f.venue_id]);
	end if;

	-- Notes are not carried (A29): nothing shows them, and the new table has
	-- none.
	if nullif(trim(p_notes), '') is not null then
		raise exception 'TDC (Error): a fixture''s notes are no longer kept.';
	end if;

	-- Changing who plays after the match exists would leave the match naming
	-- one pair of teams and the fixture another: a match with nothing played
	-- is taken off (and kept); one that has been played refuses (UV, 30 Nov).
	if v_home is distinct from v_f.home_team_id or v_away is distinct from v_f.away_team_id then
		v_taken := private.tdc_league_take_unplayed_match_off(p_fixture_id);
	end if;

	-- Another round (a night: a stage): the end of it.
	v_pos := v_f.position;
	select stage_id into v_stage from public.tbl_fixtures where id = p_fixture_id;
	if v_round <> v_f.round then
		v_stage := private.tdc_league_night(v_f.league_season_id, v_round);
		select coalesce(max(position), 0) + 1 into v_pos
		from public.tbl_fixtures
		where stage_id = v_stage;
	end if;

	update public.tbl_fixtures
	set home_entry_id = v_home,
		away_entry_id = v_away,
		stage_id      = v_stage,
		position      = v_pos,
		scheduled_at  = case when p_clear_schedule then null else coalesce(p_scheduled_at, scheduled_at) end,
		venue_id      = case when p_clear_venue then null else coalesce(p_venue_id, venue_id) end
	where id = p_fixture_id;

	-- Tables need a venue (UV, 3 Dec).
	perform private.tdc_set_fixture_tables(p_fixture_id, p_table_numbers, true);
	perform private.tdc_settle_league_nights(v_f.league_season_id);

	return v_taken;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_swap_league_fixture_sides(p_fixture_a uuid, p_side_a text, p_fixture_b uuid, p_side_b text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_a public.tbl_league_fixtures%rowtype;
	v_b public.tbl_league_fixtures%rowtype;
	v_team_a uuid;
	v_team_b uuid;
	v_a_home uuid;
	v_a_away uuid;
	v_b_home uuid;
	v_b_away uuid;
	v_taken integer := 0;
begin
	perform 1 from public.tbl_fixtures where id = p_fixture_a for update;
	perform 1 from public.tbl_fixtures where id = p_fixture_b for update;
	v_a := private.tdc_league_fixture_row(p_fixture_a);
	v_b := private.tdc_league_fixture_row(p_fixture_b);
	if v_a.id is null or v_b.id is null then
		raise exception 'TDC (Error): fixture % not found.', case when v_a.id is null then p_fixture_a else p_fixture_b end;
	end if;
	if v_a.league_season_id <> v_b.league_season_id then
		raise exception 'TDC (Error): those fixtures are in different league seasons.';
	end if;

	if not private.tdc_can_run_league(v_a.league_season_id) then
		raise exception 'Only the people running this league can change a fixture.';
	end if;

	if p_side_a not in ('home', 'away') or p_side_b not in ('home', 'away') then
		raise exception 'TDC (Error): a side is home or away.';
	end if;
	if v_a.id = v_b.id then
		raise exception 'Choose a player in another fixture to swap with.';
	end if;
	if v_a.round <> v_b.round then
		raise exception 'Both fixtures have to be in the same round to swap.';
	end if;

	v_team_a := case when p_side_a = 'home' then v_a.home_team_id else v_a.away_team_id end;
	v_team_b := case when p_side_b = 'home' then v_b.home_team_id else v_b.away_team_id end;
	if v_team_a is null or v_team_b is null then
		raise exception 'That side is a bye, so there is nobody on it to swap.';
	end if;
	if v_team_a = v_team_b then
		raise exception 'That is the same player in both fixtures, so there is nothing to swap.';
	end if;

	v_a_home := case when p_side_a = 'home' then v_team_b else v_a.home_team_id end;
	v_a_away := case when p_side_a = 'away' then v_team_b else v_a.away_team_id end;
	v_b_home := case when p_side_b = 'home' then v_team_a else v_b.home_team_id end;
	v_b_away := case when p_side_b = 'away' then v_team_a else v_b.away_team_id end;
	if v_a_home = v_a_away or v_b_home = v_b_away then
		raise exception 'That swap would have a player playing themselves.';
	end if;

	-- One transaction: a refusal on the second undoes the first.
	if private.tdc_league_take_unplayed_match_off(v_a.id) then v_taken := v_taken + 1; end if;
	if private.tdc_league_take_unplayed_match_off(v_b.id) then v_taken := v_taken + 1; end if;

	update public.tbl_fixtures set home_entry_id = v_a_home, away_entry_id = v_a_away where id = v_a.id;
	update public.tbl_fixtures set home_entry_id = v_b_home, away_entry_id = v_b_away where id = v_b.id;

	return v_taken;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_generate_league_fixtures(p_league_season_id uuid, p_times_played integer DEFAULT 1, p_first_round_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_days_between integer DEFAULT 7, p_replace boolean DEFAULT false, p_detach_matches boolean DEFAULT false, p_matches_per_round integer DEFAULT 1, p_tables_per_match integer DEFAULT 0, p_tables_available integer DEFAULT NULL::integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_teams  uuid[];
	v_list   uuid[];
	v_empty  text[];
	v_n      integer;
	v_half   integer;
	v_rounds integer;
	v_cycle  integer;
	v_round  integer;
	v_r      integer;
	v_i      integer;
	v_a      uuid;
	v_b      uuid;
	v_home   uuid;
	v_away   uuid;
	v_when   timestamptz;
	v_made   integer := 0;
	-- 24 Oct: several passes of the round robin to a night, and tables.
	v_per    integer := coalesce(p_matches_per_round, 1);
	v_tables integer := coalesce(p_tables_per_match, 0);
	v_night  integer;
	v_slot   integer;
	v_played integer;
	v_nums   integer[];
	-- 25 Oct: the venue's tables for a night; null for no limit.
	v_avail  integer := p_tables_available;
	v_stage  uuid;
	v_id     uuid;
begin
	if not private.tdc_can_run_league(p_league_season_id) then
		raise exception 'Only the people running this league can generate its fixtures.';
	end if;

	if coalesce(p_times_played, 1) < 1 or coalesce(p_times_played, 1) > 4 then
		raise exception 'Teams can play each other between one and four times, not %.', p_times_played;
	end if;

	if coalesce(p_days_between, 7) < 0 or coalesce(p_days_between, 7) > 365 then
		raise exception 'TDC (Error): days between rounds must be between 0 and 365.';
	end if;

	if v_per < 1 or v_per > 6 then
		raise exception 'Each team can play between one and six matches a round, not %.', p_matches_per_round;
	end if;

	if v_tables < 0 or v_tables > 20 then
		raise exception 'A match can be played on up to 20 tables, not %.', p_tables_per_match;
	end if;

	if v_avail is not null and (v_avail < 1 or v_avail > 99) then
		raise exception 'A venue can have between 1 and 99 tables available, not %. Leave it blank for no limit.', v_avail;
	end if;

	-- Tables need a venue (UV, 3 Dec): a table is the venue's.
	if v_tables > 0 and private.tdc_tables_venue(p_league_season_id) is null then
		raise exception 'Tables belong to a venue, and this league is not played at one yet. Set where it is played first, or make the fixtures with 0 tables a match.';
	end if;

	-- Confirmation used to refuse this outright. UV, 23 Oct: "It is not a
	-- requirement that every active player has confirmed. I should be able to
	-- start the league regardless." He is right — a director who knows their
	-- players should not be held up by somebody who has not opened the app.
	--
	-- private.tdc_league_ready and tdc_league_season_readiness still answer
	-- the question, and the pages still show who is outstanding. It is
	-- something a director is told, not something they are stopped for.

	if exists (select 1 from public.tbl_fixtures f join public.tbl_stages st on st.id = f.stage_id
			where st.competition_id = p_league_season_id)
		and not p_replace then
		raise exception 'This season already has fixtures. Clear them first, or ask to replace them.';
	end if;

	-- A team with nobody in it cannot play, and a schedule containing one is
	-- wrong from the moment it is made rather than on the night.
	-- A team with nobody on it cannot play, and a schedule containing one is
	-- wrong from the moment it is made. Whether those players have confirmed
	-- is a different question, and no longer this one.
	select array_agg(t.name order by lower(t.name)) into v_empty
	from public.tbl_teams t
	where t.league_season_id = p_league_season_id
		and not exists (
			select 1 from public.tbl_league_season_entrants e
			where e.team_id = t.id and e.status = 'active'
		);

	if v_empty is not null then
		raise exception 'These teams have nobody in them: %. Every team needs at least one player before the fixtures can be generated.',
			array_to_string(v_empty, ', ');
	end if;

	select array_agg(t.id order by lower(t.name), t.id) into v_teams
	from public.tbl_teams t where t.league_season_id = p_league_season_id;

	v_n := coalesce(array_length(v_teams, 1), 0);
	if v_n < 2 then
		raise exception 'A league needs at least two teams before there is anything to schedule.';
	end if;

	-- An odd field gets a phantom team. Whoever is drawn against it has a bye
	-- that round, which is a fixture row like any other so that "who do we
	-- play this week" always has an answer.
	if v_n % 2 = 1 then
		v_teams := v_teams || array[null::uuid];
		v_n := v_n + 1;
	end if;

	v_half   := v_n / 2;
	v_rounds := v_n - 1;

	if p_replace then
		perform public.tdc_clear_league_fixtures(p_league_season_id, p_detach_matches);
	end if;

	for v_cycle in 1 .. p_times_played loop
		-- Each cycle starts from the same order, so cycle 2 produces the same
		-- pairings as cycle 1 — with the sides swapped below, which is what
		-- makes a double round home-and-away.
		v_list := v_teams;

		for v_r in 1 .. v_rounds loop
			-- v_round counts passes of the round robin. v_per of them share a
			-- night: that night is the round a fixture is filed under, and v_slot
			-- is which pass of the night this is.
			v_round := (v_cycle - 1) * v_rounds + v_r;
			v_night := (v_round - 1) / v_per + 1;
			v_slot  := (v_round - 1) % v_per;
			v_when  := case when p_first_round_at is not null
				then p_first_round_at + ((v_night - 1) * coalesce(p_days_between, 7)) * interval '1 day'
			end;
			-- Tables run on through the night (UV, 24 Oct): counted from 1 at
			-- the night's first pass only, not again at each pass.
			if v_slot = 0 then
				v_played := 0;
			end if;

			for v_i in 1 .. v_half loop
				v_a := v_list[v_i];
				v_b := v_list[v_n + 1 - v_i];

				-- The held-still team sits at position 1 every round, so
				-- without this it would be at home every single week.
				if v_i = 1 and v_r % 2 = 0 then
					v_home := v_b; v_away := v_a;
				else
					v_home := v_a; v_away := v_b;
				end if;

				-- Odd cycles as drawn, even cycles reversed: the return leg.
				if v_cycle % 2 = 0 then
					v_a := v_home; v_home := v_away; v_away := v_a;
				end if;

				-- A pairing with the phantom is a bye, and the bye row always
				-- names the real team as the home side.
				if v_home is null then
					v_home := v_away; v_away := null;
				end if;

				-- The next v_tables tables of the night; a bye plays on none.
				-- Never past the last table available (25 Oct): the fixture that
				-- reaches it gets what is left, and the night's later ones none.
				v_nums := '{}';
				if v_away is not null and v_tables > 0 then
					v_played := v_played + 1;
					select array_agg(g order by g) into v_nums
					from generate_series((v_played - 1) * v_tables + 1,
						least(v_played * v_tables, coalesce(v_avail, v_played * v_tables))) g;
					v_nums := coalesce(v_nums, '{}');
				end if;

				v_stage := private.tdc_league_night(p_league_season_id, v_night);
				insert into public.tbl_fixtures
					(created_by, stage_id, round, position, home_entry_id, away_entry_id, scheduled_at)
				values
					((select auth.uid()), v_stage, 1, v_slot * v_half + v_i, v_home, v_away, v_when)
				returning id into v_id;
				perform private.tdc_set_fixture_tables(v_id, v_nums, true);

				v_made := v_made + 1;
			end loop;

			-- Rotate: the first stays where it is, the last comes round to
			-- second place, everybody else shifts up one.
			v_list := array[v_list[1]] || v_list[v_n : v_n] || v_list[2 : v_n - 1];
		end loop;
	end loop;

	perform private.tdc_settle_league_nights(p_league_season_id);
	return v_made;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_create_league_match(p_fixture_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f  public.tbl_league_fixtures%rowtype;
	v_l  public.tbl_leagues%rowtype;
	v_id uuid;
	v_side text;
	v_team uuid;
	v_n    integer;
	v_home uuid;
	v_away uuid;
begin
	v_f := private.tdc_league_fixture_row(p_fixture_id);
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	if not private.tdc_can_run_league(v_f.league_season_id) then
		raise exception 'Only the people running this league can start its matches.';
	end if;

	-- Idempotent, like the tournament one: pressing it twice is one match.
	if v_f.match_id is not null then
		return v_f.match_id;
	end if;

	if v_f.away_team_id is null then
		raise exception 'This is a bye — there is nobody to play.';
	end if;

	select l.* into v_l
	from public.tbl_leagues l
	join public.tbl_league_seasons s on s.league_id = l.id
	where s.id = v_f.league_season_id;

	-- A singles league (19 Nov): each team is one player, and the night is a
	-- singles match between them, scored on /match/ like any other. The
	-- teams stay on the fixture. A team that is not exactly one active
	-- player (a season switched from teams, or its player away) is refused
	-- here, not when the rules change: the director sorts the teams out.
	if private.tdc_singles_season(v_f.league_season_id) then
		foreach v_side in array array['home', 'away'] loop
			v_team := case when v_side = 'home' then v_f.home_team_id else v_f.away_team_id end;
			select count(*) into v_n
			from public.tbl_league_season_entrants
			where team_id = v_team and status = 'active';
			if v_n <> 1 then
				raise exception '% has % active players. In a singles league a team is one player: sort it out on Run it first.',
					(select name from public.tbl_teams where id = v_team), v_n;
			end if;
			if v_side = 'home' then
				select player_id into v_home from public.tbl_league_season_entrants
				where team_id = v_team and status = 'active';
			else
				select player_id into v_away from public.tbl_league_season_entrants
				where team_id = v_team and status = 'active';
			end if;
		end loop;

		insert into public.tbl_matches (
			created_by, venue_id, scheduled_at, rules,
			home_side_kind, home_player_id,
			away_side_kind, away_player_id
		)
		values (
			(select auth.uid()), v_l.venue_id, v_f.scheduled_at,
			private.tdc_rules_for_league_season(v_f.league_season_id),
			'player', v_home,
			'player', v_away
		)
		returning id into v_id;

		update public.tbl_fixtures set match_id = v_id where id = p_fixture_id;

		return v_id;
	end if;

	insert into public.tbl_matches (
		created_by, venue_id, scheduled_at, rules,
		home_side_kind, home_team_id,
		away_side_kind, away_team_id
	)
	values (
		(select auth.uid()), v_l.venue_id, v_f.scheduled_at,
		-- The moment the season's rules are frozen onto a match. The merge of
		-- the league's ruleset with the season's overrides is done in one
		-- place, and this is the only caller that needs to know that.
		private.tdc_rules_for_league_season(v_f.league_season_id),
		'team', v_f.home_team_id,
		'team', v_f.away_team_id
	)
	returning id into v_id;

	update public.tbl_fixtures set match_id = v_id where id = p_fixture_id;

	return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_league_fixtures(p_league_season_id uuid)
 RETURNS TABLE(fixture_id uuid, round integer, "position" integer, scheduled_at timestamp with time zone, home_team_id uuid, home_name text, away_team_id uuid, away_name text, is_bye boolean, match_id uuid, match_status text, home_frames integer, away_frames integer, notes text, table_numbers integer[], venue_id uuid, venue_name text, venue_inherited boolean, home_locked boolean, away_locked boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- A league round is a stage; its fixtures are round 1 of it.
	select f.id, fs.position, f."position", f.scheduled_at,
		f.home_entry_id, h.name,
		f.away_entry_id, a.name,
		f.away_entry_id is null,
		f.match_id,
		-- A signed night changed since (UV, 29 Oct) reads 'reopened'. The
		-- match itself stays complete, so its fixture stays locked as a signed
		-- night is (20261025072000) until it is signed again or the change is
		-- undone. Only a complete match is asked, so the rest cost nothing.
		case when m.status = 'complete' then
			case when coalesce((private.tdc_card_state(m.id)->>'reopened')::boolean, false)
				then 'reopened' else 'complete' end
			else m.status end,
		s.home_score, s.away_score,
		-- Notes are not carried (A29). The tables are the fixture's own (a
		-- table is a venue's, §8; tables need a venue, UV 3 Dec).
		null::text,
		coalesce((select array_agg(vt.number order by vt.number)
			from public.tbl_fixture_tables ft
			join public.tbl_venue_tables vt on vt.id = ft.table_id
			where ft.fixture_id = f.id),
			'{}'::integer[]),
		-- Its own venue, or else the season's when the season has exactly one.
		-- A blank fixture in a season at several has none: naming the first
		-- could send a player to the wrong club, so the page lists the season's.
		coalesce(f.venue_id, sv.venue_id),
		coalesce(fv.name, sv.venue_name),
		f.venue_id is null and sv.venue_id is not null,
		-- Whether each side has locked its lineup (20261111105904; UV, 11 Nov):
		-- the fixtures show a locked side's name in yellow. Not a secret: the
		-- card says it to every signed-in player.
		coalesce(hs.locked_at is not null, false),
		coalesce(aws.locked_at is not null, false)
	from public.tbl_fixtures f
	join public.tbl_stages fs on fs.id = f.stage_id
	join private.tdc_team_of(f.home_entry_id) h on true
	left join private.tdc_team_of(f.away_entry_id) a on true
	left join public.tbl_matches m on m.id = f.match_id
	left join lateral private.tdc_match_score(f.match_id) s on f.match_id is not null
	left join public.tbl_venues fv on fv.id = f.venue_id
	left join public.tbl_league_match_sides hs on hs.match_id = f.match_id and hs.side = 'home'
	left join public.tbl_league_match_sides aws on aws.match_id = f.match_id and aws.side = 'away'
	left join lateral (
		select (array_agg(v.id))[1] as venue_id, (array_agg(v.name))[1] as venue_name
		from public.tbl_competition_venues lv
		join public.tbl_venues v on v.id = lv.venue_id
		where lv.competition_id = fs.competition_id
		having count(*) = 1
	) sv on true
	where (select auth.uid()) is not null
		and fs.competition_id = p_league_season_id
		and private.tdc_is_league_season(p_league_season_id)
	order by fs.position, f."position";
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_mirror_competition_tables(p_competition_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f uuid;
begin
	if exists (select 1 from public.tbl_tournaments where id = p_competition_id) then
		perform private.tdc_mirror_stage_tables(p_competition_id);
		for v_f in select id from public.tbl_tournament_fixtures where tournament_id = p_competition_id and table_no is not null loop
			perform private.tdc_mirror_tournament_fixture(v_f);
		end loop;
	else
		-- A season's fixtures are written to the new tables (stage 3, row 3):
		-- their tables move to where it is played now.
		perform private.tdc_move_fixture_tables(p_competition_id);
	end if;
end;
$function$
;


-- ─────────────────────────────────────────────────────────────────
-- A fixture's match number, now given on the new table
-- ─────────────────────────────────────────────────────────────────

-- When a fixture gains its match, the match takes the next number of its
-- competition's counter: a league's (shared by its seasons) on tbl_leagues,
-- the record until row 5. A tournament's fixtures are still numbered on the
-- old table until they move.
create function private.tdc_fixture_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	if new.match_id is not null and new.match_number is null then
		update public.tbl_leagues l
			set next_match_number = l.next_match_number + 1
			from public.tbl_stages st
			join public.tbl_league_seasons s on s.id = st.competition_id
			where st.id = new.stage_id and l.id = s.league_id
			returning l.next_match_number - 1 into new.match_number;
	end if;
	return new;
end;
$$;

-- Named to fire before tbl_fixtures_once_in_competition, which checks it.
create trigger tbl_fixtures_a_number
	before insert or update of match_id on public.tbl_fixtures
	for each row execute function private.tdc_fixture_number();

drop trigger tbl_league_fixtures_number on public.tbl_league_fixtures;
drop function private.tdc_league_fixture_number();

-- ─────────────────────────────────────────────────────────────────
-- The mirror turned round: new → old
-- ─────────────────────────────────────────────────────────────────

drop trigger tbl_league_fixtures_a_mirror on public.tbl_league_fixtures;

create function private.tdc_mirror_back_league_fixture(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v public.tbl_league_fixtures;
begin
	v := private.tdc_league_fixture_row(p_id);
	if v.id is null then
		delete from public.tbl_league_fixtures where id = p_id;
		return;
	end if;

	update public.tbl_league_fixtures o
	set created_at = v.created_at, created_by = v.created_by, league_season_id = v.league_season_id,
		round = v.round, position = v.position,
		-- A side whose entry has gone (until row 4) keeps its team here.
		home_team_id = case when v.home_team_id is null
				and not exists (select 1 from public.tbl_entries en where en.id = o.home_team_id)
			then o.home_team_id else v.home_team_id end,
		away_team_id = case when v.away_team_id is null
				and not exists (select 1 from public.tbl_entries en where en.id = o.away_team_id)
			then o.away_team_id else v.away_team_id end,
		match_id = v.match_id, scheduled_at = v.scheduled_at, table_numbers = v.table_numbers,
		venue_id = v.venue_id, match_number = v.match_number, external_ref = v.external_ref
	where o.id = p_id;

	if not found then
		-- No old row and no home side: the old table's key took the row with
		-- its team, and the team's entry has gone before that trigger fired
		-- (it waits for the end of the statement). The new row goes too.
		if v.home_team_id is null then
			delete from public.tbl_fixtures where id = p_id;
			return;
		end if;
		insert into public.tbl_league_fixtures (id, created_at, created_by, league_season_id, round, position,
			home_team_id, away_team_id, match_id, scheduled_at, table_numbers, venue_id, match_number, external_ref)
		values (v.id, v.created_at, v.created_by, v.league_season_id, v.round, v.position,
			v.home_team_id, v.away_team_id, v.match_id, v.scheduled_at, v.table_numbers, v.venue_id,
			v.match_number, v.external_ref);
	end if;
end;
$$;

create function private.tdc_mirror_back_fixture_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_league boolean;
begin
	-- A tournament's fixture: its old table is still the record. A stage
	-- already gone (its competition deleted) may be either; the old row is
	-- gone with its competition either way.
	select private.tdc_is_league_season(st.competition_id) into v_league
	from public.tbl_stages st where st.id = coalesce(new.stage_id, old.stage_id);
	if not coalesce(v_league, true) then
		return null;
	end if;

	perform private.tdc_mirror_back_league_fixture(coalesce(new.id, old.id));

	if tg_op = 'DELETE' or (tg_op = 'UPDATE' and new.match_id is distinct from old.match_id) then
		perform private.tdc_mirror_touch_match(old.match_id);
	end if;
	if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.match_id is distinct from old.match_id) then
		perform private.tdc_mirror_touch_match(new.match_id);
	end if;
	return null;
end;
$$;

create trigger tbl_fixtures_a_mirror_back after insert or update or delete on public.tbl_fixtures
	for each row execute function private.tdc_mirror_back_fixture_trg();

-- A fixture's tables are part of its old row.
create function private.tdc_mirror_back_fixture_tables_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	if exists (
		select 1 from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where f.id = coalesce(new.fixture_id, old.fixture_id)
			and private.tdc_is_league_season(st.competition_id)
	) then
		perform private.tdc_mirror_back_league_fixture(coalesce(new.fixture_id, old.fixture_id));
	end if;
	return null;
end;
$$;

create trigger tbl_fixture_tables_a_mirror_back after insert or update or delete on public.tbl_fixture_tables
	for each row execute function private.tdc_mirror_back_fixture_tables_trg();

-- The old table's own foreign keys still remove its rows (a team deleted
-- takes its fixtures, until row 4): the new row goes with it.
create function private.tdc_mirror_league_fixture_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	delete from public.tbl_fixtures where id = old.id;
	perform private.tdc_settle_league_nights(old.league_season_id);
	return null;
end;
$$;

create trigger tbl_league_fixtures_a_gone after delete on public.tbl_league_fixtures
	for each row execute function private.tdc_mirror_league_fixture_gone();

-- Nothing here is called through the API.
revoke execute on function private.tdc_tables_venue(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_venue_table(uuid, integer) from public, anon, authenticated;
revoke execute on function private.tdc_set_fixture_tables(uuid, integer[], boolean) from public, anon, authenticated;
revoke execute on function private.tdc_move_fixture_tables(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_league_night(uuid, integer) from public, anon, authenticated;
revoke execute on function private.tdc_settle_league_nights(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_league_fixture_row(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_fixture_number() from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_league_fixture(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_fixture_trg() from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_fixture_tables_trg() from public, anon, authenticated;
revoke execute on function private.tdc_mirror_league_fixture_gone() from public, anon, authenticated;
