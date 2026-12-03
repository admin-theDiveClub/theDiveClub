-- Competitions redesign, step 4, stage 1: the mirror (docs/design/competitions.md
-- §10; STATUS-detail RD1).
--
-- Until the functions have moved onto the new tables, the old functions still
-- write the old ones. These triggers copy every such write into the new tables
-- the way the move (20261203090621) copies a row, so the new tables are always
-- what the move would make of the old ones. The functions can then move one
-- area at a time, reads first, with every test passing at each step.
--
-- Each old table has one sync function, private.tdc_mirror_<row>(key), which
-- makes the new rows match the old row as it now stands, or removes them when
-- it is gone. The triggers call it after every insert, update and delete. The
-- columns the redesign added to existing tables (the match's sides and shape,
-- the competition of an official, a notification, a connect request and a
-- deleted match) are filled by triggers before the row is written.
--
-- The mirror goes when the last function writing the old tables has moved.
-- The checks that it holds: tools/competitions-move/mirror-check.sql, run at
-- the end of every test file by tools/competitions-move/mirror-tests.py.
--
-- Claude's, detail (3 Dec):
--   - a pair record made after the move ("Alice & Bob", the 2 Dec stop-gap)
--     is mirrored as the player it is in the old tables, by its solo entity:
--     real pairs come with the new entry functions. The entrant scorers are
--     not mirrored: nothing but a data migration writes them.
--   - a doubles social match (tbl_match_side_players) gets a pair entity a
--     side, made for the match (saved false), play together. The move had
--     none to copy (0 on 3 Dec).
--   - a season's side size is its team size in force (the league's rules
--     with the season's overrides), as private.tdc_singles_season reads it.
--     On 3 Dec no season overrode it, so this is the move's mapping.
--   - a table number used at a venue that lacks it adds the table, as the
--     move made every number used. A table that cannot be placed (the
--     competition is played at no venue, which happens for a moment while
--     its venues are replaced) is left out until it can be; the check finds
--     any left out at the end.
--   - a fixture holding a match while a side is empty (an old test's
--     shortcut, or for a moment while a result is cleared and before its
--     match is deleted) is mirrored without its match: the new table refuses
--     a match on a fixture with a side missing. The match still finds its
--     competition and stage (its tournament's).
--   - the catch-up at the end runs every sync function over every row, so a
--     write made between the move and this migration is not lost. On the
--     rehearsal copy it changes nothing the move made.

-- ─────────────────────────────────────────────────────────────────
-- Helpers
-- ─────────────────────────────────────────────────────────────────

-- A version 3 ruleset as a series' version 4 one: the sport first, no team size.
create function private.tdc_mirror_rules(p_rules jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
	select (p_rules - 'team_size' - 'version') || '{"version": 4, "sport": "cue_sports"}'::jsonb;
$$;

-- A season's team size in force, read from the old tables.
create function private.tdc_mirror_team_size(p_league_season_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
	select private.tdc_team_size(l.rules || ls.rules_overrides)
	from public.tbl_league_seasons ls
	join public.tbl_leagues l on l.id = ls.league_id
	where ls.id = p_league_season_id;
$$;

-- The venue a competition is played at: its first.
create function private.tdc_mirror_played_at(p_competition_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
	select venue_id from public.tbl_competition_venues
	where competition_id = p_competition_id
	order by position
	limit 1;
$$;

-- A venue's table by number, made if the venue lacks it.
create function private.tdc_mirror_venue_table(p_venue_id uuid, p_number integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_id uuid;
begin
	select id into v_id from public.tbl_venue_tables where venue_id = p_venue_id and number = p_number;
	if v_id is null then
		insert into public.tbl_venue_tables (venue_id, number) values (p_venue_id, p_number)
		returning id into v_id;
	end if;
	return v_id;
end;
$$;

-- Matches read their competition and stage again (the trigger below fills
-- them before the row is written).
create function private.tdc_mirror_touch_match(p_match_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
	update public.tbl_matches set tournament_id = tournament_id where id = p_match_id;
$$;

-- ─────────────────────────────────────────────────────────────────
-- Series and competitions
-- ─────────────────────────────────────────────────────────────────

-- tbl_leagues → tbl_series, same id. Its seasons follow: they take the
-- league's venue, counter and team size.
create function private.tdc_mirror_league(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_season uuid;
begin
	if not exists (select 1 from public.tbl_leagues where id = p_id) then
		delete from public.tbl_series where id = p_id;
		return;
	end if;

	insert into public.tbl_series (id, created_at, created_by, name, called, recurring, rules,
		picture_path, short_code, short_code_by, document_path, show_generated_rules)
	select l.id, l.created_at, l.created_by, l.name, 'league', true, private.tdc_mirror_rules(l.rules),
		l.picture_path, l.short_code, l.short_code_by, l.document_path, l.show_generated_rules
	from public.tbl_leagues l
	where l.id = p_id
	on conflict (id) do update set
		created_at = excluded.created_at, created_by = excluded.created_by, name = excluded.name,
		called = excluded.called, recurring = excluded.recurring, rules = excluded.rules,
		picture_path = excluded.picture_path, short_code = excluded.short_code,
		short_code_by = excluded.short_code_by, document_path = excluded.document_path,
		show_generated_rules = excluded.show_generated_rules;

	for v_season in select id from public.tbl_league_seasons where league_id = p_id loop
		perform private.tdc_mirror_league_season(v_season);
	end loop;
end;
$$;

-- tbl_league_seasons (with tbl_seasons and its league) → tbl_competitions,
-- same id. When its side size changes (a league turned singles, or back),
-- its teams and entrants follow.
create function private.tdc_mirror_league_season(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_before smallint;
	v_r      uuid;
begin
	select side_size into v_before from public.tbl_competitions where id = p_id;
	if not exists (select 1 from public.tbl_league_seasons where id = p_id) then
		delete from public.tbl_competitions where id = p_id;
		return;
	end if;

	insert into public.tbl_competitions (id, created_at, created_by, series_id, name, venue_id, status, status_manual,
		starts_on, ends_on, rules, side_size, play, accounts_required, entry_mode, paid_confirms, payment_by,
		is_listed, public_shows_players, max_entries, max_reserves, captains_claim, join_requests,
		entry_fee_credits, sanctioned, next_match_number)
	select ls.id, ls.created_at, ls.created_by, ls.league_id, ls.name, l.venue_id,
		case ls.status when 'taking_entries' then 'open' when 'running' then 'in_progress'
			when 'on_break' then 'on_break' when 'finished' then 'complete' end,
		true,
		s.starts_on, s.ends_on,
		ls.rules_overrides - 'team_size' - 'version' - 'sport',
		z.n,
		case when z.n = 1 then 'singles' else 'frame_by_frame' end,
		true,
		case ls.entry_mode when 'ld_only' then 'director_only' else ls.entry_mode end,
		ls.paid_confirms,
		case when z.n = 1 then 'entry' else 'member' end,
		ls.is_listed, ls.public_shows_players, null,
		case when z.n = 1 then 0 else ls.max_reserves end,
		z.n > 1, z.n > 1,
		0, false, l.next_match_number
	from public.tbl_league_seasons ls
	join public.tbl_leagues l on l.id = ls.league_id
	join public.tbl_seasons s on s.id = ls.season_id
	cross join lateral (select private.tdc_team_size(l.rules || ls.rules_overrides) as n) z
	where ls.id = p_id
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

	if v_before is not null and v_before <> (select side_size from public.tbl_competitions where id = p_id) then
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
	end if;
end;
$$;

-- A tournament series → tbl_series, id = the series' id (a one-off's own).
-- Name, rules and dates from the tournament whose id it is, else the
-- earliest. Every tournament of it follows: a tournament's rules are kept as
-- the keys that differ from its series'.
create function private.tdc_mirror_tournament_series(p_series_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_rep public.tbl_tournaments;
	v_t   uuid;
begin
	select * into v_rep from public.tbl_tournaments t
	where coalesce(t.series_id, t.id) = p_series_id
	order by (t.id = p_series_id) desc, t.created_at, t.id
	limit 1;

	if not found then
		delete from public.tbl_series s
		where s.id = p_series_id and s.called = 'tournament'
			and not exists (select 1 from public.tbl_competitions c where c.series_id = s.id);
		return;
	end if;

	insert into public.tbl_series (id, created_at, created_by, name, called, recurring, rules)
	values (p_series_id, v_rep.created_at, v_rep.created_by, v_rep.name, 'tournament',
		v_rep.series_id is not null, private.tdc_mirror_rules(v_rep.rules))
	on conflict (id) do update set
		created_at = excluded.created_at, created_by = excluded.created_by, name = excluded.name,
		called = excluded.called, recurring = excluded.recurring, rules = excluded.rules;

	for v_t in select id from public.tbl_tournaments where coalesce(series_id, id) = p_series_id loop
		perform private.tdc_mirror_tournament(v_t);
	end loop;
end;
$$;

-- tbl_tournaments → tbl_competitions, same id, and its one stage. Two a side,
-- together, where its entrants are pairs.
create function private.tdc_mirror_tournament(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_stage uuid;
begin
	if not exists (select 1 from public.tbl_tournaments where id = p_id) then
		delete from public.tbl_competitions where id = p_id;
		return;
	end if;

	insert into public.tbl_competitions (id, created_at, created_by, series_id, name, venue_id, status, status_manual,
		starts_on, rules, side_size, play, accounts_required, entry_mode, paid_confirms, payment_by,
		is_listed, public_shows_players, max_entries, max_reserves, captains_claim, join_requests,
		entry_fee_credits, sanctioned, picture_path, short_code, short_code_by, next_match_number)
	select t.id, t.created_at, t.created_by, coalesce(t.series_id, t.id), t.name, t.venue_id, t.status, t.status_manual,
		(t.starts_at at time zone 'Africa/Johannesburg')::date,
		(select coalesce(jsonb_object_agg(e.key, e.value), '{}')
			from jsonb_each(t.rules - 'team_size' - 'version') e
			where sr.rules -> e.key is distinct from e.value),
		case when pairs.has_pairs then 2 else 1 end,
		case when pairs.has_pairs then 'together' else 'singles' end,
		false,
		case t.entry_mode when 'td_only' then 'director_only' else t.entry_mode end,
		t.paid_confirms, 'entry', t.is_listed, true, t.max_entrants, 0, false, false,
		t.entry_fee_credits, t.sanctioned,
		t.picture_path, t.short_code, t.short_code_by, t.next_match_number
	from public.tbl_tournaments t
	join public.tbl_series sr on sr.id = coalesce(t.series_id, t.id)
	cross join lateral (
		select exists (
			select 1 from public.tbl_tournament_entrants e
			join public.tbl_entities pr on pr.id = e.player_id and pr.kind = 'pair'
			where e.tournament_id = t.id
		) as has_pairs
	) pairs
	where t.id = p_id
	on conflict (id) do update set
		created_at = excluded.created_at, created_by = excluded.created_by, series_id = excluded.series_id,
		name = excluded.name, venue_id = excluded.venue_id, status = excluded.status,
		status_manual = excluded.status_manual, starts_on = excluded.starts_on, rules = excluded.rules,
		side_size = excluded.side_size, play = excluded.play, accounts_required = excluded.accounts_required,
		entry_mode = excluded.entry_mode, paid_confirms = excluded.paid_confirms,
		payment_by = excluded.payment_by, is_listed = excluded.is_listed,
		public_shows_players = excluded.public_shows_players, max_entries = excluded.max_entries,
		max_reserves = excluded.max_reserves, captains_claim = excluded.captains_claim,
		join_requests = excluded.join_requests, entry_fee_credits = excluded.entry_fee_credits,
		sanctioned = excluded.sanctioned, picture_path = excluded.picture_path,
		short_code = excluded.short_code, short_code_by = excluded.short_code_by,
		next_match_number = excluded.next_match_number;

	select id into v_stage from public.tbl_stages where competition_id = p_id and position = 1;
	if v_stage is null then
		insert into public.tbl_stages (competition_id, position, name, format, format_options, third_place,
			progression, auto_draw, starts_at, created_at, created_by)
		select t.id, 1, t.name, t.format, t.format_options, t.third_place, t.progression, t.auto_draw,
			t.starts_at, t.created_at, t.created_by
		from public.tbl_tournaments t
		where t.id = p_id;
	else
		update public.tbl_stages st
		set name = t.name, format = t.format, format_options = t.format_options, third_place = t.third_place,
			progression = t.progression, auto_draw = t.auto_draw, starts_at = t.starts_at,
			created_at = t.created_at, created_by = t.created_by
		from public.tbl_tournaments t
		where t.id = p_id and st.id = v_stage;
	end if;

	perform private.tdc_mirror_stage_tables(p_id);
end;
$$;

-- A tournament's listed tables → its stage's tables, in order.
create function private.tdc_mirror_stage_tables(p_tournament_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_stage  uuid;
	v_venue  uuid;
	v_tables integer[];
begin
	select id into v_stage from public.tbl_stages where competition_id = p_tournament_id and position = 1;
	select tables into v_tables from public.tbl_tournaments where id = p_tournament_id;
	if v_stage is null then
		return;
	end if;

	delete from public.tbl_stage_tables where stage_id = v_stage;
	v_venue := private.tdc_mirror_played_at(p_tournament_id);
	if v_venue is null or coalesce(cardinality(v_tables), 0) = 0 then
		return;
	end if;

	insert into public.tbl_stage_tables (stage_id, table_id, position)
	select v_stage, private.tdc_mirror_venue_table(v_venue, n.number), n.o
	from unnest(v_tables) with ordinality n(number, o);
end;
$$;

-- Every table of a competition again: its stage's and each fixture's (its
-- venue changed).
create function private.tdc_mirror_competition_tables(p_competition_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_f uuid;
begin
	if exists (select 1 from public.tbl_tournaments where id = p_competition_id) then
		perform private.tdc_mirror_stage_tables(p_competition_id);
		for v_f in select id from public.tbl_tournament_fixtures where tournament_id = p_competition_id and table_no is not null loop
			perform private.tdc_mirror_tournament_fixture(v_f);
		end loop;
	else
		for v_f in select id from public.tbl_league_fixtures where league_season_id = p_competition_id and cardinality(table_numbers) > 0 loop
			perform private.tdc_mirror_league_fixture(v_f);
		end loop;
	end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────────
-- Entities, members and entries
-- ─────────────────────────────────────────────────────────────────

-- tbl_teams of a team season → tbl_entities (same id) and its entry (same
-- id). A team of one is no entity: its player's entry takes its id.
create function private.tdc_mirror_team(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	if not exists (
		select 1 from public.tbl_teams tm
		where tm.id = p_id and private.tdc_mirror_team_size(tm.league_season_id) > 1
	) then
		delete from public.tbl_entries where id = p_id and entity_id = p_id;
		delete from public.tbl_entities where id = p_id and kind = 'team';
		return;
	end if;

	insert into public.tbl_entities (id, created_at, created_by, kind, name, picture_path, competition_id, lineage_id)
	select tm.id, tm.created_at, tm.created_by, 'team', tm.name, tm.picture_path, tm.league_season_id, tm.team_lineage_id
	from public.tbl_teams tm
	where tm.id = p_id
	on conflict (id) do update set
		created_at = excluded.created_at, created_by = excluded.created_by, name = excluded.name,
		picture_path = excluded.picture_path, competition_id = excluded.competition_id,
		lineage_id = excluded.lineage_id;

	insert into public.tbl_entries (id, created_at, added_by, competition_id, entity_id, status)
	select tm.id, tm.created_at, tm.created_by, tm.league_season_id, tm.id, 'confirmed'
	from public.tbl_teams tm
	where tm.id = p_id
	on conflict (id) do update set
		created_at = excluded.created_at, added_by = excluded.added_by,
		competition_id = excluded.competition_id, entity_id = excluded.entity_id;
end;
$$;

-- A singles season entrant's entry id: their team of one's, else their own.
-- Where two still share a team (for a moment, while a team league turns
-- singles), the earlier keeps the team's.
create function private.tdc_mirror_entry_key(p_entrant_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
	select case when e.team_id is null or exists (
			select 1 from public.tbl_league_season_entrants o
			where o.team_id = e.team_id and o.id <> e.id and (o.created_at, o.id) < (e.created_at, e.id)
		) then e.id else e.team_id end
	from public.tbl_league_season_entrants e
	where e.id = p_entrant_id;
$$;

-- tbl_league_season_entrants → a member (same id) in a team season; in a
-- singles season, an entry of the player's solo entity with their team of
-- one's id, else their own.
create function private.tdc_mirror_league_entrant(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_e    public.tbl_league_season_entrants;
	v_solo uuid;
begin
	select * into v_e from public.tbl_league_season_entrants where id = p_id;
	if not found then
		return;
	end if;

	if private.tdc_mirror_team_size(v_e.league_season_id) > 1 then
		insert into public.tbl_members (id, created_at, added_by, player_id, entity_id, competition_id,
			is_captain, status, confirmed_at, paid_at)
		values (v_e.id, v_e.created_at, v_e.added_by, v_e.player_id, v_e.team_id, v_e.league_season_id,
			v_e.is_captain, v_e.status, v_e.confirmed_at, v_e.paid_at)
		on conflict (id) do update set
			created_at = excluded.created_at, added_by = excluded.added_by, player_id = excluded.player_id,
			entity_id = excluded.entity_id, competition_id = excluded.competition_id,
			is_captain = excluded.is_captain, status = excluded.status,
			confirmed_at = excluded.confirmed_at, paid_at = excluded.paid_at;
		return;
	end if;

	if v_e.status in ('inactive', 'suspended') then
		raise exception 'TDC (Error): the mirror: a singles season''s entrant cannot be %; an entry has no such status.', v_e.status;
	end if;

	select id into v_solo from public.tbl_entities where solo_player_id = v_e.player_id;

	insert into public.tbl_entries (id, created_at, added_by, competition_id, entity_id, status, confirmed_at, paid_at)
	values (private.tdc_mirror_entry_key(v_e.id), v_e.created_at, v_e.added_by, v_e.league_season_id, v_solo,
		case v_e.status when 'active' then 'confirmed' else v_e.status end,
		v_e.confirmed_at, v_e.paid_at)
	on conflict (id) do update set
		created_at = excluded.created_at, added_by = excluded.added_by,
		competition_id = excluded.competition_id, entity_id = excluded.entity_id,
		status = excluded.status, confirmed_at = excluded.confirmed_at, paid_at = excluded.paid_at;
end;
$$;

-- tbl_tournament_entrants → tbl_entries, same id: a pair's entity if the
-- record is a moved pair, else the player's solo entity.
create function private.tdc_mirror_tournament_entrant(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	if not exists (select 1 from public.tbl_tournament_entrants where id = p_id) then
		delete from public.tbl_entries where id = p_id;
		return;
	end if;

	insert into public.tbl_entries (id, created_at, added_by, competition_id, entity_id, status, seed, paid_at)
	select e.id, e.created_at, e.added_by, e.tournament_id,
		coalesce(
			(select pr.id from public.tbl_entities pr where pr.id = e.player_id and pr.kind = 'pair'),
			(select so.id from public.tbl_entities so where so.solo_player_id = e.player_id)),
		e.status, e.seed, e.paid_at
	from public.tbl_tournament_entrants e
	where e.id = p_id
	on conflict (id) do update set
		created_at = excluded.created_at, added_by = excluded.added_by,
		competition_id = excluded.competition_id, entity_id = excluded.entity_id,
		status = excluded.status, seed = excluded.seed, paid_at = excluded.paid_at;
end;
$$;

-- ─────────────────────────────────────────────────────────────────
-- Fixtures
-- ─────────────────────────────────────────────────────────────────

-- A league round → its stage (position = round, format fixed), made with its
-- first fixture and removed with its last. Returns the stage, or null.
create function private.tdc_mirror_league_round(p_league_season_id uuid, p_round integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_stage uuid;
begin
	select id into v_stage from public.tbl_stages where competition_id = p_league_season_id and position = p_round;

	if not exists (
		select 1 from public.tbl_league_fixtures where league_season_id = p_league_season_id and round = p_round
	) then
		if v_stage is not null then
			delete from public.tbl_stages where id = v_stage;
		end if;
		return null;
	end if;

	if v_stage is null then
		insert into public.tbl_stages (competition_id, position, name, format, starts_at, created_at)
		select p_league_season_id, p_round, 'Round ' || p_round, 'fixed', min(f.scheduled_at), min(f.created_at)
		from public.tbl_league_fixtures f
		where f.league_season_id = p_league_season_id and f.round = p_round
		returning id into v_stage;
	else
		update public.tbl_stages st
		set starts_at = x.starts_at, created_at = x.created_at
		from (
			select min(f.scheduled_at) as starts_at, min(f.created_at) as created_at
			from public.tbl_league_fixtures f
			where f.league_season_id = p_league_season_id and f.round = p_round
		) x
		where st.id = v_stage;
	end if;
	return v_stage;
end;
$$;

-- tbl_league_fixtures → tbl_fixtures, same id, in its round's stage. A team's
-- id is its entry's. Its table numbers → the played-at venue's tables, set by
-- hand.
create function private.tdc_mirror_league_fixture(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_f     public.tbl_league_fixtures;
	v_stage uuid;
	v_venue uuid;
begin
	select * into v_f from public.tbl_league_fixtures where id = p_id;
	if not found then
		delete from public.tbl_fixtures where id = p_id;
		return;
	end if;

	v_stage := private.tdc_mirror_league_round(v_f.league_season_id, v_f.round);

	-- A match moving here from another fixture leaves that one first.
	if v_f.away_team_id is null then
		v_f.match_id := null;
	end if;
	if v_f.match_id is not null then
		update public.tbl_fixtures set match_id = null where match_id = v_f.match_id and id <> p_id;
	end if;

	insert into public.tbl_fixtures (id, created_at, created_by, stage_id, bracket, round, position,
		home_entry_id, away_entry_id, match_id, match_number, scheduled_at, venue_id, external_ref)
	values (v_f.id, v_f.created_at, v_f.created_by, v_stage, 'main', 1, v_f.position,
		v_f.home_team_id, v_f.away_team_id, v_f.match_id, v_f.match_number, v_f.scheduled_at, v_f.venue_id, v_f.external_ref)
	on conflict (id) do update set
		created_at = excluded.created_at, created_by = excluded.created_by, stage_id = excluded.stage_id,
		bracket = excluded.bracket, round = excluded.round, position = excluded.position,
		home_entry_id = excluded.home_entry_id, away_entry_id = excluded.away_entry_id,
		match_id = excluded.match_id, match_number = excluded.match_number,
		scheduled_at = excluded.scheduled_at, venue_id = excluded.venue_id, external_ref = excluded.external_ref;

	delete from public.tbl_fixture_tables where fixture_id = p_id;
	v_venue := private.tdc_mirror_played_at(v_f.league_season_id);
	if v_venue is not null and cardinality(v_f.table_numbers) > 0 then
		insert into public.tbl_fixture_tables (fixture_id, table_id, manual)
		select p_id, private.tdc_mirror_venue_table(v_venue, n.number), true
		from (select distinct unnest(v_f.table_numbers) as number) n;
	end if;
end;
$$;

-- tbl_tournament_fixtures → tbl_fixtures, same id, in the tournament's stage;
-- 'entrant' sources become 'entry'. Its table → the played-at venue's.
create function private.tdc_mirror_tournament_fixture(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_f     public.tbl_tournament_fixtures;
	v_stage uuid;
	v_venue uuid;
begin
	select * into v_f from public.tbl_tournament_fixtures where id = p_id;
	if not found then
		delete from public.tbl_fixtures where id = p_id;
		return;
	end if;

	select id into v_stage from public.tbl_stages where competition_id = v_f.tournament_id and position = 1;

	if v_f.home_entrant_id is null or v_f.away_entrant_id is null then
		v_f.match_id := null;
	end if;
	if v_f.match_id is not null then
		update public.tbl_fixtures set match_id = null where match_id = v_f.match_id and id <> p_id;
	end if;

	insert into public.tbl_fixtures (id, created_at, stage_id, bracket, round, position, pool,
		home_source_type, home_source_ref, away_source_type, away_source_ref,
		home_entry_id, away_entry_id, match_id, advanced_entry_id, advance_reason, match_number)
	values (v_f.id, v_f.created_at, v_stage, v_f.bracket, v_f.round, v_f.position, v_f.pool,
		case v_f.home_source_type when 'entrant' then 'entry' else v_f.home_source_type end, v_f.home_source_ref,
		case v_f.away_source_type when 'entrant' then 'entry' else v_f.away_source_type end, v_f.away_source_ref,
		v_f.home_entrant_id, v_f.away_entrant_id, v_f.match_id, v_f.advanced_entrant_id, v_f.advance_reason,
		v_f.match_number)
	on conflict (id) do update set
		created_at = excluded.created_at, stage_id = excluded.stage_id, bracket = excluded.bracket,
		round = excluded.round, position = excluded.position, pool = excluded.pool,
		home_source_type = excluded.home_source_type, home_source_ref = excluded.home_source_ref,
		away_source_type = excluded.away_source_type, away_source_ref = excluded.away_source_ref,
		home_entry_id = excluded.home_entry_id, away_entry_id = excluded.away_entry_id,
		match_id = excluded.match_id, advanced_entry_id = excluded.advanced_entry_id,
		advance_reason = excluded.advance_reason, match_number = excluded.match_number;

	delete from public.tbl_fixture_tables where fixture_id = p_id;
	v_venue := private.tdc_mirror_played_at(v_f.tournament_id);
	if v_venue is not null and v_f.table_no is not null then
		insert into public.tbl_fixture_tables (fixture_id, table_id, manual)
		values (p_id, private.tdc_mirror_venue_table(v_venue, v_f.table_no), v_f.table_manual);
	end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────────
-- The satellites
-- ─────────────────────────────────────────────────────────────────

-- tbl_tournament_round_rules → tbl_round_rules, in the tournament's stage.
create function private.tdc_mirror_round_rules(p_tournament_id uuid, p_bracket text, p_round integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_stage uuid;
begin
	select id into v_stage from public.tbl_stages where competition_id = p_tournament_id and position = 1;
	if v_stage is null then
		return;
	end if;
	if not exists (
		select 1 from public.tbl_tournament_round_rules
		where tournament_id = p_tournament_id and bracket = p_bracket and round = p_round
	) then
		delete from public.tbl_round_rules where stage_id = v_stage and bracket = p_bracket and round = p_round;
		return;
	end if;

	insert into public.tbl_round_rules (stage_id, bracket, round, rules, created_at, created_by)
	select v_stage, r.bracket, r.round, r.rules - 'team_size' - 'version', r.created_at, r.created_by
	from public.tbl_tournament_round_rules r
	where r.tournament_id = p_tournament_id and r.bracket = p_bracket and r.round = p_round
	on conflict (stage_id, bracket, round) do update set
		rules = excluded.rules, created_at = excluded.created_at, created_by = excluded.created_by;
end;
$$;

-- tbl_league_standing_columns → tbl_standing_columns, same id; team and
-- entrant scopes become entry.
create function private.tdc_mirror_standing_column(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	if not exists (select 1 from public.tbl_league_standing_columns where id = p_id) then
		delete from public.tbl_standing_columns where id = p_id;
		return;
	end if;

	insert into public.tbl_standing_columns (id, created_at, created_by, competition_id, scope, position, name,
		equation, decimals, rank_priority, higher_first)
	select c.id, c.created_at, c.created_by, coalesce(c.league_season_id, c.tournament_id),
		case c.scope when 'player' then 'player' else 'entry' end,
		c.position, c.name, c.equation, c.decimals, c.rank_priority, c.higher_first
	from public.tbl_league_standing_columns c
	where c.id = p_id
	on conflict (id) do update set
		created_at = excluded.created_at, created_by = excluded.created_by,
		competition_id = excluded.competition_id, scope = excluded.scope, position = excluded.position,
		name = excluded.name, equation = excluded.equation, decimals = excluded.decimals,
		rank_priority = excluded.rank_priority, higher_first = excluded.higher_first;
end;
$$;

-- tbl_tournament_posters → tbl_posters.
create function private.tdc_mirror_poster(p_tournament_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	if not exists (select 1 from public.tbl_tournament_posters where tournament_id = p_tournament_id) then
		delete from public.tbl_posters where competition_id = p_tournament_id;
		return;
	end if;

	insert into public.tbl_posters (competition_id, created_at, generated_at, generated_by, is_public,
		include_entrants, include_draw, snapshot)
	select tournament_id, created_at, generated_at, generated_by, is_public, include_entrants, include_draw, snapshot
	from public.tbl_tournament_posters
	where tournament_id = p_tournament_id
	on conflict (competition_id) do update set
		created_at = excluded.created_at, generated_at = excluded.generated_at,
		generated_by = excluded.generated_by, is_public = excluded.is_public,
		include_entrants = excluded.include_entrants, include_draw = excluded.include_draw,
		snapshot = excluded.snapshot;
end;
$$;

-- tbl_team_join_requests → tbl_entity_join_requests, same id.
create function private.tdc_mirror_join_request(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	if not exists (select 1 from public.tbl_team_join_requests where id = p_id) then
		delete from public.tbl_entity_join_requests where id = p_id;
		return;
	end if;

	insert into public.tbl_entity_join_requests (id, created_at, entity_id, player_id)
	select r.id, r.created_at, r.team_id, r.player_id
	from public.tbl_team_join_requests r
	where r.id = p_id
	on conflict (id) do update set
		created_at = excluded.created_at, entity_id = excluded.entity_id, player_id = excluded.player_id;
end;
$$;

-- tbl_tournament_buy_ins → tbl_entry_buy_ins, same id.
create function private.tdc_mirror_buy_in(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	if not exists (select 1 from public.tbl_tournament_buy_ins where id = p_id) then
		delete from public.tbl_entry_buy_ins where id = p_id;
		return;
	end if;

	insert into public.tbl_entry_buy_ins (id, entry_id, paid_at, created_at, created_by)
	select id, entrant_id, paid_at, created_at, created_by
	from public.tbl_tournament_buy_ins
	where id = p_id
	on conflict (id) do update set
		entry_id = excluded.entry_id, paid_at = excluded.paid_at,
		created_at = excluded.created_at, created_by = excluded.created_by;
end;
$$;

-- tbl_league_season_venues and tbl_tournament_venues → tbl_competition_venues.
-- The played-at venue may have changed, so the competition's tables follow.
create function private.tdc_mirror_competition_venue(p_competition_id uuid, p_venue_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	if exists (select 1 from public.tbl_league_season_venues where league_season_id = p_competition_id and venue_id = p_venue_id) then
		insert into public.tbl_competition_venues (competition_id, venue_id, position, created_at, created_by)
		select league_season_id, venue_id, position, created_at, created_by
		from public.tbl_league_season_venues
		where league_season_id = p_competition_id and venue_id = p_venue_id
		on conflict (competition_id, venue_id) do update set
			position = excluded.position, created_at = excluded.created_at, created_by = excluded.created_by;
	elsif exists (select 1 from public.tbl_tournament_venues where tournament_id = p_competition_id and venue_id = p_venue_id) then
		insert into public.tbl_competition_venues (competition_id, venue_id, position, created_at, created_by)
		select tournament_id, venue_id, position, created_at, created_by
		from public.tbl_tournament_venues
		where tournament_id = p_competition_id and venue_id = p_venue_id
		on conflict (competition_id, venue_id) do update set
			position = excluded.position, created_at = excluded.created_at, created_by = excluded.created_by;
	else
		delete from public.tbl_competition_venues where competition_id = p_competition_id and venue_id = p_venue_id;
	end if;

	if exists (select 1 from public.tbl_competitions where id = p_competition_id) then
		perform private.tdc_mirror_competition_tables(p_competition_id);
	end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────────
-- Matches: their sides as entities, their shape, their competition
-- ─────────────────────────────────────────────────────────────────

-- One side of a match as an entity: a team's entity (or a team of one's
-- player alone); a doubles side's pair, made for the match; else the
-- player's pair (a moved pair record) or solo entity.
create function private.tdc_mirror_side(p_match_id uuid, p_side text, p_kind text,
	p_player_id uuid, p_team_id uuid, p_current uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_seats  uuid[];
	v_entity uuid;
begin
	if p_kind = 'team' then
		return coalesce(
			(select en.id from public.tbl_entities en where en.id = p_team_id and en.kind = 'team'),
			(select so.id from public.tbl_league_season_entrants e
				join public.tbl_entities so on so.solo_player_id = e.player_id
				where e.team_id = p_team_id
				order by e.created_at, e.id
				limit 1));
	end if;

	select array_agg(player_id order by seat) into v_seats
	from public.tbl_match_side_players
	where match_id = p_match_id and side = p_side;

	if coalesce(cardinality(v_seats), 0) > 1 then
		if p_current is not null
			and exists (select 1 from public.tbl_entities where id = p_current and kind = 'pair' and not saved)
			and (select array_agg(player_id order by seat) from public.tbl_members where entity_id = p_current) = v_seats then
			return p_current;
		end if;
		insert into public.tbl_entities (kind, saved) values ('pair', false) returning id into v_entity;
		insert into public.tbl_members (player_id, entity_id, seat)
		select s.player_id, v_entity, s.seat
		from unnest(v_seats) with ordinality s(player_id, seat);
		return v_entity;
	end if;

	return coalesce(
		(select pr.id from public.tbl_entities pr where pr.id = p_player_id and pr.kind = 'pair'),
		(select so.id from public.tbl_entities so where so.solo_player_id = p_player_id));
end;
$$;

-- Before a match is written: its sides, competition, stage and shape.
create function private.tdc_mirror_match()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_seats integer;
begin
	new.home_entity_id := private.tdc_mirror_side(new.id, 'home', new.home_side_kind, new.home_player_id, new.home_team_id, new.home_entity_id);
	new.away_entity_id := private.tdc_mirror_side(new.id, 'away', new.away_side_kind, new.away_player_id, new.away_team_id, new.away_entity_id);

	new.competition_id := coalesce(
		(select f.league_season_id from public.tbl_league_fixtures f where f.match_id = new.id limit 1),
		(select f.tournament_id from public.tbl_tournament_fixtures f where f.match_id = new.id limit 1),
		new.tournament_id,
		(select tm.league_season_id from public.tbl_teams tm where tm.id = new.home_team_id));
	if not exists (select 1 from public.tbl_competitions where id = new.competition_id) then
		new.competition_id := null;
	end if;

	new.stage_id := coalesce(
		(select fx.stage_id from public.tbl_fixtures fx
			join public.tbl_stages st on st.id = fx.stage_id
			where fx.match_id = new.id and st.competition_id = new.competition_id),
		(select st.id from public.tbl_stages st
			where st.competition_id = new.tournament_id and st.position = 1
				and new.competition_id = new.tournament_id));

	-- A league match's side size is its frozen team size (a change to the
	-- league re-freezes only untouched matches); any other's, its competition's.
	select case when ls.id is not null then greatest(private.tdc_team_size(new.rules), 1) else c.side_size end,
		case when ls.id is null then c.play when private.tdc_team_size(new.rules) > 1 then 'frame_by_frame' else 'singles' end
	into new.side_size, new.play
	from public.tbl_competitions c
	left join public.tbl_league_seasons ls on ls.id = c.id
	where c.id = new.competition_id;
	if new.side_size is null then
		select count(*) into v_seats from public.tbl_match_side_players where match_id = new.id and side = 'home';
		if v_seats > 1 then
			new.side_size := v_seats;
			new.play := 'together';
		else
			new.side_size := 1;
			new.play := 'singles';
		end if;
	end if;

	return new;
end;
$$;

create trigger tbl_matches_a_mirror
	before insert or update of home_side_kind, home_player_id, home_team_id,
		away_side_kind, away_player_id, away_team_id, tournament_id, rules
	on public.tbl_matches
	for each row execute function private.tdc_mirror_match();

-- A doubles match's seats are written after the match: its sides again.
create function private.tdc_mirror_match_side_players_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	if tg_op = 'INSERT' then
		update public.tbl_matches set tournament_id = tournament_id
		where id in (select match_id from new_rows);
	else
		update public.tbl_matches set tournament_id = tournament_id
		where id in (select match_id from old_rows);
	end if;
	return null;
end;
$$;

create trigger tbl_match_side_players_a_mirror_insert
	after insert on public.tbl_match_side_players
	referencing new table as new_rows
	for each statement execute function private.tdc_mirror_match_side_players_trg();

create trigger tbl_match_side_players_a_mirror_delete
	after delete on public.tbl_match_side_players
	referencing old table as old_rows
	for each statement execute function private.tdc_mirror_match_side_players_trg();

-- A deleted match's sides as entities.
create function private.tdc_mirror_deleted_match()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	new.home_entity_id := coalesce(
		(select pr.id from public.tbl_entities pr where pr.id = new.home_player_id and pr.kind = 'pair'),
		(select so.id from public.tbl_entities so where so.solo_player_id = new.home_player_id),
		case when new.home_player_id is null then new.home_entity_id end);
	new.away_entity_id := coalesce(
		(select pr.id from public.tbl_entities pr where pr.id = new.away_player_id and pr.kind = 'pair'),
		(select so.id from public.tbl_entities so where so.solo_player_id = new.away_player_id),
		case when new.away_player_id is null then new.away_entity_id end);
	return new;
end;
$$;

create trigger tbl_deleted_matches_a_mirror
	before insert or update of home_player_id, away_player_id
	on public.tbl_deleted_matches
	for each row execute function private.tdc_mirror_deleted_match();

-- ─────────────────────────────────────────────────────────────────
-- The links on rows that stay: an official's, a notification's, a connect
-- request's competition
-- ─────────────────────────────────────────────────────────────────

create function private.tdc_mirror_competition_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	new.competition_id := coalesce(new.tournament_id, new.league_season_id);
	return new;
end;
$$;

create trigger tbl_competition_roles_a_mirror
	before insert or update of tournament_id, league_season_id
	on public.tbl_competition_roles
	for each row execute function private.tdc_mirror_competition_role();

-- A league notification names its season in its link (?s=).
create function private.tdc_mirror_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	new.competition_id := coalesce(new.tournament_id, (
		select c.id from public.tbl_competitions c
		where new.link ~ '[?&]s=[0-9a-f-]{36}'
			and c.id = substring(new.link from '[?&]s=([0-9a-f-]{36})')::uuid
	));
	return new;
end;
$$;

create trigger tbl_notifications_a_mirror
	before insert or update of tournament_id, link
	on public.tbl_notifications
	for each row execute function private.tdc_mirror_notification();

create function private.tdc_mirror_connect_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	new.competition_id := new.tournament_id;
	return new;
end;
$$;

create trigger tbl_player_connect_requests_a_mirror
	before insert or update of tournament_id
	on public.tbl_player_connect_requests
	for each row execute function private.tdc_mirror_connect_request();

-- A venue's table count → its tables, 1 up to the count. Tables are never
-- removed: a fixture may name one.
create function private.tdc_mirror_venue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	insert into public.tbl_venue_tables (venue_id, number)
	select new.id, g.n from generate_series(1, coalesce(new.table_count, 0)) g(n)
	on conflict (venue_id, number) do nothing;
	return null;
end;
$$;

create trigger tbl_venues_a_mirror
	after insert or update of table_count
	on public.tbl_venues
	for each row execute function private.tdc_mirror_venue();

-- ─────────────────────────────────────────────────────────────────
-- The triggers on the old tables
-- ─────────────────────────────────────────────────────────────────

create function private.tdc_mirror_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_id uuid;
	v_s  uuid;
begin
	case tg_table_name
	when 'tbl_leagues' then
		perform private.tdc_mirror_league(coalesce(new.id, old.id));

	when 'tbl_seasons' then
		for v_s in select id from public.tbl_league_seasons where season_id = new.id loop
			perform private.tdc_mirror_league_season(v_s);
		end loop;

	when 'tbl_league_seasons' then
		perform private.tdc_mirror_league_season(coalesce(new.id, old.id));

	when 'tbl_tournaments' then
		if tg_op = 'DELETE' then
			delete from public.tbl_competitions where id = old.id;
		end if;
		if tg_op in ('UPDATE', 'DELETE') then
			perform private.tdc_mirror_tournament_series(coalesce(old.series_id, old.id));
		end if;
		if tg_op in ('INSERT', 'UPDATE') and (tg_op = 'INSERT' or coalesce(new.series_id, new.id) <> coalesce(old.series_id, old.id)) then
			perform private.tdc_mirror_tournament_series(coalesce(new.series_id, new.id));
		end if;

	when 'tbl_teams' then
		perform private.tdc_mirror_team(coalesce(new.id, old.id));

	when 'tbl_league_season_entrants' then
		-- The singles entry the old row made, when the new row makes another
		-- (same id: it is updated in place, so its fixtures keep it).
		if tg_op in ('UPDATE', 'DELETE') then
			select en.id into v_s from public.tbl_entries en
			join public.tbl_entities so on so.id = en.entity_id and so.solo_player_id = old.player_id
			where en.competition_id = old.league_season_id;
			if v_s is not null and (tg_op = 'DELETE' or v_s is distinct from private.tdc_mirror_entry_key(new.id)) then
				delete from public.tbl_entries where id = v_s;
				-- Another player still on that team (for a moment, while a team
				-- league turns singles) takes its entry back.
				for v_id in
					select e.id from public.tbl_league_season_entrants e
					where e.team_id = old.team_id and e.id <> old.id
				loop
					perform private.tdc_mirror_league_entrant(v_id);
				end loop;
			end if;
			if tg_op = 'DELETE' then
				delete from public.tbl_members where id = old.id;
			end if;
		end if;
		if tg_op in ('INSERT', 'UPDATE') then
			perform private.tdc_mirror_league_entrant(new.id);
		end if;

	when 'tbl_tournament_entrants' then
		perform private.tdc_mirror_tournament_entrant(coalesce(new.id, old.id));

	when 'tbl_league_fixtures' then
		perform private.tdc_mirror_league_fixture(coalesce(new.id, old.id));
		if tg_op = 'DELETE' or (tg_op = 'UPDATE' and (new.league_season_id, new.round) is distinct from (old.league_season_id, old.round)) then
			perform private.tdc_mirror_league_round(old.league_season_id, old.round);
		end if;
		if tg_op = 'DELETE' or (tg_op = 'UPDATE' and new.match_id is distinct from old.match_id) then
			perform private.tdc_mirror_touch_match(old.match_id);
		end if;
		if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.match_id is distinct from old.match_id) then
			perform private.tdc_mirror_touch_match(new.match_id);
		end if;

	when 'tbl_tournament_fixtures' then
		perform private.tdc_mirror_tournament_fixture(coalesce(new.id, old.id));
		if tg_op = 'DELETE' or (tg_op = 'UPDATE' and new.match_id is distinct from old.match_id) then
			perform private.tdc_mirror_touch_match(old.match_id);
		end if;
		if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.match_id is distinct from old.match_id) then
			perform private.tdc_mirror_touch_match(new.match_id);
		end if;

	when 'tbl_tournament_round_rules' then
		if tg_op in ('UPDATE', 'DELETE') then
			perform private.tdc_mirror_round_rules(old.tournament_id, old.bracket, old.round);
		end if;
		if tg_op in ('INSERT', 'UPDATE') then
			perform private.tdc_mirror_round_rules(new.tournament_id, new.bracket, new.round);
		end if;

	when 'tbl_league_standing_columns' then
		perform private.tdc_mirror_standing_column(coalesce(new.id, old.id));

	when 'tbl_tournament_posters' then
		if tg_op in ('UPDATE', 'DELETE') then
			perform private.tdc_mirror_poster(old.tournament_id);
		end if;
		if tg_op in ('INSERT', 'UPDATE') then
			perform private.tdc_mirror_poster(new.tournament_id);
		end if;

	when 'tbl_team_join_requests' then
		perform private.tdc_mirror_join_request(coalesce(new.id, old.id));

	when 'tbl_tournament_buy_ins' then
		perform private.tdc_mirror_buy_in(coalesce(new.id, old.id));

	when 'tbl_league_season_venues' then
		if tg_op in ('UPDATE', 'DELETE') then
			perform private.tdc_mirror_competition_venue(old.league_season_id, old.venue_id);
		end if;
		if tg_op in ('INSERT', 'UPDATE') then
			perform private.tdc_mirror_competition_venue(new.league_season_id, new.venue_id);
		end if;

	when 'tbl_tournament_venues' then
		if tg_op in ('UPDATE', 'DELETE') then
			perform private.tdc_mirror_competition_venue(old.tournament_id, old.venue_id);
		end if;
		if tg_op in ('INSERT', 'UPDATE') then
			perform private.tdc_mirror_competition_venue(new.tournament_id, new.venue_id);
		end if;
	end case;

	return null;
end;
$$;

-- Named to fire before the other triggers on these tables, so a competition
-- exists before (for example) its poster row or standings columns are made.
create trigger tbl_leagues_a_mirror after insert or update or delete on public.tbl_leagues
	for each row execute function private.tdc_mirror_trg();
create trigger tbl_seasons_a_mirror after update on public.tbl_seasons
	for each row execute function private.tdc_mirror_trg();
create trigger tbl_league_seasons_a_mirror after insert or update or delete on public.tbl_league_seasons
	for each row execute function private.tdc_mirror_trg();
create trigger tbl_tournaments_a_mirror after insert or update or delete on public.tbl_tournaments
	for each row execute function private.tdc_mirror_trg();
create trigger tbl_teams_a_mirror after insert or update or delete on public.tbl_teams
	for each row execute function private.tdc_mirror_trg();
create trigger tbl_league_season_entrants_a_mirror after insert or update or delete on public.tbl_league_season_entrants
	for each row execute function private.tdc_mirror_trg();
create trigger tbl_tournament_entrants_a_mirror after insert or update or delete on public.tbl_tournament_entrants
	for each row execute function private.tdc_mirror_trg();
create trigger tbl_league_fixtures_a_mirror after insert or update or delete on public.tbl_league_fixtures
	for each row execute function private.tdc_mirror_trg();
create trigger tbl_tournament_fixtures_a_mirror after insert or update or delete on public.tbl_tournament_fixtures
	for each row execute function private.tdc_mirror_trg();
create trigger tbl_tournament_round_rules_a_mirror after insert or update or delete on public.tbl_tournament_round_rules
	for each row execute function private.tdc_mirror_trg();
create trigger tbl_league_standing_columns_a_mirror after insert or update or delete on public.tbl_league_standing_columns
	for each row execute function private.tdc_mirror_trg();
create trigger tbl_tournament_posters_a_mirror after insert or update or delete on public.tbl_tournament_posters
	for each row execute function private.tdc_mirror_trg();
create trigger tbl_team_join_requests_a_mirror after insert or update or delete on public.tbl_team_join_requests
	for each row execute function private.tdc_mirror_trg();
create trigger tbl_tournament_buy_ins_a_mirror after insert or update or delete on public.tbl_tournament_buy_ins
	for each row execute function private.tdc_mirror_trg();
create trigger tbl_league_season_venues_a_mirror after insert or update or delete on public.tbl_league_season_venues
	for each row execute function private.tdc_mirror_trg();
create trigger tbl_tournament_venues_a_mirror after insert or update or delete on public.tbl_tournament_venues
	for each row execute function private.tdc_mirror_trg();

-- Nothing here is called through the API.
do $$
declare
	r record;
begin
	for r in
		select p.oid::regprocedure as f
		from pg_proc p join pg_namespace n on n.oid = p.pronamespace
		where n.nspname = 'private' and p.proname like 'tdc\_mirror\_%'
	loop
		execute format('revoke execute on function %s from public, anon, authenticated', r.f);
	end loop;
end;
$$;

-- ─────────────────────────────────────────────────────────────────
-- The catch-up: every row through its sync function, so a write made
-- between the move and this migration is not lost
-- ─────────────────────────────────────────────────────────────────
do $$
declare
	r record;
begin
	perform private.tdc_mirror_league(id) from public.tbl_leagues;
	perform private.tdc_mirror_tournament_series(s.id)
	from (select distinct coalesce(series_id, id) as id from public.tbl_tournaments) s;
	perform private.tdc_mirror_competition_venue(league_season_id, venue_id) from public.tbl_league_season_venues;
	perform private.tdc_mirror_competition_venue(tournament_id, venue_id) from public.tbl_tournament_venues;
	perform private.tdc_mirror_team(id) from public.tbl_teams;
	perform private.tdc_mirror_league_entrant(id) from public.tbl_league_season_entrants;
	perform private.tdc_mirror_tournament_entrant(id) from public.tbl_tournament_entrants;
	perform private.tdc_mirror_league_fixture(id) from public.tbl_league_fixtures;
	perform private.tdc_mirror_tournament_fixture(id) from public.tbl_tournament_fixtures;
	perform private.tdc_mirror_round_rules(tournament_id, bracket, round) from public.tbl_tournament_round_rules;
	perform private.tdc_mirror_standing_column(id) from public.tbl_league_standing_columns;
	perform private.tdc_mirror_poster(tournament_id) from public.tbl_tournament_posters;
	perform private.tdc_mirror_join_request(id) from public.tbl_team_join_requests;
	perform private.tdc_mirror_buy_in(id) from public.tbl_tournament_buy_ins;
	update public.tbl_matches set tournament_id = tournament_id;
end;
$$;
