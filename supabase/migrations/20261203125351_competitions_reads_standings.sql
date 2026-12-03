-- Competitions redesign, step 4, stage 2, area 6: the reads of the standings
-- come from the new tables: a league season's standings (signed in and
-- public), its average and the teams' stars, a tournament's group table
-- (docs/design/competitions-functions.md; STATUS-detail RD1).
--
-- Each function keeps its name, arguments and answers; only where it reads
-- from changes. The tests prove it, with the mirror's check at the end of
-- every file, and tools/competitions-move/compare-reads.sql proves it on a
-- copy of production (every function, every user, every row, before and
-- after this migration).
--
-- Moved here: tdc_league_standings, tdc_public_league_standings,
-- tdc_league_star_average, tdc_team_star_counts, tdc_tournament_table.
--
-- Claude's, detail (3 Dec), beside those of the earlier areas' migrations:
--   - a season's entrants come from private.tdc_season_entrants, its teams
--     from private.tdc_season_teams (a team of one named by its player, the
--     empty one not listed), a player's seasons from private.tdc_league_entrant.
--   - a table column's scope reads in today's words: 'team' in a league
--     season (the new tables say 'entry').
--   - a league function asked with a tournament's id finds nothing, and a
--     tournament's with a league season's, as before.
--   - the writers of this area (the table columns and their seeding) keep
--     their own lookups until §10's functions replace them (stage 3).

-- ─────────────────────────────────────────────────────────────────
-- A league season's standings, its average and the teams' stars
-- ─────────────────────────────────────────────────────────────────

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
			coalesce(m.away_team_id, f.away_entry_id) as away_team_id, m.status
		from public.tbl_fixtures f
		join public.tbl_stages fs on fs.id = f.stage_id
		join public.tbl_matches m on m.id = f.match_id
		where fs.competition_id = p_league_season_id
			and private.tdc_is_league_season(p_league_season_id)
			and (m.status = 'complete'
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
	),
	score as (
		select c.id as match_id, c.home_team_id, c.away_team_id,
			count(fr.id) filter (where fr.winner_side = 'home') as home_won,
			count(fr.id) filter (where fr.winner_side = 'away') as away_won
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
$function$
;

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
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_league_star_average(p_league_season_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if (select auth.uid()) is null then
		raise exception 'Sign in to see a league''s average.';
	end if;
	return (
		select jsonb_build_object(
			'fp', count(*),
			'fw', count(*) filter (where f.winner_side = fp.side),
			'b', count(*) filter (where f.break_side = fp.side),
			'bw', count(*) filter (where f.break_side = fp.side and f.winner_side = fp.side),
			'bf', count(*) filter (where f.break_side = fp.side and f.winner_side = fp.side
				and f.result_event in ('break_and_finish', 'golden_break')),
			'ob', count(*) filter (where f.break_side is not null and f.break_side <> fp.side),
			'obw', count(*) filter (where f.break_side is not null and f.break_side <> fp.side and f.winner_side = fp.side),
			'r', count(*) filter (where f.break_side = fp.side and f.break_outcome is not null),
			'i', count(*) filter (where f.break_side = fp.side and f.break_outcome = 'in')
		)
		from public.tbl_fixtures x
		join public.tbl_stages xs on xs.id = x.stage_id
		join public.tbl_matches m on m.id = x.match_id and m.status = 'complete'
		join public.tbl_frames f on f.match_id = m.id and f.status = 'complete'
		join public.tbl_frame_participants fp on fp.frame_id = f.id
		where xs.competition_id = p_league_season_id
			and private.tdc_is_league_season(p_league_season_id)
			and f.result_event is distinct from 'default'
			and not exists (select 1 from public.tbl_match_side_players d where d.match_id = m.id)
	);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_team_star_counts(p_league_season_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if (select auth.uid()) is null then
		raise exception 'Sign in to see the teams'' stars.';
	end if;
	return (
		with sides as (
			select x.match_id, x.home_entry_id as team_id, 'home'::text as side
			from public.tbl_fixtures x
			join public.tbl_stages xs on xs.id = x.stage_id
			where xs.competition_id = p_league_season_id and x.away_entry_id is not null
				and private.tdc_is_league_season(p_league_season_id)
			union all
			select x.match_id, x.away_entry_id, 'away'
			from public.tbl_fixtures x
			join public.tbl_stages xs on xs.id = x.stage_id
			where xs.competition_id = p_league_season_id and x.away_entry_id is not null
				and private.tdc_is_league_season(p_league_season_id)
		),
		nights as (
			select s.team_id,
				count(*) as scheduled,
				count(*) filter (where m.status = 'complete') as played
			from sides s
			left join public.tbl_matches m on m.id = s.match_id
			group by s.team_id
		),
		frames as (
			select s.team_id,
				count(*) as fp,
				count(*) filter (where f.winner_side = fp.side) as fw,
				count(*) filter (where f.break_side = fp.side) as b,
				count(*) filter (where f.break_side = fp.side and f.winner_side = fp.side) as bw,
				count(*) filter (where f.break_side = fp.side and f.winner_side = fp.side
					and f.result_event in ('break_and_finish', 'golden_break')) as bf,
				count(*) filter (where f.break_side is not null and f.break_side <> fp.side) as ob,
				count(*) filter (where f.break_side is not null and f.break_side <> fp.side and f.winner_side = fp.side) as obw,
				count(*) filter (where f.break_side = fp.side and f.break_outcome is not null) as r,
				count(*) filter (where f.break_side = fp.side and f.break_outcome = 'in') as i
			from sides s
			join public.tbl_matches m on m.id = s.match_id and m.status = 'complete'
			join public.tbl_frames f on f.match_id = m.id and f.status = 'complete'
			join public.tbl_frame_participants fp on fp.frame_id = f.id and fp.side = s.side
			where f.result_event is distinct from 'default'
				and not exists (select 1 from public.tbl_match_side_players d where d.match_id = m.id)
			group by s.team_id
		)
		select coalesce(jsonb_agg(jsonb_build_object(
			'team_id', t.id,
			'fp', coalesce(c.fp, 0), 'fw', coalesce(c.fw, 0),
			'b', coalesce(c.b, 0), 'bw', coalesce(c.bw, 0), 'bf', coalesce(c.bf, 0),
			'ob', coalesce(c.ob, 0), 'obw', coalesce(c.obw, 0),
			'r', coalesce(c.r, 0), 'i', coalesce(c.i, 0),
			'played', coalesce(n.played, 0), 'scheduled', coalesce(n.scheduled, 0)
		)), '[]'::jsonb)
		from private.tdc_season_teams(p_league_season_id) t
		left join nights n on n.team_id = t.id
		left join frames c on c.team_id = t.id
	);
end;
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- A tournament's group table
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tdc_tournament_table(p_tournament_id uuid)
 RETURNS TABLE(pool smallint, entrant_id uuid, player_id uuid, display_name text, avatar_path text, vars jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with fx as (
		select f.pool, f.home_entry_id as home_entrant_id, f.away_entry_id as away_entrant_id,
			f.advanced_entry_id as advanced_entrant_id, f.advance_reason,
			f.match_id is not null and private.tdc_is_published(f.match_id) as published,
			s.home_score, s.away_score
		from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		left join lateral private.tdc_match_score(f.match_id) s on f.match_id is not null
		where st.competition_id = p_tournament_id and f.bracket = 'group'
			and private.tdc_is_tournament(p_tournament_id)
			and f.home_entry_id is not null and f.away_entry_id is not null
	),
	sides as (
		select pool, home_entrant_id as me, advanced_entrant_id as won_by, advance_reason as why,
			published, home_score as mine, away_score as theirs from fx
		union all
		select pool, away_entrant_id, advanced_entrant_id, advance_reason,
			published, away_score, home_score from fx
		union all
		-- A Swiss bye (28 Nov) is a win, with no frames.
		select f.pool, f.advanced_entry_id, f.advanced_entry_id, 'bye', false, null::integer, null::integer
		from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where st.competition_id = p_tournament_id and f.bracket = 'group'
			and private.tdc_is_tournament(p_tournament_id)
			and f.advance_reason = 'bye' and f.advanced_entry_id is not null
	),
	results as (
		select pool, me,
			case
				when won_by is not null and why in ('walkover', 'withdrawal', 'decision', 'bye')
					then case when won_by = me then 'W' else 'L' end
				when won_by is null and published
					then case when mine > theirs then 'W' when mine < theirs then 'L' else 'D' end
			end as res,
			case when won_by is null and published then mine end as fw,
			case when won_by is null and published then theirs end as fl,
			(won_by = me and why = 'walkover') as wo
		from sides
	),
	counts as (
		select pool, me,
			count(res)::integer as played,
			count(*) filter (where res = 'W')::integer as won,
			count(*) filter (where res = 'D')::integer as drawn,
			count(*) filter (where res = 'L')::integer as lost,
			coalesce(sum(fw), 0)::integer as frames_won,
			coalesce(sum(fl), 0)::integer as frames_lost,
			count(*) filter (where wo)::integer as walkovers
		from results
		group by pool, me
	)
	select c.pool, c.me, p.id, p.display_name, p.avatar_path,
		jsonb_build_object(
			'points', 3 * c.won + c.drawn,
			'matches_played', c.played,
			'matches_won', c.won,
			'matches_drawn', c.drawn,
			'matches_lost', c.lost,
			'frames_played', c.frames_won + c.frames_lost,
			'frames_won', c.frames_won,
			'frames_lost', c.frames_lost,
			'walkovers_won', c.walkovers)
	from counts c
	join public.tbl_entries e on e.id = c.me
	join public.tbl_entities x on x.id = e.entity_id
	join public.tbl_players p on p.id = coalesce(x.solo_player_id, x.id)
	where (select auth.uid()) is not null
		or exists (select 1 from public.tbl_competitions t where t.id = p_tournament_id and t.is_listed)
	order by c.pool, p.display_name;
$function$
;
