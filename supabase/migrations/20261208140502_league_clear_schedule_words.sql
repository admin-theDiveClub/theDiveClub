-- Run the night > Clear the schedule (and Make the schedule again) with a
-- finished match on it: the refusal said "signed by both captains" whatever
-- finished the match, a director's published score included (docs/design/
-- new-ui.md §9, P4). It now says the match is finished and what to do: clear
-- that match's result first. The rule is as it was (UV, 25 Oct: a finished
-- night stays on its fixture); only the sentence changes. The function's text
-- is the reset database's with that one change (CLAUDE.md §9).

CREATE OR REPLACE FUNCTION public.tdc_clear_league_fixtures(p_league_season_id uuid, p_detach_matches boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_n      integer;
	v_played integer;
	v_signed integer;
begin
	if not private.tdc_can_run_league(p_league_season_id) then
		raise exception 'Only the people running this league can clear its fixtures.';
	end if;

	-- A finished match stays on its fixture (UV, 25 Oct: a signed night), so a
	-- schedule holding one cannot be cleared or replaced, confirmed or not.
	-- Finished is signed by both captains, a singles card agreed, or a
	-- director's published score, so the refusal says finished and the way
	-- through (8 Dec: it said "signed by both captains" for all three).
	select count(*) into v_signed
	from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	join public.tbl_matches m on m.id = f.match_id
	where st.competition_id = p_league_season_id and m.status = 'complete'
		and private.tdc_is_league_season(p_league_season_id);

	if v_signed > 0 then
		raise exception
			'% finished, so the schedule cannot be cleared or replaced. Clear % first (open the match, then Clear result), or add, move or remove the matches still to play instead.',
			case when v_signed = 1 then 'One match is' else v_signed || ' matches are' end,
			case when v_signed = 1 then 'that match''s result' else 'those matches'' results' end;
	end if;

	select count(*) into v_played
	from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	where st.competition_id = p_league_season_id and f.match_id is not null
		and private.tdc_is_league_season(p_league_season_id);

	-- Same shape as tdc_clear_draw: the matches are kept, but they stop being
	-- part of a schedule, and that is worth being asked about once.
	if v_played > 0 and not p_detach_matches then
		raise exception
			'This season has already started: % % attached to the fixtures. Clearing keeps % (nothing is deleted) but takes the schedule away. Confirm to go ahead.',
			v_played,
			case when v_played = 1 then 'match is' else 'matches are' end,
			case when v_played = 1 then 'it' else 'them' end;
	end if;

	delete from public.tbl_fixtures f
	using public.tbl_stages st
	where st.id = f.stage_id and st.competition_id = p_league_season_id
		and private.tdc_is_league_season(p_league_season_id);
	get diagnostics v_n = row_count;
	perform private.tdc_settle_league_nights(p_league_season_id);
	return v_n;
end;
$function$;
