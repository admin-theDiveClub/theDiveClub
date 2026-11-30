-- League fixtures by hand: change who plays and the round, and swap players
-- between two fixtures of a round (UV, 30 Nov: "Directors can't manage
-- fixtures by hand, and that has to be fixed in the site").
--
-- One rule for both, private.tdc_league_take_unplayed_match_off:
--   no match yet          the change is simply made
--   a match, nothing played  the match is taken off the fixture (kept, as
--                         tdc_detach_league_match keeps it) and the change made;
--                         the functions say so, and the page tells the director
--   anything played       refused, and says why: a frame with a result or under
--                         way, a score set by hand, or both captains' signatures.
--                         A frame still 'pending' (made when both lineups lock)
--                         is not play.
--
-- tdc_set_league_fixture gains p_round. A fixture moved to another round goes
-- to the end of it (the next free position), so the fixtures page's session
-- lines, counted from the order, put it after that round's games. Who plays
-- and its position are otherwise left alone, so an edit keeps its session.
-- It now returns whether a match was taken off, so it is dropped and made
-- again (patched from 20261105200430, the live text; nothing else changed).
--
-- tdc_swap_league_fixture_sides is new: one side of one fixture for one side
-- of another in the same round, both in one step.
--
-- No tdc_merge_players change: no new column names a player.

-- ─── The one rule ───────────────────────────────────────────────────────
-- Callers check who may run the league first. Returns true when a match was
-- taken off, false when there was none; raises when something was played.
create or replace function private.tdc_league_take_unplayed_match_off(p_fixture_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_match uuid;
	v_status text;
begin
	select f.match_id, m.status into v_match, v_status
	from public.tbl_league_fixtures f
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

	update public.tbl_league_fixtures set match_id = null where id = p_fixture_id;
	return true;
end;
$$;

revoke execute on function private.tdc_league_take_unplayed_match_off(uuid) from public, anon, authenticated;

-- ─── Change a fixture ───────────────────────────────────────────────────
drop function public.tdc_set_league_fixture(uuid, uuid, uuid, boolean, timestamptz, boolean, text, integer[], uuid, boolean);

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
begin
	select * into v_f from public.tbl_league_fixtures where id = p_fixture_id;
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

	-- Changing who plays after the match exists would leave the match naming
	-- one pair of teams and the fixture another: a match with nothing played
	-- is taken off (and kept); one that has been played refuses (UV, 30 Nov).
	if v_home is distinct from v_f.home_team_id or v_away is distinct from v_f.away_team_id then
		v_taken := private.tdc_league_take_unplayed_match_off(p_fixture_id);
	end if;

	-- Another round: the end of it.
	v_pos := v_f.position;
	if v_round <> v_f.round then
		select coalesce(max(position), 0) + 1 into v_pos
		from public.tbl_league_fixtures
		where league_season_id = v_f.league_season_id and round = v_round;
	end if;

	update public.tbl_league_fixtures
	set home_team_id = v_home,
		away_team_id = v_away,
		round        = v_round,
		position     = v_pos,
		scheduled_at = case when p_clear_schedule then null else coalesce(p_scheduled_at, scheduled_at) end,
		notes        = coalesce(p_notes, notes),
		table_numbers = coalesce(p_table_numbers, table_numbers),
		venue_id     = case when p_clear_venue then null else coalesce(p_venue_id, venue_id) end
	where id = p_fixture_id;

	return v_taken;
end;
$function$;

revoke execute on function public.tdc_set_league_fixture(uuid, uuid, uuid, boolean, timestamptz, boolean, text, integer[], uuid, boolean, integer) from public, anon;
grant execute on function public.tdc_set_league_fixture(uuid, uuid, uuid, boolean, timestamptz, boolean, text, integer[], uuid, boolean, integer) to authenticated;

-- ─── Swap two players ───────────────────────────────────────────────────
-- p_side_a / p_side_b: 'home' or 'away'. Returns how many matches were taken
-- off (0, 1 or 2).
create or replace function public.tdc_swap_league_fixture_sides(
	p_fixture_a uuid, p_side_a text, p_fixture_b uuid, p_side_b text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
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
	select * into v_a from public.tbl_league_fixtures where id = p_fixture_a for update;
	select * into v_b from public.tbl_league_fixtures where id = p_fixture_b for update;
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

	update public.tbl_league_fixtures set home_team_id = v_a_home, away_team_id = v_a_away where id = v_a.id;
	update public.tbl_league_fixtures set home_team_id = v_b_home, away_team_id = v_b_away where id = v_b.id;

	return v_taken;
end;
$$;

revoke execute on function public.tdc_swap_league_fixture_sides(uuid, text, uuid, text) from public, anon;
grant execute on function public.tdc_swap_league_fixture_sides(uuid, text, uuid, text) to authenticated;
