-- Clear result steps back, and a match on the draw can be rewired (UV, 2 Dec:
-- "The undo is incomplete. It only clears the result but doesn't push the
-- progression back or fix the broken draw"; "I should be able to re-wire as
-- well"; earlier: "clear result and back-progress which should reset current
-- round, open previous match and undo the progression").
--
-- 20261202123901's Clear result only went forward: the match's result, and
-- whoever it had put through. Pressed on BC Demo's final (two players placed
-- by hand, so fed by nothing) it changed nothing that mattered. Now:
--
-- tdc_clear_fixture_result(fixture, p_back default true), whoever runs it:
--   1. A slot placed by hand (or emptied, so fed by nothing) in a knockout's
--      main draw past round 1 is wired back to the match in the round before
--      whose winner feeds nothing (the first such, by position), emptied.
--      Placing a player by hand replaces the slot's source with the player, so
--      the match it came from is otherwise lost.
--   2. One step back: each match feeding it (winner_of / loser_of) that has a
--      result is reopened, its result cleared and everything it moved on
--      taken back (private.tdc_clear_fixture_forward). That empties this
--      match's slots and deletes its match, and takes its own result out of
--      later rounds. A bye stays a bye, its player still through.
--   3. If its match is still there (round 1, or nothing before it had a
--      result), its own result is cleared in place and taken back, as before.
--   4. Tables are handed again.
--   With p_back false only 3 and 4: the walkover's Undo, which has no match
--   to step back from (UV agreed the plan, 2 Dec).
--   Nothing to do at all (no result, nothing before it to reopen, nothing to
--   wire back) is refused, so the director is told.
--
-- tdc_set_fixture_source (and so tdc_move_through, the drag on the draw) no
-- longer refuses a match that has started or been played: its result is taken
-- back out of later rounds (as Clear result) and the match is deleted, then the
-- slot is rewired. The rehearsal says so (match_removed, unwound) for the
-- page's question. "Don't be so precious about deleting results" (UV, 2 Dec).
-- Patched from 20261022150000's text; the refusal goes and one block is added.
--
-- private.tdc_clear_fixture_forward: 20261202123901's steps 1 and 2 as they
-- were, without the checks, the lock or the tables, so each caller does those
-- once.


-- ─── Whether a fixture has a result to clear. True or false, never null. ───
create function private.tdc_fixture_has_result(p_fixture_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
	select coalesce((
		select (f.advanced_entrant_id is not null and f.advance_reason is distinct from 'bye')
			or (f.match_id is not null and (
				exists (select 1 from public.tbl_frames x where x.match_id = f.match_id)
				or exists (select 1 from public.tbl_match_result_override o where o.match_id = f.match_id)
				or exists (select 1 from public.tbl_match_events e where e.match_id = f.match_id)
				or exists (select 1 from public.tbl_matches m where m.id = f.match_id and m.status in ('complete', 'abandoned'))))
		from public.tbl_tournament_fixtures f where f.id = p_fixture_id), false);
$$;
revoke execute on function private.tdc_fixture_has_result(uuid) from public, anon, authenticated;


-- ─── A fixture's result, and everything it moved on, taken back ───
create function private.tdc_clear_fixture_forward(p_fixture_id uuid)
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
	select * into v_f from public.tbl_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null then
		return jsonb_build_object('slots_emptied', 0, 'matches_deleted', 0);
	end if;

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
	elsif v_f.advance_reason is distinct from 'bye' then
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

	return jsonb_build_object('slots_emptied', v_slots, 'matches_deleted', v_deleted);
end;
$$;
revoke execute on function private.tdc_clear_fixture_forward(uuid) from public, anon, authenticated;


-- ─── Clear result ───
drop function public.tdc_clear_fixture_result(uuid);

create function public.tdc_clear_fixture_result(p_fixture_id uuid, p_back boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_f        public.tbl_tournament_fixtures%rowtype;
	v_src      public.tbl_tournament_fixtures%rowtype;
	v_format   text;
	v_side     text;
	v_type     text;
	v_ref      uuid;
	v_orphan   uuid;
	v_r        jsonb;
	v_slots    integer := 0;
	v_deleted  integer := 0;
	v_reopened integer := 0;
	v_rewired  integer := 0;
	v_own      boolean := false;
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

	-- One correction at a time on a tournament, as tdc_assign_tables locks it.
	select format into v_format from public.tbl_tournaments where id = v_f.tournament_id for update;

	-- 1. A slot placed by hand, or fed by nothing, wired back to the match in
	-- the round before whose winner now goes nowhere.
	if p_back and v_f.bracket = 'main' and v_f.round > 1
		and v_format in ('single_elimination', 'double_elimination', 'groups_knockout') then
		foreach v_side in array array['home', 'away'] loop
			select * into v_f from public.tbl_tournament_fixtures where id = p_fixture_id;
			v_type := case when v_side = 'home' then v_f.home_source_type else v_f.away_source_type end;
			continue when v_type is not null and v_type <> 'entrant';

			select o.id into v_orphan
			from public.tbl_tournament_fixtures o
			where o.tournament_id = v_f.tournament_id
				and o.bracket = 'main'
				and o.round = v_f.round - 1
				and not exists (
					select 1 from public.tbl_tournament_fixtures r
					where r.tournament_id = v_f.tournament_id
						and ((r.home_source_type = 'winner_of' and r.home_source_ref = o.id)
							or (r.away_source_type = 'winner_of' and r.away_source_ref = o.id)))
			order by o."position"
			limit 1;
			continue when v_orphan is null;

			update public.tbl_tournament_fixtures set
				home_source_type = case when v_side = 'home' then 'winner_of' else home_source_type end,
				home_source_ref  = case when v_side = 'home' then v_orphan    else home_source_ref  end,
				home_entrant_id  = case when v_side = 'home' then null        else home_entrant_id  end,
				away_source_type = case when v_side = 'away' then 'winner_of' else away_source_type end,
				away_source_ref  = case when v_side = 'away' then v_orphan    else away_source_ref  end,
				away_entrant_id  = case when v_side = 'away' then null        else away_entrant_id  end
			where id = p_fixture_id;
			v_rewired := v_rewired + 1;
		end loop;

		-- Its players changed: its result and what it moved on go, then its match.
		if v_rewired > 0 then
			select * into v_f from public.tbl_tournament_fixtures where id = p_fixture_id;
			v_r := private.tdc_clear_fixture_forward(p_fixture_id);
			v_slots := v_slots + (v_r->>'slots_emptied')::integer;
			v_deleted := v_deleted + (v_r->>'matches_deleted')::integer;
			if v_f.match_id is not null then
				update public.tbl_tournament_fixtures set match_id = null where id = p_fixture_id;
				perform public.tdc_delete_match(v_f.match_id);
				v_deleted := v_deleted + 1;
			end if;
		end if;
	end if;

	-- 2. One step back: each match feeding it that has a result is reopened,
	-- and what it moved on (this match among it) taken back.
	if p_back then
		foreach v_side in array array['home', 'away'] loop
			select * into v_f from public.tbl_tournament_fixtures where id = p_fixture_id;
			v_type := case when v_side = 'home' then v_f.home_source_type else v_f.away_source_type end;
			v_ref  := case when v_side = 'home' then v_f.home_source_ref  else v_f.away_source_ref  end;
			continue when v_type is null or v_type not in ('winner_of', 'loser_of');
			select * into v_src from public.tbl_tournament_fixtures where id = v_ref;
			continue when v_src.id is null or v_src.advance_reason = 'bye'
				or not private.tdc_fixture_has_result(v_src.id);

			v_r := private.tdc_clear_fixture_forward(v_src.id);
			v_slots := v_slots + (v_r->>'slots_emptied')::integer;
			v_deleted := v_deleted + (v_r->>'matches_deleted')::integer;
			v_reopened := v_reopened + 1;
		end loop;
	end if;

	-- 3. Its own result, where its match (or award) is still there.
	select * into v_f from public.tbl_tournament_fixtures where id = p_fixture_id;
	if v_f.match_id is not null
		or (v_f.advanced_entrant_id is not null and v_f.advance_reason is distinct from 'bye') then
		v_r := private.tdc_clear_fixture_forward(p_fixture_id);
		v_slots := v_slots + (v_r->>'slots_emptied')::integer;
		v_deleted := v_deleted + (v_r->>'matches_deleted')::integer;
		v_own := true;
	end if;

	if not v_own and v_reopened = 0 and v_rewired = 0 then
		raise exception 'This match has no result to clear, and nothing before it to reopen.';
	end if;

	-- 4. Tables.
	perform private.tdc_assign_tables(v_f.tournament_id);

	return jsonb_build_object('slots_emptied', v_slots, 'matches_deleted', v_deleted,
		'reopened', v_reopened, 'rewired', v_rewired);
end;
$$;

revoke execute on function public.tdc_clear_fixture_result(uuid, boolean) from public, anon;
grant execute on function public.tdc_clear_fixture_result(uuid, boolean) to authenticated;


-- ─── tdc_set_fixture_source: a match on the slot no longer refuses ───
CREATE OR REPLACE FUNCTION public.tdc_set_fixture_source(p_fixture_id uuid, p_side text, p_source_type text DEFAULT NULL::text, p_source_ref uuid DEFAULT NULL::uuid, p_apply boolean DEFAULT false, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f         public.tbl_tournament_fixtures%rowtype;
	v_src       public.tbl_tournament_fixtures%rowtype;
	v_was_type  text;
	v_was_ref   uuid;
	v_was_ent   uuid;
	v_was_name  text;
	v_from      text;
	v_to        text;
	v_ent       uuid;
	v_cleared   jsonb := jsonb_build_object();
	v_resolve   jsonb := jsonb_build_object();
	v_removed   boolean := false;
	v_unwound   jsonb;
begin
	if p_side not in ('home', 'away') then
		raise exception 'TDC (Error): a side is home or away, not "%".', p_side;
	end if;

	if p_source_type is not null
		and p_source_type not in ('entrant', 'winner_of', 'loser_of') then
		raise exception 'TDC (Error): a slot is fed by an entrant, a winner_of or a loser_of, not "%".', p_source_type;
	end if;

	if p_source_type is not null and p_source_ref is null then
		raise exception 'TDC (Error): % needs something to point at.', p_source_type;
	end if;

	select * into v_f from public.tbl_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	if not private.tdc_can_run_tournament(v_f.tournament_id) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;

	v_was_type := case when p_side = 'home' then v_f.home_source_type else v_f.away_source_type end;
	v_was_ref  := case when p_side = 'home' then v_f.home_source_ref  else v_f.away_source_ref  end;
	v_was_ent  := case when p_side = 'home' then v_f.home_entrant_id  else v_f.away_entrant_id  end;

	if v_was_type is not distinct from p_source_type
		and v_was_ref is not distinct from p_source_ref then
		return jsonb_build_object(
			'applied', false,
			'note', 'That slot already comes from there.');
	end if;

	-- ─── What it is being pointed at ───
	if p_source_type = 'entrant' then
		if not exists (
			select 1 from public.tbl_tournament_entrants e
			where e.id = p_source_ref and e.tournament_id = v_f.tournament_id
		) then
			raise exception 'TDC (Error): that entrant is not in this tournament.';
		end if;

		select e.display_name into v_to
		from public.tdc_tournament_entrants(v_f.tournament_id) e
		where e.entrant_id = p_source_ref;
		v_ent := p_source_ref;

	elsif p_source_type in ('winner_of', 'loser_of') then
		select * into v_src from public.tbl_tournament_fixtures where id = p_source_ref;
		if v_src.id is null then
			raise exception 'TDC (Error): fixture % not found.', p_source_ref;
		end if;

		-- Same tournament, or the bracket starts describing somebody else's.
		if v_src.tournament_id <> v_f.tournament_id then
			raise exception 'TDC (Error): that fixture is in a different tournament.';
		end if;

		if v_src.id = v_f.id then
			raise exception 'A fixture cannot be fed by itself.';
		end if;

		if private.tdc_fixture_would_loop(p_fixture_id, p_source_ref) then
			raise exception 'That would make the draw feed itself: % % would have to be decided before it is played.',
				initcap(v_src.bracket), v_src.round;
		end if;

		v_to := case when p_source_type = 'winner_of' then 'Winner of ' else 'Loser of ' end
			|| 'Round ' || v_src.round || ' · Match ' || v_src."position";
		-- Emptied on purpose: the slot is now waiting on a result, and resolve
		-- only fills an empty slot.
		v_ent := null;
	else
		v_to  := 'nobody';
		v_ent := null;
	end if;

	-- ─── What it was ───
	if v_was_type = 'entrant' then
		select e.display_name into v_from
		from public.tdc_tournament_entrants(v_f.tournament_id) e
		where e.entrant_id = v_was_ref;
	elsif v_was_type in ('winner_of', 'loser_of') then
		select case when v_was_type = 'winner_of' then 'Winner of ' else 'Loser of ' end
			|| 'Round ' || s.round || ' · Match ' || s."position"
		into v_from
		from public.tbl_tournament_fixtures s where s.id = v_was_ref;
	end if;
	v_from := coalesce(v_from, 'nobody');

	if v_was_ent is not null then
		select e.display_name into v_was_name
		from public.tdc_tournament_entrants(v_f.tournament_id) e
		where e.entrant_id = v_was_ent;
	end if;

	begin
		-- A match on it, started or played, no longer refuses (UV, 2 Dec: "I
		-- should be able to re-wire as well"): its result and whatever it moved
		-- on are taken back (as Clear result), then the match is deleted. A
		-- walkover or decision on it goes the same way.
		if v_f.match_id is not null
			or (v_f.advanced_entrant_id is not null and v_f.advance_reason is distinct from 'bye') then
			v_unwound := private.tdc_clear_fixture_forward(p_fixture_id);
			if v_f.match_id is not null then
				update public.tbl_tournament_fixtures set match_id = null where id = p_fixture_id;
				perform public.tdc_delete_match(v_f.match_id);
				v_removed := true;
			end if;
		end if;

		update public.tbl_tournament_fixtures
		set home_source_type = case when p_side = 'home' then p_source_type else home_source_type end,
			home_source_ref  = case when p_side = 'home' then p_source_ref  else home_source_ref  end,
			home_entrant_id  = case when p_side = 'home' then v_ent         else home_entrant_id  end,
			away_source_type = case when p_side = 'away' then p_source_type else away_source_type end,
			away_source_ref  = case when p_side = 'away' then p_source_ref  else away_source_ref  end,
			away_entrant_id  = case when p_side = 'away' then v_ent         else away_entrant_id  end,
			notes            = coalesce(p_reason, notes)
		where id = p_fixture_id;

		-- A bye is "this slot can never be filled, so the other side goes
		-- through". Giving the slot a source makes that untrue, so the award
		-- goes. This is the late-arrivals case: a 16-draw with byes, and two
		-- players turning up to fill them.
		if v_f.advanced_entrant_id is not null
			and v_f.advance_reason = 'bye'
			and p_source_type is not null then

			v_cleared := jsonb_build_object(
				'entrant', (select e.display_name from public.tdc_tournament_entrants(v_f.tournament_id) e
					where e.entrant_id = v_f.advanced_entrant_id),
				'reason', v_f.advance_reason);

			update public.tbl_tournament_fixtures
			set advanced_entrant_id = null, advance_reason = null
			where id = p_fixture_id;
		end if;

		-- Fill anything newly fillable and start what is ready, so the draw
		-- comes back consistent rather than half-moved.
		v_resolve := public.tdc_resolve_draw(v_f.tournament_id);

		if not p_apply then
			-- Abort the subtransaction. Every database change above is undone;
			-- the plpgsql variables survive, which is what makes this a
			-- rehearsal rather than a guess.
			raise exception 'TDC rehearsal' using errcode = 'TDCDR';
		end if;
	exception
		when sqlstate 'TDCDR' then
			null;
	end;

	return jsonb_build_object(
		'applied', p_apply,
		'side', p_side,
		'bracket', v_f.bracket,
		'round', v_f.round,
		'position', v_f."position",
		'from', v_from,
		'to', coalesce(v_to, 'nobody'),
		-- Who was sitting in that slot and has been turned out of it. Null in
		-- the ordinary case of wiring up an empty slot.
		'displaces', v_was_name,
		'award_cleared', v_cleared,
		-- The match on it deleted, and what its result had moved on.
		'match_removed', v_removed,
		'unwound', v_unwound,
		'resolve', v_resolve);
end;
$function$;
