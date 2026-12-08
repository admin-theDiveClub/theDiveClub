-- A round's own rules are overrides of the tournament's (competitions.md §5:
-- "the series' rules, then the competition's overrides, then the stage's, then
-- the round's, laid on top of each other key by key"). Until now a round with
-- its own win condition kept a whole copy of the tournament's ruleset
-- (tbl_round_rules.rules), so a later change to the tournament's breaks,
-- timing or approval never reached that round's matches (STATUS §6, 7 Dec;
-- docs/design/new-ui.md §9, P2). UV, 8 Dec: fix it.
--
--   private.tdc_rules_for_round: the tournament's rules with the round's laid
--     over them, where it was the round's copy alone.
--   tdc_set_round_rules: keeps only the keys that differ from the tournament's
--     own; a rule that differs in nothing leaves the round with none of its
--     own (the page already clears it then). What it does to matches already
--     made is as it was.
--   tdc_round_rules, the poster's snapshot and the old table's copy
--     (private.tdc_mirror_back_round_rules): each still gives a round's rules
--     whole, now through private.tdc_rules_for_round.
--   private.tdc_mirror_back_tournament: a change to the tournament's rules
--     copies its rounds' rules back again, as the old table holds them whole.
--   The rows there are: each keeps the keys that differ from its tournament's
--     rules today, and a round that differs in nothing has its row removed.
--     On production (read 8 Dec): 11 rows; ten, on two of Basil's Friday Super
--     Comps, equal their tournament's rules and go; Women's Weekly's group
--     round 1 keeps its race to 3.
-- Every function's text is the reset database's with only these changes
-- (CLAUDE.md §9). A match already made keeps the rules frozen on it; one not
-- yet touched takes them again when the tournament's rules next change
-- (private.tdc_refreeze_tournament_matches, unchanged).


CREATE OR REPLACE FUNCTION private.tdc_rules_for_round(p_tournament_id uuid, p_bracket text, p_round integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- The tournament's rules, then the round's own laid over them key by key
	-- (8 Dec: the round's row holds only what differs). No such round, or a
	-- round with none of its own: the tournament's.
	select (sr.rules - 'version' - 'sport') || t.rules
		|| coalesce((select r.rules
			  from public.tbl_round_rules r
			  join public.tbl_stages st on st.id = r.stage_id
			  where st.competition_id = p_tournament_id
				and st.position = 1
				and r.bracket = p_bracket
				and r.round = p_round), '{}'::jsonb)
		|| '{"team_size": 0, "version": 3}'::jsonb
	from public.tbl_competitions t
	join public.tbl_series sr on sr.id = t.series_id
	where t.id = p_tournament_id
		and sr.called = 'tournament';
$function$;

CREATE OR REPLACE FUNCTION private.tdc_mirror_back_round_rules(p_stage_id uuid, p_bracket text, p_round integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t uuid;
begin
	select st.competition_id into v_t
	from public.tbl_stages st
	where st.id = p_stage_id and st.position = 1 and private.tdc_is_tournament(st.competition_id);
	if v_t is null then
		return;
	end if;
	if not exists (select 1 from public.tbl_round_rules where stage_id = p_stage_id and bracket = p_bracket and round = p_round) then
		delete from public.tbl_tournament_round_rules where tournament_id = v_t and bracket = p_bracket and round = p_round;
		return;
	end if;

	insert into public.tbl_tournament_round_rules (tournament_id, bracket, round, rules, created_at, created_by)
	select v_t, r.bracket, r.round, private.tdc_rules_for_round(v_t, r.bracket, r.round), r.created_at, r.created_by
	from public.tbl_round_rules r
	where r.stage_id = p_stage_id and r.bracket = p_bracket and r.round = p_round
	on conflict (tournament_id, bracket, round) do update set
		rules = excluded.rules, created_at = excluded.created_at, created_by = excluded.created_by;
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_mirror_back_tournament(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

	-- Its rounds' own rules are held whole in the old table, over the
	-- tournament's: copied again, as the tournament's may be what changed
	perform private.tdc_mirror_back_round_rules(r.stage_id, r.bracket, r.round)
	from public.tbl_round_rules r
	where r.stage_id = t.id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_round_rules(p_tournament_id uuid)
 RETURNS TABLE(bracket text, round integer, rules jsonb, matches integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- A round's rules whole: its own laid over the tournament's
	-- (private.tdc_rules_for_round).
	select r.bracket, r.round, private.tdc_rules_for_round(p_tournament_id, r.bracket, r.round),
		(select count(*)::integer
		   from public.tbl_fixtures f
		  where f.stage_id = r.stage_id
			and f.bracket = r.bracket and f.round = r.round)
	from public.tbl_round_rules r
	join public.tbl_stages st on st.id = r.stage_id
	where st.competition_id = p_tournament_id and st.position = 1
	order by r.bracket, r.round;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_set_round_rules(p_tournament_id uuid, p_round integer, p_rules jsonb, p_bracket text DEFAULT 'main'::text, p_and_later boolean DEFAULT false, p_apply boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_rounds  integer[];
	v_changed jsonb := jsonb_build_array();
	v_skipped jsonb := jsonb_build_array();
	v_last    integer;
	v_m       record;
	v_own     jsonb;
begin
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change its rules.';
	end if;
	if p_round is null or p_round < 1 then
		raise exception 'TDC (Error): a round number of 1 or more is required.';
	end if;

	-- The same check the match page and the tournament use, so a round can
	-- never hold a ruleset its own matches would refuse.
	perform private.tdc_check_match_rules(p_rules);

	-- Which rounds this covers. "And later" means every round that exists in
	-- the draw above this one — not an open-ended promise about rounds nobody
	-- has drawn yet, which would be a rule with nothing to attach to.
	select max(round) into v_last
	from public.tbl_tournament_fixtures
	where tournament_id = p_tournament_id and bracket = p_bracket;

	v_rounds := case
		when not p_and_later then array[p_round]
		else (select coalesce(array_agg(g), array[p_round])
			  from generate_series(p_round, greatest(p_round, coalesce(v_last, p_round))) g)
	end;

	begin
		-- ── Remember it ──
		-- A round holds only what differs from the tournament's own rules
		-- (8 Dec), so a later change to the tournament's reaches the rest;
		-- never the two keys every tournament's have (team size 0, version 3).
		-- Read whole through private.tdc_rules_for_round.
		select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into v_own
		from jsonb_each(p_rules - 'team_size' - 'version') e
		where (private.tdc_rules_for_round(p_tournament_id, '-', -1) -> e.key) is distinct from e.value;

		if v_own = '{}'::jsonb then
			-- The tournament's rules exactly: the round has none of its own
			delete from public.tbl_round_rules
			where stage_id = (select st.id from public.tbl_stages st where st.competition_id = p_tournament_id and st.position = 1)
				and bracket = p_bracket and round = any(v_rounds);
		else
			insert into public.tbl_round_rules
				(stage_id, bracket, round, rules, created_by)
			select (select st.id from public.tbl_stages st where st.competition_id = p_tournament_id and st.position = 1), p_bracket, r, v_own, (select auth.uid())
			from unnest(v_rounds) r
			on conflict (stage_id, bracket, round) do update
				set rules = excluded.rules, created_by = excluded.created_by, created_at = now();
		end if;

		-- ── Apply it to the matches that already exist ──
		--
		-- Reported either way. A match with frames in it is the one a TD
		-- needs to see before agreeing, which is why the count goes in the
		-- report rather than the match simply being changed.
		for v_m in
			select f.match_id, f.round, f."position",
				(select count(*)::integer from public.tbl_frames x where x.match_id = f.match_id) as frames,
				(private.tdc_card_state(f.match_id)->>'state') as card_state,
				m.status
			from public.tbl_tournament_fixtures f
			join public.tbl_matches m on m.id = f.match_id
			where f.tournament_id = p_tournament_id
				and f.bracket = p_bracket
				and f.round = any(v_rounds)
			order by f.round, f."position"
		loop
			-- An agreed card is settled and an abandoned match is over.
			-- tdc_update_match_settings refuses both, and one exception in
			-- the middle of a loop would take the whole batch with it, so
			-- they are filtered here and reported rather than attempted.
			if v_m.card_state = 'agreed' or v_m.status = 'abandoned' then
				v_skipped := v_skipped || jsonb_build_object(
					'round', v_m.round, 'position', v_m."position",
					'frames', v_m.frames,
					'why', case when v_m.status = 'abandoned'
						then 'the match was abandoned'
						else 'both players have agreed the card' end);
				continue;
			end if;

			perform public.tdc_update_match_settings(v_m.match_id, p_rules);

			v_changed := v_changed || jsonb_build_object(
				'round', v_m.round, 'position', v_m."position",
				'frames', v_m.frames,
				'in_progress', v_m.frames > 0);
		end loop;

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
		'rounds', to_jsonb(v_rounds),
		'changed', v_changed,
		'skipped', v_skipped,
		-- The number a TD actually wants before pressing: how many matches
		-- that are being played will be re-derived.
		'in_progress', (select count(*) from jsonb_array_elements(v_changed) e
						 where (e->>'in_progress')::boolean));
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_poster_snapshot(p_tournament_id uuid, p_include_entrants boolean, p_include_draw boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t      record;
	v_venue  text;
	v_out    jsonb;
	v_live   integer;
	v_conf   integer;
begin
	select t.id, t.venue_id, t.name, st.format, st.starts_at, t.max_entries as max_entrants,
		t.entry_fee_credits, case t.entry_mode when 'director_only' then 'td_only' else t.entry_mode end as entry_mode,
		t.sanctioned, st.third_place,
		private.tdc_rules_for_round(t.id, null, null) as rules   -- no round: the tournament's own
	into v_t
	from public.tbl_competitions t
	left join public.tbl_stages st on st.competition_id = t.id and st.position = 1
	where t.id = p_tournament_id and private.tdc_is_tournament(t.id);
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	select name into v_venue from public.tbl_venues where id = v_t.venue_id;

	select count(*) filter (where status <> 'withdrawn'),
		count(*) filter (where status = 'confirmed')
	into v_live, v_conf
	from public.tbl_entries
	where competition_id = p_tournament_id;

	-- The tournament itself. Always included: this is the poster.
	--
	-- Note what is absent. No notes — those are the TD's. No entry fee in
	-- credits as a bare number without the venue context to read it. No
	-- created_by, no venue_id, no ids of any kind except the tournament's own,
	-- which is already in the address, those of the venues it is played at,
	-- for the links to their pages, and (24 Nov) the players', for the links
	-- to their profiles.
	v_out := jsonb_build_object(
		'version', 5,
		'tournament_id', v_t.id,
		'name', v_t.name,
		'format', v_t.format,
		'status', private.tdc_tournament_status(v_t.id),
		'starts_at', v_t.starts_at,
		'venue_name', v_venue,
		'venues', private.tdc_tournament_venue_list(v_t.id),
		'max_entrants', v_t.max_entrants,
		'entry_fee_credits', v_t.entry_fee_credits,
		'entry_mode', v_t.entry_mode,
		'sanctioned', v_t.sanctioned,
		'third_place', v_t.third_place,
		-- Counts, not names. UV: "the poster page is just the tournament
		-- information and maybe how many confirmed/interested entrants there
		-- are" — which is also what a poster advertising for entries needs.
		'entrants', jsonb_build_object(
			'total', v_live,
			'confirmed', v_conf,
			'interested', v_live - v_conf),
		-- The ruleset, filtered to what a player is told. Shot clock yes,
		-- dispute window no. See the player_facing work in TDCMatchDef — until
		-- that flag exists, the list is held here and this is the only caller.
		'rules', private.tdc_poster_rules(v_t.rules),
		-- How many rounds the main bracket has, so a round can be named.
		'rounds', (
			select max(f.round) from public.tbl_fixtures f
			join public.tbl_stages st on st.id = f.stage_id
			where st.competition_id = p_tournament_id and f.bracket = 'main'),
		-- The rounds with rules of their own, through the same filter.
		'round_rules', coalesce((
			select jsonb_agg(jsonb_build_object(
				'bracket', rr.bracket,
				'round', rr.round,
				'rules', private.tdc_poster_rules(private.tdc_rules_for_round(p_tournament_id, rr.bracket, rr.round)))
				order by rr.bracket, rr.round)
			from public.tbl_round_rules rr
			join public.tbl_stages st on st.id = rr.stage_id
			where st.competition_id = p_tournament_id and st.position = 1
		), '[]'::jsonb),
		-- Who runs it, as the league join page shows a league's.
		'officials', coalesce((
			select jsonb_agg(jsonb_build_object(
				'name', p.display_name,
				'player_id', p.id,
				'role', rt.name,
				'avatar_path', p.avatar_path)
				order by rt.rank desc, p.display_name)
			from public.tbl_competition_roles r
			join public.tbl_players p on p.id = r.player_id
			join public.tbl_competition_role_types rt on rt.key = r.role
			where r.competition_id = p_tournament_id
		), '[]'::jsonb)
	);

	-- Who is in it, by display name only. Opt-in, because UV's considered
	-- answer was that the real entrant list is the TD's.
	if p_include_entrants then
		v_out := v_out || jsonb_build_object('entrant_names', coalesce((
			select jsonb_agg(p.display_name order by e.seed nulls last, p.display_name, p.id)
			from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			join public.tbl_players p on p.id = coalesce(x.solo_player_id, x.id)
			where e.competition_id = p_tournament_id and e.status <> 'withdrawn'
		), '[]'::jsonb))
		-- Each name's player, in the same order (24 Nov), for the link to their
		-- profile. Beside the names rather than in place of them, so a page or
		-- the designer text that reads entrant_names is unchanged.
		|| jsonb_build_object('entrant_ids', coalesce((
			select jsonb_agg(p.id order by e.seed nulls last, p.display_name, p.id)
			from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			join public.tbl_players p on p.id = coalesce(x.solo_player_id, x.id)
			where e.competition_id = p_tournament_id and e.status <> 'withdrawn'
		), '[]'::jsonb))
		-- Each name's status and picture, in the same order (24 Nov), so the
		-- page can list Confirmed and Interested apart, with faces.
		|| jsonb_build_object('entrant_statuses', coalesce((
			select jsonb_agg(e.status order by e.seed nulls last, p.display_name, p.id)
			from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			join public.tbl_players p on p.id = coalesce(x.solo_player_id, x.id)
			where e.competition_id = p_tournament_id and e.status <> 'withdrawn'
		), '[]'::jsonb))
		|| jsonb_build_object('entrant_avatars', coalesce((
			select jsonb_agg(p.avatar_path order by e.seed nulls last, p.display_name, p.id)
			from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			join public.tbl_players p on p.id = coalesce(x.solo_player_id, x.id)
			where e.competition_id = p_tournament_id and e.status <> 'withdrawn'
		), '[]'::jsonb));
	end if;

	-- The draw, with whatever has been decided. Opt-in. Scores come from
	-- tdc_tournament_draw, which reads through tdc_match_score, so a TD's
	-- hand-set result appears here the same as a counted one.
	if p_include_draw then
		v_out := v_out || jsonb_build_object('draw', coalesce((
			select jsonb_agg(jsonb_build_object(
				'bracket', d.bracket,
				'round', d.round,
				'position', d."position",
				'home', d.home_name,
				'away', d.away_name,
				-- Each side's player (24 Nov), for the link to their profile.
				'home_player_id', d.home_player_id,
				'away_player_id', d.away_player_id,
				-- Each side's picture (24 Nov), as the entrants have theirs.
				'home_avatar', d.home_avatar,
				'away_avatar', d.away_avatar,
				'home_frames', d.home_frames,
				'away_frames', d.away_frames,
				-- Resolved to a name here: the draw returns an entrant id, and
				-- an id has no business in something a stranger reads.
				'winner', case
					when d.winner_entrant_id is null then null
					when d.winner_entrant_id = d.home_entrant_id then d.home_name
					when d.winner_entrant_id = d.away_entrant_id then d.away_name
				end,
				'match_status', d.match_status,
				-- So a poster generated mid-tournament can mark a result that
				-- has not been published as not yet official, rather than
				-- presenting it as settled.
				'published', d.published,
				-- A hand-set result is shown as one. The TD's score advances
				-- the bracket either way, and disguising it would be worse.
				'set_by_hand', d.overridden)
				order by d.bracket, d.round, d."position")
			from public.tdc_tournament_draw(p_tournament_id) d
		), '[]'::jsonb));
	end if;

	return v_out;
end;
$function$;

-- The rows there are, after the functions (the copy back to the old table runs
-- on each change and reads a round's rules whole): what differs from the
-- tournament's rules today is the round's own; nothing differing, no row.
update public.tbl_round_rules r
set rules = coalesce((
		select jsonb_object_agg(e.key, e.value)
		from jsonb_each(r.rules) e
		where (private.tdc_rules_for_round(st.competition_id, '-', -1) -> e.key) is distinct from e.value
	), '{}'::jsonb)
from public.tbl_stages st
where st.id = r.stage_id;

delete from public.tbl_round_rules where rules = '{}'::jsonb;

comment on column public.tbl_round_rules.rules is
	'The round''s own rules: only the keys that differ from its tournament''s, laid over them by private.tdc_rules_for_round.';
