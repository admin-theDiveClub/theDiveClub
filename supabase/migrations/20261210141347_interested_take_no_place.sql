-- Any number may be interested: only the confirmed take a place (UV, 8 Dec,
-- ui-list 193, STATUS TP3; built on UV's go, 10 Dec).
--
-- UV's words: "Make sure the meter bar which shows how many entries allows
-- any number of interested (only confirmed affects free)"; 10 Dec: "We should
-- allow any number of players to mark "interested". Only confirmed places full
-- will prevent new entries."
--
-- Until now every entry not withdrawn took a place: an interested name was
-- refused once interested and confirmed together reached the maximum. Now a
-- tournament's maximum counts the confirmed alone:
--   - tdc_enter_tournament: I'm interested is never refused as full; Confirm
--     my entry is, once every place is confirmed (the player's own confirmed
--     entry not counted against them).
--   - tdc_add_entrant: the director adds anybody to Interested; to Confirmed,
--     refused once every place is confirmed.
--   - tdc_add_walk_in_entrants: takes the status to put them on (p_status,
--     Confirmed unless said, so a call without one does as before; the
--     tournament page sends Interested, UV 4 Dec: "always add as
--     interested"). Onto Interested nobody is skipped as full.
--   - tdc_set_entrant: a move onto Confirmed, or Paid confirming them where
--     Paid confirms, is refused once every place is confirmed. Until now
--     there was no check here: Interested and Confirmed together could never
--     pass the maximum, so a move between them could not either.
--   - tdc_venue_competitions: the confirmed count beside the entrants, so
--     the venue page says "12 of 16 confirmed" (the entrants can now pass
--     the maximum).
-- A league's season has no such maximum on its names (tdc_league_show_interest
-- never counted one), so nothing changes there.
--
-- tdc_enter_tournament is patched from 20261210131229 (the tournament status
-- lifecycle), which changed it the same day: a later change to it there must
-- be carried into this one, which comes after it. Every function is patched
-- from its latest text, never retyped (CLAUDE.md §9).


-- ─────────────────────────────────────────────────────────────────
-- 1. A player's own entry (patched from 20261210131229's text)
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

	-- Only the confirmed take a place (UV, 8 Dec: "any number of interested
	-- (only confirmed affects free)"), so only confirming is refused once
	-- every place is confirmed, as in tdc_add_entrant; a player already
	-- confirmed is not counted against themselves.
	if p_status = 'confirmed' then
		select count(*) into v_count
		from private.v_tournament_entrants
		where tournament_id = p_tournament_id and status = 'confirmed'
			and player_id <> v_me;

		if v_t.max_entrants is not null and v_count >= v_t.max_entrants then
			raise exception 'This tournament is full (% of %). You can still put yourself down as interested.', v_count, v_t.max_entrants;
		end if;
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

-- ─────────────────────────────────────────────────────────────────
-- 2. The director adding an account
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

	-- Only the confirmed take a place (UV, 8 Dec): anybody may be added to
	-- Interested; adding to Confirmed is refused once every place is
	-- confirmed. Somebody already confirmed is not counted against themselves.
	if p_status = 'confirmed' then
		select count(*) into v_count
		from private.v_tournament_entrants
		where tournament_id = p_tournament_id and status = 'confirmed'
			and player_id <> p_player_id;

		if v_t.max_entrants is not null and v_count >= v_t.max_entrants then
			raise exception 'This tournament is full (% of % confirmed). Add them to Interested, or raise the maximum.', v_count, v_t.max_entrants;
		end if;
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

-- ─────────────────────────────────────────────────────────────────
-- 3. Pasted walk-ins: a status to put them on (Confirmed unless said, so
--    a call without one does as before)
-- ─────────────────────────────────────────────────────────────────

drop function public.tdc_add_walk_in_entrants(uuid, text[]);

CREATE OR REPLACE FUNCTION public.tdc_add_walk_in_entrants(p_tournament_id uuid, p_names text[], p_status text DEFAULT 'confirmed'::text)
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
	if p_status is null or p_status not in ('interested', 'confirmed') then
		raise exception 'TDC (Error): walk-ins are added as interested or confirmed.';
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
		elsif p_status = 'confirmed' then
			-- Only the confirmed take a place (as tdc_add_entrant): onto
			-- Interested, nobody is skipped as full.
			select count(*) into v_count
			from private.v_tournament_entrants
			where tournament_id = p_tournament_id and status = 'confirmed';

			if v_t.max_entrants is not null and v_count >= v_t.max_entrants then
				skipped := 'the tournament is full';
			end if;
		end if;

		if skipped is null then
			insert into public.tbl_players (display_name, player_type, created_by)
			values (v_name, 'walk_in', (select auth.uid()))
			returning id into v_id;

			insert into public.tbl_entries (added_by, competition_id, entity_id, status)
			values ((select auth.uid()), p_tournament_id, private.tdc_side_entity_of(v_id), p_status);

			-- No notification: a walk-in has no account to tell (private.tdc_notify).
			player_id := v_id;
		end if;

		return next;
	end loop;
end;
$function$
;

revoke execute on function public.tdc_add_walk_in_entrants(uuid, text[], text) from public, anon;
grant execute on function public.tdc_add_walk_in_entrants(uuid, text[], text) to authenticated;

-- ─────────────────────────────────────────────────────────────────
-- 4. Moving an entry onto Confirmed
-- ─────────────────────────────────────────────────────────────────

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
	v_max        integer;
	v_count      integer;
begin
	select tournament_id into v_tournament
	from private.v_tournament_entrants where id = p_entrant_id;

	if v_tournament is null then
		raise exception 'TDC (Error): entrant % not found.', p_entrant_id;
	end if;

	if not private.tdc_can_run_tournament(v_tournament) then
		raise exception 'Only the people running this tournament can change entrants.';
	end if;

	select paid_confirms, max_entrants into v_confirms, v_max from public.tbl_tournaments where id = v_tournament;

	-- What it was, so that confirming is only announced when it changes.
	-- Without this, a TD ticking "paid" twice would send two messages.
	select status, player_id into v_was, v_who
	from private.v_tournament_entrants where id = p_entrant_id;

	-- Notes are not carried (A29): nothing shows them, and no page sends any.
	if nullif(trim(p_notes), '') is not null then
		raise exception 'TDC (Error): an entrant''s notes are no longer kept.';
	end if;

	-- Only the confirmed take a place (UV, 8 Dec): a move onto Confirmed,
	-- or Paid confirming them, is refused once every place is confirmed, as
	-- adding to Confirmed is (tdc_add_entrant). Anybody may be on Interested.
	if v_was is distinct from 'confirmed' and v_max is not null
		and coalesce(p_status, case when v_confirms and p_paid then 'confirmed' end) = 'confirmed' then
		select count(*) into v_count
		from private.v_tournament_entrants
		where tournament_id = v_tournament and status = 'confirmed';

		if v_count >= v_max then
			raise exception 'This tournament is full (% of % confirmed). Raise the maximum, or move somebody off Confirmed first.', v_count, v_max;
		end if;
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

-- ─────────────────────────────────────────────────────────────────
-- 5. The venue page's tournaments: the confirmed beside the entrants
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tdc_venue_competitions(p_venue_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select jsonb_build_object(
		'leagues', coalesce((
			select jsonb_agg(jsonb_build_object(
				'league_season_id', s.id,
				'league_name', l.name,
				'picture_path', l.picture_path,
				'season_name', s.name,
				'status', private.tdc_season_status(s.status),
				'starts_on', s.starts_on,
				'ends_on', s.ends_on,
				'discipline', private.tdc_rules_for_league_season(s.id) ->> 'discipline',
				'team_size', private.tdc_team_size(private.tdc_rules_for_league_season(s.id)),
				'players', private.tdc_league_active_players(s.id)
			) order by s.starts_on desc nulls last, l.name)
			from public.tbl_competitions s
			join public.tbl_series l on l.id = s.series_id and l.called = 'league'
			where s.is_listed
				and (
					s.venue_id = p_venue_id
					or exists (select 1 from public.tbl_competition_venues lv
						where lv.competition_id = s.id and lv.venue_id = p_venue_id)
					or exists (select 1 from public.tbl_fixtures f
						join public.tbl_stages st on st.id = f.stage_id
						where st.competition_id = s.id and f.venue_id = p_venue_id)
				)
		), '[]'::jsonb),
		'tournaments', coalesce((
			select jsonb_agg(jsonb_build_object(
				'id', t.id,
				'name', t.name,
				'format', st.format,
				'status', private.tdc_tournament_status(t.id),
				'starts_at', st.starts_at,
				'entrants', (select count(*)::integer from public.tbl_entries e
					where e.competition_id = t.id and e.status <> 'withdrawn'),
				'confirmed', (select count(*)::integer from public.tbl_entries e
					where e.competition_id = t.id and e.status = 'confirmed'),
				'max_entrants', t.max_entries,
				'poster_open', exists (select 1 from public.tbl_posters p
					where p.competition_id = t.id and p.is_public)
			) order by st.starts_at desc nulls last, t.name)
			from public.tbl_competitions t
			join public.tbl_series ts on ts.id = t.series_id and ts.called = 'tournament'
			left join public.tbl_stages st on st.competition_id = t.id and st.position = 1
			where t.is_listed
				and (
					t.venue_id = p_venue_id
					or exists (select 1 from public.tbl_competition_venues tv
						where tv.competition_id = t.id and tv.venue_id = p_venue_id)
				)
		), '[]'::jsonb)
	)
	from public.tbl_venues v
	where v.id = p_venue_id
		and (v.active or private.tdc_has_venue_role(v.id, array['owner', 'admin', 'staff']));
$function$
;
