-- Competitions redesign, step 4, stage 2, area 5: the reads of fixtures and
-- the formats come from the new tables: a tournament's draw and its state, a
-- fixture's outcome and whether it is finished, void or would loop, the
-- swiss lookups, who may fill a slot, a league season's fixtures, a
-- tournament's matches off the draw (docs/design/competitions-functions.md;
-- STATUS-detail RD1).
--
-- Each function keeps its name, arguments and answers; only where it reads
-- from changes. The tests prove it, with the mirror's check at the end of
-- every file, and tools/competitions-move/compare-reads.sql proves it on a
-- copy of production (every function, every user, every row, before and
-- after this migration).
--
-- Moved here: private.tdc_draw_drift, private.tdc_fixture_finished,
-- private.tdc_fixture_has_result, private.tdc_fixture_outcome,
-- private.tdc_fixture_void, private.tdc_fixture_would_loop,
-- private.tdc_slot_nobody, private.tdc_swiss_rounds, private.tdc_swiss_search,
-- tdc_draw_state, tdc_fixture_candidates, tdc_fixture_source_candidates,
-- tdc_league_fixtures, tdc_tournament_draw, tdc_tournament_loose_matches.
--
-- Claude's, detail (3 Dec), beside those of the earlier areas' migrations:
--   - a fixture is a tournament's when its stage's competition is one; a
--     league fixture's id finds nothing in a tournament function, as before.
--   - a slot filled by an entrant says so in today's word, 'entrant' (the new
--     tables say 'entry').
--   - a fixture's table number and "set by hand" come from its table; a
--     league fixture's numbers in order (all were, on 3 Dec). A table is a
--     venue's (design §8), so a competition played at no venue has none in
--     the new tables; today's writers still let it number its tables, so
--     until they move (stage 3) those numbers come from the old row, as
--     area 1 reads the entrant scorers (no such table on 3 Dec).
--   - a league fixture's round is its stage's position, and its sides are
--     named as today's team list names them (private.tdc_team_of: a team of
--     one by its player).
--   - a league fixture's notes read as empty (A29): no page writes or shows
--     them. The 11 on 3 Dec are one imported line, "At Bryanston SC (not yet
--     a venue on the site)", kept in the old table.
--   - a tournament's matches off the draw are those whose competition is the
--     tournament and that no fixture holds.
--   - the writers of this area (the draws, progression, Clear result, the
--     schedule, the swiss and round robin builders) keep their own lookups
--     until §10's functions replace them (stage 3); they ask the helpers above
--     between their own writes, which the mirror has copied by then.

-- ─────────────────────────────────────────────────────────────────
-- A fixture: its outcome, whether it is finished, void or would loop
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.tdc_fixture_outcome(p_fixture_id uuid)
 RETURNS TABLE(winner_entrant_id uuid, loser_entrant_id uuid, decided boolean, why text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f     public.tbl_fixtures%rowtype;
	v_score record;
begin
	winner_entrant_id := null;
	loser_entrant_id  := null;
	decided := false;
	why := null;

	select f.* into v_f from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	where f.id = p_fixture_id and private.tdc_is_tournament(st.competition_id);
	if v_f.id is null then
		return next;
		return;
	end if;

	-- Awarded rather than played: a bye, a walkover, a withdrawal, a decision.
	if v_f.advanced_entry_id is not null then
		winner_entrant_id := v_f.advanced_entry_id;
		loser_entrant_id := case
			when v_f.advanced_entry_id = v_f.home_entry_id then v_f.away_entry_id
			else v_f.home_entry_id
		end;
		decided := true;
		why := v_f.advance_reason;
		return next;
		return;
	end if;

	if v_f.match_id is null then
		why := 'not played';
		return next;
		return;
	end if;

	if not private.tdc_is_published(v_f.match_id) then
		why := 'not published';
		return next;
		return;
	end if;

	select * into v_score from private.tdc_match_score(v_f.match_id);

	if v_score.home_score = v_score.away_score then
		why := 'level';
		return next;
		return;
	end if;

	if v_score.home_score > v_score.away_score then
		winner_entrant_id := v_f.home_entry_id;
		loser_entrant_id  := v_f.away_entry_id;
	else
		winner_entrant_id := v_f.away_entry_id;
		loser_entrant_id  := v_f.home_entry_id;
	end if;
	decided := winner_entrant_id is not null;
	why := case
		when not decided then 'published, but the slot is empty'
		when v_score.overridden then 'set by hand'
		else 'published'
	end;
	return next;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_fixture_finished(p_fixture_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select coalesce((
		select f.advanced_entry_id is not null
			or coalesce(m.status in ('complete', 'abandoned'), false)
			or coalesce((select x.decided from private.tdc_fixture_outcome(f.id) x), false)
		from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		left join public.tbl_matches m on m.id = f.match_id
		where f.id = p_fixture_id and private.tdc_is_tournament(st.competition_id)
	), false);
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_fixture_has_result(p_fixture_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select coalesce((
		select (f.advanced_entry_id is not null and f.advance_reason is distinct from 'bye')
			or (f.match_id is not null and (
				exists (select 1 from public.tbl_frames x where x.match_id = f.match_id)
				or exists (select 1 from public.tbl_match_result_override o where o.match_id = f.match_id)
				or exists (select 1 from public.tbl_match_events e where e.match_id = f.match_id)
				or exists (select 1 from public.tbl_matches m where m.id = f.match_id and m.status in ('complete', 'abandoned'))))
		from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where f.id = p_fixture_id and private.tdc_is_tournament(st.competition_id)), false);
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_slot_nobody(p_type text, p_ref uuid, p_depth integer DEFAULT 0)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f public.tbl_fixtures%rowtype;
begin
	if p_depth > 64 or p_ref is null or p_type not in ('winner_of', 'loser_of') then
		return false;
	end if;
	select f.* into v_f from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	where f.id = p_ref and private.tdc_is_tournament(st.competition_id);
	if v_f.id is null then
		return false;
	end if;
	if p_type = 'loser_of' and v_f.advance_reason = 'bye' then
		return true;
	end if;
	return private.tdc_fixture_void(p_ref, p_depth + 1);
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_fixture_void(p_fixture_id uuid, p_depth integer DEFAULT 0)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f public.tbl_fixtures%rowtype;
begin
	if p_depth > 64 then
		return false;
	end if;
	select f.* into v_f from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	where f.id = p_fixture_id and private.tdc_is_tournament(st.competition_id);
	return coalesce(v_f.id is not null
		and v_f.match_id is null
		and v_f.home_entry_id is null and v_f.away_entry_id is null
		and private.tdc_slot_nobody(v_f.home_source_type, v_f.home_source_ref, p_depth + 1)
		and private.tdc_slot_nobody(v_f.away_source_type, v_f.away_source_ref, p_depth + 1), false);
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_fixture_would_loop(p_fixture_id uuid, p_source_ref uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with recursive up as (
		select f.id, f.home_source_type, f.home_source_ref,
			f.away_source_type, f.away_source_ref, 1 as depth
		from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where f.id = p_source_ref and private.tdc_is_tournament(st.competition_id)

		union all

		select f.id, f.home_source_type, f.home_source_ref,
			f.away_source_type, f.away_source_ref, up.depth + 1
		from up
		join public.tbl_fixtures f on f.id = any (array[
			case when up.home_source_type in ('winner_of', 'loser_of') then up.home_source_ref end,
			case when up.away_source_type in ('winner_of', 'loser_of') then up.away_source_ref end
		])
		where up.depth < 64
	)
	select exists (select 1 from up where up.id = p_fixture_id);
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- A tournament's draw: drift, the swiss lookups, its state, the draw itself
-- ─────────────────────────────────────────────────────────────────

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
	)
	select id, bracket, round, position, side, held, want
	from expected
	where held is distinct from want
	order by round, position, side;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_swiss_rounds(p_tournament_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select coalesce((t.format_options ->> 'swiss_rounds')::integer,
		greatest(1, ceil(ln(greatest(2, (
			select count(distinct e) from public.tbl_fixtures f,
				lateral (values (f.home_entry_id), (f.away_entry_id)) v(e)
			where f.stage_id = t.id and f.bracket = 'group' and e is not null
		))) / ln(2))::integer))
	from public.tbl_stages t
	where t.competition_id = p_tournament_id and t.position = 1
		and private.tdc_is_tournament(p_tournament_id);
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_swiss_search(p_tournament_id uuid, p_list uuid[], p_depth integer DEFAULT 0)
 RETURNS uuid[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
			select 1 from public.tbl_fixtures f
			join public.tbl_stages st on st.id = f.stage_id
			where st.competition_id = p_tournament_id and f.bracket = 'group'
				and ((f.home_entry_id = p_list[1] and f.away_entry_id = p_list[v_i])
					or (f.away_entry_id = p_list[1] and f.home_entry_id = p_list[v_i]))) then
			v_rest := private.tdc_swiss_search(p_tournament_id,
				p_list[2 : v_i - 1] || p_list[v_i + 1 : v_n], p_depth + 1);
			if v_rest is not null then
				return array[p_list[1], p_list[v_i]] || v_rest;
			end if;
		end if;
	end loop;
	return null;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_draw_state(p_tournament_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select case
		when not exists (select 1 from public.tbl_fixtures f
			join public.tbl_stages st on st.id = f.stage_id
			where st.competition_id = t.id) then 'none'
		when private.tdc_tournament_play_started(t.id) then 'live'
		else 'draft'
	end
	from public.tbl_competitions t
	where t.id = p_tournament_id and private.tdc_is_tournament(t.id)
		and ((select auth.uid()) is not null or t.is_listed);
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
		ft.number, coalesce(ft.manual, false),
		case when m.id is not null and m.status not in ('complete', 'abandoned')
				and coalesce((m.rules->>'track_breaks')::boolean, false)
			then coalesce(bn.break_side,
				case when bn.frame_no > 1 and not bn.prev_recorded
						and m.rules->>'break_determination' in ('winner_breaks', 'loser_breaks')
					then null
					else private.tdc_break_side_for_frame(m.id, bn.frame_no) end) end
	from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	-- A tournament fixture has one table at most. A table is a venue's (§8),
	-- so a tournament played at no venue has none in the new tables; until
	-- the table writers move (stage 3), its numbers come from the old row.
	left join lateral (
		select vt.number, ftx.manual
		from public.tbl_fixture_tables ftx
		join public.tbl_venue_tables vt on vt.id = ftx.table_id
		where ftx.fixture_id = f.id
		union all
		select o.table_no, o.table_manual
		from public.tbl_tournament_fixtures o
		where o.id = f.id
			and not exists (select 1 from public.tbl_competition_venues cv
				where cv.competition_id = st.competition_id)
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
-- Who may fill a slot, and the matches off the draw
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tdc_fixture_candidates(p_fixture_id uuid)
 RETURNS TABLE(entrant_id uuid, display_name text, status text, paid boolean, seed integer, already_in text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f public.tbl_fixtures%rowtype;
	v_t uuid;
begin
	select f.* into v_f from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	where f.id = p_fixture_id and private.tdc_is_tournament(st.competition_id);
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;
	v_t := (select st.competition_id from public.tbl_stages st where st.id = v_f.stage_id);

	if not private.tdc_can_run_tournament(v_t) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;

	return query
	select e.id, p.display_name, e.status, e.paid_at is not null, e.seed,
		(select string_agg(
				f2.bracket || ' ' || f2.round || '-' || f2."position", ', '
				order by f2.round, f2."position")
			from public.tbl_fixtures f2
			join public.tbl_stages s2 on s2.id = f2.stage_id
			where s2.competition_id = v_t
				and f2.id <> p_fixture_id
				and (f2.home_entry_id = e.id or f2.away_entry_id = e.id))
	from public.tbl_entries e
	join public.tbl_entities x on x.id = e.entity_id
	join public.tbl_players p on p.id = coalesce(x.solo_player_id, x.id)
	where e.competition_id = v_t
		-- Somebody who withdrew is still offered: a TD correcting a withdrawal
		-- entered by mistake needs to be able to put them back, and the status
		-- is returned so the page can say what it is.
		and e.id is distinct from v_f.home_entry_id
		and e.id is distinct from v_f.away_entry_id
	order by e.seed nulls last, p.display_name;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_fixture_source_candidates(p_fixture_id uuid)
 RETURNS TABLE(fixture_id uuid, bracket text, round integer, "position" integer, label text, decided boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f public.tbl_fixtures%rowtype;
	v_t uuid;
begin
	select f.* into v_f from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	where f.id = p_fixture_id and private.tdc_is_tournament(st.competition_id);
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;
	v_t := (select st.competition_id from public.tbl_stages st where st.id = v_f.stage_id);

	if not private.tdc_can_run_tournament(v_t) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;

	return query
	select s.id,
		s.bracket,
		s.round,
		s."position",
		'Round ' || s.round || ' · Match ' || s."position" as label,
		coalesce((select o.decided from private.tdc_fixture_outcome(s.id) o), false)
	from public.tbl_fixtures s
	join public.tbl_stages ss on ss.id = s.stage_id
	where ss.competition_id = v_t
		and s.id <> v_f.id
		and not private.tdc_fixture_would_loop(p_fixture_id, s.id)
	order by s.bracket, s.round, s."position";
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_tournament_loose_matches(p_tournament_id uuid)
 RETURNS TABLE(match_id uuid, loose_round integer, loose_bracket text, status text, created_at timestamp with time zone, home_player_id uuid, away_player_id uuid, home_name text, away_name text, home_avatar text, away_avatar text, home_entrant_id uuid, away_entrant_id uuid, home_score integer, away_score integer, overridden boolean, frames integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if not coalesce(private.tdc_can_run_tournament(p_tournament_id), false) then
		raise exception 'Only the people running this tournament can see its matches off the draw.';
	end if;

	return query
	select m.id, m.loose_round, m.loose_bracket, m.status, m.created_at,
		m.home_player_id, m.away_player_id, hp.display_name, ap.display_name,
		hp.avatar_path, ap.avatar_path, he.id, ae.id,
		s.home_score, s.away_score, s.overridden,
		(select count(*)::integer from public.tbl_frames fr where fr.match_id = m.id)
	from public.tbl_matches m
	left join public.tbl_players hp on hp.id = m.home_player_id
	left join public.tbl_players ap on ap.id = m.away_player_id
	left join (public.tbl_entries he join public.tbl_entities hx on hx.id = he.entity_id)
		on he.competition_id = p_tournament_id and coalesce(hx.solo_player_id, hx.id) = m.home_player_id
	left join (public.tbl_entries ae join public.tbl_entities ax on ax.id = ae.entity_id)
		on ae.competition_id = p_tournament_id and coalesce(ax.solo_player_id, ax.id) = m.away_player_id
	cross join lateral private.tdc_match_score(m.id) s
	where m.competition_id = p_tournament_id and private.tdc_is_tournament(p_tournament_id)
		and not exists (select 1 from public.tbl_fixtures f where f.match_id = m.id)
	order by m.loose_bracket nulls last, m.loose_round nulls last, m.created_at;
end;
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- A league season's fixtures
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tdc_league_fixtures(p_league_season_id uuid)
 RETURNS TABLE(fixture_id uuid, round integer, "position" integer, scheduled_at timestamp with time zone, home_team_id uuid, home_name text, away_team_id uuid, away_name text, is_bye boolean, match_id uuid, match_status text, home_frames integer, away_frames integer, notes text, table_numbers integer[], venue_id uuid, venue_name text, venue_inherited boolean, home_locked boolean, away_locked boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- A league round is a stage; its fixtures are round 1 of it.
	select f.id, fs.position, f."position", f.scheduled_at,
		f.home_entry_id, h.name,
		f.away_entry_id, a.name,
		f.away_entry_id is null,
		f.match_id,
		-- A signed night changed since (UV, 29 Oct) reads 'reopened'. The
		-- match itself stays complete, so its fixture stays locked as a signed
		-- night is (20261025072000) until it is signed again or the change is
		-- undone. Only a complete match is asked, so the rest cost nothing.
		case when m.status = 'complete' then
			case when coalesce((private.tdc_card_state(m.id)->>'reopened')::boolean, false)
				then 'reopened' else 'complete' end
			else m.status end,
		s.home_score, s.away_score,
		-- Notes are not carried (A29). The tables are the fixture's own; a
		-- table is a venue's (§8), so a season played at no venue has none in
		-- the new tables, and until the table writers move (stage 3) its
		-- numbers come from the old row.
		null::text,
		coalesce((select array_agg(vt.number order by vt.number)
			from public.tbl_fixture_tables ft
			join public.tbl_venue_tables vt on vt.id = ft.table_id
			where ft.fixture_id = f.id),
			(select o.table_numbers from public.tbl_league_fixtures o
			where o.id = f.id
				and not exists (select 1 from public.tbl_competition_venues cv
					where cv.competition_id = fs.competition_id)),
			'{}'::integer[]),
		-- Its own venue, or else the season's when the season has exactly one.
		-- A blank fixture in a season at several has none: naming the first
		-- could send a player to the wrong club, so the page lists the season's.
		coalesce(f.venue_id, sv.venue_id),
		coalesce(fv.name, sv.venue_name),
		f.venue_id is null and sv.venue_id is not null,
		-- Whether each side has locked its lineup (20261111105904; UV, 11 Nov):
		-- the fixtures show a locked side's name in yellow. Not a secret: the
		-- card says it to every signed-in player.
		coalesce(hs.locked_at is not null, false),
		coalesce(aws.locked_at is not null, false)
	from public.tbl_fixtures f
	join public.tbl_stages fs on fs.id = f.stage_id
	join private.tdc_team_of(f.home_entry_id) h on true
	left join private.tdc_team_of(f.away_entry_id) a on true
	left join public.tbl_matches m on m.id = f.match_id
	left join lateral private.tdc_match_score(f.match_id) s on f.match_id is not null
	left join public.tbl_venues fv on fv.id = f.venue_id
	left join public.tbl_league_match_sides hs on hs.match_id = f.match_id and hs.side = 'home'
	left join public.tbl_league_match_sides aws on aws.match_id = f.match_id and aws.side = 'away'
	left join lateral (
		select (array_agg(v.id))[1] as venue_id, (array_agg(v.name))[1] as venue_name
		from public.tbl_competition_venues lv
		join public.tbl_venues v on v.id = lv.venue_id
		where lv.competition_id = fs.competition_id
		having count(*) = 1
	) sv on true
	where (select auth.uid()) is not null
		and fs.competition_id = p_league_season_id
		and private.tdc_is_league_season(p_league_season_id)
	order by fs.position, f."position";
$function$
;
