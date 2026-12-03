-- Competitions redesign, step 4, stage 2, area 7 (first part): the reads
-- shared across the site, the player's lists, profile, feed and short codes,
-- come from the new tables (docs/design/competitions-functions.md;
-- STATUS-detail RD1).
--
-- Each function keeps its name, arguments and answers; only where it reads
-- from changes. The tests prove it, with the mirror's check at the end of
-- every file, and tools/competitions-move/compare-reads.sql proves it on a
-- copy of production (every function, every user, every row, before and
-- after this migration).
--
-- On the 3 Dec backup: 95,443 answers from these functions, as every
-- account; 132 different, of three kinds and nothing else:
--   - a team of one's name (below): 9 players, in their league list, their
--     active leagues and their profile's teams.
--   - Summer Singles' team count, 24 where it was 25 (the empty team of
--     one, as 20261203111524), in the league list of all 23 who see it.
--   - the order of rows that tie: matches that start at the same moment (a
--     league night's) come in no set order, today as before, so the home
--     page's five latest and the profile's list can differ among them. The
--     lists hold the same matches.
--
-- Moved here: tdc_my_leagues, tdc_my_tournaments, tdc_home_cards,
-- tdc_my_matches, tdc_my_active, tdc_my_live_matches, tdc_my_feed,
-- tdc_head_to_head, tdc_player_profile, tdc_search_leagues,
-- tdc_venue_competitions, tdc_resolve_short_code, tdc_short_link,
-- tdc_short_code_status, and the lookups private.tdc_short_target and
-- private.tdc_short_code_problem.
--
-- Claude's, detail (3 Dec):
--   - a season's name is its calendar season's: both are written together
--     (all 3 the same on 3 Dec), and the new tables keep one.
--   - a season's status is given in today's words (private.tdc_season_status).
--   - a tournament's format and start are its first stage's, which the
--     mirror keeps with the tournament.
--   - a team, where today's functions name one by the match's team column,
--     is its entity; a singles season's team of one is its player's entry
--     (same id), shown by its player's name now (private.tdc_team_of). A
--     team of one's own name is not carried: 9 of 28 differed from their
--     player's name on 3 Dec (players renamed since, or named in full), and
--     2 of those were on a match (the Summer Singles team nights of 20 Nov).
--   - a player's league entries in today's words: a team season's member, or
--     a singles season's entry, "active" while confirmed, its team then the
--     entry and its player the captain (private.tdc_league_entrant), as
--     every singles entrant was on 3 Dec.
--   - a doubles side's players are the members of the pair made for the
--     match (as area 2, 20261203105023); a match is doubles when it has one.
--   - the lineup tables (tbl_league_match_sides, tbl_league_match_squad) are
--     the match core's and are still read: they are renamed with its writes.
--   - private.tdc_new_short_code is only the writers' own lookup, so it
--     stays with them (stage 3).
--   - the competition pages' own reads (tdc_public_league_season,
--     tdc_tournament_follow, the poster, the draw, the history, the open
--     list) are not here: see the working list.

-- ─────────────────────────────────────────────────────────────────
-- Bridges for today's functions only (they go with them)
-- ─────────────────────────────────────────────────────────────────

-- A team as today's functions name it.
create function private.tdc_team_of(p_team_id uuid)
returns table (id uuid, name text, picture_path text)
language sql
stable
security definer
set search_path = ''
as $$
	select x.id, x.name, x.picture_path
	from public.tbl_entities x
	where x.id = p_team_id and x.kind = 'team'
	union all
	select t.id, p.display_name, null::text
	from public.tbl_entries t
	join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
	join public.tbl_players p on p.id = so.solo_player_id
	where t.id = p_team_id and private.tdc_is_league_season(t.competition_id);
$$;

-- A player's league entries, as today's entrant rows said them.
create function private.tdc_league_entrant(p_player_id uuid)
returns table (league_season_id uuid, team_id uuid, is_captain boolean, status text, confirmed_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
	select e.competition_id, e.entity_id, e.is_captain, e.status, e.confirmed_at
	from public.tbl_members e
	where e.player_id = p_player_id and private.tdc_is_league_season(e.competition_id)
	union all
	select t.competition_id, case when t.status = 'confirmed' then t.id end, t.status = 'confirmed',
		case t.status when 'confirmed' then 'active' else t.status end, t.confirmed_at
	from public.tbl_entries t
	join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
	where so.solo_player_id = p_player_id and private.tdc_is_league_season(t.competition_id);
$$;

-- A league season's players: a team season's active members, a singles
-- season's confirmed entries.
create function private.tdc_league_active_players(p_league_season_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
	select (select count(*)::integer from public.tbl_members e
		where e.competition_id = p_league_season_id and e.status = 'active')
	+ (select count(*)::integer from public.tbl_entries t
		join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
		where t.competition_id = p_league_season_id and t.status = 'confirmed');
$$;

-- A league season's status in today's words.
create function private.tdc_season_status(p_status text)
returns text
language sql
immutable
set search_path = ''
as $$
	select case p_status when 'open' then 'taking_entries' when 'in_progress' then 'running'
		when 'complete' then 'finished' else p_status end;
$$;

revoke execute on function private.tdc_team_of(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_league_entrant(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_league_active_players(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_season_status(text) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────
-- Short codes
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.tdc_short_target(p_kind text, p_id uuid, OUT kind text, OUT id uuid)
 RETURNS record
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if p_kind = 'tournament' then
		select 'tournament', t.id into kind, id from public.tbl_competitions t where t.id = p_id and private.tdc_is_tournament(t.id);
	elsif p_kind = 'league' then
		select 'league', l.id into kind, id from public.tbl_series l where l.id = p_id and l.called = 'league';
	elsif p_kind = 'season' then
		select 'league', s.series_id into kind, id from public.tbl_competitions s where s.id = p_id and private.tdc_is_league_season(s.id);
	else
		raise exception 'TDC (Error): that is not something a short code belongs to.';
	end if;

	if id is null then
		raise exception 'TDC (Error): that % could not be found.', p_kind;
	end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_short_code_problem(p_kind text, p_id uuid, p_code text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_taken boolean;
begin
	if p_code !~ '^[A-Z0-9]*$' then return 'invalid'; end if;
	if length(p_code) < 2 then return 'too_short'; end if;
	if length(p_code) > 8 then return 'too_long'; end if;

	if p_code ~ '(FUCK|SHIT|CUNT|NIGG|KAFFIR|FAGGOT|WANKER|BITCH|PORN)'
		or p_code in ('ASS', 'ARSE', 'DICK', 'COCK', 'TWAT', 'PISS', 'RAPE', 'SEX',
			'NAZI', 'HITLER', 'WHORE', 'SLUT', 'FAG', 'PUSSY')
	then
		return 'blocked';
	end if;

	if p_kind = 'tournament' then
		select exists (select 1 from public.tbl_competitions t where t.short_code = p_code and t.id <> p_id and private.tdc_is_tournament(t.id)) into v_taken;
	else
		select exists (select 1 from public.tbl_series l where l.short_code = p_code and l.id <> p_id and l.called = 'league') into v_taken;
	end if;

	if v_taken then return 'taken'; end if;
	return null;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_short_code_status(p_kind text, p_id uuid, p_code text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_target record;
	v_code text := upper(btrim(coalesce(p_code, '')));
	v_mine text;
	v_problem text;
begin
	select * into v_target from private.tdc_short_target(p_kind, p_id);

	v_problem := private.tdc_short_code_problem(v_target.kind, v_target.id, v_code);
	if v_problem is not null then return v_problem; end if;

	if v_target.kind = 'tournament' then
		select t.short_code into v_mine from public.tbl_competitions t where t.id = v_target.id;
	else
		select l.short_code into v_mine from public.tbl_series l where l.id = v_target.id;
	end if;

	return case when v_mine = v_code then 'yours' else 'available' end;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_short_link(p_kind text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_uid uuid := (select auth.uid());
	v_target record;
	v_code text;
	v_by uuid;
	v_runs boolean := false;
	v_number bigint;
	v_set_by text;
begin
	-- A signed-out visitor has no page to share this from, and a player's id must
	-- not turn into their name for a stranger.
	if p_kind = 'player' then
		if v_uid is null then
			raise exception 'Sign in to see a player''s short link.';
		end if;
		select p.short_code into v_code from public.tbl_players p where p.id = p_id;
		if not found then
			raise exception 'TDC (Error): that player could not be found.';
		end if;
		return jsonb_build_object('code', v_code, 'can_change', false, 'set_by', null);
	end if;

	if p_kind = 'match' then
		select 'T-' || t.short_code || '-' || f.match_number into v_code
			from public.tbl_fixtures f
			join public.tbl_stages st on st.id = f.stage_id
			join public.tbl_competitions t on t.id = st.competition_id
			where f.match_id = p_id and private.tdc_is_tournament(t.id)
			limit 1;

		if v_code is null then
			select 'L-' || l.short_code || '-' || f.match_number into v_code
				from public.tbl_fixtures f
				join public.tbl_stages st on st.id = f.stage_id
				join public.tbl_competitions s on s.id = st.competition_id
				join public.tbl_series l on l.id = s.series_id and l.called = 'league'
				where f.match_id = p_id
				limit 1;
		end if;

		if v_code is null then
			select m.short_number into v_number from public.tbl_matches m where m.id = p_id;
			if v_number is null then
				raise exception 'TDC (Error): that match could not be found.';
			end if;
			v_code := v_number::text;
		end if;

		return jsonb_build_object('code', v_code, 'can_change', false, 'set_by', null);
	end if;

	select * into v_target from private.tdc_short_target(p_kind, p_id);

	if v_target.kind = 'tournament' then
		select 'T-' || t.short_code, t.short_code_by into v_code, v_by
			from public.tbl_competitions t where t.id = v_target.id;
		if v_uid is not null then v_runs := private.tdc_can_run_tournament(v_target.id); end if;
	else
		select 'L-' || l.short_code, l.short_code_by into v_code, v_by
			from public.tbl_series l where l.id = v_target.id;
		if v_uid is not null then v_runs := private.tdc_can_manage_league(v_target.id); end if;
	end if;

	-- The name (who changed it last) is for the people running it. A stranger on
	-- a poster has no need of it.
	if coalesce(v_runs, false) then
		select p.display_name into v_set_by from public.tbl_players p where p.user_id = v_by;
	end if;

	return jsonb_build_object(
		'code', v_code,
		'can_change', v_uid is not null and coalesce(v_runs, false),
		'set_by', v_set_by
	);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_resolve_short_code(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_code text := upper(btrim(coalesce(p_code, '')));
	v_uid uuid := (select auth.uid());
	v_me uuid;
	v_parts text[];
	v_kind text;
	v_id uuid;
	v_season uuid;
	v_match uuid;
	v_shared boolean;
	v_part_of boolean := false;
begin
	-- Two names of 100 characters, a dash and a number.
	if length(v_code) > 210 then
		return jsonb_build_object('reason', 'invalid');
	end if;

	if v_uid is not null then
		v_me := private.tdc_me();
	end if;

	-- A social match: digits and nothing else.
	if v_code ~ '^[0-9]{1,15}$' then
		select m.id into v_match
			from public.tbl_matches m
			where m.short_number = v_code::bigint
				and not exists (select 1 from public.tbl_fixtures f where f.match_id = m.id);

		if v_match is null then
			return jsonb_build_object('reason', 'not_found');
		end if;
		return jsonb_build_object('path', '/match/?id=' || v_match);
	end if;

	-- A wallpaper (UV, 27 Nov): W- and its code, for anybody, signed in or not
	-- (a TV). Before the player names, which a W- code would otherwise look like.
	if v_code ~ '^W-[A-Z0-9]{2,8}$' then
		select w.id into v_id from public.tbl_wallpapers w where w.short_code = substr(v_code, 3);
		if v_id is null then
			return jsonb_build_object('reason', 'not_found');
		end if;
		return jsonb_build_object('path', '/sandbox/wallpaper/?w=' || v_id);
	end if;

	v_parts := regexp_match(v_code, '^([TL])-([A-Z0-9]{2,8})(?:-([0-9]{1,9}))?$');
	if v_parts is null then
		if v_code ~ '^[TL]-' or v_code !~ '^[A-Z]+(-[A-Z]+)+(-[0-9]{1,9})?$' then
			return jsonb_build_object('reason', 'invalid');
		end if;

		-- A player's name. Signed out the answer is the same found or not.
		if v_uid is null then
			return jsonb_build_object('reason', 'sign_in');
		end if;

		select p.id into v_id from public.tbl_players p where upper(p.short_code) = v_code;
		if v_id is null then
			return jsonb_build_object('reason', 'no_player');
		end if;
		return jsonb_build_object('path', '/players/?p=' || v_id);
	end if;

	v_kind := v_parts[1];

	if v_kind = 'T' then
		select t.id into v_id from public.tbl_competitions t where t.short_code = v_parts[2] and private.tdc_is_tournament(t.id);
	else
		select l.id into v_id from public.tbl_series l where l.short_code = v_parts[2] and l.called = 'league';
	end if;

	if v_id is null then
		return jsonb_build_object('reason', 'not_found');
	end if;

	-- A match inside it.
	if v_parts[3] is not null then
		if v_kind = 'T' then
			select f.match_id into v_match
				from public.tbl_fixtures f
				join public.tbl_stages st on st.id = f.stage_id
				where st.competition_id = v_id and f.match_number = v_parts[3]::int;
			if v_match is null then
				return jsonb_build_object('reason', 'no_such_match');
			end if;
			return jsonb_build_object('path', '/match/?id=' || v_match);
		end if;

		select f.match_id into v_match
			from public.tbl_fixtures f
			join public.tbl_stages st on st.id = f.stage_id
			join public.tbl_competitions s on s.id = st.competition_id
			where s.series_id = v_id and f.match_number = v_parts[3]::int
			limit 1;
		if v_match is null then
			return jsonb_build_object('reason', 'no_such_match');
		end if;
		return jsonb_build_object('path', '/leagues/card/?m=' || v_match);
	end if;

	if v_kind = 'T' then
		if v_uid is not null then
			v_part_of := private.tdc_can_run_tournament(v_id)
				or private.tdc_competition_rank(v_id) > 0
				or exists (
					select 1 from public.tbl_entries e
					join public.tbl_entities x on x.id = e.entity_id
					where e.competition_id = v_id and coalesce(x.solo_player_id, x.id) = v_me and e.status <> 'withdrawn'
				);
		end if;

		if coalesce(v_part_of, false) then
			return jsonb_build_object('path', '/tournaments/bracket/?t=' || v_id);
		end if;

		select p.is_public into v_shared from public.tbl_posters p where p.competition_id = v_id;
		if not coalesce(v_shared, false) then
			return jsonb_build_object('reason', 'poster_not_shared');
		end if;
		return jsonb_build_object('path', '/tournaments/poster/?t=' || v_id);
	end if;

	-- A league opens its newest season.
	select s.id into v_season
		from public.tbl_competitions s
		where s.series_id = v_id
		order by s.created_at desc, s.id
		limit 1;

	if v_season is null then
		return jsonb_build_object('reason', 'no_season');
	end if;

	return jsonb_build_object('path', '/leagues/season/?s=' || v_season);
end;
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- A player's leagues and tournaments, and the lists
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tdc_my_leagues(p_limit integer DEFAULT 50)
 RETURNS TABLE(league_season_id uuid, league_name text, name text, season_name text, starts_on date, venue_name text, i_run_it boolean, my_team_id uuid, my_team_name text, i_captain boolean, my_status text, confirmed_at timestamp with time zone, ends_on date, discipline text, team_size integer, team_count integer, player_count integer, status text, venues jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with me as (
		select id from public.tbl_players where user_id = (select auth.uid())
	)
	-- A season's name is its calendar season's (both are written together).
	select s.id, l.name, s.name, s.name, s.starts_on, v.name,
		private.tdc_can_run_league(s.id),
		e.team_id, t.name, coalesce(e.is_captain, false), e.status, e.confirmed_at,
		s.ends_on,
		private.tdc_rules_for_league_season(s.id) ->> 'discipline',
		private.tdc_team_size(private.tdc_rules_for_league_season(s.id)),
		(select count(*)::int from public.tbl_entries tc
			join public.tbl_entities x on x.id = tc.entity_id
			where tc.competition_id = s.id and (x.kind = 'team' or tc.status = 'confirmed')),
		private.tdc_league_active_players(s.id),
		private.tdc_season_status(s.status),
		private.tdc_season_venue_list(s.id)
	from public.tbl_competitions s
	join public.tbl_series l on l.id = s.series_id and l.called = 'league'
	left join public.tbl_venues v on v.id = s.venue_id
	left join private.tdc_league_entrant((select id from me)) e
		on e.league_season_id = s.id
	left join lateral private.tdc_team_of(e.team_id) t on true
	where (select id from me) is not null
		and (private.tdc_can_run_league(s.id) or e.league_season_id is not null)
	order by coalesce(s.starts_on, s.created_at::date) desc, s.created_at desc
	limit greatest(1, least(coalesce(p_limit, 50), 200));
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_my_tournaments(p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, name text, format text, status text, status_manual boolean, starts_at timestamp with time zone, venue_name text, entrants integer, i_run_it boolean, poster_open boolean, venues jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with me as (
		select id from public.tbl_players where user_id = (select auth.uid())
	)
	select t.id, t.name, st.format,
		private.tdc_tournament_status(t.id),
		t.status_manual,
		st.starts_at, v.name,
		(select count(*)::integer from public.tbl_entries e
			where e.competition_id = t.id and e.status <> 'withdrawn'),
		private.tdc_can_run_tournament(t.id),
		exists (
			select 1 from public.tbl_posters p
			where p.competition_id = t.id
				and (p.is_public or private.tdc_can_run_tournament(t.id))
		),
		private.tdc_tournament_venue_list(t.id)
	from public.tbl_competitions t
	join public.tbl_series ts on ts.id = t.series_id and ts.called = 'tournament'
	left join public.tbl_stages st on st.competition_id = t.id and st.position = 1
	left join public.tbl_venues v on v.id = t.venue_id
	where (select id from me) is not null
		and (
			private.tdc_can_run_tournament(t.id)
			or exists (
				select 1 from public.tbl_entries e
				join public.tbl_entities x on x.id = e.entity_id
				where e.competition_id = t.id and coalesce(x.solo_player_id, x.id) = (select id from me)
			)
		)
	order by coalesce(st.starts_at, t.created_at) desc
	limit greatest(1, least(coalesce(p_limit, 50), 200));
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_search_leagues(p_query text DEFAULT NULL::text, p_limit integer DEFAULT 25, p_discipline text DEFAULT NULL::text, p_status text DEFAULT NULL::text, p_kind text DEFAULT NULL::text)
 RETURNS TABLE(league_season_id uuid, league_name text, season_name text, starts_on date, venue_name text, entry_mode text, players integer, my_status text, discipline text, team_size integer, status text, ends_on date, venues jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if p_status is not null and p_status not in ('taking_entries', 'running', 'on_break', 'finished') then
		raise exception 'TDC (Error): unknown league status "%".', p_status;
	end if;
	if p_kind is not null and p_kind not in ('team', 'singles') then
		raise exception 'TDC (Error): a league is "team" or "singles", not "%".', p_kind;
	end if;

	return query
	select r.id, r.league_name, r.season_name, r.starts_on, r.venue_name, r.entry_mode,
		r.players, r.my_status, r.discipline, r.team_size, r.status, r.ends_on, r.venues
	from (
		select s.id, l.name as league_name, s.name as season_name, s.starts_on, v.name as venue_name, s.entry_mode,
			private.tdc_league_active_players(s.id) as players,
			(select e.status from private.tdc_league_entrant(
				(select p.id from public.tbl_players p where p.user_id = (select auth.uid()))) e
			 where e.league_season_id = s.id) as my_status,
			private.tdc_rules_for_league_season(s.id) ->> 'discipline' as discipline,
			private.tdc_team_size(private.tdc_rules_for_league_season(s.id)) as team_size,
			private.tdc_season_status(s.status) as status, s.ends_on, l.name as sort_name,
			private.tdc_season_venue_list(s.id) as venues
		from public.tbl_competitions s
		join public.tbl_series l on l.id = s.series_id and l.called = 'league'
		left join public.tbl_venues v on v.id = s.venue_id
		where (select auth.uid()) is not null
			and s.is_listed
			and s.entry_mode <> 'director_only'
			and (
				coalesce(trim(p_query), '') = ''
				or l.name ilike '%' || trim(p_query) || '%'
				or s.name ilike '%' || trim(p_query) || '%'
				or v.name ilike '%' || trim(p_query) || '%'
				or exists (
					select 1 from public.tbl_competition_venues lv
					join public.tbl_venues pv on pv.id = lv.venue_id
					where lv.competition_id = s.id and pv.name ilike '%' || trim(p_query) || '%'
				)
			)
			and (p_status is null or private.tdc_season_status(s.status) = p_status)
	) r
	where (p_discipline is null or r.discipline = p_discipline)
		and (p_kind is null
			or (p_kind = 'team' and r.team_size >= 2)
			or (p_kind = 'singles' and r.team_size = 1))
	order by r.starts_on desc nulls last, r.sort_name
	limit greatest(1, least(coalesce(p_limit, 25), 100));
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_venue_competitions(p_venue_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select jsonb_build_object(
		'leagues', coalesce((
			select jsonb_agg(jsonb_build_object(
				'league_season_id', s.id,
				'league_name', l.name,
				'picture_path', l.picture_path,
				'season_name', s.name,
				'status', private.tdc_season_status(s.status),
				'starts_on', s.starts_on,
				'ends_on', s.ends_on,
				'discipline', private.tdc_rules_for_league_season(s.id) ->> 'discipline',
				'team_size', private.tdc_team_size(private.tdc_rules_for_league_season(s.id)),
				'players', private.tdc_league_active_players(s.id)
			) order by s.starts_on desc nulls last, l.name)
			from public.tbl_competitions s
			join public.tbl_series l on l.id = s.series_id and l.called = 'league'
			where s.is_listed
				and (
					s.venue_id = p_venue_id
					or exists (select 1 from public.tbl_competition_venues lv
						where lv.competition_id = s.id and lv.venue_id = p_venue_id)
					or exists (select 1 from public.tbl_fixtures f
						join public.tbl_stages st on st.id = f.stage_id
						where st.competition_id = s.id and f.venue_id = p_venue_id)
				)
		), '[]'::jsonb),
		'tournaments', coalesce((
			select jsonb_agg(jsonb_build_object(
				'id', t.id,
				'name', t.name,
				'format', st.format,
				'status', private.tdc_tournament_status(t.id),
				'starts_at', st.starts_at,
				'entrants', (select count(*)::integer from public.tbl_entries e
					where e.competition_id = t.id and e.status <> 'withdrawn'),
				'max_entrants', t.max_entries,
				'poster_open', exists (select 1 from public.tbl_posters p
					where p.competition_id = t.id and p.is_public)
			) order by st.starts_at desc nulls last, t.name)
			from public.tbl_competitions t
			join public.tbl_series ts on ts.id = t.series_id and ts.called = 'tournament'
			left join public.tbl_stages st on st.competition_id = t.id and st.position = 1
			where t.is_listed
				and (
					t.venue_id = p_venue_id
					or exists (select 1 from public.tbl_competition_venues tv
						where tv.competition_id = t.id and tv.venue_id = p_venue_id)
				)
		), '[]'::jsonb)
	)
	from public.tbl_venues v
	where v.id = p_venue_id
		and (v.active or private.tdc_has_venue_role(v.id, array['owner', 'admin', 'staff']));
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- A player's matches, the home page, the feed
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tdc_my_matches(p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, played_at timestamp with time zone, status text, sanctioned boolean, my_side text, opponent text, my_frames integer, their_frames integer, frames_played integer, win_condition text, target integer, discipline text, card_state jsonb, needs_me boolean, refereeing boolean, team_match boolean, card_role text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with me as (
		select p.id from public.tbl_players p where p.user_id = (select auth.uid())
	),
	mine as (
		select m.id as match_id,
			case when m.home_player_id = (select id from me) then 'home' else 'away' end as side
		from public.tbl_matches m
		where (select id from me) is not null
			and ((select id from me) in (m.home_player_id, m.away_player_id))
		-- Doubles (20261119124608): any seat, before a frame is played too.
		union
		select m.id, case s.entity_id when m.home_entity_id then 'home' else 'away' end
		from public.tbl_members s
		join public.tbl_entities pr on pr.id = s.entity_id and pr.kind = 'pair' and not pr.saved
		join public.tbl_matches m on s.entity_id in (m.home_entity_id, m.away_entity_id)
		where s.player_id = (select id from me)
		union
		select f.match_id, fp.side
		from public.tbl_frame_participants fp
		join public.tbl_frames f on f.id = fp.frame_id
		where fp.player_id = (select id from me)
		-- Match referee (20261024162559).
		union
		select m.id, 'ref'
		from public.tbl_matches m
		where (select id from me) is not null
			and m.referee_player_id = (select id from me)
	),
	one_side as (
		-- Match referee (20261024162559): a referee reads the score home first.
		select match_id,
			case when min(side) = 'ref' then 'home' else min(side) end as side,
			min(side) = 'ref' as refereeing
		from mine group by match_id
	),
	-- A team match's role for the caller (20261029140544).
	roles as (
		select s.match_id,
			case
				when private.tdc_can_run_league(private.tdc_league_season_of_match(s.match_id)) then 'director'
				when private.tdc_league_match_side(s.match_id) is not null then 'captain'
			end as card_role,
			private.tdc_league_match_side(s.match_id) as captain_side
		from one_side s
		join public.tbl_matches m on m.id = s.match_id
		where m.home_side_kind = 'team' and m.away_side_kind = 'team'
	)
	select
		m.id,
		coalesce(m.started_at, m.scheduled_at, m.created_at),
		m.status,
		m.sanctioned,
		s.side,
		case
			-- Match referee (20261024162559).
			-- Doubles (20261119124608): "Alice & Bob" in place of seat 1's name.
			when s.refereeing then
				(case when m.home_side_kind = 'team' then coalesce(ht.name, 'Team') else coalesce(private.tdc_doubles_side_name(m.id, 'home'), hp.display_name, 'TDC (Error)') end)
				|| ' : '
				|| (case when m.away_side_kind = 'team' then coalesce(awt.name, 'Team') else coalesce(private.tdc_doubles_side_name(m.id, 'away'), ap.display_name, 'TDC (Error)') end)
			when s.side = 'home' then
				case when m.away_side_kind = 'team' then coalesce(awt.name, 'Team') else coalesce(private.tdc_doubles_side_name(m.id, 'away'), ap.display_name, 'TDC (Error)') end
			else
				case when m.home_side_kind = 'team' then coalesce(ht.name, 'Team') else coalesce(private.tdc_doubles_side_name(m.id, 'home'), hp.display_name, 'TDC (Error)') end
		end,
		(select case when s.side = 'home' then ms.home_score else ms.away_score end from private.tdc_match_score(m.id) ms)::integer,
		(select case when s.side = 'home' then ms.away_score else ms.home_score end from private.tdc_match_score(m.id) ms)::integer,
		(select count(*) from public.tbl_frames f where f.match_id = m.id)::integer,
		m.rules->>'win_condition_type',
		(m.rules->>'win_condition_target')::integer,
		m.rules->>'discipline',
		private.tdc_card_state(m.id),
		-- Somebody else submitted and is waiting on me.
		case
			-- A team card (20261029140544): a signature this person gives.
			when r.match_id is not null then
				coalesce(private.tdc_card_state(m.id)->>'state' = 'awaiting'
					and (r.card_role = 'director'
						or private.tdc_card_state(m.id)->>'waiting_on' in (r.captain_side, 'both')), false)
			else
		(not s.refereeing
			and private.tdc_card_state(m.id)->>'state' = 'awaiting'
			and (private.tdc_card_state(m.id)->>'submitted_by')::uuid
				is distinct from (select id from me)
			-- Doubles (20261119124608): nor my partner; the other side answers.
			and private.tdc_side_of_player(m.id, (private.tdc_card_state(m.id)->>'submitted_by')::uuid)
				is distinct from s.side)
		end,
		s.refereeing,
		r.match_id is not null,
		r.card_role
	from one_side s
	join public.tbl_matches m on m.id = s.match_id
	left join public.tbl_players hp on hp.id = m.home_player_id
	left join public.tbl_players ap on ap.id = m.away_player_id
	left join lateral private.tdc_team_of(m.home_team_id) ht on true
	left join lateral private.tdc_team_of(m.away_team_id) awt on true
	left join roles r on r.match_id = m.id
	order by coalesce(m.started_at, m.scheduled_at, m.created_at) desc
	limit greatest(1, least(coalesce(p_limit, 50), 200));
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_my_live_matches(p_league_season_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select coalesce((
		select jsonb_agg(x.j order by x.rank, x.at desc)
		from (
			select jsonb_build_object(
				'id', c.id,
				'team_match', c.team_match,
				'state', c.state,
				'opponent', case when c.team_match then coalesce(ot.name, 'Team')
					-- Doubles (20261119124608): "Carol & Dan".
					else coalesce(private.tdc_doubles_side_name(c.id, case when c.my_side = 'home' then 'away' else 'home' end),
						op.display_name, 'TDC (Error)') end,
				'opponent_kind', case when c.team_match then 'team' else 'player' end,
				'opponent_picture', case when c.team_match then ot.picture_path else op.avatar_path end,
				'my_frames', (select case when c.my_side = 'home' then ms.home_score else ms.away_score end from private.tdc_match_score(c.id) ms)::integer,
				'their_frames', (select case when c.my_side = 'home' then ms.away_score else ms.home_score end from private.tdc_match_score(c.id) ms)::integer,
				'competition', coalesce(
					(select l.name from public.tbl_competitions ls
						join public.tbl_series l on l.id = ls.series_id
						where ls.id = private.tdc_league_season_of_match(c.id)),
					(select t.name from public.tbl_competitions t
						where t.id = private.tdc_match_competition(c.id)))
			) as j,
			case when c.state = 'playing' then 0 else 1 end as rank,
			c.at
			from (
				-- A team night for a team I play for
				select m.id, true as team_match,
					case when m.home_team_id = e.team_id then 'home' else 'away' end as my_side,
					case when m.status = 'in_progress'
						or (select count(*) from public.tbl_league_match_sides sd
							where sd.match_id = m.id and sd.locked_at is not null) >= 2
						then 'playing' else 'lineups' end as state,
					coalesce(m.started_at, m.scheduled_at, m.created_at) as at,
					m.home_team_id, m.away_team_id, m.home_player_id, m.away_player_id
				from public.tbl_matches m
				join private.tdc_league_entrant((select p.id from public.tbl_players p where p.user_id = (select auth.uid()))) e
					on e.team_id in (m.home_team_id, m.away_team_id)
					and e.status = 'active'
				where m.home_side_kind = 'team' and m.away_side_kind = 'team'
					and m.status in ('scheduled', 'in_progress')
					-- Only while it is on the schedule (UV, 18 Nov).
					and private.tdc_league_season_of_match(m.id) is not null
				union all
				-- A singles match I am playing
				-- (or a doubles match, any seat: 20261119124608)
				select m.id, false,
					private.tdc_side_of_player(m.id, me.id),
					'playing',
					coalesce(m.started_at, m.scheduled_at, m.created_at),
					m.home_team_id, m.away_team_id, m.home_player_id, m.away_player_id
				from public.tbl_matches m
				join public.tbl_players me on me.user_id = (select auth.uid())
					and private.tdc_side_of_player(m.id, me.id) is not null
				where m.home_side_kind = 'player' and m.away_side_kind = 'player'
					and m.status = 'in_progress'
			) c
			left join lateral private.tdc_team_of(
				case when c.my_side = 'home' then c.away_team_id else c.home_team_id end) ot on true
			left join public.tbl_players op
				on op.id = case when c.my_side = 'home' then c.away_player_id else c.home_player_id end
			-- On a league's page, that league's nights only (UV, 18 Nov)
			where p_league_season_id is null
				or private.tdc_league_season_of_match(c.id) = p_league_season_id
			order by rank, c.at desc
			limit 3
		) x
	), '[]'::jsonb);
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_home_cards()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if (select auth.uid()) is null then
		return jsonb_build_object(
			'signed_in', false,
			'leagues', coalesce((
				select jsonb_agg(x.j order by x.rank, x.starts_on desc nulls last, x.name)
				from (
					select jsonb_build_object(
						'league_season_id', s.id,
						'name', l.name,
						'picture_path', l.picture_path,
						'status', private.tdc_season_status(s.status)
					) as j,
					case private.tdc_season_status(s.status) when 'running' then 0 when 'taking_entries' then 1
						when 'on_break' then 2 else 3 end as rank,
					s.starts_on, l.name
					from public.tbl_competitions s
					join public.tbl_series l on l.id = s.series_id and l.called = 'league'
					where s.is_listed
					order by rank, s.starts_on desc nulls last, l.name
					limit 6
				) x
			), '[]'::jsonb),
			'tournaments', coalesce((
				select jsonb_agg(x.j order by x.rank, x.starts_at desc nulls last, x.name)
				from (
					select jsonb_build_object(
						'id', t.id,
						'name', t.name,
						'status', st.status,
						'poster_open', true
					) as j,
					case st.status when 'in_progress' then 0 when 'open' then 1
						when 'draft' then 2 else 3 end as rank,
					sg.starts_at, t.name
					from public.tbl_competitions t
					join public.tbl_series ts on ts.id = t.series_id and ts.called = 'tournament'
					left join public.tbl_stages sg on sg.competition_id = t.id and sg.position = 1
					cross join lateral (select private.tdc_tournament_status(t.id) as status) st
					where t.is_listed
						and exists (select 1 from public.tbl_posters p
							where p.competition_id = t.id and p.is_public)
					order by rank, sg.starts_at desc nulls last, t.name
					limit 6
				) x
			), '[]'::jsonb),
			'matches', '[]'::jsonb,
			'live', '[]'::jsonb
		);
	end if;

	return jsonb_build_object(
		'signed_in', true,
		'leagues', coalesce((
			select jsonb_agg(x.j order by x.rank, x.starts_on desc nulls last, x.name)
			from (
				select jsonb_build_object(
					'league_season_id', m.league_season_id,
					'name', m.league_name,
					'picture_path', l.picture_path,
					'status', m.status,
					'i_run_it', m.i_run_it
				) as j,
				case m.status when 'running' then 0 when 'taking_entries' then 1
					when 'on_break' then 2 else 3 end as rank,
				m.starts_on, m.league_name as name
				from public.tdc_my_leagues(200) m
				join public.tbl_competitions s on s.id = m.league_season_id
				join public.tbl_series l on l.id = s.series_id
				order by rank, m.starts_on desc nulls last, m.league_name
				limit 6
			) x
		), '[]'::jsonb),
		'tournaments', coalesce((
			select jsonb_agg(x.j order by x.rank, x.starts_at desc nulls last, x.name)
			from (
				select jsonb_build_object(
					'id', t.id,
					'name', t.name,
					'status', t.status,
					'poster_open', t.poster_open
				) as j,
				case t.status when 'in_progress' then 0 when 'open' then 1
					when 'draft' then 2 else 3 end as rank,
				t.starts_at, t.name
				from public.tdc_my_tournaments(200) t
				order by rank, t.starts_at desc nulls last, t.name
				limit 6
			) x
		), '[]'::jsonb),
		'matches', coalesce((
			select jsonb_agg(x.j order by x.rank, x.played_at desc)
			from (
				select jsonb_build_object(
					'id', mm.id,
					'status', mm.status,
					'card_state', mm.card_state ->> 'state',
					'team_match', mm.team_match,
					'opponent', mm.opponent,
					'opponent_kind', k.kind,
					'opponent_picture', case when k.kind = 'team' then ot.picture_path else op.avatar_path end,
					'my_frames', mm.my_frames,
					'their_frames', mm.their_frames,
					'played_at', mm.played_at,
					-- What kind of match, for its badge (UV, 16 Nov; migration home_cards_match_kind)
					'kind', case
						when private.tdc_league_season_of_match(mm.id) is not null then 'league'
						when private.tdc_match_competition(mm.id) is not null then 'tournament'
						else 'social'
					end
				) as j,
				case when mm.status = 'in_progress' then 0 else 1 end as rank,
				mm.played_at
				from public.tdc_my_matches(200) mm
				join public.tbl_matches m on m.id = mm.id
				cross join lateral (select case when mm.my_side = 'home' then m.away_side_kind
					else m.home_side_kind end as kind) k
				left join public.tbl_players op
					on op.id = case when mm.my_side = 'home' then m.away_player_id else m.home_player_id end
				left join lateral private.tdc_team_of(
					case when mm.my_side = 'home' then m.away_team_id else m.home_team_id end) ot on true
				where not mm.refereeing
				order by rank, mm.played_at desc
				limit 5
			) x
		), '[]'::jsonb),
		-- The live match card (UV, 18 Nov): one function, shared with the league page
		-- (migration my_live_matches)
		'live', public.tdc_my_live_matches(null)
	);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_my_active()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with me as (
		select id from public.tbl_players where user_id = (select auth.uid())
	),
	active as (
		select m.* from public.tbl_matches m
		where m.status in ('scheduled', 'in_progress')
			-- A team night only while it is on the schedule (UV, 18 Nov).
			and (not (m.home_side_kind = 'team' and m.away_side_kind = 'team')
				or private.tdc_league_season_of_match(m.id) is not null)
	),
	mine as (
		select a.id as match_id,
			case when a.home_player_id = (select id from me) then 'home' else 'away' end as side
		from active a
		where (select id from me) in (a.home_player_id, a.away_player_id)
		-- Doubles (20261119124608): any seat, before a frame is played too.
		union
		select a.id, case s.entity_id when a.home_entity_id then 'home' else 'away' end
		from public.tbl_members s
		join public.tbl_entities pr on pr.id = s.entity_id and pr.kind = 'pair' and not pr.saved
		join active a on s.entity_id in (a.home_entity_id, a.away_entity_id)
		where s.player_id = (select id from me)
		union
		select a.id, fp.side
		from public.tbl_frame_participants fp
		join public.tbl_frames f on f.id = fp.frame_id
		join active a on a.id = f.match_id
		where fp.player_id = (select id from me)
		union
		select a.id, q.side
		from public.tbl_league_match_squad q
		join active a on a.id = q.match_id
		where q.player_id = (select id from me)
		union
		select a.id, case when e.team_id = a.home_team_id then 'home' else 'away' end
		from private.tdc_league_entrant((select id from me)) e
		join active a on e.team_id in (a.home_team_id, a.away_team_id)
		where e.status = 'active'
		union
		select a.id, 'ref'
		from active a
		where a.referee_player_id = (select id from me)
	),
	one_side as (
		-- As tdc_my_matches: a referee reads the score home first.
		select match_id,
			case when min(side) = 'ref' then 'home' else min(side) end as side,
			min(side) = 'ref' as refereeing
		from mine group by match_id
	),
	base as (
		select m.*, s.side, s.refereeing,
			m.home_side_kind = 'team' and m.away_side_kind = 'team' as team_match,
			coalesce(m.started_at, m.scheduled_at, m.created_at) as played_at,
			private.tdc_card_state(m.id) as card,
			case when m.home_side_kind = 'team' and m.away_side_kind = 'team'
				then private.tdc_league_match_side(m.id) end as captain_side,
			case when m.home_side_kind = 'team' and m.away_side_kind = 'team'
				then private.tdc_can_run_league(private.tdc_league_season_of_match(m.id))
				else false end as director
		from one_side s
		join public.tbl_matches m on m.id = s.match_id
	),
	flagged as (
		select r.*,
			coalesce(r.captain_side is not null and not exists (
				select 1 from public.tbl_league_match_sides ms
				where ms.match_id = r.id and ms.side = r.captain_side and ms.locked_at is not null
			), false) as set_lineup
		from base r
	),
	needs as (
		select f.*,
			case
				when f.team_match then
					f.set_lineup
					or coalesce(f.card->>'state' = 'awaiting'
						and (f.director or f.card->>'waiting_on' in (f.captain_side, 'both')), false)
				else
					coalesce(not f.refereeing
						and f.card->>'state' = 'awaiting'
						and (f.card->>'submitted_by')::uuid is distinct from (select id from me)
						-- Doubles (20261119124608): nor my partner; the other side answers.
						and private.tdc_side_of_player(f.id, (f.card->>'submitted_by')::uuid) is distinct from f.side, false)
			end as needs_me
		from flagged f
	)
	select jsonb_build_object(
		'matches', coalesce((
			select jsonb_agg(jsonb_build_object(
				'id', n.id,
				'status', n.status,
				'team_match', n.team_match,
				'opponent', case
					-- Doubles (20261119124608): "Alice & Bob" in place of seat 1's name.
					when n.refereeing then
						(case when n.home_side_kind = 'team' then coalesce(ht.name, 'Team') else coalesce(private.tdc_doubles_side_name(n.id, 'home'), hp.display_name, 'TDC (Error)') end)
						|| ' : '
						|| (case when n.away_side_kind = 'team' then coalesce(awt.name, 'Team') else coalesce(private.tdc_doubles_side_name(n.id, 'away'), ap.display_name, 'TDC (Error)') end)
					when n.side = 'home' then
						case when n.away_side_kind = 'team' then coalesce(awt.name, 'Team') else coalesce(private.tdc_doubles_side_name(n.id, 'away'), ap.display_name, 'TDC (Error)') end
					else
						case when n.home_side_kind = 'team' then coalesce(ht.name, 'Team') else coalesce(private.tdc_doubles_side_name(n.id, 'home'), hp.display_name, 'TDC (Error)') end
				end,
				'my_frames', (select case when n.side = 'home' then ms.home_score else ms.away_score end from private.tdc_match_score(n.id) ms),
				'their_frames', (select case when n.side = 'home' then ms.away_score else ms.home_score end from private.tdc_match_score(n.id) ms),
				'played_at', n.played_at,
				'win_condition', n.rules->>'win_condition_type',
				'target', (n.rules->>'win_condition_target')::integer,
				'card_state', n.card->>'state',
				'needs_me', n.needs_me,
				'set_lineup', n.set_lineup,
				'refereeing', n.refereeing
			)
			-- Needs you first, then what is being played, newest first, then
			-- what is to come, soonest first.
			order by n.needs_me desc, n.status = 'in_progress' desc,
				case when n.status = 'in_progress' then n.played_at end desc,
				n.played_at asc)
			from needs n
			left join public.tbl_players hp on hp.id = n.home_player_id
			left join public.tbl_players ap on ap.id = n.away_player_id
			left join lateral private.tdc_team_of(n.home_team_id) ht on true
			left join lateral private.tdc_team_of(n.away_team_id) awt on true
		), '[]'::jsonb),
		'leagues', coalesce((
			select jsonb_agg(jsonb_build_object(
				'league_season_id', l.league_season_id,
				'league_name', l.league_name,
				'season_name', l.season_name,
				'status', l.status,
				'i_run_it', l.i_run_it,
				'my_team_name', l.my_team_name,
				'i_captain', l.i_captain,
				'team_size', l.team_size,
				'my_status', l.my_status,
				'confirmed_at', l.confirmed_at
			) order by l.ordinality)
			from public.tdc_my_leagues(200) with ordinality as l
			where l.status <> 'finished'
				and (l.i_run_it or l.my_status is distinct from 'withdrawn')
		), '[]'::jsonb),
		'tournaments', coalesce((
			select jsonb_agg(jsonb_build_object(
				'id', t.id,
				'name', t.name,
				'status', t.status,
				'starts_at', t.starts_at,
				'entrants', t.entrants,
				'i_run_it', t.i_run_it,
				'poster_open', t.poster_open
			) order by t.ordinality)
			from public.tdc_my_tournaments(200) with ordinality as t
			where t.status in ('draft', 'open', 'in_progress')
				and (t.i_run_it or exists (
					select 1 from public.tbl_entries e
					join public.tbl_entities x on x.id = e.entity_id
					where e.competition_id = t.id
						and coalesce(x.solo_player_id, x.id) = (select id from me)
						and e.status <> 'withdrawn'
				))
		), '[]'::jsonb)
	);
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_my_feed(p_limit integer DEFAULT 10)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with me as (
		select id from public.tbl_players where user_id = (select auth.uid())
	),
	followed as (
		select f.followed_id as id
		from public.tbl_player_follows f
		where f.follower_id = (select id from me)
	),
	seen as (
		select m.id as match_id, m.home_player_id as player_id, 'home' as side
		from public.tbl_matches m
		where m.home_player_id in (select id from followed)
		union
		select m.id, m.away_player_id, 'away'
		from public.tbl_matches m
		where m.away_player_id in (select id from followed)
		union
		select f.match_id, fp.player_id, fp.side
		from public.tbl_frame_participants fp
		join public.tbl_frames f on f.id = fp.frame_id
		where fp.player_id in (select id from followed)
	),
	counted as (
		select m.*,
			m.home_side_kind = 'team' and m.away_side_kind = 'team' as team_match,
			coalesce(m.started_at, m.scheduled_at, m.created_at) as played_at,
			(select ms.home_score from private.tdc_match_score(m.id) ms) as home_frames,
			(select ms.away_score from private.tdc_match_score(m.id) ms) as away_frames
		from public.tbl_matches m
		where m.status in ('in_progress', 'complete')
			and m.id in (select match_id from seen)
	),
	judged as (
		select c.*,
			case
				when c.status = 'complete' then true
				when c.team_match then
					private.tdc_card_state(c.id)->>'state' in ('awaiting', 'agreed', 'approved', 'disputed')
					or (exists (select 1 from public.tbl_frames f where f.match_id = c.id)
						and not exists (select 1 from public.tbl_frames f where f.match_id = c.id and f.status not in ('complete', 'abandoned')))
				when c.rules->>'win_condition_type' = 'race_to'
					and greatest(c.home_frames, c.away_frames) >= (c.rules->>'win_condition_target')::integer then true
				when c.rules->>'win_condition_type' = 'best_of'
					and greatest(c.home_frames, c.away_frames) > (c.rules->>'win_condition_target')::integer / 2 then true
				else private.tdc_card_state(c.id)->>'state' in ('awaiting', 'agreed', 'approved', 'disputed')
			end as finished
		from counted c
	),
	shown as (
		select * from judged
		order by finished, played_at desc, id
		limit greatest(1, least(coalesce(p_limit, 10), 200)) + 1
	)
	select jsonb_build_object(
		'follows', exists (select 1 from followed),
		'more', (select count(*) from shown) > greatest(1, least(coalesce(p_limit, 10), 200)),
		'rows', coalesce((
			select jsonb_agg(jsonb_build_object(
				'id', s.id,
				'team_match', s.team_match,
				'finished', s.finished,
				-- Doubles (20261119124608): "Alice & Bob" in place of seat 1's name.
				'home', case when s.home_side_kind = 'team' then coalesce(ht.name, 'Team') else coalesce(private.tdc_doubles_side_name(s.id, 'home'), hp.display_name, 'TDC (Error)') end,
				'away', case when s.away_side_kind = 'team' then coalesce(awt.name, 'Team') else coalesce(private.tdc_doubles_side_name(s.id, 'away'), ap.display_name, 'TDC (Error)') end,
				'home_frames', s.home_frames,
				'away_frames', s.away_frames,
				'played_at', s.played_at,
				'win_condition', s.rules->>'win_condition_type',
				'target', (s.rules->>'win_condition_target')::integer,
				'competition', coalesce(lg.name, tn.name),
				'players', who.names,
				'avatar_path', who.avatar_path,
				'team_picture', case when who.side = 'home' then ht.picture_path else awt.picture_path end
			) order by s.finished, s.played_at desc, s.id)
			from (
				select * from shown
				order by finished, played_at desc, id
				limit greatest(1, least(coalesce(p_limit, 10), 200))
			) s
			cross join lateral (
				select jsonb_agg(x.display_name order by x.display_name) as names,
					(array_agg(x.avatar_path order by x.display_name))[1] as avatar_path,
					(array_agg(x.side order by x.display_name))[1] as side
				from (
					select p.display_name, p.avatar_path, min(e.side) as side
					from seen e
					join public.tbl_players p on p.id = e.player_id
					where e.match_id = s.id
					group by p.id, p.display_name, p.avatar_path
				) x
			) who
			left join public.tbl_players hp on hp.id = s.home_player_id
			left join public.tbl_players ap on ap.id = s.away_player_id
			left join lateral private.tdc_team_of(s.home_team_id) ht on true
			left join lateral private.tdc_team_of(s.away_team_id) awt on true
			left join lateral (select private.tdc_league_season_of_match(s.id) as league_season_id) lf on true
			left join public.tbl_competitions ls on ls.id = lf.league_season_id
			left join public.tbl_series lg on lg.id = ls.series_id
			left join lateral (select private.tdc_match_competition(s.id) as tournament_id) tf on true
			left join public.tbl_competitions tn on tn.id = tf.tournament_id
		), '[]'::jsonb)
	);
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- The profile and head to head
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tdc_head_to_head(p_player_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me uuid;
	v_out jsonb;
begin
	if (select auth.uid()) is null then
		raise exception 'Sign in to compare yourself with a player.';
	end if;
	if not exists (select 1 from public.tbl_players p where p.id = p_player_id) then
		raise exception 'No player with that id. Check the link.';
	end if;
	select p.id into v_me from public.tbl_players p where p.user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): this account has no player record.';
	end if;
	if v_me = p_player_id then
		return jsonb_build_object('me', v_me, 'same', true, 'meetings', '[]'::jsonb);
	end if;

	with met as (
		-- Frames the two played on opposite sides.
		select f.match_id, f.frame_no,
			coalesce(f.ended_at, f.started_at, coalesce(m.started_at, m.scheduled_at, m.created_at)) as at,
			coalesce(m.started_at, m.scheduled_at, m.created_at) as played_at,
			coalesce(f.winner_side = a.side, false) as won,
			case when f.break_side is null then null else f.break_side = a.side end as broke
		from public.tbl_frame_participants a
		join public.tbl_frame_participants b on b.frame_id = a.frame_id and b.side <> a.side
		join public.tbl_frames f on f.id = a.frame_id and f.status = 'complete'
		join public.tbl_matches m on m.id = f.match_id and m.status = 'complete'
		where a.player_id = v_me and b.player_id = p_player_id
			-- Doubles is not a meeting of the two (UV, 19 Nov; 20261119124608).
			and not exists (select 1 from public.tbl_entities d
				join public.tbl_members ds on ds.entity_id = d.id
				where d.id in (m.home_entity_id, m.away_entity_id) and d.kind = 'pair' and not d.saved)
	)
	select jsonb_build_object(
		'me', v_me,
		'same', false,
		'meetings', coalesce((
			select jsonb_agg(jsonb_build_object(
				'match_id', g.match_id,
				'played_at', g.played_at,
				'kind', case when lf.league_season_id is not null then 'league'
					when tf.tournament_id is not null then 'tournament' else 'social' end,
				'competition', coalesce(lg.name, tn.name),
				'team_match', mm.home_side_kind = 'team' and mm.away_side_kind = 'team',
				'home_team', ht.name,
				'away_team', awt.name,
				'mine', g.mine,
				'theirs', g.theirs,
				'frames', g.frames
			) order by g.played_at desc)
			from (
				select met.match_id, min(met.played_at) as played_at,
					count(*) filter (where met.won)::integer as mine,
					count(*) filter (where not met.won)::integer as theirs,
					jsonb_agg(jsonb_build_object('frame_no', met.frame_no, 'at', met.at, 'won', met.won, 'broke', met.broke)
						order by met.frame_no) as frames
				from met
				group by met.match_id
			) g
			join public.tbl_matches mm on mm.id = g.match_id
			left join lateral private.tdc_team_of(mm.home_team_id) ht on true
			left join lateral private.tdc_team_of(mm.away_team_id) awt on true
			left join lateral (select private.tdc_league_season_of_match(g.match_id) as league_season_id) lf on true
			left join public.tbl_competitions ls on ls.id = lf.league_season_id
			left join public.tbl_series lg on lg.id = ls.series_id
			left join lateral (select private.tdc_match_competition(g.match_id) as tournament_id) tf on true
			left join public.tbl_competitions tn on tn.id = tf.tournament_id
		), '[]'::jsonb)
	) into v_out;

	return v_out;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_player_profile(p_player_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me uuid;
	v_out jsonb;
begin
	if (select auth.uid()) is null then
		raise exception 'Sign in to see a player''s profile.';
	end if;
	if not exists (select 1 from public.tbl_players p where p.id = p_player_id) then
		raise exception 'No player with that id. Check the link.';
	end if;
	select p.id into v_me from public.tbl_players p where p.user_id = (select auth.uid());

	with in_match as (
		-- The side of the frames they are in, as tdc_my_matches reads it; a
		-- singles match naming them; a team night's squad (never the order).
		select x.match_id, min(x.side) as side
		from (
			select f.match_id, fp.side
			from public.tbl_frame_participants fp
			join public.tbl_frames f on f.id = fp.frame_id
			where fp.player_id = p_player_id
			union all
			select m.id, case when m.home_player_id = p_player_id then 'home' else 'away' end
			from public.tbl_matches m
			where p_player_id in (m.home_player_id, m.away_player_id)
			-- Doubles (20261119124608): any seat, before a frame is played too.
			union all
			select m.id, case s.entity_id when m.home_entity_id then 'home' else 'away' end
			from public.tbl_members s
			join public.tbl_entities pr on pr.id = s.entity_id and pr.kind = 'pair' and not pr.saved
			join public.tbl_matches m on s.entity_id in (m.home_entity_id, m.away_entity_id)
			where s.player_id = p_player_id
			union all
			select q.match_id, q.side
			from public.tbl_league_match_squad q
			where q.player_id = p_player_id
		) x
		group by x.match_id
	),
	counted as (
		select m.id, m.home_side_kind, m.away_side_kind, m.home_player_id, m.away_player_id,
			m.home_team_id, m.away_team_id, m.rules, m.status, s.side,
			-- Doubles (20261119124608): listed, never counted in singles numbers (UV, 19 Nov).
			exists (select 1 from public.tbl_entities d
				join public.tbl_members ds on ds.entity_id = d.id
				where d.id in (m.home_entity_id, m.away_entity_id) and d.kind = 'pair' and not d.saved) as doubles,
			coalesce(m.started_at, m.scheduled_at, m.created_at) as played_at,
			(select case when s.side = 'home' then ms.home_score else ms.away_score end from private.tdc_match_score(m.id) ms)::integer as mine,
			(select case when s.side = 'home' then ms.away_score else ms.home_score end from private.tdc_match_score(m.id) ms)::integer as theirs
		from in_match s
		join public.tbl_matches m on m.id = s.match_id
	)
	select jsonb_build_object(
		'player', (
			select jsonb_build_object(
				'player_id', p.id,
				'display_name', p.display_name,
				'full_name', nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
				'surname', nullif(trim(p.last_name), ''),
				'avatar_path', p.avatar_path,
				'since', p.created_at,
				'verified', exists (
					select 1 from public.tbl_player_identifiers i
					join public.tbl_identifier_verifications v on v.identifier_id = i.id
					where i.player_id = p.id and v.revoked_at is null),
				'is_me', p.id is not distinct from v_me
			)
			from public.tbl_players p where p.id = p_player_id
		),
		'matches', coalesce((
			select jsonb_agg(jsonb_build_object(
				'match_id', c.id,
				'status', c.status,
				'played_at', c.played_at,
				'kind', case when lf.league_season_id is not null then 'league'
					when tf.tournament_id is not null then 'tournament' else 'social' end,
				'competition', coalesce(lg.name, tn.name),
				'league_season_id', lf.league_season_id,
				'discipline', c.rules ->> 'discipline',
				'team_match', c.home_side_kind = 'team' and c.away_side_kind = 'team',
				'my_side', c.side,
				'my_team', mt.name,
				'opponent', case when op_kind = 'team' then coalesce(ot.name, 'Team')
					else coalesce(private.tdc_doubles_side_name(c.id, case when c.side = 'home' then 'away' else 'home' end),
						op.display_name, 'TDC (Error)') end,
				-- Doubles (20261119124608): the flag the page counts by, and the
				-- partner(s), "Bob" (every other seat of their side, in order).
				'doubles', c.doubles,
				'partner', case when c.doubles then (
					select string_agg(coalesce(pp.display_name, 'TDC (Error)'), ' & ' order by sp.seat)
					from public.tbl_matches sm
					join public.tbl_entities pr
						on pr.id = case c.side when 'home' then sm.home_entity_id else sm.away_entity_id end
						and pr.kind = 'pair' and not pr.saved
					join public.tbl_members sp on sp.entity_id = pr.id
					left join public.tbl_players pp on pp.id = sp.player_id
					where sm.id = c.id and sp.player_id <> p_player_id) end,
				'opponent_player_id', op.id,
				'opponent_avatar', case when op_kind = 'team' then null else op.avatar_path end,
				'opponent_team_id', ot.id,
				'opponent_team_picture', ot.picture_path,
				'mine', c.mine,
				'theirs', c.theirs,
				'venues', private.tdc_match_venue_list(c.id)
			) order by c.played_at desc)
			from counted c
			cross join lateral (select case when c.side = 'home' then c.away_side_kind else c.home_side_kind end as op_kind) k
			left join public.tbl_players op
				on op.id = case when c.side = 'home' then c.away_player_id else c.home_player_id end
			left join lateral private.tdc_team_of(
				case when c.side = 'home' then c.away_team_id else c.home_team_id end) ot on true
			left join lateral private.tdc_team_of(
				case when c.side = 'home' then c.home_team_id else c.away_team_id end) mt on true
			left join lateral (select private.tdc_league_season_of_match(c.id) as league_season_id) lf on true
			left join public.tbl_competitions ls on ls.id = lf.league_season_id
			left join public.tbl_series lg on lg.id = ls.series_id
			left join lateral (select private.tdc_match_competition(c.id) as tournament_id) tf on true
			left join public.tbl_competitions tn on tn.id = tf.tournament_id
		), '[]'::jsonb),
		'frames', coalesce((
			select jsonb_agg(jsonb_build_object(
				'match_id', f.match_id,
				'frame_no', f.frame_no,
				'at', coalesce(f.ended_at, f.started_at, c.played_at),
				'won', coalesce(f.winner_side = fp.side, false),
				'broke', case when f.break_side is null then null else f.break_side = fp.side end,
				'result_event', f.result_event,
				'break_outcome', f.break_outcome,
				-- The player across the table in this frame (UV, 20 Nov), by name, for the
				-- form's rows; a team night's frame names the individual, not their team.
				'opponent', (select q.display_name from public.tbl_frame_participants x
					join public.tbl_players q on q.id = x.player_id
					where x.frame_id = f.id and x.side <> fp.side limit 1)
			) order by c.played_at desc, f.frame_no)
			from counted c
			join public.tbl_frames f on f.match_id = c.id and f.status = 'complete'
			join public.tbl_frame_participants fp on fp.frame_id = f.id and fp.player_id = p_player_id
			where c.status = 'complete'   -- what is counted: finished matches only
				and not c.doubles         -- and singles numbers only (20261119124608)
		), '[]'::jsonb)
		-- A director's entered score with no frames (28 Nov): counted as that many
		-- frames, won and lost, so the star and the rating see the result. Who broke
		-- and how the frame ended are unknown (null): such frames count for the win
		-- rate only. Published scores of finished singles matches, never a draft and
		-- never the draw's "Moved through on the draw" (a player dragged through, not
		-- a result). The winner's frames come last, so a streak ends on the result.
		|| coalesce((
			select jsonb_agg(jsonb_build_object(
				'match_id', c.id,
				'frame_no', g.n,
				'at', c.played_at,
				'won', case when c.mine >= c.theirs then g.n > c.theirs else g.n <= c.mine end,
				'broke', null,
				'result_event', null,
				'break_outcome', null,
				'opponent', op.display_name,
				'entered', true
			) order by c.played_at desc, g.n)
			from counted c
			join public.tbl_match_result_override o on o.match_id = c.id
			cross join lateral generate_series(1, c.mine + c.theirs) g(n)
			left join public.tbl_players op
				on op.id = case when c.side = 'home' then c.away_player_id else c.home_player_id end
			where c.status = 'complete'
				and not c.doubles
				and c.home_side_kind = 'player' and c.away_side_kind = 'player'
				and o.published_at is not null
				and o.reason <> 'Moved through on the draw'
				and not exists (select 1 from public.tbl_frames f
					where f.match_id = c.id and f.status = 'complete')
		), '[]'::jsonb),
		'teams', coalesce((
			select jsonb_agg(jsonb_build_object(
				'league_season_id', ls.id,
				'season_name', ls.name,
				'league_id', lg.id,
				'league_name', lg.name,
				'league_picture', lg.picture_path,
				'discipline', private.tdc_rules_for_league_season(ls.id) ->> 'discipline',
				'rules', private.tdc_rules_for_league_season(ls.id),
				'team_id', t.id,
				'team_name', t.name,
				'team_picture', t.picture_path,
				'is_captain', coalesce(e.is_captain, false),
				'status', e.status,
				'venues', private.tdc_season_venue_list(ls.id)
			) order by ls.created_at desc)
			from private.tdc_league_entrant(p_player_id) e
			join public.tbl_competitions ls on ls.id = e.league_season_id
			join public.tbl_series lg on lg.id = ls.series_id
			left join lateral private.tdc_team_of(e.team_id) t on true
			where e.status in ('active', 'inactive')
		), '[]'::jsonb)
	) into v_out;

	return v_out;
end;
$function$
;
