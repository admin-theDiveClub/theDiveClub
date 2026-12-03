-- Competitions redesign, step 4, stage 2, area 3: the reads of entities and
-- entries come from the new tables (docs/design/competitions-functions.md;
-- STATUS-detail RD1).
--
-- Each function keeps its name, arguments and answers; only where it reads
-- from changes. The tests prove it, with the mirror's check at the end of
-- every file, and tools/competitions-move/compare-reads.sql proves it on a
-- copy of production (every function, every user, every row, before and
-- after this migration).
--
-- On the 3 Dec backup: 7,429 answers from these functions, as every account;
-- one row different: Summer Singles' team count, 24 where it was 25 (the
-- empty team of one is not carried; see below). No page shows it.
--
-- Claude's, detail (3 Dec):
--   - a team season's players are members (an unplaced one has no entity);
--     a singles season's are entries of their solo entities, an entrant's
--     "active" being an entry's "confirmed". A team of one is its player's
--     entry (same id), and its player is its captain
--     (private.tdc_singles_team_of_one).
--   - a tournament entrant is an entry (same id); its player is its solo
--     entity's, or, for a moved pair, the pair's own record (the entity has
--     its id). An entrant's notes are not carried (design A29: no page
--     writes them; none on 3 Dec), so they read as empty.
--   - the series' "director only" reads as today's "td_only".
--   - a singles season's team count (tdc_league_join_info) is its confirmed
--     players: the teams of one in play. No page shows it.
--   - the entrant scorers are still read from their old table (the mirror
--     does not copy them).
--   - tdc_team_limit stays as it is: its callers (the season's team list
--     and the team writers) move later, and an empty team of one (one on
--     3 Dec, left after its player left Summer Singles) has a limit only in
--     the old tables.
--   - three reads move with their page in step 5 instead:
--     tdc_league_season_entrants, tdc_league_season_rosters and
--     tdc_league_season_teams. In a singles season they show teams of one
--     and entrant ids, which the new tables do not keep (an entry took its
--     team of one's id), and today's writers are called with those ids.

-- ─────────────────────────────────────────────────────────────────
-- Teams
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.tdc_team_active_players(p_team_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- A team's active members, or a team of one's player while confirmed.
	select (select count(*)::integer
		from public.tbl_members
		where entity_id = p_team_id and status = 'active')
		+ (select count(*)::integer
		from public.tbl_entries t
		join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
		where t.id = p_team_id and t.status = 'confirmed'
			and private.tdc_is_league_season(t.competition_id));
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_team_roster(p_team_id uuid)
 RETURNS TABLE(player_id uuid, display_name text, is_captain boolean, status text, confirmed boolean, avatar_path text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select p.id, p.display_name, e.is_captain, e.status, e.confirmed_at is not null, p.avatar_path
	from public.tbl_members e
	join public.tbl_players p on p.id = e.player_id
	where e.entity_id = p_team_id
	union all
	-- A team of one: its player's entry.
	select p.id, p.display_name, true, case t.status when 'confirmed' then 'active' else t.status end,
		t.confirmed_at is not null, p.avatar_path
	from public.tbl_entries t
	join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
	join public.tbl_players p on p.id = so.solo_player_id
	where t.id = p_team_id
		and private.tdc_is_league_season(t.competition_id)
	order by 3 desc, 2;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_league_unplaced(p_league_season_id uuid)
 RETURNS TABLE(player_id uuid, display_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if not (private.tdc_can_run_league(p_league_season_id)
		or private.tdc_is_league_captain(p_league_season_id)) then
		return;
	end if;

	-- A team season's members with no team (a singles season's players
	-- each have their team of one).
	return query
		select p.id, p.display_name
		from public.tbl_members e
		join public.tbl_players p on p.id = e.player_id
		where e.competition_id = p_league_season_id
			and e.status = 'active'
			and e.entity_id is null
		order by p.display_name;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_team_join_requests(p_league_season_id uuid)
 RETURNS TABLE(team_id uuid, team_name text, player_id uuid, display_name text, avatar_path text, created_at timestamp with time zone, is_mine boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select r.entity_id, t.name, r.player_id, p.display_name, p.avatar_path, r.created_at,
		r.player_id = private.tdc_me()
	from public.tbl_entity_join_requests r
	join public.tbl_entities t on t.id = r.entity_id
	join public.tbl_players p on p.id = r.player_id
	join public.tbl_members e
		on e.competition_id = t.competition_id and e.player_id = r.player_id
	where t.competition_id = p_league_season_id
		and e.status = 'active' and e.entity_id is null
		and (r.player_id = private.tdc_me() or private.tdc_can_control_team(r.entity_id))
	order by r.created_at;
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- A league season's players
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tdc_search_league_players(p_league_season_id uuid, p_query text, p_limit integer DEFAULT 20)
 RETURNS TABLE(id uuid, display_name text, full_name text, surname text, avatar_path text, entrant_status text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select p.id,
		p.display_name,
		nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
		nullif(trim(p.last_name), ''),
		p.avatar_path,
		coalesce(e.status, case en.status when 'confirmed' then 'active' else en.status end)
	from public.tbl_players p
	left join public.tbl_members e
		on e.competition_id = p_league_season_id and e.player_id = p.id
	left join (public.tbl_entries en
		join public.tbl_entities so on so.id = en.entity_id and so.kind = 'solo')
		on en.competition_id = p_league_season_id and so.solo_player_id = p.id
	where private.tdc_can_run_league(p_league_season_id)
		and p.user_id is not null
		and char_length(trim(coalesce(p_query, ''))) >= 2
		and (
			p.display_name ilike '%' || trim(p_query) || '%'
			or coalesce(p.first_name, '') ilike '%' || trim(p_query) || '%'
			or coalesce(p.last_name, '')  ilike '%' || trim(p_query) || '%'
		)
	order by p.display_name
	limit greatest(1, least(coalesce(p_limit, 20), 50));
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_league_join_info(p_league_season_id uuid)
 RETURNS TABLE(league_season_id uuid, league_name text, season_name text, name text, starts_on date, ends_on date, venue_name text, entry_mode text, is_listed boolean, teams integer, players integer, interested integer, my_status text, i_confirmed boolean, i_run_it boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- A season's name is its calendar season's (both are written together).
	select s.id, l.name, s.name, s.name, s.starts_on, s.ends_on, v.name,
		case s.entry_mode when 'director_only' then 'ld_only' else s.entry_mode end, s.is_listed,
		(select count(*)::integer from public.tbl_entries t
		 join public.tbl_entities x on x.id = t.entity_id
		 where t.competition_id = s.id and (x.kind = 'team' or t.status = 'confirmed')),
		(select count(*)::integer from public.tbl_members e
		 where e.competition_id = s.id and e.status = 'active')
		+ (select count(*)::integer from public.tbl_entries t
		 join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
		 where t.competition_id = s.id and t.status = 'confirmed'),
		(select count(*)::integer from public.tbl_members e
		 where e.competition_id = s.id and e.status = 'interested')
		+ (select count(*)::integer from public.tbl_entries t
		 join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
		 where t.competition_id = s.id and t.status = 'interested'),
		coalesce(
			(select e.status from public.tbl_members e
			 join public.tbl_players p on p.id = e.player_id
			 where e.competition_id = s.id and p.user_id = (select auth.uid())),
			(select case t.status when 'confirmed' then 'active' else t.status end from public.tbl_entries t
			 join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
			 join public.tbl_players p on p.id = so.solo_player_id
			 where t.competition_id = s.id and p.user_id = (select auth.uid()))),
		coalesce(
			(select e.confirmed_at is not null from public.tbl_members e
			 join public.tbl_players p on p.id = e.player_id
			 where e.competition_id = s.id and p.user_id = (select auth.uid())),
			(select t.confirmed_at is not null from public.tbl_entries t
			 join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
			 join public.tbl_players p on p.id = so.solo_player_id
			 where t.competition_id = s.id and p.user_id = (select auth.uid()))),
		private.tdc_can_run_league(s.id)
	from public.tbl_competitions s
	join public.tbl_series l on l.id = s.series_id and l.called = 'league'
	left join public.tbl_venues v on v.id = s.venue_id
	where (select auth.uid()) is not null and s.id = p_league_season_id;
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- A tournament's entrants
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tdc_tournament_entrants(p_tournament_id uuid)
 RETURNS TABLE(entrant_id uuid, player_id uuid, display_name text, first_name text, last_name text, player_type text, has_account boolean, status text, paid boolean, paid_at timestamp with time zone, seed integer, notes text, avatar_path text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select e.id, p.id, p.display_name, p.first_name, p.last_name, p.player_type,
		p.user_id is not null, e.status, e.paid_at is not null, e.paid_at, e.seed, null::text,
		p.avatar_path
	from public.tbl_entries e
	join public.tbl_entities x on x.id = e.entity_id
	join public.tbl_players p on p.id = coalesce(x.solo_player_id, x.id)
	where e.competition_id = p_tournament_id
		and private.tdc_is_tournament(p_tournament_id)
		and private.tdc_can_run_tournament(p_tournament_id)
	order by e.seed nulls last, p.display_name;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_search_entrants(p_tournament_id uuid, p_query text, p_limit integer DEFAULT 20)
 RETURNS TABLE(id uuid, display_name text, full_name text, surname text, player_type text, has_account boolean, avatar_path text, already_in boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select p.id,
		p.display_name,
		nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
		nullif(trim(p.last_name), ''),
		p.player_type,
		p.user_id is not null,
		p.avatar_path,
		exists (
			select 1 from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			where e.competition_id = p_tournament_id and coalesce(x.solo_player_id, x.id) = p.id
				and private.tdc_is_tournament(e.competition_id)
		)
	from public.tbl_players p
	where private.tdc_can_run_tournament(p_tournament_id)
		and char_length(trim(coalesce(p_query, ''))) >= 2
		and (
			p.display_name ilike '%' || trim(p_query) || '%'
			or coalesce(p.first_name, '') ilike '%' || trim(p_query) || '%'
			or coalesce(p.last_name, '')  ilike '%' || trim(p_query) || '%'
		)
	-- People who can be told they are in something come first; a walk-in with
	-- a similar name is the fallback, not the first guess.
	order by (p.user_id is not null) desc, p.display_name
	limit greatest(1, least(coalesce(p_limit, 20), 50));
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_my_entry(p_tournament_id uuid)
 RETURNS TABLE(entrant_id uuid, status text, paid boolean, entry_mode text, may_enter boolean, may_confirm boolean, why_not text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t    public.tbl_competitions%rowtype;
	v_mode text;
	v_me   uuid;
	v_e    public.tbl_entries%rowtype;
	v_open boolean;
begin
	select * into v_t from public.tbl_competitions where id = p_tournament_id;
	if v_t.id is null or not private.tdc_is_tournament(v_t.id) then return; end if;
	-- Today's word for "director only".
	v_mode := case v_t.entry_mode when 'director_only' then 'td_only' else v_t.entry_mode end;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is not null then
		select e.* into v_e from public.tbl_entries e
		join public.tbl_entities so on so.id = e.entity_id
		where e.competition_id = p_tournament_id and so.solo_player_id = v_me;
	end if;

	v_open := not private.tdc_tournament_play_started(p_tournament_id);

	entrant_id  := v_e.id;
	status      := v_e.status;
	paid        := v_e.paid_at is not null;
	entry_mode  := v_mode;
	may_enter   := v_mode <> 'td_only' and v_open
		and v_me is not null and private.tdc_is_verified_account();
	may_confirm := may_enter and v_mode = 'self_confirm';
	why_not := case
		when v_mode = 'td_only' then 'Whoever is running this tournament adds the entrants.'
		when not v_open then 'This tournament has already started.'
		when v_me is null then 'Sign in to enter.'
		when not private.tdc_is_verified_account() then 'Confirm your email address to enter.'
	end;
	return next;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_my_tournament_players(p_tournament_id uuid)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select p.id
	from public.tbl_players p
	where p.user_id = (select auth.uid())
	union
	select coalesce(x.solo_player_id, x.id)
	from public.tbl_tournament_entrant_scorers sc
	join public.tbl_players me on me.id = sc.player_id
	join public.tbl_entries e on e.id = sc.entrant_id
	join public.tbl_entities x on x.id = e.entity_id
	where me.user_id = (select auth.uid())
		and e.competition_id = p_tournament_id;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_tournament_buy_ins(p_tournament_id uuid)
 RETURNS TABLE(buy_in_id uuid, entrant_id uuid, number integer, paid_at timestamp with time zone, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select b.id, b.entry_id,
		-- The first entry is 1, so the first buy-in after it is the 2nd.
		(1 + row_number() over (partition by b.entry_id order by b.created_at, b.id))::integer,
		b.paid_at, b.created_at
	from public.tbl_entry_buy_ins b
	join public.tbl_entries e on e.id = b.entry_id
	where e.competition_id = p_tournament_id
		and private.tdc_can_run_tournament(p_tournament_id)
	order by b.entry_id, b.created_at, b.id;
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- Connect requests
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tdc_my_connect_requests()
 RETURNS TABLE(id uuid, created_at timestamp with time zone, tournament_id uuid, tournament_name text, walk_in_player_id uuid, walk_in_name text, asked_by_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select r.id, r.created_at, r.competition_id, t.name, r.walk_in_player_id, w.display_name, d.display_name
	from public.tbl_player_connect_requests r
	join public.tbl_players a on a.id = r.account_player_id
	join public.tbl_players w on w.id = r.walk_in_player_id
	join public.tbl_competitions t on t.id = r.competition_id
	left join public.tbl_players d on d.user_id = r.asked_by
	where a.user_id = (select auth.uid())
	order by r.created_at;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_tournament_connect_requests(p_tournament_id uuid)
 RETURNS TABLE(id uuid, created_at timestamp with time zone, walk_in_player_id uuid, account_player_id uuid, account_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can see its requests.';
	end if;

	return query
	select r.id, r.created_at, r.walk_in_player_id, r.account_player_id, a.display_name
	from public.tbl_player_connect_requests r
	join public.tbl_players a on a.id = r.account_player_id
	where r.competition_id = p_tournament_id
	order by r.created_at;
end;
$function$
;
