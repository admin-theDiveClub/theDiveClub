-- A finished match given a table afterwards (UV, 5 Dec: "we can assign a
-- table retroactively and all auto functionality will still work ... Keeping
-- table numbers attached to matches means we can build more stats later
-- about clubs"; the tournament page's match card and Tables card).
--
-- tdc_set_fixture_table asked to swap (TDCTS) whenever another ready,
-- unfinished match had the table, even when the match being given it was
-- finished, and a swap then moved that match off its table. A finished match
-- now takes the number without asking and without moving anyone; the table is
-- still handed out as before (private.tdc_assign_tables skips finished
-- matches). Patched from the function's text in a freshly reset database, one
-- condition added.

create or replace function public.tdc_set_fixture_table(p_fixture_id uuid, p_table integer DEFAULT NULL::integer, p_auto boolean DEFAULT false, p_swap boolean DEFAULT false)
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
	-- another match has in advance (that one waits in turn). A finished match
	-- given a table afterwards takes it from nobody (20261205160104).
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
		and not private.tdc_fixture_finished(p_fixture_id)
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
