-- A league season on the competition page (docs/design/new-ui.md §5.1, §5.3,
-- §5.4; chunk P3, 7 Dec). The page is /competition/?c=<season id>: a season
-- keeps its id, as it has since the competitions tables (3 Dec).
--
-- 1. tdc_competition_view answers for a league season too. A tournament's
--    answer is untouched: the function is its latest text (migration
--    20261205002934) with one branch added ahead of the tournament test, and
--    the season's answer is built by a function of its own,
--    private.tdc_league_season_view. Tests 145 (a tournament, as before) and
--    151 (a season).
--
--    Who may read a season, by test 069's rule: signed in, any season (as
--    tdc_league_season_info and the old tbl_league_seasons policy); signed
--    out, only a season visible to the public (is_listed), otherwise null, the
--    same answer as for no such season. A stranger is shown who runs it by
--    name, picture and role only (no player id), the counts
--    tdc_public_league_season already gives, no other season of the league
--    unless that one is visible too, and whether there is a document, never
--    its path (the document's bucket is for signed-in players).
--
--    The season's players, teams and standings are not in this answer: the
--    page reads them from the league's own reads, which already keep 069's
--    rule (tdc_league_season_entrants for whoever runs it,
--    tdc_league_season_rosters and tdc_league_standings signed in,
--    tdc_public_league_season and tdc_public_league_standings signed out).
--    Claude's, 7 Dec (docs/design/new-ui.md §9): opening the tournament's
--    entries read to seasons would have meant a second copy of that rule.
--    Stages are an empty list until the nights are built (P4).
--
-- 2. A season's notes from whoever runs it (new-ui.md §5.3: written on the
--    Details card, shown under the banner). Notes were dropped from a season
--    on 3 Dec (A29: nothing showed them, and tdc_update_league_season refuses
--    one); the new page shows them, so they are kept again, on the
--    competition, with a writer of their own.
--
-- 3. A season's schedule settings (new-ui.md §5.3, §5.4): the season format,
--    Each pair meets and Matches a night (the Format card), the night of the
--    week, every week or two, the time and the skipped nights (the Season
--    dates card). Until now these were only what Make the schedule was told
--    when it ran (tdc_generate_league_fixtures' parameters) and were kept
--    nowhere, so a card had nothing to show. Kept as one object on the
--    competition; Make the schedule takes them as its defaults in P4. The
--    first and last night stay the season's own dates (starts_on, ends_on).
--    Only "Fixtures set in advance" is a format until P5 builds the other two.
--
-- Neither column is on the old tables: nothing reads them there, and the
-- copies back (private.tdc_put_league_season) name their columns, so a write
-- to a season leaves both as they are.

-- ─── The columns ───

alter table public.tbl_competitions add column notes text;
alter table public.tbl_competitions add constraint tbl_competitions_notes_length
	check (notes is null or char_length(notes) between 1 and 2000);
comment on column public.tbl_competitions.notes is
	'Notes from whoever runs it, shown under the page''s banner. A league season''s only, set by tdc_set_league_season_notes.';

alter table public.tbl_competitions add column schedule jsonb not null default '{}'::jsonb;
alter table public.tbl_competitions add constraint tbl_competitions_schedule_is_object
	check (jsonb_typeof(schedule) = 'object');
comment on column public.tbl_competitions.schedule is
	'A league season''s schedule settings (format, meets, per_night, weekday, every, time, skipped), checked by private.tdc_schedule_problem and set by tdc_set_league_season_schedule.';

-- ─── What is wrong with a schedule, in words; null when nothing is ───

create function private.tdc_schedule_problem(p_schedule jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
	v_key  text;
	v_day  text;
begin
	if p_schedule is null or jsonb_typeof(p_schedule) <> 'object' then
		return 'TDC (Error): a schedule must be a json object.';
	end if;

	for v_key in select jsonb_object_keys(p_schedule) loop
		if v_key not in ('format', 'meets', 'per_night', 'weekday', 'every', 'time', 'skipped') then
			return format('TDC (Error): unknown schedule setting "%s".', v_key);
		end if;
	end loop;

	-- Fixtures set in advance only, until the other two formats are built
	-- (docs/design/new-ui.md §5.2, P5).
	if p_schedule ? 'format' and (jsonb_typeof(p_schedule -> 'format') <> 'string'
			or p_schedule ->> 'format' not in ('fixed')) then
		return format('TDC (Error): unknown season format "%s".', p_schedule ->> 'format');
	end if;

	if p_schedule ? 'meets' and (jsonb_typeof(p_schedule -> 'meets') <> 'number'
			or p_schedule ->> 'meets' not in ('1', '2', '3', '4')) then
		return 'Each pair meets 1 to 4 times.';
	end if;

	if p_schedule ? 'per_night' and (jsonb_typeof(p_schedule -> 'per_night') <> 'number'
			or p_schedule ->> 'per_night' not in ('1', '2', '3')) then
		return 'Matches a night must be 1 to 3.';
	end if;

	-- Monday is 0, as the calendar draws the week.
	if p_schedule ? 'weekday' and (jsonb_typeof(p_schedule -> 'weekday') <> 'number'
			or p_schedule ->> 'weekday' not in ('0', '1', '2', '3', '4', '5', '6')) then
		return 'TDC (Error): the night of the week must be 0 (Monday) to 6 (Sunday).';
	end if;

	if p_schedule ? 'every' and (jsonb_typeof(p_schedule -> 'every') <> 'number'
			or p_schedule ->> 'every' not in ('1', '2')) then
		return 'TDC (Error): nights are every week or every 2 weeks.';
	end if;

	if p_schedule ? 'time' and (jsonb_typeof(p_schedule -> 'time') <> 'string'
			or p_schedule ->> 'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then
		return 'The time must be hours and minutes, as 19:30.';
	end if;

	if p_schedule ? 'skipped' then
		if jsonb_typeof(p_schedule -> 'skipped') <> 'array' then
			return 'TDC (Error): the skipped nights must be a list of days.';
		end if;
		if jsonb_array_length(p_schedule -> 'skipped') > 60 then
			return 'No more than 60 nights can be skipped.';
		end if;
		for v_day in select jsonb_array_elements_text(p_schedule -> 'skipped') loop
			if v_day is null or v_day !~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' then
				return format('TDC (Error): "%s" is not a day (yyyy-mm-dd).', v_day);
			end if;
		end loop;
	end if;

	return null;
end;
$$;

revoke execute on function private.tdc_schedule_problem(jsonb) from public, anon, authenticated;

-- ─── A league season's answer ───

create function private.tdc_league_season_view(p_competition_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_uid    uuid := (select auth.uid());
	v_c      public.tbl_competitions;
	v_s      public.tbl_series;
	v_runs   boolean := false;
	v_manage boolean := false;
	v_me     uuid;
	v_mine   jsonb;
begin
	select * into v_c from public.tbl_competitions where id = p_competition_id;
	if v_c.id is null or not private.tdc_is_league_season(v_c.id) then
		return null;
	end if;
	-- Signed out: only a season visible to the public, and the same answer as
	-- for no such season otherwise (test 069).
	if v_uid is null and not v_c.is_listed then
		return null;
	end if;
	select * into v_s from public.tbl_series where id = v_c.series_id;

	if v_uid is not null then
		v_runs := coalesce(private.tdc_can_run_league(v_c.id), false);
		v_manage := coalesce(private.tdc_can_manage_league(v_s.id), false);
		select id into v_me from public.tbl_players where user_id = v_uid;
	end if;

	-- Where the one looking stands: in the league's own words (interested,
	-- active, inactive for away, withdrawn, suspended), their team if they are
	-- on one (in a singles league, their own place)
	if v_me is not null then
		select jsonb_build_object('entry_id', null, 'entity_id', e.team_id, 'member_id', null,
				'is_captain', coalesce(e.is_captain, false), 'status', e.status, 'confirmed_at', e.confirmed_at)
			into v_mine
			from private.tdc_season_entrants(v_c.id) e
			where e.player_id = v_me
			limit 1;
	end if;
	v_mine := jsonb_build_object('player_id', v_me) || coalesce(v_mine, jsonb_build_object(
		'entry_id', null, 'entity_id', null, 'member_id', null, 'is_captain', false, 'status', null, 'confirmed_at', null));

	return jsonb_build_object(
		'competition', jsonb_build_object(
			'competition_id', v_c.id,
			'name', v_c.name,
			-- A season's status is always set by hand (taking entries, running,
			-- on a break, finished), here in the competition's words: open,
			-- in_progress, on_break, complete.
			'status', v_c.status,
			'would_be_status', null,
			'status_manual', v_c.status_manual,
			'starts_on', v_c.starts_on,
			'ends_on', v_c.ends_on,
			'picture_path', v_c.picture_path,
			'short_code', v_c.short_code,
			'venue', (select jsonb_build_object('id', v.id, 'name', v.name, 'picture_path', v.picture_path)
				from public.tbl_venues v where v.id = v_c.venue_id),
			'venues', private.tdc_season_venue_list(v_c.id),
			'settings', jsonb_build_object(
				'side_size', v_c.side_size,
				'play', v_c.play,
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
				'sanctioned', v_c.sanctioned),
			-- The ruleset a match of this season gets: the league's, the season's
			-- own changes over it, and the team size (as tdc_league_season_info)
			'rules', private.tdc_rules_for_league_season(v_c.id),
			-- In the league and with a name down, as tdc_league_join_info and the
			-- public read count them
			'entries_count', (select count(*) from private.tdc_season_entrants(v_c.id) e
				where e.status in ('active', 'interested')),
			'confirmed_count', private.tdc_league_active_players(v_c.id),
			'i_run_it', v_runs,
			'my_rank', null,
			'notes', v_c.notes,
			'schedule', v_c.schedule),
		'series', jsonb_build_object(
			'series_id', v_s.id,
			'name', v_s.name,
			'called', v_s.called,
			'recurring', v_s.recurring,
			'picture_path', v_s.picture_path,
			'short_code', v_s.short_code,
			-- The document's bucket is read signed in; a stranger is told only
			-- that there is one (as tdc_public_league_season)
			'document_path', case when v_uid is not null then v_s.document_path end,
			'has_document', v_s.document_path is not null,
			'show_generated_rules', v_s.show_generated_rules,
			-- The league's seasons; a stranger sees only those visible to the public
			'competitions', coalesce((select jsonb_agg(jsonb_build_object('competition_id', o.id, 'name', o.name,
					'status', o.status, 'starts_on', o.starts_on, 'ends_on', o.ends_on)
					order by o.starts_on desc nulls last, o.created_at desc)
				from public.tbl_competitions o
				where o.series_id = v_s.id and (v_uid is not null or o.is_listed)), '[]'::jsonb),
			'i_may_manage', v_manage),
		-- The nights are stages; the page shows none until they are built (P4)
		'stages', '[]'::jsonb,
		-- Who runs it. Signed in, as tdc_league_officials, with the role's own
		-- id (what removing it takes); a stranger gets name, picture and role
		'officials', coalesce((select jsonb_agg(
					case when v_uid is null then
						jsonb_build_object('display_name', p.display_name, 'avatar_path', p.avatar_path,
							'role_name', case when r.role = 'director' then 'League director' else t.name end)
					else
						jsonb_build_object('role_id', r.id, 'player_id', p.id, 'display_name', p.display_name,
							'avatar_path', p.avatar_path, 'role', r.role,
							'role_name', case when r.role = 'director' then 'League director' else t.name end,
							'rank', t.rank)
					end
					order by t.rank desc, p.display_name)
			from public.tbl_competition_roles r
			join public.tbl_players p on p.id = r.player_id
			join public.tbl_competition_role_types t on t.key = r.role
			where r.competition_id = v_c.id), '[]'::jsonb),
		'me', v_mine);
end;
$$;

revoke execute on function private.tdc_league_season_view(uuid) from public, anon, authenticated;

-- ─── The page's read, opened to a season ───
-- Its latest text (20261205002934), with the branch for a league season added
-- before the tournament test. Nothing else is changed.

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
				'sanctioned', v_c.sanctioned),
			'rules', v_s.rules || v_c.rules,
			'entries_count', (select count(*) from public.tbl_entries en
				where en.competition_id = v_c.id and en.status <> 'withdrawn'),
			'confirmed_count', (select count(*) from public.tbl_entries en
				where en.competition_id = v_c.id and en.status = 'confirmed'),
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

comment on function public.tdc_competition_view(uuid) is
	'The competition page''s read (docs/design/competitions.md §11.4): the competition, its series, stages, officials and where the caller stands, for a tournament or a league season. Signed out, only one visible to the public; null when not there.';

-- ─── A season's notes ───

create function public.tdc_set_league_season_notes(p_league_season_id uuid, p_notes text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_notes text := nullif(trim(p_notes), '');
begin
	if not exists (select 1 from public.tbl_competitions where id = p_league_season_id)
			or not private.tdc_is_league_season(p_league_season_id) then
		raise exception 'TDC (Error): league season % not found.', p_league_season_id;
	end if;

	if not coalesce(private.tdc_can_run_league(p_league_season_id), false) then
		raise exception 'Only the people running this league can change it.';
	end if;

	-- Before the write: the column's check would refuse it anyway, with a
	-- message nobody can act on.
	if char_length(v_notes) > 2000 then
		raise exception 'Notes can be 2,000 characters at most.';
	end if;

	update public.tbl_competitions set notes = v_notes where id = p_league_season_id;
end;
$$;

comment on function public.tdc_set_league_season_notes(uuid, text) is
	'Whoever runs a league season writes its notes (shown under the page''s banner); blank clears them.';

revoke execute on function public.tdc_set_league_season_notes(uuid, text) from public, anon;
grant execute on function public.tdc_set_league_season_notes(uuid, text) to authenticated;

-- ─── A season's schedule settings ───
-- The settings given are laid over those kept, so each card sends only its
-- own; a null takes a setting away.

create function public.tdc_set_league_season_schedule(p_league_season_id uuid, p_schedule jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_now     jsonb;
	v_next    jsonb;
	v_problem text;
begin
	select schedule into v_now from public.tbl_competitions where id = p_league_season_id;
	if not found or not private.tdc_is_league_season(p_league_season_id) then
		raise exception 'TDC (Error): league season % not found.', p_league_season_id;
	end if;

	if not coalesce(private.tdc_can_run_league(p_league_season_id), false) then
		raise exception 'Only the people running this league can change it.';
	end if;

	if p_schedule is null or jsonb_typeof(p_schedule) <> 'object' then
		raise exception 'TDC (Error): a schedule must be a json object.';
	end if;

	v_next := jsonb_strip_nulls(v_now || p_schedule);
	v_problem := private.tdc_schedule_problem(v_next);
	if v_problem is not null then
		raise exception '%', v_problem;
	end if;

	update public.tbl_competitions set schedule = v_next where id = p_league_season_id;
	return v_next;
end;
$$;

comment on function public.tdc_set_league_season_schedule(uuid, jsonb) is
	'Whoever runs a league season sets its schedule settings (format, meets, per_night, weekday, every, time, skipped), laid over those kept; returns the whole schedule.';

revoke execute on function public.tdc_set_league_season_schedule(uuid, jsonb) from public, anon;
grant execute on function public.tdc_set_league_season_schedule(uuid, jsonb) to authenticated;
