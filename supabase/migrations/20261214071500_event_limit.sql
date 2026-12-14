-- Anyone signed in may run tournaments and leagues, three unfinished at once
-- (UV, 14 Dec; DECISIONS 14 Dec, "Anybody may run an event, three at a time").
--
--   1. What counts: an event (a tournament or a league's season) its maker has
--      not finished, whichever page made it, so a next tournament and a new
--      season count too. Finished and cancelled ones do not (UV, 14 Dec). A
--      league with no season yet counts as one, or they could be made without
--      end. Whoever is only added to run one does not use a place.
--   2. Who has no limit: an owner of any venue, the site owner among them.
--      A venue's admins and staff have it.
--   3. Where it is asked: the four functions that make an event, and the two
--      that set a status by hand, when a finished or cancelled one is opened
--      again (UV, 14 Dec), as its maker's three. An owner may open anybody's.
--   4. A demo is never counted or refused: nothing it makes is kept.
--
-- The six functions are patched from their live text: only the lines that ask
-- are new.

-- ── 1. The rule ──
create function private.tdc_event_limit_words(p_user uuid, p_except uuid default null, p_reopen boolean default false)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
	c_most constant integer := 3;
	v_n integer;
begin
	-- Null: nothing stands in the way. p_except is the event, or the league with
	-- no season yet, that is being opened or given its season
	if p_user is null or private.tdc_in_demo() then
		return null;
	end if;
	if exists (
		select 1 from public.tbl_venue_staff s
		where s.role = 'owner' and s.user_id in (p_user, (select auth.uid()))
	) then
		return null;
	end if;

	select count(*) into v_n from (
		select 1 from public.tbl_competitions c
		where c.created_by = p_user and c.id is distinct from p_except
			and (case when private.tdc_is_tournament(c.id) then private.tdc_tournament_status(c.id) else c.status end)
				not in ('complete', 'cancelled')
		union all
		select 1 from public.tbl_series s
		where s.created_by = p_user and s.called = 'league' and s.id is distinct from p_except
			and not exists (select 1 from public.tbl_competitions c where c.series_id = s.id)
	) x;
	if v_n < c_most then
		return null;
	end if;

	return case
		when not p_reopen then format('You have %s events that are not finished, the most at once. Finish one to start another.', v_n)
		when p_user = (select auth.uid()) then format('You have %s other events that are not finished, the most at once. Finish one to open this again.', v_n)
		else format('Whoever made this has %s other events that are not finished, the most at once. One has to finish before this opens again.', v_n)
	end;
end;
$$;
revoke all on function private.tdc_event_limit_words(uuid, uuid, boolean) from public, anon, authenticated, service_role;

create function private.tdc_check_event_limit(p_user uuid, p_except uuid default null, p_reopen boolean default false)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
	v_words text;
begin
	-- One at a time for one person, so two made at the same moment cannot both
	-- be the third
	if p_user is not null and not private.tdc_in_demo() then
		perform pg_advisory_xact_lock(hashtextextended('tdc_event_limit:' || p_user::text, 0));
	end if;
	v_words := private.tdc_event_limit_words(p_user, p_except, p_reopen);
	if v_words is not null then
		raise exception '%', v_words;
	end if;
end;
$$;
revoke all on function private.tdc_check_event_limit(uuid, uuid, boolean) from public, anon, authenticated, service_role;

-- For the pages, to say it before a name is typed: the sentence, or null
create function public.tdc_event_limit()
returns text language sql stable security definer set search_path = '' as $$
	select private.tdc_event_limit_words((select auth.uid()));
$$;
revoke all on function public.tdc_event_limit() from public, anon;
grant execute on function public.tdc_event_limit() to authenticated;

-- ── 2. A new tournament ──
CREATE OR REPLACE FUNCTION public.tdc_create_tournament(p_name text, p_rules jsonb, p_format text DEFAULT 'single_elimination'::text, p_venue_id uuid DEFAULT NULL::uuid, p_starts_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_max_entrants integer DEFAULT NULL::integer, p_entry_fee_credits integer DEFAULT 0, p_entry_mode text DEFAULT 'td_only'::text, p_paid_confirms boolean DEFAULT false, p_progression text DEFAULT NULL::text, p_create_matches text DEFAULT NULL::text, p_third_place boolean DEFAULT NULL::boolean, p_is_listed boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me uuid;
	v_id uuid;
	v_r  public.tbl_tournaments;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): no player profile for this account.';
	end if;

	-- Three unfinished at once (20261214071500)
	perform private.tdc_check_event_limit((select auth.uid()));

	-- A tournament attached to a venue has to be tied there by its owner or
	-- admin (UV, 17 Nov; staff before). Without a venue, anyone may run one —
	-- that is the open tier.
	if p_venue_id is not null
		and not private.tdc_has_venue_role(p_venue_id, array['owner', 'admin']) then
		raise exception 'Only an owner or admin of that venue can run a tournament there.';
	end if;

	-- Validated by the same function the match page uses, so a tournament can
	-- never hold a ruleset its own matches would refuse.
	perform private.tdc_check_match_rules(p_rules);

	-- Null on any of the three new ones means "leave the column default alone",
	-- so a caller that does not care is unchanged by their existence.
	-- Its series, competition and stage (stage 3, row 5), as the move made them.
	v_r.created_by        := (select auth.uid());
	v_r.venue_id          := p_venue_id;
	v_r.name              := trim(p_name);
	v_r.format            := p_format;
	v_r.rules             := p_rules;
	v_r.starts_at         := p_starts_at;
	v_r.max_entrants      := p_max_entrants;
	v_r.entry_fee_credits := coalesce(p_entry_fee_credits, 0);
	v_r.entry_mode        := coalesce(p_entry_mode, 'td_only');
	v_r.paid_confirms     := coalesce(p_paid_confirms, false);
	v_r.progression       := coalesce(p_progression, 'automatic');
	v_r.create_matches    := coalesce(p_create_matches, 'manual');
	v_r.third_place       := coalesce(p_third_place, false);
	v_r.is_listed         := coalesce(p_is_listed, false);
	v_id := private.tdc_put_tournament(v_r);

	-- Whoever made it runs it, or nobody does and it cannot be changed.
	insert into public.tbl_competition_roles (created_by, tournament_id, competition_id, player_id, role)
	values ((select auth.uid()), v_id, v_id, v_me, 'director');

	-- After the role, because publishing asks whether the caller runs it.
	if coalesce(p_is_listed, false) then
		perform public.tdc_publish_poster(v_id, false, false, true);
	end if;

	return v_id;
end;
$function$;

-- ── 3. A recurring tournament's next one ──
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

-- ── 4. A new league ──
CREATE OR REPLACE FUNCTION public.tdc_create_league(p_name text, p_rules jsonb, p_venue_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_id uuid;
	v_put public.tbl_leagues%rowtype;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	if not exists (select 1 from public.tbl_players where user_id = (select auth.uid())) then
		raise exception 'TDC (Error): no player profile for this account.';
	end if;

	-- Three unfinished at once (20261214071500)
	perform private.tdc_check_event_limit((select auth.uid()));

	-- A league attached to a venue gives that venue's staff the running of it,
	-- so only its owner or admin may attach one (UV, 5 Nov). Without a venue
	-- anyone may run one — the open tier, as for tournaments.
	if p_venue_id is not null
		and not private.tdc_has_venue_role(p_venue_id, array['owner', 'admin']) then
		raise exception 'Only an owner or admin of that venue can run a league there.';
	end if;

	perform private.tdc_check_league_rules(p_rules);

	-- Notes are not carried (A29): nothing shows them, and no page sends any.
	if nullif(trim(p_notes), '') is not null then
		raise exception 'TDC (Error): a league''s notes are no longer kept.';
	end if;

	-- Its series, which keeps its venue and team size for its seasons (UV,
	-- 3 Dec).
	v_put.created_by := (select auth.uid());
	v_put.venue_id   := p_venue_id;
	v_put.name       := trim(p_name);
	v_put.rules      := p_rules;
	v_id := private.tdc_put_league(v_put);

	return v_id;
end;
$function$;

-- ── 5. A league's season: its first takes the place the league already has ──
CREATE OR REPLACE FUNCTION public.tdc_create_league_season(p_league_id uuid, p_name text, p_season_name text DEFAULT NULL::text, p_starts_on date DEFAULT NULL::date, p_ends_on date DEFAULT NULL::date, p_season_id uuid DEFAULT NULL::uuid, p_rules_overrides jsonb DEFAULT '{}'::jsonb, p_max_reserves integer DEFAULT 2)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me     uuid;
	v_league public.tbl_leagues%rowtype;
	v_season uuid := p_season_id;
	v_id     uuid;
	v_put    public.tbl_league_seasons%rowtype;
	v_start  date := p_starts_on;
	v_end    date := p_ends_on;
	v_pname  text;
begin
	select * into v_league from public.tbl_leagues where id = p_league_id;
	if v_league.id is null then
		raise exception 'TDC (Error): league % not found.', p_league_id;
	end if;

	if not private.tdc_can_manage_league(p_league_id) then
		raise exception 'Only the people running this league can open a season.';
	end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): no player profile for this account.';
	end if;

	-- Three unfinished at once (20261214071500)
	perform private.tdc_check_event_limit((select auth.uid()), p_league_id);

	p_rules_overrides := coalesce(p_rules_overrides, '{}'::jsonb);
	if jsonb_typeof(p_rules_overrides) <> 'object' then
		raise exception 'TDC (Error): the rule changes must be a json object.';
	end if;
	-- The merged result is what matches will freeze, so that is what is checked.
	-- An unknown key in the overrides shows up here as an unknown setting.
	perform private.tdc_check_league_rules(v_league.rules || p_rules_overrides);

	-- Before the insert: the column's check would refuse it anyway, with a
	-- message nobody can act on.
	if p_max_reserves is null or p_max_reserves not between 0 and 10 then
		raise exception 'Reserves allowed must be a number from 0 to 10.';
	end if;

	if v_season is null then
		-- A new period, made by the copy back with the season (stage 3, row 5).
		v_season := private.tdc_new_id();
		v_pname := trim(coalesce(p_season_name, p_name));
	elsif not exists (select 1 from public.tbl_seasons where id = v_season) then
		raise exception 'TDC (Error): season % not found.', v_season;
	else
		-- A period shared with another league's season: its dates.
		select starts_on, ends_on into v_start, v_end from public.tbl_seasons where id = v_season;
	end if;

	if exists (
		select 1 from public.tbl_league_seasons where league_id = p_league_id and season_id = v_season
	) then
		raise exception 'This league already has a season for that period.';
	end if;

	-- Its competition (stage 3, row 5); the copy back makes its old rows, in
	-- the period named here.
	perform set_config('tdc.season_period', jsonb_build_object('id', v_season, 'name', v_pname)::text, true);
	v_put.created_by      := (select auth.uid());
	v_put.league_id       := p_league_id;
	v_put.season_id       := v_season;
	v_put.name            := trim(p_name);
	v_put.rules_overrides := p_rules_overrides;
	v_put.max_reserves    := p_max_reserves;
	v_id := private.tdc_put_league_season(v_put, v_start, v_end);
	perform set_config('tdc.season_period', '', true);

	insert into public.tbl_competition_roles (created_by, league_season_id, competition_id, player_id, role)
	values ((select auth.uid()), v_id, v_id, v_me, 'director');

	-- Where it is played follows from the season before (UV, 5 Nov), less any
	-- venue that has since closed. A first season starts with none.
	insert into public.tbl_competition_venues (competition_id, venue_id, position, created_by)
	select v_id, sv.venue_id, sv.position, (select auth.uid())
	from public.tbl_competition_venues sv
	join public.tbl_venues v on v.id = sv.venue_id and v.active
	where sv.competition_id = (
		select ls.id from public.tbl_league_seasons ls
		where ls.league_id = p_league_id and ls.id <> v_id
		order by ls.created_at desc
		limit 1
	);

	return v_id;
end;
$function$;

-- ── 6. A tournament opened again by hand, or uncancelled ──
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
	v_r public.tbl_tournaments%rowtype;
	v_was text;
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

	-- The format and third place are fixed once the draw is filled (UV,
	-- 10 Dec): the draw is cleared first to change them, so a shuffle is
	-- never lost to a draw made again by seed (29 Nov's draft draw).
	if (p_format is not null and p_format <> v_t.format)
		or (p_third_place is not null and p_third_place <> v_t.third_place) then
		if exists (select 1 from public.tbl_tournament_fixtures where tournament_id = p_tournament_id) then
			raise exception 'The draw is filled, so the format is fixed. Clear the draw first to change it.';
		end if;
	end if;

	-- Notes are not carried (A29): nothing shows them, and no page sends any.
	if nullif(trim(p_notes), '') is not null then
		raise exception 'TDC (Error): a tournament''s notes are no longer kept.';
	end if;

	-- The status in force before, to tell held players when it becomes
	-- Running (below).
	v_was := private.tdc_tournament_status(p_tournament_id);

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

	-- Opened again by hand: one of its maker's three (20261214071500)
	if (p_status is not null or p_auto_status)
		and v_was in ('complete', 'cancelled')
		and private.tdc_tournament_status(p_tournament_id) not in ('complete', 'cancelled') then
		perform private.tdc_check_event_limit(v_t.created_by, p_tournament_id, true);
	end if;

	-- Running, by hand or by Automatic (UV, 10 Dec: "Only when we set
	-- running, we send out the notifications to players"): everybody in a
	-- match started while the status was held is told now.
	if (p_status is not null or p_auto_status)
		and v_was is distinct from 'in_progress'
		and private.tdc_tournament_status(p_tournament_id) = 'in_progress' then
		perform private.tdc_tell_held_matches(p_tournament_id);
	end if;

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

	return v_frozen;
end;
$function$;

-- ── 7. A season opened again ──
CREATE OR REPLACE FUNCTION public.tdc_set_league_season_status(p_league_season_id uuid, p_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_put public.tbl_league_seasons%rowtype;
begin
	if not exists (select 1 from public.tbl_league_seasons where id = p_league_season_id) then
		raise exception 'TDC (Error): league season % not found.', p_league_season_id;
	end if;

	if not private.tdc_can_run_league(p_league_season_id) then
		raise exception 'Only the league director can change the league''s status.';
	end if;

	if p_status is null or p_status not in ('taking_entries', 'running', 'on_break', 'finished') then
		raise exception 'TDC (Error): unknown league status "%".', p_status;
	end if;

	select * into v_put from public.tbl_league_seasons where id = p_league_season_id;
	-- Opened again: one of its maker's three (20261214071500)
	if v_put.status = 'finished' and p_status <> 'finished' then
		perform private.tdc_check_event_limit(v_put.created_by, p_league_season_id, true);
	end if;
	v_put.status := p_status;
	perform private.tdc_put_league_season(v_put, (select starts_on from public.tbl_seasons where id = v_put.season_id), (select ends_on from public.tbl_seasons where id = v_put.season_id));
end;
$function$;
