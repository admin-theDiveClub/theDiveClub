-- Competitions redesign, step 4, stage 3, the writes: row 4, second part, the
-- teams and the league entrants (competitions-functions.md, stage 3 table,
-- row 4; STATUS-detail RD1). The two move together: a singles season's team
-- of one is its entrant's.
--
--   tbl_teams → tbl_entities (a team season's team, same id) and its entry
--   (same id). Writers: tdc_create_team, tdc_update_team, tdc_set_team_picture,
--   tdc_delete_team; the singles trigger (private.tdc_singles_team_of_one)
--   goes, its work done by the copy back.
--   tbl_league_season_entrants → a member (a team season's, same id) or an
--   entry of the player's own entity (a singles season's), as the mirror
--   placed them (20261203093325). Writers: tdc_add_league_entrant,
--   tdc_set_league_entrant, tdc_set_league_entrants_status,
--   tdc_league_show_interest, tdc_confirm_league_entry,
--   tdc_unconfirm_league_entry, tdc_withdraw_league_entry,
--   tdc_remove_league_entrant, tdc_set_team_player_active,
--   tdc_team_claim_player, tdc_team_release_player, tdc_team_set_captain,
--   private.tdc_singles_fill_teams. private.tdc_merge_players writes both
--   (step 2) and stays until step 7. A player placed on a team has their join
--   requests taken (private.tdc_team_join_requests_on_team), now on
--   tbl_members.
--
-- How the writers move (Claude's, 3 Dec): each still reads its entrant (or
-- team) row from the old table, which the copy back keeps current after every
-- statement, and applies the row it means through
-- private.tdc_put_league_entrant, which writes the new tables as the mirror
-- did. The old table is read because, for a singles season, it is the only
-- place an entrant's id lives (an entry took its team of one's id, design
-- §3.7), and today's pages call these writers with those ids; the reads go
-- when the pages move to the new functions (step 5, design §10), as the
-- season's entrant lists (20261203111524) do.
--
-- The copy back rebuilds the old rows from the new ones:
--   - a team season's entrant is its member, same id;
--   - a singles season's entrant is its entry: playing (confirmed) is
--     'active', with a team of one whose id is the entry's (made, named as the
--     singles trigger named it, when they first play), and its captain; an
--     entry keeps its id from interested to playing, so its team of one takes
--     it.
--   - what only the old row holds stays there: an entrant's notes (A29: no
--     page writes them; tdc_set_league_entrant refuses any) and its
--     placeholder mark (no function writes it; a new row with no account is
--     a placeholder, design Q7: with an account the mark means nothing).
--   - while a season turns between teams and singles (its mirror,
--     20261203093325, re-places its entrants), the copy back deletes no
--     entrant and no team.
--
-- Claude's, detail (3 Dec):
--   - a singles season's player cannot be inactive or suspended (an entry is
--     interested, in or withdrawn), as the mirror refused since the switch;
--     and a second player on a team of one is still refused, now by the write.
--   - a singles season's team of one has no name, picture or place of its own
--     in the new tables: renaming it, changing its picture or deleting it is
--     refused in words.

-- ─────────────────────────────────────────────────────────────────
-- Helpers
-- ─────────────────────────────────────────────────────────────────

-- A team of one's name, as the singles trigger made it: the player's name,
-- made unique in the season with " (2)", " (3)"…
create function private.tdc_singles_team_name(p_season uuid, p_player uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_base text;
	v_name text;
	v_n    integer := 1;
begin
	select trim(display_name) into v_base from public.tbl_players where id = p_player;
	v_base := left(coalesce(nullif(v_base, ''), 'Player'), 72);
	if char_length(v_base) < 2 then
		v_base := 'Player ' || v_base;
	end if;
	v_name := v_base;
	while exists (
		select 1 from public.tbl_teams
		where league_season_id = p_season and lower(trim(name)) = lower(v_name)
	) loop
		v_n := v_n + 1;
		v_name := v_base || ' (' || v_n || ')';
	end loop;
	return v_name;
end;
$$;

-- A league entrant as the writer means it (the old row's shape), written to
-- the new tables: a team season's member, same id; a singles season's entry
-- of the player's own entity. Returns the entrant's id.
create function private.tdc_put_league_entrant(r public.tbl_league_season_entrants)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_id   uuid;
	v_solo uuid;
begin
	if (select side_size from public.tbl_competitions where id = r.league_season_id) > 1 then
		insert into public.tbl_members (id, created_at, added_by, player_id, entity_id, competition_id,
			is_captain, status, confirmed_at, paid_at)
		values (coalesce(r.id, gen_random_uuid()), coalesce(r.created_at, now()), r.added_by, r.player_id, r.team_id,
			r.league_season_id, coalesce(r.is_captain, false), r.status, r.confirmed_at, r.paid_at)
		on conflict (competition_id, player_id) do update set
			entity_id = excluded.entity_id, is_captain = excluded.is_captain, status = excluded.status,
			confirmed_at = excluded.confirmed_at, paid_at = excluded.paid_at
		returning id into v_id;
		return v_id;
	end if;

	if r.status in ('inactive', 'suspended') then
		raise exception 'TDC (Error): a singles league''s player cannot be %: an entry is interested, in or withdrawn.', r.status;
	end if;
	if r.team_id is not null and exists (
		select 1 from public.tbl_entries en
		join public.tbl_entities so on so.id = en.entity_id
		where en.id = r.team_id and so.solo_player_id is distinct from r.player_id
	) then
		raise exception 'In a singles league a team is one player, and % already has theirs.',
			(select name from public.tbl_teams where id = r.team_id);
	end if;

	select id into v_solo from public.tbl_entities where solo_player_id = r.player_id;
	insert into public.tbl_entries (id, created_at, added_by, competition_id, entity_id, status, confirmed_at, paid_at)
	values (coalesce(r.id, gen_random_uuid()), coalesce(r.created_at, now()), r.added_by, r.league_season_id, v_solo,
		case r.status when 'active' then 'confirmed' else r.status end, r.confirmed_at, r.paid_at)
	on conflict (competition_id, entity_id) do update set
		status = excluded.status, confirmed_at = excluded.confirmed_at, paid_at = excluded.paid_at;

	-- Its old row (the copy back has written it): the entrant's own id.
	return (select id from public.tbl_league_season_entrants
		where league_season_id = r.league_season_id and player_id = r.player_id);
end;
$$;

-- A league entrant removed: their member or entry goes.
create function private.tdc_drop_league_entrant(p_season uuid, p_player uuid)
returns void
language sql
security definer
set search_path = ''
as $$
	delete from public.tbl_members where competition_id = p_season and player_id = p_player;
	delete from public.tbl_entries en using public.tbl_entities so
	where so.id = en.entity_id and so.solo_player_id = p_player and en.competition_id = p_season;
$$;

-- ─────────────────────────────────────────────────────────────────
-- The writers
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tdc_add_league_entrant(p_league_season_id uuid, p_player_id uuid, p_team_id uuid DEFAULT NULL::uuid, p_is_captain boolean DEFAULT false, p_status text DEFAULT 'active'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_put public.tbl_league_season_entrants%rowtype;
	v_id       uuid;
	v_user     uuid;
	v_actor    uuid;
	v_existing public.tbl_league_season_entrants%rowtype;
	v_label    text;
begin
	if not exists (select 1 from public.tbl_league_seasons where id = p_league_season_id) then
		raise exception 'TDC (Error): league season % not found.', p_league_season_id;
	end if;

	if not private.tdc_can_run_league(p_league_season_id) then
		raise exception 'Only the people running this league can add entrants.';
	end if;

	if not exists (select 1 from public.tbl_players where id = p_player_id) then
		raise exception 'TDC (Error): no player with id %.', p_player_id;
	end if;

	-- A league player has to confirm their own place, which takes an account.
	-- Walk-ins and guests are for the business, tournaments and matches, never
	-- leagues. The table refuses the same thing by trigger; this is the message
	-- a person can act on.
	select user_id into v_user from public.tbl_players where id = p_player_id;
	if v_user is null then
		raise exception 'Walk-ins and guests cannot play in a league. A league player needs an account of their own, so they can confirm their place.';
	end if;

	if p_status not in ('interested', 'active', 'inactive', 'withdrawn', 'suspended') then
		raise exception 'TDC (Error): unknown entrant status "%".', p_status;
	end if;

	if p_team_id is not null and not exists (
		select 1 from public.tbl_teams where id = p_team_id and league_season_id = p_league_season_id
	) then
		raise exception 'That team is not in this league season.';
	end if;

	if coalesce(p_is_captain, false) and p_team_id is null then
		raise exception 'A captain needs a team.';
	end if;

	-- Idempotent, like the tournament one: adding someone already entered
	-- brings a withdrawal back and fills in a team they did not have, but never
	-- moves a placed player (that is tdc_set_league_entrant, which says so) and
	-- never takes a captaincy away.
	select * into v_existing from public.tbl_league_season_entrants
	where league_season_id = p_league_season_id and player_id = p_player_id;

	-- Written to the new tables (stage 3, row 4), as the insert or its
	-- conflict's update made the old row.
	v_put := v_existing;
	v_put.league_season_id := p_league_season_id;
	v_put.player_id        := p_player_id;
	v_put.added_by         := coalesce(v_existing.added_by, (select auth.uid()));
	v_put.status           := p_status;
	v_put.team_id          := coalesce(v_existing.team_id, p_team_id);
	v_put.is_captain       := case when v_existing.id is null then coalesce(p_is_captain, false)
		else v_existing.is_captain or (coalesce(p_is_captain, false) and coalesce(v_existing.team_id, p_team_id) = p_team_id) end;
	v_put.confirmed_at     := case when v_existing.status = 'withdrawn' and p_status <> 'withdrawn' then null
		else v_existing.confirmed_at end;
	v_id := private.tdc_put_league_entrant(v_put);

	-- Tell them. A league place is nothing until the player confirms it, and
	-- they cannot confirm what they have not been told about. Only when they are
	-- newly in or coming back, not on every idempotent re-add.
	if v_existing.id is null or (v_existing.status = 'withdrawn' and p_status <> 'withdrawn') then
		select id into v_actor from public.tbl_players where user_id = (select auth.uid());
		select l.name || ' - ' || s.name into v_label
		from public.tbl_league_seasons s join public.tbl_leagues l on l.id = s.league_id
		where s.id = p_league_season_id;

		perform private.tdc_notify(
			p_player_id, 'league', 'league_entry_added',
			'You have been added to ' || v_label,
			'Confirm that you are playing, so the league can begin.',
			'/leagues/season/?s=' || p_league_season_id::text, null, null, v_actor);
	end if;

	return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_league_entrant(p_entrant_id uuid, p_status text DEFAULT NULL::text, p_team_id uuid DEFAULT NULL::uuid, p_clear_team boolean DEFAULT false, p_is_captain boolean DEFAULT NULL::boolean, p_paid boolean DEFAULT NULL::boolean, p_notes text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_put public.tbl_league_season_entrants%rowtype;
	v_e       public.tbl_league_season_entrants%rowtype;
	v_team    uuid;
	v_captain boolean;
	v_status  text;
	v_paid_ok boolean;
	v_paid_confirmed boolean := false;
begin
	select * into v_e from public.tbl_league_season_entrants where id = p_entrant_id;
	if v_e.id is null then
		raise exception 'TDC (Error): entrant % not found.', p_entrant_id;
	end if;

	if not private.tdc_can_run_league(v_e.league_season_id) then
		raise exception 'Only the people running this league can change entrants.';
	end if;

	if p_status is not null and p_status not in ('interested', 'active', 'inactive', 'withdrawn', 'suspended') then
		raise exception 'TDC (Error): unknown entrant status "%".', p_status;
	end if;

	v_team := case when p_clear_team then null else coalesce(p_team_id, v_e.team_id) end;

	if v_team is not null and not exists (
		select 1 from public.tbl_teams where id = v_team and league_season_id = v_e.league_season_id
	) then
		raise exception 'That team is not in this league season.';
	end if;

	v_captain := case
		when p_is_captain is not null then p_is_captain
		when v_team is distinct from v_e.team_id then false
		else v_e.is_captain
	end;

	if v_captain and v_team is null then
		raise exception 'A captain needs a team.';
	end if;

	-- Ticking somebody as paid confirms them, when the season is set up that
	-- way. The same idea as a tournament's paid_confirms: for a league whose
	-- entry criterion simply is payment, the director should tick one box
	-- rather than two.
	select ls.paid_confirms into v_paid_ok
	from public.tbl_league_seasons ls where ls.id = v_e.league_season_id;

	v_status := coalesce(p_status, v_e.status);
	if coalesce(p_paid, false) and coalesce(v_paid_ok, false) then
		-- Somebody waiting is brought in; somebody already in simply stays.
		if v_status in ('interested', 'inactive') then
			v_status := 'active';
		end if;
		-- And either way they are confirmed, which is the half that was
		-- missing: a director who ticks paid on a player they added by hand
		-- had nothing happen at all, because that player was already active.
		-- Withdrawing or suspending somebody is not a moment to confirm them.
		if v_status not in ('withdrawn', 'suspended') then
			v_paid_confirmed := true;
		end if;
	end if;

	-- Notes are not carried (A29): nothing shows them, and no page sends any.
	if nullif(trim(p_notes), '') is not null then
		raise exception 'TDC (Error): an entrant''s notes are no longer kept.';
	end if;

	v_put := v_e;
	v_put.status       := v_status;
	v_put.confirmed_at := case
			when v_e.status = 'withdrawn' and v_status <> 'withdrawn' then null
			when v_paid_confirmed then coalesce(v_e.confirmed_at, now())
			else v_e.confirmed_at end;
	v_put.team_id      := v_team;
	v_put.is_captain   := v_captain;
	v_put.paid_at      := case
			when p_paid is null then v_e.paid_at
			when p_paid then coalesce(v_e.paid_at, now())
			else null
		end;
	perform private.tdc_put_league_entrant(v_put);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_league_entrants_status(p_entrant_ids uuid[], p_status text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_put public.tbl_league_season_entrants%rowtype;
	v_ls     uuid;
	v_n      integer;
	v_let_in uuid[];
	v_actor  uuid;
	v_label  text;
	v_p      uuid;
begin
	if p_status not in ('interested', 'active', 'inactive', 'withdrawn', 'suspended') then
		raise exception 'TDC (Error): unknown entrant status "%".', p_status;
	end if;
	if p_entrant_ids is null or array_length(p_entrant_ids, 1) is null then
		return 0;
	end if;

	-- Every id has to belong to one season, and the caller has to run it.
	-- Otherwise a selection spanning two leagues would check one and move both.
	select array_agg(distinct league_season_id) into v_ls
	from public.tbl_league_season_entrants where id = any(p_entrant_ids)
	limit 1;

	if (select count(distinct league_season_id) from public.tbl_league_season_entrants
		where id = any(p_entrant_ids)) <> 1 then
		raise exception 'TDC (Error): those entrants are not all in one league season.';
	end if;

	select distinct league_season_id into v_ls
	from public.tbl_league_season_entrants where id = any(p_entrant_ids);

	if not private.tdc_can_run_league(v_ls) then
		raise exception 'Only the people running this league can change who is in it.';
	end if;

	-- Who is coming in off the Name Down list, so they can be told below.
	if p_status = 'active' then
		select array_agg(player_id) into v_let_in
		from public.tbl_league_season_entrants
		where id = any(p_entrant_ids) and status = 'interested';
	end if;

	v_n := 0;
	for v_put in select * from public.tbl_league_season_entrants where id = any(p_entrant_ids) loop
		v_put.confirmed_at := case when v_put.status = 'withdrawn' and p_status <> 'withdrawn' then null else v_put.confirmed_at end;
		v_put.team_id      := case when p_status in ('interested', 'suspended') then null else v_put.team_id end;
		v_put.is_captain   := case when p_status in ('interested', 'suspended') then false else v_put.is_captain end;
		v_put.status       := p_status;
		perform private.tdc_put_league_entrant(v_put);
		v_n := v_n + 1;
	end loop;

	-- Tell each of them they are in and should confirm, as
	-- tdc_add_league_entrant does for somebody added by hand. Not in a
	-- league that confirms on payment: there the director's paid tick is
	-- the confirmation, and asking the player would be asking the wrong
	-- person.
	if v_let_in is not null
		and not (select paid_confirms from public.tbl_league_seasons where id = v_ls) then
		select id into v_actor from public.tbl_players where user_id = (select auth.uid());
		select l.name || ' - ' || s.name into v_label
		from public.tbl_league_seasons s join public.tbl_leagues l on l.id = s.league_id
		where s.id = v_ls;

		for v_p in
			select player_id from public.tbl_league_season_entrants
			where league_season_id = v_ls and player_id = any(v_let_in) and confirmed_at is null
		loop
			perform private.tdc_notify(
				v_p, 'league', 'league_entry_added',
				'You are in ' || v_label,
				'Confirm that you are playing.',
				'/leagues/season/?s=' || v_ls::text, null, null, v_actor);
		end loop;
	end if;

	return v_n;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_confirm_league_entry(p_league_season_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_put public.tbl_league_season_entrants%rowtype;
	v_e public.tbl_league_season_entrants%rowtype;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select e.* into v_e
	from public.tbl_league_season_entrants e
	join public.tbl_players p on p.id = e.player_id
	where e.league_season_id = p_league_season_id
		and p.user_id = (select auth.uid());

	if v_e.id is null then
		raise exception 'You have not been added to this league.';
	end if;
	if v_e.status = 'withdrawn' then
		raise exception 'You withdrew from this league. The league director can add you back.';
	end if;
	if v_e.status = 'inactive' then
		raise exception 'You are marked inactive in this league. Ask the league director to make you active first.';
	end if;
	if v_e.status = 'suspended' then
		raise exception 'Your place in this league has been suspended. Speak to whoever runs it.';
	end if;
	-- Somebody on the interested list has already said they are playing, by
	-- putting their name down. There is nothing further for them to confirm
	-- until the director lets them in.
	if v_e.status = 'interested' then
		raise exception 'Your name is down and the league director has not confirmed it yet. There is nothing else for you to do.';
	end if;

	v_put := v_e;
	v_put.confirmed_at := coalesce(v_e.confirmed_at, now());
	perform private.tdc_put_league_entrant(v_put);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_unconfirm_league_entry(p_league_season_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_put public.tbl_league_season_entrants%rowtype;
	v_e public.tbl_league_season_entrants%rowtype;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select e.* into v_e
	from public.tbl_league_season_entrants e
	join public.tbl_players p on p.id = e.player_id
	where e.league_season_id = p_league_season_id
		and p.user_id = (select auth.uid());

	if v_e.id is null then
		raise exception 'You are not in this league.';
	end if;
	if v_e.confirmed_at is null then
		return;   -- already unconfirmed; saying so twice is not an error
	end if;

	v_put := v_e;
	v_put.confirmed_at := null;
	perform private.tdc_put_league_entrant(v_put);
end;
$function$
;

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

	-- Name down is not confirmed. Only a self_confirm league with no payment
	-- step takes the asking as the confirmation. Anybody arriving here is
	-- new, withdrawn or inactive, so whatever confirmation they had before
	-- does not carry over: this is a fresh start.
	v_confirm := v_mode = 'self_confirm' and not v_paid;

	v_put := v_e;
	v_put.league_season_id := p_league_season_id;
	v_put.player_id        := v_me;
	v_put.added_by         := coalesce(v_e.added_by, (select auth.uid()));
	v_put.is_captain       := coalesce(v_e.is_captain, false);
	v_put.status           := v_status;
	v_put.confirmed_at     := case when v_confirm then coalesce(v_e.confirmed_at, now()) end;
	perform private.tdc_put_league_entrant(v_put);

	return v_status;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_remove_league_entrant(p_entrant_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_league_season uuid;
	v_player        uuid;
begin
	select league_season_id, player_id into v_league_season, v_player
	from public.tbl_league_season_entrants where id = p_entrant_id;

	if v_league_season is null then
		raise exception 'TDC (Error): entrant % not found.', p_entrant_id;
	end if;

	if not private.tdc_can_run_league(v_league_season) then
		raise exception 'Only the people running this league can remove entrants.';
	end if;

	perform private.tdc_drop_league_entrant(v_league_season, v_player);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_team_player_active(p_team_id uuid, p_player_id uuid, p_active boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_put public.tbl_league_season_entrants%rowtype;
	v_t      public.tbl_teams%rowtype;
	v_e      public.tbl_league_season_entrants%rowtype;
	v_ld     boolean;
	v_active integer;
	v_limit  integer;
begin
	if p_active is null then
		raise exception 'TDC (Error): say whether the player is active or away.';
	end if;

	select * into v_t from public.tbl_teams where id = p_team_id;
	if v_t.id is null then
		raise exception 'TDC (Error): team % not found.', p_team_id;
	end if;

	select * into v_e from public.tbl_league_season_entrants
	where team_id = p_team_id and player_id = p_player_id;
	if v_e.id is null then
		raise exception 'That player is not on this team.';
	end if;

	v_ld := private.tdc_can_run_league(v_t.league_season_id);

	if not (
		private.tdc_can_control_team(p_team_id)
		or exists (select 1 from public.tbl_players where id = p_player_id and user_id = (select auth.uid()))
	) then
		raise exception 'Only the player, their captain or the league director can mark a player away or back.';
	end if;

	-- Withdrawn and suspended are other people's decisions to undo: the
	-- player's own withdrawal, the director's suspension.
	if v_e.status not in ('active', 'inactive') then
		raise exception 'Only a player who is in the league can be marked away or back.';
	end if;

	if p_active then
		if v_e.status = 'active' then
			return;
		end if;

		if not v_ld then
			v_active := private.tdc_team_active_players(p_team_id);
			v_limit  := private.tdc_team_limit(p_team_id);
			if v_active >= v_limit then
				raise exception '% is full: % of % active players. Mark somebody away first, or ask the league director.',
					v_t.name, v_active, v_limit;
			end if;
		end if;

		v_put := v_e;
		v_put.status := 'active';
		perform private.tdc_put_league_entrant(v_put);
	else
		if v_e.status = 'inactive' then
			return;
		end if;

		if v_e.is_captain and not v_ld and not exists (
			select 1 from public.tbl_league_season_entrants o
			where o.team_id = p_team_id and o.is_captain and o.status = 'active'
				and o.id <> v_e.id
		) then
			raise exception 'That player is the team''s only captain. Name another captain first, or ask the league director.';
		end if;

		v_put := v_e;
		v_put.status := 'inactive';
		perform private.tdc_put_league_entrant(v_put);
	end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_team_claim_player(p_team_id uuid, p_player_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_put public.tbl_league_season_entrants%rowtype;
	v_t public.tbl_teams%rowtype;
	v_e public.tbl_league_season_entrants%rowtype;
	v_active integer;
	v_limit  integer;
begin
	select * into v_t from public.tbl_teams where id = p_team_id;
	if v_t.id is null then
		raise exception 'TDC (Error): team % not found.', p_team_id;
	end if;

	if not private.tdc_can_control_team(p_team_id) then
		raise exception 'Only the league director or a captain of this team can add players to it.';
	end if;

	select * into v_e from public.tbl_league_season_entrants
	where league_season_id = v_t.league_season_id and player_id = p_player_id;

	if v_e.id is null then
		raise exception 'That player is not in this league season. The league director adds players to the league first.';
	end if;
	if v_e.status <> 'active' then
		raise exception 'That player is not active in this league.';
	end if;
	if v_e.team_id is not null then
		if v_e.team_id = p_team_id then
			return;
		end if;
		raise exception 'That player is already on another team. Their captain or the league director has to release them first.';
	end if;

	-- The limit binds a captain, not the director, who may sign somebody past
	-- it in an emergency (UV, 23 Oct).
	if not private.tdc_can_run_league(v_t.league_season_id) then
		v_active := private.tdc_team_active_players(p_team_id);
		v_limit  := private.tdc_team_limit(p_team_id);
		if v_active >= v_limit then
			raise exception '% is full: % of % active players. Mark somebody away first, or ask the league director.',
				v_t.name, v_active, v_limit;
		end if;
	end if;

	v_put := v_e;
	v_put.team_id := p_team_id;
	perform private.tdc_put_league_entrant(v_put);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_team_release_player(p_team_id uuid, p_player_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_put public.tbl_league_season_entrants%rowtype;
	v_e public.tbl_league_season_entrants%rowtype;
begin
	if not exists (select 1 from public.tbl_teams where id = p_team_id) then
		raise exception 'TDC (Error): team % not found.', p_team_id;
	end if;

	if not private.tdc_can_control_team(p_team_id) then
		raise exception 'Only the league director or a captain of this team can release players.';
	end if;

	select * into v_e from public.tbl_league_season_entrants
	where team_id = p_team_id and player_id = p_player_id;
	if v_e.id is null then
		raise exception 'That player is not on this team.';
	end if;

	if v_e.is_captain and not exists (
		select 1 from public.tbl_league_season_entrants o
		where o.team_id = p_team_id and o.is_captain and o.status = 'active'
			and o.id <> v_e.id
	) then
		raise exception 'That player is the only captain. Name another captain first.';
	end if;

	v_put := v_e;
	v_put.team_id := null;
	v_put.is_captain := false;
	perform private.tdc_put_league_entrant(v_put);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_team_set_captain(p_team_id uuid, p_player_id uuid, p_is_captain boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_put public.tbl_league_season_entrants%rowtype;
	v_e public.tbl_league_season_entrants%rowtype;
begin
	if not exists (select 1 from public.tbl_teams where id = p_team_id) then
		raise exception 'TDC (Error): team % not found.', p_team_id;
	end if;

	if not private.tdc_can_control_team(p_team_id) then
		raise exception 'Only the league director or a captain of this team can name captains.';
	end if;

	select * into v_e from public.tbl_league_season_entrants
	where team_id = p_team_id and player_id = p_player_id;
	if v_e.id is null then
		raise exception 'That player is not on this team.';
	end if;

	if coalesce(p_is_captain, false) then
		if v_e.status <> 'active' then
			raise exception 'A captain has to be an active player in the league.';
		end if;
	elsif v_e.is_captain and not exists (
		select 1 from public.tbl_league_season_entrants o
		where o.team_id = p_team_id and o.is_captain and o.status = 'active'
			and o.id <> v_e.id
	) then
		raise exception 'That player is the only captain. Name another captain first.';
	end if;

	v_put := v_e;
	v_put.is_captain := coalesce(p_is_captain, false);
	perform private.tdc_put_league_entrant(v_put);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_withdraw_league_entry(p_league_season_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_put public.tbl_league_season_entrants%rowtype;
	v_e public.tbl_league_season_entrants%rowtype;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select e.* into v_e
	from public.tbl_league_season_entrants e
	join public.tbl_players p on p.id = e.player_id
	where e.league_season_id = p_league_season_id
		and p.user_id = (select auth.uid());

	if v_e.id is null then
		raise exception 'You have not been added to this league.';
	end if;
	if v_e.status = 'withdrawn' then
		return;
	end if;

	-- A team is never left without a captain by its own captain walking out.
	if v_e.is_captain and not exists (
		select 1 from public.tbl_league_season_entrants o
		where o.team_id = v_e.team_id and o.is_captain and o.status = 'active'
			and o.id <> v_e.id
	) then
		raise exception 'You are the only captain of your team. Name another captain first, or ask the league director.';
	end if;

	v_put := v_e;
	v_put.status := 'withdrawn';
	v_put.is_captain := false;
	perform private.tdc_put_league_entrant(v_put);
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_singles_fill_teams(p_league_season_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if not private.tdc_singles_season(p_league_season_id) then
		return;
	end if;
	-- Every playing entrant has a team of one: the copy back makes it (stage 3,
	-- row 4), as the singles trigger did on the old table.
	perform private.tdc_mirror_back_league_entrant(p_league_season_id, so.solo_player_id)
	from public.tbl_entries en
	join public.tbl_entities so on so.id = en.entity_id and so.kind = 'solo'
	where en.competition_id = p_league_season_id and en.status = 'confirmed';
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_create_team(p_league_season_id uuid, p_name text, p_continues_team_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_prev    record;
	v_league  uuid;
	v_lineage uuid;
	v_id      uuid;
begin
	select league_id into v_league from public.tbl_league_seasons where id = p_league_season_id;
	if v_league is null then
		raise exception 'TDC (Error): league season % not found.', p_league_season_id;
	end if;

	if not private.tdc_can_run_league(p_league_season_id) then
		raise exception 'Only the people running this league can add teams.';
	end if;

	-- In singles every player's team of one is made for them (19 Nov).
	if private.tdc_singles_season(p_league_season_id) then
		raise exception 'In a singles league every player is their own team, made when they join. There are no teams to add by hand.';
	end if;

	if exists (
		select 1 from public.tbl_teams
		where league_season_id = p_league_season_id and lower(trim(name)) = lower(trim(p_name))
	) then
		raise exception 'There is already a team called "%" in this season.', trim(p_name);
	end if;

	if p_continues_team_id is not null then
		select t.id, t.league_season_id, t.team_lineage_id, s.league_id
		into v_prev
		from public.tbl_teams t
		join public.tbl_league_seasons s on s.id = t.league_season_id
		where t.id = p_continues_team_id;

		if v_prev.id is null then
			raise exception 'TDC (Error): team % not found.', p_continues_team_id;
		end if;
		if v_prev.league_id is distinct from v_league then
			raise exception 'That team belongs to a different league, so this one cannot continue it.';
		end if;
		if v_prev.league_season_id = p_league_season_id then
			raise exception 'A team cannot continue another team from the same season.';
		end if;

		v_lineage := coalesce(v_prev.team_lineage_id, v_prev.id);

		if exists (
			select 1 from public.tbl_teams
			where team_lineage_id = v_lineage and league_season_id = p_league_season_id
		) then
			raise exception 'That team already has a successor in this season.';
		end if;

		-- The first link is made retrospectively: the earlier team had no
		-- lineage until something continued it.
		update public.tbl_entities set lineage_id = v_lineage
		where id = v_prev.id and kind = 'team' and lineage_id is null;
	end if;

	-- The team and its entry, one id (stage 3, row 4), as the move made them.
	insert into public.tbl_entities (created_by, kind, name, competition_id, lineage_id)
	values ((select auth.uid()), 'team', trim(p_name), p_league_season_id, v_lineage)
	returning id into v_id;
	insert into public.tbl_entries (id, added_by, competition_id, entity_id, status)
	values (v_id, (select auth.uid()), p_league_season_id, v_id, 'confirmed');

	return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_update_team(p_team_id uuid, p_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t public.tbl_teams%rowtype;
begin
	select * into v_t from public.tbl_teams where id = p_team_id;
	if v_t.id is null then
		raise exception 'TDC (Error): team % not found.', p_team_id;
	end if;

	-- The league director, or a captain of this team. Creating a team stays
	-- with the director.
	if not private.tdc_can_control_team(p_team_id) then
		raise exception 'Only the league director or a captain of this team can change it.';
	end if;

	if exists (
		select 1 from public.tbl_teams
		where league_season_id = v_t.league_season_id
			and id <> p_team_id
			and lower(trim(name)) = lower(trim(p_name))
	) then
		raise exception 'There is already a team called "%" in this season.', trim(p_name);
	end if;

	-- A singles season's team of one is its player's entry: it has no name or
	-- picture of its own in the new tables (stage 3, row 4).
	if not exists (select 1 from public.tbl_entities where id = p_team_id and kind = 'team') then
		raise exception 'In a singles league a player''s team is the player: it has no name of its own.';
	end if;

	update public.tbl_entities set name = trim(p_name) where id = p_team_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_set_team_picture(p_team_id uuid, p_path text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_old text;
begin
	if not private.tdc_can_control_team(p_team_id) then
		raise exception 'Only the team''s captain or whoever runs the league can change its picture.';
	end if;

	select picture_path into v_old from public.tbl_teams where id = p_team_id;

	-- The check constraint says the same; said here in words.
	if p_path is not null and p_path not like p_team_id::text || '/%' then
		raise exception 'TDC (Error): a team''s picture must be in its own folder.';
	end if;

	-- A singles season's team of one is its player's entry: it has no name or
	-- picture of its own in the new tables (stage 3, row 4).
	if not exists (select 1 from public.tbl_entities where id = p_team_id and kind = 'team') then
		raise exception 'In a singles league a player''s team is the player: it has no picture of its own.';
	end if;

	update public.tbl_entities set picture_path = p_path where id = p_team_id;
	return v_old;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_delete_team(p_team_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t public.tbl_teams%rowtype;
begin
	select * into v_t from public.tbl_teams where id = p_team_id;
	if v_t.id is null then
		raise exception 'TDC (Error): team % not found.', p_team_id;
	end if;

	if not private.tdc_can_run_league(v_t.league_season_id) then
		raise exception 'Only the people running this league can remove a team.';
	end if;

	if exists (select 1 from public.tbl_league_season_entrants where team_id = p_team_id) then
		raise exception 'This team still has players on it. Move or remove them first.';
	end if;

	if exists (
		select 1 from public.tbl_matches where home_team_id = p_team_id or away_team_id = p_team_id
	) then
		raise exception 'This team has matches. A team that has played cannot be deleted.';
	end if;

	-- A singles season's team of one is its player's entry: it has no name or
	-- picture of its own in the new tables (stage 3, row 4).
	if not exists (select 1 from public.tbl_entities where id = p_team_id and kind = 'team') then
		raise exception 'In a singles league a player''s team is the player: it has no place of its own.';
	end if;

	delete from public.tbl_entries where id = p_team_id and entity_id = p_team_id;
	delete from public.tbl_entities where id = p_team_id and kind = 'team';
end;
$function$
;


-- ─────────────────────────────────────────────────────────────────
-- The mirror turned round: new → old
-- ─────────────────────────────────────────────────────────────────

drop trigger tbl_league_season_entrants_a_mirror on public.tbl_league_season_entrants;
drop trigger tbl_league_season_entrants_singles_team on public.tbl_league_season_entrants;
drop trigger tbl_league_season_entrants_team_join_requests on public.tbl_league_season_entrants;
drop trigger tbl_teams_a_mirror on public.tbl_teams;
drop function private.tdc_singles_team_of_one();

-- A league season's player, as the old table holds them, from the new tables
-- (the header says how).
create function private.tdc_mirror_back_league_entrant(p_season uuid, p_player uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_m      public.tbl_members;
	v_e      public.tbl_entries;
	v_old    public.tbl_league_season_entrants;
	v_r      public.tbl_league_season_entrants;
	v_team   uuid;
	v_status text;
begin
	if not private.tdc_is_league_season(p_season) then
		return;
	end if;

	select * into v_old from public.tbl_league_season_entrants where league_season_id = p_season and player_id = p_player;
	select * into v_m from public.tbl_members where competition_id = p_season and player_id = p_player;
	select en.* into v_e from public.tbl_entries en
	join public.tbl_entities so on so.id = en.entity_id and so.solo_player_id = p_player
	where en.competition_id = p_season;

	if v_m.id is not null then
		v_r.id := v_m.id;
		v_r.created_at := v_m.created_at;
		v_r.added_by := v_m.added_by;
		v_r.team_id := v_m.entity_id;
		v_r.is_captain := v_m.is_captain;
		v_r.status := v_m.status;
		v_r.confirmed_at := v_m.confirmed_at;
		v_r.paid_at := v_m.paid_at;
	elsif v_e.id is not null then
		v_status := case v_e.status when 'confirmed' then 'active' else v_e.status end;
		-- Its team of one (the entry's id), else the team its row already has
		-- (two left on one team when a season turned singles stay so, for the
		-- director to sort out).
		v_team := coalesce(
			case when exists (select 1 from public.tbl_teams where id = v_e.id) then v_e.id end,
			v_old.team_id);
		if v_status = 'active' and v_team is null then
			insert into public.tbl_teams (id, created_by, league_season_id, name)
			values (v_e.id, (select auth.uid()), p_season, private.tdc_singles_team_name(p_season, p_player));
			v_team := v_e.id;
		end if;
		v_r.id := coalesce(v_old.id, v_e.id);
		v_r.created_at := v_e.created_at;
		v_r.added_by := v_e.added_by;
		v_r.team_id := v_team;
		v_r.is_captain := case when v_team is null or v_status <> 'active' then false
			when v_team = v_e.id then true
			else coalesce(v_old.is_captain, false) end;
		v_r.status := v_status;
		v_r.confirmed_at := v_e.confirmed_at;
		v_r.paid_at := v_e.paid_at;
	else
		-- Placed nowhere: gone, unless the season is turning (its mirror
		-- places them again).
		if coalesce(current_setting('tdc.season_turning', true), '') is distinct from p_season::text then
			delete from public.tbl_league_season_entrants where league_season_id = p_season and player_id = p_player;
		end if;
		return;
	end if;

	update public.tbl_league_season_entrants o
	set created_at = v_r.created_at, added_by = v_r.added_by, team_id = v_r.team_id,
		is_captain = v_r.is_captain, status = v_r.status, confirmed_at = v_r.confirmed_at, paid_at = v_r.paid_at
	where o.league_season_id = p_season and o.player_id = p_player;

	if not found then
		insert into public.tbl_league_season_entrants (id, created_at, added_by, league_season_id, player_id,
			team_id, is_captain, status, confirmed_at, paid_at, placeholder)
		values (v_r.id, v_r.created_at, v_r.added_by, p_season, p_player,
			v_r.team_id, v_r.is_captain, v_r.status, v_r.confirmed_at, v_r.paid_at,
			(select user_id is null from public.tbl_players where id = p_player));
	end if;
end;
$$;

create function private.tdc_mirror_back_member_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	if tg_op in ('UPDATE', 'DELETE') and old.competition_id is not null
		and (tg_op = 'DELETE' or (old.competition_id, old.player_id) is distinct from (new.competition_id, new.player_id)) then
		perform private.tdc_mirror_back_league_entrant(old.competition_id, old.player_id);
	end if;
	if tg_op in ('INSERT', 'UPDATE') and new.competition_id is not null then
		perform private.tdc_mirror_back_league_entrant(new.competition_id, new.player_id);
	end if;
	return null;
end;
$$;

create trigger tbl_members_a_mirror_back after insert or update or delete on public.tbl_members
	for each row execute function private.tdc_mirror_back_member_trg();

-- A team season's team, as tbl_teams holds it. A team removed takes its old
-- row, unless its season is turning singles (it stays, a team of one).
create function private.tdc_mirror_back_team_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	if tg_op = 'DELETE' then
		if old.kind = 'team' and private.tdc_is_league_season(old.competition_id)
			and coalesce(current_setting('tdc.season_turning', true), '') is distinct from old.competition_id::text then
			delete from public.tbl_teams where id = old.id;
		end if;
		return null;
	end if;

	if new.kind = 'team' and private.tdc_is_league_season(new.competition_id) then
		insert into public.tbl_teams (id, created_at, created_by, league_season_id, name, team_lineage_id, picture_path)
		values (new.id, new.created_at, new.created_by, new.competition_id, new.name, new.lineage_id, new.picture_path)
		on conflict (id) do update set
			created_at = excluded.created_at, created_by = excluded.created_by,
			league_season_id = excluded.league_season_id, name = excluded.name,
			team_lineage_id = excluded.team_lineage_id, picture_path = excluded.picture_path;
	end if;
	return null;
end;
$$;

create trigger tbl_entities_a_mirror_back after insert or update or delete on public.tbl_entities
	for each row execute function private.tdc_mirror_back_team_trg();

-- ─────────────────────────────────────────────────────────────────
-- Placed on a team: a player's join requests go (now on tbl_members)
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.tdc_team_join_requests_on_team()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_name  text;
	v_label text;
begin
	-- A league season's member placed on a team (stage 3, row 4: on
	-- tbl_members, where tbl_league_season_entrants.team_id was).
	if new.entity_id is null or new.competition_id is null
		or not private.tdc_is_league_season(new.competition_id) then
		return null;
	end if;
	if tg_op = 'UPDATE' then
		if new.entity_id is not distinct from old.entity_id then
			return null;
		end if;
	end if;

	if exists (select 1 from public.tbl_entity_join_requests
		where entity_id = new.entity_id and player_id = new.player_id) then
		select t.name, l.name || ' - ' || s.name into v_name, v_label
		from public.tbl_entities t
		join public.tbl_league_seasons s on s.id = t.competition_id
		join public.tbl_leagues l on l.id = s.league_id
		where t.id = new.entity_id;

		perform private.tdc_notify(
			new.player_id, 'league', 'team_join_taken',
			'You are on ' || v_name,
			v_label,
			'/leagues/season/?s=' || new.competition_id::text || '&team=' || new.entity_id::text,
			null, null, private.tdc_me());
	end if;

	delete from public.tbl_entity_join_requests r
	using public.tbl_entities t
	where t.id = r.entity_id
		and t.competition_id = new.competition_id
		and r.player_id = new.player_id;

	return null;
end;
$function$;

create trigger tbl_members_team_join_requests
	after insert or update of entity_id on public.tbl_members
	for each row execute function private.tdc_team_join_requests_on_team();

CREATE OR REPLACE FUNCTION private.tdc_mirror_league_season(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
		-- While its entrants are placed again, the copy back keeps them and their
		-- teams (stage 3, row 4).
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
	end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.tdc_mirror_back_entry_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if tg_op = 'DELETE' then
		perform private.tdc_mirror_back_tournament_entrant(old.id);
	elsif private.tdc_is_tournament(new.competition_id) then
		perform private.tdc_mirror_back_tournament_entrant(new.id);
	end if;
	-- A singles season's entry is its player's entrant row (stage 3, row 4).
	if tg_op in ('UPDATE', 'DELETE') then
		perform private.tdc_mirror_back_league_entrant(old.competition_id, so.solo_player_id)
		from public.tbl_entities so where so.id = old.entity_id and so.kind = 'solo';
	end if;
	if tg_op in ('INSERT', 'UPDATE') then
		perform private.tdc_mirror_back_league_entrant(new.competition_id, so.solo_player_id)
		from public.tbl_entities so where so.id = new.entity_id and so.kind = 'solo';
	end if;
	return null;
end;
$function$
;


-- Nothing here is called through the API.
revoke execute on function private.tdc_singles_team_name(uuid, uuid) from public, anon, authenticated;
revoke execute on function private.tdc_put_league_entrant(public.tbl_league_season_entrants) from public, anon, authenticated;
revoke execute on function private.tdc_drop_league_entrant(uuid, uuid) from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_league_entrant(uuid, uuid) from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_member_trg() from public, anon, authenticated;
revoke execute on function private.tdc_mirror_back_team_trg() from public, anon, authenticated;
