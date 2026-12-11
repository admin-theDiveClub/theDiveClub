-- A player's credits history (migration 20261211092951_credit_history; docs/design/payments.md §10;
-- docs/systems/foundations.md, "Buying credits").
--
--   tdc_my_credit_history lists the signed-in player's own ledger rows at a venue, newest first,
--     each with what it was for: a top-up's code and how it was paid (online, cash, card), an
--     order's number and its refund, a staff change's reason, a code redeemed
--   a request still waiting (not paid) is not in it: only what landed
--   20 at a time, more saying there are older ones; the next 20 by the last row's id, never
--     repeating or skipping a row, even when rows share one time
--   nobody else's rows; another venue's are not mixed in; signed out, refused
--   (an entry's tournament, added by 20261211115734, is checked in 171)

begin;
\ir _helpers.psql
select plan(19);

select tests.create_user('History Owner') as owner \gset
select tests.create_user('History Staff') as staff \gset
select tests.create_user('History Ann') as ann \gset
select tests.create_user('History Bob') as bob \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'bob') as pbob \gset

select id as dc from public.tbl_venues where slug = 'the-dive-club' \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'dc', :'owner', 'owner'), (:'dc', :'staff', 'staff');
select id as acct from public.tbl_payment_connections where venue_id = :'dc' and is_default \gset
select id as cafe from public.tbl_shop_categories where venue_id = :'dc' and name = 'Café' \gset
update public.tbl_credit_prices set cents_per_credit = 100 where venue_id = :'dc';

-- Ann's credits, one of each kind: a staff change, a top-up at the club (cash), an order and its
-- refund, a code, a top-up paid online
select tests.sign_in(:'owner');
select public.tdc_staff_adjust_credits(:'dc', :'pann', 120, 'Test credits', 'history-ann-120') \gset ignored_
select public.tdc_save_shop_product(:'dc', null, :'cafe', 'Flat white', 30, 'bar') as coffee \gset
select public.tdc_save_payment_account(:'acct', null, 'The Dive Club', 'sandbox', '10000100', '46f0cd694581a', false) \gset ignored_
select public.tdc_set_payment_passphrase(:'acct', 'stand-in-passphrase') \gset ignored_

select tests.sign_in(:'ann');
select public.tdc_start_top_up(:'dc', 50) as cash \gset
select (:'cash'::jsonb)->>'id' as cash_id, (:'cash'::jsonb)->>'code' as cash_code \gset
select public.tdc_set_cart_qty(:'coffee', 1) \gset ignored_
select public.tdc_place_order(:'dc', 'credits', 30, 'history-ann-order') \gset ignored_
select tests.sign_out();
select id as order_id, chr(64 + extract(isodow from order_day)::int) || order_number as order_label
	from public.tbl_shop_orders where player_id = :'pann' \gset
select tests.sign_in(:'ann');
select public.tdc_cancel_my_order(:'order_id') \gset ignored_

select tests.sign_in(:'staff');
select public.tdc_staff_confirm_top_up(:'dc', :'cash_id', 'cash') \gset ignored_

select tests.sign_out();
insert into public.tbl_credit_ledger (venue_id, player_id, amount, entry_type, idempotency_key)
	values (:'dc', :'pann', 40, 'code', 'redeem_code:history-test');
update public.tbl_payment_connections set mode = 'live', checked_at = now(), state = 'live' where id = :'acct';

select tests.sign_in(:'ann');
select public.tdc_start_online_top_up(:'dc', 100) as online \gset
select (:'online'::jsonb)->>'id' as online_id, (:'online'::jsonb)->>'code' as online_code \gset
-- and one asked for online and never paid, as UV's first tap
select public.tdc_start_online_top_up(:'dc', 10) \gset ignored_
select tests.sign_out();
select private.tdc_land_top_up(:'online_id', 'payfast', null) \gset ignored_

-- One test runs in one transaction, so every row has the same time: spread Ann's out (the ledger's
-- guard refuses any change, so it is off for this one update, inside the test's rolled-back transaction)
alter table public.tbl_credit_ledger disable trigger tbl_credit_ledger_guard;
update public.tbl_credit_ledger set created_at = now() - case entry_type
		when 'adjustment' then interval '60 minutes' when 'code' then interval '50 minutes'
		when 'order' then interval '30 minutes' when 'order_refund' then interval '20 minutes'
		else case when top_up_id = :'cash_id' then interval '40 minutes' else interval '10 minutes' end end
	where player_id = :'pann';
alter table public.tbl_credit_ledger enable trigger tbl_credit_ledger_guard;

-- 1. Ann's history: what landed, newest first, each with what it was for
select tests.sign_in(:'ann');
select public.tdc_my_credit_history(:'dc') as h \gset
select is(jsonb_array_length((:'h'::jsonb)->'rows'), 6, 'Ann''s six credit changes, and not the top-up she never paid');
select is((:'h'::jsonb)->'more', 'false'::jsonb, 'nothing older');
select is((select jsonb_agg(r->'kind') from jsonb_array_elements((:'h'::jsonb)->'rows') r),
	'["top_up", "order_refund", "order", "top_up", "code", "adjustment"]'::jsonb, 'newest first');
select is(((:'h'::jsonb)->'rows'->0) - 'id' - 'at' - 'competition',
	jsonb_build_object('amount', 100, 'kind', 'top_up', 'reason', null, 'top_up', jsonb_build_object('code', :'online_code', 'method', 'payfast'), 'order', null),
	'the top-up paid online: +100, its code, paid online');
select is((:'h'::jsonb)->'rows'->3->'top_up', jsonb_build_object('code', :'cash_code', 'method', 'cash'), 'the top-up at the club: its code, paid in cash');
select is(((:'h'::jsonb)->'rows'->2) - 'id' - 'at' - 'competition',
	jsonb_build_object('amount', -30, 'kind', 'order', 'reason', null, 'top_up', null, 'order', jsonb_build_object('id', :'order_id'::uuid, 'label', :'order_label')),
	'the order: −30, its number');
select is((:'h'::jsonb)->'rows'->1->'order'->>'label', :'order_label', 'its refund: the same order');
select is(((:'h'::jsonb)->'rows'->1->>'amount')::int, 30, 'and +30');
select is(((:'h'::jsonb)->'rows'->4) - 'id' - 'at' - 'competition', '{"amount": 40, "kind": "code", "reason": null, "top_up": null, "order": null}'::jsonb, 'a code redeemed');
select is(((:'h'::jsonb)->'rows'->5) - 'id' - 'at' - 'competition', '{"amount": 120, "kind": "adjustment", "reason": "Test credits", "top_up": null, "order": null}'::jsonb,
	'a staff change, with its reason');
select is(public.tdc_my_credit_history(gen_random_uuid()), '{"rows": [], "more": false}'::jsonb, 'another venue''s history is its own: nothing here');

-- 2. 20 at a time; the next 20 from the last row shown, even when rows share one time
select tests.sign_out();
insert into public.tbl_credit_ledger (venue_id, player_id, amount, entry_type, reason, idempotency_key, created_at)
	select :'dc', :'pbob', n, 'adjustment', 'Row ' || n, 'history-bob-' || n, now() - interval '1 day' from generate_series(1, 25) n;
select tests.sign_in(:'bob');
select public.tdc_my_credit_history(:'dc') as p1 \gset
select is(jsonb_array_length((:'p1'::jsonb)->'rows'), 20, 'Bob''s first 20');
select is((:'p1'::jsonb)->'more', 'true'::jsonb, 'with more to come');
select public.tdc_my_credit_history(:'dc', ((:'p1'::jsonb)->'rows'->19->>'id')::uuid) as p2 \gset
select is(jsonb_array_length((:'p2'::jsonb)->'rows'), 5, 'then the last 5');
select is((:'p2'::jsonb)->'more', 'false'::jsonb, 'and nothing older');
select is((select count(distinct r->>'id')::int from (
		select jsonb_array_elements((:'p1'::jsonb)->'rows') r union all select jsonb_array_elements((:'p2'::jsonb)->'rows')) x),
	25, 'every one of the 25 once, though all 25 share one time');

-- 3. Nobody else's
select ok(not exists (select 1 from jsonb_array_elements((:'p1'::jsonb)->'rows') r where r->>'kind' <> 'adjustment'),
	'Bob sees none of Ann''s rows');
select throws_ok(format($$ select public.tdc_my_credit_history(%L, %L) $$, :'dc', (:'h'::jsonb)->'rows'->0->>'id'),
	'TDC (Error): that history row isn''t one of yours.', 'nor reads on from one of hers');
select tests.sign_in_anon();
select throws_ok(format($$ select public.tdc_my_credit_history(%L) $$, :'dc'), '42501', null, 'signed out, nobody''s history is read');

select * from finish();
rollback;
