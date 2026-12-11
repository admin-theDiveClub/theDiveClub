-- Buying credits online (migration 20261210131153_online_top_ups; Payments Stage 1, step 2;
-- docs/systems/payments.md).
--
--   Card and Instant EFT are offered only while the venue's default account takes payments:
--     Testing, to the payments manager (the site owner) and the venue's staff, never a player;
--     Live, to everybody; never while not connected or paused. A live account takes R5 or more
--   an online request keeps its code, is never cancelled (asking at the club leaves it alone,
--     cancelling it is refused) and staff never see it waiting: not on their list, not in their
--     count, refused by their confirm, found by its code as paid online
--   one landing function lands every top-up: staff's Cash or Card for one at the club, 'payfast'
--     for one online, never the other way round; once only; an online one still lands after its
--     24 hours; the receipt email is queued as before
--   Try again gives the same request back, only to its player, while it waits inside its 24
--     hours and its account takes payments; a player reads one request of their own
begin;
\ir _helpers.psql
select plan(49);

select tests.create_user('Online Site') as site \gset
select tests.create_user('Online Staff') as staff \gset
select tests.create_user('Online Ann') as ann \gset
select tests.create_user('Online Bob') as bob \gset
select tests.player_of(:'ann') as pann \gset

select id as dc from public.tbl_venues where slug = 'the-dive-club' \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'dc', :'site', 'owner'), (:'dc', :'staff', 'staff');
select id as acct from public.tbl_payment_connections where venue_id = :'dc' and is_default \gset
-- Whatever an earlier run on this copy left, the account starts not connected
update public.tbl_payment_connections set state = 'not_connected', checked_at = null where id = :'acct';
select set_config('t.dc', :'dc', false), set_config('t.acct', :'acct', false) \gset ignored_

-- 1. Not connected: nothing offered
select tests.sign_in(:'site');
select is(public.tdc_payment_offer(:'dc'), '{"online": false, "testing": false, "minimum_cents": 0}'::jsonb,
	'while the account is not connected, paying online is not offered, even to the site owner');
select throws_ok(format($$ select public.tdc_start_online_top_up(%L, 100) $$, :'dc'),
	'Paying online isn''t open at this venue yet. You can still pay at the club.', 'and an online request is refused');

-- 2. Testing (on PayFast's test system): the site owner and the venue's staff, no player
select public.tdc_save_payment_account(:'acct', null, 'The Dive Club', 'sandbox', '10000100', '46f0cd694581a', false) \gset ignored_
select public.tdc_set_payment_passphrase(:'acct', 'stand-in-passphrase') \gset ignored_
select public.tdc_set_payment_state(:'acct', 'testing') \gset ignored_
select is(public.tdc_payment_offer(:'dc'), '{"online": true, "testing": true, "minimum_cents": 0}'::jsonb,
	'in Testing the site owner is offered it, marked testing, with no minimum on the test system');
select public.tdc_start_online_top_up(:'dc', 100) as t0 \gset
select ok((:'t0'::jsonb)->>'online' = 'true' and (:'t0'::jsonb)->>'state' = 'waiting' and (:'t0'::jsonb)->>'pay_cents' = '10000',
	'the site owner asks for 100 credits online: waiting, R100');
select ok((:'t0'::jsonb)->>'code' ~ '^[2-9A-HJ-NP-Z]{4}$', 'with its 4-character code');
select is((:'t0'::jsonb)->'payment', jsonb_build_object('account_id', :'acct'::uuid, 'mode', 'sandbox', 'venue_name', 'The Dive Club',
	'first_name', (select first_name from public.tbl_players where user_id = :'site'), 'last_name', (select last_name from public.tbl_players where user_id = :'site')),
	'with what the edge function needs: the account, its mode, the venue''s name, the payer''s names');

-- PayFast refuses a merchant paying itself, so the venue's staff try it (UV, 11 Dec)
select tests.sign_in(:'staff');
select is(public.tdc_payment_offer(:'dc'), '{"online": true, "testing": true, "minimum_cents": 0}'::jsonb,
	'in Testing the venue''s staff are offered it too, marked testing');
select ok((public.tdc_start_online_top_up(:'dc', 100))->>'state' = 'waiting', 'and staff can ask for credits online');

select tests.sign_in(:'ann');
select is((public.tdc_payment_offer(:'dc')->>'online')::boolean, false, 'Ann is not offered it while the account is in Testing');
select throws_ok(format($$ select public.tdc_start_online_top_up(%L, 100) $$, :'dc'),
	'Paying online isn''t open at this venue yet. You can still pay at the club.', 'and cannot ask for it');

-- 3. Live: everybody, R5 or more
select tests.sign_out();
update public.tbl_payment_connections set mode = 'live', checked_at = now(), state = 'live' where id = :'acct';
select tests.sign_in(:'ann');
select is(public.tdc_payment_offer(:'dc'), '{"online": true, "testing": false, "minimum_cents": 500}'::jsonb,
	'Live: Ann is offered it, R5 or more');
select tests.sign_out();
update public.tbl_credit_prices set cents_per_credit = 10 where venue_id = :'dc';
select tests.sign_in(:'ann');
select throws_ok(format($$ select public.tdc_start_online_top_up(%L, 40) $$, :'dc'),
	'Paying online takes R5 or more. Please choose more credits.', '40 credits at 10 cents (R4) is refused online');
select tests.sign_out();
update public.tbl_credit_prices set cents_per_credit = 100 where venue_id = :'dc';

-- 4. An online request is never cancelled
select tests.sign_in(:'ann');
select public.tdc_start_online_top_up(:'dc', 100) as a \gset
select (:'a'::jsonb)->>'id' as a_id, (:'a'::jsonb)->>'code' as a_code \gset
select set_config('t.a', :'a_id', false) \gset ignored_
select public.tdc_start_top_up(:'dc', 50) as b \gset
select public.tdc_start_top_up(:'dc', 60) as c \gset
select (:'b'::jsonb)->>'id' as b_id, (:'c'::jsonb)->>'id' as c_id \gset
select set_config('t.c', :'c_id', false) \gset ignored_
select tests.sign_out();
select is((select status from public.tbl_credit_top_ups where id = :'b_id'), 'cancelled', 'asking at the club again cancels the older request at the club');
select is((select status from public.tbl_credit_top_ups where id = :'a_id'), 'waiting', 'but never the online one');
select tests.sign_in(:'ann');
select throws_ok(format($$ select public.tdc_cancel_my_top_up(%L) $$, :'a_id'),
	'A top-up paid online can''t be cancelled. If it wasn''t paid, nothing was taken.', 'cancelling the online one is refused, in words');
select ok((select r->>'online' = 'true' from public.tdc_my_top_ups(:'dc') r where r->>'id' = :'a_id'), 'Ann''s list says it is online');
select ok((select r->>'online' = 'false' from public.tdc_my_top_ups(:'dc') r where r->>'id' = :'c_id'), 'and the one at the club is not');
select tests.sign_out();
select throws_ok(format($$ select set_config('tdc.top_up_write', 'on', true); update public.tbl_credit_top_ups set status = 'cancelled', cancelled_at = now() where id = %L $$, :'a_id'),
	'23514', null, 'the table itself refuses an online request cancelled');

-- 5. Staff never see it waiting
select count(*)::integer as at_club from public.tbl_credit_top_ups where venue_id = :'dc' and status = 'waiting' and expires_at > now() and payment_connection_id is null \gset
select tests.sign_in(:'staff');
select ok(not exists (select 1 from public.tdc_staff_top_ups(:'dc') r where r->>'id' = :'a_id'), 'the online request is not on staff''s Waiting list');
select ok(exists (select 1 from public.tdc_staff_top_ups(:'dc') r where r->>'id' = :'c_id'), 'the one at the club is');
select is((public.tdc_staff_orders(:'dc')->>'top_ups_waiting')::integer,
	:'at_club'::integer,
	'the staff page''s count leaves online requests out');
select is(public.tdc_staff_find_top_up(:'dc', :'a_code')->>'online', 'true', 'found by its code, it says it is online');
select throws_ok(format($$ select public.tdc_staff_confirm_top_up(%L, %L, 'cash') $$, :'dc', :'a_id'),
	'That top-up is paid online, not at the bar. Nothing to take here.', 'and staff cannot confirm it');

-- 6. One landing function
select is(public.tdc_staff_confirm_top_up(:'dc', :'c_id', 'card'), 60, 'staff confirm the one at the club by Card: 60 credits, through the landing function');
select tests.sign_out();
select ok((select status = 'paid' and paid_method = 'card' and paid_by = :'staff' from public.tbl_credit_top_ups where id = :'c_id'),
	'it is paid by Card, by that staff member');
select ok((select amount = 60 and created_by = :'staff' and entry_type = 'top_up' from public.tbl_credit_ledger where top_up_id = :'c_id'),
	'one ledger row of 60, made by them');
select throws_ok($$ select private.tdc_land_top_up(current_setting('t.a')::uuid, 'cash', null) $$,
	'TDC (Error): a top-up paid online can''t be landed as cash.', 'an online request cannot be landed as Cash');
select is(private.tdc_land_top_up(:'a_id', 'payfast', null), 160, 'PayFast''s landing: 100 more credits, 160 in all');
select ok((select status = 'paid' and paid_method = 'payfast' and paid_by is null from public.tbl_credit_top_ups where id = :'a_id'),
	'the online request is paid by PayFast, by nobody on the staff');
select ok((select amount = 100 and created_by is null from public.tbl_credit_ledger where top_up_id = :'a_id'), 'its one ledger row');
select throws_ok($$ select private.tdc_land_top_up(current_setting('t.a')::uuid, 'payfast', null) $$,
	'That top-up is already paid.', 'it never lands twice');
select is((select count(*)::integer from public.tbl_shop_emails where top_up_id = :'a_id' and kind = 'top_up_paid'), 1,
	'its receipt email is queued, as for a top-up paid at the club');
select is(private.tdc_shop_email_payload('top_up_paid', :'pann', null, :'a_id')->>'paid_method', 'payfast', 'and says it was paid by PayFast');
select tests.sign_in(:'ann');
select public.tdc_start_top_up(:'dc', 10) as d \gset
select tests.sign_out();
select throws_ok(format($$ select private.tdc_land_top_up(%L, 'payfast', null) $$, (:'d'::jsonb)->>'id'),
	'TDC (Error): a top-up paid at the club can''t be landed as payfast.', 'a request at the club cannot be landed as PayFast');

-- An online request whose money comes after its 24 hours still lands
select tests.sign_in(:'ann');
select public.tdc_start_online_top_up(:'dc', 20) as late \gset
select (:'late'::jsonb)->>'id' as late_id \gset
select tests.sign_out();
select set_config('tdc.top_up_write', 'on', true) \gset ignored_
update public.tbl_credit_top_ups set created_at = now() - interval '25 hours', expires_at = now() - interval '1 hour' where id = :'late_id';
select set_config('tdc.top_up_write', 'off', true) \gset ignored_
select tests.sign_in(:'ann');
select is((select r->>'state' from public.tdc_my_top_ups(:'dc') r where r->>'id' = :'late_id'), 'expired', 'an online request past its 24 hours shows as expired');
select throws_ok(format($$ select public.tdc_online_top_up_again(%L) $$, :'late_id'),
	'That top-up has expired. Please start a new one.', 'Try again is refused for it');
select tests.sign_out();
select is(private.tdc_land_top_up(:'late_id', 'payfast', null), 180, 'but its money, arriving late, still lands');

-- 7. Try again: the same request
select tests.sign_in(:'ann');
select public.tdc_start_online_top_up(:'dc', 30) as e \gset
select (:'e'::jsonb)->>'id' as e_id \gset
select is(public.tdc_online_top_up_again(:'e_id'), :'e'::jsonb, 'Try again gives the same request back, as it was');
select throws_ok(format($$ select public.tdc_online_top_up_again(%L) $$, :'a_id'),
	'That top-up is already paid.', 'not once it is paid');
select throws_ok(format($$ select public.tdc_online_top_up_again(%L) $$, (:'d'::jsonb)->>'id'),
	'That top-up is paid at the club. Show its code at the bar.', 'nor for a request at the club');
select tests.sign_in(:'bob');
select throws_ok(format($$ select public.tdc_online_top_up_again(%L) $$, :'e_id'),
	'TDC (Error): that top-up isn''t one of yours.', 'nor for somebody else');
select is(public.tdc_my_top_up(:'e_id'), null, 'nor may somebody else read it');
select tests.sign_in(:'ann');
select is(public.tdc_my_top_up(:'e_id'), (:'e'::jsonb) - 'payment', 'Ann reads her one request, as the pages see it');

-- 8. Paused: nothing offered, nothing tried again
select tests.sign_in(:'site');
select public.tdc_set_payment_state(:'acct', 'paused') \gset ignored_
select tests.sign_in(:'ann');
select is((public.tdc_payment_offer(:'dc')->>'online')::boolean, false, 'Paused: paying online is not offered');
select throws_ok(format($$ select public.tdc_start_online_top_up(%L, 100) $$, :'dc'),
	'Paying online isn''t open at this venue yet. You can still pay at the club.', 'nor asked for');
select throws_ok(format($$ select public.tdc_online_top_up_again(%L) $$, :'e_id'),
	'Paying online is paused at this venue. Nothing was taken; you can pay at the club.', 'nor tried again');

-- 9. Who may call what
select tests.sign_in_anon();
select throws_ok($$ select public.tdc_payment_offer(current_setting('t.dc')::uuid) $$, '42501', null, 'signed out, nobody is told the offer');
select throws_ok($$ select public.tdc_start_online_top_up(current_setting('t.dc')::uuid, 100) $$, '42501', null, 'nor asks online');
select tests.sign_in(:'ann');
select throws_ok($$ select private.tdc_land_top_up(current_setting('t.a')::uuid, 'payfast', null) $$, '42501', null,
	'a signed-in player cannot call the landing function');

select * from finish();
rollback;
