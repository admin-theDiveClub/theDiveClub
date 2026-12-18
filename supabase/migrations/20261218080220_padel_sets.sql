-- Padel is won on sets (18 Dec 2026). docs/systems/matches.md, "Sets";
-- docs/design/competitions.md §1.1.
--
-- UV, 18 Dec: games to win a set is a setting, 6 to start, with a tie-break
-- game at 6–6 (4 for short sets); the deciding set a switch, a full set or a
-- super tie-break (first to 10), a full set to start.
--
--   - Sets is a win condition beside race to and best of, padel's alone: the
--     best of 1, 3 or 5 sets.
--   - Padel's rulesets gain two keys: set_games (1 to 9) and deciding_set
--     (full or super_tiebreak). Every padel ruleset already kept gets them at
--     6 and full. None is won on sets yet, so no score moves (read on
--     production 18 Dec: five padel matches, all a race to).
--   - A game is still a frame, the only record. A set is counted from them,
--     in order (private.tdc_match_sets): won at set_games with two clear, or
--     at set_games + 1 after the tie-break game at set_games all. A super
--     tie-break deciding set is one game, its points not held yet.
--   - A match won on sets scores its sets (private.tdc_counted_score), so
--     every reader of private.tdc_match_score counts sets for it: a fixture's
--     outcome, standings, the feed, the profile. Its frames stay its games
--     for the statistics.
--
-- Patched from the definitions of a freshly reset local database (18 Dec,
-- through 20261218062912), each replacement counted.

-- ─── Sets, counted from games ───

-- A match's sets in order, the one in play last with no winner. None for a
-- match not won on sets. As TDCMatchDef.setsOf counts them on the page.
create function private.tdc_match_sets(p_match_id uuid)
returns table (set_no integer, home_games integer, away_games integer, winner_side text, super_tiebreak boolean)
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
	v_no integer := 1;
	v_tb boolean;
	v_won text;
	v_f record;
begin
	select m.rules into v_rules from public.tbl_matches m where m.id = p_match_id;
	if v_rules->>'win_condition_type' is distinct from 'sets' then return; end if;
	v_games := (v_rules->>'set_games')::integer;
	v_need  := (v_rules->>'win_condition_target')::integer / 2 + 1;
	v_super := v_rules->>'deciding_set' = 'super_tiebreak';
	for v_f in
		select f.winner_side from public.tbl_frames f
		where f.match_id = p_match_id and f.status = 'complete' and f.winner_side in ('home', 'away')
		order by f.frame_no
	loop
		-- The deciding set as a super tie-break: one game decides it
		v_tb := v_super and v_need > 1 and v_sh = v_need - 1 and v_sa = v_need - 1;
		if v_f.winner_side = 'home' then v_h := v_h + 1; else v_a := v_a + 1; end if;
		v_won := case
			when v_tb then v_f.winner_side
			when greatest(v_h, v_a) >= v_games and (abs(v_h - v_a) >= 2 or greatest(v_h, v_a) = v_games + 1)
				then case when v_h > v_a then 'home' else 'away' end
		end;
		if v_won is not null then
			set_no := v_no; home_games := v_h; away_games := v_a; winner_side := v_won; super_tiebreak := v_tb;
			return next;
			if v_won = 'home' then v_sh := v_sh + 1; else v_sa := v_sa + 1; end if;
			v_no := v_no + 1;
			v_h := 0;
			v_a := 0;
		end if;
	end loop;
	if v_h + v_a > 0 then
		set_no := v_no; home_games := v_h; away_games := v_a; winner_side := null;
		super_tiebreak := v_super and v_need > 1 and v_sh = v_need - 1 and v_sa = v_need - 1;
		return next;
	end if;
end;
$$;
revoke execute on function private.tdc_match_sets(uuid) from public, anon;
grant execute on function private.tdc_match_sets(uuid) to authenticated;

-- The score a match's card counts, before any director's: its frames won, or
-- for a match won on sets its sets won. The one place that says which.
create function private.tdc_counted_score(p_match_id uuid)
returns table (home integer, away integer)
language sql
stable
security definer
set search_path = ''
as $$
	select
		case when m.rules->>'win_condition_type' = 'sets'
			then (select count(*)::integer from private.tdc_match_sets(m.id) s where s.winner_side = 'home')
			else (select count(*)::integer from public.tbl_frames f where f.match_id = m.id and f.status = 'complete' and f.winner_side = 'home') end,
		case when m.rules->>'win_condition_type' = 'sets'
			then (select count(*)::integer from private.tdc_match_sets(m.id) s where s.winner_side = 'away')
			else (select count(*)::integer from public.tbl_frames f where f.match_id = m.id and f.status = 'complete' and f.winner_side = 'away') end
	from public.tbl_matches m
	where m.id = p_match_id;
$$;
revoke execute on function private.tdc_counted_score(uuid) from public, anon;
grant execute on function private.tdc_counted_score(uuid) to authenticated;

-- ─── The score reads it ───

CREATE OR REPLACE FUNCTION private.tdc_match_score(p_match_id uuid)
 RETURNS TABLE(home_score integer, away_score integer, overridden boolean, stale boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select
		coalesce(o.home_score, (select c.home from private.tdc_counted_score(p_match_id) c)),
		coalesce(o.away_score, (select c.away from private.tdc_counted_score(p_match_id) c)),
		o.match_id is not null,
		-- The frames have moved since the coordinator set this. The override
		-- still stands; it is flagged for review rather than dropped.
		coalesce(o.card_version <> m.card_version, false)
	from public.tbl_matches m
	left join public.tbl_match_result_override o on o.match_id = m.id
	where m.id = p_match_id;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_set_match_override(p_match_id uuid, p_home_score integer, p_away_score integer, p_reason text, p_mode text DEFAULT 'publish'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_m    public.tbl_matches%rowtype;
	v_me   uuid;
	v_home integer;
	v_away integer;
begin
	select * into v_m from public.tbl_matches where id = p_match_id;
	if v_m.id is null then
		raise exception 'TDC (Error): match % not found.', p_match_id;
	end if;

	if not private.tdc_can_override_match(p_match_id) then
		raise exception 'Only the people running the competition this match belongs to can set its score.';
	end if;

	if nullif(trim(coalesce(p_reason, '')), '') is null or char_length(trim(p_reason)) < 3 then
		raise exception 'Setting a score by hand needs a reason.';
	end if;

	if p_home_score is null or p_away_score is null or p_home_score < 0 or p_away_score < 0 then
		raise exception 'TDC (Error): a score needs two numbers, neither of them negative.';
	end if;

	if p_mode is null or p_mode not in ('publish', 'draft', 'final') then
		raise exception 'TDC (Error): a score is saved to publish, as a draft or as final, not "%".', p_mode;
	end if;

	-- A draft re-opens the match (20261127195047, UV: "none of the matches
	-- are settled"): the card moves on a version, so an approval or a
	-- submission of the old one no longer stands and the card is not locked,
	-- and a match that had ended is open again (in progress if it has frames,
	-- else scheduled). Until then a score changed after Lock it left the card
	-- approved but the score unpublished: locked, its lag refused, and no
	-- Publish or Send back on the page.
	if p_mode = 'draft' then
		update public.tbl_matches
		set card_version = card_version + 1,
			status = case when status = 'complete' then
					case when exists (select 1 from public.tbl_frames fr where fr.match_id = p_match_id)
						then 'in_progress' else 'scheduled' end
				else status end,
			ended_at = case when status = 'complete' then null else ended_at end
		where id = p_match_id
		returning * into v_m;
	end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());

	-- The score the card counts: frames, or sets where it is won on sets
	select c.home, c.away into v_home, v_away from private.tdc_counted_score(p_match_id) c;

	insert into public.tbl_match_result_override
		(match_id, home_score, away_score, reason, set_by, counted_home, counted_away, card_version, published_at)
	values
		(p_match_id, p_home_score, p_away_score, trim(p_reason), v_me, v_home, v_away, v_m.card_version,
			case when p_mode = 'draft' then null else now() end)
	on conflict (match_id) do update set
		home_score   = excluded.home_score,
		away_score   = excluded.away_score,
		reason       = excluded.reason,
		set_by       = excluded.set_by,
		set_at       = now(),
		counted_home = excluded.counted_home,
		counted_away = excluded.counted_away,
		card_version = excluded.card_version,
		published_at = excluded.published_at;

	-- Final: the director's whole result, so the match ends as approving it
	-- (tdc_approve_card) and moving a player through (tdc_move_through) end it.
	if p_mode = 'final' then
		update public.tbl_matches
		set status   = case when status in ('scheduled', 'in_progress') then 'complete' else status end,
			ended_at = coalesce(ended_at, now())
		where id = p_match_id;
	end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_my_feed(p_limit integer DEFAULT 10)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with me as (
		select id from public.tbl_players where user_id = (select auth.uid())
	),
	followed as (
		select f.followed_id as id
		from public.tbl_player_follows f
		where f.follower_id = (select id from me)
	),
	seen as (
		select m.id as match_id, m.home_player_id as player_id, 'home' as side
		from public.tbl_matches m
		where m.home_player_id in (select id from followed)
		union
		select m.id, m.away_player_id, 'away'
		from public.tbl_matches m
		where m.away_player_id in (select id from followed)
		union
		select f.match_id, fp.player_id, fp.side
		from public.tbl_frame_participants fp
		join public.tbl_frames f on f.id = fp.frame_id
		where fp.player_id in (select id from followed)
	),
	counted as (
		select m.*,
			m.home_side_kind = 'team' and m.away_side_kind = 'team' as team_match,
			coalesce(m.started_at, m.scheduled_at, m.created_at) as played_at,
			(select ms.home_score from private.tdc_match_score(m.id) ms) as home_frames,
			(select ms.away_score from private.tdc_match_score(m.id) ms) as away_frames
		from public.tbl_matches m
		where m.status in ('in_progress', 'complete')
			and m.id in (select match_id from seen)
	),
	judged as (
		select c.*,
			case
				when c.status = 'complete' then true
				when c.team_match then
					private.tdc_card_state(c.id)->>'state' in ('awaiting', 'agreed', 'approved', 'disputed')
					or (exists (select 1 from public.tbl_frames f where f.match_id = c.id)
						and not exists (select 1 from public.tbl_frames f where f.match_id = c.id and f.status not in ('complete', 'abandoned')))
				when c.rules->>'win_condition_type' = 'race_to'
					and greatest(c.home_frames, c.away_frames) >= (c.rules->>'win_condition_target')::integer then true
				when c.rules->>'win_condition_type' in ('best_of', 'sets')
					and greatest(c.home_frames, c.away_frames) > (c.rules->>'win_condition_target')::integer / 2 then true
				else private.tdc_card_state(c.id)->>'state' in ('awaiting', 'agreed', 'approved', 'disputed')
			end as finished
		from counted c
	),
	shown as (
		select * from judged
		order by finished, played_at desc, id
		limit greatest(1, least(coalesce(p_limit, 10), 200)) + 1
	)
	select jsonb_build_object(
		'follows', exists (select 1 from followed),
		'more', (select count(*) from shown) > greatest(1, least(coalesce(p_limit, 10), 200)),
		'rows', coalesce((
			select jsonb_agg(jsonb_build_object(
				'id', s.id,
				'team_match', s.team_match,
				'finished', s.finished,
				-- Doubles (20261119124608): "Alice & Bob" in place of seat 1's name.
				'home', case when s.home_side_kind = 'team' then coalesce(ht.name, 'Team') else coalesce(private.tdc_doubles_side_name(s.id, 'home'), hp.display_name, 'TDC (Error)') end,
				'away', case when s.away_side_kind = 'team' then coalesce(awt.name, 'Team') else coalesce(private.tdc_doubles_side_name(s.id, 'away'), ap.display_name, 'TDC (Error)') end,
				'home_frames', s.home_frames,
				'away_frames', s.away_frames,
				'played_at', s.played_at,
				'win_condition', s.rules->>'win_condition_type',
				'target', (s.rules->>'win_condition_target')::integer,
				'competition', coalesce(lg.name, tn.name),
				'players', who.names,
				'avatar_path', who.avatar_path,
				'team_picture', case when who.side = 'home' then ht.picture_path else awt.picture_path end
			) order by s.finished, s.played_at desc, s.id)
			from (
				select * from shown
				order by finished, played_at desc, id
				limit greatest(1, least(coalesce(p_limit, 10), 200))
			) s
			cross join lateral (
				select jsonb_agg(x.display_name order by x.display_name) as names,
					(array_agg(x.avatar_path order by x.display_name))[1] as avatar_path,
					(array_agg(x.side order by x.display_name))[1] as side
				from (
					select p.display_name, p.avatar_path, min(e.side) as side
					from seen e
					join public.tbl_players p on p.id = e.player_id
					where e.match_id = s.id
					group by p.id, p.display_name, p.avatar_path
				) x
			) who
			left join public.tbl_players hp on hp.id = s.home_player_id
			left join public.tbl_players ap on ap.id = s.away_player_id
			left join lateral private.tdc_team_of(s.home_team_id) ht on true
			left join lateral private.tdc_team_of(s.away_team_id) awt on true
			left join lateral (select private.tdc_league_season_of_match(s.id) as league_season_id) lf on true
			left join public.tbl_competitions ls on ls.id = lf.league_season_id
			left join public.tbl_series lg on lg.id = ls.series_id
			left join lateral (select private.tdc_match_competition(s.id) as tournament_id) tf on true
			left join public.tbl_competitions tn on tn.id = tf.tournament_id
		), '[]'::jsonb)
	);
$function$;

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
				when 'sets' then coalesce(v_target, 1) / 2 + 1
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
$function$;


-- ─── Sets in the rules ───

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
	v_v4_padel text[] := v_v4_cue_sports || array['set_games', 'deciding_set'];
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


-- ─── Every padel ruleset kept gets the two keys, at their starting values ───
-- After the rules check knows them: a match's guard checks its new rules.

update public.tbl_series set rules = rules || '{"set_games": 6, "deciding_set": "full"}'::jsonb
where rules->>'sport' = 'padel' and rules ? 'version' and not rules ? 'set_games';
update public.tbl_competitions set rules = rules || '{"set_games": 6, "deciding_set": "full"}'::jsonb
where rules->>'sport' = 'padel' and rules ? 'version' and not rules ? 'set_games';
update public.tbl_stages set rules = rules || '{"set_games": 6, "deciding_set": "full"}'::jsonb
where rules->>'sport' = 'padel' and rules ? 'version' and not rules ? 'set_games';
update public.tbl_round_rules set rules = rules || '{"set_games": 6, "deciding_set": "full"}'::jsonb
where rules->>'sport' = 'padel' and rules ? 'version' and not rules ? 'set_games';
update public.tbl_tournaments set rules = rules || '{"set_games": 6, "deciding_set": "full"}'::jsonb
where rules->>'sport' = 'padel' and rules ? 'version' and not rules ? 'set_games';
update public.tbl_tournament_round_rules set rules = rules || '{"set_games": 6, "deciding_set": "full"}'::jsonb
where rules->>'sport' = 'padel' and rules ? 'version' and not rules ? 'set_games';
update public.tbl_leagues set rules = rules || '{"set_games": 6, "deciding_set": "full"}'::jsonb
where rules->>'sport' = 'padel' and rules ? 'version' and not rules ? 'set_games';
update public.tbl_matches set rules = rules || '{"set_games": 6, "deciding_set": "full"}'::jsonb
where rules->>'sport' = 'padel' and rules ? 'version' and not rules ? 'set_games';
