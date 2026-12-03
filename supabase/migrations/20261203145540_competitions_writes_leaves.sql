-- Competitions redesign, step 4, stage 3, the writes: the other leaves
-- (competitions-functions.md, stage 3 table, row 2; STATUS-detail RD1). Each
-- old table moves as the standings columns did (20261203144721, whose header
-- gives the method): every writer onto the new table, names and arguments
-- kept; the old → new trigger dropped; a trigger on the new table copying
-- every write back for the pages' direct reads until they move.
--
--   tbl_tournament_round_rules → tbl_round_rules, in the tournament's stage
--     (its one, position 1). The new table holds a round's rules without
--     team_size and version (every tournament's are 0 and 3); the copy back
--     puts them back, as the reads do (private.tdc_rules_for_round).
--     Writers: tdc_set_round_rules, tdc_clear_round_rules, tdc_delete_round
--     (not carried, still on the page), private.tdc_shift_rounds and
--     tdc_next_tournament's copy of the last one's rounds.
--   tbl_tournament_posters → tbl_posters. Writers: the new tournament's
--     trigger (private.tdc_tournament_poster_row), tdc_publish_poster,
--     tdc_unpublish_poster; tdc_next_tournament reads the new table too.
--   tbl_tournament_buy_ins → tbl_entry_buy_ins, same id (an entrant's id is
--     its entry's). Writers: tdc_add_buy_in, tdc_remove_buy_in,
--     tdc_set_buy_in_paid.
--   tbl_team_join_requests → tbl_entity_join_requests, same id (a team's id
--     is its entity's). Writers: tdc_request_team, tdc_cancel_team_request,
--     tdc_decline_team_request and the placing trigger
--     (private.tdc_team_join_requests_on_team). private.tdc_merge_players
--     already writes both tables (step 2), so it is unchanged; the copy back
--     repeats what it did to the old one.
--   tbl_player_connect_requests keeps its row; the one writer that names the
--     competition (tdc_ask_to_connect) now fills competition_id itself, and
--     the trigger that filled it from tournament_id goes.
--
-- The writers' lookups of the tables they hang from (tournaments, entrants,
-- teams) stay on the old tables, which are still the record until their own
-- writers move. A copy back of a row the old table cannot hold (a round rule
-- or a poster of a league's competition, which nothing writes yet) is left
-- out: the old tables only know tournaments there.

CREATE OR REPLACE FUNCTION private.tdc_shift_rounds(p_tournament_id uuid, p_bracket text, p_from_round integer, p_by integer, p_offset integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	update public.tbl_tournament_fixtures
	set round = round + p_offset
	where tournament_id = p_tournament_id and bracket = p_bracket
		and round >= p_from_round;

	update public.tbl_tournament_fixtures
	set round = round - p_offset + p_by
	where tournament_id = p_tournament_id and bracket = p_bracket
		and round > p_offset;

	update public.tbl_round_rules
	set round = round + p_offset
	where stage_id = (select st.id from public.tbl_stages st where st.competition_id = p_tournament_id and st.position = 1) and bracket = p_bracket
		and round >= p_from_round;

	update public.tbl_round_rules
	set round = round - p_offset + p_by
	where stage_id = (select st.id from public.tbl_stages st where st.competition_id = p_tournament_id and st.position = 1) and bracket = p_bracket
		and round > p_offset;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_clear_round_rules(p_tournament_id uuid, p_round integer, p_bracket text DEFAULT 'main'::text, p_and_later boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_hit integer;
begin
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change its rules.';
	end if;

	delete from public.tbl_round_rules
	where stage_id = (select st.id from public.tbl_stages st where st.competition_id = p_tournament_id and st.position = 1)
		and bracket = p_bracket
		and (round = p_round or (p_and_later and round > p_round));

	get diagnostics v_hit = row_count;
	return v_hit;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_delete_round(p_tournament_id uuid, p_round integer, p_bracket text DEFAULT 'main'::text, p_apply boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_max   integer;
	v_here  integer;
	v_moved integer := 0;
	v_rules integer := 0;
begin
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;

	select max(f.round) into v_max
	from public.tbl_tournament_fixtures f
	where f.tournament_id = p_tournament_id and f.bracket = p_bracket;

	if v_max is null then
		raise exception 'This tournament has no draw yet.';
	end if;

	if p_bracket not in ('main', 'losers', 'third_place') then
		raise exception 'TDC (Error): "%" is not a bracket.', p_bracket;
	end if;

	-- A number above the top is not a round, it is nothing. Saying so beats
	-- reporting a renumber of zero rows as if something happened.
	if p_round < 1 or p_round > v_max then
		raise exception 'Round % is not in this draw, which runs 1 to %.', p_round, v_max;
	end if;

	select count(*) into v_here
	from public.tbl_tournament_fixtures f
	where f.tournament_id = p_tournament_id and f.bracket = p_bracket and f.round = p_round;

	if v_here > 0 then
		raise exception 'Round % still has % match(es) in it. Take those out first.', p_round, v_here;
	end if;

	select count(*) into v_moved
	from public.tbl_tournament_fixtures f
	where f.tournament_id = p_tournament_id and f.bracket = p_bracket and f.round > p_round;

	select count(*) into v_rules
	from public.tbl_round_rules r
	where r.stage_id = (select st.id from public.tbl_stages st where st.competition_id = p_tournament_id and st.position = 1) and r.bracket = p_bracket and r.round > p_round;

	begin
		-- The empty round may still carry a ruleset somebody set on it.
		delete from public.tbl_round_rules
		where stage_id = (select st.id from public.tbl_stages st where st.competition_id = p_tournament_id and st.position = 1) and bracket = p_bracket and round = p_round;

		-- Shifting down cannot collide — the row being vacated is this one —
		-- but it goes through the same two-pass helper so there is one place
		-- that knows how to move a round number.
		perform private.tdc_shift_rounds(p_tournament_id, p_bracket, p_round + 1, -1, v_max);

		if not p_apply then
			raise exception 'TDC rehearsal' using errcode = 'TDCDR';
		end if;
	exception
		when sqlstate 'TDCDR' then
			null;
	end;

	return jsonb_build_object(
		'applied', p_apply,
		'bracket', p_bracket,
		'removed_round', p_round,
		'fixtures_renumbered', v_moved,
		'round_rules_moved', v_rules,
		'rounds_before', v_max,
		'rounds_after', v_max - 1);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_next_tournament(p_from_id uuid, p_starts_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_name text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me   uuid;
	v_from public.tbl_tournaments;
	v_id   uuid;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;
	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): no player profile for this account.';
	end if;

	select * into v_from from public.tbl_tournaments where id = p_from_id;
	if not found then
		raise exception 'TDC (Error): no such tournament.';
	end if;
	if not private.tdc_can_run_tournament(p_from_id) then
		raise exception 'Only the people running this tournament can make the next one.';
	end if;
	if not v_from.is_recurring then
		raise exception 'This tournament is not recurring. Turn on Recurring in its Details first.';
	end if;
	-- As tdc_create_tournament: a tournament is tied to a venue only by its
	-- owner or admin (17 Nov), so staff who run this one cannot make another there.
	if v_from.venue_id is not null
		and not private.tdc_has_venue_role(v_from.venue_id, array['owner', 'admin']) then
		raise exception 'Only an owner or admin of that venue can make its next tournament.';
	end if;

	insert into public.tbl_tournaments
		(created_by, venue_id, name, format, rules, starts_at, max_entrants, entry_fee_credits,
		 entry_mode, paid_confirms, progression, create_matches, third_place, is_listed,
		 is_recurring, series_id, format_options)
	values
		((select auth.uid()), v_from.venue_id,
		 coalesce(nullif(trim(p_name), ''), v_from.name),
		 v_from.format, v_from.rules, p_starts_at, v_from.max_entrants, v_from.entry_fee_credits,
		 v_from.entry_mode, v_from.paid_confirms, v_from.progression, v_from.create_matches,
		 v_from.third_place, v_from.is_listed,
		 true, coalesce(v_from.series_id, v_from.id), v_from.format_options)
	returning id into v_id;

	-- Each round's own rules. A round with no fixture yet is still a round
	-- number, so they apply as soon as the draw has that round.
	insert into public.tbl_round_rules (stage_id, bracket, round, rules, created_by)
	select ns.id, r.bracket, r.round, r.rules, (select auth.uid())
	from public.tbl_round_rules r
	join public.tbl_stages os on os.id = r.stage_id and os.competition_id = p_from_id and os.position = 1
	join public.tbl_stages ns on ns.competition_id = v_id and ns.position = 1;

	-- Where it is played: the venues the last one already listed, so nobody
	-- is choosing a venue here (tdc_check_venue_list asks only of new ones).
	insert into public.tbl_tournament_venues (tournament_id, venue_id, position, created_by)
	select v_id, v.venue_id, v.position, (select auth.uid())
	from public.tbl_tournament_venues v
	where v.tournament_id = p_from_id;

	-- Everybody who runs it (UV), and whoever made this one a director too, or
	-- they could not run what they just made.
	insert into public.tbl_competition_roles (created_by, tournament_id, player_id, role)
	select (select auth.uid()), v_id, r.player_id, r.role
	from public.tbl_competition_roles r
	where r.tournament_id = p_from_id;

	insert into public.tbl_competition_roles (created_by, tournament_id, player_id, role)
	values ((select auth.uid()), v_id, v_me, 'director')
	on conflict on constraint tbl_competition_roles_one_each do nothing;

	-- The poster, with its choices and sharing. After the roles: publishing asks
	-- whether the caller runs it. Visible to public shares one regardless, as on
	-- create (tdc_create_tournament).
	if exists (select 1 from public.tbl_posters where competition_id = p_from_id) then
		perform public.tdc_publish_poster(v_id, p.include_entrants, p.include_draw, p.is_public or v_from.is_listed)
		from public.tbl_posters p
		where p.competition_id = p_from_id;
	elsif v_from.is_listed then
		perform public.tdc_publish_poster(v_id, false, false, true);
	end if;

	return v_id;
end;
$function$
;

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
		-- The new table holds a round's rules without the two keys every
		-- tournament's have (team size 0, version 3), put back when read.
		insert into public.tbl_round_rules
			(stage_id, bracket, round, rules, created_by)
		select (select st.id from public.tbl_stages st where st.competition_id = p_tournament_id and st.position = 1), p_bracket, r, p_rules - 'team_size' - 'version', (select auth.uid())
		from unnest(v_rounds) r
		on conflict (stage_id, bracket, round) do update
			set rules = excluded.rules, created_by = excluded.created_by, created_at = now();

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
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_tournament_poster_row()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	-- Shared, showing everything (UV, 24 Nov: "All"), as Generate then Share did.
	insert into public.tbl_posters
		(competition_id, generated_by, is_public, include_entrants, include_draw, snapshot)
	values
		(new.id, (select auth.uid()), true, true, true, '{}'::jsonb)
	on conflict (competition_id) do nothing;
	return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_publish_poster(p_tournament_id uuid, p_include_entrants boolean DEFAULT false, p_include_draw boolean DEFAULT false, p_public boolean DEFAULT NULL::boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_snap   jsonb;
	v_public boolean;
begin
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can publish its poster.';
	end if;

	v_snap := private.tdc_poster_snapshot(p_tournament_id, p_include_entrants, p_include_draw);

	-- Null leaves the sharing setting alone, so regenerating a published poster
	-- keeps it published and regenerating a private one keeps it private.
	-- Nothing becomes public by being rebuilt.
	if p_public is not null then
		v_public := p_public;
	else
		select is_public into v_public from public.tbl_posters
		where competition_id = p_tournament_id;
		v_public := coalesce(v_public, false);
	end if;

	insert into public.tbl_posters
		(competition_id, generated_by, generated_at, is_public,
		 include_entrants, include_draw, snapshot)
	values
		(p_tournament_id, (select auth.uid()), now(), v_public,
		 p_include_entrants, p_include_draw, v_snap)
	on conflict (competition_id) do update
		set generated_by     = excluded.generated_by,
			generated_at     = excluded.generated_at,
			is_public        = excluded.is_public,
			include_entrants = excluded.include_entrants,
			include_draw     = excluded.include_draw,
			snapshot         = excluded.snapshot;

	return v_snap;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_unpublish_poster(p_tournament_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change its poster.';
	end if;

	update public.tbl_posters
	set is_public = false
	where competition_id = p_tournament_id;

	if not found then
		raise exception 'This tournament has no poster yet.';
	end if;

	-- A listed tournament whose poster nobody can open is a dead end, so it
	-- comes off the list with it.
	update public.tbl_tournaments
	set is_listed = false
	where id = p_tournament_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_add_buy_in(p_entrant_id uuid, p_paid boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_tournament uuid;
	v_format     text;
	v_id         uuid;
begin
	select e.tournament_id, t.format into v_tournament, v_format
	from public.tbl_tournament_entrants e
	join public.tbl_tournaments t on t.id = e.tournament_id
	where e.id = p_entrant_id;

	if v_tournament is null then
		raise exception 'TDC (Error): entrant % not found.', p_entrant_id;
	end if;

	if not private.tdc_can_run_tournament(v_tournament) then
		raise exception 'Only the people running this tournament can record a buy-in.';
	end if;

	if v_format = 'round_robin' then
		raise exception 'A second buy-in is for knockout formats: nobody is knocked out of a round robin.';
	end if;

	insert into public.tbl_entry_buy_ins (entry_id, paid_at)
	values (p_entrant_id, case when coalesce(p_paid, false) then now() end)
	returning id into v_id;
	return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_remove_buy_in(p_buy_in_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_tournament uuid;
begin
	select e.tournament_id into v_tournament
	from public.tbl_entry_buy_ins b
	join public.tbl_tournament_entrants e on e.id = b.entry_id
	where b.id = p_buy_in_id;

	if v_tournament is null then
		raise exception 'TDC (Error): buy-in % not found.', p_buy_in_id;
	end if;

	if not private.tdc_can_run_tournament(v_tournament) then
		raise exception 'Only the people running this tournament can remove a buy-in.';
	end if;

	delete from public.tbl_entry_buy_ins where id = p_buy_in_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_buy_in_paid(p_buy_in_id uuid, p_paid boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_tournament uuid;
begin
	select e.tournament_id into v_tournament
	from public.tbl_entry_buy_ins b
	join public.tbl_tournament_entrants e on e.id = b.entry_id
	where b.id = p_buy_in_id;

	if v_tournament is null then
		raise exception 'TDC (Error): buy-in % not found.', p_buy_in_id;
	end if;

	if not private.tdc_can_run_tournament(v_tournament) then
		raise exception 'Only the people running this tournament can mark a buy-in paid.';
	end if;

	-- As tdc_set_entrant's paid_at: ticking again keeps the first time.
	update public.tbl_entry_buy_ins
	set paid_at = case when p_paid then coalesce(paid_at, now()) end
	where id = p_buy_in_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_team_join_requests_on_team()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_name  text;
	v_label text;
begin
	if new.team_id is null then
		return null;
	end if;
	if tg_op = 'UPDATE' then
		if new.team_id is not distinct from old.team_id then
			return null;
		end if;
	end if;

	if exists (select 1 from public.tbl_entity_join_requests
		where entity_id = new.team_id and player_id = new.player_id) then
		select t.name, l.name || ' - ' || s.name into v_name, v_label
		from public.tbl_teams t
		join public.tbl_league_seasons s on s.id = t.league_season_id
		join public.tbl_leagues l on l.id = s.league_id
		where t.id = new.team_id;

		perform private.tdc_notify(
			new.player_id, 'league', 'team_join_taken',
			'You are on ' || v_name,
			v_label,
			'/leagues/season/?s=' || new.league_season_id::text || '&team=' || new.team_id::text,
			null, null, private.tdc_me());
	end if;

	delete from public.tbl_entity_join_requests r
	using public.tbl_teams t
	where t.id = r.entity_id
		and t.league_season_id = new.league_season_id
		and r.player_id = new.player_id;

	return null;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_cancel_team_request(p_team_id uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
	delete from public.tbl_entity_join_requests
	where entity_id = p_team_id and player_id = private.tdc_me();
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_decline_team_request(p_team_id uuid, p_player_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if not private.tdc_can_control_team(p_team_id) then
		raise exception 'Only a captain of this team or the league director can turn a request down.';
	end if;
	delete from public.tbl_entity_join_requests
	where entity_id = p_team_id and player_id = p_player_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_request_team(p_team_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me     uuid := private.tdc_me();
	v_t      public.tbl_teams%rowtype;
	v_e      public.tbl_league_season_entrants%rowtype;
	v_on     text;
	v_name   text;
	v_label  text;
	v_cap    uuid;
	v_active integer;
	v_limit  integer;
begin
	if v_me is null then
		raise exception 'Sign in to ask to join a team.';
	end if;

	select * into v_t from public.tbl_teams where id = p_team_id;
	if v_t.id is null then
		raise exception 'TDC (Error): team % not found.', p_team_id;
	end if;

	select * into v_e from public.tbl_league_season_entrants
	where league_season_id = v_t.league_season_id and player_id = v_me;

	if v_e.id is null or v_e.status <> 'active' then
		raise exception 'Only a player in this league can ask to join one of its teams.';
	end if;
	if v_e.team_id is not null then
		if v_e.team_id = p_team_id then
			raise exception 'You are already on %.', v_t.name;
		end if;
		select name into v_on from public.tbl_teams where id = v_e.team_id;
		raise exception 'You are already on %. Your captain has to release you before another team can take you.', v_on;
	end if;

	v_active := private.tdc_team_active_players(p_team_id);
	v_limit  := private.tdc_team_limit(p_team_id);
	if v_active >= v_limit then
		raise exception '% is full: % of % places taken.', v_t.name, v_active, v_limit;
	end if;

	insert into public.tbl_entity_join_requests (entity_id, player_id)
	values (p_team_id, v_me)
	on conflict on constraint tbl_entity_join_requests_once do nothing;
	if not found then
		return;   -- asked already: nobody is told twice
	end if;

	-- The team's captains are told (UV), linked to the Players tab.
	select display_name into v_name from public.tbl_players where id = v_me;
	select l.name || ' - ' || s.name into v_label
	from public.tbl_league_seasons s join public.tbl_leagues l on l.id = s.league_id
	where s.id = v_t.league_season_id;

	for v_cap in
		select player_id from public.tbl_league_season_entrants
		where team_id = p_team_id and is_captain and status = 'active'
	loop
		perform private.tdc_notify(
			v_cap, 'league', 'team_join_request',
			v_name || ' asked to join ' || v_t.name,
			v_label,
			'/leagues/season/?s=' || v_t.league_season_id::text || '&view=players',
			null, null, v_me);
	end loop;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_ask_to_connect(p_tournament_id uuid, p_walk_in_player_id uuid, p_account_player_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t       public.tbl_tournaments%rowtype;
	v_walk_in public.tbl_players%rowtype;
	v_account public.tbl_players%rowtype;
	v_id      uuid;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can connect its walk-ins.';
	end if;

	select * into v_walk_in from public.tbl_players where id = p_walk_in_player_id;
	if v_walk_in.id is null
		or not exists (select 1 from public.tbl_tournament_entrants
			where tournament_id = p_tournament_id and player_id = p_walk_in_player_id) then
		raise exception 'TDC (Error): that player is not an entrant of this tournament.';
	end if;
	if v_walk_in.user_id is not null or v_walk_in.player_type not in ('walk_in', 'guest') then
		raise exception '% already has an account.', v_walk_in.display_name;
	end if;

	select * into v_account from public.tbl_players where id = p_account_player_id;
	if v_account.id is null then
		raise exception 'TDC (Error): no player with id %.', p_account_player_id;
	end if;
	if v_account.user_id is null then
		raise exception '% has no account. Choose a player who has signed up.', v_account.display_name;
	end if;
	if v_account.user_id = (select auth.uid()) then
		raise exception 'You can''t connect a walk-in to your own account. Ask another director.';
	end if;

	-- The merge would fail on the entrant list's one-row-per-player rule.
	if exists (select 1 from public.tbl_tournament_entrants
		where tournament_id = p_tournament_id and player_id = p_account_player_id) then
		raise exception '% is already entered in this tournament. Remove one of the two first.', v_account.display_name;
	end if;

	insert into public.tbl_player_connect_requests (tournament_id, competition_id, walk_in_player_id, account_player_id, asked_by)
	values (p_tournament_id, p_tournament_id, p_walk_in_player_id, p_account_player_id, (select auth.uid()))
	on conflict (walk_in_player_id) do update
		set tournament_id     = excluded.tournament_id,
			competition_id    = excluded.competition_id,
			account_player_id = excluded.account_player_id,
			asked_by          = excluded.asked_by,
			created_at        = now()
	returning id into v_id;

	perform private.tdc_notify(
		p_account_player_id, 'tournament', 'connect_ask',
		left('Were you "' || v_walk_in.display_name || '" in ' || v_t.name || '?', 120),
		'Whoever is running it asks whether this is you. Accept, and its results join your record.',
		'/accounts/profile/#connect',
		null, p_tournament_id, private.tdc_me());

	return v_id;
end;
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- The mirror turned round
-- ─────────────────────────────────────────────────────────────────

drop trigger tbl_tournament_round_rules_a_mirror on public.tbl_tournament_round_rules;
drop trigger tbl_tournament_posters_a_mirror on public.tbl_tournament_posters;
drop trigger tbl_tournament_buy_ins_a_mirror on public.tbl_tournament_buy_ins;
drop trigger tbl_team_join_requests_a_mirror on public.tbl_team_join_requests;
drop trigger tbl_player_connect_requests_a_mirror on public.tbl_player_connect_requests;

-- tbl_round_rules → tbl_tournament_round_rules: a tournament's stage's round,
-- its rules whole again.
create function private.tdc_mirror_back_round_rules(p_stage_id uuid, p_bracket text, p_round integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_t uuid;
begin
	select st.competition_id into v_t
	from public.tbl_stages st
	where st.id = p_stage_id and st.position = 1 and private.tdc_is_tournament(st.competition_id);
	if v_t is null then
		return;
	end if;
	if not exists (select 1 from public.tbl_round_rules where stage_id = p_stage_id and bracket = p_bracket and round = p_round) then
		delete from public.tbl_tournament_round_rules where tournament_id = v_t and bracket = p_bracket and round = p_round;
		return;
	end if;

	insert into public.tbl_tournament_round_rules (tournament_id, bracket, round, rules, created_at, created_by)
	select v_t, r.bracket, r.round, r.rules || '{"team_size": 0, "version": 3}'::jsonb, r.created_at, r.created_by
	from public.tbl_round_rules r
	where r.stage_id = p_stage_id and r.bracket = p_bracket and r.round = p_round
	on conflict (tournament_id, bracket, round) do update set
		rules = excluded.rules, created_at = excluded.created_at, created_by = excluded.created_by;
end;
$$;

-- tbl_posters → tbl_tournament_posters, a tournament's.
create function private.tdc_mirror_back_poster(p_competition_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	if not private.tdc_is_tournament(p_competition_id) then
		return;
	end if;
	if not exists (select 1 from public.tbl_posters where competition_id = p_competition_id) then
		delete from public.tbl_tournament_posters where tournament_id = p_competition_id;
		return;
	end if;

	insert into public.tbl_tournament_posters (tournament_id, created_at, generated_at, generated_by, is_public,
		include_entrants, include_draw, snapshot)
	select competition_id, created_at, generated_at, generated_by, is_public, include_entrants, include_draw, snapshot
	from public.tbl_posters
	where competition_id = p_competition_id
	on conflict (tournament_id) do update set
		created_at = excluded.created_at, generated_at = excluded.generated_at,
		generated_by = excluded.generated_by, is_public = excluded.is_public,
		include_entrants = excluded.include_entrants, include_draw = excluded.include_draw,
		snapshot = excluded.snapshot;
end;
$$;

-- tbl_entry_buy_ins → tbl_tournament_buy_ins, same id.
create function private.tdc_mirror_back_buy_in(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	if not exists (select 1 from public.tbl_entry_buy_ins where id = p_id) then
		delete from public.tbl_tournament_buy_ins where id = p_id;
		return;
	end if;

	insert into public.tbl_tournament_buy_ins (id, entrant_id, paid_at, created_at, created_by)
	select id, entry_id, paid_at, created_at, created_by
	from public.tbl_entry_buy_ins
	where id = p_id
	on conflict (id) do update set
		entrant_id = excluded.entrant_id, paid_at = excluded.paid_at,
		created_at = excluded.created_at, created_by = excluded.created_by;
end;
$$;

-- tbl_entity_join_requests → tbl_team_join_requests, same id.
create function private.tdc_mirror_back_join_request(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	if not exists (select 1 from public.tbl_entity_join_requests where id = p_id) then
		delete from public.tbl_team_join_requests where id = p_id;
		return;
	end if;

	insert into public.tbl_team_join_requests (id, created_at, team_id, player_id)
	select r.id, r.created_at, r.entity_id, r.player_id
	from public.tbl_entity_join_requests r
	where r.id = p_id
	on conflict (id) do update set
		created_at = excluded.created_at, team_id = excluded.team_id, player_id = excluded.player_id;
end;
$$;

-- One trigger function for the four: a row's old key (a delete, or an update
-- that moves it) and its new key each copied back.
create function private.tdc_mirror_back_leaves_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	if tg_table_name = 'tbl_round_rules' then
		if tg_op in ('UPDATE', 'DELETE') then
			perform private.tdc_mirror_back_round_rules(old.stage_id, old.bracket, old.round);
		end if;
		if tg_op in ('INSERT', 'UPDATE') then
			perform private.tdc_mirror_back_round_rules(new.stage_id, new.bracket, new.round);
		end if;
	elsif tg_table_name = 'tbl_posters' then
		if tg_op in ('UPDATE', 'DELETE') then
			perform private.tdc_mirror_back_poster(old.competition_id);
		end if;
		if tg_op in ('INSERT', 'UPDATE') then
			perform private.tdc_mirror_back_poster(new.competition_id);
		end if;
	elsif tg_table_name = 'tbl_entry_buy_ins' then
		perform private.tdc_mirror_back_buy_in(coalesce(new.id, old.id));
	elsif tg_table_name = 'tbl_entity_join_requests' then
		perform private.tdc_mirror_back_join_request(coalesce(new.id, old.id));
	else
		raise exception 'TDC (Error): no copy back for %.', tg_table_name;
	end if;
	return null;
end;
$$;

create trigger tbl_round_rules_a_mirror_back after insert or update or delete on public.tbl_round_rules
	for each row execute function private.tdc_mirror_back_leaves_trg();
create trigger tbl_posters_a_mirror_back after insert or update or delete on public.tbl_posters
	for each row execute function private.tdc_mirror_back_leaves_trg();
create trigger tbl_entry_buy_ins_a_mirror_back after insert or update or delete on public.tbl_entry_buy_ins
	for each row execute function private.tdc_mirror_back_leaves_trg();
create trigger tbl_entity_join_requests_a_mirror_back after insert or update or delete on public.tbl_entity_join_requests
	for each row execute function private.tdc_mirror_back_leaves_trg();

revoke execute on function private.tdc_mirror_back_round_rules(uuid, text, integer) from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_poster(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_buy_in(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_join_request(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_leaves_trg() from public, anon, authenticated;
