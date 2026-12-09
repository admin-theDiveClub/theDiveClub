-- A director's change to a tournament's or league's match rules reaches the
-- matches already under way (UV, 9 Dec: "Updating match settings by director
-- should update active matches as well"). Until now only a match nobody had
-- touched (no frame, no card event) took the new rules; every other kept the
-- rules it was made with, so switching breaks on for Talyah Demo left
-- Anisha v TestFour (4 frames) without its break cards.
--
-- The rule of 22 Oct (DECISIONS, "frozen onto each match at creation") stands
-- for what is settled: a match follows only while its card is open.
--   private.tdc_match_follows_rules  a match between players (a team night's
--     card keeps its rules: its frames are laid out by them), touched, not
--     abandoned, its card in progress or disputed and not published. Submitted,
--     agreed, approved and published cards keep theirs. True or false.
--   private.tdc_rules_changed        the keys whose values differ between the
--     old and the new rules (version and sport never follow onto a match).
--   private.tdc_rules_followed       the match's rules with only those keys
--     taken from the rules it would be made with now (UV's choice, 9 Dec: a
--     match given its own rule, a final's race to 7, keeps it); a key gone
--     from the new rules goes from the match.
--   private.tdc_follow_rules         what tdc_update_match_settings does once
--     its checks pass, for a director's change: the rules (refused quietly if
--     the two laid together are not a valid set, the match then counted as
--     kept), the card moved on, who broke worked out again, a special win the
--     rules no longer allow put back to a win. Copied from that function's
--     text, unchanged.
--   private.tdc_refreeze_tournament_matches, _league_matches: a second
--     argument, the keys changed; matches under way follow after the untouched
--     ones are re-frozen whole, as before. Their counts include them. Dropped
--     and made again, since a new argument with a default would leave two
--     functions a one-argument call could mean.
--   tdc_update_tournament, tdc_update_league, tdc_set_league_night_rules: pass
--     the keys their change holds (the rules before, against the rules after).
-- A round's own rules (tdc_set_round_rules) reach no match already made, as
-- before.
-- Every function's text is the reset database's with only these changes
-- (CLAUDE.md §9). No table references tbl_players, so private.tdc_merge_players
-- is unaffected.

CREATE OR REPLACE FUNCTION private.tdc_match_follows_rules(p_match_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select coalesce((
		select m.status is distinct from 'abandoned'
			and m.home_side_kind = 'player' and m.away_side_kind = 'player'
			and (exists (select 1 from public.tbl_frames fr where fr.match_id = m.id)
				or exists (select 1 from public.tbl_match_events ev where ev.match_id = m.id))
			and (private.tdc_card_state(m.id)->>'state') in ('in_progress', 'disputed')
			and not coalesce(private.tdc_is_published(m.id), false)
		from public.tbl_matches m
		where m.id = p_match_id
	), false);
$function$;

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
	where k not in ('version', 'sport')
		and (coalesce(p_old, '{}'::jsonb) -> k) is distinct from (coalesce(p_new, '{}'::jsonb) -> k);
$function$;

CREATE OR REPLACE FUNCTION private.tdc_rules_followed(p_match jsonb, p_now jsonb, p_changed text[])
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
	select case when p_changed is null or cardinality(p_changed) = 0 or p_now is null then p_match
		else (p_match - coalesce((select array_agg(k) from unnest(p_changed) k where not (p_now ? k)), '{}'::text[]))
			|| coalesce((select jsonb_object_agg(k, p_now -> k) from unnest(p_changed) k where p_now ? k), '{}'::jsonb)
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
		(side_size, play) = (select s.side_size, s.play from private.tdc_match_shape(p_match_id, p_rules) s),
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

revoke all on function private.tdc_match_follows_rules(uuid) from public, anon, authenticated;
revoke all on function private.tdc_rules_changed(jsonb, jsonb) from public, anon, authenticated;
revoke all on function private.tdc_rules_followed(jsonb, jsonb, text[]) from public, anon, authenticated;
revoke all on function private.tdc_follow_rules(uuid, jsonb) from public, anon, authenticated;

DROP FUNCTION private.tdc_refreeze_tournament_matches(uuid);
DROP FUNCTION private.tdc_refreeze_league_matches(uuid);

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
		where m.id = tm.id and tm.untouched and tm.new_rules is distinct from tm.old_rules
		returning m.id
	)
	select (select count(*) from upd),
		(select count(*) from tm where not tm.untouched and tm.new_rules is distinct from tm.old_rules)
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
			(side_size, play) = (select s.side_size, s.play from private.tdc_match_shape(m.id, lm.new_rules) s)
		from lm
		where m.id = lm.id and lm.untouched and lm.new_rules is distinct from lm.old_rules
		returning m.id
	)
	select (select count(*) from upd),
		(select count(*) from lm where not lm.untouched and lm.new_rules is distinct from lm.old_rules)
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

revoke all on function private.tdc_refreeze_tournament_matches(uuid, text[]) from public, anon, authenticated;
revoke all on function private.tdc_refreeze_league_matches(uuid, text[]) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tdc_update_tournament(p_tournament_id uuid, p_name text DEFAULT NULL::text, p_rules jsonb DEFAULT NULL::jsonb, p_format text DEFAULT NULL::text, p_status text DEFAULT NULL::text, p_starts_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_clear_starts_at boolean DEFAULT false, p_max_entrants integer DEFAULT NULL::integer, p_entry_fee_credits integer DEFAULT NULL::integer, p_notes text DEFAULT NULL::text, p_third_place boolean DEFAULT NULL::boolean, p_progression text DEFAULT NULL::text, p_create_matches text DEFAULT NULL::text, p_auto_status boolean DEFAULT false, p_entry_mode text DEFAULT NULL::text, p_paid_confirms boolean DEFAULT NULL::boolean, p_is_listed boolean DEFAULT NULL::boolean, p_clear_max_entrants boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t public.tbl_tournaments%rowtype;
	v_p public.tbl_tournament_posters%rowtype;
	v_frozen jsonb := jsonb_build_object('matches_updated', 0, 'matches_kept', 0);
	v_redraw boolean := false;
	v_r public.tbl_tournaments%rowtype;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change it.';
	end if;

	if p_rules is not null then
		perform private.tdc_check_match_rules(p_rules);
	end if;

	-- A draw is a draft until play starts (29 Nov, UV): until then the
	-- format and third place may change and the draw is made again for them;
	-- once a match is started they are fixed.
	if (p_format is not null and p_format <> v_t.format)
		or (p_third_place is not null and p_third_place <> v_t.third_place) then
		if private.tdc_tournament_play_started(p_tournament_id) then
			raise exception 'A match has started, so the format is fixed.';
		end if;
		v_redraw := exists (select 1 from public.tbl_tournament_fixtures where tournament_id = p_tournament_id);
	end if;

	-- Notes are not carried (A29): nothing shows them, and no page sends any.
	if nullif(trim(p_notes), '') is not null then
		raise exception 'TDC (Error): a tournament''s notes are no longer kept.';
	end if;

	-- Written to its series, competition and stage (stage 3, row 5).
	v_r := v_t;
	v_r.name              := coalesce(trim(p_name), v_t.name);
	v_r.rules             := coalesce(p_rules, v_t.rules);
	v_r.format            := coalesce(p_format, v_t.format);
	v_r.status            := coalesce(p_status, v_t.status);
	v_r.status_manual     := case
			when p_auto_status then false
			when p_status is not null then true
			else v_t.status_manual
		end;
	v_r.starts_at         := case when p_clear_starts_at then null else coalesce(p_starts_at, v_t.starts_at) end;
	v_r.max_entrants      := case when p_clear_max_entrants then null else coalesce(p_max_entrants, v_t.max_entrants) end;
	v_r.entry_fee_credits := coalesce(p_entry_fee_credits, v_t.entry_fee_credits);
	v_r.third_place       := coalesce(p_third_place, v_t.third_place);
	v_r.progression       := coalesce(p_progression, v_t.progression);
	v_r.create_matches    := coalesce(p_create_matches, v_t.create_matches);
	v_r.entry_mode        := coalesce(p_entry_mode, v_t.entry_mode);
	v_r.paid_confirms     := coalesce(p_paid_confirms, v_t.paid_confirms);
	v_r.is_listed         := coalesce(p_is_listed, v_t.is_listed);
	perform private.tdc_put_tournament(v_r);

	-- Visible on shares the poster (UV, 5 Nov). One that exists is rebuilt
	-- with the choices it already has, so the director's names-and-draw
	-- settings stand; with none, the poster's own defaults.
	if p_is_listed then
		select * into v_p from public.tbl_tournament_posters where tournament_id = p_tournament_id;
		perform public.tdc_publish_poster(p_tournament_id,
			coalesce(v_p.include_entrants, false), coalesce(v_p.include_draw, false), true);
	end if;

	-- After the rules are written, because the re-freeze reads them back
	-- through private.tdc_rules_for_round (as tdc_update_league does).
	if p_rules is not null then
		v_frozen := private.tdc_refreeze_tournament_matches(p_tournament_id, private.tdc_rules_changed(v_t.rules, p_rules));
	end if;

	if v_redraw then
		perform private.tdc_redraw_draft(p_tournament_id);
	end if;

	return v_frozen;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_update_league(p_league_id uuid, p_name text DEFAULT NULL::text, p_rules jsonb DEFAULT NULL::jsonb, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_s record;
	v_frozen jsonb := jsonb_build_object('matches_updated', 0, 'matches_kept', 0);
	v_put public.tbl_leagues%rowtype;
	v_was jsonb;
begin
	if not exists (select 1 from public.tbl_leagues where id = p_league_id) then
		raise exception 'TDC (Error): league % not found.', p_league_id;
	end if;

	if not private.tdc_can_manage_league(p_league_id) then
		raise exception 'Only the people running this league can change it.';
	end if;

	if p_rules is not null then
		perform private.tdc_check_league_rules(p_rules);

		-- Every season lays its own changes over these. A league rule that
		-- makes one of them invalid is refused here, not discovered when the
		-- season's first match is created.
		for v_s in
			select id, name, rules_overrides from public.tbl_league_seasons where league_id = p_league_id
		loop
			begin
				perform private.tdc_check_league_rules(p_rules || v_s.rules_overrides);
			exception when others then
				raise exception 'Those rules would leave "%" with an invalid ruleset: %', v_s.name, sqlerrm;
			end;
		end loop;
	end if;

	-- Notes are not carried (A29): nothing shows them, and no page sends any.
	if nullif(trim(p_notes), '') is not null then
		raise exception 'TDC (Error): a league''s notes are no longer kept.';
	end if;

	-- Its series, and its seasons take its team size (stage 3, row 5).
	select * into v_put from public.tbl_leagues where id = p_league_id;
	v_was := v_put.rules;
	v_put.name  := coalesce(trim(p_name), v_put.name);
	v_put.rules := coalesce(p_rules, v_put.rules);
	perform private.tdc_put_league(v_put);
	if p_rules is not null then
		perform private.tdc_singles_fill_teams(c.id) from public.tbl_competitions c where c.series_id = p_league_id;
	end if;

	-- After the league's rules are written, because the re-freeze reads them
	-- back through private.tdc_rules_for_league_season.
	if p_rules is not null then
		v_frozen := private.tdc_refreeze_league_matches(p_league_id, private.tdc_rules_changed(v_was, p_rules));
	end if;

	return v_frozen;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_set_league_night_rules(p_stage_id uuid, p_rules jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_season uuid;
	v_league uuid;
	v_rules  jsonb := coalesce(p_rules, '{}'::jsonb);
	v_was    jsonb;
begin
	select st.competition_id, c.series_id into v_season, v_league
	from public.tbl_stages st
	join public.tbl_competitions c on c.id = st.competition_id
	where st.id = p_stage_id and private.tdc_is_league_season(st.competition_id);

	if v_season is null then
		raise exception 'TDC (Error): night % not found.', p_stage_id;
	end if;

	if not coalesce(private.tdc_can_run_league(v_season), false) then
		raise exception 'Only the people running this league can change a night''s rules.';
	end if;

	if jsonb_typeof(v_rules) <> 'object' then
		raise exception 'TDC (Error): a night''s rules must be a json object.';
	end if;

	if v_rules ?| array['sport', 'version', 'team_size'] then
		raise exception 'TDC (Error): a night cannot change the sport, the rules'' version or the team size.';
	end if;

	-- The rules a match of this night would be made with, checked whole
	perform private.tdc_check_league_rules(private.tdc_rules_for_league_season(v_season) || v_rules);

	select rules into v_was from public.tbl_stages where id = p_stage_id;
	update public.tbl_stages set rules = v_rules where id = p_stage_id;

	-- Matches already made take the night's rules too: untouched ones whole,
	-- ones under way the rules that changed
	return private.tdc_refreeze_league_matches(v_league, private.tdc_rules_changed(v_was, v_rules));
end;
$function$;
