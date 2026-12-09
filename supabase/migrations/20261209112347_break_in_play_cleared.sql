-- The break event of the frame in play can be cleared (UV, 9 Dec: "clicking
-- on a selected break event should clear the event"; match.js, setOutcome).
-- tdc_set_break_in_play (20261030155332_match_break_in_play) took one of the
-- four events only; a null now clears it, so another phone and a reload see
-- the frame with no break event again. Patched from that definition: only
-- the check on p_break_outcome changes, and a clear empties the frame number
-- and card version with it, as tbl_matches_break_in_play_whole requires.

create or replace function public.tdc_set_break_in_play(p_match_id uuid, p_frame_no integer, p_break_outcome text)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
	v_match public.tbl_matches%rowtype;
	v_next integer;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select * into v_match from public.tbl_matches where id = p_match_id;
	if v_match.id is null then
		raise exception 'TDC (Error): match % not found.', p_match_id;
	end if;

	-- Whoever may score the match: the same rule as recording a frame
	if not private.tdc_can_edit_match(p_match_id) then
		raise exception 'Only the people scoring this match can enter its break event.';
	end if;

	if private.tdc_card_is_locked(p_match_id) then
		raise exception 'This scorecard is settled, so no frame is in play.';
	end if;

	-- Null clears it: the break event tapped again (UV, 9 Dec: "clicking on a
	-- selected break event should clear the event")
	if p_break_outcome is not null and p_break_outcome not in ('dry', 'in', 'scratch', 'foul') then
		raise exception 'TDC (Error): % is not a break event.', p_break_outcome;
	end if;

	-- Only the frame in play: one numbered after the last saved. A phone
	-- that has not seen a frame someone else saved is told so.
	select coalesce(max(frame_no), 0) + 1 into v_next from public.tbl_frames where match_id = p_match_id;
	if p_frame_no is distinct from v_next then
		raise exception 'Someone else has scored this match: frame % is the one in play.', v_next
			using errcode = 'TDC01';
	end if;

	-- Cleared, all three go (tbl_matches_break_in_play_whole)
	update public.tbl_matches
	set break_in_play = p_break_outcome,
		break_in_play_frame_no = case when p_break_outcome is null then null else p_frame_no end,
		break_in_play_card_version = case when p_break_outcome is null then null else v_match.card_version end
	where id = p_match_id;
end;
$function$;

revoke execute on function public.tdc_set_break_in_play(uuid, integer, text) from public, anon;
grant  execute on function public.tdc_set_break_in_play(uuid, integer, text) to authenticated;
