-- Every league and tournament on one page for the site owner, who marks them
-- sanctioned and deletes them there (UV, 14 Dec; DECISIONS 14 Dec, "The owner's
-- events page"; docs/systems/foundations.md, "The owner's events").
--
--   tdc_owner_events()                 the page's list
--   tdc_set_competition_sanctioned()   an event and every match in it, on or off
--   tdc_delete_league_season()         a season with everything in it; its league
--                                      too when it was the last
--
-- Sanctioned was a flag nothing could set. It now says who set it and when, a
-- match made in a sanctioned event takes it from the event (one trigger, for
-- every way a match is made), and a season's other settings no longer put it
-- back to off. What it stops is as it was: nobody deletes the match, no player
-- takes a sent scorecard back. "Counts towards rankings" is now "sanctioned"
-- (UV: the site has no rankings).

-- ── 1. Who sanctioned it, and when ──
alter table public.tbl_competitions
	add column sanctioned_at timestamptz,
	add column sanctioned_by uuid references auth.users (id) on delete set null;
comment on column public.tbl_competitions.sanctioned is
	'A sanctioned event: set by the site owner alone (tdc_set_competition_sanctioned). Its matches carry it too.';

-- ── 2. A match takes it from its event, however it is made ──
create function private.tdc_match_sanction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
	c public.tbl_competitions;
begin
	select * into c from public.tbl_competitions where id = new.competition_id;
	if c.sanctioned then
		new.sanctioned    := true;
		new.sanctioned_at := coalesce(new.sanctioned_at, now());
		new.sanctioned_by := coalesce(c.sanctioned_by, new.sanctioned_by, (select auth.uid()));
	end if;
	return new;
end;
$function$;

create trigger tbl_matches_sanction
	before insert or update of competition_id on public.tbl_matches
	for each row when (new.competition_id is not null)
	execute function private.tdc_match_sanction();

-- A league night's own tournament is part of the league
create function private.tdc_night_draw_sanction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
	c public.tbl_competitions;
begin
	select l.* into c from public.tbl_stages s
	join public.tbl_competitions l on l.id = s.competition_id
	where s.id = new.night_stage_id;
	if c.sanctioned then
		new.sanctioned    := true;
		new.sanctioned_at := now();
		new.sanctioned_by := c.sanctioned_by;
	end if;
	return new;
end;
$function$;

create trigger tbl_competitions_night_sanction
	before insert or update of night_stage_id on public.tbl_competitions
	for each row when (new.night_stage_id is not null)
	execute function private.tdc_night_draw_sanction();

revoke all on function private.tdc_match_sanction() from public;
revoke all on function private.tdc_night_draw_sanction() from public;

-- ── 3. On or off ──
create function public.tdc_set_competition_sanctioned(p_competition_id uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
	v_all uuid[];
begin
	if not private.tdc_is_site_owner() then
		raise exception 'Only the site owner can mark an event as sanctioned.';
	end if;
	if p_on is null then
		raise exception 'TDC (Error): sanctioned must be on or off.';
	end if;

	-- The event, and a league's nights that are tournaments of their own
	select array_agg(c.id) into v_all
	from public.tbl_competitions c
	where c.id = p_competition_id
		or c.night_stage_id in (select s.id from public.tbl_stages s where s.competition_id = p_competition_id);
	if v_all is null then
		raise exception 'TDC (Error): event % not found.', p_competition_id;
	end if;

	update public.tbl_competitions
	set sanctioned = p_on, sanctioned_at = case when p_on then now() end,
		sanctioned_by = case when p_on then (select auth.uid()) end
	where id = any (v_all) and sanctioned <> p_on;

	update public.tbl_matches
	set sanctioned = p_on, sanctioned_at = case when p_on then now() end,
		sanctioned_by = case when p_on then (select auth.uid()) end
	where competition_id = any (v_all) and sanctioned <> p_on;
end;
$function$;

revoke all on function public.tdc_set_competition_sanctioned(uuid, boolean) from public, anon;
grant execute on function public.tdc_set_competition_sanctioned(uuid, boolean) to authenticated;

-- ── 4. A league season deleted ──
-- As tdc_delete_tournament: the site owner alone, never a sanctioned one nor one
-- players paid for on the site; each match through tdc_delete_match, which keeps
-- its line in tbl_deleted_matches. Returns the files that now belong to nothing,
-- for the page to take out of storage.
create function public.tdc_delete_league_season(p_league_season_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
	c        public.tbl_competitions;
	s        public.tbl_series;
	v_id     uuid;
	v_teams  jsonb;
	v_last   boolean;
begin
	if not private.tdc_is_site_owner() then
		raise exception 'Only the site owner can delete a league.';
	end if;

	select * into c from public.tbl_competitions where id = p_league_season_id;
	select * into s from public.tbl_series where id = c.series_id;
	if c.id is null or s.called is distinct from 'league' then
		raise exception 'TDC (Error): league season % not found.', p_league_season_id;
	end if;

	if c.sanctioned or exists (select 1 from public.tbl_matches m where m.competition_id = c.id and m.sanctioned) then
		raise exception 'This league is sanctioned, so it cannot be deleted. Turn Sanctioned off first.';
	end if;

	if exists (
		select 1 from public.tbl_entries e
		where e.competition_id = c.id and (
			exists (select 1 from public.tbl_credit_ledger l where l.entry_id = e.id
				or l.buy_in_id in (select b.id from public.tbl_entry_buy_ins b where b.entry_id = e.id))
			or exists (select 1 from public.tbl_credit_top_ups t where t.for_entry_id = e.id
				or t.for_buy_in_id in (select b.id from public.tbl_entry_buy_ins b where b.entry_id = e.id)))
	) then
		raise exception 'Players paid on the site for this league, so it cannot be deleted.';
	end if;

	select coalesce(jsonb_agg(x.picture_path), '[]') into v_teams
	from public.tbl_entities x where x.competition_id = c.id and x.picture_path is not null;

	-- Its nights that are tournaments of their own, whole
	for v_id in
		select d.id from public.tbl_competitions d
		join public.tbl_stages st on st.id = d.night_stage_id
		where st.competition_id = c.id
	loop
		perform public.tdc_delete_tournament(v_id);
	end loop;

	for v_id in select m.id from public.tbl_matches m where m.competition_id = c.id loop
		perform public.tdc_delete_match(v_id);
	end loop;

	delete from public.tbl_competitions where id = c.id;

	v_last := not exists (select 1 from public.tbl_competitions o where o.series_id = s.id);
	if v_last then
		delete from public.tbl_series where id = s.id;
	end if;

	return jsonb_build_object('teams', v_teams,
		'picture', case when v_last then s.picture_path end,
		'document', case when v_last then s.document_path end);
end;
$function$;

revoke all on function public.tdc_delete_league_season(uuid) from public, anon;
grant execute on function public.tdc_delete_league_season(uuid) to authenticated;

-- The files of a league that is gone: the rules for each bucket ask who runs
-- the league or the team, which is no longer there to ask about.
create policy "Site owner deletes league and team files"
	on storage.objects for delete to authenticated
	using (bucket_id in ('league-pictures', 'league-documents', 'team-pictures') and private.tdc_is_site_owner());
-- Storage takes out only what the reader may see; the pictures everybody may
create policy "Site owner sees league documents"
	on storage.objects for select to authenticated
	using (bucket_id = 'league-documents' and private.tdc_is_site_owner());

-- ── 5. The list ──
create function public.tdc_owner_events()
returns table (id uuid, kind text, name text, season text, picture_path text, status text, status_manual boolean,
	starts_on date, starts_at timestamptz, venues jsonb, made_by text, directors text[],
	sanctioned boolean, is_listed boolean, matches integer, frames integer, seasons integer)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
	if not private.tdc_is_site_owner() then
		raise exception 'This page is for The Dive Club''s owner.';
	end if;

	return query
	select c.id, s.called,
		case when s.called = 'league' then s.name else c.name end,
		case when s.called = 'league' then c.name when s.recurring or s.name_own then s.name end,
		case when s.called = 'league' then s.picture_path else c.picture_path end,
		case when s.called = 'league' then c.status else private.tdc_tournament_status(c.id) end,
		c.status_manual,
		c.starts_on,
		case when s.called = 'tournament' then st.starts_at end,
		case when s.called = 'league' then private.tdc_season_venue_list(c.id) else private.tdc_tournament_venue_list(c.id) end,
		(select p.display_name from public.tbl_players p where p.user_id = c.created_by),
		(select array_agg(p.display_name order by r.created_at, p.display_name)
			from public.tbl_competition_roles r join public.tbl_players p on p.id = r.player_id
			where r.competition_id = c.id and r.role = 'director'),
		c.sanctioned, c.is_listed,
		(select count(*)::integer from public.tbl_matches m where m.competition_id = c.id),
		(select count(*)::integer from public.tbl_frames f join public.tbl_matches m on m.id = f.match_id where m.competition_id = c.id),
		(select count(*)::integer from public.tbl_competitions o where o.series_id = c.series_id)
	from public.tbl_competitions c
	join public.tbl_series s on s.id = c.series_id
	left join public.tbl_stages st on st.competition_id = c.id and st.position = 1 and s.called = 'tournament'
	where c.night_stage_id is null
	order by coalesce((st.starts_at at time zone 'Africa/Johannesburg')::date, c.starts_on) desc nulls last, c.created_at desc;
end;
$function$;

revoke all on function public.tdc_owner_events() from public, anon;
grant execute on function public.tdc_owner_events() to authenticated;

-- ── 6. Patched, their text as it was but for the lines said ──
-- A season's settings saved: sanctioned stays as it is (it was put back to off)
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
		entry_fee_credits = excluded.entry_fee_credits,   -- sanctioned is not the season's row's to say: kept (20261214110000)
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

-- A season gone: its period in the old table goes too
CREATE OR REPLACE FUNCTION private.tdc_mirror_back_competition_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_period uuid;
begin
	if tg_op = 'DELETE' then
		delete from public.tbl_tournaments where id = old.id;
		delete from public.tbl_league_seasons where id = old.id returning season_id into v_period;
		-- Its period goes with it unless another season shares it (20261214110000)
		delete from public.tbl_seasons s where s.id = v_period
			and not exists (select 1 from public.tbl_league_seasons o where o.season_id = s.id);
	else
		perform private.tdc_mirror_back_tournament(new.id);
		perform private.tdc_mirror_back_league_season(new.id);
	end if;
	return null;
end;
$function$;

-- The words: sanctioned, not ranked
CREATE OR REPLACE FUNCTION public.tdc_delete_match(p_match_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me      uuid;
	v_match   public.tbl_matches%rowtype;
	v_home    text;
	v_away    text;
	v_hs      integer;
	v_as      integer;
	v_frames  integer;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select * into v_match from public.tbl_matches where id = p_match_id;
	if v_match.id is null then raise exception 'TDC (Error): match % not found.', p_match_id; end if;

	if v_match.sanctioned then
		raise exception 'This match is sanctioned, so it cannot be deleted.';
	end if;

	-- One place decides (audit A1, 24 Oct): the people running a tournament
	-- or league for a match on its fixtures, the players for a social one.
	if not private.tdc_can_delete_match(p_match_id) then
		if private.tdc_match_competition(p_match_id) is not null then
			raise exception 'This match is part of a tournament. Only the people running it can delete it.';
		elsif private.tdc_league_season_of_match(p_match_id) is not null then
			raise exception 'This match is part of a league. Only the people running it can delete it.';
		end if;
		raise exception 'Only the players in this match can delete it.';
	end if;

	v_me := private.tdc_me();

	-- Everything worth keeping, gathered while it still exists.
	-- Doubles (20261119124608): every seat, "UV & Sam". Singles: the one name.
	select string_agg(p.display_name, ' & ' order by x.ord) into v_home
	from unnest(private.tdc_match_side_players(p_match_id, 'home')) with ordinality as x(id, ord)
	join public.tbl_players p on p.id = x.id;
	select string_agg(p.display_name, ' & ' order by x.ord) into v_away
	from unnest(private.tdc_match_side_players(p_match_id, 'away')) with ordinality as x(id, ord)
	join public.tbl_players p on p.id = x.id;

	-- A team by its name (20261213130000)
	if v_match.home_side_kind = 'team' then
		select name into v_home from private.tdc_team_of(v_match.home_team_id);
		select name into v_away from private.tdc_team_of(v_match.away_team_id);
	end if;

	select count(*) filter (where status = 'complete' and winner_side = 'home'),
		count(*) filter (where status = 'complete' and winner_side = 'away'),
		count(*)
		into v_hs, v_as, v_frames
	from public.tbl_frames where match_id = p_match_id;

	insert into public.tbl_deleted_matches (match_id, deleted_by, home_player_id, away_player_id,
		home_entity_id, away_entity_id, home_players, away_players, summary)
	values (
		p_match_id, v_me, v_match.home_player_id, v_match.away_player_id,
		private.tdc_side_entity_of(v_match.home_player_id), private.tdc_side_entity_of(v_match.away_player_id),
		-- A doubles side's seats: the members of the pair made for the match.
		(select array_agg(s.player_id order by s.seat) from public.tbl_members s
			join public.tbl_entities pr on pr.id = s.entity_id and pr.kind in ('pair', 'team') and not pr.saved
			where pr.id = v_match.home_entity_id),
		(select array_agg(s.player_id order by s.seat) from public.tbl_members s
			join public.tbl_entities pr on pr.id = s.entity_id and pr.kind in ('pair', 'team') and not pr.saved
			where pr.id = v_match.away_entity_id),
		coalesce(v_home, 'Home') || ' ' || v_hs || ' – ' || coalesce(v_away, 'Away') || ' ' || v_as
			|| ', ' || v_frames || ' frame' || case when v_frames = 1 then '' else 's' end
	)
	on conflict (match_id) do nothing;

	perform set_config('tdc.card_unlock', 'on', true);
	delete from public.tbl_matches where id = p_match_id;
	perform set_config('tdc.card_unlock', 'off', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_reopen_card(p_match_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me    uuid;
	v_match public.tbl_matches%rowtype;
	v_state jsonb;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select * into v_match from public.tbl_matches where id = p_match_id;
	if v_match.id is null then raise exception 'TDC (Error): match % not found.', p_match_id; end if;

	v_me := private.tdc_my_player_on_match(p_match_id);
	-- Whoever made the match without playing in it submits its card, so takes it
	-- back too (20261213120000).
	if v_me is null and private.tdc_made_match(p_match_id) then
		v_me := private.tdc_me();
	end if;
	if v_me is null then
		raise exception 'Only the players in this match can reopen its scorecard.';
	end if;

	if v_match.sanctioned then
		raise exception 'This match is sanctioned. Ask whoever runs the event to reopen it.';
	end if;

	v_state := private.tdc_card_state(p_match_id);

	-- Settled is final for the players (UV, 23 Oct). In a competition the
	-- people running it can send it back; in a social match nobody can.
	if v_state->>'state' in ('agreed', 'approved') then
		if private.tdc_match_competition(p_match_id) is not null
			or private.tdc_league_season_of_match(p_match_id) is not null then
			raise exception 'This result is settled. Ask whoever is running the competition to send it back.';
		end if;
		raise exception 'This scorecard is settled and can no longer be changed.';
	end if;

	-- What is left is withdrawing: only an unanswered card, only its submitter.
	if v_state->>'state' <> 'awaiting' then
		raise exception 'This scorecard has not been submitted, so there is nothing to take back.';
	end if;
	if (v_state->>'submitted_by')::uuid is distinct from v_me then
		raise exception 'You did not submit this scorecard. Say what is wrong with it instead.';
	end if;

	insert into public.tbl_match_events (match_id, player_id, kind, card_version)
	values (p_match_id, v_me, 'reopened', v_match.card_version);

	update public.tbl_matches
	set status = 'in_progress', ended_at = null
	where id = p_match_id;

	return private.tdc_card_state(p_match_id);
end;
$function$;

-- The same, and refused for a sanctioned one with no match yet
CREATE OR REPLACE FUNCTION public.tdc_delete_tournament(p_tournament_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t public.tbl_tournaments%rowtype;
	v_m uuid;
begin
	if not private.tdc_is_site_owner() then
		raise exception 'Only the site owner can delete a tournament.';
	end if;

	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if v_t.sanctioned or exists (
		select 1 from public.tbl_tournament_fixtures f
		join public.tbl_matches m on m.id = f.match_id
		where f.tournament_id = p_tournament_id and coalesce(m.sanctioned, false)
	) or exists (
		select 1 from public.tbl_matches m
		where m.tournament_id = p_tournament_id and coalesce(m.sanctioned, false)
	) then
		raise exception 'This tournament is sanctioned, so it cannot be deleted. Turn Sanctioned off first.';
	end if;

	-- Pay in one step (20261211115734): the credits' record names its entries
	if exists (
		select 1 from public.tbl_entries e
		where e.competition_id = p_tournament_id and (
			exists (select 1 from public.tbl_credit_ledger l where l.entry_id = e.id
				or l.buy_in_id in (select b.id from public.tbl_entry_buy_ins b where b.entry_id = e.id))
			or exists (select 1 from public.tbl_credit_top_ups t where t.for_entry_id = e.id
				or t.for_buy_in_id in (select b.id from public.tbl_entry_buy_ins b where b.entry_id = e.id)))
	) then
		raise exception 'Players paid on the site for this tournament, so it cannot be deleted. Cancel it instead.';
	end if;

	for v_m in
		select f.match_id from public.tbl_tournament_fixtures f
		where f.tournament_id = p_tournament_id and f.match_id is not null
		union
		select m.id from public.tbl_matches m
		where m.tournament_id = p_tournament_id
	loop
		perform public.tdc_delete_match(v_m);
	end loop;

	delete from public.tbl_competitions where id = p_tournament_id;
	-- A one-off's series goes with it; a recurring one's stays while it has any.
	delete from public.tbl_series s
	where s.id = coalesce(v_t.series_id, v_t.id) and s.called = 'tournament'
		and not exists (select 1 from public.tbl_competitions c where c.series_id = s.id);
	return v_t.picture_path;
end;
$function$;
