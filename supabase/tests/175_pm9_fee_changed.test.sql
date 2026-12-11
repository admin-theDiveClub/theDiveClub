-- PM9, step 2: a tournament's fee changed after people paid (migration 20261211143648_pm9_fee_changed;
-- DECISIONS 11 Dec, "Payments: a tournament's fee changed after people paid").
--   raised: owes the rest ("Paid 20 of 30"), stays paid and on its list, told; pays the rest
--   the rest marked paid by hand: owes nothing more; who may mark it, and when
--   paid by hand: stays paid, not told
--   lowered: what was paid past the new fee goes back at once, told; nothing left paid: unpaid
--   buy-ins the same; Refund to credits gives back everything still paid
begin;
\ir _helpers.psql
select plan(38);

select tests.create_user('Fee Owner') as owner \gset
select tests.create_user('Fee Director') as dir \gset
select tests.create_user('Fee Ann') as ann \gset
select tests.create_user('Fee Bob') as bob \gset
select tests.create_user('Fee Cat') as cat \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'bob') as pbob \gset
select tests.player_of(:'cat') as pcat \gset

select id as dc from public.tbl_venues where slug = 'the-dive-club' \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'dc', :'owner', 'owner');

select tests.sign_in(:'owner');
select public.tdc_staff_adjust_credits(:'dc', :'pann', 200, 'Test credits', 'fee-ann-200') \gset ignored_
select public.tdc_staff_adjust_credits(:'dc', :'pbob', 200, 'Test credits', 'fee-bob-200') \gset ignored_

select tests.sign_in(:'dir');
select public.tdc_create_tournament('Fee Cup', tests.rules(), p_entry_fee_credits => 20, p_entry_mode => 'interested') as t \gset
select tests.sign_out();
insert into public.tbl_competition_venues (competition_id, venue_id, position) values (:'t', :'dc', 1);
select tests.sign_in(:'dir');
select public.tdc_set_competition_payments(:'t', true) \gset ignored_

-- Ann and Bob pay 20 on the site; Cat is marked paid by hand
select tests.sign_in(:'ann');
select public.tdc_enter_tournament(:'t') \gset ignored_
select (public.tdc_my_entry_payment(:'t'))->'entry'->>'id' as ann_entry \gset
select public.tdc_pay_with_credits('entry', :'ann_entry') \gset ignored_
select tests.sign_in(:'bob');
select public.tdc_enter_tournament(:'t') \gset ignored_
select (public.tdc_my_entry_payment(:'t'))->'entry'->>'id' as bob_entry \gset
select public.tdc_pay_with_credits('entry', :'bob_entry') \gset ignored_
select tests.sign_in(:'cat');
select public.tdc_enter_tournament(:'t') \gset ignored_
select (public.tdc_my_entry_payment(:'t'))->'entry'->>'id' as cat_entry \gset
select tests.sign_in(:'dir');
select public.tdc_set_entrant(:'cat_entry', p_paid => true) \gset ignored_
select tests.sign_out();
select status as ann_status, paid_at as ann_paid_at from public.tbl_entries where id = :'ann_entry' \gset

-- 1. Raised to 30: Ann and Bob owe 10, stay paid and on their lists, and are told; Cat is not
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_entry_fee_credits => 30) \gset ignored_
select tests.sign_in(:'ann');
select ((public.tdc_my_entry_payment(:'t'))->'entry') as q \gset
select is((:'q'::jsonb)->>'paid_credits', '20', 'raised: Ann paid 20 on the site');
select is((:'q'::jsonb)->>'entry_fee', '30', 'of 30');
select is((:'q'::jsonb)->>'fee', '10', 'paying now takes the rest, 10');
select is((:'q'::jsonb)->>'owes', 'true', 'she owes it');
select is((:'q'::jsonb)->>'may_pay', 'true', 'and may pay it');
select is((:'q'::jsonb)->>'paid', 'true', 'she is still paid');
select tests.sign_out();
select ok((select status = :'ann_status' from public.tbl_entries where id = :'ann_entry'), 'still on her list');
select is((select title || ' / ' || body from public.tbl_notifications where player_id = :'pann' and kind = 'entry_fee_raised'),
	'10 more credits for Fee Cup / The entry fee was raised to 30 credits, and you paid 20. Pay the rest on its page.', 'Ann is told');
select is((select count(*)::int from public.tbl_notifications where player_id = :'pbob' and kind = 'entry_fee_raised'), 1, 'Bob is told');
select is((select count(*)::int from public.tbl_notifications where player_id = :'pcat' and kind = 'entry_fee_raised'), 0, 'paid by hand: Cat is not');
select tests.sign_in(:'cat');
select is((public.tdc_my_entry_payment(:'t'))->'entry'->>'why_not', 'Already paid.', 'paid by hand stays paid');
select tests.sign_in(:'dir');
select is((public.tdc_competition_payments(:'t'))->'site_paid'->'entries' @> jsonb_build_array(jsonb_build_object('id', :'ann_entry', 'paid', 20, 'rest_paid', false)),
	true, 'whoever runs it reads what each paid on the site');
select is((public.tdc_competition_payments(:'t'))->>'paid_by_hand', '1', 'and how many are paid by hand');

-- 2. Ann pays the rest: a payment of its own; her first payment's time stands
select tests.sign_in(:'ann');
select is((public.tdc_pay_with_credits('entry', :'ann_entry'))->>'words', 'The rest of your entry to Fee Cup paid: 10 credits.', 'Ann pays the rest');
select tests.sign_out();
select is(private.tdc_credit_balance(:'dc', :'pann'), 170, 'her balance: 200 less 20 less 10');
select is(private.tdc_site_paid('entry', :'ann_entry'), 30, 'she has paid 30 on the site');
select ok((select paid_at = :'ann_paid_at'::timestamptz from public.tbl_entries where id = :'ann_entry'), 'paid when she first paid');
select tests.sign_in(:'ann');
select is((public.tdc_my_entry_payment(:'t'))->'entry'->>'why_not', 'Already paid.', 'nothing more owed');

-- 3. The rest marked paid by hand: whoever runs it, on a payment made on the site, while it owes
select tests.sign_in(:'bob');
select throws_ok(format($$ select public.tdc_set_rest_paid('entry', %L, true) $$, :'bob_entry'),
	'Only the people running this tournament can mark what is paid.', 'the player may not mark it');
select tests.sign_in(:'dir');
select throws_ok(format($$ select public.tdc_set_rest_paid('entry', %L, true) $$, :'cat_entry'),
	'This wasn''t paid on the site, so there is no rest to mark. Tick Paid instead.', 'paid by hand: no rest to mark');
select throws_ok(format($$ select public.tdc_set_rest_paid('entry', %L, true) $$, :'ann_entry'),
	'Nothing more is owed on it.', 'paid in full: nothing to mark');
select lives_ok(format($$ select public.tdc_set_rest_paid('entry', %L, true) $$, :'bob_entry'), 'the director marks Bob''s rest paid');
select tests.sign_in(:'bob');
select is((public.tdc_my_entry_payment(:'t'))->'entry'->>'why_not', 'Already paid.', 'Bob owes nothing more');

-- 4. Bob's buy-in, paid at 30
select tests.sign_in(:'dir');
select public.tdc_add_buy_in(:'bob_entry') as bob_buy \gset
select tests.sign_in(:'bob');
select public.tdc_pay_with_credits('buy_in', :'bob_buy') \gset ignored_
select tests.sign_out();
select is(private.tdc_credit_balance(:'dc', :'pbob'), 150, 'Bob: 200 less his 20 and his buy-in''s 30');

-- 5. Lowered to 25: what was paid past 25 goes back at once
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_entry_fee_credits => 25) \gset ignored_
select tests.sign_out();
select is(private.tdc_credit_balance(:'dc', :'pann'), 175, 'lowered: Ann has 5 back');
select is(private.tdc_credit_balance(:'dc', :'pbob'), 155, 'Bob has his buy-in''s 5 back; his entry paid 20, under 25, nothing');
select ok((select paid_ledger_id is not null and paid_at is not null from public.tbl_entries where id = :'ann_entry'), 'Ann is still paid');
select is((select count(*)::int from public.tbl_credit_ledger where venue_id = :'dc' and reason = 'Fee lowered' and entry_type in ('entry_refund', 'buy_in_refund')
	and player_id in (:'pann', :'pbob')), 2, 'two refunds, each saying why');
select is((select title || ' / ' || body from public.tbl_notifications where player_id = :'pann' and kind = 'entry_refunded'),
	'5 credits back for Fee Cup / The entry fee was lowered to 25 credits. They are on your balance at The Dive Club.', 'Ann is told');
select is((select count(*)::int from public.tbl_notifications where player_id = :'pbob' and kind = 'buy_in_refunded'), 1, 'Bob is told of his buy-in''s');
select is((select count(*)::int from public.tbl_notifications where player_id = :'pbob' and kind = 'entry_fee_raised'), 1, 'nobody is told of owing when it is lowered');

-- 6. Refund to credits: everything still paid on the site
select tests.sign_in(:'owner');
select is((public.tdc_refund_to_credits('entry', :'ann_entry'))->>'words', '25 credits back to Fee Ann at The Dive Club.', 'Ann''s whole 25 back');
select tests.sign_out();
select is(private.tdc_credit_balance(:'dc', :'pann'), 200, 'Ann has all she paid back');
select ok((select paid_at is null and paid_ledger_id is null from public.tbl_entries where id = :'ann_entry'), 'her entry is unpaid');

-- 7. Lowered to 0: Bob's entry and buy-in come back whole, unpaid, the rest's mark gone with them
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_entry_fee_credits => 0) \gset ignored_
select tests.sign_out();
select is(private.tdc_credit_balance(:'dc', :'pbob'), 200, 'free: Bob has everything back');
select ok((select paid_at is null and paid_ledger_id is null and rest_paid_at is null from public.tbl_entries where id = :'bob_entry'), 'his entry is unpaid, its rest mark gone');
select ok((select paid_at is null and paid_ledger_id is null from public.tbl_entry_buy_ins where id = :'bob_buy'), 'his buy-in is unpaid');
select ok((select paid_at is not null from public.tbl_entries where id = :'cat_entry'), 'Cat''s hand mark is left as it was');

select * from finish();
rollback;
