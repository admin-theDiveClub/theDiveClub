-- ─────────────────────────────────────────────────────────────────
-- Swiss (UV, 28 Nov: "All" formats; docs/design/tournament-formats.md §6;
-- docs/systems/tournaments.md, "Swiss")
--
-- Claude's defaults, accepted by UV: players meet others on the same score,
-- never the same opponent twice; the director sets how many rounds; the
-- same table (and standings builder) as a round robin; the top N may go on
-- to a knockout (tdc_make_knockout, knockout_top).
--
-- 1. 'swiss' is a format.
-- 2. private.tdc_swiss_rounds: the rounds it has, the director's
--    (format_options.swiss_rounds) or enough to find a winner (log2 of the
--    field, rounded up).
-- 3. private.tdc_swiss_round: pairs one round from a ranked list. An odd
--    field: the lowest-ranked player not yet given one has a bye (a win, no
--    frames). Round 1 folds the list, top half against bottom half (1 v the
--    first of the bottom half…); later rounds go down the list, each player
--    with the highest-ranked one they have not met, searching back
--    (private.tdc_swiss_search) so nobody meets anybody twice wherever any
--    pairing allows it; a repeat only when none does. The higher-ranked at
--    home.
-- 4. tdc_next_swiss_round: the director pairs the next round once every
--    match of the last is settled, ranked by points, then frame difference,
--    then frames won, then seed (the score groups Swiss pairs by; the
--    director's own columns still rank the table shown).
-- 5. Patched from the text of a freshly reset database: tdc_generate_draw
--    (round 1), private.tdc_follow_entrants (round 1 made again as players
--    are confirmed until play starts), private.tdc_derived_tournament_status
--    (complete once every round is made and settled), tdc_tournament_table
--    (a bye counts as a win).
-- ─────────────────────────────────────────────────────────────────


-- 1. The format.
alter table public.tbl_tournaments drop constraint tbl_tournaments_format_check;
alter table public.tbl_tournaments add constraint tbl_tournaments_format_check
	check (format in ('single_elimination', 'double_elimination', 'round_robin', 'groups_knockout', 'swiss'));


-- 2. How many rounds.
create function private.tdc_swiss_rounds(p_tournament_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
	select coalesce((t.format_options ->> 'swiss_rounds')::integer,
		greatest(1, ceil(ln(greatest(2, (
			select count(distinct e) from public.tbl_tournament_fixtures f,
				lateral (values (f.home_entrant_id), (f.away_entrant_id)) v(e)
			where f.tournament_id = t.id and f.bracket = 'group' and e is not null
		))) / ln(2))::integer))
	from public.tbl_tournaments t where t.id = p_tournament_id;
$$;
revoke execute on function private.tdc_swiss_rounds(uuid) from public, anon, authenticated;


-- 3. One round's pairs.
-- Pairs the list down from the top, each player with the highest-ranked one
-- they have not met, going back to try the next when the rest cannot be
-- paired without a repeat. Returns the pairs flattened (a1, b1, a2, b2…),
-- or null when no pairing avoids a repeat.
create function private.tdc_swiss_search(p_tournament_id uuid, p_list uuid[], p_depth integer default 0)
returns uuid[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_n    integer := coalesce(array_length(p_list, 1), 0);
	v_i    integer;
	v_rest uuid[];
begin
	if v_n = 0 then
		return '{}'::uuid[];
	end if;
	if v_n = 1 or p_depth > 64 then
		return null;
	end if;
	for v_i in 2 .. v_n loop
		if not exists (
			select 1 from public.tbl_tournament_fixtures f
			where f.tournament_id = p_tournament_id and f.bracket = 'group'
				and ((f.home_entrant_id = p_list[1] and f.away_entrant_id = p_list[v_i])
					or (f.away_entrant_id = p_list[1] and f.home_entrant_id = p_list[v_i]))) then
			v_rest := private.tdc_swiss_search(p_tournament_id,
				p_list[2 : v_i - 1] || p_list[v_i + 1 : v_n], p_depth + 1);
			if v_rest is not null then
				return array[p_list[1], p_list[v_i]] || v_rest;
			end if;
		end if;
	end loop;
	return null;
end;
$$;
revoke execute on function private.tdc_swiss_search(uuid, uuid[], integer) from public, anon, authenticated;

create function private.tdc_swiss_round(p_tournament_id uuid, p_ranked uuid[], p_round integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_list uuid[] := p_ranked;
	v_n    integer;
	v_bye  uuid;
	v_i    integer;
	v_a    uuid;
	v_b    uuid;
	v_pos  integer := 0;
	v_half integer;
	v_pairs uuid[];
begin
	v_n := coalesce(array_length(v_list, 1), 0);
	if v_n < 2 then
		return 0;
	end if;

	-- An odd field: a bye for the lowest-ranked without one yet.
	if v_n % 2 = 1 then
		for v_i in reverse v_n .. 1 loop
			if not exists (
				select 1 from public.tbl_tournament_fixtures f
				where f.tournament_id = p_tournament_id and f.bracket = 'group'
					and f.advance_reason = 'bye' and f.advanced_entrant_id = v_list[v_i]) then
				v_bye := v_list[v_i];
				exit;
			end if;
		end loop;
		v_bye := coalesce(v_bye, v_list[v_n]);
		v_list := array_remove(v_list, v_bye);
		v_n := v_n - 1;
		v_pos := v_pos + 1;
		insert into public.tbl_tournament_fixtures (
			tournament_id, bracket, pool, round, position,
			home_source_type, home_source_ref, home_entrant_id, advanced_entrant_id, advance_reason)
		values (p_tournament_id, 'group', 1, p_round, v_pos, 'entrant', v_bye, v_bye, v_bye, 'bye');
	end if;

	if p_round = 1 then
		-- Top half against bottom half.
		v_half := v_n / 2;
		for v_i in 1 .. v_half loop
			v_pos := v_pos + 1;
			insert into public.tbl_tournament_fixtures (
				tournament_id, bracket, pool, round, position,
				home_source_type, home_source_ref, home_entrant_id,
				away_source_type, away_source_ref, away_entrant_id)
			values (p_tournament_id, 'group', 1, p_round, v_pos,
				'entrant', v_list[v_i], v_list[v_i],
				'entrant', v_list[v_i + v_half], v_list[v_i + v_half]);
		end loop;
		return v_pos;
	end if;

	-- Down the list, nobody twice where any pairing allows it.
	v_pairs := private.tdc_swiss_search(p_tournament_id, v_list);
	if v_pairs is not null then
		for v_i in 1 .. coalesce(array_length(v_pairs, 1), 0) / 2 loop
			v_pos := v_pos + 1;
			insert into public.tbl_tournament_fixtures (
				tournament_id, bracket, pool, round, position,
				home_source_type, home_source_ref, home_entrant_id,
				away_source_type, away_source_ref, away_entrant_id)
			values (p_tournament_id, 'group', 1, p_round, v_pos,
				'entrant', v_pairs[2 * v_i - 1], v_pairs[2 * v_i - 1],
				'entrant', v_pairs[2 * v_i], v_pairs[2 * v_i]);
		end loop;
		return v_pos;
	end if;

	-- No pairing avoids a repeat: each against the next one not met yet,
	-- a repeat only when nobody else is left.
	while coalesce(array_length(v_list, 1), 0) >= 2 loop
		v_a := v_list[1];
		v_b := null;
		for v_i in 2 .. array_length(v_list, 1) loop
			if not exists (
				select 1 from public.tbl_tournament_fixtures f
				where f.tournament_id = p_tournament_id and f.bracket = 'group'
					and ((f.home_entrant_id = v_a and f.away_entrant_id = v_list[v_i])
						or (f.away_entrant_id = v_a and f.home_entrant_id = v_list[v_i]))) then
				v_b := v_list[v_i];
				exit;
			end if;
		end loop;
		v_b := coalesce(v_b, v_list[2]);
		v_pos := v_pos + 1;
		insert into public.tbl_tournament_fixtures (
			tournament_id, bracket, pool, round, position,
			home_source_type, home_source_ref, home_entrant_id,
			away_source_type, away_source_ref, away_entrant_id)
		values (p_tournament_id, 'group', 1, p_round, v_pos,
			'entrant', v_a, v_a, 'entrant', v_b, v_b);
		v_list := array_remove(array_remove(v_list, v_a), v_b);
	end loop;
	return v_pos;
end;
$$;
revoke execute on function private.tdc_swiss_round(uuid, uuid[], integer) from public, anon, authenticated;


-- 4. The next round, by the director.
create function public.tdc_next_swiss_round(p_tournament_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_t     public.tbl_tournaments%rowtype;
	v_last  integer;
	v_left  integer;
	v_order uuid[];
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can pair the next round.';
	end if;
	if v_t.format <> 'swiss' then
		raise exception 'Only a Swiss tournament is paired round by round.';
	end if;

	select max(round) into v_last from public.tbl_tournament_fixtures
	where tournament_id = p_tournament_id and bracket = 'group';
	if v_last is null then
		raise exception 'There is no first round yet: it is made as players are confirmed.';
	end if;
	if v_last >= private.tdc_swiss_rounds(p_tournament_id) then
		raise exception 'All % rounds have been paired.', private.tdc_swiss_rounds(p_tournament_id);
	end if;
	if exists (select 1 from public.tbl_tournament_fixtures
		where tournament_id = p_tournament_id and bracket <> 'group') then
		raise exception 'The knockout has been made, so no more Swiss rounds.';
	end if;

	select count(*) into v_left from public.tbl_tournament_fixtures f
	where f.tournament_id = p_tournament_id and f.bracket = 'group' and f.round = v_last
		and f.home_entrant_id is not null and f.away_entrant_id is not null
		and f.advanced_entrant_id is null
		and (f.match_id is null or not private.tdc_is_published(f.match_id));
	if v_left > 0 then
		raise exception 'Round % still has % % to settle.', v_last, v_left, case when v_left = 1 then 'match' else 'matches' end;
	end if;

	-- Ranked by the score groups: points, frame difference, frames won,
	-- then seed. Withdrawn players are not paired.
	select array_agg(r.entrant_id order by (r.vars ->> 'points')::integer desc,
			(r.vars ->> 'frames_won')::integer - (r.vars ->> 'frames_lost')::integer desc,
			(r.vars ->> 'frames_won')::integer desc, e.seed nulls last, r.display_name)
	into v_order
	from public.tdc_tournament_table(p_tournament_id) r
	join public.tbl_tournament_entrants e on e.id = r.entrant_id
	where e.status <> 'withdrawn';

	perform private.tdc_swiss_round(p_tournament_id, v_order, v_last + 1);
	return v_last + 1;
end;
$$;
revoke execute on function public.tdc_next_swiss_round(uuid) from public, anon;
grant execute on function public.tdc_next_swiss_round(uuid) to authenticated;
comment on function public.tdc_next_swiss_round(uuid) is
	'Pairs the next Swiss round once the last is settled: by points, frame difference, frames won, seed; nobody twice where it can be helped; a bye for an odd player out. Whoever runs it.';


-- 5. The patched functions.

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
	if v_t.id is null or v_t.status in ('complete', 'cancelled') or v_t.format not in ('single_elimination', 'double_elimination', 'round_robin', 'groups_knockout', 'swiss') then
		return;
	end if;

	-- Already following this tournament (the draw's own writes to entrants,
	-- the seeds a new draw sets, come back through the trigger).
	if coalesce(current_setting('tdc.draw_follow', true), '') = p_tournament_id::text then
		return;
	end if;

	-- A round robin or groups (28 Nov) have no places to fill: until play
	-- starts they are made again with whoever is confirmed, and taken away
	-- below two (two a group for groups).
	if v_t.format in ('round_robin', 'groups_knockout', 'swiss') then
		if private.tdc_tournament_play_started(p_tournament_id) then
			return;
		end if;
		perform set_config('tdc.draw_follow', p_tournament_id::text, true);
		if (select count(*) from public.tbl_tournament_entrants e
			where e.tournament_id = p_tournament_id and e.status = 'confirmed')
			>= (case when v_t.format = 'groups_knockout' then 2 * coalesce((v_t.format_options ->> 'groups')::integer, 2) else 2 end) then
			perform public.tdc_generate_draw(p_tournament_id, true, true, true);
		else
			delete from public.tbl_tournament_fixtures where tournament_id = p_tournament_id;
		end if;
		perform set_config('tdc.draw_follow', '', true);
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
	select max(round) into v_last
	from public.tbl_tournament_fixtures
	where tournament_id = p_tournament_id and bracket = 'main';

	if v_last is not null then
		-- The final. Its outcome being decided implies everything feeding it
		-- was too, so there is nothing else to check.
		select id into v_final
		from public.tbl_tournament_fixtures
		where tournament_id = p_tournament_id and bracket = 'main' and round = v_last
		limit 1;

		select * into v_out from private.tdc_fixture_outcome(v_final);
		if v_out.decided then
			return 'complete';
		end if;
		-- A draw is made by itself as players are confirmed (UV, 28 Nov), so a
		-- draw alone is not a start: in progress once a match is started.
		if private.tdc_tournament_play_started(p_tournament_id) then
			return 'in_progress';
		end if;
	end if;

	-- A table format (28 Nov): complete once every match of its groups is
	-- settled (awarded, or published), unless a knockout is still to come
	-- (groups then knockout, or the top N going on), whose final decides it
	-- above.
	if v_last is null and exists (
		select 1 from public.tbl_tournament_fixtures
		where tournament_id = p_tournament_id and bracket = 'group'
	) then
		if not exists (
			select 1 from public.tbl_tournament_fixtures f
			where f.tournament_id = p_tournament_id and f.bracket = 'group'
				and f.home_entrant_id is not null and f.away_entrant_id is not null
				and f.advanced_entrant_id is null
				and (f.match_id is null or not private.tdc_is_published(f.match_id))
		) and not exists (
			select 1 from public.tbl_tournaments t
			where t.id = p_tournament_id
				and (t.format = 'groups_knockout' or coalesce((t.format_options ->> 'knockout_top')::integer, 0) > 0)
		) and not exists (
			-- Swiss (28 Nov): every round made first.
			select 1 from public.tbl_tournaments t
			where t.id = p_tournament_id and t.format = 'swiss'
				and coalesce((select max(f.round) from public.tbl_tournament_fixtures f
					where f.tournament_id = p_tournament_id and f.bracket = 'group'), 0) < private.tdc_swiss_rounds(p_tournament_id)
		) then
			return 'complete';
		end if;
		if private.tdc_tournament_play_started(p_tournament_id) then
			return 'in_progress';
		end if;
	end if;

	-- Not started. Somebody has entered, so it is taking entries.
	if exists (
		select 1 from public.tbl_tournament_entrants
		where tournament_id = p_tournament_id and status <> 'withdrawn'
	) then
		return 'open';
	end if;

	return 'draft';
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_tournament_table(p_tournament_id uuid)
 RETURNS TABLE(pool smallint, entrant_id uuid, player_id uuid, display_name text, avatar_path text, vars jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with fx as (
		select f.pool, f.home_entrant_id, f.away_entrant_id, f.advanced_entrant_id, f.advance_reason,
			f.match_id is not null and private.tdc_is_published(f.match_id) as published,
			s.home_score, s.away_score
		from public.tbl_tournament_fixtures f
		left join lateral private.tdc_match_score(f.match_id) s on f.match_id is not null
		where f.tournament_id = p_tournament_id and f.bracket = 'group'
			and f.home_entrant_id is not null and f.away_entrant_id is not null
	),
	sides as (
		select pool, home_entrant_id as me, advanced_entrant_id as won_by, advance_reason as why,
			published, home_score as mine, away_score as theirs from fx
		union all
		select pool, away_entrant_id, advanced_entrant_id, advance_reason,
			published, away_score, home_score from fx
		union all
		-- A Swiss bye (28 Nov) is a win, with no frames.
		select f.pool, f.advanced_entrant_id, f.advanced_entrant_id, 'bye', false, null::integer, null::integer
		from public.tbl_tournament_fixtures f
		where f.tournament_id = p_tournament_id and f.bracket = 'group'
			and f.advance_reason = 'bye' and f.advanced_entrant_id is not null
	),
	results as (
		select pool, me,
			case
				when won_by is not null and why in ('walkover', 'withdrawal', 'decision', 'bye')
					then case when won_by = me then 'W' else 'L' end
				when won_by is null and published
					then case when mine > theirs then 'W' when mine < theirs then 'L' else 'D' end
			end as res,
			case when won_by is null and published then mine end as fw,
			case when won_by is null and published then theirs end as fl,
			(won_by = me and why = 'walkover') as wo
		from sides
	),
	counts as (
		select pool, me,
			count(res)::integer as played,
			count(*) filter (where res = 'W')::integer as won,
			count(*) filter (where res = 'D')::integer as drawn,
			count(*) filter (where res = 'L')::integer as lost,
			coalesce(sum(fw), 0)::integer as frames_won,
			coalesce(sum(fl), 0)::integer as frames_lost,
			count(*) filter (where wo)::integer as walkovers
		from results
		group by pool, me
	)
	select c.pool, c.me, p.id, p.display_name, p.avatar_path,
		jsonb_build_object(
			'points', 3 * c.won + c.drawn,
			'matches_played', c.played,
			'matches_won', c.won,
			'matches_drawn', c.drawn,
			'matches_lost', c.lost,
			'frames_played', c.frames_won + c.frames_lost,
			'frames_won', c.frames_won,
			'frames_lost', c.frames_lost,
			'walkovers_won', c.walkovers)
	from counts c
	join public.tbl_tournament_entrants e on e.id = c.me
	join public.tbl_players p on p.id = e.player_id
	where (select auth.uid()) is not null
		or exists (select 1 from public.tbl_tournaments t where t.id = p_tournament_id and t.is_listed)
	order by c.pool, p.display_name;
$function$;
