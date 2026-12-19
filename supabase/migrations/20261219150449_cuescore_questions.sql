-- The CueScore import asks in its log (UV, 19 Dec: "Instead of forcing some fix, when we run
-- into an import issue, you should ask for the way forward in the log"; "Yes, as described").
-- Where it has more than one way forward, the log's last line asks, its choices buttons; the
-- answer runs the preview again, and nothing is built until every question has one.
--
-- Two kinds so far. The reader asks of a player on two teams (cuescore.ts; UV: "Moved, or two
-- people (a second walk-in)"). Here: one of ours for two CueScore players, as Nkosenhle Edward
-- Khumalo, twice in one team of the BSA Men's Championships 2024/2025 under two IDs, one linked
-- to our walk-in, the other suggested as the same (UV: "Two people (new walk-in), the same
-- person, or one of ours"). Before, the import stopped there.
--
-- private.tdc_cuescore_players: a second person (a - ID) is suggested nobody; it no longer
--   refuses one of ours for two, which private.tdc_cuescore_clashes now asks.
-- public.tdc_cuescore_import: the clashes, the questions still open (the reader's too) in its
--   answer, nothing built while one is; on Save, CueScore IDs said to be the same person linked.
-- private.tdc_cuescore_league, private.tdc_cuescore_team_tournament: a - ID is not linked.
-- private.tdc_cuescore_league also: a team's round off (one side nobody) is no night, as in a
--   team round robin; the SABF Mens Championships 2025 stopped on it once asked past its questions.
-- Each patched from its definition on a freshly reset database, not retyped.

CREATE OR REPLACE FUNCTION private.tdc_cuescore_players(p_event jsonb, p_choices jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_p      jsonb;
	v_cs     bigint;
	v_linked uuid;
	v_sugg   uuid;
	v_n      integer;
	v_acc    uuid;
	v_acc_n  integer;
	v_chosen uuid;
	v_state  text;
	v_out    jsonb := '[]'::jsonb;
	v_name   text;
begin
	for v_p in select * from jsonb_array_elements(coalesce(p_event->'players', '[]'::jsonb)) loop
		v_cs := (v_p->>'id')::bigint;
		v_name := lower(regexp_replace(trim(v_p->>'name'), '\s+', ' ', 'g'));
		select c.player_id into v_linked from public.tbl_cuescore_players c where c.cuescore_id = v_cs;
		select min(p.id::text)::uuid, count(*),
			(min(p.id::text) filter (where p.user_id is not null))::uuid, count(*) filter (where p.user_id is not null)
		into v_sugg, v_n, v_acc, v_acc_n
		from public.tbl_players p
		where (lower(regexp_replace(trim(p.display_name), '\s+', ' ', 'g')) = v_name
				or lower(trim(coalesce(p.first_name, '')) || ' ' || trim(coalesce(p.last_name, ''))) = v_name)
			and not exists (select 1 from public.tbl_pro_links l where l.kind = 'player' and l.local_id = p.id)
			-- A second person the owner made (a - ID) is suggested nobody: they are not the first
			and v_cs > 0;
		-- The one of ours by that name; or, among several, the one with an account
		-- (UV, 18 Dec: "Suggest the account")
		if v_acc_n = 1 then
			v_sugg := v_acc;
		elsif v_n <> 1 then
			v_sugg := null;
		end if;
		v_state := case when v_linked is not null then 'linked' when v_sugg is not null then 'suggested' else 'new' end;

		if p_choices is not null and p_choices ? (v_p->>'id') then
			v_chosen := nullif(p_choices->>(v_p->>'id'), '')::uuid;
			if v_chosen is not null and not exists (select 1 from public.tbl_players where id = v_chosen) then
				raise exception 'TDC (Error): the player chosen for % is not one of ours.', v_p->>'name';
			end if;
		else
			v_chosen := coalesce(v_linked, v_sugg);
		end if;

		v_out := v_out || jsonb_build_array(jsonb_build_object(
			'id', v_p->>'id', 'name', v_p->>'name', 'first', v_p->>'first', 'last', v_p->>'last',
			'state', v_state, 'linked', v_linked, 'suggested', v_sugg,
			'player_id', v_chosen,
			'player', (select jsonb_build_object('id', p.id, 'display_name', p.display_name, 'player_type', p.player_type,
					'has_account', p.user_id is not null)
				from public.tbl_players p where p.id = v_chosen)));
	end loop;

	-- One of ours for two of theirs is asked in the log (private.tdc_cuescore_clashes)
	return v_out;
end;
$function$;

-- One of ours for two (or more) CueScore players. The first is kept (the linked one, else the
-- lowest ID); the key names them all, the kept first. The owner's answer: two, the others new
-- walk-ins; same, which the reader has already made one ID (so it never reaches here); or one
-- of ours, chosen on the other's card. Returns the players as answered, the questions still
-- open, and a line for the log for each answered
create function private.tdc_cuescore_clashes(p_players jsonb, p_answers jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_g         record;
	v_key       text;
	v_others    text[];
	v_names     text[];
	v_ours      text;
	v_line      text;
	v_two       text;
	v_players   jsonb := p_players;
	v_questions jsonb := '[]'::jsonb;
	v_said      jsonb := '[]'::jsonb;
begin
	for v_g in
		select x->>'player_id' as pid,
			array_agg(x->>'id' order by (x->>'linked' is not null and x->>'linked' = x->>'player_id') desc, (x->>'id')::bigint) as ids
		from jsonb_array_elements(p_players) x
		where x->>'player_id' is not null
		group by x->>'player_id'
		having count(*) > 1
	loop
		v_key := 'one:' || array_to_string(v_g.ids, '+');
		v_others := v_g.ids[2:];
		select array_agg(x->>'name' order by array_position(v_g.ids, x->>'id')) into v_names
		from jsonb_array_elements(p_players) x where x->>'id' = any (v_g.ids);
		select display_name into v_ours from public.tbl_players where id = v_g.pid::uuid;
		v_line := case
			when (select count(distinct lower(n)) from unnest(v_names) n) = 1 then
				format('%s is on CueScore %s in this event (%s), each our %s.', v_names[1],
					case cardinality(v_g.ids) when 2 then 'twice' else cardinality(v_g.ids) || ' times' end,
					array_to_string(v_g.ids, ', '), v_ours)
			else
				format('%s are each our %s.', (select string_agg(format('%s (%s)', n, i), ' and ')
					from unnest(v_names, v_g.ids) u(n, i)), v_ours)
			end;
		v_two := case cardinality(v_g.ids) when 2 then 'Two' when 3 then 'Three' else cardinality(v_g.ids)::text end
			|| ' people: ' || array_to_string(v_others, ' and ')
			|| case when cardinality(v_others) = 1 then ' a new walk-in' else ' new walk-ins' end;

		if p_answers->>v_key = 'two' then
			select jsonb_agg(case when x->>'id' = any (v_others)
					then x || jsonb_build_object('state', 'new', 'suggested', null, 'player_id', null, 'player', null)
					else x end order by e.n)
			into v_players
			from jsonb_array_elements(v_players) with ordinality e(x, n);
			v_said := v_said || to_jsonb(v_line || ' ' || v_two || '.');
		else
			v_questions := v_questions || jsonb_build_array(jsonb_build_object('key', v_key, 'line', v_line, 'answer', null,
				'choices', jsonb_build_array(
					jsonb_build_object('answer', 'two', 'label', v_two),
					jsonb_build_object('answer', 'same', 'label', 'The same person'),
					jsonb_build_object('answer', 'ours', 'label', 'One of ours…', 'pick', v_others[1]))));
		end if;
	end loop;
	return jsonb_build_object('players', v_players, 'questions', v_questions, 'said', v_said);
end;
$$;
revoke execute on function private.tdc_cuescore_clashes(jsonb, jsonb) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tdc_cuescore_import(p_user uuid, p_event jsonb, p_choices jsonb, p_save boolean, p_raw bytea DEFAULT NULL::bytea)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_id      bigint := (p_event->>'cuescore_id')::bigint;
	v_have    record;
	v_players jsonb;
	v_report  jsonb;
	v_error   text;
	v_out     jsonb;
	v_clash   jsonb;
	v_asked   jsonb;
begin
	perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
	if p_user is null or not private.tdc_is_site_owner() then
		raise exception 'Only the site owner can bring events in from CueScore.';
	end if;
	if v_id is null or p_event->>'v' is distinct from '1' then
		raise exception 'TDC (Error): the event was not read as the import expects.';
	end if;

	-- Already here: the event, or any of its matches (8-Ball Mainstream's fixtures carry
	-- CueScore's team match ids)
	select c.id, c.name into v_have from public.tbl_competitions c where c.cuescore_id = v_id;
	if v_have.id is null then
		select c.id, c.name into v_have
		from public.tbl_fixtures f
		join public.tbl_stages s on s.id = f.stage_id
		join public.tbl_competitions c on c.id = s.competition_id
		where f.external_ref in (select m->>'id' from jsonb_array_elements(p_event->'matches') m)
		limit 1;
	end if;

	v_players := private.tdc_cuescore_players(p_event, p_choices);
	-- One of ours for two of theirs: as the owner answered, or asked
	v_clash := private.tdc_cuescore_clashes(v_players, coalesce(p_event->'answers', '{}'::jsonb));
	v_players := v_clash->'players';
	perform private.tdc_cuescore_say('Players: ' || (select concat_ws(', ',
		nullif(count(*) filter (where p->>'state' = 'linked'), 0) || ' linked',
		nullif(count(*) filter (where p->>'state' = 'suggested'), 0) || ' suggested',
		nullif(count(*) filter (where p->>'state' = 'new'), 0) || ' new walk-ins') from jsonb_array_elements(v_players) p));
	perform private.tdc_cuescore_say(s) from jsonb_array_elements_text(v_clash->'said') s;
	-- Every question still open, the reader's (a player on two teams) and these: asked in the
	-- log, and nothing is built until each has an answer (UV, 19 Dec)
	v_asked := coalesce((select jsonb_agg(q) from jsonb_array_elements(coalesce(p_event->'questions', '[]'::jsonb)) q
		where q->>'answer' is null), '[]'::jsonb) || (v_clash->'questions');
	v_out := jsonb_build_object('players', v_players, 'problems', coalesce(p_event->'problems', '[]'::jsonb), 'questions', v_asked,
		'already', case when v_have.id is not null then jsonb_build_object('competition_id', v_have.id, 'name', v_have.name) end);
	if v_have.id is not null or jsonb_array_length(coalesce(p_event->'problems', '[]'::jsonb)) > 0 or p_event->>'format' is null
		or jsonb_array_length(v_asked) > 0 then
		if p_save then
			raise exception '%', case when v_have.id is not null then 'This event is already on our site: ' || v_have.name || '.'
				when jsonb_array_length(coalesce(p_event->'problems', '[]'::jsonb)) > 0 or p_event->>'format' is null then
					'This event cannot come in yet: ' || coalesce(p_event->'problems'->>0, 'its format is not one of ours')
				when jsonb_array_length(v_clash->'questions') > 0 then
					'One of our players is chosen for two CueScore players. Answer the question in the log first.'
				else 'This event cannot come in until the log''s question is answered: ' || (v_asked->0->>'line') end;
		end if;
		return v_out || jsonb_build_object('can_save', false);
	end if;
	if exists (select 1 from jsonb_array_elements(v_players) x where x->>'player_id' is not null
		group by x->>'player_id' having count(*) > 1) then
		raise exception 'TDC (Error): one of our players is still chosen for two CueScore players after the answers.';
	end if;

	if not p_save then
		begin
			v_report := private.tdc_cuescore_build(p_event, v_players);
			perform private.tdc_cuescore_say('Built, then undone: a preview keeps nothing');
			raise exception using errcode = 'TDCPV', message = 'The preview is rolled back.';
		exception
			when sqlstate 'TDCPV' then null;
			when others then v_error := sqlerrm;
		end;
		return v_out || jsonb_build_object('report', v_report, 'error', v_error, 'can_save', v_error is null);
	end if;

	v_report := private.tdc_cuescore_build(p_event, v_players);
	-- CueScore IDs the owner said are the same person: each linked to whom the first now is, so
	-- the next import finds them
	insert into public.tbl_cuescore_players (cuescore_id, player_id, name, linked_by)
	select o::bigint, c.player_id, p->>'name', (select auth.uid())
	from jsonb_array_elements(p_event->'players') p
	cross join jsonb_array_elements_text(coalesce(p->'also', '[]'::jsonb)) o
	join public.tbl_cuescore_players c on c.cuescore_id = (p->>'id')::bigint
	on conflict (cuescore_id) do update set player_id = excluded.player_id, name = excluded.name,
		linked_at = case when tbl_cuescore_players.player_id = excluded.player_id then tbl_cuescore_players.linked_at else now() end,
		linked_by = case when tbl_cuescore_players.player_id = excluded.player_id then tbl_cuescore_players.linked_by else excluded.linked_by end;
	insert into public.tbl_cuescore_imports (cuescore_id, competition_id, imported_by, event, players, report, raw)
	values (v_id, (v_report->>'competition_id')::uuid, p_user, p_event, v_players, v_report, p_raw);
	perform private.tdc_cuescore_say('Saved');
	return v_out || jsonb_build_object('report', v_report, 'saved', true, 'can_save', false);
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_cuescore_league(p_event jsonb, p_players jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_rules   jsonb := private.tdc_cuescore_rules(p_event);
	v_venue   uuid;
	v_league  uuid;
	v_season  uuid;
	v_p       jsonb;
	v_player  uuid;
	v_pl      jsonb := '{}'::jsonb;   -- CueScore player → ours
	v_new     jsonb := '[]'::jsonb;
	v_team    jsonb := '{}'::jsonb;   -- CueScore team → ours
	v_t       jsonb;
	v_tid     uuid;
	v_pid     text;
	v_r       public.tbl_league_season_entrants%rowtype;
	v_m       jsonb;
	v_fx      uuid;
	v_match   uuid;
	v_matches uuid[] := '{}';
	v_rows    jsonb[] := '{}';   -- each played night, for the writer
	v_made    jsonb;
	v_side    text;
	v_k       text;
	v_fr      jsonb;
	v_frame   public.tbl_frames%rowtype;
	v_want    uuid;
	v_have    uuid[];
	v_h       integer;
	v_a       integer;
	v_at      timestamptz;
	v_table   jsonb;
	v_bad     text[] := '{}';
	v_bf      boolean;
begin
	select id into v_venue from public.tbl_venues where slug = 'the-dive-club';
	v_league := public.tdc_create_league(p_event->>'name', v_rules, null);
	v_season := public.tdc_create_league_season(v_league, p_event->>'name', null,
		(p_event->>'starts_on')::date, (p_event->>'ends_on')::date);
	update public.tbl_competitions set cuescore_id = (p_event->>'cuescore_id')::bigint where id = v_season;

	-- The players, as in a tournament: ours as chosen, or a new walk-in with CueScore's names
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
		-- A second person the owner made (a - ID) is nobody on CueScore: not linked
		if (v_p->>'id')::bigint > 0 then
			insert into public.tbl_cuescore_players (cuescore_id, player_id, name, linked_by)
			values ((v_p->>'id')::bigint, v_player, v_p->>'name', (select auth.uid()))
			on conflict (cuescore_id) do update set player_id = excluded.player_id, name = excluded.name,
				linked_at = case when tbl_cuescore_players.player_id = excluded.player_id then tbl_cuescore_players.linked_at else now() end,
				linked_by = case when tbl_cuescore_players.player_id = excluded.player_id then tbl_cuescore_players.linked_by else excluded.linked_by end;
		end if;
	end loop;

	-- The teams and who plays for each. An account holder is added as the site adds one
	-- (tdc_add_league_entrant); a walk-in, which that refuses, is put on the team as a
	-- placeholder, as the league import of 8-Ball Mainstream did
	for v_t in select * from jsonb_array_elements(p_event->'teams') loop
		v_tid := public.tdc_create_team(v_season, v_t->>'name');
		v_team := v_team || jsonb_build_object(v_t->>'id', v_tid);
		for v_pid in select jsonb_array_elements_text(v_t->'players') loop
			v_player := (v_pl->>v_pid)::uuid;
			if v_player is null then
				raise exception 'TDC (Error): % plays for % but is not among the event''s players.', v_pid, v_t->>'name';
			end if;
			if exists (select 1 from public.tbl_players where id = v_player and user_id is not null) then
				perform public.tdc_add_league_entrant(v_season, v_player, v_tid, v_t->>'captain' = v_pid, 'active');
			else
				v_r := null;
				v_r.added_by := (select auth.uid());
				v_r.league_season_id := v_season;
				v_r.player_id := v_player;
				v_r.team_id := v_tid;
				v_r.is_captain := v_t->>'captain' = v_pid;
				v_r.status := 'active';
				v_r.confirmed_at := now();
				perform private.tdc_put_league_entrant(v_r);
			end if;
		end loop;
	end loop;

	perform private.tdc_cuescore_say('Teams: ' || jsonb_array_length(p_event->'teams'));

	-- Every night on the schedule, in its round
	-- A team's round off (one side nobody) is no night, as in a team round robin (SABF Mens 2025)
	for v_m in select m from jsonb_array_elements(p_event->'matches') m
		where m->>'a' is not null and m->>'b' is not null
		order by (m->>'round')::integer, (m->>'no')::integer loop
		if v_team->>(v_m->>'a') is null or v_team->>(v_m->>'b') is null then
			raise exception 'TDC (Error): CueScore''s night % is between teams not in the league.', v_m->>'no';
		end if;
		v_at := nullif(v_m->>'at', '')::timestamptz;
		v_fx := public.tdc_add_league_fixture(v_season, greatest((v_m->>'round')::integer, 1),
			(v_team->>(v_m->>'a'))::uuid, (v_team->>(v_m->>'b'))::uuid, v_at);
		update public.tbl_fixtures set external_ref = v_m->>'id' where id = v_fx;
		continue when v_m->>'state' <> 'played';

		v_rows := v_rows || private.tdc_cuescore_team_row(v_m, v_fx, 'a', 'b', v_pl);
	end loop;

	-- Every night at once (private.tdc_cuescore_write), then checked against CueScore
	perform private.tdc_cuescore_say('Writing ' || cardinality(v_rows) || ' nights, '
		|| coalesce((select sum(jsonb_array_length(r->'frames')) from unnest(v_rows) r), 0) || ' frames');
	v_made := private.tdc_cuescore_write(to_jsonb(v_rows));
	v_matches := array(select (v_made->>(r->>'fixture'))::uuid from unnest(v_rows) r);
	v_bad := v_bad || private.tdc_cuescore_team_checks(to_jsonb(v_rows), v_made, 'night');
	if cardinality(v_bad) > 0 then
		raise exception 'TDC (Error): the import does not match CueScore: %.', array_to_string(v_bad[1:5], '; ');
	end if;

	perform private.tdc_cuescore_say('Checked against CueScore: every night, frame and player');
	perform public.tdc_update_league_season(v_season, p_is_listed => true);
	perform public.tdc_set_league_season_status(v_season, case when (p_event->>'finished')::boolean then 'finished' else 'running' end);

	-- Our table, by CueScore's team
	select coalesce(jsonb_object_agg(k.key, t->'stats'), '{}'::jsonb) into v_table
	from jsonb_array_elements(public.tdc_league_standings(v_season)->'teams') t
	join jsonb_each_text(v_team) k on k.value::uuid = (t->>'team_id')::uuid;

	return jsonb_build_object('competition_id', v_season, 'league_id', v_league, 'entries', v_team, 'players', v_pl,
		'new', v_new, 'matches', to_jsonb(v_matches), 'table', v_table);
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_cuescore_team_tournament(p_event jsonb, p_players jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
	v_rows    jsonb[] := '{}';   -- each played match, for the writer
	v_made    jsonb;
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
		-- A second person the owner made (a - ID) is nobody on CueScore: not linked
		if (v_p->>'id')::bigint > 0 then
			insert into public.tbl_cuescore_players (cuescore_id, player_id, name, linked_by)
			values ((v_p->>'id')::bigint, v_player, v_p->>'name', (select auth.uid()))
			on conflict (cuescore_id) do update set player_id = excluded.player_id, name = excluded.name,
				linked_at = case when tbl_cuescore_players.player_id = excluded.player_id then tbl_cuescore_players.linked_at else now() end,
				linked_by = case when tbl_cuescore_players.player_id = excluded.player_id then tbl_cuescore_players.linked_by else excluded.linked_by end;
		end if;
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

	perform private.tdc_cuescore_say('Teams: ' || jsonb_array_length(p_event->'teams'));
	perform public.tdc_generate_draw(v_comp);
	perform public.tdc_update_tournament(v_comp, p_status => 'in_progress');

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
		v_rows := v_rows || private.tdc_cuescore_team_row(v_m, v_f.id, v_hk, v_ak, v_pl);
	end loop;

	-- Every match at once (private.tdc_cuescore_write), then checked against CueScore: each one's
	-- frames, settled, and the draw's score, read once
	perform private.tdc_cuescore_say('Writing ' || cardinality(v_rows) || ' matches, '
		|| coalesce((select sum(jsonb_array_length(r->'frames')) from unnest(v_rows) r), 0) || ' frames');
	v_made := private.tdc_cuescore_write(to_jsonb(v_rows));
	v_matches := array(select (v_made->>(r->>'fixture'))::uuid from unnest(v_rows) r);
	v_bad := v_bad || private.tdc_cuescore_team_checks(to_jsonb(v_rows), v_made, 'match');
	v_bad := v_bad || array(
		select format('match %s does not have CueScore''s score %s', r->>'no', r->>'said')
		from unnest(v_rows) r
		left join public.tdc_tournament_draw(v_comp) d on d.fixture_id = (r->>'fixture')::uuid
		where (d.home_frames, d.away_frames) is distinct from ((r->'score'->>'home')::integer, (r->'score'->>'away')::integer));
	if exists (select 1 from public.tbl_fixtures f where f.stage_id = v_stage and f.bracket = 'group' and f.id <> all (v_used)
		and f.home_entry_id is not null and f.away_entry_id is not null) then
		v_bad := v_bad || 'our draw has matches CueScore''s does not'::text;
	end if;
	if cardinality(v_bad) > 0 then
		raise exception 'TDC (Error): the import does not match CueScore: %.', array_to_string(v_bad[1:5], '; ');
	end if;
	perform private.tdc_cuescore_say('Checked against CueScore: every match, frame and player');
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
$function$;
