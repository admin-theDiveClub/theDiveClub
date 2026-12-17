-- The Plate (UV, 17 Dec; docs/design/tournament-formats.md §3): a double knockout may end with a Plate
-- in place of the losers' side and the Double Life. The main event is then a straight knockout to its
-- final (no third place), and its first round's losers play a knockout of their own, bracket 'plate'.
-- After a Prelim (a first round with byes) the first full round's losers go in as well: the Prelim's
-- losers play each other first, and their winners meet those dropping from round 2, crossed, as the
-- losers' side takes its drops (UV, 17 Dec: "Option 1"). The final's loser never goes in. Chosen by
-- format_options.de_finish ('grand_final', the default, or 'plate'), for a double elimination and for a
-- table format's double knockout alike.
--
-- The functions changed are the latest text, patched.

-- ─── The bracket ───
alter table public.tbl_fixtures drop constraint tbl_fixtures_bracket_check;
alter table public.tbl_fixtures add constraint tbl_fixtures_bracket_check
	check (bracket in ('main', 'losers', 'third_place', 'group', 'plate'));
alter table public.tbl_round_rules drop constraint tbl_round_rules_bracket_check;
alter table public.tbl_round_rules add constraint tbl_round_rules_bracket_check
	check (bracket in ('main', 'losers', 'third_place', 'group', 'plate'));
-- The old table every fixture is copied back into (private.tdc_mirror_back_tournament_fixture)
alter table public.tbl_tournament_fixtures drop constraint tbl_tournament_fixtures_bracket_check;
alter table public.tbl_tournament_fixtures add constraint tbl_tournament_fixtures_bracket_check
	check (bracket = any (array['main', 'losers', 'third_place', 'group', 'plate']));

-- ─── The Plate's draw ───
-- Made again from the main event's first rounds each time: round 1 the losers of main round 1 in
-- pairs; after a Prelim (p_prelim), and where round 2 is not the final, round 2 the winners of round 1
-- against the losers of main round 2, reversed so a player does not meet again the one who beat them;
-- then the winners in pairs to the Plate final. A place fed by a bye's loser is nobody, and its
-- opponent goes through (private.tdc_refresh_late_byes), as on the losers' side.
create function private.tdc_build_plate(p_stage_id uuid, p_prelim boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_k        integer;
	v_rounds   integer;
	v_m        integer;
	v_round    integer;
begin
	delete from public.tbl_fixtures where stage_id = p_stage_id and bracket = 'plate';
	select count(*) into v_k from public.tbl_fixtures where stage_id = p_stage_id and bracket = 'main' and round = 1;
	select max(round) into v_rounds from public.tbl_fixtures where stage_id = p_stage_id and bracket = 'main';
	if v_k < 2 then
		return;
	end if;

	v_m := v_k / 2;
	insert into public.tbl_fixtures (stage_id, bracket, round, position, home_source_type, home_source_ref, away_source_type, away_source_ref)
	select p_stage_id, 'plate', 1, p.n, 'loser_of', a.id, 'loser_of', b.id
	from generate_series(1, v_m) p(n)
	join public.tbl_fixtures a on a.stage_id = p_stage_id and a.bracket = 'main' and a.round = 1 and a.position = 2 * p.n - 1
	join public.tbl_fixtures b on b.stage_id = p_stage_id and b.bracket = 'main' and b.round = 1 and b.position = 2 * p.n;
	v_round := 1;

	if p_prelim and v_rounds >= 3 then
		insert into public.tbl_fixtures (stage_id, bracket, round, position, home_source_type, home_source_ref, away_source_type, away_source_ref)
		select p_stage_id, 'plate', 2, p.n, 'winner_of', a.id, 'loser_of', b.id
		from generate_series(1, v_m) p(n)
		join public.tbl_fixtures a on a.stage_id = p_stage_id and a.bracket = 'plate' and a.round = 1 and a.position = p.n
		join public.tbl_fixtures b on b.stage_id = p_stage_id and b.bracket = 'main' and b.round = 2 and b.position = v_m + 1 - p.n;
		v_round := 2;
	end if;

	while v_m > 1 loop
		v_m := v_m / 2;
		v_round := v_round + 1;
		insert into public.tbl_fixtures (stage_id, bracket, round, position, home_source_type, home_source_ref, away_source_type, away_source_ref)
		select p_stage_id, 'plate', v_round, p.n, 'winner_of', a.id, 'winner_of', b.id
		from generate_series(1, v_m) p(n)
		join public.tbl_fixtures a on a.stage_id = p_stage_id and a.bracket = 'plate' and a.round = v_round - 1 and a.position = 2 * p.n - 1
		join public.tbl_fixtures b on b.stage_id = p_stage_id and b.bracket = 'plate' and b.round = v_round - 1 and b.position = 2 * p.n;
	end loop;
end;
$$;
revoke execute on function private.tdc_build_plate(uuid, boolean) from public, anon, authenticated;

-- ─── The setting: de_finish ───
CREATE OR REPLACE FUNCTION private.tdc_format_options_problem(p jsonb)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
	v_key text;
begin
	if p is null or jsonb_typeof(p) <> 'object' then
		return 'The format settings must be an object.';
	end if;
	for v_key in select jsonb_object_keys(p) loop
		if v_key not in ('grand_final_reset', 'meetings', 'knockout_top', 'knockout_format', 'groups', 'through', 'swiss_rounds', 'de_finish') then
			return 'Unknown format setting: ' || v_key || '.';
		end if;
	end loop;
	if p ? 'grand_final_reset' and jsonb_typeof(p -> 'grand_final_reset') <> 'boolean' then
		return 'The grand-final reset is on or off.';
	end if;
	if p ? 'knockout_format' and coalesce(p ->> 'knockout_format', '') not in ('single_elimination', 'double_elimination') then
		return 'The knockout is single or double elimination.';
	end if;
	if p ? 'de_finish' and coalesce(p ->> 'de_finish', '') not in ('grand_final', 'plate') then
		return 'A double knockout ends with the Double Life or a Plate.';
	end if;
	-- Whole numbers within their bounds.
	if p ? 'meetings' and (jsonb_typeof(p -> 'meetings') <> 'number' or (p ->> 'meetings') !~ '^[0-9]+$' or (p ->> 'meetings')::integer not between 1 and 4) then
		return 'Each pair meets 1 to 4 times.';
	end if;
	if p ? 'knockout_top' and (jsonb_typeof(p -> 'knockout_top') <> 'number' or (p ->> 'knockout_top') !~ '^[0-9]+$' or (p ->> 'knockout_top')::integer not between 0 and 64) then
		return 'The top 0 to 64 go into a knockout (0 for none).';
	end if;
	if p ? 'groups' and (jsonb_typeof(p -> 'groups') <> 'number' or (p ->> 'groups') !~ '^[0-9]+$' or (p ->> 'groups')::integer not between 2 and 32) then
		return 'There are 2 to 32 groups.';
	end if;
	if p ? 'through' and (jsonb_typeof(p -> 'through') <> 'number' or (p ->> 'through') !~ '^[0-9]+$' or (p ->> 'through')::integer not between 1 and 16) then
		return '1 to 16 go through from each group.';
	end if;
	if p ? 'swiss_rounds' and (jsonb_typeof(p -> 'swiss_rounds') <> 'number' or (p ->> 'swiss_rounds') !~ '^[0-9]+$' or (p ->> 'swiss_rounds')::integer not between 1 and 20) then
		return 'A Swiss tournament has 1 to 20 rounds.';
	end if;
	return null;
end;
$function$;

-- ─── Making the draw ───
CREATE OR REPLACE FUNCTION public.tdc_generate_draw(p_tournament_id uuid, p_confirmed_only boolean DEFAULT true, p_replace boolean DEFAULT false, p_detach_matches boolean DEFAULT false, p_empty boolean DEFAULT false, p_size integer DEFAULT NULL::integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t        public.tbl_tournaments%rowtype;
	v_ids      uuid[];
	v_n        integer;
	v_size     integer;
	v_rounds   integer;
	v_order    integer[];
	v_round    integer;
	v_position integer;
	v_slots    integer;
	v_home     integer;
	v_away     integer;
	v_home_id  uuid;
	v_away_id  uuid;
	v_prev     uuid;
	v_prev_away uuid;
	v_semi     uuid[];
	v_played   integer;
	-- Double elimination (28 Nov): the losers' side and the grand final.
	v_de       boolean;
	v_m        integer;
	v_j        integer;
	v_cross    integer;
	v_gf       uuid;
	-- Groups (28 Nov).
	v_groups   integer;
	v_pool     integer;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can generate the draw.';
	end if;
	-- Locked once the first round is started (UV, 10 Dec).
	perform private.tdc_draw_must_be_open(p_tournament_id);

	-- Making a draw turns the automatic draw back on (29 Nov): Clear draw
	-- turns it off until the director generates one again.
	update public.tbl_stages set auto_draw = true where competition_id = p_tournament_id and position = 1 and not auto_draw;

	if v_t.format not in ('single_elimination', 'double_elimination', 'round_robin', 'groups_knockout', 'swiss') then
		raise exception 'This generates a knockout draw, a round robin, groups or Swiss. This tournament is set to %.', v_t.format;
	end if;
	-- A table format is made from its players, never empty.
	if v_t.format in ('round_robin', 'groups_knockout', 'swiss') and p_empty then
		raise exception 'A round robin, groups or Swiss are made from their players, so they cannot be drawn empty.';
	end if;
	v_de := v_t.format = 'double_elimination';

	-- Checked before anything is deleted, so a bad size never costs the TD
	-- the draw they already had.
	if p_empty then
		if p_size is null or p_size < 2 or p_size > 1024 or (p_size & (p_size - 1)) <> 0 then
			raise exception 'An empty draw needs a size of 2, 4, 8, 16 and so on up to 1024, not %.', coalesce(p_size::text, 'none');
		end if;
		-- Double elimination needs a losers' side to drop into.
		if v_de and p_size < 4 then
			raise exception 'A double-elimination draw needs a size of at least 4.';
		end if;
	elsif p_size is not null then
		raise exception 'TDC (Error): a draw size is only given for an empty draw; a filled one is sized by who goes in.';
	end if;

	if exists (select 1 from private.v_tournament_fixtures where tournament_id = p_tournament_id) then
		if not p_replace then
			raise exception 'This tournament already has a draw. Clear it first if you mean to redraw.';
		end if;

		-- Redrawing a tournament that has started is the TD's call to make,
		-- not this function's to forbid. What it will not do is make that call
		-- quietly: the count comes back in the message so the person reads
		-- what they are about to do before confirming it.
		--
		-- Nothing is destroyed either way. Deleting a fixture does not delete
		-- its match — the FK runs from the fixture to the match, so the played
		-- matches survive as matches and simply stop belonging to a bracket.
		select count(*) into v_played
		from private.v_tournament_fixtures
		where tournament_id = p_tournament_id and match_id is not null;

		if v_played > 0 and not p_detach_matches then
			raise exception
				'This draw has already started: % % already attached to it. Redrawing keeps % (nothing is deleted) but takes % out of the bracket. Confirm to go ahead.',
				v_played,
				case when v_played = 1 then 'match is' else 'matches are' end,
				case when v_played = 1 then 'it' else 'them' end,
				case when v_played = 1 then 'it' else 'them' end;
		end if;

		delete from public.tbl_fixtures where stage_id = private.tdc_tournament_stage(p_tournament_id);
	end if;

	-- ─── Who is in it ───
	if p_empty then
		-- Nobody, so the seeds are left as they are: they describe no draw,
		-- and the TD may still be using them to decide where people go.
		v_n := 0;
	else
		select array_agg(e.id order by e.seed nulls last, p.display_name)
		into v_ids
		from private.v_tournament_entrants e
		cross join lateral private.tdc_entry_person(e.id) p
		where e.tournament_id = p_tournament_id
			and e.status <> 'withdrawn'
			and (not p_confirmed_only or e.status = 'confirmed');

		v_n := coalesce(array_length(v_ids, 1), 0);
		if v_n < 2 then
			raise exception 'A draw needs at least two entrants, and this one has %.', v_n;
		end if;

		-- The seeds now describe the draw, not the other way round.
		update public.tbl_entries set seed = null where competition_id = p_tournament_id;
		update public.tbl_entries t
		set seed = o.ord
		from unnest(v_ids) with ordinality as o(id, ord)
		where t.id = o.id;
	end if;

	-- ─── A round robin (28 Nov): everybody against everybody ───
	-- One group, pool 1, as many times over as the director set (meetings).
	if v_t.format = 'round_robin' then
		perform private.tdc_round_robin_fixtures(p_tournament_id, v_ids, 1,
			coalesce((v_t.format_options ->> 'meetings')::integer, 1));
		return v_n;
	end if;

	-- ─── Swiss (28 Nov): round 1 only, top half against bottom half ───
	-- Seed 1 against the first of the bottom half, 2 against the next…; the
	-- later rounds are paired one at a time (tdc_next_swiss_round).
	if v_t.format = 'swiss' then
		perform private.tdc_swiss_round(p_tournament_id, v_ids, 1);
		return v_n;
	end if;

	-- ─── Groups (28 Nov): snake-seeded, a round robin in each ───
	-- How many: the director's (format_options.groups), else a group for
	-- every four players, at least two. Seed 1 into group A, 2 into B… and
	-- back again (1, 2, 3, 4, 4, 3, 2, 1), so the groups are even. The
	-- knockout is made from them afterwards (tdc_make_knockout).
	if v_t.format = 'groups_knockout' then
		v_groups := coalesce((v_t.format_options ->> 'groups')::integer, greatest(2, v_n / 4));
		if v_n < 2 * v_groups then
			raise exception '% groups need at least % players, and this has %.', v_groups, 2 * v_groups, v_n;
		end if;
		for v_pool in 1 .. v_groups loop
			perform private.tdc_round_robin_fixtures(p_tournament_id,
				array(select x.id from unnest(v_ids) with ordinality as x(id, ord)
					where case when ((x.ord - 1) / v_groups) % 2 = 0
						then ((x.ord - 1) % v_groups) + 1
						else v_groups - ((x.ord - 1) % v_groups) end = v_pool
					order by x.ord),
				v_pool, coalesce((v_t.format_options ->> 'meetings')::integer, 1));
		end loop;
		return v_n;
	end if;

	-- ─── The shape ───
	-- The smallest power of two that holds the field. The difference between
	-- that and the field is the number of byes, and the bracket order puts
	-- them against the top seeds, which is the point of seeding.
	-- An empty draw is the size the TD asked for, checked above.
	if p_empty then
		v_size := p_size;
	else
		-- Double elimination is never smaller than 4: with 2 there is no
		-- losers' side, only the same match twice.
		v_size := case when v_de then 4 else 2 end;
		while v_size < v_n loop
			v_size := v_size * 2;
		end loop;
	end if;
	v_rounds := (ln(v_size) / ln(2))::integer;
	v_order  := private.tdc_bracket_order(v_size);

	-- ─── Round 1: the entrants themselves ───
	v_slots := v_size / 2;
	for v_position in 1 .. v_slots loop
		v_home := v_order[v_position * 2 - 1];
		v_away := v_order[v_position * 2];

		-- A seed number past the end of the field is a bye: no source, no
		-- entrant, and the other side advances.
		v_home_id := case when v_home <= v_n then v_ids[v_home] end;
		v_away_id := case when v_away <= v_n then v_ids[v_away] end;

		insert into public.tbl_fixtures (
			stage_id, bracket, round, position,
			home_source_type, home_source_ref, home_entry_id,
			away_source_type, away_source_ref, away_entry_id,
			advanced_entry_id, advance_reason
		)
		values (
			private.tdc_tournament_stage(p_tournament_id), 'main', 1, v_position,
			case when v_home_id is not null then 'entry' end, v_home_id, v_home_id,
			case when v_away_id is not null then 'entry' end, v_away_id, v_away_id,
			-- A bye is settled the moment it is drawn. There is nothing to play
			-- and nobody should have to press anything to make it true.
			case
				when v_home_id is not null and v_away_id is null then v_home_id
				when v_away_id is not null and v_home_id is null then v_away_id
			end,
			-- An empty draw's slots are both null and are not byes: nobody
			-- advances, the slot waits for the TD.
			case when not p_empty and (v_home_id is null or v_away_id is null) then 'bye' end
		);
	end loop;

	-- ─── Later rounds: the winners of the round below ───
	for v_round in 2 .. v_rounds loop
		v_slots := v_size / (2 ^ v_round)::integer;
		for v_position in 1 .. v_slots loop
			-- Each slot is fed by the two fixtures below it: positions 2p-1
			-- and 2p of the previous round.
			select id into v_prev
			from private.v_tournament_fixtures
			where tournament_id = p_tournament_id and bracket = 'main'
				and round = v_round - 1 and position = v_position * 2 - 1;

			select id into v_prev_away
			from private.v_tournament_fixtures
			where tournament_id = p_tournament_id and bracket = 'main'
				and round = v_round - 1 and position = v_position * 2;

			insert into public.tbl_fixtures (
				stage_id, bracket, round, position,
				home_source_type, home_source_ref,
				away_source_type, away_source_ref
			)
			values (
				private.tdc_tournament_stage(p_tournament_id), 'main', v_round, v_position,
				'winner_of', v_prev,
				'winner_of', v_prev_away
			);
		end loop;
	end loop;

	-- ─── The third-place playoff ───
	-- Fed by the losers of both semi-finals. Only exists where there are two
	-- semi-finals to lose, so a four-player draw gets one and a two-player
	-- draw does not.
	if v_t.third_place and v_rounds >= 2 and not v_de then
		select array_agg(id order by position) into v_semi
		from private.v_tournament_fixtures
		where tournament_id = p_tournament_id and bracket = 'main' and round = v_rounds - 1;

		if array_length(v_semi, 1) = 2 then
			insert into public.tbl_fixtures (
				stage_id, bracket, round, position,
				home_source_type, home_source_ref,
				away_source_type, away_source_ref
			)
			values (
				private.tdc_tournament_stage(p_tournament_id), 'third_place', v_rounds, 1,
				'loser_of', v_semi[1],
				'loser_of', v_semi[2]
			);
		end if;
	end if;

	-- ─── Double elimination: the losers' side and the grand final ───
	-- (28 Nov; docs/design/tournament-formats.md §3.) The main bracket above
	-- is the winners' side. Losing there drops a player into the losers'
	-- side ('losers'), rounds 1 .. 2(k-1) for k winners' rounds:
	--   round 1:    the losers of winners' round 1, in pairs;
	--   round 2j:   the winner of losers' round 2j-1 against a loser dropping
	--               from winners' round j+1, crossed (UV: "crossed") so two
	--               players do not meet again early: reversed when j is odd,
	--               the halves swapped when it is even;
	--   round 2j+1: the winners of losers' round 2j, in pairs.
	-- The grand final is the main bracket's next round: the winners' side's
	-- champion (home) against the losers' side's (away). Where the director
	-- chose a true double (format_options.grand_final_reset), one more round: the winner
	-- and the loser of the grand final, marked not needed when the champion
	-- wins the first (private.tdc_refresh_late_byes). A slot fed by a bye's
	-- loser is nobody, worked out by the same function as the draw changes.
	-- Ending with a Plate (17 Dec): no losers' side and no Double Life, the Plate in their place;
	-- after a Prelim the first full round's losers go in too.
	if v_de and coalesce(v_t.format_options ->> 'de_finish', 'grand_final') = 'plate' then
		perform private.tdc_build_plate(private.tdc_tournament_stage(p_tournament_id), not p_empty and v_n < v_size);
	elsif v_de then
		-- Round 1.
		v_m := v_size / 4;
		for v_position in 1 .. v_m loop
			insert into public.tbl_fixtures (
				stage_id, bracket, round, position,
				home_source_type, home_source_ref, away_source_type, away_source_ref)
			select private.tdc_tournament_stage(p_tournament_id), 'losers', 1, v_position,
				'loser_of', (select id from private.v_tournament_fixtures
					where tournament_id = p_tournament_id and bracket = 'main' and round = 1 and position = v_position * 2 - 1),
				'loser_of', (select id from private.v_tournament_fixtures
					where tournament_id = p_tournament_id and bracket = 'main' and round = 1 and position = v_position * 2);
		end loop;

		for v_j in 1 .. v_rounds - 1 loop
			-- Round 2j: the drop from winners' round j+1, crossed.
			v_m := v_size / (2 ^ (v_j + 1))::integer;
			for v_position in 1 .. v_m loop
				v_cross := case
					when v_m = 1 then 1
					when v_j % 2 = 1 then v_m + 1 - v_position
					else ((v_position - 1 + v_m / 2) % v_m) + 1
				end;
				insert into public.tbl_fixtures (
					stage_id, bracket, round, position,
					home_source_type, home_source_ref, away_source_type, away_source_ref)
				select private.tdc_tournament_stage(p_tournament_id), 'losers', 2 * v_j, v_position,
					'winner_of', (select id from private.v_tournament_fixtures
						where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * v_j - 1 and position = v_position),
					'loser_of', (select id from private.v_tournament_fixtures
						where tournament_id = p_tournament_id and bracket = 'main' and round = v_j + 1 and position = v_cross);
			end loop;

			-- Round 2j+1: the winners of round 2j, in pairs (not after the
			-- losers' final).
			if v_j < v_rounds - 1 then
				v_m := v_m / 2;
				for v_position in 1 .. v_m loop
					insert into public.tbl_fixtures (
						stage_id, bracket, round, position,
						home_source_type, home_source_ref, away_source_type, away_source_ref)
					select private.tdc_tournament_stage(p_tournament_id), 'losers', 2 * v_j + 1, v_position,
						'winner_of', (select id from private.v_tournament_fixtures
							where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * v_j and position = v_position * 2 - 1),
						'winner_of', (select id from private.v_tournament_fixtures
							where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * v_j and position = v_position * 2);
				end loop;
			end if;
		end loop;

		-- The grand final.
		insert into public.tbl_fixtures (
			stage_id, bracket, round, position,
			home_source_type, home_source_ref, away_source_type, away_source_ref)
		select private.tdc_tournament_stage(p_tournament_id), 'main', v_rounds + 1, 1,
			'winner_of', (select id from private.v_tournament_fixtures
				where tournament_id = p_tournament_id and bracket = 'main' and round = v_rounds),
			'winner_of', (select id from private.v_tournament_fixtures
				where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * (v_rounds - 1))
		returning id into v_gf;

		if coalesce((v_t.format_options ->> 'grand_final_reset')::boolean, false) then
			insert into public.tbl_fixtures (
				stage_id, bracket, round, position,
				home_source_type, home_source_ref, away_source_type, away_source_ref)
			values (private.tdc_tournament_stage(p_tournament_id), 'main', v_rounds + 2, 1, 'winner_of', v_gf, 'loser_of', v_gf);
		end if;
	end if;

	-- How many people went in: 0 for an empty draw.
	return v_n;
end;
$function$;

-- ─── The knockout after the tables ───
CREATE OR REPLACE FUNCTION private.tdc_build_bracket(p_tournament_id uuid, p_ids uuid[], p_de boolean, p_third boolean, p_reset boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_ids      uuid[] := p_ids;
	v_n        integer := coalesce(array_length(p_ids, 1), 0);
	v_size     integer;
	v_rounds   integer;
	v_order    integer[];
	v_round    integer;
	v_position integer;
	v_slots    integer;
	v_home     integer;
	v_away     integer;
	v_home_id  uuid;
	v_away_id  uuid;
	v_prev     uuid;
	v_prev_away uuid;
	v_semi     uuid[];
	-- Double elimination (28 Nov): the losers' side and the grand final.
	v_de       boolean;
	v_m        integer;
	v_j        integer;
	v_cross    integer;
	v_gf       uuid;
begin
	v_de := p_de;
	-- ─── The shape ───
	-- The smallest power of two that holds the field. The difference between
	-- that and the field is the number of byes, and the bracket order puts
	-- them against the top seeds, which is the point of seeding.
	-- An empty draw is the size the TD asked for, checked above.
	-- Double elimination is never smaller than 4: with 2 there is no
	-- losers' side, only the same match twice.
	v_size := case when v_de then 4 else 2 end;
	while v_size < v_n loop
		v_size := v_size * 2;
	end loop;
	v_rounds := (ln(v_size) / ln(2))::integer;
	v_order  := private.tdc_bracket_order(v_size);

	-- ─── Round 1: the entrants themselves ───
	v_slots := v_size / 2;
	for v_position in 1 .. v_slots loop
		v_home := v_order[v_position * 2 - 1];
		v_away := v_order[v_position * 2];

		-- A seed number past the end of the field is a bye: no source, no
		-- entrant, and the other side advances.
		v_home_id := case when v_home <= v_n then v_ids[v_home] end;
		v_away_id := case when v_away <= v_n then v_ids[v_away] end;

		insert into public.tbl_fixtures (
			stage_id, bracket, round, position,
			home_source_type, home_source_ref, home_entry_id,
			away_source_type, away_source_ref, away_entry_id,
			advanced_entry_id, advance_reason
		)
		values (
			private.tdc_tournament_stage(p_tournament_id), 'main', 1, v_position,
			case when v_home_id is not null then 'entry' end, v_home_id, v_home_id,
			case when v_away_id is not null then 'entry' end, v_away_id, v_away_id,
			-- A bye is settled the moment it is drawn. There is nothing to play
			-- and nobody should have to press anything to make it true.
			case
				when v_home_id is not null and v_away_id is null then v_home_id
				when v_away_id is not null and v_home_id is null then v_away_id
			end,
			-- An empty draw's slots are both null and are not byes: nobody
			-- advances, the slot waits for the TD.
			case when v_home_id is null or v_away_id is null then 'bye' end
		);
	end loop;

	-- ─── Later rounds: the winners of the round below ───
	for v_round in 2 .. v_rounds loop
		v_slots := v_size / (2 ^ v_round)::integer;
		for v_position in 1 .. v_slots loop
			-- Each slot is fed by the two fixtures below it: positions 2p-1
			-- and 2p of the previous round.
			select id into v_prev
			from private.v_tournament_fixtures
			where tournament_id = p_tournament_id and bracket = 'main'
				and round = v_round - 1 and position = v_position * 2 - 1;

			select id into v_prev_away
			from private.v_tournament_fixtures
			where tournament_id = p_tournament_id and bracket = 'main'
				and round = v_round - 1 and position = v_position * 2;

			insert into public.tbl_fixtures (
				stage_id, bracket, round, position,
				home_source_type, home_source_ref,
				away_source_type, away_source_ref
			)
			values (
				private.tdc_tournament_stage(p_tournament_id), 'main', v_round, v_position,
				'winner_of', v_prev,
				'winner_of', v_prev_away
			);
		end loop;
	end loop;

	-- ─── The third-place playoff ───
	-- Fed by the losers of both semi-finals. Only exists where there are two
	-- semi-finals to lose, so a four-player draw gets one and a two-player
	-- draw does not.
	if p_third and v_rounds >= 2 and not v_de then
		select array_agg(id order by position) into v_semi
		from private.v_tournament_fixtures
		where tournament_id = p_tournament_id and bracket = 'main' and round = v_rounds - 1;

		if array_length(v_semi, 1) = 2 then
			insert into public.tbl_fixtures (
				stage_id, bracket, round, position,
				home_source_type, home_source_ref,
				away_source_type, away_source_ref
			)
			values (
				private.tdc_tournament_stage(p_tournament_id), 'third_place', v_rounds, 1,
				'loser_of', v_semi[1],
				'loser_of', v_semi[2]
			);
		end if;
	end if;

	-- ─── Double elimination: the losers' side and the grand final ───
	-- (28 Nov; docs/design/tournament-formats.md §3.) The main bracket above
	-- is the winners' side. Losing there drops a player into the losers'
	-- side ('losers'), rounds 1 .. 2(k-1) for k winners' rounds:
	--   round 1:    the losers of winners' round 1, in pairs;
	--   round 2j:   the winner of losers' round 2j-1 against a loser dropping
	--               from winners' round j+1, crossed (UV: "crossed") so two
	--               players do not meet again early: reversed when j is odd,
	--               the halves swapped when it is even;
	--   round 2j+1: the winners of losers' round 2j, in pairs.
	-- The grand final is the main bracket's next round: the winners' side's
	-- champion (home) against the losers' side's (away). Where the director
	-- chose a true double (format_options.grand_final_reset), one more round: the winner
	-- and the loser of the grand final, marked not needed when the champion
	-- wins the first (private.tdc_refresh_late_byes). A slot fed by a bye's
	-- loser is nobody, worked out by the same function as the draw changes.
	-- Ending with a Plate (17 Dec), as tdc_generate_draw: the knockout after the tables has a Prelim
	-- when fewer go through than it holds.
	if v_de and coalesce((select t.format_options ->> 'de_finish' from public.tbl_tournaments t where t.id = p_tournament_id), 'grand_final') = 'plate' then
		perform private.tdc_build_plate(private.tdc_tournament_stage(p_tournament_id), v_n < v_size);
	elsif v_de then
		-- Round 1.
		v_m := v_size / 4;
		for v_position in 1 .. v_m loop
			insert into public.tbl_fixtures (
				stage_id, bracket, round, position,
				home_source_type, home_source_ref, away_source_type, away_source_ref)
			select private.tdc_tournament_stage(p_tournament_id), 'losers', 1, v_position,
				'loser_of', (select id from private.v_tournament_fixtures
					where tournament_id = p_tournament_id and bracket = 'main' and round = 1 and position = v_position * 2 - 1),
				'loser_of', (select id from private.v_tournament_fixtures
					where tournament_id = p_tournament_id and bracket = 'main' and round = 1 and position = v_position * 2);
		end loop;

		for v_j in 1 .. v_rounds - 1 loop
			-- Round 2j: the drop from winners' round j+1, crossed.
			v_m := v_size / (2 ^ (v_j + 1))::integer;
			for v_position in 1 .. v_m loop
				v_cross := case
					when v_m = 1 then 1
					when v_j % 2 = 1 then v_m + 1 - v_position
					else ((v_position - 1 + v_m / 2) % v_m) + 1
				end;
				insert into public.tbl_fixtures (
					stage_id, bracket, round, position,
					home_source_type, home_source_ref, away_source_type, away_source_ref)
				select private.tdc_tournament_stage(p_tournament_id), 'losers', 2 * v_j, v_position,
					'winner_of', (select id from private.v_tournament_fixtures
						where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * v_j - 1 and position = v_position),
					'loser_of', (select id from private.v_tournament_fixtures
						where tournament_id = p_tournament_id and bracket = 'main' and round = v_j + 1 and position = v_cross);
			end loop;

			-- Round 2j+1: the winners of round 2j, in pairs (not after the
			-- losers' final).
			if v_j < v_rounds - 1 then
				v_m := v_m / 2;
				for v_position in 1 .. v_m loop
					insert into public.tbl_fixtures (
						stage_id, bracket, round, position,
						home_source_type, home_source_ref, away_source_type, away_source_ref)
					select private.tdc_tournament_stage(p_tournament_id), 'losers', 2 * v_j + 1, v_position,
						'winner_of', (select id from private.v_tournament_fixtures
							where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * v_j and position = v_position * 2 - 1),
						'winner_of', (select id from private.v_tournament_fixtures
							where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * v_j and position = v_position * 2);
				end loop;
			end if;
		end loop;

		-- The grand final.
		insert into public.tbl_fixtures (
			stage_id, bracket, round, position,
			home_source_type, home_source_ref, away_source_type, away_source_ref)
		select private.tdc_tournament_stage(p_tournament_id), 'main', v_rounds + 1, 1,
			'winner_of', (select id from private.v_tournament_fixtures
				where tournament_id = p_tournament_id and bracket = 'main' and round = v_rounds),
			'winner_of', (select id from private.v_tournament_fixtures
				where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * (v_rounds - 1))
		returning id into v_gf;

		if p_reset then
			insert into public.tbl_fixtures (
				stage_id, bracket, round, position,
				home_source_type, home_source_ref, away_source_type, away_source_ref)
			values (private.tdc_tournament_stage(p_tournament_id), 'main', v_rounds + 2, 1, 'winner_of', v_gf, 'loser_of', v_gf);
		end if;
	end if;


	return v_n;
end;
$function$;

-- ─── Places: losing into the Plate is out of the main event ───
CREATE OR REPLACE FUNCTION private.tdc_tournament_places(p_tournament_id uuid)
 RETURNS TABLE(player_id uuid, place integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with recursive fx as materialized (
		select f.id, f.bracket, f.home_entry_id, f.away_entry_id,
			f.home_source_type, f.home_source_ref, f.away_source_type, f.away_source_ref,
			o.winner_entrant_id as winner, o.loser_entrant_id as loser,
			coalesce(o.decided, false) as decided,
			private.tdc_fixture_finished(f.id) as finished
		from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		cross join lateral private.tdc_fixture_outcome(f.id) o
		where st.competition_id = p_tournament_id
			and private.tdc_is_tournament(p_tournament_id)
	),
	ko as (
		select * from fx where bracket in ('main', 'losers')
	),
	fin as (
		select k.* from ko k
		where not exists (select 1 from fx c
			where (c.home_source_type in ('winner_of', 'loser_of') and c.home_source_ref = k.id)
				or (c.away_source_type in ('winner_of', 'loser_of') and c.away_source_ref = k.id))
		order by k.id
		limit 1
	),
	-- How many wins from the final a match is
	depth (id, d) as (
		select f.id, 0 from fin f
		union
		select k.id, dp.d + 1
		from depth dp
		join fx p on p.id = dp.id
		join ko k on (p.home_source_type = 'winner_of' and p.home_source_ref = k.id)
			or (p.away_source_type = 'winner_of' and p.away_source_ref = k.id)
	),
	-- The matches whose loser is out: no match takes their loser
	elim as (
		select k.id, min(dp.d) as d
		from ko k
		join depth dp on dp.id = k.id
		where dp.d > 0
			and not exists (select 1 from fx c
				where c.bracket <> 'plate'   -- the Plate is an event of its own (17 Dec)
					and ((c.home_source_type = 'loser_of' and c.home_source_ref = k.id)
					or (c.away_source_type = 'loser_of' and c.away_source_ref = k.id)))
		group by k.id
	),
	cls as (
		select e.d, count(*) as n, dense_rank() over (order by e.d) as c
		from elim e
		group by e.d
	),
	third as (
		select * from fx where bracket = 'third_place' order by id limit 1
	),
	placed as (
		select f.winner as entry_id, 1 as place from fin f where f.decided
		union all
		select coalesce(f.loser, (select x.loser from fx x
			where x.id = f.home_source_ref and f.home_source_type = 'winner_of'
				and f.away_source_type = 'loser_of' and f.away_source_ref = f.home_source_ref)), 2
		from fin f where f.decided
		union all
		select t.winner, 3 from third t where t.decided
		union all
		select t.loser, 4 from third t where t.decided
		union all
		select k.loser, case
			when c.c = 1 and c.n <= 2 then 3
			when c.c = 2 and c.n = 1 and (select c1.n from cls c1 where c1.c = 1) = 1 then 4
		end
		from elim e
		join ko k on k.id = e.id
		join cls c on c.d = e.d
		where k.decided and not exists (select 1 from third)
		union all
		select t.entrant_id, (rank() over (order by
			(t.vars ->> 'points')::numeric desc,
			(t.vars ->> 'matches_won')::numeric desc,
			((t.vars ->> 'frames_won')::numeric - (t.vars ->> 'frames_lost')::numeric) desc,
			(t.vars ->> 'frames_won')::numeric desc))::integer
		from public.tdc_tournament_table(p_tournament_id) t
		where not exists (select 1 from ko)
			and exists (select 1 from fx)
			and not exists (select 1 from fx x where not x.finished)
	),
	done as (
		select exists (select 1 from placed p where p.place = 1 and p.entry_id is not null) as yes
	),
	everyone as (
		select x.entry_id, 5 as place
		from (select home_entry_id as entry_id from fx union select away_entry_id from fx) x
		where x.entry_id is not null
	)
	select en.solo_player_id, min(p.place)::integer
	from (
		select entry_id, least(place, 5) as place from placed where entry_id is not null and place is not null
		union all
		select entry_id, place from everyone
	) p
	join public.tbl_entries e on e.id = p.entry_id
	join public.tbl_entities en on en.id = e.entity_id
	where en.solo_player_id is not null and (select yes from done)
	group by en.solo_player_id;
$function$;

-- ─── Finished once the Plate is too ───
CREATE OR REPLACE FUNCTION private.tdc_derived_tournament_status(p_tournament_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_last  integer;
	v_final uuid;
	v_out   record;
begin
	-- Only a tournament has a draw and entrants to read here; anything else
	-- reads as it did, draft.
	if not private.tdc_is_tournament(p_tournament_id) then
		return 'draft';
	end if;

	select max(round) into v_last
	from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	where st.competition_id = p_tournament_id and f.bracket = 'main';

	if v_last is not null then
		-- The final. Its outcome being decided implies everything feeding it
		-- was too, so there is nothing else to check.
		select f.id into v_final
		from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where st.competition_id = p_tournament_id and f.bracket = 'main' and f.round = v_last
		limit 1;

		select * into v_out from private.tdc_fixture_outcome(v_final);
		-- A Plate is played to its own final too (17 Dec), unless nobody can reach it
		if v_out.decided and not exists (select 1 from public.tbl_fixtures f
			join public.tbl_stages st on st.id = f.stage_id
			cross join lateral private.tdc_fixture_outcome(f.id) o
			where st.competition_id = p_tournament_id and f.bracket = 'plate'
				and f.round = (select max(p.round) from public.tbl_fixtures p where p.stage_id = f.stage_id and p.bracket = 'plate')
				and not o.decided
				and not private.tdc_fixture_void(f.id, 0)) then
			return 'complete';
		end if;
		-- A draw alone is not a start (Ready to start, below): in progress
		-- once a match is started.
		if private.tdc_tournament_play_started(p_tournament_id) then
			return 'in_progress';
		end if;
	end if;

	-- A table format (28 Nov): complete once every match of its groups is
	-- settled (awarded, or published), unless a knockout is still to come
	-- (groups then knockout, or the top N going on), whose final decides it
	-- above.
	if v_last is null and exists (
		select 1 from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where st.competition_id = p_tournament_id and f.bracket = 'group'
	) then
		if not exists (
			select 1 from public.tbl_fixtures f
			join public.tbl_stages st on st.id = f.stage_id
			where st.competition_id = p_tournament_id and f.bracket = 'group'
				and f.home_entry_id is not null and f.away_entry_id is not null
				and f.advanced_entry_id is null
				and (f.match_id is null or not private.tdc_is_published(f.match_id))
		) and not exists (
			select 1 from public.tbl_stages t
			where t.competition_id = p_tournament_id and t.position = 1
				and (t.format = 'groups_knockout' or coalesce((t.format_options ->> 'knockout_top')::integer, 0) > 0)
		) and not exists (
			-- Swiss (28 Nov): every round made first.
			select 1 from public.tbl_stages t
			where t.competition_id = p_tournament_id and t.position = 1 and t.format = 'swiss'
				and coalesce((select max(f.round) from public.tbl_fixtures f
					where f.stage_id = t.id and f.bracket = 'group'), 0) < private.tdc_swiss_rounds(p_tournament_id)
		) then
			return 'complete';
		end if;
		if private.tdc_tournament_play_started(p_tournament_id) then
			return 'in_progress';
		end if;
	end if;

	-- Not started (UV, 10 Dec): Ready to start once the draw is filled,
	-- Open for entries until then, from the moment it is made. Not open yet
	-- is only ever set by hand.
	if exists (
		select 1 from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where st.competition_id = p_tournament_id
	) then
		return 'ready';
	end if;

	return 'open';
end;
$function$;

-- ─── A Plate round may be added to and taken from ───
CREATE OR REPLACE FUNCTION public.tdc_add_fixture(p_tournament_id uuid, p_round integer, p_bracket text DEFAULT 'main'::text, p_home_entrant_id uuid DEFAULT NULL::uuid, p_away_entrant_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t        public.tbl_tournaments%rowtype;
	v_max      integer;
	v_pos      integer;
	v_id       uuid;
	v_feeds    jsonb := jsonb_build_array();
	v_resolve  jsonb := jsonb_build_object();
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;
	-- Locked once the first round is started (UV, 10 Dec).
	perform private.tdc_draw_must_be_open(p_tournament_id);

	if p_bracket not in ('main', 'losers', 'third_place', 'plate') then
		raise exception 'TDC (Error): "%" is not a bracket.', p_bracket;
	end if;

	select max(f.round), max(f."position") filter (where f.round = p_round)
	into v_max, v_pos
	from private.v_tournament_fixtures f
	where f.tournament_id = p_tournament_id and f.bracket = p_bracket;

	if v_max is null then
		raise exception 'This tournament has no draw yet, so there is no round to add a match to.';
	end if;

	-- One past the end is a new round on top and moves nothing. Further than
	-- that would leave gaps nobody asked for, and anywhere below the top is
	-- tdc_insert_round's job because it renumbers.
	if p_round < 1 or p_round > v_max + 1 then
		raise exception 'Round % is not in this draw, which runs 1 to %. The next round up is %; to put one in below that, insert a round.',
			p_round, v_max, v_max + 1;
	end if;

	if p_home_entrant_id is not null and p_home_entrant_id = p_away_entrant_id then
		raise exception 'Somebody cannot play themselves.';
	end if;

	if exists (
		select 1 from unnest(array[p_home_entrant_id, p_away_entrant_id]) as x(id)
		where x.id is not null
			and not exists (
				select 1 from public.tbl_tournament_entrants e
				where e.id = x.id and e.tournament_id = p_tournament_id
			)
	) then
		raise exception 'TDC (Error): that entrant is not in this tournament.';
	end if;

	insert into public.tbl_fixtures (
		stage_id, bracket, round, "position",
		home_source_type, home_source_ref, home_entry_id,
		away_source_type, away_source_ref, away_entry_id,
		notes)
	values (
		private.tdc_tournament_stage(p_tournament_id), p_bracket, p_round, coalesce(v_pos, 0) + 1,
		case when p_home_entrant_id is not null then 'entry' end, p_home_entrant_id, p_home_entrant_id,
		case when p_away_entrant_id is not null then 'entry' end, p_away_entrant_id, p_away_entrant_id,
		p_notes)
	returning id, "position" into v_id, v_pos;

	-- Start it if both sides are known and the tournament starts matches
	-- itself. Nothing downstream can change, because nothing points here yet.
	v_resolve := public.tdc_resolve_draw(p_tournament_id);

	return jsonb_build_object(
		'fixture_id', v_id,
		'bracket', p_bracket,
		'round', p_round,
		'position', v_pos,
		'new_round', p_round > v_max,
		-- Nothing can point at a fixture that did not exist a moment ago. Said
		-- plainly so the page can prompt for the wiring instead of leaving a
		-- match whose winner goes nowhere.
		'feeds_into', v_feeds,
		'needs_wiring', true,
		'resolve', v_resolve);
end;
$function$;

-- ─── A Plate round may be added to and taken from ───
CREATE OR REPLACE FUNCTION public.tdc_delete_round(p_tournament_id uuid, p_round integer, p_bracket text DEFAULT 'main'::text, p_apply boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_max   integer;
	v_here  integer;
	v_moved integer := 0;
	v_rules integer := 0;
begin
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;

	select max(f.round) into v_max
	from public.tbl_tournament_fixtures f
	where f.tournament_id = p_tournament_id and f.bracket = p_bracket;

	if v_max is null then
		raise exception 'This tournament has no draw yet.';
	end if;

	if p_bracket not in ('main', 'losers', 'third_place', 'plate') then
		raise exception 'TDC (Error): "%" is not a bracket.', p_bracket;
	end if;

	-- A number above the top is not a round, it is nothing. Saying so beats
	-- reporting a renumber of zero rows as if something happened.
	if p_round < 1 or p_round > v_max then
		raise exception 'Round % is not in this draw, which runs 1 to %.', p_round, v_max;
	end if;

	select count(*) into v_here
	from public.tbl_tournament_fixtures f
	where f.tournament_id = p_tournament_id and f.bracket = p_bracket and f.round = p_round;

	if v_here > 0 then
		raise exception 'Round % still has % match(es) in it. Take those out first.', p_round, v_here;
	end if;

	select count(*) into v_moved
	from public.tbl_tournament_fixtures f
	where f.tournament_id = p_tournament_id and f.bracket = p_bracket and f.round > p_round;

	select count(*) into v_rules
	from public.tbl_round_rules r
	where r.stage_id = (select st.id from public.tbl_stages st where st.competition_id = p_tournament_id and st.position = 1) and r.bracket = p_bracket and r.round > p_round;

	begin
		-- The empty round may still carry a ruleset somebody set on it.
		delete from public.tbl_round_rules
		where stage_id = (select st.id from public.tbl_stages st where st.competition_id = p_tournament_id and st.position = 1) and bracket = p_bracket and round = p_round;

		-- Shifting down cannot collide — the row being vacated is this one —
		-- but it goes through the same two-pass helper so there is one place
		-- that knows how to move a round number.
		perform private.tdc_shift_rounds(p_tournament_id, p_bracket, p_round + 1, -1, v_max);

		if not p_apply then
			raise exception 'TDC rehearsal' using errcode = 'TDCDR';
		end if;
	exception
		when sqlstate 'TDCDR' then
			null;
	end;

	return jsonb_build_object(
		'applied', p_apply,
		'bracket', p_bracket,
		'removed_round', p_round,
		'fixtures_renumbered', v_moved,
		'round_rules_moved', v_rules,
		'rounds_before', v_max,
		'rounds_after', v_max - 1);
end;
$function$;
