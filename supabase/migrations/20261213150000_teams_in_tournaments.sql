-- Teams in a tournament: the team scorecard (UV, 13 Dec;
-- docs/design/home-cue-sports.md, step 6).
--
--   1. A tournament whose teams play as individuals (play frame_by_frame) has
--      one win condition, from its team size: everybody on one team plays
--      everybody on the other once, and the most frames wins.
--      private.tdc_rules_for_round reads it so, so the match, the poster and
--      the rounds all agree; the race kept on the tournament is untouched and
--      is back once it is doubles or one a side again.
--   2. Its fixture makes a team match: both lineups start in their teams'
--      order, and each captain (or whoever runs it) locks theirs, as a
--      league's. A team's players changed before its frames are made change
--      the lineup not yet locked.
--   3. The lineup functions read a league's team from the season, anybody
--      else's from its members (private.tdc_team_in_match).
--   4. Signing: both captains publish it; where the tournament asks for no
--      approval, the first signature is both teams'.
--
-- Function text is patched from the live definitions, never retyped.

-- ── 1. Its win condition ──
create function private.tdc_every_frame_rules(p_rules jsonb, p_size integer)
returns jsonb language sql immutable set search_path = '' as $$
	select p_rules || jsonb_build_object('team_size', p_size, 'rotation', null,
		'win_condition_type', 'fixed_frames', 'win_condition_target', p_size * p_size, 'max_match_minutes', 0,
		'lineup_cutoff_hours', 0, 'strict_frame_order', false, 'version', 3);
$$;
comment on function private.tdc_every_frame_rules(jsonb, integer) is
	'A team match''s rules: everybody on one team against everybody on the other, once.';
revoke all on function private.tdc_every_frame_rules(jsonb, integer) from public, anon, authenticated;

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
	cross join lateral (select (sr.rules - 'version' - 'sport') || t.rules
		|| coalesce((select r.rules
			  from public.tbl_round_rules r
			  join public.tbl_stages st on st.id = r.stage_id
			  where st.competition_id = p_tournament_id
				and st.position = 1
				and r.bracket = p_bracket
				and r.round = p_round), '{}'::jsonb)
		|| '{"team_size": 0, "version": 3}'::jsonb as rules) x
	where t.id = p_tournament_id
		and sr.called = 'tournament';
$function$;

CREATE OR REPLACE FUNCTION public.tdc_set_fixture_rules(p_fixture_id uuid, p_rules jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f public.tbl_tournament_fixtures%rowtype;
begin
	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;
	if not private.tdc_can_run_tournament(v_f.tournament_id) then
		raise exception 'Only the people running this tournament can set a match''s win condition.';
	end if;
	if v_f.match_id is not null then
		raise exception 'This match has started: its win condition is set on the match itself.';
	end if;
	if p_rules is not null and (select play from public.tbl_competitions where id = v_f.tournament_id) = 'frame_by_frame' then
		raise exception 'A team match is everybody against everybody once, so its win condition follows the team size.';
	end if;
	if p_rules is not null then
		if jsonb_typeof(p_rules) <> 'object' or (p_rules - array['win_condition_type', 'win_condition_target', 'max_match_minutes']) <> '{}'::jsonb then
			raise exception 'TDC (Error): a match''s own rules are its win condition alone.';
		end if;
		perform private.tdc_check_match_rules(private.tdc_rules_for_round(v_f.tournament_id, v_f.bracket, v_f.round) || p_rules);
	end if;
	update public.tbl_fixtures set rules = p_rules where id = p_fixture_id;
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

	-- A social team match plays everybody against everybody, whatever else changes
	if private.tdc_social_team_match(p_match_id) then
		p_rules := private.tdc_social_team_rules(p_rules, private.tdc_team_size(v_rules));
	end if;
	-- and so does a tournament's (20261213150000)
	if private.tdc_match_competition(p_match_id) is not null
		and (select play from public.tbl_matches where id = p_match_id) = 'frame_by_frame' then
		p_rules := private.tdc_every_frame_rules(p_rules, private.tdc_team_size(v_rules));
	end if;
	perform private.tdc_check_match_rules(p_rules);

	if p_first_break_side is not null and p_first_break_side not in ('home', 'away') then
		raise exception 'TDC (Error): first_break_side must be home or away, not "%".', p_first_break_side;
	end if;

	update public.tbl_matches
	set rules            = p_rules,
		(side_size, play) = (select s.side_size, s.play from private.tdc_match_shape(p_match_id, p_rules) s),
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

-- ── 2. Its match ──
create function private.tdc_team_in_match(p_match_id uuid, p_player_id uuid)
returns uuid language sql stable security definer set search_path = '' as $$
	-- The team in this match a player plays for: a league's from its season,
	-- anybody else's from its members. Null for somebody on neither, or away.
	select case when private.tdc_league_season_of_match(m.id) is not null then (
			select e.team_id from public.tbl_league_season_entrants e
			where e.league_season_id = private.tdc_league_season_of_match(m.id) and e.player_id = p_player_id and e.status = 'active')
		else (
			select e.entity_id from public.tbl_members e
			where e.entity_id in (m.home_team_id, m.away_team_id) and e.player_id = p_player_id and coalesce(e.status, 'active') = 'active'
			limit 1) end
	from public.tbl_matches m where m.id = p_match_id;
$$;
revoke all on function private.tdc_team_in_match(uuid, uuid) from public, anon, authenticated;

create function private.tdc_fill_lineup(p_match_id uuid, p_side text)
returns void language plpgsql security definer set search_path = '' as $$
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
	where x.n <= private.tdc_team_size(v_m.rules);
end;
$$;
revoke all on function private.tdc_fill_lineup(uuid, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tdc_create_fixture_match(p_fixture_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f    public.tbl_tournament_fixtures%rowtype;
	v_t    public.tbl_tournaments%rowtype;
	v_home uuid;
	v_away uuid;
	v_he   uuid;
	v_ae   uuid;
	v_c    public.tbl_competitions%rowtype;
	v_side record;
	v_id   uuid;
begin
	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	if not private.tdc_can_run_tournament(v_f.tournament_id) then
		raise exception 'Only the people running this tournament can start its matches.';
	end if;

	if v_f.match_id is not null then
		return v_f.match_id;
	end if;

	if v_f.advanced_entrant_id is not null then
		raise exception 'This fixture was already settled without being played, so it has no match.';
	end if;

	if v_f.home_entrant_id is null or v_f.away_entrant_id is null then
		raise exception 'Both sides have to be known before this fixture can be played.';
	end if;

	select * into v_t from public.tbl_tournaments where id = v_f.tournament_id;

	select * into v_c from public.tbl_competitions where id = v_f.tournament_id;

	-- Each side, and the player it is written by: a player themselves, a
	-- pair's first (20261213140000)
	select entity_id into v_he from public.tbl_entries where id = v_f.home_entrant_id;
	select entity_id into v_ae from public.tbl_entries where id = v_f.away_entrant_id;
	for v_side in select p.display_name, e.id from public.tbl_entries e cross join lateral private.tdc_entry_person(e.id) p
		where e.id in (v_f.home_entrant_id, v_f.away_entrant_id) and not private.tdc_side_ready(e.id) loop
		raise exception '% needs % players before its match can start. Add them on its screen.', v_side.display_name, v_c.side_size;
	end loop;
	v_home := (private.tdc_side_seats(v_he))[1];
	v_away := (private.tdc_side_seats(v_ae))[1];

	insert into public.tbl_matches (
		created_by, venue_id, rules,
		home_side_kind, home_player_id, home_team_id,
		away_side_kind, away_player_id, away_team_id,
		home_entity_id, away_entity_id, competition_id, stage_id, side_size, play, scotch,
		-- The tournament's own sanctioning carries onto its matches. It is an
		-- authorisation fact in both places, never a ruleset key, so it
		-- propagates rather than being decided again per match.
		sanctioned, sanctioned_at, sanctioned_by
	)
	values (
		-- The round's own ruleset where it has one, the tournament's
		-- otherwise. Added 20261022140000; this is the moment the rules
		-- are frozen onto the match, so it is the only place that has to
		-- know rounds can differ.
		(select auth.uid()), v_t.venue_id,
		-- and the match's own win condition over them, where its place has one
		-- (tbl_fixtures.rules, 5 Dec: the tournament page's match card)
		private.tdc_rules_for_round(v_f.tournament_id, v_f.bracket, v_f.round)
			|| case when v_c.play = 'frame_by_frame' then '{}'::jsonb else coalesce((select rules from public.tbl_fixtures where id = p_fixture_id), '{}'::jsonb) end,
		-- Two teams whose players play as individuals: a team match
		-- (20261213150000); anybody else a player, a pair by its first
		case when v_c.play = 'frame_by_frame' then 'team' else 'player' end,
		case when v_c.play <> 'frame_by_frame' then v_home end, case when v_c.play = 'frame_by_frame' then v_he end,
		case when v_c.play = 'frame_by_frame' then 'team' else 'player' end,
		case when v_c.play <> 'frame_by_frame' then v_away end, case when v_c.play = 'frame_by_frame' then v_ae end,
		-- Its sides, place and shape, written with it (stage 3, row 3): the
		-- tournament's stage, its side size and play.
		v_he, v_ae,
		v_f.tournament_id, (select stage_id from public.tbl_fixtures where id = p_fixture_id),
		v_c.side_size, v_c.play, v_c.scotch,
		v_t.sanctioned,
		case when v_t.sanctioned then now() end,
		case when v_t.sanctioned then (select auth.uid()) end
	)
	returning id into v_id;

	update public.tbl_fixtures set match_id = v_id where id = p_fixture_id;
	if v_c.play = 'frame_by_frame' then
		perform private.tdc_fill_lineup(v_id, 'home');
		perform private.tdc_fill_lineup(v_id, 'away');
	end if;

	-- Both players, now there is something to play. Added 20261022100000.
	-- This is the single place a tournament match comes into existence —
	-- automatic progression and a TD pressing Start match both arrive here —
	-- so one patch covers UV's "notify for auto-progression too".
	declare
		v_me    uuid := private.tdc_me();
		v_hname text;
		v_aname text;
		v_where text := 'Round ' || v_f.round || ' · Match ' || v_f."position";
	begin
		-- Only while Running (UV, 10 Dec): a status held by hand at anything
		-- else tells them when it becomes Running (tdc_update_tournament).
		if private.tdc_tournament_status(v_f.tournament_id) is distinct from 'in_progress' then
			return v_id;
		end if;
		select display_name into v_hname from private.tdc_side_person(v_he);
		select display_name into v_aname from private.tdc_side_person(v_ae);

		perform private.tdc_notify(x.id, 'tournament', 'match_ready',
			'Your match is ready',
			v_where || ' — you are playing ' || coalesce(v_aname, 'your opponent') || '.',
			case when v_c.play = 'frame_by_frame' then '/match/?m=' else '/match/?id=' end || v_id, v_id, v_f.tournament_id, v_me)
		from unnest(private.tdc_side_seats(v_he)) x(id);

		perform private.tdc_notify(x.id, 'tournament', 'match_ready',
			'Your match is ready',
			v_where || ' — you are playing ' || coalesce(v_hname, 'your opponent') || '.',
			case when v_c.play = 'frame_by_frame' then '/match/?m=' else '/match/?id=' end || v_id, v_id, v_f.tournament_id, v_me)
		from unnest(private.tdc_side_seats(v_ae)) x(id);
	end;

	return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_tell_held_matches(p_tournament_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_m  record;
	v_s  record;
	v_n  integer := 0;
	v_me uuid := private.tdc_me();
begin
	for v_m in
		select f.round, f."position", f.match_id, m.home_entity_id, m.away_entity_id, m.home_side_kind,
			hp.display_name as home_name, ap.display_name as away_name
		from private.v_tournament_fixtures f
		join public.tbl_matches m on m.id = f.match_id
		left join lateral private.tdc_side_person(m.home_entity_id) hp on true
		left join lateral private.tdc_side_person(m.away_entity_id) ap on true
		where f.tournament_id = p_tournament_id
			and m.status not in ('complete', 'abandoned')
		order by f.bracket, f.round, f."position"
	loop
		for v_s in
			-- each player of each side
			select x.id as player_id, v_m.away_name as other from unnest(private.tdc_match_side_players(v_m.match_id, 'home')) x(id)
			union all
			select x.id, v_m.home_name from unnest(private.tdc_match_side_players(v_m.match_id, 'away')) x(id)
		loop
			if v_s.player_id is null or exists (
				select 1 from public.tbl_notifications n
				where n.match_id = v_m.match_id and n.player_id = v_s.player_id and n.kind = 'match_ready') then
				continue;
			end if;
			if private.tdc_notify(v_s.player_id, 'tournament', 'match_ready',
				'Your match is ready',
				'Round ' || v_m.round || ' · Match ' || v_m."position" || ' — you are playing ' || coalesce(v_s.other, 'your opponent') || '.',
				case when v_m.home_side_kind = 'team' then '/match/?m=' else '/match/?id=' end || v_m.match_id, v_m.match_id, p_tournament_id, v_me) is not null then
				v_n := v_n + 1;
			end if;
		end loop;
	end loop;
	return v_n;
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_side_changed(p_entity_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_first uuid := (select player_id from public.tbl_members where entity_id = p_entity_id order by seat nulls last, created_at limit 1);
begin
	if (select kind from public.tbl_entities where id = p_entity_id) <> 'pair' then
		-- A team: its matches with no frames yet take its players as they now
		-- stand. A lineup its captain has locked stands, unless somebody in it
		-- has left the team (20261213150000)
		declare
			v_x record;
		begin
			for v_x in
				select m.id, case when m.home_team_id = p_entity_id then 'home' else 'away' end as side
				from public.tbl_matches m
				where p_entity_id in (m.home_team_id, m.away_team_id)
					and not exists (select 1 from public.tbl_frames f where f.match_id = m.id)
			loop
				update public.tbl_league_match_sides s set locked_at = null, locked_by = null, by_cutoff = false
				where s.match_id = v_x.id and s.side = v_x.side and s.locked_at is not null
					and exists (select 1 from public.tbl_league_match_order o
						where o.match_id = v_x.id and o.side = v_x.side and o.player_id is not null
							and private.tdc_team_in_match(v_x.id, o.player_id) is distinct from p_entity_id);
				perform private.tdc_fill_lineup(v_x.id, v_x.side);
			end loop;
		end;
		return;
	end if;
	if v_first is null and exists (select 1 from public.tbl_matches where p_entity_id in (home_entity_id, away_entity_id)) then
		raise exception 'Their match has started. Put the new player on first, then take this one off.';
	end if;
	-- The same entity written again: the old seats table follows it
	update public.tbl_matches set home_player_id = v_first, home_entity_id = home_entity_id where home_entity_id = p_entity_id;
	update public.tbl_matches set away_player_id = v_first, away_entity_id = away_entity_id where away_entity_id = p_entity_id;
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

-- The draw cleared to start: a side is named and kept by itself, not by its first player

CREATE OR REPLACE FUNCTION public.tdc_reset_draw(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t       public.tbl_tournaments%rowtype;
	v_stage   uuid;
	v_me      uuid;
	v_m       record;
	v_deleted integer := 0;
	v_kept    integer := 0;
	v_awards  integer := 0;
	v_places  integer := 0;
	v_removed integer := 0;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can clear its draw.';
	end if;

	v_stage := private.tdc_tournament_stage(p_tournament_id);
	if not exists (select 1 from public.tbl_fixtures where stage_id = v_stage) then
		raise exception 'There is no draw to clear.';
	end if;
	if not private.tdc_tournament_play_started(p_tournament_id) then
		raise exception 'Nothing has started yet, so the draw is as it was at the start.';
	end if;

	-- One at a time: two directors pressing it together clear it once.
	perform 1 from public.tbl_competitions where id = p_tournament_id for update;
	perform 1 from public.tbl_fixtures where stage_id = v_stage for update;

	-- Who is deleting, for the record: whoever pressed it, or the
	-- tournament's first director when nobody is signed in (a migration).
	v_me := private.tdc_me();
	if v_me is null then
		select r.player_id into v_me from public.tbl_competition_roles r
		where r.tournament_id = p_tournament_id and r.role = 'director'
		order by r.created_at limit 1;
	end if;

	-- 1. Every match off the draw.
	for v_m in
		select f.id as fixture_id, m.id, m.home_player_id, m.away_player_id, m.home_entity_id, m.away_entity_id,
			hp.display_name as home_name, ap.display_name as away_name,
			(exists (select 1 from public.tbl_frames fr where fr.match_id = m.id)
				or exists (select 1 from public.tbl_match_result_override o where o.match_id = m.id)) as played
		from public.tbl_fixtures f
		join public.tbl_matches m on m.id = f.match_id
		left join lateral private.tdc_side_person(m.home_entity_id) hp on true
		left join lateral private.tdc_side_person(m.away_entity_id) ap on true
		where f.stage_id = v_stage
	loop
		update public.tbl_fixtures set match_id = null where id = v_m.fixture_id;
		if v_m.played then
			v_kept := v_kept + 1;
		else
			insert into public.tbl_deleted_matches (match_id, deleted_by, home_player_id, away_player_id,
				home_entity_id, away_entity_id, summary)
			values (v_m.id, v_me, v_m.home_player_id, v_m.away_player_id,
				v_m.home_entity_id, v_m.away_entity_id,
				coalesce(v_m.home_name, 'Home') || ' 0 – ' || coalesce(v_m.away_name, 'Away')
					|| ' 0, 0 frames (the draw cleared to start)')
			on conflict (match_id) do nothing;
			perform set_config('tdc.card_unlock', 'on', true);
			delete from public.tbl_matches where id = v_m.id;
			perform set_config('tdc.card_unlock', 'off', true);
			v_deleted := v_deleted + 1;
		end if;
	end loop;

	-- 2. What results made: a table format's knockout, a Swiss tournament's
	--    rounds after the first.
	delete from public.tbl_fixtures f
	where f.stage_id = v_stage
		and ((v_t.format in ('round_robin', 'groups_knockout') and f.bracket <> 'group')
			or (v_t.format = 'swiss' and (f.bracket <> 'group' or f.round > 1)));
	get diagnostics v_removed = row_count;

	-- 3. Every award but a first-round bye (two places the draw filled, one
	--    of them empty).
	update public.tbl_fixtures f
	set advanced_entry_id = null, advance_reason = null
	where f.stage_id = v_stage and f.advance_reason is not null
		and (f.advance_reason <> 'bye'
			or f.home_source_type in ('winner_of', 'loser_of')
			or f.away_source_type in ('winner_of', 'loser_of'));
	get diagnostics v_awards = row_count;

	-- 4. Every place a result filled, emptied for results to fill again.
	update public.tbl_fixtures f
	set home_entry_id = case when f.home_source_type in ('winner_of', 'loser_of') then null else f.home_entry_id end,
		away_entry_id = case when f.away_source_type in ('winner_of', 'loser_of') then null else f.away_entry_id end
	where f.stage_id = v_stage
		and ((f.home_source_type in ('winner_of', 'loser_of') and f.home_entry_id is not null)
			or (f.away_source_type in ('winner_of', 'loser_of') and f.away_entry_id is not null));
	get diagnostics v_places = row_count;

	-- 5. The byes carried forward again, as the draw was made.
	perform public.tdc_resolve_draw(p_tournament_id);

	return jsonb_build_object('matches_deleted', v_deleted, 'matches_kept', v_kept,
		'awards_cleared', v_awards, 'places_emptied', v_places, 'fixtures_removed', v_removed);
end;
$function$;

-- ── 3. Its lineups ──

CREATE OR REPLACE FUNCTION public.tdc_set_match_squad(p_match_id uuid, p_player_id uuid, p_available boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_m    public.tbl_matches%rowtype;
	v_ls   uuid;
	v_team uuid;
	v_side text;
begin
	v_m  := private.tdc_lineup_match(p_match_id);
	v_ls := private.tdc_league_season_of_match(p_match_id);

	-- The side follows from the player's team, not from who is asking. A
	-- captain cannot put somebody in the wrong squad by accident, and the
	-- director does not have to say which side they meant.
	v_team := private.tdc_team_in_match(p_match_id, p_player_id);

	if v_team is null then
		raise exception '%', case when v_ls is null then 'That player is not on either of the teams playing this match.' else 'That player is not an active player in this league.' end;
	end if;

	v_side := case v_team when v_m.home_team_id then 'home' when v_m.away_team_id then 'away' end;
	if v_side is null then
		raise exception 'That player is not on either of the teams playing this match.';
	end if;

	if not private.tdc_can_set_lineup(p_match_id, v_side) then
		raise exception 'Only that team''s captain, or the league director, can change its squad.';
	end if;

	if coalesce(p_available, true) then
		insert into public.tbl_league_match_squad (added_by, match_id, side, player_id)
		values ((select auth.uid()), p_match_id, v_side, p_player_id)
		on conflict (match_id, player_id) do nothing;
	else
		-- Taking somebody out of the squad takes them out of the order with
		-- it: a slot held by a player who is not there is how a side arrives
		-- at the table a man short without anybody noticing.
		update public.tbl_league_match_order
		set player_id = null
		where match_id = p_match_id and player_id = p_player_id;

		delete from public.tbl_league_match_squad
		where match_id = p_match_id and player_id = p_player_id;
	end if;
end;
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
	v_n := private.tdc_team_size(v_m.rules);
	if v_n > 0 and v_f.lineup_slot is not null then
		v_session  := private.tdc_frame_session(v_m.rules, v_f.lineup_slot);
		v_position := private.tdc_frame_position(v_m.rules, v_f.lineup_slot, v_side);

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
					and private.tdc_frame_session(v_m.rules, f2.lineup_slot) = v_session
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

CREATE OR REPLACE FUNCTION public.tdc_submit_lineup(p_match_id uuid, p_side text, p_here uuid[], p_order uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_m         public.tbl_matches%rowtype;
	v_side      text;
	v_team      uuid;
	v_ls        uuid;
	v_positions integer;
	v_here      uuid[] := array_remove(coalesce(p_here, '{}'), null);
	v_order     uuid[] := coalesce(p_order, '{}');
	v_id        uuid;
	v_i         integer;
begin
	v_m := private.tdc_lineup_match(p_match_id);

	v_side := coalesce(p_side, private.tdc_league_match_side(p_match_id));
	if v_side is null then
		raise exception 'Say which side this is for. You do not captain either team in this match.';
	end if;
	if v_side not in ('home', 'away') then
		raise exception 'TDC (Error): side must be home or away, not "%".', v_side;
	end if;
	if not private.tdc_can_set_lineup(p_match_id, v_side) then
		raise exception 'Only that team''s captain, or the league director, can lock its lineup.';
	end if;

	-- Locking twice is not an error in tdc_lock_lineup, but here the page has
	-- sent choices that would be thrown away without a word.
	if exists (select 1 from public.tbl_league_match_sides
		where match_id = p_match_id and side = v_side and locked_at is not null) then
		raise exception 'That lineup is already locked. A change now is a reserve on the night, not a new order.';
	end if;

	v_team := case v_side when 'home' then v_m.home_team_id else v_m.away_team_id end;
	v_ls   := private.tdc_league_season_of_match(p_match_id);

	-- tdc_set_match_squad finds the side from the player's team, so a
	-- director could otherwise put a player into the other team's squad.
	if exists (
		select 1 from unnest(v_here) h(id)
		where case when v_ls is null then private.tdc_team_in_match(p_match_id, h.id) is distinct from v_team
			else not exists (
				select 1 from public.tbl_league_season_entrants e
				where e.league_season_id = v_ls and e.player_id = h.id and e.team_id = v_team
			) end
	) then
		raise exception 'Everybody in a lineup has to be on that team.';
	end if;

	if (select count(*) from unnest(v_order) o(id) where o.id is not null)
		<> (select count(distinct o.id) from unnest(v_order) o(id) where o.id is not null) then
		raise exception 'A player can hold only one position.';
	end if;
	if exists (select 1 from unnest(v_order) o(id) where o.id is not null and not (o.id = any (v_here))) then
		raise exception 'A player with a position has to be here tonight.';
	end if;

	-- Who is here: exactly the list, on this side. tdc_set_match_squad
	-- refuses a player who is no longer active, so one left in the squad
	-- from an earlier save stays there; the loop below empties any position
	-- they held, so they cannot play.
	for v_id in
		select s.player_id from public.tbl_league_match_squad s
		where s.match_id = p_match_id and s.side = v_side and not (s.player_id = any (v_here))
			and private.tdc_team_in_match(p_match_id, s.player_id) is not null
	loop
		perform public.tdc_set_match_squad(p_match_id, v_id, false);
	end loop;
	foreach v_id in array v_here loop
		perform public.tdc_set_match_squad(p_match_id, v_id, true);
	end loop;

	-- The order: position i is p_order[i]; past the end of the list, empty.
	-- tdc_set_lineup_slot refuses a position beyond the team size.
	v_positions := greatest(private.tdc_lineup_positions(p_match_id), cardinality(v_order));
	for v_i in 1 .. v_positions loop
		perform public.tdc_set_lineup_slot(p_match_id, v_i, v_order[v_i], v_side);
	end loop;

	return public.tdc_lock_lineup(p_match_id, v_side);
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_lock_lineup(p_match_id uuid, p_side text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_m      public.tbl_matches%rowtype;
	v_side   text;
	v_other  text;
	v_ls     uuid;
	v_me     uuid := private.tdc_me();
	v_made   integer;
	v_name   text;
begin
	v_m    := private.tdc_lineup_match(p_match_id);
	v_side := coalesce(p_side, private.tdc_league_match_side(p_match_id));

	if v_side is null then
		raise exception 'Say which side this is for. You do not captain either team in this match.';
	end if;
	if not private.tdc_can_set_lineup(p_match_id, v_side) then
		raise exception 'Only that team''s captain, or the league director, can lock its lineup.';
	end if;

	if exists (select 1 from public.tbl_league_match_sides
		where match_id = p_match_id and side = v_side and locked_at is not null) then
		return 0;   -- already in; locking twice is not an error
	end if;

	insert into public.tbl_league_match_sides (match_id, side, locked_at, locked_by)
	values (p_match_id, v_side, now(), (select auth.uid()))
	on conflict (match_id, side)
		do update set locked_at = now(), locked_by = (select auth.uid());

	-- The other captain is told, which is the design's manually triggered
	-- notification: it goes out because somebody locked, not on a timer.
	v_other := case v_side when 'home' then 'away' else 'home' end;
	v_ls    := private.tdc_league_season_of_match(p_match_id);

	select t.name into v_name from private.tdc_team_of(case v_side when 'home' then v_m.home_team_id else v_m.away_team_id end) t;

	perform private.tdc_notify(e.player_id, 'league', 'lineup_locked',
		coalesce(v_name, 'The other team') || ' have put their lineup in',
		'Lock yours to see it and start the night.',
		'/leagues/fixtures/?s=' || v_ls::text, p_match_id, null, v_me)
	from public.tbl_league_season_entrants e
	where e.team_id = case v_other when 'home' then v_m.home_team_id else v_m.away_team_id end
		and e.is_captain and e.status = 'active';

	-- In a tournament: its captains are members, and the card is the match's
	-- own page (20261213150000)
	if v_ls is null then
		perform private.tdc_notify(e.player_id, 'tournament', 'lineup_locked',
			coalesce(v_name, 'The other team') || ' have put their lineup in',
			'Lock yours to see it and start the match.',
			'/match/?m=' || p_match_id, p_match_id, private.tdc_match_competition(p_match_id), v_me)
		from public.tbl_members e
		where e.entity_id = case v_other when 'home' then v_m.home_team_id else v_m.away_team_id end
			and e.is_captain and coalesce(e.status, 'active') = 'active'
			and not exists (select 1 from public.tbl_league_match_sides s
				where s.match_id = p_match_id and s.side = v_other and s.locked_at is not null);
	end if;

	v_made := private.tdc_materialise_lineup_frames(p_match_id);
	-- The frames are the two lineups', set by nobody: a director locking the
	-- second is not the one who scored them, so no rank holds them
	if v_made > 0 and v_ls is null then
		delete from public.tbl_frame_edit where match_id = p_match_id;
	end if;
	return v_made;
end;
$function$;

-- A team's card is told about by its own steps (the lineups, the signatures),
-- not by each frame changing: its players are many, and its frames are all
-- made at once

CREATE OR REPLACE FUNCTION private.tdc_frame_edit_log()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_match uuid := coalesce(new.match_id, old.match_id);
	v_me    uuid;
	v_rank  integer;
begin
	-- A frame deleted because its match is being deleted: nothing to log, and
	-- the match row is already gone, so the log row's foreign key would refuse
	-- it and take the whole delete down (audit A1 testing, 24 Oct).
	if tg_op = 'DELETE' and not exists (select 1 from public.tbl_matches where id = v_match) then
		return old;
	end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	v_rank := coalesce(private.tdc_score_rank(v_match), 0);

	insert into public.tbl_frame_edit (
		match_id, frame_id, frame_no, action,
		edited_by_player_id, editor_role, editor_rank, card_version,
		before, after
	)
	values (
		v_match,
		coalesce(new.id, old.id),
		coalesce(new.frame_no, old.frame_no),
		lower(tg_op),
		v_me,
		private.tdc_editor_role(v_rank),
		v_rank,
		-- Read after the fact: the card_version trigger has already bumped it,
		-- so this is the version this edit produced, which is the one a stale
		-- submission is compared against.
		coalesce((select m.card_version from public.tbl_matches m where m.id = v_match), 0),
		case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
		case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
	);

	-- Tell the players an official changed their card. Added 20261022100000.
	--
	-- Only an editor who is **not in the match**. This trigger fires on every
	-- frame write, so without that test a player scoring their own match
	-- would send their opponent a message per frame. A player editing their
	-- own card is the card flow's business, not this.
	--
	-- Collapsed, so a TD correcting five frames leaves one notification.
	if v_me is not null and not exists (select 1 from public.tbl_matches where id = v_match and home_side_kind = 'team') then
		declare
			-- Doubles (20261119124608): every seat of both sides, not only
			-- seat 1. A singles side is its one player, as before; a team
			-- side has no fixed players and adds nothing, as before (its
			-- home_player_id was null).
			v_players uuid[];
			v_player  uuid;
			v_who     text;
		begin
			v_players := coalesce(private.tdc_match_side_players(v_match, 'home'), '{}')
				|| coalesce(private.tdc_match_side_players(v_match, 'away'), '{}');

			if not (v_me = any (v_players)) then
				select display_name into v_who from public.tbl_players where id = v_me;

				foreach v_player in array v_players loop
					perform private.tdc_notify_collapsing(v_player, 'match', 'frame_changed',
						'Your scorecard was changed',
						coalesce(v_who, 'Somebody') || ' changed frame '
							|| coalesce(new.frame_no, old.frame_no) || '.',
						'/match/?id=' || v_match, v_match, null, v_me);
				end loop;
			end if;
		end;
	end if;

	return coalesce(new, old);
end;
$function$;

-- ── 4. Its signatures ──
create function private.tdc_team_signed_at(p_match_id uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
	-- When both teams' signatures came to stand on the card as it is now: each
	-- side's last, at this version or on this very card, and after any dispute
	-- or sending back. Null while one is missing. (private.tdc_card_state says
	-- the same of each side.)
	with m as (select id, card_version, private.tdc_card_fingerprint(id) as fp from public.tbl_matches where id = p_match_id),
	undone as (select max(created_at) as at from public.tbl_match_events where match_id = p_match_id and kind in ('disputed', 'rejected')),
	last as (select distinct on (side) side, created_at, card_version, card_fingerprint from public.tbl_match_events
		where match_id = p_match_id and kind = 'submitted' and side is not null order by side, created_at desc, id desc)
	select case when count(*) = 2 then max(l.created_at) end
	from last l, m, undone u
	where (l.card_version = m.card_version or l.card_fingerprint = m.fp) and l.created_at > coalesce(u.at, '-infinity');
$$;
revoke all on function private.tdc_team_signed_at(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.tdc_published_at(p_match_id uuid)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_m    public.tbl_matches%rowtype;
	v_mode text;
	v_at   timestamptz;
begin
	select * into v_m from public.tbl_matches where id = p_match_id;
	if v_m.id is null then return null; end if;

	-- Publishing only means something inside a competition: a social match has
	-- no bracket and no standings to publish to, and nobody above the two
	-- players to approve it. Without this line a social dispute_window match
	-- would publish and lock the moment it was submitted, leaving the opponent
	-- unable to agree or dispute — which is social play broken outright.
	if private.tdc_match_competition(p_match_id) is null then
		return null;
	end if;

	-- A coordinator setting the score by hand is the coordinator approving it:
	-- there is nobody above them to ask, and making them press a second button
	-- would only produce matches that are overridden and not published.
	-- ...unless it was saved as a draft (20261127154848: the Rounds view saves
	-- one score at a time), which publishes when it is published: null until
	-- then, whatever the frames' own submission said.
	if exists (select 1 from public.tbl_match_result_override o where o.match_id = p_match_id) then
		select o.published_at into v_at from public.tbl_match_result_override o where o.match_id = p_match_id;
		return v_at;
	end if;

	v_mode := coalesce(v_m.rules->>'approval_mode', 'none');

	if v_mode in ('coordinator_approval', 'both') then
		-- Only an approval of the card as it stands. An approval of an older
		-- version describes a card that has since changed, exactly as a stale
		-- submission does.
		--
		-- And only one the coordinator has not since taken back: a 'rejected'
		-- event newer than the approval is the coordinator withdrawing it.
		-- Added 21 Oct — without this, sending a card back left it published.
		select max(e.created_at) into v_at
		from public.tbl_match_events e
		where e.match_id = p_match_id and e.kind = 'approved'
			and e.card_version = v_m.card_version
			and not exists (
				select 1 from public.tbl_match_events r
				where r.match_id = p_match_id and r.kind = 'rejected'
					and r.card_version = v_m.card_version
					and (r.created_at, r.id) > (e.created_at, e.id)
			);
		return v_at;
	end if;

	-- A team match: both teams' signatures are (20261213150000)
	if v_m.home_side_kind = 'team' then
		return private.tdc_team_signed_at(p_match_id);
	end if;

	-- none and dispute_window: submitting is publishing.
	--
	-- ...unless the coordinator has sent it back since, the same clause as
	-- the approval above. Added 23 Oct: without it a send-back in these modes
	-- said "sent back" and left the card published and locked, so the players
	-- it was sent back to could not fix it. A fresh submission after the
	-- send-back publishes again.
	select max(e.created_at) into v_at
	from public.tbl_match_events e
	where e.match_id = p_match_id and e.kind = 'submitted'
		and e.card_version = v_m.card_version
		and not exists (
			select 1 from public.tbl_match_events r
			where r.match_id = p_match_id and r.kind = 'rejected'
				and r.card_version = v_m.card_version
				and (r.created_at, r.id) > (e.created_at, e.id)
		);
	return v_at;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_submit_card(p_match_id uuid, p_side text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me     uuid;
	v_match  public.tbl_matches%rowtype;
	v_state  text;
	v_frames integer;
	v_team   boolean;
	v_side   text;
	v_tournament uuid;
	v_draw_error text;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select * into v_match from public.tbl_matches where id = p_match_id;
	if v_match.id is null then raise exception 'TDC (Error): match % not found.', p_match_id; end if;

	if not private.tdc_can_edit_match(p_match_id) then
		raise exception 'Only the players in this match, venue staff, or the people running its competition can submit its scorecard.';
	end if;

	-- In a team match a captain signs for their own side, and signing is
	-- captain-only: a player may record their own frame but not put the
	-- team's name to the night. The league director may sign for either, and
	-- has to say which.
	v_team := v_match.home_side_kind = 'team' and v_match.away_side_kind = 'team';
	if v_team then
		v_side := coalesce(p_side, private.tdc_league_match_side(p_match_id));
		if v_side is null then
			raise exception 'Only a captain signs a team card. Say which side if you are running it.';
		end if;
		if v_side not in ('home', 'away') then
			raise exception 'TDC (Error): side must be home or away, not "%".', v_side;
		end if;
		if not private.tdc_can_set_lineup(p_match_id, v_side) then
			raise exception 'Only that team''s captain, or whoever runs the match, can sign its card.';
		end if;
	elsif p_side is not null then
		raise exception 'TDC (Error): only a team match has sides to submit for.';
	end if;

	-- The event records who pressed it, so a coordinator submitting on behalf
	-- of two walk-ins is attributed to the coordinator rather than to nobody.
	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): no player profile for this account.';
	end if;

	select count(*) into v_frames from public.tbl_frames where match_id = p_match_id;
	if v_frames = 0 then
		raise exception 'There is nothing to submit yet — no frames have been played.';
	end if;

	v_state := private.tdc_card_state(p_match_id)->>'state';
	-- 'awaiting' on a team card means the other side has signed and this one
	-- has not, which is exactly when this side needs to sign. Only a signature
	-- already standing against this very card is refused.
	if v_state = 'awaiting' and not v_team then
		raise exception 'This scorecard has already been submitted and is waiting on the other player.';
	end if;
	if v_team and exists (
		select 1 from public.tbl_match_events
		where match_id = p_match_id and kind = 'submitted' and side = v_side
			and card_version = v_match.card_version
	) or coalesce((private.tdc_card_state(p_match_id)->'sides'->v_side->>'current')::boolean, false) then
		raise exception 'You have already signed this card as it stands.';
	end if;
	if v_state = 'agreed' then
		raise exception 'This scorecard has already been agreed.';
	end if;
	if v_state = 'approved' then
		raise exception 'This result has already been published.';
	end if;

	-- Signing says this is the final card, so a seat still empty is now a
	-- walkover. Before the signature, so the version signed includes them.
	if v_team and private.tdc_settle_empty_seats(p_match_id) > 0 then
		select card_version into v_match.card_version from public.tbl_matches where id = p_match_id;
	end if;

	-- The card's fingerprint with the signature, so an edit undone later
	-- brings it back (private.tdc_card_state). Singles leaves it unused.
	-- And what it was signed as: whoever runs the league signs as the league
	-- director, their own team's side included (UV, 29 Oct); anybody else
	-- who may sign is that side's captain.
	insert into public.tbl_match_events (match_id, player_id, kind, card_version, side, card_fingerprint, signed_as)
	values (p_match_id, v_me, 'submitted', v_match.card_version, v_side,
		case when v_team then private.tdc_card_fingerprint(p_match_id) end,
		case when v_team then case
			when private.tdc_runs_team_match(p_match_id) then 'director'
			else 'captain' end end);

	-- A social team match needs no approval, as a 1 : 1 needs none: the one
	-- signature is both teams' (20261213130000). A tournament that asks for
	-- none, the same (20261213150000); a league's night is always both.
	if v_team and private.tdc_league_season_of_match(p_match_id) is null
		and coalesce(v_match.rules->>'approval_mode', 'none') = 'none' then
		insert into public.tbl_match_events (match_id, player_id, kind, card_version, side, card_fingerprint, signed_as, note)
		values (p_match_id, v_me, 'submitted', v_match.card_version, case v_side when 'home' then 'away' else 'home' end,
			private.tdc_card_fingerprint(p_match_id),
			case when private.tdc_runs_team_match(p_match_id) then 'director' else 'captain' end,
			'Settled on submission: this match was set to need no approval.');
	end if;

	-- Nobody has to sign this one. Submitting is the end of it. Never on a
	-- team card, which wants both captains however the approval mode is set.
	if not v_team and coalesce(v_match.rules->>'approval_mode', 'none') = 'none' then
		insert into public.tbl_match_events (match_id, player_id, kind, card_version, note)
		values (p_match_id, v_me, 'agreed', v_match.card_version,
			'Settled on submission: this match was set to need no approval.');
	end if;

	-- A team match is over when both captains have signed, not when the first
	-- one does. Marking it complete on one signature would close a night the
	-- other side has not seen.
	if not v_team or private.tdc_card_state(p_match_id)->>'state' = 'agreed' then
		update public.tbl_matches
		set status   = case when status in ('scheduled', 'in_progress') then 'complete' else status end,
			ended_at = coalesce(ended_at, now())
		where id = p_match_id;
	end if;

	-- A tournament result this submission published moves the draw on (UV,
	-- 2 Dec: "auto progress should push you through to next round"), as the
	-- director publishing it does, without waiting for the director's draw
	-- page to be open. Only on publishing, never on a frame edit, so a
	-- correction under way is never moved under the director (the 19 Oct
	-- reason tdc_resolve_draw is not a trigger). The tournament's own
	-- settings decide what moves: manual progression moves nobody.
	--
	-- The player submitting does not run the tournament, so the database acts
	-- for the director under the marker private.tdc_can_run_tournament
	-- already honours (tdc.draw_follow, 20261127175438). If moving the draw
	-- fails, the submission still stands and the failure is handed back as
	-- draw_error for the page to show; the director's draw page resolves it
	-- when next opened.
	select f.tournament_id into v_tournament
	from public.tbl_tournament_fixtures f
	where f.match_id = p_match_id
	limit 1;

	if v_tournament is not null and private.tdc_is_published(p_match_id) then
		begin
			perform set_config('tdc.draw_follow', v_tournament::text, true);
			perform public.tdc_resolve_draw(v_tournament);
			perform set_config('tdc.draw_follow', '', true);
		exception when others then
			perform set_config('tdc.draw_follow', '', true);
			v_draw_error := sqlerrm;
		end;
	end if;

	return private.tdc_card_state(p_match_id)
		|| case when v_draw_error is not null
			then jsonb_build_object('draw_error', v_draw_error) else '{}'::jsonb end;
end;
$function$;

-- Sent back: a team's signatures no longer stand, so both sign again

CREATE OR REPLACE FUNCTION public.tdc_reject_card(p_match_id uuid, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_comp  uuid;
	v_match public.tbl_matches%rowtype;
	v_me    uuid;
begin
	select * into v_match from public.tbl_matches where id = p_match_id;
	if v_match.id is null then raise exception 'TDC (Error): match % not found.', p_match_id; end if;

	v_comp := private.tdc_match_competition(p_match_id);
	if v_comp is null or not private.tdc_can_run_tournament(v_comp) then
		raise exception 'Only the people running this competition can send a card back.';
	end if;

	if p_note is null or char_length(trim(p_note)) < 3 then
		raise exception 'Please say briefly what is wrong with the scorecard.';
	end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());

	insert into public.tbl_match_events (match_id, player_id, kind, card_version, note)
	values (p_match_id, v_me, 'rejected', v_match.card_version, trim(p_note));

	update public.tbl_matches
	set status = 'in_progress', ended_at = null,
		card_version = card_version + case when home_side_kind = 'team' then 1 else 0 end
	where id = p_match_id;

	return private.tdc_card_state(p_match_id);
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_card_state(p_match_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_match     public.tbl_matches%rowtype;
	v_last      public.tbl_match_events%rowtype;
	v_approved  public.tbl_match_events%rowtype;
	v_objection public.tbl_match_events%rowtype;
	v_hours     integer;
	v_deadline  timestamptz;
	v_none      boolean;
	v_published timestamptz;
	v_until     timestamptz;
	v_base      jsonb;
	v_team      boolean;
	v_home      public.tbl_match_events%rowtype;
	v_away      public.tbl_match_events%rowtype;
	v_sides     jsonb;
	v_now       text;
	v_disputed  timestamptz;
	v_home_ok   boolean;
	v_away_ok   boolean;
begin
	select * into v_match from public.tbl_matches where id = p_match_id;
	if v_match.id is null then
		return jsonb_build_object('state', 'unknown');
	end if;

	v_none := coalesce(v_match.rules->>'approval_mode', 'none') = 'none';
	v_published := private.tdc_published_at(p_match_id);

	-- Everything below carries these, so a page never has to ask separately
	-- whether a result counts or whether it may still be edited.
	v_base := jsonb_build_object(
		'no_approval', v_none,
		'published', v_published is not null,
		'published_at', v_published
	);

	-- An objection raised after publication. It does not change the state and
	-- does not unlock the card — it is a flag for the coordinator.
	if v_published is not null then
		select * into v_objection
		from public.tbl_match_events
		where match_id = p_match_id and kind = 'disputed'
			and card_version = v_match.card_version
			and created_at >= v_published
		order by created_at desc, id desc
		limit 1;

		if v_objection.id is not null then
			v_base := v_base || jsonb_build_object(
				'objection', jsonb_build_object(
					'by', v_objection.player_id,
					'at', v_objection.created_at,
					'note', v_objection.note));
		end if;

		-- How long a player has to say it is wrong. Independent of the mode:
		-- the mode decides when it publishes, this decides how long the
		-- objection window stays open afterwards.
		-- Restored 23 Oct: written in 20261020140000, dropped by 20261021160000.
		v_hours := coalesce((v_match.rules->>'dispute_window_hours')::integer, 0);
		v_until := case when v_hours > 0 then v_published + make_interval(hours => v_hours) end;
		v_base := v_base || jsonb_build_object(
			'object_until', v_until,
			'can_object', v_until is not null and now() < v_until and v_objection.id is null);
	end if;

	-- An approval of the card as it stands is terminal. A later objection is
	-- recorded against it but does not undo it.
	-- A later *rejection* is a different act from an objection: that is the
	-- coordinator withdrawing their own approval, and it does undo it. Added
	-- 21 Oct; before that this branch caught both and "send it back" did
	-- nothing but write a note.
	select * into v_approved
	from public.tbl_match_events e
	where e.match_id = p_match_id and e.kind = 'approved'
		and e.card_version = v_match.card_version
		and not exists (
			select 1 from public.tbl_match_events r
			where r.match_id = p_match_id and r.kind = 'rejected'
				and r.card_version = v_match.card_version
				and (r.created_at, r.id) > (e.created_at, e.id)
		)
	order by e.created_at desc, e.id desc
	limit 1;

	if v_approved.id is not null then
		return v_base || jsonb_build_object('state', 'approved',
			'by', v_approved.player_id, 'at', v_approved.created_at);
	end if;

	-- ── A team match is signed by both captains ──
	--
	-- One shared record plus a version: the card is agreed when both sides
	-- have submitted **and** both signatures were given at the card as it
	-- stands. Nothing is ever cleared or cascaded — a signature is not
	-- invalidated when the card changes, it just stops matching, which is why
	-- each side's own version comes back here for the page to compare.
	v_team := v_match.home_side_kind = 'team' and v_match.away_side_kind = 'team';

	if v_team then
		select * into v_home from public.tbl_match_events
		where match_id = p_match_id and kind = 'submitted' and side = 'home'
		order by created_at desc, id desc limit 1;

		select * into v_away from public.tbl_match_events
		where match_id = p_match_id and kind = 'submitted' and side = 'away'
		order by created_at desc, id desc limit 1;

		-- A signature stands while the card is at the version it was given at,
		-- or once it is again exactly the card that was signed: an edit undone
		-- brings the signatures back (UV, 29 Oct). Never across a dispute raised
		-- since the signature, so undoing back to a card somebody objected to
		-- does not agree it.
		v_now := private.tdc_card_fingerprint(p_match_id);
		select max(created_at) into v_disputed from public.tbl_match_events
		where match_id = p_match_id and kind in ('disputed', 'rejected');
		v_home_ok := v_home.id is not null and (v_home.card_version = v_match.card_version
			or (v_home.card_fingerprint = v_now and v_home.created_at > coalesce(v_disputed, '-infinity')));
		v_away_ok := v_away.id is not null and (v_away.card_version = v_match.card_version
			or (v_away.card_fingerprint = v_now and v_away.created_at > coalesce(v_disputed, '-infinity')));

		v_sides := jsonb_build_object(
			'home', case when v_home.id is not null then jsonb_build_object(
				'by', v_home.player_id, 'at', v_home.created_at,
				'card_version', v_home.card_version,
				'current', v_home_ok) end,
			'away', case when v_away.id is not null then jsonb_build_object(
				'by', v_away.player_id, 'at', v_away.created_at,
				'card_version', v_away.card_version,
				'current', v_away_ok) end);

		v_base := v_base || jsonb_build_object('team', true, 'sides', v_sides);

		-- Sent back by whoever runs its tournament, and not signed since
		select * into v_last from public.tbl_match_events
		where match_id = p_match_id and kind in ('rejected', 'submitted')
		order by created_at desc, id desc limit 1;
		if v_last.kind = 'rejected' then
			return v_base || jsonb_build_object('state', 'in_progress', 'sent_back', true, 'note', v_last.note);
		end if;

		-- A dispute on the card as it stands still reopens it, exactly as in a
		-- singles match, and outranks an unmatched signature.
		select * into v_last from public.tbl_match_events
		where match_id = p_match_id and kind = 'disputed'
			and card_version = v_match.card_version
		order by created_at desc, id desc limit 1;

		if v_last.id is not null and v_published is null then
			return v_base || jsonb_build_object('state', 'disputed',
				'by', v_last.player_id, 'at', v_last.created_at, 'note', v_last.note);
		end if;

		if v_home_ok and v_away_ok then
			return v_base || jsonb_build_object('state', 'agreed',
				'at', greatest(v_home.created_at, v_away.created_at));
		end if;

		-- Somebody has signed, but not both at this version. Silence does not
		-- settle a team card: two signatures are wanted and a missing one is
		-- not the same as an unanswered one. The league director approving is
		-- the way out when a captain will not sign.
		if v_home.id is not null or v_away.id is not null then
			return v_base || jsonb_build_object('state', 'awaiting',
				'waiting_on', case
					when not v_home_ok and not v_away_ok then 'both'
					when not v_home_ok then 'home'
					else 'away'
				end,
				-- Re-opened (UV, 29 Oct): both sides once signed the same card,
				-- by version or by content, and it has been changed since.
				'reopened', exists (
					select 1 from public.tbl_match_events h
					join public.tbl_match_events a on a.match_id = h.match_id
					where h.match_id = p_match_id
						and h.kind = 'submitted' and h.side = 'home'
						and a.kind = 'submitted' and a.side = 'away'
						and (h.card_version = a.card_version or h.card_fingerprint = a.card_fingerprint)));
		end if;

		return v_base || jsonb_build_object('state', 'in_progress');
	end if;

	-- Published, but nobody has approved it: the modes where submitting is
	-- publishing. Settled, locked, and open to objection — never 'awaiting',
	-- because there is nothing for the other player to agree to.
	-- Restored 23 Oct: written in 20261020140000, moved by 20261021160000 into
	-- the disputed branch only, which brought back "Looks right" on a card the
	-- database then refused to let anyone agree to. It can sit here again now
	-- that a send-back unpublishes (tdc_published_at, above).
	if v_published is not null then
		return v_base || jsonb_build_object('state', 'agreed', 'by', null, 'at', v_published);
	end if;

	-- Only events about the card as it stands now. An older one describes a
	-- card that has since been changed, so it says nothing about this one.
	select * into v_last
	from public.tbl_match_events
	where match_id = p_match_id and card_version = v_match.card_version
	order by created_at desc, id desc
	limit 1;

	if v_last.id is null or v_last.kind in ('reopened', 'rejected') then
		return v_base || jsonb_build_object('state', 'in_progress',
			'sent_back', v_last.kind = 'rejected',
			'note', case when v_last.kind = 'rejected' then v_last.note end);
	end if;

	if v_last.kind = 'agreed' then
		return v_base || jsonb_build_object('state', 'agreed',
			'by', v_last.player_id, 'at', v_last.created_at);
	end if;

	if v_last.kind = 'disputed' then
		-- In a competition a dispute after publication is an objection, held
		-- above, and the card stays where it was. This branch is a dispute on
		-- an unpublished card, which still reopens it.
		if v_published is not null then
			return v_base || jsonb_build_object('state', 'agreed',
				'by', null, 'at', v_published);
		end if;
		return v_base || jsonb_build_object('state', 'disputed', 'by', v_last.player_id,
			'at', v_last.created_at, 'note', v_last.note);
	end if;

	-- Submitted, and nobody has answered.
	v_hours := coalesce((v_match.rules->>'dispute_window_hours')::integer, 48);
	v_deadline := v_last.created_at + make_interval(hours => v_hours);

	if v_hours > 0 and now() >= v_deadline then
		return v_base || jsonb_build_object('state', 'agreed', 'by', null, 'at', v_deadline,
			'by_silence', true);
	end if;

	return v_base || jsonb_build_object(
		'state', 'awaiting',
		'submitted_by', v_last.player_id,
		'at', v_last.created_at,
		'deadline', case when v_hours > 0 then v_deadline end
	);
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_approve_card(p_match_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_comp   uuid;
	v_match  public.tbl_matches%rowtype;
	v_me     uuid;
	v_frames integer;
begin
	select * into v_match from public.tbl_matches where id = p_match_id;
	if v_match.id is null then raise exception 'TDC (Error): match % not found.', p_match_id; end if;

	v_comp := private.tdc_match_competition(p_match_id);
	if v_comp is null then
		raise exception 'This match is not part of a competition, so there is nobody to approve it.';
	end if;
	if not private.tdc_can_run_tournament(v_comp) then
		raise exception 'Only the people running this competition can publish its results.';
	end if;

	select count(*) into v_frames from public.tbl_frames where match_id = p_match_id;
	if v_frames = 0 and not exists (
		select 1 from public.tbl_match_result_override o where o.match_id = p_match_id) then
		raise exception 'There is no result to publish yet: no frames, and no score set by hand.';
	end if;

	-- Already approved, rather than already published: in the modes where
	-- submitting publishes, the earlier check made approving impossible for
	-- exactly the matches the TD most wants to close.
	-- ...and not since taken back. A rejection newer than the approval is the
	-- coordinator withdrawing it, so the card is approvable again. Without
	-- this, sending a card back left it permanently unapprovable — a worse
	-- dead end than the one the rejection fix removed. Added 21 Oct.
	-- A draft score set by hand since is a new result to publish, so it does
	-- not count as approved already (20261127154848).
	if not exists (
		select 1 from public.tbl_match_result_override o
		where o.match_id = p_match_id and o.published_at is null
	) and exists (
		select 1 from public.tbl_match_events e
		where e.match_id = p_match_id and e.kind = 'approved'
			and e.card_version = v_match.card_version
			and not exists (
				select 1 from public.tbl_match_events r
				where r.match_id = p_match_id and r.kind = 'rejected'
					and r.card_version = v_match.card_version
					and (r.created_at, r.id) > (e.created_at, e.id)
			)
	) then
		raise exception 'This result has already been approved.';
	end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());

	insert into public.tbl_match_events (match_id, player_id, kind, card_version)
	values (p_match_id, v_me, 'approved', v_match.card_version);

	-- A draft score set by hand is published by approving it (20261127154848).
	update public.tbl_match_result_override
	set published_at = now()
	where match_id = p_match_id and published_at is null;

	update public.tbl_matches
	set status   = case when status in ('scheduled', 'in_progress') then 'complete' else status end,
		ended_at = coalesce(ended_at, now())
	where id = p_match_id;

	-- Both players: the result now counts. Added 20261022100000. Approving is
	-- the only publishing moment worth a message — in the modes where
	-- submitting publishes, the other player already hears about the
	-- submission through notify-card.
	declare
		v_s record;
	begin
		select * into v_s from private.tdc_match_score(p_match_id);

		perform private.tdc_notify(coalesce(v_match.home_player_id, v_match.home_entity_id), 'match', 'result_published',
			'Result published',
			coalesce(v_s.home_score, 0) || ' – ' || coalesce(v_s.away_score, 0)
				|| '. The result is final unless you raise an objection.',
			case when v_match.home_side_kind = 'team' then '/match/?m=' else '/match/?id=' end || p_match_id, p_match_id, null, v_me);

		perform private.tdc_notify(coalesce(v_match.away_player_id, v_match.away_entity_id), 'match', 'result_published',
			'Result published',
			coalesce(v_s.away_score, 0) || ' – ' || coalesce(v_s.home_score, 0)
				|| '. The result is final unless you raise an objection.',
			case when v_match.home_side_kind = 'team' then '/match/?m=' else '/match/?id=' end || p_match_id, p_match_id, null, v_me);
	end;

	return private.tdc_card_state(p_match_id);
end;
$function$;

-- ── 5. Where its players find it ──

CREATE OR REPLACE FUNCTION public.tdc_my_active()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with me as (
		select id from public.tbl_players where user_id = (select auth.uid())
	),
	active as (
		select m.* from public.tbl_matches m
		where m.status in ('scheduled', 'in_progress')
			-- A team night only while it is on the schedule (UV, 18 Nov).
			and (not (m.home_side_kind = 'team' and m.away_side_kind = 'team')
				or private.tdc_league_season_of_match(m.id) is not null
				-- a social one, which is on no schedule (20261213130000), or a tournament's
				or private.tdc_social_team_match(m.id)
				or private.tdc_match_competition(m.id) is not null)
	),
	mine as (
		select a.id as match_id,
			case when a.home_player_id = (select id from me) then 'home' else 'away' end as side
		from active a
		where (select id from me) in (a.home_player_id, a.away_player_id)
		-- Doubles (20261119124608): any seat, before a frame is played too.
		union
		select a.id, case s.entity_id when a.home_entity_id then 'home' else 'away' end
		from public.tbl_members s
		join public.tbl_entities pr on pr.id = s.entity_id and pr.kind in ('pair', 'team') and not pr.saved
		join active a on s.entity_id in (a.home_entity_id, a.away_entity_id)
		where s.player_id = (select id from me)
		union
		select a.id, fp.side
		from public.tbl_frame_participants fp
		join public.tbl_frames f on f.id = fp.frame_id
		join active a on a.id = f.match_id
		where fp.player_id = (select id from me)
		union
		select a.id, q.side
		from public.tbl_league_match_squad q
		join active a on a.id = q.match_id
		where q.player_id = (select id from me)
		union
		select a.id, case when e.team_id = a.home_team_id then 'home' else 'away' end
		from private.tdc_league_entrant((select id from me)) e
		join active a on e.team_id in (a.home_team_id, a.away_team_id)
		where e.status = 'active'
		union
		select a.id, 'ref'
		from active a
		where a.referee_player_id = (select id from me)
	),
	one_side as (
		-- As tdc_my_matches: a referee reads the score home first.
		select match_id,
			case when min(side) = 'ref' then 'home' else min(side) end as side,
			min(side) = 'ref' as refereeing
		from mine group by match_id
	),
	base as (
		select m.*, s.side, s.refereeing,
			m.home_side_kind = 'team' and m.away_side_kind = 'team' as team_match,
			coalesce(m.started_at, m.scheduled_at, m.created_at) as played_at,
			private.tdc_card_state(m.id) as card,
			case when m.home_side_kind = 'team' and m.away_side_kind = 'team'
				then private.tdc_league_match_side(m.id) end as captain_side,
			case when m.home_side_kind = 'team' and m.away_side_kind = 'team'
				then coalesce(private.tdc_can_run_league(private.tdc_league_season_of_match(m.id)), false)
					or coalesce(private.tdc_can_run_tournament(private.tdc_match_competition(m.id)), false)
				else false end as director
		from one_side s
		join public.tbl_matches m on m.id = s.match_id
	),
	flagged as (
		select r.*,
			coalesce(r.captain_side is not null and not private.tdc_social_team_match(r.id) and not exists (
				select 1 from public.tbl_league_match_sides ms
				where ms.match_id = r.id and ms.side = r.captain_side and ms.locked_at is not null
			), false) as set_lineup
		from base r
	),
	needs as (
		select f.*,
			case
				when f.team_match then
					f.set_lineup
					or coalesce(f.card->>'state' = 'awaiting'
						and (f.director or f.card->>'waiting_on' in (f.captain_side, 'both')), false)
				else
					coalesce(not f.refereeing
						and f.card->>'state' = 'awaiting'
						and (f.card->>'submitted_by')::uuid is distinct from (select id from me)
						-- Doubles (20261119124608): nor my partner; the other side answers.
						and private.tdc_side_of_player(f.id, (f.card->>'submitted_by')::uuid) is distinct from f.side, false)
			end as needs_me
		from flagged f
	)
	select jsonb_build_object(
		'matches', coalesce((
			select jsonb_agg(jsonb_build_object(
				'id', n.id,
				'status', n.status,
				'team_match', n.team_match,
				'opponent', case
					-- Doubles (20261119124608): "Alice & Bob" in place of seat 1's name.
					when n.refereeing then
						(case when n.home_side_kind = 'team' then coalesce(ht.name, 'Team') else coalesce(private.tdc_doubles_side_name(n.id, 'home'), hp.display_name, 'TDC (Error)') end)
						|| ' : '
						|| (case when n.away_side_kind = 'team' then coalesce(awt.name, 'Team') else coalesce(private.tdc_doubles_side_name(n.id, 'away'), ap.display_name, 'TDC (Error)') end)
					when n.side = 'home' then
						case when n.away_side_kind = 'team' then coalesce(awt.name, 'Team') else coalesce(private.tdc_doubles_side_name(n.id, 'away'), ap.display_name, 'TDC (Error)') end
					else
						case when n.home_side_kind = 'team' then coalesce(ht.name, 'Team') else coalesce(private.tdc_doubles_side_name(n.id, 'home'), hp.display_name, 'TDC (Error)') end
				end,
				'my_frames', (select case when n.side = 'home' then ms.home_score else ms.away_score end from private.tdc_match_score(n.id) ms),
				'their_frames', (select case when n.side = 'home' then ms.away_score else ms.home_score end from private.tdc_match_score(n.id) ms),
				'played_at', n.played_at,
				'win_condition', n.rules->>'win_condition_type',
				'target', (n.rules->>'win_condition_target')::integer,
				'card_state', n.card->>'state',
				'needs_me', n.needs_me,
				'set_lineup', n.set_lineup,
				'refereeing', n.refereeing
			)
			-- Needs you first, then what is being played, newest first, then
			-- what is to come, soonest first.
			order by n.needs_me desc, n.status = 'in_progress' desc,
				case when n.status = 'in_progress' then n.played_at end desc,
				n.played_at asc)
			from needs n
			left join public.tbl_players hp on hp.id = n.home_player_id
			left join public.tbl_players ap on ap.id = n.away_player_id
			left join lateral private.tdc_team_of(n.home_team_id) ht on true
			left join lateral private.tdc_team_of(n.away_team_id) awt on true
		), '[]'::jsonb),
		'leagues', coalesce((
			select jsonb_agg(jsonb_build_object(
				'league_season_id', l.league_season_id,
				'league_name', l.league_name,
				'season_name', l.season_name,
				'status', l.status,
				'i_run_it', l.i_run_it,
				'my_team_name', l.my_team_name,
				'i_captain', l.i_captain,
				'team_size', l.team_size,
				'my_status', l.my_status,
				'confirmed_at', l.confirmed_at
			) order by l.ordinality)
			from public.tdc_my_leagues(200) with ordinality as l
			where l.status <> 'finished'
				and (l.i_run_it or l.my_status is distinct from 'withdrawn')
		), '[]'::jsonb),
		'tournaments', coalesce((
			select jsonb_agg(jsonb_build_object(
				'id', t.id,
				'name', t.name,
				'status', t.status,
				'starts_at', t.starts_at,
				'entrants', t.entrants,
				'i_run_it', t.i_run_it,
				'poster_open', t.poster_open
			) order by t.ordinality)
			from public.tdc_my_tournaments(200) with ordinality as t
			where t.status in ('draft', 'open', 'ready', 'in_progress')
				and (t.i_run_it or exists (
					select 1 from public.tbl_entries e
					join public.tbl_entities x on x.id = e.entity_id
					where e.competition_id = t.id
						and private.tdc_on_side(x.id, (select id from me))
						and e.status <> 'withdrawn'
				))
		), '[]'::jsonb)
	);
$function$;

CREATE OR REPLACE FUNCTION public.tdc_my_live_matches(p_league_season_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select coalesce((
		select jsonb_agg(x.j order by x.rank, x.at desc)
		from (
			select jsonb_build_object(
				'id', c.id,
				'team_match', c.team_match,
				'state', c.state,
				'opponent', case when c.team_match then coalesce(ot.name, 'Team')
					-- Doubles (20261119124608): "Carol & Dan".
					else coalesce(private.tdc_doubles_side_name(c.id, case when c.my_side = 'home' then 'away' else 'home' end),
						op.display_name, 'TDC (Error)') end,
				'opponent_kind', case when c.team_match then 'team' else 'player' end,
				'opponent_picture', case when c.team_match then ot.picture_path else op.avatar_path end,
				'my_frames', (select case when c.my_side = 'home' then ms.home_score else ms.away_score end from private.tdc_match_score(c.id) ms)::integer,
				'their_frames', (select case when c.my_side = 'home' then ms.away_score else ms.home_score end from private.tdc_match_score(c.id) ms)::integer,
				'competition', coalesce(
					(select l.name from public.tbl_competitions ls
						join public.tbl_series l on l.id = ls.series_id
						where ls.id = private.tdc_league_season_of_match(c.id)),
					(select t.name from public.tbl_competitions t
						where t.id = private.tdc_match_competition(c.id)))
			) as j,
			case when c.state = 'playing' then 0 else 1 end as rank,
			c.at
			from (
				-- A team night for a team I play for
				select m.id, true as team_match,
					case when m.home_team_id = e.team_id then 'home' else 'away' end as my_side,
					case when m.status = 'in_progress'
						or (select count(*) from public.tbl_league_match_sides sd
							where sd.match_id = m.id and sd.locked_at is not null) >= 2
						then 'playing' else 'lineups' end as state,
					coalesce(m.started_at, m.scheduled_at, m.created_at) as at,
					m.home_team_id, m.away_team_id, m.home_player_id, m.away_player_id
				from public.tbl_matches m
				join private.tdc_league_entrant((select p.id from public.tbl_players p where p.user_id = (select auth.uid()))) e
					on e.team_id in (m.home_team_id, m.away_team_id)
					and e.status = 'active'
				where m.home_side_kind = 'team' and m.away_side_kind = 'team'
					and m.status in ('scheduled', 'in_progress')
					-- Only while it is on the schedule (UV, 18 Nov).
					and private.tdc_league_season_of_match(m.id) is not null
				union all
				-- A singles match I am playing
				-- (or a doubles match, any seat: 20261119124608)
				select m.id, m.home_side_kind = 'team',
					private.tdc_side_of_player(m.id, me.id),
					'playing',
					coalesce(m.started_at, m.scheduled_at, m.created_at),
					m.home_team_id, m.away_team_id, m.home_player_id, m.away_player_id
				from public.tbl_matches m
				join public.tbl_players me on me.user_id = (select auth.uid())
					and private.tdc_side_of_player(m.id, me.id) is not null
				-- (or a team match in no league: 20261213130000)
				where ((m.home_side_kind = 'player' and m.away_side_kind = 'player') or private.tdc_league_season_of_match(m.id) is null)
					and m.status = 'in_progress'
			) c
			left join lateral private.tdc_team_of(
				case when c.my_side = 'home' then c.away_team_id else c.home_team_id end) ot on true
			left join public.tbl_players op
				on op.id = case when c.my_side = 'home' then c.away_player_id else c.home_player_id end
			-- On a league's page, that league's nights only (UV, 18 Nov)
			where p_league_season_id is null
				or private.tdc_league_season_of_match(c.id) = p_league_season_id
			order by rank, c.at desc
			limit 3
		) x
	), '[]'::jsonb);
$function$;

CREATE OR REPLACE FUNCTION public.tdc_my_matches(p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, played_at timestamp with time zone, status text, sanctioned boolean, my_side text, opponent text, my_frames integer, their_frames integer, frames_played integer, win_condition text, target integer, discipline text, card_state jsonb, needs_me boolean, refereeing boolean, team_match boolean, card_role text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with me as (
		select p.id from public.tbl_players p where p.user_id = (select auth.uid())
	),
	mine as (
		select m.id as match_id,
			case when m.home_player_id = (select id from me) then 'home' else 'away' end as side
		from public.tbl_matches m
		where (select id from me) is not null
			and ((select id from me) in (m.home_player_id, m.away_player_id))
		-- Doubles (20261119124608): any seat, before a frame is played too.
		union
		select m.id, case s.entity_id when m.home_entity_id then 'home' else 'away' end
		from public.tbl_members s
		join public.tbl_entities pr on pr.id = s.entity_id and pr.kind in ('pair', 'team') and not pr.saved
		join public.tbl_matches m on s.entity_id in (m.home_entity_id, m.away_entity_id)
		where s.player_id = (select id from me)
		union
		select f.match_id, fp.side
		from public.tbl_frame_participants fp
		join public.tbl_frames f on f.id = fp.frame_id
		where fp.player_id = (select id from me)
		-- Match referee (20261024162559).
		union
		select m.id, 'ref'
		from public.tbl_matches m
		where (select id from me) is not null
			and m.referee_player_id = (select id from me)
	),
	one_side as (
		-- Match referee (20261024162559): a referee reads the score home first.
		select match_id,
			case when min(side) = 'ref' then 'home' else min(side) end as side,
			min(side) = 'ref' as refereeing
		from mine group by match_id
	),
	-- A team match's role for the caller (20261029140544).
	roles as (
		select s.match_id,
			case
				when private.tdc_can_run_league(private.tdc_league_season_of_match(s.match_id)) then 'director'
				when private.tdc_can_run_tournament(private.tdc_match_competition(s.match_id)) then 'director'
				when private.tdc_league_match_side(s.match_id) is not null then 'captain'
			end as card_role,
			private.tdc_league_match_side(s.match_id) as captain_side
		from one_side s
		join public.tbl_matches m on m.id = s.match_id
		where m.home_side_kind = 'team' and m.away_side_kind = 'team'
	)
	select
		m.id,
		coalesce(m.started_at, m.scheduled_at, m.created_at),
		m.status,
		m.sanctioned,
		s.side,
		case
			-- Match referee (20261024162559).
			-- Doubles (20261119124608): "Alice & Bob" in place of seat 1's name.
			when s.refereeing then
				(case when m.home_side_kind = 'team' then coalesce(ht.name, 'Team') else coalesce(private.tdc_doubles_side_name(m.id, 'home'), hp.display_name, 'TDC (Error)') end)
				|| ' : '
				|| (case when m.away_side_kind = 'team' then coalesce(awt.name, 'Team') else coalesce(private.tdc_doubles_side_name(m.id, 'away'), ap.display_name, 'TDC (Error)') end)
			when s.side = 'home' then
				case when m.away_side_kind = 'team' then coalesce(awt.name, 'Team') else coalesce(private.tdc_doubles_side_name(m.id, 'away'), ap.display_name, 'TDC (Error)') end
			else
				case when m.home_side_kind = 'team' then coalesce(ht.name, 'Team') else coalesce(private.tdc_doubles_side_name(m.id, 'home'), hp.display_name, 'TDC (Error)') end
		end,
		(select case when s.side = 'home' then ms.home_score else ms.away_score end from private.tdc_match_score(m.id) ms)::integer,
		(select case when s.side = 'home' then ms.away_score else ms.home_score end from private.tdc_match_score(m.id) ms)::integer,
		(select count(*) from public.tbl_frames f where f.match_id = m.id)::integer,
		m.rules->>'win_condition_type',
		(m.rules->>'win_condition_target')::integer,
		m.rules->>'discipline',
		private.tdc_card_state(m.id),
		-- Somebody else submitted and is waiting on me.
		case
			-- A team card (20261029140544): a signature this person gives.
			when r.match_id is not null then
				coalesce(private.tdc_card_state(m.id)->>'state' = 'awaiting'
					and (r.card_role = 'director'
						or private.tdc_card_state(m.id)->>'waiting_on' in (r.captain_side, 'both')), false)
			else
		(not s.refereeing
			and private.tdc_card_state(m.id)->>'state' = 'awaiting'
			and (private.tdc_card_state(m.id)->>'submitted_by')::uuid
				is distinct from (select id from me)
			-- Doubles (20261119124608): nor my partner; the other side answers.
			and private.tdc_side_of_player(m.id, (private.tdc_card_state(m.id)->>'submitted_by')::uuid)
				is distinct from s.side)
		end,
		s.refereeing,
		r.match_id is not null,
		r.card_role
	from one_side s
	join public.tbl_matches m on m.id = s.match_id
	left join public.tbl_players hp on hp.id = m.home_player_id
	left join public.tbl_players ap on ap.id = m.away_player_id
	left join lateral private.tdc_team_of(m.home_team_id) ht on true
	left join lateral private.tdc_team_of(m.away_team_id) awt on true
	left join roles r on r.match_id = m.id
	order by coalesce(m.started_at, m.scheduled_at, m.created_at) desc
	limit greatest(1, least(coalesce(p_limit, 50), 200));
$function$;
