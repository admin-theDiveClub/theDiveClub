-- Ruleset version 4 (3 Dec 2026). Competitions redesign, step 2:
-- docs/design/competitions.md §1.1 and §5, decisions 9 and 18.
--
-- UV, 3 Dec: other sports will build on this, chosen as a tree, "Sports >
-- Cue Sports > Discipline > Format > etc.". Version 4 puts the sport at the
-- top of the ruleset:
--
--   - sport: new, 'cue_sports' the only value for now. Asked first; each
--     sport has its own list of keys, so a new sport is a new list.
--   - team_size: gone. Players a side is now the competition's side_size,
--     frozen onto the match as its own column (20261203083448).
--   - every key type-checked. Version 3 never type-checked the version 1
--     keys (STATUS §6, now folded into the design): the switches must be
--     true or false, the numbers whole and within what the settings page
--     offers.
--   - a rotation table is checked for its own shape, 2 to 10 rows. Whether
--     it fits the match's side_size is checked where a match is made.
--
-- Versions 1 and 2 are no longer accepted: no match is frozen at either
-- (checked on production 3 Dec: all 205 matches, and every league,
-- tournament and round ruleset, are version 3). Version 3 is unchanged, word
-- for word, for the 205 matches frozen under it.
--
-- Nothing makes a version 4 ruleset yet. The create functions and
-- TDCMatchDef move to it together in step 4, so the pages never send one
-- to a database that does not know it.
--
-- Patched from the definition as of 20261015150000, extracted from a freshly
-- reset local database on 3 Dec and diffed against it.

CREATE OR REPLACE FUNCTION private.tdc_check_match_rules(p_rules jsonb)
 RETURNS void
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
	-- Version 1, exactly as it shipped on 15 October. No match is frozen at
	-- version 1 or 2 any more (checked on production 3 Dec 2026), so neither
	-- is accepted on its own (docs/design/competitions.md §5, decision 9).
	-- Both lists stay, word for word, as the parts version 3 is built from.
	v_v1 text[] := array[
		'version', 'discipline', 'win_condition_type', 'win_condition_target',
		'track_breaks', 'break_determination', 'break_finish_enabled',
		'draws_allowed', 'tiebreak_method', 'on_time_expiry',
		'max_match_minutes', 'golden_break_enabled', 'reverse_break_finish_enabled',
		'break_finish_requires_breaker', 'shot_clock_enabled', 'shot_clock_seconds',
		'shot_clock_first_shot_seconds', 'extensions_per_player', 'extension_seconds',
		'referee_required', 'score_entry_mode', 'approval_mode', 'dispute_window_hours'
	];
	-- Version 2 adds the two settings team play needs. A new list rather than
	-- an edit to the one above, which is what the 15 October note said a later
	-- version would do — and it has to be, because the match page reads a
	-- match's stored ruleset and sends it straight back when a setting is
	-- changed. Adding a required key to version 1 would have failed every
	-- match played so far, the first time anybody touched its settings.
	v_v2 text[] := v_v1 || array['lineup_cutoff_hours', 'strict_frame_order'];
	-- Version 3 (23 Oct): a team night is sessions. Frozen like the others.
	v_v3 text[] := v_v2 || array['team_size', 'rotation'];
	-- Version 4 (3 Dec 2026, docs/design/competitions.md §1.1 and §5): the
	-- sport first, then that sport's own keys. Cue sports' are version 3's
	-- without team_size, which is now the competition's and the match's
	-- side_size. A new sport is a new list here and checks of its own; cue
	-- sports' are not changed by it.
	v_v4_cue_sports text[] := array_remove(v_v3, 'team_size') || array['sport'];
	v_version4 boolean;

	v_required text[];
	v_missing  text[];
	v_extra    text[];

	v_n   integer;
	v_s   integer;
	v_row jsonb;
	v_pairs boolean;

	v_bad text[];
	v_key text;
	v_min integer;
	v_max integer;
begin
	if p_rules is null or jsonb_typeof(p_rules) <> 'object' then
		raise exception 'TDC (Error): the ruleset must be a json object.';
	end if;

	v_version4 := coalesce(p_rules->>'version' = '4', false);

	if v_version4 then
		if jsonb_typeof(p_rules->'version') <> 'number' then
			raise exception 'TDC (Error): the ruleset version must be the number 4.';
		end if;
		if not (p_rules ? 'sport') then
			raise exception 'TDC (Error): the ruleset is missing sport.';
		end if;
		v_required := case p_rules->>'sport'
			when 'cue_sports' then v_v4_cue_sports
		end;
		if v_required is null then
			raise exception 'TDC (Error): unknown sport "%".', p_rules->>'sport';
		end if;
	else
		v_required := case p_rules->>'version'
			when '3' then v_v3
		end;
	end if;

	if v_required is null then
		raise exception 'TDC (Error): unknown ruleset version "%".', p_rules->>'version';
	end if;

	select array_agg(k) into v_missing from unnest(v_required) k where not (p_rules ? k);
	if v_missing is not null then
		raise exception 'TDC (Error): the ruleset is missing %.', array_to_string(v_missing, ', ');
	end if;

	select array_agg(k) into v_extra
	from (select k from jsonb_object_keys(p_rules) k) s
	where k <> all (v_required);
	if v_extra is not null then
		raise exception 'TDC (Error): the ruleset has unknown setting(s) %.', array_to_string(v_extra, ', ');
	end if;

	if p_rules->>'discipline' not in ('8ball', '9ball', '10ball', 'blackball') then
		raise exception 'TDC (Error): unknown discipline "%".', p_rules->>'discipline'; end if;
	-- free_play is the new one: a running score with nothing to reach.
	if p_rules->>'win_condition_type' not in ('race_to', 'best_of', 'fixed_frames', 'timed', 'free_play') then
		raise exception 'TDC (Error): unknown win condition "%".', p_rules->>'win_condition_type'; end if;
	if p_rules->>'break_determination' not in
		('alternate', 'winner_breaks', 'loser_breaks', 'lag_each_frame', 'by_schedule') then
		raise exception 'TDC (Error): unknown break rule "%".', p_rules->>'break_determination'; end if;
	if p_rules->>'tiebreak_method' not in ('sudden_death_frame', 'decider_on_lag', 'coordinator_decision') then
		raise exception 'TDC (Error): unknown tiebreak method "%".', p_rules->>'tiebreak_method'; end if;
	if p_rules->>'on_time_expiry' not in ('stop_immediately', 'finish_current_frame') then
		raise exception 'TDC (Error): unknown time expiry rule "%".', p_rules->>'on_time_expiry'; end if;
	if p_rules->>'score_entry_mode' not in ('td_only', 'referee', 'scorer', 'players') then
		raise exception 'TDC (Error): unknown score entry mode "%".', p_rules->>'score_entry_mode'; end if;
	if p_rules->>'approval_mode' not in ('none', 'dispute_window', 'coordinator_approval', 'both') then
		raise exception 'TDC (Error): unknown approval mode "%".', p_rules->>'approval_mode'; end if;

	-- Version 4 type-checks every key, which version 3 did not (23 were
	-- unchecked). The enumerated ones are checked by their lists above, which
	-- only text can match; the two version 2 settings just below. Here the
	-- switches must be true or false, and the numbers whole and within what
	-- the settings page offers (TDCMatchDef). Version 3 stays as it was, for
	-- the matches frozen under it.
	if v_version4 then
		select array_agg(k order by k) into v_bad
		from unnest(array['track_breaks', 'break_finish_enabled', 'draws_allowed',
			'golden_break_enabled', 'reverse_break_finish_enabled',
			'break_finish_requires_breaker', 'shot_clock_enabled', 'referee_required']) k
		where jsonb_typeof(p_rules->k) <> 'boolean';
		if v_bad is not null then
			raise exception 'TDC (Error): % must be true or false.', array_to_string(v_bad, ', ');
		end if;

		for v_key, v_min, v_max in
			select * from (values
				('win_condition_target',          1,  50),
				('max_match_minutes',             0, 600),
				('shot_clock_seconds',           10, 120),
				('shot_clock_first_shot_seconds', 10, 180),
				('extensions_per_player',         0,  10),
				('extension_seconds',             5, 120),
				('dispute_window_hours',          0, 336)
			) t(k, lo, hi)
		loop
			if jsonb_typeof(p_rules->v_key) <> 'number'
				or (p_rules->>v_key)::numeric <> floor((p_rules->>v_key)::numeric)
				or (p_rules->>v_key)::numeric not between v_min and v_max then
				raise exception 'TDC (Error): % must be a whole number from % to %.', v_key, v_min, v_max;
			end if;
		end loop;
	end if;

	-- The two version 2 settings are type-checked, which the version 1 keys
	-- never were. The design note calls this jsonb quietly becoming an
	-- unvalidated config format the heaviest standing risk in the system; the
	-- older keys are a job of their own (docs/STATUS.md), but new ones should
	-- not be added to the pile.
	if p_rules ? 'strict_frame_order'
		and jsonb_typeof(p_rules->'strict_frame_order') <> 'boolean' then
		raise exception 'TDC (Error): strict_frame_order must be true or false.';
	end if;

	if p_rules ? 'lineup_cutoff_hours' then
		if jsonb_typeof(p_rules->'lineup_cutoff_hours') <> 'number'
			or (p_rules->>'lineup_cutoff_hours')::numeric <> floor((p_rules->>'lineup_cutoff_hours')::numeric)
			or (p_rules->>'lineup_cutoff_hours')::numeric < 0
			or (p_rules->>'lineup_cutoff_hours')::numeric > 336 then
			raise exception 'TDC (Error): lineup_cutoff_hours must be a whole number of hours from 0 to 336.';
		end if;
	end if;

	-- Version 3. 0 means the league does not play in sessions. 1 is a
	-- singles league (UV, 24 Oct; built 19 Nov): each player their own team
	-- of one, each night a singles match, so it has no sessions either.
	if p_rules ? 'team_size' then
		if jsonb_typeof(p_rules->'team_size') <> 'number'
			or (p_rules->>'team_size')::numeric <> floor((p_rules->>'team_size')::numeric)
			or (p_rules->>'team_size')::numeric not between 0 and 10 then
			raise exception 'TDC (Error): team_size must be 0 (no sessions), 1 (singles) or a whole number from 2 to 10.';
		end if;
	end if;

	-- Null is the cyclic shift. Anything else is the LD's table, one row per
	-- session, in one of two forms. A row of numbers names the away position
	-- that meets home positions 1, 2, 3 … (23 Oct). A row of pairs names both,
	-- [home, away], in the order the frames are played (16 Nov, UV: a card
	-- that follows the league's paper scoresheet). Each row must use every
	-- home and every away position once — design rule 1, a player may not
	-- play twice in a session — and session 1 is the captains' own order. A
	-- pairing repeated across sessions is allowed (UV, 23 Oct): the settings
	-- page warns about it, the database does not refuse it.
	if p_rules ? 'rotation' and jsonb_typeof(p_rules->'rotation') <> 'null' then
		-- Version 4 has no team_size: the table's own size is the number of
		-- players a side, 2 to 10. That it matches the match's side_size is
		-- checked where the match is made.
		if v_version4 then
			if jsonb_typeof(p_rules->'rotation') <> 'array'
				or jsonb_array_length(p_rules->'rotation') not between 2 and 10 then
				raise exception 'TDC (Error): the rotation table must have one row for each session, from 2 to 10.';
			end if;
			v_n := jsonb_array_length(p_rules->'rotation');
		else
			v_n := private.tdc_team_size(p_rules);
		end if;

		if v_n = 0 then
			raise exception 'TDC (Error): a rotation table needs a team size.';
		end if;

		if v_n = 1 then
			raise exception 'TDC (Error): a singles league has no rotation table.';
		end if;

		if jsonb_typeof(p_rules->'rotation') <> 'array'
			or jsonb_array_length(p_rules->'rotation') <> v_n then
			raise exception 'TDC (Error): the rotation table must have one row for each of the % sessions.', v_n;
		end if;

		for v_s in 0 .. v_n - 1 loop
			v_row := p_rules->'rotation'->v_s;

			-- All numbers, or all [home, away] pairs of numbers: never a mix.
			if jsonb_typeof(v_row) <> 'array' or jsonb_array_length(v_row) <> v_n
				or (exists (select 1 from jsonb_array_elements(v_row) e where jsonb_typeof(e) <> 'number')
					and exists (select 1 from jsonb_array_elements(v_row) e
						where jsonb_typeof(e) <> 'array' or jsonb_array_length(e) <> 2
							or jsonb_typeof(e->0) <> 'number' or jsonb_typeof(e->1) <> 'number')) then
				if jsonb_typeof(v_row) = 'array' and jsonb_typeof(v_row->0) = 'array' then
					raise exception 'TDC (Error): session % of the rotation table must name % pairs of home and away positions.', v_s + 1, v_n;
				end if;
				raise exception 'TDC (Error): session % of the rotation table must name % away positions.', v_s + 1, v_n;
			end if;

			v_pairs := jsonb_typeof(v_row->0) = 'array';

			if (select array_agg(x order by x) from (
					select case when v_pairs then (e->>1)::numeric else (e #>> '{}')::numeric end as x
					from jsonb_array_elements(v_row) e) a)
				<> (select array_agg(g::numeric order by g) from generate_series(1, v_n) g) then
				raise exception 'TDC (Error): in session % of the rotation table, every away player must play exactly once.', v_s + 1;
			end if;

			if v_pairs and (select array_agg((e->>0)::numeric order by (e->>0)::numeric) from jsonb_array_elements(v_row) e)
				<> (select array_agg(g::numeric order by g) from generate_series(1, v_n) g) then
				raise exception 'TDC (Error): in session % of the rotation table, every home player must play exactly once.', v_s + 1;
			end if;

			if v_s = 0 and exists (
				select 1 from jsonb_array_elements(v_row) with ordinality t(e, o)
				where case when v_pairs
					then (e->>0)::numeric <> o or (e->>1)::numeric <> o
					else (e #>> '{}')::numeric <> o end
			) then
				raise exception 'TDC (Error): session 1 of the rotation table is the captains'' own order — H1 v A1, H2 v A2 and so on.';
			end if;
		end loop;
	end if;
end;
$function$;
