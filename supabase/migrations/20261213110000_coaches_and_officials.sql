-- Coaches and officials: asking, and The Dive Club's owner approving (UV, 13 Dec:
-- "Coaching and officials should open a pop-up with a button that sends me their
-- profile to approve as an official or coach ... Add a page to owners so I can see
-- the list, click on a profile to open a pop-up where I can go to their profile or
-- approve them"). docs/design/home-cue-sports.md §3.
--
-- One table for both roles: a row a player and role, waiting, approved or declined.
-- Who is approved shows on the owner's page alone for now (UV). It gives no powers:
-- an event's referees and directors are tbl_competition_roles, as before.
--
-- It references tbl_players, so private.tdc_merge_players carries it (CLAUDE.md,
-- idea 9): its definition as of 20261212210505, one block added before the delete.

create table public.tbl_role_requests (
	player_id  uuid not null references public.tbl_players (id) on delete cascade,
	role       text not null check (role in ('coach', 'official')),
	status     text not null default 'waiting' check (status in ('waiting', 'approved', 'declined')),
	asked_at   timestamptz not null default now(),
	decided_at timestamptz,
	decided_by uuid references auth.users (id) on delete set null,
	primary key (player_id, role),
	check ((status = 'waiting') = (decided_at is null))
);
create index tbl_role_requests_decided_by_idx on public.tbl_role_requests (decided_by);
comment on table public.tbl_role_requests is
	'Who has asked to be a coach or an official, and what The Dive Club''s owner said (UV, 13 Dec). Read and written only through tdc_ functions.';
alter table public.tbl_role_requests enable row level security;
revoke all on public.tbl_role_requests from anon, authenticated;

-- ─── Mine: what I have asked, and the answer ───
create function public.tdc_my_role_requests()
returns table (role text, status text, asked_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
	select r.role, r.status, r.asked_at
	from public.tbl_role_requests r
	where r.player_id = private.tdc_my_player_id()
	order by r.role;
$$;
revoke execute on function public.tdc_my_role_requests() from public, anon;
grant execute on function public.tdc_my_role_requests() to authenticated;

-- ─── Ask ───
-- Asking twice while it waits is not an error and tells nobody twice; asked again
-- after a no, it waits again.
create function public.tdc_ask_for_role(p_role text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_me uuid := private.tdc_my_player_id();
	v_status text;
	v_name text;
begin
	if v_me is null then
		raise exception 'Sign in to ask to be a coach or an official.';
	end if;
	if p_role is null or p_role not in ('coach', 'official') then
		raise exception 'TDC (Error): there is no role "%" to ask for.', coalesce(p_role, 'none');
	end if;

	select status into v_status from public.tbl_role_requests
	where player_id = v_me and role = p_role for update;
	if v_status in ('waiting', 'approved') then
		return v_status;
	end if;

	insert into public.tbl_role_requests (player_id, role) values (v_me, p_role)
	on conflict (player_id, role) do update
		set status = 'waiting', asked_at = now(), decided_at = null, decided_by = null;

	select display_name into v_name from public.tbl_players where id = v_me;
	perform private.tdc_notify(p.id, 'admin', 'role_asked',
		left(v_name, 60) || ' asks to be ' || case p_role when 'coach' then 'a coach' else 'an official' end,
		'Open it to see their profile, and approve or decline.',
		'/staff/officials/', null, null, v_me)
	from public.tbl_venue_staff s
	join public.tbl_venues v on v.id = s.venue_id and v.slug = 'the-dive-club'
	join public.tbl_players p on p.user_id = s.user_id
	where s.role = 'owner';

	return 'waiting';
end;
$$;
revoke execute on function public.tdc_ask_for_role(text) from public, anon;
grant execute on function public.tdc_ask_for_role(text) to authenticated;

-- ─── The owner's list ───
create function public.tdc_role_requests()
returns table (player_id uuid, role text, status text, asked_at timestamptz, decided_at timestamptz,
	decided_by text, display_name text, full_name text, surname text, avatar_path text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
	if not private.tdc_can_edit_titles() then
		raise exception 'This page is for an owner of The Dive Club only.';
	end if;
	return query
	select r.player_id, r.role, r.status, r.asked_at, r.decided_at, d.display_name,
		p.display_name, nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), p.last_name, p.avatar_path
	from public.tbl_role_requests r
	join public.tbl_players p on p.id = r.player_id
	left join public.tbl_players d on d.user_id = r.decided_by
	order by coalesce(r.decided_at, r.asked_at) desc, lower(p.display_name), r.role;
end;
$$;
revoke execute on function public.tdc_role_requests() from public, anon;
grant execute on function public.tdc_role_requests() to authenticated;

-- ─── Yes or no ───
-- Either can be changed later: an approval taken back, a no turned into a yes. The
-- player is told each time the answer changes.
create function public.tdc_decide_role(p_player_id uuid, p_role text, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_was text;
	v_now text := case when p_approve then 'approved' else 'declined' end;
	v_role text := case p_role when 'coach' then 'a coach' else 'an official' end;
begin
	if not private.tdc_can_edit_titles() then
		raise exception 'Only an owner of The Dive Club may approve coaches and officials.';
	end if;
	if p_approve is null then
		raise exception 'TDC (Error): neither approved nor declined.';
	end if;
	select status into v_was from public.tbl_role_requests
	where player_id = p_player_id and role = p_role for update;
	if not found then
		raise exception 'They have not asked for that.';
	end if;
	if v_was = v_now then
		return;
	end if;

	update public.tbl_role_requests
	set status = v_now, decided_at = now(), decided_by = (select auth.uid())
	where player_id = p_player_id and role = p_role;

	perform private.tdc_notify(p_player_id, 'admin', 'role_' || v_now,
		case when p_approve then 'You are approved as ' || v_role
			when v_was = 'approved' then 'You are no longer approved as ' || v_role
			else 'Your request to be ' || v_role || ' was declined' end,
		case when p_approve then 'The Dive Club has approved you.'
			else 'You can ask again from Coaching and Officials on the home page.' end,
		'/', null, null, private.tdc_my_player_id());
end;
$$;
revoke execute on function public.tdc_decide_role(uuid, text, boolean) from public, anon;
grant execute on function public.tdc_decide_role(uuid, text, boolean) to authenticated;

-- ─── The merge ───
CREATE OR REPLACE FUNCTION private.tdc_merge_players(p_keep_id uuid, p_remove_id uuid, p_user_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_keep   public.tbl_players%rowtype;
	v_remove public.tbl_players%rowtype;
	v_keep_solo   uuid;
	v_remove_solo uuid;
begin
	select * into v_keep   from public.tbl_players where id = p_keep_id   for update;
	select * into v_remove from public.tbl_players where id = p_remove_id for update;

	if v_keep.id is null or v_remove.id is null then
		raise exception 'TDC (Error): player record not found.';
	end if;
	if v_keep.id = v_remove.id then
		raise exception 'TDC (Error): cannot join a player record with itself.';
	end if;
	if v_keep.user_id is not null then
		raise exception 'That record is already linked to an account.';
	end if;
	if v_keep.player_type not in ('walk_in', 'guest') then
		raise exception 'TDC (Error): only walk-in or guest records can be linked to an account.';
	end if;
	if v_remove.user_id is distinct from p_user_id then
		raise exception 'TDC (Error): the account does not match the selected player.';
	end if;

	-- Two different SA IDs can't be joined automatically. (The same SA ID can't be on two records.)
	if exists (select 1 from public.tbl_player_identifiers where player_id = p_keep_id   and kind = 'sa_id')
	   and exists (select 1 from public.tbl_player_identifiers where player_id = p_remove_id and kind = 'sa_id') then
		raise exception 'Both records have an SA ID on file. Please ask an owner or admin to resolve this.';
	end if;

	-- If the two records ever faced each other, joining them would make a match
	-- or a frame have the same player on both sides. Say so plainly rather than
	-- letting a check constraint fail with something nobody can act on.
	if exists (
		select 1 from public.tbl_matches
		where (home_player_id = p_keep_id   and away_player_id = p_remove_id)
		   or (home_player_id = p_remove_id and away_player_id = p_keep_id)
	) then
		raise exception 'These two records are recorded as having played against each other. Please ask an owner or admin to resolve this.';
	end if;

	if exists (
		select 1
		from public.tbl_frame_participants a
		join public.tbl_frame_participants b on b.frame_id = a.frame_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) then
		raise exception 'These two records are recorded as having played in the same frame. Please ask an owner or admin to resolve this.';
	end if;

	-- Doubles (20261119124608): two seats of one match, partners or
	-- opponents, before any frame is played. Joined, one player would hold
	-- two seats.
	if exists (
		select 1
		from public.tbl_match_side_players a
		join public.tbl_match_side_players b on b.match_id = a.match_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) then
		raise exception 'These two records are both in the same match. Please ask an owner or admin to resolve this.';
	end if;

	if exists (
		select 1
		from public.tbl_league_season_entrants a
		join public.tbl_league_season_entrants b on b.league_season_id = a.league_season_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) then
		raise exception 'These two records are both entered in the same league season. Please ask an owner or admin to resolve this.';
	end if;

	-- Competitions (20261203083444). A player has one place in a competition
	-- and is in one of its entries at most, so two records in the same
	-- competition cannot become one player: by their places in it, or by
	-- being in two of its entries (two solo entries, or one alone and one in
	-- a pair or team).
	if exists (
		select 1
		from public.tbl_members a
		join public.tbl_members b on b.competition_id = a.competition_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) or exists (
		select 1
		from public.tbl_members a
		join public.tbl_entries ea on ea.entity_id = a.entity_id
		join public.tbl_entries eb on eb.competition_id = ea.competition_id
		join public.tbl_members b on b.entity_id = eb.entity_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) then
		raise exception 'These two records are both entered in the same competition. Please ask an owner or admin to resolve this.';
	end if;

	-- Two seats of one pair or team: joined, one player would hold both.
	if exists (
		select 1
		from public.tbl_members a
		join public.tbl_members b on b.entity_id = a.entity_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) then
		raise exception 'These two records are in the same team or pair. Please ask an owner or admin to resolve this.';
	end if;

	-- The two sides of one match (20261203083448), whatever kind of side,
	-- before any frame is played: the entity form of the doubles guard above.
	if exists (
		select 1
		from public.tbl_matches m
		join public.tbl_members a on a.entity_id in (m.home_entity_id, m.away_entity_id)
		join public.tbl_members b on b.entity_id in (m.home_entity_id, m.away_entity_id)
			and b.entity_id <> a.entity_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) then
		raise exception 'These two records are both in the same match. Please ask an owner or admin to resolve this.';
	end if;

	-- ── Move everything that points at the signup record onto the walk-in record ──
	update public.tbl_player_identifiers set player_id = p_keep_id where player_id = p_remove_id;
	update public.tbl_players set guest_of_player_id = p_keep_id where guest_of_player_id = p_remove_id;

	-- Credits: the only time ledger rows may change owner. The switch is on for this transaction step only.
	perform set_config('tdc.ledger_merge', 'on', true);
	update public.tbl_credit_ledger set player_id = p_keep_id where player_id = p_remove_id;
	perform set_config('tdc.ledger_merge', 'off', true);

	-- Redeem codes keep a full history and refuse direct edits, so the same
	-- controlled-write switch the redeem and void functions use is needed here.
	perform set_config('tdc.redeem_write', 'on', true);
	update public.tbl_redeem_codes set redeemed_player_id = p_keep_id where redeemed_player_id = p_remove_id;
	perform set_config('tdc.redeem_write', 'off', true);

	-- Credit top-ups (20261124112328). Restrict on delete, so without this a claim by an
	-- account that had ever asked for credits would fail on deleting the signup record.
	-- The rows refuse direct edits, so the top-up functions' write switch is needed here.
	perform set_config('tdc.top_up_write', 'on', true);
	update public.tbl_credit_top_ups set player_id = p_keep_id where player_id = p_remove_id;
	perform set_config('tdc.top_up_write', 'off', true);

	-- The cart (20261124125407). Cascades on delete, so without this a claim would quietly
	-- empty the account's cart. A walk-in has no account and so no cart; if it somehow
	-- has a line for the same product, the account's stands (as the notification settings).
	delete from public.tbl_shop_cart_items k
	where k.player_id = p_keep_id
		and exists (select 1 from public.tbl_shop_cart_items r where r.player_id = p_remove_id and r.product_id = k.product_id);
	update public.tbl_shop_cart_items set player_id = p_keep_id where player_id = p_remove_id;

	-- Shop orders (20261124152509). Restrict on delete, so without this a claim by an account
	-- that had ever ordered would fail on deleting the signup record. The rows refuse direct
	-- edits, so the order functions' write switch is needed here. The ledger rows linked to
	-- them have already moved above.
	perform set_config('tdc.order_write', 'on', true);
	update public.tbl_shop_orders set player_id = p_keep_id where player_id = p_remove_id;
	perform set_config('tdc.order_write', 'off', true);

	-- Receipt emails (20261124170346). The switches cascade on delete, so without this a claim
	-- would turn every email back on; where both somehow have one for the same email, the
	-- account's stands (as the notification settings). The queue would vanish with the record.
	delete from public.tbl_email_prefs k
	where k.player_id = p_keep_id
		and exists (select 1 from public.tbl_email_prefs r where r.player_id = p_remove_id and r.kind = k.kind);
	update public.tbl_email_prefs set player_id = p_keep_id where player_id = p_remove_id;
	update public.tbl_shop_emails set player_id = p_keep_id where player_id = p_remove_id;

	-- Matches and frames. The match rows matter as much as the frames: a side of
	-- a match is a player id, and losing it would orphan a whole scorecard.
	-- The frame writes now pass the rank guard as well as the lock, so they go
	-- through the same unlock the delete path uses: a merge is bookkeeping,
	-- not somebody trying to change a score.
	perform set_config('tdc.card_unlock', 'on', true);
	update public.tbl_matches set home_player_id = p_keep_id where home_player_id = p_remove_id;
	update public.tbl_matches set away_player_id = p_keep_id where away_player_id = p_remove_id;
	-- Match referee (20261024162559). Set null on delete, so without this a
	-- claim would quietly forget who was refereeing.
	update public.tbl_matches set referee_player_id = p_keep_id where referee_player_id = p_remove_id;

	update public.tbl_frames set referee_player_id = p_keep_id where referee_player_id = p_remove_id;
	update public.tbl_frames set break_player_id   = p_keep_id where break_player_id   = p_remove_id;
	update public.tbl_frame_participants set player_id = p_keep_id where player_id = p_remove_id;
	-- Doubles seats (20261119124608), restrict on delete like the match's own columns.
	update public.tbl_match_side_players set player_id = p_keep_id where player_id = p_remove_id;
	perform set_config('tdc.card_unlock', 'off', true);

	-- Competitions. Both of these cascade on delete, so without them the
	-- signup record's tournament entries and official roles would vanish the
	-- moment it is deleted below — quietly, at the exact moment staff link
	-- the records. Plain updates, not upserts: both tables are unique per
	-- (tournament, player), so a record somehow in the same tournament twice
	-- fails loudly rather than losing one of them.
	update public.tbl_tournament_entrants set player_id = p_keep_id where player_id = p_remove_id;
	update public.tbl_competition_roles   set player_id = p_keep_id where player_id = p_remove_id;

	-- What this person has been told. Added 20261022100000.
	--
	-- Load-bearing, despite notifications needing an account: the record
	-- being *removed* here is the signup record — the one with the account,
	-- and therefore the only one that can have notifications. The walk-in
	-- record survives and inherits the login. Without this line, claiming a
	-- walk-in would silently wipe everything that account had been told.
	--
	-- The settings move too (20261024090641). They were left out on the
	-- grounds that p_keep_id is a walk-in and has none, but the settings that
	-- matter are the account's, on p_remove_id, and deleting that record took
	-- them with it: somebody who had turned league notifications off had them
	-- back on after a claim. If both somehow have a setting for a category,
	-- the account's wins (UV, 24 Oct: always the account's).
	update public.tbl_notifications set player_id = p_keep_id where player_id = p_remove_id;

	delete from public.tbl_notification_prefs k
	where k.player_id = p_keep_id
		and exists (select 1 from public.tbl_notification_prefs r
			where r.player_id = p_remove_id and r.category = k.category);
	update public.tbl_notification_prefs set player_id = p_keep_id where player_id = p_remove_id;

	-- League seasons (20261022180000). Unique per (season, player), so a record
	-- somehow entered twice fails loudly rather than losing one of the two —
	-- the same stance as the tournament entries above, with the friendly
	-- message the guards at the top give.
	update public.tbl_league_season_entrants set player_id = p_keep_id where player_id = p_remove_id;

	-- Tonight's squad and lineup (20261022230000, missing until 20261024090641).
	-- The squad cascades and the order is set null, so a claim used to take a
	-- league player out of every squad and leave their lineup positions empty.
	--
	-- A walk-in cannot be a league player, so it cannot be in either table
	-- through any function. If it somehow is, in a match where the account is
	-- too, the account's place stands and the walk-in's goes (UV, 24 Oct):
	-- its squad row is deleted and its positions emptied, which is what a
	-- captain clearing a position leaves. Matched on the match, not the side,
	-- so one person never ends up in one team's lineup and the other's squad.
	update public.tbl_league_match_order k
	set player_id = null
	where k.player_id = p_keep_id
		and (
			exists (select 1 from public.tbl_league_match_squad r where r.match_id = k.match_id and r.player_id = p_remove_id)
			or exists (select 1 from public.tbl_league_match_order r where r.match_id = k.match_id and r.player_id = p_remove_id)
		);
	delete from public.tbl_league_match_squad k
	where k.player_id = p_keep_id
		and (
			exists (select 1 from public.tbl_league_match_squad r where r.match_id = k.match_id and r.player_id = p_remove_id)
			or exists (select 1 from public.tbl_league_match_order r where r.match_id = k.match_id and r.player_id = p_remove_id)
		);
	update public.tbl_league_match_squad set player_id = p_keep_id where player_id = p_remove_id;
	update public.tbl_league_match_order set player_id = p_keep_id where player_id = p_remove_id;

	-- Added 20261022180000, found while reading this function for leagues.
	-- Neither table was here. tbl_match_events.player_id is ON DELETE RESTRICT,
	-- so a signup record that had ever submitted or answered a card made the
	-- delete below fail with a raw foreign-key error — loud, not lossy, but a
	-- walk-in claim would simply not go through. tbl_deleted_matches is set
	-- null (or restrict, for deleted_by), which would have forgotten who
	-- removed a match. Plain updates: neither table has a uniqueness rule on
	-- the player, so there is nothing to collide with.
	update public.tbl_match_events   set player_id = p_keep_id where player_id = p_remove_id;
	update public.tbl_deleted_matches set home_player_id = p_keep_id where home_player_id = p_remove_id;
	update public.tbl_deleted_matches set away_player_id = p_keep_id where away_player_id = p_remove_id;
	-- Doubles (20261119124608): arrays, so no foreign key would catch them.
	update public.tbl_deleted_matches set home_players = array_replace(home_players, p_remove_id, p_keep_id)
		where p_remove_id = any (home_players);
	update public.tbl_deleted_matches set away_players = array_replace(away_players, p_remove_id, p_keep_id)
		where p_remove_id = any (away_players);
	update public.tbl_deleted_matches set deleted_by     = p_keep_id where deleted_by     = p_remove_id;

	-- Who set a score by hand, and who changed a frame. Both "on delete set
	-- null", so these forget the person rather than blocking.
	update public.tbl_match_result_override set set_by = p_keep_id where set_by = p_remove_id;
	update public.tbl_frame_edit set edited_by_player_id = p_keep_id where edited_by_player_id = p_remove_id;

	-- Asking to join a team (20261105153021). Cascades on delete, so without
	-- this a claim would quietly take back every request the account made.
	-- Unique per (team, player): where both asked the same team, the
	-- account's request stands and the walk-in's goes.
	delete from public.tbl_team_join_requests k
	where k.player_id = p_keep_id
		and exists (select 1 from public.tbl_team_join_requests r
			where r.player_id = p_remove_id and r.team_id = k.team_id);
	update public.tbl_team_join_requests set player_id = p_keep_id where player_id = p_remove_id;

	-- Following (this migration). Cascades on delete, so without this a claim
	-- would quietly lose everyone following the walk-in or the account, and
	-- everyone the account follows. The two records following each other would
	-- become somebody following themselves, so that goes first; where both
	-- follow the same player, or the same player follows both, one row stands.
	delete from public.tbl_player_follows
	where (follower_id = p_remove_id and followed_id = p_keep_id)
		or (follower_id = p_keep_id and followed_id = p_remove_id);
	delete from public.tbl_player_follows k
	where k.follower_id = p_keep_id
		and exists (select 1 from public.tbl_player_follows r
			where r.follower_id = p_remove_id and r.followed_id = k.followed_id);
	update public.tbl_player_follows set follower_id = p_keep_id where follower_id = p_remove_id;
	delete from public.tbl_player_follows k
	where k.followed_id = p_keep_id
		and exists (select 1 from public.tbl_player_follows r
			where r.followed_id = p_remove_id and r.follower_id = k.follower_id);
	update public.tbl_player_follows set followed_id = p_keep_id where followed_id = p_remove_id;

	-- The events and clubs followed (20261212210505). They cascade on delete too. Only the
	-- account's record follows anything, but where both somehow follow the same one, one
	-- row stands.
	insert into public.tbl_series_follows (follower_id, series_id, created_at)
	select p_keep_id, f.series_id, f.created_at
	from public.tbl_series_follows f where f.follower_id = p_remove_id
	on conflict (follower_id, series_id) do nothing;
	delete from public.tbl_series_follows where follower_id = p_remove_id;
	insert into public.tbl_venue_follows (follower_id, venue_id, created_at)
	select p_keep_id, f.venue_id, f.created_at
	from public.tbl_venue_follows f where f.follower_id = p_remove_id
	on conflict (follower_id, venue_id) do nothing;
	delete from public.tbl_venue_follows where follower_id = p_remove_id;

	-- Devices (20261113164109). The account's record is the one with rows:
	-- a walk-in has no sign-in, so it never records one. Moved rather than
	-- left to the cascade, or a claim would lose the account's history of
	-- using the app. Where both somehow have the same device, the two are
	-- folded together.
	insert into public.tbl_player_devices (player_id, os, browser, installed, first_seen, last_seen, days_seen)
	select p_keep_id, d.os, d.browser, d.installed, d.first_seen, d.last_seen, d.days_seen
	from public.tbl_player_devices d where d.player_id = p_remove_id
	on conflict (player_id, os, browser, installed) do update
		set first_seen = least(public.tbl_player_devices.first_seen, excluded.first_seen),
			last_seen  = greatest(public.tbl_player_devices.last_seen, excluded.last_seen),
			days_seen  = public.tbl_player_devices.days_seen + excluded.days_seen;
	delete from public.tbl_player_devices where player_id = p_remove_id;

	-- Discrepancies accepted (20261117054351). Set null on delete, so without
	-- this a claim would forget who accepted; and a forgotten acceptor stops
	-- counting as the entry a later change overruled.
	update public.tbl_frame_change_accept set accepted_by_player_id = p_keep_id where accepted_by_player_id = p_remove_id;

	-- Connection requests (20261127134429). Both players cascade on delete.
	-- Any ask about either record as a walk-in is over: the walk-in is now an
	-- account (and the ask being answered is one of these). An ask to the
	-- account about some other walk-in moves with the account, as its
	-- notifications do.
	delete from public.tbl_player_connect_requests where walk_in_player_id in (p_keep_id, p_remove_id);
	update public.tbl_player_connect_requests set account_player_id = p_keep_id where account_player_id = p_remove_id;

	-- Entrant scorers (20261202). The player cascades on delete, so without
	-- this a claim would quietly stop the account scoring for the team it was
	-- linked to. A link the kept record already has is dropped, not doubled.
	delete from public.tbl_tournament_entrant_scorers s
	where s.player_id = p_remove_id
		and exists (
			select 1 from public.tbl_tournament_entrant_scorers k
			where k.entrant_id = s.entrant_id and k.player_id = p_keep_id
		);
	update public.tbl_tournament_entrant_scorers set player_id = p_keep_id where player_id = p_remove_id;

	-- Competitions (20261203083444, 20261203083448). The lasting solo entity:
	-- the walk-in's is kept and takes the account's entries and match sides,
	-- then the account's goes, with its member row (docs/design/competitions.md
	-- §9.3). Entries and matches do not cascade from an entity, so without
	-- this the delete below would fail. Where only the account's exists, it
	-- becomes the walk-in's. The guards above have made sure nothing collides.
	select id into v_keep_solo   from public.tbl_entities where solo_player_id = p_keep_id;
	select id into v_remove_solo from public.tbl_entities where solo_player_id = p_remove_id;

	if v_remove_solo is not null and v_keep_solo is null then
		update public.tbl_entities set solo_player_id = p_keep_id where id = v_remove_solo;
	elsif v_remove_solo is not null then
		update public.tbl_entries set entity_id = v_keep_solo where entity_id = v_remove_solo;
		perform set_config('tdc.card_unlock', 'on', true);
		update public.tbl_matches set home_entity_id = v_keep_solo where home_entity_id = v_remove_solo;
		update public.tbl_matches set away_entity_id = v_keep_solo where away_entity_id = v_remove_solo;
		perform set_config('tdc.card_unlock', 'off', true);
		update public.tbl_deleted_matches set home_entity_id = v_keep_solo where home_entity_id = v_remove_solo;
		update public.tbl_deleted_matches set away_entity_id = v_keep_solo where away_entity_id = v_remove_solo;
		delete from public.tbl_entities where id = v_remove_solo;
	end if;

	-- Every other place the account holds, in a team, a pair or a
	-- competition. Cascades on delete, so without this a claim would quietly
	-- take the account off its teams. Plain update: the guards above refuse
	-- anything it could collide with.
	update public.tbl_members set player_id = p_keep_id where player_id = p_remove_id;

	-- Asking to join a team, as tbl_team_join_requests above: where both
	-- asked the same team, the account's request stands.
	delete from public.tbl_entity_join_requests k
	where k.player_id = p_keep_id
		and exists (select 1 from public.tbl_entity_join_requests r
			where r.player_id = p_remove_id and r.entity_id = k.entity_id);
	update public.tbl_entity_join_requests set player_id = p_keep_id where player_id = p_remove_id;

	-- Coach and official requests (20261213110000). Only an account asks, so
	-- they are the account's; where both records hold one for a role, the
	-- account's stands. It cascades on delete: an approval would be lost.
	delete from public.tbl_role_requests k
	where k.player_id = p_keep_id
		and exists (select 1 from public.tbl_role_requests r
			where r.player_id = p_remove_id and r.role = k.role);
	update public.tbl_role_requests set player_id = p_keep_id where player_id = p_remove_id;

	-- Remove the signup record first, so its login link is free for the walk-in record.
	delete from public.tbl_players where id = p_remove_id;

	update public.tbl_players
	set user_id            = p_user_id,
		player_type        = 'member',
		guest_of_player_id = null,
		-- Keep the display name chosen at signup; names prefer what staff entered (they saw the ID).
		display_name       = case when v_remove.display_name = 'TDC (No Name)' then v_keep.display_name else v_remove.display_name end,
		first_name         = coalesce(v_keep.first_name, v_remove.first_name),
		last_name          = coalesce(v_keep.last_name,  v_remove.last_name),
		nationality        = coalesce(v_remove.nationality, v_keep.nationality)
	where id = p_keep_id;

	return p_keep_id;
end;
$function$;
