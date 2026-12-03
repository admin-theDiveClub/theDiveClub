-- Competitions redesign, step 4, stage 2, area 7 (second part): the
-- competition pages' own reads come from the new tables: a league season's
-- public page, a tournament's follow page, its poster, its history, its
-- public draw and the list of open tournaments
-- (docs/design/competitions-functions.md; STATUS-detail RD1).
--
-- Each function keeps its name, arguments and answers; only where it reads
-- from changes. The tests prove it, with the mirror's check at the end of
-- every file, and tools/competitions-move/compare-reads.sql proves it on a
-- copy of production (every function, every user, every row, before and
-- after this migration).
--
-- On the 3 Dec backup: 6,264 answers from these functions, as every account;
-- 186 different, all the two singles seasons' public pages (Summer Singles
-- and 2026, to each of 93 callers), in what the move settled and nothing
-- else: their teams of one named by their players (9, as 20261203115704),
-- Summer Singles' empty team of one not listed, and their reserves 0 for 2.
--
-- Moved here: tdc_public_league_season, tdc_tournament_follow,
-- tdc_tournament_history, tdc_tournament_poster with
-- private.tdc_poster_snapshot, tdc_public_draw, tdc_tournament_public,
-- tdc_open_tournaments.
--
-- Claude's, detail (3 Dec), beside those of 20261203115704:
--   - a tournament's rules in force are rebuilt as private.tdc_rules_for_round
--     rebuilds them (asked with no round); its format, start and third place
--     are its first stage's; "director only" reads as today's "td_only".
--   - a tournament's "create matches" is always "manual" (since 28 Nov,
--     20261128155859, which kept the column for older readers); the new
--     tables do not carry it, so it reads as that.
--   - notes are not carried (design A29: none on 3 Dec, no page writes
--     them), so a season's read as empty.
--   - a season's teams: its teams, and in a singles season its confirmed
--     entries, each a team of one shown by its player's name
--     (private.tdc_season_teams). The empty team of one is not among them.
--   - a singles season's reserves read as 0, as the move set them (they
--     were 2, with no effect).
--   - a league round is a stage, its fixtures round 1 of it, so a season's
--     fixtures are in the order of their stages.
--   - private.tdc_tournament_poster_row (a new tournament's poster row) is a
--     trigger that writes, so it stays with the writes (stage 3).

-- ─────────────────────────────────────────────────────────────────
-- Bridges for today's functions only (they go with them)
-- ─────────────────────────────────────────────────────────────────

-- A league season's teams as today's functions list them.
create function private.tdc_season_teams(p_league_season_id uuid)
returns table (id uuid, name text, picture_path text)
language sql
stable
security definer
set search_path = ''
as $$
	select x.id, x.name, x.picture_path
	from public.tbl_entities x
	where x.competition_id = p_league_season_id and x.kind = 'team'
	union all
	select t.id, p.display_name, null::text
	from public.tbl_entries t
	join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
	join public.tbl_players p on p.id = so.solo_player_id
	where t.competition_id = p_league_season_id and t.status = 'confirmed'
		and private.tdc_is_league_season(t.competition_id);
$$;

revoke execute on function private.tdc_season_teams(uuid) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────
-- A tournament's pages
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.tdc_poster_snapshot(p_tournament_id uuid, p_include_entrants boolean, p_include_draw boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t      record;
	v_venue  text;
	v_out    jsonb;
	v_live   integer;
	v_conf   integer;
begin
	select t.id, t.venue_id, t.name, st.format, st.starts_at, t.max_entries as max_entrants,
		t.entry_fee_credits, case t.entry_mode when 'director_only' then 'td_only' else t.entry_mode end as entry_mode,
		t.sanctioned, st.third_place,
		private.tdc_rules_for_round(t.id, null, null) as rules   -- no round: the tournament's own
	into v_t
	from public.tbl_competitions t
	left join public.tbl_stages st on st.competition_id = t.id and st.position = 1
	where t.id = p_tournament_id and private.tdc_is_tournament(t.id);
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	select name into v_venue from public.tbl_venues where id = v_t.venue_id;

	select count(*) filter (where status <> 'withdrawn'),
		count(*) filter (where status = 'confirmed')
	into v_live, v_conf
	from public.tbl_entries
	where competition_id = p_tournament_id;

	-- The tournament itself. Always included: this is the poster.
	--
	-- Note what is absent. No notes — those are the TD's. No entry fee in
	-- credits as a bare number without the venue context to read it. No
	-- created_by, no venue_id, no ids of any kind except the tournament's own,
	-- which is already in the address, those of the venues it is played at,
	-- for the links to their pages, and (24 Nov) the players', for the links
	-- to their profiles.
	v_out := jsonb_build_object(
		'version', 5,
		'tournament_id', v_t.id,
		'name', v_t.name,
		'format', v_t.format,
		'status', private.tdc_tournament_status(v_t.id),
		'starts_at', v_t.starts_at,
		'venue_name', v_venue,
		'venues', private.tdc_tournament_venue_list(v_t.id),
		'max_entrants', v_t.max_entrants,
		'entry_fee_credits', v_t.entry_fee_credits,
		'entry_mode', v_t.entry_mode,
		'sanctioned', v_t.sanctioned,
		'third_place', v_t.third_place,
		-- Counts, not names. UV: "the poster page is just the tournament
		-- information and maybe how many confirmed/interested entrants there
		-- are" — which is also what a poster advertising for entries needs.
		'entrants', jsonb_build_object(
			'total', v_live,
			'confirmed', v_conf,
			'interested', v_live - v_conf),
		-- The ruleset, filtered to what a player is told. Shot clock yes,
		-- dispute window no. See the player_facing work in TDCMatchDef — until
		-- that flag exists, the list is held here and this is the only caller.
		'rules', private.tdc_poster_rules(v_t.rules),
		-- How many rounds the main bracket has, so a round can be named.
		'rounds', (
			select max(f.round) from public.tbl_fixtures f
			join public.tbl_stages st on st.id = f.stage_id
			where st.competition_id = p_tournament_id and f.bracket = 'main'),
		-- The rounds with rules of their own, through the same filter.
		'round_rules', coalesce((
			select jsonb_agg(jsonb_build_object(
				'bracket', rr.bracket,
				'round', rr.round,
				'rules', private.tdc_poster_rules(rr.rules))
				order by rr.bracket, rr.round)
			from public.tbl_round_rules rr
			join public.tbl_stages st on st.id = rr.stage_id
			where st.competition_id = p_tournament_id and st.position = 1
		), '[]'::jsonb),
		-- Who runs it, as the league join page shows a league's.
		'officials', coalesce((
			select jsonb_agg(jsonb_build_object(
				'name', p.display_name,
				'player_id', p.id,
				'role', rt.name,
				'avatar_path', p.avatar_path)
				order by rt.rank desc, p.display_name)
			from public.tbl_competition_roles r
			join public.tbl_players p on p.id = r.player_id
			join public.tbl_competition_role_types rt on rt.key = r.role
			where r.competition_id = p_tournament_id
		), '[]'::jsonb)
	);

	-- Who is in it, by display name only. Opt-in, because UV's considered
	-- answer was that the real entrant list is the TD's.
	if p_include_entrants then
		v_out := v_out || jsonb_build_object('entrant_names', coalesce((
			select jsonb_agg(p.display_name order by e.seed nulls last, p.display_name, p.id)
			from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			join public.tbl_players p on p.id = coalesce(x.solo_player_id, x.id)
			where e.competition_id = p_tournament_id and e.status <> 'withdrawn'
		), '[]'::jsonb))
		-- Each name's player, in the same order (24 Nov), for the link to their
		-- profile. Beside the names rather than in place of them, so a page or
		-- the designer text that reads entrant_names is unchanged.
		|| jsonb_build_object('entrant_ids', coalesce((
			select jsonb_agg(p.id order by e.seed nulls last, p.display_name, p.id)
			from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			join public.tbl_players p on p.id = coalesce(x.solo_player_id, x.id)
			where e.competition_id = p_tournament_id and e.status <> 'withdrawn'
		), '[]'::jsonb))
		-- Each name's status and picture, in the same order (24 Nov), so the
		-- page can list Confirmed and Interested apart, with faces.
		|| jsonb_build_object('entrant_statuses', coalesce((
			select jsonb_agg(e.status order by e.seed nulls last, p.display_name, p.id)
			from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			join public.tbl_players p on p.id = coalesce(x.solo_player_id, x.id)
			where e.competition_id = p_tournament_id and e.status <> 'withdrawn'
		), '[]'::jsonb))
		|| jsonb_build_object('entrant_avatars', coalesce((
			select jsonb_agg(p.avatar_path order by e.seed nulls last, p.display_name, p.id)
			from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			join public.tbl_players p on p.id = coalesce(x.solo_player_id, x.id)
			where e.competition_id = p_tournament_id and e.status <> 'withdrawn'
		), '[]'::jsonb));
	end if;

	-- The draw, with whatever has been decided. Opt-in. Scores come from
	-- tdc_tournament_draw, which reads through tdc_match_score, so a TD's
	-- hand-set result appears here the same as a counted one.
	if p_include_draw then
		v_out := v_out || jsonb_build_object('draw', coalesce((
			select jsonb_agg(jsonb_build_object(
				'bracket', d.bracket,
				'round', d.round,
				'position', d."position",
				'home', d.home_name,
				'away', d.away_name,
				-- Each side's player (24 Nov), for the link to their profile.
				'home_player_id', d.home_player_id,
				'away_player_id', d.away_player_id,
				-- Each side's picture (24 Nov), as the entrants have theirs.
				'home_avatar', d.home_avatar,
				'away_avatar', d.away_avatar,
				'home_frames', d.home_frames,
				'away_frames', d.away_frames,
				-- Resolved to a name here: the draw returns an entrant id, and
				-- an id has no business in something a stranger reads.
				'winner', case
					when d.winner_entrant_id is null then null
					when d.winner_entrant_id = d.home_entrant_id then d.home_name
					when d.winner_entrant_id = d.away_entrant_id then d.away_name
				end,
				'match_status', d.match_status,
				-- So a poster generated mid-tournament can mark a result that
				-- has not been published as not yet official, rather than
				-- presenting it as settled.
				'published', d.published,
				-- A hand-set result is shown as one. The TD's score advances
				-- the bracket either way, and disguising it would be worse.
				'set_by_hand', d.overridden)
				order by d.bracket, d.round, d."position")
			from public.tdc_tournament_draw(p_tournament_id) d
		), '[]'::jsonb));
	end if;

	return v_out;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_tournament_poster(p_tournament_id uuid)
 RETURNS TABLE(snapshot jsonb, generated_at timestamp with time zone, is_public boolean, i_run_it boolean, picture_path text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_p public.tbl_posters%rowtype;
	v_run boolean := false;
begin
	select * into v_p from public.tbl_posters
	where competition_id = p_tournament_id;

	-- An unauthenticated caller has no player record, so this is asked only
	-- when somebody is signed in. tdc_can_run_tournament would be false for
	-- anon anyway; this just avoids the work.
	if (select auth.uid()) is not null then
		v_run := private.tdc_can_run_tournament(p_tournament_id);
	end if;

	-- No row, or a private poster and you do not run it: nothing. Not an
	-- error — a tournament without a poster and one whose poster is private
	-- are the same thing to a visitor, and saying which would leak that the
	-- tournament exists.
	if v_p.competition_id is null then return; end if;
	if not v_p.is_public and not v_run then return; end if;

	-- Live, with everything in (UV, 24 Nov: "Live page", "All").
	snapshot     := private.tdc_poster_snapshot(p_tournament_id, true, true);
	generated_at := now();
	is_public    := v_p.is_public;
	i_run_it     := v_run;
	-- Live, not from the snapshot (UV, 24 Nov).
	select t.picture_path into picture_path from public.tbl_competitions t where t.id = p_tournament_id;
	return next;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_public_draw(p_tournament_id uuid)
 RETURNS TABLE(fixture_id uuid, bracket text, round integer, "position" integer, home_entrant_id uuid, home_name text, home_seed integer, home_source text, away_entrant_id uuid, away_name text, away_seed integer, away_source text, match_id uuid, match_status text, home_frames integer, away_frames integer, overridden boolean, override_stale boolean, override_reason text, card_state text, published boolean, needs_approval boolean, objection boolean, winner_entrant_id uuid, advanced_entrant_id uuid, advance_reason text, home_feeder_id uuid, home_feeder_bracket text, home_feeder_round integer, home_feeder_position integer, away_feeder_id uuid, away_feeder_bracket text, away_feeder_round integer, away_feeder_position integer, home_avatar text, home_full_name text, away_avatar text, away_full_name text, home_player_id uuid, away_player_id uuid, home_surname text, away_surname text, track_breaks boolean, first_break_side text, pool smallint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select d.fixture_id,
		d.bracket,
		d.round,
		d."position",
		d.home_entrant_id,
		d.home_name,
		d.home_seed,
		d.home_source,
		d.away_entrant_id,
		d.away_name,
		d.away_seed,
		d.away_source,
		d.match_id,
		d.match_status,
		d.home_frames,
		d.away_frames,
		d.overridden,
		d.override_stale,
		null::text as override_reason,
		d.card_state,
		d.published,
		d.needs_approval,
		d.objection,
		d.winner_entrant_id,
		d.advanced_entrant_id,
		d.advance_reason,
		d.home_feeder_id,
		d.home_feeder_bracket,
		d.home_feeder_round,
		d.home_feeder_position,
		d.away_feeder_id,
		d.away_feeder_bracket,
		d.away_feeder_round,
		d.away_feeder_position,
		d.home_avatar,
		null::text as home_full_name,
		d.away_avatar,
		null::text as away_full_name,
		d.home_player_id,
		d.away_player_id,
		null::text as home_surname,
		null::text as away_surname,
		d.track_breaks,
		d.first_break_side,
		d.pool
	from public.tdc_tournament_draw(p_tournament_id) d
	where exists (select 1 from public.tbl_competitions t where t.id = p_tournament_id and t.is_listed
		and private.tdc_is_tournament(t.id));
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_tournament_public(p_tournament_id uuid)
 RETURNS TABLE(id uuid, name text, format text, status text, starts_at timestamp with time zone, third_place boolean, progression text, create_matches text, max_entrants integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- "Create matches" has been manual only since 28 Nov (20261128155859).
	select t.id, t.name, st.format, t.status, st.starts_at, st.third_place, st.progression, 'manual'::text, t.max_entries
	from public.tbl_competitions t
	join public.tbl_stages st on st.competition_id = t.id and st.position = 1
	where t.id = p_tournament_id and t.is_listed and private.tdc_is_tournament(t.id);
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_open_tournaments(p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, name text, format text, starts_at timestamp with time zone, venue_name text, entrants integer, max_entrants integer, entry_mode text, venues jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with me as (
		select id from public.tbl_players where user_id = (select auth.uid())
	)
	select t.id, t.name, st.format, st.starts_at, v.name,
		(select count(*)::integer from public.tbl_entries e
			where e.competition_id = t.id and e.status <> 'withdrawn'),
		t.max_entries, t.entry_mode,
		private.tdc_tournament_venue_list(t.id)
	from public.tbl_competitions t
	join public.tbl_series ts on ts.id = t.series_id and ts.called = 'tournament'
	left join public.tbl_stages st on st.competition_id = t.id and st.position = 1
	join public.tbl_posters p on p.competition_id = t.id and p.is_public
	left join public.tbl_venues v on v.id = t.venue_id
	where (select id from me) is not null
		and t.is_listed
		and t.entry_mode <> 'director_only'
		and (
			private.tdc_tournament_status(t.id) = 'open'
			or (not t.status_manual and private.tdc_tournament_status(t.id) = 'draft')
		)
		and not private.tdc_tournament_play_started(t.id)
		and not private.tdc_can_run_tournament(t.id)
		and not exists (
			select 1 from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			where e.competition_id = t.id and coalesce(x.solo_player_id, x.id) = (select id from me)
		)
	order by st.starts_at nulls last, t.created_at
	limit greatest(1, least(coalesce(p_limit, 50), 200));
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_tournament_follow(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select jsonb_build_object(
		'id', t.id,
		'name', t.name,
		'format', st.format,
		'status', t.status,
		'starts_at', st.starts_at,
		'max_entrants', t.max_entries,
		'discipline', tr.rules ->> 'discipline',
		'win_condition_type', tr.rules ->> 'win_condition_type',
		'win_condition_target', tr.rules -> 'win_condition_target',
		'short_code', t.short_code,
		'picture_path', t.picture_path,
		'directors', coalesce((
			select jsonb_agg(jsonb_build_object(
					'player_id', p.id,
					'display_name', p.display_name,
					'avatar_path', p.avatar_path)
				order by p.display_name)
			from public.tbl_competition_roles r
			join public.tbl_players p on p.id = r.player_id
			where r.competition_id = t.id and r.role = 'director'), '[]'::jsonb),
		'has_draw', exists (
			select 1 from public.tbl_fixtures f
			join public.tbl_stages fs on fs.id = f.stage_id where fs.competition_id = t.id),
		'started', t.status in ('in_progress', 'complete') or exists (
			select 1 from public.tbl_fixtures f
			join public.tbl_stages fs on fs.id = f.stage_id
			where fs.competition_id = t.id
				and (f.match_id is not null or f.advance_reason in ('walkover', 'withdrawal', 'decision'))),
		'entrants', coalesce((
			select jsonb_agg(jsonb_build_object(
					'player_id', p.id,
					'display_name', p.display_name,
					'avatar_path', p.avatar_path,
					'status', e.status)
				order by e.status, e.created_at, p.display_name)
			from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			join public.tbl_players p on p.id = coalesce(x.solo_player_id, x.id)
			where e.competition_id = t.id and e.status in ('confirmed', 'interested')), '[]'::jsonb)
	)
	from public.tbl_competitions t
	left join public.tbl_stages st on st.competition_id = t.id and st.position = 1
	-- No round: the tournament's own rules.
	cross join lateral (select private.tdc_rules_for_round(t.id, null, null) as rules) tr
	where t.id = p_tournament_id and private.tdc_is_tournament(t.id)
		and auth.uid() is not null;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_tournament_history(p_tournament_id uuid)
 RETURNS TABLE(tournament_id uuid, name text, starts_at timestamp with time zone, status text, entrants integer, winner_player_id uuid, winner_name text, winner_avatar text, runner_up_player_id uuid, runner_up_name text, runner_up_avatar text, poster_open boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with me as (
		select series_id from public.tbl_competitions where id = p_tournament_id and private.tdc_is_tournament(id)
	),
	nights as (
		select t.id, t.name, st.starts_at, t.created_at
		from public.tbl_competitions t
		cross join me
		left join public.tbl_stages st on st.competition_id = t.id and st.position = 1
		where me.series_id is not null
			and t.series_id = me.series_id
			and t.id <> p_tournament_id
	),
	finals as (
		select distinct on (fs.competition_id) fs.competition_id as tournament_id, f.id as fixture_id
		from public.tbl_fixtures f
		join public.tbl_stages fs on fs.id = f.stage_id
		join nights n on n.id = fs.competition_id
		where f.bracket = 'main'
		order by fs.competition_id, f.round desc, f.position
	),
	outcomes as (
		select fi.tournament_id, o.winner_entrant_id, o.loser_entrant_id
		from finals fi
		cross join lateral private.tdc_fixture_outcome(fi.fixture_id) o
		where o.decided
	)
	select
		n.id,
		n.name,
		n.starts_at,
		private.tdc_tournament_status(n.id),
		(select count(*)::integer from public.tbl_entries e
			where e.competition_id = n.id and e.status <> 'withdrawn'),
		pw.id, pw.display_name, pw.avatar_path,
		pl.id, pl.display_name, pl.avatar_path,
		exists (select 1 from public.tbl_posters p
			where p.competition_id = n.id
				and (p.is_public or private.tdc_can_run_tournament(n.id)))
	from nights n
	left join outcomes o on o.tournament_id = n.id
	left join public.tbl_entries ew on ew.id = o.winner_entrant_id
	left join public.tbl_entities xw on xw.id = ew.entity_id
	left join public.tbl_players pw on pw.id = coalesce(xw.solo_player_id, xw.id)
	left join public.tbl_entries el on el.id = o.loser_entrant_id
	left join public.tbl_entities xl on xl.id = el.entity_id
	left join public.tbl_players pl on pl.id = coalesce(xl.solo_player_id, xl.id)
	order by coalesce(n.starts_at, n.created_at) desc, n.created_at desc;
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- A league season's public page
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tdc_public_league_season(p_league_season_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select jsonb_build_object(
		'league_name', l.name,
		'name', s.name,
		'starts_on', s.starts_on,
		'ends_on', s.ends_on,
		'rules', private.tdc_rules_for_league_season(s.id),
		'notes', null::text,
		'venues', private.tdc_season_venue_list(s.id),
		'status', private.tdc_season_status(s.status),
		'max_reserves', s.max_reserves,
		'entry_mode', case s.entry_mode when 'director_only' then 'ld_only' else s.entry_mode end,
		'picture_path', l.picture_path,
		'has_document', l.document_path is not null,
		'show_generated_rules', l.show_generated_rules,
		'shows_players', s.public_shows_players,
		'players', private.tdc_league_active_players(s.id),
		'interested', (select count(*)::integer from public.tbl_members e
			where e.competition_id = s.id and e.status = 'interested')
			+ (select count(*)::integer from public.tbl_entries t
			join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
			where t.competition_id = s.id and t.status = 'interested'),
		'fixtures', coalesce((
			select jsonb_agg(jsonb_build_object(
				'scheduled_at', f.scheduled_at,
				'is_bye', f.away_entry_id is null,
				'match_status', m.status,
				'frames', coalesce(sc.home_score, 0) + coalesce(sc.away_score, 0)
			) order by fs.position, f."position")
			from public.tbl_fixtures f
			join public.tbl_stages fs on fs.id = f.stage_id
			left join public.tbl_matches m on m.id = f.match_id
			left join lateral private.tdc_match_score(f.match_id) sc on f.match_id is not null
			where fs.competition_id = s.id
		), '[]'::jsonb),
		'teams', coalesce((
			select jsonb_agg(jsonb_build_object(
				'team_id', t.id,
				'name', t.name,
				'picture_path', t.picture_path,
				'active_players', private.tdc_team_active_players(t.id),
				'team_limit', private.tdc_team_limit(t.id)
			) || case when s.public_shows_players then jsonb_build_object('roster', coalesce((
				select jsonb_agg(jsonb_build_object(
					'display_name', p.display_name,
					'avatar_path', p.avatar_path,
					'is_captain', e.is_captain
				) order by e.is_captain desc, p.display_name)
				from (
					select e.player_id, e.is_captain from public.tbl_members e
					where e.entity_id = t.id and e.status in ('active', 'inactive')
					union all
					select so.solo_player_id, true from public.tbl_entries te
					join public.tbl_entities so on so.id = te.entity_id and so.kind = 'solo'
					where te.id = t.id and te.status = 'confirmed'
				) e
				join public.tbl_players p on p.id = e.player_id
			), '[]'::jsonb)) else '{}'::jsonb end
			order by lower(t.name))
			from private.tdc_season_teams(s.id) t
		), '[]'::jsonb),
		-- Always shown, as on the poster. Only somebody with an account: the
		-- page's search offers nothing else, but the function that names an
		-- official does not refuse a walk-in.
		'officials', coalesce((
			select jsonb_agg(jsonb_build_object(
				'display_name', p.display_name,
				'avatar_path', p.avatar_path,
				'role_name', case when r.role = 'director' then 'League director' else t.name end
			) order by t.rank desc, p.display_name)
			from public.tbl_competition_roles r
			join public.tbl_players p on p.id = r.player_id
			join public.tbl_competition_role_types t on t.key = r.role
			where r.competition_id = s.id and p.user_id is not null
		), '[]'::jsonb)
	)
	from public.tbl_competitions s
	join public.tbl_series l on l.id = s.series_id and l.called = 'league'
	where s.id = p_league_season_id and s.is_listed;
$function$
;
