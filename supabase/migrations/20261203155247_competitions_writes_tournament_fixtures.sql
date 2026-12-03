-- Competitions redesign, step 4, stage 3, the writes: row 3, second part, the
-- tournament fixtures (competitions-functions.md, stage 3 table, row 3;
-- STATUS-detail RD1). The table moves as the league fixtures did
-- (20261203152746, and 20261203144721 for the method): every writer onto the
-- new table, names and arguments kept; the old → new trigger dropped; the
-- copy back on tbl_fixtures now writes both old tables.
--
--   tbl_tournament_fixtures → tbl_fixtures, same id, in the tournament's
--   stage (its one, position 1). Twenty-nine writers: the draw makers
--   (tdc_generate_draw, private.tdc_build_bracket,
--   private.tdc_round_robin_fixtures, private.tdc_swiss_round,
--   tdc_make_knockout, tdc_set_format_options), the draw editors
--   (tdc_add_fixture, tdc_remove_fixture, tdc_set_fixture,
--   tdc_set_fixture_source, tdc_swap_fixture_player, tdc_move_through,
--   tdc_clear_draw, private.tdc_redraw_draft, private.tdc_shift_rounds),
--   progression (tdc_resolve_draw, tdc_cascade_draw, tdc_populate_draw,
--   tdc_shuffle_draw, private.tdc_follow_entrants,
--   private.tdc_refresh_late_byes, tdc_clear_fixture_result,
--   private.tdc_clear_fixture_forward), the matches on it
--   (tdc_create_fixture_match, tdc_detach_fixture_match,
--   tdc_put_back_tournament_match) and the tables (tdc_set_tournament_tables,
--   tdc_set_fixture_table, private.tdc_assign_tables). The fixture's match
--   number and its match's link to the tournament (private.tdc_tournament_match_link)
--   move to triggers on tbl_fixtures; the counter stays on tbl_tournaments,
--   the record until row 5. tdc_tournament_draw reads its tables from the
--   new tables only.
--
--   Each writer reads the draw through private.v_tournament_fixtures: the new
--   rows in the old row's shape (its column names, 'entrant' for 'entry', one
--   table number and whether it was set by hand), so the draw logic is
--   unchanged; its writes are to tbl_fixtures and tbl_fixture_tables. The
--   view goes when these functions are replaced (design §10). The entrants
--   and the tournament they check are still read from the old tables, the
--   record until rows 4 and 5.
--
-- Tables need a venue (UV, 3 Dec; DECISIONS): setting a tournament's tables
-- or a match's table is refused while it is played nowhere, and none is
-- handed out then. Clearing them, or setting a match to no table, is not.
--
-- Two columns tbl_fixtures lacked, so that nothing today does is lost
-- (Claude's, for UV to confirm):
--   - no_table: a match set by hand to play on no table (the draw's "None",
--     tdc_set_fixture_table with no number) is held without one and not
--     handed one. tbl_fixture_tables can only hold a table, so "by hand,
--     none" was the old row's table_manual alone.
--   - notes: the reason a player was changed after frames were played (the
--     draw page asks for it; tdc_swap_fixture_player), and the notes
--     tdc_set_fixture, tdc_set_fixture_source and tdc_add_fixture take. A29
--     carries notes only where a page writes them, and this one does; the
--     design's "notes are not carried" (§3.4) was written believing none was.
--     A league fixture's notes are still not carried (20261203152746).
--
-- Claude's, detail (3 Dec):
--   - the new table holds no match on a fixture with a side empty (the "Row 3
--     needs" note, (b)). Where a writer emptied a side before letting its
--     match go, the match now comes off first: tdc_clear_fixture_result
--     (rewiring a side), tdc_swap_fixture_player (a player taken out) and
--     private.tdc_follow_entrants (an entrant no longer confirmed; the match
--     comes off as the place empties and is deleted with the others, as
--     before). tdc_set_fixture refuses emptying a side while a match is on
--     it, in words.
--   - row locks once taken on the old rows are taken on the new ones
--     (tdc_put_back_tournament_match, private.tdc_clear_fixture_forward, the
--     latter on the whole draw once rather than row by row).
--   - the old table's own keys remove nothing the new one does not: a
--     tournament deleted takes its competition (the mirror), an entrant
--     removed empties its places in both.

-- ─────────────────────────────────────────────────────────────────
-- The two columns, and what the old rows hold of them
-- ─────────────────────────────────────────────────────────────────

alter table public.tbl_fixtures
	add column no_table boolean not null default false,
	add column notes text;

comment on column public.tbl_fixtures.no_table is
	'Set by hand to play on no table: none is handed to it. A table in tbl_fixture_tables says the rest.';
comment on column public.tbl_fixtures.notes is
	'A tournament fixture''s notes: the reason a player was changed (A29: carried where a page writes them).';

update public.tbl_fixtures x set notes = o.notes
from public.tbl_tournament_fixtures o
where o.id = x.id and o.notes is not null;

update public.tbl_fixtures x set no_table = true
from public.tbl_tournament_fixtures o
where o.id = x.id and o.table_manual and o.table_no is null;

-- ─────────────────────────────────────────────────────────────────
-- The draw in the old row's shape, and helpers
-- ─────────────────────────────────────────────────────────────────

-- A tournament's fixtures as tbl_tournament_fixtures held them, column for
-- column, read from the new tables (the writers below read the draw here).
create view private.v_tournament_fixtures as
	select x.id, x.created_at, st.competition_id as tournament_id, x.bracket, x.round, x.position,
		case x.home_source_type when 'entry' then 'entrant' else x.home_source_type end as home_source_type,
		x.home_source_ref,
		case x.away_source_type when 'entry' then 'entrant' else x.away_source_type end as away_source_type,
		x.away_source_ref,
		x.home_entry_id as home_entrant_id, x.away_entry_id as away_entrant_id, x.match_id,
		x.advanced_entry_id as advanced_entrant_id, x.advance_reason, x.notes, x.match_number, x.pool,
		(select vt.number from public.tbl_fixture_tables ft
			join public.tbl_venue_tables vt on vt.id = ft.table_id
			where ft.fixture_id = x.id
			order by vt.number limit 1) as table_no,
		coalesce((select ft.manual from public.tbl_fixture_tables ft where ft.fixture_id = x.id limit 1),
			x.no_table) as table_manual
	from public.tbl_fixtures x
	join public.tbl_stages st on st.id = x.stage_id
	join public.tbl_competitions c on c.id = st.competition_id
	join public.tbl_series s on s.id = c.series_id and s.called = 'tournament';

revoke all on private.v_tournament_fixtures from public, anon, authenticated;

-- A tournament's stage: its one.
create function private.tdc_tournament_stage(p_tournament_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
	select id from public.tbl_stages where competition_id = p_tournament_id and position = 1;
$$;

-- A tournament fixture's one table (null: none), set by hand or handed out.
-- None set by hand holds it without one, as the old row's table_manual did.
-- Tables need a venue (private.tdc_set_fixture_tables refuses).
create function private.tdc_put_tournament_table(p_fixture_id uuid, p_number integer, p_manual boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	perform private.tdc_set_fixture_tables(p_fixture_id,
		case when p_number is null then '{}'::integer[] else array[p_number] end, p_manual);
	update public.tbl_fixtures set no_table = (p_number is null and p_manual)
	where id = p_fixture_id and no_table is distinct from (p_number is null and p_manual);
end;
$$;

-- ─────────────────────────────────────────────────────────────────
-- The writers
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.tdc_assign_tables(p_tournament_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
	-- Tables need a venue (UV, 3 Dec): played nowhere, none is handed out.
	if private.tdc_tables_venue(p_tournament_id) is null then
		return 0;
	end if;

	-- A table handed out by auto to a match that is no longer ready (a slot
	-- emptied, a side changed) goes back.
	delete from public.tbl_fixture_tables ft
	using private.v_tournament_fixtures f
	where ft.fixture_id = f.id and f.tournament_id = p_tournament_id
		and not f.table_manual
		and f.table_no is not null
		and (f.home_entrant_id is null or f.away_entrant_id is null)
		and not private.tdc_fixture_finished(f.id);

	-- A table set in advance wins over auto (20261202073916): once its match
	-- is ready, an auto table the same number on a match not started yet goes
	-- back, and that match gets another below. A match being played keeps
	-- its table; the one set in advance waits for it.
	delete from public.tbl_fixture_tables ft
	using private.v_tournament_fixtures a
	where ft.fixture_id = a.id and a.tournament_id = p_tournament_id
		and not a.table_manual
		and a.table_no is not null
		and a.match_id is null
		and not private.tdc_fixture_finished(a.id)
		and exists (
			select 1 from private.v_tournament_fixtures m
			where m.tournament_id = p_tournament_id
				and m.id <> a.id
				and m.table_manual
				and m.table_no = a.table_no
				and m.home_entrant_id is not null
				and m.away_entrant_id is not null
				and not private.tdc_fixture_finished(m.id)
		);

	-- In use: on a match whose players are both known and that is not
	-- finished. A table the director set in advance on a match not ready yet
	-- (20261202073916) does not hold it: auto may use it meanwhile, and once
	-- that match is ready it holds the table, waiting for it if need be.
	select coalesce(array_agg(f.table_no), '{}') into v_busy
	from private.v_tournament_fixtures f
	where f.tournament_id = p_tournament_id
		and f.table_no is not null
		and f.home_entrant_id is not null
		and f.away_entrant_id is not null
		and not private.tdc_fixture_finished(f.id);

	for v_f in
		select f.id
		from private.v_tournament_fixtures f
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

		perform private.tdc_put_tournament_table(v_f.id, v_pick, false);
		v_busy := v_busy || v_pick;
		v_n := v_n + 1;
	end loop;

	return v_n;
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

	update public.tbl_tournaments set tables = v_tables where id = p_tournament_id;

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

CREATE OR REPLACE FUNCTION public.tdc_set_fixture_table(p_fixture_id uuid, p_table integer DEFAULT NULL::integer, p_auto boolean DEFAULT false, p_swap boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f     public.tbl_tournament_fixtures%rowtype;
	v_other public.tbl_tournament_fixtures%rowtype;
	v_who   text;
begin
	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null then
		raise exception 'TDC (Error): that match is not in the draw any more.';
	end if;
	if not private.tdc_can_run_tournament(v_f.tournament_id) then
		raise exception 'Only the people running this tournament can set its tables.';
	end if;
	-- The same lock auto takes, so a swap and an auto pass cannot cross.
	perform 1 from public.tbl_tournaments where id = v_f.tournament_id for update;

	if coalesce(p_auto, false) then
		perform private.tdc_put_tournament_table(p_fixture_id, null, false);
		perform private.tdc_assign_tables(v_f.tournament_id);
		return;
	end if;

	if p_table is null then
		perform private.tdc_put_tournament_table(p_fixture_id, null, true);
		perform private.tdc_assign_tables(v_f.tournament_id);
		return;
	end if;

	if p_table < 1 or p_table > 999 then
		raise exception 'A table number is from 1 to 999.';
	end if;
	-- Tables need a venue (UV, 3 Dec).
	if private.tdc_tables_venue(v_f.tournament_id) is null then
		raise exception 'Tables belong to a venue, and this tournament is not played at one yet. Set where it is played first.';
	end if;

	-- Asked about only when both matches are ready to play now
	-- (20261202073916): a table set in advance on a match whose players are
	-- not known yet waits for the table, and a ready match may take a table
	-- another match has in advance (that one waits in turn).
	select o.* into v_other
	from private.v_tournament_fixtures o
	where o.tournament_id = v_f.tournament_id
		and o.id <> p_fixture_id
		and o.table_no = p_table
		and not private.tdc_fixture_finished(o.id)
		and o.home_entrant_id is not null
		and o.away_entrant_id is not null
		and v_f.home_entrant_id is not null
		and v_f.away_entrant_id is not null
	limit 1;

	if v_other.id is not null then
		if not coalesce(p_swap, false) then
			select concat_ws(' v ', coalesce(hp.display_name, 'nobody yet'), coalesce(ap.display_name, 'nobody yet'))
			into v_who
			from private.v_tournament_fixtures o
			left join public.tbl_tournament_entrants he on he.id = o.home_entrant_id
			left join public.tbl_players hp on hp.id = he.player_id
			left join public.tbl_tournament_entrants ae on ae.id = o.away_entrant_id
			left join public.tbl_players ap on ap.id = ae.player_id
			where o.id = v_other.id;
			raise exception 'Table % is in use: %. Swap the two matches'' tables?', p_table, v_who
				using errcode = 'TDCTS';
		end if;
		perform private.tdc_put_tournament_table(v_other.id, v_f.table_no,
			case when v_f.table_no is null then false else v_other.table_manual end);
	end if;

	perform private.tdc_put_tournament_table(p_fixture_id, p_table, true);

	perform private.tdc_assign_tables(v_f.tournament_id);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_clear_fixture_result(p_fixture_id uuid, p_back boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f        public.tbl_tournament_fixtures%rowtype;
	v_src      public.tbl_tournament_fixtures%rowtype;
	v_off      uuid;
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

	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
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
			select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
			v_type := case when v_side = 'home' then v_f.home_source_type else v_f.away_source_type end;
			continue when v_type is not null and v_type <> 'entrant';

			select o.id into v_orphan
			from private.v_tournament_fixtures o
			where o.tournament_id = v_f.tournament_id
				and o.bracket = 'main'
				and o.round = v_f.round - 1
				and not exists (
					select 1 from private.v_tournament_fixtures r
					where r.tournament_id = v_f.tournament_id
						and ((r.home_source_type = 'winner_of' and r.home_source_ref = o.id)
							or (r.away_source_type = 'winner_of' and r.away_source_ref = o.id)))
			order by o."position"
			limit 1;
			continue when v_orphan is null;

			-- Its players change: first its result and what it moved on go, and
			-- its match comes off (the new fixtures hold no match with a side
			-- empty), to be deleted once it is rewired.
			if v_rewired = 0 then
				v_r := private.tdc_clear_fixture_forward(p_fixture_id);
				v_slots := v_slots + (v_r->>'slots_emptied')::integer;
				v_deleted := v_deleted + (v_r->>'matches_deleted')::integer;
				select match_id into v_off from public.tbl_fixtures where id = p_fixture_id;
				if v_off is not null then
					update public.tbl_fixtures set match_id = null where id = p_fixture_id;
				end if;
			end if;

			update public.tbl_fixtures set
				home_source_type = case when v_side = 'home' then 'winner_of' else home_source_type end,
				home_source_ref  = case when v_side = 'home' then v_orphan    else home_source_ref  end,
				home_entry_id  = case when v_side = 'home' then null        else home_entry_id  end,
				away_source_type = case when v_side = 'away' then 'winner_of' else away_source_type end,
				away_source_ref  = case when v_side = 'away' then v_orphan    else away_source_ref  end,
				away_entry_id  = case when v_side = 'away' then null        else away_entry_id  end
			where id = p_fixture_id;
			v_rewired := v_rewired + 1;
		end loop;

		-- Its players changed: its match goes.
		if v_off is not null then
			perform public.tdc_delete_match(v_off);
			v_deleted := v_deleted + 1;
		end if;
	end if;

	-- 2. One step back: each match feeding it that has a result is reopened,
	-- and what it moved on (this match among it) taken back.
	if p_back then
		foreach v_side in array array['home', 'away'] loop
			select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
			v_type := case when v_side = 'home' then v_f.home_source_type else v_f.away_source_type end;
			v_ref  := case when v_side = 'home' then v_f.home_source_ref  else v_f.away_source_ref  end;
			continue when v_type is null or v_type not in ('winner_of', 'loser_of');
			select * into v_src from private.v_tournament_fixtures where id = v_ref;
			continue when v_src.id is null or v_src.advance_reason = 'bye'
				or not private.tdc_fixture_has_result(v_src.id);

			v_r := private.tdc_clear_fixture_forward(v_src.id);
			v_slots := v_slots + (v_r->>'slots_emptied')::integer;
			v_deleted := v_deleted + (v_r->>'matches_deleted')::integer;
			v_reopened := v_reopened + 1;
		end loop;
	end if;

	-- 3. Its own result, where its match (or award) is still there.
	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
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
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_swap_fixture_player(p_fixture_id uuid, p_side text, p_entrant_id uuid DEFAULT NULL::uuid, p_apply boolean DEFAULT false, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f        public.tbl_tournament_fixtures%rowtype;
	v_t        public.tbl_tournaments%rowtype;
	v_out      uuid;          -- who is in that slot now
	v_out_name text;
	v_in_name  text;
	v_frames   integer := 0;
	v_detached jsonb   := jsonb_build_object();
	v_cleared  jsonb   := jsonb_build_object();
	v_cascade  jsonb   := jsonb_build_object();
	v_locked   boolean := false;
	v_also     jsonb   := jsonb_build_array();
begin
	if p_side not in ('home', 'away') then
		raise exception 'TDC (Error): a side is home or away, not "%".', p_side;
	end if;

	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	select * into v_t from public.tbl_tournaments where id = v_f.tournament_id;

	if not private.tdc_can_run_tournament(v_f.tournament_id) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;

	v_out := case when p_side = 'home' then v_f.home_entrant_id else v_f.away_entrant_id end;

	-- Nothing to do, and said rather than reported as a change that did not
	-- happen.
	if v_out is not distinct from p_entrant_id then
		return jsonb_build_object(
			'applied', false,
			'note', 'That slot already holds that entrant.',
			'changes', jsonb_build_array());
	end if;

	-- The incoming entrant has to be in this tournament, for the same reason
	-- tdc_set_fixture checks: a typo'd id puts a stranger in the bracket and
	-- the draw stops meaning anything.
	if p_entrant_id is not null then
		if not exists (
			select 1 from public.tbl_tournament_entrants e
			where e.id = p_entrant_id and e.tournament_id = v_f.tournament_id
		) then
			raise exception 'TDC (Error): that entrant is not in this tournament.';
		end if;

		-- The case is parenthesised: `case ... end then` leaves the parser
		-- unable to see where the CASE stops and the IF resumes.
		if p_entrant_id = (case when p_side = 'home' then v_f.away_entrant_id else v_f.home_entrant_id end) then
			raise exception 'Somebody cannot play themselves. Move the other side first.';
		end if;
	end if;

	-- Where the incoming entrant already is in this draw.
	--
	-- Reported, not refused. A TD rearranging a bracket by hand legitimately
	-- passes through states where somebody is in two places — the same reason
	-- tdc_set_fixture refuses only the finished article being wrong — and
	-- refusing here would mean a swap had to be done in an order the TD worked
	-- out for themselves. But it must not be silent: two fixtures in one round
	-- holding the same player is a bracket nobody can play.
	if p_entrant_id is not null then
		select coalesce(jsonb_agg(jsonb_build_object(
				'bracket', f2.bracket, 'round', f2.round, 'position', f2."position",
				'same_round', f2.round = v_f.round)
				order by f2.round, f2."position"), '[]'::jsonb)
		into v_also
		from private.v_tournament_fixtures f2
		where f2.tournament_id = v_f.tournament_id
			and f2.id <> p_fixture_id
			and (f2.home_entrant_id = p_entrant_id or f2.away_entrant_id = p_entrant_id);
	end if;

	-- Names for the report. The TD is about to be asked a question about
	-- people, so it is asked with their names in it.
	select p.display_name into v_out_name
	from public.tbl_tournament_entrants e
	join public.tbl_players p on p.id = e.player_id
	where e.id = v_out;

	select p.display_name into v_in_name
	from public.tbl_tournament_entrants e
	join public.tbl_players p on p.id = e.player_id
	where e.id = p_entrant_id;

	-- ── The match, if there is one ──
	if v_f.match_id is not null then
		select count(*) into v_frames from public.tbl_frames where match_id = v_f.match_id;
		v_locked := private.tdc_card_is_locked(v_f.match_id);

		-- A published card is locked by design, and quietly detaching it from
		-- the bracket would change a result that has been agreed. The ways
		-- through already exist and are named rather than left to be guessed.
		if v_locked then
			raise exception 'The result of this match has been published, so the draw cannot be changed underneath it. Reject or override the result first, then swap.';
		end if;

		if v_frames > 0 and (p_reason is null or char_length(trim(p_reason)) < 3) then
			raise exception 'This match has % frame(s) already played. Say why the player is changing — the match keeps its frames and stops belonging to the draw.', v_frames;
		end if;

		v_detached := jsonb_build_object(
			'match_id', v_f.match_id,
			'frames', v_frames,
			'status', (select status from public.tbl_matches where id = v_f.match_id));
	end if;

	begin
		-- ── The match is no longer this fixture's ──
		-- First: the new fixtures hold no match with a side empty.
		if v_f.match_id is not null then
			update public.tbl_fixtures
			set match_id = null, notes = case
					when p_reason is null then notes
					else trim(coalesce(notes || E'\n', '') || 'Player changed: ' || trim(p_reason))
				end
			where id = p_fixture_id;
		elsif p_reason is not null then
			update public.tbl_fixtures
			set notes = trim(coalesce(notes || E'\n', '') || 'Player changed: ' || trim(p_reason))
			where id = p_fixture_id;
		end if;

		-- ── The swap itself ──
		if p_side = 'home' then
			update public.tbl_fixtures
			set home_entry_id  = p_entrant_id,
				-- A slot set by hand stops being fed from the round below, or
				-- the next automatic advance would overwrite the TD. Same rule
				-- and same shape as tdc_set_fixture.
				home_source_type = case when p_entrant_id is null then null else 'entry' end,
				home_source_ref  = p_entrant_id
			where id = p_fixture_id;
		else
			update public.tbl_fixtures
			set away_entry_id  = p_entrant_id,
				away_source_type = case when p_entrant_id is null then null else 'entry' end,
				away_source_ref  = p_entrant_id
			where id = p_fixture_id;
		end if;

		-- ── A walkover awarded to the person leaving is not a result ──
		if v_f.advanced_entrant_id is not null and v_f.advanced_entrant_id = v_out then
			v_cleared := jsonb_build_object('reason', v_f.advance_reason);
			update public.tbl_fixtures
			set advanced_entry_id = null, advance_reason = null
			where id = p_fixture_id;
		end if;

		-- ── Downstream ──
		-- The cascade is the one place that knows how a change propagates, so
		-- it is called rather than reimplemented here. It is a no-op on a
		-- tournament set to manual progression, which is correct: there, the TD
		-- moves people themselves and cascading would overrule them.
		v_cascade := public.tdc_cascade_draw(v_f.tournament_id, true);

		-- Fill anything newly fillable and start what is ready, so the draw
		-- comes back consistent rather than half-moved.
		perform public.tdc_resolve_draw(v_f.tournament_id);

		if not p_apply then
			-- Abort the subtransaction. Everything above is undone; the
			-- plpgsql variables survive, which is what makes this a rehearsal
			-- rather than a guess. Same trick as tdc_cascade_draw.
			raise exception 'TDC rehearsal' using errcode = 'TDCDR';
		end if;
	exception
		when sqlstate 'TDCDR' then
			null;
	end;

	return jsonb_build_object(
		'applied', p_apply,
		'side', p_side,
		'was', coalesce(v_out_name, 'nobody'),
		'now', coalesce(v_in_name, 'nobody'),
		'round', v_f.round,
		'position', v_f."position",
		'bracket', v_f.bracket,
		-- Empty objects rather than nulls, so a page can test length without
		-- checking for null first.
		'detached', v_detached,
		'award_cleared', v_cleared,
		-- Other fixtures the incoming entrant is already in. Empty is the
		-- ordinary case; anything with same_round true is a bracket the TD
		-- needs to finish fixing.
		'also_in', v_also,
		'cascade', v_cascade);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_fixture(p_fixture_id uuid, p_home_entrant_id uuid DEFAULT NULL::uuid, p_away_entrant_id uuid DEFAULT NULL::uuid, p_clear_home boolean DEFAULT false, p_clear_away boolean DEFAULT false, p_advanced_entrant_id uuid DEFAULT NULL::uuid, p_advance_reason text DEFAULT NULL::text, p_clear_advance boolean DEFAULT false, p_notes text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f    public.tbl_tournament_fixtures%rowtype;
	v_home uuid;
	v_away uuid;
	v_adv  uuid;
	v_why  text;
	v_me   uuid;
begin
	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	if not private.tdc_can_run_tournament(v_f.tournament_id) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;

	-- What the row becomes. A clear flag beats a value, so one call can empty
	-- a slot without having to say what to put in it.
	v_home := case when p_clear_home then null else coalesce(p_home_entrant_id, v_f.home_entrant_id) end;
	v_away := case when p_clear_away then null else coalesce(p_away_entrant_id, v_f.away_entrant_id) end;
	v_adv  := case when p_clear_advance then null else coalesce(p_advanced_entrant_id, v_f.advanced_entrant_id) end;
	v_why  := case when p_clear_advance then null else coalesce(p_advance_reason, v_f.advance_reason) end;

	-- Everybody named has to be in this tournament. Without this a typo'd id
	-- puts a stranger in a bracket and the draw stops meaning anything.
	if exists (
		select 1 from unnest(array[v_home, v_away, v_adv]) as x(id)
		where x.id is not null
			and not exists (
				select 1 from public.tbl_tournament_entrants e
				where e.id = x.id and e.tournament_id = v_f.tournament_id
			)
	) then
		raise exception 'TDC (Error): that entrant is not in this tournament.';
	end if;

	if v_home is not null and v_home = v_away then
		raise exception 'Somebody cannot play themselves.';
	end if;

	-- Whoever is awarded the fixture should be one of the two people in it.
	-- Not enforced as a constraint, because a TD moving people around mid-edit
	-- will pass through states where it is briefly untrue, but refused here
	-- because the finished article being wrong is a bracket nobody can read.
	if v_adv is not null and v_adv is distinct from v_home and v_adv is distinct from v_away then
		raise exception 'That entrant is not in this fixture, so the fixture cannot be awarded to them.';
	end if;

	-- A walkover on a match started but not played (UV, 27 Nov: "we rely on
	-- the walk-over functionality"): with no frames and no score set by hand
	-- nothing was played, so the empty match goes, recorded as the draw
	-- records an unplayed match (20261127175438), and the award stands. A
	-- match with frames or a score is still refused.
	if v_adv is not null and v_f.match_id is not null then
		if exists (select 1 from public.tbl_frames fr where fr.match_id = v_f.match_id)
			or exists (select 1 from public.tbl_match_result_override o where o.match_id = v_f.match_id) then
			raise exception 'This fixture has a match, so its result is counted from the frames. Change the match, or detach it first.';
		end if;
		select p.id into v_me from public.tbl_players p where p.user_id = (select auth.uid());
		if v_me is null then
			select r.player_id into v_me from public.tbl_competition_roles r
			where r.tournament_id = v_f.tournament_id and r.role = 'director'
			order by r.created_at limit 1;
		end if;
		insert into public.tbl_deleted_matches (match_id, deleted_by, home_player_id, away_player_id, summary)
		select m.id, v_me, m.home_player_id, m.away_player_id,
			coalesce(hp.display_name, 'Home') || ' 0 – ' || coalesce(ap.display_name, 'Away')
				|| ' 0, 0 frames (a walkover on the draw)'
		from public.tbl_matches m
		left join public.tbl_players hp on hp.id = m.home_player_id
		left join public.tbl_players ap on ap.id = m.away_player_id
		where m.id = v_f.match_id
		on conflict (match_id) do nothing;
		update public.tbl_fixtures set match_id = null where id = p_fixture_id;
		perform set_config('tdc.card_unlock', 'on', true);
		delete from public.tbl_matches where id = v_f.match_id;
		perform set_config('tdc.card_unlock', 'off', true);
	end if;

	if v_adv is not null and v_why is null then
		raise exception 'TDC (Error): awarding a fixture needs a reason (bye, walkover, withdrawal or decision).';
	end if;

	-- The new fixtures hold no match while a side is empty.
	if v_adv is null and v_f.match_id is not null and (v_home is null or v_away is null) then
		raise exception 'This fixture has a match, so both its players stay. Take the match off it first.';
	end if;

	update public.tbl_fixtures
	set home_entry_id = v_home,
		away_entry_id = v_away,
		advanced_entry_id = v_adv,
		advance_reason  = v_why,
		notes           = coalesce(p_notes, notes),
		-- A slot filled by hand stops being fed by the round below. Leaving
		-- the source in place would mean the next automatic advance quietly
		-- overwrote the TD, which is the opposite of what this function is for.
		-- An emptied slot has no source at all, which is the same shape a bye
		-- is written in. A filled one is sourced from the entrant directly.
		home_source_type = case
			when p_clear_home then null
			when p_home_entrant_id is not null then 'entry'
			else home_source_type end,
		home_source_ref = case
			when p_clear_home then null
			when p_home_entrant_id is not null then p_home_entrant_id
			else home_source_ref end,
		away_source_type = case
			when p_clear_away then null
			when p_away_entrant_id is not null then 'entry'
			else away_source_type end,
		away_source_ref = case
			when p_clear_away then null
			when p_away_entrant_id is not null then p_away_entrant_id
			else away_source_ref end
	where id = p_fixture_id;
end;
$function$
;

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
	v_off     uuid[] := '{}';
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

	-- Cleared by the director (29 Nov): no draw is made by itself until
	-- they generate one. A draw that exists still follows as before.
	if not v_t.auto_draw and not exists (
		select 1 from private.v_tournament_fixtures f where f.tournament_id = p_tournament_id) then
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
			delete from public.tbl_fixtures where stage_id = private.tdc_tournament_stage(p_tournament_id);
		end if;
		perform set_config('tdc.draw_follow', '', true);
		return;
	end if;

	select min(round) into v_first
	from private.v_tournament_fixtures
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
			select f.id, s.side, f.match_id
			from private.v_tournament_fixtures f
			cross join lateral (values
				('home', f.home_entrant_id, f.home_source_type),
				('away', f.away_entrant_id, f.away_source_type)
			) as s(side, entrant, stype)
			left join public.tbl_tournament_entrants e on e.id = s.entrant
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
				and s.stype = 'entrant'
				and (e.id is null or e.status <> 'confirmed')
		loop
			-- The new fixtures hold no match while a side is empty: an unplayed
			-- match comes off now, and goes with the others below.
			if v_slot.match_id is not null and not v_slot.match_id = any (v_off) then
				v_off := v_off || v_slot.match_id;
				update public.tbl_fixtures set match_id = null where id = v_slot.id;
			end if;
			if v_slot.side = 'home' then
				update public.tbl_fixtures
				set home_entry_id = null, home_source_type = null, home_source_ref = null
				where id = v_slot.id;
			else
				update public.tbl_fixtures
				set away_entry_id = null, away_source_type = null, away_source_ref = null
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
				select 1 from private.v_tournament_fixtures f
				where f.tournament_id = p_tournament_id
					and (f.home_entrant_id = e.id or f.away_entrant_id = e.id)
			);

		for v_slot in
			select f.id, s.side
			from private.v_tournament_fixtures f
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
				update public.tbl_fixtures
				set home_entry_id = v_pool[v_i], home_source_type = 'entry', home_source_ref = v_pool[v_i]
				where id = v_slot.id;
			else
				update public.tbl_fixtures
				set away_entry_id = v_pool[v_i], away_source_type = 'entry', away_source_ref = v_pool[v_i]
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
			from public.tbl_matches m
			left join public.tbl_players hp on hp.id = m.home_player_id
			left join public.tbl_players ap on ap.id = m.away_player_id
			where m.id = any (v_off)
				or m.id in (select f.match_id from private.v_tournament_fixtures f
					where f.tournament_id = p_tournament_id
						and (v_grow or f.id = any(v_changed)))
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
			update public.tbl_fixtures f
			set advanced_entry_id = null, advance_reason = null
			where f.stage_id = private.tdc_tournament_stage(p_tournament_id) and f.bracket = 'main' and f.round = v_first
				and f.advance_reason = 'bye'
				and ((f.home_entry_id is null) = (f.away_entry_id is null));
			update public.tbl_fixtures f
			set advanced_entry_id = coalesce(f.home_entry_id, f.away_entry_id), advance_reason = 'bye'
			where f.stage_id = private.tdc_tournament_stage(p_tournament_id) and f.bracket = 'main' and f.round = v_first
				and (f.home_entry_id is null) <> (f.away_entry_id is null)
				and f.match_id is null
				and (f.advance_reason is null or f.advance_reason = 'bye')
				and f.advanced_entry_id is distinct from coalesce(f.home_entry_id, f.away_entry_id);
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
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_put_back_tournament_match(p_match_id uuid, p_fixture_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_m  public.tbl_matches%rowtype;
	v_f  public.tbl_tournament_fixtures%rowtype;
	v_he uuid;
	v_ae uuid;
begin
	select * into v_m from public.tbl_matches where id = p_match_id;
	if v_m.id is null then
		raise exception 'TDC (Error): match % not found.', p_match_id;
	end if;
	if v_m.tournament_id is null then
		raise exception 'TDC (Error): that match belongs to no tournament.';
	end if;
	if not coalesce(private.tdc_can_run_tournament(v_m.tournament_id), false) then
		raise exception 'Only the people running this tournament can put a match back on the draw.';
	end if;
	if exists (select 1 from private.v_tournament_fixtures where match_id = p_match_id) then
		raise exception 'That match is already on the draw.';
	end if;

	perform 1 from public.tbl_fixtures where id = p_fixture_id for update;
	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null or v_f.tournament_id <> v_m.tournament_id then
		raise exception 'TDC (Error): fixture % is not in this tournament.', p_fixture_id;
	end if;
	if v_f.match_id is not null then
		raise exception 'That fixture already has a match.';
	end if;
	if v_f.advanced_entrant_id is not null then
		raise exception 'That fixture has been decided without a match. Undo that first.';
	end if;

	select id into v_he from public.tbl_tournament_entrants where tournament_id = v_m.tournament_id and player_id = v_m.home_player_id;
	select id into v_ae from public.tbl_tournament_entrants where tournament_id = v_m.tournament_id and player_id = v_m.away_player_id;
	if v_he is null or v_ae is null then
		raise exception 'A player in that match is no longer in this tournament.';
	end if;

	if v_f.home_entrant_id = v_ae and v_f.away_entrant_id = v_he then
		raise exception 'That fixture has the two players the other way round.';
	end if;
	if (v_f.home_entrant_id is not null and v_f.home_entrant_id <> v_he)
		or (v_f.away_entrant_id is not null and v_f.away_entrant_id <> v_ae) then
		raise exception 'That fixture has other players in it.';
	end if;

	update public.tbl_fixtures
	set home_entry_id  = v_he,
		away_entry_id  = v_ae,
		home_source_type = case when home_entry_id is null then 'entry' else home_source_type end,
		home_source_ref  = case when home_entry_id is null then v_he else home_source_ref end,
		away_source_type = case when away_entry_id is null then 'entry' else away_source_type end,
		away_source_ref  = case when away_entry_id is null then v_ae else away_source_ref end,
		match_id         = p_match_id
	where id = p_fixture_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_clear_fixture_forward(p_fixture_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f       public.tbl_tournament_fixtures%rowtype;
	v_d       public.tbl_tournament_fixtures%rowtype;
	v_from    uuid[];   -- fixtures with no result now: the slots they fed are emptied
	v_next    uuid[];
	v_pass    integer := 0;
	v_slots   integer := 0;
	v_deleted integer := 0;
begin
	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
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
		update public.tbl_fixtures
		set advanced_entry_id = null, advance_reason = null
		where id = v_f.id;
	end if;

	-- 2. The progression, down the draw. Bounded as the cascade is: a draw is
	-- finite, and the bound keeps a wiring mistake from spinning.
	-- The draw's fixtures, locked (each was, as the loop below read it).
	perform 1 from public.tbl_fixtures where stage_id = private.tdc_tournament_stage(v_f.tournament_id) for update;
	v_from := array[v_f.id];
	while cardinality(v_from) > 0 and v_pass < 64 loop
		v_pass := v_pass + 1;
		v_next := '{}';
		for v_d in
			select d.* from private.v_tournament_fixtures d
			where d.tournament_id = v_f.tournament_id
				and ((d.home_source_type in ('winner_of', 'loser_of') and d.home_source_ref = any (v_from)
						and d.home_entrant_id is not null)
					or (d.away_source_type in ('winner_of', 'loser_of') and d.away_source_ref = any (v_from)
						and d.away_entrant_id is not null))
		loop
			update public.tbl_fixtures set
				home_entry_id = case
					when home_source_type in ('winner_of', 'loser_of') and home_source_ref = any (v_from) then null
					else home_entry_id end,
				away_entry_id = case
					when away_source_type in ('winner_of', 'loser_of') and away_source_ref = any (v_from) then null
					else away_entry_id end,
				advanced_entry_id = case when advance_reason = 'bye' then advanced_entry_id end,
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
$function$
;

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

	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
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
		select * into v_src from private.v_tournament_fixtures where id = p_source_ref;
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
		from private.v_tournament_fixtures s where s.id = v_was_ref;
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
				update public.tbl_fixtures set match_id = null where id = p_fixture_id;
				perform public.tdc_delete_match(v_f.match_id);
				v_removed := true;
			end if;
		end if;

		update public.tbl_fixtures
		set home_source_type = case when p_side = 'home' then replace(p_source_type, 'entrant', 'entry') else home_source_type end,
			home_source_ref  = case when p_side = 'home' then p_source_ref  else home_source_ref  end,
			home_entry_id  = case when p_side = 'home' then v_ent         else home_entry_id  end,
			away_source_type = case when p_side = 'away' then replace(p_source_type, 'entrant', 'entry') else away_source_type end,
			away_source_ref  = case when p_side = 'away' then p_source_ref  else away_source_ref  end,
			away_entry_id  = case when p_side = 'away' then v_ent         else away_entry_id  end,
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

			update public.tbl_fixtures
			set advanced_entry_id = null, advance_reason = null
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
$function$
;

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

	if p_bracket not in ('main', 'losers', 'third_place') then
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
$function$
;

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

		if p_reset then
			insert into public.tbl_fixtures (
				stage_id, bracket, round, position,
				home_source_type, home_source_ref, away_source_type, away_source_ref)
			values (private.tdc_tournament_stage(p_tournament_id), 'main', v_rounds + 2, 1, 'winner_of', v_gf, 'loser_of', v_gf);
		end if;
	end if;


	return v_n;
end;
$function$
;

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
					-- whole cascade.
					update public.tbl_fixtures
					set away_entry_id = v_d.should_be
					where id = v_f.id and home_entry_id is distinct from v_d.should_be;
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
$function$
;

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
	update public.tbl_tournaments set auto_draw = false where id = p_tournament_id;
	return v_n;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_create_fixture_match(p_fixture_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f    public.tbl_tournament_fixtures%rowtype;
	v_t    public.tbl_tournaments%rowtype;
	v_home uuid;
	v_away uuid;
	v_id   uuid;
begin
	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	if not private.tdc_can_run_tournament(v_f.tournament_id) then
		raise exception 'Only the people running this tournament can start its matches.';
	end if;

	if v_f.match_id is not null then
		return v_f.match_id;
	end if;

	if v_f.advanced_entrant_id is not null then
		raise exception 'This fixture was already settled without being played, so it has no match.';
	end if;

	if v_f.home_entrant_id is null or v_f.away_entrant_id is null then
		raise exception 'Both sides have to be known before this fixture can be played.';
	end if;

	select * into v_t from public.tbl_tournaments where id = v_f.tournament_id;

	select player_id into v_home from public.tbl_tournament_entrants where id = v_f.home_entrant_id;
	select player_id into v_away from public.tbl_tournament_entrants where id = v_f.away_entrant_id;

	insert into public.tbl_matches (
		created_by, venue_id, rules,
		home_side_kind, home_player_id,
		away_side_kind, away_player_id,
		-- The tournament's own sanctioning carries onto its matches. It is an
		-- authorisation fact in both places, never a ruleset key, so it
		-- propagates rather than being decided again per match.
		sanctioned, sanctioned_at, sanctioned_by
	)
	values (
		-- The round's own ruleset where it has one, the tournament's
		-- otherwise. Added 20261022140000; this is the moment the rules
		-- are frozen onto the match, so it is the only place that has to
		-- know rounds can differ.
		(select auth.uid()), v_t.venue_id,
		private.tdc_rules_for_round(v_f.tournament_id, v_f.bracket, v_f.round),
		'player', v_home,
		'player', v_away,
		v_t.sanctioned,
		case when v_t.sanctioned then now() end,
		case when v_t.sanctioned then (select auth.uid()) end
	)
	returning id into v_id;

	update public.tbl_fixtures set match_id = v_id where id = p_fixture_id;

	-- Both players, now there is something to play. Added 20261022100000.
	-- This is the single place a tournament match comes into existence —
	-- automatic progression and a TD pressing Start match both arrive here —
	-- so one patch covers UV's "notify for auto-progression too".
	declare
		v_me    uuid := private.tdc_me();
		v_hname text;
		v_aname text;
		v_where text := 'Round ' || v_f.round || ' · Match ' || v_f."position";
	begin
		select display_name into v_hname from public.tbl_players where id = v_home;
		select display_name into v_aname from public.tbl_players where id = v_away;

		perform private.tdc_notify(v_home, 'tournament', 'match_ready',
			'Your match is ready',
			v_where || ' — you are playing ' || coalesce(v_aname, 'your opponent') || '.',
			'/match/?id=' || v_id, v_id, v_f.tournament_id, v_me);

		perform private.tdc_notify(v_away, 'tournament', 'match_ready',
			'Your match is ready',
			v_where || ' — you are playing ' || coalesce(v_hname, 'your opponent') || '.',
			'/match/?id=' || v_id, v_id, v_f.tournament_id, v_me);
	end;

	return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_detach_fixture_match(p_fixture_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_tournament uuid;
begin
	select tournament_id into v_tournament
	from private.v_tournament_fixtures where id = p_fixture_id;

	if v_tournament is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	if not private.tdc_can_run_tournament(v_tournament) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;

	update public.tbl_fixtures set match_id = null where id = p_fixture_id;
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
	update public.tbl_tournaments set auto_draw = true where id = p_tournament_id and not auto_draw;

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

CREATE OR REPLACE FUNCTION public.tdc_make_knockout(p_tournament_id uuid, p_qualifiers uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t     public.tbl_tournaments%rowtype;
	v_n     integer := coalesce(array_length(p_qualifiers, 1), 0);
	v_bad   integer;
	v_made  integer;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can make the knockout.';
	end if;
	if not (v_t.format = 'groups_knockout'
		or (v_t.format in ('round_robin', 'swiss') and coalesce((v_t.format_options ->> 'knockout_top')::integer, 0) > 0)) then
		raise exception 'This tournament has no knockout to make: it is %.', v_t.format;
	end if;
	if v_n < 2 then
		raise exception 'A knockout needs at least two players.';
	end if;
	if v_n > 64 then
		raise exception 'A knockout from the groups takes at most 64 players.';
	end if;
	if (select count(distinct q) from unnest(p_qualifiers) q) <> v_n then
		raise exception 'A player is in the list twice.';
	end if;

	-- Each one a player of the groups.
	select count(*) into v_bad
	from unnest(p_qualifiers) q
	where not exists (
		select 1 from private.v_tournament_fixtures f
		where f.tournament_id = p_tournament_id and f.bracket = 'group'
			and q in (f.home_entrant_id, f.away_entrant_id));
	if v_bad > 0 then
		raise exception 'Everybody in the knockout must have played in the groups.';
	end if;

	-- Made again until a knockout match is started or anything awarded.
	if exists (
		select 1 from private.v_tournament_fixtures f
		where f.tournament_id = p_tournament_id and f.bracket <> 'group'
			and (f.match_id is not null or f.advance_reason in ('walkover', 'withdrawal', 'decision'))
	) then
		raise exception 'The knockout has started, so it cannot be made again. Change it on the draw.';
	end if;
	delete from public.tbl_fixtures where stage_id = private.tdc_tournament_stage(p_tournament_id) and bracket <> 'group';

	v_made := private.tdc_build_bracket(p_tournament_id, p_qualifiers,
		coalesce(v_t.format_options ->> 'knockout_format', 'single_elimination') = 'double_elimination',
		coalesce(v_t.third_place, false),
		coalesce((v_t.format_options ->> 'grand_final_reset')::boolean, false));
	perform public.tdc_resolve_draw(p_tournament_id);
	return v_made;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_move_through(p_fixture_id uuid, p_side text, p_from_fixture_id uuid, p_from_side text, p_apply boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f        public.tbl_tournament_fixtures%rowtype;
	v_src      public.tbl_tournament_fixtures%rowtype;
	v_type     text;
	v_ent      uuid;
	v_other    uuid;
	v_rewire   jsonb;
	v_why_not  text;
	v_match    uuid;
	v_rules    jsonb;
	v_target   integer;
	v_win      integer;
	v_scored   jsonb;
	v_resolve  jsonb := jsonb_build_object();
begin
	if p_side not in ('home', 'away') or p_from_side not in ('home', 'away') then
		raise exception 'TDC (Error): a side is home or away.';
	end if;

	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
	select * into v_src from private.v_tournament_fixtures where id = p_from_fixture_id;
	if v_f.id is null or v_src.id is null then
		raise exception 'TDC (Error): fixture not found.';
	end if;
	if not private.tdc_can_run_tournament(v_f.tournament_id) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;

	v_type  := case when v_f.bracket = 'third_place' then 'loser_of' else 'winner_of' end;
	v_ent   := case when p_from_side = 'home' then v_src.home_entrant_id else v_src.away_entrant_id end;
	v_other := case when p_from_side = 'home' then v_src.away_entrant_id else v_src.home_entrant_id end;

	-- Whether the match they came from may be scored to them.
	v_why_not := case
		when v_ent is null then null   -- an empty slot: a plain rewire, nothing to say
		when v_type = 'loser_of' then 'The third-place playoff takes the loser, so dragging there does not say who won.'
		when v_src.advanced_entrant_id is not null then 'That match is already settled.'
		when v_src.match_id is not null and (
			exists (select 1 from public.tbl_frames x where x.match_id = v_src.match_id and x.status = 'complete')
			or exists (select 1 from public.tbl_match_result_override o where o.match_id = v_src.match_id)
		) then 'That match has been played, so its score is set from its card.'
		when v_other is null then 'Their opponent is not known yet, so there is nobody to score against.'
	end;

	begin
		v_rewire := public.tdc_set_fixture_source(p_fixture_id, p_side, v_type, p_from_fixture_id, true);

		if v_ent is not null and v_why_not is null then
			v_match := coalesce(v_src.match_id, public.tdc_create_fixture_match(p_from_fixture_id));

			select m.rules into v_rules from public.tbl_matches m where m.id = v_match;
			v_target := nullif(v_rules->>'win_condition_target', '')::integer;
			v_win := case v_rules->>'win_condition_type'
				when 'race_to' then coalesce(v_target, 1)
				when 'best_of' then coalesce(v_target, 1) / 2 + 1
				else 1
			end;

			-- The match's home is the fixture's home (tdc_create_fixture_match).
			perform public.tdc_set_match_override(v_match,
				case when p_from_side = 'home' then v_win else 0 end,
				case when p_from_side = 'home' then 0 else v_win end,
				'Moved through on the draw');

			-- The match is over, as approving a result ends one (UV, 5 Nov).
			update public.tbl_matches
			set status   = case when status in ('scheduled', 'in_progress') then 'complete' else status end,
				ended_at = coalesce(ended_at, now())
			where id = v_match;

			-- Into the slot now, even where players are moved on by hand.
			update public.tbl_fixtures
			set home_entry_id = case when p_side = 'home' then v_ent else home_entry_id end,
				away_entry_id = case when p_side = 'away' then v_ent else away_entry_id end
			where id = p_fixture_id
				and match_id is null
				and (case when p_side = 'home' then home_entry_id else away_entry_id end) is null
				and (case when p_side = 'home' then away_entry_id else home_entry_id end) is distinct from v_ent;

			v_resolve := public.tdc_resolve_draw(v_f.tournament_id);

			v_scored := jsonb_build_object(
				'winner', (select e.display_name from public.tdc_tournament_entrants(v_f.tournament_id) e where e.entrant_id = v_ent),
				'loser', (select e.display_name from public.tdc_tournament_entrants(v_f.tournament_id) e where e.entrant_id = v_other),
				'score', v_win || '-0',
				'round', v_src.round,
				'position', v_src."position",
				'bracket', v_src.bracket);
		end if;

		if not p_apply then
			raise exception 'TDC rehearsal' using errcode = 'TDCDR';
		end if;
	exception
		when sqlstate 'TDCDR' then
			null;
	end;

	-- Already wired there and nothing to score: said, not confirmed, with why
	-- it was not scored.
	if v_rewire ? 'note' and v_scored is null then
		return jsonb_build_object('applied', false, 'note', v_rewire->>'note', 'not_scored', v_why_not);
	end if;

	return (v_rewire - 'applied' - 'note') || jsonb_build_object(
		'applied', p_apply,
		'rewired', not (v_rewire ? 'note'),
		'scored', v_scored,
		'not_scored', v_why_not,
		'resolve', v_resolve);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_populate_draw(p_tournament_id uuid, p_confirmed_only boolean DEFAULT true, p_apply boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_first   integer;
	v_pool    uuid[];
	v_slot    record;
	v_i       integer := 0;
	v_byes    integer := 0;
	v_open    integer := 0;
	v_left    integer := 0;
begin
	if not exists (select 1 from public.tbl_tournaments where id = p_tournament_id) then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;

	select min(round) into v_first
	from private.v_tournament_fixtures
	where tournament_id = p_tournament_id and bracket = 'main';

	if v_first is null then
		raise exception 'There is no draw to fill yet. Generate it first.';
	end if;

	-- The entrants not yet in the draw, in random order (UV).
	select array_agg(e.id order by random())
	into v_pool
	from public.tbl_tournament_entrants e
	where e.tournament_id = p_tournament_id
		and e.status <> 'withdrawn'
		and (not p_confirmed_only or e.status = 'confirmed')
		and not exists (
			select 1 from private.v_tournament_fixtures f
			where f.tournament_id = p_tournament_id
				and (f.home_entrant_id = e.id or f.away_entrant_id = e.id)
		);

	begin
		for v_slot in
			select f.id, s.side, f.advance_reason
			from private.v_tournament_fixtures f
			cross join lateral (values
				(1, 'home', f.home_entrant_id, f.home_source_type),
				(2, 'away', f.away_entrant_id, f.away_source_type)
			) as s(ord, side, entrant, stype)
			where f.tournament_id = p_tournament_id
				and f.bracket = 'main'
				and f.round = v_first
				and f.match_id is null
				and s.entrant is null
				and s.stype is null
				and (f.advance_reason is null or f.advance_reason = 'bye')
			order by f."position", s.ord
		loop
			-- Every open slot is counted, filled or not, so the report says
			-- how many are still open once the people run out.
			v_open := v_open + 1;
			continue when v_i >= coalesce(array_length(v_pool, 1), 0);
			v_i := v_i + 1;

			if v_slot.side = 'home' then
				update public.tbl_fixtures
				set home_entry_id = v_pool[v_i], home_source_type = 'entry', home_source_ref = v_pool[v_i]
				where id = v_slot.id;
			else
				update public.tbl_fixtures
				set away_entry_id = v_pool[v_i], away_source_type = 'entry', away_source_ref = v_pool[v_i]
				where id = v_slot.id;
			end if;

			-- A bye's slot filled: nobody goes through on a bye any more.
			if v_slot.advance_reason = 'bye' then
				update public.tbl_fixtures
				set advanced_entry_id = null, advance_reason = null
				where id = v_slot.id and advance_reason = 'bye';
				if found then v_byes := v_byes + 1; end if;
			end if;
		end loop;

		v_left := coalesce(array_length(v_pool, 1), 0) - v_i;

		perform public.tdc_cascade_draw(p_tournament_id, true);
		perform public.tdc_resolve_draw(p_tournament_id);

		if not p_apply then
			raise exception 'TDC rehearsal' using errcode = 'TDCDR';
		end if;
	exception
		when sqlstate 'TDCDR' then
			null;
	end;

	return jsonb_build_object(
		'applied', p_apply,
		-- People placed, of the slots that were open.
		'placed', v_i,
		'open_slots', v_open,
		-- Byes undone because their empty slot was filled.
		'byes_cleared', v_byes,
		-- People still waiting for a slot: more entrants than room.
		'left_over', v_left);
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_redraw_draft(p_tournament_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if not exists (select 1 from private.v_tournament_fixtures where tournament_id = p_tournament_id)
		or private.tdc_tournament_play_started(p_tournament_id) then
		return;
	end if;
	-- A draft has no match on it (a match is play), so nothing is lost but
	-- the shape and any hand placing.
	delete from public.tbl_fixtures where stage_id = private.tdc_tournament_stage(p_tournament_id);
	perform private.tdc_follow_entrants(p_tournament_id);
end;
$function$
;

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
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_remove_fixture(p_fixture_id uuid, p_apply boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f    public.tbl_tournament_fixtures%rowtype;
	v_fed  jsonb := jsonb_build_array();
begin
	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	if not private.tdc_can_run_tournament(v_f.tournament_id) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;

	-- A played fixture is a record of frames. Detaching the match is the way
	-- to say the match no longer belongs to the draw, and it keeps the frames.
	if v_f.match_id is not null then
		raise exception 'This fixture has a match. Detach the match first — removing the fixture would throw away a result that was really played.';
	end if;

	-- Anything wired to it. Removing it would leave those slots pointing at
	-- nothing, and the FK is on entrants, not on the source refs, so nothing
	-- else would catch it.
	select coalesce(jsonb_agg(jsonb_build_object(
			'fixture_id', o.id,
			'round', o.round,
			'position', o."position",
			'side', s.side) order by o.round, o."position"), jsonb_build_array())
	into v_fed
	from private.v_tournament_fixtures o
	cross join lateral (values
		('home', o.home_source_type, o.home_source_ref),
		('away', o.away_source_type, o.away_source_ref)
	) as s(side, stype, sref)
	where o.tournament_id = v_f.tournament_id
		and s.stype in ('winner_of', 'loser_of')
		and s.sref = p_fixture_id;

	if jsonb_array_length(v_fed) > 0 and p_apply then
		raise exception 'Something still comes from this match. Point those slots somewhere else first.';
	end if;

	if p_apply then
		delete from public.tbl_fixtures where id = p_fixture_id;
		perform public.tdc_resolve_draw(v_f.tournament_id);
	end if;

	return jsonb_build_object(
		'applied', p_apply and jsonb_array_length(v_fed) = 0,
		'bracket', v_f.bracket,
		'round', v_f.round,
		'position', v_f."position",
		-- Empty is the removable case. Anything in here has to be rewired
		-- first, and naming it is the point of rehearsing at all.
		'feeds', v_fed);
end;
$function$
;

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
					-- A bye's player is not arriving (2 Dec, below).
					if v_out.why is distinct from 'bye' then v_filled := v_filled || v_f.id; end if;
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
						if v_out.why is distinct from 'bye' then v_filled := v_filled || v_f.id; end if;
					end if;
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
			from private.v_tournament_fixtures f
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

	-- A match a result has just given both players starts, in any round, as
	-- Start match would (UV, 2 Dec: "when auto-progress is on, the next round
	-- should start automatically when both players are known in a match").
	-- Matches held back by the director (ready from the draw, not by a result
	-- now) are left alone, and a slot filled by a bye is not an arrival, so two
	-- players who both had byes wait for the director.
	for v_f in
		select f.id
		from private.v_tournament_fixtures f
		where f.id = any (v_filled)
			and f.match_id is null
			and f.advanced_entrant_id is null
			and f.home_entrant_id is not null
			and f.away_entrant_id is not null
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

CREATE OR REPLACE FUNCTION private.tdc_round_robin_fixtures(p_tournament_id uuid, p_ids uuid[], p_pool integer, p_meetings integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_list  uuid[] := p_ids;
	v_n     integer;
	v_round integer;
	v_i     integer;
	v_c     integer;
	v_a     uuid;
	v_b     uuid;
	v_made  integer := 0;
	v_last  uuid;
begin
	-- An odd field gets a rest (nobody) to play, so one player sits out each round.
	if coalesce(array_length(v_list, 1), 0) % 2 = 1 then
		v_list := v_list || null::uuid;
	end if;
	v_n := coalesce(array_length(v_list, 1), 0);
	if v_n < 2 then
		return 0;
	end if;

	for v_round in 0 .. v_n - 2 loop
		for v_i in 1 .. v_n / 2 loop
			v_a := v_list[v_i];
			v_b := v_list[v_n + 1 - v_i];
			-- The player held still alternates home and away, as the others do
			-- by moving round.
			if v_i = 1 and v_round % 2 = 1 then
				v_last := v_a; v_a := v_b; v_b := v_last;
			end if;
			if v_a is null or v_b is null then
				continue;
			end if;
			for v_c in 0 .. greatest(coalesce(p_meetings, 1), 1) - 1 loop
				insert into public.tbl_fixtures (
					stage_id, bracket, pool, round, position,
					home_source_type, home_source_ref, home_entry_id,
					away_source_type, away_source_ref, away_entry_id)
				select private.tdc_tournament_stage(p_tournament_id), 'group', p_pool,
					v_c * (v_n - 1) + v_round + 1,
					coalesce((select max(position) from private.v_tournament_fixtures
						where tournament_id = p_tournament_id and bracket = 'group'
							and round = v_c * (v_n - 1) + v_round + 1), 0) + 1,
					-- Each further meeting swaps home and away.
					'entry', case when v_c % 2 = 0 then v_a else v_b end, case when v_c % 2 = 0 then v_a else v_b end,
					'entry', case when v_c % 2 = 0 then v_b else v_a end, case when v_c % 2 = 0 then v_b else v_a end;
				v_made := v_made + 1;
			end loop;
		end loop;
		-- Turn: the first stays, the last moves to second.
		v_list := array[v_list[1], v_list[v_n]] || v_list[2 : v_n - 1];
	end loop;
	return v_made;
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
	update public.tbl_tournaments set format_options = v_new where id = p_tournament_id;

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

CREATE OR REPLACE FUNCTION private.tdc_shift_rounds(p_tournament_id uuid, p_bracket text, p_from_round integer, p_by integer, p_offset integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	update public.tbl_fixtures
	set round = round + p_offset
	where stage_id = private.tdc_tournament_stage(p_tournament_id) and bracket = p_bracket
		and round >= p_from_round;

	update public.tbl_fixtures
	set round = round - p_offset + p_by
	where stage_id = private.tdc_tournament_stage(p_tournament_id) and bracket = p_bracket
		and round > p_offset;

	update public.tbl_round_rules
	set round = round + p_offset
	where stage_id = (select st.id from public.tbl_stages st where st.competition_id = p_tournament_id and st.position = 1) and bracket = p_bracket
		and round >= p_from_round;

	update public.tbl_round_rules
	set round = round - p_offset + p_by
	where stage_id = (select st.id from public.tbl_stages st where st.competition_id = p_tournament_id and st.position = 1) and bracket = p_bracket
		and round > p_offset;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_shuffle_draw(p_tournament_id uuid, p_apply boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_first    integer;
	v_played   text;
	v_awarded  text;
	v_people   uuid[];
	v_dealt    uuid[];
	v_slot     record;
	v_i        integer := 0;
	v_removed  integer := 0;
	v_me       uuid;
	v_m        record;
begin
	if not exists (select 1 from public.tbl_tournaments where id = p_tournament_id) then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;

	select min(round) into v_first
	from private.v_tournament_fixtures
	where tournament_id = p_tournament_id and bracket = 'main';

	if v_first is null then
		raise exception 'There is no draw to shuffle yet. Generate it first.';
	end if;

	-- A result in the first round stops the shuffle, named.
	select string_agg('Match ' || f."position", ', ' order by f."position")
	into v_played
	from private.v_tournament_fixtures f
	where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
		and f.match_id is not null
		and exists (select 1 from public.tbl_frames fr where fr.match_id = f.match_id);

	if v_played is not null then
		raise exception 'The first round has started: % % frames played. A shuffle would move players out of their own matches.',
			v_played, case when v_played like '%,%' then 'have' else 'has' end;
	end if;

	select string_agg('Match ' || f."position", ', ' order by f."position")
	into v_awarded
	from private.v_tournament_fixtures f
	where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
		and f.advance_reason in ('walkover', 'withdrawal', 'decision');

	if v_awarded is not null then
		raise exception 'The first round has a result awarded (%). Undo it first: a shuffle would move players out of it.', v_awarded;
	end if;

	-- Everybody in the first round, and the same people dealt at random.
	select array_agg(x.entrant order by x.position, x.ord), array_agg(x.entrant order by random())
	into v_people, v_dealt
	from (
		select f."position", s.ord, s.entrant
		from private.v_tournament_fixtures f
		cross join lateral (values (1, f.home_entrant_id), (2, f.away_entrant_id)) as s(ord, entrant)
		where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
			and s.entrant is not null
	) x;

	if coalesce(array_length(v_people, 1), 0) < 2 then
		raise exception 'There is nobody to shuffle: the first round needs at least two players in it.';
	end if;

	-- Who is deleting, for the record of an unplayed match deleted.
	select p.id into v_me from public.tbl_players p where p.user_id = (select auth.uid());

	begin
		-- Unplayed first-round matches go (UV): they hold nothing, and the new
		-- pairs get their own. The fixture's match_id is set null by the FK.
		for v_m in
			select m.id, m.home_player_id, m.away_player_id,
				hp.display_name as home_name, ap.display_name as away_name
			from private.v_tournament_fixtures f
			join public.tbl_matches m on m.id = f.match_id
			left join public.tbl_players hp on hp.id = m.home_player_id
			left join public.tbl_players ap on ap.id = m.away_player_id
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
		loop
			insert into public.tbl_deleted_matches (match_id, deleted_by, home_player_id, away_player_id, summary)
			values (v_m.id, v_me, v_m.home_player_id, v_m.away_player_id,
				coalesce(v_m.home_name, 'Home') || ' 0 – ' || coalesce(v_m.away_name, 'Away')
					|| ' 0, 0 frames (the draw was shuffled)')
			on conflict (match_id) do nothing;
			perform set_config('tdc.card_unlock', 'on', true);
			delete from public.tbl_matches where id = v_m.id;
			perform set_config('tdc.card_unlock', 'off', true);
			v_removed := v_removed + 1;
		end loop;

		-- The same slots, the shuffled people, in the same order.
		for v_slot in
			select f.id, s.side
			from private.v_tournament_fixtures f
			cross join lateral (values
				(1, 'home', f.home_entrant_id),
				(2, 'away', f.away_entrant_id)
			) as s(ord, side, entrant)
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
				and s.entrant is not null
			order by f."position", s.ord
		loop
			v_i := v_i + 1;
			-- Both sides of a fixture are set one at a time, and for a moment
			-- a fixture can hold the same person twice, which its check
			-- refuses. So each slot is first cleared, then filled.
			if v_slot.side = 'home' then
				update public.tbl_fixtures
				set home_entry_id = null where id = v_slot.id;
			else
				update public.tbl_fixtures
				set away_entry_id = null where id = v_slot.id;
			end if;
		end loop;

		v_i := 0;
		for v_slot in
			select f.id, s.side
			from private.v_tournament_fixtures f
			cross join lateral (values
				(1, 'home', f.home_source_type),
				(2, 'away', f.away_source_type)
			) as s(ord, side, stype)
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
				and s.stype = 'entrant'
			order by f."position", s.ord
		loop
			v_i := v_i + 1;
			if v_slot.side = 'home' then
				update public.tbl_fixtures
				set home_entry_id = v_dealt[v_i], home_source_ref = v_dealt[v_i]
				where id = v_slot.id;
			else
				update public.tbl_fixtures
				set away_entry_id = v_dealt[v_i], away_source_ref = v_dealt[v_i]
				where id = v_slot.id;
			end if;
		end loop;

		-- A bye goes to whoever landed alone in it.
		update public.tbl_fixtures f
		set advanced_entry_id = coalesce(f.home_entry_id, f.away_entry_id)
		where f.stage_id = private.tdc_tournament_stage(p_tournament_id) and f.bracket = 'main' and f.round = v_first
			and f.advance_reason = 'bye';

		perform public.tdc_cascade_draw(p_tournament_id, true);
		perform public.tdc_resolve_draw(p_tournament_id);

		if not p_apply then
			raise exception 'TDC rehearsal' using errcode = 'TDCDR';
		end if;
	exception
		when sqlstate 'TDCDR' then
			null;
	end;

	return jsonb_build_object(
		'applied', p_apply,
		'shuffled', coalesce(array_length(v_people, 1), 0),
		-- Unplayed first-round matches deleted, to be started again for the
		-- new pairs.
		'matches_removed', v_removed);
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_swiss_round(p_tournament_id uuid, p_ranked uuid[], p_round integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
				select 1 from private.v_tournament_fixtures f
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
		insert into public.tbl_fixtures (
			stage_id, bracket, pool, round, position,
			home_source_type, home_source_ref, home_entry_id, advanced_entry_id, advance_reason)
		values (private.tdc_tournament_stage(p_tournament_id), 'group', 1, p_round, v_pos, 'entry', v_bye, v_bye, v_bye, 'bye');
	end if;

	if p_round = 1 then
		-- Top half against bottom half.
		v_half := v_n / 2;
		for v_i in 1 .. v_half loop
			v_pos := v_pos + 1;
			insert into public.tbl_fixtures (
				stage_id, bracket, pool, round, position,
				home_source_type, home_source_ref, home_entry_id,
				away_source_type, away_source_ref, away_entry_id)
			values (private.tdc_tournament_stage(p_tournament_id), 'group', 1, p_round, v_pos,
				'entry', v_list[v_i], v_list[v_i],
				'entry', v_list[v_i + v_half], v_list[v_i + v_half]);
		end loop;
		return v_pos;
	end if;

	-- Down the list, nobody twice where any pairing allows it.
	v_pairs := private.tdc_swiss_search(p_tournament_id, v_list);
	if v_pairs is not null then
		for v_i in 1 .. coalesce(array_length(v_pairs, 1), 0) / 2 loop
			v_pos := v_pos + 1;
			insert into public.tbl_fixtures (
				stage_id, bracket, pool, round, position,
				home_source_type, home_source_ref, home_entry_id,
				away_source_type, away_source_ref, away_entry_id)
			values (private.tdc_tournament_stage(p_tournament_id), 'group', 1, p_round, v_pos,
				'entry', v_pairs[2 * v_i - 1], v_pairs[2 * v_i - 1],
				'entry', v_pairs[2 * v_i], v_pairs[2 * v_i]);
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
				select 1 from private.v_tournament_fixtures f
				where f.tournament_id = p_tournament_id and f.bracket = 'group'
					and ((f.home_entrant_id = v_a and f.away_entrant_id = v_list[v_i])
						or (f.away_entrant_id = v_a and f.home_entrant_id = v_list[v_i]))) then
				v_b := v_list[v_i];
				exit;
			end if;
		end loop;
		v_b := coalesce(v_b, v_list[2]);
		v_pos := v_pos + 1;
		insert into public.tbl_fixtures (
			stage_id, bracket, pool, round, position,
			home_source_type, home_source_ref, home_entry_id,
			away_source_type, away_source_ref, away_entry_id)
		values (private.tdc_tournament_stage(p_tournament_id), 'group', 1, p_round, v_pos,
			'entry', v_a, v_a, 'entry', v_b, v_b);
		v_list := array_remove(array_remove(v_list, v_a), v_b);
	end loop;
	return v_pos;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_tournament_draw(p_tournament_id uuid)
 RETURNS TABLE(fixture_id uuid, bracket text, round integer, "position" integer, home_entrant_id uuid, home_name text, home_seed integer, home_source text, away_entrant_id uuid, away_name text, away_seed integer, away_source text, match_id uuid, match_status text, home_frames integer, away_frames integer, overridden boolean, override_stale boolean, override_reason text, card_state text, published boolean, needs_approval boolean, objection boolean, winner_entrant_id uuid, advanced_entrant_id uuid, advance_reason text, home_feeder_id uuid, home_feeder_bracket text, home_feeder_round integer, home_feeder_position integer, away_feeder_id uuid, away_feeder_bracket text, away_feeder_round integer, away_feeder_position integer, home_avatar text, home_full_name text, away_avatar text, away_full_name text, home_player_id uuid, away_player_id uuid, home_surname text, away_surname text, track_breaks boolean, first_break_side text, pool smallint, table_no integer, table_manual boolean, break_side_now text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select f.id, f.bracket, f.round, f.position,
		-- A slot an entrant fills says so in today's word.
		f.home_entry_id, hp.display_name, he.seed,
		case f.home_source_type when 'entry' then 'entrant' else f.home_source_type end,
		f.away_entry_id, ap.display_name, ae.seed,
		case f.away_source_type when 'entry' then 'entrant' else f.away_source_type end,
		f.match_id, m.status,
		s.home_score, s.away_score,
		coalesce(s.overridden, false), coalesce(s.stale, false), o.reason,
		cs->>'state',
		coalesce((cs->>'published')::boolean, false),
		coalesce(m.rules->>'approval_mode', 'none') in ('coordinator_approval', 'both'),
		cs ? 'objection',
		(select x.winner_entrant_id from private.tdc_fixture_outcome(f.id) x),
		f.advanced_entry_id, f.advance_reason,
		hf.id, hf.bracket, hf.round, hf.position,
		af.id, af.bracket, af.round, af.position,
		hp.avatar_path, nullif(trim(concat_ws(' ', hp.first_name, hp.last_name)), ''),
		ap.avatar_path, nullif(trim(concat_ws(' ', ap.first_name, ap.last_name)), ''),
		coalesce(hx.solo_player_id, hx.id), coalesce(ax.solo_player_id, ax.id),
		nullif(trim(hp.last_name), ''), nullif(trim(ap.last_name), ''),
		case when m.id is not null then coalesce((m.rules->>'track_breaks')::boolean, false) end,
		m.first_break_side,
		f.pool,
		ft.number, coalesce(ft.manual, f.no_table),
		case when m.id is not null and m.status not in ('complete', 'abandoned')
				and coalesce((m.rules->>'track_breaks')::boolean, false)
			then coalesce(bn.break_side,
				case when bn.frame_no > 1 and not bn.prev_recorded
						and m.rules->>'break_determination' in ('winner_breaks', 'loser_breaks')
					then null
					else private.tdc_break_side_for_frame(m.id, bn.frame_no) end) end
	from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	-- A tournament fixture has one table at most (a table is a venue's, §8;
	-- tables need a venue, UV 3 Dec). Set by hand to none is the fixture's own.
	left join lateral (
		select vt.number, ftx.manual
		from public.tbl_fixture_tables ftx
		join public.tbl_venue_tables vt on vt.id = ftx.table_id
		where ftx.fixture_id = f.id
		limit 1
	) ft on true
	left join public.tbl_matches m              on m.id = f.match_id
	left join lateral (
		select n.frame_no,
			(select fr.break_side from public.tbl_frames fr
				where fr.match_id = m.id and fr.frame_no = n.frame_no
					and fr.status in ('pending', 'in_progress')
				limit 1) as break_side,
			exists (select 1 from public.tbl_frames fr
				where fr.match_id = m.id and fr.frame_no = n.frame_no - 1) as prev_recorded
		from (select greatest(coalesce(
			(select min(fr.frame_no) from public.tbl_frames fr
				where fr.match_id = m.id and fr.status in ('pending', 'in_progress')),
			(select max(fr.frame_no) from public.tbl_frames fr where fr.match_id = m.id) + 1,
			1),
			(select ov.home_score + ov.away_score + 1 from public.tbl_match_result_override ov
				where ov.match_id = m.id)) as frame_no) n
	) bn on m.id is not null
	left join lateral private.tdc_match_score(f.match_id) s on f.match_id is not null
	left join lateral (select private.tdc_card_state(f.match_id) as cs) c on f.match_id is not null
	left join public.tbl_match_result_override o on o.match_id = f.match_id
	left join public.tbl_entries he             on he.id = f.home_entry_id
	left join public.tbl_entities hx            on hx.id = he.entity_id
	left join public.tbl_players hp             on hp.id = coalesce(hx.solo_player_id, hx.id)
	left join public.tbl_entries ae             on ae.id = f.away_entry_id
	left join public.tbl_entities ax            on ax.id = ae.entity_id
	left join public.tbl_players ap             on ap.id = coalesce(ax.solo_player_id, ax.id)
	left join public.tbl_fixtures hf on hf.id = f.home_source_ref
		and f.home_source_type in ('winner_of', 'loser_of')
	left join public.tbl_fixtures af on af.id = f.away_source_ref
		and f.away_source_type in ('winner_of', 'loser_of')
	where st.competition_id = p_tournament_id and private.tdc_is_tournament(p_tournament_id)
	order by f.bracket, f.round, f.position;
$function$
;


-- ─────────────────────────────────────────────────────────────────
-- A fixture's match number and its match's link, on the new table
-- ─────────────────────────────────────────────────────────────────

-- When a fixture gains its match, the match takes the next number of its
-- competition's counter: a league's on tbl_leagues, a tournament's on
-- tbl_tournaments (the records until row 5).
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
			update public.tbl_tournaments t
				set next_match_number = t.next_match_number + 1
				from public.tbl_stages st
				where st.id = new.stage_id and t.id = st.competition_id
				returning t.next_match_number - 1 into new.match_number;
		end if;
	end if;
	return new;
end;
$function$;

drop trigger tbl_tournament_fixtures_number on public.tbl_tournament_fixtures;
drop function private.tdc_tournament_fixture_number();

-- A tournament fixture's match: on the draw it is the tournament's and not
-- loose; off it (and on no other fixture) it stays the tournament's, loose
-- in the round it was in. A league fixture's match has no such link.
CREATE OR REPLACE FUNCTION private.tdc_tournament_match_link()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_old uuid;
	v_new uuid;
begin
	if tg_op in ('UPDATE', 'DELETE') then
		select st.competition_id into v_old from public.tbl_stages st
		where st.id = old.stage_id and private.tdc_is_tournament(st.competition_id);
	end if;
	if tg_op in ('INSERT', 'UPDATE') then
		select st.competition_id into v_new from public.tbl_stages st
		where st.id = new.stage_id and private.tdc_is_tournament(st.competition_id);
	end if;

	-- Coming off: the round it was in, unless it is on another fixture now
	-- (a swap moves a match within the same statement's transaction).
	if v_old is not null and old.match_id is not null
		and (tg_op = 'DELETE' or new.match_id is distinct from old.match_id)
		and not exists (select 1 from public.tbl_fixtures where match_id = old.match_id) then
		update public.tbl_matches
		set tournament_id = coalesce(tournament_id, v_old),
			loose_round   = old.round,
			loose_bracket = old.bracket
		where id = old.match_id;
	end if;

	-- Going on: its tournament, and no longer loose.
	if v_new is not null and new.match_id is not null
		and (tg_op = 'INSERT' or new.match_id is distinct from old.match_id) then
		update public.tbl_matches
		set tournament_id = v_new,
			loose_round   = null,
			loose_bracket = null
		where id = new.match_id
			and (tournament_id is distinct from v_new or loose_round is not null or loose_bracket is not null);
	end if;

	return null;
end;
$function$;

drop trigger tbl_tournament_fixtures_match_link on public.tbl_tournament_fixtures;
create trigger tbl_fixtures_match_link
	after insert or delete or update of match_id on public.tbl_fixtures
	for each row execute function private.tdc_tournament_match_link();

-- ─────────────────────────────────────────────────────────────────
-- The mirror turned round: new → old, both kinds
-- ─────────────────────────────────────────────────────────────────

drop trigger tbl_tournament_fixtures_a_mirror on public.tbl_tournament_fixtures;

create function private.tdc_mirror_back_tournament_fixture(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v public.tbl_tournament_fixtures;
begin
	select * into v from private.v_tournament_fixtures where id = p_id;
	if v.id is null then
		delete from public.tbl_tournament_fixtures where id = p_id;
		return;
	end if;

	update public.tbl_tournament_fixtures o
	set created_at = v.created_at, tournament_id = v.tournament_id, bracket = v.bracket, round = v.round,
		position = v.position, home_source_type = v.home_source_type, home_source_ref = v.home_source_ref,
		away_source_type = v.away_source_type, away_source_ref = v.away_source_ref,
		home_entrant_id = v.home_entrant_id, away_entrant_id = v.away_entrant_id, match_id = v.match_id,
		advanced_entrant_id = v.advanced_entrant_id, advance_reason = v.advance_reason, notes = v.notes,
		match_number = v.match_number, pool = v.pool, table_no = v.table_no, table_manual = v.table_manual
	where o.id = p_id;

	if not found then
		insert into public.tbl_tournament_fixtures values (v.*);
	end if;
end;
$$;

CREATE OR REPLACE FUNCTION private.tdc_mirror_back_fixture_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_league boolean;
begin
	select private.tdc_is_league_season(st.competition_id) into v_league
	from public.tbl_stages st where st.id = coalesce(new.stage_id, old.stage_id);

	-- Gone (its stage perhaps with it): from whichever old table holds it.
	if tg_op = 'DELETE' then
		perform private.tdc_mirror_back_league_fixture(old.id);
		perform private.tdc_mirror_back_tournament_fixture(old.id);
	elsif v_league then
		perform private.tdc_mirror_back_league_fixture(new.id);
	else
		perform private.tdc_mirror_back_tournament_fixture(new.id);
	end if;

	-- The match it gains or loses reads its competition and stage again, from
	-- the old row just copied, as the old tables' mirror made it (until the
	-- match core's writes move, row 3's third part).
	if tg_op = 'DELETE' or (tg_op = 'UPDATE' and new.match_id is distinct from old.match_id) then
		perform private.tdc_mirror_touch_match(old.match_id);
	end if;
	if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.match_id is distinct from old.match_id) then
		perform private.tdc_mirror_touch_match(new.match_id);
	end if;
	return null;
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_mirror_back_fixture_tables_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_id     uuid := coalesce(new.fixture_id, old.fixture_id);
	v_league boolean;
begin
	-- A fixture already gone is copied by its own trigger.
	select private.tdc_is_league_season(st.competition_id) into v_league
	from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	where f.id = v_id;

	if v_league then
		perform private.tdc_mirror_back_league_fixture(v_id);
	elsif not v_league then
		perform private.tdc_mirror_back_tournament_fixture(v_id);
	end if;
	return null;
end;
$function$;

-- A competition's venues changed: a tournament's listed tables follow (its
-- list is still tbl_tournaments', the record until row 5), and every
-- fixture's tables move to where it is played now.
CREATE OR REPLACE FUNCTION private.tdc_mirror_competition_tables(p_competition_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if exists (select 1 from public.tbl_tournaments where id = p_competition_id) then
		perform private.tdc_mirror_stage_tables(p_competition_id);
	end if;
	perform private.tdc_move_fixture_tables(p_competition_id);
end;
$function$;

-- Nothing here is called through the API.
revoke execute on function private.tdc_tournament_stage(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_put_tournament_table(uuid, integer, boolean) from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_tournament_fixture(uuid) from public, anon, authenticated;
