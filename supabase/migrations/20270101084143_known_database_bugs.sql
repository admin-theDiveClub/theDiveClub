-- The database's known bugs (audit of 1 Jan 2027, batch D; docs/STATUS.md).
-- Every function below is patched from its latest text (pg_get_functiondef on a
-- freshly reset local copy); only the lines named changed.
--
--   1. tdc_next_tournament (FA4): the team size, how a side plays, the reserves,
--      Pay on the site and where it is paid, and the table's columns are carried.
--      A single match's own win condition is not: it belongs to a place in a
--      draw, and the next one has no draw.
--   2. tdc_set_round_rules (FA5): a match whose result is approved or published
--      (a director's score included) is left alone and said, as an agreed or
--      abandoned one was, in place of refusing the whole change.
--   3. tdc_league_show_interest (FA19): a withdrawn or away player coming back
--      onto their own team, in a league where asking confirms, is refused while
--      the team is full, as coming back from away is. The league director is
--      still never held by the limit (tdc_add_league_entrant is unchanged).
--   4. tdc_clear_match_lag (FA23): refused on an approved or published card too,
--      as tdc_update_match_settings is (private.tdc_card_is_locked), in its words.
--   5. tdc_set_match_time (FA29): a social match's own words. A league match keeps
--      the league's; a social team match names its maker and captains; otherwise
--      it is the match's referee.
--   6. tdc_delete_shop_category (FA15): the words say what works, moving.
--   7. tdc_remove_league_entrant: a singles player with a match made, or a
--      walkover given to them, is refused in plain words before the fixture's
--      own check is broken.
--   8. Four private helpers had no search_path (the advisor): set to '' as
--      every other function's. They call built-ins only, so nothing else moves.

-- ── 1. public.tdc_next_tournament ──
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
	v_r    public.tbl_tournaments;
	v_c    public.tbl_competitions;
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

	-- Three unfinished at once (20261214071500)
	perform private.tdc_check_event_limit((select auth.uid()));

	-- A new competition in the same series (stage 3, row 5).
	v_r.created_by        := (select auth.uid());
	v_r.venue_id          := v_from.venue_id;
	v_r.name              := coalesce(nullif(trim(p_name), ''), v_from.name);
	v_r.format            := v_from.format;
	v_r.rules             := v_from.rules;
	v_r.starts_at         := p_starts_at;
	v_r.max_entrants      := v_from.max_entrants;
	v_r.entry_fee_credits := v_from.entry_fee_credits;
	v_r.entry_mode        := v_from.entry_mode;
	v_r.paid_confirms     := v_from.paid_confirms;
	v_r.progression       := v_from.progression;
	v_r.create_matches    := v_from.create_matches;
	v_r.third_place       := v_from.third_place;
	v_r.is_listed         := v_from.is_listed;
	v_r.is_recurring      := true;
	v_r.series_id         := coalesce(v_from.series_id, v_from.id);
	v_r.format_options    := v_from.format_options;
	v_id := private.tdc_put_tournament(v_r);
	update public.tbl_competitions n
	set entry_fee_in = o.entry_fee_in, entry_fee_cash = o.entry_fee_cash, entry_fee_currency = o.entry_fee_currency, prize = o.prize
	from public.tbl_competitions o
	where n.id = v_id and o.id = p_from_id;

	-- Whether matches start on their own, carried as every setting is
	-- (tbl_stages.auto_start, 5 Dec)
	update public.tbl_stages ns
	set auto_start = os.auto_start
	from public.tbl_stages os
	where ns.competition_id = v_id and ns.position = 1
		and os.competition_id = p_from_id and os.position = 1;

	-- Each round's own rules. A round with no fixture yet is still a round
	-- number, so they apply as soon as the draw has that round.
	insert into public.tbl_round_rules (stage_id, bracket, round, rules, created_by)
	select ns.id, r.bracket, r.round, r.rules, (select auth.uid())
	from public.tbl_round_rules r
	join public.tbl_stages os on os.id = r.stage_id and os.competition_id = p_from_id and os.position = 1
	join public.tbl_stages ns on ns.competition_id = v_id and ns.position = 1;

	-- Where it is played: the venues the last one already listed, so nobody
	-- is choosing a venue here (tdc_check_venue_list asks only of new ones).
	insert into public.tbl_competition_venues (competition_id, venue_id, position, created_by)
	select v_id, v.venue_id, v.position, (select auth.uid())
	from public.tbl_competition_venues v
	where v.competition_id = p_from_id;

	-- Everybody who runs it (UV), and whoever made this one a director too, or
	-- they could not run what they just made.
	insert into public.tbl_competition_roles (created_by, tournament_id, competition_id, player_id, role)
	select (select auth.uid()), v_id, v_id, r.player_id, r.role
	from public.tbl_competition_roles r
	where r.tournament_id = p_from_id;

	insert into public.tbl_competition_roles (created_by, tournament_id, competition_id, player_id, role)
	values ((select auth.uid()), v_id, v_id, v_me, 'director')
	on conflict on constraint tbl_competition_roles_one_each do nothing;

	-- The settings on the competition itself (FA4, 1 Jan), after the roles.
	-- The team size, how a side plays and the reserves, through the function
	-- that sets them (nobody is entered yet, so it cannot refuse).
	select * into v_c from public.tbl_competitions where id = p_from_id;
	perform public.tdc_set_sides(v_id, v_c.side_size,
		case when v_c.play = 'together' and v_c.scotch then 'scotch_doubles'
			when v_c.play = 'together' then 'doubles' else 'singles' end,
		v_c.max_reserves);
	-- Pay on the site as it is on the last one, and where it is paid if that
	-- venue is still listed. Copied, not set: a switch the last one holds with
	-- nowhere to pay (no venue, or one not selling credits) pays nothing there
	-- and nothing here, and must not stop the next one being made.
	update public.tbl_competitions
	set pay_online = v_c.pay_online,
		pay_venue_id = (select cv.venue_id from public.tbl_competition_venues cv
			where cv.competition_id = v_id and cv.venue_id = v_c.pay_venue_id)
	where id = v_id;
	-- The table's columns, in place of the usual ones the new one was given.
	if exists (select 1 from public.tbl_standing_columns where competition_id = p_from_id) then
		delete from public.tbl_standing_columns where competition_id = v_id;
		insert into public.tbl_standing_columns
			(created_by, competition_id, scope, position, name, equation, decimals, rank_priority, higher_first)
		select (select auth.uid()), v_id, c.scope, c.position, c.name, c.equation, c.decimals, c.rank_priority, c.higher_first
		from public.tbl_standing_columns c
		where c.competition_id = p_from_id;
	end if;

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
$function$;

-- ── 2. public.tdc_set_round_rules ──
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
				coalesce(private.tdc_is_published(f.match_id), false) as published,
				m.status
			from public.tbl_tournament_fixtures f
			join public.tbl_matches m on m.id = f.match_id
			where f.tournament_id = p_tournament_id
				and f.bracket = p_bracket
				and f.round = any(v_rounds)
			order by f.round, f."position"
		loop
			-- A settled card (agreed, approved or published, as
			-- private.tdc_card_is_locked) and an abandoned match are over.
			-- tdc_update_match_settings refuses them, and one exception in
			-- the middle of a loop would take the whole batch with it, so
			-- they are filtered here and reported rather than attempted
			-- (FA5, 1 Jan: a published or approved one refused the whole change).
			if v_m.card_state in ('agreed', 'approved') or v_m.published or v_m.status = 'abandoned' then
				v_skipped := v_skipped || jsonb_build_object(
					'round', v_m.round, 'position', v_m."position",
					'frames', v_m.frames,
					'why', case when v_m.status = 'abandoned' then 'the match was abandoned'
						when v_m.card_state = 'approved' then 'its result is approved'
						when v_m.published then 'its result is published'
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

-- ── 3. public.tdc_league_show_interest ──
CREATE OR REPLACE FUNCTION public.tdc_league_show_interest(p_league_season_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_put public.tbl_league_season_entrants%rowtype;
	v_mode    text;
	v_paid    boolean;
	v_me      uuid;
	v_status  text;
	v_confirm boolean;
	v_e       public.tbl_league_season_entrants%rowtype;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select entry_mode, paid_confirms into v_mode, v_paid from public.tbl_league_seasons where id = p_league_season_id;
	if v_mode is null then
		raise exception 'TDC (Error): league season % not found.', p_league_season_id;
	end if;
	if v_mode = 'ld_only' then
		raise exception 'This league is not taking names. Speak to whoever runs it.';
	end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): no player profile for this account.';
	end if;

	select * into v_e from public.tbl_league_season_entrants
	where league_season_id = p_league_season_id and player_id = v_me;

	-- Somebody the director has suspended does not get back in by asking.
	if v_e.status = 'suspended' then
		raise exception 'Your place in this league has been suspended. Speak to whoever runs it.';
	end if;
	-- Already in, in a way that asking again cannot improve.
	if v_e.status in ('active', 'interested') then
		return v_e.status;
	end if;

	v_status := case v_mode when 'self_confirm' then 'active' else 'interested' end;

	-- Back onto their team, withdrawn or away: the team's limit holds, as for
	-- coming back from away (tdc_set_team_player_active; FA19, 1 Jan).
	if v_status = 'active' and v_e.team_id is not null
		and private.tdc_team_active_players(v_e.team_id) >= private.tdc_team_limit(v_e.team_id) then
		raise exception '% is full: % of % active players. Ask your captain to mark somebody away first, or ask the league director.',
			(select name from public.tbl_teams where id = v_e.team_id),
			private.tdc_team_active_players(v_e.team_id), private.tdc_team_limit(v_e.team_id);
	end if;

	-- Name down is not confirmed. Only a self_confirm league with no payment
	-- step takes the asking as the confirmation. Anybody arriving here is
	-- new, withdrawn or inactive, so whatever confirmation they had before
	-- does not carry over: this is a fresh start.
	v_confirm := v_mode = 'self_confirm' and not v_paid;

	v_put := v_e;
	v_put.league_season_id := p_league_season_id;
	v_put.player_id        := v_me;
	v_put.added_by         := coalesce(v_e.added_by, (select auth.uid()));
	v_put.is_captain       := coalesce(v_e.is_captain, false);
	v_put.status           := v_status;
	v_put.confirmed_at     := case when v_confirm then coalesce(v_e.confirmed_at, now()) end;
	perform private.tdc_put_league_entrant(v_put);

	return v_status;
end;
$function$;

-- ── 4. public.tdc_clear_match_lag ──
CREATE OR REPLACE FUNCTION public.tdc_clear_match_lag(p_match_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_status text;
	v_breaks integer;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select status into v_status from public.tbl_matches where id = p_match_id;
	if v_status is null then
		raise exception 'TDC (Error): match % not found.', p_match_id;
	end if;

	if not private.tdc_can_edit_match(p_match_id) then
		raise exception 'You are not on this match and cannot change its settings.';
	end if;

	if v_status = 'abandoned' then
		raise exception 'This match was abandoned. Its settings can no longer be changed.';
	end if;

	-- Agreed, approved or published (FA23, 1 Jan): as tdc_update_match_settings,
	-- since moving card_version on quietly unpublished an approved result. A
	-- published card reads as agreed, but its players cannot reopen it.
	if private.tdc_card_is_locked(p_match_id) then
		if (private.tdc_card_state(p_match_id)->>'state') = 'agreed' and not private.tdc_is_published(p_match_id) then
			raise exception 'Both players have agreed this scorecard. Reopen it before changing anything.';
		end if;
		raise exception 'This result is settled. It has to be sent back before the match can be changed.';
	end if;

	update public.tbl_matches
	set first_break_side = null,
		card_version     = card_version + 1
	where id = p_match_id;

	v_breaks := public.tdc_rederive_break_sides(p_match_id);

	return jsonb_build_object('breaks_changed', v_breaks);
end;
$function$;

-- ── 5. public.tdc_set_match_time ──
CREATE OR REPLACE FUNCTION public.tdc_set_match_time(p_match_id uuid, p_scheduled_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_match public.tbl_matches%rowtype;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select * into v_match from public.tbl_matches where id = p_match_id;
	if v_match.id is null then
		raise exception 'TDC (Error): match % not found.', p_match_id;
	end if;

	if not private.tdc_can_edit_match(p_match_id) then
		raise exception 'Only the players in this match and venue staff can change when it is played.';
	end if;

	-- In a tournament or league the time is the director's (audit A3, 24 Oct).
	-- On a league match it also decides the lineup cutoff, which is counted
	-- back from it.
	if not private.tdc_can_change_match(p_match_id) then
		if private.tdc_match_competition(p_match_id) is not null then
			raise exception 'Only the people running this tournament can change when this match is played.';
		end if;
		if private.tdc_league_season_of_match(p_match_id) is not null then
			raise exception 'Only the people running this league can change when this match is played.';
		end if;
		-- A social match (FA29, 1 Jan), in tdc_can_change_match's order: a team
		-- match is its maker's and the captains'; else this is its referee.
		if private.tdc_social_team_match(p_match_id) then
			raise exception 'Only whoever made this match and the teams'' captains can change when it is played.';
		end if;
		raise exception 'A referee scores this match but can''t change when it is played. Ask whoever made it, or one of its players.';
	end if;

	-- A settled card is a match that has been played. Scheduling it is either a
	-- mistake or a sign the wrong match is open. Agreed, approved or published:
	-- "agreed" alone missed an approved competition card.
	if private.tdc_card_is_locked(p_match_id) then
		if private.tdc_match_competition(p_match_id) is not null
			or private.tdc_league_season_of_match(p_match_id) is not null then
			raise exception 'This result is settled. It has to be sent back before the match can be changed.';
		end if;
		raise exception 'This scorecard is settled and final.';
	end if;

	-- Far enough either side to cover a fixture list published a season ahead
	-- and a game being written up the morning after, while still catching a
	-- year typed wrong.
	if p_scheduled_at is not null
		and (p_scheduled_at < now() - interval '2 years' or p_scheduled_at > now() + interval '2 years') then
		raise exception 'TDC (Error): that date is more than two years away — check the year.';
	end if;

	update public.tbl_matches
	set scheduled_at = p_scheduled_at
	where id = p_match_id;

	return p_scheduled_at;
end;
$function$;

-- ── 6. public.tdc_delete_shop_category ──
CREATE OR REPLACE FUNCTION public.tdc_delete_shop_category(p_category_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_venue uuid;
begin
	select venue_id into v_venue from public.tbl_shop_categories where id = p_category_id;
	if v_venue is null or not private.tdc_can_manage_shop(v_venue) then
		raise exception 'Only owners and admins can manage the shop.';
	end if;
	if exists (select 1 from public.tbl_shop_products where category_id = p_category_id) then
		raise exception 'Move its products to another category first: a category with products can''t be deleted, even if they are switched off.';
	end if;
	delete from public.tbl_shop_categories where id = p_category_id;
end;
$function$;

-- ── 7. public.tdc_remove_league_entrant ──
CREATE OR REPLACE FUNCTION public.tdc_remove_league_entrant(p_entrant_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_league_season uuid;
	v_player        uuid;
begin
	select league_season_id, player_id into v_league_season, v_player
	from public.tbl_league_season_entrants where id = p_entrant_id;

	if v_league_season is null then
		raise exception 'TDC (Error): entrant % not found.', p_entrant_id;
	end if;

	if not private.tdc_can_run_league(v_league_season) then
		raise exception 'Only the people running this league can remove entrants.';
	end if;

	-- A singles player's place is their side of the fixtures: one that holds a
	-- match, or a walkover given to them, needs it (tbl_fixtures_match_has_both_sides,
	-- tbl_fixtures_awarded_has_a_reason), so say so before the table does.
	if exists (
		select 1 from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id and st.competition_id = v_league_season
		join public.tbl_entries en on en.competition_id = v_league_season
			and en.id in (f.home_entry_id, f.away_entry_id, f.advanced_entry_id)
		join public.tbl_entities so on so.id = en.entity_id and so.solo_player_id = v_player
		where f.match_id is not null or f.advanced_entry_id = en.id
	) then
		raise exception '% has a match in this league, so their place can''t be removed. Mark them withdrawn instead.',
			(select display_name from public.tbl_players where id = v_player);
	end if;

	perform private.tdc_drop_league_entrant(v_league_season, v_player);
end;
$function$;

-- ── 8. A fixed search_path ──
alter function private.tdc_bracket_order(integer) set search_path = '';
alter function private.tdc_required_score_rank(text) set search_path = '';
alter function private.tdc_editor_role(integer) set search_path = '';
alter function private.tdc_poster_rules(jsonb) set search_path = '';
