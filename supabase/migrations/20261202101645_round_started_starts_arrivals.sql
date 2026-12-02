-- A player moved into a round already under way starts their match (UV, 2 Dec 2026).
--
-- UV: "as ld, when I publish a score in a round and the player moves to a
-- round that has already started, round should remain as started and match
-- should become started automatically"; "when both players are known
-- obviously. Right now, it moves the round into not started". Since
-- 20261128155859 no match starts by itself (create_matches is always
-- 'manual'), so the winner arrived in a match nobody had started, and the
-- round showed Start round again.
--
-- tdc_resolve_draw now notes each fixture a result fills in this call
-- (v_filled). After the slots are filled, each of those now ready (both
-- players, no match, nothing awarded) in a round where another match of the
-- same bracket is already started is started with tdc_create_fixture_match,
-- as Start match does (both players are told), and counted in
-- matches_created. Then the tables pass gives it a free table, as before.
--
-- Left alone (Claude's, said to UV): a match ready from the draw and held
-- back by the director (eight tables for sixteen first-round matches); a
-- player placed by hand (tdc_set_fixture does not resolve, and a wrong drop
-- can still be undone); a round with nothing started yet. Like the progression
-- and the tables, it happens when resolve runs: on the director's Draw and
-- Tables pages, on load, after every write, and on Tables on every live change.
--
-- Patched from 20261202063345's text, taken from a freshly reset database:
-- v_filled and the new loop, nothing else. Create or replace keeps its grants.

CREATE OR REPLACE FUNCTION public.tdc_resolve_draw(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t        public.tbl_tournaments%rowtype;
	v_f        record;
	v_out      record;
	v_who      uuid;
	v_advanced integer := 0;
	v_created  integer := 0;
	v_id       uuid;
	v_pass     integer := 0;
	v_before   integer;
	v_byes     integer;
	v_filled   uuid[] := '{}';
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can resolve the draw.';
	end if;

	if v_t.progression = 'manual' and v_t.create_matches = 'manual' then
		-- Tables (20261202): handed out however the draw is run.
		perform private.tdc_assign_tables(p_tournament_id);
		return jsonb_build_object('advanced', 0, 'matches_created', 0, 'note', 'this tournament is run by hand');
	end if;

	-- ─── Fill the slots ───
	-- In round order, so a win in round 1 can reach round 3 in a single pass
	-- rather than needing the page to call this three times.
	if v_t.progression = 'automatic' then
	-- Passes until nothing moves (28 Nov): a bye later in the draw (a losers'
	-- slot fed by a bye's loser, private.tdc_refresh_late_byes) decides a
	-- fixture, which can fill the next slot, which can make another bye.
	loop
		v_pass := v_pass + 1;
		v_before := v_advanced;
		for v_f in
			select f.id, f.home_source_type, f.home_source_ref, f.home_entrant_id,
				f.away_source_type, f.away_source_ref, f.away_entrant_id
			from public.tbl_tournament_fixtures f
			where f.tournament_id = p_tournament_id
				-- A fixture already being played has its sides settled; filling
				-- one now would contradict the match in progress.
				and f.match_id is null
				and f.advanced_entrant_id is null
			order by f.round, f.position
		loop
			if v_f.home_entrant_id is null
				and v_f.home_source_type in ('winner_of', 'loser_of')
				and v_f.home_source_ref is not null then

				select * into v_out from private.tdc_fixture_outcome(v_f.home_source_ref);
				v_who := case when v_f.home_source_type = 'winner_of'
					then v_out.winner_entrant_id else v_out.loser_entrant_id end;

				if v_out.decided and v_who is not null then
					update public.tbl_tournament_fixtures
					set home_entrant_id = v_who where id = v_f.id;
					v_advanced := v_advanced + 1;
					v_filled := v_filled || v_f.id;
				end if;
			end if;

			if v_f.away_entrant_id is null
				and v_f.away_source_type in ('winner_of', 'loser_of')
				and v_f.away_source_ref is not null then

				select * into v_out from private.tdc_fixture_outcome(v_f.away_source_ref);
				v_who := case when v_f.away_source_type = 'winner_of'
					then v_out.winner_entrant_id else v_out.loser_entrant_id end;

				-- Guards the sides_differ constraint. The same entrant reaching
				-- both slots means the bracket is wired wrong, and a raised
				-- exception here would stop the whole resolve for every other
				-- fixture, so it is left for the page to show as an empty slot.
				if v_out.decided and v_who is not null then
					update public.tbl_tournament_fixtures
					set away_entrant_id = v_who
					where id = v_f.id
						and home_entrant_id is distinct from v_who;
					if found then v_advanced := v_advanced + 1; v_filled := v_filled || v_f.id; end if;
				end if;
			end if;
		end loop;
		v_byes := private.tdc_refresh_late_byes(p_tournament_id);
		exit when (v_advanced = v_before and v_byes = 0) or v_pass >= 64;
	end loop;
	end if;

	-- ─── Start what is ready ───
	if v_t.create_matches = 'automatic' then
		for v_f in
			select f.id
			from public.tbl_tournament_fixtures f
			where f.tournament_id = p_tournament_id
				and f.match_id is null
				and f.advanced_entrant_id is null
				and f.home_entrant_id is not null
				and f.away_entrant_id is not null
			order by f.round, f.position
		loop
			v_id := public.tdc_create_fixture_match(v_f.id);
			if v_id is not null then v_created := v_created + 1; end if;
		end loop;
	end if;

	-- A player moved into a round already under way (UV, 2 Dec): a match made
	-- ready by a result in this call, in a round where another match is
	-- started, starts as Start match would. Matches held back by the director
	-- (ready from the draw, not by a result now) are left alone.
	for v_f in
		select f.id
		from public.tbl_tournament_fixtures f
		where f.id = any (v_filled)
			and f.match_id is null
			and f.advanced_entrant_id is null
			and f.home_entrant_id is not null
			and f.away_entrant_id is not null
			and exists (select 1 from public.tbl_tournament_fixtures o
				where o.tournament_id = f.tournament_id
					and o.bracket = f.bracket and o.round = f.round
					and o.id <> f.id and o.match_id is not null)
		order by f.round, f.position
	loop
		v_id := public.tdc_create_fixture_match(v_f.id);
		if v_id is not null then v_created := v_created + 1; end if;
	end loop;

	-- Tables (20261202): every match now ready gets a free table, and a
	-- finished one's table goes to the next. Here because the director's
	-- Draw and Tables pages call this on load, after every write and on
	-- every live change.
	perform private.tdc_assign_tables(p_tournament_id);

	return jsonb_build_object('advanced', v_advanced, 'matches_created', v_created);
end;
$function$
;
