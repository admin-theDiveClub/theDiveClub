-- CueScore team round robins (format 128; UV, 19 Dec): a team event where every pair of teams
-- meets once comes in as one tournament of teams, the shape of one league night, every match a
-- team card. The round where each team played itself comes in beside it as a tournament of its
-- own: its groups the teams, named after them, with no knockout. Where CueScore's score is not
-- its frames', the frames stay as played and its score goes over them as the director's.
--
-- tdc_format_options_problem, tdc_cuescore_rules and tdc_cuescore_build are their latest text,
-- patched: groups' own names and through 0 (no knockout); a team round robin's rules as a team
-- league's but for team_size (version 4: its sides are), and a lag each frame wherever CueScore
-- kept them; the build's third kind, and the
-- notifications of both tournaments taken back.

-- ─── An event split in two: both carry its CueScore id ───

-- The part of a CueScore event a competition is, where an import split it: null for the event
-- itself, 'inner' for a team round robin's round where each team played itself
alter table public.tbl_competitions add column cuescore_part text
	constraint tbl_competitions_cuescore_part_check check (cuescore_part in ('inner'));
drop index public.tbl_competitions_cuescore_id_key;
create unique index tbl_competitions_cuescore_id_key on public.tbl_competitions (cuescore_id, coalesce(cuescore_part, ''))
	where cuescore_id is not null;

-- ─── Groups with names, and groups with no knockout ───

create or replace function private.tdc_format_options_problem(p jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $function$
declare
	v_key text;
begin
	if p is null or jsonb_typeof(p) <> 'object' then
		return 'The format settings must be an object.';
	end if;
	for v_key in select jsonb_object_keys(p) loop
		if v_key not in ('grand_final_reset', 'meetings', 'knockout_top', 'knockout_format', 'groups', 'through', 'swiss_rounds', 'de_finish', 'mexicano', 'group_names') then
			return 'Unknown format setting: ' || v_key || '.';
		end if;
	end loop;
	if p ? 'grand_final_reset' and jsonb_typeof(p -> 'grand_final_reset') <> 'boolean' then
		return 'The grand-final reset is on or off.';
	end if;
	-- Americano's switch (17 Dec): the next round's partners from the table
	if p ? 'mexicano' and jsonb_typeof(p -> 'mexicano') <> 'boolean' then
		return 'Mexicano is on or off.';
	end if;
	if p ? 'knockout_format' and coalesce(p ->> 'knockout_format', '') not in ('single_elimination', 'double_elimination') then
		return 'The knockout is single or double elimination.';
	end if;
	if p ? 'de_finish' and coalesce(p ->> 'de_finish', '') not in ('grand_final', 'plate') then
		return 'A double knockout ends with the Double Life or a Plate.';
	end if;
	-- Whole numbers within their bounds.
	if p ? 'meetings' and (jsonb_typeof(p -> 'meetings') <> 'number' or (p ->> 'meetings') !~ '^[0-9]+$' or (p ->> 'meetings')::integer not between 1 and 4) then
		return 'Each pair meets 1 to 4 times.';
	end if;
	if p ? 'knockout_top' and (jsonb_typeof(p -> 'knockout_top') <> 'number' or (p ->> 'knockout_top') !~ '^[0-9]+$' or (p ->> 'knockout_top')::integer not between 0 and 64) then
		return 'The top 0 to 64 go into a knockout (0 for none).';
	end if;
	if p ? 'groups' and (jsonb_typeof(p -> 'groups') <> 'number' or (p ->> 'groups') !~ '^[0-9]+$' or (p ->> 'groups')::integer not between 2 and 32) then
		return 'There are 2 to 32 groups.';
	end if;
	if p ? 'through' and (jsonb_typeof(p -> 'through') <> 'number' or (p ->> 'through') !~ '^[0-9]+$' or (p ->> 'through')::integer not between 0 and 16) then
		return '0 to 16 go through from each group (0 for no knockout).';
	end if;
	-- Each group's own name, by its number (an import's: a team's own players, UV 19 Dec)
	if p ? 'group_names' and (jsonb_typeof(p -> 'group_names') <> 'object'
		or exists (select 1 from jsonb_each(p -> 'group_names') g
			where g.key !~ '^[1-9][0-9]?$' or g.key::integer > 32 or jsonb_typeof(g.value) <> 'string'
				or char_length(trim(g.value #>> '{}')) not between 1 and 80)) then
		return 'A group''s name is 1 to 80 characters, for groups 1 to 32.';
	end if;
	if p ? 'swiss_rounds' and (jsonb_typeof(p -> 'swiss_rounds') <> 'number' or (p ->> 'swiss_rounds') !~ '^[0-9]+$' or (p ->> 'swiss_rounds')::integer not between 1 and 20) then
		return 'A Swiss tournament has 1 to 20 rounds.';
	end if;
	return null;
end;
$function$;

create or replace function private.tdc_cuescore_rules(p_event jsonb, p_target integer default null)
returns jsonb
language sql
immutable
set search_path = ''
as $$
	select jsonb_build_object(
		'version', 4,
		'sport', p_event->'game'->>'sport',
		'discipline', p_event->'game'->>'discipline',
		'win_condition_type', p_event->'win'->>'type',
		'win_condition_target', coalesce(p_target, (p_event->'win'->>'target')::integer),
		'track_breaks', p_event->>'format' in ('team_league', 'team_round_robin') or coalesce((p_event->>'lags')::boolean, false),
		'break_determination', case
			when p_event->>'format' in ('team_league', 'team_round_robin') or coalesce((p_event->>'lags')::boolean, false) then 'lag_each_frame'
			when p_event->>'break_rule' ilike 'winner%' then 'winner_breaks'
			when p_event->>'break_rule' ilike 'loser%' then 'loser_breaks'
			else 'alternate' end,
		'break_finish_enabled', p_event->'game'->>'sport' = 'cue_sports',
		'draws_allowed', coalesce((p_event->'win'->>'draws')::boolean, false),
		'tiebreak_method', 'sudden_death_frame',
		'on_time_expiry', 'finish_current_frame',
		'max_match_minutes', 0,
		'golden_break_enabled', false,
		'reverse_break_finish_enabled', false,
		'break_finish_requires_breaker', true,
		'shot_clock_enabled', false,
		'shot_clock_seconds', 45,
		'shot_clock_first_shot_seconds', 60,
		'extensions_per_player', 0,
		'extension_seconds', 45,
		'referee_required', false,
		'score_entry_mode', 'td_only',
		'approval_mode', 'none',
		'dispute_window_hours', 0,
		'lineup_cutoff_hours', 0,
		'strict_frame_order', false,
		'rotation', p_event->'rotation')
	|| case when p_event->>'format' = 'team_league'
		then jsonb_build_object('team_size', (p_event->>'team_size')::integer) else '{}'::jsonb end;
$$;
revoke execute on function private.tdc_cuescore_rules(jsonb, integer) from public, anon, authenticated;

create or replace function private.tdc_cuescore_build(p_event jsonb, p_players jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_made  jsonb;
	v_comp  uuid;
	v_m     jsonb;
	v_f     record;
	v_want  uuid;
	v_bad   text[] := '{}';
	v_table jsonb := '{}'::jsonb;
	v_gone  integer;
	v_inner uuid;
begin
	if p_event->>'format' = 'team_league' then
		v_made := private.tdc_cuescore_league(p_event, p_players);
	elsif p_event->>'format' = 'team_round_robin' then
		v_made := private.tdc_cuescore_team_tournament(p_event, p_players);
	else
		v_made := private.tdc_cuescore_tournament(p_event, p_players);
	end if;
	v_comp := (v_made->>'competition_id')::uuid;
	v_inner := (v_made->'inner'->>'competition_id')::uuid;

	if p_event->>'format' not in ('team_league', 'team_round_robin') then
		perform public.tdc_update_tournament(v_comp,
			p_status => case when (p_event->>'finished')::boolean then 'complete' else 'in_progress' end);

		-- Every result as CueScore has it
		for v_m in select m from jsonb_array_elements(p_event->'matches') m where m->>'state' in ('played', 'award') loop
			select f.id, f.home_entry_id, f.away_entry_id, f.advanced_entry_id, f.advance_reason,
				o.home_score, o.away_score, o.published_at
			into v_f
			from public.tbl_fixtures f
			join public.tbl_stages s on s.id = f.stage_id
			left join public.tbl_match_result_override o on o.match_id = f.match_id
			where s.competition_id = v_comp and f.external_ref = v_m->>'id';
			if v_f.id is null then
				-- A bye in a table is no match of ours
				continue when v_m->>'bracket' in ('group', 'league');
				v_bad := v_bad || ('CueScore match ' || (v_m->>'no') || ' is not on our draw');
				continue;
			end if;
			if v_m->>'state' = 'played' then
				if v_f.published_at is null
					or (v_f.home_entry_id = (v_made->'entries'->>(v_m->>'a'))::uuid
						and (v_f.home_score, v_f.away_score) is distinct from ((v_m->>'sa')::integer, (v_m->>'sb')::integer))
					or (v_f.home_entry_id = (v_made->'entries'->>(v_m->>'b'))::uuid
						and (v_f.home_score, v_f.away_score) is distinct from ((v_m->>'sb')::integer, (v_m->>'sa')::integer))
					or v_f.home_entry_id not in ((v_made->'entries'->>(v_m->>'a'))::uuid, (v_made->'entries'->>(v_m->>'b'))::uuid) then
					v_bad := v_bad || ('match ' || (v_m->>'no') || ' does not have CueScore''s score');
				end if;
			elsif v_m->>'winner' is not null then
				v_want := (v_made->'entries'->>(v_m->>(v_m->>'winner')))::uuid;
				if v_f.advanced_entry_id is distinct from v_want then
					v_bad := v_bad || ('match ' || (v_m->>'no') || ' is not given to CueScore''s winner');
				end if;
			end if;
		end loop;
		if cardinality(v_bad) > 0 then
			raise exception 'TDC (Error): the import does not match CueScore: %.', array_to_string(v_bad[1:5], '; ');
		end if;

		-- Our standings, by CueScore's player
		select coalesce(jsonb_object_agg(e.key, t.vars || jsonb_build_object('pool', t.pool)), '{}'::jsonb) into v_table
		from public.tdc_tournament_table(v_comp) t
		join jsonb_each_text(v_made->'entries') e on e.value::uuid = t.entrant_id;
	else
		v_table := coalesce(v_made->'table', '{}'::jsonb);
	end if;

	-- Nobody is told: whatever the import made for anyone, taken back before it is pushed
	-- (the event and, split from it, its inner tournament)
	delete from public.tbl_notifications n
	where n.pushed_at is null
		and (n.competition_id in (v_comp, v_inner) or n.tournament_id in (v_comp, v_inner)
			or n.match_id in (select x.id from public.tbl_matches x where x.competition_id in (v_comp, v_inner) or x.tournament_id in (v_comp, v_inner)));
	get diagnostics v_gone = row_count;
	if exists (select 1 from public.tbl_notifications n
		where n.pushed_at is not null
			and (n.competition_id in (v_comp, v_inner) or n.tournament_id in (v_comp, v_inner)
				or n.match_id in (select x.id from public.tbl_matches x where x.competition_id in (v_comp, v_inner) or x.tournament_id in (v_comp, v_inner)))) then
		raise exception 'TDC (Error): a notification from the import was pushed before it could be taken back.';
	end if;

	return (v_made - 'table') || jsonb_build_object('table', v_table, 'notifications_removed', v_gone);
end;
$$;
revoke execute on function private.tdc_cuescore_build(jsonb, jsonb) from public, anon, authenticated;

-- ─── A team round robin ───

-- The planner's figures for the tables an import fills, brought up to date as it goes. A big
-- event can triple them in one transaction (the BSA men's championships: 4,950 frames, live
-- holding 1,641), and the plans made for the tables as they were turn every frame's checks
-- into scans: its preview ran past 20 minutes on a local copy. Called after each part is
-- entered and every few matches
create function private.tdc_cuescore_restat()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	analyze public.tbl_players, public.tbl_entities, public.tbl_members, public.tbl_entries, public.tbl_fixtures,
		public.tbl_matches, public.tbl_frames, public.tbl_frame_participants, public.tbl_match_events,
		public.tbl_league_match_squad, public.tbl_league_match_order, public.tbl_tournament_entrants,
		public.tbl_tournament_fixtures;
end;
$$;
revoke execute on function private.tdc_cuescore_restat() from public, anon, authenticated;

-- One tournament of teams, every pair meeting once, every match a team card: the shape of one
-- league night (UV, 19 Dec). The teams are its sides (tdc_add_side, walk-ins and all); each
-- team match is the team card's own path, as a league night's import: both lineups
-- (tdc_submit_lineup), every frame (tdc_record_frame: the lag, a break and finish, a default
-- where CueScore gave the frame), one signature (no approval: it settles and publishes). A
-- frame nobody won and nobody was penalised for was not played: abandoned. Where CueScore's
-- score is not its frames', the frames stay as played and its score goes over them as the
-- director's (UV, 19 Dec). Our round robin's own rounds (UV: ours, not CueScore's). Every
-- frame's players and every score are checked against CueScore's. The round where each team
-- played itself is a tournament of its own (tdc_cuescore_groups)
create function private.tdc_cuescore_team_tournament(p_event jsonb, p_players jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_rules   jsonb := private.tdc_cuescore_rules(p_event);
	v_venue   uuid;
	v_comp    uuid;
	v_stage   uuid;
	v_p       jsonb;
	v_player  uuid;
	v_pl      jsonb := '{}'::jsonb;   -- CueScore player → ours
	v_new     jsonb := '[]'::jsonb;
	v_team    jsonb := '{}'::jsonb;   -- CueScore team → our side's entry
	v_t       jsonb;
	v_e       uuid;
	v_pid     text;
	v_m       jsonb;
	v_f       record;
	v_used    uuid[] := '{}';
	v_match   uuid;
	v_matches uuid[] := '{}';
	v_side    text;
	v_k       text;
	v_hk      text;                   -- CueScore's side (a or b) that is our home
	v_ak      text;
	v_fr      jsonb;
	v_frame   public.tbl_frames%rowtype;
	v_want    uuid;
	v_have    uuid[];
	v_h       integer;
	v_a       integer;
	v_at      timestamptz;
	v_bad     text[] := '{}';
	v_bf      boolean;
	v_table   jsonb;
	v_inner   jsonb;
	v_scores  jsonb := '[]'::jsonb;   -- each fixture and CueScore's score, checked against the draw once
begin
	select id into v_venue from public.tbl_venues where slug = 'the-dive-club';
	v_comp := public.tdc_create_tournament(
		p_name => p_event->>'name',
		p_rules => v_rules,
		p_format => 'round_robin',
		p_starts_at => (p_event->>'starts_on')::date::timestamptz,
		p_entry_mode => 'td_only',
		p_progression => 'manual',
		p_create_matches => 'manual',
		p_third_place => false,
		p_is_listed => true);
	update public.tbl_competitions
	set cuescore_id = (p_event->>'cuescore_id')::bigint,
		ends_on = coalesce((p_event->>'ends_on')::date, ends_on)
	where id = v_comp;
	v_stage := private.tdc_tournament_stage(v_comp);
	perform public.tdc_set_sides(v_comp, (p_event->>'team_size')::integer, 'singles', coalesce((p_event->>'reserves')::integer, 0));

	-- The players, as in every import: ours as chosen, or a new walk-in with CueScore's names
	for v_p in select * from jsonb_array_elements(p_players) loop
		v_player := nullif(v_p->>'player_id', '')::uuid;
		if v_player is null then
			v_player := public.tdc_create_walk_in(v_venue,
				coalesce(nullif(trim(concat_ws(' ', v_p->>'first', v_p->>'last')), ''), v_p->>'name'),
				nullif(v_p->>'first', ''), nullif(v_p->>'last', ''));
			v_new := v_new || jsonb_build_array(jsonb_build_object('cuescore_id', v_p->>'id', 'player_id', v_player,
				'name', (select display_name from public.tbl_players where id = v_player)));
		end if;
		v_pl := v_pl || jsonb_build_object(v_p->>'id', v_player);
		insert into public.tbl_cuescore_players (cuescore_id, player_id, name, linked_by)
		values ((v_p->>'id')::bigint, v_player, v_p->>'name', (select auth.uid()))
		on conflict (cuescore_id) do update set player_id = excluded.player_id, name = excluded.name,
			linked_at = case when tbl_cuescore_players.player_id = excluded.player_id then tbl_cuescore_players.linked_at else now() end,
			linked_by = case when tbl_cuescore_players.player_id = excluded.player_id then tbl_cuescore_players.linked_by else excluded.linked_by end;
	end loop;

	-- The teams: a side each, confirmed, its players as CueScore lists them, its captain
	for v_t in select * from jsonb_array_elements(p_event->'teams') loop
		v_e := public.tdc_add_side(v_comp, v_t->>'name', 'confirmed');
		v_team := v_team || jsonb_build_object(v_t->>'id', v_e);
		for v_pid in select jsonb_array_elements_text(v_t->'players') loop
			v_player := (v_pl->>v_pid)::uuid;
			if v_player is null then
				raise exception 'TDC (Error): % plays for % but is not among the event''s players.', v_pid, v_t->>'name';
			end if;
			perform public.tdc_add_to_side(v_e, v_player);
		end loop;
		if v_t->>'captain' is not null and v_pl ? (v_t->>'captain') then
			perform public.tdc_set_side_captain(v_e, (v_pl->>(v_t->>'captain'))::uuid, true);
		end if;
	end loop;

	perform public.tdc_generate_draw(v_comp);
	perform public.tdc_update_tournament(v_comp, p_status => 'in_progress');
	perform private.tdc_cuescore_restat();

	-- Each CueScore match on the fixture of the same two teams, in the order they met
	for v_m in
		select m from jsonb_array_elements(p_event->'matches') m
		where m->>'a' is not null and m->>'b' is not null
		order by (m->>'round')::integer, (m->>'no')::integer
	loop
		select f.id, f.home_entry_id = (v_team->>(v_m->>'b'))::uuid as flip into v_f
		from public.tbl_fixtures f
		where f.stage_id = v_stage and f.bracket = 'group'
			and ((f.home_entry_id = (v_team->>(v_m->>'a'))::uuid and f.away_entry_id = (v_team->>(v_m->>'b'))::uuid)
				or (f.home_entry_id = (v_team->>(v_m->>'b'))::uuid and f.away_entry_id = (v_team->>(v_m->>'a'))::uuid))
			and f.id <> all (v_used)
		order by f.round, f.position
		limit 1;
		if v_f.id is null then
			raise exception 'CueScore''s match % has no place in our draw, so it cannot come in.', v_m->>'no';
		end if;
		v_used := v_used || v_f.id;
		update public.tbl_fixtures set external_ref = v_m->>'id' where id = v_f.id;
		continue when v_m->>'state' <> 'played';

		v_hk := case when v_f.flip then 'b' else 'a' end;
		v_ak := case when v_f.flip then 'a' else 'b' end;
		v_at := nullif(v_m->>'at', '')::timestamptz;
		v_match := public.tdc_create_fixture_match(v_f.id);
		v_matches := v_matches || v_match;
		if cardinality(v_matches) % 10 = 0 then
			perform private.tdc_cuescore_restat();
		end if;
		foreach v_side in array array['home', 'away'] loop
			v_k := case v_side when 'home' then v_hk else v_ak end;
			perform public.tdc_submit_lineup(v_match, v_side,
				array(select distinct (v_pl->>x)::uuid from (
						select jsonb_array_elements_text(v_m->'setup'->v_k) x
						union select fr->>v_k from jsonb_array_elements(v_m->'frames') fr) q
					where x is not null),
				array(select (v_pl->>(s.x #>> '{}'))::uuid from jsonb_array_elements(v_m->'setup'->v_k) with ordinality s(x, o) order by s.o));
		end loop;

		for v_fr in select fr from jsonb_array_elements(v_m->'frames') fr order by (fr->>'no')::integer loop
			select * into v_frame from public.tbl_frames where match_id = v_match and frame_no = (v_fr->>'no')::integer;
			if v_frame.id is null then
				raise exception 'TDC (Error): CueScore''s match % has frame % and ours does not.', v_m->>'no', v_fr->>'no';
			end if;
			-- Who played it, as CueScore has it
			foreach v_side in array array['home', 'away'] loop
				v_want := (v_pl->>(v_fr->>(case v_side when 'home' then v_hk else v_ak end)))::uuid;
				select coalesce(array_agg(player_id), '{}') into v_have
				from public.tbl_frame_participants where frame_id = v_frame.id and side = v_side;
				if v_have is distinct from (case when v_want is null then '{}'::uuid[] else array[v_want] end) then
					delete from public.tbl_frame_participants where frame_id = v_frame.id and side = v_side;
					if v_want is not null then
						insert into public.tbl_frame_participants (frame_id, side, player_id, play_order)
						values (v_frame.id, v_side, v_want, 1);
					end if;
				end if;
			end loop;
			v_bf := not (v_fr->>'award')::boolean and (v_fr->>'bf')::boolean and v_fr->>'lag' = v_fr->>'winner';
			perform public.tdc_record_frame(v_match, v_frame.frame_no,
				case when v_fr->>'winner' is null then
					jsonb_build_object('status', 'abandoned', 'abandon_reason', 'Not played (CueScore)')
				when (v_fr->>'award')::boolean then
					jsonb_build_object('status', 'complete', 'result_event', 'default',
						'winner_side', case v_fr->>'winner' when v_hk then 'home' else 'away' end)
				else
					jsonb_build_object('status', 'complete',
						'winner_side', case v_fr->>'winner' when v_hk then 'home' else 'away' end,
						'result_event', case when v_bf then 'break_and_finish' else 'win' end)
					|| case when v_fr->>'lag' is not null
						then jsonb_build_object('break_side', case v_fr->>'lag' when v_hk then 'home' else 'away' end) else '{}'::jsonb end
					|| case when v_bf then jsonb_build_object('break_outcome', 'in') else '{}'::jsonb end
				end);
		end loop;
		-- No approval: one signature settles and publishes it
		perform public.tdc_submit_card(v_match, 'home');
		if v_m ? 'differs' then
			perform public.tdc_set_match_override(v_match, (v_m->>('s' || v_hk))::integer, (v_m->>('s' || v_ak))::integer,
				'From CueScore', 'final');
		end if;
		update public.tbl_matches
		set scheduled_at = coalesce(v_at, scheduled_at), started_at = coalesce(v_at, started_at), ended_at = coalesce(v_at, ended_at)
		where id = v_match;

		-- As CueScore has it: the frames, the score, the end, and each frame's two players
		select count(*) filter (where winner_side = 'home'), count(*) filter (where winner_side = 'away') into v_h, v_a
		from public.tbl_frames where match_id = v_match and status = 'complete';
		if (v_h, v_a) is distinct from (
				coalesce((v_m->'differs'->>('f' || v_hk))::integer, (v_m->>('s' || v_hk))::integer),
				coalesce((v_m->'differs'->>('f' || v_ak))::integer, (v_m->>('s' || v_ak))::integer)) then
			v_bad := v_bad || format('match %s''s frames came to %s–%s', v_m->>'no', v_h, v_a);
		end if;
		v_scores := v_scores || jsonb_build_object('fixture', v_f.id, 'no', v_m->>'no',
			'h', (v_m->>('s' || v_hk))::integer, 'a', (v_m->>('s' || v_ak))::integer, 'said', format('%s–%s', v_m->>'sa', v_m->>'sb'));
		if (select status from public.tbl_matches where id = v_match) <> 'complete' then
			v_bad := v_bad || format('match %s is not complete once signed', v_m->>'no');
		end if;
		if exists (
			select 1 from jsonb_array_elements(v_m->'frames') fr
			join public.tbl_frames f on f.match_id = v_match and f.frame_no = (fr->>'no')::integer
			where f.winner_side is distinct from case fr->>'winner' when v_hk then 'home' when v_ak then 'away' end
				or (select coalesce(array_agg(p.player_id), '{}') from public.tbl_frame_participants p where p.frame_id = f.id and p.side = 'home')
					is distinct from array_remove(array[(v_pl->>(fr->>v_hk))::uuid], null)
				or (select coalesce(array_agg(p.player_id), '{}') from public.tbl_frame_participants p where p.frame_id = f.id and p.side = 'away')
					is distinct from array_remove(array[(v_pl->>(fr->>v_ak))::uuid], null)) then
			v_bad := v_bad || format('match %s has a frame not as CueScore has it', v_m->>'no');
		end if;
	end loop;
	-- The draw read once (a read a match cost a third of the import)
	v_bad := v_bad || array(
		select format('match %s does not have CueScore''s score %s', w->>'no', w->>'said')
		from jsonb_array_elements(v_scores) w
		left join public.tdc_tournament_draw(v_comp) d on d.fixture_id = (w->>'fixture')::uuid
		where (d.home_frames, d.away_frames) is distinct from ((w->>'h')::integer, (w->>'a')::integer));
	if exists (select 1 from public.tbl_fixtures f where f.stage_id = v_stage and f.bracket = 'group' and f.id <> all (v_used)
		and f.home_entry_id is not null and f.away_entry_id is not null) then
		v_bad := v_bad || 'our draw has matches CueScore''s does not'::text;
	end if;
	if cardinality(v_bad) > 0 then
		raise exception 'TDC (Error): the import does not match CueScore: %.', array_to_string(v_bad[1:5], '; ');
	end if;
	perform public.tdc_update_tournament(v_comp,
		p_status => case when (p_event->>'finished')::boolean then 'complete' else 'in_progress' end);

	-- Our table, by CueScore's team
	select coalesce(jsonb_object_agg(e.key, t.vars), '{}'::jsonb) into v_table
	from public.tdc_tournament_table(v_comp) t
	join jsonb_each_text(v_team) e on e.value::uuid = t.entrant_id;

	if jsonb_typeof(p_event->'inner') = 'object' then
		v_inner := private.tdc_cuescore_groups(p_event, v_pl);
	end if;
	return jsonb_build_object('competition_id', v_comp, 'entries', v_team, 'players', v_pl, 'new', v_new,
		'matches', to_jsonb(v_matches), 'table', v_table, 'inner', v_inner);
end;
$$;
revoke execute on function private.tdc_cuescore_team_tournament(jsonb, jsonb) from public, anon, authenticated;

-- The round where each team played itself (UV, 19 Dec: "a separate tournament within the
-- championship. Only one round"): a singles tournament beside the event, its groups the teams,
-- named after them, in the teams' order, with no knockout (through 0). Each frame a match of
-- one frame, recorded as played (the lag, a break and finish) and signed. A pair CueScore
-- gave nobody (a penalty, or nobody won) keeps its place with no result. It carries the
-- event's CueScore id as its part 'inner', so its page links to CueScore as the event's does
create function private.tdc_cuescore_groups(p_event jsonb, p_pl jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_in      jsonb := p_event->'inner';
	v_rules   jsonb := private.tdc_cuescore_rules(p_event || jsonb_build_object('format', 'groups', 'lags', true,
		'rotation', null, 'win', jsonb_build_object('type', 'race_to', 'target', 1, 'draws', false)));
	v_comp    uuid;
	v_stage   uuid;
	v_id      text;
	v_entry   jsonb := '{}'::jsonb;   -- CueScore player → our entry
	v_m       jsonb;
	v_f       record;
	v_used    uuid[] := '{}';
	v_match   uuid;
	v_matches uuid[] := '{}';
	v_win     text;
	v_lag     text;
	v_bf      boolean;
	v_at      timestamptz;
	v_bad     text[] := '{}';
begin
	v_comp := public.tdc_create_tournament(
		p_name => v_in->>'name',
		p_rules => v_rules,
		p_format => 'groups_knockout',
		p_starts_at => (p_event->>'starts_on')::date::timestamptz,
		p_entry_mode => 'td_only',
		p_progression => 'manual',
		p_create_matches => 'manual',
		p_third_place => false,
		p_is_listed => true);
	update public.tbl_competitions
	set cuescore_id = (p_event->>'cuescore_id')::bigint, cuescore_part = 'inner',
		ends_on = coalesce((p_event->>'ends_on')::date, ends_on)
	where id = v_comp;
	v_stage := private.tdc_tournament_stage(v_comp);
	perform public.tdc_set_format_options(v_comp, jsonb_build_object('groups', (v_in->>'groups')::integer, 'through', 0,
		'group_names', v_in->'group_names'));

	for v_id in select jsonb_array_elements_text(v_in->'players') loop
		if p_pl->>v_id is null then
			raise exception 'TDC (Error): % plays in % but is not among the event''s players.', v_id, v_in->>'name';
		end if;
		v_entry := v_entry || jsonb_build_object(v_id, public.tdc_add_entrant(v_comp, (p_pl->>v_id)::uuid, 'confirmed'));
	end loop;
	-- Seeded so our snake puts each team's players in its own group
	perform public.tdc_set_seeds(v_comp, array(
		select (v_entry->>(s.value #>> '{}'))::uuid from jsonb_array_elements(v_in->'seeds') with ordinality s(value, ord) order by s.ord));
	perform public.tdc_generate_draw(v_comp);
	perform public.tdc_update_tournament(v_comp, p_status => 'in_progress');
	perform private.tdc_cuescore_restat();

	for v_m in select m from jsonb_array_elements(v_in->'matches') m order by (m->>'no')::integer loop
		select f.id, f.home_entry_id = (v_entry->>(v_m->>'b'))::uuid as flip into v_f
		from public.tbl_fixtures f
		where f.stage_id = v_stage and f.bracket = 'group' and f.pool = (v_m->>'group')::integer
			and ((f.home_entry_id = (v_entry->>(v_m->>'a'))::uuid and f.away_entry_id = (v_entry->>(v_m->>'b'))::uuid)
				or (f.home_entry_id = (v_entry->>(v_m->>'b'))::uuid and f.away_entry_id = (v_entry->>(v_m->>'a'))::uuid))
			and f.id <> all (v_used)
		limit 1;
		if v_f.id is null then
			raise exception 'CueScore''s % match % (group %) has no place in our draw, so it cannot come in.',
				v_in->>'round_name', v_m->>'id', v_m->>'group';
		end if;
		v_used := v_used || v_f.id;
		update public.tbl_fixtures set external_ref = v_m->>'id' where id = v_f.id;
		continue when v_m->>'state' <> 'played';

		v_win := case when (v_m->>'winner' = 'a') <> v_f.flip then 'home' else 'away' end;
		v_lag := case when v_m->'frames'->0->>'lag' is null then null
			when (v_m->'frames'->0->>'lag' = 'a') <> v_f.flip then 'home' else 'away' end;
		v_bf := (v_m->'frames'->0->>'bf')::boolean and v_lag = v_win;
		v_at := nullif(v_m->>'at', '')::timestamptz;
		v_match := public.tdc_create_fixture_match(v_f.id);
		v_matches := v_matches || v_match;
		if cardinality(v_matches) % 40 = 0 then
			perform private.tdc_cuescore_restat();
		end if;
		perform public.tdc_record_frame(v_match, 1,
			jsonb_build_object('status', 'complete', 'winner_side', v_win,
				'result_event', case when v_bf then 'break_and_finish' else 'win' end)
			|| case when v_lag is not null then jsonb_build_object('break_side', v_lag) else '{}'::jsonb end
			|| case when v_bf then jsonb_build_object('break_outcome', 'in') else '{}'::jsonb end);
		perform public.tdc_submit_card(v_match);
		update public.tbl_matches
		set scheduled_at = coalesce(v_at, scheduled_at), started_at = coalesce(v_at, started_at), ended_at = coalesce(v_at, ended_at)
		where id = v_match;
		if (select status from public.tbl_matches where id = v_match) <> 'complete' then
			v_bad := v_bad || format('%s match %s is not complete once signed', v_in->>'round_name', v_m->>'id');
		end if;
	end loop;
	if exists (select 1 from public.tbl_fixtures f where f.stage_id = v_stage and f.id <> all (v_used)) then
		v_bad := v_bad || format('our draw of %s has matches CueScore''s does not', v_in->>'round_name');
	end if;
	if cardinality(v_bad) > 0 then
		raise exception 'TDC (Error): the import does not match CueScore: %.', array_to_string(v_bad[1:5], '; ');
	end if;
	perform public.tdc_update_tournament(v_comp, p_status => 'complete');
	return jsonb_build_object('competition_id', v_comp, 'name', v_in->>'name', 'matches', to_jsonb(v_matches));
end;
$$;
revoke execute on function private.tdc_cuescore_groups(jsonb, jsonb) from public, anon, authenticated;

-- ─── The events an import split, for the arrows on the banner ───

-- The events brought in from one CueScore event (a team round robin, then the round where each
-- team played itself), in that order: the page puts an arrow either side of the banner to the
-- one before and after (UV, 19 Dec: "Put arrows on either side of the event banners to allow
-- user to switch between events where we split events"). As the event's page: signed out, the
-- listed alone. Nothing for an event that was not split
create function public.tdc_split_events(p_competition_id uuid)
returns table (id uuid, name text, part text)
language sql
stable
security definer
set search_path = ''
as $$
	select o.id, o.name, o.cuescore_part
	from public.tbl_competitions c
	join public.tbl_competitions o on o.cuescore_id = c.cuescore_id
	where c.id = p_competition_id
		and (o.is_listed or (select auth.uid()) is not null)
		and (select count(*) from public.tbl_competitions x where x.cuescore_id = c.cuescore_id) > 1
	order by o.cuescore_part nulls first, o.created_at;
$$;
revoke execute on function public.tdc_split_events(uuid) from public;
grant execute on function public.tdc_split_events(uuid) to anon, authenticated;
