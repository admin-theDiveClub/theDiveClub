-- Pairs and teams in a tournament (UV, 13 Dec; docs/design/home-cue-sports.md,
-- step 5; the parts designed on the sandbox 4 Dec, ui-list 84, 87, 94, 95).
--
--   1. How a tournament's sides play: tdc_set_sides (one a side, or two to ten
--      with reserves; at two, Singles, Doubles or Scotch Doubles).
--   2. A pair or team entered is an entity made for this tournament
--      (tbl_entities with its competition, not saved) with its players in
--      order (tbl_members). A player entered alone while sides are bigger is
--      waiting for one: on Interested, never confirmed, so never in the draw.
--   3. private.tdc_side_person reads any side as a person is read (id, name,
--      picture), so the draw, the lists, the table and the poster take a pair
--      wherever they took a player. private.tdc_notify told about a side tells
--      each of its players.
--   4. A fixture's match takes the side itself: a pair's match is a doubles
--      match, as one made on the home page is.
--   5. One fee a side, paid by any of its players.
--
-- Function text is patched from the live definitions, never retyped.

-- ── 1. How its sides play ──
alter table public.tbl_competitions add column scotch boolean not null default false;
alter table public.tbl_competitions add constraint tbl_competitions_scotch_is_together check (not scotch or play = 'together');
comment on column public.tbl_competitions.scotch is
	'Scotch doubles: a pair plays alternate shots. Only with play together; the competition''s matches take it (tbl_matches.scotch).';

-- The old table's entrant is a player's id, or a side's own id: a pair or a
-- team has no player row. Nothing joins the old table to a player by this key.
alter table public.tbl_tournament_entrants drop constraint tbl_tournament_entrants_player_id_fkey;

-- ── 3. A side, read as a person ──
create function private.tdc_side_person(p_entity_id uuid)
returns table (id uuid, kind text, display_name text, first_name text, last_name text, avatar_path text, picture_path text, player_type text, user_id uuid)
language sql stable security definer set search_path = '' as $$
	-- A player, and a pair kept as a player's row from before 3 Dec
	select p.id, x.kind, p.display_name, p.first_name, p.last_name, p.avatar_path, null::text, p.player_type, p.user_id
	from public.tbl_entities x
	join public.tbl_players p on p.id = coalesce(x.solo_player_id, x.id)
	where x.id = p_entity_id
	union all
	-- A pair or team made for a competition: its own name, else its players'
	select x.id, x.kind,
		coalesce(nullif(trim(x.name), ''),
			(select string_agg(p.display_name, ' & ' order by m.seat nulls last, m.created_at, p.display_name)
				from public.tbl_members m join public.tbl_players p on p.id = m.player_id
				where m.entity_id = x.id),
			case x.kind when 'pair' then 'Pair' else 'Team' end),
		null, null, null, x.picture_path, null, null
	from public.tbl_entities x
	where x.id = p_entity_id and x.kind <> 'solo'
		and not exists (select 1 from public.tbl_players p where p.id = x.id);
$$;
revoke all on function private.tdc_side_person(uuid) from public, anon, authenticated;

create function private.tdc_entry_person(p_entry_id uuid)
returns table (id uuid, kind text, display_name text, first_name text, last_name text, avatar_path text, picture_path text, player_type text, user_id uuid)
language sql stable security definer set search_path = '' as $$
	select s.* from public.tbl_entries e cross join lateral private.tdc_side_person(e.entity_id) s where e.id = p_entry_id;
$$;
revoke all on function private.tdc_entry_person(uuid) from public, anon, authenticated;

-- Is this player that side, or on it
create function private.tdc_on_side(p_entity_id uuid, p_player_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
	select coalesce(exists (
		select 1 from public.tbl_entities x
		where x.id = p_entity_id and (coalesce(x.solo_player_id, x.id) = p_player_id
			or exists (select 1 from public.tbl_members m where m.entity_id = x.id and m.player_id = p_player_id))), false);
$$;
revoke all on function private.tdc_on_side(uuid, uuid) from public, anon, authenticated;

-- Enough players to start: a player, a whole pair, or a team with the number
-- its tournament plays
create function private.tdc_side_ready(p_entry_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
	select coalesce((
		select x.kind = 'solo' or exists (select 1 from public.tbl_players p where p.id = x.id)
			or (select count(*) from public.tbl_members m where m.entity_id = x.id) >= c.side_size
		from public.tbl_entries e
		join public.tbl_entities x on x.id = e.entity_id
		join public.tbl_competitions c on c.id = e.competition_id
		where e.id = p_entry_id), false);
$$;
revoke all on function private.tdc_side_ready(uuid) from public, anon, authenticated;

-- ── 2. Waiting for a side ──
-- A player entered alone where sides are pairs or teams cannot be confirmed,
-- so they never take a place or come into the draw.
create function private.tdc_waits_for_side(p_competition_id uuid, p_entity_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
	select coalesce((select c.side_size > 1 from public.tbl_competitions c where c.id = p_competition_id), false)
		and private.tdc_is_tournament(p_competition_id)
		and exists (select 1 from public.tbl_entities x where x.id = p_entity_id and x.kind = 'solo');
$$;
revoke all on function private.tdc_waits_for_side(uuid, uuid) from public, anon, authenticated;

create function private.tdc_side_word(p_competition_id uuid)
returns text language sql stable security definer set search_path = '' as $$
	select case when c.side_size = 2 then 'pair' else 'team' end from public.tbl_competitions c where c.id = p_competition_id;
$$;
revoke all on function private.tdc_side_word(uuid) from public, anon, authenticated;

create function private.tdc_entry_waits() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
	if new.status = 'confirmed' and private.tdc_waits_for_side(new.competition_id, new.entity_id) then
		raise exception '% is waiting for a %. Put them on one first: the % is confirmed, not each player.',
			(select display_name from private.tdc_side_person(new.entity_id)),
			private.tdc_side_word(new.competition_id), private.tdc_side_word(new.competition_id);
	end if;
	return new;
end;
$$;
revoke all on function private.tdc_entry_waits() from public, anon, authenticated;
create trigger tbl_entries_waits before insert or update of status, entity_id on public.tbl_entries
	for each row execute function private.tdc_entry_waits();

-- ── 1. The Team size card's Save ──
create function public.tdc_set_sides(p_competition_id uuid, p_side_size integer, p_play text default 'singles', p_reserves integer default 0)
returns void language plpgsql security definer set search_path = '' as $$
declare
	v_c     public.tbl_competitions%rowtype;
	v_kind  text;
	v_play  text;
	v_size  integer := coalesce(p_side_size, 1);
	v_res   integer := case when coalesce(p_side_size, 1) > 1 then coalesce(p_reserves, 0) else 0 end;
	v_most  integer;
	v_name  text;
begin
	select * into v_c from public.tbl_competitions where id = p_competition_id;
	if v_c.id is null or not private.tdc_is_tournament(v_c.id) then
		raise exception 'TDC (Error): tournament % not found.', p_competition_id;
	end if;
	if not private.tdc_can_run_tournament(v_c.id) then
		raise exception 'Only the people running this tournament can change it.';
	end if;
	if v_size not between 1 and 10 then
		raise exception 'TDC (Error): a side is one to ten players.';
	end if;
	if v_res not between 0 and 10 then
		raise exception 'TDC (Error): a team has none to ten reserves.';
	end if;
	if coalesce(p_play, 'singles') not in ('singles', 'doubles', 'scotch_doubles') then
		raise exception 'TDC (Error): a side plays singles, doubles or scotch doubles, not "%".', p_play;
	end if;
	if p_play in ('doubles', 'scotch_doubles') and v_size <> 2 then
		raise exception 'Doubles is played two against two.';
	end if;
	v_play := case when v_size = 1 then 'singles' when p_play in ('doubles', 'scotch_doubles') then 'together' else 'frame_by_frame' end;
	v_kind := case v_play when 'together' then 'pair' else 'team' end;

	if v_size = v_c.side_size and v_play = v_c.play and v_res = v_c.max_reserves
		and (p_play = 'scotch_doubles') is not distinct from v_c.scotch then
		return;
	end if;
	-- As the format (tdc_update_tournament): the draw is made for its sides
	if (v_size <> v_c.side_size or v_play <> v_c.play) and exists (
		select 1 from public.tbl_fixtures f join public.tbl_stages st on st.id = f.stage_id where st.competition_id = v_c.id) then
		raise exception 'The draw is filled, so the team size is fixed. Clear the draw first to change it.';
	end if;
	if private.tdc_tournament_play_started(v_c.id) then
		raise exception 'Matches have started, so how a side plays is fixed.';
	end if;

	select max(n) into v_most from (
		select count(m.id) as n from public.tbl_entries e
		join public.tbl_entities x on x.id = e.entity_id and x.kind <> 'solo' and not x.saved
		left join public.tbl_members m on m.entity_id = x.id
		where e.competition_id = v_c.id group by x.id) s;
	if v_most is not null and v_size = 1 then
		raise exception 'There are %s entered. Take them off first to play one against one.', private.tdc_side_word(v_c.id);
	end if;
	if v_most > v_size + v_res then
		raise exception 'A % entered has % players, so a side needs room for them: raise the players or the reserves.', private.tdc_side_word(v_c.id), v_most;
	end if;

	update public.tbl_competitions
	set side_size = v_size, play = v_play, scotch = (p_play = 'scotch_doubles' and v_size = 2), max_reserves = v_res
	where id = v_c.id;
	-- Those entered alone now wait for a side
	if v_size > 1 then
		update public.tbl_entries e set status = 'interested'
		from public.tbl_entities x
		where x.id = e.entity_id and x.kind = 'solo' and e.competition_id = v_c.id and e.status = 'confirmed';
		-- What is entered is now a pair or a team; a team has a name
		update public.tbl_entities x
		set kind = v_kind, name = case when v_kind = 'team' then private.tdc_free_side_name(x.competition_id, coalesce(x.name, (select s.display_name from private.tdc_side_person(x.id) s)), x.id) else x.name end
		from public.tbl_entries e
		where e.entity_id = x.id and e.competition_id = v_c.id and x.kind <> 'solo' and not x.saved and x.kind <> v_kind;
	end if;
end;
$$;
revoke all on function public.tdc_set_sides(uuid, integer, text, integer) from public, anon;
grant execute on function public.tdc_set_sides(uuid, integer, text, integer) to authenticated;

-- A name nobody else has here: as given, else with a number after it
create function private.tdc_free_side_name(p_competition_id uuid, p_name text, p_not uuid default null)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
	v_base text := left(trim(coalesce(nullif(trim(p_name), ''), 'Team')), 74);
	v_name text;
	v_n    integer := 1;
begin
	if char_length(v_base) < 2 then v_base := 'Team ' || v_base; end if;
	v_name := v_base;
	while exists (select 1 from public.tbl_entities x where x.competition_id = p_competition_id
		and x.id is distinct from p_not and lower(trim(x.name)) = lower(v_name)) loop
		v_n := v_n + 1;
		v_name := v_base || ' ' || v_n;
	end loop;
	return v_name;
end;
$$;
revoke all on function private.tdc_free_side_name(uuid, text, uuid) from public, anon, authenticated;

-- ── 2. A pair or team on the lists ──
-- The entry of a pair or team in a tournament the caller runs, or said why not
create function private.tdc_my_side(p_entry_id uuid)
returns table (entry_id uuid, entity_id uuid, competition_id uuid, kind text, side_size integer, room integer, play text)
language plpgsql stable security definer set search_path = '' as $$
begin
	return query
	select e.id, x.id, c.id, x.kind, c.side_size::integer, (c.side_size + c.max_reserves)::integer, c.play
	from public.tbl_entries e
	join public.tbl_entities x on x.id = e.entity_id and x.kind <> 'solo' and not x.saved
	join public.tbl_competitions c on c.id = e.competition_id
	where e.id = p_entry_id and private.tdc_is_tournament(c.id);
	if not found then
		raise exception 'TDC (Error): that pair or team was not found.';
	end if;
	if not private.tdc_can_run_tournament((select e.competition_id from public.tbl_entries e where e.id = p_entry_id)) then
		raise exception 'Only the people running this tournament can change its entries.';
	end if;
end;
$$;
revoke all on function private.tdc_my_side(uuid) from public, anon, authenticated;

-- The name a side may have: a team's always, a pair's may be left empty
create function private.tdc_check_side_name(p_competition_id uuid, p_name text, p_not uuid default null)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
	v_c    public.tbl_competitions%rowtype;
	v_name text := nullif(trim(p_name), '');
begin
	select * into v_c from public.tbl_competitions where id = p_competition_id;
	if v_name is null then
		if v_c.play = 'together' then return null; end if;
		raise exception 'A % needs a name.', private.tdc_side_word(v_c.id);
	end if;
	if char_length(v_name) not between 2 and 80 then
		raise exception 'A name is 2 to 80 characters.';
	end if;
	if exists (select 1 from public.tbl_entities x where x.competition_id = v_c.id and x.id is distinct from p_not
		and lower(trim(x.name)) = lower(v_name)) then
		raise exception 'There is already a % called %.', private.tdc_side_word(v_c.id), v_name;
	end if;
	return v_name;
end;
$$;
revoke all on function private.tdc_check_side_name(uuid, text, uuid) from public, anon, authenticated;

create function public.tdc_add_side(p_competition_id uuid, p_name text default null, p_status text default 'interested')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
	v_c     public.tbl_competitions%rowtype;
	v_name  text;
	v_side  uuid;
	v_id    uuid;
	v_count integer;
begin
	select * into v_c from public.tbl_competitions where id = p_competition_id;
	if v_c.id is null or not private.tdc_is_tournament(v_c.id) then
		raise exception 'TDC (Error): tournament % not found.', p_competition_id;
	end if;
	if not private.tdc_can_run_tournament(v_c.id) then
		raise exception 'Only the people running this tournament can add entrants.';
	end if;
	if v_c.side_size = 1 then
		raise exception 'This tournament is one against one. Set the team size first.';
	end if;
	if p_status is null or p_status not in ('interested', 'confirmed') then
		raise exception 'TDC (Error): an entry is either interested or confirmed.';
	end if;
	v_name := private.tdc_check_side_name(v_c.id, p_name);
	if p_status = 'confirmed' and v_c.max_entries is not null then
		select count(*) into v_count from public.tbl_entries where competition_id = v_c.id and status = 'confirmed';
		if v_count >= v_c.max_entries then
			raise exception 'This tournament is full (% of % confirmed). Add them to Interested, or raise the maximum.', v_count, v_c.max_entries;
		end if;
	end if;
	insert into public.tbl_entities (kind, saved, name, competition_id, created_by)
	values (case v_c.play when 'together' then 'pair' else 'team' end, false, v_name, v_c.id, (select auth.uid()))
	returning id into v_side;
	insert into public.tbl_entries (added_by, competition_id, entity_id, status)
	values ((select auth.uid()), v_c.id, v_side, p_status)
	returning id into v_id;
	return v_id;
end;
$$;
revoke all on function public.tdc_add_side(uuid, text, text) from public, anon;
grant execute on function public.tdc_add_side(uuid, text, text) to authenticated;

create function public.tdc_name_side(p_entry_id uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare
	v_s record;
begin
	select * into v_s from private.tdc_my_side(p_entry_id);
	update public.tbl_entities set name = private.tdc_check_side_name(v_s.competition_id, p_name, v_s.entity_id) where id = v_s.entity_id;
end;
$$;
revoke all on function public.tdc_name_side(uuid, text) from public, anon;
grant execute on function public.tdc_name_side(uuid, text) to authenticated;

-- A pair is fixed once one of its frames is in (UV, 19 Nov, "Doubles"); a
-- team's player once they have played for it
create function private.tdc_side_played(p_entity_id uuid, p_player_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
	select exists (
		select 1 from public.tbl_matches m
		join public.tbl_frames f on f.match_id = m.id
		where p_entity_id in (m.home_entity_id, m.away_entity_id)
			and f.status = 'complete'
			and (p_player_id is null or exists (
				select 1 from public.tbl_frame_participants fp where fp.frame_id = f.id and fp.player_id = p_player_id)));
$$;
revoke all on function private.tdc_side_played(uuid, uuid) from public, anon, authenticated;

-- Its matches started and not played yet take the side as it now is
create function private.tdc_side_changed(p_entity_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
	v_first uuid := (select player_id from public.tbl_members where entity_id = p_entity_id order by seat nulls last, created_at limit 1);
begin
	if (select kind from public.tbl_entities where id = p_entity_id) <> 'pair' then
		return;
	end if;
	if v_first is null and exists (select 1 from public.tbl_matches where p_entity_id in (home_entity_id, away_entity_id)) then
		raise exception 'Their match has started. Put the new player on first, then take this one off.';
	end if;
	-- The same entity written again: the old seats table follows it
	update public.tbl_matches set home_player_id = v_first, home_entity_id = home_entity_id where home_entity_id = p_entity_id;
	update public.tbl_matches set away_player_id = v_first, away_entity_id = away_entity_id where away_entity_id = p_entity_id;
end;
$$;
revoke all on function private.tdc_side_changed(uuid) from public, anon, authenticated;

-- A player put on a side, last in its order. One waiting for a side leaves the
-- list: their place is the side's now.
create function public.tdc_add_to_side(p_entry_id uuid, p_player_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
	v_s    record;
	v_n    integer;
	v_wait public.tbl_entries%rowtype;
	v_name text;
begin
	select * into v_s from private.tdc_my_side(p_entry_id);
	perform private.tdc_entry_lock(v_s.competition_id);
	if not exists (select 1 from public.tbl_players where id = p_player_id) then
		raise exception 'TDC (Error): no player with id %.', p_player_id;
	end if;
	select count(*) into v_n from public.tbl_members where entity_id = v_s.entity_id;
	if v_n >= v_s.room then
		raise exception '% is full.', (select display_name from private.tdc_side_person(v_s.entity_id));
	end if;
	if v_s.kind = 'pair' and private.tdc_side_played(v_s.entity_id, null) then
		raise exception 'This pair has played, so its players are fixed.';
	end if;
	select e.* into v_wait from public.tbl_entries e
	join public.tbl_entities x on x.id = e.entity_id and x.solo_player_id = p_player_id
	where e.competition_id = v_s.competition_id;
	if v_wait.id is not null then
		if v_wait.paid_ledger_id is not null then
			raise exception '% paid on the site for a place of their own. Refund it to their credits first; the fee is one a %.',
				(select display_name from public.tbl_players where id = p_player_id), private.tdc_side_word(v_s.competition_id);
		end if;
		perform public.tdc_remove_entrant(v_wait.id);
	end if;
	insert into public.tbl_members (added_by, player_id, entity_id, competition_id, seat, status, confirmed_at)
	values ((select auth.uid()), p_player_id, v_s.entity_id, v_s.competition_id,
		coalesce((select max(seat) from public.tbl_members where entity_id = v_s.entity_id), 0) + 1, 'active', now());
	perform private.tdc_side_changed(v_s.entity_id);
	select name into v_name from public.tbl_competitions where id = v_s.competition_id;
	perform private.tdc_notify(p_player_id, 'tournament', 'entered',
		'You have been entered in ' || v_name,
		'You are playing as ' || (select display_name from private.tdc_side_person(v_s.entity_id)) || '.',
		'/tournaments/bracket/?t=' || v_s.competition_id, null, v_s.competition_id, private.tdc_me());
end;
$$;
revoke all on function public.tdc_add_to_side(uuid, uuid) from public, anon;
grant execute on function public.tdc_add_to_side(uuid, uuid) to authenticated;

create function public.tdc_take_off_side(p_entry_id uuid, p_player_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
	v_s record;
begin
	select * into v_s from private.tdc_my_side(p_entry_id);
	if private.tdc_side_played(v_s.entity_id, case when v_s.kind = 'team' then p_player_id end) then
		raise exception '%', case when v_s.kind = 'pair' then 'This pair has played, so its players are fixed.'
			else (select display_name from public.tbl_players where id = p_player_id) || ' has played for this team, so they stay on it.' end;
	end if;
	delete from public.tbl_members where entity_id = v_s.entity_id and player_id = p_player_id;
	if not found then
		raise exception 'TDC (Error): they are not on it.';
	end if;
	update public.tbl_members m set seat = o.n
	from (select id, row_number() over (order by seat nulls last, created_at) as n from public.tbl_members where entity_id = v_s.entity_id) o
	where m.id = o.id and m.seat is distinct from o.n;
	perform private.tdc_side_changed(v_s.entity_id);
end;
$$;
revoke all on function public.tdc_take_off_side(uuid, uuid) from public, anon;
grant execute on function public.tdc_take_off_side(uuid, uuid) to authenticated;

-- Its players in this order: the first are the players, the rest reserves
create function public.tdc_order_side(p_entry_id uuid, p_player_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
	v_s record;
begin
	select * into v_s from private.tdc_my_side(p_entry_id);
	if (select count(*) from public.tbl_members where entity_id = v_s.entity_id) <> coalesce(cardinality(p_player_ids), 0)
		or exists (select 1 from public.tbl_members where entity_id = v_s.entity_id and player_id <> all (p_player_ids)) then
		raise exception 'TDC (Error): its players have changed. Open it again.';
	end if;
	if v_s.kind = 'pair' and private.tdc_side_played(v_s.entity_id, null) then
		raise exception 'This pair has played, so its players are fixed.';
	end if;
	update public.tbl_members m set seat = o.n
	from unnest(p_player_ids) with ordinality as o(id, n)
	where m.entity_id = v_s.entity_id and m.player_id = o.id and m.seat is distinct from o.n;
	perform private.tdc_side_changed(v_s.entity_id);
end;
$$;
revoke all on function public.tdc_order_side(uuid, uuid[]) from public, anon;
grant execute on function public.tdc_order_side(uuid, uuid[]) to authenticated;

create function public.tdc_set_side_captain(p_entry_id uuid, p_player_id uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
	v_s record;
begin
	select * into v_s from private.tdc_my_side(p_entry_id);
	update public.tbl_members set is_captain = coalesce(p_on, false) where entity_id = v_s.entity_id and player_id = p_player_id;
	if not found then
		raise exception 'TDC (Error): they are not on it.';
	end if;
end;
$$;
revoke all on function public.tdc_set_side_captain(uuid, uuid, boolean) from public, anon;
grant execute on function public.tdc_set_side_captain(uuid, uuid, boolean) to authenticated;

-- Every pair and team entered, with its players in order, for the page. Full
-- names are for whoever runs it, as on the players' list.
create function public.tdc_tournament_sides(p_tournament_id uuid)
returns table (entrant_id uuid, entity_id uuid, name text, display_name text, picture_path text, members jsonb)
language sql stable security definer set search_path = '' as $$
	select e.id, x.id, x.name, s.display_name, x.picture_path,
		coalesce((select jsonb_agg(jsonb_build_object('player_id', p.id, 'display_name', p.display_name,
				'full_name', case when r.runs then nullif(trim(concat_ws(' ', p.first_name, p.last_name)), '') end,
				'avatar_path', p.avatar_path, 'has_account', p.user_id is not null, 'captain', m.is_captain, 'seat', m.seat)
				order by m.seat nulls last, m.created_at)
			from public.tbl_members m join public.tbl_players p on p.id = m.player_id
			where m.entity_id = x.id), '[]'::jsonb)
	from public.tbl_entries e
	join public.tbl_entities x on x.id = e.entity_id and x.kind <> 'solo' and not x.saved
	cross join lateral private.tdc_side_person(x.id) s
	cross join (select coalesce(private.tdc_can_run_tournament(p_tournament_id), false) as runs) r
	where e.competition_id = p_tournament_id and private.tdc_is_tournament(p_tournament_id)
		and (select auth.uid()) is not null
		and (r.runs or e.status in ('confirmed', 'interested'));
$$;
revoke all on function public.tdc_tournament_sides(uuid) from public, anon;
grant execute on function public.tdc_tournament_sides(uuid) to authenticated;

-- Who may change a side's picture (and, with step 6, its line-ups): whoever
-- runs its tournament, as the league's director for a league team

CREATE OR REPLACE FUNCTION private.tdc_can_control_team(p_team_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- A team's entry has the team's id; so has a singles season player's
	-- entry, their team of one's.
	select exists (
			select 1 from public.tbl_entries t
			where t.id = p_team_id
				and private.tdc_is_league_season(t.competition_id)
				and private.tdc_can_run_league(t.competition_id)
		)
		or exists (
			select 1
			from public.tbl_members e
			join public.tbl_players p on p.id = e.player_id
			where e.entity_id = p_team_id
				and e.is_captain
				and e.status = 'active'
				and p.user_id = (select auth.uid())
		)
		-- A pair or team entered in a tournament: whoever runs it (20261213140000)
		or exists (
			select 1 from public.tbl_entities x
			where x.id = p_team_id and x.kind in ('pair', 'team') and not x.saved
				and x.competition_id is not null
				and private.tdc_is_tournament(x.competition_id)
				and private.tdc_can_run_tournament(x.competition_id)
		)
		-- A team of one's player is its captain (private.tdc_singles_team_of_one).
		or exists (
			select 1
			from public.tbl_entries t
			join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
			join public.tbl_players p on p.id = so.solo_player_id
			where t.id = p_team_id
				and private.tdc_is_league_season(t.competition_id)
				and t.status = 'confirmed'
				and p.user_id = (select auth.uid())
		);
$function$;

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
		raise exception 'Only the team''s captain or whoever runs it can change its picture.';
	end if;

	select picture_path into v_old from public.tbl_entities where id = p_team_id;

	-- The check constraint says the same; said here in words.
	if p_path is not null and p_path not like p_team_id::text || '/%' then
		raise exception 'TDC (Error): a team''s picture must be in its own folder.';
	end if;

	-- A singles season's team of one is its player's entry: it has no name or
	-- picture of its own in the new tables (stage 3, row 4).
	if not exists (select 1 from public.tbl_entities where id = p_team_id and (kind = 'team' or (kind = 'pair' and not saved))) then
		raise exception 'In a singles league a player''s team is the player: it has no picture of its own.';
	end if;

	update public.tbl_entities set picture_path = p_path where id = p_team_id;
	return v_old;
end;
$function$;

-- ── 3. Everywhere a side was read as a player ──
-- Told about a pair or team, each of its players is told

CREATE OR REPLACE FUNCTION private.tdc_notify(p_player_id uuid, p_category text, p_kind text, p_title text, p_body text DEFAULT NULL::text, p_link text DEFAULT NULL::text, p_match_id uuid DEFAULT NULL::uuid, p_tournament_id uuid DEFAULT NULL::uuid, p_actor_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_has_account boolean;
	v_id uuid;
begin
	if p_player_id is null then return null; end if;

	-- A pair or team: each of its players (20261213140000)
	if not exists (select 1 from public.tbl_players where id = p_player_id) then
		select (array_agg(x.told) filter (where x.told is not null))[1] into v_id
		from (
			select private.tdc_notify(m.player_id, p_category, p_kind, p_title, p_body, p_link, p_match_id, p_tournament_id, p_actor_id) as told
			from public.tbl_members m where m.entity_id = p_player_id
		) x;
		return v_id;
	end if;

	-- Telling somebody what they just did themselves.
	if p_actor_id is not null and p_actor_id = p_player_id then
		return null;
	end if;

	-- A walk-in has no account and can never read this, so the row would be
	-- unreachable. tdc_merge_players carries a walk-in's history into a real
	-- account when they sign up, but it cannot deliver messages backwards in
	-- time, and a pile of unread rows arriving on day one is noise.
	select user_id is not null into v_has_account
	from public.tbl_players where id = p_player_id;

	if v_has_account is not true then
		return null;
	end if;

	insert into public.tbl_notifications
		(player_id, category, kind, title, body, link, match_id, tournament_id, competition_id)
	values
		(p_player_id, p_category, p_kind, trim(p_title), p_body, p_link,
		 p_match_id, p_tournament_id,
		 -- Its competition (stage 3, row 5): the tournament's, else the league
		 -- season its link names (?s=), as the mirror read it.
		 coalesce(p_tournament_id, (
			select c.id from public.tbl_competitions c
			where p_link ~ '[?&]s=[0-9a-f-]{36}'
				and c.id = substring(p_link from '[?&]s=([0-9a-f-]{36})')::uuid)))
	returning id into v_id;

	return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_tournament_draw(p_tournament_id uuid)
 RETURNS TABLE(fixture_id uuid, bracket text, round integer, "position" integer, home_entrant_id uuid, home_name text, home_seed integer, home_source text, away_entrant_id uuid, away_name text, away_seed integer, away_source text, match_id uuid, match_status text, home_frames integer, away_frames integer, overridden boolean, override_stale boolean, override_reason text, card_state text, published boolean, needs_approval boolean, objection boolean, winner_entrant_id uuid, advanced_entrant_id uuid, advance_reason text, home_feeder_id uuid, home_feeder_bracket text, home_feeder_round integer, home_feeder_position integer, away_feeder_id uuid, away_feeder_bracket text, away_feeder_round integer, away_feeder_position integer, home_avatar text, home_full_name text, away_avatar text, away_full_name text, home_player_id uuid, away_player_id uuid, home_surname text, away_surname text, track_breaks boolean, first_break_side text, pool smallint, table_no integer, table_manual boolean, break_side_now text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select f.id, f.bracket, f.round, f.position,
		-- A slot an entrant fills says so in today's word.
		f.home_entry_id, hp.display_name, he.seed,
		case f.home_source_type when 'entry' then 'entrant' else f.home_source_type end,
		f.away_entry_id, ap.display_name, ae.seed,
		case f.away_source_type when 'entry' then 'entrant' else f.away_source_type end,
		f.match_id, m.status,
		s.home_score, s.away_score,
		coalesce(s.overridden, false), coalesce(s.stale, false), o.reason,
		cs->>'state',
		coalesce((cs->>'published')::boolean, false),
		coalesce(m.rules->>'approval_mode', 'none') in ('coordinator_approval', 'both'),
		cs ? 'objection',
		(select x.winner_entrant_id from private.tdc_fixture_outcome(f.id) x),
		f.advanced_entry_id, f.advance_reason,
		hf.id, hf.bracket, hf.round, hf.position,
		af.id, af.bracket, af.round, af.position,
		hp.avatar_path, nullif(trim(concat_ws(' ', hp.first_name, hp.last_name)), ''),
		ap.avatar_path, nullif(trim(concat_ws(' ', ap.first_name, ap.last_name)), ''),
		coalesce(hx.solo_player_id, hx.id), coalesce(ax.solo_player_id, ax.id),
		nullif(trim(hp.last_name), ''), nullif(trim(ap.last_name), ''),
		case when m.id is not null then coalesce((m.rules->>'track_breaks')::boolean, false) end,
		m.first_break_side,
		f.pool,
		ft.number, coalesce(ft.manual, f.no_table),
		case when m.id is not null and m.status not in ('complete', 'abandoned')
				and coalesce((m.rules->>'track_breaks')::boolean, false)
			then coalesce(bn.break_side,
				case when bn.frame_no > 1 and not bn.prev_recorded
						and m.rules->>'break_determination' in ('winner_breaks', 'loser_breaks')
					then null
					else private.tdc_break_side_for_frame(m.id, bn.frame_no) end) end
	from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	-- A tournament fixture has one table at most (a table is a venue's, §8;
	-- tables need a venue, UV 3 Dec). Set by hand to none is the fixture's own.
	left join lateral (
		select vt.number, ftx.manual
		from public.tbl_fixture_tables ftx
		join public.tbl_venue_tables vt on vt.id = ftx.table_id
		where ftx.fixture_id = f.id
		limit 1
	) ft on true
	left join public.tbl_matches m              on m.id = f.match_id
	left join lateral (
		select n.frame_no,
			(select fr.break_side from public.tbl_frames fr
				where fr.match_id = m.id and fr.frame_no = n.frame_no
					and fr.status in ('pending', 'in_progress')
				limit 1) as break_side,
			exists (select 1 from public.tbl_frames fr
				where fr.match_id = m.id and fr.frame_no = n.frame_no - 1) as prev_recorded
		from (select greatest(coalesce(
			(select min(fr.frame_no) from public.tbl_frames fr
				where fr.match_id = m.id and fr.status in ('pending', 'in_progress')),
			(select max(fr.frame_no) from public.tbl_frames fr where fr.match_id = m.id) + 1,
			1),
			(select ov.home_score + ov.away_score + 1 from public.tbl_match_result_override ov
				where ov.match_id = m.id)) as frame_no) n
	) bn on m.id is not null
	left join lateral private.tdc_match_score(f.match_id) s on f.match_id is not null
	left join lateral (select private.tdc_card_state(f.match_id) as cs) c on f.match_id is not null
	left join public.tbl_match_result_override o on o.match_id = f.match_id
	left join public.tbl_entries he             on he.id = f.home_entry_id
	left join public.tbl_entities hx            on hx.id = he.entity_id
	left join lateral private.tdc_side_person(hx.id) hp on true
	left join public.tbl_entries ae             on ae.id = f.away_entry_id
	left join public.tbl_entities ax            on ax.id = ae.entity_id
	left join lateral private.tdc_side_person(ax.id) ap on true
	left join public.tbl_fixtures hf on hf.id = f.home_source_ref
		and f.home_source_type in ('winner_of', 'loser_of')
	left join public.tbl_fixtures af on af.id = f.away_source_ref
		and f.away_source_type in ('winner_of', 'loser_of')
	where st.competition_id = p_tournament_id and private.tdc_is_tournament(p_tournament_id)
	order by f.bracket, f.round, f.position;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_tournament_table(p_tournament_id uuid)
 RETURNS TABLE(pool smallint, entrant_id uuid, player_id uuid, display_name text, avatar_path text, vars jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with fx as (
		select f.pool, f.home_entry_id as home_entrant_id, f.away_entry_id as away_entrant_id,
			f.advanced_entry_id as advanced_entrant_id, f.advance_reason,
			f.match_id is not null and private.tdc_is_published(f.match_id) as published,
			s.home_score, s.away_score
		from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		left join lateral private.tdc_match_score(f.match_id) s on f.match_id is not null
		where st.competition_id = p_tournament_id and f.bracket = 'group'
			and private.tdc_is_tournament(p_tournament_id)
			and f.home_entry_id is not null and f.away_entry_id is not null
	),
	sides as (
		select pool, home_entrant_id as me, advanced_entrant_id as won_by, advance_reason as why,
			published, home_score as mine, away_score as theirs from fx
		union all
		select pool, away_entrant_id, advanced_entrant_id, advance_reason,
			published, away_score, home_score from fx
		union all
		-- A Swiss bye (28 Nov) is a win, with no frames.
		select f.pool, f.advanced_entry_id, f.advanced_entry_id, 'bye', false, null::integer, null::integer
		from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where st.competition_id = p_tournament_id and f.bracket = 'group'
			and private.tdc_is_tournament(p_tournament_id)
			and f.advance_reason = 'bye' and f.advanced_entry_id is not null
	),
	results as (
		select pool, me,
			case
				when won_by is not null and why in ('walkover', 'withdrawal', 'decision', 'bye')
					then case when won_by = me then 'W' else 'L' end
				when won_by is null and published
					then case when mine > theirs then 'W' when mine < theirs then 'L' else 'D' end
			end as res,
			case when won_by is null and published then mine end as fw,
			case when won_by is null and published then theirs end as fl,
			(won_by = me and why = 'walkover') as wo
		from sides
	),
	counts as (
		select pool, me,
			count(res)::integer as played,
			count(*) filter (where res = 'W')::integer as won,
			count(*) filter (where res = 'D')::integer as drawn,
			count(*) filter (where res = 'L')::integer as lost,
			coalesce(sum(fw), 0)::integer as frames_won,
			coalesce(sum(fl), 0)::integer as frames_lost,
			count(*) filter (where wo)::integer as walkovers
		from results
		group by pool, me
	)
	select c.pool, c.me, p.id, p.display_name, p.avatar_path,
		jsonb_build_object(
			'points', 3 * c.won + c.drawn,
			'matches_played', c.played,
			'matches_won', c.won,
			'matches_drawn', c.drawn,
			'matches_lost', c.lost,
			'frames_played', c.frames_won + c.frames_lost,
			'frames_won', c.frames_won,
			'frames_lost', c.frames_lost,
			'walkovers_won', c.walkovers)
	from counts c
	join public.tbl_entries e on e.id = c.me
	join public.tbl_entities x on x.id = e.entity_id
	cross join lateral private.tdc_side_person(x.id) p
	where (select auth.uid()) is not null
		or exists (select 1 from public.tbl_competitions t where t.id = p_tournament_id and t.is_listed)
	order by c.pool, p.display_name;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_tournament_entrants(p_tournament_id uuid)
 RETURNS TABLE(entrant_id uuid, player_id uuid, display_name text, first_name text, last_name text, player_type text, has_account boolean, status text, paid boolean, paid_at timestamp with time zone, seed integer, notes text, avatar_path text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select e.id, p.id, p.display_name, p.first_name, p.last_name, p.player_type,
		p.user_id is not null, e.status, e.paid_at is not null, e.paid_at, e.seed, null::text,
		p.avatar_path
	from public.tbl_entries e
	join public.tbl_entities x on x.id = e.entity_id
	cross join lateral private.tdc_side_person(x.id) p
	where e.competition_id = p_tournament_id
		and private.tdc_is_tournament(p_tournament_id)
		and private.tdc_can_run_tournament(p_tournament_id)
	order by e.seed nulls last, p.display_name;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_fixture_candidates(p_fixture_id uuid)
 RETURNS TABLE(entrant_id uuid, display_name text, status text, paid boolean, seed integer, already_in text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f public.tbl_fixtures%rowtype;
	v_t uuid;
begin
	select f.* into v_f from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	where f.id = p_fixture_id and private.tdc_is_tournament(st.competition_id);
	if v_f.id is null then
		raise exception 'TDC (Error): fixture % not found.', p_fixture_id;
	end if;
	v_t := (select st.competition_id from public.tbl_stages st where st.id = v_f.stage_id);

	if not private.tdc_can_run_tournament(v_t) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;

	return query
	select e.id, p.display_name, e.status, e.paid_at is not null, e.seed,
		(select string_agg(
				f2.bracket || ' ' || f2.round || '-' || f2."position", ', '
				order by f2.round, f2."position")
			from public.tbl_fixtures f2
			join public.tbl_stages s2 on s2.id = f2.stage_id
			where s2.competition_id = v_t
				and f2.id <> p_fixture_id
				and (f2.home_entry_id = e.id or f2.away_entry_id = e.id))
	from public.tbl_entries e
	join public.tbl_entities x on x.id = e.entity_id
	cross join lateral private.tdc_side_person(x.id) p
	where e.competition_id = v_t
		-- Somebody who withdrew is still offered: a TD correcting a withdrawal
		-- entered by mistake needs to be able to put them back, and the status
		-- is returned so the page can say what it is.
		and e.id is distinct from v_f.home_entry_id
		and e.id is distinct from v_f.away_entry_id
	order by e.seed nulls last, p.display_name;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_tournament_follow(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select jsonb_build_object(
		'id', t.id,
		'name', t.name,
		'format', st.format,
		'status', t.status,
		'starts_at', st.starts_at,
		'max_entrants', t.max_entries,
		'discipline', tr.rules ->> 'discipline',
		'win_condition_type', tr.rules ->> 'win_condition_type',
		'win_condition_target', tr.rules -> 'win_condition_target',
		'short_code', t.short_code,
		'picture_path', t.picture_path,
		'directors', coalesce((
			select jsonb_agg(jsonb_build_object(
					'player_id', p.id,
					'display_name', p.display_name,
					'avatar_path', p.avatar_path)
				order by p.display_name)
			from public.tbl_competition_roles r
			join public.tbl_players p on p.id = r.player_id
			where r.competition_id = t.id and r.role = 'director'), '[]'::jsonb),
		'has_draw', exists (
			select 1 from public.tbl_fixtures f
			join public.tbl_stages fs on fs.id = f.stage_id where fs.competition_id = t.id),
		'started', t.status in ('in_progress', 'complete') or exists (
			select 1 from public.tbl_fixtures f
			join public.tbl_stages fs on fs.id = f.stage_id
			where fs.competition_id = t.id
				and (f.match_id is not null or f.advance_reason in ('walkover', 'withdrawal', 'decision'))),
		'entrants', coalesce((
			select jsonb_agg(jsonb_build_object(
					'player_id', p.id,
					'entrant_id', e.id,
					'display_name', p.display_name,
					'avatar_path', p.avatar_path,
					'status', e.status)
				order by e.status, e.created_at, p.display_name)
			from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			cross join lateral private.tdc_side_person(x.id) p
			where e.competition_id = t.id and e.status in ('confirmed', 'interested')), '[]'::jsonb)
	)
	from public.tbl_competitions t
	left join public.tbl_stages st on st.competition_id = t.id and st.position = 1
	-- No round: the tournament's own rules.
	cross join lateral (select private.tdc_rules_for_round(t.id, null, null) as rules) tr
	where t.id = p_tournament_id and private.tdc_is_tournament(t.id)
		and auth.uid() is not null;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_tournament_history(p_tournament_id uuid)
 RETURNS TABLE(tournament_id uuid, name text, starts_at timestamp with time zone, status text, entrants integer, winner_player_id uuid, winner_name text, winner_avatar text, runner_up_player_id uuid, runner_up_name text, runner_up_avatar text, poster_open boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with me as (
		select series_id from public.tbl_competitions where id = p_tournament_id and private.tdc_is_tournament(id)
	),
	nights as (
		select t.id, t.name, st.starts_at, t.created_at
		from public.tbl_competitions t
		cross join me
		left join public.tbl_stages st on st.competition_id = t.id and st.position = 1
		where me.series_id is not null
			and t.series_id = me.series_id
			and t.id <> p_tournament_id
	),
	finals as (
		select distinct on (fs.competition_id) fs.competition_id as tournament_id, f.id as fixture_id
		from public.tbl_fixtures f
		join public.tbl_stages fs on fs.id = f.stage_id
		join nights n on n.id = fs.competition_id
		where f.bracket = 'main'
		order by fs.competition_id, f.round desc, f.position
	),
	outcomes as (
		select fi.tournament_id, o.winner_entrant_id, o.loser_entrant_id
		from finals fi
		cross join lateral private.tdc_fixture_outcome(fi.fixture_id) o
		where o.decided
	)
	select
		n.id,
		n.name,
		n.starts_at,
		private.tdc_tournament_status(n.id),
		(select count(*)::integer from public.tbl_entries e
			where e.competition_id = n.id and e.status <> 'withdrawn'),
		case when exists (select 1 from public.tbl_players z where z.id = pw.id) then pw.id end, pw.display_name, pw.avatar_path,
		case when exists (select 1 from public.tbl_players z where z.id = pl.id) then pl.id end, pl.display_name, pl.avatar_path,
		exists (select 1 from public.tbl_posters p
			where p.competition_id = n.id
				and (p.is_public or private.tdc_can_run_tournament(n.id)))
	from nights n
	left join outcomes o on o.tournament_id = n.id
	left join public.tbl_entries ew on ew.id = o.winner_entrant_id
	left join public.tbl_entities xw on xw.id = ew.entity_id
	left join lateral private.tdc_side_person(xw.id) pw on true
	left join public.tbl_entries el on el.id = o.loser_entrant_id
	left join public.tbl_entities xl on xl.id = el.entity_id
	left join lateral private.tdc_side_person(xl.id) pl on true
	order by coalesce(n.starts_at, n.created_at) desc, n.created_at desc;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_poster_snapshot(p_tournament_id uuid, p_include_entrants boolean, p_include_draw boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t      record;
	v_venue  text;
	v_out    jsonb;
	v_live   integer;
	v_conf   integer;
begin
	select t.id, t.venue_id, t.name, st.format, st.starts_at, t.max_entries as max_entrants,
		t.entry_fee_credits, case t.entry_mode when 'director_only' then 'td_only' else t.entry_mode end as entry_mode,
		t.sanctioned, st.third_place,
		private.tdc_rules_for_round(t.id, null, null) as rules   -- no round: the tournament's own
	into v_t
	from public.tbl_competitions t
	left join public.tbl_stages st on st.competition_id = t.id and st.position = 1
	where t.id = p_tournament_id and private.tdc_is_tournament(t.id);
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	select name into v_venue from public.tbl_venues where id = v_t.venue_id;

	select count(*) filter (where status <> 'withdrawn'),
		count(*) filter (where status = 'confirmed')
	into v_live, v_conf
	from public.tbl_entries
	where competition_id = p_tournament_id;

	-- The tournament itself. Always included: this is the poster.
	--
	-- Note what is absent. No notes — those are the TD's. No entry fee in
	-- credits as a bare number without the venue context to read it. No
	-- created_by, no venue_id, no ids of any kind except the tournament's own,
	-- which is already in the address, those of the venues it is played at,
	-- for the links to their pages, and (24 Nov) the players', for the links
	-- to their profiles.
	v_out := jsonb_build_object(
		'version', 5,
		'tournament_id', v_t.id,
		'name', v_t.name,
		'format', v_t.format,
		'status', private.tdc_tournament_status(v_t.id),
		'starts_at', v_t.starts_at,
		'venue_name', v_venue,
		'venues', private.tdc_tournament_venue_list(v_t.id),
		'max_entrants', v_t.max_entrants,
		'entry_fee_credits', v_t.entry_fee_credits,
		'entry_mode', v_t.entry_mode,
		'sanctioned', v_t.sanctioned,
		'third_place', v_t.third_place,
		-- Counts, not names. UV: "the poster page is just the tournament
		-- information and maybe how many confirmed/interested entrants there
		-- are" — which is also what a poster advertising for entries needs.
		'entrants', jsonb_build_object(
			'total', v_live,
			'confirmed', v_conf,
			'interested', v_live - v_conf),
		-- The ruleset, filtered to what a player is told. Shot clock yes,
		-- dispute window no. See the player_facing work in TDCMatchDef — until
		-- that flag exists, the list is held here and this is the only caller.
		'rules', private.tdc_poster_rules(v_t.rules),
		-- How many rounds the main bracket has, so a round can be named.
		'rounds', (
			select max(f.round) from public.tbl_fixtures f
			join public.tbl_stages st on st.id = f.stage_id
			where st.competition_id = p_tournament_id and f.bracket = 'main'),
		-- The rounds with rules of their own, through the same filter.
		'round_rules', coalesce((
			select jsonb_agg(jsonb_build_object(
				'bracket', rr.bracket,
				'round', rr.round,
				'rules', private.tdc_poster_rules(private.tdc_rules_for_round(p_tournament_id, rr.bracket, rr.round)))
				order by rr.bracket, rr.round)
			from public.tbl_round_rules rr
			join public.tbl_stages st on st.id = rr.stage_id
			where st.competition_id = p_tournament_id and st.position = 1
		), '[]'::jsonb),
		-- Who runs it, as the league join page shows a league's.
		'officials', coalesce((
			select jsonb_agg(jsonb_build_object(
				'name', p.display_name,
				'player_id', p.id,
				'role', rt.name,
				'avatar_path', p.avatar_path)
				order by rt.rank desc, p.display_name)
			from public.tbl_competition_roles r
			join public.tbl_players p on p.id = r.player_id
			join public.tbl_competition_role_types rt on rt.key = r.role
			where r.competition_id = p_tournament_id
		), '[]'::jsonb)
	);

	-- Who is in it, by display name only. Opt-in, because UV's considered
	-- answer was that the real entrant list is the TD's.
	if p_include_entrants then
		v_out := v_out || jsonb_build_object('entrant_names', coalesce((
			select jsonb_agg(p.display_name order by e.seed nulls last, p.display_name, p.id)
			from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			cross join lateral private.tdc_side_person(x.id) p
			where e.competition_id = p_tournament_id and e.status <> 'withdrawn'
		), '[]'::jsonb))
		-- Each name's player, in the same order (24 Nov), for the link to their
		-- profile. Beside the names rather than in place of them, so a page or
		-- the designer text that reads entrant_names is unchanged.
		|| jsonb_build_object('entrant_ids', coalesce((
			select jsonb_agg((select z.id from public.tbl_players z where z.id = p.id) order by e.seed nulls last, p.display_name, p.id)
			from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			cross join lateral private.tdc_side_person(x.id) p
			where e.competition_id = p_tournament_id and e.status <> 'withdrawn'
		), '[]'::jsonb))
		-- Each name's status and picture, in the same order (24 Nov), so the
		-- page can list Confirmed and Interested apart, with faces.
		|| jsonb_build_object('entrant_statuses', coalesce((
			select jsonb_agg(e.status order by e.seed nulls last, p.display_name, p.id)
			from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			cross join lateral private.tdc_side_person(x.id) p
			where e.competition_id = p_tournament_id and e.status <> 'withdrawn'
		), '[]'::jsonb))
		|| jsonb_build_object('entrant_avatars', coalesce((
			select jsonb_agg(p.avatar_path order by e.seed nulls last, p.display_name, p.id)
			from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			cross join lateral private.tdc_side_person(x.id) p
			where e.competition_id = p_tournament_id and e.status <> 'withdrawn'
		), '[]'::jsonb));
	end if;

	-- The draw, with whatever has been decided. Opt-in. Scores come from
	-- tdc_tournament_draw, which reads through tdc_match_score, so a TD's
	-- hand-set result appears here the same as a counted one.
	if p_include_draw then
		v_out := v_out || jsonb_build_object('draw', coalesce((
			select jsonb_agg(jsonb_build_object(
				'bracket', d.bracket,
				'round', d.round,
				'position', d."position",
				'home', d.home_name,
				'away', d.away_name,
				-- Each side's player (24 Nov), for the link to their profile.
				'home_player_id', (select z.id from public.tbl_players z where z.id = d.home_player_id),
				'away_player_id', (select z.id from public.tbl_players z where z.id = d.away_player_id),
				-- Each side's picture (24 Nov), as the entrants have theirs.
				'home_avatar', d.home_avatar,
				'away_avatar', d.away_avatar,
				'home_frames', d.home_frames,
				'away_frames', d.away_frames,
				-- Resolved to a name here: the draw returns an entrant id, and
				-- an id has no business in something a stranger reads.
				'winner', case
					when d.winner_entrant_id is null then null
					when d.winner_entrant_id = d.home_entrant_id then d.home_name
					when d.winner_entrant_id = d.away_entrant_id then d.away_name
				end,
				'match_status', d.match_status,
				-- So a poster generated mid-tournament can mark a result that
				-- has not been published as not yet official, rather than
				-- presenting it as settled.
				'published', d.published,
				-- A hand-set result is shown as one. The TD's score advances
				-- the bracket either way, and disguising it would be worse.
				'set_by_hand', d.overridden)
				order by d.bracket, d.round, d."position")
			from public.tdc_tournament_draw(p_tournament_id) d
		), '[]'::jsonb));
	end if;

	return v_out;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_competitions_list(p_limit integer DEFAULT 200)
 RETURNS TABLE(id uuid, kind text, name text, season text, picture_path text, status text, starts_on date, ends_on date, starts_at timestamp with time zone, discipline text, team_size integer, format text, venues jsonb, confirmed integer, interested integer, max_entries integer, entry_mode text, i_run_it boolean, my_status text, mine boolean, needs_me boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with me as (
		select p.id from public.tbl_players p where p.user_id = (select auth.uid())
	),
	leagues as (
		select s.id, 'league'::text as kind, l.name, s.name as season, l.picture_path,
			s.status, s.starts_on, s.ends_on, null::timestamptz as starts_at,
			private.tdc_rules_for_league_season(s.id) ->> 'discipline' as discipline,
			private.tdc_team_size(private.tdc_rules_for_league_season(s.id)) as team_size,
			s.schedule ->> 'format' as format,
			private.tdc_season_venue_list(s.id) as venues,
			private.tdc_league_active_players(s.id) as confirmed,
			(select count(*)::integer from private.tdc_season_entrants(s.id) n where n.status = 'interested') as interested,
			s.max_entries, s.entry_mode,
			private.tdc_can_run_league(s.id) as i_run_it,
			e.status as my_status,
			(private.tdc_can_run_league(s.id) or e.league_season_id is not null) as mine,
			coalesce(e.status = 'active' and e.confirmed_at is null, false) as needs_me,
			coalesce(s.starts_on, s.created_at::date) as sort_day, s.created_at
		from public.tbl_competitions s
		join public.tbl_series l on l.id = s.series_id and l.called = 'league'
		left join private.tdc_league_entrant((select id from me)) e on e.league_season_id = s.id
		where (
				-- one I run or am in
				private.tdc_can_run_league(s.id) or e.league_season_id is not null
				-- Visible to public: everyone's, signed out too
				or s.is_listed
			)
	),
	tournaments as (
		select t.id, 'tournament'::text as kind, t.name,
			case when ts.recurring or ts.name_own then ts.name end as season, t.picture_path,
			private.tdc_tournament_status(t.id) as status, t.starts_on, t.ends_on, st.starts_at,
			(ts.rules || t.rules) ->> 'discipline' as discipline,
			coalesce(t.side_size, 1)::integer as team_size,
			st.format,
			private.tdc_tournament_venue_list(t.id) as venues,
			(select count(*)::integer from public.tbl_entries n where n.competition_id = t.id and n.status = 'confirmed') as confirmed,
			(select count(*)::integer from public.tbl_entries n where n.competition_id = t.id and n.status = 'interested') as interested,
			t.max_entries, t.entry_mode,
			private.tdc_can_run_tournament(t.id) as i_run_it,
			my.status as my_status,
			(private.tdc_can_run_tournament(t.id) or my.status is not null) as mine,
			false as needs_me,
			coalesce(st.starts_at, t.created_at)::date as sort_day, t.created_at
		from public.tbl_competitions t
		join public.tbl_series ts on ts.id = t.series_id and ts.called = 'tournament'
		left join public.tbl_stages st on st.competition_id = t.id and st.position = 1
		left join lateral (
			select n.status from public.tbl_entries n
			join public.tbl_entities x on x.id = n.entity_id
			where n.competition_id = t.id and private.tdc_on_side(x.id, (select id from me))
			order by (n.status = 'withdrawn'), n.created_at
			limit 1
		) my on true
		where t.night_stage_id is null
			and (
				-- one I run or am entered in
				private.tdc_can_run_tournament(t.id) or my.status is not null
				-- Visible to public: everyone's, signed out too
				or t.is_listed
			)
	)
	select r.id, r.kind, r.name, r.season, r.picture_path, r.status, r.starts_on, r.ends_on, r.starts_at,
		r.discipline, r.team_size, r.format, r.venues, r.confirmed, r.interested, r.max_entries, r.entry_mode,
		r.i_run_it, r.my_status, r.mine, r.needs_me
	from (select * from leagues union all select * from tournaments) r
	order by r.sort_day desc, r.created_at desc
	limit greatest(1, least(coalesce(p_limit, 200), 500));
$function$;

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
				or private.tdc_league_season_of_match(m.id) is not null
				-- a social one, which is on no schedule (20261213130000)
				or private.tdc_social_team_match(m.id))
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
		join public.tbl_entities pr on pr.id = s.entity_id and pr.kind in ('pair', 'team') and not pr.saved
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
			coalesce(r.captain_side is not null and not private.tdc_social_team_match(r.id) and not exists (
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
						and private.tdc_on_side(x.id, (select id from me))
						and e.status <> 'withdrawn'
				))
		), '[]'::jsonb)
	);
$function$;

CREATE OR REPLACE FUNCTION public.tdc_my_tournaments(p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, name text, format text, status text, status_manual boolean, starts_at timestamp with time zone, venue_name text, entrants integer, i_run_it boolean, poster_open boolean, venues jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with me as (
		select id from public.tbl_players where user_id = (select auth.uid())
	)
	select t.id, t.name, st.format,
		private.tdc_tournament_status(t.id),
		t.status_manual,
		st.starts_at, v.name,
		(select count(*)::integer from public.tbl_entries e
			where e.competition_id = t.id and e.status <> 'withdrawn'),
		private.tdc_can_run_tournament(t.id),
		exists (
			select 1 from public.tbl_posters p
			where p.competition_id = t.id
				and (p.is_public or private.tdc_can_run_tournament(t.id))
		),
		private.tdc_tournament_venue_list(t.id)
	from public.tbl_competitions t
	join public.tbl_series ts on ts.id = t.series_id and ts.called = 'tournament'
	left join public.tbl_stages st on st.competition_id = t.id and st.position = 1
	left join public.tbl_venues v on v.id = t.venue_id
	where (select id from me) is not null
		and (
			private.tdc_can_run_tournament(t.id)
			or exists (
				select 1 from public.tbl_entries e
				join public.tbl_entities x on x.id = e.entity_id
				where e.competition_id = t.id and private.tdc_on_side(x.id, (select id from me))
			)
		)
	order by coalesce(st.starts_at, t.created_at) desc
	limit greatest(1, least(coalesce(p_limit, 50), 200));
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
	select t.id, t.name, st.format, st.starts_at, v.name,
		(select count(*)::integer from public.tbl_entries e
			where e.competition_id = t.id and e.status <> 'withdrawn'),
		t.max_entries, t.entry_mode,
		private.tdc_tournament_venue_list(t.id)
	from public.tbl_competitions t
	join public.tbl_series ts on ts.id = t.series_id and ts.called = 'tournament'
	left join public.tbl_stages st on st.competition_id = t.id and st.position = 1
	join public.tbl_posters p on p.competition_id = t.id and p.is_public
	left join public.tbl_venues v on v.id = t.venue_id
	where (select id from me) is not null
		and t.is_listed
		and t.entry_mode <> 'director_only'
		and (
			private.tdc_tournament_status(t.id) = 'open'
			or (not t.status_manual and private.tdc_tournament_status(t.id) = 'draft')
		)
		and not private.tdc_tournament_play_started(t.id)
		and not private.tdc_can_run_tournament(t.id)
		and not exists (
			select 1 from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			where e.competition_id = t.id and private.tdc_on_side(x.id, (select id from me))
		)
	order by st.starts_at nulls last, t.created_at
	limit greatest(1, least(coalesce(p_limit, 50), 200));
$function$;

CREATE OR REPLACE FUNCTION public.tdc_search_entrants(p_tournament_id uuid, p_query text, p_limit integer DEFAULT 20)
 RETURNS TABLE(id uuid, display_name text, full_name text, surname text, player_type text, has_account boolean, avatar_path text, already_in boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select p.id,
		p.display_name,
		nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
		nullif(trim(p.last_name), ''),
		p.player_type,
		p.user_id is not null,
		p.avatar_path,
		exists (
			select 1 from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			where e.competition_id = p_tournament_id and private.tdc_on_side(x.id, p.id)
				and private.tdc_is_tournament(e.competition_id)
		)
	from public.tbl_players p
	where private.tdc_can_run_tournament(p_tournament_id)
		and char_length(trim(coalesce(p_query, ''))) >= 2
		and (
			p.display_name ilike '%' || trim(p_query) || '%'
			or coalesce(p.first_name, '') ilike '%' || trim(p_query) || '%'
			or coalesce(p.last_name, '')  ilike '%' || trim(p_query) || '%'
		)
	-- People who can be told they are in something come first; a walk-in with
	-- a similar name is the fallback, not the first guess.
	order by (p.user_id is not null) desc, p.display_name
	limit greatest(1, least(coalesce(p_limit, 20), 50));
$function$;

CREATE OR REPLACE FUNCTION public.tdc_my_tournament_players(p_tournament_id uuid)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select p.id
	from public.tbl_players p
	where p.user_id = (select auth.uid())
	union
	-- The pair or team they are on (20261213140000)
	select m.entity_id
	from public.tbl_members m
	join public.tbl_players me on me.id = m.player_id
	join public.tbl_entries e on e.entity_id = m.entity_id and e.competition_id = p_tournament_id
	where me.user_id = (select auth.uid())
	union
	select coalesce(x.solo_player_id, x.id)
	from public.tbl_tournament_entrant_scorers sc
	join public.tbl_players me on me.id = sc.player_id
	join public.tbl_entries e on e.id = sc.entrant_id
	join public.tbl_entities x on x.id = e.entity_id
	where me.user_id = (select auth.uid())
		and e.competition_id = p_tournament_id;
$function$;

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
		cross join lateral private.tdc_entry_person(e.id) p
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
$function$;

CREATE OR REPLACE FUNCTION public.tdc_cascade_draw(p_tournament_id uuid, p_apply boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t        public.tbl_tournaments%rowtype;
	v_report   jsonb := jsonb_build_array();
	v_detached jsonb := jsonb_build_array();
	v_cleared  jsonb := jsonb_build_array();
	v_d        record;
	v_f        public.tbl_tournament_fixtures%rowtype;
	v_pass     integer := 0;
	v_changed  integer;
	v_name     text;
	v_was      text;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change the draw.';
	end if;

	-- Manual progression means the TD moves people themselves. Cascading would
	-- be the system overruling them, which is the opposite of what the setting
	-- is for.
	if v_t.progression <> 'automatic' then
		return jsonb_build_object(
			'applied', false,
			'note', 'This tournament is set to move people by hand, so nothing is cascaded.',
			'changes', jsonb_build_array());
	end if;

	begin
		loop
			v_pass := v_pass + 1;
			-- A late bye that is no longer true goes first (28 Nov), so the
			-- drift below takes its player back out of the slot above.
			v_changed := private.tdc_refresh_late_byes(p_tournament_id);

			for v_d in
				select * from private.tdc_draw_drift(p_tournament_id)
			loop
				select * into v_f from private.v_tournament_fixtures where id = v_d.fixture_id;

				select p.display_name into v_was
				from public.tbl_tournament_entrants e
				cross join lateral private.tdc_entry_person(e.id) p
				where e.id = v_d.now_entrant;

				select p.display_name into v_name
				from public.tbl_tournament_entrants e
				cross join lateral private.tdc_entry_person(e.id) p
				where e.id = v_d.should_be;

				v_report := v_report || jsonb_build_object(
					'bracket', v_d.bracket, 'round', v_d.round, 'position', v_d."position",
					'side', v_d.side,
					'was', coalesce(v_was, 'nobody'),
					'now', coalesce(v_name, 'nobody'));

				-- The match in this fixture was between two particular people.
				-- If either of them is changing, it is no longer this fixture's
				-- match. It keeps its frames and stops belonging to the draw.
				if v_f.match_id is not null then
					v_detached := v_detached || jsonb_build_object(
						'round', v_d.round, 'position', v_d."position",
						'match_id', v_f.match_id,
						'frames', (select count(*) from public.tbl_frames x where x.match_id = v_f.match_id),
						'published', private.tdc_is_published(v_f.match_id));
					update public.tbl_fixtures set match_id = null where id = v_f.id;
				end if;

				-- A walkover awarded to somebody who is no longer in this
				-- fixture is not a result any more.
				if v_f.advanced_entrant_id is not null
					and v_f.advanced_entrant_id is distinct from v_d.should_be
					and v_f.advanced_entrant_id = v_d.now_entrant then
					v_cleared := v_cleared || jsonb_build_object(
						'round', v_d.round, 'position', v_d."position",
						'reason', v_f.advance_reason);
					update public.tbl_fixtures
					set advanced_entry_id = null, advance_reason = null
					where id = v_f.id;
				end if;

				if v_d.side = 'home' then
					-- Two players swapping (the grand-final reset when the
					-- other player wins the grand final, 28 Nov): the away slot
					-- is emptied for a moment and refilled by the next pass,
					-- rather than holding one person twice.
					update public.tbl_fixtures
					set home_entry_id = v_d.should_be,
						away_entry_id = case when away_entry_id = v_d.should_be then null else away_entry_id end
					where id = v_f.id;
				else
					-- Guards the sides-differ constraint: the same entrant
					-- arriving in both slots means the bracket is wired wrong,
					-- and leaving the slot empty is better than failing the
					-- whole cascade. A place emptying is never that (8 Dec: with
					-- the home place empty too, null against null held it back
					-- and the player stayed).
					update public.tbl_fixtures
					set away_entry_id = v_d.should_be
					where id = v_f.id and (v_d.should_be is null or home_entry_id is distinct from v_d.should_be);
				end if;

				v_changed := v_changed + 1;
			end loop;

			exit when v_changed = 0 or v_pass >= 10;
		end loop;

		-- Fill anything that is now fillable and start what is ready, so the
		-- draw comes back consistent rather than half-moved.
		perform public.tdc_resolve_draw(p_tournament_id);

		if not p_apply then
			-- Abort the subtransaction. Everything above is undone; v_report,
			-- v_detached and v_cleared are plpgsql variables and survive.
			raise exception 'TDC rehearsal' using errcode = 'TDCDR';
		end if;
	exception
		when sqlstate 'TDCDR' then
			null;
	end;

	return jsonb_build_object(
		'applied', p_apply,
		'changes', v_report,
		'detached', v_detached,
		'awards_cleared', v_cleared,
		'passes', v_pass);
end;
$function$;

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
	cross join lateral private.tdc_entry_person(e.id) p
	where e.id = v_out;

	select p.display_name into v_in_name
	from public.tbl_tournament_entrants e
	cross join lateral private.tdc_entry_person(e.id) p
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
$function$;

CREATE OR REPLACE FUNCTION public.tdc_set_fixture_table(p_fixture_id uuid, p_table integer DEFAULT NULL::integer, p_auto boolean DEFAULT false, p_swap boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_f     public.tbl_tournament_fixtures%rowtype;
	v_other public.tbl_tournament_fixtures%rowtype;
	v_who   text;
begin
	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null then
		raise exception 'TDC (Error): that match is not in the draw any more.';
	end if;
	if not private.tdc_can_run_tournament(v_f.tournament_id) then
		raise exception 'Only the people running this tournament can set its tables.';
	end if;
	-- The same lock auto takes, so a swap and an auto pass cannot cross.
	perform 1 from public.tbl_tournaments where id = v_f.tournament_id for update;

	if coalesce(p_auto, false) then
		perform private.tdc_put_tournament_table(p_fixture_id, null, false);
		perform private.tdc_assign_tables(v_f.tournament_id);
		return;
	end if;

	if p_table is null then
		perform private.tdc_put_tournament_table(p_fixture_id, null, true);
		perform private.tdc_assign_tables(v_f.tournament_id);
		return;
	end if;

	if p_table < 1 or p_table > 999 then
		raise exception 'A table number is from 1 to 999.';
	end if;
	-- Tables need a venue (UV, 3 Dec).
	if private.tdc_tables_venue(v_f.tournament_id) is null then
		raise exception 'Tables belong to a venue, and this tournament is not played at one yet. Set where it is played first.';
	end if;

	-- Asked about only when both matches are ready to play now
	-- (20261202073916): a table set in advance on a match whose players are
	-- not known yet waits for the table, and a ready match may take a table
	-- another match has in advance (that one waits in turn). A finished match
	-- given a table afterwards takes it from nobody (20261205160104).
	select o.* into v_other
	from private.v_tournament_fixtures o
	where o.tournament_id = v_f.tournament_id
		and o.id <> p_fixture_id
		and o.table_no = p_table
		and not private.tdc_fixture_finished(o.id)
		and o.home_entrant_id is not null
		and o.away_entrant_id is not null
		and v_f.home_entrant_id is not null
		and v_f.away_entrant_id is not null
		and not private.tdc_fixture_finished(p_fixture_id)
	limit 1;

	if v_other.id is not null then
		if not coalesce(p_swap, false) then
			select concat_ws(' v ', coalesce(hp.display_name, 'nobody yet'), coalesce(ap.display_name, 'nobody yet'))
			into v_who
			from private.v_tournament_fixtures o
			left join lateral private.tdc_entry_person(o.home_entrant_id) hp on true
			left join lateral private.tdc_entry_person(o.away_entrant_id) ap on true
			where o.id = v_other.id;
			raise exception 'Table % is in use: %. Swap the two matches'' tables?', p_table, v_who
				using errcode = 'TDCTS';
		end if;
		perform private.tdc_put_tournament_table(v_other.id, v_f.table_no,
			case when v_f.table_no is null then false else v_other.table_manual end);
	end if;

	perform private.tdc_put_tournament_table(p_fixture_id, p_table, true);

	perform private.tdc_assign_tables(v_f.tournament_id);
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
			select m.id, m.home_player_id, m.away_player_id, m.home_entity_id, m.away_entity_id,
				hp.display_name as home_name, ap.display_name as away_name
			from public.tbl_matches m
			left join lateral private.tdc_side_person(m.home_entity_id) hp on true
			left join lateral private.tdc_side_person(m.away_entity_id) ap on true
			where m.id = any (v_off)
				or m.id in (select f.match_id from private.v_tournament_fixtures f
					where f.tournament_id = p_tournament_id
						and (v_grow or f.id = any(v_changed)))
		loop
			insert into public.tbl_deleted_matches (match_id, deleted_by, home_player_id, away_player_id,
				home_entity_id, away_entity_id, summary)
			values (v_m.id, v_me, v_m.home_player_id, v_m.away_player_id,
				v_m.home_entity_id, v_m.away_entity_id,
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
$function$;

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
			select m.id, m.home_player_id, m.away_player_id, m.home_entity_id, m.away_entity_id,
				hp.display_name as home_name, ap.display_name as away_name
			from private.v_tournament_fixtures f
			join public.tbl_matches m on m.id = f.match_id
			left join lateral private.tdc_side_person(m.home_entity_id) hp on true
			left join lateral private.tdc_side_person(m.away_entity_id) ap on true
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
		loop
			insert into public.tbl_deleted_matches (match_id, deleted_by, home_player_id, away_player_id,
				home_entity_id, away_entity_id, summary)
			values (v_m.id, v_me, v_m.home_player_id, v_m.away_player_id,
				v_m.home_entity_id, v_m.away_entity_id,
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
$function$;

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
			m.home_entity_id, m.away_entity_id,
			coalesce(hp.display_name, 'Home') || ' 0 – ' || coalesce(ap.display_name, 'Away')
				|| ' 0, 0 frames (a walkover on the draw)'
		from public.tbl_matches m
		left join lateral private.tdc_side_person(m.home_entity_id) hp on true
		left join lateral private.tdc_side_person(m.away_entity_id) ap on true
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
$function$;

CREATE OR REPLACE FUNCTION private.tdc_tell_held_matches(p_tournament_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_m  record;
	v_s  record;
	v_n  integer := 0;
	v_me uuid := private.tdc_me();
begin
	for v_m in
		select f.round, f."position", f.match_id, m.home_entity_id, m.away_entity_id,
			hp.display_name as home_name, ap.display_name as away_name
		from private.v_tournament_fixtures f
		join public.tbl_matches m on m.id = f.match_id
		left join lateral private.tdc_side_person(m.home_entity_id) hp on true
		left join lateral private.tdc_side_person(m.away_entity_id) ap on true
		where f.tournament_id = p_tournament_id
			and m.status not in ('complete', 'abandoned')
		order by f.bracket, f.round, f."position"
	loop
		for v_s in
			-- each player of each side
			select x.id as player_id, v_m.away_name as other from unnest(private.tdc_match_side_players(v_m.match_id, 'home')) x(id)
			union all
			select x.id, v_m.home_name from unnest(private.tdc_match_side_players(v_m.match_id, 'away')) x(id)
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
$function$;

CREATE OR REPLACE FUNCTION public.tdc_put_back_tournament_match(p_match_id uuid, p_fixture_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_m  public.tbl_matches%rowtype;
	v_f  public.tbl_tournament_fixtures%rowtype;
	v_he uuid;
	v_ae uuid;
begin
	select * into v_m from public.tbl_matches where id = p_match_id;
	if v_m.id is null then
		raise exception 'TDC (Error): match % not found.', p_match_id;
	end if;
	if v_m.tournament_id is null then
		raise exception 'TDC (Error): that match belongs to no tournament.';
	end if;
	if not coalesce(private.tdc_can_run_tournament(v_m.tournament_id), false) then
		raise exception 'Only the people running this tournament can put a match back on the draw.';
	end if;
	if exists (select 1 from private.v_tournament_fixtures where match_id = p_match_id) then
		raise exception 'That match is already on the draw.';
	end if;

	perform 1 from public.tbl_fixtures where id = p_fixture_id for update;
	select * into v_f from private.v_tournament_fixtures where id = p_fixture_id;
	if v_f.id is null or v_f.tournament_id <> v_m.tournament_id then
		raise exception 'TDC (Error): fixture % is not in this tournament.', p_fixture_id;
	end if;
	if v_f.match_id is not null then
		raise exception 'That fixture already has a match.';
	end if;
	if v_f.advanced_entrant_id is not null then
		raise exception 'That fixture has been decided without a match. Undo that first.';
	end if;

	select id into v_he from public.tbl_entries where competition_id = v_m.tournament_id and entity_id = v_m.home_entity_id;
	select id into v_ae from public.tbl_entries where competition_id = v_m.tournament_id and entity_id = v_m.away_entity_id;
	if v_he is null or v_ae is null then
		raise exception 'A player in that match is no longer in this tournament.';
	end if;

	if v_f.home_entrant_id = v_ae and v_f.away_entrant_id = v_he then
		raise exception 'That fixture has the two players the other way round.';
	end if;
	if (v_f.home_entrant_id is not null and v_f.home_entrant_id <> v_he)
		or (v_f.away_entrant_id is not null and v_f.away_entrant_id <> v_ae) then
		raise exception 'That fixture has other players in it.';
	end if;

	update public.tbl_fixtures
	set home_entry_id  = v_he,
		away_entry_id  = v_ae,
		home_source_type = case when home_entry_id is null then 'entry' else home_source_type end,
		home_source_ref  = case when home_entry_id is null then v_he else home_source_ref end,
		away_source_type = case when away_entry_id is null then 'entry' else away_source_type end,
		away_source_ref  = case when away_entry_id is null then v_ae else away_source_ref end,
		match_id         = p_match_id
	where id = p_fixture_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_tournament_loose_matches(p_tournament_id uuid)
 RETURNS TABLE(match_id uuid, loose_round integer, loose_bracket text, status text, created_at timestamp with time zone, home_player_id uuid, away_player_id uuid, home_name text, away_name text, home_avatar text, away_avatar text, home_entrant_id uuid, away_entrant_id uuid, home_score integer, away_score integer, overridden boolean, frames integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if not coalesce(private.tdc_can_run_tournament(p_tournament_id), false) then
		raise exception 'Only the people running this tournament can see its matches off the draw.';
	end if;

	return query
	select m.id, m.loose_round, m.loose_bracket, m.status, m.created_at,
		m.home_player_id, m.away_player_id, hp.display_name, ap.display_name,
		hp.avatar_path, ap.avatar_path, he.id, ae.id,
		s.home_score, s.away_score, s.overridden,
		(select count(*)::integer from public.tbl_frames fr where fr.match_id = m.id)
	from public.tbl_matches m
	left join lateral private.tdc_side_person(m.home_entity_id) hp on true
	left join lateral private.tdc_side_person(m.away_entity_id) ap on true
	left join public.tbl_entries he on he.competition_id = p_tournament_id and he.entity_id = m.home_entity_id
	left join public.tbl_entries ae on ae.competition_id = p_tournament_id and ae.entity_id = m.away_entity_id
	cross join lateral private.tdc_match_score(m.id) s
	where m.competition_id = p_tournament_id and private.tdc_is_tournament(p_tournament_id)
		and not exists (select 1 from public.tbl_fixtures f where f.match_id = m.id)
	order by m.loose_bracket nulls last, m.loose_round nulls last, m.created_at;
end;
$function$;

-- ── 4. A fixture's match ──
-- The side itself on it; a pair's two players in order, so it is a doubles
-- match everywhere one is (private.tdc_match_side_players).

create function private.tdc_side_seats(p_entity_id uuid)
returns uuid[] language sql stable security definer set search_path = '' as $$
	select coalesce(
		(select array_agg(m.player_id order by m.seat nulls last, m.created_at) from public.tbl_members m
			join public.tbl_entities x on x.id = m.entity_id and x.kind <> 'solo' and not x.saved
			where m.entity_id = p_entity_id),
		(select array[s.id] from private.tdc_side_person(p_entity_id) s where s.kind = 'solo' or s.player_type is not null),
		'{}'::uuid[]);
$$;
revoke all on function private.tdc_side_seats(uuid) from public, anon, authenticated;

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
	v_he   uuid;
	v_ae   uuid;
	v_c    public.tbl_competitions%rowtype;
	v_side record;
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

	select * into v_c from public.tbl_competitions where id = v_f.tournament_id;

	-- Each side, and the player it is written by: a player themselves, a
	-- pair's first (20261213140000)
	select entity_id into v_he from public.tbl_entries where id = v_f.home_entrant_id;
	select entity_id into v_ae from public.tbl_entries where id = v_f.away_entrant_id;
	for v_side in select p.display_name, e.id from public.tbl_entries e cross join lateral private.tdc_entry_person(e.id) p
		where e.id in (v_f.home_entrant_id, v_f.away_entrant_id) and not private.tdc_side_ready(e.id) loop
		raise exception '% needs % players before its match can start. Add them on its screen.', v_side.display_name, v_c.side_size;
	end loop;
	v_home := (private.tdc_side_seats(v_he))[1];
	v_away := (private.tdc_side_seats(v_ae))[1];

	insert into public.tbl_matches (
		created_by, venue_id, rules,
		home_side_kind, home_player_id,
		away_side_kind, away_player_id,
		home_entity_id, away_entity_id, competition_id, stage_id, side_size, play, scotch,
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
		v_he, v_ae,
		v_f.tournament_id, (select stage_id from public.tbl_fixtures where id = p_fixture_id),
		v_c.side_size, v_c.play, v_c.scotch,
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
		select display_name into v_hname from private.tdc_side_person(v_he);
		select display_name into v_aname from private.tdc_side_person(v_ae);

		perform private.tdc_notify(x.id, 'tournament', 'match_ready',
			'Your match is ready',
			v_where || ' — you are playing ' || coalesce(v_aname, 'your opponent') || '.',
			'/match/?id=' || v_id, v_id, v_f.tournament_id, v_me)
		from unnest(private.tdc_side_seats(v_he)) x(id);

		perform private.tdc_notify(x.id, 'tournament', 'match_ready',
			'Your match is ready',
			v_where || ' — you are playing ' || coalesce(v_hname, 'your opponent') || '.',
			'/match/?id=' || v_id, v_id, v_f.tournament_id, v_me)
		from unnest(private.tdc_side_seats(v_ae)) x(id);
	end;

	return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_resolve_draw(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t        public.tbl_tournaments%rowtype;
	v_f        record;
	v_out      record;
	v_who      uuid;
	v_advanced integer := 0;
	v_created  integer := 0;
	v_id       uuid;
	v_pass     integer := 0;
	v_before   integer;
	v_byes     integer;
	v_filled   uuid[] := '{}';
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can resolve the draw.';
	end if;

	if v_t.progression = 'manual' and v_t.create_matches = 'manual' then
		-- Tables (20261202): handed out however the draw is run.
		perform private.tdc_assign_tables(p_tournament_id);
		return jsonb_build_object('advanced', 0, 'matches_created', 0, 'note', 'this tournament is run by hand');
	end if;

	-- ─── Fill the slots ───
	-- In round order, so a win in round 1 can reach round 3 in a single pass
	-- rather than needing the page to call this three times.
	if v_t.progression = 'automatic' then
	-- Passes until nothing moves (28 Nov): a bye later in the draw (a losers'
	-- slot fed by a bye's loser, private.tdc_refresh_late_byes) decides a
	-- fixture, which can fill the next slot, which can make another bye.
	loop
		v_pass := v_pass + 1;
		v_before := v_advanced;
		for v_f in
			select f.id, f.home_source_type, f.home_source_ref, f.home_entrant_id,
				f.away_source_type, f.away_source_ref, f.away_entrant_id
			from private.v_tournament_fixtures f
			where f.tournament_id = p_tournament_id
				-- A fixture already being played has its sides settled; filling
				-- one now would contradict the match in progress.
				and f.match_id is null
				and f.advanced_entrant_id is null
			order by f.round, f.position
		loop
			if v_f.home_entrant_id is null
				and v_f.home_source_type in ('winner_of', 'loser_of')
				and v_f.home_source_ref is not null then

				select * into v_out from private.tdc_fixture_outcome(v_f.home_source_ref);
				v_who := case when v_f.home_source_type = 'winner_of'
					then v_out.winner_entrant_id else v_out.loser_entrant_id end;

				if v_out.decided and v_who is not null then
					update public.tbl_fixtures
					set home_entry_id = v_who where id = v_f.id;
					v_advanced := v_advanced + 1;
					-- A bye's player is not arriving (2 Dec, below).
					if v_out.why is distinct from 'bye' then v_filled := v_filled || v_f.id; end if;
				end if;
			end if;

			if v_f.away_entrant_id is null
				and v_f.away_source_type in ('winner_of', 'loser_of')
				and v_f.away_source_ref is not null then

				select * into v_out from private.tdc_fixture_outcome(v_f.away_source_ref);
				v_who := case when v_f.away_source_type = 'winner_of'
					then v_out.winner_entrant_id else v_out.loser_entrant_id end;

				-- Guards the sides_differ constraint. The same entrant reaching
				-- both slots means the bracket is wired wrong, and a raised
				-- exception here would stop the whole resolve for every other
				-- fixture, so it is left for the page to show as an empty slot.
				if v_out.decided and v_who is not null then
					update public.tbl_fixtures
					set away_entry_id = v_who
					where id = v_f.id
						and home_entry_id is distinct from v_who;
					if found then
						v_advanced := v_advanced + 1;
						if v_out.why is distinct from 'bye' then v_filled := v_filled || v_f.id; end if;
					end if;
				end if;
			end if;
		end loop;
		v_byes := private.tdc_refresh_late_byes(p_tournament_id);
		exit when (v_advanced = v_before and v_byes = 0) or v_pass >= 64;
	end loop;
	end if;

	-- ─── Start what is ready ───
	if v_t.create_matches = 'automatic' then
		for v_f in
			select f.id
			from private.v_tournament_fixtures f
			where f.tournament_id = p_tournament_id
				and f.match_id is null
				and f.advanced_entrant_id is null
				and f.home_entrant_id is not null
				and f.away_entrant_id is not null
				and private.tdc_side_ready(f.home_entrant_id) and private.tdc_side_ready(f.away_entrant_id)
			order by f.round, f.position
		loop
			v_id := public.tdc_create_fixture_match(v_f.id);
			if v_id is not null then v_created := v_created + 1; end if;
		end loop;
	end if;

	-- A match a result has just given both players starts, in any round, as
	-- Start match would (UV, 2 Dec: "when auto-progress is on, the next round
	-- should start automatically when both players are known in a match").
	-- Matches held back by the director (ready from the draw, not by a result
	-- now) are left alone, and a slot filled by a bye is not an arrival, so two
	-- players who both had byes wait for the director.
	-- Unless the director has turned it off (tbl_stages.auto_start; the
	-- tournament page's Matches start on their own, 5 Dec): then every match
	-- waits for Start match or Start the round.
	if coalesce((select s.auto_start from public.tbl_stages s where s.competition_id = p_tournament_id and s.position = 1), true) then
	for v_f in
		select f.id
		from private.v_tournament_fixtures f
		where f.id = any (v_filled)
			and f.match_id is null
			and f.advanced_entrant_id is null
			and f.home_entrant_id is not null
			and f.away_entrant_id is not null
			and private.tdc_side_ready(f.home_entrant_id) and private.tdc_side_ready(f.away_entrant_id)
		order by f.round, f.position
	loop
		v_id := public.tdc_create_fixture_match(v_f.id);
		if v_id is not null then v_created := v_created + 1; end if;
	end loop;
	end if;

	-- Tables (20261202): every match now ready gets a free table, and a
	-- finished one's table goes to the next. Here because the director's
	-- Draw and Tables pages call this on load, after every write and on
	-- every live change.
	perform private.tdc_assign_tables(p_tournament_id);

	return jsonb_build_object('advanced', v_advanced, 'matches_created', v_created);
end;
$function$;

-- ── The lists ──
-- Paid confirms a player, never one waiting for a side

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

	-- Pay in one step (20261211115734): paid on the site is locked (UV, 11 Dec)
	if p_paid is false and exists (select 1 from public.tbl_entries where id = p_entrant_id and paid_ledger_id is not null) then
		raise exception 'This entry was paid on the site, so it stays paid. The venue''s owner or admin can refund it to credits.';
	end if;

	select paid_confirms, max_entrants into v_confirms, v_max from public.tbl_tournaments where id = v_tournament;

	v_confirms := v_confirms and not exists (select 1 from public.tbl_entries e
		where e.id = p_entrant_id and private.tdc_waits_for_side(e.competition_id, e.entity_id));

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
$function$;

CREATE OR REPLACE FUNCTION public.tdc_remove_entrant(p_entrant_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_tournament uuid;
	v_side       uuid;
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
	-- history, so they are withdrawn and kept (B6, 27 Nov). Paid, or being
	-- paid, on the site the same: the credits' record names the entry
	-- (pay in one step, 20261211115734).
	if exists (
		select 1 from private.v_tournament_fixtures f
		where f.tournament_id = v_tournament
			and (
				(f.match_id is not null and p_entrant_id in (f.home_entrant_id, f.away_entrant_id))
				or f.advanced_entrant_id = p_entrant_id
			)
	) or exists (
		select 1 from public.tbl_credit_ledger l
		where l.entry_id = p_entrant_id
			or l.buy_in_id in (select b.id from public.tbl_entry_buy_ins b where b.entry_id = p_entrant_id)
	) or exists (
		select 1 from public.tbl_credit_top_ups t
		where t.for_entry_id = p_entrant_id
			or t.for_buy_in_id in (select b.id from public.tbl_entry_buy_ins b where b.entry_id = p_entrant_id)
	) then
		update public.tbl_entries set status = 'withdrawn' where id = p_entrant_id;
		return 'withdrawn';
	end if;

	delete from public.tbl_entries where id = p_entrant_id returning entity_id into v_side;
	delete from public.tbl_entities x
	where x.id = v_side and x.kind <> 'solo' and not x.saved and x.competition_id = v_tournament
		and not exists (select 1 from public.tbl_matches m where x.id in (m.home_entity_id, m.away_entity_id));
	return 'removed';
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

	-- Pairs and teams (20261213140000): a player puts their own name down and
	-- whoever runs it puts them on a side.
	if (select c.side_size from public.tbl_competitions c where c.id = p_tournament_id) > 1 then
		if exists (select 1 from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id and x.kind <> 'solo'
			where e.competition_id = p_tournament_id and private.tdc_on_side(x.id, v_me)) then
			raise exception 'You are already on a %.', private.tdc_side_word(p_tournament_id);
		end if;
		if p_status = 'confirmed' then
			raise exception 'This tournament is played in %s. Put your name down, and whoever is running it puts you on one.', private.tdc_side_word(p_tournament_id);
		end if;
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
$function$;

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

	if exists (select 1 from public.tbl_entries e
		join public.tbl_entities x on x.id = e.entity_id and x.kind <> 'solo'
		where e.competition_id = p_tournament_id and private.tdc_on_side(x.id, v_me)) then
		raise exception 'You are on a %. Ask whoever is running it to take you off.', private.tdc_side_word(p_tournament_id);
	end if;

	update public.tbl_entries
	set status = 'withdrawn'
	where competition_id = p_tournament_id and entity_id = private.tdc_side_entity_of(v_me);

	if not found then
		raise exception 'You are not entered in this tournament.';
	end if;
end;
$function$;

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
		where e.competition_id = p_tournament_id and private.tdc_on_side(so.id, v_me)
		order by (e.status = 'withdrawn'), e.created_at limit 1;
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
	may_confirm := may_enter and v_mode = 'self_confirm' and v_t.side_size = 1;
	why_not := case
		when v_mode = 'td_only' then 'Whoever is running this tournament adds the entrants.'
		when v_started then 'This tournament has already started.'
		when not v_open then 'This tournament is not taking entries.'
		when v_me is null then 'Sign in to enter.'
		when not private.tdc_is_verified_account() then 'Confirm your email address to enter.'
	end;
	return next;
end;
$function$;

-- ── 5. One fee a side ──
-- Any of its players may pay it; whoever paid is who a refund goes back to.

CREATE OR REPLACE FUNCTION private.tdc_thing_to_pay(p_kind text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_entry   public.tbl_entries%rowtype;
	v_buy_in  public.tbl_entry_buy_ins%rowtype;
	v_c       public.tbl_competitions%rowtype;
	v_solo    uuid;
	v_paid_at timestamptz;
	v_site    boolean;
	v_venue   public.tbl_venues%rowtype;
	v_count   integer;
	v_full    boolean := false;
	v_why     text;
	v_status  text;
	-- A changed fee (PM9): what was paid on the site, the rest marked paid by hand, what is owed
	v_site_paid integer := 0;
	v_rest    boolean := false;
	v_owed    integer;
begin
	if p_kind = 'entry' then
		select * into v_entry from public.tbl_entries where id = p_id;
		v_paid_at := v_entry.paid_at;
		v_site := v_entry.paid_ledger_id is not null;
		v_rest := v_entry.rest_paid_at is not null;
	elsif p_kind = 'buy_in' then
		select * into v_buy_in from public.tbl_entry_buy_ins where id = p_id;
		select * into v_entry from public.tbl_entries where id = v_buy_in.entry_id;
		v_paid_at := v_buy_in.paid_at;
		v_site := v_buy_in.paid_ledger_id is not null;
		v_rest := v_buy_in.rest_paid_at is not null;
	end if;
	if v_entry.id is null then
		return jsonb_build_object('why_not', 'TDC (Error): that is not something to pay.');
	end if;
	select * into v_c from public.tbl_competitions where id = v_entry.competition_id;
	-- The status in force, never the column (PM9): set back to Automatic, the column still says cancelled
	v_status := private.tdc_tournament_status(v_c.id);
	-- Owed (PM9; DECISIONS 11 Dec, "a tournament's fee changed after people paid"): the fee now less
	-- what was paid on the site. Paid by hand, or the rest marked paid by hand, owes nothing more
	if v_site then
		v_site_paid := private.tdc_site_paid(p_kind, p_id);
	end if;
	v_owed := case when v_paid_at is null then v_c.entry_fee_credits
		when not v_site or v_rest then 0
		else greatest(0, v_c.entry_fee_credits - v_site_paid) end;
	select solo_player_id into v_solo from public.tbl_entities where id = v_entry.entity_id;
	-- A pair or team: the one asking, when they are on it, else its first player
	if v_solo is null and private.tdc_is_tournament(v_c.id) then
		v_solo := coalesce(
			(select m.player_id from public.tbl_members m where m.entity_id = v_entry.entity_id and m.player_id = (select p.id from public.tbl_players p where p.user_id = (select auth.uid()))),
			(private.tdc_side_seats(v_entry.entity_id))[1]);
	end if;
	select * into v_venue from public.tbl_venues where id = private.tdc_competition_pay_venue(v_c.id);

	if p_kind = 'entry' and v_entry.status = 'interested' and v_paid_at is null and v_c.max_entries is not null then
		select count(*) into v_count from public.tbl_entries
		where competition_id = v_c.id and status = 'confirmed';
		v_full := v_count >= v_c.max_entries;
	end if;

	v_why := case
		when not private.tdc_is_tournament(v_c.id) then 'A league''s fees are paid to whoever runs it, for now.'
		when private.tdc_waits_for_side(v_c.id, v_entry.entity_id) and v_paid_at is null then format('The fee is one a %s: it can be paid once you are on one.', private.tdc_side_word(v_c.id))
		when v_solo is null then 'Nobody is on it yet, so nobody can pay for it.'
		when v_status = 'cancelled' then 'This tournament was cancelled.'
		when v_status = 'complete' then 'This tournament has finished.'
		when v_paid_at is not null and v_owed <= 0 then 'Already paid.'
		when v_entry.status = 'withdrawn' then 'You withdrew, so there is nothing to pay.'
		when v_c.entry_fee_credits <= 0 then 'There is no entry fee.'
		when v_venue.id is null or not v_venue.active or not v_venue.sells_credits
			then 'This tournament isn''t paid on the site. Pay whoever runs it.'
	end;

	return jsonb_build_object(
		'kind',           p_kind,
		'id',             p_id,
		'entry_id',       v_entry.id,
		'competition_id', v_c.id,
		'name',           v_c.name,
		'player_id',      v_solo,
		'status',         v_entry.status,
		-- What paying it now takes (PM9): the fee, or the rest of it once part was paid on the site
		'fee',            v_owed,
		'entry_fee',      v_c.entry_fee_credits,
		'paid_credits',   v_site_paid,
		'owes',           v_paid_at is not null and v_owed > 0,
		'rest_paid',      v_rest,
		'venue_id',       v_venue.id,
		'paid',           v_paid_at is not null,
		'paid_at',        v_paid_at,
		'paid_on_site',   v_site,
		'paid_confirms',  v_c.paid_confirms,
		'pay_online',     v_c.pay_online,
		'full',           v_full,
		'full_words',     case when v_full then format('This tournament is full (%s of %s confirmed).', v_count, v_c.max_entries) end,
		'why_not',        v_why
	);
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_my_entry_payment(p_competition_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me      uuid := private.tdc_my_player_id();
	v_entry   public.tbl_entries%rowtype;
	v_c       public.tbl_competitions%rowtype;
	v_venue   public.tbl_venues%rowtype;
	v_account public.tbl_payment_connections%rowtype;
	v_cents   integer;
	v_balance integer := 0;
	v_online  boolean;
	v_live    boolean;
	v_buy_ins jsonb;
begin
	if v_me is null then
		return null;
	end if;
	select e.* into v_entry from public.tbl_entries e
	join public.tbl_entities so on so.id = e.entity_id
	where e.competition_id = p_competition_id and private.tdc_on_side(so.id, v_me)
	order by (e.status = 'withdrawn'), e.created_at limit 1;
	if v_entry.id is null then
		return null;
	end if;
	select * into v_c from public.tbl_competitions where id = p_competition_id;
	select * into v_venue from public.tbl_venues where id = private.tdc_competition_pay_venue(p_competition_id) and active and sells_credits;
	if v_venue.id is not null then
		select cents_per_credit into v_cents from public.tbl_credit_prices where venue_id = v_venue.id;
		select * into v_account from public.tbl_payment_connections where venue_id = v_venue.id and is_default;
		v_balance := private.tdc_credit_balance(v_venue.id, v_me);
	end if;
	v_online := v_cents is not null and private.tdc_account_takes_payments(v_account);
	v_live := v_online and v_account.mode = 'live';

	select coalesce(jsonb_agg(private.tdc_pay_quote(private.tdc_thing_to_pay('buy_in', b.id), v_balance, v_cents, v_online, v_live)
		|| jsonb_build_object('number', b.number) order by b.number), '[]'::jsonb) into v_buy_ins
	from (
		select bi.id, (1 + row_number() over (order by bi.created_at, bi.id))::integer as number
		from public.tbl_entry_buy_ins bi where bi.entry_id = v_entry.id
	) b;

	return jsonb_build_object(
		'fee',            v_c.entry_fee_credits,
		'pay_online',     v_c.pay_online,
		'venue_id',       v_venue.id,
		'venue_name',     v_venue.name,
		'cents_per_credit', v_cents,
		'balance',        v_balance,
		'online',         v_online,
		'testing',        v_online and v_account.state = 'testing',
		'entry',          private.tdc_pay_quote(private.tdc_thing_to_pay('entry', v_entry.id), v_balance, v_cents, v_online, v_live),
		'buy_ins',        v_buy_ins
	);
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_pay_from_credits(p_kind text, p_id uuid, p_player_id uuid, p_when_full text, p_by uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t        jsonb;
	v_entry    public.tbl_entries%rowtype;
	v_venue    uuid;
	v_fee      integer;
	v_balance  integer;
	v_ledger   uuid;
	v_confirm  boolean := false;
	-- The rest of a raised fee (PM9): paid already, so neither its time nor its list changes
	v_rest_of  boolean;
	-- An order (20261211120700)
	v_order    public.tbl_shop_orders%rowtype;
begin
	-- An order waiting for its payment (20261211120700): its credits taken, and it is placed
	if p_kind = 'order' then
		select * into v_order from public.tbl_shop_orders where id = p_id for update;
		if v_order.id is null then
			raise exception 'TDC (Error): that order isn''t recognised.';
		end if;
		if v_order.player_id is distinct from p_player_id then
			raise exception 'TDC (Error): that order isn''t yours to pay.';
		end if;
		if v_order.status = 'cancelled' then
			raise exception 'Your order was cancelled, so nothing was paid.';
		end if;
		if v_order.status <> 'waiting' then
			raise exception 'Your order is already paid.';
		end if;
		if v_order.placed_at + interval '24 hours' <= now() then
			raise exception 'Your order waited 24 hours unpaid, so it was cancelled.';
		end if;
		perform pg_advisory_xact_lock(hashtextextended(v_order.venue_id::text || ':' || p_player_id::text, 0));
		v_balance := private.tdc_credit_balance(v_order.venue_id, p_player_id);
		if v_balance < v_order.total_credits then
			raise exception 'You have % credits; this order needs %.', v_balance, v_order.total_credits;
		end if;
		perform set_config('tdc.order_write', 'on', true);
		update public.tbl_shop_orders
		set status = 'placed', paid_at = now(), placed_at = now(),
			collect_by = case when collect_by is not null then now() + interval '30 days' end
		where id = v_order.id
		returning * into v_order;
		perform set_config('tdc.order_write', 'off', true);
		insert into public.tbl_credit_ledger (venue_id, player_id, amount, entry_type, created_by, idempotency_key, order_id)
		values (v_order.venue_id, p_player_id, -v_order.total_credits, 'order', p_by, 'order:' || v_order.id, v_order.id);
		return format('Order %s placed: %s credits. Show it when you collect.',
			chr(64 + extract(isodow from v_order.order_day)::integer) || v_order.order_number, v_order.total_credits);
	end if;

	-- The entry locked first, so two payments for it are decided one after the other
	if p_kind = 'entry' then
		select * into v_entry from public.tbl_entries where id = p_id for update;
	elsif p_kind = 'buy_in' then
		perform 1 from public.tbl_entry_buy_ins where id = p_id for update;
	else
		raise exception 'TDC (Error): % is not something paid for from credits.', coalesce(p_kind, 'nothing');
	end if;

	v_t := private.tdc_thing_to_pay(p_kind, p_id);
	if v_t->>'why_not' is not null then
		raise exception '%', v_t->>'why_not';
	end if;
	if (v_t->>'player_id')::uuid is distinct from p_player_id
		and not private.tdc_on_side((select e.entity_id from public.tbl_entries e where e.id = (v_t->>'entry_id')::uuid), p_player_id) then
		raise exception 'TDC (Error): that entry isn''t yours to pay.';
	end if;
	if (v_t->>'full')::boolean and p_when_full = 'refuse' then
		raise exception '%', v_t->>'full_words';
	end if;

	v_venue := (v_t->>'venue_id')::uuid;
	v_fee := (v_t->>'fee')::integer;
	v_rest_of := (v_t->>'owes')::boolean;

	-- One change to this player's balance at this venue at a time (the same lock as an order and an adjustment)
	perform pg_advisory_xact_lock(hashtextextended(v_venue::text || ':' || p_player_id::text, 0));
	v_balance := private.tdc_credit_balance(v_venue, p_player_id);
	if v_balance < v_fee then
		raise exception 'You have % credits; this needs %.', v_balance, v_fee;
	end if;

	v_ledger := gen_random_uuid();
	insert into public.tbl_credit_ledger (id, venue_id, player_id, amount, entry_type, created_by, idempotency_key, entry_id, buy_in_id)
	values (v_ledger, v_venue, p_player_id, -v_fee, p_kind, p_by, p_kind || ':' || v_ledger,
		case when p_kind = 'entry' then p_id end, case when p_kind = 'buy_in' then p_id end);

	if p_kind = 'buy_in' then
		update public.tbl_entry_buy_ins set paid_at = coalesce(paid_at, now()), paid_ledger_id = coalesce(paid_ledger_id, v_ledger) where id = p_id;
		return format(case when v_rest_of then 'The rest of your buy-in for %s paid: %s credits.' else '2nd buy-in for %s paid: %s credits.' end, v_t->>'name', v_fee);
	end if;

	-- Paid also confirms, where a place is free (Q18: else Paid on Interested)
	v_confirm := not v_rest_of and v_entry.status = 'interested' and (v_t->>'paid_confirms')::boolean and not (v_t->>'full')::boolean;
	update public.tbl_entries
	set paid_at = coalesce(paid_at, now()), paid_ledger_id = coalesce(paid_ledger_id, v_ledger),
		status = case when v_confirm then 'confirmed' else status end,
		confirmed_at = case when v_confirm then coalesce(confirmed_at, now()) else confirmed_at end
	where id = p_id;

	-- As tdc_set_entrant: confirming is announced
	if v_confirm then
		perform private.tdc_notify(
			p_player_id, 'tournament', 'confirmed',
			'You are confirmed for ' || (v_t->>'name'),
			'Your place is confirmed.',
			'/tournaments/bracket/?t=' || (v_t->>'competition_id'),
			null, (v_t->>'competition_id')::uuid, private.tdc_me());
	end if;

	if v_rest_of then
		return format('The rest of your entry to %s paid: %s credits.', v_t->>'name', v_fee);
	end if;
	return format('Entry to %s paid: %s credits.%s', v_t->>'name', v_fee,
		case when v_confirm then ' You are in.'
			when v_entry.status = 'interested' and (v_t->>'full')::boolean then ' It filled up meanwhile, so you are paid on Interested: whoever runs it can confirm you.'
			else '' end);
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_competition_view(p_competition_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_uid  uuid := (select auth.uid());
	v_c    public.tbl_competitions;
	v_s    public.tbl_series;
	v_runs boolean := false;
	v_me   uuid;
	v_mine jsonb;
	v_play text;
begin
	select * into v_c from public.tbl_competitions where id = p_competition_id;
	-- A league season has its own answer, and its own rule for who may see it
	-- (private.tdc_league_season_view; docs/design/new-ui.md §5.1, 7 Dec)
	if v_c.id is not null and private.tdc_is_league_season(v_c.id) then
		return private.tdc_league_season_view(v_c.id);
	end if;
	if v_c.id is null or not private.tdc_is_tournament(v_c.id) then
		return null;
	end if;
	if v_uid is null and not v_c.is_listed then
		return null;
	end if;
	select * into v_s from public.tbl_series where id = v_c.series_id;

	if v_uid is not null then
		v_runs := private.tdc_can_run_tournament(v_c.id);
		select id into v_me from public.tbl_players where user_id = v_uid;
	end if;

	-- Where the one looking stands: their entry (alone, or through a pair or
	-- team they are on), else their place waiting for a team
	if v_me is not null then
		select jsonb_build_object('entry_id', en.id, 'entity_id', en.entity_id, 'member_id', m.id,
				'is_captain', coalesce(m.is_captain, false), 'status', en.status, 'confirmed_at', en.confirmed_at)
			into v_mine
			from public.tbl_entries en
			join public.tbl_entities e on e.id = en.entity_id
			left join public.tbl_members m on m.entity_id = e.id and m.player_id = v_me
			where en.competition_id = v_c.id and (e.solo_player_id = v_me or m.id is not null)
			order by (en.status = 'withdrawn'), en.created_at
			limit 1;
		if v_mine is null then
			select jsonb_build_object('entry_id', null, 'entity_id', null, 'member_id', m.id,
					'is_captain', false, 'status', m.status, 'confirmed_at', m.confirmed_at)
				into v_mine
				from public.tbl_members m
				where m.competition_id = v_c.id and m.entity_id is null and m.player_id = v_me
				limit 1;
		end if;
	end if;
	v_mine := jsonb_build_object('player_id', v_me) || coalesce(v_mine, jsonb_build_object(
		'entry_id', null, 'entity_id', null, 'member_id', null, 'is_captain', false, 'status', null, 'confirmed_at', null));

	v_play := case
		when not exists (select 1 from public.tbl_fixtures f join public.tbl_stages st on st.id = f.stage_id
			where st.competition_id = v_c.id) then 'none'
		when private.tdc_derived_tournament_status(v_c.id) = 'complete' then 'complete'
		when private.tdc_tournament_play_started(v_c.id) then 'live'
		else 'draft'
	end;

	return jsonb_build_object(
		'competition', jsonb_build_object(
			'competition_id', v_c.id,
			'name', v_c.name,
			'status', private.tdc_tournament_status(v_c.id),
			'would_be_status', private.tdc_derived_tournament_status(v_c.id),
			'status_manual', v_c.status_manual,
			'starts_on', v_c.starts_on,
			'ends_on', v_c.ends_on,
			'picture_path', v_c.picture_path,
			'short_code', v_c.short_code,
			'venue', (select jsonb_build_object('id', v.id, 'name', v.name, 'picture_path', v.picture_path)
				from public.tbl_venues v where v.id = v_c.venue_id),
			'venues', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name, 'picture_path', v.picture_path)
					order by cv.position)
				from public.tbl_competition_venues cv
				join public.tbl_venues v on v.id = cv.venue_id
				where cv.competition_id = v_c.id), '[]'::jsonb),
			'settings', jsonb_build_object(
				'side_size', v_c.side_size,
				'play', v_c.play,
				'scotch', v_c.scotch,
				'accounts_required', v_c.accounts_required,
				'entry_mode', v_c.entry_mode,
				'paid_confirms', v_c.paid_confirms,
				'payment_by', v_c.payment_by,
				'is_listed', v_c.is_listed,
				'public_shows_players', v_c.public_shows_players,
				'max_entries', v_c.max_entries,
				'max_reserves', v_c.max_reserves,
				'captains_claim', v_c.captains_claim,
				'join_requests', v_c.join_requests,
				'entry_fee_credits', v_c.entry_fee_credits,
				'sanctioned', v_c.sanctioned),
			'rules', v_s.rules || v_c.rules,
			'entries_count', (select count(*) from public.tbl_entries en
				where en.competition_id = v_c.id and en.status <> 'withdrawn'),
			'confirmed_count', (select count(*) from public.tbl_entries en
				where en.competition_id = v_c.id and en.status = 'confirmed'),
			'i_run_it', v_runs,
			'my_rank', null),
		'series', jsonb_build_object(
			'series_id', v_s.id,
			'name', v_s.name,
			'called', v_s.called,
			'recurring', v_s.recurring,
			'picture_path', v_s.picture_path,
			'short_code', v_s.short_code,
			'document_path', v_s.document_path,
			'show_generated_rules', v_s.show_generated_rules,
			'competitions', coalesce((select jsonb_agg(jsonb_build_object('competition_id', o.id, 'name', o.name,
					'status', private.tdc_tournament_status(o.id), 'starts_on', o.starts_on)
					order by o.starts_on desc nulls last, o.created_at desc)
				from public.tbl_competitions o where o.series_id = v_s.id), '[]'::jsonb),
			'i_may_manage', v_runs),
		'stages', coalesce((select jsonb_agg(jsonb_build_object(
				'stage_id', st.id,
				'position', st.position,
				'name', st.name,
				'format', st.format,
				'format_options', st.format_options,
				'third_place', st.third_place,
				'progression', st.progression,
				'auto_draw', st.auto_draw,
				'auto_start', st.auto_start,
				'counts_to_table', st.counts_to_table,
				'starts_at', st.starts_at,
				'rules', st.rules,
				'venue', (select jsonb_build_object('id', v.id, 'name', v.name, 'picture_path', v.picture_path)
					from public.tbl_venues v where v.id = st.venue_id),
				'tables', coalesce((select jsonb_agg(jsonb_build_object('table_id', vt.id, 'number', vt.number, 'name', vt.name)
						order by sbt.position)
					from public.tbl_stage_tables sbt
					join public.tbl_venue_tables vt on vt.id = sbt.table_id
					where sbt.stage_id = st.id), '[]'::jsonb),
				'state', v_play)
				order by st.position)
			from public.tbl_stages st where st.competition_id = v_c.id), '[]'::jsonb),
		'officials', coalesce((select jsonb_agg(jsonb_build_object('player_id', p.id, 'display_name', p.display_name,
					'avatar_path', p.avatar_path, 'role', r.role, 'role_name', t.name, 'rank', t.rank)
					order by t.rank desc, p.display_name)
			from public.tbl_competition_roles r
			join public.tbl_players p on p.id = r.player_id
			join public.tbl_competition_role_types t on t.key = r.role
			where r.competition_id = v_c.id), '[]'::jsonb),
		'me', v_mine);
end;
$function$;
