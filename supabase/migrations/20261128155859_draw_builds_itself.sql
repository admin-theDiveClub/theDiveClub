-- ─────────────────────────────────────────────────────────────────
-- The draw makes itself as players are confirmed; matches start only when
-- the director starts them (UV, 28 Nov)
--
-- UV: "On every tournament, the draw is made automatically as players are
-- marked as confirmed. We can still shuffle and matches are not started
-- automatically. TD will click on start all to start a round. The idea is
-- that TD can watch how their tournament will be set up before they actually
-- [start it]." Why it did not work: 20261127175438 only followed a draw that
-- already existed (no draw: nothing), and every tournament started its
-- matches by itself (create_matches 'automatic', the default), which froze
-- the draw at the first pairing (20261127185136: a started match stops it).
--
-- UV's answers, 28 Nov:
--   1. The first draw is made when the second player is confirmed (single
--      elimination only, as before), by seed then name, confirmed only.
--   2. No match starts by itself, in any round: every tournament is set to
--      'manual' and 'automatic' is no longer allowed. The director presses
--      Start round (the draw page now offers it on every round).
--   3. A full draw grows by itself again, only before any match is started.
--      Made again at the size that holds everybody, so a shuffle or hand
--      placement is lost (as UV chose on 27 Nov before reversing it; the
--      reversal was a regrow over started matches, now impossible).
--   4. Players may enter themselves until a match is started, not only until
--      a draw exists; the Open for entry list follows the same rule.
--
-- Found doing it, and part of the same change: a tournament read In
-- progress as soon as it had a draw. With the draw made at the second
-- confirmation that would close entries and send its card to the draw, so
-- In progress now means a match is started. Every check of "started" here
-- asks one helper, private.tdc_tournament_play_started, the same test the
-- draw used to stop following.
--
-- Untouched: the format and third place still lock once a draw exists
-- (tdc_update_tournament); tdc_resolve_draw keeps its 'automatic' branch,
-- which nothing can reach now.
-- ─────────────────────────────────────────────────────────────────


-- 1. Has play started: a match started on any fixture, or anything awarded
--    but a bye. Never null.
create function private.tdc_tournament_play_started(p_tournament_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
	select exists (
		select 1 from public.tbl_tournament_fixtures f
		where f.tournament_id = p_tournament_id
			and (f.match_id is not null
				or f.advance_reason in ('walkover', 'withdrawal', 'decision'))
	);
$$;

revoke execute on function private.tdc_tournament_play_started(uuid) from public, anon, authenticated;


-- Matches are started by the director, never by themselves.
update public.tbl_tournaments set create_matches = 'manual' where create_matches <> 'manual';
alter table public.tbl_tournaments alter column create_matches set default 'manual';
alter table public.tbl_tournaments drop constraint tbl_tournaments_create_matches_check;
alter table public.tbl_tournaments add constraint tbl_tournaments_create_matches_check
	check (create_matches = 'manual');
comment on column public.tbl_tournaments.create_matches is
	'Always manual since 28 Nov (UV): a match is started by the director (Start match, Start round), never by itself. Kept as a column so older readers still work.';

-- 2. Each function, patched from the text of a freshly reset database. Only
--    the lines named in the header changed.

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
	select max(round) into v_last
	from public.tbl_tournament_fixtures
	where tournament_id = p_tournament_id and bracket = 'main';

	if v_last is not null then
		-- The final. Its outcome being decided implies everything feeding it
		-- was too, so there is nothing else to check.
		select id into v_final
		from public.tbl_tournament_fixtures
		where tournament_id = p_tournament_id and bracket = 'main' and round = v_last
		limit 1;

		select * into v_out from private.tdc_fixture_outcome(v_final);
		if v_out.decided then
			return 'complete';
		end if;
		-- A draw is made by itself as players are confirmed (UV, 28 Nov), so a
		-- draw alone is not a start: in progress once a match is started.
		if private.tdc_tournament_play_started(p_tournament_id) then
			return 'in_progress';
		end if;
	end if;

	-- Not started. Somebody has entered, so it is taking entries.
	if exists (
		select 1 from public.tbl_tournament_entrants
		where tournament_id = p_tournament_id and status <> 'withdrawn'
	) then
		return 'open';
	end if;

	return 'draft';
end;
$function$;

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
	v_pool    uuid[];
	v_i       integer := 0;
	v_changed uuid[] := '{}';
	v_grow    boolean := false;
	v_me      uuid;
	v_m       record;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null or v_t.status in ('complete', 'cancelled') or v_t.format <> 'single_elimination' then
		return;
	end if;

	-- Already following this tournament (the draw's own writes to entrants,
	-- the seeds a new draw sets, come back through the trigger).
	if coalesce(current_setting('tdc.draw_follow', true), '') = p_tournament_id::text then
		return;
	end if;

	select min(round) into v_first
	from public.tbl_tournament_fixtures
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
			select f.id, s.side
			from public.tbl_tournament_fixtures f
			cross join lateral (values
				('home', f.home_entrant_id, f.home_source_type),
				('away', f.away_entrant_id, f.away_source_type)
			) as s(side, entrant, stype)
			left join public.tbl_tournament_entrants e on e.id = s.entrant
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
				and s.stype = 'entrant'
				and (e.id is null or e.status <> 'confirmed')
		loop
			if v_slot.side = 'home' then
				update public.tbl_tournament_fixtures
				set home_entrant_id = null, home_source_type = null, home_source_ref = null
				where id = v_slot.id;
			else
				update public.tbl_tournament_fixtures
				set away_entrant_id = null, away_source_type = null, away_source_ref = null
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
				select 1 from public.tbl_tournament_fixtures f
				where f.tournament_id = p_tournament_id
					and (f.home_entrant_id = e.id or f.away_entrant_id = e.id)
			);

		for v_slot in
			select f.id, s.side
			from public.tbl_tournament_fixtures f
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
				update public.tbl_tournament_fixtures
				set home_entrant_id = v_pool[v_i], home_source_type = 'entrant', home_source_ref = v_pool[v_i]
				where id = v_slot.id;
			else
				update public.tbl_tournament_fixtures
				set away_entrant_id = v_pool[v_i], away_source_type = 'entrant', away_source_ref = v_pool[v_i]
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
			from public.tbl_tournament_fixtures f
			join public.tbl_matches m on m.id = f.match_id
			left join public.tbl_players hp on hp.id = m.home_player_id
			left join public.tbl_players ap on ap.id = m.away_player_id
			where f.tournament_id = p_tournament_id
				and (v_grow or f.id = any(v_changed))
		loop
			insert into public.tbl_deleted_matches (match_id, deleted_by, home_player_id, away_player_id, summary)
			values (v_m.id, v_me, v_m.home_player_id, v_m.away_player_id,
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
			update public.tbl_tournament_fixtures f
			set advanced_entrant_id = null, advance_reason = null
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
				and f.advance_reason = 'bye'
				and ((f.home_entrant_id is null) = (f.away_entrant_id is null));
			update public.tbl_tournament_fixtures f
			set advanced_entrant_id = coalesce(f.home_entrant_id, f.away_entrant_id), advance_reason = 'bye'
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
				and (f.home_entrant_id is null) <> (f.away_entrant_id is null)
				and f.match_id is null
				and (f.advance_reason is null or f.advance_reason = 'bye')
				and f.advanced_entrant_id is distinct from coalesce(f.home_entrant_id, f.away_entrant_id);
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
$function$;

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
	from public.tbl_tournament_entrants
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
	insert into public.tbl_tournament_entrants (added_by, tournament_id, player_id, status)
	values ((select auth.uid()), p_tournament_id, v_me, p_status)
	on conflict (tournament_id, player_id) do update
		set status = case
			when excluded.status = 'confirmed' then 'confirmed'
			when public.tbl_tournament_entrants.status = 'confirmed' then 'confirmed'
			else excluded.status
		end
	returning id into v_id;

	return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_my_entry(p_tournament_id uuid)
 RETURNS TABLE(entrant_id uuid, status text, paid boolean, entry_mode text, may_enter boolean, may_confirm boolean, why_not text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t    public.tbl_tournaments%rowtype;
	v_me   uuid;
	v_e    public.tbl_tournament_entrants%rowtype;
	v_open boolean;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then return; end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is not null then
		select * into v_e from public.tbl_tournament_entrants
		where tournament_id = p_tournament_id and player_id = v_me;
	end if;

	v_open := not private.tdc_tournament_play_started(p_tournament_id);

	entrant_id  := v_e.id;
	status      := v_e.status;
	paid        := v_e.paid_at is not null;
	entry_mode  := v_t.entry_mode;
	may_enter   := v_t.entry_mode <> 'td_only' and v_open
		and v_me is not null and private.tdc_is_verified_account();
	may_confirm := may_enter and v_t.entry_mode = 'self_confirm';
	why_not := case
		when v_t.entry_mode = 'td_only' then 'Whoever is running this tournament adds the entrants.'
		when not v_open then 'This tournament has already started.'
		when v_me is null then 'Sign in to enter.'
		when not private.tdc_is_verified_account() then 'Confirm your email address to enter.'
	end;
	return next;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_open_tournaments(p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, name text, format text, starts_at timestamp with time zone, venue_name text, entrants integer, max_entrants integer, entry_mode text, venues jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with me as (
		select id from public.tbl_players where user_id = (select auth.uid())
	)
	select t.id, t.name, t.format, t.starts_at, v.name,
		(select count(*)::integer from public.tbl_tournament_entrants e
			where e.tournament_id = t.id and e.status <> 'withdrawn'),
		t.max_entrants, t.entry_mode,
		private.tdc_tournament_venue_list(t.id)
	from public.tbl_tournaments t
	join public.tbl_tournament_posters p on p.tournament_id = t.id and p.is_public
	left join public.tbl_venues v on v.id = t.venue_id
	where (select id from me) is not null
		and t.is_listed
		and t.entry_mode <> 'td_only'
		and (
			private.tdc_tournament_status(t.id) = 'open'
			or (not t.status_manual and private.tdc_tournament_status(t.id) = 'draft')
		)
		and not private.tdc_tournament_play_started(t.id)
		and not private.tdc_can_run_tournament(t.id)
		and not exists (
			select 1 from public.tbl_tournament_entrants e
			where e.tournament_id = t.id and e.player_id = (select id from me)
		)
	order by t.starts_at nulls last, t.created_at
	limit greatest(1, least(coalesce(p_limit, 50), 200));
$function$;

CREATE OR REPLACE FUNCTION public.tdc_create_tournament(p_name text, p_rules jsonb, p_format text DEFAULT 'single_elimination'::text, p_venue_id uuid DEFAULT NULL::uuid, p_starts_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_max_entrants integer DEFAULT NULL::integer, p_entry_fee_credits integer DEFAULT 0, p_entry_mode text DEFAULT 'td_only'::text, p_paid_confirms boolean DEFAULT false, p_progression text DEFAULT NULL::text, p_create_matches text DEFAULT NULL::text, p_third_place boolean DEFAULT NULL::boolean, p_is_listed boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me uuid;
	v_id uuid;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): no player profile for this account.';
	end if;

	-- A tournament attached to a venue has to be tied there by its owner or
	-- admin (UV, 17 Nov; staff before). Without a venue, anyone may run one —
	-- that is the open tier.
	if p_venue_id is not null
		and not private.tdc_has_venue_role(p_venue_id, array['owner', 'admin']) then
		raise exception 'Only an owner or admin of that venue can run a tournament there.';
	end if;

	-- Validated by the same function the match page uses, so a tournament can
	-- never hold a ruleset its own matches would refuse.
	perform private.tdc_check_match_rules(p_rules);

	-- Null on any of the three new ones means "leave the column default alone",
	-- so a caller that does not care is unchanged by their existence.
	insert into public.tbl_tournaments
		(created_by, venue_id, name, format, rules, starts_at, max_entrants, entry_fee_credits,
		 entry_mode, paid_confirms, progression, create_matches, third_place, is_listed)
	values
		((select auth.uid()), p_venue_id, trim(p_name), p_format, p_rules,
		 p_starts_at, p_max_entrants, coalesce(p_entry_fee_credits, 0),
		 coalesce(p_entry_mode, 'td_only'), coalesce(p_paid_confirms, false),
		 coalesce(p_progression, 'automatic'),
		 coalesce(p_create_matches, 'manual'),
		 coalesce(p_third_place, false),
		 coalesce(p_is_listed, false))
	returning id into v_id;

	-- Whoever made it runs it, or nobody does and it cannot be changed.
	insert into public.tbl_competition_roles (created_by, tournament_id, player_id, role)
	values ((select auth.uid()), v_id, v_me, 'director');

	-- After the role, because publishing asks whether the caller runs it.
	if coalesce(p_is_listed, false) then
		perform public.tdc_publish_poster(v_id, false, false, true);
	end if;

	return v_id;
end;
$function$;

-- 3. Catching up: a tournament with no draw and two or more confirmed gets
--    one now. On production, 28 Nov, none qualifies (the only open one has
--    nobody confirmed); Weekly Test and QR Building have play in them and
--    are left as they are.
do $$
declare v_id uuid;
begin
	for v_id in
		select t.id from public.tbl_tournaments t
		where t.format = 'single_elimination' and t.status not in ('complete', 'cancelled')
			and not exists (select 1 from public.tbl_tournament_fixtures f where f.tournament_id = t.id)
	loop
		perform private.tdc_follow_entrants(v_id);
	end loop;
end;
$$;
