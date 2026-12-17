-- Every new match is frozen as ruleset version 4, and snooker, padel and
-- soccer join cue sports (17 Dec 2026). docs/design/competitions.md §1.1
-- and §5; docs/systems/matches.md, "The ruleset".
--
-- UV, 17 Dec: the sport on every new match, so other sports can follow, and
-- the work fixed to work as intended rather than patched.
--
-- Version 4 is version 3 with the sport and without team_size. A match's
-- players a side are its own columns, side_size and play, and every reader of
-- a match's team size now reads them (private.tdc_match_team_size). Proved on
-- production first (read only, 17 Dec): for all 245 matches the team size
-- from the columns equals the one frozen in the rules, so version 3 matches
-- read the same way and are not rewritten.
--
--   - Every writer builds version 4: the series' rules carry the sport and
--     version 4 (every series is version 4 already), so a league's and a
--     tournament's rules are read from them as they are. A page's version 3
--     is converted where a match is made (private.tdc_rules_v4), and a match
--     keeps its own sport whatever is sent.
--   - A league's rules are version 4 with the team size beside them, which
--     is the competition's, not a match setting (private.tdc_check_league_rules).
--   - The session helpers take the team size; tdc_match_shape reads the
--     season's.
--   - A guard on tbl_matches checks, and never converts: a new match is
--     version 4, its sport never changes, its rules pass, and a rotation
--     table fits its players a side.
--   - Snooker, padel and soccer: the same settings as cue sports, each with
--     its own disciplines, and pool's break-and-finish switches off.
--   - Version 4's target is 0 to 100, where it was 1 to 50: a frame-by-frame
--     team match of eight a side plays 64 frames.
--
-- Patched from the definitions of a freshly reset local database (17 Dec,
-- through 20261217073147), each replacement counted.

-- ─── Three more sports ───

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
	-- Snooker, padel and soccer (17 Dec) keep the same settings, so every page
	-- and every reader handles each sport alike. What differs is checked
	-- below: each sport's disciplines, and pool's break-and-finish switches,
	-- which are off in the others.
	v_disciplines text[];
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
			when 'snooker' then v_v4_cue_sports
			when 'padel' then v_v4_cue_sports
			when 'soccer' then v_v4_cue_sports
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

	-- Each sport's own, as TDCMatchDef.SPORTS lists them. Version 3 is cue
	-- sports' alone.
	v_disciplines := case coalesce(p_rules->>'sport', 'cue_sports')
		when 'cue_sports' then array['8ball', '9ball', '10ball', 'blackball']
		when 'snooker' then array['snooker', 'ten_red', 'six_red']
		when 'padel' then array['padel']
		when 'soccer' then array['ea_fc', 'efootball']
	end;
	if not coalesce(p_rules->>'discipline' = any (v_disciplines), false) then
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
				-- 0 is no target, as a match's own card offers; 100 is ten a side,
				-- everybody against everybody (private.tdc_every_frame_rules).
				('win_condition_target',          0, 100),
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

	-- Break and finish, golden breaks and reverse break and finish are pool's.
	if v_version4 and p_rules->>'sport' <> 'cue_sports'
		and ((p_rules->>'break_finish_enabled')::boolean or (p_rules->>'golden_break_enabled')::boolean
			or (p_rules->>'reverse_break_finish_enabled')::boolean) then
		raise exception 'TDC (Error): break and finish is pool''s: it is off in %.', p_rules->>'sport';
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
-- A ruleset as version 4. Version 3 is cue sports' alone; version 4 keeps
-- its sport and leaves out a league's team size, which a match never holds.
-- Anything else is given back as it is, for the check to refuse.
CREATE OR REPLACE FUNCTION private.tdc_rules_v4(p_rules jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
	select case
		when p_rules->>'version' = '3' and not (p_rules ? 'sport')
			then (p_rules - 'team_size' - 'version') || '{"version": 4, "sport": "cue_sports"}'::jsonb
		when p_rules->>'version' = '4' then p_rules - 'team_size'
		else p_rules
	end;
$function$;
-- ─── A league's rules and a tournament's, as version 4 ───
-- The series' rules are version 4 and carry the sport; a league season's are
-- read with its team size beside them, which is not a match setting.
CREATE OR REPLACE FUNCTION private.tdc_rules_for_league_season(p_league_season_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select l.rules || s.rules || jsonb_build_object('team_size', s.side_size)
	from public.tbl_competitions s
	join public.tbl_series l on l.id = s.series_id
	where s.id = p_league_season_id
		and l.called = 'league';
$function$;
CREATE OR REPLACE FUNCTION private.tdc_check_league_rules(p_rules jsonb)
 RETURNS void
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
	-- Version 4 holds the team size beside the match settings, as a league's
	-- rules are read (private.tdc_rules_for_league_season)
	if p_rules->>'version' = '4' then
		perform private.tdc_check_match_rules(p_rules - 'team_size');
		if p_rules ? 'team_size' and (jsonb_typeof(p_rules->'team_size') <> 'number'
			or (p_rules->>'team_size')::numeric <> floor((p_rules->>'team_size')::numeric)
			or (p_rules->>'team_size')::numeric not between 1 and 10) then
			raise exception 'TDC (Error): team_size must be 1 (singles) or a whole number from 2 to 10.';
		end if;
		if jsonb_typeof(p_rules->'rotation') = 'array'
			and jsonb_array_length(p_rules->'rotation') <> private.tdc_team_size(p_rules) then
			raise exception 'TDC (Error): the rotation table must have one row for each of the % sessions.', private.tdc_team_size(p_rules);
		end if;
	else
		perform private.tdc_check_match_rules(p_rules);
	end if;

	-- 1 is singles (19 Nov). 0 stays for singles matches and tournaments.
	if private.tdc_team_size(p_rules) < 1 then
		raise exception 'A league needs a team size: 1 for singles, or 2 to 10 players a side in each session.';
	end if;
end;
$function$;
CREATE OR REPLACE FUNCTION private.tdc_mirror_back_league(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	s       public.tbl_series;
	v_rules jsonb;
begin
	select * into s from public.tbl_series where id = p_id;
	if s.id is null then
		delete from public.tbl_leagues where id = p_id;
		return;
	end if;
	if s.called is distinct from 'league' then
		return;
	end if;
	v_rules := s.rules || jsonb_build_object('team_size', s.side_size);

	update public.tbl_leagues o
	set created_at = s.created_at, created_by = s.created_by, venue_id = s.venue_id, name = s.name,
		rules = v_rules, picture_path = s.picture_path, short_code = s.short_code, short_code_by = s.short_code_by,
		next_match_number = s.next_match_number, document_path = s.document_path,
		show_generated_rules = s.show_generated_rules
	where o.id = p_id;

	if not found then
		insert into public.tbl_leagues (id, created_at, created_by, venue_id, name, rules, picture_path,
			short_code, short_code_by, next_match_number, document_path, show_generated_rules)
		values (s.id, s.created_at, s.created_by, s.venue_id, s.name, v_rules, s.picture_path,
			s.short_code, s.short_code_by, s.next_match_number, s.document_path, s.show_generated_rules);
	end if;
end;
$function$;
CREATE OR REPLACE FUNCTION private.tdc_rules_for_league_fixture(p_fixture_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- The season's rules with the night's own laid over them, as a match
	-- holds them: version 4, the team size in its columns. A night never
	-- changes the sport, the rules' version or the team size.
	select (private.tdc_rules_for_league_season(st.competition_id) - 'team_size')
		|| (st.rules - 'sport' - 'version' - 'team_size')
	from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	where f.id = p_fixture_id;
$function$;
CREATE OR REPLACE FUNCTION public.tdc_open_league_night_draw(p_league_season_id uuid, p_round integer, p_player_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_c     public.tbl_competitions%rowtype;
	v_me    uuid;
	v_stage public.tbl_stages%rowtype;
	v_prev  public.tbl_stages%rowtype;
	v_t     uuid;
	v_r     public.tbl_tournaments;
	v_e     record;
	v_p     uuid;
	v_sid   uuid;
begin
	select * into v_c from public.tbl_competitions c
	where c.id = p_league_season_id and private.tdc_is_league_season(c.id);

	if v_c.id is null then
		raise exception 'TDC (Error): league season % not found.', p_league_season_id;
	end if;

	if not coalesce(private.tdc_can_run_league(p_league_season_id), false) then
		raise exception 'Only the people running this league can make a night''s draw.';
	end if;

	if coalesce(v_c.schedule ->> 'format', 'fixed') <> 'tournaments' then
		raise exception 'TDC (Error): this season''s nights are not tournaments.';
	end if;

	if p_round is null or p_round < 1 then
		raise exception 'TDC (Error): a night needs a number of 1 or more.';
	end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): no player profile for this account.';
	end if;

	-- The night: a stage of the season, made here when it is new
	v_sid := private.tdc_league_night(p_league_season_id, p_round);
	select * into v_stage from public.tbl_stages where id = v_sid;
	if v_stage.starts_at is null then
		update public.tbl_stages set starts_at = now() where id = v_stage.id
		returning * into v_stage;
	end if;

	select d.id into v_t from public.tbl_competitions d where d.night_stage_id = v_stage.id;

	if v_t is null then
		-- The format of the season's last night with a draw
		select ds.* into v_prev
		from public.tbl_stages ns
		join public.tbl_competitions d on d.night_stage_id = ns.id
		join public.tbl_stages ds on ds.competition_id = d.id and ds.position = 1
		where ns.competition_id = p_league_season_id
		order by ns.position desc
		limit 1;

		v_r.created_by     := (select auth.uid());
		v_r.venue_id       := v_c.venue_id;
		v_r.name           := left((select l.name from public.tbl_series l where l.id = v_c.series_id), 100)
			|| ' · Night ' || p_round;
		v_r.format         := coalesce(v_prev.format, 'single_elimination');
		v_r.format_options := coalesce(v_prev.format_options, '{}'::jsonb);
		v_r.third_place    := coalesce(v_prev.third_place, false);
		v_r.progression    := coalesce(v_prev.progression, 'automatic');
		-- The season's rules with the night's own laid over them, as a league
		-- match's are (private.tdc_rules_for_league_fixture)
		v_r.rules          := (private.tdc_rules_for_league_season(p_league_season_id) - 'team_size')
			|| (v_stage.rules - 'sport' - 'version' - 'team_size');
		v_r.starts_at      := v_stage.starts_at;
		v_r.entry_mode     := 'td_only';
		v_r.create_matches := 'manual';
		v_r.is_listed      := false;
		perform private.tdc_check_match_rules(v_r.rules);
		v_t := private.tdc_put_tournament(v_r);

		update public.tbl_competitions set night_stage_id = v_stage.id where id = v_t;

		-- Played where the league is (as a series' next tournament takes the
		-- venues of the one before): the trigger on tbl_competition_venues
		-- copies them to the tournament's own list and its tables follow
		insert into public.tbl_competition_venues (competition_id, venue_id, position, created_by)
		select v_t, cv.venue_id, cv.position, (select auth.uid())
		from public.tbl_competition_venues cv
		where cv.competition_id = p_league_season_id;
	end if;

	-- Whoever opens it runs it (anybody running the league may)
	insert into public.tbl_competition_roles (created_by, tournament_id, competition_id, player_id, role)
	select (select auth.uid()), v_t, v_t, v_me, 'director'
	where not exists (select 1 from public.tbl_competition_roles r
		where r.competition_id = v_t and r.player_id = v_me);

	if p_player_ids is not null then
		if private.tdc_tournament_play_started(v_t) then
			raise exception 'The night is under way: change who plays on the draw''s own page.';
		end if;

		if exists (select 1 from unnest(p_player_ids) x
			where x is null or not exists (select 1 from private.tdc_season_entrants(p_league_season_id) e
				where e.player_id = x and e.status = 'active')) then
			raise exception 'Somebody marked as here is not playing in this league.';
		end if;

		-- Those no longer here come off first, so a full draw has room
		for v_e in
			select en.id from private.v_tournament_entrants en
			where en.tournament_id = v_t and en.status <> 'withdrawn'
				and not (en.player_id = any (p_player_ids))
		loop
			perform public.tdc_remove_entrant(v_e.id);
		end loop;

		for v_p in select distinct x from unnest(p_player_ids) x loop
			select en.id, en.status into v_e from private.v_tournament_entrants en
			where en.tournament_id = v_t and en.player_id = v_p;
			if not found then
				perform public.tdc_add_entrant(v_t, v_p, 'confirmed');
			elsif v_e.status <> 'confirmed' then
				perform public.tdc_set_entrant(v_e.id, 'confirmed');
			end if;
		end loop;
	end if;

	return v_t;
end;
$function$;
CREATE OR REPLACE FUNCTION private.tdc_rules_for_round(p_tournament_id uuid, p_bracket text, p_round integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- The tournament's rules, then the round's own laid over them key by key
	-- (8 Dec: the round's row holds only what differs). No such round, or a
	-- round with none of its own: the tournament's.
	-- Teams playing as individuals: the win condition is the team size's
	-- (20261213150000).
	select case when t.play = 'frame_by_frame' then private.tdc_every_frame_rules(x.rules, t.side_size) else x.rules end
	from public.tbl_competitions t
	join public.tbl_series sr on sr.id = t.series_id
	-- Version 4, as a match holds them: the series' carry the sport.
	cross join lateral (select sr.rules || t.rules
		|| coalesce((select r.rules
			  from public.tbl_round_rules r
			  join public.tbl_stages st on st.id = r.stage_id
			  where st.competition_id = p_tournament_id
				and st.position = 1
				and r.bracket = p_bracket
				and r.round = p_round), '{}'::jsonb)
		as rules) x
	where t.id = p_tournament_id
		and sr.called = 'tournament';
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
		-- never its version or a team size; the sport is the series'.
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
CREATE OR REPLACE FUNCTION private.tdc_every_frame_rules(p_rules jsonb, p_size integer)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
	select p_rules || jsonb_build_object('rotation', null,
		'win_condition_type', 'fixed_frames', 'win_condition_target', p_size * p_size, 'max_match_minutes', 0,
		'lineup_cutoff_hours', 0, 'strict_frame_order', false);
$function$;
CREATE OR REPLACE FUNCTION private.tdc_social_team_rules(p_rules jsonb, p_size integer)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
	select p_rules || jsonb_build_object('rotation', null,
		'win_condition_type', 'fixed_frames', 'win_condition_target', p_size * p_size,
		'lineup_cutoff_hours', 0, 'strict_frame_order', false, 'approval_mode', 'none');
$function$;
-- A change of team size is the competition's columns', not a rule a match
-- follows (private.tdc_match_shape)
CREATE OR REPLACE FUNCTION private.tdc_rules_changed(p_old jsonb, p_new jsonb)
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
	select coalesce(array_agg(k order by k), '{}'::text[])
	from (
		select jsonb_object_keys(coalesce(p_old, '{}'::jsonb)) as k
		union
		select jsonb_object_keys(coalesce(p_new, '{}'::jsonb))
	) keys
	where k not in ('version', 'sport', 'team_size')
		and (coalesce(p_old, '{}'::jsonb) -> k) is distinct from (coalesce(p_new, '{}'::jsonb) -> k);
$function$;
-- ─── A match's team size, from its columns ───
-- What version 3 kept in team_size: a frame-by-frame match's players a side,
-- 1 for a singles league's match (each player a team of one), otherwise 0.
create function private.tdc_match_team_size(p_match public.tbl_matches)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
	select case
		when p_match.play = 'frame_by_frame' then coalesce(p_match.side_size, 0)::integer
		when private.tdc_is_league_season(p_match.competition_id) then 1
		else 0
	end;
$$;
revoke all on function private.tdc_match_team_size(public.tbl_matches) from public, anon, authenticated;

CREATE FUNCTION private.tdc_frame_session(p_size integer, p_slot integer)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
	select case
		when p_slot is null then null
		when coalesce(p_size, 0) < 1 then 1
		else ((p_slot - 1) / p_size) + 1
	end;
$function$;
CREATE FUNCTION private.tdc_rotation_away(p_rules jsonb, p_size integer, p_session integer, p_home integer)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
	select case
		when t.n < 1
			or p_session is null or p_session not between 1 and t.n
			or p_home is null or p_home not between 1 and t.n
			then null
		-- The LD's own table written as pairs in frame order (16 Nov): the
		-- away position paired with this home position in that session.
		when jsonb_typeof(p_rules->'rotation'->(p_session - 1)->0) = 'array'
			then (select (e->>1)::integer
				from jsonb_array_elements(p_rules->'rotation'->(p_session - 1)) e
				where (e->>0)::integer = p_home
				limit 1)
		-- The LD's own table.
		when jsonb_typeof(p_rules->'rotation') = 'array'
			then (p_rules->'rotation'->(p_session - 1)->>(p_home - 1))::integer
		-- The cyclic shift: the away column moves up one each session.
		else ((p_home - 1 + p_session - 1) % t.n) + 1
	end
	from (select coalesce(p_size, 0) as n) t;
$function$;
CREATE FUNCTION private.tdc_frame_position(p_rules jsonb, p_size integer, p_slot integer, p_side text)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
	select case
		when p_slot is null then null
		-- No sessions: the slot is the position, and slot n meets slot n.
		when t.n < 1 then p_slot
		-- A table written as pairs names both positions of each frame, in the
		-- order they are played (16 Nov): frame j of a session is its pair j.
		-- (p_slot >= 1: a negative index would count from the end of the row.)
		when p_slot >= 1
			and jsonb_typeof(p_rules->'rotation'->((p_slot - 1) / t.n)->((p_slot - 1) % t.n)) = 'array'
			then (p_rules->'rotation'->((p_slot - 1) / t.n)->((p_slot - 1) % t.n)
				->>(case when p_side = 'home' then 0 else 1 end))::integer
		when p_side = 'home' then ((p_slot - 1) % t.n) + 1
		else private.tdc_rotation_away(p_rules, t.n, ((p_slot - 1) / t.n) + 1, ((p_slot - 1) % t.n) + 1)
	end
	from (select coalesce(p_size, 0) as n) t;
$function$;
revoke all on function private.tdc_frame_session(integer, integer) from public, anon, authenticated;
revoke all on function private.tdc_rotation_away(jsonb, integer, integer, integer) from public, anon, authenticated;
revoke all on function private.tdc_frame_position(jsonb, integer, integer, text) from public, anon, authenticated;

CREATE FUNCTION private.tdc_match_shape(p_match_id uuid, OUT side_size smallint, OUT play text)
 RETURNS record
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- A league's match takes its season's team size; any other keeps its own
	select case when private.tdc_is_league_season(m.competition_id)
			then greatest(s.n, 1)::smallint else m.side_size end,
		case when not private.tdc_is_league_season(m.competition_id) then m.play
			when s.n > 1 then 'frame_by_frame' else 'singles' end
	from public.tbl_matches m
	cross join lateral (select private.tdc_team_size(private.tdc_rules_for_league_season(m.competition_id)) as n) s
	where m.id = p_match_id;
$function$;
revoke all on function private.tdc_match_shape(uuid) from public, anon, authenticated;

-- ─── Every reader of a match's team size reads its columns ───

CREATE OR REPLACE FUNCTION private.tdc_fill_lineup(p_match_id uuid, p_side text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_m    public.tbl_matches%rowtype;
	v_team uuid;
begin
	-- A side's lineup as its team stands: its players in order, the first
	-- team-size of them playing and the rest reserves. Never a locked one.
	select * into v_m from public.tbl_matches where id = p_match_id;
	v_team := case p_side when 'home' then v_m.home_team_id else v_m.away_team_id end;
	if exists (select 1 from public.tbl_league_match_sides where match_id = p_match_id and side = p_side and locked_at is not null) then
		return;
	end if;
	delete from public.tbl_league_match_order where match_id = p_match_id and side = p_side;
	delete from public.tbl_league_match_squad where match_id = p_match_id and side = p_side;
	insert into public.tbl_league_match_squad (added_by, match_id, side, player_id)
	select (select auth.uid()), p_match_id, p_side, m.player_id
	from public.tbl_members m where m.entity_id = v_team and coalesce(m.status, 'active') = 'active';
	insert into public.tbl_league_match_order (set_by, match_id, side, lineup_slot, player_id)
	select (select auth.uid()), p_match_id, p_side, x.n, x.player_id
	from (select m.player_id, row_number() over (order by m.seat nulls last, m.created_at) as n
		from public.tbl_members m where m.entity_id = v_team and coalesce(m.status, 'active') = 'active') x
	where x.n <= private.tdc_match_team_size(v_m);
end;
$function$;
CREATE OR REPLACE FUNCTION private.tdc_lineup_positions(p_match_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select case
		when private.tdc_match_team_size(m) > 0 then private.tdc_match_team_size(m)
		else private.tdc_lineup_slots(p_match_id)
	end
	from public.tbl_matches m where m.id = p_match_id;
$function$;
CREATE OR REPLACE FUNCTION private.tdc_lineup_slots(p_match_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select case
		when (select private.tdc_match_team_size(m) from public.tbl_matches m where m.id = p_match_id) > 0
			then (select private.tdc_match_team_size(m) * private.tdc_match_team_size(m)
				from public.tbl_matches m where m.id = p_match_id)
		else greatest(
		-- Never zero. A night with nobody marked present yet still has a
		-- first slot, and the slot guard reads this number to decide what
		-- exists — answering zero there is the same bug in another place.
		1,
		-- What the rules say, when they say anything countable.
		coalesce((
			select case m.rules->>'win_condition_type'
					when 'fixed_frames' then (m.rules->>'win_condition_target')::integer
					when 'best_of'      then (m.rules->>'win_condition_target')::integer
					when 'race_to'      then (m.rules->>'win_condition_target')::integer * 2 - 1
				end
			from public.tbl_matches m where m.id = p_match_id
		), 0),
		-- Whatever order has already been built, so nothing is ever lost.
		coalesce((
			select max(lineup_slot) from public.tbl_league_match_order
			where match_id = p_match_id
		), 0),
		-- A timed or free-play night still has an order: one slot per player
		-- on the fuller side.
		coalesce((
			select max(n) from (
				select count(*) as n from public.tbl_league_match_squad
				where match_id = p_match_id group by side
			) s
		), 0)
	) end;
$function$;
CREATE OR REPLACE FUNCTION private.tdc_materialise_lineup_frames(p_match_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_rules jsonb;
	v_size  integer;
	v_slots integer;
	v_slot  integer;
	v_home  uuid;
	v_away  uuid;
	v_no    integer := 0;
	v_id    uuid;
begin
	-- Both sides have to be in before anything is written.
	if (select count(*) from public.tbl_league_match_sides
		where match_id = p_match_id and locked_at is not null) < 2 then
		return 0;
	end if;

	-- Idempotent: a second lock, or a cutoff arriving after one, finds the
	-- frames already there and leaves them alone.
	if exists (select 1 from public.tbl_frames where match_id = p_match_id) then
		return 0;
	end if;

	select m.rules, private.tdc_match_team_size(m) into v_rules, v_size from public.tbl_matches m where m.id = p_match_id;
	v_slots := private.tdc_lineup_slots(p_match_id);

	for v_slot in 1 .. v_slots loop
		-- Who sits in each seat of this frame: the home position's player
		-- and the away position the rotation pairs it with.
		select player_id into v_home from public.tbl_league_match_order
		where match_id = p_match_id and side = 'home'
			and lineup_slot = private.tdc_frame_position(v_rules, v_size, v_slot, 'home');
		select player_id into v_away from public.tbl_league_match_order
		where match_id = p_match_id and side = 'away'
			and lineup_slot = private.tdc_frame_position(v_rules, v_size, v_slot, 'away');

		-- Neither side filled it: no frame. The slot vanishes.
		if v_home is null and v_away is null then
			continue;
		end if;

		v_no := v_no + 1;

		-- One side empty is still a frame to play: a reserve or a latecomer
		-- can be put in until the card is signed, and only then does an
		-- empty seat become a walkover (UV, 24 Oct; design §3).
		insert into public.tbl_frames (match_id, frame_no, lineup_slot, status)
		values (p_match_id, v_no, v_slot, 'pending')
		returning id into v_id;

		insert into public.tbl_frame_participants (frame_id, side, player_id)
		select v_id, x.side, x.player_id
		from (values ('home', v_home), ('away', v_away)) x(side, player_id)
		where x.player_id is not null;
	end loop;

	update public.tbl_matches
	set card_version = card_version + 1,
		status = case when status = 'scheduled' then 'in_progress' else status end,
		started_at = coalesce(started_at, now())
	where id = p_match_id;

	return v_no;
end;
$function$;
CREATE OR REPLACE FUNCTION public.tdc_match_card(p_match_id uuid)
 RETURNS TABLE(frame_id uuid, frame_no integer, lineup_slot integer, status text, home_player text, away_player text, break_side text, winner_side text, result_event text, session integer, home_position integer, away_position integer, home_player_id uuid, away_player_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select f.id, f.frame_no, f.lineup_slot, f.status,
		(select p.display_name from public.tbl_frame_participants fp
			join public.tbl_players p on p.id = fp.player_id
			where fp.frame_id = f.id and fp.side = 'home' limit 1),
		(select p.display_name from public.tbl_frame_participants fp
			join public.tbl_players p on p.id = fp.player_id
			where fp.frame_id = f.id and fp.side = 'away' limit 1),
		f.break_side, f.winner_side, f.result_event,
		private.tdc_frame_session(private.tdc_match_team_size(m), f.lineup_slot),
		private.tdc_frame_position(m.rules, private.tdc_match_team_size(m), f.lineup_slot, 'home'),
		private.tdc_frame_position(m.rules, private.tdc_match_team_size(m), f.lineup_slot, 'away'),
		(select fp.player_id from public.tbl_frame_participants fp
			where fp.frame_id = f.id and fp.side = 'home' limit 1),
		(select fp.player_id from public.tbl_frame_participants fp
			where fp.frame_id = f.id and fp.side = 'away' limit 1)
	from public.tbl_frames f
	join public.tbl_matches m on m.id = f.match_id
	where (select auth.uid()) is not null and f.match_id = p_match_id
	order by f.frame_no;
$function$;
CREATE OR REPLACE FUNCTION public.tdc_swap_frame_player(p_frame_id uuid, p_player_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f    public.tbl_frames%rowtype;
	v_side text;
	v_m    public.tbl_matches%rowtype;
	v_team uuid;
	v_n        integer;
	v_session  integer;
	v_position integer;
	v_regular  uuid;
	v_in_order integer;
	v_opponent uuid;
	v_name     text;
begin
	select * into v_f from public.tbl_frames where id = p_frame_id;
	if v_f.id is null then
		raise exception 'TDC (Error): frame % not found.', p_frame_id;
	end if;

	v_m  := private.tdc_lineup_match(v_f.match_id);

	if v_f.status = 'complete' or v_f.status = 'abandoned' then
		raise exception 'That frame is already settled. Changing who played it is a correction, not a reserve.';
	end if;

	-- Which side the new player is on decides which seat they take, so a
	-- captain cannot put their own player into the opposition's. Confirmation
	-- is not asked for: it stopped gating anything on 23 Oct (20261023120000).
	v_team := private.tdc_team_in_match(v_f.match_id, p_player_id);

	v_side := case v_team when v_m.home_team_id then 'home' when v_m.away_team_id then 'away' end;
	if v_side is null then
		raise exception 'That player is not on either of the teams playing this match.';
	end if;

	if not private.tdc_can_set_lineup(v_f.match_id, v_side) then
		raise exception 'Only that team''s captain, or the league director, can put a reserve in.';
	end if;

	if exists (select 1 from public.tbl_frame_participants
		where frame_id = p_frame_id and player_id = p_player_id) then
		return;
	end if;

	-- The three rules (UV, 23–24 Oct), for a night played in sessions.
	v_n := private.tdc_match_team_size(v_m);
	if v_n > 0 and v_f.lineup_slot is not null then
		v_session  := private.tdc_frame_session(v_n, v_f.lineup_slot);
		v_position := private.tdc_frame_position(v_m.rules, v_n, v_f.lineup_slot, v_side);

		select player_id into v_regular from public.tbl_league_match_order
		where match_id = v_f.match_id and side = v_side and lineup_slot = v_position;

		select p.display_name into v_name from public.tbl_players p where p.id = p_player_id;

		-- Putting a position's own player back undoes a reserve, which every
		-- rule already allows: it is where the order put them.
		if p_player_id is distinct from v_regular then
			-- Rule 2: a player in the order keeps their position.
			select lineup_slot into v_in_order from public.tbl_league_match_order
			where match_id = v_f.match_id and side = v_side and player_id = p_player_id;
			if v_in_order is not null then
				raise exception '% plays position % tonight. A player in the lineup keeps their position; only a reserve can come in.',
					v_name, v_in_order;
			end if;

			-- Rule 1: one frame per session.
			if exists (
				select 1 from public.tbl_frames f2
				join public.tbl_frame_participants fp on fp.frame_id = f2.id
				where f2.match_id = v_f.match_id and f2.id <> v_f.id
					and fp.player_id = p_player_id
					and private.tdc_frame_session(v_n, f2.lineup_slot) = v_session
			) then
				raise exception '% already plays a frame in session %. A player plays one frame a session.', v_name, v_session;
			end if;

			-- Rule 3: a reserve never meets the same opponent twice.
			select fp.player_id into v_opponent from public.tbl_frame_participants fp
			where fp.frame_id = p_frame_id and fp.side <> v_side;
			if v_opponent is not null and exists (
				select 1 from public.tbl_frames f2
				join public.tbl_frame_participants a on a.frame_id = f2.id and a.player_id = p_player_id
				join public.tbl_frame_participants b on b.frame_id = f2.id and b.player_id = v_opponent
				where f2.match_id = v_f.match_id and f2.id <> v_f.id
			) then
				raise exception '% has already played % tonight. A reserve may not face the same opponent twice.',
					v_name, (select p.display_name from public.tbl_players p where p.id = v_opponent);
			end if;
		end if;
	end if;

	delete from public.tbl_frame_participants where frame_id = p_frame_id and side = v_side;
	insert into public.tbl_frame_participants (frame_id, side, player_id)
	values (p_frame_id, v_side, p_player_id);

	-- A reserve is available by definition, so the squad is caught up rather
	-- than made to disagree with the card.
	insert into public.tbl_league_match_squad (added_by, match_id, side, player_id)
	values ((select auth.uid()), v_f.match_id, v_side, p_player_id)
	on conflict (match_id, player_id) do nothing;

	update public.tbl_matches set card_version = card_version + 1 where id = v_f.match_id;
end;
$function$;
-- ─── Every writer of a match's rules writes version 4 ───

CREATE OR REPLACE FUNCTION public.tdc_create_match(p_opponent_player_id uuid, p_rules jsonb, p_first_break_side text DEFAULT NULL::text, p_venue_id uuid DEFAULT NULL::uuid, p_i_am text DEFAULT 'home'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me       uuid;
	v_opponent public.tbl_players%rowtype;
	v_home     uuid;
	v_away     uuid;
	v_id       uuid;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): no player profile found for this account.';
	end if;

	if p_i_am not in ('home', 'away') then
		raise exception 'TDC (Error): your side must be home or away, not "%".', p_i_am;
	end if;

	select * into v_opponent from public.tbl_players where id = p_opponent_player_id;
	if v_opponent.id is null then
		raise exception 'TDC (Error): no player with id %.', p_opponent_player_id;
	end if;
	if v_opponent.id = v_me then
		raise exception 'You cannot start a match against yourself.';
	end if;

	-- A walk-in or guest has nobody who can confirm or dispute the result.
	if v_opponent.user_id is null then
		if p_venue_id is null
			or not private.tdc_has_venue_role(p_venue_id, array['owner', 'admin', 'staff']) then
			raise exception 'Only club staff can start a match against a walk-in or guest.';
		end if;
	end if;

	-- Version 4, with the sport it names (a page's version 3 is cue sports')
	p_rules := private.tdc_rules_v4(p_rules);
	perform private.tdc_check_match_rules(p_rules);

	if p_first_break_side is not null and p_first_break_side not in ('home', 'away') then
		raise exception 'TDC (Error): first_break_side must be home or away, not "%".', p_first_break_side;
	end if;

	if p_i_am = 'home' then v_home := v_me;       v_away := v_opponent.id;
	else                    v_home := v_opponent.id; v_away := v_me;
	end if;

	insert into public.tbl_matches (
		created_by, venue_id,
		home_side_kind, home_player_id, away_side_kind, away_player_id,
		home_entity_id, away_entity_id, side_size, play,
		first_break_side, rules, status
	)
	values (
		(select auth.uid()), p_venue_id,
		'player', v_home, 'player', v_away,
		-- Its sides and shape, written with it (stage 3, row 3).
		private.tdc_side_entity_of(v_home), private.tdc_side_entity_of(v_away), 1, 'singles',
		p_first_break_side, p_rules, 'scheduled'
	)
	returning id into v_id;

	return v_id;
end;
$function$;
CREATE OR REPLACE FUNCTION public.tdc_create_team_match(p_home_players uuid[], p_away_players uuid[], p_rules jsonb, p_first_break_side text DEFAULT NULL::text, p_venue_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me    uuid;
	v_size  integer;
	v_all   uuid[];
	v_found integer;
	v_id    uuid;
	v_home  uuid;
	v_away  uuid;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): no player profile found for this account.';
	end if;

	v_size := coalesce(array_length(p_home_players, 1), 0);
	if v_size < 2 or v_size > 4 then
		raise exception 'TDC (Error): a team match needs two to four players a side, not %.', v_size;
	end if;
	if coalesce(array_length(p_away_players, 1), 0) <> v_size then
		raise exception 'Both sides need the same number of players.';
	end if;

	v_all := p_home_players || p_away_players;
	if array_position(v_all, null) is not null then
		raise exception 'Every seat needs a player.';
	end if;
	if (select count(distinct x) from unnest(v_all) x) <> array_length(v_all, 1) then
		raise exception 'A player can only take one seat in a match.';
	end if;
	if not (v_me = any (v_all)) then
		raise exception 'You can only start a match you are playing in.';
	end if;

	select count(*) into v_found from public.tbl_players where id = any (v_all);
	if v_found <> array_length(v_all, 1) then
		raise exception 'TDC (Error): one of the players chosen no longer exists.';
	end if;

	-- A walk-in or guest has nobody who can confirm or dispute the result.
	if exists (select 1 from public.tbl_players where id = any (v_all) and user_id is null) then
		if p_venue_id is null
			or not private.tdc_has_venue_role(p_venue_id, array['owner', 'admin', 'staff']) then
			raise exception 'Only club staff can start a match with a walk-in or guest.';
		end if;
	end if;

	-- Version 4, with the sport it names (a page's version 3 is cue sports')
	p_rules := private.tdc_rules_v4(p_rules);
	perform private.tdc_check_match_rules(p_rules);

	if p_first_break_side is not null and p_first_break_side not in ('home', 'away') then
		raise exception 'TDC (Error): first_break_side must be home or away, not "%".', p_first_break_side;
	end if;

	-- Each side is a pair (or team) made for this match, saved false (design
	-- §11.5), its seats its members (stage 3, row 3). The seats are copied back
	-- to tbl_match_side_players as the match is written.
	insert into public.tbl_entities (kind, saved) values ('pair', false) returning id into v_home;
	insert into public.tbl_members (player_id, entity_id, seat)
	select p.id, v_home, p.ord from unnest(p_home_players) with ordinality as p(id, ord);
	insert into public.tbl_entities (kind, saved) values ('pair', false) returning id into v_away;
	insert into public.tbl_members (player_id, entity_id, seat)
	select p.id, v_away, p.ord from unnest(p_away_players) with ordinality as p(id, ord);

	insert into public.tbl_matches (
		created_by, venue_id,
		home_side_kind, home_player_id, away_side_kind, away_player_id,
		home_entity_id, away_entity_id, side_size, play,
		first_break_side, rules, status
	)
	values (
		(select auth.uid()), p_venue_id,
		'player', p_home_players[1], 'player', p_away_players[1],
		v_home, v_away, v_size, 'together',
		p_first_break_side, p_rules, 'scheduled'
	)
	returning id into v_id;

	return v_id;
end;
$function$;
CREATE OR REPLACE FUNCTION public.tdc_start_match(p_home uuid[], p_away uuid[], p_type text, p_rules jsonb, p_first_break_side text DEFAULT NULL::text, p_venue_id uuid DEFAULT NULL::uuid, p_home_name text DEFAULT NULL::text, p_away_name text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me uuid := private.tdc_me();
	v_id uuid;
	v_home uuid;
	v_away uuid;
begin
	if v_me is null then
		raise exception 'Sign in to start a match.';
	end if;
	perform private.tdc_check_match_sides(p_home, p_away, p_type, p_venue_id);
	-- Version 4, with the sport it names (a page's version 3 is cue sports')
	p_rules := private.tdc_rules_v4(p_rules);
	perform private.tdc_check_match_rules(p_rules);
	if p_first_break_side is not null and p_first_break_side not in ('home', 'away') then
		raise exception 'TDC (Error): first_break_side must be home or away, not "%".', p_first_break_side;
	end if;

	if p_type = 'team' then
		v_home := private.tdc_make_match_team(coalesce(p_home, '{}'), private.tdc_match_team_name(p_home_name, 'Home'));
		v_away := private.tdc_make_match_team(coalesce(p_away, '{}'), private.tdc_match_team_name(p_away_name, 'Away'));
		insert into public.tbl_matches (
			created_by, venue_id,
			home_side_kind, home_team_id, away_side_kind, away_team_id,
			home_entity_id, away_entity_id, side_size, play,
			rules, status, referee_player_id
		)
		values (
			(select auth.uid()), p_venue_id, 'team', v_home, 'team', v_away, v_home, v_away, 2, 'frame_by_frame',
			private.tdc_social_team_rules(p_rules, 2), 'scheduled',
			case when not (v_me = any (p_home || p_away)) then v_me end
		)
		returning id into v_id;
		perform private.tdc_seat_team_match(v_id);
		return v_id;
	end if;

	insert into public.tbl_matches (
		created_by, venue_id,
		home_side_kind, home_player_id, away_side_kind, away_player_id,
		home_entity_id, away_entity_id, side_size, play, scotch,
		first_break_side, rules, status, referee_player_id
	)
	values (
		(select auth.uid()), p_venue_id,
		'player', p_home[1], 'player', p_away[1],
		private.tdc_make_match_side(p_home), private.tdc_make_match_side(p_away), cardinality(p_home),
		case when p_type = 'singles' then 'singles' else 'together' end, p_type = 'scotch_doubles',
		p_first_break_side, p_rules, 'scheduled',
		case when not (v_me = any (p_home || p_away)) then v_me end
	)
	returning id into v_id;
	return v_id;
end;
$function$;
CREATE OR REPLACE FUNCTION private.tdc_seat_team_match(p_match_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_home uuid[] := private.tdc_match_side_players(p_match_id, 'home');
	v_away uuid[] := private.tdc_match_side_players(p_match_id, 'away');
	v_size integer := greatest(cardinality(coalesce(v_home, '{}')), cardinality(coalesce(v_away, '{}')), 2);
begin
	delete from public.tbl_frames where match_id = p_match_id;
	delete from public.tbl_league_match_sides where match_id = p_match_id;
	delete from public.tbl_league_match_order where match_id = p_match_id;
	delete from public.tbl_league_match_squad where match_id = p_match_id;
	update public.tbl_matches set side_size = v_size, rules = private.tdc_social_team_rules(private.tdc_rules_v4(rules), v_size) where id = p_match_id;

	if cardinality(coalesce(v_home, '{}')) = 0 or cardinality(coalesce(v_away, '{}')) = 0
		or greatest(cardinality(v_home), cardinality(v_away)) < 2 then
		return;
	end if;
	insert into public.tbl_league_match_squad (added_by, match_id, side, player_id)
	select (select auth.uid()), p_match_id, 'home', x from unnest(v_home) x
	union all select (select auth.uid()), p_match_id, 'away', x from unnest(v_away) x;
	insert into public.tbl_league_match_order (set_by, match_id, side, lineup_slot, player_id)
	select (select auth.uid()), p_match_id, 'home', o, x from unnest(v_home) with ordinality t(x, o)
	union all select (select auth.uid()), p_match_id, 'away', o, x from unnest(v_away) with ordinality t(x, o);
	insert into public.tbl_league_match_sides (match_id, side, locked_at, locked_by)
	values (p_match_id, 'home', now(), (select auth.uid())), (p_match_id, 'away', now(), (select auth.uid()));
	perform private.tdc_materialise_lineup_frames(p_match_id);
	-- Nobody entered these, so no referee's rank holds them against a player
	delete from public.tbl_frame_edit where match_id = p_match_id;
	update public.tbl_matches set status = 'scheduled', started_at = null where id = p_match_id;
end;
$function$;
CREATE OR REPLACE FUNCTION public.tdc_create_league_match(p_fixture_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f  public.tbl_league_fixtures%rowtype;
	v_l  public.tbl_leagues%rowtype;
	v_id uuid;
	v_side text;
	v_team uuid;
	v_n    integer;
	v_home uuid;
	v_away uuid;
	v_rules jsonb;
	v_stage uuid;
begin
	v_f := private.tdc_league_fixture_row(p_fixture_id);
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	if not private.tdc_can_run_league(v_f.league_season_id) then
		raise exception 'Only the people running this league can start its matches.';
	end if;

	-- Idempotent, like the tournament one: pressing it twice is one match.
	if v_f.match_id is not null then
		return v_f.match_id;
	end if;

	if v_f.away_team_id is null then
		raise exception 'This is a bye — there is nobody to play.';
	end if;

	select l.* into v_l
	from public.tbl_leagues l
	join public.tbl_league_seasons s on s.league_id = l.id
	where s.id = v_f.league_season_id;

	-- The match's place and shape, written with it (stage 3, row 3): its season
	-- and night, its side size and play from the season's team size.
	v_rules := private.tdc_rules_for_league_season(v_f.league_season_id);
	select stage_id into v_stage from public.tbl_fixtures where id = p_fixture_id;

	-- A singles league (19 Nov): each team is one player, and the night is a
	-- singles match between them, scored on /match/ like any other. The
	-- teams stay on the fixture. A team that is not exactly one active
	-- player (a season switched from teams, or its player away) is refused
	-- here, not when the rules change: the director sorts the teams out.
	if private.tdc_singles_season(v_f.league_season_id) then
		foreach v_side in array array['home', 'away'] loop
			v_team := case when v_side = 'home' then v_f.home_team_id else v_f.away_team_id end;
			select count(*) into v_n
			from public.tbl_league_season_entrants
			where team_id = v_team and status = 'active';
			if v_n <> 1 then
				raise exception '% has % active players. In a singles league a team is one player: sort it out on Run it first.',
					(select name from public.tbl_teams where id = v_team), v_n;
			end if;
			if v_side = 'home' then
				select player_id into v_home from public.tbl_league_season_entrants
				where team_id = v_team and status = 'active';
			else
				select player_id into v_away from public.tbl_league_season_entrants
				where team_id = v_team and status = 'active';
			end if;
		end loop;

		insert into public.tbl_matches (
			created_by, venue_id, scheduled_at, rules,
			home_side_kind, home_player_id,
			away_side_kind, away_player_id,
			home_entity_id, away_entity_id, competition_id, stage_id, side_size, play
		)
		values (
			(select auth.uid()), v_l.venue_id, v_f.scheduled_at,
			private.tdc_rules_for_league_fixture(p_fixture_id),
			'player', v_home,
			'player', v_away,
			private.tdc_side_entity_of(v_home), private.tdc_side_entity_of(v_away),
			v_f.league_season_id, v_stage, greatest(private.tdc_team_size(v_rules), 1),
			case when private.tdc_team_size(v_rules) > 1 then 'frame_by_frame' else 'singles' end
		)
		returning id into v_id;

		update public.tbl_fixtures set match_id = v_id where id = p_fixture_id;

		return v_id;
	end if;

	insert into public.tbl_matches (
		created_by, venue_id, scheduled_at, rules,
		home_side_kind, home_team_id,
		away_side_kind, away_team_id,
		home_entity_id, away_entity_id, competition_id, stage_id, side_size, play
	)
	values (
		(select auth.uid()), v_l.venue_id, v_f.scheduled_at,
		-- The moment the season's rules are frozen onto a match. The merge of
		-- the league's ruleset with the season's overrides is done in one
		-- place, and this is the only caller that needs to know that.
		private.tdc_rules_for_league_fixture(p_fixture_id),
		'team', v_f.home_team_id,
		'team', v_f.away_team_id,
		private.tdc_team_side_entity(v_f.home_team_id), private.tdc_team_side_entity(v_f.away_team_id),
		v_f.league_season_id, v_stage, greatest(private.tdc_team_size(v_rules), 1),
		case when private.tdc_team_size(v_rules) > 1 then 'frame_by_frame' else 'singles' end
	)
	returning id into v_id;

	update public.tbl_fixtures set match_id = v_id where id = p_fixture_id;

	return v_id;
end;
$function$;
CREATE OR REPLACE FUNCTION public.tdc_reset_league_match(p_fixture_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f      public.tbl_league_fixtures%rowtype;
	v_m      public.tbl_matches%rowtype;
	v_home   text;
	v_away   text;
	v_hs     integer;
	v_as     integer;
	v_frames integer;
	v_signed boolean;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select * into v_f from public.tbl_league_fixtures where id = p_fixture_id;
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	if not private.tdc_can_run_league(v_f.league_season_id) then
		raise exception 'Only the people running this league can reset a match.';
	end if;

	if v_f.match_id is null then
		raise exception 'This fixture has not been started, so there is nothing to reset.';
	end if;

	-- Locked against a second reset or a frame landing at the same moment.
	select * into v_m from public.tbl_matches where id = v_f.match_id for update;

	-- Everything worth keeping, gathered while it still exists.
	select name into v_home from public.tbl_teams where id = v_f.home_team_id;
	select name into v_away from public.tbl_teams where id = v_f.away_team_id;
	select count(*) filter (where status = 'complete' and winner_side = 'home'),
		count(*) filter (where status = 'complete' and winner_side = 'away'),
		count(*)
		into v_hs, v_as, v_frames
	from public.tbl_frames where match_id = v_m.id;
	v_signed := v_m.status = 'complete';

	insert into public.tbl_league_match_resets
		(reset_by, match_id, fixture_id, home_frames, away_frames, frames, was_signed, summary)
	values (
		(select auth.uid()), v_m.id, v_f.id, v_hs, v_as, v_frames, v_signed,
		coalesce(v_home, 'Home') || ' ' || v_hs || ' – ' || coalesce(v_away, 'Away') || ' ' || v_as
			|| ', ' || v_frames || ' frame' || case when v_frames = 1 then '' else 's' end
			|| case when v_signed then ', signed' else '' end
	);

	-- Past the locked-card and rank guards on tbl_frames, as tdc_delete_match.
	perform set_config('tdc.card_unlock', 'on', true);

	delete from public.tbl_match_events        where match_id = v_m.id;
	delete from public.tbl_frame_change_accept where match_id = v_m.id;
	delete from public.tbl_frames              where match_id = v_m.id;   -- participants cascade
	-- After the frames: deleting them writes log rows of its own.
	delete from public.tbl_frame_edit          where match_id = v_m.id;
	delete from public.tbl_league_match_order  where match_id = v_m.id;
	delete from public.tbl_league_match_squad  where match_id = v_m.id;
	delete from public.tbl_league_match_sides  where match_id = v_m.id;
	delete from public.tbl_match_result_override where match_id = v_m.id;
	delete from public.tbl_notifications       where match_id = v_m.id;

	update public.tbl_matches set
		status                     = 'scheduled',
		started_at                 = null,
		ended_at                   = null,
		first_break_side           = null,
		referee_player_id          = null,
		break_in_play              = null,
		break_in_play_frame_no     = null,
		break_in_play_card_version = null,
		scheduled_at               = v_f.scheduled_at,
		-- The season's rules now, with the night's, as tdc_create_league_match
		-- freezes them.
		rules                      = private.tdc_rules_for_league_fixture(v_f.id),
		(side_size, play)          = (select s.side_size, s.play from private.tdc_match_shape(v_m.id) s),
		card_version               = card_version + 1
	where id = v_m.id;

	perform set_config('tdc.card_unlock', 'off', true);
end;
$function$;
CREATE OR REPLACE FUNCTION public.tdc_update_match_settings(p_match_id uuid, p_rules jsonb, p_first_break_side text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_status   text;
	v_rules    jsonb;
	v_requires boolean;
	v_golden   boolean;
	v_reverse  boolean;
	v_breaks   integer;
	v_results  integer := 0;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select status, rules into v_status, v_rules from public.tbl_matches where id = p_match_id;
	if v_status is null then
		raise exception 'TDC (Error): match % not found.', p_match_id;
	end if;

	if not private.tdc_can_edit_match(p_match_id) then
		raise exception 'You are not on this match and cannot change its settings.';
	end if;

	if v_status = 'abandoned' then
		raise exception 'This match was abandoned. Its settings can no longer be changed.';
	end if;

	-- Agreed, approved or published (audit A2, 24 Oct). Checking "agreed"
	-- alone let a player change an approved tournament card's rules, which
	-- moved its card_version on and quietly unpublished the result.
	if private.tdc_card_is_locked(p_match_id) then
		if private.tdc_match_competition(p_match_id) is not null
			or private.tdc_league_season_of_match(p_match_id) is not null then
			raise exception 'This result is settled. It has to be sent back before the match can be changed.';
		end if;
		raise exception 'This scorecard is settled and final.';
	end if;

	-- In a tournament or league the rules are the director's. A player may
	-- still record who won the lag, which comes through here with the rules
	-- sent back unchanged (jsonb equality ignores key order).
	if p_rules is distinct from v_rules and not private.tdc_can_change_match(p_match_id) then
		if private.tdc_match_competition(p_match_id) is not null then
			raise exception 'Only the people running this tournament can change this match''s rules.';
		end if;
		raise exception 'Only the people running this league can change this match''s rules.';
	end if;

	-- Version 4, the match's own sport whatever is sent (a page's version 3
	-- is cue sports'). A match's sport never changes.
	p_rules := private.tdc_rules_v4(p_rules)
		|| jsonb_build_object('sport', coalesce(v_rules->>'sport', 'cue_sports'));
	-- A social team match plays everybody against everybody, whatever else changes
	if private.tdc_social_team_match(p_match_id) then
		p_rules := private.tdc_social_team_rules(p_rules, (select private.tdc_match_team_size(m) from public.tbl_matches m where m.id = p_match_id));
	end if;
	-- and so does a tournament's (20261213150000)
	if private.tdc_match_competition(p_match_id) is not null
		and (select play from public.tbl_matches where id = p_match_id) = 'frame_by_frame' then
		p_rules := private.tdc_every_frame_rules(p_rules, (select private.tdc_match_team_size(m) from public.tbl_matches m where m.id = p_match_id));
	end if;
	perform private.tdc_check_match_rules(p_rules);

	if p_first_break_side is not null and p_first_break_side not in ('home', 'away') then
		raise exception 'TDC (Error): first_break_side must be home or away, not "%".', p_first_break_side;
	end if;

	update public.tbl_matches
	set rules            = p_rules,
		(side_size, play) = (select s.side_size, s.play from private.tdc_match_shape(p_match_id) s),
		first_break_side = coalesce(p_first_break_side, first_break_side),
		card_version     = card_version + 1
	where id = p_match_id;

	v_breaks := public.tdc_rederive_break_sides(p_match_id);

	v_requires := coalesce((p_rules->>'break_finish_requires_breaker')::boolean, true);
	v_golden   := coalesce((p_rules->>'golden_break_enabled')::boolean, true);
	v_reverse  := coalesce((p_rules->>'reverse_break_finish_enabled')::boolean, true);

	with repaired as (
		update public.tbl_frames f
		set result_event = 'win'
		where f.match_id = p_match_id
			and f.status = 'complete'
			and (
				(f.result_event in ('break_and_finish', 'golden_break')
					and (f.break_outcome is distinct from 'in'
						or (v_requires and f.winner_side is distinct from f.break_side)))
				or (f.result_event = 'golden_break' and not v_golden)
				or (f.result_event = 'reverse_break_and_finish'
					and (not v_reverse or f.winner_side = f.break_side or f.break_side is null))
			)
		returning 1
	)
	select count(*) into v_results from repaired;

	return jsonb_build_object('breaks_changed', v_breaks, 'results_downgraded', v_results);
end;
$function$;
CREATE OR REPLACE FUNCTION private.tdc_follow_rules(p_match_id uuid, p_rules jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_requires boolean;
	v_golden   boolean;
	v_reverse  boolean;
begin
	-- Version 4, the match's own sport whatever is sent (a page's version 3
	-- is cue sports'). A match's sport never changes.
	p_rules := private.tdc_rules_v4(p_rules)
		|| jsonb_build_object('sport', coalesce((select rules->>'sport' from public.tbl_matches where id = p_match_id), 'cue_sports'));

	-- The director's change with the match's own rules is not a valid set:
	-- the match keeps its own (counted as kept by the caller)
	begin
		perform private.tdc_check_match_rules(p_rules);
	exception when others then
		return false;
	end;

	-- From here as tdc_update_match_settings, once its checks pass
	update public.tbl_matches
	set rules            = p_rules,
		(side_size, play) = (select s.side_size, s.play from private.tdc_match_shape(p_match_id) s),
		card_version     = card_version + 1
	where id = p_match_id;

	perform public.tdc_rederive_break_sides(p_match_id);

	v_requires := coalesce((p_rules->>'break_finish_requires_breaker')::boolean, true);
	v_golden   := coalesce((p_rules->>'golden_break_enabled')::boolean, true);
	v_reverse  := coalesce((p_rules->>'reverse_break_finish_enabled')::boolean, true);

	update public.tbl_frames f
	set result_event = 'win'
	where f.match_id = p_match_id
		and f.status = 'complete'
		and (
			(f.result_event in ('break_and_finish', 'golden_break')
				and (f.break_outcome is distinct from 'in'
					or (v_requires and f.winner_side is distinct from f.break_side)))
			or (f.result_event = 'golden_break' and not v_golden)
			or (f.result_event = 'reverse_break_and_finish'
				and (not v_reverse or f.winner_side = f.break_side or f.break_side is null))
		);

	return true;
end;
$function$;
-- A match frozen at version 3 is compared setting by setting with the
-- version 4 rules it would now be made with (private.tdc_rules_changed)
CREATE OR REPLACE FUNCTION private.tdc_refreeze_league_matches(p_league_id uuid, p_changed text[] DEFAULT NULL::text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_updated integer;
	v_kept    integer;
	v_m       record;
	v_next    jsonb;
	v_followed integer := 0;
begin
	with lm as (
		select m.id,
			m.rules as old_rules,
			private.tdc_rules_for_league_fixture(f.id) as new_rules,
			-- The season's team size changed: its columns, not a rule
			(select (s.side_size, s.play) is distinct from (m.side_size, m.play) from private.tdc_match_shape(m.id) s) as reshaped,
			(not exists (select 1 from public.tbl_frames fr where fr.match_id = m.id)
				and not exists (select 1 from public.tbl_league_match_sides sd
					where sd.match_id = m.id and sd.locked_at is not null)
				and not exists (select 1 from public.tbl_match_events ev where ev.match_id = m.id)
			) as untouched
		from public.tbl_league_fixtures f
		join public.tbl_league_seasons s on s.id = f.league_season_id
		join public.tbl_matches m on m.id = f.match_id
		where s.league_id = p_league_id
	),
	upd as (
		update public.tbl_matches m
		set rules = lm.new_rules,
			(side_size, play) = (select s.side_size, s.play from private.tdc_match_shape(m.id) s)
		from lm
		where m.id = lm.id and lm.untouched
			and (cardinality(private.tdc_rules_changed(lm.old_rules, lm.new_rules)) > 0 or lm.reshaped)
		returning m.id
	)
	select (select count(*) from upd),
		(select count(*) from lm where not lm.untouched
			and (cardinality(private.tdc_rules_changed(lm.old_rules, lm.new_rules)) > 0 or lm.reshaped))
	into v_updated, v_kept;

	-- Matches under way follow too (UV, 9 Dec: "Updating match settings by
	-- director should update active matches as well"): only the rules the
	-- director just changed, laid over the match's own, so a match given its
	-- own rule keeps it (private.tdc_rules_followed, private.tdc_follow_rules)
	for v_m in
		select m.id, m.rules as old_rules, private.tdc_rules_for_league_fixture(f.id) as new_rules
		from public.tbl_league_fixtures f
		join public.tbl_league_seasons s on s.id = f.league_season_id
		join public.tbl_matches m on m.id = f.match_id
		where s.league_id = p_league_id and private.tdc_match_follows_rules(m.id)
	loop
		v_next := private.tdc_rules_followed(v_m.old_rules, v_m.new_rules, p_changed);
		if v_next is distinct from v_m.old_rules and private.tdc_follow_rules(v_m.id, v_next) then
			v_followed := v_followed + 1;
		end if;
	end loop;

	return jsonb_build_object('matches_updated', v_updated + v_followed, 'matches_kept', v_kept - v_followed);
end;
$function$;
CREATE OR REPLACE FUNCTION private.tdc_refreeze_tournament_matches(p_tournament_id uuid, p_changed text[] DEFAULT NULL::text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_updated integer;
	v_kept    integer;
	v_m       record;
	v_next    jsonb;
	v_followed integer := 0;
begin
	with tm as (
		select m.id,
			m.rules as old_rules,
			private.tdc_rules_for_round(f.tournament_id, f.bracket, f.round) as new_rules,
			(not exists (select 1 from public.tbl_frames fr where fr.match_id = m.id)
				and not exists (select 1 from public.tbl_match_events ev where ev.match_id = m.id)
			) as untouched
		from public.tbl_tournament_fixtures f
		join public.tbl_matches m on m.id = f.match_id
		where f.tournament_id = p_tournament_id
	),
	upd as (
		update public.tbl_matches m
		set rules = tm.new_rules
		from tm
		where m.id = tm.id and tm.untouched and cardinality(private.tdc_rules_changed(tm.old_rules, tm.new_rules)) > 0
		returning m.id
	)
	select (select count(*) from upd),
		(select count(*) from tm where not tm.untouched and cardinality(private.tdc_rules_changed(tm.old_rules, tm.new_rules)) > 0)
	into v_updated, v_kept;

	-- Matches under way follow too (UV, 9 Dec: "Updating match settings by
	-- director should update active matches as well"): only the rules the
	-- director just changed, laid over the match's own, so a match given its
	-- own rule keeps it (private.tdc_rules_followed, private.tdc_follow_rules)
	for v_m in
		select m.id, m.rules as old_rules, private.tdc_rules_for_round(f.tournament_id, f.bracket, f.round) as new_rules
		from public.tbl_tournament_fixtures f
		join public.tbl_matches m on m.id = f.match_id
		where f.tournament_id = p_tournament_id and private.tdc_match_follows_rules(m.id)
	loop
		v_next := private.tdc_rules_followed(v_m.old_rules, v_m.new_rules, p_changed);
		if v_next is distinct from v_m.old_rules and private.tdc_follow_rules(v_m.id, v_next) then
			v_followed := v_followed + 1;
		end if;
	end loop;

	return jsonb_build_object('matches_updated', v_updated + v_followed, 'matches_kept', v_kept - v_followed);
end;
$function$;
-- ─── The old signatures, read by nothing now ───
drop function private.tdc_frame_position(jsonb, integer, text);
drop function private.tdc_rotation_away(jsonb, integer, integer);
drop function private.tdc_frame_session(jsonb, integer);
drop function private.tdc_match_shape(uuid, jsonb);

-- ─── The guard: checks, never converts ───
create function private.tdc_match_rules_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
	if tg_op = 'UPDATE' and new.rules is not distinct from old.rules then
		return new;
	end if;
	if new.rules->>'version' is distinct from '4' then
		raise exception 'TDC (Error): a match''s rules are written as version 4.';
	end if;
	if tg_op = 'UPDATE' and old.rules->>'version' = '4' and new.rules->>'sport' is distinct from old.rules->>'sport' then
		raise exception 'TDC (Error): a match''s sport never changes.';
	end if;
	perform private.tdc_check_match_rules(new.rules);
	-- The rotation table's own size is checked by the ruleset; that it fits
	-- the match is checked here (docs/design/competitions.md §5)
	if jsonb_typeof(new.rules->'rotation') = 'array'
		and jsonb_array_length(new.rules->'rotation') <> private.tdc_match_team_size(new) then
		raise exception 'TDC (Error): the rotation table has % sessions, but the match plays % a side.',
			jsonb_array_length(new.rules->'rotation'), private.tdc_match_team_size(new);
	end if;
	return new;
end;
$$;
revoke all on function private.tdc_match_rules_guard() from public, anon, authenticated;

create trigger tbl_matches_rules_guard before insert or update of rules on public.tbl_matches
for each row execute function private.tdc_match_rules_guard();
