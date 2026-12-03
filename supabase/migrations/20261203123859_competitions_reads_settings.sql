-- Competitions redesign, step 4, stage 2, area 4: the reads of creating and
-- settings come from the new tables: a tournament's status, where a
-- competition is played, a season's readiness and details, a tournament's
-- officials and round rules (docs/design/competitions-functions.md;
-- STATUS-detail RD1).
--
-- Each function keeps its name, arguments and answers; only where it reads
-- from changes. The tests prove it, with the mirror's check at the end of
-- every file, and tools/competitions-move/compare-reads.sql proves it on a
-- copy of production (every function, every user, every row, before and
-- after this migration).
--
-- Moved here: private.tdc_season_venue_list, private.tdc_tournament_venue_list,
-- private.tdc_tournament_play_started, private.tdc_tournament_status,
-- private.tdc_derived_tournament_status, private.tdc_league_ready,
-- private.tdc_league_document_slot_free, tdc_tournament_status,
-- tdc_competition_officials, tdc_round_rules, tdc_league_season_info,
-- tdc_league_season_readiness. tdc_tournament_venue_list reads nothing old.
--
-- Claude's, detail (3 Dec), beside those of 20261203115704 and
-- 20261203122029:
--   - a season's entrants in today's words come from
--     private.tdc_season_entrants: a team season's members, a singles
--     season's entries ("active" while confirmed, the entry its team of one
--     and its player the captain).
--   - a season's rule overrides are the competition's rules: the move took
--     out team size, version and sport, which no season's overrides held
--     (all three empty on 3 Dec). Its rules in force are
--     private.tdc_rules_for_league_season's.
--   - a round's own rules are given whole, as stored today (with team size 0
--     and version 3, as private.tdc_rules_for_round gives them).
--   - a tournament's status, officials and round rules answer for a
--     tournament only, as they did: a league season's id finds nothing.
--   - the writers of this area (creating, updating, deleting, the settings,
--     roles and round rules) keep their own lookups until §10's functions
--     replace them (stage 3).

-- ─────────────────────────────────────────────────────────────────
-- Bridges for today's functions only (they go with them)
-- ─────────────────────────────────────────────────────────────────

-- A league season's entrants, as today's entrant rows said them.
create function private.tdc_season_entrants(p_league_season_id uuid)
returns table (player_id uuid, team_id uuid, is_captain boolean, status text, confirmed_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
	select e.player_id, e.entity_id, e.is_captain, e.status, e.confirmed_at
	from public.tbl_members e
	where e.competition_id = p_league_season_id
		and private.tdc_is_league_season(p_league_season_id)
	union all
	select so.solo_player_id, case when t.status = 'confirmed' then t.id end, t.status = 'confirmed',
		case t.status when 'confirmed' then 'active' else t.status end, t.confirmed_at
	from public.tbl_entries t
	join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
	where t.competition_id = p_league_season_id
		and private.tdc_is_league_season(p_league_season_id);
$$;

revoke execute on function private.tdc_season_entrants(uuid) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────
-- Where a competition is played
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.tdc_season_venue_list(p_league_season_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name, 'picture_path', v.picture_path) order by lv.position), '[]'::jsonb)
	from public.tbl_competition_venues lv
	join public.tbl_venues v on v.id = lv.venue_id
	where lv.competition_id = p_league_season_id
		and private.tdc_is_league_season(p_league_season_id);
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_tournament_venue_list(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name, 'picture_path', v.picture_path) order by tv.position), '[]'::jsonb)
	from public.tbl_competition_venues tv
	join public.tbl_venues v on v.id = tv.venue_id
	where tv.competition_id = p_tournament_id
		and private.tdc_is_tournament(p_tournament_id);
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- A tournament's status
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.tdc_tournament_play_started(p_tournament_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select exists (
		select 1 from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where st.competition_id = p_tournament_id
			and private.tdc_is_tournament(p_tournament_id)
			and (f.match_id is not null
				or f.advance_reason in ('walkover', 'withdrawal', 'decision'))
	);
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_derived_tournament_status(p_tournament_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_last  integer;
	v_final uuid;
	v_out   record;
begin
	-- Only a tournament has a draw and entrants to read here; anything else
	-- reads as it did, draft.
	if not private.tdc_is_tournament(p_tournament_id) then
		return 'draft';
	end if;

	select max(round) into v_last
	from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	where st.competition_id = p_tournament_id and f.bracket = 'main';

	if v_last is not null then
		-- The final. Its outcome being decided implies everything feeding it
		-- was too, so there is nothing else to check.
		select f.id into v_final
		from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where st.competition_id = p_tournament_id and f.bracket = 'main' and f.round = v_last
		limit 1;

		select * into v_out from private.tdc_fixture_outcome(v_final);
		if v_out.decided then
			return 'complete';
		end if;
		-- A draw is made by itself as players are confirmed (UV, 28 Nov), so a
		-- draw alone is not a start: in progress once a match is started.
		if private.tdc_tournament_play_started(p_tournament_id) then
			return 'in_progress';
		end if;
	end if;

	-- A table format (28 Nov): complete once every match of its groups is
	-- settled (awarded, or published), unless a knockout is still to come
	-- (groups then knockout, or the top N going on), whose final decides it
	-- above.
	if v_last is null and exists (
		select 1 from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where st.competition_id = p_tournament_id and f.bracket = 'group'
	) then
		if not exists (
			select 1 from public.tbl_fixtures f
			join public.tbl_stages st on st.id = f.stage_id
			where st.competition_id = p_tournament_id and f.bracket = 'group'
				and f.home_entry_id is not null and f.away_entry_id is not null
				and f.advanced_entry_id is null
				and (f.match_id is null or not private.tdc_is_published(f.match_id))
		) and not exists (
			select 1 from public.tbl_stages t
			where t.competition_id = p_tournament_id and t.position = 1
				and (t.format = 'groups_knockout' or coalesce((t.format_options ->> 'knockout_top')::integer, 0) > 0)
		) and not exists (
			-- Swiss (28 Nov): every round made first.
			select 1 from public.tbl_stages t
			where t.competition_id = p_tournament_id and t.position = 1 and t.format = 'swiss'
				and coalesce((select max(f.round) from public.tbl_fixtures f
					where f.stage_id = t.id and f.bracket = 'group'), 0) < private.tdc_swiss_rounds(p_tournament_id)
		) then
			return 'complete';
		end if;
		if private.tdc_tournament_play_started(p_tournament_id) then
			return 'in_progress';
		end if;
	end if;

	-- Not started. Somebody has entered, so it is taking entries.
	if exists (
		select 1 from public.tbl_entries
		where competition_id = p_tournament_id and status <> 'withdrawn'
	) then
		return 'open';
	end if;

	return 'draft';
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_tournament_status(p_tournament_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select case
		when t.status_manual then t.status
		else private.tdc_derived_tournament_status(t.id)
	end
	from public.tbl_competitions t
	where t.id = p_tournament_id and private.tdc_is_tournament(t.id);
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_tournament_status(p_tournament_id uuid)
 RETURNS TABLE(status text, set_by_hand boolean, would_be text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select private.tdc_tournament_status(t.id),
		t.status_manual,
		-- What it would say if the TD handed it back, so a page can offer
		-- that honestly rather than making somebody find out by pressing it.
		private.tdc_derived_tournament_status(t.id)
	from public.tbl_competitions t
	where t.id = p_tournament_id and private.tdc_is_tournament(t.id);
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- A season's readiness and details, a tournament's officials and round rules
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.tdc_league_ready(p_league_season_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select exists (
			select 1 from private.tdc_season_entrants(p_league_season_id)
			where status = 'active'
		)
		and not exists (
			select 1 from private.tdc_season_entrants(p_league_season_id)
			where status = 'active' and confirmed_at is null
		);
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_league_document_slot_free(p_folder text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select not exists (
		select 1 from storage.objects o
		where o.bucket_id = 'league-documents'
			and o.name like p_folder || '/%'
			and o.name is distinct from (select l.document_path from public.tbl_series l where l.id::text = p_folder)
	);
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_competition_officials(p_tournament_id uuid)
 RETURNS TABLE(role_id uuid, player_id uuid, display_name text, role text, role_name text, rank integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select r.id, p.id, p.display_name, r.role, t.name, t.rank
	from public.tbl_competition_roles r
	join public.tbl_players p on p.id = r.player_id
	join public.tbl_competition_role_types t on t.key = r.role
	where r.competition_id = p_tournament_id and private.tdc_is_tournament(p_tournament_id)
	order by t.rank desc, p.display_name;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_round_rules(p_tournament_id uuid)
 RETURNS TABLE(bracket text, round integer, rules jsonb, matches integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- A round's rules whole, as stored today (private.tdc_rules_for_round).
	select r.bracket, r.round, r.rules || '{"team_size": 0, "version": 3}'::jsonb,
		(select count(*)::integer
		   from public.tbl_fixtures f
		  where f.stage_id = r.stage_id
			and f.bracket = r.bracket and f.round = r.round)
	from public.tbl_round_rules r
	join public.tbl_stages st on st.id = r.stage_id
	where st.competition_id = p_tournament_id and st.position = 1
	order by r.bracket, r.round;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_league_season_info(p_league_season_id uuid)
 RETURNS TABLE(league_season_id uuid, league_id uuid, league_name text, name text, season_name text, starts_on date, ends_on date, venue_id uuid, venue_name text, rules jsonb, rules_overrides jsonb, notes text, i_run_it boolean, venues jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- A season's name is its calendar season's (both are written together);
	-- notes are not carried (A29).
	select s.id, l.id, l.name, s.name, s.name, s.starts_on, s.ends_on,
		s.venue_id, v.name,
		private.tdc_rules_for_league_season(s.id), s.rules, null::text,
		private.tdc_can_run_league(s.id),
		private.tdc_season_venue_list(s.id)
	from public.tbl_competitions s
	join public.tbl_series l on l.id = s.series_id and l.called = 'league'
	left join public.tbl_venues v on v.id = s.venue_id
	where s.id = p_league_season_id;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_league_season_readiness(p_league_season_id uuid)
 RETURNS TABLE(ready boolean, active_players integer, confirmed integer, waiting integer, unplaced integer, waiting_names text[], teams_no_captain text[])
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if not (
		private.tdc_can_run_league(p_league_season_id)
		or exists (
			select 1
			from private.tdc_season_entrants(p_league_season_id) e
			join public.tbl_players p on p.id = e.player_id
			where e.is_captain and e.status = 'active'
				and p.user_id = (select auth.uid())
		)
	) then
		return;
	end if;

	return query
		select private.tdc_league_ready(p_league_season_id),
			count(*)::integer,
			(count(*) filter (where e.confirmed_at is not null))::integer,
			(count(*) filter (where e.confirmed_at is null))::integer,
			(count(*) filter (where e.team_id is null))::integer,
			coalesce(array_agg(p.display_name order by p.display_name)
				filter (where e.confirmed_at is null), '{}'::text[]),
			-- Not a reason to refuse the fixtures: a director can run a team's
			-- night for them, and some leagues may well work that way. It is
			-- something they should be told, not stopped for.
			coalesce((
				select array_agg(t.name order by lower(t.name))
				from private.tdc_season_teams(p_league_season_id) t
				where not exists (
						select 1 from private.tdc_season_entrants(p_league_season_id) c
						where c.team_id = t.id and c.is_captain and c.status = 'active'
					)
			), '{}'::text[])
		from private.tdc_season_entrants(p_league_season_id) e
		join public.tbl_players p on p.id = e.player_id
		where e.status = 'active';
end;
$function$
;
