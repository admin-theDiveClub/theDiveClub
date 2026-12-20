-- The owner's players page, /staff/players/ (UV, 20 Dec: "create a new staff page
-- for player management (just like event management). In this page, keep a section
-- for players which may be duplicates or players who are marked as walk-ins but may
-- have accounts"; "I need to be able to connect walk-ins to accounts from here").
-- The site owner alone (UV). docs/systems/foundations.md, "The owner's players".
--
--   1. tbl_player_not_same: a pair the owner said is two people, so it leaves the
--      list for good (UV). It points at tbl_players, so the merge moves it (2).
--   2. private.tdc_merge_players: patched from its latest text, one block added
--      before the record is deleted. Nothing else in it changed.
--   3. private.tdc_close_pairs: who may be the same person. A walk-in or guest
--      with no account beside an account or another walk-in, each name close to
--      the other (the lower of the two ways round, so "Sam" is not every Sam), at
--      0.8 or more: 101 pairs on production on 20 Dec. Never a pair set aside, nor
--      two who have played each other in a frame or a match.
--   4. tdc_owner_players: everybody, with their events, matches and last frame.
--      tdc_owner_player_pairs: the pairs, and for a walk-in beside an account the
--      tournament an ask would name and any ask waiting.
--      tdc_owner_not_same: set a pair aside.
--   5. tdc_staff_link_account: the site owner may link at any venue (Link now).
--      Patched from its latest text: the two venue checks pass for the site owner.
--   6. tdc_owner_join_walk_ins: one walk-in dropped onto another (UV: "let me drag
--      and drop to merge"); the one dropped onto is kept (UV), with its own name,
--      type and picture. The merge does the moving, refusals and all.

-- ── 1. Not the same person ──
create table public.tbl_player_not_same (
	player_a   uuid not null references public.tbl_players (id) on delete cascade,
	player_b   uuid not null references public.tbl_players (id) on delete cascade,
	created_at timestamptz not null default now(),
	created_by uuid references auth.users (id) on delete set null,
	primary key (player_a, player_b),
	constraint tbl_player_not_same_order check (player_a < player_b)
);
create index tbl_player_not_same_b_idx on public.tbl_player_not_same (player_b);
comment on table public.tbl_player_not_same is
	'Two player records the site owner said are two people, on the players page, so the pair is not offered again. player_a is the lower id. Read and written only through the tdc_owner_ functions; the merge moves a pair onto the kept record.';

alter table public.tbl_player_not_same enable row level security;
revoke all on public.tbl_player_not_same from public, anon, authenticated;
grant select, insert, update, delete on public.tbl_player_not_same to service_role;

-- ── 2. The merge ──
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
	-- Their CueScore players (CueScore import, 18 Dec)
	update public.tbl_cuescore_players set player_id = p_keep_id where player_id = p_remove_id;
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

	-- "Not the same person" (20261220114103), the owner's players page. Each pair
	-- moves to the kept record, so a pair the owner set aside stays set aside;
	-- the pair of these two is over, and one the kept record already has is not
	-- doubled. It cascades on delete: without this the pairs would come back.
	insert into public.tbl_player_not_same (player_a, player_b, created_at, created_by)
	select least(o.other, p_keep_id), greatest(o.other, p_keep_id), o.created_at, o.created_by
	from (
		select case when n.player_a = p_remove_id then n.player_b else n.player_a end as other, n.created_at, n.created_by
		from public.tbl_player_not_same n
		where p_remove_id in (n.player_a, n.player_b)
	) o
	where o.other <> p_keep_id
	on conflict do nothing;
	delete from public.tbl_player_not_same where p_remove_id in (player_a, player_b);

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
		nationality        = coalesce(v_remove.nationality, v_keep.nationality),
		-- The account's picture, in the folder it was uploaded to (20261215070000)
		avatar_folder      = case when v_remove.avatar_path is null then v_keep.avatar_folder else split_part(v_remove.avatar_path, '/', 1)::uuid end,
		avatar_path        = coalesce(v_remove.avatar_path, v_keep.avatar_path)
	where id = p_keep_id;

	return p_keep_id;
end;
$function$

;

-- ── 3. Who may be the same person ──
-- Each player's display name as words (private.tdc_name_words), with how it
-- sounds. A pair is looked at only when every word of the shorter name is in the
-- other, as written or as it sounds: one surname in common is not enough. Then
-- each name is scored against the other (private.tdc_name_closeness, the search's
-- own rule) and the lower of the two kept. One side is always a walk-in or guest
-- with no account (the record the merge keeps); the other has an account, or is a
-- walk-in too, each pair once.
create function private.tdc_close_pairs()
returns table (a_id uuid, b_id uuid, closeness numeric)
language sql stable set search_path = '' as $$
	with w as materialized (
		select p.id, p.user_id is not null as acct, x.w, extensions.dmetaphone(x.w) as sound,
			count(*) over (partition by p.id) as n
		from public.tbl_players p, unnest(private.tdc_name_words(p.display_name)) x(w)
		where char_length(x.w) >= 2
			and (p.user_id is not null or p.player_type in ('walk_in', 'guest'))
	), hits as (
		select a.id as a_id, b.id as b_id, a.w as aw, least(a.n, b.n) as need
		from w a join w b on b.w = a.w
		where not a.acct and a.id <> b.id and (b.acct or a.id < b.id)
		union
		select a.id, b.id, a.w, least(a.n, b.n)
		from w a join w b on b.sound = a.sound
		where a.sound <> '' and not a.acct and a.id <> b.id and (b.acct or a.id < b.id)
	), cand as (
		select h.a_id, h.b_id from hits h
		group by h.a_id, h.b_id, h.need
		having count(distinct h.aw) >= h.need
	), scored as (
		select c.a_id, c.b_id, least(
			private.tdc_name_closeness(pa.display_name, pb.display_name, pb.first_name, pb.last_name),
			private.tdc_name_closeness(pb.display_name, pa.display_name, pa.first_name, pa.last_name)) as closeness
		from cand c
		join public.tbl_players pa on pa.id = c.a_id
		join public.tbl_players pb on pb.id = c.b_id
	)
	select s.a_id, s.b_id, s.closeness
	from scored s
	where s.closeness >= 0.8
		and not exists (select 1 from public.tbl_player_not_same n
			where n.player_a = least(s.a_id, s.b_id) and n.player_b = greatest(s.a_id, s.b_id))
		-- Two who have played each other are two people
		and not exists (select 1 from public.tbl_frame_participants x
			join public.tbl_frame_participants y on y.frame_id = x.frame_id
			where x.player_id = s.a_id and y.player_id = s.b_id)
		and not exists (select 1 from public.tbl_matches m
			where (m.home_player_id = s.a_id and m.away_player_id = s.b_id)
				or (m.home_player_id = s.b_id and m.away_player_id = s.a_id));
$$;
revoke execute on function private.tdc_close_pairs() from public, anon, authenticated;

-- ── 4. The reads, and setting a pair aside ──
-- Everybody, as the Everyone table shows them: events (not a league night's own
-- tournament), matches they have played a frame in, their last frame, and who
-- made a record nobody signed up for. By name, so two records alike sit together.
create function public.tdc_owner_players()
returns table (id uuid, display_name text, first_name text, last_name text, player_type text, has_account boolean,
	avatar_path text, created_at timestamptz, made_by text, events integer, matches integer, last_played timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
	if not private.tdc_is_site_owner() then
		raise exception 'This page is for The Dive Club''s owner.';
	end if;

	return query
	with ev as (
		select m.player_id, count(distinct c.id)::integer as n
		from public.tbl_members m
		left join public.tbl_entries e on m.competition_id is null and e.entity_id = m.entity_id
		join public.tbl_competitions c on c.id = coalesce(m.competition_id, e.competition_id) and c.night_stage_id is null
		group by m.player_id
	), pl as (
		select fp.player_id, count(distinct f.match_id)::integer as n, max(coalesce(f.ended_at, f.started_at, f.created_at)) as last
		from public.tbl_frame_participants fp
		join public.tbl_frames f on f.id = fp.frame_id
		group by fp.player_id
	)
	select p.id, p.display_name, p.first_name, p.last_name, p.player_type, p.user_id is not null, p.avatar_path, p.created_at,
		case when p.user_id is null then (select x.display_name from public.tbl_players x where x.user_id = p.created_by) end,
		coalesce(ev.n, 0), coalesce(pl.n, 0), pl.last
	from public.tbl_players p
	left join ev on ev.player_id = p.id
	left join pl on pl.player_id = p.id
	order by lower(p.display_name), p.created_at;
end;
$$;
revoke execute on function public.tdc_owner_players() from public, anon;
grant execute on function public.tdc_owner_players() to authenticated;

-- The pairs, a walk-in beside an account first. For those, the tournament an ask
-- would name (the walk-in's latest that the account is not in: tdc_ask_to_connect
-- needs one) and the ask already waiting, if any.
create function public.tdc_owner_player_pairs()
returns table (a_id uuid, b_id uuid, closeness numeric, ask_in uuid, ask_event text, asked_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
	if not private.tdc_is_site_owner() then
		raise exception 'This page is for The Dive Club''s owner.';
	end if;

	return query
	select c.a_id, c.b_id, c.closeness, t.id, t.name, r.created_at
	from private.tdc_close_pairs() c
	join public.tbl_players b on b.id = c.b_id
	left join lateral (
		select tt.id, tt.name
		from public.tbl_tournament_entrants te
		join public.tbl_tournaments tt on tt.id = te.tournament_id
		where b.user_id is not null and te.player_id = c.a_id
			and not exists (select 1 from public.tbl_tournament_entrants x
				where x.tournament_id = te.tournament_id and x.player_id = c.b_id)
		order by te.created_at desc
		limit 1
	) t on true
	left join public.tbl_player_connect_requests r on r.walk_in_player_id = c.a_id and r.account_player_id = c.b_id
	order by (b.user_id is not null) desc, c.closeness desc, c.a_id, c.b_id;
end;
$$;
revoke execute on function public.tdc_owner_player_pairs() from public, anon;
grant execute on function public.tdc_owner_player_pairs() to authenticated;

-- Not the same person: the pair leaves the list for good (UV)
create function public.tdc_owner_not_same(p_player_a uuid, p_player_b uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
	if not private.tdc_is_site_owner() then
		raise exception 'Only The Dive Club''s owner can set a pair aside.';
	end if;
	if p_player_a is null or p_player_b is null or p_player_a = p_player_b
		or (select count(*) from public.tbl_players where id in (p_player_a, p_player_b)) <> 2 then
		raise exception 'TDC (Error): those are not two players.';
	end if;
	insert into public.tbl_player_not_same (player_a, player_b, created_by)
	values (least(p_player_a, p_player_b), greatest(p_player_a, p_player_b), (select auth.uid()))
	on conflict do nothing;
end;
$$;
revoke execute on function public.tdc_owner_not_same(uuid, uuid) from public, anon;
grant execute on function public.tdc_owner_not_same(uuid, uuid) to authenticated;

-- ── 5. Link now: the site owner at any venue ──
CREATE OR REPLACE FUNCTION public.tdc_staff_link_account(p_venue_id uuid, p_walk_in_player_id uuid, p_account_player_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_user_id        uuid := auth.uid();
	v_account_user   uuid;
begin
	if v_user_id is null then
		raise exception 'TDC (Error): not signed in.';
	end if;
	-- An owner or admin of the venue, never plain staff (audit B4, 8 Dec): the
	-- link hands a record's whole history and its credits to an account, and it
	-- cannot be undone.
	-- The site owner too, for every venue, from the players page (20261220114103)
	if not private.tdc_is_site_owner() and not private.tdc_has_venue_role(p_venue_id, array['owner', 'admin']) then
		raise exception 'Only an owner or admin of this venue can link a walk-in record to an account.';
	end if;
	-- And only a record that is this venue's (private.tdc_walk_in_at_venue)
	if not private.tdc_is_site_owner() and not private.tdc_walk_in_at_venue(p_walk_in_player_id, p_venue_id) then
		raise exception 'That walk-in record is not from this venue: nobody on its staff made it, and it has not played, entered a competition or held credits here. The venue it comes from can link it.';
	end if;

	select user_id into v_account_user from public.tbl_players where id = p_account_player_id;
	if v_account_user is null then
		raise exception 'The second player has no account. Choose the player record that signed up.';
	end if;
	if v_account_user = v_user_id then
		raise exception 'You can''t link a record to your own account. Please ask another staff member.';
	end if;

	return private.tdc_merge_players(p_walk_in_player_id, p_account_player_id, v_account_user);
end;
$function$

;

-- ── 6. One walk-in dropped onto another ──
-- p_into is kept (UV: the one dropped onto) and p_from goes. The merge moves
-- everything and refuses what it always refuses (an SA ID on both, played each
-- other, the same match, competition, team or pair). It makes the kept record an
-- account's, so afterwards the kept record is put back as it was: its type, host,
-- name and picture, the names and nationality filled from the other where it had
-- none. The merge ends every ask about either record; an ask waiting about the
-- kept one (or else the other's, now about the kept one) is put back.
create function public.tdc_owner_join_walk_ins(p_from uuid, p_into uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
	v_from public.tbl_players%rowtype;
	v_into public.tbl_players%rowtype;
	v_ask  public.tbl_player_connect_requests%rowtype;
begin
	if not private.tdc_is_site_owner() then
		raise exception 'Only The Dive Club''s owner can join two walk-ins.';
	end if;
	select * into v_from from public.tbl_players where id = p_from;
	select * into v_into from public.tbl_players where id = p_into;
	if v_from.id is null or v_into.id is null or p_from = p_into then
		raise exception 'TDC (Error): those are not two players.';
	end if;
	if v_from.user_id is not null or v_from.player_type not in ('walk_in', 'guest') then
		raise exception '% has an account. Drop the walk-in onto them to link the two.', v_from.display_name;
	end if;
	if v_into.user_id is not null or v_into.player_type not in ('walk_in', 'guest') then
		raise exception '% has an account: that is Link now, not joining two walk-ins.', v_into.display_name;
	end if;

	select * into v_ask from public.tbl_player_connect_requests where walk_in_player_id = p_into;
	if v_ask.id is null then
		select * into v_ask from public.tbl_player_connect_requests where walk_in_player_id = p_from;
	end if;

	perform private.tdc_merge_players(p_into, p_from, null);

	update public.tbl_players
	-- A guest of the record that went is nobody's guest now
	set player_type        = case when v_into.guest_of_player_id = p_from then 'walk_in' else v_into.player_type end,
		guest_of_player_id = case when v_into.guest_of_player_id = p_from then null else v_into.guest_of_player_id end,
		display_name       = v_into.display_name,
		first_name         = coalesce(v_into.first_name, v_from.first_name),
		last_name          = coalesce(v_into.last_name, v_from.last_name),
		nationality        = coalesce(v_into.nationality, v_from.nationality),
		avatar_path        = coalesce(v_into.avatar_path, v_from.avatar_path),
		avatar_folder      = case when v_into.avatar_path is not null then v_into.avatar_folder else avatar_folder end
	where id = p_into;

	if v_ask.id is not null then
		insert into public.tbl_player_connect_requests (id, created_at, tournament_id, competition_id, walk_in_player_id, account_player_id, asked_by)
		values (v_ask.id, v_ask.created_at, v_ask.tournament_id, v_ask.competition_id, p_into, v_ask.account_player_id, v_ask.asked_by)
		on conflict do nothing;
	end if;

	return p_into;
end;
$$;
revoke execute on function public.tdc_owner_join_walk_ins(uuid, uuid) from public, anon;
grant execute on function public.tdc_owner_join_walk_ins(uuid, uuid) to authenticated;
