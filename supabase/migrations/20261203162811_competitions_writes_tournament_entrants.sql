-- Competitions redesign, step 4, stage 3, the writes: row 4, first part, the
-- tournament entrants (competitions-functions.md, stage 3 table, row 4;
-- STATUS-detail RD1). The table moves as the rows before it did
-- (20261203144721 gives the method): every writer onto the new table, names
-- and arguments kept; the old → new trigger dropped; a trigger on the new
-- table copying every write back for what still reads the old one.
--
--   tbl_tournament_entrants → tbl_entries, same id, the entry of the player's
--   own entity (or of a moved pair record's pair, as the move made it).
--   Writers: tdc_add_entrant, tdc_add_walk_in_entrants, tdc_enter_tournament,
--   tdc_withdraw_from_tournament, tdc_set_entrant, tdc_remove_entrant,
--   tdc_set_seeds and tdc_generate_draw's seeding. private.tdc_merge_players
--   already writes both (step 2) and stays until step 7. Each writer reads the
--   entrants through private.v_tournament_entrants (the new rows in the old
--   row's shape); the tournament it checks is still read from tbl_tournaments,
--   the record until row 5. The draw following its entrants
--   (private.tdc_entrants_follow_draw) moves to statement triggers on
--   tbl_entries, for a tournament's entries only.
--
-- Claude's, detail (3 Dec):
--   - an entrant's notes are not carried (A29: none on 3 Dec, no page writes
--     or shows them): tdc_set_entrant refuses any, and the copy back leaves
--     the old row's own.
--   - other functions that read tbl_tournament_entrants (the draw's writers,
--     the scorers, the merge) read the copy back, which is current after
--     every statement; they move with their own rewrite (design §10).

create view private.v_tournament_entrants as
	select en.id, en.created_at, en.added_by, en.competition_id as tournament_id,
		coalesce(e.solo_player_id, e.id) as player_id, en.status, en.paid_at, en.seed, null::text as notes
	from public.tbl_entries en
	join public.tbl_entities e on e.id = en.entity_id
	join public.tbl_competitions c on c.id = en.competition_id
	join public.tbl_series s on s.id = c.series_id and s.called = 'tournament';

revoke all on private.v_tournament_entrants from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────
-- The writers
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tdc_add_entrant(p_tournament_id uuid, p_player_id uuid, p_status text DEFAULT 'interested'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t     public.tbl_tournaments%rowtype;
	v_count integer;
	v_id    uuid;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can add entrants.';
	end if;

	if not exists (select 1 from public.tbl_players where id = p_player_id) then
		raise exception 'TDC (Error): no player with id %.', p_player_id;
	end if;

	-- Withdrawn entrants do not take up a place.
	select count(*) into v_count
	from private.v_tournament_entrants
	where tournament_id = p_tournament_id and status <> 'withdrawn';

	if v_t.max_entrants is not null and v_count >= v_t.max_entrants then
		raise exception 'This tournament is full (% of %).', v_count, v_t.max_entrants;
	end if;

	insert into public.tbl_entries (added_by, competition_id, entity_id, status)
	values ((select auth.uid()), p_tournament_id, private.tdc_side_entity_of(p_player_id), p_status)
	on conflict (competition_id, entity_id) do update
		set status = excluded.status
	returning id into v_id;

	-- Tell them they are in. Added 20261022100000. Nothing is told to the
	-- person doing it, so a TD entering themselves gets nothing.
	perform private.tdc_notify(
		p_player_id, 'tournament',
		case when p_status = 'confirmed' then 'confirmed' else 'entered' end,
		case when p_status = 'confirmed'
			then 'You are confirmed for ' || v_t.name
			else 'You have been entered in ' || v_t.name end,
		case when p_status = 'confirmed'
			then 'Whoever is running it has confirmed your place.'
			else 'Whoever is running it added you. They will confirm places nearer the time.' end,
		'/tournaments/bracket/?t=' || p_tournament_id,
		null, p_tournament_id, private.tdc_me());

	return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_add_walk_in_entrants(p_tournament_id uuid, p_names text[])
 RETURNS TABLE(name text, player_id uuid, skipped text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t     public.tbl_tournaments%rowtype;
	v_name  text;
	v_seen  text[] := '{}';
	v_count integer;
	v_id    uuid;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can add entrants.';
	end if;

	if p_names is null or coalesce(array_length(p_names, 1), 0) = 0 then
		raise exception 'Please enter at least one name.';
	end if;
	if array_length(p_names, 1) > 256 then
		raise exception 'That is more than 256 names. Add them in smaller lists.';
	end if;

	foreach v_name in array p_names loop
		-- Letters only, made neat: "4 UV420" is UV, "1. jo  smith 🎱" is Jo Smith.
		v_name := regexp_replace(replace(coalesce(v_name, ''), '’', ''''), '[^[:alpha:][:space:]''-]', ' ', 'g');
		select coalesce(string_agg(upper(left(x.w, 1)) || substr(x.w, 2), ' ' order by x.ord), '')
		into v_name
		from (
			select regexp_replace(t.w, '^[''-]+|[''-]+$', '', 'g') as w, t.ord
			from unnest(regexp_split_to_array(trim(v_name), '\s+')) with ordinality as t(w, ord)
		) x
		where x.w <> '';
		continue when v_name = '';

		-- The same name twice in one list is one person.
		continue when lower(v_name) = any (v_seen);
		v_seen := v_seen || lower(v_name);

		name := v_name;
		player_id := null;
		skipped := null;

		if char_length(v_name) > 100 then
			skipped := 'longer than 100 characters';
		elsif exists (
			select 1 from private.v_tournament_entrants e
			join public.tbl_players p on p.id = e.player_id
			where e.tournament_id = p_tournament_id and lower(p.display_name) = lower(v_name)
		) then
			skipped := 'already entered';
		else
			-- Withdrawn entrants do not take up a place (as tdc_add_entrant).
			select count(*) into v_count
			from private.v_tournament_entrants
			where tournament_id = p_tournament_id and status <> 'withdrawn';

			if v_t.max_entrants is not null and v_count >= v_t.max_entrants then
				skipped := 'the tournament is full';
			end if;
		end if;

		if skipped is null then
			insert into public.tbl_players (display_name, player_type, created_by)
			values (v_name, 'walk_in', (select auth.uid()))
			returning id into v_id;

			insert into public.tbl_entries (added_by, competition_id, entity_id, status)
			values ((select auth.uid()), p_tournament_id, private.tdc_side_entity_of(v_id), 'confirmed');

			-- No notification: a walk-in has no account to tell (private.tdc_notify).
			player_id := v_id;
		end if;

		return next;
	end loop;
end;
$function$
;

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

CREATE OR REPLACE FUNCTION public.tdc_remove_entrant(p_entrant_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_tournament uuid;
begin
	select tournament_id into v_tournament
	from private.v_tournament_entrants where id = p_entrant_id;

	if v_tournament is null then
		raise exception 'TDC (Error): entrant % not found.', p_entrant_id;
	end if;

	if not private.tdc_can_run_tournament(v_tournament) then
		raise exception 'Only the people running this tournament can remove entrants.';
	end if;

	-- Played, or awarded a fixture: deleting would blank the bracket's
	-- history, so they are withdrawn and kept (B6, 27 Nov).
	if exists (
		select 1 from private.v_tournament_fixtures f
		where f.tournament_id = v_tournament
			and (
				(f.match_id is not null and p_entrant_id in (f.home_entrant_id, f.away_entrant_id))
				or f.advanced_entrant_id = p_entrant_id
			)
	) then
		update public.tbl_entries set status = 'withdrawn' where id = p_entrant_id;
		return 'withdrawn';
	end if;

	delete from public.tbl_entries where id = p_entrant_id;
	return 'removed';
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_entrant(p_entrant_id uuid, p_status text DEFAULT NULL::text, p_paid boolean DEFAULT NULL::boolean, p_seed integer DEFAULT NULL::integer, p_clear_seed boolean DEFAULT false, p_notes text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_tournament uuid;
	v_confirms   boolean;
	v_was        text;
	v_who        uuid;
	v_now        text;
	v_name       text;
begin
	select tournament_id into v_tournament
	from private.v_tournament_entrants where id = p_entrant_id;

	if v_tournament is null then
		raise exception 'TDC (Error): entrant % not found.', p_entrant_id;
	end if;

	if not private.tdc_can_run_tournament(v_tournament) then
		raise exception 'Only the people running this tournament can change entrants.';
	end if;

	select paid_confirms into v_confirms from public.tbl_tournaments where id = v_tournament;

	-- What it was, so that confirming is only announced when it changes.
	-- Without this, a TD ticking "paid" twice would send two messages.
	select status, player_id into v_was, v_who
	from private.v_tournament_entrants where id = p_entrant_id;

	-- Notes are not carried (A29): nothing shows them, and no page sends any.
	if nullif(trim(p_notes), '') is not null then
		raise exception 'TDC (Error): an entrant''s notes are no longer kept.';
	end if;

	update public.tbl_entries
	set status  = case
			-- Marking somebody paid confirms them, where the TD has said that
			-- is their criterion. An explicit status still wins: a TD saying
			-- "paid, but withdrawn" means it.
			when p_status is not null then p_status
			when v_confirms and p_paid then 'confirmed'
			else status
		end,
		paid_at = case
			when p_paid is null then paid_at
			when p_paid then coalesce(paid_at, now())
			else null
		end,
		seed    = case when p_clear_seed then null else coalesce(p_seed, seed) end
	where id = p_entrant_id;

	-- Confirmed, and was not before. Added 20261022100000. Only this
	-- transition is worth a message: being moved back to interested, or
	-- having a seed changed, is the TD's housekeeping.
	select status into v_now from private.v_tournament_entrants where id = p_entrant_id;

	if v_now = 'confirmed' and v_was is distinct from 'confirmed' then
		select name into v_name from public.tbl_tournaments where id = v_tournament;
		perform private.tdc_notify(
			v_who, 'tournament', 'confirmed',
			'You are confirmed for ' || v_name,
			'Your place is confirmed.',
			'/tournaments/bracket/?t=' || v_tournament,
			null, v_tournament, private.tdc_me());
	end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_seeds(p_tournament_id uuid, p_order uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_n integer;
begin
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can seed it.';
	end if;

	if p_order is null or array_length(p_order, 1) is null then
		update public.tbl_entries set seed = null where competition_id = p_tournament_id;
		perform private.tdc_redraw_draft(p_tournament_id);
		return 0;
	end if;

	if exists (
		select 1 from unnest(p_order) e(id)
		where not exists (
			select 1 from private.v_tournament_entrants t
			where t.id = e.id and t.tournament_id = p_tournament_id
		)
	) then
		raise exception 'TDC (Error): that seeding list names an entrant who is not in this tournament.';
	end if;

	-- Everyone not named loses their seed, so the list is the whole order
	-- rather than a patch on top of an older one.
	update public.tbl_entries set seed = null where competition_id = p_tournament_id;

	with ordered as (
		select id, ord from unnest(p_order) with ordinality as u(id, ord)
	)
	update public.tbl_entries t
	set seed = o.ord
	from ordered o
	where t.id = o.id;

	get diagnostics v_n = row_count;

	-- A draft draw follows the new seeds (29 Nov).
	perform private.tdc_redraw_draft(p_tournament_id);
	return v_n;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_withdraw_from_tournament(p_tournament_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me uuid;
begin
	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): no player profile for this account.';
	end if;

	update public.tbl_entries
	set status = 'withdrawn'
	where competition_id = p_tournament_id and entity_id = private.tdc_side_entity_of(v_me);

	if not found then
		raise exception 'You are not entered in this tournament.';
	end if;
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

	-- Making a draw turns the automatic draw back on (29 Nov): Clear draw
	-- turns it off until the director generates one again.
	update public.tbl_tournaments set auto_draw = true where id = p_tournament_id and not auto_draw;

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


-- ─────────────────────────────────────────────────────────────────
-- The draw follows a tournament's entries
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.tdc_entrants_follow_draw()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t uuid;
begin
	-- A tournament's entries (stage 3, row 4: on tbl_entries).
	if tg_op = 'INSERT' then
		for v_t in select distinct n.competition_id from new_rows n
			where private.tdc_is_tournament(n.competition_id) loop
			perform private.tdc_follow_entrants(v_t);
		end loop;
	elsif tg_op = 'DELETE' then
		for v_t in select distinct o.competition_id from old_rows o
			where private.tdc_is_tournament(o.competition_id) loop
			perform private.tdc_follow_entrants(v_t);
		end loop;
	else
		for v_t in
			select distinct n.competition_id
			from new_rows n join old_rows o on o.id = n.id
			where n.status is distinct from o.status
				and private.tdc_is_tournament(n.competition_id)
		loop
			perform private.tdc_follow_entrants(v_t);
		end loop;
	end if;
	return null;
end;
$function$;

drop trigger tdc_entrants_follow_draw_insert on public.tbl_tournament_entrants;
drop trigger tdc_entrants_follow_draw_update on public.tbl_tournament_entrants;
drop trigger tdc_entrants_follow_draw_delete on public.tbl_tournament_entrants;

create trigger tbl_entries_follow_draw_insert
	after insert on public.tbl_entries
	referencing new table as new_rows
	for each statement execute function private.tdc_entrants_follow_draw();
create trigger tbl_entries_follow_draw_update
	after update on public.tbl_entries
	referencing old table as old_rows new table as new_rows
	for each statement execute function private.tdc_entrants_follow_draw();
create trigger tbl_entries_follow_draw_delete
	after delete on public.tbl_entries
	referencing old table as old_rows
	for each statement execute function private.tdc_entrants_follow_draw();

-- ─────────────────────────────────────────────────────────────────
-- The mirror turned round: new → old
-- ─────────────────────────────────────────────────────────────────

drop trigger tbl_tournament_entrants_a_mirror on public.tbl_tournament_entrants;

create function private.tdc_mirror_back_tournament_entrant(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v public.tbl_tournament_entrants;
begin
	select * into v from private.v_tournament_entrants where id = p_id;
	if v.id is null then
		delete from public.tbl_tournament_entrants where id = p_id;
		return;
	end if;

	update public.tbl_tournament_entrants o
	set created_at = v.created_at, added_by = v.added_by, tournament_id = v.tournament_id,
		player_id = v.player_id, status = v.status, paid_at = v.paid_at, seed = v.seed
	where o.id = p_id;

	if not found then
		insert into public.tbl_tournament_entrants values (v.*);
	end if;
end;
$$;

-- A league season's entries are still written from the old tables (row 4,
-- second part); a tournament's are copied back.
create function private.tdc_mirror_back_entry_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	if tg_op = 'DELETE' then
		perform private.tdc_mirror_back_tournament_entrant(old.id);
	elsif private.tdc_is_tournament(new.competition_id) then
		perform private.tdc_mirror_back_tournament_entrant(new.id);
	end if;
	return null;
end;
$$;

create trigger tbl_entries_a_mirror_back after insert or update or delete on public.tbl_entries
	for each row execute function private.tdc_mirror_back_entry_trg();

-- Nothing here is called through the API.
revoke execute on function private.tdc_mirror_back_tournament_entrant(uuid) from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_entry_trg() from public, anon, authenticated;
