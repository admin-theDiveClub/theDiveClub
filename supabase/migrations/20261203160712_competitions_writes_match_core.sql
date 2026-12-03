-- Competitions redesign, step 4, stage 3, the writes: row 3, third part, the
-- match core (competitions-functions.md, stage 3 table, row 3; STATUS-detail
-- RD1). tbl_matches and tbl_deleted_matches keep their rows: as with connect
-- requests (20261203145540), their writers now fill the new columns
-- themselves, still writing the old ones (the pages read them until step 5),
-- and the mirror's before-triggers go.
--
--   The match's sides, place and shape (home_entity_id, away_entity_id,
--   competition_id, stage_id, side_size, play), as the match mirror made them
--   (20261203093325, private.tdc_mirror_match):
--   - written with the match by its four makers: tdc_create_match (each
--     player's own entity, 1 a side, singles), tdc_create_team_match (below),
--     tdc_create_league_match (its season and night; a team's entity, or each
--     player's own in a singles season; side size and play from its frozen
--     team size), tdc_create_fixture_match (its tournament and stage, the
--     competition's side size and play).
--   - kept as a fixture gains or loses its match by
--     private.tdc_tournament_match_link, now both kinds: a league match off
--     its fixture stays in its teams' season on no night if a team match, and
--     is in no competition if a singles one; on it, its season and night. A
--     tournament match on its draw is its tournament's and its stage's (off
--     it, loose, it stays both). The copy back no longer touches the match.
--   - a league match's side size and play follow its rules when they change
--     (private.tdc_refreeze_league_matches, tdc_reset_league_match,
--     tdc_update_match_settings, through private.tdc_match_shape); any other
--     match's are its competition's or its seats', which rules do not change.
--   tbl_match_side_players → the members of a pair made for the match:
--   tdc_create_team_match (a social 2 to 4 a side) makes a pair entity a side
--   (saved false, design §11.5), its seats its members, and names them on the
--   match; a trigger on tbl_matches copies the seats back to
--   tbl_match_side_players. private.tdc_merge_players writes both (step 2) and
--   stays until step 7.
--   A deleted match's sides as entities (home_entity_id, away_entity_id): its
--   writers fill them (tdc_delete_match, tdc_set_fixture, tdc_shuffle_draw,
--   private.tdc_follow_entrants), as the deleted-match mirror did: each side's
--   player's own entity (a moved pair's, for a pair record). tdc_delete_match
--   reads a doubles side's seats from the pair's members.
--
-- notify-card reads the new columns from this row on (it is redeployed with
-- it): a side's players are a pair's members made for the match, or the
-- player of a player's own entity; a team side has no "other player".
--
-- Claude's, detail (3 Dec):
--   - the reads of the match's old side columns (home_side_kind,
--     home_player_id, home_team_id) stay: the makers still write them, and
--     the pages read them directly until step 5. They go with the columns
--     (step 7).
--   - nothing reads a moved old table here but tdc_team_star_counts and
--     tdc_league_star_average, which ask only whether a match has seats in
--     tbl_match_side_players: the copy back keeps it current.

-- ─────────────────────────────────────────────────────────────────
-- Helpers
-- ─────────────────────────────────────────────────────────────────

-- A side of one player, as an entity: a moved pair record's pair, else the
-- player's own (solo) entity.
create function private.tdc_side_entity_of(p_player_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
	select coalesce(
		(select pr.id from public.tbl_entities pr where pr.id = p_player_id and pr.kind = 'pair'),
		(select so.id from public.tbl_entities so where so.solo_player_id = p_player_id));
$$;

-- A league team's side, as an entity: the team's, else (a team of one, for a
-- moment while a season turns singles) its first player's own.
create function private.tdc_team_side_entity(p_team_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
	select coalesce(
		(select en.id from public.tbl_entities en where en.id = p_team_id and en.kind = 'team'),
		(select so.id from public.tbl_league_season_entrants e
			join public.tbl_entities so on so.solo_player_id = e.player_id
			where e.team_id = p_team_id
			order by e.created_at, e.id
			limit 1));
$$;

-- A match's side size and play under these rules: a league match's follow its
-- frozen team size; any other's stay (its competition's, or its seats').
create function private.tdc_match_shape(p_match_id uuid, p_rules jsonb, out side_size smallint, out play text)
language sql
stable
security definer
set search_path = ''
as $$
	select case when private.tdc_is_league_season(m.competition_id)
			then greatest(private.tdc_team_size(p_rules), 1)::smallint else m.side_size end,
		case when not private.tdc_is_league_season(m.competition_id) then m.play
			when private.tdc_team_size(p_rules) > 1 then 'frame_by_frame' else 'singles' end
	from public.tbl_matches m
	where m.id = p_match_id;
$$;

-- ─────────────────────────────────────────────────────────────────
-- The writers
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tdc_create_match(p_opponent_player_id uuid, p_rules jsonb, p_first_break_side text DEFAULT NULL::text, p_venue_id uuid DEFAULT NULL::uuid, p_i_am text DEFAULT 'home'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me       uuid;
	v_opponent public.tbl_players%rowtype;
	v_home     uuid;
	v_away     uuid;
	v_id       uuid;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): no player profile found for this account.';
	end if;

	if p_i_am not in ('home', 'away') then
		raise exception 'TDC (Error): your side must be home or away, not "%".', p_i_am;
	end if;

	select * into v_opponent from public.tbl_players where id = p_opponent_player_id;
	if v_opponent.id is null then
		raise exception 'TDC (Error): no player with id %.', p_opponent_player_id;
	end if;
	if v_opponent.id = v_me then
		raise exception 'You cannot start a match against yourself.';
	end if;

	-- A walk-in or guest has nobody who can confirm or dispute the result.
	if v_opponent.user_id is null then
		if p_venue_id is null
			or not private.tdc_has_venue_role(p_venue_id, array['owner', 'admin', 'staff']) then
			raise exception 'Only club staff can start a match against a walk-in or guest.';
		end if;
	end if;

	perform private.tdc_check_match_rules(p_rules);

	if p_first_break_side is not null and p_first_break_side not in ('home', 'away') then
		raise exception 'TDC (Error): first_break_side must be home or away, not "%".', p_first_break_side;
	end if;

	if p_i_am = 'home' then v_home := v_me;       v_away := v_opponent.id;
	else                    v_home := v_opponent.id; v_away := v_me;
	end if;

	insert into public.tbl_matches (
		created_by, venue_id,
		home_side_kind, home_player_id, away_side_kind, away_player_id,
		home_entity_id, away_entity_id, side_size, play,
		first_break_side, rules, status
	)
	values (
		(select auth.uid()), p_venue_id,
		'player', v_home, 'player', v_away,
		-- Its sides and shape, written with it (stage 3, row 3).
		private.tdc_side_entity_of(v_home), private.tdc_side_entity_of(v_away), 1, 'singles',
		p_first_break_side, p_rules, 'scheduled'
	)
	returning id into v_id;

	return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_create_team_match(p_home_players uuid[], p_away_players uuid[], p_rules jsonb, p_first_break_side text DEFAULT NULL::text, p_venue_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me    uuid;
	v_size  integer;
	v_all   uuid[];
	v_found integer;
	v_id    uuid;
	v_home  uuid;
	v_away  uuid;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): no player profile found for this account.';
	end if;

	v_size := coalesce(array_length(p_home_players, 1), 0);
	if v_size < 2 or v_size > 4 then
		raise exception 'TDC (Error): a team match needs two to four players a side, not %.', v_size;
	end if;
	if coalesce(array_length(p_away_players, 1), 0) <> v_size then
		raise exception 'Both sides need the same number of players.';
	end if;

	v_all := p_home_players || p_away_players;
	if array_position(v_all, null) is not null then
		raise exception 'Every seat needs a player.';
	end if;
	if (select count(distinct x) from unnest(v_all) x) <> array_length(v_all, 1) then
		raise exception 'A player can only take one seat in a match.';
	end if;
	if not (v_me = any (v_all)) then
		raise exception 'You can only start a match you are playing in.';
	end if;

	select count(*) into v_found from public.tbl_players where id = any (v_all);
	if v_found <> array_length(v_all, 1) then
		raise exception 'TDC (Error): one of the players chosen no longer exists.';
	end if;

	-- A walk-in or guest has nobody who can confirm or dispute the result.
	if exists (select 1 from public.tbl_players where id = any (v_all) and user_id is null) then
		if p_venue_id is null
			or not private.tdc_has_venue_role(p_venue_id, array['owner', 'admin', 'staff']) then
			raise exception 'Only club staff can start a match with a walk-in or guest.';
		end if;
	end if;

	perform private.tdc_check_match_rules(p_rules);

	if p_first_break_side is not null and p_first_break_side not in ('home', 'away') then
		raise exception 'TDC (Error): first_break_side must be home or away, not "%".', p_first_break_side;
	end if;

	-- Each side is a pair (or team) made for this match, saved false (design
	-- §11.5), its seats its members (stage 3, row 3). The seats are copied back
	-- to tbl_match_side_players as the match is written.
	insert into public.tbl_entities (kind, saved) values ('pair', false) returning id into v_home;
	insert into public.tbl_members (player_id, entity_id, seat)
	select p.id, v_home, p.ord from unnest(p_home_players) with ordinality as p(id, ord);
	insert into public.tbl_entities (kind, saved) values ('pair', false) returning id into v_away;
	insert into public.tbl_members (player_id, entity_id, seat)
	select p.id, v_away, p.ord from unnest(p_away_players) with ordinality as p(id, ord);

	insert into public.tbl_matches (
		created_by, venue_id,
		home_side_kind, home_player_id, away_side_kind, away_player_id,
		home_entity_id, away_entity_id, side_size, play,
		first_break_side, rules, status
	)
	values (
		(select auth.uid()), p_venue_id,
		'player', p_home_players[1], 'player', p_away_players[1],
		v_home, v_away, v_size, 'together',
		p_first_break_side, p_rules, 'scheduled'
	)
	returning id into v_id;

	return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_create_league_match(p_fixture_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f  public.tbl_league_fixtures%rowtype;
	v_l  public.tbl_leagues%rowtype;
	v_id uuid;
	v_side text;
	v_team uuid;
	v_n    integer;
	v_home uuid;
	v_away uuid;
	v_rules jsonb;
	v_stage uuid;
begin
	v_f := private.tdc_league_fixture_row(p_fixture_id);
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	if not private.tdc_can_run_league(v_f.league_season_id) then
		raise exception 'Only the people running this league can start its matches.';
	end if;

	-- Idempotent, like the tournament one: pressing it twice is one match.
	if v_f.match_id is not null then
		return v_f.match_id;
	end if;

	if v_f.away_team_id is null then
		raise exception 'This is a bye — there is nobody to play.';
	end if;

	select l.* into v_l
	from public.tbl_leagues l
	join public.tbl_league_seasons s on s.league_id = l.id
	where s.id = v_f.league_season_id;

	-- The match's place and shape, written with it (stage 3, row 3): its season
	-- and night, its side size and play from its frozen team size.
	v_rules := private.tdc_rules_for_league_season(v_f.league_season_id);
	select stage_id into v_stage from public.tbl_fixtures where id = p_fixture_id;

	-- A singles league (19 Nov): each team is one player, and the night is a
	-- singles match between them, scored on /match/ like any other. The
	-- teams stay on the fixture. A team that is not exactly one active
	-- player (a season switched from teams, or its player away) is refused
	-- here, not when the rules change: the director sorts the teams out.
	if private.tdc_singles_season(v_f.league_season_id) then
		foreach v_side in array array['home', 'away'] loop
			v_team := case when v_side = 'home' then v_f.home_team_id else v_f.away_team_id end;
			select count(*) into v_n
			from public.tbl_league_season_entrants
			where team_id = v_team and status = 'active';
			if v_n <> 1 then
				raise exception '% has % active players. In a singles league a team is one player: sort it out on Run it first.',
					(select name from public.tbl_teams where id = v_team), v_n;
			end if;
			if v_side = 'home' then
				select player_id into v_home from public.tbl_league_season_entrants
				where team_id = v_team and status = 'active';
			else
				select player_id into v_away from public.tbl_league_season_entrants
				where team_id = v_team and status = 'active';
			end if;
		end loop;

		insert into public.tbl_matches (
			created_by, venue_id, scheduled_at, rules,
			home_side_kind, home_player_id,
			away_side_kind, away_player_id,
			home_entity_id, away_entity_id, competition_id, stage_id, side_size, play
		)
		values (
			(select auth.uid()), v_l.venue_id, v_f.scheduled_at,
			private.tdc_rules_for_league_season(v_f.league_season_id),
			'player', v_home,
			'player', v_away,
			private.tdc_side_entity_of(v_home), private.tdc_side_entity_of(v_away),
			v_f.league_season_id, v_stage, greatest(private.tdc_team_size(v_rules), 1),
			case when private.tdc_team_size(v_rules) > 1 then 'frame_by_frame' else 'singles' end
		)
		returning id into v_id;

		update public.tbl_fixtures set match_id = v_id where id = p_fixture_id;

		return v_id;
	end if;

	insert into public.tbl_matches (
		created_by, venue_id, scheduled_at, rules,
		home_side_kind, home_team_id,
		away_side_kind, away_team_id,
		home_entity_id, away_entity_id, competition_id, stage_id, side_size, play
	)
	values (
		(select auth.uid()), v_l.venue_id, v_f.scheduled_at,
		-- The moment the season's rules are frozen onto a match. The merge of
		-- the league's ruleset with the season's overrides is done in one
		-- place, and this is the only caller that needs to know that.
		private.tdc_rules_for_league_season(v_f.league_season_id),
		'team', v_f.home_team_id,
		'team', v_f.away_team_id,
		private.tdc_team_side_entity(v_f.home_team_id), private.tdc_team_side_entity(v_f.away_team_id),
		v_f.league_season_id, v_stage, greatest(private.tdc_team_size(v_rules), 1),
		case when private.tdc_team_size(v_rules) > 1 then 'frame_by_frame' else 'singles' end
	)
	returning id into v_id;

	update public.tbl_fixtures set match_id = v_id where id = p_fixture_id;

	return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_create_fixture_match(p_fixture_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f    public.tbl_tournament_fixtures%rowtype;
	v_t    public.tbl_tournaments%rowtype;
	v_home uuid;
	v_away uuid;
	v_id   uuid;
begin
	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	if not private.tdc_can_run_tournament(v_f.tournament_id) then
		raise exception 'Only the people running this tournament can start its matches.';
	end if;

	if v_f.match_id is not null then
		return v_f.match_id;
	end if;

	if v_f.advanced_entrant_id is not null then
		raise exception 'This fixture was already settled without being played, so it has no match.';
	end if;

	if v_f.home_entrant_id is null or v_f.away_entrant_id is null then
		raise exception 'Both sides have to be known before this fixture can be played.';
	end if;

	select * into v_t from public.tbl_tournaments where id = v_f.tournament_id;

	select player_id into v_home from public.tbl_tournament_entrants where id = v_f.home_entrant_id;
	select player_id into v_away from public.tbl_tournament_entrants where id = v_f.away_entrant_id;

	insert into public.tbl_matches (
		created_by, venue_id, rules,
		home_side_kind, home_player_id,
		away_side_kind, away_player_id,
		home_entity_id, away_entity_id, competition_id, stage_id, side_size, play,
		-- The tournament's own sanctioning carries onto its matches. It is an
		-- authorisation fact in both places, never a ruleset key, so it
		-- propagates rather than being decided again per match.
		sanctioned, sanctioned_at, sanctioned_by
	)
	values (
		-- The round's own ruleset where it has one, the tournament's
		-- otherwise. Added 20261022140000; this is the moment the rules
		-- are frozen onto the match, so it is the only place that has to
		-- know rounds can differ.
		(select auth.uid()), v_t.venue_id,
		private.tdc_rules_for_round(v_f.tournament_id, v_f.bracket, v_f.round),
		'player', v_home,
		'player', v_away,
		-- Its sides, place and shape, written with it (stage 3, row 3): the
		-- tournament's stage, its side size and play.
		private.tdc_side_entity_of(v_home), private.tdc_side_entity_of(v_away),
		v_f.tournament_id, (select stage_id from public.tbl_fixtures where id = p_fixture_id),
		(select side_size from public.tbl_competitions where id = v_f.tournament_id),
		(select play from public.tbl_competitions where id = v_f.tournament_id),
		v_t.sanctioned,
		case when v_t.sanctioned then now() end,
		case when v_t.sanctioned then (select auth.uid()) end
	)
	returning id into v_id;

	update public.tbl_fixtures set match_id = v_id where id = p_fixture_id;

	-- Both players, now there is something to play. Added 20261022100000.
	-- This is the single place a tournament match comes into existence —
	-- automatic progression and a TD pressing Start match both arrive here —
	-- so one patch covers UV's "notify for auto-progression too".
	declare
		v_me    uuid := private.tdc_me();
		v_hname text;
		v_aname text;
		v_where text := 'Round ' || v_f.round || ' · Match ' || v_f."position";
	begin
		select display_name into v_hname from public.tbl_players where id = v_home;
		select display_name into v_aname from public.tbl_players where id = v_away;

		perform private.tdc_notify(v_home, 'tournament', 'match_ready',
			'Your match is ready',
			v_where || ' — you are playing ' || coalesce(v_aname, 'your opponent') || '.',
			'/match/?id=' || v_id, v_id, v_f.tournament_id, v_me);

		perform private.tdc_notify(v_away, 'tournament', 'match_ready',
			'Your match is ready',
			v_where || ' — you are playing ' || coalesce(v_hname, 'your opponent') || '.',
			'/match/?id=' || v_id, v_id, v_f.tournament_id, v_me);
	end;

	return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_tournament_match_link()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_old        uuid;
	v_new        uuid;
	v_old_league uuid;
	v_new_league uuid;
begin
	if tg_op in ('UPDATE', 'DELETE') then
		select st.competition_id into v_old from public.tbl_stages st
		where st.id = old.stage_id and private.tdc_is_tournament(st.competition_id);
		select st.competition_id into v_old_league from public.tbl_stages st
		where st.id = old.stage_id and private.tdc_is_league_season(st.competition_id);
	end if;
	if tg_op in ('INSERT', 'UPDATE') then
		select st.competition_id into v_new from public.tbl_stages st
		where st.id = new.stage_id and private.tdc_is_tournament(st.competition_id);
		select st.competition_id into v_new_league from public.tbl_stages st
		where st.id = new.stage_id and private.tdc_is_league_season(st.competition_id);
	end if;

	-- A league fixture's match (stage 3, row 3, as the match mirror placed it):
	-- off its fixture, a team match stays in its teams' season on no night, a
	-- singles one is in no competition; on it, its season and night.
	if v_old_league is not null and old.match_id is not null
		and (tg_op = 'DELETE' or new.match_id is distinct from old.match_id)
		and not exists (select 1 from public.tbl_fixtures where match_id = old.match_id) then
		update public.tbl_matches
		set competition_id = case when home_side_kind = 'team' then competition_id end,
			stage_id       = null
		where id = old.match_id;
	end if;
	if v_new_league is not null and new.match_id is not null
		and (tg_op = 'INSERT' or new.match_id is distinct from old.match_id) then
		update public.tbl_matches
		set competition_id = v_new_league,
			stage_id       = new.stage_id
		where id = new.match_id
			and (competition_id is distinct from v_new_league or stage_id is distinct from new.stage_id);
	end if;

	-- Coming off: the round it was in, unless it is on another fixture now
	-- (a swap moves a match within the same statement's transaction).
	if v_old is not null and old.match_id is not null
		and (tg_op = 'DELETE' or new.match_id is distinct from old.match_id)
		and not exists (select 1 from public.tbl_fixtures where match_id = old.match_id) then
		update public.tbl_matches
		set tournament_id = coalesce(tournament_id, v_old),
			loose_round   = old.round,
			loose_bracket = old.bracket
		where id = old.match_id;
	end if;

	-- Going on: its tournament, and no longer loose.
	if v_new is not null and new.match_id is not null
		and (tg_op = 'INSERT' or new.match_id is distinct from old.match_id) then
		update public.tbl_matches
		set tournament_id  = v_new,
			loose_round    = null,
			loose_bracket  = null,
			competition_id = v_new,
			stage_id       = new.stage_id
		where id = new.match_id
			and (tournament_id is distinct from v_new or loose_round is not null or loose_bracket is not null
				or competition_id is distinct from v_new or stage_id is distinct from new.stage_id);
	end if;

	return null;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_mirror_back_fixture_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_league boolean;
begin
	select private.tdc_is_league_season(st.competition_id) into v_league
	from public.tbl_stages st where st.id = coalesce(new.stage_id, old.stage_id);

	-- Gone (its stage perhaps with it): from whichever old table holds it.
	if tg_op = 'DELETE' then
		perform private.tdc_mirror_back_league_fixture(old.id);
		perform private.tdc_mirror_back_tournament_fixture(old.id);
	elsif v_league then
		perform private.tdc_mirror_back_league_fixture(new.id);
	else
		perform private.tdc_mirror_back_tournament_fixture(new.id);
	end if;

	-- The match it gains or loses is placed by private.tdc_tournament_match_link
	-- (stage 3, row 3), no longer by the match mirror.
	return null;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_refreeze_league_matches(p_league_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_updated integer;
	v_kept    integer;
begin
	with lm as (
		select m.id,
			m.rules as old_rules,
			private.tdc_rules_for_league_season(f.league_season_id) as new_rules,
			(not exists (select 1 from public.tbl_frames fr where fr.match_id = m.id)
				and not exists (select 1 from public.tbl_league_match_sides sd
					where sd.match_id = m.id and sd.locked_at is not null)
				and not exists (select 1 from public.tbl_match_events ev where ev.match_id = m.id)
			) as untouched
		from public.tbl_league_fixtures f
		join public.tbl_league_seasons s on s.id = f.league_season_id
		join public.tbl_matches m on m.id = f.match_id
		where s.league_id = p_league_id
	),
	upd as (
		update public.tbl_matches m
		set rules = lm.new_rules,
			(side_size, play) = (select s.side_size, s.play from private.tdc_match_shape(m.id, lm.new_rules) s)
		from lm
		where m.id = lm.id and lm.untouched and lm.new_rules is distinct from lm.old_rules
		returning m.id
	)
	select (select count(*) from upd),
		(select count(*) from lm where not lm.untouched and lm.new_rules is distinct from lm.old_rules)
	into v_updated, v_kept;

	return jsonb_build_object('matches_updated', v_updated, 'matches_kept', v_kept);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_reset_league_match(p_fixture_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f      public.tbl_league_fixtures%rowtype;
	v_m      public.tbl_matches%rowtype;
	v_home   text;
	v_away   text;
	v_hs     integer;
	v_as     integer;
	v_frames integer;
	v_signed boolean;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select * into v_f from public.tbl_league_fixtures where id = p_fixture_id;
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	if not private.tdc_can_run_league(v_f.league_season_id) then
		raise exception 'Only the people running this league can reset a match.';
	end if;

	if v_f.match_id is null then
		raise exception 'This fixture has not been started, so there is nothing to reset.';
	end if;

	-- Locked against a second reset or a frame landing at the same moment.
	select * into v_m from public.tbl_matches where id = v_f.match_id for update;

	-- Everything worth keeping, gathered while it still exists.
	select name into v_home from public.tbl_teams where id = v_f.home_team_id;
	select name into v_away from public.tbl_teams where id = v_f.away_team_id;
	select count(*) filter (where status = 'complete' and winner_side = 'home'),
		count(*) filter (where status = 'complete' and winner_side = 'away'),
		count(*)
		into v_hs, v_as, v_frames
	from public.tbl_frames where match_id = v_m.id;
	v_signed := v_m.status = 'complete';

	insert into public.tbl_league_match_resets
		(reset_by, match_id, fixture_id, home_frames, away_frames, frames, was_signed, summary)
	values (
		(select auth.uid()), v_m.id, v_f.id, v_hs, v_as, v_frames, v_signed,
		coalesce(v_home, 'Home') || ' ' || v_hs || ' – ' || coalesce(v_away, 'Away') || ' ' || v_as
			|| ', ' || v_frames || ' frame' || case when v_frames = 1 then '' else 's' end
			|| case when v_signed then ', signed' else '' end
	);

	-- Past the locked-card and rank guards on tbl_frames, as tdc_delete_match.
	perform set_config('tdc.card_unlock', 'on', true);

	delete from public.tbl_match_events        where match_id = v_m.id;
	delete from public.tbl_frame_change_accept where match_id = v_m.id;
	delete from public.tbl_frames              where match_id = v_m.id;   -- participants cascade
	-- After the frames: deleting them writes log rows of its own.
	delete from public.tbl_frame_edit          where match_id = v_m.id;
	delete from public.tbl_league_match_order  where match_id = v_m.id;
	delete from public.tbl_league_match_squad  where match_id = v_m.id;
	delete from public.tbl_league_match_sides  where match_id = v_m.id;
	delete from public.tbl_match_result_override where match_id = v_m.id;
	delete from public.tbl_notifications       where match_id = v_m.id;

	update public.tbl_matches set
		status                     = 'scheduled',
		started_at                 = null,
		ended_at                   = null,
		first_break_side           = null,
		referee_player_id          = null,
		break_in_play              = null,
		break_in_play_frame_no     = null,
		break_in_play_card_version = null,
		scheduled_at               = v_f.scheduled_at,
		-- The season's rules now, as tdc_create_league_match freezes them.
		rules                      = private.tdc_rules_for_league_season(v_f.league_season_id),
		(side_size, play)          = (select s.side_size, s.play from private.tdc_match_shape(v_m.id,
			private.tdc_rules_for_league_season(v_f.league_season_id)) s),
		card_version               = card_version + 1
	where id = v_m.id;

	perform set_config('tdc.card_unlock', 'off', true);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_update_match_settings(p_match_id uuid, p_rules jsonb, p_first_break_side text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_status   text;
	v_rules    jsonb;
	v_requires boolean;
	v_golden   boolean;
	v_reverse  boolean;
	v_breaks   integer;
	v_results  integer := 0;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select status, rules into v_status, v_rules from public.tbl_matches where id = p_match_id;
	if v_status is null then
		raise exception 'TDC (Error): match % not found.', p_match_id;
	end if;

	if not private.tdc_can_edit_match(p_match_id) then
		raise exception 'You are not on this match and cannot change its settings.';
	end if;

	if v_status = 'abandoned' then
		raise exception 'This match was abandoned. Its settings can no longer be changed.';
	end if;

	-- Agreed, approved or published (audit A2, 24 Oct). Checking "agreed"
	-- alone let a player change an approved tournament card's rules, which
	-- moved its card_version on and quietly unpublished the result.
	if private.tdc_card_is_locked(p_match_id) then
		if private.tdc_match_competition(p_match_id) is not null
			or private.tdc_league_season_of_match(p_match_id) is not null then
			raise exception 'This result is settled. It has to be sent back before the match can be changed.';
		end if;
		raise exception 'This scorecard is settled and final.';
	end if;

	-- In a tournament or league the rules are the director's. A player may
	-- still record who won the lag, which comes through here with the rules
	-- sent back unchanged (jsonb equality ignores key order).
	if p_rules is distinct from v_rules and not private.tdc_can_change_match(p_match_id) then
		if private.tdc_match_competition(p_match_id) is not null then
			raise exception 'Only the people running this tournament can change this match''s rules.';
		end if;
		raise exception 'Only the people running this league can change this match''s rules.';
	end if;

	perform private.tdc_check_match_rules(p_rules);

	if p_first_break_side is not null and p_first_break_side not in ('home', 'away') then
		raise exception 'TDC (Error): first_break_side must be home or away, not "%".', p_first_break_side;
	end if;

	update public.tbl_matches
	set rules            = p_rules,
		(side_size, play) = (select s.side_size, s.play from private.tdc_match_shape(p_match_id, p_rules) s),
		first_break_side = coalesce(p_first_break_side, first_break_side),
		card_version     = card_version + 1
	where id = p_match_id;

	v_breaks := public.tdc_rederive_break_sides(p_match_id);

	v_requires := coalesce((p_rules->>'break_finish_requires_breaker')::boolean, true);
	v_golden   := coalesce((p_rules->>'golden_break_enabled')::boolean, true);
	v_reverse  := coalesce((p_rules->>'reverse_break_finish_enabled')::boolean, true);

	with repaired as (
		update public.tbl_frames f
		set result_event = 'win'
		where f.match_id = p_match_id
			and f.status = 'complete'
			and (
				(f.result_event in ('break_and_finish', 'golden_break')
					and (f.break_outcome is distinct from 'in'
						or (v_requires and f.winner_side is distinct from f.break_side)))
				or (f.result_event = 'golden_break' and not v_golden)
				or (f.result_event = 'reverse_break_and_finish'
					and (not v_reverse or f.winner_side = f.break_side or f.break_side is null))
			)
		returning 1
	)
	select count(*) into v_results from repaired;

	return jsonb_build_object('breaks_changed', v_breaks, 'results_downgraded', v_results);
end;
$function$
;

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
		raise exception 'This match counts towards rankings and cannot be deleted. Ask the organiser.';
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
			join public.tbl_entities pr on pr.id = s.entity_id and pr.kind = 'pair' and not pr.saved
			where pr.id = v_match.home_entity_id),
		(select array_agg(s.player_id order by s.seat) from public.tbl_members s
			join public.tbl_entities pr on pr.id = s.entity_id and pr.kind = 'pair' and not pr.saved
			where pr.id = v_match.away_entity_id),
		coalesce(v_home, 'Home') || ' ' || v_hs || ' – ' || coalesce(v_away, 'Away') || ' ' || v_as
			|| ', ' || v_frames || ' frame' || case when v_frames = 1 then '' else 's' end
	)
	on conflict (match_id) do nothing;

	perform set_config('tdc.card_unlock', 'on', true);
	delete from public.tbl_matches where id = p_match_id;
	perform set_config('tdc.card_unlock', 'off', true);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_fixture(p_fixture_id uuid, p_home_entrant_id uuid DEFAULT NULL::uuid, p_away_entrant_id uuid DEFAULT NULL::uuid, p_clear_home boolean DEFAULT false, p_clear_away boolean DEFAULT false, p_advanced_entrant_id uuid DEFAULT NULL::uuid, p_advance_reason text DEFAULT NULL::text, p_clear_advance boolean DEFAULT false, p_notes text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f    public.tbl_tournament_fixtures%rowtype;
	v_home uuid;
	v_away uuid;
	v_adv  uuid;
	v_why  text;
	v_me   uuid;
begin
	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	if not private.tdc_can_run_tournament(v_f.tournament_id) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;

	-- What the row becomes. A clear flag beats a value, so one call can empty
	-- a slot without having to say what to put in it.
	v_home := case when p_clear_home then null else coalesce(p_home_entrant_id, v_f.home_entrant_id) end;
	v_away := case when p_clear_away then null else coalesce(p_away_entrant_id, v_f.away_entrant_id) end;
	v_adv  := case when p_clear_advance then null else coalesce(p_advanced_entrant_id, v_f.advanced_entrant_id) end;
	v_why  := case when p_clear_advance then null else coalesce(p_advance_reason, v_f.advance_reason) end;

	-- Everybody named has to be in this tournament. Without this a typo'd id
	-- puts a stranger in a bracket and the draw stops meaning anything.
	if exists (
		select 1 from unnest(array[v_home, v_away, v_adv]) as x(id)
		where x.id is not null
			and not exists (
				select 1 from public.tbl_tournament_entrants e
				where e.id = x.id and e.tournament_id = v_f.tournament_id
			)
	) then
		raise exception 'TDC (Error): that entrant is not in this tournament.';
	end if;

	if v_home is not null and v_home = v_away then
		raise exception 'Somebody cannot play themselves.';
	end if;

	-- Whoever is awarded the fixture should be one of the two people in it.
	-- Not enforced as a constraint, because a TD moving people around mid-edit
	-- will pass through states where it is briefly untrue, but refused here
	-- because the finished article being wrong is a bracket nobody can read.
	if v_adv is not null and v_adv is distinct from v_home and v_adv is distinct from v_away then
		raise exception 'That entrant is not in this fixture, so the fixture cannot be awarded to them.';
	end if;

	-- A walkover on a match started but not played (UV, 27 Nov: "we rely on
	-- the walk-over functionality"): with no frames and no score set by hand
	-- nothing was played, so the empty match goes, recorded as the draw
	-- records an unplayed match (20261127175438), and the award stands. A
	-- match with frames or a score is still refused.
	if v_adv is not null and v_f.match_id is not null then
		if exists (select 1 from public.tbl_frames fr where fr.match_id = v_f.match_id)
			or exists (select 1 from public.tbl_match_result_override o where o.match_id = v_f.match_id) then
			raise exception 'This fixture has a match, so its result is counted from the frames. Change the match, or detach it first.';
		end if;
		select p.id into v_me from public.tbl_players p where p.user_id = (select auth.uid());
		if v_me is null then
			select r.player_id into v_me from public.tbl_competition_roles r
			where r.tournament_id = v_f.tournament_id and r.role = 'director'
			order by r.created_at limit 1;
		end if;
		insert into public.tbl_deleted_matches (match_id, deleted_by, home_player_id, away_player_id,
			home_entity_id, away_entity_id, summary)
		select m.id, v_me, m.home_player_id, m.away_player_id,
			private.tdc_side_entity_of(m.home_player_id), private.tdc_side_entity_of(m.away_player_id),
			coalesce(hp.display_name, 'Home') || ' 0 – ' || coalesce(ap.display_name, 'Away')
				|| ' 0, 0 frames (a walkover on the draw)'
		from public.tbl_matches m
		left join public.tbl_players hp on hp.id = m.home_player_id
		left join public.tbl_players ap on ap.id = m.away_player_id
		where m.id = v_f.match_id
		on conflict (match_id) do nothing;
		update public.tbl_fixtures set match_id = null where id = p_fixture_id;
		perform set_config('tdc.card_unlock', 'on', true);
		delete from public.tbl_matches where id = v_f.match_id;
		perform set_config('tdc.card_unlock', 'off', true);
	end if;

	if v_adv is not null and v_why is null then
		raise exception 'TDC (Error): awarding a fixture needs a reason (bye, walkover, withdrawal or decision).';
	end if;

	-- The new fixtures hold no match while a side is empty.
	if v_adv is null and v_f.match_id is not null and (v_home is null or v_away is null) then
		raise exception 'This fixture has a match, so both its players stay. Take the match off it first.';
	end if;

	update public.tbl_fixtures
	set home_entry_id = v_home,
		away_entry_id = v_away,
		advanced_entry_id = v_adv,
		advance_reason  = v_why,
		notes           = coalesce(p_notes, notes),
		-- A slot filled by hand stops being fed by the round below. Leaving
		-- the source in place would mean the next automatic advance quietly
		-- overwrote the TD, which is the opposite of what this function is for.
		-- An emptied slot has no source at all, which is the same shape a bye
		-- is written in. A filled one is sourced from the entrant directly.
		home_source_type = case
			when p_clear_home then null
			when p_home_entrant_id is not null then 'entry'
			else home_source_type end,
		home_source_ref = case
			when p_clear_home then null
			when p_home_entrant_id is not null then p_home_entrant_id
			else home_source_ref end,
		away_source_type = case
			when p_clear_away then null
			when p_away_entrant_id is not null then 'entry'
			else away_source_type end,
		away_source_ref = case
			when p_clear_away then null
			when p_away_entrant_id is not null then p_away_entrant_id
			else away_source_ref end
	where id = p_fixture_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_shuffle_draw(p_tournament_id uuid, p_apply boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_first    integer;
	v_played   text;
	v_awarded  text;
	v_people   uuid[];
	v_dealt    uuid[];
	v_slot     record;
	v_i        integer := 0;
	v_removed  integer := 0;
	v_me       uuid;
	v_m        record;
begin
	if not exists (select 1 from public.tbl_tournaments where id = p_tournament_id) then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;

	select min(round) into v_first
	from private.v_tournament_fixtures
	where tournament_id = p_tournament_id and bracket = 'main';

	if v_first is null then
		raise exception 'There is no draw to shuffle yet. Generate it first.';
	end if;

	-- A result in the first round stops the shuffle, named.
	select string_agg('Match ' || f."position", ', ' order by f."position")
	into v_played
	from private.v_tournament_fixtures f
	where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
		and f.match_id is not null
		and exists (select 1 from public.tbl_frames fr where fr.match_id = f.match_id);

	if v_played is not null then
		raise exception 'The first round has started: % % frames played. A shuffle would move players out of their own matches.',
			v_played, case when v_played like '%,%' then 'have' else 'has' end;
	end if;

	select string_agg('Match ' || f."position", ', ' order by f."position")
	into v_awarded
	from private.v_tournament_fixtures f
	where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
		and f.advance_reason in ('walkover', 'withdrawal', 'decision');

	if v_awarded is not null then
		raise exception 'The first round has a result awarded (%). Undo it first: a shuffle would move players out of it.', v_awarded;
	end if;

	-- Everybody in the first round, and the same people dealt at random.
	select array_agg(x.entrant order by x.position, x.ord), array_agg(x.entrant order by random())
	into v_people, v_dealt
	from (
		select f."position", s.ord, s.entrant
		from private.v_tournament_fixtures f
		cross join lateral (values (1, f.home_entrant_id), (2, f.away_entrant_id)) as s(ord, entrant)
		where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
			and s.entrant is not null
	) x;

	if coalesce(array_length(v_people, 1), 0) < 2 then
		raise exception 'There is nobody to shuffle: the first round needs at least two players in it.';
	end if;

	-- Who is deleting, for the record of an unplayed match deleted.
	select p.id into v_me from public.tbl_players p where p.user_id = (select auth.uid());

	begin
		-- Unplayed first-round matches go (UV): they hold nothing, and the new
		-- pairs get their own. The fixture's match_id is set null by the FK.
		for v_m in
			select m.id, m.home_player_id, m.away_player_id,
				hp.display_name as home_name, ap.display_name as away_name
			from private.v_tournament_fixtures f
			join public.tbl_matches m on m.id = f.match_id
			left join public.tbl_players hp on hp.id = m.home_player_id
			left join public.tbl_players ap on ap.id = m.away_player_id
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
		loop
			insert into public.tbl_deleted_matches (match_id, deleted_by, home_player_id, away_player_id,
				home_entity_id, away_entity_id, summary)
			values (v_m.id, v_me, v_m.home_player_id, v_m.away_player_id,
				private.tdc_side_entity_of(v_m.home_player_id), private.tdc_side_entity_of(v_m.away_player_id),
				coalesce(v_m.home_name, 'Home') || ' 0 – ' || coalesce(v_m.away_name, 'Away')
					|| ' 0, 0 frames (the draw was shuffled)')
			on conflict (match_id) do nothing;
			perform set_config('tdc.card_unlock', 'on', true);
			delete from public.tbl_matches where id = v_m.id;
			perform set_config('tdc.card_unlock', 'off', true);
			v_removed := v_removed + 1;
		end loop;

		-- The same slots, the shuffled people, in the same order.
		for v_slot in
			select f.id, s.side
			from private.v_tournament_fixtures f
			cross join lateral (values
				(1, 'home', f.home_entrant_id),
				(2, 'away', f.away_entrant_id)
			) as s(ord, side, entrant)
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
				and s.entrant is not null
			order by f."position", s.ord
		loop
			v_i := v_i + 1;
			-- Both sides of a fixture are set one at a time, and for a moment
			-- a fixture can hold the same person twice, which its check
			-- refuses. So each slot is first cleared, then filled.
			if v_slot.side = 'home' then
				update public.tbl_fixtures
				set home_entry_id = null where id = v_slot.id;
			else
				update public.tbl_fixtures
				set away_entry_id = null where id = v_slot.id;
			end if;
		end loop;

		v_i := 0;
		for v_slot in
			select f.id, s.side
			from private.v_tournament_fixtures f
			cross join lateral (values
				(1, 'home', f.home_source_type),
				(2, 'away', f.away_source_type)
			) as s(ord, side, stype)
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
				and s.stype = 'entrant'
			order by f."position", s.ord
		loop
			v_i := v_i + 1;
			if v_slot.side = 'home' then
				update public.tbl_fixtures
				set home_entry_id = v_dealt[v_i], home_source_ref = v_dealt[v_i]
				where id = v_slot.id;
			else
				update public.tbl_fixtures
				set away_entry_id = v_dealt[v_i], away_source_ref = v_dealt[v_i]
				where id = v_slot.id;
			end if;
		end loop;

		-- A bye goes to whoever landed alone in it.
		update public.tbl_fixtures f
		set advanced_entry_id = coalesce(f.home_entry_id, f.away_entry_id)
		where f.stage_id = private.tdc_tournament_stage(p_tournament_id) and f.bracket = 'main' and f.round = v_first
			and f.advance_reason = 'bye';

		perform public.tdc_cascade_draw(p_tournament_id, true);
		perform public.tdc_resolve_draw(p_tournament_id);

		if not p_apply then
			raise exception 'TDC rehearsal' using errcode = 'TDCDR';
		end if;
	exception
		when sqlstate 'TDCDR' then
			null;
	end;

	return jsonb_build_object(
		'applied', p_apply,
		'shuffled', coalesce(array_length(v_people, 1), 0),
		-- Unplayed first-round matches deleted, to be started again for the
		-- new pairs.
		'matches_removed', v_removed);
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_follow_entrants(p_tournament_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t       public.tbl_tournaments%rowtype;
	v_first   integer;
	v_slot    record;
	v_off     uuid[] := '{}';
	v_pool    uuid[];
	v_i       integer := 0;
	v_changed uuid[] := '{}';
	v_grow    boolean := false;
	v_me      uuid;
	v_m       record;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null or v_t.status in ('complete', 'cancelled') or v_t.format not in ('single_elimination', 'double_elimination', 'round_robin', 'groups_knockout', 'swiss') then
		return;
	end if;

	-- Already following this tournament (the draw's own writes to entrants,
	-- the seeds a new draw sets, come back through the trigger).
	if coalesce(current_setting('tdc.draw_follow', true), '') = p_tournament_id::text then
		return;
	end if;

	-- Cleared by the director (29 Nov): no draw is made by itself until
	-- they generate one. A draw that exists still follows as before.
	if not v_t.auto_draw and not exists (
		select 1 from private.v_tournament_fixtures f where f.tournament_id = p_tournament_id) then
		return;
	end if;

	-- A round robin or groups (28 Nov) have no places to fill: until play
	-- starts they are made again with whoever is confirmed, and taken away
	-- below two (two a group for groups).
	if v_t.format in ('round_robin', 'groups_knockout', 'swiss') then
		if private.tdc_tournament_play_started(p_tournament_id) then
			return;
		end if;
		perform set_config('tdc.draw_follow', p_tournament_id::text, true);
		if (select count(*) from public.tbl_tournament_entrants e
			where e.tournament_id = p_tournament_id and e.status = 'confirmed')
			>= (case when v_t.format = 'groups_knockout' then 2 * coalesce((v_t.format_options ->> 'groups')::integer, 2) else 2 end) then
			perform public.tdc_generate_draw(p_tournament_id, true, true, true);
		else
			delete from public.tbl_fixtures where stage_id = private.tdc_tournament_stage(p_tournament_id);
		end if;
		perform set_config('tdc.draw_follow', '', true);
		return;
	end if;

	select min(round) into v_first
	from private.v_tournament_fixtures
	where tournament_id = p_tournament_id and bracket = 'main';
	if v_first is null then
		-- No draw yet: made by itself once two players are confirmed (UV,
		-- 28 Nov), confirmed only, by seed then name, as Generate makes it.
		if (select count(*) from public.tbl_tournament_entrants e
			where e.tournament_id = p_tournament_id and e.status = 'confirmed') >= 2 then
			perform set_config('tdc.draw_follow', p_tournament_id::text, true);
			perform public.tdc_generate_draw(p_tournament_id, true);
			perform set_config('tdc.draw_follow', '', true);
		end if;
		return;
	end if;

	-- Play has started: from here the director changes the draw by hand.
	if private.tdc_tournament_play_started(p_tournament_id) then
		return;
	end if;

	-- Who is deleting, for the record of an unplayed match deleted: whoever
	-- made the change, or the tournament's first director when nobody is
	-- signed in (a migration).
	select p.id into v_me from public.tbl_players p where p.user_id = (select auth.uid());
	if v_me is null then
		select r.player_id into v_me from public.tbl_competition_roles r
		where r.tournament_id = p_tournament_id and r.role = 'director'
		order by r.created_at limit 1;
	end if;

	begin
		perform set_config('tdc.draw_follow', p_tournament_id::text, true);

		-- 1. Out: a place holding anybody no longer confirmed, or nobody any
		--    more (an entrant deleted leaves the place null).
		for v_slot in
			select f.id, s.side, f.match_id
			from private.v_tournament_fixtures f
			cross join lateral (values
				('home', f.home_entrant_id, f.home_source_type),
				('away', f.away_entrant_id, f.away_source_type)
			) as s(side, entrant, stype)
			left join public.tbl_tournament_entrants e on e.id = s.entrant
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
				and s.stype = 'entrant'
				and (e.id is null or e.status <> 'confirmed')
		loop
			-- The new fixtures hold no match while a side is empty: an unplayed
			-- match comes off now, and goes with the others below.
			if v_slot.match_id is not null and not v_slot.match_id = any (v_off) then
				v_off := v_off || v_slot.match_id;
				update public.tbl_fixtures set match_id = null where id = v_slot.id;
			end if;
			if v_slot.side = 'home' then
				update public.tbl_fixtures
				set home_entry_id = null, home_source_type = null, home_source_ref = null
				where id = v_slot.id;
			else
				update public.tbl_fixtures
				set away_entry_id = null, away_source_type = null, away_source_ref = null
				where id = v_slot.id;
			end if;
			v_changed := v_changed || v_slot.id;
		end loop;

		-- 2. In: each confirmed player in no place, the earliest entered first,
		--    into the first open place.
		select array_agg(e.id order by e.created_at, e.id)
		into v_pool
		from public.tbl_tournament_entrants e
		where e.tournament_id = p_tournament_id
			and e.status = 'confirmed'
			and not exists (
				select 1 from private.v_tournament_fixtures f
				where f.tournament_id = p_tournament_id
					and (f.home_entrant_id = e.id or f.away_entrant_id = e.id)
			);

		for v_slot in
			select f.id, s.side
			from private.v_tournament_fixtures f
			cross join lateral (values
				(1, 'home', f.home_entrant_id, f.home_source_type),
				(2, 'away', f.away_entrant_id, f.away_source_type)
			) as s(ord, side, entrant, stype)
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
				and s.entrant is null and s.stype is null
				and (f.advance_reason is null or f.advance_reason = 'bye')
			order by f."position", s.ord
		loop
			exit when v_i >= coalesce(array_length(v_pool, 1), 0);
			v_i := v_i + 1;
			if v_slot.side = 'home' then
				update public.tbl_fixtures
				set home_entry_id = v_pool[v_i], home_source_type = 'entry', home_source_ref = v_pool[v_i]
				where id = v_slot.id;
			else
				update public.tbl_fixtures
				set away_entry_id = v_pool[v_i], away_source_type = 'entry', away_source_ref = v_pool[v_i]
				where id = v_slot.id;
			end if;
			v_changed := v_changed || v_slot.id;
		end loop;

		-- A full draw grows by itself again (UV, 28 Nov), only ever before a
		-- match is started (above): made again at the size that holds them all,
		-- so a shuffle or hand placement is lost. 27 Nov's "never grows" was a
		-- regrow over started matches, which the check above now rules out.
		v_grow := coalesce(array_length(v_pool, 1), 0) > v_i;

		-- Unplayed matches go, recorded as the shuffle records them: every one
		-- in the draw when it is made again, else those whose players changed.
		for v_m in
			select m.id, m.home_player_id, m.away_player_id,
				hp.display_name as home_name, ap.display_name as away_name
			from public.tbl_matches m
			left join public.tbl_players hp on hp.id = m.home_player_id
			left join public.tbl_players ap on ap.id = m.away_player_id
			where m.id = any (v_off)
				or m.id in (select f.match_id from private.v_tournament_fixtures f
					where f.tournament_id = p_tournament_id
						and (v_grow or f.id = any(v_changed)))
		loop
			insert into public.tbl_deleted_matches (match_id, deleted_by, home_player_id, away_player_id,
				home_entity_id, away_entity_id, summary)
			values (v_m.id, v_me, v_m.home_player_id, v_m.away_player_id,
				private.tdc_side_entity_of(v_m.home_player_id), private.tdc_side_entity_of(v_m.away_player_id),
				coalesce(v_m.home_name, 'Home') || ' 0 – ' || coalesce(v_m.away_name, 'Away')
					|| ' 0, 0 frames (the draw changed as entries came in)')
			on conflict (match_id) do nothing;
			perform set_config('tdc.card_unlock', 'on', true);
			delete from public.tbl_matches where id = v_m.id;
			perform set_config('tdc.card_unlock', 'off', true);
		end loop;

		if v_grow then
			-- 3. Full: made again at the size that holds everybody confirmed.
			perform public.tdc_generate_draw(p_tournament_id, true, true, true);
		else
			-- 4. One player alone has a bye; two, or nobody, have none.
			update public.tbl_fixtures f
			set advanced_entry_id = null, advance_reason = null
			where f.stage_id = private.tdc_tournament_stage(p_tournament_id) and f.bracket = 'main' and f.round = v_first
				and f.advance_reason = 'bye'
				and ((f.home_entry_id is null) = (f.away_entry_id is null));
			update public.tbl_fixtures f
			set advanced_entry_id = coalesce(f.home_entry_id, f.away_entry_id), advance_reason = 'bye'
			where f.stage_id = private.tdc_tournament_stage(p_tournament_id) and f.bracket = 'main' and f.round = v_first
				and (f.home_entry_id is null) <> (f.away_entry_id is null)
				and f.match_id is null
				and (f.advance_reason is null or f.advance_reason = 'bye')
				and f.advanced_entry_id is distinct from coalesce(f.home_entry_id, f.away_entry_id);
		end if;

		if v_grow or cardinality(v_changed) > 0 then
			perform public.tdc_cascade_draw(p_tournament_id, true);
			perform public.tdc_resolve_draw(p_tournament_id);
		end if;

		-- Cleared as soon as the work is done. A failure above ends the whole
		-- change that caused it, with its reason, and undoes the setting too.
		perform set_config('tdc.draw_follow', '', true);
	end;
end;
$function$
;


-- ─────────────────────────────────────────────────────────────────
-- A doubles match's seats, copied back; the mirror's match triggers go
-- ─────────────────────────────────────────────────────────────────

-- The members of the pair made for the match, seat by seat, in
-- tbl_match_side_players for what still reads it.
create function private.tdc_mirror_back_match_seats_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	delete from public.tbl_match_side_players where match_id = new.id;
	insert into public.tbl_match_side_players (match_id, side, seat, player_id)
	select new.id, s.side, m.seat, m.player_id
	from (values ('home', new.home_entity_id), ('away', new.away_entity_id)) as s(side, entity_id)
	join public.tbl_entities pr on pr.id = s.entity_id and pr.kind = 'pair' and not pr.saved
	join public.tbl_members m on m.entity_id = pr.id;
	return null;
end;
$$;

create trigger tbl_matches_a_mirror_back_seats
	after insert or update of home_entity_id, away_entity_id on public.tbl_matches
	for each row execute function private.tdc_mirror_back_match_seats_trg();

drop trigger tbl_matches_a_mirror on public.tbl_matches;
drop trigger tbl_match_side_players_a_mirror_insert on public.tbl_match_side_players;
drop trigger tbl_match_side_players_a_mirror_delete on public.tbl_match_side_players;
drop trigger tbl_deleted_matches_a_mirror on public.tbl_deleted_matches;

-- Nothing here is called through the API.
revoke execute on function private.tdc_side_entity_of(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_team_side_entity(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_match_shape(uuid, jsonb) from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_match_seats_trg() from public, anon, authenticated;
