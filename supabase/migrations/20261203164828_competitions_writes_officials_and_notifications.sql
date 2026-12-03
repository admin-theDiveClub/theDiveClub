-- Competitions redesign, step 4, stage 3, the writes: row 5, first part, the
-- rows that stay (competitions-functions.md, stage 3 table, row 5;
-- STATUS-detail RD1). tbl_competition_roles and tbl_notifications keep their
-- rows: as with connect requests (20261203145540) and matches
-- (20261203160712), their writers now fill competition_id themselves, still
-- writing the old columns (the pages read them until step 5), and the
-- mirror's before-triggers go.
--
--   An official's competition: their tournament's or league season's.
--   Writers: tdc_add_competition_role, tdc_add_league_role,
--   tdc_create_tournament, tdc_next_tournament, tdc_create_league_season
--   (their creator as director). Removing one needs nothing.
--   private.tdc_merge_players writes both (step 2) and stays until step 7.
--   A notification's competition: its tournament's, else the league season
--   its link names (?s=), as the mirror read it. Writer: private.tdc_notify
--   (private.tdc_notify_collapsing writes through it, or changes only the
--   words).
--
-- tbl_venues keeps its trigger (Claude's, 3 Dec): a venue's count is still
-- its tables (tbl_venue_tables), venues are added by migrations, not by a
-- function, and the trigger is the one place that makes a new venue's
-- tables; it goes with the count in step 7.

CREATE OR REPLACE FUNCTION public.tdc_add_competition_role(p_tournament_id uuid, p_player_id uuid, p_role text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_id uuid;
begin
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can appoint its officials.';
	end if;

	if not exists (select 1 from public.tbl_competition_role_types where key = p_role) then
		raise exception 'TDC (Error): there is no role called %.', p_role;
	end if;

	if not exists (select 1 from public.tbl_players where id = p_player_id) then
		raise exception 'TDC (Error): no player with id %.', p_player_id;
	end if;

	insert into public.tbl_competition_roles (created_by, tournament_id, competition_id, player_id, role)
	values ((select auth.uid()), p_tournament_id, p_tournament_id, p_player_id, p_role)
	on conflict (tournament_id, player_id, role) do update set role = excluded.role
	returning id into v_id;

	return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_add_league_role(p_league_season_id uuid, p_player_id uuid, p_role text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_id uuid;
begin
	if not exists (select 1 from public.tbl_league_seasons where id = p_league_season_id) then
		raise exception 'TDC (Error): league season % not found.', p_league_season_id;
	end if;

	if not private.tdc_can_run_league(p_league_season_id) then
		raise exception 'Only the people running this league can appoint its officials.';
	end if;

	if not exists (select 1 from public.tbl_competition_role_types where key = p_role) then
		raise exception 'TDC (Error): there is no role called %.', p_role;
	end if;

	if not exists (select 1 from public.tbl_players where id = p_player_id) then
		raise exception 'TDC (Error): no player with id %.', p_player_id;
	end if;

	insert into public.tbl_competition_roles (created_by, league_season_id, competition_id, player_id, role)
	values ((select auth.uid()), p_league_season_id, p_league_season_id, p_player_id, p_role)
	on conflict (league_season_id, player_id, role) where league_season_id is not null
		do update set role = excluded.role
	returning id into v_id;

	return v_id;
end;
$function$
;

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
		insert into public.tbl_seasons (created_by, name, starts_on, ends_on)
		values ((select auth.uid()), trim(coalesce(p_season_name, p_name)), p_starts_on, p_ends_on)
		returning id into v_season;
	elsif not exists (select 1 from public.tbl_seasons where id = v_season) then
		raise exception 'TDC (Error): season % not found.', v_season;
	end if;

	if exists (
		select 1 from public.tbl_league_seasons where league_id = p_league_id and season_id = v_season
	) then
		raise exception 'This league already has a season for that period.';
	end if;

	insert into public.tbl_league_seasons (created_by, league_id, season_id, name, rules_overrides, max_reserves)
	values ((select auth.uid()), p_league_id, v_season, trim(p_name), p_rules_overrides, p_max_reserves)
	returning id into v_id;

	insert into public.tbl_competition_roles (created_by, league_season_id, competition_id, player_id, role)
	values ((select auth.uid()), v_id, v_id, v_me, 'director');

	-- Where it is played follows from the season before (UV, 5 Nov), less any
	-- venue that has since closed. A first season starts with none.
	insert into public.tbl_league_season_venues (league_season_id, venue_id, position, created_by)
	select v_id, sv.venue_id, sv.position, (select auth.uid())
	from public.tbl_league_season_venues sv
	join public.tbl_venues v on v.id = sv.venue_id and v.active
	where sv.league_season_id = (
		select ls.id from public.tbl_league_seasons ls
		where ls.league_id = p_league_id and ls.id <> v_id
		order by ls.created_at desc
		limit 1
	);

	return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_create_tournament(p_name text, p_rules jsonb, p_format text DEFAULT 'single_elimination'::text, p_venue_id uuid DEFAULT NULL::uuid, p_starts_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_max_entrants integer DEFAULT NULL::integer, p_entry_fee_credits integer DEFAULT 0, p_entry_mode text DEFAULT 'td_only'::text, p_paid_confirms boolean DEFAULT false, p_progression text DEFAULT NULL::text, p_create_matches text DEFAULT NULL::text, p_third_place boolean DEFAULT NULL::boolean, p_is_listed boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me uuid;
	v_id uuid;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): no player profile for this account.';
	end if;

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
	insert into public.tbl_tournaments
		(created_by, venue_id, name, format, rules, starts_at, max_entrants, entry_fee_credits,
		 entry_mode, paid_confirms, progression, create_matches, third_place, is_listed)
	values
		((select auth.uid()), p_venue_id, trim(p_name), p_format, p_rules,
		 p_starts_at, p_max_entrants, coalesce(p_entry_fee_credits, 0),
		 coalesce(p_entry_mode, 'td_only'), coalesce(p_paid_confirms, false),
		 coalesce(p_progression, 'automatic'),
		 coalesce(p_create_matches, 'manual'),
		 coalesce(p_third_place, false),
		 coalesce(p_is_listed, false))
	returning id into v_id;

	-- Whoever made it runs it, or nobody does and it cannot be changed.
	insert into public.tbl_competition_roles (created_by, tournament_id, competition_id, player_id, role)
	values ((select auth.uid()), v_id, v_id, v_me, 'director');

	-- After the role, because publishing asks whether the caller runs it.
	if coalesce(p_is_listed, false) then
		perform public.tdc_publish_poster(v_id, false, false, true);
	end if;

	return v_id;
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
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_notify(p_player_id uuid, p_category text, p_kind text, p_title text, p_body text DEFAULT NULL::text, p_link text DEFAULT NULL::text, p_match_id uuid DEFAULT NULL::uuid, p_tournament_id uuid DEFAULT NULL::uuid, p_actor_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_has_account boolean;
	v_id uuid;
begin
	if p_player_id is null then return null; end if;

	-- Telling somebody what they just did themselves.
	if p_actor_id is not null and p_actor_id = p_player_id then
		return null;
	end if;

	-- A walk-in has no account and can never read this, so the row would be
	-- unreachable. tdc_merge_players carries a walk-in's history into a real
	-- account when they sign up, but it cannot deliver messages backwards in
	-- time, and a pile of unread rows arriving on day one is noise.
	select user_id is not null into v_has_account
	from public.tbl_players where id = p_player_id;

	if v_has_account is not true then
		return null;
	end if;

	insert into public.tbl_notifications
		(player_id, category, kind, title, body, link, match_id, tournament_id, competition_id)
	values
		(p_player_id, p_category, p_kind, trim(p_title), p_body, p_link,
		 p_match_id, p_tournament_id,
		 -- Its competition (stage 3, row 5): the tournament's, else the league
		 -- season its link names (?s=), as the mirror read it.
		 coalesce(p_tournament_id, (
			select c.id from public.tbl_competitions c
			where p_link ~ '[?&]s=[0-9a-f-]{36}'
				and c.id = substring(p_link from '[?&]s=([0-9a-f-]{36})')::uuid)))
	returning id into v_id;

	return v_id;
end;
$function$
;


drop trigger tbl_competition_roles_a_mirror on public.tbl_competition_roles;
drop trigger tbl_notifications_a_mirror on public.tbl_notifications;
