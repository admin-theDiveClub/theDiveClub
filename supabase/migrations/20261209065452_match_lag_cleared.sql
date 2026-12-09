-- The lag set back to nobody (UV, 9 Dec: "Lag should be able to be set back
-- to none").
--
-- tdc_update_match_settings keeps the lag it has when given none
-- (coalesce(p_first_break_side, first_break_side)), so a lag, once set, could
-- only be changed to the other player. This clears it. Its guards are
-- tdc_update_match_settings's own, copied from its latest definition
-- (20261015180000_lock_agreed_cards.sql): signed in, the match there, whoever
-- may edit it (private.tdc_can_edit_match), not abandoned, not agreed by both.
-- Then, as that function does after a change of lag, every frame's break side
-- worked from the rule again (tdc_rederive_break_sides): with no lag, a frame
-- whose breaker followed from it has none; a breaker set by hand
-- (break_side_manual) is kept. Setting the lag again works them out again.

create function public.tdc_clear_match_lag(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_status text;
	v_breaks integer;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select status into v_status from public.tbl_matches where id = p_match_id;
	if v_status is null then
		raise exception 'TDC (Error): match % not found.', p_match_id;
	end if;

	if not private.tdc_can_edit_match(p_match_id) then
		raise exception 'You are not on this match and cannot change its settings.';
	end if;

	if v_status = 'abandoned' then
		raise exception 'This match was abandoned. Its settings can no longer be changed.';
	end if;

	if (private.tdc_card_state(p_match_id)->>'state') = 'agreed' then
		raise exception 'Both players have agreed this scorecard. Reopen it before changing anything.';
	end if;

	update public.tbl_matches
	set first_break_side = null,
		card_version     = card_version + 1
	where id = p_match_id;

	v_breaks := public.tdc_rederive_break_sides(p_match_id);

	return jsonb_build_object('breaks_changed', v_breaks);
end;
$$;
revoke execute on function public.tdc_clear_match_lag(uuid) from public, anon;
grant execute on function public.tdc_clear_match_lag(uuid) to authenticated;
