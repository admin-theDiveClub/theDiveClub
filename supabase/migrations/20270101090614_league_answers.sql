-- UV's answers to the audit's questions, 1 Jan 2027 (batch D). Each function is
-- patched from its latest text (pg_get_functiondef on a freshly reset local copy,
-- the first as 20270101084143_known_database_bugs left it); only the lines named
-- changed.
--
--   1. tdc_league_show_interest (Q3): a withdrawn or away player asking to come
--      back onto their FULL team comes back active with no team, for a captain to
--      claim (UV chose this over refusing). They are told so under the bell; the
--      page reads only 'active'. A captaincy goes with the team.
--   2. tdc_create_league_match (Q6): a singles team that is not one player says
--      "ask whoever runs the league" (Run it is gone).
--   3. tdc_reopen_card (Q7): a settled team league card says what the match page
--      says, "Both captains have signed this card. Only the league director can
--      change it now."; a singles league's, "Both players have agreed this card.
--      Only the league director can change it now." (UV, 1 Jan). A tournament's
--      and a social match's words are as they were.

-- ── 1. public.tdc_league_show_interest ──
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
	v_full    text;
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

	-- Back onto their team, withdrawn or away, while it is full: back in the
	-- league with no team, for a captain to claim (UV, 1 Jan; FA19). Only the
	-- league director goes over a team's limit.
	if v_status = 'active' and v_e.team_id is not null
		and private.tdc_team_active_players(v_e.team_id) >= private.tdc_team_limit(v_e.team_id) then
		v_full := (select name from public.tbl_teams where id = v_e.team_id);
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
	v_put.is_captain       := coalesce(v_e.is_captain, false) and v_full is null;
	v_put.team_id          := case when v_full is null then v_e.team_id end;
	v_put.status           := v_status;
	v_put.confirmed_at     := case when v_confirm then coalesce(v_e.confirmed_at, now()) end;
	perform private.tdc_put_league_entrant(v_put);

	-- Said to them under the bell: the page reads only 'active'.
	if v_full is not null then
		perform private.tdc_notify(v_me, 'league', 'league_team_full',
			'Back in the league without a team',
			v_full || ' is full, so you are back in the league without a team. A captain can claim you.',
			'/competition/?c=' || p_league_season_id::text);
	end if;

	return v_status;
end;
$function$;

-- ── 2. public.tdc_create_league_match ──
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
	-- and night, its side size and play from the season's team size.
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
				raise exception '% has % active players. In a singles league a team is one player: ask whoever runs the league.',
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
			private.tdc_rules_for_league_fixture(p_fixture_id),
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
		private.tdc_rules_for_league_fixture(p_fixture_id),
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
$function$;

-- ── 3. public.tdc_reopen_card ──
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
		-- A league card has no sending back: the league director changes a frame
		-- (UV, 1 Jan; FA27), as the match page says. A team night is signed by
		-- its captains; a singles league's match is agreed by its two players.
		if private.tdc_league_season_of_match(p_match_id) is not null then
			if v_match.home_side_kind = 'team' then
				raise exception 'Both captains have signed this card. Only the league director can change it now.';
			end if;
			raise exception 'Both players have agreed this card. Only the league director can change it now.';
		end if;
		if private.tdc_match_competition(p_match_id) is not null then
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
