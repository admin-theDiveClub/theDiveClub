-- My Matches shows the opponent's picture, as a profile's matches do (UV, 15 Dec:
-- one match row on every page; docs/STATUS-detail.md PN1).
--
-- tdc_my_match_list sends three more columns, last: opponent_player_id,
-- opponent_avatar and opponent_team_picture, worked out as tdc_player_profile
-- does (a team night has the team's picture and no player). Null where I am the
-- referee: there is no opponent. Dropped and made again, as its columns change;
-- the rest of its text is 20261208064541's, untouched.

drop function public.tdc_my_match_list(integer);

create function public.tdc_my_match_list(p_limit integer default 50)
returns table (
	id uuid, played_at timestamptz, status text, sanctioned boolean, my_side text, opponent text,
	my_frames integer, their_frames integer, frames_played integer, win_condition text, target integer,
	discipline text, card_state jsonb, needs_me boolean, refereeing boolean, team_match boolean, card_role text,
	kind text,              -- league | tournament | social
	competition_id uuid,    -- the league season or the tournament; null for a social match
	competition text,       -- its name (a league's name, not its season's)
	doubles boolean,
	opponent_player_id uuid,     -- seat 1 of the other side in doubles; null for a team
	opponent_avatar text,
	opponent_team_picture text
)
language sql
stable security definer
set search_path to ''
as $function$
	select m.id, m.played_at, m.status, m.sanctioned, m.my_side, m.opponent,
		m.my_frames, m.their_frames, m.frames_played, m.win_condition, m.target,
		m.discipline, m.card_state, m.needs_me, m.refereeing, m.team_match, m.card_role,
		case when lf.id is not null then 'league' when tf.id is not null then 'tournament' else 'social' end,
		coalesce(lf.id, tf.id),
		coalesce(lg.name, tn.name),
		-- Doubles, as tdc_player_profile says it (20261119124608)
		exists (select 1 from public.tbl_matches x
			join public.tbl_entities d on d.id in (x.home_entity_id, x.away_entity_id) and d.kind = 'pair' and not d.saved
			join public.tbl_members ds on ds.entity_id = d.id
			where x.id = m.id),
		op.id, op.avatar_path, ot.picture_path
	from public.tdc_my_matches(p_limit) m
	left join lateral (select private.tdc_league_season_of_match(m.id) as id) lf on true
	left join public.tbl_competitions ls on ls.id = lf.id
	left join public.tbl_series lg on lg.id = ls.series_id
	left join lateral (select private.tdc_match_competition(m.id) as id) tf on true
	left join public.tbl_competitions tn on tn.id = tf.id
	-- The other side, as tdc_player_profile finds it
	left join public.tbl_matches om on om.id = m.id and not m.refereeing
	left join lateral (select case when m.my_side = 'home' then om.away_side_kind else om.home_side_kind end as kind) k on true
	left join public.tbl_players op on k.kind <> 'team'
		and op.id = case when m.my_side = 'home' then om.away_player_id else om.home_player_id end
	left join lateral private.tdc_team_of(case when m.my_side = 'home' then om.away_team_id else om.home_team_id end) ot on k.kind = 'team'
	order by m.played_at desc;
$function$;

revoke execute on function public.tdc_my_match_list(integer) from public, anon;
grant execute on function public.tdc_my_match_list(integer) to authenticated;
