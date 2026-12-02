-- Tournament tables (UV, 2 Dec 2026).
--
-- UV: "TD should be able to set, for example: 8 tables being used for round
-- one. As two matches finish, we auto assign next table based on tables
-- available ... This would be the auto assign and then TD would make changes
-- as needed during the tournament." Shown on a new Manage › Tables page (the
-- bracket with a table on every card) and on the draw everywhere.
--
-- Plain table numbers on the tournament and its fixtures, for tonight. UV:
-- "This will later evolve into the booking system for all clubs": the
-- competitions redesign (docs/design/competitions.md §4 q5, §5) makes them a
-- venue's own tables that a competition books.
--
--   tbl_tournaments.tables          the tables this tournament may use
--   tbl_tournament_fixtures.table_no the table a match is on (kept once it is
--                                   finished, as a record of where it was played)
--   tbl_tournament_fixtures.table_manual  set by the director: auto leaves it alone
--
-- A table is in use while a match on it is not finished. Finished is
-- private.tdc_fixture_finished: awarded (bye, walkover, withdrawal,
-- decision), the match complete or abandoned, or its result decided
-- (published). A draft score stepped up in Rounds is not finished, so a live
-- score never hands the table on mid-match (Claude's).
--
-- private.tdc_assign_tables gives every match with both sides known, not
-- finished, no table and not set by hand the first free table in the list,
-- earliest round first, then the draw's order. Called from tdc_resolve_draw,
-- which the director's Draw and Tables pages call on load, after every write
-- and on every live change; not a trigger, as the resolver is not.

alter table public.tbl_tournaments
	add column tables integer[] not null default '{}'
		constraint tbl_tournaments_tables_check
		check (cardinality(tables) <= 99 and 0 < all (tables) and 999 >= all (tables));

comment on column public.tbl_tournaments.tables is
	'The tables this tournament may use (UV, 2 Dec 2026), in order; private.tdc_assign_tables hands them out. Set with tdc_set_tournament_tables.';

alter table public.tbl_tournament_fixtures
	add column table_no integer
		constraint tbl_tournament_fixtures_table_no_check check (table_no between 1 and 999),
	add column table_manual boolean not null default false;

-- Not private: readable as the other columns are (20261127144020 grants by column).
grant select (tables) on public.tbl_tournaments to authenticated;
grant select (table_no, table_manual) on public.tbl_tournament_fixtures to authenticated;

comment on column public.tbl_tournament_fixtures.table_no is
	'The table this match is on (2 Dec 2026). Kept once the match is finished, as where it was played.';
comment on column public.tbl_tournament_fixtures.table_manual is
	'True when the director set table_no (or set no table): private.tdc_assign_tables leaves it alone.';

-- Finished, for tables: never null.
create function private.tdc_fixture_finished(p_fixture_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
	select coalesce((
		select f.advanced_entrant_id is not null
			or coalesce(m.status in ('complete', 'abandoned'), false)
			or coalesce((select x.decided from private.tdc_fixture_outcome(f.id) x), false)
		from public.tbl_tournament_fixtures f
		left join public.tbl_matches m on m.id = f.match_id
		where f.id = p_fixture_id
	), false);
$$;
revoke execute on function private.tdc_fixture_finished(uuid) from public, anon;
grant execute on function private.tdc_fixture_finished(uuid) to authenticated;

-- Hand out the free tables. Returns how many matches got one.
create function private.tdc_assign_tables(p_tournament_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_tables integer[];
	v_busy   integer[];
	v_f      record;
	v_pick   integer;
	v_n      integer := 0;
begin
	-- One at a time per tournament, so two pages resolving at once cannot
	-- put two matches on one table.
	select tables into v_tables from public.tbl_tournaments where id = p_tournament_id for update;
	if coalesce(cardinality(v_tables), 0) = 0 then
		return 0;
	end if;

	-- A table handed out by auto to a match that is no longer ready (a slot
	-- emptied, a side changed) goes back.
	update public.tbl_tournament_fixtures f
	set table_no = null
	where f.tournament_id = p_tournament_id
		and not f.table_manual
		and f.table_no is not null
		and (f.home_entrant_id is null or f.away_entrant_id is null)
		and not private.tdc_fixture_finished(f.id);

	select coalesce(array_agg(f.table_no), '{}') into v_busy
	from public.tbl_tournament_fixtures f
	where f.tournament_id = p_tournament_id
		and f.table_no is not null
		and not private.tdc_fixture_finished(f.id);

	for v_f in
		select f.id
		from public.tbl_tournament_fixtures f
		where f.tournament_id = p_tournament_id
			and f.table_no is null
			and not f.table_manual
			and f.home_entrant_id is not null
			and f.away_entrant_id is not null
			and not private.tdc_fixture_finished(f.id)
		order by f.round,
			case f.bracket when 'main' then 0 when 'losers' then 1 else 2 end,
			f.pool nulls first,
			f.position
	loop
		v_pick := null;
		select u.t into v_pick
		from unnest(v_tables) with ordinality as u(t, i)
		where u.t <> all (v_busy)
		order by u.i
		limit 1;
		exit when v_pick is null;

		update public.tbl_tournament_fixtures set table_no = v_pick where id = v_f.id;
		v_busy := v_busy || v_pick;
		v_n := v_n + 1;
	end loop;

	return v_n;
end;
$$;
revoke execute on function private.tdc_assign_tables(uuid) from public, anon;
grant execute on function private.tdc_assign_tables(uuid) to authenticated;

-- The tables a tournament may use. Sorted, each once. A match not started
-- gives back a table auto handed it, so a changed list is used from the
-- start; a started match keeps its table. Returns the list as stored.
create function public.tdc_set_tournament_tables(p_tournament_id uuid, p_tables integer[])
returns integer[]
language plpgsql
security definer
set search_path = ''
as $$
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

	update public.tbl_tournaments set tables = v_tables where id = p_tournament_id;

	update public.tbl_tournament_fixtures f
	set table_no = null
	where f.tournament_id = p_tournament_id
		and not f.table_manual
		and f.match_id is null
		and f.table_no is not null
		and not private.tdc_fixture_finished(f.id);

	perform private.tdc_assign_tables(p_tournament_id);
	return v_tables;
end;
$$;
revoke execute on function public.tdc_set_tournament_tables(uuid, integer[]) from public, anon;
grant execute on function public.tdc_set_tournament_tables(uuid, integer[]) to authenticated;

-- The director's table for one match.
--   p_auto true          back to automatic (any table it had is given back first)
--   p_table null         no table, held: auto leaves it alone
--   p_table n            that table, set by hand. If another unfinished match
--                        is on it, refused with SQLSTATE TDCTS and a message
--                        naming it; sent again with p_swap, the two swap (the
--                        other takes this one's old table, or none and auto
--                        finds it one).
create function public.tdc_set_fixture_table(
	p_fixture_id uuid,
	p_table integer default null,
	p_auto boolean default false,
	p_swap boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_f     public.tbl_tournament_fixtures%rowtype;
	v_other public.tbl_tournament_fixtures%rowtype;
	v_who   text;
begin
	select * into v_f from public.tbl_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null then
		raise exception 'TDC (Error): that match is not in the draw any more.';
	end if;
	if not private.tdc_can_run_tournament(v_f.tournament_id) then
		raise exception 'Only the people running this tournament can set its tables.';
	end if;
	-- The same lock auto takes, so a swap and an auto pass cannot cross.
	perform 1 from public.tbl_tournaments where id = v_f.tournament_id for update;

	if coalesce(p_auto, false) then
		update public.tbl_tournament_fixtures
		set table_manual = false, table_no = null
		where id = p_fixture_id;
		perform private.tdc_assign_tables(v_f.tournament_id);
		return;
	end if;

	if p_table is null then
		update public.tbl_tournament_fixtures
		set table_manual = true, table_no = null
		where id = p_fixture_id;
		perform private.tdc_assign_tables(v_f.tournament_id);
		return;
	end if;

	if p_table < 1 or p_table > 999 then
		raise exception 'A table number is from 1 to 999.';
	end if;

	select o.* into v_other
	from public.tbl_tournament_fixtures o
	where o.tournament_id = v_f.tournament_id
		and o.id <> p_fixture_id
		and o.table_no = p_table
		and not private.tdc_fixture_finished(o.id)
	limit 1;

	if v_other.id is not null then
		if not coalesce(p_swap, false) then
			select concat_ws(' v ', coalesce(hp.display_name, 'nobody yet'), coalesce(ap.display_name, 'nobody yet'))
			into v_who
			from public.tbl_tournament_fixtures o
			left join public.tbl_tournament_entrants he on he.id = o.home_entrant_id
			left join public.tbl_players hp on hp.id = he.player_id
			left join public.tbl_tournament_entrants ae on ae.id = o.away_entrant_id
			left join public.tbl_players ap on ap.id = ae.player_id
			where o.id = v_other.id;
			raise exception 'Table % is in use: %. Swap the two matches'' tables?', p_table, v_who
				using errcode = 'TDCTS';
		end if;
		update public.tbl_tournament_fixtures
		set table_no = v_f.table_no,
			table_manual = case when v_f.table_no is null then false else table_manual end
		where id = v_other.id;
	end if;

	update public.tbl_tournament_fixtures
	set table_no = p_table, table_manual = true
	where id = p_fixture_id;

	perform private.tdc_assign_tables(v_f.tournament_id);
end;
$$;
revoke execute on function public.tdc_set_fixture_table(uuid, integer, boolean, boolean) from public, anon;
grant execute on function public.tdc_set_fixture_table(uuid, integer, boolean, boolean) to authenticated;

-- tdc_resolve_draw: patched from 20261128214828's text (taken from a freshly
-- reset database), the table pass added before each return.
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

	-- Tables (20261202): every match now ready gets a free table, and a
	-- finished one's table goes to the next. Here because the director's
	-- Draw and Tables pages call this on load, after every write and on
	-- every live change.
	perform private.tdc_assign_tables(p_tournament_id);

	return jsonb_build_object('advanced', v_advanced, 'matches_created', v_created);
end;
$function$

;

-- tdc_tournament_draw: patched from 20261128233000's text (taken from a freshly
-- reset database), gaining table_no and table_manual at the end. Dropped and
-- made again because its return type changes; its grants redone.
-- tdc_public_draw names its columns from this one, so it is unchanged and a
-- signed-out visitor sees no tables.
drop function public.tdc_tournament_draw(uuid);
CREATE FUNCTION public.tdc_tournament_draw(p_tournament_id uuid)
 RETURNS TABLE(fixture_id uuid, bracket text, round integer, "position" integer, home_entrant_id uuid, home_name text, home_seed integer, home_source text, away_entrant_id uuid, away_name text, away_seed integer, away_source text, match_id uuid, match_status text, home_frames integer, away_frames integer, overridden boolean, override_stale boolean, override_reason text, card_state text, published boolean, needs_approval boolean, objection boolean, winner_entrant_id uuid, advanced_entrant_id uuid, advance_reason text, home_feeder_id uuid, home_feeder_bracket text, home_feeder_round integer, home_feeder_position integer, away_feeder_id uuid, away_feeder_bracket text, away_feeder_round integer, away_feeder_position integer, home_avatar text, home_full_name text, away_avatar text, away_full_name text, home_player_id uuid, away_player_id uuid, home_surname text, away_surname text, track_breaks boolean, first_break_side text, pool smallint, table_no integer, table_manual boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select f.id, f.bracket, f.round, f.position,
		f.home_entrant_id, hp.display_name, he.seed, f.home_source_type,
		f.away_entrant_id, ap.display_name, ae.seed, f.away_source_type,
		f.match_id, m.status,
		s.home_score, s.away_score,
		coalesce(s.overridden, false), coalesce(s.stale, false), o.reason,
		cs->>'state',
		coalesce((cs->>'published')::boolean, false),
		coalesce(m.rules->>'approval_mode', 'none') in ('coordinator_approval', 'both'),
		cs ? 'objection',
		(select x.winner_entrant_id from private.tdc_fixture_outcome(f.id) x),
		f.advanced_entrant_id, f.advance_reason,
		hf.id, hf.bracket, hf.round, hf.position,
		af.id, af.bracket, af.round, af.position,
		hp.avatar_path, nullif(trim(concat_ws(' ', hp.first_name, hp.last_name)), ''),
		ap.avatar_path, nullif(trim(concat_ws(' ', ap.first_name, ap.last_name)), ''),
		he.player_id, ae.player_id,
		nullif(trim(hp.last_name), ''), nullif(trim(ap.last_name), ''),
		case when m.id is not null then coalesce((m.rules->>'track_breaks')::boolean, false) end,
		m.first_break_side,
		f.pool,
		f.table_no, f.table_manual
	from public.tbl_tournament_fixtures f
	left join public.tbl_matches m              on m.id = f.match_id
	left join lateral private.tdc_match_score(f.match_id) s on f.match_id is not null
	left join lateral (select private.tdc_card_state(f.match_id) as cs) c on f.match_id is not null
	left join public.tbl_match_result_override o on o.match_id = f.match_id
	left join public.tbl_tournament_entrants he on he.id = f.home_entrant_id
	left join public.tbl_players hp             on hp.id = he.player_id
	left join public.tbl_tournament_entrants ae on ae.id = f.away_entrant_id
	left join public.tbl_players ap             on ap.id = ae.player_id
	left join public.tbl_tournament_fixtures hf on hf.id = f.home_source_ref
		and f.home_source_type in ('winner_of', 'loser_of')
	left join public.tbl_tournament_fixtures af on af.id = f.away_source_ref
		and f.away_source_type in ('winner_of', 'loser_of')
	where f.tournament_id = p_tournament_id
	order by f.bracket, f.round, f.position;
$function$

;
revoke execute on function public.tdc_tournament_draw(uuid) from public, anon;
grant execute on function public.tdc_tournament_draw(uuid) to authenticated;
