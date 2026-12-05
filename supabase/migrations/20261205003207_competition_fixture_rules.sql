-- A match's own win condition before the match is made (the tournament
-- page's match card, ledger D-rows "a match's own rule"; docs/design/
-- competition-page.md §8.0 c; the design's level below the round,
-- competitions.md §5). A match took its round's rules when it was made, and
-- only a made match could have its own (tdc_update_match_settings). Now its
-- place on the draw may carry its own win condition, laid over the round's
-- when the match is made, as the round's is laid over the tournament's.
--
--   tbl_fixtures.rules: the win condition alone (win_condition_type,
--     win_condition_target, max_match_minutes), or null for the round's.
--   tdc_create_fixture_match: the fixture's laid over the round's (one
--     expression; text copied from the reset database, CLAUDE.md §9).
--   tdc_set_fixture_rules(p_fixture_id, p_rules): whoever runs it, before the
--     match is made (after, the match's own settings take it); null clears.
--     Checked as a whole ruleset over the round's (private.tdc_check_match_rules).
--   tdc_fixture_rules(p_tournament_id): each fixture's own, for the page;
--     whoever may read the draw (anyone signed in, as tdc_tournament_draw).
-- The old tables' copy-back leaves it out (they have no place for it), so the
-- old draw page shows the round's until the match is made.

alter table public.tbl_fixtures add column rules jsonb;
comment on column public.tbl_fixtures.rules is
	'This match''s own win condition (win_condition_type, win_condition_target, max_match_minutes), laid over its round''s when the match is made; null: the round''s.';
alter table public.tbl_fixtures add constraint tbl_fixtures_rules_win_only check (
	rules is null or (jsonb_typeof(rules) = 'object'
		and (rules - array['win_condition_type', 'win_condition_target', 'max_match_minutes']) = '{}'::jsonb));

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
		-- and the match's own win condition over them, where its place has one
		-- (tbl_fixtures.rules, 5 Dec: the tournament page's match card)
		private.tdc_rules_for_round(v_f.tournament_id, v_f.bracket, v_f.round)
			|| coalesce((select rules from public.tbl_fixtures where id = p_fixture_id), '{}'::jsonb),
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
$function$;

create function public.tdc_set_fixture_rules(p_fixture_id uuid, p_rules jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_f public.tbl_tournament_fixtures%rowtype;
begin
	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;
	if not private.tdc_can_run_tournament(v_f.tournament_id) then
		raise exception 'Only the people running this tournament can set a match''s win condition.';
	end if;
	if v_f.match_id is not null then
		raise exception 'This match has started: its win condition is set on the match itself.';
	end if;
	if p_rules is not null then
		if jsonb_typeof(p_rules) <> 'object' or (p_rules - array['win_condition_type', 'win_condition_target', 'max_match_minutes']) <> '{}'::jsonb then
			raise exception 'TDC (Error): a match''s own rules are its win condition alone.';
		end if;
		perform private.tdc_check_match_rules(private.tdc_rules_for_round(v_f.tournament_id, v_f.bracket, v_f.round) || p_rules);
	end if;
	update public.tbl_fixtures set rules = p_rules where id = p_fixture_id;
end;
$$;

create function public.tdc_fixture_rules(p_tournament_id uuid)
returns table (fixture_id uuid, rules jsonb)
language sql
stable
security definer
set search_path = ''
as $$
	select f.id, f.rules
	from public.tbl_fixtures f
	where f.stage_id = private.tdc_tournament_stage(p_tournament_id)
		and f.rules is not null
		and (select auth.uid()) is not null;
$$;

revoke execute on function public.tdc_set_fixture_rules(uuid, jsonb) from public, anon;
grant execute on function public.tdc_set_fixture_rules(uuid, jsonb) to authenticated;
revoke execute on function public.tdc_fixture_rules(uuid) from public, anon;
grant execute on function public.tdc_fixture_rules(uuid) to authenticated;
