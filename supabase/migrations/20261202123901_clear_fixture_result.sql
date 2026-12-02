-- Clear result: a match's result undone, and the progression with it (UV,
-- 2 Dec: "As TD, I need a way to undo a result and have the progression
-- undone as well … I need to be able to reset to any state I need by editing
-- each match"; "Don't be so precious about deleting results since they can be
-- put in manually again afterwards"). Send back only reopens a card, Use the
-- frames only takes a hand-set score off, and Undo on a walkover only clears
-- the award: none took the winner back out of later rounds.
--
-- tdc_clear_fixture_result(fixture), whoever runs the tournament:
--
--   1. The fixture's own result goes.
--      A match is emptied in place, as the league night reset empties one
--      (20261118120357): every frame (and so its players, edit log and
--      accepted discrepancies), every card event, the score set by hand or
--      drafted, its notifications; status back to 'scheduled', started_at,
--      ended_at, the break, the referee cleared; card_version bumped so
--      nothing a page sends from before is accepted. The match row stays, so
--      a player's open /match/?id= link keeps working, and so do its table,
--      its frozen rules, its seats and its tournament link.
--      An award (walkover, withdrawal, decision) is cleared. A bye is refused:
--      it is the draw's shape, not a result.
--   2. The progression goes. Every slot fed by winner_of / loser_of that
--      fixture is emptied; where that later fixture had a match, the match is
--      deleted through tdc_delete_match (frames and all, with its deleted-match
--      record), and an award there is cleared. Then the same for the slots
--      those fed, down the draw. A slot placed by hand (source 'entrant') is
--      never touched, as tdc_resolve_draw never touches one.
--   3. Tables are handed again (private.tdc_assign_tables): a later match
--      that lost a player gives back an auto table; one set in advance stays.
--
-- Nothing refills by itself: the fixture has no result now, so
-- tdc_resolve_draw has nobody to move on until the score is entered again.
--
-- Not covered: a sanctioned tournament's later match cannot be deleted
-- (tdc_delete_match refuses, so the whole clear does); a knockout drawn from
-- group places (group_position) and a Swiss round already drawn are not
-- re-drawn.

create function public.tdc_clear_fixture_result(p_fixture_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_f       public.tbl_tournament_fixtures%rowtype;
	v_d       public.tbl_tournament_fixtures%rowtype;
	v_from    uuid[];   -- fixtures with no result now: the slots they fed are emptied
	v_next    uuid[];
	v_pass    integer := 0;
	v_slots   integer := 0;
	v_deleted integer := 0;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select * into v_f from public.tbl_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null then
		raise exception 'TDC (Error): match % not found on the draw.', p_fixture_id;
	end if;
	if not private.tdc_can_run_tournament(v_f.tournament_id) then
		raise exception 'Only the people running this tournament can clear a result.';
	end if;
	if v_f.advance_reason = 'bye' then
		raise exception 'A bye is the shape of the draw, not a result, so there is nothing to clear.';
	end if;
	if v_f.match_id is null and v_f.advanced_entrant_id is null then
		raise exception 'This match has no result to clear.';
	end if;

	-- One correction at a time on a tournament, as tdc_assign_tables locks it.
	perform 1 from public.tbl_tournaments where id = v_f.tournament_id for update;

	-- 1. This fixture's own result.
	if v_f.match_id is not null then
		perform 1 from public.tbl_matches where id = v_f.match_id for update;

		-- Past the locked-card and rank guards on tbl_frames, as the league reset.
		perform set_config('tdc.card_unlock', 'on', true);
		delete from public.tbl_match_events          where match_id = v_f.match_id;
		delete from public.tbl_frame_change_accept   where match_id = v_f.match_id;
		delete from public.tbl_frames                where match_id = v_f.match_id;   -- participants cascade
		-- After the frames: deleting them writes log rows of its own.
		delete from public.tbl_frame_edit            where match_id = v_f.match_id;
		delete from public.tbl_match_result_override where match_id = v_f.match_id;
		delete from public.tbl_notifications         where match_id = v_f.match_id;
		update public.tbl_matches set
			status                     = 'scheduled',
			started_at                 = null,
			ended_at                   = null,
			first_break_side           = null,
			referee_player_id          = null,
			break_in_play              = null,
			break_in_play_frame_no     = null,
			break_in_play_card_version = null,
			card_version               = card_version + 1
		where id = v_f.match_id;
		perform set_config('tdc.card_unlock', 'off', true);
	else
		update public.tbl_tournament_fixtures
		set advanced_entrant_id = null, advance_reason = null
		where id = v_f.id;
	end if;

	-- 2. The progression, down the draw. Bounded as the cascade is: a draw is
	-- finite, and the bound keeps a wiring mistake from spinning.
	v_from := array[v_f.id];
	while cardinality(v_from) > 0 and v_pass < 64 loop
		v_pass := v_pass + 1;
		v_next := '{}';
		for v_d in
			select d.* from public.tbl_tournament_fixtures d
			where d.tournament_id = v_f.tournament_id
				and ((d.home_source_type in ('winner_of', 'loser_of') and d.home_source_ref = any (v_from)
						and d.home_entrant_id is not null)
					or (d.away_source_type in ('winner_of', 'loser_of') and d.away_source_ref = any (v_from)
						and d.away_entrant_id is not null))
			for update
		loop
			update public.tbl_tournament_fixtures set
				home_entrant_id = case
					when home_source_type in ('winner_of', 'loser_of') and home_source_ref = any (v_from) then null
					else home_entrant_id end,
				away_entrant_id = case
					when away_source_type in ('winner_of', 'loser_of') and away_source_ref = any (v_from) then null
					else away_entrant_id end,
				advanced_entrant_id = case when advance_reason = 'bye' then advanced_entrant_id end,
				advance_reason      = case when advance_reason = 'bye' then advance_reason end,
				-- Off the fixture first, then deleted, as a walkover on a
				-- started match does (tdc_set_fixture).
				match_id = null
			where id = v_d.id;
			v_slots := v_slots
				+ (case when v_d.home_source_type in ('winner_of', 'loser_of') and v_d.home_source_ref = any (v_from)
					and v_d.home_entrant_id is not null then 1 else 0 end)
				+ (case when v_d.away_source_type in ('winner_of', 'loser_of') and v_d.away_source_ref = any (v_from)
					and v_d.away_entrant_id is not null then 1 else 0 end);

			if v_d.match_id is not null then
				perform public.tdc_delete_match(v_d.match_id);
				v_deleted := v_deleted + 1;
			end if;
			v_next := v_next || v_d.id;
		end loop;
		v_from := v_next;
	end loop;

	-- 3. Tables.
	perform private.tdc_assign_tables(v_f.tournament_id);

	return jsonb_build_object('slots_emptied', v_slots, 'matches_deleted', v_deleted);
end;
$$;

revoke execute on function public.tdc_clear_fixture_result(uuid) from public, anon;
grant execute on function public.tdc_clear_fixture_result(uuid) to authenticated;
