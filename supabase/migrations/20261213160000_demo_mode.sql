-- Demo mode: everything works, and nothing is kept (UV, 13 Dec;
-- docs/design/home-cue-sports.md §5, step 7).
--
-- The browser keeps the list of what was done in the demo. Each time a page
-- asks for anything, public.tdc_demo is given that list and the questions: it
-- runs the list through the site's own functions, answers the questions, and
-- undoes all of it. So the draw, the standings and every refusal are the real
-- ones, with no second copy of any rule.
--
--   1. Ids. A thing made in the demo is made again at every question, so it
--      must get the same id each time: every id the database makes is asked
--      from private.tdc_new_id, which counts them in a demo and is
--      gen_random_uuid everywhere else. (A match's events, its frame log and
--      its notices are timed by the clock, not the transaction, so their order
--      is right within one question.)
--   2. private.tdc_demo_call runs one function by name, as the API would: the
--      reader's own rights, its arguments by name. What cannot be tried is
--      private.tdc_demo_off: money, sign-in, ids and codes, where a count of
--      attempts has to be kept.
--   3. private.tdc_demo_read is a page's direct read of a table, the same way.
--   4. public.tdc_demo, for anyone signed in.

-- ── 1. Ids ──
create function private.tdc_in_demo()
returns boolean language sql stable set search_path = '' as $$
	-- Set only by public.tdc_demo, for as long as it runs
	select coalesce(current_setting('tdc.demo', true), '') <> '';
$$;

create function private.tdc_new_id()
returns uuid language plpgsql volatile set search_path = '' as $$
declare
	v text := current_setting('tdc.demo', true);
	v_made bigint;
begin
	if coalesce(v, '') = '' then
		return gen_random_uuid();
	end if;
	-- "which of the demo's acts : how many ids it has made". In order, so
	-- rows made at one moment still sort as they were made; somebody else's
	-- demo, at the same moment, has others, so neither waits on the other
	v_made := split_part(v, ':', 2)::bigint + 1;
	perform set_config('tdc.demo', split_part(v, ':', 1) || ':' || v_made, true);
	return ('de3' || substr(md5(coalesce((select auth.uid())::text, '')), 1, 5) || lpad(to_hex(split_part(v, ':', 1)::bigint), 8, '0') || '8000' || lpad(to_hex(v_made), 12, '0'))::uuid;
end;
$$;
comment on function private.tdc_new_id() is
	'Every id the database makes is asked from here, so a demo makes the same ones at each run (20261213160000). A new table''s id defaults to it.';
revoke all on function private.tdc_in_demo(), private.tdc_new_id() from public;
grant execute on function private.tdc_in_demo(), private.tdc_new_id() to authenticated, service_role;

alter table public.tbl_competition_roles alter column id set default private.tdc_new_id();
alter table public.tbl_competitions alter column id set default private.tdc_new_id();
alter table public.tbl_credit_ledger alter column id set default private.tdc_new_id();
alter table public.tbl_credit_top_ups alter column id set default private.tdc_new_id();
alter table public.tbl_device_logins alter column id set default private.tdc_new_id();
alter table public.tbl_entities alter column id set default private.tdc_new_id();
alter table public.tbl_entity_join_requests alter column id set default private.tdc_new_id();
alter table public.tbl_entries alter column id set default private.tdc_new_id();
alter table public.tbl_entry_buy_ins alter column id set default private.tdc_new_id();
alter table public.tbl_fixtures alter column id set default private.tdc_new_id();
alter table public.tbl_frame_change_accept alter column id set default private.tdc_new_id();
alter table public.tbl_frame_edit alter column id set default private.tdc_new_id();
alter table public.tbl_frame_participants alter column id set default private.tdc_new_id();
alter table public.tbl_frames alter column id set default private.tdc_new_id();
alter table public.tbl_identifier_verifications alter column id set default private.tdc_new_id();
alter table public.tbl_league_fixtures alter column id set default private.tdc_new_id();
alter table public.tbl_league_match_order alter column id set default private.tdc_new_id();
alter table public.tbl_league_match_resets alter column id set default private.tdc_new_id();
alter table public.tbl_league_match_squad alter column id set default private.tdc_new_id();
alter table public.tbl_league_season_entrants alter column id set default private.tdc_new_id();
alter table public.tbl_league_seasons alter column id set default private.tdc_new_id();
alter table public.tbl_league_standing_columns alter column id set default private.tdc_new_id();
alter table public.tbl_leagues alter column id set default private.tdc_new_id();
alter table public.tbl_match_events alter column id set default private.tdc_new_id();
alter table public.tbl_matches alter column id set default private.tdc_new_id();
alter table public.tbl_members alter column id set default private.tdc_new_id();
alter table public.tbl_notifications alter column id set default private.tdc_new_id();
alter table public.tbl_payment_connections alter column id set default private.tdc_new_id();
alter table public.tbl_payment_events alter column id set default private.tdc_new_id();
alter table public.tbl_player_connect_requests alter column id set default private.tdc_new_id();
alter table public.tbl_player_identifiers alter column id set default private.tdc_new_id();
alter table public.tbl_players alter column id set default private.tdc_new_id();
alter table public.tbl_pm_groups alter column id set default private.tdc_new_id();
alter table public.tbl_pm_items alter column id set default private.tdc_new_id();
alter table public.tbl_pm_links alter column id set default private.tdc_new_id();
alter table public.tbl_pm_people alter column id set default private.tdc_new_id();
alter table public.tbl_redeem_codes alter column id set default private.tdc_new_id();
alter table public.tbl_seasons alter column id set default private.tdc_new_id();
alter table public.tbl_series alter column id set default private.tdc_new_id();
alter table public.tbl_shop_categories alter column id set default private.tdc_new_id();
alter table public.tbl_shop_emails alter column id set default private.tdc_new_id();
alter table public.tbl_shop_order_lines alter column id set default private.tdc_new_id();
alter table public.tbl_shop_orders alter column id set default private.tdc_new_id();
alter table public.tbl_shop_products alter column id set default private.tdc_new_id();
alter table public.tbl_stages alter column id set default private.tdc_new_id();
alter table public.tbl_standing_columns alter column id set default private.tdc_new_id();
alter table public.tbl_team_join_requests alter column id set default private.tdc_new_id();
alter table public.tbl_teams alter column id set default private.tdc_new_id();
alter table public.tbl_title_groups alter column id set default private.tdc_new_id();
alter table public.tbl_titles alter column id set default private.tdc_new_id();
alter table public.tbl_tournament_buy_ins alter column id set default private.tdc_new_id();
alter table public.tbl_tournament_entrants alter column id set default private.tdc_new_id();
alter table public.tbl_tournament_fixtures alter column id set default private.tdc_new_id();
alter table public.tbl_tournaments alter column id set default private.tdc_new_id();
alter table public.tbl_venue_hours alter column id set default private.tdc_new_id();
alter table public.tbl_venue_staff alter column id set default private.tdc_new_id();
alter table public.tbl_venue_tables alter column id set default private.tdc_new_id();
alter table public.tbl_venues alter column id set default private.tdc_new_id();
alter table public.tbl_wallpapers alter column id set default private.tdc_new_id();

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

CREATE OR REPLACE FUNCTION private.tdc_put_tournament(r tbl_tournaments)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_series    uuid;
	v_new       boolean;
	v_stage     uuid;
	v_old_rules jsonb;
	v_rules4    jsonb;
begin
	if coalesce(r.create_matches, 'manual') <> 'manual' then
		raise exception 'TDC (Error): a tournament''s matches are started by hand, so "create matches" is manual.';
	end if;

	r.id                := coalesce(r.id, private.tdc_new_id());
	r.created_at        := coalesce(r.created_at, now());
	r.format            := coalesce(r.format, 'single_elimination');
	r.status            := coalesce(r.status, 'draft');
	r.status_manual     := coalesce(r.status_manual, false);
	r.entry_fee_credits := coalesce(r.entry_fee_credits, 0);
	r.sanctioned        := coalesce(r.sanctioned, false);
	r.third_place       := coalesce(r.third_place, false);
	r.progression       := coalesce(r.progression, 'automatic');
	r.entry_mode        := coalesce(r.entry_mode, 'td_only');
	r.paid_confirms     := coalesce(r.paid_confirms, false);
	r.is_listed         := coalesce(r.is_listed, false);
	r.next_match_number := coalesce(r.next_match_number, 1);
	r.is_recurring      := coalesce(r.is_recurring, false);
	r.format_options    := coalesce(r.format_options, '{}');
	r.auto_draw         := coalesce(r.auto_draw, true);
	v_series            := coalesce(r.series_id, r.id);
	v_rules4            := private.tdc_rules_v4(r.rules);
	v_new               := not exists (select 1 from public.tbl_competitions where id = r.id);
	if v_new then
		r.short_code    := coalesce(r.short_code, private.tdc_new_short_code('tournament'));
		r.short_code_by := coalesce(r.short_code_by, r.created_by);
	end if;

	-- Its series. "Recurring" is the series' (UV, 3 Dec); its name and rules
	-- are its first tournament's.
	select rules into v_old_rules from public.tbl_series where id = v_series;
	insert into public.tbl_series (id, created_at, created_by, name, called, recurring, rules)
	values (v_series, r.created_at, r.created_by, r.name, 'tournament', r.is_recurring, v_rules4)
	on conflict (id) do update set recurring = excluded.recurring
		where public.tbl_series.recurring is distinct from excluded.recurring;
	if r.id = v_series and v_old_rules is not null then
		update public.tbl_series
		set name = case when name_own then name else r.name end, rules = v_rules4, created_at = r.created_at, created_by = r.created_by
		where id = v_series
			and (name, rules, created_at, created_by) is distinct from (case when name_own then name else r.name end, v_rules4, r.created_at, r.created_by);
		if v_old_rules is distinct from v_rules4 then
			update public.tbl_competitions c
			set rules = (select coalesce(jsonb_object_agg(e.key, e.value), '{}')
				from jsonb_each((v_old_rules || c.rules) - 'version' - 'sport') e
				where v_rules4 -> e.key is distinct from e.value)
			where c.series_id = v_series and c.id <> r.id;
		end if;
	end if;

	-- Its competition: its rules are the keys that differ from its series'.
	insert into public.tbl_competitions (id, created_at, created_by, series_id, name, venue_id, status, status_manual,
		starts_on, rules, side_size, play, accounts_required, entry_mode, paid_confirms, payment_by,
		is_listed, public_shows_players, max_entries, max_reserves, captains_claim, join_requests,
		entry_fee_credits, sanctioned, picture_path, short_code, short_code_by, next_match_number)
	values (r.id, r.created_at, r.created_by, v_series, r.name, r.venue_id, r.status, r.status_manual,
		(r.starts_at at time zone 'Africa/Johannesburg')::date,
		(select coalesce(jsonb_object_agg(e.key, e.value), '{}')
			from jsonb_each(r.rules - 'team_size' - 'version') e
			where (select s.rules from public.tbl_series s where s.id = v_series) -> e.key is distinct from e.value),
		1, 'singles', false,
		case r.entry_mode when 'td_only' then 'director_only' else r.entry_mode end,
		r.paid_confirms, 'entry', r.is_listed, true, r.max_entrants, 0, false, false,
		r.entry_fee_credits, r.sanctioned, r.picture_path, r.short_code, r.short_code_by, r.next_match_number)
	on conflict (id) do update set
		created_at = excluded.created_at, created_by = excluded.created_by, series_id = excluded.series_id,
		name = excluded.name, venue_id = excluded.venue_id, status = excluded.status,
		status_manual = excluded.status_manual, starts_on = excluded.starts_on, rules = excluded.rules,
		entry_mode = excluded.entry_mode, paid_confirms = excluded.paid_confirms, is_listed = excluded.is_listed,
		max_entries = excluded.max_entries, entry_fee_credits = excluded.entry_fee_credits,
		sanctioned = excluded.sanctioned, picture_path = excluded.picture_path,
		short_code = excluded.short_code, short_code_by = excluded.short_code_by,
		next_match_number = excluded.next_match_number;

	-- Its stage, and the tables it uses.
	select id into v_stage from public.tbl_stages where competition_id = r.id and position = 1;
	if v_stage is null then
		insert into public.tbl_stages (competition_id, position, name, format, format_options, third_place,
			progression, auto_draw, starts_at, created_at, created_by)
		values (r.id, 1, r.name, r.format, r.format_options, r.third_place, r.progression, r.auto_draw,
			r.starts_at, r.created_at, r.created_by);
	else
		update public.tbl_stages
		set name = r.name, format = r.format, format_options = r.format_options, third_place = r.third_place,
			progression = r.progression, auto_draw = r.auto_draw, starts_at = r.starts_at,
			created_at = r.created_at, created_by = r.created_by
		where id = v_stage;
	end if;
	perform private.tdc_put_stage_tables(r.id, r.tables);

	if v_new then
		insert into public.tbl_posters (competition_id, generated_by, is_public, include_entrants, include_draw, snapshot)
		values (r.id, (select auth.uid()), true, true, true, '{}'::jsonb)
		on conflict (competition_id) do nothing;
		perform private.tdc_seed_tournament_standing_columns(r.id);
	end if;

	return r.id;
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_put_league_entrant(r tbl_league_season_entrants)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_id   uuid;
	v_solo uuid;
begin
	if (select side_size from public.tbl_competitions where id = r.league_season_id) > 1 then
		insert into public.tbl_members (id, created_at, added_by, player_id, entity_id, competition_id,
			is_captain, status, confirmed_at, paid_at)
		values (coalesce(r.id, private.tdc_new_id()), coalesce(r.created_at, now()), r.added_by, r.player_id, r.team_id,
			r.league_season_id, coalesce(r.is_captain, false), r.status, r.confirmed_at, r.paid_at)
		on conflict (competition_id, player_id) do update set
			entity_id = excluded.entity_id, is_captain = excluded.is_captain, status = excluded.status,
			confirmed_at = excluded.confirmed_at, paid_at = excluded.paid_at
		returning id into v_id;
		return v_id;
	end if;

	if r.status in ('inactive', 'suspended') then
		raise exception 'TDC (Error): a singles league''s player cannot be %: an entry is interested, in or withdrawn.', r.status;
	end if;
	if r.team_id is not null and exists (
		select 1 from public.tbl_entries en
		join public.tbl_entities so on so.id = en.entity_id
		where en.id = r.team_id and so.solo_player_id is distinct from r.player_id
	) then
		raise exception 'In a singles league a team is one player, and % already has theirs.',
			(select name from public.tbl_teams where id = r.team_id);
	end if;

	select id into v_solo from public.tbl_entities where solo_player_id = r.player_id;
	insert into public.tbl_entries (id, created_at, added_by, competition_id, entity_id, status, confirmed_at, paid_at)
	values (coalesce(r.id, private.tdc_new_id()), coalesce(r.created_at, now()), r.added_by, r.league_season_id, v_solo,
		case r.status when 'active' then 'confirmed' else r.status end, r.confirmed_at, r.paid_at)
	on conflict (competition_id, entity_id) do update set
		status = excluded.status, confirmed_at = excluded.confirmed_at, paid_at = excluded.paid_at;

	-- Its old row (the copy back has written it): the entrant's own id.
	return (select id from public.tbl_league_season_entrants
		where league_season_id = r.league_season_id and player_id = r.player_id);
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_put_league_season(ls tbl_league_seasons, p_starts date, p_ends date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_series public.tbl_series;
	v_before smallint;
	v_n      integer;
begin
	select * into v_series from public.tbl_series where id = ls.league_id;
	ls.id                   := coalesce(ls.id, private.tdc_new_id());
	ls.created_at           := coalesce(ls.created_at, now());
	ls.status               := coalesce(ls.status, 'taking_entries');
	ls.entry_mode           := coalesce(ls.entry_mode, 'ld_only');
	ls.paid_confirms        := coalesce(ls.paid_confirms, false);
	ls.is_listed            := coalesce(ls.is_listed, false);
	ls.max_reserves         := coalesce(ls.max_reserves, 2);
	ls.public_shows_players := coalesce(ls.public_shows_players, false);
	ls.rules_overrides      := coalesce(ls.rules_overrides, '{}');
	v_n := coalesce((ls.rules_overrides ->> 'team_size')::integer, v_series.side_size, 0);
	select side_size into v_before from public.tbl_competitions where id = ls.id;

	insert into public.tbl_competitions (id, created_at, created_by, series_id, name, venue_id, status, status_manual,
		starts_on, ends_on, rules, side_size, play, accounts_required, entry_mode, paid_confirms, payment_by,
		is_listed, public_shows_players, max_entries, max_reserves, captains_claim, join_requests,
		entry_fee_credits, sanctioned, next_match_number)
	values (ls.id, ls.created_at, ls.created_by, ls.league_id, ls.name, v_series.venue_id,
		case ls.status when 'taking_entries' then 'open' when 'running' then 'in_progress'
			when 'on_break' then 'on_break' when 'finished' then 'complete' end,
		true, p_starts, p_ends,
		ls.rules_overrides - 'team_size' - 'version' - 'sport',
		v_n, case when v_n = 1 then 'singles' else 'frame_by_frame' end, true,
		case ls.entry_mode when 'ld_only' then 'director_only' else ls.entry_mode end,
		ls.paid_confirms, case when v_n = 1 then 'entry' else 'member' end,
		ls.is_listed, ls.public_shows_players, null,
		case when v_n = 1 then 0 else ls.max_reserves end,
		v_n > 1, v_n > 1, 0, false, v_series.next_match_number)
	on conflict (id) do update set
		created_at = excluded.created_at, created_by = excluded.created_by, series_id = excluded.series_id,
		name = excluded.name, venue_id = excluded.venue_id, status = excluded.status,
		status_manual = excluded.status_manual, starts_on = excluded.starts_on, ends_on = excluded.ends_on,
		rules = excluded.rules, side_size = excluded.side_size, play = excluded.play,
		accounts_required = excluded.accounts_required, entry_mode = excluded.entry_mode,
		paid_confirms = excluded.paid_confirms, payment_by = excluded.payment_by,
		is_listed = excluded.is_listed, public_shows_players = excluded.public_shows_players,
		max_entries = excluded.max_entries, max_reserves = excluded.max_reserves,
		captains_claim = excluded.captains_claim, join_requests = excluded.join_requests,
		entry_fee_credits = excluded.entry_fee_credits, sanctioned = excluded.sanctioned,
		next_match_number = excluded.next_match_number;

	if v_before is not null and v_before <> v_n then
		perform private.tdc_turn_league_season(ls.id);
	end if;
	if v_before is null then
		perform private.tdc_seed_standing_columns(ls.id, null);
	end if;
	return ls.id;
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_put_league(r tbl_leagues)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_ls public.tbl_league_seasons;
begin
	r.id := coalesce(r.id, private.tdc_new_id());
	r.created_at := coalesce(r.created_at, now());
	if not exists (select 1 from public.tbl_series where id = r.id) then
		r.short_code := coalesce(r.short_code, private.tdc_new_short_code('league'));
		r.short_code_by := coalesce(r.short_code_by, r.created_by);
	end if;

	insert into public.tbl_series (id, created_at, created_by, name, called, recurring, rules, picture_path,
		short_code, short_code_by, document_path, show_generated_rules, venue_id, side_size, next_match_number)
	values (r.id, r.created_at, r.created_by, r.name, 'league', true, private.tdc_rules_v4(r.rules), r.picture_path,
		r.short_code, r.short_code_by, r.document_path, coalesce(r.show_generated_rules, true), r.venue_id,
		private.tdc_team_size(r.rules), coalesce(r.next_match_number, 1))
	on conflict (id) do update set
		created_at = excluded.created_at, created_by = excluded.created_by, name = excluded.name,
		rules = excluded.rules, picture_path = excluded.picture_path, short_code = excluded.short_code,
		short_code_by = excluded.short_code_by, document_path = excluded.document_path,
		show_generated_rules = excluded.show_generated_rules, venue_id = excluded.venue_id,
		side_size = excluded.side_size, next_match_number = excluded.next_match_number;

	for v_ls in select * from public.tbl_league_seasons where league_id = r.id loop
		perform private.tdc_put_league_season(v_ls,
			(select starts_on from public.tbl_seasons where id = v_ls.season_id),
			(select ends_on from public.tbl_seasons where id = v_ls.season_id));
	end loop;
	return r.id;
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_mirror_back_league_season(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	c        public.tbl_competitions;
	s        public.tbl_series;
	o        public.tbl_league_seasons;
	v_p      jsonb;
	v_period uuid;
	v_over   jsonb;
	v_status text;
	v_entry  text;
begin
	select * into c from public.tbl_competitions where id = p_id;
	if c.id is null then
		delete from public.tbl_league_seasons where id = p_id;
		return;
	end if;
	select * into s from public.tbl_series where id = c.series_id;
	if s.called is distinct from 'league' then
		return;
	end if;
	select * into o from public.tbl_league_seasons where id = p_id;

	v_over := c.rules || case when c.side_size is distinct from s.side_size
		then jsonb_build_object('team_size', c.side_size) else '{}'::jsonb end;
	v_status := case c.status when 'open' then 'taking_entries' when 'in_progress' then 'running'
		when 'on_break' then 'on_break' when 'complete' then 'finished' end;
	v_entry := case c.entry_mode when 'director_only' then 'ld_only' else c.entry_mode end;

	if o.id is null then
		-- A new season: its period, named by its writer (a shared one, or a new
		-- one with the name given), else made here.
		v_p := nullif(current_setting('tdc.season_period', true), '')::jsonb;
		v_period := coalesce((v_p ->> 'id')::uuid, private.tdc_new_id());
		if not exists (select 1 from public.tbl_seasons where id = v_period) then
			insert into public.tbl_seasons (id, created_at, created_by, name, starts_on, ends_on)
			values (v_period, c.created_at, c.created_by, coalesce(v_p ->> 'name', c.name), c.starts_on, c.ends_on);
		end if;
		insert into public.tbl_league_seasons (id, created_at, created_by, league_id, season_id, name,
			rules_overrides, entry_mode, paid_confirms, is_listed, max_reserves, status, public_shows_players)
		values (c.id, c.created_at, c.created_by, c.series_id, v_period, c.name, v_over, v_entry,
			c.paid_confirms, c.is_listed, case when c.side_size = 1 then 2 else c.max_reserves end,
			v_status, c.public_shows_players);
		return;
	end if;

	update public.tbl_league_seasons
	set created_at = c.created_at, created_by = c.created_by, league_id = c.series_id, name = c.name,
		rules_overrides = v_over, entry_mode = v_entry, paid_confirms = c.paid_confirms, is_listed = c.is_listed,
		max_reserves = case when c.side_size = 1 then o.max_reserves else c.max_reserves end,
		status = v_status, public_shows_players = c.public_shows_players
	where id = p_id;

	-- A period that is its alone is renamed with it and dated with it.
	if (select count(*) from public.tbl_league_seasons where season_id = o.season_id) = 1 then
		update public.tbl_seasons
		set name = case when c.name is distinct from o.name then c.name else name end,
			starts_on = c.starts_on, ends_on = c.ends_on
		where id = o.season_id
			and (starts_on is distinct from c.starts_on or ends_on is distinct from c.ends_on
				or (c.name is distinct from o.name and name is distinct from c.name));
	end if;
end;
$function$;

-- ── 2. One function, by name ──
create function private.tdc_demo_off(p_fn text)
returns boolean language sql immutable set search_path = '' as $$
	select p_fn !~ '^tdc_[a-z0-9_]+$' or p_fn ~ '^tdc_demo$'
		or p_fn ~ '(identifier|verif|redeem|device|sign_out|credit|payment|passphrase|top_up|_shop_|_cart_|push|email|wallpaper|_staff_|place_order|my_order|claim_my_walk_in|decide_role|claim_)'
		and p_fn not in ('tdc_competition_payments', 'tdc_set_competition_payments', 'tdc_my_entry_payment', 'tdc_team_claim_player');
$$;

create function private.tdc_demo_call(p_fn text, p_args jsonb, out answer jsonb, out wrote boolean)
language plpgsql volatile set search_path = '' as $$
declare
	v_p      record;
	v_cols   text;
	v_passes text;
	v_one    text;
	v_from   text;
	v_call   text;
begin
	p_args := coalesce(p_args, '{}'::jsonb);
	select p.oid, p.proname, p.proretset, p.provolatile, p.prorettype, p.proargtypes,
		(select array_agg(coalesce(a.name, '') order by a.n) from unnest(p.proargnames, p.proargmodes) with ordinality a(name, mode, n) where coalesce(a.mode, 'i') in ('i', 'b')) as ins,
		(select array_agg(a.name order by a.n) from unnest(p.proargnames, p.proargmodes) with ordinality a(name, mode, n) where a.mode in ('t', 'o', 'b')) as outs,
		t.typtype = 'c' or p.prorettype = 'record'::regtype as is_row
	into v_p
	from pg_catalog.pg_proc p
	join pg_catalog.pg_type t on t.oid = p.prorettype
	where p.pronamespace = 'public'::regnamespace and p.proname = p_fn and p.prokind = 'f'
		and not exists (select 1 from jsonb_object_keys(p_args) k
			where k <> all (coalesce((select array_agg(a.name) from unnest(p.proargnames, p.proargmodes) a(name, mode) where coalesce(a.mode, 'i') in ('i', 'b')), '{}')))
		and not exists (select 1 from unnest(p.proargnames, p.proargmodes) with ordinality a(name, mode, n)
			where coalesce(a.mode, 'i') in ('i', 'b') and a.n <= p.pronargs - p.pronargdefaults and not (p_args ? a.name))
	order by p.pronargs
	limit 1;
	if v_p.oid is null then
		raise exception 'Could not find the function public.% with those parameters.', p_fn using errcode = '42883';
	end if;
	wrote := v_p.provolatile = 'v';
	if wrote and private.tdc_demo_off(p_fn) then
		raise exception 'That is off in a demo: nothing here is real.';
	end if;

	select string_agg(format('%I %s', a.name, format_type(a.type, null)), ', '), string_agg(format('%I := a.%I', a.name, a.name), ', ')
	into v_cols, v_passes
	from unnest(v_p.ins, v_p.proargtypes::oid[]) a(name, type) where p_args ? a.name;
	v_from := case when v_cols is null then '' else format(' from jsonb_to_record($1) as a(%s)', v_cols) end;
	v_call := format('public.%I(%s)', p_fn, v_passes);

	if v_p.prorettype = 'void'::regtype then
		execute 'select ' || v_call || v_from using p_args;
	elsif v_p.is_row or cardinality(v_p.outs) > 0 then
		-- A row, or a table of them. One column alone comes back as its value
		v_one := case when cardinality(v_p.outs) = 1 then format('jsonb_build_object(%L, r.v)', v_p.outs[1]) else 'to_jsonb(r)' end;
		execute 'select ' || case when v_p.proretset then 'coalesce(jsonb_agg(' || v_one || '), ''[]''::jsonb)' else v_one end
			|| case when v_from = '' then ' from ' else v_from || ', lateral ' end || v_call || ' as r' || case when cardinality(v_p.outs) = 1 then '(v)' else '' end
			into answer using p_args;
	elsif v_p.proretset then
		execute 'select coalesce(jsonb_agg(to_jsonb(r.v)), ''[]''::jsonb)' || case when v_from = '' then ' from ' else v_from || ', lateral ' end || v_call || ' as r(v)' into answer using p_args;
	else
		execute 'select to_jsonb(' || v_call || ')' || v_from into answer using p_args;
	end if;
end;
$$;

-- ── 3. A page's own read of a table ──
create function private.tdc_demo_row(p_spec jsonb, p_alias text, p_table text)
returns text language plpgsql stable set search_path = '' as $$
declare
	v_parts text[] := '{}';
	x jsonb;
begin
	-- { cols: ["id", …] (empty: all), with: [{ table, by, cols, with }] }, a row
	-- as the API gives it, a linked table's row inside it under its own name.
	-- "of" instead of "by": the rows over there that point here, as a list
	if p_table !~ '^tbl_[a-z_]+$' then
		raise exception 'TDC (Error): % is not a table of the site.', p_table;
	end if;
	if jsonb_array_length(coalesce(p_spec->'cols', '[]')) = 0 then
		return format('to_jsonb(%I)', p_alias);
	end if;
	for x in select * from jsonb_array_elements(p_spec->'cols') loop
		v_parts := v_parts || format('%L, %I.%I', x #>> '{}', p_alias, x #>> '{}');
	end loop;
	for x in select * from jsonb_array_elements(coalesce(p_spec->'with', '[]')) loop
		if x ? 'of' then
			v_parts := v_parts || format('%L, (select coalesce(jsonb_agg(%s), ''[]''::jsonb) from public.%I %I where %I.%I = %I.id)', x->>'table',
				private.tdc_demo_row(x, p_alias || 'x', x->>'table'), x->>'table', p_alias || 'x', p_alias || 'x', x->>'of', p_alias);
			continue;
		end if;
		v_parts := v_parts || format('%L, (select %s from public.%I %I where %I.id = %I.%I)', x->>'table',
			private.tdc_demo_row(x, p_alias || 'x', x->>'table'), x->>'table', p_alias || 'x', p_alias || 'x', p_alias, x->>'by');
	end loop;
	return 'jsonb_build_object(' || array_to_string(v_parts, ', ') || ')';
end;
$$;

create function private.tdc_demo_read(p_spec jsonb)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
	v_table text := p_spec->>'table';
	v_row   text := private.tdc_demo_row(p_spec, 't', p_spec->>'table');
	v_where text := '';
	v_order text := '';
	v_type  text;
	v_got   jsonb;
	x       jsonb;
begin
	for x in select * from jsonb_array_elements(coalesce(p_spec->'where', '[]')) loop
		select format_type(a.atttypid, null) into v_type from pg_catalog.pg_attribute a
		where a.attrelid = to_regclass('public.' || v_table) and a.attname = x->>'col' and a.attnum > 0;
		if v_type is null then
			raise exception 'column %.% does not exist', v_table, x->>'col' using errcode = '42703';
		end if;
		v_where := v_where || case when v_where = '' then ' where ' else ' and ' end
			|| case when jsonb_typeof(x->'in') = 'array' then format('t.%I = any (%L::%s[])', x->>'col', (select coalesce(array_agg(e), '{}') from jsonb_array_elements_text(x->'in') e)::text, v_type)
				when x->'is' is null then format('t.%I = %L::%s', x->>'col', x->>'eq', v_type)
				when jsonb_typeof(x->'is') = 'null' then format('t.%I is null', x->>'col')
				else format('t.%I = %L::%s', x->>'col', x->>'is', v_type) end;
	end loop;
	for x in select * from jsonb_array_elements(coalesce(p_spec->'order', '[]')) loop
		v_order := v_order || case when v_order = '' then ' order by ' else ', ' end || format('t.%I%s', x->>'col', case when (x->>'down')::boolean then ' desc' else '' end);
	end loop;
	execute format('select coalesce(jsonb_agg(q.j), ''[]''::jsonb) from (select %s as j from public.%I t%s%s%s) q', v_row, v_table, v_where, v_order,
		case when p_spec ? 'limit' then ' limit ' || (p_spec->>'limit')::integer else '' end) into v_got;
	return v_got;
end;
$$;

revoke all on function private.tdc_demo_off(text), private.tdc_demo_call(text, jsonb), private.tdc_demo_row(jsonb, text, text), private.tdc_demo_read(jsonb) from public, anon;
grant execute on function private.tdc_demo_off(text), private.tdc_demo_call(text, jsonb), private.tdc_demo_row(jsonb, text, text), private.tdc_demo_read(jsonb) to authenticated;

-- ── 4. The demo ──
create function public.tdc_demo(p_calls jsonb, p_asks jsonb)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare
	v_answers jsonb := '[]';
	v_lost    jsonb := '[]';
	v_message text;
	v_code    text;
	v_detail  text;
	v_hint    text;
	x         record;
	v_got     record;
	v_ask     boolean;
begin
	-- p_calls: what was done in the demo, in order, { n, fn, args }; p_asks:
	-- what the page asks now, the same, or { n, read }. n is the act's own
	-- number, so its ids are the same at every run. Returned: an answer each,
	-- { data, wrote } or { error }, and the acts that no longer go through
	-- (something real changed under the demo). Runs as whoever asks, with
	-- their rights alone, and ends by undoing everything.
	if (select auth.uid()) is null then
		raise exception 'Sign in to try a demo.';
	end if;
	if jsonb_array_length(coalesce(p_calls, '[]')) > 3000 or jsonb_array_length(coalesce(p_asks, '[]')) > 200 then
		raise exception 'This demo has grown too long. Reload the page to end it, then start another.';
	end if;

	begin
		for x in
			select c.e, c.o, false as ask from jsonb_array_elements(coalesce(p_calls, '[]')) with ordinality c(e, o)
			union all
			select a.e, a.o, true from jsonb_array_elements(coalesce(p_asks, '[]')) with ordinality a(e, o)
			order by ask, o
		loop
			begin
				-- Its own ids, and its own luck in a random draw
				perform set_config('tdc.demo', (x.e->>'n')::bigint || ':0', true);
				perform setseed((((x.e->>'n')::bigint * 7919) % 100003) / 100003.0);
				if x.e ? 'read' then
					v_answers := v_answers || jsonb_build_object('data', private.tdc_demo_read(x.e->'read'), 'wrote', false);
				else
					select * into v_got from private.tdc_demo_call(x.e->>'fn', x.e->'args');
					if x.ask then
						v_answers := v_answers || jsonb_build_object('data', v_got.answer, 'wrote', v_got.wrote);
					end if;
				end if;
			exception when others then
				get stacked diagnostics v_message = message_text, v_code = returned_sqlstate, v_detail = pg_exception_detail, v_hint = pg_exception_hint;
				if x.ask then
					v_answers := v_answers || jsonb_build_object('error', jsonb_build_object('message', v_message, 'code', v_code, 'details', nullif(v_detail, ''), 'hint', nullif(v_hint, '')));
				else
					v_lost := v_lost || jsonb_build_object('n', x.e->'n', 'fn', x.e->>'fn', 'message', v_message);
				end if;
			end;
		end loop;
		raise exception 'undone' using errcode = 'TDCDM';
	exception when sqlstate 'TDCDM' then
		null;   -- everything above is gone; the answers are not
	end;

	-- The next random thing made on this connection is not this demo's
	perform setseed(('x' || substr(md5(gen_random_uuid()::text), 1, 8))::bit(32)::integer / 2147483648.0);
	return jsonb_build_object('answers', v_answers, 'lost', v_lost);
end;
$$;
comment on function public.tdc_demo(jsonb, jsonb) is
	'A demo: runs what was done in it, answers what the page asks, and undoes everything (20261213160000; scripts/demo.js).';
revoke all on function public.tdc_demo(jsonb, jsonb) from public, anon;
grant execute on function public.tdc_demo(jsonb, jsonb) to authenticated;
