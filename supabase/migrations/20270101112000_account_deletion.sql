-- Deleting your account (STATUS B9; designed with UV, 1 Jan 2027; docs/systems/foundations.md,
-- "Deleting your account").
--
-- The Account card's last row asks for it. The request is refused while the person runs an
-- event nobody else runs, owns or runs a venue, has an order being made or ready, has an online
-- payment still going through, or is the site owner. Made, it signs them out on every device and
-- an email says when the account goes and that signing in stops it. During the 30 days nothing
-- changes for anybody else. A sign-in within them cancels it (a trigger on auth.users), and the
-- page they land on says so. On day 30 a job does it all in one transaction:
--
--   credits closed with a ledger row "Account deleted"; an order not yet being made cancelled
--   (refunded first, so the credits are closed whole), one the club has started kept for
--   collecting (UV); a top-up waiting at the club cancelled; entries in
--   tournaments not started Withdrawn, the fee kept; a place in a league season not finished
--   Withdrawn on the team, frames kept; the login and everything personal deleted; the player
--   row kept with its names (as a walk-in's: the names show in match histories) and
--   deleted_at. Its profile reads "Deleted player" with its matches, and it is in no search.
--
-- Then the edge function delete-account removes the picture files (storage.objects refuses a
-- delete in SQL) and sends the emails. Credits that come back to a deleted player afterwards
-- (a kept order cancelled) are closed as they land. The site owner may remove the name from the
-- histories too (tdc_owner_remove_name), a singles team named from it included.
--
--   1. tbl_players.deleted_at; tbl_account_deletions, a row a request
--   2. private.tdc_signed_in_recently: a sign-in within 10 minutes
--   3. private.tdc_account_deletion_refusal: why it can't be done, or null
--   4. tdc_my_account_deletion: what would go and what stays, for the screen
--   5. tdc_request_account_deletion: the request
--   6. Signing in cancels it, with a notice under the bell; tdc_account_deletion_cancelled tells
--      the page, once
--   7. private.tdc_delete_account: day 30; credits landing afterwards closed
--   8. The job, and the edge function's own two calls
--   9. tdc_owner_remove_name
--  10. Patched from their latest text (nothing else in them changed): the merge refuses a
--      deleted player and an account being deleted; every search, the owner's pairs and adding
--      a tournament entrant leave a deleted player out (adding a league player already needs an
--      account); a season turning keeps a deleted player's place as it is, never a placeholder;
--      the profile; the owner's players list says who was deleted.
--
-- Every table that names a player or a login is handled by the merge, this deletion, or both:
-- test 231 lists them from the catalogue and fails on one named in neither.

-- ── 1. What is kept ──
alter table public.tbl_players add column deleted_at timestamptz;
comment on column public.tbl_players.deleted_at is
	'When the account was deleted (B9). The row stays, as every match points at it, with its names (they show in match histories, as a walk-in''s do) and nothing else: no login, picture, nationality or short link. Its profile reads "Deleted player"; no search or finder offers it.';

create table public.tbl_account_deletions (
	id             uuid primary key default private.tdc_new_id(),
	player_id      uuid not null references public.tbl_players (id) on delete cascade,
	user_id        uuid not null,
	email          text,
	requested_at   timestamptz not null default now(),
	due_at         timestamptz not null,
	cancelled_at   timestamptz,
	told_at        timestamptz,
	done_at        timestamptz,
	files          text[] not null default '{}',
	asked_email_at timestamptz,
	done_email_at  timestamptz,
	claimed_at     timestamptz,
	attempts       integer not null default 0,
	last_error     text,
	constraint tbl_account_deletions_one_end check (cancelled_at is null or done_at is null),
	constraint tbl_account_deletions_last_error check (char_length(last_error) <= 500)
);
create unique index tbl_account_deletions_open on public.tbl_account_deletions (player_id)
	where cancelled_at is null and done_at is null;
create index tbl_account_deletions_user on public.tbl_account_deletions (user_id);
comment on table public.tbl_account_deletions is
	'A request to delete an account (B9): made, then cancelled by a sign-in or done on due_at. user_id has no foreign key, as the login goes on the day. email is where the two emails go, emptied once the last is sent; files are the pictures for delete-account to remove, emptied once they are gone. No grants: only its functions read and write it.';
alter table public.tbl_account_deletions enable row level security;
revoke all on public.tbl_account_deletions from public, anon, authenticated;

-- ── 2. A sign-in within 10 minutes ──
-- The newest of the sign-in's own times (the token's amr, which a refresh keeps) and when its
-- session began
create function private.tdc_signed_in_recently()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
	select coalesce((
			select max((a ->> 'timestamp')::bigint) >= extract(epoch from now() - interval '10 minutes')
			from jsonb_array_elements(case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) a
		), false)
		or coalesce((
			select s.created_at >= now() - interval '10 minutes'
			from auth.sessions s
			where s.id = private.tdc_session_id() and s.user_id = (select auth.uid())
		), false);
$$;
revoke execute on function private.tdc_signed_in_recently() from public, anon, authenticated;

-- ── 3. Why it can't be done, or null ──
create function private.tdc_account_deletion_refusal(p_player uuid, p_user uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_words text;
begin
	if exists (select 1 from public.tbl_venue_staff s join public.tbl_venues v on v.id = s.venue_id
		where v.slug = 'the-dive-club' and s.user_id = p_user and s.role = 'owner') then
		return 'This is the site owner''s account, so it can''t be deleted.';
	end if;

	select case s.role when 'owner' then 'You own ' else 'You are an admin of ' end || v.name
		|| '. Email admin@thediveclub.org to pass it on first.' into v_words
	from public.tbl_venue_staff s join public.tbl_venues v on v.id = s.venue_id
	where s.user_id = p_user and s.role in ('owner', 'admin')
	order by s.role = 'owner' desc, v.name
	limit 1;
	if v_words is not null then
		return v_words;
	end if;

	-- An event nobody else runs: an unfinished one where they are its only director
	select 'You run ' || case when s.called = 'league' then s.name || ', ' || c.name else c.name end
		|| ' and nobody else does. Add another director first.' into v_words
	from public.tbl_competition_roles r
	join public.tbl_competitions c on c.id = r.competition_id
	join public.tbl_series s on s.id = c.series_id
	where r.player_id = p_player and r.role = 'director'
		and c.status not in ('complete', 'cancelled')
		and not exists (select 1 from public.tbl_competition_roles o
			where o.competition_id = r.competition_id and o.role = 'director' and o.player_id <> p_player)
	order by c.created_at
	limit 1;
	if v_words is not null then
		return v_words;
	end if;

	select 'Order ' || chr(64 + extract(isodow from o.order_day)::integer) || o.order_number
		|| case o.status when 'ready' then ' is ready' else ' is being made' end
		|| '. Collect it first.' into v_words
	from public.tbl_shop_orders o
	where o.player_id = p_player and o.status in ('preparing', 'ready')
	order by o.placed_at
	limit 1;
	if v_words is not null then
		return v_words;
	end if;

	-- A payment online still going through: PayFast's notice, or the safety net that reads
	-- its history for 48 hours (payments.md), could still land it
	if exists (select 1 from public.tbl_credit_top_ups t
		where t.player_id = p_player and t.status = 'waiting' and t.payment_connection_id is not null
			and t.created_at > now() - interval '48 hours') then
		return 'A payment of yours online is still going through. Try again once it has landed, within two days.';
	end if;

	return null;
end;
$$;
revoke execute on function private.tdc_account_deletion_refusal(uuid, uuid) from public, anon, authenticated;

-- ── 4. What would go and what stays, for the screen ──
-- { refused, fresh, due_at, email, picture, document, credits: [{ venue, credits }],
--   orders: [{ label, status }], events: [{ name, kind }], personal, frames, matches }
-- Each part only where it applies; the screen draws a line for each.
create function public.tdc_my_account_deletion()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_user   uuid := (select auth.uid());
	v_player public.tbl_players%rowtype;
begin
	if v_user is null then
		raise exception 'Sign in first.' using errcode = '42501';
	end if;
	select * into v_player from public.tbl_players where user_id = v_user;
	if v_player.id is null then
		raise exception 'TDC (Error): no player record for this account.';
	end if;

	return jsonb_build_object(
		'refused', private.tdc_account_deletion_refusal(v_player.id, v_user),
		'fresh', private.tdc_signed_in_recently(),
		'due_at', now() + interval '30 days',
		'email', (select u.email from auth.users u where u.id = v_user),
		'picture', v_player.avatar_path is not null,
		'document', (select i.kind from public.tbl_player_identifiers i
			where i.player_id = v_player.id and i.kind in ('sa_id', 'passport') order by i.created_at limit 1),
		'credits', coalesce((
			select jsonb_agg(jsonb_build_object('venue', v.name, 'credits', b.n) order by v.name)
			from (select l.venue_id, sum(l.amount)::integer as n from public.tbl_credit_ledger l
				where l.player_id = v_player.id group by l.venue_id having sum(l.amount) > 0) b
			join public.tbl_venues v on v.id = b.venue_id
		), '[]'::jsonb),
		'orders', coalesce((
			select jsonb_agg(jsonb_build_object('label', chr(64 + extract(isodow from o.order_day)::integer) || o.order_number,
				'status', o.status) order by o.placed_at)
			from public.tbl_shop_orders o
			where o.player_id = v_player.id and o.status in ('waiting', 'placed')
		), '[]'::jsonb),
		'events', coalesce((
			select jsonb_agg(jsonb_build_object('name', x.name, 'kind', x.kind) order by x.at)
			from (
				select c.name, 'tournament' as kind, c.created_at as at
				from private.v_tournament_entrants te
				join public.tbl_competitions c on c.id = te.tournament_id
				where te.player_id = v_player.id and te.status <> 'withdrawn' and c.status in ('draft', 'open', 'ready')
				union all
				select l.name || ', ' || s.name, 'league', s.created_at
				from public.tbl_league_season_entrants e
				join public.tbl_league_seasons s on s.id = e.league_season_id
				join public.tbl_leagues l on l.id = s.league_id
				where e.player_id = v_player.id and e.status <> 'withdrawn' and s.status <> 'finished'
			) x
		), '[]'::jsonb),
		'personal', exists (select 1 from public.tbl_player_follows f where v_player.id in (f.follower_id, f.followed_id))
			or exists (select 1 from public.tbl_series_follows f where f.follower_id = v_player.id)
			or exists (select 1 from public.tbl_venue_follows f where f.follower_id = v_player.id)
			or exists (select 1 from public.tbl_notifications n where n.player_id = v_player.id)
			or exists (select 1 from public.tbl_player_devices d where d.player_id = v_player.id)
			or exists (select 1 from public.tbl_push_subscriptions s where s.user_id = v_user),
		'frames', (select count(*) from public.tbl_frame_participants fp where fp.player_id = v_player.id),
		'matches', (select count(*) from (
				select f.match_id from public.tbl_frame_participants fp join public.tbl_frames f on f.id = fp.frame_id
				where fp.player_id = v_player.id
				union
				select m.id from public.tbl_matches m where v_player.id in (m.home_player_id, m.away_player_id)
			) x)
	);
end;
$$;
revoke execute on function public.tdc_my_account_deletion() from public, anon;
grant execute on function public.tdc_my_account_deletion() to authenticated;

-- ── 5. The request ──
-- → { due_at }. Refused as the screen says; then every device is signed out (this one's
-- token keeps working until it expires, so the page signs itself out too) and the email goes
create function public.tdc_request_account_deletion()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_user   uuid := (select auth.uid());
	v_player uuid;
	v_words  text;
	v_due    timestamptz;
begin
	if v_user is null then
		raise exception 'Sign in first.' using errcode = '42501';
	end if;
	select id into v_player from public.tbl_players where user_id = v_user for update;
	if v_player is null then
		raise exception 'TDC (Error): no player record for this account.';
	end if;
	if not private.tdc_signed_in_recently() then
		raise exception 'Sign in again to delete your account: it needs a sign-in in the last 10 minutes.';
	end if;
	v_words := private.tdc_account_deletion_refusal(v_player, v_user);
	if v_words is not null then
		raise exception '%', v_words;
	end if;

	select due_at into v_due from public.tbl_account_deletions
	where player_id = v_player and cancelled_at is null and done_at is null;
	if v_due is null then
		insert into public.tbl_account_deletions (player_id, user_id, email, due_at)
		values (v_player, v_user, (select email from auth.users where id = v_user), now() + interval '30 days')
		returning due_at into v_due;
	end if;

	delete from auth.sessions where user_id = v_user;
	delete from public.tbl_device_sessions where user_id = v_user;
	perform private.tdc_account_deletion_kick();
	return jsonb_build_object('due_at', v_due);
end;
$$;
revoke execute on function public.tdc_request_account_deletion() from public, anon;
grant execute on function public.tdc_request_account_deletion() to authenticated;

-- ── 6. Signing in cancels it ──
-- Supabase stamps last_sign_in_at at every sign-in (a password, Google, a link, a TV's QR),
-- never at a token's refresh
create function private.tdc_account_deletion_cancel_on_sign_in()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_player uuid;
begin
	update public.tbl_account_deletions
	set cancelled_at = now(), email = null
	where user_id = new.id and cancelled_at is null and done_at is null
		and new.last_sign_in_at > requested_at
	returning player_id into v_player;
	-- Under the bell as well as on the page (UV, 1 Jan): once, as a request is cancelled once
	if v_player is not null then
		perform private.tdc_notify(v_player, 'admin', 'account_kept', 'Your account won’t be deleted',
			'You signed in, so the deletion you asked for is cancelled.', '/players/?me&account');
	end if;
	return new;
end;
$$;
revoke execute on function private.tdc_account_deletion_cancel_on_sign_in() from public, anon, authenticated;

create trigger on_auth_user_signed_in_keep_account
after update of last_sign_in_at on auth.users
for each row
when (new.last_sign_in_at is distinct from old.last_sign_in_at)
execute function private.tdc_account_deletion_cancel_on_sign_in();

-- The page after a sign-in asks once: a deletion this sign-in cancelled, said once
-- → { cancelled_at, due_at } or null
create function public.tdc_account_deletion_cancelled()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_row public.tbl_account_deletions%rowtype;
begin
	if (select auth.uid()) is null then
		raise exception 'Sign in first.' using errcode = '42501';
	end if;
	update public.tbl_account_deletions
	set told_at = now()
	where id = (select d.id from public.tbl_account_deletions d
		where d.user_id = (select auth.uid()) and d.cancelled_at > now() - interval '1 day' and d.told_at is null
		order by d.cancelled_at desc limit 1)
	returning * into v_row;
	if v_row.id is null then
		return null;
	end if;
	return jsonb_build_object('cancelled_at', v_row.cancelled_at, 'due_at', v_row.due_at);
end;
$$;
revoke execute on function public.tdc_account_deletion_cancelled() from public, anon;
grant execute on function public.tdc_account_deletion_cancelled() to authenticated;

-- ── 7. Day 30 ──
create function private.tdc_delete_account(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_req    public.tbl_account_deletions%rowtype;
	v_player public.tbl_players%rowtype;
	v_order  public.tbl_shop_orders%rowtype;
	v_place  public.tbl_league_season_entrants%rowtype;
	v_words  text;
	v_files  text[];
	v_email  text;
	v_b      record;
begin
	select * into v_req from public.tbl_account_deletions where id = p_id for update;
	if v_req.id is null or v_req.cancelled_at is not null or v_req.done_at is not null then
		return;
	end if;
	select * into v_player from public.tbl_players where id = v_req.player_id for update;

	-- Made a venue's owner or admin since (only a migration does that): never done unasked
	v_words := private.tdc_account_deletion_refusal(v_player.id, v_req.user_id);
	if v_words like 'This is the site owner%' or v_words like '% Email admin@thediveclub.org %' then
		raise exception 'TDC (Error): the account can''t be deleted: %', v_words;
	end if;

	-- Orders not yet being made are cancelled, their credits given back first so that the
	-- balance closed below is all of it. One the club started after the request stays, to be
	-- collected at the venue (UV, 1 Jan): what it paid left the balance when it was placed, so
	-- closing the balance leaves it alone
	for v_order in select * from public.tbl_shop_orders
		where player_id = v_player.id and status in ('waiting', 'placed') for update
	loop
		perform set_config('tdc.order_write', 'on', true);
		update public.tbl_shop_orders set status = 'cancelled', cancelled_at = now(), cancelled_by = null
		where id = v_order.id returning * into v_order;
		perform set_config('tdc.order_write', 'off', true);
		if v_order.pay_with = 'credits' and v_order.paid_at is not null then
			insert into public.tbl_credit_ledger (venue_id, player_id, amount, entry_type, reason, created_by, idempotency_key, order_id)
			values (v_order.venue_id, v_player.id, v_order.total_credits, 'order_refund', 'Account deleted', null,
				'order_refund:' || v_order.id, v_order.id);
		end if;
	end loop;

	-- A top-up waiting at the club is only a request. One online is never cancelled
	perform set_config('tdc.top_up_write', 'on', true);
	update public.tbl_credit_top_ups set status = 'cancelled', cancelled_at = now()
	where player_id = v_player.id and status = 'waiting' and payment_connection_id is null;
	perform set_config('tdc.top_up_write', 'off', true);

	-- Credits: closed, a venue at a time (UV: named on the screen, and lost)
	for v_b in select l.venue_id, sum(l.amount)::integer as n from public.tbl_credit_ledger l
		where l.player_id = v_player.id group by l.venue_id having sum(l.amount) > 0
	loop
		insert into public.tbl_credit_ledger (venue_id, player_id, amount, entry_type, reason, created_by, idempotency_key)
		values (v_b.venue_id, v_player.id, -v_b.n, 'adjustment', 'Account deleted', null,
			'account_deleted:' || v_req.id || ':' || v_b.venue_id);
	end loop;

	-- Entries in tournaments not started: Withdrawn, the fee kept (UV)
	update public.tbl_entries set status = 'withdrawn'
	where id in (select te.id from private.v_tournament_entrants te
		join public.tbl_competitions c on c.id = te.tournament_id
		where te.player_id = v_player.id and te.status <> 'withdrawn' and c.status in ('draft', 'open', 'ready'));

	-- A league season not finished: Withdrawn on the team; the frames stay (UV)
	for v_place in select e.* from public.tbl_league_season_entrants e
		join public.tbl_league_seasons s on s.id = e.league_season_id
		where e.player_id = v_player.id and e.status <> 'withdrawn' and s.status <> 'finished'
	loop
		v_place.status := 'withdrawn';
		v_place.is_captain := false;
		perform private.tdc_put_league_entrant(v_place);
	end loop;

	-- Everything personal. What names the login goes with it below
	delete from public.tbl_player_identifiers where player_id = v_player.id;
	delete from public.tbl_competition_roles where player_id = v_player.id;
	delete from public.tbl_tournament_entrant_scorers where player_id = v_player.id;
	delete from public.tbl_notifications where player_id = v_player.id;
	delete from public.tbl_notification_prefs where player_id = v_player.id;
	delete from public.tbl_email_prefs where player_id = v_player.id;
	delete from public.tbl_shop_emails where player_id = v_player.id;
	delete from public.tbl_shop_cart_items where player_id = v_player.id;
	delete from public.tbl_player_devices where player_id = v_player.id;
	delete from public.tbl_player_follows where v_player.id in (follower_id, followed_id);
	delete from public.tbl_series_follows where follower_id = v_player.id;
	delete from public.tbl_venue_follows where follower_id = v_player.id;
	delete from public.tbl_entity_join_requests where player_id = v_player.id;
	delete from public.tbl_player_connect_requests where v_player.id in (account_player_id, walk_in_player_id);
	delete from public.tbl_role_requests where player_id = v_player.id;
	delete from public.tbl_cuescore_players where player_id = v_player.id;
	delete from public.tbl_player_not_same where v_player.id in (player_a, player_b);

	-- The pictures, for delete-account to remove: the player's own folders and the wallpaper's
	select coalesce(array_agg(o.bucket_id || '/' || o.name order by o.bucket_id, o.name), '{}') into v_files
	from storage.objects o
	where (o.bucket_id = 'player-avatars' and (o.name like v_player.id || '/%'
			or (v_player.avatar_folder is not null and o.name like v_player.avatar_folder || '/%')))
		or (o.bucket_id = 'wallpaper-pictures' and o.name like v_req.user_id || '/%');

	update public.tbl_players
	set deleted_at = now(), user_id = null, avatar_path = null, avatar_folder = null, nationality = null, short_code = null
	where id = v_player.id;

	-- The login: its sessions, devices, push, staff place and wallpaper go with it; every
	-- "made by" it names is emptied. The guarded money tables let that one change through
	select email into v_email from auth.users where id = v_req.user_id;
	perform set_config('tdc.order_write', 'on', true);
	perform set_config('tdc.top_up_write', 'on', true);
	perform set_config('tdc.redeem_write', 'on', true);
	delete from auth.users where id = v_req.user_id;
	perform set_config('tdc.order_write', 'off', true);
	perform set_config('tdc.top_up_write', 'off', true);
	perform set_config('tdc.redeem_write', 'off', true);

	update public.tbl_account_deletions
	set done_at = now(), email = coalesce(v_email, email), files = v_files, last_error = null
	where id = v_req.id;
end;
$$;
revoke execute on function private.tdc_delete_account(uuid) from public, anon, authenticated;

-- Credits that come back to a deleted player (a kept order the club cancels, or the nightly job
-- does) are closed as they land: credits are lost with the account (UV)
create function private.tdc_close_deleted_credits()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	if new.amount > 0 and exists (select 1 from public.tbl_players where id = new.player_id and deleted_at is not null) then
		insert into public.tbl_credit_ledger (venue_id, player_id, amount, entry_type, reason, created_by, idempotency_key)
		values (new.venue_id, new.player_id, -new.amount, 'adjustment', 'Account deleted', null,
			'account_deleted:' || new.id);
	end if;
	return null;
end;
$$;
revoke execute on function private.tdc_close_deleted_credits() from public, anon, authenticated;

create trigger tbl_credit_ledger_deleted_player
after insert on public.tbl_credit_ledger
for each row execute function private.tdc_close_deleted_credits();

-- ── 8. The job, and the edge function's two calls ──
-- delete-account is told nothing: whoever calls it, it asks what is waiting. Without the
-- project's address in Vault (a local copy) nothing is sent
create function private.tdc_account_deletion_kick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_url text;
begin
	if not exists (select 1 from public.tbl_account_deletions d
		where (d.email is not null and d.attempts < 5
				and ((d.asked_email_at is null and d.cancelled_at is null) or (d.done_at is not null and d.done_email_at is null)))
			or cardinality(d.files) > 0) then
		return;
	end if;
	select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
	if v_url is null then
		return;
	end if;
	perform net.http_post(url => rtrim(v_url, '/') || '/functions/v1/delete-account',
		headers => '{"Content-Type": "application/json"}'::jsonb, body => '{}'::jsonb, timeout_milliseconds => 60000);
end;
$$;
revoke execute on function private.tdc_account_deletion_kick() from public, anon, authenticated;

-- Every hour: each deletion due, each in its own part, so one that fails waits for the next
-- hour with its reason and the rest go on
create function private.tdc_account_deletion_tick()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_id    uuid;
	v_count integer := 0;
begin
	for v_id in select id from public.tbl_account_deletions
		where due_at <= now() and cancelled_at is null and done_at is null order by due_at
	loop
		begin
			perform private.tdc_delete_account(v_id);
			v_count := v_count + 1;
		exception when others then
			update public.tbl_account_deletions set last_error = left(sqlerrm, 500) where id = v_id;
			raise warning '[Account] deletion % failed: %', v_id, sqlerrm;
		end;
	end loop;
	perform private.tdc_account_deletion_kick();
	return v_count;
end;
$$;
revoke execute on function private.tdc_account_deletion_tick() from public, anon, authenticated;

select cron.schedule('tdc-account-deletions', '23 * * * *', $$select private.tdc_account_deletion_tick()$$);

-- The function's work, claimed so two calls never send twice: the email to send (asked: the
-- request's; done: the deletion's), or none, and the files to remove. An email tried five
-- times is given up, and the address emptied with it (tdc_account_deletion_mark)
create function public.tdc_account_deletion_work(p_limit integer default 10)
returns table(id uuid, kind text, to_email text, due_at timestamptz, files text[])
language plpgsql
security definer
set search_path = ''
as $$
begin
	return query
	with due as (
		select d.id from public.tbl_account_deletions d
		where (d.claimed_at is null or d.claimed_at < now() - interval '10 minutes')
			and ((d.email is not null and d.attempts < 5
					and ((d.asked_email_at is null and d.cancelled_at is null) or (d.done_at is not null and d.done_email_at is null)))
				or cardinality(d.files) > 0)
		order by d.requested_at
		limit greatest(1, least(coalesce(p_limit, 10), 50))
		for update skip locked
	)
	update public.tbl_account_deletions d
	set claimed_at = now()
	from due
	where d.id = due.id
	returning d.id,
		case when d.done_at is not null then 'done' else 'asked' end,
		case when d.attempts < 5 and ((d.done_at is not null and d.done_email_at is null)
			or (d.done_at is null and d.asked_email_at is null and d.cancelled_at is null)) then d.email end,
		d.due_at, d.files;
end;
$$;
revoke execute on function public.tdc_account_deletion_work(integer) from public, anon, authenticated;
grant execute on function public.tdc_account_deletion_work(integer) to service_role;

-- What the function did with one: p_sent the email it sent ('asked' or 'done') or null,
-- p_removed the files it removed, p_error what went wrong
create function public.tdc_account_deletion_mark(p_id uuid, p_sent text, p_removed text[], p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	if p_sent is not null and p_sent not in ('asked', 'done') then
		raise exception 'TDC (Error): unknown email "%".', p_sent;
	end if;
	update public.tbl_account_deletions d
	set asked_email_at = case when p_sent = 'asked' then now() else d.asked_email_at end,
		done_email_at = case when p_sent = 'done' then now() else d.done_email_at end,
		files = array(select f from unnest(d.files) f where f <> all (coalesce(p_removed, '{}'))),
		attempts = case when p_error is null then d.attempts else d.attempts + 1 end,
		last_error = left(p_error, 500),
		claimed_at = null
	where d.id = p_id;
	-- The last email sent, or given up: the address goes
	update public.tbl_account_deletions d
	set email = null
	where d.id = p_id and d.email is not null
		and (d.attempts >= 5 or d.done_email_at is not null or (d.cancelled_at is not null and d.asked_email_at is not null));
end;
$$;
revoke execute on function public.tdc_account_deletion_mark(uuid, text, text[], text) from public, anon, authenticated;
grant execute on function public.tdc_account_deletion_mark(uuid, text, text[], text) to service_role;

-- ── 9. Removing the name, on request (UV: the site owner, on /staff/players/) ──
-- A singles season's team of one has no name in the new tables: the old tbl_teams carries the
-- one private.tdc_mirror_back_league_entrant gave it from the player's name when it made it
-- (private.tdc_singles_team_name). This gives it again from the name as it is now. Only that
-- team: it is the player's entry (its id is the entry's) and nobody can rename it
-- (tdc_update_team refuses); a team somebody named has a team entity of its own, or another id
create function private.tdc_mirror_back_singles_team_name(p_player_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_base text;
	v_t    record;
begin
	-- The name private.tdc_singles_team_name starts from
	select left(coalesce(nullif(trim(display_name), ''), 'Player'), 72) into v_base from public.tbl_players where id = p_player_id;
	for v_t in select tm.id, tm.league_season_id, tm.name from public.tbl_teams tm
		join public.tbl_entries en on en.id = tm.id
		join public.tbl_entities so on so.id = en.entity_id and so.kind = 'solo' and so.solo_player_id = p_player_id
		where not exists (select 1 from public.tbl_entities t where t.id = tm.id and t.kind = 'team')
			-- Already from this name (asked twice) stays
			and lower(tm.name) <> lower(v_base) and left(lower(tm.name), char_length(v_base) + 2) <> lower(v_base) || ' ('
	loop
		-- "Deleted player", or "Deleted player (2)" beside another in the season
		update public.tbl_teams set name = private.tdc_singles_team_name(v_t.league_season_id, p_player_id)
		where id = v_t.id;
	end loop;
end;
$$;
revoke execute on function private.tdc_mirror_back_singles_team_name(uuid) from public, anon, authenticated;

-- The name in match histories becomes "Deleted player" too, and so does a singles season's team
-- of one named from it (UV, 1 Jan): above
create function public.tdc_owner_remove_name(p_player_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	if not private.tdc_is_site_owner() then
		raise exception 'Only The Dive Club''s owner can remove a name.';
	end if;
	if not exists (select 1 from public.tbl_players where id = p_player_id and deleted_at is not null) then
		raise exception 'Only a deleted player''s name can be removed.';
	end if;
	update public.tbl_players
	set display_name = 'Deleted player', first_name = null, last_name = null
	where id = p_player_id;
	perform private.tdc_mirror_back_singles_team_name(p_player_id);
end;
$$;
revoke execute on function public.tdc_owner_remove_name(uuid) from public, anon;
grant execute on function public.tdc_owner_remove_name(uuid) to authenticated;

-- ── 10. Patched from their latest text ──
-- ── The merge: refuses a deleted player and an account being deleted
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
	-- B9: a deleted player's record is history, never joined; an account being
	-- deleted takes nothing in until its owner signs in again (which cancels it)
	if v_keep.deleted_at is not null or v_remove.deleted_at is not null then
		raise exception 'That player''s account was deleted, so the record can''t be joined.';
	end if;
	if exists (select 1 from public.tbl_account_deletions d
		where d.player_id in (p_keep_id, p_remove_id) and d.cancelled_at is null and d.done_at is null) then
		raise exception 'That account is being deleted. It can be joined once its owner signs in again, which stops the deletion.';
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
$function$;

-- ── Every search: never a deleted player
CREATE OR REPLACE FUNCTION private.tdc_find_players(p_query text, p_linked boolean DEFAULT NULL::boolean, p_types text[] DEFAULT NULL::text[], p_not uuid DEFAULT NULL::uuid)
 RETURNS TABLE(player_id uuid, closeness numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
	with typed as (
		select lower(left(regexp_replace(trim(coalesce(p_query, '')), '\s+', ' ', 'g'), 100)) as q
	), people as (
		select p.id, p.display_name, p.first_name, p.last_name
		from public.tbl_players p, typed
		where char_length(typed.q) >= 2
			and (p_linked is null or (p.user_id is not null) = p_linked)
			and (p_types is null or p.player_type = any (p_types))
			and (p_not is null or p.id <> p_not)
			and p.deleted_at is null
	), exact as (
		select p.id from people p, typed
		where strpos(lower(p.display_name), typed.q) > 0
			or strpos(lower(coalesce(p.first_name, '')), typed.q) > 0
			or strpos(lower(coalesce(p.last_name, '')), typed.q) > 0
			or strpos(lower(concat_ws(' ', trim(p.first_name), trim(p.last_name))), typed.q) > 0
	)
	select e.id, 1::numeric from exact e
	union all
	select c.id, c.closeness from (
		select p.id, private.tdc_name_closeness(typed.q, p.display_name, p.first_name, p.last_name) as closeness
		from people p, typed
		where not exists (select 1 from exact)
	) c
	where c.closeness > 0;
$function$;

-- ── The owner's pairs: never a deleted player
CREATE OR REPLACE FUNCTION private.tdc_close_pairs()
 RETURNS TABLE(a_id uuid, b_id uuid, closeness numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
	with w as materialized (
		select p.id, p.user_id is not null as acct, x.w, extensions.dmetaphone(x.w) as sound,
			count(*) over (partition by p.id) as n
		from public.tbl_players p, unnest(private.tdc_name_words(p.display_name)) x(w)
		where char_length(x.w) >= 2
			and (p.user_id is not null or p.player_type in ('walk_in', 'guest'))
			and p.deleted_at is null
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
$function$;

-- ── Adding an entrant: never a deleted player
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
	if exists (select 1 from public.tbl_players where id = p_player_id and deleted_at is not null) then
		raise exception 'That player''s account was deleted, so they can''t be entered.';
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
$function$;

-- ── A league place needs an account, but a deleted player's place stays as history (a season turning)
CREATE OR REPLACE FUNCTION private.tdc_league_entrant_needs_account()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if not new.placeholder
		and exists (select 1 from public.tbl_players where id = new.player_id and user_id is null and deleted_at is null) then
		raise exception 'Walk-ins and guests cannot play in a league. A league player needs an account of their own.';
	end if;
	return new;
end;
$function$;

-- ── A season turning: a deleted player's place is never made a placeholder
CREATE OR REPLACE FUNCTION private.tdc_mirror_back_league_entrant(p_season uuid, p_player uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
			(select user_id is null and deleted_at is null from public.tbl_players where id = p_player));
	end if;
end;
$function$;

-- ── A deleted player's profile: "Deleted player", its matches
CREATE OR REPLACE FUNCTION public.tdc_player_profile(p_player_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me uuid;
	v_out jsonb;
begin
	if (select auth.uid()) is null then
		raise exception 'Sign in to see a player''s profile.';
	end if;
	if not exists (select 1 from public.tbl_players p where p.id = p_player_id) then
		raise exception 'No player with that id. Check the link.';
	end if;
	select p.id into v_me from public.tbl_players p where p.user_id = (select auth.uid());

	with in_match as (
		-- The side of the frames they are in, as tdc_my_matches reads it; a
		-- singles match naming them; a team night's squad (never the order).
		select x.match_id, min(x.side) as side
		from (
			select f.match_id, fp.side
			from public.tbl_frame_participants fp
			join public.tbl_frames f on f.id = fp.frame_id
			where fp.player_id = p_player_id
			union all
			select m.id, case when m.home_player_id = p_player_id then 'home' else 'away' end
			from public.tbl_matches m
			where p_player_id in (m.home_player_id, m.away_player_id)
			-- Doubles (20261119124608): any seat, before a frame is played too.
			union all
			select m.id, case s.entity_id when m.home_entity_id then 'home' else 'away' end
			from public.tbl_members s
			join public.tbl_entities pr on pr.id = s.entity_id and pr.kind = 'pair' and not pr.saved
			join public.tbl_matches m on s.entity_id in (m.home_entity_id, m.away_entity_id)
			where s.player_id = p_player_id
			union all
			select q.match_id, q.side
			from public.tbl_league_match_squad q
			where q.player_id = p_player_id
		) x
		group by x.match_id
	),
	counted as (
		select m.id, m.home_side_kind, m.away_side_kind, m.home_player_id, m.away_player_id,
			m.home_team_id, m.away_team_id, m.rules, m.status, s.side,
			-- Doubles (20261119124608): listed, never counted in singles numbers (UV, 19 Nov).
			exists (select 1 from public.tbl_entities d
				join public.tbl_members ds on ds.entity_id = d.id
				where d.id in (m.home_entity_id, m.away_entity_id) and d.kind = 'pair' and not d.saved) as doubles,
			coalesce(m.started_at, m.scheduled_at, m.created_at) as played_at,
			(select case when s.side = 'home' then ms.home_score else ms.away_score end from private.tdc_match_score(m.id) ms)::integer as mine,
			(select case when s.side = 'home' then ms.away_score else ms.home_score end from private.tdc_match_score(m.id) ms)::integer as theirs
		from in_match s
		join public.tbl_matches m on m.id = s.match_id
	)
	select jsonb_build_object(
		'player', (
			select jsonb_build_object(
				'player_id', p.id,
				'display_name', case when p.deleted_at is null then p.display_name else 'Deleted player' end,
				'full_name', case when p.deleted_at is null then nullif(trim(concat_ws(' ', p.first_name, p.last_name)), '') end,
				'surname', case when p.deleted_at is null then nullif(trim(p.last_name), '') end,
				'avatar_path', p.avatar_path,
				'nationality', p.nationality,
				'deleted', p.deleted_at is not null,
				'since', p.created_at,
				'verified', exists (
					select 1 from public.tbl_player_identifiers i
					join public.tbl_identifier_verifications v on v.identifier_id = i.id
					where i.player_id = p.id and v.revoked_at is null),
				'is_me', p.id is not distinct from v_me
			)
			from public.tbl_players p where p.id = p_player_id
		),
		'matches', coalesce((
			select jsonb_agg(jsonb_build_object(
				'match_id', c.id,
				'status', c.status,
				'played_at', c.played_at,
				'kind', case when lf.league_season_id is not null then 'league'
					when tf.tournament_id is not null then 'tournament' else 'social' end,
				'competition', coalesce(lg.name, tn.name),
				'league_season_id', lf.league_season_id,
				'discipline', c.rules ->> 'discipline',
				'team_match', c.home_side_kind = 'team' and c.away_side_kind = 'team',
				'my_side', c.side,
				'my_team', mt.name,
				'opponent', case when op_kind = 'team' then coalesce(ot.name, 'Team')
					else coalesce(private.tdc_doubles_side_name(c.id, case when c.side = 'home' then 'away' else 'home' end),
						op.display_name, 'TDC (Error)') end,
				-- Doubles (20261119124608): the flag the page counts by, and the
				-- partner(s), "Bob" (every other seat of their side, in order).
				'doubles', c.doubles,
				'partner', case when c.doubles then (
					select string_agg(coalesce(pp.display_name, 'TDC (Error)'), ' & ' order by sp.seat)
					from public.tbl_matches sm
					join public.tbl_entities pr
						on pr.id = case c.side when 'home' then sm.home_entity_id else sm.away_entity_id end
						and pr.kind = 'pair' and not pr.saved
					join public.tbl_members sp on sp.entity_id = pr.id
					left join public.tbl_players pp on pp.id = sp.player_id
					where sm.id = c.id and sp.player_id <> p_player_id) end,
				'opponent_player_id', op.id,
				'opponent_avatar', case when op_kind = 'team' then null else op.avatar_path end,
				'opponent_team_id', ot.id,
				'opponent_team_picture', ot.picture_path,
				'mine', c.mine,
				'theirs', c.theirs,
				'venues', private.tdc_match_venue_list(c.id),
				-- The race, for Win from here and race lengths (18 Dec): null where the
				-- match is not a race to a number, and on a team night (the league's
				-- race is each frame's, not the night's).
				'race_to', case when c.rules ->> 'win_condition_type' = 'race_to'
					and not (c.home_side_kind = 'team' and c.away_side_kind = 'team')
					and c.rules ->> 'win_condition_target' ~ '^[0-9]+$'
					then (c.rules ->> 'win_condition_target')::integer end,
				-- A team night's place in their side's order (18 Dec), once the night is
				-- finished: the order is secret until both captains lock it.
				'position', case when c.status = 'complete' then (
					select o.lineup_slot from public.tbl_league_match_order o
					where o.match_id = c.id and o.side = c.side and o.player_id = p_player_id
					order by o.lineup_slot limit 1) end
			) order by c.played_at desc)
			from counted c
			cross join lateral (select case when c.side = 'home' then c.away_side_kind else c.home_side_kind end as op_kind) k
			left join public.tbl_players op
				on op.id = case when c.side = 'home' then c.away_player_id else c.home_player_id end
			left join lateral private.tdc_team_of(
				case when c.side = 'home' then c.away_team_id else c.home_team_id end) ot on true
			left join lateral private.tdc_team_of(
				case when c.side = 'home' then c.home_team_id else c.away_team_id end) mt on true
			left join lateral (select private.tdc_league_season_of_match(c.id) as league_season_id) lf on true
			left join public.tbl_competitions ls on ls.id = lf.league_season_id
			left join public.tbl_series lg on lg.id = ls.series_id
			left join lateral (select private.tdc_match_competition(c.id) as tournament_id) tf on true
			left join public.tbl_competitions tn on tn.id = tf.tournament_id
		), '[]'::jsonb),
		'frames', coalesce((
			select jsonb_agg(jsonb_build_object(
				'match_id', f.match_id,
				'frame_no', f.frame_no,
				'at', coalesce(f.ended_at, f.started_at, c.played_at),
				'won', coalesce(f.winner_side = fp.side, false),
				'broke', case when f.break_side is null then null else f.break_side = fp.side end,
				'result_event', f.result_event,
				'break_outcome', f.break_outcome,
				-- How long the frame was played, its pauses taken off (18 Dec, Time at
				-- the table): only a frame scored live has both times.
				'secs', case when f.started_at is not null and f.ended_at > f.started_at
					then greatest(0, round(extract(epoch from f.ended_at - f.started_at)) - coalesce(f.paused_seconds, 0))::integer end,
				-- The player across the table in this frame (UV, 20 Nov), by name, for the
				-- form's rows; a team night's frame names the individual, not their team.
				'opponent', (select q.display_name from public.tbl_frame_participants x
					join public.tbl_players q on q.id = x.player_id
					where x.frame_id = f.id and x.side <> fp.side limit 1),
				-- and who they are, for Rivals and Beating better players (18 Dec)
				'opponent_id', (select x.player_id from public.tbl_frame_participants x
					where x.frame_id = f.id and x.side <> fp.side limit 1)
			) order by c.played_at desc, f.frame_no)
			from counted c
			join public.tbl_frames f on f.match_id = c.id and f.status = 'complete'
			join public.tbl_frame_participants fp on fp.frame_id = f.id and fp.player_id = p_player_id
			where c.status = 'complete'   -- what is counted: finished matches only
				and not c.doubles         -- and singles numbers only (20261119124608)
		), '[]'::jsonb)
		-- A director's entered score with no frames (28 Nov): counted as that many
		-- frames, won and lost, so the star and the rating see the result. Who broke
		-- and how the frame ended are unknown (null): such frames count for the win
		-- rate only. Published scores of finished singles matches, never a draft and
		-- never the draw's "Moved through on the draw" (a player dragged through, not
		-- a result). The winner's frames come last, so a streak ends on the result.
		|| coalesce((
			select jsonb_agg(jsonb_build_object(
				'match_id', c.id,
				'frame_no', g.n,
				'at', c.played_at,
				'won', case when c.mine >= c.theirs then g.n > c.theirs else g.n <= c.mine end,
				'broke', null,
				'result_event', null,
				'break_outcome', null,
				'opponent', op.display_name,
				'opponent_id', op.id,
				'secs', null,
				'entered', true
			) order by c.played_at desc, g.n)
			from counted c
			join public.tbl_match_result_override o on o.match_id = c.id
			cross join lateral generate_series(1, c.mine + c.theirs) g(n)
			left join public.tbl_players op
				on op.id = case when c.side = 'home' then c.away_player_id else c.home_player_id end
			where c.status = 'complete'
				and not c.doubles
				and c.home_side_kind = 'player' and c.away_side_kind = 'player'
				and o.published_at is not null
				and o.reason <> 'Moved through on the draw'
				and not exists (select 1 from public.tbl_frames f
					where f.match_id = c.id and f.status = 'complete')
		), '[]'::jsonb),
		'teams', coalesce((
			select jsonb_agg(jsonb_build_object(
				'league_season_id', ls.id,
				'season_name', ls.name,
				'league_id', lg.id,
				'league_name', lg.name,
				'league_picture', lg.picture_path,
				'discipline', private.tdc_rules_for_league_season(ls.id) ->> 'discipline',
				'rules', private.tdc_rules_for_league_season(ls.id),
				'team_id', t.id,
				'team_name', t.name,
				'team_picture', t.picture_path,
				'is_captain', coalesce(e.is_captain, false),
				'status', e.status,
				'venues', private.tdc_season_venue_list(ls.id),
				'sanctioned', ls.sanctioned
			) order by ls.sanctioned desc, ls.created_at desc)
			from private.tdc_league_entrant(p_player_id) e
			join public.tbl_competitions ls on ls.id = e.league_season_id
			join public.tbl_series lg on lg.id = ls.series_id
			left join lateral private.tdc_team_of(e.team_id) t on true
			where e.status in ('active', 'inactive')
		), '[]'::jsonb)
	) into v_out;

	return v_out;
end;
$function$;

-- ── The owner's players: when each deleted player was deleted (a column more, so made again)
drop function public.tdc_owner_players();
CREATE FUNCTION public.tdc_owner_players()
 RETURNS TABLE(id uuid, display_name text, first_name text, last_name text, player_type text, has_account boolean, avatar_path text, created_at timestamp with time zone, made_by text, events integer, matches integer, last_played timestamp with time zone, deleted_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
		coalesce(ev.n, 0), coalesce(pl.n, 0), pl.last, p.deleted_at
	from public.tbl_players p
	left join ev on ev.player_id = p.id
	left join pl on pl.player_id = p.id
	order by lower(p.display_name), p.created_at;
end;
$function$;
revoke execute on function public.tdc_owner_players() from public, anon;
grant execute on function public.tdc_owner_players() to authenticated;
