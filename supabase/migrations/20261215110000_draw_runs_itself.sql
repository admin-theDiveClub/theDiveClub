-- The draw runs itself after the groups and after byes (UV, 2 and 4 Dec).
--
-- 1. Groups into a knockout, and a round robin whose top N go on. Each knockout place fills when
--    every match of its group is settled, a group at a time ("Once winners are known in a group
--    for knock-out the bracket matches should be filled automatically. This will only happen once
--    all matches in a group are completed"), and its matches start by themselves when Matches
--    start on their own is on. The bracket is made when the first group is settled, its first
--    round's places fed by 'group_position'. Make the knockout stays ("Keep the make the
--    knockout"): it lays who goes through as the tables stand, as entries, and nothing here
--    touches those. A group's result changed afterwards is drift, as a knockout result's is: the
--    page asks first when a match has started.
-- 2. Two players who both came from byes: their match starts by itself once play has started
--    ("the next round should start automatically when both players are known in a match").
--
-- The existing functions are the latest text, patched.

-- Who goes through, in seed order: each group's firsts, then the seconds (tdc_make_knockout's
-- order, the page's qualifiers()). A group ranks by points (3 a win, 1 a draw), frames won less
-- lost, frames won, then the order they were drawn. settled: every match of the group awarded or
-- published
create function private.tdc_knockout_seeds(p_tournament_id uuid)
returns table (seed integer, pool smallint, place integer, entry_id uuid, settled boolean)
language sql stable
set search_path = ''
as $$
	with t as (
		select case st.format when 'groups_knockout' then coalesce((st.format_options ->> 'through')::integer, 2)
			when 'round_robin' then coalesce((st.format_options ->> 'knockout_top')::integer, 0) else 0 end as through, st.id
		from public.tbl_stages st
		where st.competition_id = p_tournament_id and st.position = 1 and private.tdc_is_tournament(p_tournament_id)
	),
	g as (
		select f.pool, f.round, f.position, f.home_entry_id as h, f.away_entry_id as a, f.advanced_entry_id as won,
			f.advanced_entry_id is not null or coalesce(private.tdc_is_published(f.match_id), false) as done,
			s.home_score as hs, s.away_score as "as"
		from t join public.tbl_fixtures f on f.stage_id = t.id
		left join lateral private.tdc_match_score(f.match_id) s on f.match_id is not null
		where t.through > 0 and f.bracket = 'group' and f.home_entry_id is not null and f.away_entry_id is not null
	),
	sides as (
		select pool, done, round, position, 1 as ord, h as who, won = h as awarded, won is not null as award, hs as mine, "as" as theirs from g
		union all
		select pool, done, round, position, 2, a, won = a, won is not null, "as", hs from g
	),
	ranked as (
		select pool, who, bool_and(done) over (partition by pool) as settled, place from (
			select pool, who, bool_and(done) as done, row_number() over (partition by pool order by
				coalesce(sum(case when not done then 0 when award then case when awarded then 3 else 0 end
					when mine > theirs then 3 when mine = theirs then 1 else 0 end), 0) desc,
				coalesce(sum(mine - theirs) filter (where done and not award), 0) desc,
				coalesce(sum(mine) filter (where done and not award), 0) desc,
				min(array[round, position, ord]))::integer as place
			from sides group by pool, who) x
	)
	select (row_number() over (order by r.place, r.pool))::integer, r.pool, r.place, r.who, r.settled
	from ranked r, t
	where r.place <= t.through;
$$;

-- The knockout's first-round places the tables feed, and who belongs in each now
create function private.tdc_table_places(p_tournament_id uuid)
returns table (fixture_id uuid, side text, entry_id uuid)
language sql stable
set search_path = ''
as $$
	with f as (
		select f.id, f.position, f.home_source_type, f.away_source_type
		from public.tbl_fixtures f join public.tbl_stages st on st.id = f.stage_id
		where st.competition_id = p_tournament_id and f.bracket = 'main' and f.round = 1
			and 'group_position' in (f.home_source_type, f.away_source_type)
	),
	s as (select * from private.tdc_knockout_seeds(p_tournament_id) where exists (select 1 from f)),
	o as (
		select private.tdc_bracket_order(greatest(
			(2 ^ ceil(ln(greatest((select count(*) from s), 2)) / ln(2) - 1e-9))::integer,
			case when (select st.format_options ->> 'knockout_format' from public.tbl_stages st
				where st.competition_id = p_tournament_id and st.position = 1) = 'double_elimination' then 4 else 2 end)) as seeds
	)
	select f.id, x.side, case when s.settled then s.entry_id end
	from f cross join o
	cross join lateral (values ('home', f.home_source_type, o.seeds[f.position * 2 - 1]),
		('away', f.away_source_type, o.seeds[f.position * 2])) x(side, src, seed)
	left join s on s.seed = x.seed
	where x.src = 'group_position';
$$;

-- The bracket made once a group is settled, and its empty places filled from the settled groups:
-- the fixtures that got somebody. One started, awarded or laid by hand is left alone
create function private.tdc_fill_from_tables(p_tournament_id uuid)
returns uuid[]
language plpgsql
set search_path = ''
as $$
declare
	v_stage  uuid := private.tdc_tournament_stage(p_tournament_id);
	v_st     public.tbl_stages%rowtype;
	v_ids    uuid[];
	v_p      record;
	v_filled uuid[] := '{}';
begin
	select * into v_st from public.tbl_stages where id = v_stage;
	if v_st.format not in ('groups_knockout', 'round_robin') then
		return v_filled;
	end if;

	if not exists (select 1 from public.tbl_fixtures where stage_id = v_stage and bracket <> 'group') then
		select array_agg(s.entry_id order by s.seed) into v_ids
		from private.tdc_knockout_seeds(p_tournament_id) s
		having bool_or(s.settled);
		if coalesce(array_length(v_ids, 1), 0) < 2 then
			return v_filled;
		end if;
		-- Made from the tables as they stand, then each place emptied: who is
		-- in it is the tables' to say.
		perform private.tdc_build_bracket(p_tournament_id, v_ids,
			coalesce(v_st.format_options ->> 'knockout_format', 'single_elimination') = 'double_elimination',
			coalesce(v_st.third_place, false), coalesce((v_st.format_options ->> 'grand_final_reset')::boolean, false));
		update public.tbl_fixtures
		set home_source_type = case when home_entry_id is not null then 'group_position' end, home_source_ref = null, home_entry_id = null,
			away_source_type = case when away_entry_id is not null then 'group_position' end, away_source_ref = null, away_entry_id = null,
			advanced_entry_id = null, advance_reason = null
		where stage_id = v_stage and bracket = 'main' and round = 1;
	end if;

	for v_p in select * from private.tdc_table_places(p_tournament_id) where entry_id is not null loop
		update public.tbl_fixtures f
		set home_entry_id = case when v_p.side = 'home' then v_p.entry_id else f.home_entry_id end,
			away_entry_id = case when v_p.side = 'away' then v_p.entry_id else f.away_entry_id end
		where f.id = v_p.fixture_id and f.match_id is null and f.advanced_entry_id is null
			and case when v_p.side = 'home' then f.home_entry_id else f.away_entry_id end is null
			and case when v_p.side = 'home' then f.away_entry_id else f.home_entry_id end is distinct from v_p.entry_id;
		if found then v_filled := v_filled || v_p.fixture_id; end if;
	end loop;
	if cardinality(v_filled) > 0 then
		perform private.tdc_refresh_late_byes(p_tournament_id);
	end if;
	return v_filled;
end;
$$;
revoke execute on function private.tdc_knockout_seeds(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_table_places(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_fill_from_tables(uuid) from public, anon, authenticated;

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
	v_started  boolean;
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
	v_started := private.tdc_tournament_play_started(p_tournament_id);
	-- The knockout's places the tables fill, a group at a time (UV, 4 Dec):
	-- arrivals, as a result's are.
	v_filled := private.tdc_fill_from_tables(p_tournament_id);
	v_advanced := cardinality(v_filled);
	-- Passes until nothing moves (28 Nov): a bye later in the draw (a losers'
	-- slot fed by a bye's loser, private.tdc_refresh_late_byes) decides a
	-- fixture, which can fill the next slot, which can make another bye.
	loop
		v_pass := v_pass + 1;
		v_before := v_advanced;
		for v_f in
			select f.id, f.home_source_type, f.home_source_ref, f.home_entrant_id,
				f.away_source_type, f.away_source_ref, f.away_entrant_id
			from private.v_tournament_fixtures f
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
					update public.tbl_fixtures
					set home_entry_id = v_who where id = v_f.id;
					v_advanced := v_advanced + 1;
					-- A bye's player is not arriving before play starts (below).
					if v_started or v_out.why is distinct from 'bye' then v_filled := v_filled || v_f.id; end if;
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
					update public.tbl_fixtures
					set away_entry_id = v_who
					where id = v_f.id
						and home_entry_id is distinct from v_who;
					if found then
						v_advanced := v_advanced + 1;
						if v_started or v_out.why is distinct from 'bye' then v_filled := v_filled || v_f.id; end if;
					end if;
				end if;
			end if;
		end loop;
		v_byes := private.tdc_refresh_late_byes(p_tournament_id);
		exit when (v_advanced = v_before and v_byes = 0) or v_pass >= 64;
	end loop;

	-- Two players who both came from byes (UV, 4 Dec): known since the draw was
	-- made, so nothing fills their match again. It starts once play has.
	if v_started then
		v_filled := v_filled || array(
			select f.id
			from private.v_tournament_fixtures f
			cross join lateral private.tdc_fixture_outcome(f.home_source_ref) h
			cross join lateral private.tdc_fixture_outcome(f.away_source_ref) a
			where f.tournament_id = p_tournament_id
				and f.match_id is null and f.advanced_entrant_id is null
				and f.home_entrant_id is not null and f.away_entrant_id is not null
				and f.home_source_type in ('winner_of', 'loser_of') and f.away_source_type in ('winner_of', 'loser_of')
				and h.why = 'bye' and a.why = 'bye');
	end if;
	end if;

	-- ─── Start what is ready ───
	if v_t.create_matches = 'automatic' then
		for v_f in
			select f.id
			from private.v_tournament_fixtures f
			where f.tournament_id = p_tournament_id
				and f.match_id is null
				and f.advanced_entrant_id is null
				and f.home_entrant_id is not null
				and f.away_entrant_id is not null
				and private.tdc_side_ready(f.home_entrant_id) and private.tdc_side_ready(f.away_entrant_id)
			order by f.round, f.position
		loop
			v_id := public.tdc_create_fixture_match(v_f.id);
			if v_id is not null then v_created := v_created + 1; end if;
		end loop;
	end if;

	-- A match a result has just given both players starts, in any round, as
	-- Start match would (UV, 2 Dec: "when auto-progress is on, the next round
	-- should start automatically when both players are known in a match").
	-- Matches held back by the director (ready from the draw, not by a result
	-- now) are left alone. Two players who both had byes wait for the first
	-- round, then start by themselves (above).
	-- Unless the director has turned it off (tbl_stages.auto_start; the
	-- tournament page's Matches start on their own, 5 Dec): then every match
	-- waits for Start match or Start the round.
	if coalesce((select s.auto_start from public.tbl_stages s where s.competition_id = p_tournament_id and s.position = 1), true) then
	for v_f in
		select f.id
		from private.v_tournament_fixtures f
		where f.id = any (v_filled)
			and f.match_id is null
			and f.advanced_entrant_id is null
			and f.home_entrant_id is not null
			and f.away_entrant_id is not null
			and private.tdc_side_ready(f.home_entrant_id) and private.tdc_side_ready(f.away_entrant_id)
		order by f.round, f.position
	loop
		v_id := public.tdc_create_fixture_match(v_f.id);
		if v_id is not null then v_created := v_created + 1; end if;
	end loop;
	end if;

	-- Tables (20261202): every match now ready gets a free table, and a
	-- finished one's table goes to the next. Here because the director's
	-- Draw and Tables pages call this on load, after every write and on
	-- every live change.
	perform private.tdc_assign_tables(p_tournament_id);

	return jsonb_build_object('advanced', v_advanced, 'matches_created', v_created);
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_refresh_late_byes(p_tournament_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f    record;
	v_out  record;
	v_want uuid;
	v_n    integer := 0;
begin
	-- A knockout place from the tables with nobody against it: a bye for
	-- whoever the place holds, none while it is empty.
	with b as (
		select f.id, coalesce(f.home_entrant_id, f.away_entrant_id) as want, f.advanced_entrant_id as has
		from private.v_tournament_fixtures f
		where f.tournament_id = p_tournament_id and f.match_id is null
			and ((f.home_source_type = 'group_position' and f.away_source_type is null and f.away_entrant_id is null)
				or (f.away_source_type = 'group_position' and f.home_source_type is null and f.home_entrant_id is null))
			and (f.advance_reason is null or f.advance_reason = 'bye')
	)
	update public.tbl_fixtures f
	set advanced_entry_id = b.want, advance_reason = case when b.want is not null then 'bye' end
	from b where b.id = f.id and b.has is distinct from b.want;
	get diagnostics v_n = row_count;

	for v_f in
		select f.*
		from private.v_tournament_fixtures f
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
				(select home_entrant_id from private.v_tournament_fixtures where id = v_f.home_source_ref)
				then v_out.winner_entrant_id end;
			if v_want is not null and v_f.advanced_entrant_id is distinct from v_want then
				update public.tbl_fixtures
				set advanced_entry_id = v_want, advance_reason = 'not_needed' where id = v_f.id;
				v_n := v_n + 1;
			elsif v_want is null and v_f.advance_reason is not null then
				update public.tbl_fixtures
				set advanced_entry_id = null, advance_reason = null where id = v_f.id;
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
			update public.tbl_fixtures
			set advanced_entry_id = v_want, advance_reason = 'bye' where id = v_f.id;
			v_n := v_n + 1;
		elsif v_want is null and v_f.advance_reason is not null then
			update public.tbl_fixtures
			set advanced_entry_id = null, advance_reason = null where id = v_f.id;
			v_n := v_n + 1;
		end if;
	end loop;
	return v_n;
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_draw_drift(p_tournament_id uuid)
 RETURNS TABLE(fixture_id uuid, bracket text, round integer, "position" integer, side text, now_entrant uuid, should_be uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with sides as (
		select f.id, f.bracket, f.round, f.position, 'home' as side,
			f.home_entry_id as held, f.home_source_type as src, f.home_source_ref as ref
		from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where st.competition_id = p_tournament_id and private.tdc_is_tournament(p_tournament_id)
		union all
		select f.id, f.bracket, f.round, f.position, 'away',
			f.away_entry_id, f.away_source_type, f.away_source_ref
		from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where st.competition_id = p_tournament_id and private.tdc_is_tournament(p_tournament_id)
	),
	expected as (
		select s.*,
			case when s.src = 'winner_of' then o.winner_entrant_id
				when s.src = 'loser_of'  then o.loser_entrant_id end as want
		from sides s
		left join lateral private.tdc_fixture_outcome(s.ref) o on true
		where s.src in ('winner_of', 'loser_of') and s.ref is not null
		union all
		-- A knockout place from the tables: whoever its group puts there,
		-- nobody until every match of the group is settled.
		select s.*, p.entry_id
		from sides s
		join private.tdc_table_places(p_tournament_id) p on p.fixture_id = s.id and p.side = s.side
	)
	select id, bracket, round, position, side, held, want
	from expected
	where held is distinct from want
	order by round, position, side;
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
				select * into v_f from private.v_tournament_fixtures where id = v_d.fixture_id;

				select p.display_name into v_was
				from public.tbl_tournament_entrants e
				cross join lateral private.tdc_entry_person(e.id) p
				where e.id = v_d.now_entrant;

				select p.display_name into v_name
				from public.tbl_tournament_entrants e
				cross join lateral private.tdc_entry_person(e.id) p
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
					-- Not a bye of the tables' own, which goes with its player:
					-- nothing anybody awarded is lost.
					if not (v_f.advance_reason = 'bye' and 'group_position' = case when v_d.side = 'home'
						then v_f.home_source_type else v_f.away_source_type end) then
						v_cleared := v_cleared || jsonb_build_object(
							'round', v_d.round, 'position', v_d."position",
							'reason', v_f.advance_reason);
					end if;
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
