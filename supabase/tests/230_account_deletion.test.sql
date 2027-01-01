-- Deleting your account (B9, 1 Jan 2027):
--
--   the request needs a sign-in in the last 10 minutes
--   refused: the site owner, a venue's owner or admin, an event nobody else runs, an order
--     being made or ready, an online payment still going through
--   the request signs out every device and changes nothing else; a sign-in cancels it, the
--     page is told once, and a notice goes under the bell, once
--   day 30, in one go: credits closed with "Account deleted" (an order not yet being made
--     refunded first; one the club started kept for collecting, and its credits closed if it
--     is cancelled later),
--     a top-up waiting at the club cancelled, a tournament not started Withdrawn, a league
--     season not finished Withdrawn on the team, everything personal and the login gone; the
--     row kept with its names, out of every search, its profile "Deleted player" with its
--     matches; the pictures and the last email left for delete-account
--   the merge refuses a deleted player; the site owner alone removes the name, and a singles
--     team named from it, never a team somebody named
--   a season turning keeps a deleted player's place, never a placeholder
begin;
\ir _helpers.psql
select plan(65);

-- Signed in, with the sign-in's own time (the token's amr) now
create or replace function tests.sign_in_fresh(p_user uuid, p_ago interval default '0'::interval) returns void language plpgsql as $$
begin
	perform tests.sign_in(p_user);
	perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated',
		'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now() - p_ago)::bigint)))::text, true);
end;
$$;

select tests.create_user('Ad Site') as site \gset
select tests.create_user('Ad Alice Brook') as alice \gset
select tests.create_user('Ad Bob') as bob \gset
select tests.create_user('Ad Dan') as dan \gset
select tests.create_user('Ad Vera') as vera \gset
select tests.create_user('Ad Carl') as carl \gset
select tests.create_user('Ad Pam') as pam \gset
select tests.player_of(:'alice') as pa \gset
select tests.player_of(:'bob') as pb \gset
select tests.player_of(:'dan') as pd \gset
select tests.player_of(:'carl') as pc \gset
select tests.player_of(:'pam') as pp \gset
select id as dc from public.tbl_venues where slug = 'the-dive-club' \gset
select id as basils from public.tbl_venues where slug = 'basils-billiards' \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'dc', :'site', 'owner'), (:'basils', :'vera', 'admin');


-- ─── A sign-in in the last 10 minutes ───
select tests.sign_in_fresh(:'alice', '11 minutes');
select is((public.tdc_my_account_deletion() ->> 'fresh')::boolean, false, 'a sign-in 11 minutes ago is not fresh');
select throws_ok('select public.tdc_request_account_deletion()', 'P0001',
	'Sign in again to delete your account: it needs a sign-in in the last 10 minutes.', 'and the request says to sign in again');
select tests.sign_in_fresh(:'alice');
select is((public.tdc_my_account_deletion() ->> 'fresh')::boolean, true, 'one just now is');
select tests.sign_in_anon();
select throws_ok('select public.tdc_my_account_deletion()', '42501', null, 'signed out, nothing');

-- ─── Refused ───
select tests.sign_in_fresh(:'site');
select is(public.tdc_my_account_deletion() ->> 'refused', 'This is the site owner''s account, so it can''t be deleted.', 'the site owner: never');
select throws_ok('select public.tdc_request_account_deletion()', 'P0001', 'This is the site owner''s account, so it can''t be deleted.', 'and the request refuses it');
select tests.sign_in_fresh(:'vera');
select is(public.tdc_my_account_deletion() ->> 'refused', 'You are an admin of Basil''s Billiards Pool Lounge. Email admin@thediveclub.org to pass it on first.',
	'a venue''s admin: email us first');

select tests.sign_in(:'dan');
select public.tdc_create_tournament('Dan Cup', tests.rules(), p_max_entrants => 16) as tdan \gset
select tests.sign_in_fresh(:'dan');
select is(public.tdc_my_account_deletion() ->> 'refused', 'You run Dan Cup and nobody else does. Add another director first.', 'the only director of an event: refused');
select throws_ok('select public.tdc_request_account_deletion()', 'P0001', 'You run Dan Cup and nobody else does. Add another director first.', 'and the request refuses it');
select tests.sign_out();
insert into public.tbl_competition_roles (competition_id, tournament_id, player_id, role) values (:'tdan', :'tdan', :'pb', 'director');
select tests.sign_in_fresh(:'dan');
select is(public.tdc_my_account_deletion() ->> 'refused', null, 'with another director, it may go ahead');
select tests.sign_out();

insert into public.tbl_shop_orders (venue_id, player_id, order_day, order_number, pay_with, total_credits, cents_per_credit, status, paid_at, idempotency_key)
values (:'dc', :'pc', '2027-01-01', 7, 'credits', 10, 100, 'preparing', now(), 'ad-test-carl-1');
select tests.sign_in_fresh(:'carl');
select is(public.tdc_my_account_deletion() ->> 'refused', 'Order E7 is being made. Collect it first.', 'an order being made: collect it first');
select tests.sign_out();

insert into public.tbl_payment_connections (venue_id, name) values (:'dc', 'Ad test account') returning id as conn \gset
insert into public.tbl_credit_top_ups (venue_id, player_id, credits, cents_per_credit, gross_cents, pay_cents, code, expires_at, payment_connection_id)
values (:'dc', :'pp', 50, 100, 5000, 5000, 'ADPM', now() + interval '1 day', :'conn');
select tests.sign_in_fresh(:'pam');
select is(public.tdc_my_account_deletion() ->> 'refused', 'A payment of yours online is still going through. Try again once it has landed, within two days.',
	'an online payment going through: refused');
select tests.sign_out();
select set_config('tdc.top_up_write', 'on', true);
update public.tbl_credit_top_ups set created_at = now() - interval '3 days' where player_id = :'pp';
select set_config('tdc.top_up_write', 'off', true);
select tests.sign_in_fresh(:'pam');
select is(public.tdc_my_account_deletion() ->> 'refused', null, 'one past the two days is not waited for');
select tests.sign_out();

-- ─── Alice: credits, an order, a top-up, a tournament, a league, a match, follows, an ID ───
insert into public.tbl_credit_ledger (venue_id, player_id, amount, entry_type, reason, idempotency_key)
values (:'dc', :'pa', 150, 'adjustment', 'Ad test credits', 'ad-test-alice-1');
insert into public.tbl_shop_orders (venue_id, player_id, order_day, order_number, pay_with, total_credits, cents_per_credit, status, paid_at, idempotency_key)
values (:'dc', :'pa', '2027-01-01', 4, 'credits', 30, 100, 'placed', now(), 'ad-test-alice-2') returning id as oa \gset
insert into public.tbl_credit_ledger (venue_id, player_id, amount, entry_type, idempotency_key, order_id)
values (:'dc', :'pa', -30, 'order', 'order:' || :'oa', :'oa');
insert into public.tbl_credit_top_ups (venue_id, player_id, credits, cents_per_credit, gross_cents, pay_cents, code, expires_at)
values (:'dc', :'pa', 20, 100, 2000, 2000, 'ADAL', now() + interval '1 day') returning id as ta \gset
insert into public.tbl_player_identifiers (player_id, kind, value, issuing_country) values (:'pa', 'passport', 'AB123456', 'GB');
insert into public.tbl_player_follows (follower_id, followed_id) values (:'pa', :'pb'), (:'pb', :'pa');
update public.tbl_players set avatar_path = :'pa' || '/face.webp', nationality = 'ZA' where id = :'pa';
insert into storage.objects (bucket_id, name) values ('player-avatars', :'pa' || '/face.webp'), ('player-avatars', :'pb' || '/face.webp');
insert into auth.sessions (id, user_id, created_at) values (gen_random_uuid(), :'alice', now() - interval '1 hour'), (gen_random_uuid(), :'alice', now());

select tests.sign_in(:'site');
select public.tdc_create_tournament('Ad Cup', tests.rules(), p_max_entrants => 16) as tcup \gset
select public.tdc_add_entrant(:'tcup', :'pa', 'confirmed');
select public.tdc_create_league('Ad League', tests.rules('{"team_size": 2}')) as league \gset
select public.tdc_create_league_season(:'league', 'Spring') as season \gset
select public.tdc_create_team(:'season', 'Ad Hosts') as th \gset
select public.tdc_create_team(:'season', 'Ad Guests') as tg \gset
select public.tdc_set_league_season_status(:'season', 'running');
select tests.sign_out();
select tests.put_league_entrant(:'season', :'pa', 'active', :'th');
select tests.put_league_entrant(:'season', :'pb', 'active', :'tg');
select tests.sign_in(:'alice');
select public.tdc_create_match(:'pb', tests.rules()) as m \gset

select tests.sign_in_fresh(:'alice');
select is(public.tdc_my_account_deletion() - 'fresh' - 'due_at' - 'email' - 'frames',
	jsonb_build_object('refused', null, 'picture', true, 'document', 'passport',
		'credits', jsonb_build_array(jsonb_build_object('venue', 'The Dive Club', 'credits', 120)),
		'orders', jsonb_build_array(jsonb_build_object('label', 'E4', 'status', 'placed')),
		'events', jsonb_build_array(jsonb_build_object('name', 'Ad Cup', 'kind', 'tournament'), jsonb_build_object('name', 'Ad League, Spring', 'kind', 'league')),
		'personal', true, 'matches', 1),
	'the screen: each thing that would go, and the match that stays');

-- ─── The request ───
select lives_ok('select public.tdc_request_account_deletion()', 'Alice asks');
select tests.sign_out();
select is((select count(*)::integer from auth.sessions where user_id = :'alice'), 0, 'every device signed out');
select ok((select due_at between now() + interval '29 days 23 hours' and now() + interval '30 days 1 hour'
	from public.tbl_account_deletions where player_id = :'pa'), 'it is due in 30 days');
select is((select email from public.tbl_account_deletions where player_id = :'pa'), (select email::text from auth.users where id = :'alice'), 'the email waits for its address');
select is(private.tdc_credit_balance(:'dc', :'pa'), 120, 'nothing else changes meanwhile: the credits');
select is((select status from private.v_tournament_entrants where tournament_id = :'tcup' and player_id = :'pa'), 'confirmed', 'nor the entry');
select tests.sign_in(:'site');
select is((select count(*)::integer from public.tdc_search_players('Ad Alice', 10)), 1, 'and Alice can still be found');

-- ─── A sign-in cancels it ───
select tests.sign_out();
update auth.users set last_sign_in_at = now() + interval '1 second' where id = :'alice';
select ok((select cancelled_at is not null from public.tbl_account_deletions where player_id = :'pa'), 'signing in cancels it');
select is((select string_agg(category || ' | ' || title || ' | ' || body || ' | ' || link, ', ') from public.tbl_notifications where player_id = :'pa' and kind = 'account_kept'),
	'admin | Your account won’t be deleted | You signed in, so the deletion you asked for is cancelled. | /players/?me&account',
	'and says so under the bell');
update auth.users set last_sign_in_at = now() + interval '2 seconds' where id = :'alice';
select is((select count(*)::integer from public.tbl_notifications where player_id = :'pa' and kind = 'account_kept'), 1, 'once: the next sign-in says nothing');
select tests.sign_in(:'alice');
select ok(public.tdc_account_deletion_cancelled() ? 'due_at', 'the page is told it was cancelled');
select is(public.tdc_account_deletion_cancelled(), null, 'once');
select tests.sign_in(:'bob');
select is(public.tdc_account_deletion_cancelled(), null, 'and nobody else is told anything');

-- ─── Asked again, and day 30 ───
select tests.sign_out();
insert into public.tbl_shop_orders (venue_id, player_id, order_day, order_number, pay_with, total_credits, cents_per_credit, status, paid_at, idempotency_key)
values (:'dc', :'pa', '2027-01-01', 5, 'credits', 20, 100, 'placed', now(), 'ad-test-alice-3') returning id as ob \gset
insert into public.tbl_credit_ledger (venue_id, player_id, amount, entry_type, idempotency_key, order_id)
values (:'dc', :'pa', -20, 'order', 'order:' || :'ob', :'ob');
select tests.sign_in(:'site');
select public.tdc_create_league('Ad Singles', tests.rules('{"team_size": 1}')) as singles \gset
select public.tdc_create_league_season(:'singles', 'Winter') as winter \gset
select tests.sign_out();
select tests.put_league_entrant(:'winter', :'pa', 'active');
select tests.put_league_entrant(:'winter', :'pb', 'active');
select is((select tm.name from public.tbl_teams tm join public.tbl_league_season_entrants e on e.team_id = tm.id
	where e.league_season_id = :'winter' and e.player_id = :'pa'), 'Ad Alice Brook', 'a singles season''s team of one is named from its player');
select tests.sign_in_fresh(:'alice');
select public.tdc_request_account_deletion();
select tests.sign_in(:'site');
select public.tdc_staff_move_order(:'dc', :'ob', 'placed', 'preparing');
select tests.sign_out();
select is((select count(*)::integer from public.tbl_account_deletions where player_id = :'pa' and cancelled_at is null), 1, 'a new request');
-- The merge refuses an account being deleted
select tests.sign_in(:'site');
select player_id as walker from public.tdc_add_walk_in_entrants(:'tdan', array['Ad Walker']) \gset
select tests.sign_out();
select throws_ok(format('select private.tdc_merge_players(%L, %L, %L)', :'walker', :'pa', :'alice'), 'P0001',
	'That account is being deleted. It can be joined once its owner signs in again, which stops the deletion.', 'an account being deleted takes nothing in');
update public.tbl_account_deletions set due_at = now() - interval '1 minute' where player_id = :'pa' and cancelled_at is null;
select is(private.tdc_account_deletion_tick(), 1, 'day 30: the job deletes it');
select is((select last_error from public.tbl_account_deletions where player_id = :'pa' and done_at is not null), null, 'with nothing wrong');

select is((select count(*)::integer from auth.users where id = :'alice'), 0, 'the login is gone');
select is((select to_jsonb(p) - 'id' - 'created_at' - 'deleted_at' - 'created_by' from public.tbl_players p where p.id = :'pa'),
	jsonb_build_object('user_id', null, 'display_name', 'Ad Alice Brook', 'first_name', null, 'last_name', null, 'player_type', 'member',
		'guest_of_player_id', null, 'avatar_path', null, 'short_code', null, 'nationality', null, 'avatar_folder', null),
	'the row keeps its names for the histories, and nothing else');
select ok((select deleted_at is not null from public.tbl_players where id = :'pa'), 'and says when it was deleted');
select is(private.tdc_credit_balance(:'dc', :'pa'), 0, 'the credits are closed');
select is((select array_agg(amount::text || ' ' || entry_type || ' ' || coalesce(reason, '') order by created_at, amount)
		from public.tbl_credit_ledger where player_id = :'pa' and reason = 'Account deleted'),
	array['-130 adjustment Account deleted', '30 order_refund Account deleted'], 'the order not yet being made refunded, then the whole balance closed');
select is((select status from public.tbl_shop_orders where id = :'oa'), 'cancelled', 'the order not yet being made is cancelled');
select is((select status from public.tbl_shop_orders where id = :'ob'), 'preparing', 'the one the club started is kept, to be collected');
select is((select status from public.tbl_credit_top_ups where id = :'ta'), 'cancelled', 'the top-up waiting at the club is cancelled');
select is((select status from private.v_tournament_entrants where tournament_id = :'tcup' and player_id = :'pa'), 'withdrawn', 'the tournament not started: Withdrawn');
select is((select status || ' ' || is_captain || ' ' || (team_id = :'th') from public.tbl_league_season_entrants where league_season_id = :'season' and player_id = :'pa'),
	'withdrawn false true', 'the running league season: Withdrawn on the team');
select is((select count(*)::integer from public.tbl_player_identifiers where player_id = :'pa')
		+ (select count(*)::integer from public.tbl_player_follows where :'pa' in (follower_id, followed_id)), 0, 'the ID and the follows are gone');
select is((select files from public.tbl_account_deletions where player_id = :'pa' and done_at is not null),
	array['player-avatars/' || :'pa' || '/face.webp'], 'their picture, and only theirs, is left for delete-account');
select ok(exists (select 1 from public.tbl_matches where id = :'m' and home_player_id = :'pa'), 'the match stays');

-- ─── Out of every search; the profile ───
select tests.sign_in(:'bob');
select is((select count(*)::integer from public.tdc_search_players('Ad Alice', 10)), 0, 'in no search');
select is((select x.p -> 'player' ->> 'display_name' || ' ' || (x.p -> 'player' ->> 'deleted') || ' ' || jsonb_array_length(x.p -> 'matches')
	from (select public.tdc_player_profile(:'pa') as p) x), 'Deleted player true 1', 'the profile: Deleted player, with its match');
select throws_ok(format('select public.tdc_add_entrant(%L, %L)', :'tdan', :'pa'), 'P0001', 'That player''s account was deleted, so they can''t be entered.',
	'never entered again');

-- ─── The kept order ───
select tests.sign_in(:'site');
select is((select o ->> 'display_name' from jsonb_array_elements(public.tdc_staff_orders(:'dc') -> 'orders') o where o ->> 'id' = :'ob'), 'Ad Alice Brook', 'the staff see the kept order under the name');
select public.tdc_staff_cancel_order(:'dc', :'ob');
select tests.sign_out();
select is(private.tdc_credit_balance(:'dc', :'pa'), 0, 'cancelled by the club later: what comes back is closed as it lands');
select is((select array_agg(amount::text || ' ' || entry_type order by amount) from public.tbl_credit_ledger
	where player_id = :'pa' and (order_id = :'ob' or idempotency_key like 'account_deleted:%') and entry_type <> 'order' and amount in (20, -20)),
	array['-20 adjustment', '20 order_refund'], 'the refund, and its closing');
select is((select count(*)::integer from public.tbl_notifications where player_id = :'pa'), 0, 'a deleted player is told nothing');

-- ─── delete-account's work ───
select tests.sign_out();
select id as req, files as req_files from public.tbl_account_deletions where player_id = :'pa' and done_at is not null \gset
set local role service_role;
select is((select kind || ' ' || (to_email is not null) || ' ' || cardinality(files) from public.tdc_account_deletion_work(10) where id = :'req'),
	'done true 1', 'the function is given the last email and the picture');
select public.tdc_account_deletion_mark(:'req', 'done', :'req_files'::text[], null);
reset role;
select is((select coalesce(email, '') || cardinality(files) from public.tbl_account_deletions where player_id = :'pa' and done_at is not null), '0',
	'sent and removed: the address and the list go');
select ok(not has_function_privilege('authenticated', 'public.tdc_account_deletion_work(integer)', 'execute'), 'nobody signed in claims the work');

-- ─── The merge; removing the name ───
select tests.sign_in(:'site');
select throws_ok(format('select public.tdc_owner_join_walk_ins(%L, %L)', :'pa', :'walker'), 'P0001', null, 'a deleted player is never joined');
select tests.sign_in(:'bob');
select throws_ok(format('select public.tdc_owner_remove_name(%L)', :'pa'), 'P0001', 'Only The Dive Club''s owner can remove a name.', 'only the site owner removes the name');
select tests.sign_in(:'site');
select throws_ok(format('select public.tdc_owner_remove_name(%L)', :'pb'), 'P0001', 'Only a deleted player''s name can be removed.', 'and only a deleted player''s');
select lives_ok(format('select public.tdc_owner_remove_name(%L)', :'pa'), 'the site owner removes it');
select is((select display_name || coalesce(first_name, '') || coalesce(last_name, '') from public.tbl_players where id = :'pa'), 'Deleted player', 'Deleted player in the histories too');
select tests.sign_out();
select is((select tm.name from public.tbl_teams tm join public.tbl_league_season_entrants e on e.team_id = tm.id
	where e.league_season_id = :'winter' and e.player_id = :'pa'), 'Deleted player', 'and on the singles team named from it');
select is((select name from public.tbl_teams where id = :'th'), 'Ad Hosts', 'a team somebody named keeps its name');

-- ─── The season turning ───
select tests.sign_in(:'site');
select lives_ok(format('select public.tdc_update_league(%L, p_rules => tests.rules(''{"team_size": 1}''))', :'league'), 'the season turns to singles');
select lives_ok(format('select public.tdc_update_league(%L, p_rules => tests.rules(''{"team_size": 2}''))', :'league'), 'and back');
select tests.sign_out();
select is((select status || ' ' || placeholder from public.tbl_league_season_entrants where league_season_id = :'season' and player_id = :'pa'),
	'withdrawn false', 'the deleted player''s place stays, Withdrawn, never a placeholder');

select * from finish();
rollback;
