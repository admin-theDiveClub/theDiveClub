-- Competitions redesign, step 4, stage 3, the writes: row 5, last part, the
-- league seasons and the leagues (competitions-functions.md, stage 3 table,
-- row 5; STATUS-detail RD1). The tables move as the rows before did
-- (20261203144721 gives the method). After this, nothing of ours writes an
-- old competitions table but the merge (until step 7) and the copy backs.
--
--   tbl_leagues → tbl_series, same id. A series keeps a league's venue (its
--   staff may run it), its team size and its match counter, shared by its
--   seasons (UV, 3 Dec; DECISIONS): three columns added here. Writers:
--   tdc_create_league and tdc_update_league (through private.tdc_put_league,
--   which places its seasons again: they take its venue, team size and
--   counter), tdc_set_league_picture, tdc_set_league_document,
--   tdc_set_league_show_rules, tdc_set_short_code (a league's code),
--   private.tdc_fixture_number (a league counts on its series).
--   tbl_league_seasons and tbl_seasons → tbl_competitions, same id. Writers:
--   tdc_create_league_season, tdc_update_league_season,
--   tdc_set_league_season_status, tdc_set_league_public_players (through
--   private.tdc_put_league_season, which places it from its league as the
--   mirror did, and turns its entrants and teams between teams and singles
--   when its side size changes, private.tdc_turn_league_season).
--   What the old tables' triggers did (a league's code, a new season's
--   standings columns, a season's teams of one when it turns singles) the
--   writers do.
--
--   Each writer still reads its row from the old table, the copy back (as
--   the rows before). The copy back makes a league's version 3 rules from its
--   series' with its team size, and a season's overrides from its
--   competition's with a team size where it differs from its league's. A
--   season's period (tbl_seasons): a new season's is made with it, or is the
--   shared one its writer names; a period that is its alone is renamed and
--   dated with it. Notes stay on the old rows (A29: the writers refuse any).

-- ─────────────────────────────────────────────────────────────────
-- A league's venue, team size and counter on its series (UV, 3 Dec)
-- ─────────────────────────────────────────────────────────────────

alter table public.tbl_series
	add column venue_id uuid references public.tbl_venues(id) on delete set null,
	add column side_size smallint check (side_size is null or side_size >= 1),
	add column next_match_number integer check (next_match_number is null or next_match_number >= 1);

comment on column public.tbl_series.venue_id is
	'A league''s venue: its staff may run it, and each new competition takes it (UV, 3 Dec).';
comment on column public.tbl_series.side_size is
	'A league''s team size, which each new competition takes (UV, 3 Dec).';
comment on column public.tbl_series.next_match_number is
	'A league''s match counter, shared by its seasons so its codes never repeat; a tournament counts on its competition (UV, 3 Dec).';

create index tbl_series_venue_idx on public.tbl_series (venue_id);

update public.tbl_series s
set venue_id = l.venue_id, side_size = private.tdc_team_size(l.rules), next_match_number = l.next_match_number
from public.tbl_leagues l
where l.id = s.id;

-- ─────────────────────────────────────────────────────────────────
-- Helpers
-- ─────────────────────────────────────────────────────────────────

-- A league season turning between teams and singles: its teams and entrants
-- placed again from their rows (the mirror's own work, 20261203093325), the
-- copy back keeping them meanwhile (20261203163924).
create function private.tdc_turn_league_season(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_r uuid;
begin
	perform set_config('tdc.season_turning', p_id::text, true);
	for v_r in select id from public.tbl_teams where league_season_id = p_id loop
		perform private.tdc_mirror_team(v_r);
	end loop;
	delete from public.tbl_entries en using public.tbl_entities so
	where en.competition_id = p_id and en.entity_id = so.id and so.kind = 'solo';
	for v_r in select id from public.tbl_league_season_entrants where league_season_id = p_id loop
		perform private.tdc_mirror_league_entrant(v_r);
	end loop;
	delete from public.tbl_members m
	where m.competition_id = p_id and private.tdc_mirror_team_size(p_id) = 1;
	perform set_config('tdc.season_turning', '', true);
end;
$$;

-- A league season as the writer means it (the old row's shape) and its
-- dates, written to its competition, placed from its league's series as the
-- mirror placed it. Returns its id.
create function private.tdc_put_league_season(ls public.tbl_league_seasons, p_starts date, p_ends date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_series public.tbl_series;
	v_before smallint;
	v_n      integer;
begin
	select * into v_series from public.tbl_series where id = ls.league_id;
	ls.id                   := coalesce(ls.id, gen_random_uuid());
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
$$;

-- A league as the writer means it (the old row's shape), written to its
-- series; its seasons are placed again (its venue, team size and counter).
-- A new one gets its short code, as the old table's trigger gave it.
create function private.tdc_put_league(r public.tbl_leagues)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_ls public.tbl_league_seasons;
begin
	r.id := coalesce(r.id, gen_random_uuid());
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
$$;

-- ─────────────────────────────────────────────────────────────────
-- The writers
-- ─────────────────────────────────────────────────────────────────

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
		v_season := gen_random_uuid();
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
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_update_league_season(p_league_season_id uuid, p_name text DEFAULT NULL::text, p_rules_overrides jsonb DEFAULT NULL::jsonb, p_notes text DEFAULT NULL::text, p_starts_on date DEFAULT NULL::date, p_ends_on date DEFAULT NULL::date, p_clear_dates boolean DEFAULT false, p_entry_mode text DEFAULT NULL::text, p_paid_confirms boolean DEFAULT NULL::boolean, p_is_listed boolean DEFAULT NULL::boolean, p_max_reserves integer DEFAULT NULL::integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_s       public.tbl_league_seasons%rowtype;
	v_league  public.tbl_leagues%rowtype;
	v_shared  integer;
	v_start   date;
	v_end     date;
	v_put     public.tbl_league_seasons%rowtype;
begin
	select * into v_s from public.tbl_league_seasons where id = p_league_season_id;
	if v_s.id is null then
		raise exception 'TDC (Error): league season % not found.', p_league_season_id;
	end if;

	if not private.tdc_can_run_league(p_league_season_id) then
		raise exception 'Only the people running this league can change it.';
	end if;

	select * into v_league from public.tbl_leagues where id = v_s.league_id;

	if p_rules_overrides is not null then
		if jsonb_typeof(p_rules_overrides) <> 'object' then
			raise exception 'TDC (Error): the rule changes must be a json object.';
		end if;
		perform private.tdc_check_league_rules(v_league.rules || p_rules_overrides);
	end if;

	-- Lowering it below a team's size is allowed (UV, 23 Oct): that team
	-- keeps its players and simply cannot add anyone until it is under.
	if p_max_reserves is not null and p_max_reserves not between 0 and 10 then
		raise exception 'Reserves allowed must be a number from 0 to 10.';
	end if;

	-- Dates belong to the season row, which other leagues may share. Moving a
	-- shared period under someone else's league is refused rather than done.
	if p_clear_dates or p_starts_on is not null or p_ends_on is not null then
		select count(*) into v_shared from public.tbl_league_seasons where season_id = v_s.season_id;
		if v_shared > 1 then
			raise exception 'This period is shared with other leagues, so its dates cannot be changed from here.';
		end if;

		-- p_clear_dates means "set exactly these", so a blank clears that one
		-- date. Without it a null keeps what is there.
		select case when p_clear_dates then p_starts_on else coalesce(p_starts_on, starts_on) end,
			case when p_clear_dates then p_ends_on else coalesce(p_ends_on, ends_on) end
		into v_start, v_end
		from public.tbl_seasons where id = v_s.season_id;

		-- Before the write: tbl_seasons_dates_in_order would refuse it anyway,
		-- but with a message no director can act on.
		if v_end < v_start then
			raise exception 'The season cannot end before it starts.';
		end if;

	else
		select starts_on, ends_on into v_start, v_end from public.tbl_seasons where id = v_s.season_id;
	end if;

	if p_name is not null then
		if length(trim(p_name)) < 2 then
			raise exception 'The season needs a name of two characters or more.';
		end if;

		-- The period's name follows, unless another league shares the period.
		-- Its period takes the name when it is its alone (the copy back).
	end if;

	if p_entry_mode is not null and p_entry_mode not in ('ld_only', 'interested', 'self_confirm') then
		raise exception 'TDC (Error): unknown entry mode "%".', p_entry_mode;
	end if;

	-- Notes are not carried (A29): nothing shows them, and no page sends any.
	if nullif(trim(p_notes), '') is not null then
		raise exception 'TDC (Error): a season''s notes are no longer kept.';
	end if;

	v_put := v_s;
	v_put.entry_mode      := coalesce(p_entry_mode, v_s.entry_mode);
	v_put.paid_confirms   := coalesce(p_paid_confirms, v_s.paid_confirms);
	v_put.is_listed       := coalesce(p_is_listed, v_s.is_listed);
	v_put.max_reserves    := coalesce(p_max_reserves, v_s.max_reserves);
	v_put.name            := coalesce(trim(p_name), v_s.name);
	v_put.rules_overrides := coalesce(p_rules_overrides, v_s.rules_overrides);
	perform private.tdc_put_league_season(v_put, v_start, v_end);
	if p_rules_overrides is not null then
		perform private.tdc_singles_fill_teams(p_league_season_id);
	end if;
end;
$function$
;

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
	v_put.status := p_status;
	perform private.tdc_put_league_season(v_put, (select starts_on from public.tbl_seasons where id = v_put.season_id), (select ends_on from public.tbl_seasons where id = v_put.season_id));
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_league_public_players(p_league_season_id uuid, p_show boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_put public.tbl_league_seasons%rowtype;
begin
	if p_show is null then
		raise exception 'TDC (Error): say whether players are shown.';
	end if;

	if not exists (select 1 from public.tbl_league_seasons where id = p_league_season_id) then
		raise exception 'TDC (Error): league season % not found.', p_league_season_id;
	end if;

	if not private.tdc_can_run_league(p_league_season_id) then
		raise exception 'Only the people running this league can change this.';
	end if;

	select * into v_put from public.tbl_league_seasons where id = p_league_season_id;
	v_put.public_shows_players := p_show;
	perform private.tdc_put_league_season(v_put, (select starts_on from public.tbl_seasons where id = v_put.season_id), (select ends_on from public.tbl_seasons where id = v_put.season_id));
end;
$function$
;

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
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_update_league(p_league_id uuid, p_name text DEFAULT NULL::text, p_rules jsonb DEFAULT NULL::jsonb, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_s record;
	v_frozen jsonb := jsonb_build_object('matches_updated', 0, 'matches_kept', 0);
	v_put public.tbl_leagues%rowtype;
begin
	if not exists (select 1 from public.tbl_leagues where id = p_league_id) then
		raise exception 'TDC (Error): league % not found.', p_league_id;
	end if;

	if not private.tdc_can_manage_league(p_league_id) then
		raise exception 'Only the people running this league can change it.';
	end if;

	if p_rules is not null then
		perform private.tdc_check_league_rules(p_rules);

		-- Every season lays its own changes over these. A league rule that
		-- makes one of them invalid is refused here, not discovered when the
		-- season's first match is created.
		for v_s in
			select id, name, rules_overrides from public.tbl_league_seasons where league_id = p_league_id
		loop
			begin
				perform private.tdc_check_league_rules(p_rules || v_s.rules_overrides);
			exception when others then
				raise exception 'Those rules would leave "%" with an invalid ruleset: %', v_s.name, sqlerrm;
			end;
		end loop;
	end if;

	-- Notes are not carried (A29): nothing shows them, and no page sends any.
	if nullif(trim(p_notes), '') is not null then
		raise exception 'TDC (Error): a league''s notes are no longer kept.';
	end if;

	-- Its series, and its seasons take its team size (stage 3, row 5).
	select * into v_put from public.tbl_leagues where id = p_league_id;
	v_put.name  := coalesce(trim(p_name), v_put.name);
	v_put.rules := coalesce(p_rules, v_put.rules);
	perform private.tdc_put_league(v_put);
	if p_rules is not null then
		perform private.tdc_singles_fill_teams(c.id) from public.tbl_competitions c where c.series_id = p_league_id;
	end if;

	-- After the league's rules are written, because the re-freeze reads them
	-- back through private.tdc_rules_for_league_season.
	if p_rules is not null then
		v_frozen := private.tdc_refreeze_league_matches(p_league_id);
	end if;

	return v_frozen;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_league_document(p_league_id uuid, p_path text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_old text;
begin
	if not private.tdc_can_manage_league(p_league_id) then
		raise exception 'Only the people running this league can change its document.';
	end if;

	select document_path into v_old from public.tbl_leagues where id = p_league_id;

	if p_path is null then
		update public.tbl_series set document_path = null, show_generated_rules = true where id = p_league_id;
		return v_old;
	end if;

	if p_path !~ ('^' || p_league_id::text || '/[0-9a-f-]{36}\.pdf$') then
		raise exception 'TDC (Error): a league''s document must be in its own folder.';
	end if;

	-- What the storage server recorded, not what the page said.
	if not exists (
		select 1 from storage.objects o
		where o.bucket_id = 'league-documents' and o.name = p_path
			and o.metadata ->> 'mimetype' = 'application/pdf'
			and (o.metadata ->> 'size')::bigint <= 5242880
	) then
		raise exception 'That file was not stored as a PDF of 5 MB or less.';
	end if;

	update public.tbl_series set document_path = p_path where id = p_league_id;
	return v_old;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_league_picture(p_league_id uuid, p_path text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_old text;
begin
	if not private.tdc_can_manage_league(p_league_id) then
		raise exception 'Only the people running this league can change its picture.';
	end if;

	select picture_path into v_old from public.tbl_leagues where id = p_league_id;

	-- The check constraint says the same; said here in words.
	if p_path is not null and p_path not like p_league_id::text || '/%' then
		raise exception 'TDC (Error): a league''s picture must be in its own folder.';
	end if;

	update public.tbl_series set picture_path = p_path where id = p_league_id;
	return v_old;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_league_show_rules(p_league_id uuid, p_show boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if not private.tdc_can_manage_league(p_league_id) then
		raise exception 'Only the people running this league can change this.';
	end if;
	if p_show is null then
		raise exception 'TDC (Error): the rules switch needs a value.';
	end if;
	if not p_show and not exists (
		select 1 from public.tbl_leagues where id = p_league_id and document_path is not null
	) then
		raise exception 'Upload a league document before hiding the rules.';
	end if;

	update public.tbl_series set show_generated_rules = p_show where id = p_league_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_short_code(p_kind text, p_id uuid, p_code text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_uid uuid := (select auth.uid());
	v_target record;
	v_code text := upper(btrim(coalesce(p_code, '')));
	v_by uuid;
	v_runs boolean;
	v_problem text;
begin
	if v_uid is null then
		raise exception 'Sign in to change a short link.';
	end if;

	select * into v_target from private.tdc_short_target(p_kind, p_id);

	if v_target.kind = 'tournament' then
		select t.short_code_by into v_by from public.tbl_tournaments t where t.id = v_target.id for update;
		v_runs := private.tdc_can_run_tournament(v_target.id);
	else
		select l.short_code_by into v_by from public.tbl_leagues l where l.id = v_target.id for update;
		v_runs := private.tdc_can_manage_league(v_target.id);
	end if;

	if not coalesce(v_runs, false) then
		raise exception 'Only whoever runs it may change its short link.';
	end if;

	v_problem := private.tdc_short_code_problem(v_target.kind, v_target.id, v_code);
	if v_problem = 'taken' then raise exception 'That code is taken. Try another.'; end if;
	if v_problem = 'too_short' then raise exception 'A code needs at least 2 characters.'; end if;
	if v_problem = 'too_long' then raise exception 'A code can have at most 8 characters.'; end if;
	if v_problem = 'blocked' then raise exception 'That code is not allowed. Try another.'; end if;
	if v_problem is not null then raise exception 'A code can only have letters and numbers.'; end if;

	begin
		if v_target.kind = 'tournament' then
			update public.tbl_competitions set short_code = v_code, short_code_by = v_uid where id = v_target.id;
		else
			update public.tbl_series set short_code = v_code, short_code_by = v_uid where id = v_target.id;
		end if;
	exception when unique_violation then
		raise exception 'That code is taken. Try another.';
	end;

	return v_code;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_fixture_number()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if new.match_id is not null and new.match_number is null then
		-- A league counts on its series, shared by its seasons (UV, 3 Dec); its
		-- seasons' competitions carry the same number.
		update public.tbl_series s
			set next_match_number = s.next_match_number + 1
			from public.tbl_stages st
			join public.tbl_competitions c on c.id = st.competition_id
			where st.id = new.stage_id and s.id = c.series_id and s.called = 'league'
			returning s.next_match_number - 1 into new.match_number;
		if found then
			update public.tbl_competitions c
			set next_match_number = new.match_number + 1
			where c.series_id = (select c2.series_id from public.tbl_stages st2
				join public.tbl_competitions c2 on c2.id = st2.competition_id where st2.id = new.stage_id);
		else
			-- A tournament counts on its competition (stage 3, row 5).
			update public.tbl_competitions c
				set next_match_number = c.next_match_number + 1
				from public.tbl_stages st
				where st.id = new.stage_id and c.id = st.competition_id
				returning c.next_match_number - 1 into new.match_number;
		end if;
	end if;
	return new;
end;
$function$
;


-- ─────────────────────────────────────────────────────────────────
-- The mirror turned round: new → old
-- ─────────────────────────────────────────────────────────────────

drop trigger tbl_leagues_a_mirror on public.tbl_leagues;
drop trigger tbl_leagues_short_code on public.tbl_leagues;
drop trigger tbl_leagues_singles_fill_teams on public.tbl_leagues;
drop trigger tbl_league_seasons_a_mirror on public.tbl_league_seasons;
drop trigger tbl_league_seasons_singles_fill_teams on public.tbl_league_seasons;
drop trigger tdc_league_season_seed_standings on public.tbl_league_seasons;
drop trigger tbl_seasons_a_mirror on public.tbl_seasons;

-- A league as the old table holds it, from its series. Its notes stay.
create function private.tdc_mirror_back_league(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	s       public.tbl_series;
	v_rules jsonb;
begin
	select * into s from public.tbl_series where id = p_id;
	if s.id is null then
		delete from public.tbl_leagues where id = p_id;
		return;
	end if;
	if s.called is distinct from 'league' then
		return;
	end if;
	v_rules := (s.rules - 'sport' - 'version') || jsonb_build_object('version', 3, 'team_size', s.side_size);

	update public.tbl_leagues o
	set created_at = s.created_at, created_by = s.created_by, venue_id = s.venue_id, name = s.name,
		rules = v_rules, picture_path = s.picture_path, short_code = s.short_code, short_code_by = s.short_code_by,
		next_match_number = s.next_match_number, document_path = s.document_path,
		show_generated_rules = s.show_generated_rules
	where o.id = p_id;

	if not found then
		insert into public.tbl_leagues (id, created_at, created_by, venue_id, name, rules, picture_path,
			short_code, short_code_by, next_match_number, document_path, show_generated_rules)
		values (s.id, s.created_at, s.created_by, s.venue_id, s.name, v_rules, s.picture_path,
			s.short_code, s.short_code_by, s.next_match_number, s.document_path, s.show_generated_rules);
	end if;
end;
$$;

-- A league season as the old tables hold it, from its competition: its
-- tbl_league_seasons row, and its period in tbl_seasons. Its notes stay.
create function private.tdc_mirror_back_league_season(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
		v_period := coalesce((v_p ->> 'id')::uuid, gen_random_uuid());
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
$$;

CREATE OR REPLACE FUNCTION private.tdc_mirror_back_competition_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if tg_op = 'DELETE' then
		delete from public.tbl_tournaments where id = old.id;
		delete from public.tbl_league_seasons where id = old.id;
	else
		perform private.tdc_mirror_back_tournament(new.id);
		perform private.tdc_mirror_back_league_season(new.id);
	end if;
	return null;
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_mirror_back_series_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if tg_op = 'DELETE' then
		delete from public.tbl_leagues where id = old.id;
	elsif new.called = 'league' then
		perform private.tdc_mirror_back_league(new.id);
	elsif tg_op = 'UPDATE' and new.called = 'tournament' then
		perform private.tdc_mirror_back_tournament(c.id)
		from public.tbl_competitions c where c.series_id = new.id;
	end if;
	return null;
end;
$function$;

drop trigger tbl_series_a_mirror_back on public.tbl_series;
create trigger tbl_series_a_mirror_back after insert or update or delete on public.tbl_series
	for each row execute function private.tdc_mirror_back_series_trg();

-- Nothing here is called through the API.
revoke execute on function private.tdc_turn_league_season(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_put_league_season(public.tbl_league_seasons, date, date) from public, anon, authenticated;
revoke execute on function private.tdc_put_league(public.tbl_leagues) from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_league(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_league_season(uuid) from public, anon, authenticated;
