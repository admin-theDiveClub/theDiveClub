-- A tournament of teams' Individual table (UV, 20 Dec: "Everything else should
-- function in the same way as a tournament"; individual standings kept, as a
-- second view, in a tournament of teams too). Each player who played in its
-- team matches, with their counts by the league's own names
-- (tdc_league_standings' players, private.tdc_standing_vars), counted as a
-- profile counts them (players.md, "How it counts"): a finished match's
-- frames, a player's own, even where a director's score overrules them; a
-- director's score over a match with no frames as that many frames, naming
-- no player but a singles match's own two. A match won or lost by its
-- score, the director's where there is one. Their side is the entry they
-- played for most. Signed in, as the draw is (tdc_tournament_draw).

create or replace function public.tdc_tournament_players(p_tournament_id uuid)
returns jsonb
language sql
stable security definer
set search_path to ''
as $function$
	with counted as (
		select m.id, f.home_entry_id, f.away_entry_id,
			o.home_score as set_home, o.away_score as set_away, o.reason as set_reason,
			m.home_player_id, m.away_player_id
		from public.tbl_fixtures f
		join public.tbl_stages fs on fs.id = f.stage_id
		join public.tbl_matches m on m.id = f.match_id
		left join public.tbl_match_result_override o on o.match_id = m.id and o.published_at is not null
		where fs.competition_id = p_tournament_id
			and private.tdc_is_tournament(p_tournament_id)
			and (m.status = 'complete' or o.match_id is not null)
			and f.home_entry_id is not null and f.away_entry_id is not null
	),
	fr as (
		select f.id, f.match_id, f.winner_side, f.result_event, f.break_side,
			case when f.started_at is not null and f.ended_at is not null
				then greatest(extract(epoch from f.ended_at - f.started_at) - f.paused_seconds, 0) / 60.0
			end as minutes
		from public.tbl_frames f
		join counted c on c.id = f.match_id
		where f.status = 'complete'
		union all
		select null::uuid, c.id, g.side, case when c.set_reason = 'Walkover' then 'default' end, null, null
		from counted c
		cross join lateral (
			select 'home'::text as side from generate_series(1, c.set_home)
			union all
			select 'away'::text from generate_series(1, c.set_away)
		) g
		where c.set_home is not null
			and not exists (select 1 from public.tbl_frames x where x.match_id = c.id and x.status = 'complete')
	),
	score as (
		select c.id as match_id, c.home_entry_id, c.away_entry_id,
			coalesce(c.set_home, count(fr.match_id) filter (where fr.winner_side = 'home')) as home_won,
			coalesce(c.set_away, count(fr.match_id) filter (where fr.winner_side = 'away')) as away_won
		from counted c
		left join fr on fr.match_id = c.id
		group by c.id, c.home_entry_id, c.away_entry_id, c.set_home, c.set_away
	),
	sides as (
		select match_id, home_entry_id as entry_id, 'home'::text as side, home_won as mine, away_won as theirs from score
		union all
		select match_id, away_entry_id, 'away', away_won, home_won from score
	),
	side_frames as (
		select s.entry_id, s.side, fr.*
		from sides s
		join fr on fr.match_id = s.match_id
	),
	player_frames as (
		select p.player_id, sf.*
		from side_frames sf
		join public.tbl_frame_participants p on p.frame_id = sf.id and p.side = sf.side
		union all
		select case sf.side when 'home' then c.home_player_id else c.away_player_id end, sf.*
		from side_frames sf
		join counted c on c.id = sf.match_id
		where sf.id is null
			and case sf.side when 'home' then c.home_player_id else c.away_player_id end is not null
	),
	-- Each player once, with the entry they played for most
	people as (
		select distinct on (pf.player_id) pf.player_id, pf.entry_id
		from player_frames pf
		group by pf.player_id, pf.entry_id
		order by pf.player_id, count(*) desc, pf.entry_id
	)
	select coalesce(jsonb_agg(jsonb_build_object(
		'player_id', pl.id,
		'display_name', pl.display_name,
		'full_name', nullif(trim(concat_ws(' ', pl.first_name, pl.last_name)), ''),
		'surname', nullif(trim(pl.last_name), ''),
		'avatar_path', pl.avatar_path,
		'entrant_id', pe.entry_id,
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
			'frames_timed', fs.timed
		)
	) order by pl.display_name), '[]'::jsonb)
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
	) ms;
$function$;

revoke execute on function public.tdc_tournament_players(uuid) from public, anon;
grant execute on function public.tdc_tournament_players(uuid) to authenticated;
