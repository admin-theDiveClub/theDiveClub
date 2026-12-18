-- Padel's points and who serves (18 Dec 2026). docs/systems/matches.md,
-- "Points"; docs/design/competitions.md §1.1.
--
-- UV, 18 Dec: a point input on the scorecard, presented like the break
-- events, that counts 15, 30, 40 and deuce itself and gives the game to the
-- match score when it is won; who serves worked out from the side that
-- serves first and each side's first server; the settings in Match
-- settings, never asked on the spot. Each point saved as it is played, like
-- the break in play; at 40–40 a setting, advantage to start.
--
--   1. tbl_frames.points: a won game's points in order, 'h' and 'a'
--      ("hhahh"). A detail of the frame, never counted: the game is still
--      its winner_side, so a game entered without its points is as good.
--   2. tbl_matches.points_in_play, _frame_no, _card_version: the game in
--      play's points, exactly as the break in play is kept (20261030155332),
--      ignored once card_version moves on. Saving a point does not move it.
--   3. tbl_matches.home_first_server, away_first_server: which seat of each
--      side serves its first service game, 1 or 2. Seats, not players, so
--      a walk-in merge has nothing to move. Which side serves first is the
--      lag winner, first_break_side, set as it always was.
--   4. deuce_rule on every padel ruleset: advantage, golden_point or
--      star_point; advantage on every one kept.
--   5. private.tdc_padel_game_kind, private.tdc_padel_game_won: as
--      TDCMatchDef.setsOf and padelGame count them on the page.
--   6. tdc_record_frame takes points (padel's, a game won at its last point
--      by the frame's winner).
--   7. public.tdc_set_points_in_play, public.tdc_set_first_servers: new.
--   8. tdc_reset_league_match and tdc_clear_fixture_forward clear the points
--      in play with the break in play, and the first servers with the lag.
--
-- tbl_matches and tbl_frames are readable by signed-in users (table-level
-- select) and in the realtime publication: no new grant.
--
-- Patched from the definitions of a freshly reset local database (18 Dec,
-- through 20261218080220), each replacement counted.


-- ─── 1–3. The columns ───

alter table public.tbl_frames
	add column points text check (points ~ '^[ha]+$' and char_length(points) <= 200);

comment on column public.tbl_frames.points is
	'A padel game''s points in order, h and a (18 Dec). Never counted: the game is its winner_side.';

alter table public.tbl_matches
	add column points_in_play text check (points_in_play ~ '^[ha]+$' and char_length(points_in_play) <= 200),
	add column points_in_play_frame_no integer check (points_in_play_frame_no >= 1),
	add column points_in_play_card_version integer,
	add constraint tbl_matches_points_in_play_whole check (
		(points_in_play is null) = (points_in_play_frame_no is null)
		and (points_in_play is null) = (points_in_play_card_version is null)),
	add column home_first_server smallint not null default 1 check (home_first_server in (1, 2)),
	add column away_first_server smallint not null default 1 check (away_first_server in (1, 2));

comment on column public.tbl_matches.points_in_play is
	'The padel game in play''s points, h and a, while card_version is points_in_play_card_version (18 Dec).';
comment on column public.tbl_matches.home_first_server is
	'The home seat (1 or 2) that serves the home side''s first service game (18 Dec).';
comment on column public.tbl_matches.away_first_server is
	'The away seat (1 or 2) that serves the away side''s first service game (18 Dec).';


-- ─── 5. A game's kind, and whether its points win it ───

-- The kind of game frame p_frame_no is, from the frames before it: 'game',
-- 'tiebreak' (at set_games all) or 'super' (a super tie-break deciding set).
-- A match not won on sets plays games alone. As TDCMatchDef.setsOf's now.
create function private.tdc_padel_game_kind(p_match_id uuid, p_frame_no integer)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_rules jsonb;
	v_games integer;
	v_need  integer;
	v_super boolean;
	v_h  integer := 0;
	v_a  integer := 0;
	v_sh integer := 0;
	v_sa integer := 0;
	v_tb boolean;
	v_f record;
begin
	select m.rules into v_rules from public.tbl_matches m where m.id = p_match_id;
	if v_rules->>'win_condition_type' is distinct from 'sets' then return 'game'; end if;
	v_games := (v_rules->>'set_games')::integer;
	v_need  := (v_rules->>'win_condition_target')::integer / 2 + 1;
	v_super := v_rules->>'deciding_set' = 'super_tiebreak';
	-- private.tdc_match_sets' walk, over the frames before this one
	for v_f in
		select f.winner_side from public.tbl_frames f
		where f.match_id = p_match_id and f.frame_no < p_frame_no
			and f.status = 'complete' and f.winner_side in ('home', 'away')
		order by f.frame_no
	loop
		v_tb := v_super and v_need > 1 and v_sh = v_need - 1 and v_sa = v_need - 1;
		if v_f.winner_side = 'home' then v_h := v_h + 1; else v_a := v_a + 1; end if;
		if v_tb or (greatest(v_h, v_a) >= v_games and (abs(v_h - v_a) >= 2 or greatest(v_h, v_a) = v_games + 1)) then
			if v_tb then
				if v_f.winner_side = 'home' then v_sh := v_sh + 1; else v_sa := v_sa + 1; end if;
			elsif v_h > v_a then v_sh := v_sh + 1;
			else v_sa := v_sa + 1;
			end if;
			v_h := 0;
			v_a := 0;
		end if;
	end loop;
	if v_super and v_need > 1 and v_sh = v_need - 1 and v_sa = v_need - 1 then return 'super'; end if;
	if v_h = v_games and v_a = v_games then return 'tiebreak'; end if;
	return 'game';
end;
$$;

revoke execute on function private.tdc_padel_game_kind(uuid, integer) from public, anon;
grant execute on function private.tdc_padel_game_kind(uuid, integer) to authenticated;

-- The side whose last point wins the game, or null while it is still on.
-- Refused if the game was won before its last point. kind: 'game' (four
-- points, two clear, or at 40–40 the deuce rule), 'tiebreak' (7, two
-- clear) or 'super' (10, two clear). As TDCMatchDef.padelGame.
create function private.tdc_padel_game_won(p_points text, p_kind text, p_deuce text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
	v_h integer := 0;
	v_a integer := 0;
	v_i integer;
	v_top integer;
	v_low integer;
	v_won boolean;
begin
	if p_points is null or p_points !~ '^[ha]+$' then
		raise exception 'TDC (Error): a game''s points are h and a, not "%".', p_points;
	end if;
	if p_kind not in ('game', 'tiebreak', 'super') then
		raise exception 'TDC (Error): unknown kind of game "%".', p_kind;
	end if;
	for v_i in 1 .. char_length(p_points) loop
		if substr(p_points, v_i, 1) = 'h' then v_h := v_h + 1; else v_a := v_a + 1; end if;
		v_top := greatest(v_h, v_a);
		v_low := least(v_h, v_a);
		v_won := case p_kind
			when 'tiebreak' then v_top >= 7 and v_top - v_low >= 2
			when 'super' then v_top >= 10 and v_top - v_low >= 2
			else v_top >= 4 and (v_top - v_low >= 2
				or (v_top > v_low and ((p_deuce = 'golden_point' and v_low >= 3)
					or (p_deuce = 'star_point' and v_low >= 5))))
		end;
		if v_won then
			if v_i < char_length(p_points) then
				raise exception 'This game was won at point %, so the points after it cannot be part of it.', v_i;
			end if;
			return case when v_h > v_a then 'home' else 'away' end;
		end if;
	end loop;
	return null;
end;
$$;

revoke execute on function private.tdc_padel_game_won(text, text, text) from public, anon;
grant execute on function private.tdc_padel_game_won(text, text, text) to authenticated;


-- ─── 4. The rules check ───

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
	-- Padel's (18 Dec): cue sports' and its sets, games to win one and how
	-- the deciding set is played. On every padel ruleset, as the shot clock's
	-- numbers are on every one, and read only when it is won on sets.
	v_v4_padel text[] := v_v4_cue_sports || array['set_games', 'deciding_set', 'deuce_rule'];
	-- and at 40–40 (18 Dec): advantage, golden point or star point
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
			when 'padel' then v_v4_padel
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
	if p_rules->>'win_condition_type' not in ('race_to', 'best_of', 'fixed_frames', 'timed', 'free_play', 'sets') then
		raise exception 'TDC (Error): unknown win condition "%".', p_rules->>'win_condition_type'; end if;
	-- Sets are padel's (18 Dec): best of 1, 3 or 5, each set counted from
	-- its games (private.tdc_match_sets)
	if p_rules->>'win_condition_type' = 'sets' then
		if p_rules->>'sport' is distinct from 'padel' then
			raise exception 'TDC (Error): a match won on sets is padel''s, not %.', coalesce(p_rules->>'sport', 'cue_sports'); end if;
		if p_rules->>'win_condition_target' not in ('1', '3', '5') then
			raise exception 'TDC (Error): a match won on sets is the best of 1, 3 or 5 sets, not %.', p_rules->>'win_condition_target'; end if;
	end if;
	if p_rules ? 'set_games' and (jsonb_typeof(p_rules->'set_games') <> 'number'
		or (p_rules->>'set_games')::numeric <> floor((p_rules->>'set_games')::numeric)
		or (p_rules->>'set_games')::numeric not between 1 and 9) then
		raise exception 'TDC (Error): set_games must be a whole number from 1 to 9.'; end if;
	if p_rules ? 'deciding_set' and coalesce(p_rules->>'deciding_set' not in ('full', 'super_tiebreak'), true) then
		raise exception 'TDC (Error): unknown deciding set "%".', p_rules->>'deciding_set'; end if;
	if p_rules ? 'deuce_rule' and coalesce(p_rules->>'deuce_rule' not in ('advantage', 'golden_point', 'star_point'), true) then
		raise exception 'TDC (Error): unknown rule at 40–40 "%".', p_rules->>'deuce_rule'; end if;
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


-- ─── 6. tdc_record_frame ───

CREATE OR REPLACE FUNCTION public.tdc_record_frame(p_match_id uuid, p_frame_no integer, p_frame jsonb DEFAULT '{}'::jsonb, p_card_version integer DEFAULT NULL::integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_allowed  text[] := array[
		'referee_player_id', 'break_side', 'break_player_id', 'break_outcome',
		'winner_side', 'result_event', 'status', 'abandon_reason',
		'rack_started_at', 'started_at', 'ended_at', 'paused_seconds', 'clicker_log',
		'home_players', 'away_players', 'points'
	];
	v_unknown  text[];
	v_match    public.tbl_matches;
	v_frame_id uuid;

	v_derived  text;
	v_given    text;
	v_break    text;
	v_manual   boolean := false;

	v_status   text;
	v_winner   text;
	v_event    text;
	v_outcome  text;
	v_home     uuid[];
	v_away     uuid[];
	v_requires boolean;
	v_points   text;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	-- Refuse a write aimed at a card that has moved on. Checked here, not in
	-- the browser, because the browser is the thing that is out of date.
	if p_card_version is not null then
		perform private.tdc_check_card_version(p_match_id, p_card_version);
	end if;

	if p_match_id is null or p_frame_no is null or p_frame_no < 1 then
		raise exception 'TDC (Error): a match id and a frame number of 1 or more are required.';
	end if;

	select * into v_match from public.tbl_matches where id = p_match_id;
	if v_match.id is null then
		raise exception 'TDC (Error): match % not found.', p_match_id;
	end if;

	if not private.tdc_can_edit_match(p_match_id) then
		raise exception 'You are not on this match and cannot change its score.';
	end if;

	-- On a team night a player may enter the result of their own frame and
	-- nobody else's. A captain may edit any frame of their match, and a scorer
	-- or the league director any frame at all — which is what
	-- tdc_can_set_lineup already answers for either side.
	if v_match.home_side_kind = 'team' and v_match.away_side_kind = 'team'
		and not (
			private.tdc_can_set_lineup(p_match_id, 'home')
			or private.tdc_can_set_lineup(p_match_id, 'away')
		)
		and exists (select 1 from public.tbl_frames where match_id = p_match_id and frame_no = p_frame_no)
		and not exists (
			select 1
			from public.tbl_frames f
			join public.tbl_frame_participants fp on fp.frame_id = f.id
			join public.tbl_players p on p.id = fp.player_id
			where f.match_id = p_match_id and f.frame_no = p_frame_no
				and p.user_id = (select auth.uid())
		) then
		raise exception 'That is not your frame. A captain or the league director can change anybody''s.';
	end if;

	-- A team card's frames are made when the second lineup locks, one per
	-- pairing. Making one here would add a frame outside the lineup, with
	-- whoever the payload names in it (audit A4).
	if v_match.home_side_kind = 'team' and v_match.away_side_kind = 'team'
		and not exists (select 1 from public.tbl_frames where match_id = p_match_id and frame_no = p_frame_no) then
		raise exception 'There is no frame % on this card. A team card''s frames come from the two lineups.', p_frame_no;
	end if;

	-- A new frame takes the next number, one past the highest, and no other.
	-- A quick tap that carried a number from before the card moved on was
	-- taken, leaving a number missing, and a page counting frames then named
	-- the last frame again at every tap and wrote over it (UV's padel match,
	-- 18 Dec). Refused as a moved card, so the page reads the card back.
	if not exists (select 1 from public.tbl_frames where match_id = p_match_id and frame_no = p_frame_no)
		and p_frame_no <> coalesce((select max(frame_no) from public.tbl_frames where match_id = p_match_id), 0) + 1 then
		raise exception 'TDC (Conflict): somebody else has scored on this match. Your change was not saved.'
			using errcode = 'TDC01',
				detail = 'Frame ' || p_frame_no || ' is not the next frame on this card.';
	end if;

	if v_match.status = 'abandoned' then
		raise exception 'This match was abandoned. Frames can no longer be changed.';
	end if;

	-- A misspelt field would otherwise be dropped without a word.
	select array_agg(k) into v_unknown
	from (select k from jsonb_object_keys(coalesce(p_frame, '{}'::jsonb)) k) s
	where k <> all (v_allowed);
	if v_unknown is not null then
		raise exception 'TDC (Error): unknown frame field(s) %.', array_to_string(v_unknown, ', ');
	end if;

	v_status  := coalesce(p_frame->>'status', 'complete');
	v_winner  := p_frame->>'winner_side';
	v_event   := p_frame->>'result_event';
	v_outcome := p_frame->>'break_outcome';

	-- ── The break side: derived unless corrected ──
	v_derived := private.tdc_break_side_for_frame(p_match_id, p_frame_no);
	v_given   := p_frame->>'break_side';

	if v_given is null then
		v_break  := v_derived;
		v_manual := false;
	else
		v_break  := v_given;
		v_manual := v_given is distinct from v_derived;
	end if;

	-- ── A walkover or forfeit: awarded, never played ──
	if v_event = 'default' then
		if v_given is not null or v_outcome is not null or p_frame ? 'break_player_id' then
			raise exception 'TDC (Error): a frame awarded by default has no break. Remove the break fields.';
		end if;
		if v_winner is null then
			raise exception 'TDC (Error): a frame awarded by default still needs a winning side.';
		end if;
		v_break := null;
		v_manual := false;
	end if;

	-- ── A padel game's points (18 Dec): a game won at its last point by the
	-- frame's winner, as private.tdc_padel_game_won counts them ──
	v_points := nullif(p_frame->>'points', '');
	if v_points is not null then
		if v_match.rules->>'sport' is distinct from 'padel' then
			raise exception 'TDC (Error): points are kept for padel''s games, not for %.', coalesce(v_match.rules->>'sport', 'cue_sports');
		end if;
		if v_status <> 'complete' or v_event = 'default' then
			raise exception 'TDC (Error): only a game played to its end keeps its points.';
		end if;
		if private.tdc_padel_game_won(v_points,
				private.tdc_padel_game_kind(p_match_id, p_frame_no),
				coalesce(v_match.rules->>'deuce_rule', 'advantage')) is distinct from v_winner then
			raise exception 'These points do not win the game for the side given as its winner.';
		end if;
	end if;

	-- ── Does a break and finish have to be the breaker's? Per match, by rule ──
	v_requires := coalesce((v_match.rules->>'break_finish_requires_breaker')::boolean, true);
	if v_requires and v_event in ('break_and_finish', 'golden_break') then
		if v_break is null then
			raise exception 'TDC (Error): a break and finish needs to say which side broke.';
		end if;
		if v_winner is distinct from v_break then
			raise exception 'TDC (Error): in this match a break and finish must go to the side that broke.';
		end if;
	end if;

	-- ── Who was at the table ──
	if p_frame ? 'home_players' then
		select array_agg(e::uuid) into v_home
		from jsonb_array_elements_text(p_frame->'home_players') e;
	elsif v_match.home_side_kind = 'player' then
		-- Doubles (20261119124608): the side's seats, in order; singles: its one player.
		v_home := private.tdc_match_side_players(p_match_id, 'home');
	end if;

	if p_frame ? 'away_players' then
		select array_agg(e::uuid) into v_away
		from jsonb_array_elements_text(p_frame->'away_players') e;
	elsif v_match.away_side_kind = 'player' then
		v_away := private.tdc_match_side_players(p_match_id, 'away');
	end if;

	-- A team frame is given its two players when the lineups lock, and a
	-- scorer tapping in a result sends a payload that says nothing about who
	-- played. Fall back to the people already in the frame, so recording the
	-- result neither fails the check below nor empties the frame. Nothing
	-- changes for a singles match, where the two sides are the match's own
	-- players and were filled in above, or for doubles, where the page sends
	-- the list and replacing it wholesale is the point.
	if v_home is null or v_away is null then
		declare
			v_existing uuid;
		begin
			select id into v_existing from public.tbl_frames
			where match_id = p_match_id and frame_no = p_frame_no;

			if v_existing is not null then
				if v_home is null then
					select array_agg(player_id order by coalesce(play_order, 1)) into v_home
					from public.tbl_frame_participants where frame_id = v_existing and side = 'home';
				end if;
				if v_away is null then
					select array_agg(player_id order by coalesce(play_order, 1)) into v_away
					from public.tbl_frame_participants where frame_id = v_existing and side = 'away';
				end if;
			end if;
		end;
	end if;

	if v_status = 'complete' and (coalesce(array_length(v_home, 1), 0) = 0 or coalesce(array_length(v_away, 1), 0) = 0) then
		raise exception 'TDC (Error): a finished frame needs at least one player on each side.';
	end if;

	-- In a singles match the player is the side, so nobody else can appear.
	-- In doubles the pairs are fixed for the match (UV, 19 Nov;
	-- 20261119124608): the side's seats, in seat order, and nobody else.
	if v_match.home_side_kind = 'player' and v_home is not null
		and v_home <> private.tdc_match_side_players(p_match_id, 'home') then
		raise exception 'TDC (Error): the home side of this match is % and cannot be changed per frame.',
			case when array_length(private.tdc_match_side_players(p_match_id, 'home'), 1) > 1 then 'fixed' else 'one player' end;
	end if;
	if v_match.away_side_kind = 'player' and v_away is not null
		and v_away <> private.tdc_match_side_players(p_match_id, 'away') then
		raise exception 'TDC (Error): the away side of this match is % and cannot be changed per frame.',
			case when array_length(private.tdc_match_side_players(p_match_id, 'away'), 1) > 1 then 'fixed' else 'one player' end;
	end if;
	-- Who sits in a team frame is decided by the lineup and by
	-- tdc_swap_frame_player, which checks the team and the three reserve
	-- rules. A list sent here could name anybody, and being in a frame grants
	-- edit rights (audit A4), so it may only repeat the people already there.
	-- The fallback above fills an unsent side from those same people, which is
	-- what lets a frame keep a player who has since changed team.
	if v_match.home_side_kind = 'team' and v_match.away_side_kind = 'team'
		and (p_frame ? 'home_players' or p_frame ? 'away_players') then
		declare
			v_frame uuid;
		begin
			select id into v_frame from public.tbl_frames
			where match_id = p_match_id and frame_no = p_frame_no;

			if (select array_agg(x order by x) from unnest(v_home) x)
					is distinct from (select array_agg(player_id order by player_id) from public.tbl_frame_participants
						where frame_id = v_frame and side = 'home')
				or (select array_agg(x order by x) from unnest(v_away) x)
					is distinct from (select array_agg(player_id order by player_id) from public.tbl_frame_participants
						where frame_id = v_frame and side = 'away') then
				raise exception 'Who plays a frame on a team card comes from the lineup. To put a reserve in, use the picker under the frame.';
			end if;
		end;
	end if;

	-- The breaker has to be one of the people on the breaking side.
	if p_frame->>'break_player_id' is not null then
		if v_break is null then
			raise exception 'TDC (Error): a breaking player was given but not which side broke.';
		end if;
		if not ((p_frame->>'break_player_id')::uuid = any (
			case v_break when 'home' then v_home else v_away end
		)) then
			raise exception 'TDC (Error): the breaking player is not on the side that broke.';
		end if;
	end if;

	-- ── Write it ──
	insert into public.tbl_frames (
		match_id, frame_no, referee_player_id,
		break_side, break_side_manual, break_player_id, break_outcome,
		winner_side, result_event, status, abandon_reason,
		rack_started_at, started_at, ended_at, paused_seconds, clicker_log, points
	)
	values (
		p_match_id, p_frame_no, (p_frame->>'referee_player_id')::uuid,
		v_break, v_manual, (p_frame->>'break_player_id')::uuid, v_outcome,
		v_winner, v_event, v_status, p_frame->>'abandon_reason',
		(p_frame->>'rack_started_at')::timestamptz,
		(p_frame->>'started_at')::timestamptz,
		(p_frame->>'ended_at')::timestamptz,
		coalesce((p_frame->>'paused_seconds')::integer, 0),
		p_frame->'clicker_log',
		v_points
	)
	on conflict (match_id, frame_no) do update set
		referee_player_id = excluded.referee_player_id,
		break_side        = excluded.break_side,
		break_side_manual = excluded.break_side_manual,
		break_player_id   = excluded.break_player_id,
		break_outcome     = excluded.break_outcome,
		winner_side       = excluded.winner_side,
		result_event      = excluded.result_event,
		status            = excluded.status,
		abandon_reason    = excluded.abandon_reason,
		rack_started_at   = excluded.rack_started_at,
		started_at        = excluded.started_at,
		ended_at          = excluded.ended_at,
		paused_seconds    = excluded.paused_seconds,
		clicker_log       = excluded.clicker_log,
		points            = excluded.points
	returning id into v_frame_id;

	-- Replaced wholesale, so removing a player from a doubles frame works.
	delete from public.tbl_frame_participants where frame_id = v_frame_id;

	if v_home is not null then
		insert into public.tbl_frame_participants (frame_id, side, player_id, play_order)
		select v_frame_id, 'home', p.id,
			case when array_length(v_home, 1) > 1 then p.ord::smallint end
		from unnest(v_home) with ordinality as p(id, ord);
	end if;

	if v_away is not null then
		insert into public.tbl_frame_participants (frame_id, side, player_id, play_order)
		select v_frame_id, 'away', p.id,
			case when array_length(v_away, 1) > 1 then p.ord::smallint end
		from unnest(v_away) with ordinality as p(id, ord);
	end if;

	-- The card moved. A later frame's breaker may now follow from a different
	-- result, so rules-driven break sides are worked out again.
	perform public.tdc_rederive_break_sides(p_match_id);

	update public.tbl_matches
	set status       = case when status = 'scheduled' then 'in_progress' else status end,
		started_at   = coalesce(started_at, now()),
		card_version = card_version + 1
	where id = p_match_id;

	return v_frame_id;
end;
$function$;


-- ─── 7. Saving the points in play, and the first servers ───

-- The padel game in play's points, saved at every point (UV, 18 Dec), as
-- tdc_set_break_in_play saves the break event. Null clears them. The point
-- that wins the game is not saved here: it is the frame, tdc_record_frame.
create function public.tdc_set_points_in_play(p_match_id uuid, p_frame_no integer, p_points text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_match public.tbl_matches%rowtype;
	v_next integer;
	v_cid uuid;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select * into v_match from public.tbl_matches where id = p_match_id;
	if v_match.id is null then
		raise exception 'TDC (Error): match % not found.', p_match_id;
	end if;

	if not private.tdc_can_edit_match(p_match_id) then
		raise exception 'Only the people scoring this match can enter its points.';
	end if;

	if private.tdc_card_is_locked(p_match_id) then
		raise exception 'This scorecard is settled, so no game is in play.';
	end if;

	if v_match.rules->>'sport' is distinct from 'padel' then
		raise exception 'TDC (Error): points are kept for padel''s games, not for %.', coalesce(v_match.rules->>'sport', 'cue_sports');
	end if;

	p_points := nullif(p_points, '');
	if p_points is not null and private.tdc_padel_game_won(p_points,
			private.tdc_padel_game_kind(p_match_id, p_frame_no),
			coalesce(v_match.rules->>'deuce_rule', 'advantage')) is not null then
		raise exception 'TDC (Error): these points win the game, which is saved as its frame.';
	end if;

	select coalesce(max(frame_no), 0) + 1 into v_next from public.tbl_frames where match_id = p_match_id;
	if p_frame_no is distinct from v_next then
		raise exception 'Someone else has scored this match: game % is the one in play.', v_next
			using errcode = 'TDC01';
	end if;

	-- A point is not a change to the competition: its page is not told, as
	-- it would be at every point of every court (private.tdc_competition_changed
	-- sends once a transaction, and this says it has)
	v_cid := v_match.competition_id;
	if v_cid is not null then
		perform set_config('tdc.live_' || replace(v_cid::text, '-', ''), '1', true);
	end if;

	update public.tbl_matches
	set points_in_play = p_points,
		points_in_play_frame_no = case when p_points is null then null else p_frame_no end,
		points_in_play_card_version = case when p_points is null then null else v_match.card_version end
	where id = p_match_id;
end;
$$;

revoke execute on function public.tdc_set_points_in_play(uuid, integer, text) from public, anon;
grant execute on function public.tdc_set_points_in_play(uuid, integer, text) to authenticated;

-- Which seat of each side serves its first service game, from Match
-- settings (UV, 18 Dec). A side of one is seat 1. Does not move
-- card_version: the game in play keeps its points.
create function public.tdc_set_first_servers(p_match_id uuid, p_home smallint, p_away smallint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	if not exists (select 1 from public.tbl_matches where id = p_match_id) then
		raise exception 'TDC (Error): match % not found.', p_match_id;
	end if;

	if not private.tdc_can_edit_match(p_match_id) then
		raise exception 'You are not on this match and cannot change its settings.';
	end if;

	if private.tdc_card_is_locked(p_match_id) then
		raise exception 'This scorecard is settled and final.';
	end if;

	if p_home is null or p_home not in (1, 2) or p_away is null or p_away not in (1, 2) then
		raise exception 'TDC (Error): a first server is seat 1 or 2.';
	end if;
	if p_home > coalesce(array_length(private.tdc_match_side_players(p_match_id, 'home'), 1), 1)
		or p_away > coalesce(array_length(private.tdc_match_side_players(p_match_id, 'away'), 1), 1) then
		raise exception 'TDC (Error): that side has one player, who serves.';
	end if;

	update public.tbl_matches
	set home_first_server = p_home,
		away_first_server = p_away
	where id = p_match_id;
end;
$$;

revoke execute on function public.tdc_set_first_servers(uuid, smallint, smallint) from public, anon;
grant execute on function public.tdc_set_first_servers(uuid, smallint, smallint) to authenticated;


-- ─── 8. The resets ───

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
		points_in_play             = null,
		points_in_play_frame_no    = null,
		points_in_play_card_version = null,
		home_first_server          = 1,
		away_first_server          = 1,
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
		-- A team match is lineups to lock again, as they were left (20261213150000)
		update public.tbl_league_match_sides set locked_at = null, locked_by = null, by_cutoff = false where match_id = v_f.match_id;
		update public.tbl_matches set
			status                     = 'scheduled',
			started_at                 = null,
			ended_at                   = null,
			first_break_side           = null,
			referee_player_id          = null,
			break_in_play              = null,
			break_in_play_frame_no     = null,
			break_in_play_card_version = null,
			points_in_play             = null,
			points_in_play_frame_no    = null,
			points_in_play_card_version = null,
			home_first_server          = 1,
			away_first_server          = 1,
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
$function$;


-- ─── 4. Every padel ruleset kept: advantage at 40–40 ───
-- After the rules check knows it: a match's guard checks its new rules.

update public.tbl_series set rules = rules || '{"deuce_rule": "advantage"}'::jsonb
where rules->>'sport' = 'padel' and rules ? 'version' and not rules ? 'deuce_rule';
update public.tbl_competitions set rules = rules || '{"deuce_rule": "advantage"}'::jsonb
where rules->>'sport' = 'padel' and rules ? 'version' and not rules ? 'deuce_rule';
update public.tbl_stages set rules = rules || '{"deuce_rule": "advantage"}'::jsonb
where rules->>'sport' = 'padel' and rules ? 'version' and not rules ? 'deuce_rule';
update public.tbl_round_rules set rules = rules || '{"deuce_rule": "advantage"}'::jsonb
where rules->>'sport' = 'padel' and rules ? 'version' and not rules ? 'deuce_rule';
update public.tbl_tournaments set rules = rules || '{"deuce_rule": "advantage"}'::jsonb
where rules->>'sport' = 'padel' and rules ? 'version' and not rules ? 'deuce_rule';
update public.tbl_tournament_round_rules set rules = rules || '{"deuce_rule": "advantage"}'::jsonb
where rules->>'sport' = 'padel' and rules ? 'version' and not rules ? 'deuce_rule';
update public.tbl_leagues set rules = rules || '{"deuce_rule": "advantage"}'::jsonb
where rules->>'sport' = 'padel' and rules ? 'version' and not rules ? 'deuce_rule';
update public.tbl_matches set rules = rules || '{"deuce_rule": "advantage"}'::jsonb
where rules->>'sport' = 'padel' and rules ? 'version' and not rules ? 'deuce_rule';
