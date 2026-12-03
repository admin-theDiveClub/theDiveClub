-- Competitions redesign, step 4, stage 2, area 2: the match core's reads
-- come from the new tables (docs/design/competitions-functions.md;
-- STATUS-detail RD1).
--
-- Each function keeps its name, arguments and answers; only where it reads
-- from changes. The tests prove it, with the mirror's check at the end of
-- every file, and tools/competitions-move/compare-reads.sql proves it on a
-- copy of production (every function, every user, every match, before and
-- after this migration).
--
-- On the 3 Dec backup: 117,262 answers from these functions and the reads
-- built on them (the card, the lineups, the venues), as every account; none
-- different.
--
-- Claude's, detail (3 Dec):
--   - a doubles side's seats are the members of the pair the mirror makes
--     for that match (saved false, seat for seat); a moved pair is a saved
--     entity, so its members are never taken for seats it never had.
--   - a team's players are its entity's members; a singles season's team of
--     one is its player's entry (same id), whose solo entity is the player.
--     A captain is a member marked so and active, or that entry's player
--     while it is confirmed (private.tdc_singles_team_of_one makes every
--     active team of one's player its captain).
--   - the match's own side columns (home_side_kind, home_player_id,
--     home_team_id and their away twins) are still read here: today's
--     functions write them, and the new ones do not say the same thing (a
--     league singles match's side is a team of one there, a solo entity
--     here). They move with the match core's writes (stage 3).
--   - the functions that write matches, frames, cards and lineups keep their
--     own lookups until the functions of design §10 replace them (stage 3):
--     the old tables are the record they write. So do the triggers on the
--     old tables, which are those tables' write path.

-- ─────────────────────────────────────────────────────────────────
-- A doubles side's seats
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.tdc_match_side_players(p_match_id uuid, p_side text)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select coalesce(
		(select array_agg(s.player_id order by s.seat)
			from public.tbl_matches m
			join public.tbl_entities pr
				on pr.id = case p_side when 'home' then m.home_entity_id when 'away' then m.away_entity_id end
				and pr.kind = 'pair' and not pr.saved
			join public.tbl_members s on s.entity_id = pr.id
			where m.id = p_match_id),
		(select array[case p_side when 'home' then m.home_player_id else m.away_player_id end]
			from public.tbl_matches m
			where m.id = p_match_id
				and case p_side when 'home' then m.home_side_kind else m.away_side_kind end = 'player')
	);
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_side_of_player(p_match_id uuid, p_player_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select coalesce(
		(select case s.entity_id when m.home_entity_id then 'home' else 'away' end
			from public.tbl_matches m
			join public.tbl_members s on s.entity_id in (m.home_entity_id, m.away_entity_id)
			join public.tbl_entities pr on pr.id = s.entity_id and pr.kind = 'pair' and not pr.saved
			where m.id = p_match_id and s.player_id = p_player_id),
		(select case
				when m.home_side_kind = 'player' and m.home_player_id = p_player_id then 'home'
				when m.away_side_kind = 'player' and m.away_player_id = p_player_id then 'away'
			end
			from public.tbl_matches m where m.id = p_match_id)
	);
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_doubles_side_name(p_match_id uuid, p_side text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select string_agg(coalesce(p.display_name, 'TDC (Error)'), ' & ' order by s.seat)
	from public.tbl_matches m
	join public.tbl_entities pr
		on pr.id = case p_side when 'home' then m.home_entity_id when 'away' then m.away_entity_id end
		and pr.kind = 'pair' and not pr.saved
	join public.tbl_members s on s.entity_id = pr.id
	left join public.tbl_players p on p.id = s.player_id
	where m.id = p_match_id;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_my_player_on_match(p_match_id uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select p.id
	from public.tbl_players p
	where p.user_id = (select auth.uid())
		and (
			exists (select 1 from public.tbl_matches m
				where m.id = p_match_id and p.id in (m.home_player_id, m.away_player_id))
			-- Doubles (20261119124608): any seat of either side, before a
			-- frame is played as well as after.
			or exists (select 1 from public.tbl_matches m
				join public.tbl_members s on s.entity_id in (m.home_entity_id, m.away_entity_id)
				join public.tbl_entities pr on pr.id = s.entity_id and pr.kind = 'pair' and not pr.saved
				where m.id = p_match_id and s.player_id = p.id)
			or exists (select 1 from public.tbl_frames f
				join public.tbl_frame_participants fp on fp.frame_id = f.id
				where f.match_id = p_match_id and fp.player_id = p.id)
		);
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- A team match's players and captains
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.tdc_side_in_match(p_match_id uuid, p_player_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- A team's players are its members; a team of one's is its entry's.
	select case
		when p_player_id is null then null
		when exists (
			select 1 from public.tbl_matches m
			join public.tbl_members e on e.entity_id = m.home_team_id
			where m.id = p_match_id and e.player_id = p_player_id
		) or exists (
			select 1 from public.tbl_matches m
			join public.tbl_entries t on t.id = m.home_team_id
			join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
			where m.id = p_match_id and so.solo_player_id = p_player_id
		) then 'home'
		when exists (
			select 1 from public.tbl_matches m
			join public.tbl_members e on e.entity_id = m.away_team_id
			where m.id = p_match_id and e.player_id = p_player_id
		) or exists (
			select 1 from public.tbl_matches m
			join public.tbl_entries t on t.id = m.away_team_id
			join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
			where m.id = p_match_id and so.solo_player_id = p_player_id
		) then 'away'
	end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_league_match_side(p_match_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- A captain is a member marked so; a team of one's player is its captain
	-- (private.tdc_singles_team_of_one).
	select case
		when exists (
			select 1 from public.tbl_matches m
			join public.tbl_members e on e.entity_id = m.home_team_id
			join public.tbl_players p on p.id = e.player_id
			where m.id = p_match_id and e.is_captain and e.status = 'active'
				and p.user_id = (select auth.uid())
		) or exists (
			select 1 from public.tbl_matches m
			join public.tbl_entries t on t.id = m.home_team_id and t.status = 'confirmed'
			join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
			join public.tbl_players p on p.id = so.solo_player_id
			where m.id = p_match_id
				and p.user_id = (select auth.uid())
		) then 'home'
		when exists (
			select 1 from public.tbl_matches m
			join public.tbl_members e on e.entity_id = m.away_team_id
			join public.tbl_players p on p.id = e.player_id
			where m.id = p_match_id and e.is_captain and e.status = 'active'
				and p.user_id = (select auth.uid())
		) or exists (
			select 1 from public.tbl_matches m
			join public.tbl_entries t on t.id = m.away_team_id and t.status = 'confirmed'
			join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
			join public.tbl_players p on p.id = so.solo_player_id
			where m.id = p_match_id
				and p.user_id = (select auth.uid())
		) then 'away'
	end;
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- Where a match is played
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.tdc_match_venue_list(p_match_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_season uuid;
	v_own    uuid;
	v_t      uuid;
	v_list   jsonb;
begin
	-- A league fixture's own venue (a tournament's fixtures have none).
	select st.competition_id, f.venue_id into v_season, v_own
	from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	where f.match_id = p_match_id and private.tdc_is_league_season(st.competition_id) limit 1;

	if v_own is not null then
		select jsonb_build_array(jsonb_build_object('id', v.id, 'name', v.name, 'picture_path', v.picture_path)) into v_list
		from public.tbl_venues v where v.id = v_own;
		return coalesce(v_list, '[]'::jsonb);
	end if;
	if v_season is not null then
		return private.tdc_season_venue_list(v_season);
	end if;

	select st.competition_id into v_t
	from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	where f.match_id = p_match_id and private.tdc_is_tournament(st.competition_id) limit 1;
	if v_t is not null then
		return private.tdc_tournament_venue_list(v_t);
	end if;

	select jsonb_build_array(jsonb_build_object('id', v.id, 'name', v.name, 'picture_path', v.picture_path)) into v_list
	from public.tbl_matches m
	join public.tbl_venues v on v.id = m.venue_id
	where m.id = p_match_id;
	return coalesce(v_list, '[]'::jsonb);
end;
$function$
;
