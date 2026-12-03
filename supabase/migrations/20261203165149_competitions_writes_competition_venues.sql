-- Competitions redesign, step 4, stage 3, the writes: row 5, second part,
-- where a competition is played (competitions-functions.md, stage 3 table,
-- row 5; STATUS-detail RD1). The tables move as the rows before did
-- (20261203144721 gives the method).
--
--   tbl_league_season_venues and tbl_tournament_venues → tbl_competition_venues,
--   the same columns. Writers: tdc_set_league_season_venues,
--   tdc_set_tournament_venues, and the copies tdc_create_league_season and
--   tdc_next_tournament make from the season or tournament before. A trigger
--   on tbl_competition_venues copies every write back to the old table of the
--   competition's kind, and the competition's tables follow the change
--   (private.tdc_mirror_competition_tables: its listed tables at its first
--   venue, each fixture's moved by number, as before).

CREATE OR REPLACE FUNCTION public.tdc_set_league_season_venues(p_league_season_id uuid, p_venue_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_already uuid[];
begin
	if not private.tdc_can_run_league(p_league_season_id) then
		raise exception 'Only the people running this league can change where it is played.';
	end if;

	select array_agg(venue_id) into v_already
	from public.tbl_competition_venues where competition_id = p_league_season_id;

	perform private.tdc_check_venue_list(p_venue_ids, v_already);

	delete from public.tbl_competition_venues where competition_id = p_league_season_id;

	insert into public.tbl_competition_venues (competition_id, venue_id, position, created_by)
	select p_league_season_id, x.id, x.n, (select auth.uid())
	from unnest(p_venue_ids) with ordinality as x(id, n);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_tournament_venues(p_tournament_id uuid, p_venue_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_already uuid[];
	v_p       public.tbl_tournament_posters%rowtype;
begin
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change where it is played.';
	end if;

	select array_agg(venue_id) into v_already
	from public.tbl_competition_venues where competition_id = p_tournament_id;

	perform private.tdc_check_venue_list(p_venue_ids, v_already);

	delete from public.tbl_competition_venues where competition_id = p_tournament_id;

	insert into public.tbl_competition_venues (competition_id, venue_id, position, created_by)
	select p_tournament_id, x.id, x.n, (select auth.uid())
	from unnest(p_venue_ids) with ordinality as x(id, n);

	select * into v_p from public.tbl_tournament_posters where tournament_id = p_tournament_id;
	if v_p.tournament_id is not null then
		perform public.tdc_publish_poster(p_tournament_id, v_p.include_entrants, v_p.include_draw);
	end if;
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
$function$
;


drop trigger tbl_league_season_venues_a_mirror on public.tbl_league_season_venues;
drop trigger tbl_tournament_venues_a_mirror on public.tbl_tournament_venues;

create function private.tdc_mirror_back_competition_venue_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_c uuid := coalesce(new.competition_id, old.competition_id);
	v_v uuid := coalesce(new.venue_id, old.venue_id);
	v   public.tbl_competition_venues;
begin
	if tg_op = 'UPDATE' and (old.competition_id, old.venue_id) is distinct from (new.competition_id, new.venue_id) then
		delete from public.tbl_league_season_venues where league_season_id = old.competition_id and venue_id = old.venue_id;
		delete from public.tbl_tournament_venues where tournament_id = old.competition_id and venue_id = old.venue_id;
	end if;

	select * into v from public.tbl_competition_venues where competition_id = v_c and venue_id = v_v;

	if private.tdc_is_league_season(v_c) then
		if v.competition_id is null then
			delete from public.tbl_league_season_venues where league_season_id = v_c and venue_id = v_v;
		else
			insert into public.tbl_league_season_venues (league_season_id, venue_id, position, created_at, created_by)
			values (v.competition_id, v.venue_id, v.position, v.created_at, v.created_by)
			on conflict (league_season_id, venue_id) do update set
				position = excluded.position, created_at = excluded.created_at, created_by = excluded.created_by;
		end if;
	elsif private.tdc_is_tournament(v_c) then
		if v.competition_id is null then
			delete from public.tbl_tournament_venues where tournament_id = v_c and venue_id = v_v;
		else
			insert into public.tbl_tournament_venues (tournament_id, venue_id, position, created_at, created_by)
			values (v.competition_id, v.venue_id, v.position, v.created_at, v.created_by)
			on conflict (tournament_id, venue_id) do update set
				position = excluded.position, created_at = excluded.created_at, created_by = excluded.created_by;
		end if;
	end if;

	-- Its tables follow where it is played (as the old venues' mirror did).
	if exists (select 1 from public.tbl_competitions where id = v_c) then
		perform private.tdc_mirror_competition_tables(v_c);
	end if;
	return null;
end;
$$;

create trigger tbl_competition_venues_a_mirror_back after insert or update or delete on public.tbl_competition_venues
	for each row execute function private.tdc_mirror_back_competition_venue_trg();

revoke execute on function private.tdc_mirror_back_competition_venue_trg() from public, anon, authenticated;
