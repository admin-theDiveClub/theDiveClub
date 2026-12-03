-- Competitions redesign, step 4, stage 2, area 1: the permissions and the
-- rules cascade read the new tables (docs/design/competitions-functions.md;
-- STATUS-detail RD1).
--
-- Each function keeps its name, arguments and answers; only where it reads
-- from changes. The old tables are still written (by today's functions) and
-- copied into the new ones by the mirror (20261203093325), so every answer
-- is the same: the tests prove it, with the mirror's check at the end of
-- every file, and tools/competitions-move/compare-reads.sql proves it on a
-- copy of production (every function, every user, every row, before and
-- after this migration).
--
-- On the 3 Dec backup: 152,003 answers, 3 different. All three are directors
-- who could "control" an empty team of one, left in tbl_teams on 30 Nov after
-- its player left a singles season; the move does not carry a team of one
-- (it is no entity), so now nobody can, and there is nothing to control.
--
-- Claude's, detail (3 Dec):
--   - today's functions treat a league season and a tournament apart, so two
--     bridges tell them apart by the series' word (tbl_series.called). They
--     are for these functions only and go when §10's functions, which treat
--     every competition alike, replace them. Nothing new asks them.
--   - the rules lookups give the version 3 ruleset today's matches freeze:
--     the series' base (version 4) without the sport, the competition's
--     overrides, then the team size and version 3 back. A league's team size
--     is its season's side size; a tournament's is 0, as every tournament's
--     ruleset and round rule held on 3 Dec. The mirror's check compares them
--     with the old tables' rulesets at the end of every test file.
--   - tdc_league_season_rank reads the officials' old season column too, so
--     it moves with its pair, tdc_competition_rank.
--   - a league with no season yet has no venue in the new tables (a series
--     holds none; each competition carries its own, design §3.2), so
--     tdc_can_manage_league reads that one from tbl_leagues until the create
--     functions move (stage 3). Who manages a series with no competition yet
--     is settled then (STATUS-detail RD1).
--   - tdc_can_edit_standings and tdc_may_run_tournament read no table and
--     are unchanged.

-- ─────────────────────────────────────────────────────────────────
-- The bridges
-- ─────────────────────────────────────────────────────────────────

create function private.tdc_is_tournament(p_competition_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
	select exists (
		select 1 from public.tbl_competitions c
		join public.tbl_series s on s.id = c.series_id
		where c.id = p_competition_id and s.called = 'tournament'
	);
$$;

create function private.tdc_is_league_season(p_competition_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
	select exists (
		select 1 from public.tbl_competitions c
		join public.tbl_series s on s.id = c.series_id
		where c.id = p_competition_id and s.called = 'league'
	);
$$;

revoke execute on function private.tdc_is_tournament(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_is_league_season(uuid) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────
-- Ranks and running
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.tdc_competition_rank(p_tournament_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select greatest(
		coalesce(max(t.rank), 0),
		-- The site owner runs every tournament (24 Nov).
		case when private.tdc_is_site_owner() then 100 else 0 end
	)
	from public.tbl_competition_roles r
	join public.tbl_competition_role_types t on t.key = r.role
	join public.tbl_players p on p.id = r.player_id
	where r.competition_id = p_tournament_id
		and private.tdc_is_tournament(r.competition_id)
		and p.user_id = (select auth.uid());
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_league_season_rank(p_league_season_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select greatest(
		coalesce(max(t.rank), 0),
		-- The site owner runs every league season (24 Nov).
		case when private.tdc_is_site_owner() then 100 else 0 end
	)
	from public.tbl_competition_roles r
	join public.tbl_competition_role_types t on t.key = r.role
	join public.tbl_players p on p.id = r.player_id
	where r.competition_id = p_league_season_id
		and private.tdc_is_league_season(r.competition_id)
		and p.user_id = (select auth.uid());
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_can_run_tournament(p_tournament_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select private.tdc_competition_rank(p_tournament_id) >= 100
		or exists (
			select 1 from public.tbl_competitions t
			where t.id = p_tournament_id
				and private.tdc_is_tournament(t.id)
				and t.venue_id is not null
				and private.tdc_has_venue_role(t.venue_id, array['owner', 'admin', 'staff'])
		)
		-- The database following this tournament's confirmed players
		-- (private.tdc_follow_entrants, 20261127175438).
		or coalesce(current_setting('tdc.draw_follow', true), '') = p_tournament_id::text;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_can_run_league(p_league_season_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- A season carries its league's venue.
	select private.tdc_league_season_rank(p_league_season_id) >= 100
		or exists (
			select 1
			from public.tbl_competitions s
			where s.id = p_league_season_id
				and private.tdc_is_league_season(s.id)
				and s.venue_id is not null
				and private.tdc_has_venue_role(s.venue_id, array['owner', 'admin', 'staff'])
		);
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_can_manage_league(p_league_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select exists (
			select 1 from public.tbl_series l
			where l.id = p_league_id
				and l.called = 'league'
				and l.created_by = (select auth.uid())
		)
		-- The league's venue, which each of its seasons carries.
		or exists (
			select 1 from public.tbl_competitions s
			where s.series_id = p_league_id
				and private.tdc_is_league_season(s.id)
				and s.venue_id is not null
				and private.tdc_has_venue_role(s.venue_id, array['owner', 'admin', 'staff'])
		)
		-- A league with no season yet: its venue is only in its old row
		-- (a series holds none).
		or exists (
			select 1 from public.tbl_leagues l
			where l.id = p_league_id
				and l.venue_id is not null
				and not exists (select 1 from public.tbl_competitions s where s.series_id = l.id)
				and private.tdc_has_venue_role(l.venue_id, array['owner', 'admin', 'staff'])
		)
		or exists (
			select 1 from public.tbl_competitions s
			where s.series_id = p_league_id
				and private.tdc_is_league_season(s.id)
				and private.tdc_league_season_rank(s.id) >= 100
		)
		-- The site owner manages every league, one with no season too (24 Nov).
		or (private.tdc_is_site_owner()
			and exists (select 1 from public.tbl_series l where l.id = p_league_id and l.called = 'league'));
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_may_delete_tournament(p_tournament_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select private.tdc_is_site_owner()
		and private.tdc_is_tournament(p_tournament_id);
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- Teams and captains
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.tdc_can_control_team(p_team_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- A team's entry has the team's id; so has a singles season player's
	-- entry, their team of one's.
	select exists (
			select 1 from public.tbl_entries t
			where t.id = p_team_id
				and private.tdc_is_league_season(t.competition_id)
				and private.tdc_can_run_league(t.competition_id)
		)
		or exists (
			select 1
			from public.tbl_members e
			join public.tbl_players p on p.id = e.player_id
			where e.entity_id = p_team_id
				and e.is_captain
				and e.status = 'active'
				and p.user_id = (select auth.uid())
		)
		-- A team of one's player is its captain (private.tdc_singles_team_of_one).
		or exists (
			select 1
			from public.tbl_entries t
			join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
			join public.tbl_players p on p.id = so.solo_player_id
			where t.id = p_team_id
				and private.tdc_is_league_season(t.competition_id)
				and t.status = 'confirmed'
				and p.user_id = (select auth.uid())
		);
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_is_league_captain(p_league_season_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select exists (
			select 1
			from public.tbl_members e
			join public.tbl_players p on p.id = e.player_id
			where e.competition_id = p_league_season_id
				and private.tdc_is_league_season(e.competition_id)
				and e.is_captain
				and e.status = 'active'
				and p.user_id = (select auth.uid())
		)
		-- A singles season's player is their team of one's captain
		-- (private.tdc_singles_team_of_one).
		or exists (
			select 1
			from public.tbl_entries t
			join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
			join public.tbl_players p on p.id = so.solo_player_id
			where t.competition_id = p_league_season_id
				and private.tdc_is_league_season(t.competition_id)
				and t.status = 'confirmed'
				and p.user_id = (select auth.uid())
		);
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_singles_on_league_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_s uuid;
begin
	for v_s in select id from public.tbl_competitions where series_id = new.id loop
		perform private.tdc_singles_fill_teams(v_s);
	end loop;
	return null;
end;
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- A match's competition, and who may edit, override or delete it
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.tdc_match_competition(p_match_id uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select st.competition_id
	from public.tbl_fixtures x
	join public.tbl_stages st on st.id = x.stage_id
	where x.match_id = p_match_id
		and private.tdc_is_tournament(st.competition_id)
	limit 1;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_league_season_of_match(p_match_id uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select st.competition_id
	from public.tbl_fixtures x
	join public.tbl_stages st on st.id = x.stage_id
	where x.match_id = p_match_id
		and private.tdc_is_league_season(st.competition_id);
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_can_override_match(p_match_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select exists (
		select 1 from public.tbl_fixtures x
		join public.tbl_stages st on st.id = x.stage_id
		where x.match_id = p_match_id
			and private.tdc_is_tournament(st.competition_id)
			and private.tdc_can_run_tournament(st.competition_id)
	);
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_can_delete_match(p_match_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_m  public.tbl_matches%rowtype;
	v_t  uuid;
	v_ls uuid;
begin
	select * into v_m from public.tbl_matches where id = p_match_id;
	if v_m.id is null or coalesce(v_m.sanctioned, false) then
		return false;
	end if;

	-- The site owner, on every match, social ones too (24 Nov).
	if private.tdc_is_site_owner() then
		return true;
	end if;

	v_t := private.tdc_match_competition(p_match_id);
	if v_t is not null then
		return coalesce(private.tdc_can_run_tournament(v_t), false);
	end if;

	-- A tournament match off the draw (30 Nov): whoever runs that tournament,
	-- as well as its players below.
	if v_m.competition_id is not null and private.tdc_is_tournament(v_m.competition_id)
		and coalesce(private.tdc_can_run_tournament(v_m.competition_id), false) then
		return true;
	end if;

	v_ls := private.tdc_league_season_of_match(p_match_id);
	if v_ls is not null then
		return coalesce(private.tdc_can_run_league(v_ls), false);
	end if;

	return private.tdc_my_player_on_match(p_match_id) is not null;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_can_edit_match(p_match_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select exists (
		select 1
		from public.tbl_matches m
		where m.id = p_match_id
			and (
				-- Either side's player, in a singles match: the side's solo entity.
				exists (
					select 1
					from public.tbl_entities se
					join public.tbl_players p on p.id = se.solo_player_id
					where se.id in (m.home_entity_id, m.away_entity_id)
						and p.user_id = (select auth.uid())
				)
				-- Doubles (20261119124608): every seat of either side, so a
				-- partner can score frame 1 before they are in any frame. The
				-- side is a pair; its seats are its members.
				or exists (
					select 1
					from public.tbl_members s
					join public.tbl_entities pr on pr.id = s.entity_id and pr.kind = 'pair'
					join public.tbl_players p on p.id = s.player_id
					where s.entity_id in (m.home_entity_id, m.away_entity_id)
						and p.user_id = (select auth.uid())
				)
				-- Anyone who actually played a frame. This is what covers a team
				-- match, where the sides are teams and the people are in frames.
				or exists (
					select 1
					from public.tbl_frames f
					join public.tbl_frame_participants fp on fp.frame_id = f.id
					join public.tbl_players p on p.id = fp.player_id
					where f.match_id = m.id
						and p.user_id = (select auth.uid())
				)
				-- Match referee (20261024162559): this match's own referee,
				-- picked from the players, social or competition alike.
				or exists (
					select 1
					from public.tbl_players p
					where p.user_id = (select auth.uid())
						and p.id = m.referee_player_id
				)
				-- Staff at the venue the match is being played at.
				or (
					m.venue_id is not null
					and private.tdc_has_venue_role(m.venue_id, array['owner', 'admin', 'staff'])
				)
				-- Anyone holding a role in a competition this match belongs to:
				-- its director, referee or scorer. Without this a TD who is not
				-- playing and is not venue staff cannot score their own
				-- tournament, which is the whole of principle 8. A league's
				-- fixtures are in the same table, so this covers a league
				-- director who is not playing on their own league night too.
				or exists (
					select 1
					from public.tbl_fixtures x
					join public.tbl_stages st on st.id = x.stage_id
					join public.tbl_competition_roles r on r.competition_id = st.competition_id
					join public.tbl_players p on p.id = r.player_id
					where x.match_id = m.id
						and p.user_id = (select auth.uid())
				)
				-- And either team's captain, who runs the night from beside
				-- the table whether or not they are in a frame themselves.
				or exists (
					select 1
					from public.tbl_members e
					join public.tbl_entities tm on tm.id = e.entity_id and tm.kind = 'team'
					join public.tbl_players p on p.id = e.player_id
					where e.entity_id in (m.home_entity_id, m.away_entity_id)
						and e.is_captain and e.status = 'active'
						and p.user_id = (select auth.uid())
				)
				-- An account linked to either side's tournament entrant
				-- (20261202, entrant scorers): the players of a scotch doubles
				-- team entered as one walk-in record, who score for it. A
				-- stop-gap until the competitions redesign
				-- (docs/design/competitions.md) gives tournaments real teams.
				-- An entry has its entrant's id; the scorers are not mirrored
				-- (nothing but a data migration writes them).
				or exists (
					select 1
					from public.tbl_fixtures x
					join public.tbl_tournament_entrant_scorers sc
						on sc.entrant_id in (x.home_entry_id, x.away_entry_id)
					join public.tbl_players p on p.id = sc.player_id
					where x.match_id = m.id
						and p.user_id = (select auth.uid())
				)
				-- The site owner, on every match, social ones too (24 Nov).
				or private.tdc_is_site_owner()
			)
	)
	-- And, in a competition, they must also be senior enough for the way this
	-- tournament has chosen to have its scores entered.
	and private.tdc_meets_score_entry_mode(p_match_id);
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- The rules cascade, as the version 3 rulesets today's matches freeze
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.tdc_rules_for_league_season(p_league_season_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select (l.rules - 'version' - 'sport') || s.rules
		|| jsonb_build_object('team_size', s.side_size, 'version', 3)
	from public.tbl_competitions s
	join public.tbl_series l on l.id = s.series_id
	where s.id = p_league_season_id
		and l.called = 'league';
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_rules_for_round(p_tournament_id uuid, p_bracket text, p_round integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select coalesce(
		(select r.rules || '{"team_size": 0, "version": 3}'::jsonb
		  from public.tbl_round_rules r
		  join public.tbl_stages st on st.id = r.stage_id
		  where st.competition_id = p_tournament_id
			and st.position = 1
			and r.bracket = p_bracket
			and r.round = p_round),
		(select (sr.rules - 'version' - 'sport') || t.rules || '{"team_size": 0, "version": 3}'::jsonb
		  from public.tbl_competitions t
		  join public.tbl_series sr on sr.id = t.series_id
		  where t.id = p_tournament_id
			and sr.called = 'tournament')
	);
$function$
;
