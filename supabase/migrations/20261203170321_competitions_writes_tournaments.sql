-- Competitions redesign, step 4, stage 3, the writes: row 5, third part, the
-- tournaments (competitions-functions.md, stage 3 table, row 5; STATUS-detail
-- RD1). The table moves as the rows before did (20261203144721 gives the
-- method).
--
--   tbl_tournaments → tbl_series (a one-off's own, a recurring one's shared),
--   tbl_competitions (same id), its stage (position 1) and its stage's tables,
--   as the mirror placed them (20261203093325). Writers: tdc_create_tournament,
--   tdc_next_tournament and tdc_update_tournament (through
--   private.tdc_put_tournament), tdc_delete_tournament,
--   tdc_set_tournament_picture, tdc_set_tournament_recurring,
--   tdc_set_tournament_tables, tdc_set_format_options, tdc_set_short_code (a
--   tournament's code), tdc_unpublish_poster, tdc_clear_draw and
--   tdc_generate_draw (the draw making itself), private.tdc_fixture_number
--   (a tournament counts on its competition). What the old table's triggers
--   did for a new tournament (its code, its poster row, its standings
--   columns) private.tdc_put_tournament does.
--
--   Each writer still reads its tournament's row from the old table, the copy
--   back, which triggers on the four new tables rebuild after every statement
--   (as the league writers read theirs, 20261203163924): the rules from its
--   series and competition (private.tdc_rules_for_round), "recurring" from
--   its series (UV, 3 Dec: "recurring" is the series'), its tables from its
--   stage's. Its notes and "create matches" stay on the old row: notes are
--   not carried (A29; the writers refuse any), and matches are started by
--   hand (the writers refuse anything else, as the old table's check did).
--
--   When a tournament's venues change, its stage's tables move by number to
--   its first venue (as each fixture's do), and stay while it has none.
--
-- Claude's, detail (3 Dec):
--   - a series' name and rules are its first tournament's (the one whose id it
--     has), as the mirror made them; when they change, the series' other
--     tournaments keep the rules in force (their differences are counted
--     again against the series').
--   - a series' "recurring" is set here from its tournaments (on where any of
--     them is), so old and new agree from the start.

-- ─────────────────────────────────────────────────────────────────
-- Helpers
-- ─────────────────────────────────────────────────────────────────

-- A version 3 ruleset as a series' version 4 one: the sport first, no team
-- size (as the move made them).
create function private.tdc_rules_v4(p_rules jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
	select (p_rules - 'team_size' - 'version') || '{"version": 4, "sport": "cue_sports"}'::jsonb;
$$;

-- A competition's stage tables, replaced by these numbers in order (at its
-- first venue: tables need a venue, UV 3 Dec). Unchanged numbers do nothing.
create function private.tdc_put_stage_tables(p_competition_id uuid, p_numbers integer[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_stage uuid;
	v_venue uuid;
begin
	select id into v_stage from public.tbl_stages where competition_id = p_competition_id and position = 1;
	if v_stage is null then
		return;
	end if;
	if coalesce((select array_agg(vt.number order by sx.position) from public.tbl_stage_tables sx
			join public.tbl_venue_tables vt on vt.id = sx.table_id where sx.stage_id = v_stage), '{}')
		= coalesce(p_numbers, '{}') then
		return;
	end if;

	delete from public.tbl_stage_tables where stage_id = v_stage;
	if coalesce(cardinality(p_numbers), 0) = 0 then
		return;
	end if;

	v_venue := private.tdc_tables_venue(p_competition_id);
	if v_venue is null then
		raise exception 'Tables belong to a venue, and this tournament is not played at one yet. Set where it is played first.';
	end if;
	insert into public.tbl_stage_tables (stage_id, table_id, position, created_by)
	select v_stage, private.tdc_venue_table(v_venue, n.number), n.o, (select auth.uid())
	from unnest(p_numbers) with ordinality n(number, o);
end;
$$;

-- A competition's stage tables moved by number to where it is played now;
-- with nowhere (for a moment, while its venues are replaced) they stay.
create function private.tdc_move_stage_tables(p_competition_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_venue uuid := private.tdc_tables_venue(p_competition_id);
begin
	if v_venue is null then
		return;
	end if;
	update public.tbl_stage_tables sx
	set table_id = private.tdc_venue_table(v_venue, vt.number)
	from public.tbl_venue_tables vt, public.tbl_stages st
	where vt.id = sx.table_id and st.id = sx.stage_id
		and st.competition_id = p_competition_id and vt.venue_id <> v_venue;
end;
$$;

-- A tournament as the writer means it (the old row's shape), written to its
-- series, competition, stage and stage tables. A new one also gets its short
-- code, its poster row and its standings columns, as the old table's
-- triggers gave it. Returns its id.
create function private.tdc_put_tournament(r public.tbl_tournaments)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_series    uuid;
	v_new       boolean;
	v_stage     uuid;
	v_old_rules jsonb;
	v_rules4    jsonb;
begin
	if coalesce(r.create_matches, 'manual') <> 'manual' then
		raise exception 'TDC (Error): a tournament''s matches are started by hand, so "create matches" is manual.';
	end if;

	r.id                := coalesce(r.id, gen_random_uuid());
	r.created_at        := coalesce(r.created_at, now());
	r.format            := coalesce(r.format, 'single_elimination');
	r.status            := coalesce(r.status, 'draft');
	r.status_manual     := coalesce(r.status_manual, false);
	r.entry_fee_credits := coalesce(r.entry_fee_credits, 0);
	r.sanctioned        := coalesce(r.sanctioned, false);
	r.third_place       := coalesce(r.third_place, false);
	r.progression       := coalesce(r.progression, 'automatic');
	r.entry_mode        := coalesce(r.entry_mode, 'td_only');
	r.paid_confirms     := coalesce(r.paid_confirms, false);
	r.is_listed         := coalesce(r.is_listed, false);
	r.next_match_number := coalesce(r.next_match_number, 1);
	r.is_recurring      := coalesce(r.is_recurring, false);
	r.format_options    := coalesce(r.format_options, '{}');
	r.auto_draw         := coalesce(r.auto_draw, true);
	v_series            := coalesce(r.series_id, r.id);
	v_rules4            := private.tdc_rules_v4(r.rules);
	v_new               := not exists (select 1 from public.tbl_competitions where id = r.id);
	if v_new then
		r.short_code    := coalesce(r.short_code, private.tdc_new_short_code('tournament'));
		r.short_code_by := coalesce(r.short_code_by, r.created_by);
	end if;

	-- Its series. "Recurring" is the series' (UV, 3 Dec); its name and rules
	-- are its first tournament's.
	select rules into v_old_rules from public.tbl_series where id = v_series;
	insert into public.tbl_series (id, created_at, created_by, name, called, recurring, rules)
	values (v_series, r.created_at, r.created_by, r.name, 'tournament', r.is_recurring, v_rules4)
	on conflict (id) do update set recurring = excluded.recurring
		where public.tbl_series.recurring is distinct from excluded.recurring;
	if r.id = v_series and v_old_rules is not null then
		update public.tbl_series
		set name = r.name, rules = v_rules4, created_at = r.created_at, created_by = r.created_by
		where id = v_series
			and (name, rules, created_at, created_by) is distinct from (r.name, v_rules4, r.created_at, r.created_by);
		if v_old_rules is distinct from v_rules4 then
			update public.tbl_competitions c
			set rules = (select coalesce(jsonb_object_agg(e.key, e.value), '{}')
				from jsonb_each((v_old_rules || c.rules) - 'version' - 'sport') e
				where v_rules4 -> e.key is distinct from e.value)
			where c.series_id = v_series and c.id <> r.id;
		end if;
	end if;

	-- Its competition: its rules are the keys that differ from its series'.
	insert into public.tbl_competitions (id, created_at, created_by, series_id, name, venue_id, status, status_manual,
		starts_on, rules, side_size, play, accounts_required, entry_mode, paid_confirms, payment_by,
		is_listed, public_shows_players, max_entries, max_reserves, captains_claim, join_requests,
		entry_fee_credits, sanctioned, picture_path, short_code, short_code_by, next_match_number)
	values (r.id, r.created_at, r.created_by, v_series, r.name, r.venue_id, r.status, r.status_manual,
		(r.starts_at at time zone 'Africa/Johannesburg')::date,
		(select coalesce(jsonb_object_agg(e.key, e.value), '{}')
			from jsonb_each(r.rules - 'team_size' - 'version') e
			where (select s.rules from public.tbl_series s where s.id = v_series) -> e.key is distinct from e.value),
		1, 'singles', false,
		case r.entry_mode when 'td_only' then 'director_only' else r.entry_mode end,
		r.paid_confirms, 'entry', r.is_listed, true, r.max_entrants, 0, false, false,
		r.entry_fee_credits, r.sanctioned, r.picture_path, r.short_code, r.short_code_by, r.next_match_number)
	on conflict (id) do update set
		created_at = excluded.created_at, created_by = excluded.created_by, series_id = excluded.series_id,
		name = excluded.name, venue_id = excluded.venue_id, status = excluded.status,
		status_manual = excluded.status_manual, starts_on = excluded.starts_on, rules = excluded.rules,
		entry_mode = excluded.entry_mode, paid_confirms = excluded.paid_confirms, is_listed = excluded.is_listed,
		max_entries = excluded.max_entries, entry_fee_credits = excluded.entry_fee_credits,
		sanctioned = excluded.sanctioned, picture_path = excluded.picture_path,
		short_code = excluded.short_code, short_code_by = excluded.short_code_by,
		next_match_number = excluded.next_match_number;

	-- Its stage, and the tables it uses.
	select id into v_stage from public.tbl_stages where competition_id = r.id and position = 1;
	if v_stage is null then
		insert into public.tbl_stages (competition_id, position, name, format, format_options, third_place,
			progression, auto_draw, starts_at, created_at, created_by)
		values (r.id, 1, r.name, r.format, r.format_options, r.third_place, r.progression, r.auto_draw,
			r.starts_at, r.created_at, r.created_by);
	else
		update public.tbl_stages
		set name = r.name, format = r.format, format_options = r.format_options, third_place = r.third_place,
			progression = r.progression, auto_draw = r.auto_draw, starts_at = r.starts_at,
			created_at = r.created_at, created_by = r.created_by
		where id = v_stage;
	end if;
	perform private.tdc_put_stage_tables(r.id, r.tables);

	if v_new then
		insert into public.tbl_posters (competition_id, generated_by, is_public, include_entrants, include_draw, snapshot)
		values (r.id, (select auth.uid()), true, true, true, '{}'::jsonb)
		on conflict (competition_id) do nothing;
		perform private.tdc_seed_tournament_standing_columns(r.id);
	end if;

	return r.id;
end;
$$;

-- ─────────────────────────────────────────────────────────────────
-- The writers
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tdc_clear_draw(p_tournament_id uuid, p_detach_matches boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_n      integer;
	v_played integer;
	v_scored integer;
begin
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can clear the draw.';
	end if;

	select count(*),
		count(*) filter (where exists (select 1 from public.tbl_frames fr where fr.match_id = f.match_id)
			or exists (select 1 from public.tbl_match_result_override o where o.match_id = f.match_id))
		into v_played, v_scored
	from private.v_tournament_fixtures f
	where f.tournament_id = p_tournament_id and f.match_id is not null;

	-- Warned, never refused (19 Oct, UV: the TD has full control); the
	-- matches with a score are counted apart (29 Nov).
	if v_played > 0 and not p_detach_matches then
		raise exception
			'This draw has already started: % % attached to it, % with a score. Clearing keeps % (nothing is deleted) but takes the bracket away. Confirm to go ahead.',
			v_played,
			case when v_played = 1 then 'match is' else 'matches are' end,
			v_scored,
			case when v_played = 1 then 'it' else 'them' end;
	end if;

	delete from public.tbl_fixtures where stage_id = private.tdc_tournament_stage(p_tournament_id);
	get diagnostics v_n = row_count;

	-- It stays cleared (29 Nov, UV): the draw does not make itself again
	-- as players are confirmed until the director generates one.
	update public.tbl_stages set auto_draw = false where competition_id = p_tournament_id and position = 1;
	return v_n;
end;
$function$
;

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
		join public.tbl_players p on p.id = e.player_id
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
	if v_de then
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
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_format_options(p_tournament_id uuid, p_options jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
	update public.tbl_stages set format_options = v_new where competition_id = p_tournament_id and position = 1;

	-- A round robin not yet started is made again with its new meetings
	-- (28 Nov), as it is when a player is confirmed.
	if v_t.format in ('round_robin', 'groups_knockout') and (p_options ? 'meetings' or p_options ? 'groups')
		and exists (select 1 from private.v_tournament_fixtures where tournament_id = p_tournament_id)
		and not private.tdc_tournament_play_started(p_tournament_id) then
		perform public.tdc_generate_draw(p_tournament_id, true, true, true);
	end if;

	-- The reset match follows the switch on a double-elimination draw.
	if v_t.format = 'double_elimination' and p_options ? 'grand_final_reset' then
		-- The grand final: the main fixture fed by the losers' side.
		select f.* into v_gf
		from private.v_tournament_fixtures f
		join private.v_tournament_fixtures l on l.id = f.away_source_ref and l.bracket = 'losers'
		where f.tournament_id = p_tournament_id and f.bracket = 'main'
		limit 1;
		if v_gf.id is not null then
			select * into v_reset from private.v_tournament_fixtures
			where tournament_id = p_tournament_id and home_source_ref = v_gf.id
				and home_source_type = 'winner_of' and away_source_type = 'loser_of' and away_source_ref = v_gf.id;
			if coalesce((v_new ->> 'grand_final_reset')::boolean, false) then
				if v_reset.id is null then
					insert into public.tbl_fixtures (
						stage_id, bracket, round, position,
						home_source_type, home_source_ref, away_source_type, away_source_ref)
					values (private.tdc_tournament_stage(p_tournament_id), 'main', v_gf.round + 1, 1, 'winner_of', v_gf.id, 'loser_of', v_gf.id);
				end if;
			elsif v_reset.id is not null then
				if v_reset.match_id is not null then
					raise exception 'The reset match has been started, so it cannot be taken out of the draw.';
				end if;
				delete from public.tbl_fixtures where id = v_reset.id;
			end if;
			perform public.tdc_resolve_draw(p_tournament_id);
		end if;
	end if;
	return v_new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_short_code(p_kind text, p_id uuid, p_code text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_uid uuid := (select auth.uid());
	v_target record;
	v_code text := upper(btrim(coalesce(p_code, '')));
	v_by uuid;
	v_runs boolean;
	v_problem text;
begin
	if v_uid is null then
		raise exception 'Sign in to change a short link.';
	end if;

	select * into v_target from private.tdc_short_target(p_kind, p_id);

	if v_target.kind = 'tournament' then
		select t.short_code_by into v_by from public.tbl_tournaments t where t.id = v_target.id for update;
		v_runs := private.tdc_can_run_tournament(v_target.id);
	else
		select l.short_code_by into v_by from public.tbl_leagues l where l.id = v_target.id for update;
		v_runs := private.tdc_can_manage_league(v_target.id);
	end if;

	if not coalesce(v_runs, false) then
		raise exception 'Only whoever runs it may change its short link.';
	end if;

	v_problem := private.tdc_short_code_problem(v_target.kind, v_target.id, v_code);
	if v_problem = 'taken' then raise exception 'That code is taken. Try another.'; end if;
	if v_problem = 'too_short' then raise exception 'A code needs at least 2 characters.'; end if;
	if v_problem = 'too_long' then raise exception 'A code can have at most 8 characters.'; end if;
	if v_problem = 'blocked' then raise exception 'That code is not allowed. Try another.'; end if;
	if v_problem is not null then raise exception 'A code can only have letters and numbers.'; end if;

	begin
		if v_target.kind = 'tournament' then
			update public.tbl_competitions set short_code = v_code, short_code_by = v_uid where id = v_target.id;
		else
			update public.tbl_leagues set short_code = v_code, short_code_by = v_uid where id = v_target.id;
		end if;
	exception when unique_violation then
		raise exception 'That code is taken. Try another.';
	end;

	return v_code;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_tournament_picture(p_tournament_id uuid, p_path text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_old text;
begin
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change its picture.';
	end if;

	select picture_path into v_old from public.tbl_tournaments where id = p_tournament_id;

	-- The check constraint says the same; said here in words.
	if p_path is not null and p_path not like p_tournament_id::text || '/%' then
		raise exception 'TDC (Error): a tournament''s picture must be in its own folder.';
	end if;

	update public.tbl_competitions set picture_path = p_path where id = p_tournament_id;
	return v_old;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_tournament_recurring(p_tournament_id uuid, p_on boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can make it recurring.';
	end if;
	if p_on is null then
		raise exception 'TDC (Error): say whether the tournament is recurring.';
	end if;

	-- Turning it on starts a series with this tournament, unless it is already
	-- one night of a series; turning it off leaves the series id alone.
	-- "Recurring" is the series' (UV, 3 Dec): a one-off's series is its own.
	update public.tbl_series
	set recurring = p_on
	where id = (select series_id from public.tbl_competitions where id = p_tournament_id);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_tournament_tables(p_tournament_id uuid, p_tables integer[])
 RETURNS integer[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_tables integer[];
begin
	if not exists (select 1 from public.tbl_tournaments where id = p_tournament_id) then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can set its tables.';
	end if;
	if array_position(coalesce(p_tables, '{}'), null) is not null then
		raise exception 'TDC (Error): a table number is missing.';
	end if;

	select coalesce(array_agg(distinct x order by x), '{}') into v_tables
	from unnest(coalesce(p_tables, '{}')) as x;

	if exists (select 1 from unnest(v_tables) as x where x < 1 or x > 999) then
		raise exception 'A table number is from 1 to 999.';
	end if;
	if cardinality(v_tables) > 99 then
		raise exception 'A tournament can use at most 99 tables.';
	end if;

	-- Tables need a venue (UV, 3 Dec).
	if cardinality(v_tables) > 0 and private.tdc_tables_venue(p_tournament_id) is null then
		raise exception 'Tables belong to a venue, and this tournament is not played at one yet. Set where it is played first.';
	end if;

	perform private.tdc_put_stage_tables(p_tournament_id, v_tables);

	delete from public.tbl_fixture_tables ft
	using private.v_tournament_fixtures f
	where ft.fixture_id = f.id and f.tournament_id = p_tournament_id
		and not f.table_manual
		and f.match_id is null
		and f.table_no is not null
		and not private.tdc_fixture_finished(f.id);

	perform private.tdc_assign_tables(p_tournament_id);
	return v_tables;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_unpublish_poster(p_tournament_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change its poster.';
	end if;

	update public.tbl_posters
	set is_public = false
	where competition_id = p_tournament_id;

	if not found then
		raise exception 'This tournament has no poster yet.';
	end if;

	-- A listed tournament whose poster nobody can open is a dead end, so it
	-- comes off the list with it.
	update public.tbl_competitions
	set is_listed = false
	where id = p_tournament_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_delete_tournament(p_tournament_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t public.tbl_tournaments%rowtype;
	v_m uuid;
begin
	if not private.tdc_is_site_owner() then
		raise exception 'Only the site owner can delete a tournament.';
	end if;

	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if exists (
		select 1 from public.tbl_tournament_fixtures f
		join public.tbl_matches m on m.id = f.match_id
		where f.tournament_id = p_tournament_id and coalesce(m.sanctioned, false)
	) or exists (
		select 1 from public.tbl_matches m
		where m.tournament_id = p_tournament_id and coalesce(m.sanctioned, false)
	) then
		raise exception 'This tournament has matches that count towards rankings, so it cannot be deleted.';
	end if;

	for v_m in
		select f.match_id from public.tbl_tournament_fixtures f
		where f.tournament_id = p_tournament_id and f.match_id is not null
		union
		select m.id from public.tbl_matches m
		where m.tournament_id = p_tournament_id
	loop
		perform public.tdc_delete_match(v_m);
	end loop;

	delete from public.tbl_competitions where id = p_tournament_id;
	-- A one-off's series goes with it; a recurring one's stays while it has any.
	delete from public.tbl_series s
	where s.id = coalesce(v_t.series_id, v_t.id) and s.called = 'tournament'
		and not exists (select 1 from public.tbl_competitions c where c.series_id = s.id);
	return v_t.picture_path;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_fixture_number()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if new.match_id is not null and new.match_number is null then
		update public.tbl_leagues l
			set next_match_number = l.next_match_number + 1
			from public.tbl_stages st
			join public.tbl_league_seasons s on s.id = st.competition_id
			where st.id = new.stage_id and l.id = s.league_id
			returning l.next_match_number - 1 into new.match_number;
		if not found then
			-- A tournament counts on its competition (stage 3, row 5).
			update public.tbl_competitions c
				set next_match_number = c.next_match_number + 1
				from public.tbl_stages st
				where st.id = new.stage_id and c.id = st.competition_id
				returning c.next_match_number - 1 into new.match_number;
		end if;
	end if;
	return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_create_tournament(p_name text, p_rules jsonb, p_format text DEFAULT 'single_elimination'::text, p_venue_id uuid DEFAULT NULL::uuid, p_starts_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_max_entrants integer DEFAULT NULL::integer, p_entry_fee_credits integer DEFAULT 0, p_entry_mode text DEFAULT 'td_only'::text, p_paid_confirms boolean DEFAULT false, p_progression text DEFAULT NULL::text, p_create_matches text DEFAULT NULL::text, p_third_place boolean DEFAULT NULL::boolean, p_is_listed boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me uuid;
	v_id uuid;
	v_r  public.tbl_tournaments;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): no player profile for this account.';
	end if;

	-- A tournament attached to a venue has to be tied there by its owner or
	-- admin (UV, 17 Nov; staff before). Without a venue, anyone may run one —
	-- that is the open tier.
	if p_venue_id is not null
		and not private.tdc_has_venue_role(p_venue_id, array['owner', 'admin']) then
		raise exception 'Only an owner or admin of that venue can run a tournament there.';
	end if;

	-- Validated by the same function the match page uses, so a tournament can
	-- never hold a ruleset its own matches would refuse.
	perform private.tdc_check_match_rules(p_rules);

	-- Null on any of the three new ones means "leave the column default alone",
	-- so a caller that does not care is unchanged by their existence.
	-- Its series, competition and stage (stage 3, row 5), as the move made them.
	v_r.created_by        := (select auth.uid());
	v_r.venue_id          := p_venue_id;
	v_r.name              := trim(p_name);
	v_r.format            := p_format;
	v_r.rules             := p_rules;
	v_r.starts_at         := p_starts_at;
	v_r.max_entrants      := p_max_entrants;
	v_r.entry_fee_credits := coalesce(p_entry_fee_credits, 0);
	v_r.entry_mode        := coalesce(p_entry_mode, 'td_only');
	v_r.paid_confirms     := coalesce(p_paid_confirms, false);
	v_r.progression       := coalesce(p_progression, 'automatic');
	v_r.create_matches    := coalesce(p_create_matches, 'manual');
	v_r.third_place       := coalesce(p_third_place, false);
	v_r.is_listed         := coalesce(p_is_listed, false);
	v_id := private.tdc_put_tournament(v_r);

	-- Whoever made it runs it, or nobody does and it cannot be changed.
	insert into public.tbl_competition_roles (created_by, tournament_id, competition_id, player_id, role)
	values ((select auth.uid()), v_id, v_id, v_me, 'director');

	-- After the role, because publishing asks whether the caller runs it.
	if coalesce(p_is_listed, false) then
		perform public.tdc_publish_poster(v_id, false, false, true);
	end if;

	return v_id;
end;
$function$
;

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
	v_r    public.tbl_tournaments;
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

	-- A new competition in the same series (stage 3, row 5).
	v_r.created_by        := (select auth.uid());
	v_r.venue_id          := v_from.venue_id;
	v_r.name              := coalesce(nullif(trim(p_name), ''), v_from.name);
	v_r.format            := v_from.format;
	v_r.rules             := v_from.rules;
	v_r.starts_at         := p_starts_at;
	v_r.max_entrants      := v_from.max_entrants;
	v_r.entry_fee_credits := v_from.entry_fee_credits;
	v_r.entry_mode        := v_from.entry_mode;
	v_r.paid_confirms     := v_from.paid_confirms;
	v_r.progression       := v_from.progression;
	v_r.create_matches    := v_from.create_matches;
	v_r.third_place       := v_from.third_place;
	v_r.is_listed         := v_from.is_listed;
	v_r.is_recurring      := true;
	v_r.series_id         := coalesce(v_from.series_id, v_from.id);
	v_r.format_options    := v_from.format_options;
	v_id := private.tdc_put_tournament(v_r);

	-- Each round's own rules. A round with no fixture yet is still a round
	-- number, so they apply as soon as the draw has that round.
	insert into public.tbl_round_rules (stage_id, bracket, round, rules, created_by)
	select ns.id, r.bracket, r.round, r.rules, (select auth.uid())
	from public.tbl_round_rules r
	join public.tbl_stages os on os.id = r.stage_id and os.competition_id = p_from_id and os.position = 1
	join public.tbl_stages ns on ns.competition_id = v_id and ns.position = 1;

	-- Where it is played: the venues the last one already listed, so nobody
	-- is choosing a venue here (tdc_check_venue_list asks only of new ones).
	insert into public.tbl_competition_venues (competition_id, venue_id, position, created_by)
	select v_id, v.venue_id, v.position, (select auth.uid())
	from public.tbl_competition_venues v
	where v.competition_id = p_from_id;

	-- Everybody who runs it (UV), and whoever made this one a director too, or
	-- they could not run what they just made.
	insert into public.tbl_competition_roles (created_by, tournament_id, competition_id, player_id, role)
	select (select auth.uid()), v_id, v_id, r.player_id, r.role
	from public.tbl_competition_roles r
	where r.tournament_id = p_from_id;

	insert into public.tbl_competition_roles (created_by, tournament_id, competition_id, player_id, role)
	values ((select auth.uid()), v_id, v_id, v_me, 'director')
	on conflict on constraint tbl_competition_roles_one_each do nothing;

	-- The poster, with its choices and sharing. After the roles: publishing asks
	-- whether the caller runs it. Visible to public shares one regardless, as on
	-- create (tdc_create_tournament).
	if exists (select 1 from public.tbl_posters where competition_id = p_from_id) then
		perform public.tdc_publish_poster(v_id, p.include_entrants, p.include_draw, p.is_public or v_from.is_listed)
		from public.tbl_posters p
		where p.competition_id = p_from_id;
	elsif v_from.is_listed then
		perform public.tdc_publish_poster(v_id, false, false, true);
	end if;

	return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_update_tournament(p_tournament_id uuid, p_name text DEFAULT NULL::text, p_rules jsonb DEFAULT NULL::jsonb, p_format text DEFAULT NULL::text, p_status text DEFAULT NULL::text, p_starts_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_clear_starts_at boolean DEFAULT false, p_max_entrants integer DEFAULT NULL::integer, p_entry_fee_credits integer DEFAULT NULL::integer, p_notes text DEFAULT NULL::text, p_third_place boolean DEFAULT NULL::boolean, p_progression text DEFAULT NULL::text, p_create_matches text DEFAULT NULL::text, p_auto_status boolean DEFAULT false, p_entry_mode text DEFAULT NULL::text, p_paid_confirms boolean DEFAULT NULL::boolean, p_is_listed boolean DEFAULT NULL::boolean, p_clear_max_entrants boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t public.tbl_tournaments%rowtype;
	v_p public.tbl_tournament_posters%rowtype;
	v_frozen jsonb := jsonb_build_object('matches_updated', 0, 'matches_kept', 0);
	v_redraw boolean := false;
	v_r public.tbl_tournaments%rowtype;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change it.';
	end if;

	if p_rules is not null then
		perform private.tdc_check_match_rules(p_rules);
	end if;

	-- A draw is a draft until play starts (29 Nov, UV): until then the
	-- format and third place may change and the draw is made again for them;
	-- once a match is started they are fixed.
	if (p_format is not null and p_format <> v_t.format)
		or (p_third_place is not null and p_third_place <> v_t.third_place) then
		if private.tdc_tournament_play_started(p_tournament_id) then
			raise exception 'A match has started, so the format is fixed.';
		end if;
		v_redraw := exists (select 1 from public.tbl_tournament_fixtures where tournament_id = p_tournament_id);
	end if;

	-- Notes are not carried (A29): nothing shows them, and no page sends any.
	if nullif(trim(p_notes), '') is not null then
		raise exception 'TDC (Error): a tournament''s notes are no longer kept.';
	end if;

	-- Written to its series, competition and stage (stage 3, row 5).
	v_r := v_t;
	v_r.name              := coalesce(trim(p_name), v_t.name);
	v_r.rules             := coalesce(p_rules, v_t.rules);
	v_r.format            := coalesce(p_format, v_t.format);
	v_r.status            := coalesce(p_status, v_t.status);
	v_r.status_manual     := case
			when p_auto_status then false
			when p_status is not null then true
			else v_t.status_manual
		end;
	v_r.starts_at         := case when p_clear_starts_at then null else coalesce(p_starts_at, v_t.starts_at) end;
	v_r.max_entrants      := case when p_clear_max_entrants then null else coalesce(p_max_entrants, v_t.max_entrants) end;
	v_r.entry_fee_credits := coalesce(p_entry_fee_credits, v_t.entry_fee_credits);
	v_r.third_place       := coalesce(p_third_place, v_t.third_place);
	v_r.progression       := coalesce(p_progression, v_t.progression);
	v_r.create_matches    := coalesce(p_create_matches, v_t.create_matches);
	v_r.entry_mode        := coalesce(p_entry_mode, v_t.entry_mode);
	v_r.paid_confirms     := coalesce(p_paid_confirms, v_t.paid_confirms);
	v_r.is_listed         := coalesce(p_is_listed, v_t.is_listed);
	perform private.tdc_put_tournament(v_r);

	-- Visible on shares the poster (UV, 5 Nov). One that exists is rebuilt
	-- with the choices it already has, so the director's names-and-draw
	-- settings stand; with none, the poster's own defaults.
	if p_is_listed then
		select * into v_p from public.tbl_tournament_posters where tournament_id = p_tournament_id;
		perform public.tdc_publish_poster(p_tournament_id,
			coalesce(v_p.include_entrants, false), coalesce(v_p.include_draw, false), true);
	end if;

	-- After the rules are written, because the re-freeze reads them back
	-- through private.tdc_rules_for_round (as tdc_update_league does).
	if p_rules is not null then
		v_frozen := private.tdc_refreeze_tournament_matches(p_tournament_id);
	end if;

	if v_redraw then
		perform private.tdc_redraw_draft(p_tournament_id);
	end if;

	return v_frozen;
end;
$function$
;


-- ─────────────────────────────────────────────────────────────────
-- The mirror turned round: new → old
-- ─────────────────────────────────────────────────────────────────

drop trigger tbl_tournaments_a_mirror on public.tbl_tournaments;
drop trigger tbl_tournaments_short_code on public.tbl_tournaments;
drop trigger tbl_tournaments_poster_row on public.tbl_tournaments;
drop trigger tbl_tournaments_seed_standings on public.tbl_tournaments;
drop function private.tdc_tournament_poster_row();
drop function private.tdc_tournament_seed_standings();

-- A tournament as the old table holds it, from its series, competition, stage
-- and stage tables. Its notes and "create matches" stay as they are.
create function private.tdc_mirror_back_tournament(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	c public.tbl_competitions;
	s public.tbl_series;
	t public.tbl_stages;
	v_series_id uuid;
	v_tables    integer[];
begin
	select * into c from public.tbl_competitions where id = p_id;
	if c.id is null then
		delete from public.tbl_tournaments where id = p_id;
		return;
	end if;
	select * into s from public.tbl_series where id = c.series_id;
	if s.called is distinct from 'tournament' then
		return;
	end if;
	select * into t from public.tbl_stages where competition_id = p_id and position = 1;
	if t.id is null then
		return;   -- made with its stage, a statement later
	end if;

	-- Its series' id where it is one of a series; a one-off keeps what it had
	-- (none, or its own id once it has been recurring).
	v_series_id := case when c.series_id <> c.id or s.recurring
		or exists (select 1 from public.tbl_competitions o where o.series_id = c.series_id and o.id <> c.id)
		then c.series_id
		else (select o.series_id from public.tbl_tournaments o where o.id = p_id) end;
	v_tables := coalesce((select array_agg(vt.number order by sx.position) from public.tbl_stage_tables sx
		join public.tbl_venue_tables vt on vt.id = sx.table_id where sx.stage_id = t.id), '{}');

	update public.tbl_tournaments o
	set created_at = c.created_at, created_by = c.created_by, venue_id = c.venue_id, name = c.name,
		format = t.format, status = c.status, rules = private.tdc_rules_for_round(p_id, '-', -1),
		starts_at = t.starts_at, max_entrants = c.max_entries, entry_fee_credits = c.entry_fee_credits,
		sanctioned = c.sanctioned, third_place = t.third_place, progression = t.progression,
		status_manual = c.status_manual,
		entry_mode = case c.entry_mode when 'director_only' then 'td_only' else c.entry_mode end,
		paid_confirms = c.paid_confirms, is_listed = c.is_listed, short_code = c.short_code,
		short_code_by = c.short_code_by, next_match_number = c.next_match_number, picture_path = c.picture_path,
		is_recurring = s.recurring, series_id = v_series_id, format_options = t.format_options,
		auto_draw = t.auto_draw, tables = v_tables
	where o.id = p_id;

	if not found then
		insert into public.tbl_tournaments (id, created_at, created_by, venue_id, name, format, status, rules,
			starts_at, max_entrants, entry_fee_credits, sanctioned, third_place, progression, create_matches,
			status_manual, entry_mode, paid_confirms, is_listed, short_code, short_code_by, next_match_number,
			picture_path, is_recurring, series_id, format_options, auto_draw, tables)
		values (p_id, c.created_at, c.created_by, c.venue_id, c.name, t.format, c.status,
			private.tdc_rules_for_round(p_id, '-', -1), t.starts_at, c.max_entries, c.entry_fee_credits,
			c.sanctioned, t.third_place, t.progression, 'manual', c.status_manual,
			case c.entry_mode when 'director_only' then 'td_only' else c.entry_mode end,
			c.paid_confirms, c.is_listed, c.short_code, c.short_code_by, c.next_match_number, c.picture_path,
			s.recurring, v_series_id, t.format_options, t.auto_draw, v_tables);
	end if;
end;
$$;

create function private.tdc_mirror_back_competition_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	if tg_op = 'DELETE' then
		delete from public.tbl_tournaments where id = old.id;
	else
		perform private.tdc_mirror_back_tournament(new.id);
	end if;
	return null;
end;
$$;

create trigger tbl_competitions_a_mirror_back after insert or update or delete on public.tbl_competitions
	for each row execute function private.tdc_mirror_back_competition_trg();

create function private.tdc_mirror_back_stage_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	if tg_op <> 'DELETE' and new.position = 1 then
		perform private.tdc_mirror_back_tournament(new.competition_id);
	end if;
	return null;
end;
$$;

create trigger tbl_stages_a_mirror_back after insert or update on public.tbl_stages
	for each row execute function private.tdc_mirror_back_stage_trg();

create function private.tdc_mirror_back_series_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	if new.called = 'tournament' then
		perform private.tdc_mirror_back_tournament(c.id)
		from public.tbl_competitions c where c.series_id = new.id;
	end if;
	return null;
end;
$$;

create trigger tbl_series_a_mirror_back after update on public.tbl_series
	for each row execute function private.tdc_mirror_back_series_trg();

create function private.tdc_mirror_back_stage_tables_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	perform private.tdc_mirror_back_tournament(st.competition_id)
	from public.tbl_stages st
	where st.id = coalesce(new.stage_id, old.stage_id) and st.position = 1;
	return null;
end;
$$;

create trigger tbl_stage_tables_a_mirror_back after insert or update or delete on public.tbl_stage_tables
	for each row execute function private.tdc_mirror_back_stage_tables_trg();

-- A competition's venues changed: its stage's tables and each fixture's move
-- by number to where it is played now (stage 3, rows 3 and 5).
CREATE OR REPLACE FUNCTION private.tdc_mirror_competition_tables(p_competition_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	perform private.tdc_move_stage_tables(p_competition_id);
	perform private.tdc_move_fixture_tables(p_competition_id);
end;
$function$;

-- A series' "recurring", from its tournaments (on where any of them is), so
-- old and new agree from the start (UV, 3 Dec: it is the series').
update public.tbl_series s
set recurring = x.recurring
from (
	select coalesce(t.series_id, t.id) as series_id, bool_or(t.is_recurring) as recurring
	from public.tbl_tournaments t
	group by 1
) x
where s.id = x.series_id and s.called = 'tournament' and s.recurring is distinct from x.recurring;

-- Nothing here is called through the API.
revoke execute on function private.tdc_rules_v4(jsonb) from public, anon, authenticated;
revoke execute on function private.tdc_put_stage_tables(uuid, integer[]) from public, anon, authenticated;
revoke execute on function private.tdc_move_stage_tables(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_put_tournament(public.tbl_tournaments) from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_tournament(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_competition_trg() from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_stage_trg() from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_series_trg() from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_stage_tables_trg() from public, anon, authenticated;
