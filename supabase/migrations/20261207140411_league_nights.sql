-- A league's nights and running them, on the competition page
-- (docs/design/new-ui.md §3.3, §5.3, §5.5 to §5.7; chunk P4, 7 Dec).
--
-- A night is a stage (3 Dec): position = the round, format 'fixed', its
-- fixtures round 1 of it. Every write below is the league's own function,
-- called as the league pages call it today, or a thin wrapper round one.
-- Each function that already existed is its latest text with only the lines
-- marked "7 Dec" changed (CLAUDE.md §9: patched, never retyped).
--
-- 1. The page's reads. private.tdc_league_season_view fills `stages` with
--    the nights. tdc_league_draw is tdc_league_fixtures (still what the
--    follow and my-matches pages read) with what a match card needs beside
--    it: the stage, whether a director's score is on it, its reason, whether
--    the result is published, the lag.
-- 2. A director's score on a league night's match, as on a tournament's
--    (CLAUDE.md §5.1: its own record, tbl_match_result_override, never
--    written onto the match). private.tdc_can_override_match lets whoever
--    runs the league set, publish and clear one, and tdc_league_standings
--    counts a published one: its frames stand in for the card's, a walkover's
--    (reason 'Walkover') as defaults, a singles match's two players named
--    from the match. Until now a league's table counted frames alone.
-- 3. A night's own rules (a 9-Ball night), on tbl_stages.rules, laid over the
--    season's when the night's match is made and when untouched matches are
--    frozen again.
-- 4. Make the schedule from the season's schedule settings (P3) through
--    today's generator; the tables in use and tables a match are two more of
--    those settings.
-- 5. A night moved, started and removed whole.
-- 6. The public standings say who is still in the league (P3's note: a
--    stranger's Confirmed list named everybody who had played).
-- 7. What an id is (a league or a tournament), for the page's words when the
--    view answers nothing; and a league made with its first season in one
--    go, for a blank league page.

-- ─── 1. The page's reads ───

CREATE OR REPLACE FUNCTION private.tdc_league_season_view(p_competition_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_uid    uuid := (select auth.uid());
	v_c      public.tbl_competitions;
	v_s      public.tbl_series;
	v_runs   boolean := false;
	v_manage boolean := false;
	v_me     uuid;
	v_mine   jsonb;
begin
	select * into v_c from public.tbl_competitions where id = p_competition_id;
	if v_c.id is null or not private.tdc_is_league_season(v_c.id) then
		return null;
	end if;
	-- Signed out: only a season visible to the public, and the same answer as
	-- for no such season otherwise (test 069).
	if v_uid is null and not v_c.is_listed then
		return null;
	end if;
	select * into v_s from public.tbl_series where id = v_c.series_id;

	if v_uid is not null then
		v_runs := coalesce(private.tdc_can_run_league(v_c.id), false);
		v_manage := coalesce(private.tdc_can_manage_league(v_s.id), false);
		select id into v_me from public.tbl_players where user_id = v_uid;
	end if;

	-- Where the one looking stands: in the league's own words (interested,
	-- active, inactive for away, withdrawn, suspended), their team if they are
	-- on one (in a singles league, their own place)
	if v_me is not null then
		select jsonb_build_object('entry_id', null, 'entity_id', e.team_id, 'member_id', null,
				'is_captain', coalesce(e.is_captain, false), 'status', e.status, 'confirmed_at', e.confirmed_at)
			into v_mine
			from private.tdc_season_entrants(v_c.id) e
			where e.player_id = v_me
			limit 1;
	end if;
	v_mine := jsonb_build_object('player_id', v_me) || coalesce(v_mine, jsonb_build_object(
		'entry_id', null, 'entity_id', null, 'member_id', null, 'is_captain', false, 'status', null, 'confirmed_at', null));

	return jsonb_build_object(
		'competition', jsonb_build_object(
			'competition_id', v_c.id,
			'name', v_c.name,
			-- A season's status is always set by hand (taking entries, running,
			-- on a break, finished), here in the competition's words: open,
			-- in_progress, on_break, complete.
			'status', v_c.status,
			'would_be_status', null,
			'status_manual', v_c.status_manual,
			'starts_on', v_c.starts_on,
			'ends_on', v_c.ends_on,
			'picture_path', v_c.picture_path,
			'short_code', v_c.short_code,
			'venue', (select jsonb_build_object('id', v.id, 'name', v.name, 'picture_path', v.picture_path)
				from public.tbl_venues v where v.id = v_c.venue_id),
			'venues', private.tdc_season_venue_list(v_c.id),
			'settings', jsonb_build_object(
				'side_size', v_c.side_size,
				'play', v_c.play,
				'accounts_required', v_c.accounts_required,
				'entry_mode', v_c.entry_mode,
				'paid_confirms', v_c.paid_confirms,
				'payment_by', v_c.payment_by,
				'is_listed', v_c.is_listed,
				'public_shows_players', v_c.public_shows_players,
				'max_entries', v_c.max_entries,
				'max_reserves', v_c.max_reserves,
				'captains_claim', v_c.captains_claim,
				'join_requests', v_c.join_requests,
				'entry_fee_credits', v_c.entry_fee_credits,
				'sanctioned', v_c.sanctioned),
			-- The ruleset a match of this season gets: the league's, the season's
			-- own changes over it, and the team size (as tdc_league_season_info)
			'rules', private.tdc_rules_for_league_season(v_c.id),
			-- In the league and with a name down, as tdc_league_join_info and the
			-- public read count them
			'entries_count', (select count(*) from private.tdc_season_entrants(v_c.id) e
				where e.status in ('active', 'interested')),
			'confirmed_count', private.tdc_league_active_players(v_c.id),
			'i_run_it', v_runs,
			'my_rank', null,
			'notes', v_c.notes,
			'schedule', v_c.schedule),
		'series', jsonb_build_object(
			'series_id', v_s.id,
			'name', v_s.name,
			'called', v_s.called,
			'recurring', v_s.recurring,
			'picture_path', v_s.picture_path,
			'short_code', v_s.short_code,
			-- The document's bucket is read signed in; a stranger is told only
			-- that there is one (as tdc_public_league_season)
			'document_path', case when v_uid is not null then v_s.document_path end,
			'has_document', v_s.document_path is not null,
			'show_generated_rules', v_s.show_generated_rules,
			-- The league's seasons; a stranger sees only those visible to the public
			'competitions', coalesce((select jsonb_agg(jsonb_build_object('competition_id', o.id, 'name', o.name,
					'status', o.status, 'starts_on', o.starts_on, 'ends_on', o.ends_on)
					order by o.starts_on desc nulls last, o.created_at desc)
				from public.tbl_competitions o
				where o.series_id = v_s.id and (v_uid is not null or o.is_listed)), '[]'::jsonb),
			'i_may_manage', v_manage),
		-- The nights are stages (7 Dec): each its place in the season, its
		-- date, its own rules and how many fixtures it holds
		'stages', coalesce((select jsonb_agg(jsonb_build_object('stage_id', st.id, 'position', st.position,
				'name', st.name, 'starts_at', st.starts_at, 'rules', st.rules,
				'fixtures', (select count(*) from public.tbl_fixtures x where x.stage_id = st.id))
				order by st.position)
			from public.tbl_stages st
			where st.competition_id = v_c.id), '[]'::jsonb),
		-- Who runs it. Signed in, as tdc_league_officials, with the role's own
		-- id (what removing it takes); a stranger gets name, picture and role
		'officials', coalesce((select jsonb_agg(
					case when v_uid is null then
						jsonb_build_object('display_name', p.display_name, 'avatar_path', p.avatar_path,
							'role_name', case when r.role = 'director' then 'League director' else t.name end)
					else
						jsonb_build_object('role_id', r.id, 'player_id', p.id, 'display_name', p.display_name,
							'avatar_path', p.avatar_path, 'role', r.role,
							'role_name', case when r.role = 'director' then 'League director' else t.name end,
							'rank', t.rank)
					end
					order by t.rank desc, p.display_name)
			from public.tbl_competition_roles r
			join public.tbl_players p on p.id = r.player_id
			join public.tbl_competition_role_types t on t.key = r.role
			where r.competition_id = v_c.id), '[]'::jsonb),
		'me', v_mine);
end;
$function$;

revoke execute on function private.tdc_league_season_view(uuid) from public, anon, authenticated;

create function public.tdc_league_draw(p_league_season_id uuid)
returns table (
	fixture_id uuid, stage_id uuid, night integer, "position" integer, scheduled_at timestamptz,
	home_team_id uuid, home_name text, away_team_id uuid, away_name text, is_bye boolean,
	match_id uuid, match_status text, home_frames integer, away_frames integer,
	table_numbers integer[], table_manual boolean,
	venue_id uuid, venue_name text, venue_inherited boolean,
	home_locked boolean, away_locked boolean,
	overridden boolean, override_reason text, published boolean, first_break_side text
)
language sql
stable security definer
set search_path = ''
as $$
	select f.fixture_id, x.stage_id, f.round, f."position", f.scheduled_at,
		f.home_team_id, f.home_name, f.away_team_id, f.away_name, f.is_bye,
		f.match_id, f.match_status, f.home_frames, f.away_frames,
		f.table_numbers,
		exists (select 1 from public.tbl_fixture_tables ft where ft.fixture_id = f.fixture_id and ft.manual),
		f.venue_id, f.venue_name, f.venue_inherited,
		f.home_locked, f.away_locked,
		o.match_id is not null, o.reason,
		-- Published: a director's score once published; with none, a card
		-- both sides have signed (the league's own word for finished)
		case when o.match_id is not null then o.published_at is not null
			else coalesce(m.status = 'complete', false) end,
		m.first_break_side
	-- Signed in only, and only a league season's: tdc_league_fixtures' own rule
	from public.tdc_league_fixtures(p_league_season_id) f
	join public.tbl_fixtures x on x.id = f.fixture_id
	left join public.tbl_matches m on m.id = f.match_id
	left join public.tbl_match_result_override o on o.match_id = f.match_id
	order by f.round, f."position";
$$;

comment on function public.tdc_league_draw(uuid) is
	'A league season''s fixtures as the competition page draws them: tdc_league_fixtures, with each one''s night (stage), director''s score, whether it is published, and the lag. Signed in only.';

revoke execute on function public.tdc_league_draw(uuid) from public, anon;
grant execute on function public.tdc_league_draw(uuid) to authenticated;

-- ─── 2. A director's score on a league match ───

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
			and ((private.tdc_is_tournament(st.competition_id)
					and private.tdc_can_run_tournament(st.competition_id))
				-- A league night's match (7 Dec): whoever runs the league
				or (private.tdc_is_league_season(st.competition_id)
					and coalesce(private.tdc_can_run_league(st.competition_id), false)))
	);
$function$;

revoke execute on function private.tdc_can_override_match(uuid) from public, anon, authenticated;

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
					'seasons_played', hist.seasons
				)
			) order by pl.display_name)
			from people pe
			join public.tbl_players pl on pl.id = pe.player_id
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

-- ─── 6. The public standings say who is still in the league ───

CREATE OR REPLACE FUNCTION public.tdc_public_league_standings(p_league_season_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_show boolean;
	v_league text;
	v_all jsonb;
	v_columns jsonb;
	v_player_vars text[];
	v_team_vars text[];
begin
	select s.public_shows_players, l.name into v_show, v_league
	from public.tbl_competitions s
	join public.tbl_series l on l.id = s.series_id and l.called = 'league'
	where s.id = p_league_season_id and s.is_listed;

	if not found then
		return null;
	end if;

	v_all := public.tdc_league_standings(p_league_season_id, false);

	-- Team columns always; a player column with the switch on, or one that
	-- decides the rank.
	select coalesce(jsonb_agg(jsonb_build_object(
			'id', c.id,
			-- In today's word: an entry's column is a team's in a league.
			'scope', case c.scope when 'entry' then 'team' else c.scope end,
			'position', c.position,
			'name', c.name,
			'equation', c.equation,
			'decimals', c.decimals,
			'rank_priority', c.rank_priority,
			'higher_first', c.higher_first
		) order by c.position), '[]'::jsonb)
	into v_columns
	from public.tbl_standing_columns c
	where c.competition_id = p_league_season_id
		and (c.scope = 'entry' or v_show or c.rank_priority is not null);

	select coalesce(array_agg(distinct t ->> 'v') filter (where c ->> 'scope' = 'player'), '{}'),
		coalesce(array_agg(distinct t ->> 'v') filter (where c ->> 'scope' = 'team'), '{}')
	into v_player_vars, v_team_vars
	from jsonb_array_elements(v_columns) c
	cross join lateral jsonb_array_elements(c -> 'equation') t
	where t ->> 't' = 'var';

	return jsonb_build_object(
		'league_name', v_league,
		'venues', private.tdc_season_venue_list(p_league_season_id),
		'shows_players', v_show,
		'matches_counted', v_all -> 'matches_counted',
		'columns', v_columns,
		'players', coalesce((
			select jsonb_agg(jsonb_build_object(
				'key', r.n,
				'display_name', r.item ->> 'display_name',
				'team_id', r.item -> 'team_id',
				'in_league', r.item -> 'in_league',
				'stats', (select coalesce(jsonb_object_agg(s.key, s.value), '{}'::jsonb)
					from jsonb_each(r.item -> 'stats') s
					where s.key = any (v_player_vars))
			) || case when v_show then jsonb_build_object('avatar_path', r.item -> 'avatar_path') else '{}'::jsonb end
			order by r.n)
			from jsonb_array_elements(v_all -> 'players') with ordinality as r(item, n)
		), '[]'::jsonb),
		'teams', coalesce((
			select jsonb_agg(jsonb_build_object(
				'team_id', r.item -> 'team_id',
				'name', r.item ->> 'name',
				'picture_path', r.item -> 'picture_path',
				'stats', (select coalesce(jsonb_object_agg(s.key, s.value), '{}'::jsonb)
					from jsonb_each(r.item -> 'stats') s
					where s.key = any (v_team_vars))
			) order by r.n)
			from jsonb_array_elements(v_all -> 'teams') with ordinality as r(item, n)
		), '[]'::jsonb)
	);
end;
$function$;

-- ─── 3. A night's own rules ───

create function private.tdc_rules_for_league_fixture(p_fixture_id uuid)
returns jsonb
language sql
stable security definer
set search_path = ''
as $$
	-- The season's rules with the night's own laid over them. A night never
	-- changes the sport, the rules' version or the team size.
	select private.tdc_rules_for_league_season(st.competition_id)
		|| (st.rules - 'sport' - 'version' - 'team_size')
	from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	where f.id = p_fixture_id;
$$;

revoke execute on function private.tdc_rules_for_league_fixture(uuid) from public, anon, authenticated;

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
	v_rules jsonb;
	v_stage uuid;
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

	-- The match's place and shape, written with it (stage 3, row 3): its season
	-- and night, its side size and play from its frozen team size.
	v_rules := private.tdc_rules_for_league_fixture(p_fixture_id);
	select stage_id into v_stage from public.tbl_fixtures where id = p_fixture_id;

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
			away_side_kind, away_player_id,
			home_entity_id, away_entity_id, competition_id, stage_id, side_size, play
		)
		values (
			(select auth.uid()), v_l.venue_id, v_f.scheduled_at,
			private.tdc_rules_for_league_fixture(p_fixture_id),
			'player', v_home,
			'player', v_away,
			private.tdc_side_entity_of(v_home), private.tdc_side_entity_of(v_away),
			v_f.league_season_id, v_stage, greatest(private.tdc_team_size(v_rules), 1),
			case when private.tdc_team_size(v_rules) > 1 then 'frame_by_frame' else 'singles' end
		)
		returning id into v_id;

		update public.tbl_fixtures set match_id = v_id where id = p_fixture_id;

		return v_id;
	end if;

	insert into public.tbl_matches (
		created_by, venue_id, scheduled_at, rules,
		home_side_kind, home_team_id,
		away_side_kind, away_team_id,
		home_entity_id, away_entity_id, competition_id, stage_id, side_size, play
	)
	values (
		(select auth.uid()), v_l.venue_id, v_f.scheduled_at,
		-- The moment the season's rules are frozen onto a match. The merge of
		-- the league's ruleset with the season's overrides is done in one
		-- place, and this is the only caller that needs to know that.
		private.tdc_rules_for_league_fixture(p_fixture_id),
		'team', v_f.home_team_id,
		'team', v_f.away_team_id,
		private.tdc_team_side_entity(v_f.home_team_id), private.tdc_team_side_entity(v_f.away_team_id),
		v_f.league_season_id, v_stage, greatest(private.tdc_team_size(v_rules), 1),
		case when private.tdc_team_size(v_rules) > 1 then 'frame_by_frame' else 'singles' end
	)
	returning id into v_id;

	update public.tbl_fixtures set match_id = v_id where id = p_fixture_id;

	return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_refreeze_league_matches(p_league_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_updated integer;
	v_kept    integer;
begin
	with lm as (
		select m.id,
			m.rules as old_rules,
			private.tdc_rules_for_league_fixture(f.id) as new_rules,
			(not exists (select 1 from public.tbl_frames fr where fr.match_id = m.id)
				and not exists (select 1 from public.tbl_league_match_sides sd
					where sd.match_id = m.id and sd.locked_at is not null)
				and not exists (select 1 from public.tbl_match_events ev where ev.match_id = m.id)
			) as untouched
		from public.tbl_league_fixtures f
		join public.tbl_league_seasons s on s.id = f.league_season_id
		join public.tbl_matches m on m.id = f.match_id
		where s.league_id = p_league_id
	),
	upd as (
		update public.tbl_matches m
		set rules = lm.new_rules,
			(side_size, play) = (select s.side_size, s.play from private.tdc_match_shape(m.id, lm.new_rules) s)
		from lm
		where m.id = lm.id and lm.untouched and lm.new_rules is distinct from lm.old_rules
		returning m.id
	)
	select (select count(*) from upd),
		(select count(*) from lm where not lm.untouched and lm.new_rules is distinct from lm.old_rules)
	into v_updated, v_kept;

	return jsonb_build_object('matches_updated', v_updated, 'matches_kept', v_kept);
end;
$function$;

revoke execute on function private.tdc_refreeze_league_matches(uuid) from public, anon, authenticated;

create function public.tdc_set_league_night_rules(p_stage_id uuid, p_rules jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_season uuid;
	v_league uuid;
	v_rules  jsonb := coalesce(p_rules, '{}'::jsonb);
begin
	select st.competition_id, c.series_id into v_season, v_league
	from public.tbl_stages st
	join public.tbl_competitions c on c.id = st.competition_id
	where st.id = p_stage_id and private.tdc_is_league_season(st.competition_id);

	if v_season is null then
		raise exception 'TDC (Error): night % not found.', p_stage_id;
	end if;

	if not coalesce(private.tdc_can_run_league(v_season), false) then
		raise exception 'Only the people running this league can change a night''s rules.';
	end if;

	if jsonb_typeof(v_rules) <> 'object' then
		raise exception 'TDC (Error): a night''s rules must be a json object.';
	end if;

	if v_rules ?| array['sport', 'version', 'team_size'] then
		raise exception 'TDC (Error): a night cannot change the sport, the rules'' version or the team size.';
	end if;

	-- The rules a match of this night would be made with, checked whole
	perform private.tdc_check_league_rules(private.tdc_rules_for_league_season(v_season) || v_rules);

	update public.tbl_stages set rules = v_rules where id = p_stage_id;

	-- Matches already made and not yet touched take the night's rules too
	return private.tdc_refreeze_league_matches(v_league);
end;
$$;

comment on function public.tdc_set_league_night_rules(uuid, jsonb) is
	'A league night''s own rules: the keys that differ from the season''s (an empty object: the season''s again). Untouched matches are frozen again; returns how many were changed and how many were kept.';

revoke execute on function public.tdc_set_league_night_rules(uuid, jsonb) from public, anon;
grant execute on function public.tdc_set_league_night_rules(uuid, jsonb) to authenticated;

-- ─── 4. Make the schedule ───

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
		if v_key not in ('format', 'meets', 'per_night', 'weekday', 'every', 'time', 'skipped', 'tables', 'tables_per_match') then
			return format('TDC (Error): unknown schedule setting "%s".', v_key);
		end if;
	end loop;

	-- Fixtures set in advance only, until the other two formats are built
	-- (docs/design/new-ui.md §5.2, P5).
	if p_schedule ? 'format' and (jsonb_typeof(p_schedule -> 'format') <> 'string'
			or p_schedule ->> 'format' not in ('fixed')) then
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

	return null;
end;
$function$;

revoke execute on function private.tdc_schedule_problem(jsonb) from public, anon, authenticated;

create function public.tdc_make_league_schedule(
	p_league_season_id uuid,
	p_replace boolean default false,
	p_detach_matches boolean default false
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_c       public.tbl_competitions%rowtype;
	v_s       jsonb;
	v_first   date;
	v_time    text;
	v_step    integer;
	v_tables  integer[];
	v_per     integer;
	v_made    integer;
	v_skipped text[];
	v_night   record;
	v_fix     record;
	v_day     date;
begin
	select * into v_c from public.tbl_competitions c
	where c.id = p_league_season_id and private.tdc_is_league_season(c.id);

	if v_c.id is null then
		raise exception 'TDC (Error): league season % not found.', p_league_season_id;
	end if;

	if not coalesce(private.tdc_can_run_league(p_league_season_id), false) then
		raise exception 'Only the people running this league can make its schedule.';
	end if;

	v_s := coalesce(v_c.schedule, '{}'::jsonb);

	if coalesce(v_s ->> 'format', 'fixed') <> 'fixed' then
		raise exception 'TDC (Error): no schedule is made for the season format "%".', v_s ->> 'format';
	end if;

	v_step := 7 * coalesce((v_s ->> 'every')::integer, 1);
	v_time := coalesce(v_s ->> 'time', '00:00');   -- no time kept: midnight, shown as no time

	-- The first night: the season's first date, or the first such night of
	-- the week on or after it (weekday 0 is Monday; isodow 1)
	v_first := v_c.starts_on;
	if v_first is not null and v_s ->> 'weekday' is not null then
		v_first := v_first + ((((v_s ->> 'weekday')::integer + 1) - extract(isodow from v_first)::integer + 7) % 7);
	end if;

	select coalesce(array_agg(x), '{}') into v_skipped
	from jsonb_array_elements_text(coalesce(v_s -> 'skipped', '[]'::jsonb)) x;

	select coalesce(array_agg(x::integer order by x::integer), '{}') into v_tables
	from jsonb_array_elements_text(coalesce(v_s -> 'tables', '[]'::jsonb)) x;
	v_per := case when cardinality(v_tables) = 0 then 0 else coalesce((v_s ->> 'tables_per_match')::integer, 0) end;

	-- Today's generator, told what the season keeps. It dates night n at the
	-- first night plus n - 1 steps and numbers the tables from 1.
	v_made := public.tdc_generate_league_fixtures(
		p_league_season_id,
		coalesce((v_s ->> 'meets')::integer, 1),
		case when v_first is not null
			then (v_first::text || ' ' || v_time)::timestamp at time zone 'Africa/Johannesburg' end,
		v_step,
		coalesce(p_replace, false),
		coalesce(p_detach_matches, false),
		coalesce((v_s ->> 'per_night')::integer, 1),
		v_per,
		case when v_per > 0 then cardinality(v_tables) end
	);

	-- The skipped nights jumped: each night in turn on the next night kept
	if v_first is not null and cardinality(v_skipped) > 0 then
		v_day := v_first;
		for v_night in
			select st.id from public.tbl_stages st
			where st.competition_id = p_league_season_id
			order by st.position
		loop
			while v_day::text = any (v_skipped) loop
				v_day := v_day + v_step;
			end loop;
			update public.tbl_fixtures
			set scheduled_at = (v_day::text || ' ' || v_time)::timestamp at time zone 'Africa/Johannesburg'
			where stage_id = v_night.id;
			v_day := v_day + v_step;
		end loop;
		perform private.tdc_settle_league_nights(p_league_season_id);
	end if;

	-- The generator's table 1, 2, 3… are the first, second, third in use
	if v_per > 0 and v_tables <> (select array_agg(g) from generate_series(1, cardinality(v_tables)) g) then
		for v_fix in
			select ft.fixture_id, array_agg(vt.number order by vt.number) as nums
			from public.tbl_fixture_tables ft
			join public.tbl_venue_tables vt on vt.id = ft.table_id
			join public.tbl_fixtures f on f.id = ft.fixture_id
			join public.tbl_stages st on st.id = f.stage_id
			where st.competition_id = p_league_season_id
			group by ft.fixture_id
		loop
			perform private.tdc_set_fixture_tables(v_fix.fixture_id,
				(select array_agg(v_tables[n] order by n) from unnest(v_fix.nums) n), true);
		end loop;
	end if;

	return v_made;
end;
$$;

comment on function public.tdc_make_league_schedule(uuid, boolean, boolean) is
	'Makes a league season''s fixtures from its kept schedule settings (tbl_competitions.schedule and its dates) through tdc_generate_league_fixtures: each pair meets, matches a night, the first night on the night of the week, every week or two, skipped nights jumped, the time, the tables in use and tables a match. Returns how many fixtures were made.';

revoke execute on function public.tdc_make_league_schedule(uuid, boolean, boolean) from public, anon;
grant execute on function public.tdc_make_league_schedule(uuid, boolean, boolean) to authenticated;

-- ─── 5. A night moved, started and removed whole ───

-- The season a night belongs to, for whoever runs it; raises otherwise
create function private.tdc_league_night_season(p_stage_id uuid, p_to text)
returns uuid
language plpgsql
stable security definer
set search_path = ''
as $$
declare
	v_season uuid;
begin
	select st.competition_id into v_season
	from public.tbl_stages st
	where st.id = p_stage_id and private.tdc_is_league_season(st.competition_id);

	if v_season is null then
		raise exception 'TDC (Error): night % not found.', p_stage_id;
	end if;

	if not coalesce(private.tdc_can_run_league(v_season), false) then
		raise exception 'Only the people running this league can % a night.', p_to;
	end if;

	return v_season;
end;
$$;

revoke execute on function private.tdc_league_night_season(uuid, text) from public, anon, authenticated;

create function public.tdc_set_league_night(
	p_stage_id uuid,
	p_starts_at timestamptz default null,
	p_venue_id uuid default null,
	p_clear_venue boolean default false
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_from timestamptz;
	v_f    record;
	v_n    integer := 0;
begin
	perform private.tdc_league_night_season(p_stage_id, 'move');

	if p_starts_at is null and p_venue_id is null and not coalesce(p_clear_venue, false) then
		raise exception 'TDC (Error): nothing to change on the night.';
	end if;

	-- The night's own time is the one most of its fixtures share; a fixture
	-- an hour later than the rest is still an hour later on the new night
	select f.scheduled_at into v_from
	from public.tbl_fixtures f
	where f.stage_id = p_stage_id and f.scheduled_at is not null
	group by f.scheduled_at
	order by count(*) desc, f.scheduled_at
	limit 1;

	-- A signed match stays where it was played (as the old Move all)
	for v_f in
		select f.id, f.scheduled_at
		from public.tbl_fixtures f
		left join public.tbl_matches m on m.id = f.match_id
		where f.stage_id = p_stage_id and coalesce(m.status, '') <> 'complete'
		order by f.position
	loop
		perform public.tdc_set_league_fixture(
			p_fixture_id   => v_f.id,
			p_scheduled_at => case
				when p_starts_at is null then null
				when v_f.scheduled_at is not null and v_from is not null then p_starts_at + (v_f.scheduled_at - v_from)
				else p_starts_at end,
			p_venue_id     => p_venue_id,
			p_clear_venue  => coalesce(p_clear_venue, false));
		v_n := v_n + 1;
	end loop;

	return v_n;
end;
$$;

comment on function public.tdc_set_league_night(uuid, timestamptz, uuid, boolean) is
	'A league night moved to another date and time, or to a venue: every fixture of it not yet signed, through tdc_set_league_fixture, each keeping its own distance from the night''s time. Returns how many fixtures were changed.';

revoke execute on function public.tdc_set_league_night(uuid, timestamptz, uuid, boolean) from public, anon;
grant execute on function public.tdc_set_league_night(uuid, timestamptz, uuid, boolean) to authenticated;

create function public.tdc_start_league_night(p_stage_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_f record;
	v_n integer := 0;
begin
	perform private.tdc_league_night_season(p_stage_id, 'start');

	for v_f in
		select f.id from public.tbl_fixtures f
		where f.stage_id = p_stage_id and f.match_id is null and f.away_entry_id is not null
		order by f.position
	loop
		perform public.tdc_create_league_match(v_f.id);
		v_n := v_n + 1;
	end loop;

	return v_n;
end;
$$;

comment on function public.tdc_start_league_night(uuid) is
	'Start all: a match made for every fixture of a league night that has none (tdc_create_league_match), a bye left alone. Returns how many were made.';

revoke execute on function public.tdc_start_league_night(uuid) from public, anon;
grant execute on function public.tdc_start_league_night(uuid) to authenticated;

create function public.tdc_remove_league_night(p_stage_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_f record;
	v_n integer := 0;
begin
	perform private.tdc_league_night_season(p_stage_id, 'remove');

	-- A fixture with a match stays: its match is taken off first (as the old Remove all)
	for v_f in
		select f.id from public.tbl_fixtures f
		where f.stage_id = p_stage_id and f.match_id is null
		order by f.position
	loop
		perform public.tdc_remove_league_fixture(v_f.id);
		v_n := v_n + 1;
	end loop;

	return v_n;
end;
$$;

comment on function public.tdc_remove_league_night(uuid) is
	'Remove night: every fixture of a league night with no match taken off the schedule (tdc_remove_league_fixture); a night left empty goes with them. Returns how many were removed.';

revoke execute on function public.tdc_remove_league_night(uuid) from public, anon;
grant execute on function public.tdc_remove_league_night(uuid) to authenticated;

-- ─── 7. What an id is, and a league made with its first season ───

create function public.tdc_competition_kind(p_competition_id uuid)
returns text
language sql
stable security definer
set search_path = ''
as $$
	-- Only which page's words to use: 'league', 'tournament', or null for
	-- neither. It says nothing else about the competition, and tells a
	-- stranger no more than its short link already does.
	select case
		when private.tdc_is_league_season(p_competition_id) then 'league'
		when private.tdc_is_tournament(p_competition_id) then 'tournament'
	end;
$$;

comment on function public.tdc_competition_kind(uuid) is
	'Whether an id is a league season''s or a tournament''s, for the competition page''s words when tdc_competition_view answers nothing (private, or signed out). Null for neither.';

revoke execute on function public.tdc_competition_kind(uuid) from public;
grant execute on function public.tdc_competition_kind(uuid) to anon, authenticated;

create function public.tdc_create_league_with_season(p_name text, p_rules jsonb, p_season_name text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_league uuid;
	v_id     uuid;
	v_season text := nullif(trim(coalesce(p_season_name, '')), '');
begin
	-- Both in one go, so a league is never left with no season. Each is made
	-- by its own function, with its own checks; the League preset
	-- (docs/design/competitions.md §4) is what those functions start a season
	-- with (accounts only, two reserves), and players joining straight away.
	v_league := public.tdc_create_league(p_name, p_rules);
	v_id := public.tdc_create_league_season(v_league,
		coalesce(v_season, to_char(now() at time zone 'Africa/Johannesburg', 'YYYY')));
	perform public.tdc_update_league_season(p_league_season_id => v_id, p_entry_mode => 'self_confirm');
	return v_id;
end;
$$;

comment on function public.tdc_create_league_with_season(text, jsonb, text) is
	'A league and its first season made together (tdc_create_league, then tdc_create_league_season), for the competition page''s blank league. The season is named for the year unless a name is given. Returns the season''s id.';

revoke execute on function public.tdc_create_league_with_season(text, jsonb, text) from public, anon;
grant execute on function public.tdc_create_league_with_season(text, jsonb, text) to authenticated;
