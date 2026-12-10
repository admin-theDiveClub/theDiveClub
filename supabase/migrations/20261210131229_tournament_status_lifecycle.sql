-- A tournament's status runs its life, and the draw locks when the first
-- round is started (UV, 10 Dec).
--
-- UV's words: "this sounds like a status change"; "when a tournament is
-- created, it should be set to open for entries by default"; "the draw will be
-- done and then we change the status automatically to ready to start. Then
-- when a round is started, we change to running"; "Once the draw is done, we
-- still need to be able to shuffle. So once the first round is started, then
-- we lock automatically (no shuffle or changes, only reset to start with draw
-- as it was)"; "Once a winner is known in the final (published), we switch to
-- finished and then everything is locked as is. Director can change status at
-- any time manually"; "Manual setting (to ready to start as opposed to
-- running) will prevent players from scoring but will let director fill the
-- draw and lock"; "Only when we set running, we send out the notifications to
-- players". docs/DECISIONS.md, 10 Dec; docs/systems/tournaments.md,
-- "Tournament status".
--
-- What this does:
--   1. A new status, 'ready' (Ready to start), on tbl_competitions and the
--      old tbl_tournaments it is mirrored to.
--   2. The automatic status (private.tdc_derived_tournament_status): Open
--      from the moment a tournament is made (it was Not open yet until
--      somebody entered), Ready to start once the draw is filled, then
--      Running and Finished as before. Not open yet only by hand.
--   3. The draw locks once the first round is started, whatever the status
--      says: private.tdc_draw_must_be_open, the one test of "started"
--      (private.tdc_tournament_play_started) behind one message, asked by
--      every function that moves a player or changes the draw's shape:
--      tdc_shuffle_draw, tdc_populate_draw, tdc_generate_draw,
--      tdc_clear_draw, tdc_add_fixture, tdc_remove_fixture,
--      tdc_swap_fixture_player, tdc_set_fixture_source when it rewires a place (so tdc_move_through, but for a winner dragged
--      onto the place their match feeds, which scores it: a result), and
--      tdc_set_fixture when it places a player (a walkover is a result and
--      stands). Results still move the draw on (tdc_resolve_draw,
--      tdc_cascade_draw, Clear result untouched).
--   4. The format, third place and format options are fixed once the draw
--      is filled (tdc_update_tournament, tdc_set_format_options): until 10
--      Dec a change re-made a draft draw by seed, losing the shuffle. The
--      page clears the draw first, asked.
--   5. No draw is ever made by itself (private.tdc_follow_entrants): until
--      now the second confirmation made one wherever auto_draw was on, which
--      every tournament made on the new page had. A draw that exists still
--      follows the confirmed players until play starts, and new seeds make a
--      draft draw again (private.tdc_redraw_draft, which until now left that
--      to the follow).
--   6. Scoring follows the status (private.tdc_tournament_lets_score, asked
--      by private.tdc_can_edit_match and private.tdc_can_override_match, the
--      one place each): players, referees and scorers only while Running;
--      whoever runs it from Ready on; nobody once Finished or Cancelled.
--      The match page says so to the match's players
--      (tdc_score_entry_note).
--   7. "Your match is ready" only while Running (tdc_create_fixture_match);
--      a match started while the status is held by hand at anything else is
--      told when the status becomes Running (private.tdc_tell_held_matches,
--      from tdc_update_tournament).
--   8. Players put themselves down only while Open for entries
--      (tdc_enter_tournament, tdc_my_entry).
--   9. Clear to start (tdc_reset_draw): the draw back as it was when play
--      started. Every match comes off it: one nothing was played in is
--      deleted (recorded, as Clear result records), one with frames or a
--      score is kept off the draw (as Clear the draw keeps it); walkovers and
--      every place a result filled are emptied; a table format's knockout
--      goes, to be made again. Nothing is started.
--  10. The home page's list ranks Ready with Open (tdc_home_cards).
--
-- Every function changed is patched from its text on a freshly reset copy,
-- never retyped (CLAUDE.md §9); the new ones are below.

-- ─────────────────────────────────────────────────────────────────
-- 1. The new status
-- ─────────────────────────────────────────────────────────────────

alter table public.tbl_competitions drop constraint tbl_competitions_status_check;
alter table public.tbl_competitions add constraint tbl_competitions_status_check
	check (status in ('draft', 'open', 'ready', 'in_progress', 'on_break', 'complete', 'cancelled'));

alter table public.tbl_tournaments drop constraint tbl_tournaments_status_check;
alter table public.tbl_tournaments add constraint tbl_tournaments_status_check
	check (status in ('draft', 'open', 'ready', 'in_progress', 'complete', 'cancelled'));

-- ─────────────────────────────────────────────────────────────────
-- New helpers
-- ─────────────────────────────────────────────────────────────────

-- The draw is locked once the first round is started (UV, 10 Dec): play
-- started is the one test (a match made on the draw, or a walkover,
-- withdrawal or decision anywhere in it). Raises; returns nothing.
create function private.tdc_draw_must_be_open(p_tournament_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
	if private.tdc_tournament_play_started(p_tournament_id) then
		raise exception 'The first round has started, so the draw is locked. Clear to start, on Run the draw, puts it back as it was.';
	end if;
end;
$$;
revoke execute on function private.tdc_draw_must_be_open(uuid) from public, anon, authenticated;

-- Whether the tournament's status lets a match be scored (UV, 10 Dec):
-- Finished or Cancelled, nobody; Running, whoever else may; any other status
-- (Ready to start held by hand above all), only whoever runs it. True for a
-- match on no tournament's draw (a social match, a league's, one off the
-- draw). Never null.
create function private.tdc_tournament_lets_score(p_match_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
	select coalesce((
		select case
			when s.status in ('complete', 'cancelled') then false
			when s.status = 'in_progress' then true
			else coalesce(private.tdc_can_run_tournament(c.id), false)
		end
		from (select private.tdc_match_competition(p_match_id) as id) c
		cross join lateral (select private.tdc_tournament_status(c.id) as status) s
		where c.id is not null
	), true);
$$;
revoke execute on function private.tdc_tournament_lets_score(uuid) from public, anon, authenticated;

-- "Your match is ready" for every match on the draw being played whose
-- players were not told when it started, because the status was held by
-- hand at something other than Running (UV, 10 Dec: "Only when we set
-- running, we send out the notifications to players"). In the words
-- tdc_create_fixture_match uses; a player told already is not told again
-- (the notification record). Returns how many were told.
create function private.tdc_tell_held_matches(p_tournament_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_m  record;
	v_s  record;
	v_n  integer := 0;
	v_me uuid := private.tdc_me();
begin
	for v_m in
		select f.round, f."position", f.match_id, m.home_player_id, m.away_player_id,
			hp.display_name as home_name, ap.display_name as away_name
		from private.v_tournament_fixtures f
		join public.tbl_matches m on m.id = f.match_id
		left join public.tbl_players hp on hp.id = m.home_player_id
		left join public.tbl_players ap on ap.id = m.away_player_id
		where f.tournament_id = p_tournament_id
			and m.status not in ('complete', 'abandoned')
		order by f.bracket, f.round, f."position"
	loop
		for v_s in
			select * from (values (v_m.home_player_id, v_m.away_name), (v_m.away_player_id, v_m.home_name)) as x(player_id, other)
		loop
			if v_s.player_id is null or exists (
				select 1 from public.tbl_notifications n
				where n.match_id = v_m.match_id and n.player_id = v_s.player_id and n.kind = 'match_ready') then
				continue;
			end if;
			if private.tdc_notify(v_s.player_id, 'tournament', 'match_ready',
				'Your match is ready',
				'Round ' || v_m.round || ' · Match ' || v_m."position" || ' — you are playing ' || coalesce(v_s.other, 'your opponent') || '.',
				'/match/?id=' || v_m.match_id, v_m.match_id, p_tournament_id, v_me) is not null then
				v_n := v_n + 1;
			end if;
		end loop;
	end loop;
	return v_n;
end;
$$;
revoke execute on function private.tdc_tell_held_matches(uuid) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────
-- 2. The automatic status
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.tdc_derived_tournament_status(p_tournament_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_last  integer;
	v_final uuid;
	v_out   record;
begin
	-- Only a tournament has a draw and entrants to read here; anything else
	-- reads as it did, draft.
	if not private.tdc_is_tournament(p_tournament_id) then
		return 'draft';
	end if;

	select max(round) into v_last
	from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	where st.competition_id = p_tournament_id and f.bracket = 'main';

	if v_last is not null then
		-- The final. Its outcome being decided implies everything feeding it
		-- was too, so there is nothing else to check.
		select f.id into v_final
		from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where st.competition_id = p_tournament_id and f.bracket = 'main' and f.round = v_last
		limit 1;

		select * into v_out from private.tdc_fixture_outcome(v_final);
		if v_out.decided then
			return 'complete';
		end if;
		-- A draw alone is not a start (Ready to start, below): in progress
		-- once a match is started.
		if private.tdc_tournament_play_started(p_tournament_id) then
			return 'in_progress';
		end if;
	end if;

	-- A table format (28 Nov): complete once every match of its groups is
	-- settled (awarded, or published), unless a knockout is still to come
	-- (groups then knockout, or the top N going on), whose final decides it
	-- above.
	if v_last is null and exists (
		select 1 from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where st.competition_id = p_tournament_id and f.bracket = 'group'
	) then
		if not exists (
			select 1 from public.tbl_fixtures f
			join public.tbl_stages st on st.id = f.stage_id
			where st.competition_id = p_tournament_id and f.bracket = 'group'
				and f.home_entry_id is not null and f.away_entry_id is not null
				and f.advanced_entry_id is null
				and (f.match_id is null or not private.tdc_is_published(f.match_id))
		) and not exists (
			select 1 from public.tbl_stages t
			where t.competition_id = p_tournament_id and t.position = 1
				and (t.format = 'groups_knockout' or coalesce((t.format_options ->> 'knockout_top')::integer, 0) > 0)
		) and not exists (
			-- Swiss (28 Nov): every round made first.
			select 1 from public.tbl_stages t
			where t.competition_id = p_tournament_id and t.position = 1 and t.format = 'swiss'
				and coalesce((select max(f.round) from public.tbl_fixtures f
					where f.stage_id = t.id and f.bracket = 'group'), 0) < private.tdc_swiss_rounds(p_tournament_id)
		) then
			return 'complete';
		end if;
		if private.tdc_tournament_play_started(p_tournament_id) then
			return 'in_progress';
		end if;
	end if;

	-- Not started (UV, 10 Dec): Ready to start once the draw is filled,
	-- Open for entries until then, from the moment it is made. Not open yet
	-- is only ever set by hand.
	if exists (
		select 1 from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where st.competition_id = p_tournament_id
	) then
		return 'ready';
	end if;

	return 'open';
end;
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- 3. The draw locks once the first round is started
-- ─────────────────────────────────────────────────────────────────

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
	-- Locked once the first round is started (UV, 10 Dec).
	perform private.tdc_draw_must_be_open(p_tournament_id);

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

CREATE OR REPLACE FUNCTION public.tdc_populate_draw(p_tournament_id uuid, p_confirmed_only boolean DEFAULT true, p_apply boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_first   integer;
	v_pool    uuid[];
	v_slot    record;
	v_i       integer := 0;
	v_byes    integer := 0;
	v_open    integer := 0;
	v_left    integer := 0;
begin
	if not exists (select 1 from public.tbl_tournaments where id = p_tournament_id) then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;
	-- Locked once the first round is started (UV, 10 Dec).
	perform private.tdc_draw_must_be_open(p_tournament_id);

	select min(round) into v_first
	from private.v_tournament_fixtures
	where tournament_id = p_tournament_id and bracket = 'main';

	if v_first is null then
		raise exception 'There is no draw to fill yet. Generate it first.';
	end if;

	-- The entrants not yet in the draw, in random order (UV).
	select array_agg(e.id order by random())
	into v_pool
	from public.tbl_tournament_entrants e
	where e.tournament_id = p_tournament_id
		and e.status <> 'withdrawn'
		and (not p_confirmed_only or e.status = 'confirmed')
		and not exists (
			select 1 from private.v_tournament_fixtures f
			where f.tournament_id = p_tournament_id
				and (f.home_entrant_id = e.id or f.away_entrant_id = e.id)
		);

	begin
		for v_slot in
			select f.id, s.side, f.advance_reason
			from private.v_tournament_fixtures f
			cross join lateral (values
				(1, 'home', f.home_entrant_id, f.home_source_type),
				(2, 'away', f.away_entrant_id, f.away_source_type)
			) as s(ord, side, entrant, stype)
			where f.tournament_id = p_tournament_id
				and f.bracket = 'main'
				and f.round = v_first
				and f.match_id is null
				and s.entrant is null
				and s.stype is null
				and (f.advance_reason is null or f.advance_reason = 'bye')
			order by f."position", s.ord
		loop
			-- Every open slot is counted, filled or not, so the report says
			-- how many are still open once the people run out.
			v_open := v_open + 1;
			continue when v_i >= coalesce(array_length(v_pool, 1), 0);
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

			-- A bye's slot filled: nobody goes through on a bye any more.
			if v_slot.advance_reason = 'bye' then
				update public.tbl_fixtures
				set advanced_entry_id = null, advance_reason = null
				where id = v_slot.id and advance_reason = 'bye';
				if found then v_byes := v_byes + 1; end if;
			end if;
		end loop;

		v_left := coalesce(array_length(v_pool, 1), 0) - v_i;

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
		-- People placed, of the slots that were open.
		'placed', v_i,
		'open_slots', v_open,
		-- Byes undone because their empty slot was filled.
		'byes_cleared', v_byes,
		-- People still waiting for a slot: more entrants than room.
		'left_over', v_left);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_generate_draw(p_tournament_id uuid, p_confirmed_only boolean DEFAULT true, p_replace boolean DEFAULT false, p_detach_matches boolean DEFAULT false, p_empty boolean DEFAULT false, p_size integer DEFAULT NULL::integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t        public.tbl_tournaments%rowtype;
	v_ids      uuid[];
	v_n        integer;
	v_size     integer;
	v_rounds   integer;
	v_order    integer[];
	v_round    integer;
	v_position integer;
	v_slots    integer;
	v_home     integer;
	v_away     integer;
	v_home_id  uuid;
	v_away_id  uuid;
	v_prev     uuid;
	v_prev_away uuid;
	v_semi     uuid[];
	v_played   integer;
	-- Double elimination (28 Nov): the losers' side and the grand final.
	v_de       boolean;
	v_m        integer;
	v_j        integer;
	v_cross    integer;
	v_gf       uuid;
	-- Groups (28 Nov).
	v_groups   integer;
	v_pool     integer;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can generate the draw.';
	end if;
	-- Locked once the first round is started (UV, 10 Dec).
	perform private.tdc_draw_must_be_open(p_tournament_id);

	-- Making a draw turns the automatic draw back on (29 Nov): Clear draw
	-- turns it off until the director generates one again.
	update public.tbl_stages set auto_draw = true where competition_id = p_tournament_id and position = 1 and not auto_draw;

	if v_t.format not in ('single_elimination', 'double_elimination', 'round_robin', 'groups_knockout', 'swiss') then
		raise exception 'This generates a knockout draw, a round robin, groups or Swiss. This tournament is set to %.', v_t.format;
	end if;
	-- A table format is made from its players, never empty.
	if v_t.format in ('round_robin', 'groups_knockout', 'swiss') and p_empty then
		raise exception 'A round robin, groups or Swiss are made from their players, so they cannot be drawn empty.';
	end if;
	v_de := v_t.format = 'double_elimination';

	-- Checked before anything is deleted, so a bad size never costs the TD
	-- the draw they already had.
	if p_empty then
		if p_size is null or p_size < 2 or p_size > 1024 or (p_size & (p_size - 1)) <> 0 then
			raise exception 'An empty draw needs a size of 2, 4, 8, 16 and so on up to 1024, not %.', coalesce(p_size::text, 'none');
		end if;
		-- Double elimination needs a losers' side to drop into.
		if v_de and p_size < 4 then
			raise exception 'A double-elimination draw needs a size of at least 4.';
		end if;
	elsif p_size is not null then
		raise exception 'TDC (Error): a draw size is only given for an empty draw; a filled one is sized by who goes in.';
	end if;

	if exists (select 1 from private.v_tournament_fixtures where tournament_id = p_tournament_id) then
		if not p_replace then
			raise exception 'This tournament already has a draw. Clear it first if you mean to redraw.';
		end if;

		-- Redrawing a tournament that has started is the TD's call to make,
		-- not this function's to forbid. What it will not do is make that call
		-- quietly: the count comes back in the message so the person reads
		-- what they are about to do before confirming it.
		--
		-- Nothing is destroyed either way. Deleting a fixture does not delete
		-- its match — the FK runs from the fixture to the match, so the played
		-- matches survive as matches and simply stop belonging to a bracket.
		select count(*) into v_played
		from private.v_tournament_fixtures
		where tournament_id = p_tournament_id and match_id is not null;

		if v_played > 0 and not p_detach_matches then
			raise exception
				'This draw has already started: % % already attached to it. Redrawing keeps % (nothing is deleted) but takes % out of the bracket. Confirm to go ahead.',
				v_played,
				case when v_played = 1 then 'match is' else 'matches are' end,
				case when v_played = 1 then 'it' else 'them' end,
				case when v_played = 1 then 'it' else 'them' end;
		end if;

		delete from public.tbl_fixtures where stage_id = private.tdc_tournament_stage(p_tournament_id);
	end if;

	-- ─── Who is in it ───
	if p_empty then
		-- Nobody, so the seeds are left as they are: they describe no draw,
		-- and the TD may still be using them to decide where people go.
		v_n := 0;
	else
		select array_agg(e.id order by e.seed nulls last, p.display_name)
		into v_ids
		from private.v_tournament_entrants e
		join public.tbl_players p on p.id = e.player_id
		where e.tournament_id = p_tournament_id
			and e.status <> 'withdrawn'
			and (not p_confirmed_only or e.status = 'confirmed');

		v_n := coalesce(array_length(v_ids, 1), 0);
		if v_n < 2 then
			raise exception 'A draw needs at least two entrants, and this one has %.', v_n;
		end if;

		-- The seeds now describe the draw, not the other way round.
		update public.tbl_entries set seed = null where competition_id = p_tournament_id;
		update public.tbl_entries t
		set seed = o.ord
		from unnest(v_ids) with ordinality as o(id, ord)
		where t.id = o.id;
	end if;

	-- ─── A round robin (28 Nov): everybody against everybody ───
	-- One group, pool 1, as many times over as the director set (meetings).
	if v_t.format = 'round_robin' then
		perform private.tdc_round_robin_fixtures(p_tournament_id, v_ids, 1,
			coalesce((v_t.format_options ->> 'meetings')::integer, 1));
		return v_n;
	end if;

	-- ─── Swiss (28 Nov): round 1 only, top half against bottom half ───
	-- Seed 1 against the first of the bottom half, 2 against the next…; the
	-- later rounds are paired one at a time (tdc_next_swiss_round).
	if v_t.format = 'swiss' then
		perform private.tdc_swiss_round(p_tournament_id, v_ids, 1);
		return v_n;
	end if;

	-- ─── Groups (28 Nov): snake-seeded, a round robin in each ───
	-- How many: the director's (format_options.groups), else a group for
	-- every four players, at least two. Seed 1 into group A, 2 into B… and
	-- back again (1, 2, 3, 4, 4, 3, 2, 1), so the groups are even. The
	-- knockout is made from them afterwards (tdc_make_knockout).
	if v_t.format = 'groups_knockout' then
		v_groups := coalesce((v_t.format_options ->> 'groups')::integer, greatest(2, v_n / 4));
		if v_n < 2 * v_groups then
			raise exception '% groups need at least % players, and this has %.', v_groups, 2 * v_groups, v_n;
		end if;
		for v_pool in 1 .. v_groups loop
			perform private.tdc_round_robin_fixtures(p_tournament_id,
				array(select x.id from unnest(v_ids) with ordinality as x(id, ord)
					where case when ((x.ord - 1) / v_groups) % 2 = 0
						then ((x.ord - 1) % v_groups) + 1
						else v_groups - ((x.ord - 1) % v_groups) end = v_pool
					order by x.ord),
				v_pool, coalesce((v_t.format_options ->> 'meetings')::integer, 1));
		end loop;
		return v_n;
	end if;

	-- ─── The shape ───
	-- The smallest power of two that holds the field. The difference between
	-- that and the field is the number of byes, and the bracket order puts
	-- them against the top seeds, which is the point of seeding.
	-- An empty draw is the size the TD asked for, checked above.
	if p_empty then
		v_size := p_size;
	else
		-- Double elimination is never smaller than 4: with 2 there is no
		-- losers' side, only the same match twice.
		v_size := case when v_de then 4 else 2 end;
		while v_size < v_n loop
			v_size := v_size * 2;
		end loop;
	end if;
	v_rounds := (ln(v_size) / ln(2))::integer;
	v_order  := private.tdc_bracket_order(v_size);

	-- ─── Round 1: the entrants themselves ───
	v_slots := v_size / 2;
	for v_position in 1 .. v_slots loop
		v_home := v_order[v_position * 2 - 1];
		v_away := v_order[v_position * 2];

		-- A seed number past the end of the field is a bye: no source, no
		-- entrant, and the other side advances.
		v_home_id := case when v_home <= v_n then v_ids[v_home] end;
		v_away_id := case when v_away <= v_n then v_ids[v_away] end;

		insert into public.tbl_fixtures (
			stage_id, bracket, round, position,
			home_source_type, home_source_ref, home_entry_id,
			away_source_type, away_source_ref, away_entry_id,
			advanced_entry_id, advance_reason
		)
		values (
			private.tdc_tournament_stage(p_tournament_id), 'main', 1, v_position,
			case when v_home_id is not null then 'entry' end, v_home_id, v_home_id,
			case when v_away_id is not null then 'entry' end, v_away_id, v_away_id,
			-- A bye is settled the moment it is drawn. There is nothing to play
			-- and nobody should have to press anything to make it true.
			case
				when v_home_id is not null and v_away_id is null then v_home_id
				when v_away_id is not null and v_home_id is null then v_away_id
			end,
			-- An empty draw's slots are both null and are not byes: nobody
			-- advances, the slot waits for the TD.
			case when not p_empty and (v_home_id is null or v_away_id is null) then 'bye' end
		);
	end loop;

	-- ─── Later rounds: the winners of the round below ───
	for v_round in 2 .. v_rounds loop
		v_slots := v_size / (2 ^ v_round)::integer;
		for v_position in 1 .. v_slots loop
			-- Each slot is fed by the two fixtures below it: positions 2p-1
			-- and 2p of the previous round.
			select id into v_prev
			from private.v_tournament_fixtures
			where tournament_id = p_tournament_id and bracket = 'main'
				and round = v_round - 1 and position = v_position * 2 - 1;

			select id into v_prev_away
			from private.v_tournament_fixtures
			where tournament_id = p_tournament_id and bracket = 'main'
				and round = v_round - 1 and position = v_position * 2;

			insert into public.tbl_fixtures (
				stage_id, bracket, round, position,
				home_source_type, home_source_ref,
				away_source_type, away_source_ref
			)
			values (
				private.tdc_tournament_stage(p_tournament_id), 'main', v_round, v_position,
				'winner_of', v_prev,
				'winner_of', v_prev_away
			);
		end loop;
	end loop;

	-- ─── The third-place playoff ───
	-- Fed by the losers of both semi-finals. Only exists where there are two
	-- semi-finals to lose, so a four-player draw gets one and a two-player
	-- draw does not.
	if v_t.third_place and v_rounds >= 2 and not v_de then
		select array_agg(id order by position) into v_semi
		from private.v_tournament_fixtures
		where tournament_id = p_tournament_id and bracket = 'main' and round = v_rounds - 1;

		if array_length(v_semi, 1) = 2 then
			insert into public.tbl_fixtures (
				stage_id, bracket, round, position,
				home_source_type, home_source_ref,
				away_source_type, away_source_ref
			)
			values (
				private.tdc_tournament_stage(p_tournament_id), 'third_place', v_rounds, 1,
				'loser_of', v_semi[1],
				'loser_of', v_semi[2]
			);
		end if;
	end if;

	-- ─── Double elimination: the losers' side and the grand final ───
	-- (28 Nov; docs/design/tournament-formats.md §3.) The main bracket above
	-- is the winners' side. Losing there drops a player into the losers'
	-- side ('losers'), rounds 1 .. 2(k-1) for k winners' rounds:
	--   round 1:    the losers of winners' round 1, in pairs;
	--   round 2j:   the winner of losers' round 2j-1 against a loser dropping
	--               from winners' round j+1, crossed (UV: "crossed") so two
	--               players do not meet again early: reversed when j is odd,
	--               the halves swapped when it is even;
	--   round 2j+1: the winners of losers' round 2j, in pairs.
	-- The grand final is the main bracket's next round: the winners' side's
	-- champion (home) against the losers' side's (away). Where the director
	-- chose a true double (format_options.grand_final_reset), one more round: the winner
	-- and the loser of the grand final, marked not needed when the champion
	-- wins the first (private.tdc_refresh_late_byes). A slot fed by a bye's
	-- loser is nobody, worked out by the same function as the draw changes.
	if v_de then
		-- Round 1.
		v_m := v_size / 4;
		for v_position in 1 .. v_m loop
			insert into public.tbl_fixtures (
				stage_id, bracket, round, position,
				home_source_type, home_source_ref, away_source_type, away_source_ref)
			select private.tdc_tournament_stage(p_tournament_id), 'losers', 1, v_position,
				'loser_of', (select id from private.v_tournament_fixtures
					where tournament_id = p_tournament_id and bracket = 'main' and round = 1 and position = v_position * 2 - 1),
				'loser_of', (select id from private.v_tournament_fixtures
					where tournament_id = p_tournament_id and bracket = 'main' and round = 1 and position = v_position * 2);
		end loop;

		for v_j in 1 .. v_rounds - 1 loop
			-- Round 2j: the drop from winners' round j+1, crossed.
			v_m := v_size / (2 ^ (v_j + 1))::integer;
			for v_position in 1 .. v_m loop
				v_cross := case
					when v_m = 1 then 1
					when v_j % 2 = 1 then v_m + 1 - v_position
					else ((v_position - 1 + v_m / 2) % v_m) + 1
				end;
				insert into public.tbl_fixtures (
					stage_id, bracket, round, position,
					home_source_type, home_source_ref, away_source_type, away_source_ref)
				select private.tdc_tournament_stage(p_tournament_id), 'losers', 2 * v_j, v_position,
					'winner_of', (select id from private.v_tournament_fixtures
						where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * v_j - 1 and position = v_position),
					'loser_of', (select id from private.v_tournament_fixtures
						where tournament_id = p_tournament_id and bracket = 'main' and round = v_j + 1 and position = v_cross);
			end loop;

			-- Round 2j+1: the winners of round 2j, in pairs (not after the
			-- losers' final).
			if v_j < v_rounds - 1 then
				v_m := v_m / 2;
				for v_position in 1 .. v_m loop
					insert into public.tbl_fixtures (
						stage_id, bracket, round, position,
						home_source_type, home_source_ref, away_source_type, away_source_ref)
					select private.tdc_tournament_stage(p_tournament_id), 'losers', 2 * v_j + 1, v_position,
						'winner_of', (select id from private.v_tournament_fixtures
							where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * v_j and position = v_position * 2 - 1),
						'winner_of', (select id from private.v_tournament_fixtures
							where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * v_j and position = v_position * 2);
				end loop;
			end if;
		end loop;

		-- The grand final.
		insert into public.tbl_fixtures (
			stage_id, bracket, round, position,
			home_source_type, home_source_ref, away_source_type, away_source_ref)
		select private.tdc_tournament_stage(p_tournament_id), 'main', v_rounds + 1, 1,
			'winner_of', (select id from private.v_tournament_fixtures
				where tournament_id = p_tournament_id and bracket = 'main' and round = v_rounds),
			'winner_of', (select id from private.v_tournament_fixtures
				where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * (v_rounds - 1))
		returning id into v_gf;

		if coalesce((v_t.format_options ->> 'grand_final_reset')::boolean, false) then
			insert into public.tbl_fixtures (
				stage_id, bracket, round, position,
				home_source_type, home_source_ref, away_source_type, away_source_ref)
			values (private.tdc_tournament_stage(p_tournament_id), 'main', v_rounds + 2, 1, 'winner_of', v_gf, 'loser_of', v_gf);
		end if;
	end if;

	-- How many people went in: 0 for an empty draw.
	return v_n;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_clear_draw(p_tournament_id uuid, p_detach_matches boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_n      integer;
	v_played integer;
	v_scored integer;
begin
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can clear the draw.';
	end if;
	-- Locked once the first round is started (UV, 10 Dec).
	perform private.tdc_draw_must_be_open(p_tournament_id);

	select count(*),
		count(*) filter (where exists (select 1 from public.tbl_frames fr where fr.match_id = f.match_id)
			or exists (select 1 from public.tbl_match_result_override o where o.match_id = f.match_id))
		into v_played, v_scored
	from private.v_tournament_fixtures f
	where f.tournament_id = p_tournament_id and f.match_id is not null;

	-- Warned, never refused (19 Oct, UV: the TD has full control); the
	-- matches with a score are counted apart (29 Nov). Since 10 Dec only
	-- before the first round is started (above), so this is a match off the
	-- draw's own record; once started, Clear to start (tdc_reset_draw).
	if v_played > 0 and not p_detach_matches then
		raise exception
			'This draw has already started: % % attached to it, % with a score. Clearing keeps % (nothing is deleted) but takes the bracket away. Confirm to go ahead.',
			v_played,
			case when v_played = 1 then 'match is' else 'matches are' end,
			v_scored,
			case when v_played = 1 then 'it' else 'them' end;
	end if;

	delete from public.tbl_fixtures where stage_id = private.tdc_tournament_stage(p_tournament_id);
	get diagnostics v_n = row_count;

	-- It stays cleared (29 Nov, UV): the draw does not make itself again
	-- as players are confirmed until the director generates one.
	update public.tbl_stages set auto_draw = false where competition_id = p_tournament_id and position = 1;
	return v_n;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_add_fixture(p_tournament_id uuid, p_round integer, p_bracket text DEFAULT 'main'::text, p_home_entrant_id uuid DEFAULT NULL::uuid, p_away_entrant_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t        public.tbl_tournaments%rowtype;
	v_max      integer;
	v_pos      integer;
	v_id       uuid;
	v_feeds    jsonb := jsonb_build_array();
	v_resolve  jsonb := jsonb_build_object();
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;
	-- Locked once the first round is started (UV, 10 Dec).
	perform private.tdc_draw_must_be_open(p_tournament_id);

	if p_bracket not in ('main', 'losers', 'third_place') then
		raise exception 'TDC (Error): "%" is not a bracket.', p_bracket;
	end if;

	select max(f.round), max(f."position") filter (where f.round = p_round)
	into v_max, v_pos
	from private.v_tournament_fixtures f
	where f.tournament_id = p_tournament_id and f.bracket = p_bracket;

	if v_max is null then
		raise exception 'This tournament has no draw yet, so there is no round to add a match to.';
	end if;

	-- One past the end is a new round on top and moves nothing. Further than
	-- that would leave gaps nobody asked for, and anywhere below the top is
	-- tdc_insert_round's job because it renumbers.
	if p_round < 1 or p_round > v_max + 1 then
		raise exception 'Round % is not in this draw, which runs 1 to %. The next round up is %; to put one in below that, insert a round.',
			p_round, v_max, v_max + 1;
	end if;

	if p_home_entrant_id is not null and p_home_entrant_id = p_away_entrant_id then
		raise exception 'Somebody cannot play themselves.';
	end if;

	if exists (
		select 1 from unnest(array[p_home_entrant_id, p_away_entrant_id]) as x(id)
		where x.id is not null
			and not exists (
				select 1 from public.tbl_tournament_entrants e
				where e.id = x.id and e.tournament_id = p_tournament_id
			)
	) then
		raise exception 'TDC (Error): that entrant is not in this tournament.';
	end if;

	insert into public.tbl_fixtures (
		stage_id, bracket, round, "position",
		home_source_type, home_source_ref, home_entry_id,
		away_source_type, away_source_ref, away_entry_id,
		notes)
	values (
		private.tdc_tournament_stage(p_tournament_id), p_bracket, p_round, coalesce(v_pos, 0) + 1,
		case when p_home_entrant_id is not null then 'entry' end, p_home_entrant_id, p_home_entrant_id,
		case when p_away_entrant_id is not null then 'entry' end, p_away_entrant_id, p_away_entrant_id,
		p_notes)
	returning id, "position" into v_id, v_pos;

	-- Start it if both sides are known and the tournament starts matches
	-- itself. Nothing downstream can change, because nothing points here yet.
	v_resolve := public.tdc_resolve_draw(p_tournament_id);

	return jsonb_build_object(
		'fixture_id', v_id,
		'bracket', p_bracket,
		'round', p_round,
		'position', v_pos,
		'new_round', p_round > v_max,
		-- Nothing can point at a fixture that did not exist a moment ago. Said
		-- plainly so the page can prompt for the wiring instead of leaving a
		-- match whose winner goes nowhere.
		'feeds_into', v_feeds,
		'needs_wiring', true,
		'resolve', v_resolve);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_remove_fixture(p_fixture_id uuid, p_apply boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f    public.tbl_tournament_fixtures%rowtype;
	v_fed  jsonb := jsonb_build_array();
begin
	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	if not private.tdc_can_run_tournament(v_f.tournament_id) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;
	-- Locked once the first round is started (UV, 10 Dec).
	perform private.tdc_draw_must_be_open(v_f.tournament_id);

	-- A played fixture is a record of frames. Detaching the match is the way
	-- to say the match no longer belongs to the draw, and it keeps the frames.
	if v_f.match_id is not null then
		raise exception 'This fixture has a match. Detach the match first — removing the fixture would throw away a result that was really played.';
	end if;

	-- Anything wired to it. Removing it would leave those slots pointing at
	-- nothing, and the FK is on entrants, not on the source refs, so nothing
	-- else would catch it.
	select coalesce(jsonb_agg(jsonb_build_object(
			'fixture_id', o.id,
			'round', o.round,
			'position', o."position",
			'side', s.side) order by o.round, o."position"), jsonb_build_array())
	into v_fed
	from private.v_tournament_fixtures o
	cross join lateral (values
		('home', o.home_source_type, o.home_source_ref),
		('away', o.away_source_type, o.away_source_ref)
	) as s(side, stype, sref)
	where o.tournament_id = v_f.tournament_id
		and s.stype in ('winner_of', 'loser_of')
		and s.sref = p_fixture_id;

	if jsonb_array_length(v_fed) > 0 and p_apply then
		raise exception 'Something still comes from this match. Point those slots somewhere else first.';
	end if;

	if p_apply then
		delete from public.tbl_fixtures where id = p_fixture_id;
		perform public.tdc_resolve_draw(v_f.tournament_id);
	end if;

	return jsonb_build_object(
		'applied', p_apply and jsonb_array_length(v_fed) = 0,
		'bracket', v_f.bracket,
		'round', v_f.round,
		'position', v_f."position",
		-- Empty is the removable case. Anything in here has to be rewired
		-- first, and naming it is the point of rehearsing at all.
		'feeds', v_fed);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_swap_fixture_player(p_fixture_id uuid, p_side text, p_entrant_id uuid DEFAULT NULL::uuid, p_apply boolean DEFAULT false, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f        public.tbl_tournament_fixtures%rowtype;
	v_t        public.tbl_tournaments%rowtype;
	v_out      uuid;          -- who is in that slot now
	v_out_name text;
	v_in_name  text;
	v_frames   integer := 0;
	v_detached jsonb   := jsonb_build_object();
	v_cleared  jsonb   := jsonb_build_object();
	v_cascade  jsonb   := jsonb_build_object();
	v_locked   boolean := false;
	v_also     jsonb   := jsonb_build_array();
begin
	if p_side not in ('home', 'away') then
		raise exception 'TDC (Error): a side is home or away, not "%".', p_side;
	end if;

	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	select * into v_t from public.tbl_tournaments where id = v_f.tournament_id;

	if not private.tdc_can_run_tournament(v_f.tournament_id) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;
	-- Locked once the first round is started (UV, 10 Dec).
	perform private.tdc_draw_must_be_open(v_f.tournament_id);

	v_out := case when p_side = 'home' then v_f.home_entrant_id else v_f.away_entrant_id end;

	-- Nothing to do, and said rather than reported as a change that did not
	-- happen.
	if v_out is not distinct from p_entrant_id then
		return jsonb_build_object(
			'applied', false,
			'note', 'That slot already holds that entrant.',
			'changes', jsonb_build_array());
	end if;

	-- The incoming entrant has to be in this tournament, for the same reason
	-- tdc_set_fixture checks: a typo'd id puts a stranger in the bracket and
	-- the draw stops meaning anything.
	if p_entrant_id is not null then
		if not exists (
			select 1 from public.tbl_tournament_entrants e
			where e.id = p_entrant_id and e.tournament_id = v_f.tournament_id
		) then
			raise exception 'TDC (Error): that entrant is not in this tournament.';
		end if;

		-- The case is parenthesised: `case ... end then` leaves the parser
		-- unable to see where the CASE stops and the IF resumes.
		if p_entrant_id = (case when p_side = 'home' then v_f.away_entrant_id else v_f.home_entrant_id end) then
			raise exception 'Somebody cannot play themselves. Move the other side first.';
		end if;
	end if;

	-- Where the incoming entrant already is in this draw.
	--
	-- Reported, not refused. A TD rearranging a bracket by hand legitimately
	-- passes through states where somebody is in two places — the same reason
	-- tdc_set_fixture refuses only the finished article being wrong — and
	-- refusing here would mean a swap had to be done in an order the TD worked
	-- out for themselves. But it must not be silent: two fixtures in one round
	-- holding the same player is a bracket nobody can play.
	if p_entrant_id is not null then
		select coalesce(jsonb_agg(jsonb_build_object(
				'bracket', f2.bracket, 'round', f2.round, 'position', f2."position",
				'same_round', f2.round = v_f.round)
				order by f2.round, f2."position"), '[]'::jsonb)
		into v_also
		from private.v_tournament_fixtures f2
		where f2.tournament_id = v_f.tournament_id
			and f2.id <> p_fixture_id
			and (f2.home_entrant_id = p_entrant_id or f2.away_entrant_id = p_entrant_id);
	end if;

	-- Names for the report. The TD is about to be asked a question about
	-- people, so it is asked with their names in it.
	select p.display_name into v_out_name
	from public.tbl_tournament_entrants e
	join public.tbl_players p on p.id = e.player_id
	where e.id = v_out;

	select p.display_name into v_in_name
	from public.tbl_tournament_entrants e
	join public.tbl_players p on p.id = e.player_id
	where e.id = p_entrant_id;

	-- ── The match, if there is one ──
	if v_f.match_id is not null then
		select count(*) into v_frames from public.tbl_frames where match_id = v_f.match_id;
		v_locked := private.tdc_card_is_locked(v_f.match_id);

		-- A published card is locked by design, and quietly detaching it from
		-- the bracket would change a result that has been agreed. The ways
		-- through already exist and are named rather than left to be guessed.
		if v_locked then
			raise exception 'The result of this match has been published, so the draw cannot be changed underneath it. Reject or override the result first, then swap.';
		end if;

		if v_frames > 0 and (p_reason is null or char_length(trim(p_reason)) < 3) then
			raise exception 'This match has % frame(s) already played. Say why the player is changing — the match keeps its frames and stops belonging to the draw.', v_frames;
		end if;

		v_detached := jsonb_build_object(
			'match_id', v_f.match_id,
			'frames', v_frames,
			'status', (select status from public.tbl_matches where id = v_f.match_id));
	end if;

	begin
		-- ── The match is no longer this fixture's ──
		-- First: the new fixtures hold no match with a side empty.
		if v_f.match_id is not null then
			update public.tbl_fixtures
			set match_id = null, notes = case
					when p_reason is null then notes
					else trim(coalesce(notes || E'\n', '') || 'Player changed: ' || trim(p_reason))
				end
			where id = p_fixture_id;
		elsif p_reason is not null then
			update public.tbl_fixtures
			set notes = trim(coalesce(notes || E'\n', '') || 'Player changed: ' || trim(p_reason))
			where id = p_fixture_id;
		end if;

		-- ── The swap itself ──
		if p_side = 'home' then
			update public.tbl_fixtures
			set home_entry_id  = p_entrant_id,
				-- A slot set by hand stops being fed from the round below, or
				-- the next automatic advance would overwrite the TD. Same rule
				-- and same shape as tdc_set_fixture.
				home_source_type = case when p_entrant_id is null then null else 'entry' end,
				home_source_ref  = p_entrant_id
			where id = p_fixture_id;
		else
			update public.tbl_fixtures
			set away_entry_id  = p_entrant_id,
				away_source_type = case when p_entrant_id is null then null else 'entry' end,
				away_source_ref  = p_entrant_id
			where id = p_fixture_id;
		end if;

		-- ── A walkover awarded to the person leaving is not a result ──
		if v_f.advanced_entrant_id is not null and v_f.advanced_entrant_id = v_out then
			v_cleared := jsonb_build_object('reason', v_f.advance_reason);
			update public.tbl_fixtures
			set advanced_entry_id = null, advance_reason = null
			where id = p_fixture_id;
		end if;

		-- ── Downstream ──
		-- The cascade is the one place that knows how a change propagates, so
		-- it is called rather than reimplemented here. It is a no-op on a
		-- tournament set to manual progression, which is correct: there, the TD
		-- moves people themselves and cascading would overrule them.
		v_cascade := public.tdc_cascade_draw(v_f.tournament_id, true);

		-- Fill anything newly fillable and start what is ready, so the draw
		-- comes back consistent rather than half-moved.
		perform public.tdc_resolve_draw(v_f.tournament_id);

		if not p_apply then
			-- Abort the subtransaction. Everything above is undone; the
			-- plpgsql variables survive, which is what makes this a rehearsal
			-- rather than a guess. Same trick as tdc_cascade_draw.
			raise exception 'TDC rehearsal' using errcode = 'TDCDR';
		end if;
	exception
		when sqlstate 'TDCDR' then
			null;
	end;

	return jsonb_build_object(
		'applied', p_apply,
		'side', p_side,
		'was', coalesce(v_out_name, 'nobody'),
		'now', coalesce(v_in_name, 'nobody'),
		'round', v_f.round,
		'position', v_f."position",
		'bracket', v_f.bracket,
		-- Empty objects rather than nulls, so a page can test length without
		-- checking for null first.
		'detached', v_detached,
		'award_cleared', v_cleared,
		-- Other fixtures the incoming entrant is already in. Empty is the
		-- ordinary case; anything with same_round true is a bracket the TD
		-- needs to finish fixing.
		'also_in', v_also,
		'cascade', v_cascade);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_fixture_source(p_fixture_id uuid, p_side text, p_source_type text DEFAULT NULL::text, p_source_ref uuid DEFAULT NULL::uuid, p_apply boolean DEFAULT false, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f         public.tbl_tournament_fixtures%rowtype;
	v_src       public.tbl_tournament_fixtures%rowtype;
	v_was_type  text;
	v_was_ref   uuid;
	v_was_ent   uuid;
	v_was_name  text;
	v_from      text;
	v_to        text;
	v_ent       uuid;
	v_cleared   jsonb := jsonb_build_object();
	v_resolve   jsonb := jsonb_build_object();
	v_removed   boolean := false;
	v_unwound   jsonb;
begin
	if p_side not in ('home', 'away') then
		raise exception 'TDC (Error): a side is home or away, not "%".', p_side;
	end if;

	if p_source_type is not null
		and p_source_type not in ('entrant', 'winner_of', 'loser_of') then
		raise exception 'TDC (Error): a slot is fed by an entrant, a winner_of or a loser_of, not "%".', p_source_type;
	end if;

	if p_source_type is not null and p_source_ref is null then
		raise exception 'TDC (Error): % needs something to point at.', p_source_type;
	end if;

	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;

	if not private.tdc_can_run_tournament(v_f.tournament_id) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;

	v_was_type := case when p_side = 'home' then v_f.home_source_type else v_f.away_source_type end;
	v_was_ref  := case when p_side = 'home' then v_f.home_source_ref  else v_f.away_source_ref  end;
	v_was_ent  := case when p_side = 'home' then v_f.home_entrant_id  else v_f.away_entrant_id  end;

	if v_was_type is not distinct from p_source_type
		and v_was_ref is not distinct from p_source_ref then
		return jsonb_build_object(
			'applied', false,
			'note', 'That slot already comes from there.');
	end if;

	-- Rewiring is locked once the first round is started (UV, 10 Dec). A
	-- slot already fed from there is not a change (above): tdc_move_through
	-- then scores the winner through, which is a result.
	perform private.tdc_draw_must_be_open(v_f.tournament_id);

	-- ─── What it is being pointed at ───
	if p_source_type = 'entrant' then
		if not exists (
			select 1 from public.tbl_tournament_entrants e
			where e.id = p_source_ref and e.tournament_id = v_f.tournament_id
		) then
			raise exception 'TDC (Error): that entrant is not in this tournament.';
		end if;

		select e.display_name into v_to
		from public.tdc_tournament_entrants(v_f.tournament_id) e
		where e.entrant_id = p_source_ref;
		v_ent := p_source_ref;

	elsif p_source_type in ('winner_of', 'loser_of') then
		select * into v_src from private.v_tournament_fixtures where id = p_source_ref;
		if v_src.id is null then
			raise exception 'TDC (Error): fixture % not found.', p_source_ref;
		end if;

		-- Same tournament, or the bracket starts describing somebody else's.
		if v_src.tournament_id <> v_f.tournament_id then
			raise exception 'TDC (Error): that fixture is in a different tournament.';
		end if;

		if v_src.id = v_f.id then
			raise exception 'A fixture cannot be fed by itself.';
		end if;

		if private.tdc_fixture_would_loop(p_fixture_id, p_source_ref) then
			raise exception 'That would make the draw feed itself: % % would have to be decided before it is played.',
				initcap(v_src.bracket), v_src.round;
		end if;

		v_to := case when p_source_type = 'winner_of' then 'Winner of ' else 'Loser of ' end
			|| 'Round ' || v_src.round || ' · Match ' || v_src."position";
		-- Emptied on purpose: the slot is now waiting on a result, and resolve
		-- only fills an empty slot.
		v_ent := null;
	else
		v_to  := 'nobody';
		v_ent := null;
	end if;

	-- ─── What it was ───
	if v_was_type = 'entrant' then
		select e.display_name into v_from
		from public.tdc_tournament_entrants(v_f.tournament_id) e
		where e.entrant_id = v_was_ref;
	elsif v_was_type in ('winner_of', 'loser_of') then
		select case when v_was_type = 'winner_of' then 'Winner of ' else 'Loser of ' end
			|| 'Round ' || s.round || ' · Match ' || s."position"
		into v_from
		from private.v_tournament_fixtures s where s.id = v_was_ref;
	end if;
	v_from := coalesce(v_from, 'nobody');

	if v_was_ent is not null then
		select e.display_name into v_was_name
		from public.tdc_tournament_entrants(v_f.tournament_id) e
		where e.entrant_id = v_was_ent;
	end if;

	begin
		-- A match on it, started or played, no longer refuses (UV, 2 Dec: "I
		-- should be able to re-wire as well"): its result and whatever it moved
		-- on are taken back (as Clear result), then the match is deleted. A
		-- walkover or decision on it goes the same way.
		if v_f.match_id is not null
			or (v_f.advanced_entrant_id is not null and v_f.advance_reason is distinct from 'bye') then
			v_unwound := private.tdc_clear_fixture_forward(p_fixture_id);
			if v_f.match_id is not null then
				update public.tbl_fixtures set match_id = null where id = p_fixture_id;
				perform public.tdc_delete_match(v_f.match_id);
				v_removed := true;
			end if;
		end if;

		update public.tbl_fixtures
		set home_source_type = case when p_side = 'home' then replace(p_source_type, 'entrant', 'entry') else home_source_type end,
			home_source_ref  = case when p_side = 'home' then p_source_ref  else home_source_ref  end,
			home_entry_id  = case when p_side = 'home' then v_ent         else home_entry_id  end,
			away_source_type = case when p_side = 'away' then replace(p_source_type, 'entrant', 'entry') else away_source_type end,
			away_source_ref  = case when p_side = 'away' then p_source_ref  else away_source_ref  end,
			away_entry_id  = case when p_side = 'away' then v_ent         else away_entry_id  end,
			notes            = coalesce(p_reason, notes)
		where id = p_fixture_id;

		-- A bye is "this slot can never be filled, so the other side goes
		-- through". Giving the slot a source makes that untrue, so the award
		-- goes. This is the late-arrivals case: a 16-draw with byes, and two
		-- players turning up to fill them.
		if v_f.advanced_entrant_id is not null
			and v_f.advance_reason = 'bye'
			and p_source_type is not null then

			v_cleared := jsonb_build_object(
				'entrant', (select e.display_name from public.tdc_tournament_entrants(v_f.tournament_id) e
					where e.entrant_id = v_f.advanced_entrant_id),
				'reason', v_f.advance_reason);

			update public.tbl_fixtures
			set advanced_entry_id = null, advance_reason = null
			where id = p_fixture_id;
		end if;

		-- Fill anything newly fillable and start what is ready, so the draw
		-- comes back consistent rather than half-moved.
		v_resolve := public.tdc_resolve_draw(v_f.tournament_id);

		if not p_apply then
			-- Abort the subtransaction. Every database change above is undone;
			-- the plpgsql variables survive, which is what makes this a
			-- rehearsal rather than a guess.
			raise exception 'TDC rehearsal' using errcode = 'TDCDR';
		end if;
	exception
		when sqlstate 'TDCDR' then
			null;
	end;

	return jsonb_build_object(
		'applied', p_apply,
		'side', p_side,
		'bracket', v_f.bracket,
		'round', v_f.round,
		'position', v_f."position",
		'from', v_from,
		'to', coalesce(v_to, 'nobody'),
		-- Who was sitting in that slot and has been turned out of it. Null in
		-- the ordinary case of wiring up an empty slot.
		'displaces', v_was_name,
		'award_cleared', v_cleared,
		-- The match on it deleted, and what its result had moved on.
		'match_removed', v_removed,
		'unwound', v_unwound,
		'resolve', v_resolve);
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

	-- Placing a player is locked once the first round is started (UV, 10
	-- Dec); a walkover is a result, and stands.
	if v_home is distinct from v_f.home_entrant_id or v_away is distinct from v_f.away_entrant_id then
		perform private.tdc_draw_must_be_open(v_f.tournament_id);
	end if;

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

CREATE OR REPLACE FUNCTION private.tdc_redraw_draft(p_tournament_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t public.tbl_tournaments%rowtype;
begin
	if not exists (select 1 from private.v_tournament_fixtures where tournament_id = p_tournament_id)
		or private.tdc_tournament_play_started(p_tournament_id) then
		return;
	end if;
	-- A draft has no match on it (a match is play), so nothing is lost but
	-- the shape and any hand placing. Made again by seed here, with whoever
	-- is confirmed (fewer than two, two a group for groups: no draw): since
	-- 10 Dec no draw makes itself, so private.tdc_follow_entrants, which made
	-- it until then, would leave it gone.
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	perform set_config('tdc.draw_follow', p_tournament_id::text, true);
	if (select count(*) from public.tbl_tournament_entrants e
		where e.tournament_id = p_tournament_id and e.status = 'confirmed')
		>= (case when v_t.format = 'groups_knockout' then 2 * coalesce((v_t.format_options ->> 'groups')::integer, 2) else 2 end) then
		perform public.tdc_generate_draw(p_tournament_id, true, true, true);
	else
		delete from public.tbl_fixtures where stage_id = private.tdc_tournament_stage(p_tournament_id);
	end if;
	perform set_config('tdc.draw_follow', '', true);
end;
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- 4. The format is fixed once the draw is filled
-- ─────────────────────────────────────────────────────────────────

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
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_format_options(p_tournament_id uuid, p_options jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t     public.tbl_tournaments%rowtype;
	v_new   jsonb;
	v_why   text;
	v_gf    public.tbl_tournament_fixtures%rowtype;
	v_reset public.tbl_tournament_fixtures%rowtype;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change its format settings.';
	end if;
	if p_options is null or jsonb_typeof(p_options) <> 'object' then
		raise exception 'The format settings must be an object.';
	end if;

	v_new := jsonb_strip_nulls(v_t.format_options || p_options);
	v_why := private.tdc_format_options_problem(v_new);
	if v_why is not null then
		raise exception '%', v_why;
	end if;
	-- Fixed once the draw is filled (UV, 10 Dec), as the format is: the draw
	-- is cleared first. Sending what is already set changes nothing.
	if v_new is not distinct from jsonb_strip_nulls(v_t.format_options) then
		return v_new;
	end if;
	if exists (select 1 from public.tbl_tournament_fixtures where tournament_id = p_tournament_id) then
		raise exception 'The draw is filled, so the format is fixed. Clear the draw first to change it.';
	end if;
	update public.tbl_stages set format_options = v_new where competition_id = p_tournament_id and position = 1;

	-- A round robin not yet started is made again with its new meetings
	-- (28 Nov), as it is when a player is confirmed.
	if v_t.format in ('round_robin', 'groups_knockout') and (p_options ? 'meetings' or p_options ? 'groups')
		and exists (select 1 from private.v_tournament_fixtures where tournament_id = p_tournament_id)
		and not private.tdc_tournament_play_started(p_tournament_id) then
		perform public.tdc_generate_draw(p_tournament_id, true, true, true);
	end if;

	-- The reset match follows the switch on a double-elimination draw.
	if v_t.format = 'double_elimination' and p_options ? 'grand_final_reset' then
		-- The grand final: the main fixture fed by the losers' side.
		select f.* into v_gf
		from private.v_tournament_fixtures f
		join private.v_tournament_fixtures l on l.id = f.away_source_ref and l.bracket = 'losers'
		where f.tournament_id = p_tournament_id and f.bracket = 'main'
		limit 1;
		if v_gf.id is not null then
			select * into v_reset from private.v_tournament_fixtures
			where tournament_id = p_tournament_id and home_source_ref = v_gf.id
				and home_source_type = 'winner_of' and away_source_type = 'loser_of' and away_source_ref = v_gf.id;
			if coalesce((v_new ->> 'grand_final_reset')::boolean, false) then
				if v_reset.id is null then
					insert into public.tbl_fixtures (
						stage_id, bracket, round, position,
						home_source_type, home_source_ref, away_source_type, away_source_ref)
					values (private.tdc_tournament_stage(p_tournament_id), 'main', v_gf.round + 1, 1, 'winner_of', v_gf.id, 'loser_of', v_gf.id);
				end if;
			elsif v_reset.id is not null then
				if v_reset.match_id is not null then
					raise exception 'The reset match has been started, so it cannot be taken out of the draw.';
				end if;
				delete from public.tbl_fixtures where id = v_reset.id;
			end if;
			perform public.tdc_resolve_draw(p_tournament_id);
		end if;
	end if;
	return v_new;
end;
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- 5. No draw is made by itself
-- ─────────────────────────────────────────────────────────────────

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

	-- No draw is made by itself (UV, 10 Dec; the tournament page, 4 Dec):
	-- the director fills it. A draw that exists still follows as before.
	if not exists (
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
-- 6. Scoring follows the status
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.tdc_can_edit_match(p_match_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select exists (
		select 1
		from public.tbl_matches m
		where m.id = p_match_id
			and (
				-- Either side's player, in a singles match: the side's solo entity.
				exists (
					select 1
					from public.tbl_entities se
					join public.tbl_players p on p.id = se.solo_player_id
					where se.id in (m.home_entity_id, m.away_entity_id)
						and p.user_id = (select auth.uid())
				)
				-- Doubles (20261119124608): every seat of either side, so a
				-- partner can score frame 1 before they are in any frame. The
				-- side is a pair; its seats are its members.
				or exists (
					select 1
					from public.tbl_members s
					join public.tbl_entities pr on pr.id = s.entity_id and pr.kind = 'pair'
					join public.tbl_players p on p.id = s.player_id
					where s.entity_id in (m.home_entity_id, m.away_entity_id)
						and p.user_id = (select auth.uid())
				)
				-- Anyone who actually played a frame. This is what covers a team
				-- match, where the sides are teams and the people are in frames.
				or exists (
					select 1
					from public.tbl_frames f
					join public.tbl_frame_participants fp on fp.frame_id = f.id
					join public.tbl_players p on p.id = fp.player_id
					where f.match_id = m.id
						and p.user_id = (select auth.uid())
				)
				-- Match referee (20261024162559): this match's own referee,
				-- picked from the players, social or competition alike.
				or exists (
					select 1
					from public.tbl_players p
					where p.user_id = (select auth.uid())
						and p.id = m.referee_player_id
				)
				-- Staff at the venue the match is being played at.
				or (
					m.venue_id is not null
					and private.tdc_has_venue_role(m.venue_id, array['owner', 'admin', 'staff'])
				)
				-- Anyone holding a role in a competition this match belongs to:
				-- its director, referee or scorer. Without this a TD who is not
				-- playing and is not venue staff cannot score their own
				-- tournament, which is the whole of principle 8. A league's
				-- fixtures are in the same table, so this covers a league
				-- director who is not playing on their own league night too.
				or exists (
					select 1
					from public.tbl_fixtures x
					join public.tbl_stages st on st.id = x.stage_id
					join public.tbl_competition_roles r on r.competition_id = st.competition_id
					join public.tbl_players p on p.id = r.player_id
					where x.match_id = m.id
						and p.user_id = (select auth.uid())
				)
				-- And either team's captain, who runs the night from beside
				-- the table whether or not they are in a frame themselves.
				or exists (
					select 1
					from public.tbl_members e
					join public.tbl_entities tm on tm.id = e.entity_id and tm.kind = 'team'
					join public.tbl_players p on p.id = e.player_id
					where e.entity_id in (m.home_entity_id, m.away_entity_id)
						and e.is_captain and e.status = 'active'
						and p.user_id = (select auth.uid())
				)
				-- An account linked to either side's tournament entrant
				-- (20261202, entrant scorers): the players of a scotch doubles
				-- team entered as one walk-in record, who score for it. A
				-- stop-gap until the competitions redesign
				-- (docs/design/competitions.md) gives tournaments real teams.
				-- An entry has its entrant's id; the scorers are not mirrored
				-- (nothing but a data migration writes them).
				or exists (
					select 1
					from public.tbl_fixtures x
					join public.tbl_tournament_entrant_scorers sc
						on sc.entrant_id in (x.home_entry_id, x.away_entry_id)
					join public.tbl_players p on p.id = sc.player_id
					where x.match_id = m.id
						and p.user_id = (select auth.uid())
				)
				-- The site owner, on every match, social ones too (24 Nov).
				or private.tdc_is_site_owner()
			)
	)
	-- And, in a competition, they must also be senior enough for the way this
	-- tournament has chosen to have its scores entered.
	and private.tdc_meets_score_entry_mode(p_match_id)
	-- And the tournament's status must let it be scored (UV, 10 Dec):
	-- players, referees and scorers only while Running, whoever runs it from
	-- Ready to start, nobody once Finished.
	and private.tdc_tournament_lets_score(p_match_id);
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_can_override_match(p_match_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select exists (
		select 1 from public.tbl_fixtures x
		join public.tbl_stages st on st.id = x.stage_id
		where x.match_id = p_match_id
			and ((private.tdc_is_tournament(st.competition_id)
					and private.tdc_can_run_tournament(st.competition_id))
				-- A league night's match (7 Dec): whoever runs the league
				or (private.tdc_is_league_season(st.competition_id)
					and coalesce(private.tdc_can_run_league(st.competition_id), false)))
	)
	-- Nobody once the tournament is Finished or Cancelled (UV, 10 Dec).
	and private.tdc_tournament_lets_score(p_match_id);
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_score_entry_note(p_match_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_rules jsonb;
	v_mode  text;
begin
	if private.tdc_match_competition(p_match_id) is null then
		return null;
	end if;
	-- Held back by the tournament's status (UV, 10 Dec): said to the match's
	-- players, before the way scores are entered.
	if not private.tdc_tournament_lets_score(p_match_id)
		and private.tdc_me() = any (private.tdc_match_side_players(p_match_id, 'home') || private.tdc_match_side_players(p_match_id, 'away')) then
		return case when private.tdc_tournament_status(private.tdc_match_competition(p_match_id)) in ('complete', 'cancelled')
			then 'This tournament is finished, so its scores are locked.'
			else 'Scores open once the tournament is running.' end;
	end if;
	if private.tdc_meets_score_entry_mode(p_match_id) then
		return null;
	end if;

	select rules into v_rules from public.tbl_matches where id = p_match_id;
	v_mode := coalesce(v_rules->>'score_entry_mode', 'players');

	return case v_mode
		when 'td_only' then 'Only the tournament director enters scores in this tournament.'
		when 'referee' then 'Only a referee or the tournament director enters scores in this tournament.'
		when 'scorer'  then 'Only a scorer, a referee or the tournament director enters scores in this tournament.'
		else null
	end;
end;
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- 7. "Your match is ready" only while Running
-- ─────────────────────────────────────────────────────────────────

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
		-- Only while Running (UV, 10 Dec): a status held by hand at anything
		-- else tells them when it becomes Running (tdc_update_tournament).
		if private.tdc_tournament_status(v_f.tournament_id) is distinct from 'in_progress' then
			return v_id;
		end if;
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

-- ─────────────────────────────────────────────────────────────────
-- 8. Entries only while Open for entries
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tdc_enter_tournament(p_tournament_id uuid, p_status text DEFAULT 'interested'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t     public.tbl_tournaments%rowtype;
	v_me    uuid;
	v_count integer;
	v_id    uuid;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if v_t.entry_mode = 'td_only' then
		raise exception 'This tournament is filled by whoever is running it. Ask them to add you.';
	end if;

	if not private.tdc_is_verified_account() then
		raise exception 'Confirm your email address before entering a tournament.';
	end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): no player profile for this account.';
	end if;

	if p_status not in ('interested', 'confirmed') then
		raise exception 'TDC (Error): an entry is either interested or confirmed.';
	end if;
	if p_status = 'confirmed' and v_t.entry_mode <> 'self_confirm' then
		raise exception 'Whoever is running this tournament confirms entries. You can put yourself down as interested.';
	end if;

	-- A tournament that has started is not taking entries. The TD can still
	-- add somebody by hand — this is the self-entry door, not theirs. Started
	-- means a match started, not a draw made (UV, 28 Nov: the draw makes itself).
	if private.tdc_tournament_play_started(p_tournament_id) then
		raise exception 'This tournament has already started.';
	end if;

	-- Only while Open for entries (UV, 10 Dec): from Ready to start the
	-- director adds anybody else.
	if private.tdc_tournament_status(p_tournament_id) is distinct from 'open' then
		raise exception 'This tournament is not taking entries.';
	end if;

	-- Withdrawn entrants do not take up a place, exactly as in tdc_add_entrant.
	select count(*) into v_count
	from private.v_tournament_entrants
	where tournament_id = p_tournament_id and status <> 'withdrawn'
		and player_id <> v_me;

	if v_t.max_entrants is not null and v_count >= v_t.max_entrants then
		raise exception 'This tournament is full (% of %).', v_count, v_t.max_entrants;
	end if;

	-- Pressing "interested" again must not undo a confirmation the TD has
	-- already given — which is what it would do if this simply took the new
	-- value. Withdrawing and coming back is the case this has to allow, so the
	-- rule is that entering never lowers you: it raises you to confirmed where
	-- the mode permits that, and otherwise brings a withdrawal back to
	-- interested.
	insert into public.tbl_entries (added_by, competition_id, entity_id, status)
	values ((select auth.uid()), p_tournament_id, private.tdc_side_entity_of(v_me), p_status)
	on conflict (competition_id, entity_id) do update
		set status = case
			when excluded.status = 'confirmed' then 'confirmed'
			when public.tbl_entries.status = 'confirmed' then 'confirmed'
			else excluded.status
		end
	returning id into v_id;

	return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_my_entry(p_tournament_id uuid)
 RETURNS TABLE(entrant_id uuid, status text, paid boolean, entry_mode text, may_enter boolean, may_confirm boolean, why_not text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t    public.tbl_competitions%rowtype;
	v_mode text;
	v_me   uuid;
	v_e    public.tbl_entries%rowtype;
	v_open boolean;
	v_started boolean;
begin
	select * into v_t from public.tbl_competitions where id = p_tournament_id;
	if v_t.id is null or not private.tdc_is_tournament(v_t.id) then return; end if;
	-- Today's word for "director only".
	v_mode := case v_t.entry_mode when 'director_only' then 'td_only' else v_t.entry_mode end;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is not null then
		select e.* into v_e from public.tbl_entries e
		join public.tbl_entities so on so.id = e.entity_id
		where e.competition_id = p_tournament_id and so.solo_player_id = v_me;
	end if;

	-- Taking entries only while Open for entries (UV, 10 Dec), and never
	-- once a match is started.
	v_started := private.tdc_tournament_play_started(p_tournament_id);
	v_open := not v_started and private.tdc_tournament_status(p_tournament_id) is not distinct from 'open';

	entrant_id  := v_e.id;
	status      := v_e.status;
	paid        := v_e.paid_at is not null;
	entry_mode  := v_mode;
	may_enter   := v_mode <> 'td_only' and v_open
		and v_me is not null and private.tdc_is_verified_account();
	may_confirm := may_enter and v_mode = 'self_confirm';
	why_not := case
		when v_mode = 'td_only' then 'Whoever is running this tournament adds the entrants.'
		when v_started then 'This tournament has already started.'
		when not v_open then 'This tournament is not taking entries.'
		when v_me is null then 'Sign in to enter.'
		when not private.tdc_is_verified_account() then 'Confirm your email address to enter.'
	end;
	return next;
end;
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- 10. Lists: Ready ranks with Open
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tdc_home_cards()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if (select auth.uid()) is null then
		return jsonb_build_object(
			'signed_in', false,
			'leagues', coalesce((
				select jsonb_agg(x.j order by x.rank, x.starts_on desc nulls last, x.name)
				from (
					select jsonb_build_object(
						'league_season_id', s.id,
						'name', l.name,
						'picture_path', l.picture_path,
						'status', private.tdc_season_status(s.status)
					) as j,
					case private.tdc_season_status(s.status) when 'running' then 0 when 'taking_entries' then 1
						when 'on_break' then 2 else 3 end as rank,
					s.starts_on, l.name
					from public.tbl_competitions s
					join public.tbl_series l on l.id = s.series_id and l.called = 'league'
					where s.is_listed
					order by rank, s.starts_on desc nulls last, l.name
					limit 6
				) x
			), '[]'::jsonb),
			'tournaments', coalesce((
				select jsonb_agg(x.j order by x.rank, x.starts_at desc nulls last, x.name)
				from (
					select jsonb_build_object(
						'id', t.id,
						'name', t.name,
						'status', st.status,
						'poster_open', true
					) as j,
					case st.status when 'in_progress' then 0 when 'open' then 1 when 'ready' then 1
						when 'draft' then 2 else 3 end as rank,
					sg.starts_at, t.name
					from public.tbl_competitions t
					join public.tbl_series ts on ts.id = t.series_id and ts.called = 'tournament'
					left join public.tbl_stages sg on sg.competition_id = t.id and sg.position = 1
					cross join lateral (select private.tdc_tournament_status(t.id) as status) st
					where t.is_listed
						and exists (select 1 from public.tbl_posters p
							where p.competition_id = t.id and p.is_public)
					order by rank, sg.starts_at desc nulls last, t.name
					limit 6
				) x
			), '[]'::jsonb),
			'matches', '[]'::jsonb,
			'live', '[]'::jsonb
		);
	end if;

	return jsonb_build_object(
		'signed_in', true,
		'leagues', coalesce((
			select jsonb_agg(x.j order by x.rank, x.starts_on desc nulls last, x.name)
			from (
				select jsonb_build_object(
					'league_season_id', m.league_season_id,
					'name', m.league_name,
					'picture_path', l.picture_path,
					'status', m.status,
					'i_run_it', m.i_run_it
				) as j,
				case m.status when 'running' then 0 when 'taking_entries' then 1
					when 'on_break' then 2 else 3 end as rank,
				m.starts_on, m.league_name as name
				from public.tdc_my_leagues(200) m
				join public.tbl_competitions s on s.id = m.league_season_id
				join public.tbl_series l on l.id = s.series_id
				order by rank, m.starts_on desc nulls last, m.league_name
				limit 6
			) x
		), '[]'::jsonb),
		'tournaments', coalesce((
			select jsonb_agg(x.j order by x.rank, x.starts_at desc nulls last, x.name)
			from (
				select jsonb_build_object(
					'id', t.id,
					'name', t.name,
					'status', t.status,
					'poster_open', t.poster_open
				) as j,
				case t.status when 'in_progress' then 0 when 'open' then 1 when 'ready' then 1
					when 'draft' then 2 else 3 end as rank,
				t.starts_at, t.name
				from public.tdc_my_tournaments(200) t
				order by rank, t.starts_at desc nulls last, t.name
				limit 6
			) x
		), '[]'::jsonb),
		'matches', coalesce((
			select jsonb_agg(x.j order by x.rank, x.played_at desc)
			from (
				select jsonb_build_object(
					'id', mm.id,
					'status', mm.status,
					'card_state', mm.card_state ->> 'state',
					'team_match', mm.team_match,
					'opponent', mm.opponent,
					'opponent_kind', k.kind,
					'opponent_picture', case when k.kind = 'team' then ot.picture_path else op.avatar_path end,
					'my_frames', mm.my_frames,
					'their_frames', mm.their_frames,
					'played_at', mm.played_at,
					-- What kind of match, for its badge (UV, 16 Nov; migration home_cards_match_kind)
					'kind', case
						when private.tdc_league_season_of_match(mm.id) is not null then 'league'
						when private.tdc_match_competition(mm.id) is not null then 'tournament'
						else 'social'
					end
				) as j,
				case when mm.status = 'in_progress' then 0 else 1 end as rank,
				mm.played_at
				from public.tdc_my_matches(200) mm
				join public.tbl_matches m on m.id = mm.id
				cross join lateral (select case when mm.my_side = 'home' then m.away_side_kind
					else m.home_side_kind end as kind) k
				left join public.tbl_players op
					on op.id = case when mm.my_side = 'home' then m.away_player_id else m.home_player_id end
				left join lateral private.tdc_team_of(
					case when mm.my_side = 'home' then m.away_team_id else m.home_team_id end) ot on true
				where not mm.refereeing
				order by rank, mm.played_at desc
				limit 5
			) x
		), '[]'::jsonb),
		-- The live match card (UV, 18 Nov): one function, shared with the league page
		-- (migration my_live_matches)
		'live', public.tdc_my_live_matches(null)
	);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_my_active()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with me as (
		select id from public.tbl_players where user_id = (select auth.uid())
	),
	active as (
		select m.* from public.tbl_matches m
		where m.status in ('scheduled', 'in_progress')
			-- A team night only while it is on the schedule (UV, 18 Nov).
			and (not (m.home_side_kind = 'team' and m.away_side_kind = 'team')
				or private.tdc_league_season_of_match(m.id) is not null)
	),
	mine as (
		select a.id as match_id,
			case when a.home_player_id = (select id from me) then 'home' else 'away' end as side
		from active a
		where (select id from me) in (a.home_player_id, a.away_player_id)
		-- Doubles (20261119124608): any seat, before a frame is played too.
		union
		select a.id, case s.entity_id when a.home_entity_id then 'home' else 'away' end
		from public.tbl_members s
		join public.tbl_entities pr on pr.id = s.entity_id and pr.kind = 'pair' and not pr.saved
		join active a on s.entity_id in (a.home_entity_id, a.away_entity_id)
		where s.player_id = (select id from me)
		union
		select a.id, fp.side
		from public.tbl_frame_participants fp
		join public.tbl_frames f on f.id = fp.frame_id
		join active a on a.id = f.match_id
		where fp.player_id = (select id from me)
		union
		select a.id, q.side
		from public.tbl_league_match_squad q
		join active a on a.id = q.match_id
		where q.player_id = (select id from me)
		union
		select a.id, case when e.team_id = a.home_team_id then 'home' else 'away' end
		from private.tdc_league_entrant((select id from me)) e
		join active a on e.team_id in (a.home_team_id, a.away_team_id)
		where e.status = 'active'
		union
		select a.id, 'ref'
		from active a
		where a.referee_player_id = (select id from me)
	),
	one_side as (
		-- As tdc_my_matches: a referee reads the score home first.
		select match_id,
			case when min(side) = 'ref' then 'home' else min(side) end as side,
			min(side) = 'ref' as refereeing
		from mine group by match_id
	),
	base as (
		select m.*, s.side, s.refereeing,
			m.home_side_kind = 'team' and m.away_side_kind = 'team' as team_match,
			coalesce(m.started_at, m.scheduled_at, m.created_at) as played_at,
			private.tdc_card_state(m.id) as card,
			case when m.home_side_kind = 'team' and m.away_side_kind = 'team'
				then private.tdc_league_match_side(m.id) end as captain_side,
			case when m.home_side_kind = 'team' and m.away_side_kind = 'team'
				then private.tdc_can_run_league(private.tdc_league_season_of_match(m.id))
				else false end as director
		from one_side s
		join public.tbl_matches m on m.id = s.match_id
	),
	flagged as (
		select r.*,
			coalesce(r.captain_side is not null and not exists (
				select 1 from public.tbl_league_match_sides ms
				where ms.match_id = r.id and ms.side = r.captain_side and ms.locked_at is not null
			), false) as set_lineup
		from base r
	),
	needs as (
		select f.*,
			case
				when f.team_match then
					f.set_lineup
					or coalesce(f.card->>'state' = 'awaiting'
						and (f.director or f.card->>'waiting_on' in (f.captain_side, 'both')), false)
				else
					coalesce(not f.refereeing
						and f.card->>'state' = 'awaiting'
						and (f.card->>'submitted_by')::uuid is distinct from (select id from me)
						-- Doubles (20261119124608): nor my partner; the other side answers.
						and private.tdc_side_of_player(f.id, (f.card->>'submitted_by')::uuid) is distinct from f.side, false)
			end as needs_me
		from flagged f
	)
	select jsonb_build_object(
		'matches', coalesce((
			select jsonb_agg(jsonb_build_object(
				'id', n.id,
				'status', n.status,
				'team_match', n.team_match,
				'opponent', case
					-- Doubles (20261119124608): "Alice & Bob" in place of seat 1's name.
					when n.refereeing then
						(case when n.home_side_kind = 'team' then coalesce(ht.name, 'Team') else coalesce(private.tdc_doubles_side_name(n.id, 'home'), hp.display_name, 'TDC (Error)') end)
						|| ' : '
						|| (case when n.away_side_kind = 'team' then coalesce(awt.name, 'Team') else coalesce(private.tdc_doubles_side_name(n.id, 'away'), ap.display_name, 'TDC (Error)') end)
					when n.side = 'home' then
						case when n.away_side_kind = 'team' then coalesce(awt.name, 'Team') else coalesce(private.tdc_doubles_side_name(n.id, 'away'), ap.display_name, 'TDC (Error)') end
					else
						case when n.home_side_kind = 'team' then coalesce(ht.name, 'Team') else coalesce(private.tdc_doubles_side_name(n.id, 'home'), hp.display_name, 'TDC (Error)') end
				end,
				'my_frames', (select case when n.side = 'home' then ms.home_score else ms.away_score end from private.tdc_match_score(n.id) ms),
				'their_frames', (select case when n.side = 'home' then ms.away_score else ms.home_score end from private.tdc_match_score(n.id) ms),
				'played_at', n.played_at,
				'win_condition', n.rules->>'win_condition_type',
				'target', (n.rules->>'win_condition_target')::integer,
				'card_state', n.card->>'state',
				'needs_me', n.needs_me,
				'set_lineup', n.set_lineup,
				'refereeing', n.refereeing
			)
			-- Needs you first, then what is being played, newest first, then
			-- what is to come, soonest first.
			order by n.needs_me desc, n.status = 'in_progress' desc,
				case when n.status = 'in_progress' then n.played_at end desc,
				n.played_at asc)
			from needs n
			left join public.tbl_players hp on hp.id = n.home_player_id
			left join public.tbl_players ap on ap.id = n.away_player_id
			left join lateral private.tdc_team_of(n.home_team_id) ht on true
			left join lateral private.tdc_team_of(n.away_team_id) awt on true
		), '[]'::jsonb),
		'leagues', coalesce((
			select jsonb_agg(jsonb_build_object(
				'league_season_id', l.league_season_id,
				'league_name', l.league_name,
				'season_name', l.season_name,
				'status', l.status,
				'i_run_it', l.i_run_it,
				'my_team_name', l.my_team_name,
				'i_captain', l.i_captain,
				'team_size', l.team_size,
				'my_status', l.my_status,
				'confirmed_at', l.confirmed_at
			) order by l.ordinality)
			from public.tdc_my_leagues(200) with ordinality as l
			where l.status <> 'finished'
				and (l.i_run_it or l.my_status is distinct from 'withdrawn')
		), '[]'::jsonb),
		'tournaments', coalesce((
			select jsonb_agg(jsonb_build_object(
				'id', t.id,
				'name', t.name,
				'status', t.status,
				'starts_at', t.starts_at,
				'entrants', t.entrants,
				'i_run_it', t.i_run_it,
				'poster_open', t.poster_open
			) order by t.ordinality)
			from public.tdc_my_tournaments(200) with ordinality as t
			where t.status in ('draft', 'open', 'ready', 'in_progress')
				and (t.i_run_it or exists (
					select 1 from public.tbl_entries e
					join public.tbl_entities x on x.id = e.entity_id
					where e.competition_id = t.id
						and coalesce(x.solo_player_id, x.id) = (select id from me)
						and e.status <> 'withdrawn'
				))
		), '[]'::jsonb)
	);
$function$
;

-- ─────────────────────────────────────────────────────────────────
-- 9. Clear to start
-- ─────────────────────────────────────────────────────────────────

-- The draw back as it was when the first round was started (UV, 10 Dec:
-- "only reset to start with draw as it was"). Every match comes off the
-- draw: one nothing was played in is deleted, recorded as a walkover's empty
-- match is (tdc_set_fixture); one with frames or a score is kept, off the
-- draw, as Clear the draw keeps it. Every walkover, withdrawal and decision
-- goes, and every place a result filled is emptied; a first-round bye stays,
-- and the byes it leads to come back through tdc_resolve_draw. A table
-- format's knockout and a Swiss tournament's later rounds were made from
-- results, so they go too. Nothing is started, and the status is left as it
-- is (Automatic reads Ready to start again). Returns what it did.
create function public.tdc_reset_draw(p_tournament_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_t       public.tbl_tournaments%rowtype;
	v_stage   uuid;
	v_me      uuid;
	v_m       record;
	v_deleted integer := 0;
	v_kept    integer := 0;
	v_awards  integer := 0;
	v_places  integer := 0;
	v_removed integer := 0;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can clear its draw.';
	end if;

	v_stage := private.tdc_tournament_stage(p_tournament_id);
	if not exists (select 1 from public.tbl_fixtures where stage_id = v_stage) then
		raise exception 'There is no draw to clear.';
	end if;
	if not private.tdc_tournament_play_started(p_tournament_id) then
		raise exception 'Nothing has started yet, so the draw is as it was at the start.';
	end if;

	-- One at a time: two directors pressing it together clear it once.
	perform 1 from public.tbl_competitions where id = p_tournament_id for update;
	perform 1 from public.tbl_fixtures where stage_id = v_stage for update;

	-- Who is deleting, for the record: whoever pressed it, or the
	-- tournament's first director when nobody is signed in (a migration).
	v_me := private.tdc_me();
	if v_me is null then
		select r.player_id into v_me from public.tbl_competition_roles r
		where r.tournament_id = p_tournament_id and r.role = 'director'
		order by r.created_at limit 1;
	end if;

	-- 1. Every match off the draw.
	for v_m in
		select f.id as fixture_id, m.id, m.home_player_id, m.away_player_id,
			hp.display_name as home_name, ap.display_name as away_name,
			(exists (select 1 from public.tbl_frames fr where fr.match_id = m.id)
				or exists (select 1 from public.tbl_match_result_override o where o.match_id = m.id)) as played
		from public.tbl_fixtures f
		join public.tbl_matches m on m.id = f.match_id
		left join public.tbl_players hp on hp.id = m.home_player_id
		left join public.tbl_players ap on ap.id = m.away_player_id
		where f.stage_id = v_stage
	loop
		update public.tbl_fixtures set match_id = null where id = v_m.fixture_id;
		if v_m.played then
			v_kept := v_kept + 1;
		else
			insert into public.tbl_deleted_matches (match_id, deleted_by, home_player_id, away_player_id,
				home_entity_id, away_entity_id, summary)
			values (v_m.id, v_me, v_m.home_player_id, v_m.away_player_id,
				private.tdc_side_entity_of(v_m.home_player_id), private.tdc_side_entity_of(v_m.away_player_id),
				coalesce(v_m.home_name, 'Home') || ' 0 – ' || coalesce(v_m.away_name, 'Away')
					|| ' 0, 0 frames (the draw cleared to start)')
			on conflict (match_id) do nothing;
			perform set_config('tdc.card_unlock', 'on', true);
			delete from public.tbl_matches where id = v_m.id;
			perform set_config('tdc.card_unlock', 'off', true);
			v_deleted := v_deleted + 1;
		end if;
	end loop;

	-- 2. What results made: a table format's knockout, a Swiss tournament's
	--    rounds after the first.
	delete from public.tbl_fixtures f
	where f.stage_id = v_stage
		and ((v_t.format in ('round_robin', 'groups_knockout') and f.bracket <> 'group')
			or (v_t.format = 'swiss' and (f.bracket <> 'group' or f.round > 1)));
	get diagnostics v_removed = row_count;

	-- 3. Every award but a first-round bye (two places the draw filled, one
	--    of them empty).
	update public.tbl_fixtures f
	set advanced_entry_id = null, advance_reason = null
	where f.stage_id = v_stage and f.advance_reason is not null
		and (f.advance_reason <> 'bye'
			or f.home_source_type in ('winner_of', 'loser_of')
			or f.away_source_type in ('winner_of', 'loser_of'));
	get diagnostics v_awards = row_count;

	-- 4. Every place a result filled, emptied for results to fill again.
	update public.tbl_fixtures f
	set home_entry_id = case when f.home_source_type in ('winner_of', 'loser_of') then null else f.home_entry_id end,
		away_entry_id = case when f.away_source_type in ('winner_of', 'loser_of') then null else f.away_entry_id end
	where f.stage_id = v_stage
		and ((f.home_source_type in ('winner_of', 'loser_of') and f.home_entry_id is not null)
			or (f.away_source_type in ('winner_of', 'loser_of') and f.away_entry_id is not null));
	get diagnostics v_places = row_count;

	-- 5. The byes carried forward again, as the draw was made.
	perform public.tdc_resolve_draw(p_tournament_id);

	return jsonb_build_object('matches_deleted', v_deleted, 'matches_kept', v_kept,
		'awards_cleared', v_awards, 'places_emptied', v_places, 'fixtures_removed', v_removed);
end;
$$;
revoke execute on function public.tdc_reset_draw(uuid) from public, anon;
grant execute on function public.tdc_reset_draw(uuid) to authenticated;
