-- CueScore import (docs/design/cuescore.md, UV 18 Dec): the owner pastes a CueScore event's
-- link on /staff/import/, sees it in our format, and saves it as one of our competitions.
--
-- The edge function cuescore-import fetches CueScore and reads it (cuescore.ts); this builds
-- it, through our own tdc_ functions, acting as the owner who asked. A preview builds it the
-- same way and then rolls it back, so what the preview shows is what Save makes, and a
-- preview that went through is a Save that will. All or nothing: anything that cannot be
-- made raises, and nothing is kept.

-- ─── Where an imported thing came from ───

-- A competition's CueScore event, once: the same event cannot come in twice
alter table public.tbl_competitions add column cuescore_id bigint
	constraint tbl_competitions_cuescore_id_check check (cuescore_id > 0);
create unique index tbl_competitions_cuescore_id_key on public.tbl_competitions (cuescore_id)
	where cuescore_id is not null;

-- A CueScore player, one of ours. One of ours may be several of CueScore's: CueScore has
-- duplicates (Jason Govender is two). In private.tdc_merge_players
create table public.tbl_cuescore_players (
	cuescore_id bigint primary key
		constraint tbl_cuescore_players_cuescore_id_check check (cuescore_id > 0),
	player_id   uuid not null references public.tbl_players (id) on delete cascade,
	name        text not null
		constraint tbl_cuescore_players_name_check check (char_length(name) between 1 and 200),
	linked_at   timestamptz not null default now(),
	linked_by   uuid references auth.users (id) on delete set null
);
create index tbl_cuescore_players_player_id_idx on public.tbl_cuescore_players (player_id);
alter table public.tbl_cuescore_players enable row level security;
-- Read and written by the import's functions only
revoke all on public.tbl_cuescore_players from public, anon, authenticated;

-- Each import, with what CueScore sent (gzipped JSON: its API is beta, "use at your own
-- risk", so what we read is kept to check against), what we read it as, and what was made
create table public.tbl_cuescore_imports (
	id             uuid primary key default private.tdc_new_id(),
	cuescore_id    bigint not null,
	competition_id uuid references public.tbl_competitions (id) on delete set null,
	imported_by    uuid references auth.users (id) on delete set null,
	imported_at    timestamptz not null default now(),
	event          jsonb not null,
	players        jsonb not null,
	report         jsonb not null,
	raw            bytea
);
create index tbl_cuescore_imports_cuescore_id_idx on public.tbl_cuescore_imports (cuescore_id);
create index tbl_cuescore_imports_competition_id_idx on public.tbl_cuescore_imports (competition_id);
alter table public.tbl_cuescore_imports enable row level security;
revoke all on public.tbl_cuescore_imports from public, anon, authenticated;

-- ─── Who each CueScore player is here ───

-- Each of the event's players: linked (their CueScore id is one of ours already), suggested
-- (exactly one of ours has the same name; never linked on a name without the owner seeing
-- it) or new (a walk-in made on Save). p_choices is the owner's: CueScore id → our player's
-- id, or null for a new walk-in. A pro's walk-in (tbl_pro_links) is never suggested
create function private.tdc_cuescore_players(p_event jsonb, p_choices jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_p      jsonb;
	v_cs     bigint;
	v_linked uuid;
	v_sugg   uuid;
	v_n      integer;
	v_chosen uuid;
	v_state  text;
	v_out    jsonb := '[]'::jsonb;
	v_name   text;
begin
	for v_p in select * from jsonb_array_elements(coalesce(p_event->'players', '[]'::jsonb)) loop
		v_cs := (v_p->>'id')::bigint;
		v_name := lower(regexp_replace(trim(v_p->>'name'), '\s+', ' ', 'g'));
		select c.player_id into v_linked from public.tbl_cuescore_players c where c.cuescore_id = v_cs;
		select min(p.id::text)::uuid, count(*) into v_sugg, v_n
		from public.tbl_players p
		where (lower(regexp_replace(trim(p.display_name), '\s+', ' ', 'g')) = v_name
				or lower(trim(coalesce(p.first_name, '')) || ' ' || trim(coalesce(p.last_name, ''))) = v_name)
			and not exists (select 1 from public.tbl_pro_links l where l.kind = 'player' and l.local_id = p.id);
		if v_n <> 1 then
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

	if exists (
		select 1 from jsonb_array_elements(v_out) x
		where x->>'player_id' is not null
		group by x->>'player_id' having count(*) > 1
	) then
		raise exception 'One of our players is chosen for two CueScore players. Each of ours can be one of theirs in an event.';
	end if;
	return v_out;
end;
$$;
revoke execute on function private.tdc_cuescore_players(jsonb, jsonb) from public, anon, authenticated;

-- ─── The ruleset an imported event is played under ───

create function private.tdc_cuescore_rules(p_event jsonb, p_target integer default null)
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
		'track_breaks', p_event->>'format' = 'team_league',
		'break_determination', case
			when p_event->>'format' = 'team_league' then 'lag_each_frame'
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

-- ─── A tournament: a round robin, groups then knockout, a knockout ───

-- One CueScore match's result on our fixture f (home is CueScore's side A unless p_flip):
-- played, a match with the director's final score from CueScore; a walkover or a bye, the
-- director's award; void or still to play, nothing. Returns the match made, if one was
create function private.tdc_cuescore_result(p_fixture uuid, p_m jsonb, p_entry jsonb, p_flip boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_home  uuid := p_entry->>(case when p_flip then p_m->>'b' else p_m->>'a' end);
	v_away  uuid := p_entry->>(case when p_flip then p_m->>'a' else p_m->>'b' end);
	v_win   uuid;
	v_match uuid;
	v_at    timestamptz := nullif(p_m->>'at', '')::timestamptz;
begin
	if p_m->>'state' = 'played' then
		v_match := public.tdc_create_fixture_match(p_fixture);
		perform public.tdc_set_match_override(v_match,
			(case when p_flip then p_m->>'sb' else p_m->>'sa' end)::integer,
			(case when p_flip then p_m->>'sa' else p_m->>'sb' end)::integer,
			'From CueScore', 'final');
		-- When it was played, not when it came in
		update public.tbl_matches
		set scheduled_at = coalesce(v_at, scheduled_at), started_at = coalesce(v_at, started_at),
			ended_at = coalesce(v_at, ended_at)
		where id = v_match;
		return v_match;
	end if;
	if p_m->>'state' = 'award' and p_m->>'winner' is not null then
		v_win := p_entry->>(p_m->>(p_m->>'winner'));
		perform public.tdc_set_fixture(p_fixture, p_advanced_entrant_id => v_win,
			p_advance_reason => case when v_home is null or v_away is null then 'bye' else 'walkover' end);
	end if;
	return null;
end;
$$;
revoke execute on function private.tdc_cuescore_result(uuid, jsonb, jsonb, boolean) from public, anon, authenticated;

-- The knockout: CueScore's bracket laid on the draw we generated, from each final back
-- through the matches that fed it. A place is CueScore's match whose feeders are the same
-- kind (a winner, a loser) as ours; of two winners, the one whose player is CueScore's side
-- A is our home. Any place that does not match means CueScore's bracket is not laid out as
-- ours, and the import stops (the preview says so). Returns fixture → { no, flip }
create function private.tdc_cuescore_bracket(p_stage uuid, p_ko jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_by    jsonb := '{}'::jsonb;   -- CueScore's match number → the match
	v_m     jsonb;
	v_map   jsonb := '{}'::jsonb;
	v_qf    uuid[] := '{}';
	v_qm    integer[] := '{}';
	v_f     public.tbl_fixtures%rowtype;
	v_no    integer;
	v_feed  jsonb;                  -- CueScore's feeders of v_no: [{type, no}]
	v_ours  jsonb;                  -- ours: [{side, type, ref}]
	v_h     jsonb;
	v_a     jsonb;
	v_x     jsonb;
	v_flip  boolean;
	v_root  record;
	v_n     integer;
	v_i     integer := 0;
	v_j     integer;
begin
	for v_m in select * from jsonb_array_elements(p_ko) loop
		v_by := v_by || jsonb_build_object(v_m->>'no', v_m);
	end loop;

	-- The finals: our places nothing comes from, CueScore's matches that lead nowhere, a
	-- bracket's with its own
	for v_root in
		select b.bracket,
			array(select f.id from public.tbl_fixtures f
				where f.stage_id = p_stage and f.bracket = b.bracket
					and not exists (select 1 from public.tbl_fixtures x where x.stage_id = p_stage
						and (x.home_source_ref = f.id or x.away_source_ref = f.id))) as ours,
			array(select (m->>'no')::integer from jsonb_array_elements(p_ko) m
				where (case when m->>'bracket' = 'third_place' then 'third_place' when m->>'bracket' = 'losers' then 'losers' else 'main' end) = b.bracket
					and m->>'next_w' is null and m->>'next_l' is null) as theirs
		from (values ('main'), ('third_place'), ('losers')) b(bracket)
	loop
		if coalesce(array_length(v_root.ours, 1), 0) <> coalesce(array_length(v_root.theirs, 1), 0)
			or coalesce(array_length(v_root.ours, 1), 0) > 1 then
			raise exception 'CueScore''s bracket ends differently from ours (% %), so it cannot come in yet.',
				coalesce(array_length(v_root.theirs, 1), 0), case when v_root.bracket = 'main' then 'finals' else v_root.bracket || ' finals' end;
		end if;
		if array_length(v_root.ours, 1) = 1 then
			v_qf := v_qf || v_root.ours[1];
			v_qm := v_qm || v_root.theirs[1];
		end if;
	end loop;

	while v_i < coalesce(array_length(v_qf, 1), 0) loop
		v_i := v_i + 1;
		select * into v_f from public.tbl_fixtures where id = v_qf[v_i];
		v_no := v_qm[v_i];
		v_m := v_by->(v_no::text);
		-- Reached again (a winners' match feeds the next round and its loser the losers'
		-- bracket): it must be the same match both ways
		if v_map ? v_f.id::text then
			if (v_map->v_f.id::text->>'no')::integer <> v_no then
				raise exception 'CueScore''s bracket is not wired as ours at match %, so it cannot come in yet.', v_no;
			end if;
			continue;
		end if;
		if v_m is null or exists (select 1 from jsonb_each(v_map) e where (e.value->>'no')::integer = v_no) then
			raise exception 'CueScore''s bracket is not wired as ours at match %, so it cannot come in yet.', v_no;
		end if;

		-- CueScore's feeders, and ours, each with the bracket it comes from: of two of the same
		-- kind and bracket, CueScore's lower match number is our higher place (lower position)
		select coalesce(jsonb_agg(jsonb_build_object('type', case when (x->>'next_w')::integer = v_no then 'winner_of' else 'loser_of' end,
				'no', (x->>'no')::integer, 'bracket', case when x->>'bracket' = 'losers' then 'losers' else 'main' end)
				order by (x->>'no')::integer), '[]'::jsonb)
		into v_feed
		from jsonb_array_elements(p_ko) x
		where (x->>'next_w')::integer = v_no or (x->>'next_l')::integer = v_no;
		select coalesce(jsonb_agg(o order by o->>'type', o->>'bracket', (o->>'position')::integer), '[]'::jsonb) into v_ours
		from (
			select jsonb_build_object('side', s.side, 'type', s.type, 'ref', s.ref,
				'bracket', case when x.bracket = 'losers' then 'losers' else 'main' end, 'position', x.position) as o
			from (values ('home', v_f.home_source_type, v_f.home_source_ref), ('away', v_f.away_source_type, v_f.away_source_ref)) s(side, type, ref)
			join public.tbl_fixtures x on x.id = s.ref
			where s.type in ('winner_of', 'loser_of')
		) q;
		select coalesce(jsonb_agg(o order by o->>'type', o->>'bracket', (o->>'no')::integer), '[]'::jsonb) into v_feed
		from jsonb_array_elements(v_feed) o;
		if jsonb_array_length(v_ours) <> jsonb_array_length(v_feed)
			or exists (select 1 from generate_series(0, jsonb_array_length(v_ours) - 1) i
				where v_ours->i->>'type' <> v_feed->i->>'type' or v_ours->i->>'bracket' <> v_feed->i->>'bracket') then
			raise exception 'CueScore''s match % is not fed as our draw''s place is (round %, %), so its bracket cannot come in yet.',
				v_no, v_f.round, v_f.bracket;
		end if;

		-- CueScore's side A is our away where our home's feeder gave CueScore's B
		v_flip := false;
		for v_j in 0 .. jsonb_array_length(v_ours) - 1 loop
			v_x := v_ours->v_j;
			v_h := v_feed->v_j;
			v_qf := v_qf || (v_x->>'ref')::uuid;
			v_qm := v_qm || (v_h->>'no')::integer;
			if v_m->>(case when v_x->>'side' = 'home' then 'b' else 'a' end) is not null
				and private.tdc_cuescore_gave(v_by->(v_h->>'no'), v_h->>'type') = v_m->>(case when v_x->>'side' = 'home' then 'b' else 'a' end) then
				v_flip := true;
			end if;
		end loop;
		v_map := v_map || jsonb_build_object(v_f.id::text, jsonb_build_object('no', v_no, 'flip', v_flip));
	end loop;

	select count(*) into v_n from public.tbl_fixtures where stage_id = p_stage and bracket <> 'group';
	if v_n <> jsonb_array_length(p_ko) or (select count(*) from jsonb_object_keys(v_map)) <> v_n then
		raise exception 'CueScore''s bracket has % matches and ours % places, so it cannot come in yet.', jsonb_array_length(p_ko), v_n;
	end if;
	return v_map;
end;
$$;
revoke execute on function private.tdc_cuescore_bracket(uuid, jsonb) from public, anon, authenticated;

-- The player a CueScore match gave the next: its winner, or its loser. Null if not known
create function private.tdc_cuescore_gave(p_m jsonb, p_type text)
returns text
language sql
immutable
set search_path = ''
as $$
	select case
		when p_m->>'winner' is null then null
		when p_type = 'winner_of' then p_m->>(p_m->>'winner')
		else p_m->>(case when p_m->>'winner' = 'a' then 'b' else 'a' end) end;
$$;
revoke execute on function private.tdc_cuescore_gave(jsonb, text) from public, anon, authenticated;

create function private.tdc_cuescore_tournament(p_event jsonb, p_players jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_format text := p_event->>'format';
	v_comp   uuid;
	v_stage  uuid;
	v_venue  uuid;
	v_p      jsonb;
	v_player uuid;
	v_new    jsonb := '[]'::jsonb;
	v_entry  jsonb := '{}'::jsonb;  -- CueScore player id → our entry
	v_e      uuid;
	v_m      jsonb;
	v_f      record;
	v_used   uuid[] := '{}';
	v_home   uuid;
	v_away   uuid;
	v_flip   boolean;
	v_ko     jsonb;
	v_map    jsonb;
	v_x      record;
	v_quals  uuid[];
	v_size   integer;
	v_rules  jsonb := private.tdc_cuescore_rules(p_event);
	v_made   integer := 0;
	v_matches uuid[] := '{}';
	v_mid    uuid;
begin
	select id into v_venue from public.tbl_venues where slug = 'the-dive-club';

	v_comp := public.tdc_create_tournament(
		p_name => p_event->>'name',
		p_rules => v_rules,
		p_format => case when v_format in ('round_robin', 'groups_knockout', 'single_elimination', 'double_elimination') then v_format end,
		p_starts_at => (p_event->>'starts_on')::date::timestamptz,
		p_entry_mode => 'td_only',
		p_progression => 'manual',
		p_create_matches => 'manual',
		p_third_place => coalesce((p_event->>'third_place')::boolean, false),
		p_is_listed => true);
	update public.tbl_competitions
	set cuescore_id = (p_event->>'cuescore_id')::bigint,
		ends_on = coalesce((p_event->>'ends_on')::date, ends_on)
	where id = v_comp;
	v_stage := private.tdc_tournament_stage(v_comp);

	if v_format in ('round_robin', 'groups_knockout') or (p_event->>'grand_final_reset')::boolean then
		perform public.tdc_set_format_options(v_comp, jsonb_strip_nulls(jsonb_build_object(
			'meetings', case when (p_event->>'meetings')::integer > 1 then (p_event->>'meetings')::integer end,
			'groups', case when v_format = 'groups_knockout' then (p_event->>'groups')::integer end,
			'through', case when v_format = 'groups_knockout' then (p_event->>'through')::integer end,
			'grand_final_reset', case when (p_event->>'grand_final_reset')::boolean then true end)));
	end if;

	-- The players: ours as chosen, or a new walk-in with CueScore's names, made as the site
	-- makes one (tdc_create_walk_in, at The Dive Club), each entered and confirmed
	for v_p in select * from jsonb_array_elements(p_players) loop
		v_player := nullif(v_p->>'player_id', '')::uuid;
		if v_player is null then
			v_player := public.tdc_create_walk_in(v_venue,
				coalesce(nullif(trim(concat_ws(' ', v_p->>'first', v_p->>'last')), ''), v_p->>'name'),
				nullif(v_p->>'first', ''), nullif(v_p->>'last', ''));
			v_new := v_new || jsonb_build_array(jsonb_build_object('cuescore_id', v_p->>'id', 'player_id', v_player,
				'name', (select display_name from public.tbl_players where id = v_player)));
		end if;
		v_e := public.tdc_add_entrant(v_comp, v_player, 'confirmed');
		v_entry := v_entry || jsonb_build_object(v_p->>'id', v_e);
		insert into public.tbl_cuescore_players (cuescore_id, player_id, name, linked_by)
		values ((v_p->>'id')::bigint, v_player, v_p->>'name', (select auth.uid()))
		on conflict (cuescore_id) do update set player_id = excluded.player_id, name = excluded.name,
			linked_at = case when tbl_cuescore_players.player_id = excluded.player_id then tbl_cuescore_players.linked_at else now() end,
			linked_by = case when tbl_cuescore_players.player_id = excluded.player_id then tbl_cuescore_players.linked_by else excluded.linked_by end;
	end loop;

	-- The table: groups as CueScore drew them (seeded so our snake gives the same groups), each
	-- match on the fixture of the same two players, in the order they met
	if v_format in ('round_robin', 'groups_knockout') then
		if v_format = 'groups_knockout' then
			perform public.tdc_set_seeds(v_comp, array(
				select (v_entry->>(s.value #>> '{}'))::uuid from jsonb_array_elements(p_event->'seeds') with ordinality s(value, ord) order by s.ord));
		end if;
		perform public.tdc_generate_draw(v_comp);
		for v_m in
			select m from jsonb_array_elements(p_event->'matches') m
			where m->>'bracket' in ('group', 'league') and m->>'a' is not null and m->>'b' is not null
			order by (m->>'no')::integer
		loop
			v_home := v_entry->>(v_m->>'a');
			v_away := v_entry->>(v_m->>'b');
			select f.id, f.home_entry_id = v_away as flip into v_f
			from public.tbl_fixtures f
			where f.stage_id = v_stage and f.bracket = 'group'
				and f.pool = coalesce((v_m->>'group')::integer, 1)
				and ((f.home_entry_id = v_home and f.away_entry_id = v_away) or (f.home_entry_id = v_away and f.away_entry_id = v_home))
				and f.id <> all (v_used)
			order by f.round, f.position
			limit 1;
			if v_f.id is null then
				raise exception 'CueScore''s match % (group %) has no place in our draw, so the groups cannot come in.',
					v_m->>'no', coalesce(v_m->>'group', '1');
			end if;
			v_used := v_used || v_f.id;
			update public.tbl_fixtures set external_ref = v_m->>'id' where id = v_f.id;
			v_mid := private.tdc_cuescore_result(v_f.id, v_m, v_entry, v_f.flip);
			if v_mid is not null then
				v_matches := v_matches || v_mid;
			end if;
		end loop;
		if exists (select 1 from public.tbl_fixtures f where f.stage_id = v_stage and f.bracket = 'group' and f.id <> all (v_used)
			and f.home_entry_id is not null and f.away_entry_id is not null) then
			raise exception 'Our draw has matches CueScore''s groups do not, so they cannot come in.';
		end if;
	end if;

	-- The knockout: our draw of the same size, CueScore's bracket laid on it
	select coalesce(jsonb_agg(m order by (m->>'no')::integer), '[]'::jsonb) into v_ko
	from jsonb_array_elements(p_event->'matches') m where m->>'bracket' in ('main', 'losers', 'third_place');
	if jsonb_array_length(v_ko) > 0 then
		select count(*) * 2 into v_size from jsonb_array_elements(v_ko) m
		where m->>'bracket' = 'main' and not exists (select 1 from jsonb_array_elements(v_ko) x
			where x->>'next_w' = m->>'no' or x->>'next_l' = m->>'no');
		if v_format = 'groups_knockout' then
			select array_agg(distinct (v_entry->>(x.id))::uuid) into v_quals
			from jsonb_array_elements(v_ko) m
			cross join lateral (values (m->>'a'), (m->>'b')) x(id)
			where x.id is not null and m->>'bracket' = 'main' and not exists (select 1 from jsonb_array_elements(v_ko) y
				where y->>'next_w' = m->>'no' or y->>'next_l' = m->>'no');
			perform public.tdc_make_knockout(v_comp, v_quals);
		else
			perform public.tdc_generate_draw(v_comp, p_empty => true, p_size => v_size);
		end if;
		v_map := private.tdc_cuescore_bracket(v_stage, v_ko);
		-- Every place as CueScore had it, then each result, in the order they were played
		update public.tbl_fixtures f
		set home_entry_id = (v_entry->>(m->>(case when (x.value->>'flip')::boolean then 'b' else 'a' end)))::uuid,
			away_entry_id = (v_entry->>(m->>(case when (x.value->>'flip')::boolean then 'a' else 'b' end)))::uuid,
			advanced_entry_id = null, advance_reason = null, match_id = null,
			external_ref = m->>'id'
		from jsonb_each(v_map) x
		cross join lateral (select y as m from jsonb_array_elements(v_ko) y where (y->>'no')::integer = (x.value->>'no')::integer) mm
		where f.id = x.key::uuid;
		for v_x in
			select x.key::uuid as fixture, (x.value->>'flip')::boolean as flip, mm.m
			from jsonb_each(v_map) x
			cross join lateral (select y as m from jsonb_array_elements(v_ko) y where (y->>'no')::integer = (x.value->>'no')::integer) mm
			join public.tbl_fixtures f on f.id = x.key::uuid
			order by case f.bracket when 'main' then 1 when 'losers' then 1 else 2 end, f.round, f.bracket, f.position
		loop
			v_mid := private.tdc_cuescore_result(v_x.fixture, v_x.m, v_entry, v_x.flip);
			if v_mid is not null then
				v_matches := v_matches || v_mid;
			end if;
		end loop;
		-- A round raced to a different number from the event's has it as its own rule
		for v_x in
			select f.bracket, f.round, mode() within group (order by (m->>'race_to')::integer) as race
			from jsonb_each(v_map) x
			join public.tbl_fixtures f on f.id = x.key::uuid
			cross join lateral (select y as m from jsonb_array_elements(v_ko) y where (y->>'no')::integer = (x.value->>'no')::integer) mm
			where m->>'race_to' is not null
			group by f.bracket, f.round
		loop
			if v_x.race is distinct from (p_event->'win'->>'target')::integer and p_event->'win'->>'type' = 'race_to' then
				perform public.tdc_set_round_rules(v_comp, v_x.round, private.tdc_cuescore_rules(p_event, v_x.race), v_x.bracket, false, false);
			end if;
		end loop;
	end if;

	return jsonb_build_object('competition_id', v_comp, 'entries', v_entry, 'new', v_new, 'matches', to_jsonb(v_matches));
end;
$$;
revoke execute on function private.tdc_cuescore_tournament(jsonb, jsonb) from public, anon, authenticated;

-- ─── Building one, and checking it against CueScore ───

-- Makes the event (as the owner the caller set), sets its status from its matches (finished
-- when every match is settled, never CueScore's word: UV, 18 Dec), takes back every
-- notification it made before any was pushed (an import tells nobody anything), and checks
-- every result against CueScore's. Returns what was made and our standings
create function private.tdc_cuescore_build(p_event jsonb, p_players jsonb)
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
begin
	if p_event->>'format' = 'team_league' then
		v_made := private.tdc_cuescore_league(p_event, p_players);
	else
		v_made := private.tdc_cuescore_tournament(p_event, p_players);
	end if;
	v_comp := (v_made->>'competition_id')::uuid;

	if p_event->>'format' <> 'team_league' then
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
	delete from public.tbl_notifications n
	where n.pushed_at is null
		and (n.competition_id = v_comp or n.tournament_id = v_comp
			or n.match_id in (select x.id from public.tbl_matches x where x.competition_id = v_comp or x.tournament_id = v_comp));
	get diagnostics v_gone = row_count;
	if exists (select 1 from public.tbl_notifications n
		where n.pushed_at is not null
			and (n.competition_id = v_comp or n.tournament_id = v_comp
				or n.match_id in (select x.id from public.tbl_matches x where x.competition_id = v_comp or x.tournament_id = v_comp))) then
		raise exception 'TDC (Error): a notification from the import was pushed before it could be taken back.';
	end if;

	return (v_made - 'table') || jsonb_build_object('table', v_table, 'notifications_removed', v_gone);
end;
$$;
revoke execute on function private.tdc_cuescore_build(jsonb, jsonb) from public, anon, authenticated;

-- ─── The one way in ───

-- Called by the edge function cuescore-import only, connected as the database's owner, for
-- the signed-in user it checked (p_user): never from the API. p_event is cuescore.ts's
-- reading of the event; p_choices the owner's players (CueScore id → our player, or null
-- for a new walk-in), null for the first preview. A preview builds it and rolls it back;
-- Save builds it and keeps it, with CueScore's raw answers (gzipped) beside it
create function public.tdc_cuescore_import(p_user uuid, p_event jsonb, p_choices jsonb, p_save boolean,
	p_raw bytea default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_id      bigint := (p_event->>'cuescore_id')::bigint;
	v_have    record;
	v_players jsonb;
	v_report  jsonb;
	v_error   text;
	v_out     jsonb;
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
	v_out := jsonb_build_object('players', v_players, 'problems', coalesce(p_event->'problems', '[]'::jsonb),
		'already', case when v_have.id is not null then jsonb_build_object('competition_id', v_have.id, 'name', v_have.name) end);
	if v_have.id is not null or jsonb_array_length(coalesce(p_event->'problems', '[]'::jsonb)) > 0 or p_event->>'format' is null then
		if p_save then
			raise exception '%', case when v_have.id is not null then 'This event is already on our site: ' || v_have.name || '.'
				else 'This event cannot come in yet: ' || coalesce(p_event->'problems'->>0, 'its format is not one of ours') end;
		end if;
		return v_out || jsonb_build_object('can_save', false);
	end if;

	if not p_save then
		begin
			v_report := private.tdc_cuescore_build(p_event, v_players);
			raise exception using errcode = 'TDCPV', message = 'The preview is rolled back.';
		exception
			when sqlstate 'TDCPV' then null;
			when others then v_error := sqlerrm;
		end;
		return v_out || jsonb_build_object('report', v_report, 'error', v_error, 'can_save', v_error is null);
	end if;

	v_report := private.tdc_cuescore_build(p_event, v_players);
	insert into public.tbl_cuescore_imports (cuescore_id, competition_id, imported_by, event, players, report, raw)
	values (v_id, (v_report->>'competition_id')::uuid, p_user, p_event, v_players, v_report, p_raw);
	return v_out || jsonb_build_object('report', v_report, 'saved', true, 'can_save', false);
end;
$$;
revoke execute on function public.tdc_cuescore_import(uuid, jsonb, jsonb, boolean, bytea) from public, anon, authenticated, service_role;

-- ─── A team league ───

-- A league and its season, its teams and their players, and every night on the schedule.
-- A night played is the captains' own path: each side's lineup (tdc_submit_lineup: who was
-- there, in CueScore's positions), each frame (tdc_record_frame: who won, who won the lag
-- and broke, a break and finish where the breaker won with a runout, a default where
-- CueScore gave the frame), and both signatures (tdc_submit_card). A reserve who came in
-- for a frame is set on that frame's seat directly: history keeps CueScore's own changes,
-- which the reserve rules (tdc_swap_frame_player) were not written for. Every frame's
-- players and every night's score are checked against CueScore's
create function private.tdc_cuescore_league(p_event jsonb, p_players jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
		insert into public.tbl_cuescore_players (cuescore_id, player_id, name, linked_by)
		values ((v_p->>'id')::bigint, v_player, v_p->>'name', (select auth.uid()))
		on conflict (cuescore_id) do update set player_id = excluded.player_id, name = excluded.name,
			linked_at = case when tbl_cuescore_players.player_id = excluded.player_id then tbl_cuescore_players.linked_at else now() end,
			linked_by = case when tbl_cuescore_players.player_id = excluded.player_id then tbl_cuescore_players.linked_by else excluded.linked_by end;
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

	-- Every night on the schedule, in its round
	for v_m in select m from jsonb_array_elements(p_event->'matches') m order by (m->>'round')::integer, (m->>'no')::integer loop
		if v_team->>(v_m->>'a') is null or v_team->>(v_m->>'b') is null then
			raise exception 'TDC (Error): CueScore''s night % is between teams not in the league.', v_m->>'no';
		end if;
		v_at := nullif(v_m->>'at', '')::timestamptz;
		v_fx := public.tdc_add_league_fixture(v_season, greatest((v_m->>'round')::integer, 1),
			(v_team->>(v_m->>'a'))::uuid, (v_team->>(v_m->>'b'))::uuid, v_at);
		update public.tbl_fixtures set external_ref = v_m->>'id' where id = v_fx;
		continue when v_m->>'state' <> 'played';

		v_match := public.tdc_create_league_match(v_fx);
		v_matches := v_matches || v_match;
		foreach v_side in array array['home', 'away'] loop
			v_k := case v_side when 'home' then 'a' else 'b' end;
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
				raise exception 'TDC (Error): CueScore''s night % has frame % and ours does not.', v_m->>'no', v_fr->>'no';
			end if;
			-- Who played it, as CueScore has it
			foreach v_side in array array['home', 'away'] loop
				v_want := (v_pl->>(v_fr->>(case v_side when 'home' then 'a' else 'b' end)))::uuid;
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
			-- A break and finish: the winner won the lag, broke, and ran out (CueScore's runouts)
			v_bf := not (v_fr->>'award')::boolean and (v_fr->>'bf')::boolean and v_fr->>'lag' = v_fr->>'winner';
			perform public.tdc_record_frame(v_match, v_frame.frame_no,
				case when (v_fr->>'award')::boolean then
					jsonb_build_object('status', 'complete', 'result_event', 'default',
						'winner_side', case v_fr->>'winner' when 'a' then 'home' else 'away' end)
				else
					jsonb_build_object('status', 'complete',
						'winner_side', case v_fr->>'winner' when 'a' then 'home' else 'away' end,
						'result_event', case when v_bf then 'break_and_finish' else 'win' end)
					|| case when v_fr->>'lag' is not null
						then jsonb_build_object('break_side', case v_fr->>'lag' when 'a' then 'home' else 'away' end) else '{}'::jsonb end
					|| case when v_bf then jsonb_build_object('break_outcome', 'in') else '{}'::jsonb end
				end);
		end loop;
		perform public.tdc_submit_card(v_match, 'home');
		perform public.tdc_submit_card(v_match, 'away');
		update public.tbl_matches
		set scheduled_at = coalesce(v_at, scheduled_at), started_at = coalesce(v_at, started_at), ended_at = coalesce(v_at, ended_at)
		where id = v_match;

		-- As CueScore has it: the score, the end, and each frame's two players
		select count(*) filter (where winner_side = 'home'), count(*) filter (where winner_side = 'away') into v_h, v_a
		from public.tbl_frames where match_id = v_match and status = 'complete';
		if (v_h, v_a) is distinct from ((v_m->>'sa')::integer, (v_m->>'sb')::integer) then
			v_bad := v_bad || format('night %s came to %s–%s, CueScore %s–%s', v_m->>'no', v_h, v_a, v_m->>'sa', v_m->>'sb');
		end if;
		if (select status from public.tbl_matches where id = v_match) <> 'complete' then
			v_bad := v_bad || format('night %s is not complete after both signatures', v_m->>'no');
		end if;
		if exists (
			select 1 from jsonb_array_elements(v_m->'frames') fr
			join public.tbl_frames f on f.match_id = v_match and f.frame_no = (fr->>'no')::integer
			where f.winner_side is distinct from case fr->>'winner' when 'a' then 'home' else 'away' end
				or (select coalesce(array_agg(p.player_id), '{}') from public.tbl_frame_participants p where p.frame_id = f.id and p.side = 'home')
					is distinct from array_remove(array[(v_pl->>(fr->>'a'))::uuid], null)
				or (select coalesce(array_agg(p.player_id), '{}') from public.tbl_frame_participants p where p.frame_id = f.id and p.side = 'away')
					is distinct from array_remove(array[(v_pl->>(fr->>'b'))::uuid], null)) then
			v_bad := v_bad || format('night %s has a frame not as CueScore has it', v_m->>'no');
		end if;
	end loop;
	if cardinality(v_bad) > 0 then
		raise exception 'TDC (Error): the import does not match CueScore: %.', array_to_string(v_bad[1:5], '; ');
	end if;

	perform public.tdc_update_league_season(v_season, p_is_listed => true);
	perform public.tdc_set_league_season_status(v_season, case when (p_event->>'finished')::boolean then 'finished' else 'running' end);

	-- Our table, by CueScore's team
	select coalesce(jsonb_object_agg(k.key, t->'stats'), '{}'::jsonb) into v_table
	from jsonb_array_elements(public.tdc_league_standings(v_season)->'teams') t
	join jsonb_each_text(v_team) k on k.value::uuid = (t->>'team_id')::uuid;

	return jsonb_build_object('competition_id', v_season, 'league_id', v_league, 'entries', v_team, 'players', v_pl,
		'new', v_new, 'matches', to_jsonb(v_matches), 'table', v_table);
end;
$$;
revoke execute on function private.tdc_cuescore_league(jsonb, jsonb) from public, anon, authenticated;

-- ─── A walk-in merge keeps their CueScore players ───

-- private.tdc_merge_players as 20261215070000_merge_keeps_picture made it, with one line: the
-- account record's CueScore players move to the walk-in kept. Copied from a freshly reset
-- database and diffed (CLAUDE.md §9)
CREATE OR REPLACE FUNCTION private.tdc_merge_players(p_keep_id uuid, p_remove_id uuid, p_user_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_keep   public.tbl_players%rowtype;
	v_remove public.tbl_players%rowtype;
	v_keep_solo   uuid;
	v_remove_solo uuid;
begin
	select * into v_keep   from public.tbl_players where id = p_keep_id   for update;
	select * into v_remove from public.tbl_players where id = p_remove_id for update;

	if v_keep.id is null or v_remove.id is null then
		raise exception 'TDC (Error): player record not found.';
	end if;
	if v_keep.id = v_remove.id then
		raise exception 'TDC (Error): cannot join a player record with itself.';
	end if;
	if v_keep.user_id is not null then
		raise exception 'That record is already linked to an account.';
	end if;
	if v_keep.player_type not in ('walk_in', 'guest') then
		raise exception 'TDC (Error): only walk-in or guest records can be linked to an account.';
	end if;
	if v_remove.user_id is distinct from p_user_id then
		raise exception 'TDC (Error): the account does not match the selected player.';
	end if;

	-- Two different SA IDs can't be joined automatically. (The same SA ID can't be on two records.)
	if exists (select 1 from public.tbl_player_identifiers where player_id = p_keep_id   and kind = 'sa_id')
	   and exists (select 1 from public.tbl_player_identifiers where player_id = p_remove_id and kind = 'sa_id') then
		raise exception 'Both records have an SA ID on file. Please ask an owner or admin to resolve this.';
	end if;

	-- If the two records ever faced each other, joining them would make a match
	-- or a frame have the same player on both sides. Say so plainly rather than
	-- letting a check constraint fail with something nobody can act on.
	if exists (
		select 1 from public.tbl_matches
		where (home_player_id = p_keep_id   and away_player_id = p_remove_id)
		   or (home_player_id = p_remove_id and away_player_id = p_keep_id)
	) then
		raise exception 'These two records are recorded as having played against each other. Please ask an owner or admin to resolve this.';
	end if;

	if exists (
		select 1
		from public.tbl_frame_participants a
		join public.tbl_frame_participants b on b.frame_id = a.frame_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) then
		raise exception 'These two records are recorded as having played in the same frame. Please ask an owner or admin to resolve this.';
	end if;

	-- Doubles (20261119124608): two seats of one match, partners or
	-- opponents, before any frame is played. Joined, one player would hold
	-- two seats.
	if exists (
		select 1
		from public.tbl_match_side_players a
		join public.tbl_match_side_players b on b.match_id = a.match_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) then
		raise exception 'These two records are both in the same match. Please ask an owner or admin to resolve this.';
	end if;

	if exists (
		select 1
		from public.tbl_league_season_entrants a
		join public.tbl_league_season_entrants b on b.league_season_id = a.league_season_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) then
		raise exception 'These two records are both entered in the same league season. Please ask an owner or admin to resolve this.';
	end if;

	-- Competitions (20261203083444). A player has one place in a competition
	-- and is in one of its entries at most, so two records in the same
	-- competition cannot become one player: by their places in it, or by
	-- being in two of its entries (two solo entries, or one alone and one in
	-- a pair or team).
	if exists (
		select 1
		from public.tbl_members a
		join public.tbl_members b on b.competition_id = a.competition_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) or exists (
		select 1
		from public.tbl_members a
		join public.tbl_entries ea on ea.entity_id = a.entity_id
		join public.tbl_entries eb on eb.competition_id = ea.competition_id
		join public.tbl_members b on b.entity_id = eb.entity_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) then
		raise exception 'These two records are both entered in the same competition. Please ask an owner or admin to resolve this.';
	end if;

	-- Two seats of one pair or team: joined, one player would hold both.
	if exists (
		select 1
		from public.tbl_members a
		join public.tbl_members b on b.entity_id = a.entity_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) then
		raise exception 'These two records are in the same team or pair. Please ask an owner or admin to resolve this.';
	end if;

	-- The two sides of one match (20261203083448), whatever kind of side,
	-- before any frame is played: the entity form of the doubles guard above.
	if exists (
		select 1
		from public.tbl_matches m
		join public.tbl_members a on a.entity_id in (m.home_entity_id, m.away_entity_id)
		join public.tbl_members b on b.entity_id in (m.home_entity_id, m.away_entity_id)
			and b.entity_id <> a.entity_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) then
		raise exception 'These two records are both in the same match. Please ask an owner or admin to resolve this.';
	end if;

	-- ── Move everything that points at the signup record onto the walk-in record ──
	update public.tbl_player_identifiers set player_id = p_keep_id where player_id = p_remove_id;
	-- Their CueScore players (CueScore import, 18 Dec)
	update public.tbl_cuescore_players set player_id = p_keep_id where player_id = p_remove_id;
	update public.tbl_players set guest_of_player_id = p_keep_id where guest_of_player_id = p_remove_id;

	-- Credits: the only time ledger rows may change owner. The switch is on for this transaction step only.
	perform set_config('tdc.ledger_merge', 'on', true);
	update public.tbl_credit_ledger set player_id = p_keep_id where player_id = p_remove_id;
	perform set_config('tdc.ledger_merge', 'off', true);

	-- Redeem codes keep a full history and refuse direct edits, so the same
	-- controlled-write switch the redeem and void functions use is needed here.
	perform set_config('tdc.redeem_write', 'on', true);
	update public.tbl_redeem_codes set redeemed_player_id = p_keep_id where redeemed_player_id = p_remove_id;
	perform set_config('tdc.redeem_write', 'off', true);

	-- Credit top-ups (20261124112328). Restrict on delete, so without this a claim by an
	-- account that had ever asked for credits would fail on deleting the signup record.
	-- The rows refuse direct edits, so the top-up functions' write switch is needed here.
	perform set_config('tdc.top_up_write', 'on', true);
	update public.tbl_credit_top_ups set player_id = p_keep_id where player_id = p_remove_id;
	perform set_config('tdc.top_up_write', 'off', true);

	-- The cart (20261124125407). Cascades on delete, so without this a claim would quietly
	-- empty the account's cart. A walk-in has no account and so no cart; if it somehow
	-- has a line for the same product, the account's stands (as the notification settings).
	delete from public.tbl_shop_cart_items k
	where k.player_id = p_keep_id
		and exists (select 1 from public.tbl_shop_cart_items r where r.player_id = p_remove_id and r.product_id = k.product_id);
	update public.tbl_shop_cart_items set player_id = p_keep_id where player_id = p_remove_id;

	-- Shop orders (20261124152509). Restrict on delete, so without this a claim by an account
	-- that had ever ordered would fail on deleting the signup record. The rows refuse direct
	-- edits, so the order functions' write switch is needed here. The ledger rows linked to
	-- them have already moved above.
	perform set_config('tdc.order_write', 'on', true);
	update public.tbl_shop_orders set player_id = p_keep_id where player_id = p_remove_id;
	perform set_config('tdc.order_write', 'off', true);

	-- Receipt emails (20261124170346). The switches cascade on delete, so without this a claim
	-- would turn every email back on; where both somehow have one for the same email, the
	-- account's stands (as the notification settings). The queue would vanish with the record.
	delete from public.tbl_email_prefs k
	where k.player_id = p_keep_id
		and exists (select 1 from public.tbl_email_prefs r where r.player_id = p_remove_id and r.kind = k.kind);
	update public.tbl_email_prefs set player_id = p_keep_id where player_id = p_remove_id;
	update public.tbl_shop_emails set player_id = p_keep_id where player_id = p_remove_id;

	-- Matches and frames. The match rows matter as much as the frames: a side of
	-- a match is a player id, and losing it would orphan a whole scorecard.
	-- The frame writes now pass the rank guard as well as the lock, so they go
	-- through the same unlock the delete path uses: a merge is bookkeeping,
	-- not somebody trying to change a score.
	perform set_config('tdc.card_unlock', 'on', true);
	update public.tbl_matches set home_player_id = p_keep_id where home_player_id = p_remove_id;
	update public.tbl_matches set away_player_id = p_keep_id where away_player_id = p_remove_id;
	-- Match referee (20261024162559). Set null on delete, so without this a
	-- claim would quietly forget who was refereeing.
	update public.tbl_matches set referee_player_id = p_keep_id where referee_player_id = p_remove_id;

	update public.tbl_frames set referee_player_id = p_keep_id where referee_player_id = p_remove_id;
	update public.tbl_frames set break_player_id   = p_keep_id where break_player_id   = p_remove_id;
	update public.tbl_frame_participants set player_id = p_keep_id where player_id = p_remove_id;
	-- Doubles seats (20261119124608), restrict on delete like the match's own columns.
	update public.tbl_match_side_players set player_id = p_keep_id where player_id = p_remove_id;
	perform set_config('tdc.card_unlock', 'off', true);

	-- Competitions. Both of these cascade on delete, so without them the
	-- signup record's tournament entries and official roles would vanish the
	-- moment it is deleted below — quietly, at the exact moment staff link
	-- the records. Plain updates, not upserts: both tables are unique per
	-- (tournament, player), so a record somehow in the same tournament twice
	-- fails loudly rather than losing one of them.
	update public.tbl_tournament_entrants set player_id = p_keep_id where player_id = p_remove_id;
	update public.tbl_competition_roles   set player_id = p_keep_id where player_id = p_remove_id;

	-- What this person has been told. Added 20261022100000.
	--
	-- Load-bearing, despite notifications needing an account: the record
	-- being *removed* here is the signup record — the one with the account,
	-- and therefore the only one that can have notifications. The walk-in
	-- record survives and inherits the login. Without this line, claiming a
	-- walk-in would silently wipe everything that account had been told.
	--
	-- The settings move too (20261024090641). They were left out on the
	-- grounds that p_keep_id is a walk-in and has none, but the settings that
	-- matter are the account's, on p_remove_id, and deleting that record took
	-- them with it: somebody who had turned league notifications off had them
	-- back on after a claim. If both somehow have a setting for a category,
	-- the account's wins (UV, 24 Oct: always the account's).
	update public.tbl_notifications set player_id = p_keep_id where player_id = p_remove_id;

	delete from public.tbl_notification_prefs k
	where k.player_id = p_keep_id
		and exists (select 1 from public.tbl_notification_prefs r
			where r.player_id = p_remove_id and r.category = k.category);
	update public.tbl_notification_prefs set player_id = p_keep_id where player_id = p_remove_id;

	-- League seasons (20261022180000). Unique per (season, player), so a record
	-- somehow entered twice fails loudly rather than losing one of the two —
	-- the same stance as the tournament entries above, with the friendly
	-- message the guards at the top give.
	update public.tbl_league_season_entrants set player_id = p_keep_id where player_id = p_remove_id;

	-- Tonight's squad and lineup (20261022230000, missing until 20261024090641).
	-- The squad cascades and the order is set null, so a claim used to take a
	-- league player out of every squad and leave their lineup positions empty.
	--
	-- A walk-in cannot be a league player, so it cannot be in either table
	-- through any function. If it somehow is, in a match where the account is
	-- too, the account's place stands and the walk-in's goes (UV, 24 Oct):
	-- its squad row is deleted and its positions emptied, which is what a
	-- captain clearing a position leaves. Matched on the match, not the side,
	-- so one person never ends up in one team's lineup and the other's squad.
	update public.tbl_league_match_order k
	set player_id = null
	where k.player_id = p_keep_id
		and (
			exists (select 1 from public.tbl_league_match_squad r where r.match_id = k.match_id and r.player_id = p_remove_id)
			or exists (select 1 from public.tbl_league_match_order r where r.match_id = k.match_id and r.player_id = p_remove_id)
		);
	delete from public.tbl_league_match_squad k
	where k.player_id = p_keep_id
		and (
			exists (select 1 from public.tbl_league_match_squad r where r.match_id = k.match_id and r.player_id = p_remove_id)
			or exists (select 1 from public.tbl_league_match_order r where r.match_id = k.match_id and r.player_id = p_remove_id)
		);
	update public.tbl_league_match_squad set player_id = p_keep_id where player_id = p_remove_id;
	update public.tbl_league_match_order set player_id = p_keep_id where player_id = p_remove_id;

	-- Added 20261022180000, found while reading this function for leagues.
	-- Neither table was here. tbl_match_events.player_id is ON DELETE RESTRICT,
	-- so a signup record that had ever submitted or answered a card made the
	-- delete below fail with a raw foreign-key error — loud, not lossy, but a
	-- walk-in claim would simply not go through. tbl_deleted_matches is set
	-- null (or restrict, for deleted_by), which would have forgotten who
	-- removed a match. Plain updates: neither table has a uniqueness rule on
	-- the player, so there is nothing to collide with.
	update public.tbl_match_events   set player_id = p_keep_id where player_id = p_remove_id;
	update public.tbl_deleted_matches set home_player_id = p_keep_id where home_player_id = p_remove_id;
	update public.tbl_deleted_matches set away_player_id = p_keep_id where away_player_id = p_remove_id;
	-- Doubles (20261119124608): arrays, so no foreign key would catch them.
	update public.tbl_deleted_matches set home_players = array_replace(home_players, p_remove_id, p_keep_id)
		where p_remove_id = any (home_players);
	update public.tbl_deleted_matches set away_players = array_replace(away_players, p_remove_id, p_keep_id)
		where p_remove_id = any (away_players);
	update public.tbl_deleted_matches set deleted_by     = p_keep_id where deleted_by     = p_remove_id;

	-- Who set a score by hand, and who changed a frame. Both "on delete set
	-- null", so these forget the person rather than blocking.
	update public.tbl_match_result_override set set_by = p_keep_id where set_by = p_remove_id;
	update public.tbl_frame_edit set edited_by_player_id = p_keep_id where edited_by_player_id = p_remove_id;

	-- Asking to join a team (20261105153021). Cascades on delete, so without
	-- this a claim would quietly take back every request the account made.
	-- Unique per (team, player): where both asked the same team, the
	-- account's request stands and the walk-in's goes.
	delete from public.tbl_team_join_requests k
	where k.player_id = p_keep_id
		and exists (select 1 from public.tbl_team_join_requests r
			where r.player_id = p_remove_id and r.team_id = k.team_id);
	update public.tbl_team_join_requests set player_id = p_keep_id where player_id = p_remove_id;

	-- Following (this migration). Cascades on delete, so without this a claim
	-- would quietly lose everyone following the walk-in or the account, and
	-- everyone the account follows. The two records following each other would
	-- become somebody following themselves, so that goes first; where both
	-- follow the same player, or the same player follows both, one row stands.
	delete from public.tbl_player_follows
	where (follower_id = p_remove_id and followed_id = p_keep_id)
		or (follower_id = p_keep_id and followed_id = p_remove_id);
	delete from public.tbl_player_follows k
	where k.follower_id = p_keep_id
		and exists (select 1 from public.tbl_player_follows r
			where r.follower_id = p_remove_id and r.followed_id = k.followed_id);
	update public.tbl_player_follows set follower_id = p_keep_id where follower_id = p_remove_id;
	delete from public.tbl_player_follows k
	where k.followed_id = p_keep_id
		and exists (select 1 from public.tbl_player_follows r
			where r.followed_id = p_remove_id and r.follower_id = k.follower_id);
	update public.tbl_player_follows set followed_id = p_keep_id where followed_id = p_remove_id;

	-- The events and clubs followed (20261212210505). They cascade on delete too. Only the
	-- account's record follows anything, but where both somehow follow the same one, one
	-- row stands.
	insert into public.tbl_series_follows (follower_id, series_id, created_at)
	select p_keep_id, f.series_id, f.created_at
	from public.tbl_series_follows f where f.follower_id = p_remove_id
	on conflict (follower_id, series_id) do nothing;
	delete from public.tbl_series_follows where follower_id = p_remove_id;
	insert into public.tbl_venue_follows (follower_id, venue_id, created_at)
	select p_keep_id, f.venue_id, f.created_at
	from public.tbl_venue_follows f where f.follower_id = p_remove_id
	on conflict (follower_id, venue_id) do nothing;
	delete from public.tbl_venue_follows where follower_id = p_remove_id;

	-- Devices (20261113164109). The account's record is the one with rows:
	-- a walk-in has no sign-in, so it never records one. Moved rather than
	-- left to the cascade, or a claim would lose the account's history of
	-- using the app. Where both somehow have the same device, the two are
	-- folded together.
	insert into public.tbl_player_devices (player_id, os, browser, installed, first_seen, last_seen, days_seen)
	select p_keep_id, d.os, d.browser, d.installed, d.first_seen, d.last_seen, d.days_seen
	from public.tbl_player_devices d where d.player_id = p_remove_id
	on conflict (player_id, os, browser, installed) do update
		set first_seen = least(public.tbl_player_devices.first_seen, excluded.first_seen),
			last_seen  = greatest(public.tbl_player_devices.last_seen, excluded.last_seen),
			days_seen  = public.tbl_player_devices.days_seen + excluded.days_seen;
	delete from public.tbl_player_devices where player_id = p_remove_id;

	-- Discrepancies accepted (20261117054351). Set null on delete, so without
	-- this a claim would forget who accepted; and a forgotten acceptor stops
	-- counting as the entry a later change overruled.
	update public.tbl_frame_change_accept set accepted_by_player_id = p_keep_id where accepted_by_player_id = p_remove_id;

	-- Connection requests (20261127134429). Both players cascade on delete.
	-- Any ask about either record as a walk-in is over: the walk-in is now an
	-- account (and the ask being answered is one of these). An ask to the
	-- account about some other walk-in moves with the account, as its
	-- notifications do.
	delete from public.tbl_player_connect_requests where walk_in_player_id in (p_keep_id, p_remove_id);
	update public.tbl_player_connect_requests set account_player_id = p_keep_id where account_player_id = p_remove_id;

	-- Entrant scorers (20261202). The player cascades on delete, so without
	-- this a claim would quietly stop the account scoring for the team it was
	-- linked to. A link the kept record already has is dropped, not doubled.
	delete from public.tbl_tournament_entrant_scorers s
	where s.player_id = p_remove_id
		and exists (
			select 1 from public.tbl_tournament_entrant_scorers k
			where k.entrant_id = s.entrant_id and k.player_id = p_keep_id
		);
	update public.tbl_tournament_entrant_scorers set player_id = p_keep_id where player_id = p_remove_id;

	-- Competitions (20261203083444, 20261203083448). The lasting solo entity:
	-- the walk-in's is kept and takes the account's entries and match sides,
	-- then the account's goes, with its member row (docs/design/competitions.md
	-- §9.3). Entries and matches do not cascade from an entity, so without
	-- this the delete below would fail. Where only the account's exists, it
	-- becomes the walk-in's. The guards above have made sure nothing collides.
	select id into v_keep_solo   from public.tbl_entities where solo_player_id = p_keep_id;
	select id into v_remove_solo from public.tbl_entities where solo_player_id = p_remove_id;

	if v_remove_solo is not null and v_keep_solo is null then
		update public.tbl_entities set solo_player_id = p_keep_id where id = v_remove_solo;
	elsif v_remove_solo is not null then
		update public.tbl_entries set entity_id = v_keep_solo where entity_id = v_remove_solo;
		perform set_config('tdc.card_unlock', 'on', true);
		update public.tbl_matches set home_entity_id = v_keep_solo where home_entity_id = v_remove_solo;
		update public.tbl_matches set away_entity_id = v_keep_solo where away_entity_id = v_remove_solo;
		perform set_config('tdc.card_unlock', 'off', true);
		update public.tbl_deleted_matches set home_entity_id = v_keep_solo where home_entity_id = v_remove_solo;
		update public.tbl_deleted_matches set away_entity_id = v_keep_solo where away_entity_id = v_remove_solo;
		delete from public.tbl_entities where id = v_remove_solo;
	end if;

	-- Every other place the account holds, in a team, a pair or a
	-- competition. Cascades on delete, so without this a claim would quietly
	-- take the account off its teams. Plain update: the guards above refuse
	-- anything it could collide with.
	update public.tbl_members set player_id = p_keep_id where player_id = p_remove_id;

	-- Asking to join a team, as tbl_team_join_requests above: where both
	-- asked the same team, the account's request stands.
	delete from public.tbl_entity_join_requests k
	where k.player_id = p_keep_id
		and exists (select 1 from public.tbl_entity_join_requests r
			where r.player_id = p_remove_id and r.entity_id = k.entity_id);
	update public.tbl_entity_join_requests set player_id = p_keep_id where player_id = p_remove_id;

	-- Coach and official requests (20261213110000). Only an account asks, so
	-- they are the account's; where both records hold one for a role, the
	-- account's stands. It cascades on delete: an approval would be lost.
	delete from public.tbl_role_requests k
	where k.player_id = p_keep_id
		and exists (select 1 from public.tbl_role_requests r
			where r.player_id = p_remove_id and r.role = k.role);
	update public.tbl_role_requests set player_id = p_keep_id where player_id = p_remove_id;

	-- Remove the signup record first, so its login link is free for the walk-in record.
	delete from public.tbl_players where id = p_remove_id;

	update public.tbl_players
	set user_id            = p_user_id,
		player_type        = 'member',
		guest_of_player_id = null,
		-- Keep the display name chosen at signup; names prefer what staff entered (they saw the ID).
		display_name       = case when v_remove.display_name = 'TDC (No Name)' then v_keep.display_name else v_remove.display_name end,
		first_name         = coalesce(v_keep.first_name, v_remove.first_name),
		last_name          = coalesce(v_keep.last_name,  v_remove.last_name),
		nationality        = coalesce(v_remove.nationality, v_keep.nationality),
		-- The account's picture, in the folder it was uploaded to (20261215070000)
		avatar_folder      = case when v_remove.avatar_path is null then v_keep.avatar_folder else split_part(v_remove.avatar_path, '/', 1)::uuid end,
		avatar_path        = coalesce(v_remove.avatar_path, v_keep.avatar_path)
	where id = p_keep_id;

	return p_keep_id;
end;
$function$;

-- ─── The competition page knows it came from CueScore ───

-- public.tdc_competition_view as 20261215130000_prize_money made it, with settings.cuescore_id
CREATE OR REPLACE FUNCTION public.tdc_competition_view(p_competition_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_uid  uuid := (select auth.uid());
	v_c    public.tbl_competitions;
	v_s    public.tbl_series;
	v_runs boolean := false;
	v_me   uuid;
	v_mine jsonb;
	v_play text;
begin
	select * into v_c from public.tbl_competitions where id = p_competition_id;
	-- A league season has its own answer, and its own rule for who may see it
	-- (private.tdc_league_season_view; docs/design/new-ui.md §5.1, 7 Dec)
	if v_c.id is not null and private.tdc_is_league_season(v_c.id) then
		return private.tdc_league_season_view(v_c.id);
	end if;
	if v_c.id is null or not private.tdc_is_tournament(v_c.id) then
		return null;
	end if;
	if v_uid is null and not v_c.is_listed then
		return null;
	end if;
	select * into v_s from public.tbl_series where id = v_c.series_id;

	if v_uid is not null then
		v_runs := private.tdc_can_run_tournament(v_c.id);
		select id into v_me from public.tbl_players where user_id = v_uid;
	end if;

	-- Where the one looking stands: their entry (alone, or through a pair or
	-- team they are on), else their place waiting for a team
	if v_me is not null then
		select jsonb_build_object('entry_id', en.id, 'entity_id', en.entity_id, 'member_id', m.id,
				'is_captain', coalesce(m.is_captain, false), 'status', en.status, 'confirmed_at', en.confirmed_at)
			into v_mine
			from public.tbl_entries en
			join public.tbl_entities e on e.id = en.entity_id
			left join public.tbl_members m on m.entity_id = e.id and m.player_id = v_me
			where en.competition_id = v_c.id and (e.solo_player_id = v_me or m.id is not null)
			order by (en.status = 'withdrawn'), en.created_at
			limit 1;
		if v_mine is null then
			select jsonb_build_object('entry_id', null, 'entity_id', null, 'member_id', m.id,
					'is_captain', false, 'status', m.status, 'confirmed_at', m.confirmed_at)
				into v_mine
				from public.tbl_members m
				where m.competition_id = v_c.id and m.entity_id is null and m.player_id = v_me
				limit 1;
		end if;
	end if;
	v_mine := jsonb_build_object('player_id', v_me) || coalesce(v_mine, jsonb_build_object(
		'entry_id', null, 'entity_id', null, 'member_id', null, 'is_captain', false, 'status', null, 'confirmed_at', null));

	v_play := case
		when not exists (select 1 from public.tbl_fixtures f join public.tbl_stages st on st.id = f.stage_id
			where st.competition_id = v_c.id) then 'none'
		when private.tdc_derived_tournament_status(v_c.id) = 'complete' then 'complete'
		when private.tdc_tournament_play_started(v_c.id) then 'live'
		else 'draft'
	end;

	return jsonb_build_object(
		'competition', jsonb_build_object(
			'competition_id', v_c.id,
			'name', v_c.name,
			'status', private.tdc_tournament_status(v_c.id),
			'would_be_status', private.tdc_derived_tournament_status(v_c.id),
			'status_manual', v_c.status_manual,
			'starts_on', v_c.starts_on,
			'ends_on', v_c.ends_on,
			'picture_path', v_c.picture_path,
			'short_code', v_c.short_code,
			'venue', (select jsonb_build_object('id', v.id, 'name', v.name, 'picture_path', v.picture_path)
				from public.tbl_venues v where v.id = v_c.venue_id),
			'venues', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name, 'picture_path', v.picture_path)
					order by cv.position)
				from public.tbl_competition_venues cv
				join public.tbl_venues v on v.id = cv.venue_id
				where cv.competition_id = v_c.id), '[]'::jsonb),
			'settings', jsonb_build_object(
				'side_size', v_c.side_size,
				'play', v_c.play,
				'scotch', v_c.scotch,
				'accounts_required', v_c.accounts_required,
				'entry_mode', v_c.entry_mode,
				'paid_confirms', v_c.paid_confirms,
				'payment_by', v_c.payment_by,
				'is_listed', v_c.is_listed,
				'public_shows_players', v_c.public_shows_players,
				'max_entries', v_c.max_entries,
				'max_reserves', v_c.max_reserves,
				'captains_claim', v_c.captains_claim,
				'join_requests', v_c.join_requests,
				'entry_fee_credits', v_c.entry_fee_credits,
				'entry_fee_in', v_c.entry_fee_in,
				'entry_fee_cash', v_c.entry_fee_cash,
				'entry_fee_currency', v_c.entry_fee_currency,
				'prize', v_c.prize,
				'credit_price', (select jsonb_build_object('cents', pr.cents_per_credit, 'currency', v.currency)
					from public.tbl_competition_venues cv
					join public.tbl_venues v on v.id = cv.venue_id and v.active and v.sells_credits
					join public.tbl_credit_prices pr on pr.venue_id = v.id
					where cv.competition_id = v_c.id
					order by (cv.venue_id = private.tdc_competition_pay_venue(v_c.id)) desc nulls last, cv.position
					limit 1),
				'sanctioned', v_c.sanctioned,
				-- Imported from CueScore: its event there (CueScore import, 18 Dec)
				'cuescore_id', v_c.cuescore_id),
			'rules', v_s.rules || v_c.rules,
			'entries_count', (select count(*) from public.tbl_entries en
				where en.competition_id = v_c.id and en.status <> 'withdrawn'),
			'confirmed_count', (select count(*) from public.tbl_entries en
				where en.competition_id = v_c.id and en.status = 'confirmed'),
			'fee_count', private.tdc_fee_count(v_c.id),
			'i_run_it', v_runs,
			'my_rank', null),
		'series', jsonb_build_object(
			'series_id', v_s.id,
			'name', v_s.name,
			'called', v_s.called,
			'recurring', v_s.recurring,
			'picture_path', v_s.picture_path,
			'short_code', v_s.short_code,
			'document_path', v_s.document_path,
			'show_generated_rules', v_s.show_generated_rules,
			'competitions', coalesce((select jsonb_agg(jsonb_build_object('competition_id', o.id, 'name', o.name,
					'status', private.tdc_tournament_status(o.id), 'starts_on', o.starts_on)
					order by o.starts_on desc nulls last, o.created_at desc)
				from public.tbl_competitions o where o.series_id = v_s.id), '[]'::jsonb),
			'i_may_manage', v_runs),
		'stages', coalesce((select jsonb_agg(jsonb_build_object(
				'stage_id', st.id,
				'position', st.position,
				'name', st.name,
				'format', st.format,
				'format_options', st.format_options,
				'third_place', st.third_place,
				'progression', st.progression,
				'auto_draw', st.auto_draw,
				'auto_start', st.auto_start,
				'counts_to_table', st.counts_to_table,
				'starts_at', st.starts_at,
				'rules', st.rules,
				'venue', (select jsonb_build_object('id', v.id, 'name', v.name, 'picture_path', v.picture_path)
					from public.tbl_venues v where v.id = st.venue_id),
				'tables', coalesce((select jsonb_agg(jsonb_build_object('table_id', vt.id, 'number', vt.number, 'name', vt.name)
						order by sbt.position)
					from public.tbl_stage_tables sbt
					join public.tbl_venue_tables vt on vt.id = sbt.table_id
					where sbt.stage_id = st.id), '[]'::jsonb),
				'state', v_play)
				order by st.position)
			from public.tbl_stages st where st.competition_id = v_c.id), '[]'::jsonb),
		'officials', coalesce((select jsonb_agg(jsonb_build_object('player_id', p.id, 'display_name', p.display_name,
					'avatar_path', p.avatar_path, 'role', r.role, 'role_name', t.name, 'rank', t.rank)
					order by t.rank desc, p.display_name)
			from public.tbl_competition_roles r
			join public.tbl_players p on p.id = r.player_id
			join public.tbl_competition_role_types t on t.key = r.role
			where r.competition_id = v_c.id), '[]'::jsonb),
		'me', v_mine);
end;
$function$;
