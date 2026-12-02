-- Who breaks now, on the draw (UV, 2 Dec 2026).
--
-- UV, the tournament follow page's TV: "Where we know which team is currently
-- breaking, we should show the lag icon to the left of their score but small";
-- then "the icon is supposed to move to the side that is breaking in each
-- frame. Not just for who won the lag". The draw gave only the lag's winner
-- (first_break_side), who breaks frame 1; who breaks a later frame follows the
-- match's break rule and the frames before it.
--
-- tdc_tournament_draw gains break_side_now: 'home', 'away' or null. For a
-- match being played (not complete or abandoned) that records breaks, the
-- side breaking the frame being played now: that frame is the lowest-numbered
-- one pending or in progress, otherwise the one after the last. Its own
-- break_side when set (a breaker chosen at the table), otherwise
-- private.tdc_break_side_for_frame, the rule the match page and the frame
-- actions use (alternate, winner breaks, loser breaks; null for a lag each
-- frame or by schedule, and before the lag). Null for every other row.
--
-- Patched from 20261202063345's text, taken from a freshly reset database:
-- the new column at the end and the join it reads, nothing else. Dropped and
-- made again because its return type changes; its grants redone.
-- tdc_public_draw names its columns from this one, so it is unchanged and a
-- signed-out visitor sees no breaker.

drop function public.tdc_tournament_draw(uuid);
CREATE FUNCTION public.tdc_tournament_draw(p_tournament_id uuid)
 RETURNS TABLE(fixture_id uuid, bracket text, round integer, "position" integer, home_entrant_id uuid, home_name text, home_seed integer, home_source text, away_entrant_id uuid, away_name text, away_seed integer, away_source text, match_id uuid, match_status text, home_frames integer, away_frames integer, overridden boolean, override_stale boolean, override_reason text, card_state text, published boolean, needs_approval boolean, objection boolean, winner_entrant_id uuid, advanced_entrant_id uuid, advance_reason text, home_feeder_id uuid, home_feeder_bracket text, home_feeder_round integer, home_feeder_position integer, away_feeder_id uuid, away_feeder_bracket text, away_feeder_round integer, away_feeder_position integer, home_avatar text, home_full_name text, away_avatar text, away_full_name text, home_player_id uuid, away_player_id uuid, home_surname text, away_surname text, track_breaks boolean, first_break_side text, pool smallint, table_no integer, table_manual boolean, break_side_now text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select f.id, f.bracket, f.round, f.position,
		f.home_entrant_id, hp.display_name, he.seed, f.home_source_type,
		f.away_entrant_id, ap.display_name, ae.seed, f.away_source_type,
		f.match_id, m.status,
		s.home_score, s.away_score,
		coalesce(s.overridden, false), coalesce(s.stale, false), o.reason,
		cs->>'state',
		coalesce((cs->>'published')::boolean, false),
		coalesce(m.rules->>'approval_mode', 'none') in ('coordinator_approval', 'both'),
		cs ? 'objection',
		(select x.winner_entrant_id from private.tdc_fixture_outcome(f.id) x),
		f.advanced_entrant_id, f.advance_reason,
		hf.id, hf.bracket, hf.round, hf.position,
		af.id, af.bracket, af.round, af.position,
		hp.avatar_path, nullif(trim(concat_ws(' ', hp.first_name, hp.last_name)), ''),
		ap.avatar_path, nullif(trim(concat_ws(' ', ap.first_name, ap.last_name)), ''),
		he.player_id, ae.player_id,
		nullif(trim(hp.last_name), ''), nullif(trim(ap.last_name), ''),
		case when m.id is not null then coalesce((m.rules->>'track_breaks')::boolean, false) end,
		m.first_break_side,
		f.pool,
		f.table_no, f.table_manual,
		case when m.id is not null and m.status not in ('complete', 'abandoned')
				and coalesce((m.rules->>'track_breaks')::boolean, false)
			then coalesce(bn.break_side, private.tdc_break_side_for_frame(m.id, bn.frame_no)) end
	from public.tbl_tournament_fixtures f
	left join public.tbl_matches m              on m.id = f.match_id
	left join lateral (
		select n.frame_no,
			(select fr.break_side from public.tbl_frames fr
				where fr.match_id = m.id and fr.frame_no = n.frame_no
					and fr.status in ('pending', 'in_progress')
				limit 1) as break_side
		from (select coalesce(
			(select min(fr.frame_no) from public.tbl_frames fr
				where fr.match_id = m.id and fr.status in ('pending', 'in_progress')),
			(select max(fr.frame_no) from public.tbl_frames fr where fr.match_id = m.id) + 1,
			1) as frame_no) n
	) bn on m.id is not null
	left join lateral private.tdc_match_score(f.match_id) s on f.match_id is not null
	left join lateral (select private.tdc_card_state(f.match_id) as cs) c on f.match_id is not null
	left join public.tbl_match_result_override o on o.match_id = f.match_id
	left join public.tbl_tournament_entrants he on he.id = f.home_entrant_id
	left join public.tbl_players hp             on hp.id = he.player_id
	left join public.tbl_tournament_entrants ae on ae.id = f.away_entrant_id
	left join public.tbl_players ap             on ap.id = ae.player_id
	left join public.tbl_tournament_fixtures hf on hf.id = f.home_source_ref
		and f.home_source_type in ('winner_of', 'loser_of')
	left join public.tbl_tournament_fixtures af on af.id = f.away_source_ref
		and f.away_source_type in ('winner_of', 'loser_of')
	where f.tournament_id = p_tournament_id
	order by f.bracket, f.round, f.position;
$function$
;

revoke execute on function public.tdc_tournament_draw(uuid) from public, anon;
grant execute on function public.tdc_tournament_draw(uuid) to authenticated;
