-- The rest of the profile's statistics (UV, 18 Dec: "Add all the other
-- visualizations you suggested for player profile to the appropriate places";
-- the design canvas "Player profile: the stats upgrade"). Three reads:
--
--   tdc_player_profile    gains, a match: race_to (null unless a race to a
--                         number) and position (a finished team night's place
--                         in their side's order); a frame: secs (how long it
--                         was played, pauses off, only when scored live) and
--                         opponent_id (who was across the table)
--   tdc_player_field      gains frame_secs, the middle length of a live frame
--   tdc_player_opponents  new: the star's counts of everybody they have met,
--                         counted as the field counts them, so the page works
--                         out each opponent's rating (Beating better players)
--
-- Both patched from the definitions a fresh reset gave, not retyped. Nothing
-- new references tbl_players, so tdc_merge_players is unchanged.


-- ─── 1. The profile read ───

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
				'nationality', p.nationality,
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
				'venues', private.tdc_match_venue_list(c.id),
				-- The race, for Win from here and race lengths (18 Dec): null where the
				-- match is not a race to a number, and on a team night (the league's
				-- race is each frame's, not the night's).
				'race_to', case when c.rules ->> 'win_condition_type' = 'race_to'
					and not (c.home_side_kind = 'team' and c.away_side_kind = 'team')
					and c.rules ->> 'win_condition_target' ~ '^[0-9]+$'
					then (c.rules ->> 'win_condition_target')::integer end,
				-- A team night's place in their side's order (18 Dec), once the night is
				-- finished: the order is secret until both captains lock it.
				'position', case when c.status = 'complete' then (
					select o.lineup_slot from public.tbl_league_match_order o
					where o.match_id = c.id and o.side = c.side and o.player_id = p_player_id
					order by o.lineup_slot limit 1) end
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
				-- How long the frame was played, its pauses taken off (18 Dec, Time at
				-- the table): only a frame scored live has both times.
				'secs', case when f.started_at is not null and f.ended_at > f.started_at
					then greatest(0, round(extract(epoch from f.ended_at - f.started_at)) - coalesce(f.paused_seconds, 0))::integer end,
				-- The player across the table in this frame (UV, 20 Nov), by name, for the
				-- form's rows; a team night's frame names the individual, not their team.
				'opponent', (select q.display_name from public.tbl_frame_participants x
					join public.tbl_players q on q.id = x.player_id
					where x.frame_id = f.id and x.side <> fp.side limit 1),
				-- and who they are, for Rivals and Beating better players (18 Dec)
				'opponent_id', (select x.player_id from public.tbl_frame_participants x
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
				'opponent_id', op.id,
				'secs', null,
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
				'venues', private.tdc_season_venue_list(ls.id),
				'sanctioned', ls.sanctioned
			) order by ls.sanctioned desc, ls.created_at desc)
			from private.tdc_league_entrant(p_player_id) e
			join public.tbl_competitions ls on ls.id = e.league_season_id
			join public.tbl_series lg on lg.id = ls.series_id
			left join lateral private.tdc_team_of(e.team_id) t on true
			where e.status in ('active', 'inactive')
		), '[]'::jsonb)
	) into v_out;

	return v_out;
end;
$function$;


-- ─── 2. The field ───

CREATE OR REPLACE FUNCTION public.tdc_player_field()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_min constant integer := 20;
	v_out jsonb;
begin
	if (select auth.uid()) is null then
		raise exception 'Sign in to see where a player stands.';
	end if;

	with counted as (
		-- Finished matches, doubles left out (20261119124608)
		select m.id, m.home_side_kind, m.away_side_kind, m.home_player_id, m.away_player_id
		from public.tbl_matches m
		where m.status = 'complete'
			and not exists (select 1 from public.tbl_entities d
				where d.id in (m.home_entity_id, m.away_entity_id) and d.kind = 'pair' and not d.saved)
	),
	played as (
		select fp.player_id,
			f.winner_side = fp.side as won,
			case when f.break_side is null then null else f.break_side = fp.side end as broke,
			f.result_event
		from counted c
		join public.tbl_frames f on f.match_id = c.id and f.status = 'complete'
		join public.tbl_frame_participants fp on fp.frame_id = f.id
		where f.result_event is distinct from 'default'
	),
	entered as (
		-- A director's published score with no frames: each side's frames, won and lost
		select x.player_id, x.won, x.lost
		from counted c
		join public.tbl_match_result_override o on o.match_id = c.id
		cross join lateral private.tdc_match_score(c.id) s
		cross join lateral (values (c.home_player_id, s.home_score, s.away_score),
			(c.away_player_id, s.away_score, s.home_score)) x(player_id, won, lost)
		where c.home_side_kind = 'player' and c.away_side_kind = 'player'
			and o.published_at is not null
			and o.reason <> 'Moved through on the draw'
			and x.player_id is not null
			and not exists (select 1 from public.tbl_frames f where f.match_id = c.id and f.status = 'complete')
	),
	counts as (
		select player_id,
			sum(fp) as fp, sum(fw) as fw, sum(b) as b, sum(bw) as bw, sum(ob) as ob, sum(obw) as obw, sum(bf) as bf
		from (
			select player_id, 1 as fp, won::integer as fw,
				(broke is true)::integer as b, (broke is true and won)::integer as bw,
				(broke is false)::integer as ob, (broke is false and won)::integer as obw,
				(broke is true and won and result_event in ('break_and_finish', 'golden_break'))::integer as bf
			from played
			union all
			select player_id, (won + lost), won, 0, 0, 0, 0, 0
			from entered
		) z
		group by player_id
	),
	-- The star's spokes (TDCStar.LEAGUE_SPOKES): Win %, W | Own Brk, Lags Won,
	-- B&F | Own Brk, W | Opp Brk
	rates as (
		select 'win' as spoke, fw::numeric / fp as rate from counts where fp >= v_min
		union all select 'own', bw::numeric / b from counts where b >= v_min
		union all select 'lag', b::numeric / (b + ob) from counts where b + ob >= v_min
		union all select 'bf', bf::numeric / b from counts where b >= v_min
		union all select 'their', obw::numeric / ob from counts where ob >= v_min
	)
	select jsonb_build_object(
		'min', v_min,
		-- The middle length of a frame scored live, in seconds, its pauses taken off
		-- (18 Dec, Time at the table): the field's mark. Null with no such frame.
		'frame_secs', (
			select round(percentile_cont(0.5) within group (order by greatest(0, extract(epoch from f.ended_at - f.started_at) - coalesce(f.paused_seconds, 0))))::integer
			from counted c
			join public.tbl_frames f on f.match_id = c.id and f.status = 'complete'
			where f.started_at is not null and f.ended_at > f.started_at
				and f.result_event is distinct from 'default'),
		'spokes', jsonb_build_object(
			'win', '[]'::jsonb, 'own', '[]'::jsonb, 'lag', '[]'::jsonb, 'bf', '[]'::jsonb, 'their', '[]'::jsonb
		) || coalesce((
			select jsonb_object_agg(spoke, list)
			from (select spoke, jsonb_agg(round(rate, 4) order by rate) as list from rates group by spoke) s
		), '{}'::jsonb)
	) into v_out;

	return v_out;
end;
$function$;


-- ─── 3. Their opponents ───

create function public.tdc_player_opponents(p_player_id uuid)
returns jsonb
language plpgsql
stable security definer
set search_path = ''
as $function$
declare
	v_out jsonb;
begin
	if (select auth.uid()) is null then
		raise exception 'Sign in to see a player''s opponents.';
	end if;

	with faced as (
		-- Everybody across the table from them in a finished frame, or named
		-- against them in a finished singles match (a director's entered score)
		select x.player_id
		from public.tbl_frame_participants fp
		join public.tbl_frames f on f.id = fp.frame_id and f.status = 'complete'
		join public.tbl_frame_participants x on x.frame_id = f.id and x.side <> fp.side
		where fp.player_id = p_player_id and x.player_id is not null
		union
		select case when m.home_player_id = p_player_id then m.away_player_id else m.home_player_id end
		from public.tbl_matches m
		where m.status = 'complete' and p_player_id in (m.home_player_id, m.away_player_id)
			and m.home_player_id is not null and m.away_player_id is not null
	),
	counted as (
		-- Finished matches, doubles left out (20261119124608)
		select m.id, m.home_side_kind, m.away_side_kind, m.home_player_id, m.away_player_id
		from public.tbl_matches m
		where m.status = 'complete'
			and not exists (select 1 from public.tbl_entities d
				where d.id in (m.home_entity_id, m.away_entity_id) and d.kind = 'pair' and not d.saved)
	),
	played as (
		select fp.player_id,
			f.winner_side = fp.side as won,
			case when f.break_side is null then null else f.break_side = fp.side end as broke,
			f.result_event
		from counted c
		join public.tbl_frames f on f.match_id = c.id and f.status = 'complete'
		join public.tbl_frame_participants fp on fp.frame_id = f.id
		where f.result_event is distinct from 'default'
	),
	entered as (
		-- A director's published score with no frames: each side's frames, won and lost
		select x.player_id, x.won, x.lost
		from counted c
		join public.tbl_match_result_override o on o.match_id = c.id
		cross join lateral private.tdc_match_score(c.id) s
		cross join lateral (values (c.home_player_id, s.home_score, s.away_score),
			(c.away_player_id, s.away_score, s.home_score)) x(player_id, won, lost)
		where c.home_side_kind = 'player' and c.away_side_kind = 'player'
			and o.published_at is not null
			and o.reason <> 'Moved through on the draw'
			and x.player_id is not null
			and not exists (select 1 from public.tbl_frames f where f.match_id = c.id and f.status = 'complete')
	),
	counts as (
		select player_id,
			sum(fp) as fp, sum(fw) as fw, sum(b) as b, sum(bw) as bw, sum(ob) as ob, sum(obw) as obw, sum(bf) as bf
		from (
			select player_id, 1 as fp, won::integer as fw,
				(broke is true)::integer as b, (broke is true and won)::integer as bw,
				(broke is false)::integer as ob, (broke is false and won)::integer as obw,
				(broke is true and won and result_event in ('break_and_finish', 'golden_break'))::integer as bf
			from played
			union all
			select player_id, (won + lost), won, 0, 0, 0, 0, 0
			from entered
		) z
		where player_id in (select player_id from faced)
		group by player_id
	)
	select jsonb_build_object('opponents', coalesce(jsonb_agg(jsonb_build_object(
		'player_id', player_id, 'fp', fp, 'fw', fw, 'b', b, 'bw', bw, 'ob', ob, 'obw', obw, 'bf', bf)), '[]'::jsonb))
	into v_out from counts;

	return v_out;
end;
$function$;
revoke execute on function public.tdc_player_opponents(uuid) from public, anon;
grant execute on function public.tdc_player_opponents(uuid) to authenticated;
