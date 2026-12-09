-- A disputed card keeps its rules when a director changes the competition's
-- (UV, 9 Dec, on the panel: "Which matches should follow a director's rule
-- change?" "Not started and in progress (card not yet submitted)").
-- 20261209121219 let a disputed card follow too; a disputed card has been
-- handed in once, so it now keeps the rules it was played under, as a
-- submitted, agreed or published card does.
--
-- private.tdc_match_follows_rules: the live text with one change, the card
-- states it follows in ('in_progress' alone, 'disputed' taken out). Same
-- signature, so create or replace keeps its grants (none: private).

CREATE OR REPLACE FUNCTION private.tdc_match_follows_rules(p_match_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select coalesce((
		select m.status is distinct from 'abandoned'
			and m.home_side_kind = 'player' and m.away_side_kind = 'player'
			and (exists (select 1 from public.tbl_frames fr where fr.match_id = m.id)
				or exists (select 1 from public.tbl_match_events ev where ev.match_id = m.id))
			and (private.tdc_card_state(m.id)->>'state') = 'in_progress'
			and not coalesce(private.tdc_is_published(m.id), false)
		from public.tbl_matches m
		where m.id = p_match_id
	), false);
$function$;
