-- Two faults on a tournament's draw (docs/STATUS.md §6; UV, 8 Dec: fix them).
--
-- 1. tdc_cascade_draw left an away place filled when it should empty. Its
--    away update is guarded against one entrant arriving in both places
--    ("home is distinct from who should be here"), and that guard is false
--    when the home place is empty and the away place should empty too (null
--    against null), so a player moved on by a result since taken back stayed
--    in the next round, and the cascade ran its ten passes changing nothing.
--    Found 27 Nov on Basil's draw, whose places 20261127195047 set by hand.
--    The guard now holds only for an entrant arriving, never for a place
--    emptying.
--
-- 2. A match locked at 0-0 with no result (27 Nov, Basil's). A score set by
--    hand and published (Publish on the match's card) finishes the match;
--    taking that score off again (Use the frames, tdc_clear_match_override)
--    deleted it and nothing else, so a match with no frame played was left
--    finished and approved with no result, and tdc_approve_card rightly
--    refuses to publish nothing. Taking a published score off a match with no
--    frames now moves the card on and opens the match again, exactly as
--    setting a draft score does (tdc_set_match_override). A match with frames
--    is as it was: its frames are its result.
--
-- Each function's text is the reset database's with only that change
-- (CLAUDE.md §9). Test 156.


CREATE OR REPLACE FUNCTION public.tdc_cascade_draw(p_tournament_id uuid, p_apply boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t        public.tbl_tournaments%rowtype;
	v_report   jsonb := jsonb_build_array();
	v_detached jsonb := jsonb_build_array();
	v_cleared  jsonb := jsonb_build_array();
	v_d        record;
	v_f        public.tbl_tournament_fixtures%rowtype;
	v_pass     integer := 0;
	v_changed  integer;
	v_name     text;
	v_was      text;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;

	-- Manual progression means the TD moves people themselves. Cascading would
	-- be the system overruling them, which is the opposite of what the setting
	-- is for.
	if v_t.progression <> 'automatic' then
		return jsonb_build_object(
			'applied', false,
			'note', 'This tournament is set to move people by hand, so nothing is cascaded.',
			'changes', jsonb_build_array());
	end if;

	begin
		loop
			v_pass := v_pass + 1;
			-- A late bye that is no longer true goes first (28 Nov), so the
			-- drift below takes its player back out of the slot above.
			v_changed := private.tdc_refresh_late_byes(p_tournament_id);

			for v_d in
				select * from private.tdc_draw_drift(p_tournament_id)
			loop
				select * into v_f from private.v_tournament_fixtures where id = v_d.fixture_id;

				select p.display_name into v_was
				from public.tbl_tournament_entrants e
				join public.tbl_players p on p.id = e.player_id
				where e.id = v_d.now_entrant;

				select p.display_name into v_name
				from public.tbl_tournament_entrants e
				join public.tbl_players p on p.id = e.player_id
				where e.id = v_d.should_be;

				v_report := v_report || jsonb_build_object(
					'bracket', v_d.bracket, 'round', v_d.round, 'position', v_d."position",
					'side', v_d.side,
					'was', coalesce(v_was, 'nobody'),
					'now', coalesce(v_name, 'nobody'));

				-- The match in this fixture was between two particular people.
				-- If either of them is changing, it is no longer this fixture's
				-- match. It keeps its frames and stops belonging to the draw.
				if v_f.match_id is not null then
					v_detached := v_detached || jsonb_build_object(
						'round', v_d.round, 'position', v_d."position",
						'match_id', v_f.match_id,
						'frames', (select count(*) from public.tbl_frames x where x.match_id = v_f.match_id),
						'published', private.tdc_is_published(v_f.match_id));
					update public.tbl_fixtures set match_id = null where id = v_f.id;
				end if;

				-- A walkover awarded to somebody who is no longer in this
				-- fixture is not a result any more.
				if v_f.advanced_entrant_id is not null
					and v_f.advanced_entrant_id is distinct from v_d.should_be
					and v_f.advanced_entrant_id = v_d.now_entrant then
					v_cleared := v_cleared || jsonb_build_object(
						'round', v_d.round, 'position', v_d."position",
						'reason', v_f.advance_reason);
					update public.tbl_fixtures
					set advanced_entry_id = null, advance_reason = null
					where id = v_f.id;
				end if;

				if v_d.side = 'home' then
					-- Two players swapping (the grand-final reset when the
					-- other player wins the grand final, 28 Nov): the away slot
					-- is emptied for a moment and refilled by the next pass,
					-- rather than holding one person twice.
					update public.tbl_fixtures
					set home_entry_id = v_d.should_be,
						away_entry_id = case when away_entry_id = v_d.should_be then null else away_entry_id end
					where id = v_f.id;
				else
					-- Guards the sides-differ constraint: the same entrant
					-- arriving in both slots means the bracket is wired wrong,
					-- and leaving the slot empty is better than failing the
					-- whole cascade. A place emptying is never that (8 Dec: with
					-- the home place empty too, null against null held it back
					-- and the player stayed).
					update public.tbl_fixtures
					set away_entry_id = v_d.should_be
					where id = v_f.id and (v_d.should_be is null or home_entry_id is distinct from v_d.should_be);
				end if;

				v_changed := v_changed + 1;
			end loop;

			exit when v_changed = 0 or v_pass >= 10;
		end loop;

		-- Fill anything that is now fillable and start what is ready, so the
		-- draw comes back consistent rather than half-moved.
		perform public.tdc_resolve_draw(p_tournament_id);

		if not p_apply then
			-- Abort the subtransaction. Everything above is undone; v_report,
			-- v_detached and v_cleared are plpgsql variables and survive.
			raise exception 'TDC rehearsal' using errcode = 'TDCDR';
		end if;
	exception
		when sqlstate 'TDCDR' then
			null;
	end;

	return jsonb_build_object(
		'applied', p_apply,
		'changes', v_report,
		'detached', v_detached,
		'awards_cleared', v_cleared,
		'passes', v_pass);
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_clear_match_override(p_match_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_published boolean;
begin
	if not private.tdc_can_override_match(p_match_id) then
		raise exception 'Only the people running the competition this match belongs to can clear its score.';
	end if;

	select o.published_at is not null into v_published
	from public.tbl_match_result_override o where o.match_id = p_match_id;

	delete from public.tbl_match_result_override where match_id = p_match_id;

	-- A published score taken off a match with no frame played leaves no
	-- result at all, yet the match stayed finished and approved: locked at
	-- 0-0 (8 Dec). The card moves on, so the approval that published the
	-- score no longer stands, and the match is open again, as when a draft
	-- score is set (tdc_set_match_override). With frames, they are the result.
	if coalesce(v_published, false)
		and not exists (select 1 from public.tbl_frames fr where fr.match_id = p_match_id) then
		update public.tbl_matches
		set card_version = card_version + 1,
			status = case when status = 'complete' then 'scheduled' else status end,
			ended_at = case when status = 'complete' then null else ended_at end
		where id = p_match_id;
	end if;
end;
$function$;
