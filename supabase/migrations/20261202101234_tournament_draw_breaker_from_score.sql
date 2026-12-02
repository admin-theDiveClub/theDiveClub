-- Who breaks now, when the director enters the score (UV, 2 Dec 2026).
--
-- UV: "break marker is still not moving to the player that is breaking in the
-- frame". 20261202093417's break_side_now counted only the frames recorded on
-- the scorecard. A director's score (Rounds' steppers, a draft or published
-- tbl_match_result_override) records no frames, so the draw went on saying
-- frame 1 was being played and kept the cue ball on the lag's winner. Seen on
-- production: BC Demo, round 2 match 1, away won the lag, the director's draft
-- at 0-1, no frames; frame 2 is on and home breaks it, the draw said away.
--
-- Now the frame being played is the later of the two: the one the frames give
-- (as before) and the director's score plus one. Its breaker:
--   - set on that frame at the table: that side (as before);
--   - the frame before it recorded: private.tdc_break_side_for_frame (as before);
--   - the frame before it known only from the director's score: alternate
--     breaks take turns from the lag's winner (tdc_break_side_for_frame
--     already does this when the frame before has no row); winner breaks and
--     loser breaks give nobody, since a score does not say who won the last
--     frame (Claude's: no cue ball rather than a wrong one).
--
-- Patched from 20261202093417's text, taken from a freshly reset database:
-- the frame number, prev_recorded and the breaker's case, nothing else. The
-- return type is unchanged, so create or replace keeps its grants;
-- tdc_public_draw names its columns and is untouched.

CREATE OR REPLACE FUNCTION public.tdc_tournament_draw(p_tournament_id uuid)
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
			then coalesce(bn.break_side,
				case when bn.frame_no > 1 and not bn.prev_recorded
						and m.rules->>'break_determination' in ('winner_breaks', 'loser_breaks')
					then null
					else private.tdc_break_side_for_frame(m.id, bn.frame_no) end) end
	from public.tbl_tournament_fixtures f
	left join public.tbl_matches m              on m.id = f.match_id
	left join lateral (
		select n.frame_no,
			(select fr.break_side from public.tbl_frames fr
				where fr.match_id = m.id and fr.frame_no = n.frame_no
					and fr.status in ('pending', 'in_progress')
				limit 1) as break_side,
			exists (select 1 from public.tbl_frames fr
				where fr.match_id = m.id and fr.frame_no = n.frame_no - 1) as prev_recorded
		from (select greatest(coalesce(
			(select min(fr.frame_no) from public.tbl_frames fr
				where fr.match_id = m.id and fr.status in ('pending', 'in_progress')),
			(select max(fr.frame_no) from public.tbl_frames fr where fr.match_id = m.id) + 1,
			1),
			(select ov.home_score + ov.away_score + 1 from public.tbl_match_result_override ov
				where ov.match_id = m.id)) as frame_no) n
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
