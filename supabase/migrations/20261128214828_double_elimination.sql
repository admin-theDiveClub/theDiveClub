-- ─────────────────────────────────────────────────────────────────
-- Double elimination (UV, 28 Nov; docs/design/tournament-formats.md §3;
-- docs/systems/tournaments.md, "Double elimination")
--
-- UV's answers: the director chooses a single grand final or a true double
-- (a second match if the losers' side's player wins the first); drops
-- crossed; the losers' side may have its own rules (already possible: round
-- rules are keyed by bracket); seeding and byes as single elimination.
-- Claude's defaults, accepted by UV: no third-place match (the losers' final
-- decides third).
--
-- 1. tbl_tournaments.format_options: every format's own settings in one
--    place, checked by private.tdc_format_options_problem (also a check
--    constraint), set by tdc_set_format_options, carried to the next night of
--    a recurring tournament. Defined now for all the formats designed, so
--    the later steps add no column: grand_final_reset, meetings,
--    knockout_top, knockout_format, groups, through, swiss_rounds.
-- 2. advance_reason 'not_needed': the grand-final reset when the winners'
--    side's champion wins the first grand final.
-- 3. Late byes (private.tdc_slot_nobody, tdc_fixture_void,
--    tdc_refresh_late_byes): a losers' slot fed by a bye's loser holds
--    nobody, so its fixture is a bye for the other player. Byes in round 1
--    move as players are confirmed (the draw follows them), so these are
--    worked out again on every resolve and cascade, never fixed at the draw.
-- 4. Patched from the text of a freshly reset database (only what is meant
--    changed): tdc_generate_draw (the losers' side and the grand final; at
--    least 4 places; no third place), tdc_resolve_draw (fill passes with the
--    late byes until nothing moves), tdc_cascade_draw (the late byes first in
--    every pass; two players swapping a fixture empty the away slot for a
--    pass instead of holding one person twice), private.tdc_follow_entrants (double elimination follows the
--    confirmed players too), tdc_next_tournament (carries format_options).
-- ─────────────────────────────────────────────────────────────────


-- 1. The format's own settings.
create function private.tdc_format_options_problem(p jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
	v_key text;
begin
	if p is null or jsonb_typeof(p) <> 'object' then
		return 'The format settings must be an object.';
	end if;
	for v_key in select jsonb_object_keys(p) loop
		if v_key not in ('grand_final_reset', 'meetings', 'knockout_top', 'knockout_format', 'groups', 'through', 'swiss_rounds') then
			return 'Unknown format setting: ' || v_key || '.';
		end if;
	end loop;
	if p ? 'grand_final_reset' and jsonb_typeof(p -> 'grand_final_reset') <> 'boolean' then
		return 'The grand-final reset is on or off.';
	end if;
	if p ? 'knockout_format' and coalesce(p ->> 'knockout_format', '') not in ('single_elimination', 'double_elimination') then
		return 'The knockout is single or double elimination.';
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
$$;
revoke execute on function private.tdc_format_options_problem(jsonb) from public, anon, authenticated;

alter table public.tbl_tournaments
	add column format_options jsonb not null default '{}'::jsonb;
alter table public.tbl_tournaments
	add constraint tbl_tournaments_format_options_ok check (private.tdc_format_options_problem(format_options) is null);
-- Readable as the table's other settings are (20261127144020 hides only
-- notes).
grant select (format_options) on public.tbl_tournaments to authenticated;
comment on column public.tbl_tournaments.format_options is
	'The format''s own settings (28 Nov): grand_final_reset, meetings, knockout_top, knockout_format, groups, through, swiss_rounds. Checked by private.tdc_format_options_problem; set by tdc_set_format_options.';


-- 2. The grand-final reset that was not needed.
alter table public.tbl_tournament_fixtures drop constraint tbl_tournament_fixtures_advance_reason_check;
alter table public.tbl_tournament_fixtures add constraint tbl_tournament_fixtures_advance_reason_check
	check (advance_reason = any (array['bye', 'walkover', 'withdrawal', 'decision', 'not_needed']));


-- 3. Late byes.
-- Does this slot's source hold nobody, ever? The loser of a bye, or anybody
-- out of a fixture that holds nobody. A slot with no source is not nobody:
-- it is open, waiting for the director.
create function private.tdc_slot_nobody(p_type text, p_ref uuid, p_depth integer default 0)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_f public.tbl_tournament_fixtures%rowtype;
begin
	if p_depth > 64 or p_ref is null or p_type not in ('winner_of', 'loser_of') then
		return false;
	end if;
	select * into v_f from public.tbl_tournament_fixtures where id = p_ref;
	if v_f.id is null then
		return false;
	end if;
	if p_type = 'loser_of' and v_f.advance_reason = 'bye' then
		return true;
	end if;
	return private.tdc_fixture_void(p_ref, p_depth + 1);
end;
$$;
revoke execute on function private.tdc_slot_nobody(text, uuid, integer) from public, anon, authenticated;

-- A fixture nobody can ever be in: both slots empty and both sources nobody.
create function private.tdc_fixture_void(p_fixture_id uuid, p_depth integer default 0)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_f public.tbl_tournament_fixtures%rowtype;
begin
	if p_depth > 64 then
		return false;
	end if;
	select * into v_f from public.tbl_tournament_fixtures where id = p_fixture_id;
	return coalesce(v_f.id is not null
		and v_f.match_id is null
		and v_f.home_entrant_id is null and v_f.away_entrant_id is null
		and private.tdc_slot_nobody(v_f.home_source_type, v_f.home_source_ref, p_depth + 1)
		and private.tdc_slot_nobody(v_f.away_source_type, v_f.away_source_ref, p_depth + 1), false);
end;
$$;
revoke execute on function private.tdc_fixture_void(uuid, integer) from public, anon, authenticated;

-- Brings every later bye up to date and returns how many it changed. Only
-- fixtures fed from other fixtures on both sides (never round 1, never a
-- slot the director set): one side nobody and the other filled is a bye
-- for the filled side; a bye no longer true is taken away. The grand-final
-- reset (its two slots the winner and the loser of the same fixture) is not
-- needed when that fixture's home player, the winners' side's champion,
-- won it. A walkover, withdrawal or decision is the director's and is never
-- touched.
create function private.tdc_refresh_late_byes(p_tournament_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_f    record;
	v_out  record;
	v_want uuid;
	v_n    integer := 0;
begin
	for v_f in
		select f.*
		from public.tbl_tournament_fixtures f
		where f.tournament_id = p_tournament_id
			and f.match_id is null
			and f.home_source_type in ('winner_of', 'loser_of')
			and f.away_source_type in ('winner_of', 'loser_of')
			and (f.advance_reason is null or f.advance_reason in ('bye', 'not_needed'))
		order by f.bracket, f.round, f.position
	loop
		if v_f.home_source_type = 'winner_of' and v_f.away_source_type = 'loser_of'
			and v_f.home_source_ref = v_f.away_source_ref then
			-- The reset.
			select * into v_out from private.tdc_fixture_outcome(v_f.home_source_ref);
			v_want := case when v_out.decided and v_out.winner_entrant_id =
				(select home_entrant_id from public.tbl_tournament_fixtures where id = v_f.home_source_ref)
				then v_out.winner_entrant_id end;
			if v_want is not null and v_f.advanced_entrant_id is distinct from v_want then
				update public.tbl_tournament_fixtures
				set advanced_entrant_id = v_want, advance_reason = 'not_needed' where id = v_f.id;
				v_n := v_n + 1;
			elsif v_want is null and v_f.advance_reason is not null then
				update public.tbl_tournament_fixtures
				set advanced_entrant_id = null, advance_reason = null where id = v_f.id;
				v_n := v_n + 1;
			end if;
			continue;
		end if;

		v_want := case
			when v_f.home_entrant_id is null and v_f.away_entrant_id is not null
				and private.tdc_slot_nobody(v_f.home_source_type, v_f.home_source_ref) then v_f.away_entrant_id
			when v_f.away_entrant_id is null and v_f.home_entrant_id is not null
				and private.tdc_slot_nobody(v_f.away_source_type, v_f.away_source_ref) then v_f.home_entrant_id
		end;
		if v_want is not null and v_f.advanced_entrant_id is distinct from v_want then
			update public.tbl_tournament_fixtures
			set advanced_entrant_id = v_want, advance_reason = 'bye' where id = v_f.id;
			v_n := v_n + 1;
		elsif v_want is null and v_f.advance_reason is not null then
			update public.tbl_tournament_fixtures
			set advanced_entrant_id = null, advance_reason = null where id = v_f.id;
			v_n := v_n + 1;
		end if;
	end loop;
	return v_n;
end;
$$;
revoke execute on function private.tdc_refresh_late_byes(uuid) from public, anon, authenticated;


-- The format's settings, merged into what is there (a key set to null is
-- taken out). Whoever runs the tournament. On a double-elimination draw the
-- reset match is added or taken away at once (refused once it has a match).
create function public.tdc_set_format_options(p_tournament_id uuid, p_options jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_t     public.tbl_tournaments%rowtype;
	v_new   jsonb;
	v_why   text;
	v_gf    public.tbl_tournament_fixtures%rowtype;
	v_reset public.tbl_tournament_fixtures%rowtype;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change its format settings.';
	end if;
	if p_options is null or jsonb_typeof(p_options) <> 'object' then
		raise exception 'The format settings must be an object.';
	end if;

	v_new := jsonb_strip_nulls(v_t.format_options || p_options);
	v_why := private.tdc_format_options_problem(v_new);
	if v_why is not null then
		raise exception '%', v_why;
	end if;
	update public.tbl_tournaments set format_options = v_new where id = p_tournament_id;

	-- The reset match follows the switch on a double-elimination draw.
	if v_t.format = 'double_elimination' and p_options ? 'grand_final_reset' then
		-- The grand final: the main fixture fed by the losers' side.
		select f.* into v_gf
		from public.tbl_tournament_fixtures f
		join public.tbl_tournament_fixtures l on l.id = f.away_source_ref and l.bracket = 'losers'
		where f.tournament_id = p_tournament_id and f.bracket = 'main'
		limit 1;
		if v_gf.id is not null then
			select * into v_reset from public.tbl_tournament_fixtures
			where tournament_id = p_tournament_id and home_source_ref = v_gf.id
				and home_source_type = 'winner_of' and away_source_type = 'loser_of' and away_source_ref = v_gf.id;
			if coalesce((v_new ->> 'grand_final_reset')::boolean, false) then
				if v_reset.id is null then
					insert into public.tbl_tournament_fixtures (
						tournament_id, bracket, round, position,
						home_source_type, home_source_ref, away_source_type, away_source_ref)
					values (p_tournament_id, 'main', v_gf.round + 1, 1, 'winner_of', v_gf.id, 'loser_of', v_gf.id);
				end if;
			elsif v_reset.id is not null then
				if v_reset.match_id is not null then
					raise exception 'The reset match has been started, so it cannot be taken out of the draw.';
				end if;
				delete from public.tbl_tournament_fixtures where id = v_reset.id;
			end if;
			perform public.tdc_resolve_draw(p_tournament_id);
		end if;
	end if;
	return v_new;
end;
$$;
revoke execute on function public.tdc_set_format_options(uuid, jsonb) from public, anon;
grant execute on function public.tdc_set_format_options(uuid, jsonb) to authenticated;
comment on function public.tdc_set_format_options(uuid, jsonb) is
	'Merges the format''s own settings (a null removes one), checked by private.tdc_format_options_problem. On a double-elimination draw, adds or removes the grand-final reset at once.';


-- 4. The patched functions.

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
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can generate the draw.';
	end if;

	if v_t.format not in ('single_elimination', 'double_elimination') then
		raise exception 'This generates a knockout draw. This tournament is set to %.', v_t.format;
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

	if exists (select 1 from public.tbl_tournament_fixtures where tournament_id = p_tournament_id) then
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
		from public.tbl_tournament_fixtures
		where tournament_id = p_tournament_id and match_id is not null;

		if v_played > 0 and not p_detach_matches then
			raise exception
				'This draw has already started: % % already attached to it. Redrawing keeps % (nothing is deleted) but takes % out of the bracket. Confirm to go ahead.',
				v_played,
				case when v_played = 1 then 'match is' else 'matches are' end,
				case when v_played = 1 then 'it' else 'them' end,
				case when v_played = 1 then 'it' else 'them' end;
		end if;

		delete from public.tbl_tournament_fixtures where tournament_id = p_tournament_id;
	end if;

	-- ─── Who is in it ───
	if p_empty then
		-- Nobody, so the seeds are left as they are: they describe no draw,
		-- and the TD may still be using them to decide where people go.
		v_n := 0;
	else
		select array_agg(e.id order by e.seed nulls last, p.display_name)
		into v_ids
		from public.tbl_tournament_entrants e
		join public.tbl_players p on p.id = e.player_id
		where e.tournament_id = p_tournament_id
			and e.status <> 'withdrawn'
			and (not p_confirmed_only or e.status = 'confirmed');

		v_n := coalesce(array_length(v_ids, 1), 0);
		if v_n < 2 then
			raise exception 'A draw needs at least two entrants, and this one has %.', v_n;
		end if;

		-- The seeds now describe the draw, not the other way round.
		update public.tbl_tournament_entrants set seed = null where tournament_id = p_tournament_id;
		update public.tbl_tournament_entrants t
		set seed = o.ord
		from unnest(v_ids) with ordinality as o(id, ord)
		where t.id = o.id;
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

		insert into public.tbl_tournament_fixtures (
			tournament_id, bracket, round, position,
			home_source_type, home_source_ref, home_entrant_id,
			away_source_type, away_source_ref, away_entrant_id,
			advanced_entrant_id, advance_reason
		)
		values (
			p_tournament_id, 'main', 1, v_position,
			case when v_home_id is not null then 'entrant' end, v_home_id, v_home_id,
			case when v_away_id is not null then 'entrant' end, v_away_id, v_away_id,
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
			from public.tbl_tournament_fixtures
			where tournament_id = p_tournament_id and bracket = 'main'
				and round = v_round - 1 and position = v_position * 2 - 1;

			select id into v_prev_away
			from public.tbl_tournament_fixtures
			where tournament_id = p_tournament_id and bracket = 'main'
				and round = v_round - 1 and position = v_position * 2;

			insert into public.tbl_tournament_fixtures (
				tournament_id, bracket, round, position,
				home_source_type, home_source_ref,
				away_source_type, away_source_ref
			)
			values (
				p_tournament_id, 'main', v_round, v_position,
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
		from public.tbl_tournament_fixtures
		where tournament_id = p_tournament_id and bracket = 'main' and round = v_rounds - 1;

		if array_length(v_semi, 1) = 2 then
			insert into public.tbl_tournament_fixtures (
				tournament_id, bracket, round, position,
				home_source_type, home_source_ref,
				away_source_type, away_source_ref
			)
			values (
				p_tournament_id, 'third_place', v_rounds, 1,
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
	if v_de then
		-- Round 1.
		v_m := v_size / 4;
		for v_position in 1 .. v_m loop
			insert into public.tbl_tournament_fixtures (
				tournament_id, bracket, round, position,
				home_source_type, home_source_ref, away_source_type, away_source_ref)
			select p_tournament_id, 'losers', 1, v_position,
				'loser_of', (select id from public.tbl_tournament_fixtures
					where tournament_id = p_tournament_id and bracket = 'main' and round = 1 and position = v_position * 2 - 1),
				'loser_of', (select id from public.tbl_tournament_fixtures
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
				insert into public.tbl_tournament_fixtures (
					tournament_id, bracket, round, position,
					home_source_type, home_source_ref, away_source_type, away_source_ref)
				select p_tournament_id, 'losers', 2 * v_j, v_position,
					'winner_of', (select id from public.tbl_tournament_fixtures
						where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * v_j - 1 and position = v_position),
					'loser_of', (select id from public.tbl_tournament_fixtures
						where tournament_id = p_tournament_id and bracket = 'main' and round = v_j + 1 and position = v_cross);
			end loop;

			-- Round 2j+1: the winners of round 2j, in pairs (not after the
			-- losers' final).
			if v_j < v_rounds - 1 then
				v_m := v_m / 2;
				for v_position in 1 .. v_m loop
					insert into public.tbl_tournament_fixtures (
						tournament_id, bracket, round, position,
						home_source_type, home_source_ref, away_source_type, away_source_ref)
					select p_tournament_id, 'losers', 2 * v_j + 1, v_position,
						'winner_of', (select id from public.tbl_tournament_fixtures
							where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * v_j and position = v_position * 2 - 1),
						'winner_of', (select id from public.tbl_tournament_fixtures
							where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * v_j and position = v_position * 2);
				end loop;
			end if;
		end loop;

		-- The grand final.
		insert into public.tbl_tournament_fixtures (
			tournament_id, bracket, round, position,
			home_source_type, home_source_ref, away_source_type, away_source_ref)
		select p_tournament_id, 'main', v_rounds + 1, 1,
			'winner_of', (select id from public.tbl_tournament_fixtures
				where tournament_id = p_tournament_id and bracket = 'main' and round = v_rounds),
			'winner_of', (select id from public.tbl_tournament_fixtures
				where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * (v_rounds - 1))
		returning id into v_gf;

		if coalesce((v_t.format_options ->> 'grand_final_reset')::boolean, false) then
			insert into public.tbl_tournament_fixtures (
				tournament_id, bracket, round, position,
				home_source_type, home_source_ref, away_source_type, away_source_ref)
			values (p_tournament_id, 'main', v_rounds + 2, 1, 'winner_of', v_gf, 'loser_of', v_gf);
		end if;
	end if;

	-- How many people went in: 0 for an empty draw.
	return v_n;
end;
$function$;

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
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can resolve the draw.';
	end if;

	if v_t.progression = 'manual' and v_t.create_matches = 'manual' then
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
					if found then v_advanced := v_advanced + 1; end if;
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

	return jsonb_build_object('advanced', v_advanced, 'matches_created', v_created);
end;
$function$;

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
				select * into v_f from public.tbl_tournament_fixtures where id = v_d.fixture_id;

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
					update public.tbl_tournament_fixtures set match_id = null where id = v_f.id;
				end if;

				-- A walkover awarded to somebody who is no longer in this
				-- fixture is not a result any more.
				if v_f.advanced_entrant_id is not null
					and v_f.advanced_entrant_id is distinct from v_d.should_be
					and v_f.advanced_entrant_id = v_d.now_entrant then
					v_cleared := v_cleared || jsonb_build_object(
						'round', v_d.round, 'position', v_d."position",
						'reason', v_f.advance_reason);
					update public.tbl_tournament_fixtures
					set advanced_entrant_id = null, advance_reason = null
					where id = v_f.id;
				end if;

				if v_d.side = 'home' then
					-- Two players swapping (the grand-final reset when the
					-- other player wins the grand final, 28 Nov): the away slot
					-- is emptied for a moment and refilled by the next pass,
					-- rather than holding one person twice.
					update public.tbl_tournament_fixtures
					set home_entrant_id = v_d.should_be,
						away_entrant_id = case when away_entrant_id = v_d.should_be then null else away_entrant_id end
					where id = v_f.id;
				else
					-- Guards the sides-differ constraint: the same entrant
					-- arriving in both slots means the bracket is wired wrong,
					-- and leaving the slot empty is better than failing the
					-- whole cascade.
					update public.tbl_tournament_fixtures
					set away_entrant_id = v_d.should_be
					where id = v_f.id and home_entrant_id is distinct from v_d.should_be;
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

CREATE OR REPLACE FUNCTION private.tdc_follow_entrants(p_tournament_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t       public.tbl_tournaments%rowtype;
	v_first   integer;
	v_slot    record;
	v_pool    uuid[];
	v_i       integer := 0;
	v_changed uuid[] := '{}';
	v_grow    boolean := false;
	v_me      uuid;
	v_m       record;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null or v_t.status in ('complete', 'cancelled') or v_t.format not in ('single_elimination', 'double_elimination') then
		return;
	end if;

	-- Already following this tournament (the draw's own writes to entrants,
	-- the seeds a new draw sets, come back through the trigger).
	if coalesce(current_setting('tdc.draw_follow', true), '') = p_tournament_id::text then
		return;
	end if;

	select min(round) into v_first
	from public.tbl_tournament_fixtures
	where tournament_id = p_tournament_id and bracket = 'main';
	if v_first is null then
		-- No draw yet: made by itself once two players are confirmed (UV,
		-- 28 Nov), confirmed only, by seed then name, as Generate makes it.
		if (select count(*) from public.tbl_tournament_entrants e
			where e.tournament_id = p_tournament_id and e.status = 'confirmed') >= 2 then
			perform set_config('tdc.draw_follow', p_tournament_id::text, true);
			perform public.tdc_generate_draw(p_tournament_id, true);
			perform set_config('tdc.draw_follow', '', true);
		end if;
		return;
	end if;

	-- Play has started: from here the director changes the draw by hand.
	if private.tdc_tournament_play_started(p_tournament_id) then
		return;
	end if;

	-- Who is deleting, for the record of an unplayed match deleted: whoever
	-- made the change, or the tournament's first director when nobody is
	-- signed in (a migration).
	select p.id into v_me from public.tbl_players p where p.user_id = (select auth.uid());
	if v_me is null then
		select r.player_id into v_me from public.tbl_competition_roles r
		where r.tournament_id = p_tournament_id and r.role = 'director'
		order by r.created_at limit 1;
	end if;

	begin
		perform set_config('tdc.draw_follow', p_tournament_id::text, true);

		-- 1. Out: a place holding anybody no longer confirmed, or nobody any
		--    more (an entrant deleted leaves the place null).
		for v_slot in
			select f.id, s.side
			from public.tbl_tournament_fixtures f
			cross join lateral (values
				('home', f.home_entrant_id, f.home_source_type),
				('away', f.away_entrant_id, f.away_source_type)
			) as s(side, entrant, stype)
			left join public.tbl_tournament_entrants e on e.id = s.entrant
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
				and s.stype = 'entrant'
				and (e.id is null or e.status <> 'confirmed')
		loop
			if v_slot.side = 'home' then
				update public.tbl_tournament_fixtures
				set home_entrant_id = null, home_source_type = null, home_source_ref = null
				where id = v_slot.id;
			else
				update public.tbl_tournament_fixtures
				set away_entrant_id = null, away_source_type = null, away_source_ref = null
				where id = v_slot.id;
			end if;
			v_changed := v_changed || v_slot.id;
		end loop;

		-- 2. In: each confirmed player in no place, the earliest entered first,
		--    into the first open place.
		select array_agg(e.id order by e.created_at, e.id)
		into v_pool
		from public.tbl_tournament_entrants e
		where e.tournament_id = p_tournament_id
			and e.status = 'confirmed'
			and not exists (
				select 1 from public.tbl_tournament_fixtures f
				where f.tournament_id = p_tournament_id
					and (f.home_entrant_id = e.id or f.away_entrant_id = e.id)
			);

		for v_slot in
			select f.id, s.side
			from public.tbl_tournament_fixtures f
			cross join lateral (values
				(1, 'home', f.home_entrant_id, f.home_source_type),
				(2, 'away', f.away_entrant_id, f.away_source_type)
			) as s(ord, side, entrant, stype)
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
				and s.entrant is null and s.stype is null
				and (f.advance_reason is null or f.advance_reason = 'bye')
			order by f."position", s.ord
		loop
			exit when v_i >= coalesce(array_length(v_pool, 1), 0);
			v_i := v_i + 1;
			if v_slot.side = 'home' then
				update public.tbl_tournament_fixtures
				set home_entrant_id = v_pool[v_i], home_source_type = 'entrant', home_source_ref = v_pool[v_i]
				where id = v_slot.id;
			else
				update public.tbl_tournament_fixtures
				set away_entrant_id = v_pool[v_i], away_source_type = 'entrant', away_source_ref = v_pool[v_i]
				where id = v_slot.id;
			end if;
			v_changed := v_changed || v_slot.id;
		end loop;

		-- A full draw grows by itself again (UV, 28 Nov), only ever before a
		-- match is started (above): made again at the size that holds them all,
		-- so a shuffle or hand placement is lost. 27 Nov's "never grows" was a
		-- regrow over started matches, which the check above now rules out.
		v_grow := coalesce(array_length(v_pool, 1), 0) > v_i;

		-- Unplayed matches go, recorded as the shuffle records them: every one
		-- in the draw when it is made again, else those whose players changed.
		for v_m in
			select m.id, m.home_player_id, m.away_player_id,
				hp.display_name as home_name, ap.display_name as away_name
			from public.tbl_tournament_fixtures f
			join public.tbl_matches m on m.id = f.match_id
			left join public.tbl_players hp on hp.id = m.home_player_id
			left join public.tbl_players ap on ap.id = m.away_player_id
			where f.tournament_id = p_tournament_id
				and (v_grow or f.id = any(v_changed))
		loop
			insert into public.tbl_deleted_matches (match_id, deleted_by, home_player_id, away_player_id, summary)
			values (v_m.id, v_me, v_m.home_player_id, v_m.away_player_id,
				coalesce(v_m.home_name, 'Home') || ' 0 – ' || coalesce(v_m.away_name, 'Away')
					|| ' 0, 0 frames (the draw changed as entries came in)')
			on conflict (match_id) do nothing;
			perform set_config('tdc.card_unlock', 'on', true);
			delete from public.tbl_matches where id = v_m.id;
			perform set_config('tdc.card_unlock', 'off', true);
		end loop;

		if v_grow then
			-- 3. Full: made again at the size that holds everybody confirmed.
			perform public.tdc_generate_draw(p_tournament_id, true, true, true);
		else
			-- 4. One player alone has a bye; two, or nobody, have none.
			update public.tbl_tournament_fixtures f
			set advanced_entrant_id = null, advance_reason = null
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
				and f.advance_reason = 'bye'
				and ((f.home_entrant_id is null) = (f.away_entrant_id is null));
			update public.tbl_tournament_fixtures f
			set advanced_entrant_id = coalesce(f.home_entrant_id, f.away_entrant_id), advance_reason = 'bye'
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
				and (f.home_entrant_id is null) <> (f.away_entrant_id is null)
				and f.match_id is null
				and (f.advance_reason is null or f.advance_reason = 'bye')
				and f.advanced_entrant_id is distinct from coalesce(f.home_entrant_id, f.away_entrant_id);
		end if;

		if v_grow or cardinality(v_changed) > 0 then
			perform public.tdc_cascade_draw(p_tournament_id, true);
			perform public.tdc_resolve_draw(p_tournament_id);
		end if;

		-- Cleared as soon as the work is done. A failure above ends the whole
		-- change that caused it, with its reason, and undoes the setting too.
		perform set_config('tdc.draw_follow', '', true);
	end;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_next_tournament(p_from_id uuid, p_starts_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_name text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me   uuid;
	v_from public.tbl_tournaments;
	v_id   uuid;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;
	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): no player profile for this account.';
	end if;

	select * into v_from from public.tbl_tournaments where id = p_from_id;
	if not found then
		raise exception 'TDC (Error): no such tournament.';
	end if;
	if not private.tdc_can_run_tournament(p_from_id) then
		raise exception 'Only the people running this tournament can make the next one.';
	end if;
	if not v_from.is_recurring then
		raise exception 'This tournament is not recurring. Turn on Recurring in its Details first.';
	end if;
	-- As tdc_create_tournament: a tournament is tied to a venue only by its
	-- owner or admin (17 Nov), so staff who run this one cannot make another there.
	if v_from.venue_id is not null
		and not private.tdc_has_venue_role(v_from.venue_id, array['owner', 'admin']) then
		raise exception 'Only an owner or admin of that venue can make its next tournament.';
	end if;

	insert into public.tbl_tournaments
		(created_by, venue_id, name, format, rules, starts_at, max_entrants, entry_fee_credits,
		 entry_mode, paid_confirms, progression, create_matches, third_place, is_listed,
		 is_recurring, series_id, format_options)
	values
		((select auth.uid()), v_from.venue_id,
		 coalesce(nullif(trim(p_name), ''), v_from.name),
		 v_from.format, v_from.rules, p_starts_at, v_from.max_entrants, v_from.entry_fee_credits,
		 v_from.entry_mode, v_from.paid_confirms, v_from.progression, v_from.create_matches,
		 v_from.third_place, v_from.is_listed,
		 true, coalesce(v_from.series_id, v_from.id), v_from.format_options)
	returning id into v_id;

	-- Each round's own rules. A round with no fixture yet is still a round
	-- number, so they apply as soon as the draw has that round.
	insert into public.tbl_tournament_round_rules (tournament_id, bracket, round, rules, created_by)
	select v_id, r.bracket, r.round, r.rules, (select auth.uid())
	from public.tbl_tournament_round_rules r
	where r.tournament_id = p_from_id;

	-- Where it is played: the venues the last one already listed, so nobody
	-- is choosing a venue here (tdc_check_venue_list asks only of new ones).
	insert into public.tbl_tournament_venues (tournament_id, venue_id, position, created_by)
	select v_id, v.venue_id, v.position, (select auth.uid())
	from public.tbl_tournament_venues v
	where v.tournament_id = p_from_id;

	-- Everybody who runs it (UV), and whoever made this one a director too, or
	-- they could not run what they just made.
	insert into public.tbl_competition_roles (created_by, tournament_id, player_id, role)
	select (select auth.uid()), v_id, r.player_id, r.role
	from public.tbl_competition_roles r
	where r.tournament_id = p_from_id;

	insert into public.tbl_competition_roles (created_by, tournament_id, player_id, role)
	values ((select auth.uid()), v_id, v_me, 'director')
	on conflict on constraint tbl_competition_roles_one_each do nothing;

	-- The poster, with its choices and sharing. After the roles: publishing asks
	-- whether the caller runs it. Visible to public shares one regardless, as on
	-- create (tdc_create_tournament).
	if exists (select 1 from public.tbl_tournament_posters where tournament_id = p_from_id) then
		perform public.tdc_publish_poster(v_id, p.include_entrants, p.include_draw, p.is_public or v_from.is_listed)
		from public.tbl_tournament_posters p
		where p.tournament_id = p_from_id;
	elsif v_from.is_listed then
		perform public.tdc_publish_poster(v_id, false, false, true);
	end if;

	return v_id;
end;
$function$;
