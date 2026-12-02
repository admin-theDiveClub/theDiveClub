-- Tournament tables set in advance (UV, 2 Dec 2026): "I also need to be
-- able to manually set a table in advance as well", e.g. the final on
-- table 1 before its players are known.
--
-- tdc_set_fixture_table already took any fixture. What changes is what holds
-- a table (Claude's, said to UV):
--   * Only a match whose players are both known holds its table. Until now
--     any unfinished match with a table did, so a final set to table 1 at
--     the start would have kept table 1 empty all night. Auto uses a table
--     set in advance meanwhile.
--   * Once a match with a table set in advance is ready, it takes that table
--     back from an auto table on a match not started yet (which gets
--     another). A match being played keeps its table, and the one set in
--     advance waits for it.
--   * The director is asked before a swap only when both matches are ready
--     to play now.
--
-- Both functions patched from 20261202063345's text (taken from a freshly
-- reset database); the diffs are additions only.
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

	-- A table handed out by auto to a match that is no longer ready (a slot
	-- emptied, a side changed) goes back.
	update public.tbl_tournament_fixtures f
	set table_no = null
	where f.tournament_id = p_tournament_id
		and not f.table_manual
		and f.table_no is not null
		and (f.home_entrant_id is null or f.away_entrant_id is null)
		and not private.tdc_fixture_finished(f.id);

	-- A table set in advance wins over auto (20261202073916): once its match
	-- is ready, an auto table the same number on a match not started yet goes
	-- back, and that match gets another below. A match being played keeps
	-- its table; the one set in advance waits for it.
	update public.tbl_tournament_fixtures a
	set table_no = null
	where a.tournament_id = p_tournament_id
		and not a.table_manual
		and a.table_no is not null
		and a.match_id is null
		and not private.tdc_fixture_finished(a.id)
		and exists (
			select 1 from public.tbl_tournament_fixtures m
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
	from public.tbl_tournament_fixtures f
	where f.tournament_id = p_tournament_id
		and f.table_no is not null
		and f.home_entrant_id is not null
		and f.away_entrant_id is not null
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

	-- Asked about only when both matches are ready to play now
	-- (20261202073916): a table set in advance on a match whose players are
	-- not known yet waits for the table, and a ready match may take a table
	-- another match has in advance (that one waits in turn).
	select o.* into v_other
	from public.tbl_tournament_fixtures o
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
$function$

;
