-- Competitions redesign, step 4, stage 3, the writes: the standings columns
-- (docs/design/competitions.md §10; competitions-functions.md, area 6;
-- STATUS-detail RD1).
--
-- How stage 3 moves a table (Claude's, agreed by UV 3 Dec): every function
-- that writes one old table moves onto its new table in one migration, keeping
-- its name and arguments, so no page changes. That old table's mirror is then
-- turned round: a trigger on the new table copies every write back into the
-- old one, so what still reads the old table (the pages' direct reads until
-- they move, step 5) sees it current. The old table is no longer written by
-- any function; it goes in step 7. Tables move leaf first (a table before the
-- tables it hangs from), since the mirror keeps a parent current in the new
-- tables while its own writers have not moved.
--
-- This one: tbl_league_standing_columns → tbl_standing_columns, the first and
-- smallest. Seven writers: the five a director calls from the Table tab and the
-- two seeders the new season and new tournament triggers call. Ids are kept
-- (a season's or a tournament's id is its competition's), so the owner id the
-- page sends is the competition's. The new table's scope is 'player' or
-- 'entry'; today's words ('team' in a league, 'entrant' in a tournament) are
-- still what the functions take and what the old table holds.
--
-- The seeders run in triggers after the season's or tournament's insert, which
-- fire after the mirror's (names in order: tbl_…_a_mirror first), so the
-- competition is there to seed.

CREATE OR REPLACE FUNCTION public.tdc_add_standing_column(p_league_season_id uuid, p_scope text, p_name text, p_equation jsonb, p_decimals integer DEFAULT 0, p_higher_first boolean DEFAULT true)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_name    text := trim(coalesce(p_name, ''));
	v_problem text;
	v_same    text;
	v_count   integer;
	v_id      uuid;
	-- The new table's word: a team's or an entrant's table is the entry's.
	v_scope   text := case when p_scope = 'player' then 'player' else 'entry' end;
begin
	-- Scope 'entrant' is a tournament's table (28 Nov): the id is the
	-- tournament's.
	if not (case when p_scope = 'entrant' then private.tdc_can_run_tournament(p_league_season_id)
		else private.tdc_can_run_league(p_league_season_id) end) then
		raise exception '%', case when p_scope = 'entrant'
			then 'Only whoever runs this tournament can change its standings.'
			else 'Only whoever runs the league can change its standings.' end;
	end if;
	if p_scope is null or p_scope not in ('player', 'team', 'entrant') then
		raise exception 'TDC (Error): there is no standings table called %.', coalesce(p_scope, 'nothing');
	end if;
	if char_length(v_name) = 0 then
		raise exception 'The column needs a name.';
	end if;
	if char_length(v_name) > 24 then
		raise exception 'A column''s name can be at most 24 characters.';
	end if;
	if p_decimals is null or p_decimals not between 0 and 3 then
		raise exception 'A column shows 0 to 3 decimal places.';
	end if;

	select name into v_same from public.tbl_standing_columns
	where competition_id = p_league_season_id and scope = v_scope and lower(name) = lower(v_name);
	if found then
		raise exception 'There is already a column called "%" in this table.', v_same;
	end if;

	v_problem := private.tdc_standing_equation_problem(p_scope, p_equation);
	if v_problem is not null then raise exception '%', v_problem; end if;

	select name into v_same from public.tbl_standing_columns
	where competition_id = p_league_season_id and scope = v_scope and equation = p_equation;
	if found then
		raise exception 'The column "%" already has that equation.', v_same;
	end if;

	select count(*) into v_count from public.tbl_standing_columns
	where competition_id = p_league_season_id and scope = v_scope;
	if v_count >= 20 then
		raise exception 'A table can have at most 20 columns. Remove one first.';
	end if;

	insert into public.tbl_standing_columns
		(created_by, competition_id, scope, position, name, equation, decimals, higher_first)
	values (auth.uid(), p_league_season_id,
		v_scope, v_count + 1, v_name, p_equation, p_decimals, coalesce(p_higher_first, true))
	returning id into v_id;
	return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_remove_standing_column(p_column_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_col public.tbl_standing_columns;
	v_tournament boolean;
begin
	select * into v_col from public.tbl_standing_columns where id = p_column_id;
	if not found then
		raise exception 'That column is not there any more. The page will show what is.';
	end if;
	v_tournament := private.tdc_is_tournament(v_col.competition_id);
	if not private.tdc_can_edit_standings(case when v_tournament then null else v_col.competition_id end,
		case when v_tournament then v_col.competition_id end) then
		raise exception '%', case when not v_tournament
			then 'Only whoever runs the league can change its standings.'
			else 'Only whoever runs this tournament can change its standings.' end;
	end if;

	delete from public.tbl_standing_columns where id = p_column_id;
	update public.tbl_standing_columns
	set position = position - 1
	where competition_id = v_col.competition_id and scope = v_col.scope and position > v_col.position;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_move_standing_column(p_column_id uuid, p_position integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_col   public.tbl_standing_columns;
	v_tournament boolean;
	v_count integer;
	v_to    integer;
begin
	select * into v_col from public.tbl_standing_columns where id = p_column_id;
	if not found then
		raise exception 'That column is not there any more. The page will show what is.';
	end if;
	v_tournament := private.tdc_is_tournament(v_col.competition_id);
	if not private.tdc_can_edit_standings(case when v_tournament then null else v_col.competition_id end,
		case when v_tournament then v_col.competition_id end) then
		raise exception '%', case when not v_tournament
			then 'Only whoever runs the league can change its standings.'
			else 'Only whoever runs this tournament can change its standings.' end;
	end if;

	select count(*) into v_count from public.tbl_standing_columns
	where competition_id = v_col.competition_id and scope = v_col.scope;
	v_to := least(greatest(coalesce(p_position, v_col.position), 1), v_count);
	if v_to = v_col.position then return; end if;

	if v_to < v_col.position then
		update public.tbl_standing_columns set position = position + 1
		where competition_id = v_col.competition_id and scope = v_col.scope
			and position >= v_to and position < v_col.position;
	else
		update public.tbl_standing_columns set position = position - 1
		where competition_id = v_col.competition_id and scope = v_col.scope
			and position > v_col.position and position <= v_to;
	end if;
	update public.tbl_standing_columns set position = v_to where id = p_column_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_standing_column_rank(p_column_id uuid, p_priority integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_col   public.tbl_standing_columns;
	v_tournament boolean;
	v_count integer;
	v_to    integer := nullif(p_priority, 0);
begin
	select * into v_col from public.tbl_standing_columns where id = p_column_id;
	if not found then
		raise exception 'That column is not there any more. The page will show what is.';
	end if;
	v_tournament := private.tdc_is_tournament(v_col.competition_id);
	if not private.tdc_can_edit_standings(case when v_tournament then null else v_col.competition_id end,
		case when v_tournament then v_col.competition_id end) then
		raise exception '%', case when not v_tournament
			then 'Only whoever runs the league can change its standings.'
			else 'Only whoever runs this tournament can change its standings.' end;
	end if;

	select count(*) into v_count from public.tbl_standing_columns
	where competition_id = v_col.competition_id and scope = v_col.scope;
	if v_to is not null and (v_to < 0 or v_to > least(v_count, 20)) then
		raise exception 'A ranking priority is 0 (not used) to %, the number of columns.', least(v_count, 20);
	end if;
	if v_to is not distinct from v_col.rank_priority then return; end if;

	if v_to is not null then
		update public.tbl_standing_columns set rank_priority = v_col.rank_priority
		where competition_id = v_col.competition_id and scope = v_col.scope
			and rank_priority = v_to and id <> p_column_id;
	end if;
	update public.tbl_standing_columns set rank_priority = v_to where id = p_column_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_reset_standing_columns(p_league_season_id uuid, p_scope text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	-- Scope 'entrant' is a tournament's table (28 Nov): the id is the
	-- tournament's, and its own defaults go back.
	if p_scope = 'entrant' then
		if not private.tdc_can_run_tournament(p_league_season_id) then
			raise exception 'Only whoever runs this tournament can change its standings.';
		end if;
		delete from public.tbl_standing_columns
		where competition_id = p_league_season_id and scope = 'entry';
		perform private.tdc_seed_tournament_standing_columns(p_league_season_id);
		return;
	end if;
	if not private.tdc_can_run_league(p_league_season_id) then
		raise exception 'Only whoever runs the league can change its standings.';
	end if;
	if p_scope is null or p_scope not in ('player', 'team') then
		raise exception 'TDC (Error): there is no standings table called %.', coalesce(p_scope, 'nothing');
	end if;

	delete from public.tbl_standing_columns
	where competition_id = p_league_season_id
		and scope = case when p_scope = 'player' then 'player' else 'entry' end;
	perform private.tdc_seed_standing_columns(p_league_season_id, p_scope);
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_seed_standing_columns(p_league_season_id uuid, p_scope text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
	insert into public.tbl_standing_columns
		(competition_id, scope, position, name, equation, decimals, rank_priority)
	select p_league_season_id, case when d.scope = 'team' then 'entry' else 'player' end,
		d.position, d.name, d.equation, 0, d.rank_priority
	from (values
		-- A singles season ranks its players on matches won, then frames won
		-- (UV, 19 Nov). The team defaults are seeded too, unused while it is
		-- singles, so a season switched to teams has them.
		('singles', 1, 'Matches Played', '[{"t":"var","v":"matches_played"}]'::jsonb, null::integer),
		('singles', 2, 'Matches Won',    '[{"t":"var","v":"matches_won"}]', 1),
		('singles', 3, 'Frames Played',  '[{"t":"var","v":"frames_played"}]', null),
		('singles', 4, 'Frames Won',     '[{"t":"var","v":"frames_won"}]', 2),
		('singles', 5, 'Win %',          '[{"t":"var","v":"frames_won"},{"t":"op","v":"/"},{"t":"var","v":"frames_played"},{"t":"op","v":"*"},{"t":"num","v":100}]', null),
		('player', 1, 'Frames Played', '[{"t":"var","v":"frames_played"}]'::jsonb, null::integer),
		('player', 2, 'Frames Won',    '[{"t":"var","v":"frames_won"}]', 1),
		('player', 3, 'Win %',         '[{"t":"var","v":"frames_won"},{"t":"op","v":"/"},{"t":"var","v":"frames_played"},{"t":"op","v":"*"},{"t":"num","v":100}]', 2),
		('team',   1, 'Matches Played', '[{"t":"var","v":"matches_played"}]', null),
		('team',   2, 'Matches Won',    '[{"t":"var","v":"matches_won"}]', 1),
		('team',   3, 'M Win %',        '[{"t":"var","v":"matches_won"},{"t":"op","v":"/"},{"t":"var","v":"matches_played"},{"t":"op","v":"*"},{"t":"num","v":100}]', null),
		('team',   4, 'Frames Played',  '[{"t":"var","v":"frames_played"}]', null),
		('team',   5, 'Frames Won',     '[{"t":"var","v":"frames_won"}]', 2),
		('team',   6, 'Frames Won %',   '[{"t":"var","v":"frames_won"},{"t":"op","v":"/"},{"t":"var","v":"frames_played"},{"t":"op","v":"*"},{"t":"num","v":100}]', null)
	) d (scope, position, name, equation, rank_priority)
	cross join (select private.tdc_singles_season(p_league_season_id) as singles) k
	where (p_scope is null or p_scope = case when d.scope = 'singles' then 'player' else d.scope end)
		and (d.scope = 'team' or (d.scope = 'singles') = k.singles);
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_seed_tournament_standing_columns(p_tournament_id uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
	insert into public.tbl_standing_columns
		(competition_id, scope, position, name, equation, decimals, rank_priority)
	select p_tournament_id, 'entry', d.position, d.name, d.equation, 0, d.rank_priority
	from (values
		(1, 'Played', '[{"t":"var","v":"matches_played"}]'::jsonb, null::integer),
		(2, 'Won',    '[{"t":"var","v":"matches_won"}]', null),
		(3, 'Drawn',  '[{"t":"var","v":"matches_drawn"}]', null),
		(4, 'Lost',   '[{"t":"var","v":"matches_lost"}]', null),
		(5, 'FW',     '[{"t":"var","v":"frames_won"}]', 3),
		(6, 'FL',     '[{"t":"var","v":"frames_lost"}]', null),
		(7, '+/-',    '[{"t":"var","v":"frames_won"},{"t":"op","v":"-"},{"t":"var","v":"frames_lost"}]', 2),
		(8, 'Points', '[{"t":"var","v":"points"}]', 1)
	) d (position, name, equation, rank_priority);
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- The mirror turned round
-- ─────────────────────────────────────────────────────────────────

drop trigger tbl_league_standing_columns_a_mirror on public.tbl_league_standing_columns;

-- tbl_standing_columns → tbl_league_standing_columns, same id: the reverse of
-- private.tdc_mirror_standing_column. An entry column is a league season's
-- 'team' column or a tournament's 'entrant' one.
create function private.tdc_mirror_back_standing_column(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	if not exists (select 1 from public.tbl_standing_columns where id = p_id) then
		delete from public.tbl_league_standing_columns where id = p_id;
		return;
	end if;

	insert into public.tbl_league_standing_columns (id, created_at, created_by, league_season_id, tournament_id,
		scope, position, name, equation, decimals, rank_priority, higher_first)
	select c.id, c.created_at, c.created_by,
		case when k.tournament then null else c.competition_id end,
		case when k.tournament then c.competition_id end,
		case when c.scope = 'player' then 'player' when k.tournament then 'entrant' else 'team' end,
		c.position, c.name, c.equation, c.decimals, c.rank_priority, c.higher_first
	from public.tbl_standing_columns c
	cross join lateral (select private.tdc_is_tournament(c.competition_id) as tournament) k
	where c.id = p_id
	on conflict (id) do update set
		created_at = excluded.created_at, created_by = excluded.created_by,
		league_season_id = excluded.league_season_id, tournament_id = excluded.tournament_id,
		scope = excluded.scope, position = excluded.position, name = excluded.name,
		equation = excluded.equation, decimals = excluded.decimals,
		rank_priority = excluded.rank_priority, higher_first = excluded.higher_first;
end;
$$;

create function private.tdc_mirror_back_standing_column_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	perform private.tdc_mirror_back_standing_column(coalesce(new.id, old.id));
	return null;
end;
$$;

create trigger tbl_standing_columns_a_mirror_back after insert or update or delete on public.tbl_standing_columns
	for each row execute function private.tdc_mirror_back_standing_column_trg();

revoke execute on function private.tdc_mirror_back_standing_column(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_standing_column_trg() from public, anon, authenticated;
