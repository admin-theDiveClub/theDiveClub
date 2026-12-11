-- The shop's Pay R… (migration 20261211120700_pay_in_one_step_shop; docs/design/payments.md §8;
-- docs/systems/payments.md, "Paying for an order").
--   short of credits, the cart becomes an order waiting for payment and a top-up of what is short
--     (R5 at least on a live account); staff don't see it; no Order placed email yet
--   when the top-up lands the order is placed and paid from credits, its email queued
--   credits that cover it: refused (pay with credits)
--   a waiting order cancelled, or past its 24 hours: a payment landing then leaves its credits on
--     the balance; Try again refused; past 24 hours it shows as expired and is cancelled at the next order
begin;
\ir _helpers.psql
select plan(17);

select tests.create_user('Shop Owner') as owner \gset
select tests.create_user('Shop Staff') as staff \gset
select tests.create_user('Shop Ann') as ann \gset
select tests.create_user('Shop Bob') as bob \gset
select tests.create_user('Shop Cat') as cat \gset
select tests.create_user('Shop Dan') as dan \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'bob') as pbob \gset
select tests.player_of(:'cat') as pcat \gset
select tests.player_of(:'dan') as pdan \gset

select id as dc from public.tbl_venues where slug = 'the-dive-club' \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'dc', :'owner', 'owner'), (:'dc', :'staff', 'staff');
update public.tbl_credit_prices set cents_per_credit = 100 where venue_id = :'dc';
select id as acct from public.tbl_payment_connections where venue_id = :'dc' and is_default \gset
select id as cafe from public.tbl_shop_categories where venue_id = :'dc' and name = 'Café' \gset

select tests.sign_in(:'owner');
select public.tdc_save_shop_product(:'dc', null, :'cafe', 'Flat white', 30, 'bar') as coffee \gset
select public.tdc_save_payment_account(:'acct', null, 'The Dive Club', 'sandbox', '10000100', '46f0cd694581a', false) \gset ignored_
select public.tdc_set_payment_passphrase(:'acct', 'stand-in-passphrase') \gset ignored_
select public.tdc_staff_adjust_credits(:'dc', :'pann', 10, 'Test credits', 'shop-ann-10') \gset ignored_
select public.tdc_staff_adjust_credits(:'dc', :'pbob', 28, 'Test credits', 'shop-bob-28') \gset ignored_
select public.tdc_staff_adjust_credits(:'dc', :'pcat', 100, 'Test credits', 'shop-cat-100') \gset ignored_
select tests.sign_out();
update public.tbl_payment_connections set mode = 'live', checked_at = now(), state = 'live' where id = :'acct';

-- 1. Ann: 10 credits, a 30-credit coffee, Pay R20
select tests.sign_in(:'ann');
select public.tdc_set_cart_qty(:'coffee', 1) \gset ignored_
select public.tdc_place_order(:'dc', 'online', 30, 'shop-ann-online') as o \gset
select is((:'o'::jsonb)->>'status', 'waiting', 'the order waits for its payment');
select is(((:'o'::jsonb)->'top_up'->>'pay_cents')::int, 2000, 'Pay R20: what is short');
select is((:'o'::jsonb)->'top_up'->'for'->>'kind', 'order', 'the top-up is for the order');
select is((public.tdc_my_cart(:'dc'))->'items', '[]'::jsonb, 'the cart is the order now');
select tests.sign_in(:'staff');
select is(jsonb_array_length((public.tdc_staff_orders(:'dc'))->'orders'), 0, 'staff don''t see a waiting order');
select tests.sign_out();
select is((select count(*)::int from public.tbl_shop_emails where player_id = :'pann' and kind = 'order_placed'), 0, 'no Order placed email yet');

-- 2. PayFast's notice lands it: placed and paid
select private.tdc_land_top_up(((:'o'::jsonb)->'top_up'->>'id')::uuid, 'payfast', null) \gset ignored_
select ok((select status = 'placed' and paid_at is not null from public.tbl_shop_orders where id = ((:'o'::jsonb)->>'id')::uuid),
	'the order is placed and paid');
select is(private.tdc_credit_balance(:'dc', :'pann'), 0, '10 + 20 in, 30 out');
select is((select count(*)::int from public.tbl_shop_emails where player_id = :'pann' and kind = 'order_placed'), 1, 'its Order placed email queued');
select tests.sign_in(:'staff');
select is(jsonb_array_length((public.tdc_staff_orders(:'dc'))->'orders'), 1, 'and staff see it now');

-- 3. Bob: 2 short, R5; Cat: covered, refused
select tests.sign_in(:'bob');
select public.tdc_set_cart_qty(:'coffee', 1) \gset ignored_
select public.tdc_place_order(:'dc', 'online', 30, 'shop-bob-online') as ob \gset
select is(((:'ob'::jsonb)->'top_up'->>'credits')::int, 5, '2 short on a live account: R5');
select tests.sign_in(:'cat');
select public.tdc_set_cart_qty(:'coffee', 1) \gset ignored_
select throws_ok(format($$ select public.tdc_place_order(%L, 'online', 30, 'shop-cat-online') $$, :'dc'),
	'Your credits cover this order. Pay with your credits.', 'credits that cover it: refused');

-- 4. Bob cancels; his payment lands later: his credits stay
select tests.sign_in(:'bob');
select public.tdc_cancel_my_order(((:'ob'::jsonb)->>'id')::uuid) \gset ignored_
select throws_ok(format($$ select public.tdc_online_top_up_again(%L) $$, (:'ob'::jsonb)->'top_up'->>'id'),
	'That order is no longer waiting for payment. Nothing was taken.', 'Try again refused');
select tests.sign_out();
select private.tdc_land_top_up(((:'ob'::jsonb)->'top_up'->>'id')::uuid, 'payfast', null) \gset ignored_
select is(private.tdc_credit_balance(:'dc', :'pbob'), 33, 'the payment landed as credits, 28 + 5');

-- 5. Past its 24 hours: expired; a late payment stays as credits
select tests.sign_in(:'dan');
select public.tdc_set_cart_qty(:'coffee', 1) \gset ignored_
select public.tdc_place_order(:'dc', 'online', 30, 'shop-dan-online') as od \gset
select tests.sign_out();
select set_config('tdc.order_write', 'on', true) \gset ignored_
update public.tbl_shop_orders set placed_at = now() - interval '25 hours' where id = ((:'od'::jsonb)->>'id')::uuid;
select set_config('tdc.order_write', 'off', true) \gset ignored_
select tests.sign_in(:'dan');
select is((public.tdc_my_order(((:'od'::jsonb)->>'id')::uuid))->>'state', 'expired', 'shown as expired after 24 hours');
select tests.sign_out();
select private.tdc_land_top_up(((:'od'::jsonb)->'top_up'->>'id')::uuid, 'payfast', null) \gset ignored_
select ok((select for_result = 'kept' and for_words like '%waited 24 hours%' from public.tbl_credit_top_ups
	where id = ((:'od'::jsonb)->'top_up'->>'id')::uuid), 'a payment after 24 hours leaves its credits');
select tests.sign_in(:'dan');
select public.tdc_set_cart_qty(:'coffee', 1) \gset ignored_
select public.tdc_place_order(:'dc', 'credits', 30, 'shop-dan-credits') \gset ignored_
select tests.sign_out();
select is((select status from public.tbl_shop_orders where id = ((:'od'::jsonb)->>'id')::uuid), 'waiting',
	'an order paid with credits leaves an expired one as it was (only Pay R… tidies)');

select * from finish();
rollback;
