-- Refunds to credits (migration 20261211123314_pay_in_one_step_refunds; docs/design/payments.md §6;
-- docs/systems/payments.md, "Paying for a tournament").
--   Refund to credits: the venue's owner or an admin, or the site owner; not whoever runs the
--     tournament as such, nor the player; the credits back as a row naming the payment, once;
--     the entry unpaid again, its Paid free to tick by hand
--   paid by hand: nothing to refund
--   a cancelled tournament: every entry and buy-in paid on the site goes back at once
--   the player is told of each refund (migration 20261211125300_refund_notice)
begin;
\ir _helpers.psql
select plan(18);

select tests.create_user('Refund Owner') as owner \gset
select tests.create_user('Refund Admin') as admin \gset
select tests.create_user('Refund Director') as dir \gset
select tests.create_user('Refund Ann') as ann \gset
select tests.create_user('Refund Bob') as bob \gset
select tests.create_user('Refund Cat') as cat \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'bob') as pbob \gset
select tests.player_of(:'cat') as pcat \gset

select id as dc from public.tbl_venues where slug = 'the-dive-club' \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'dc', :'owner', 'owner'), (:'dc', :'admin', 'admin');

select tests.sign_in(:'owner');
select public.tdc_staff_adjust_credits(:'dc', :'pann', 200, 'Test credits', 'refund-ann-200') \gset ignored_
select public.tdc_staff_adjust_credits(:'dc', :'pbob', 200, 'Test credits', 'refund-bob-200') \gset ignored_
select public.tdc_staff_adjust_credits(:'dc', :'pcat', 200, 'Test credits', 'refund-cat-200') \gset ignored_

select tests.sign_in(:'dir');
select public.tdc_create_tournament('Refund Cup', tests.rules(), p_entry_fee_credits => 50, p_entry_mode => 'interested') as t \gset
select public.tdc_update_tournament(:'t', p_status => 'open');
-- Played at The Dive Club, where the director holds no role (only its owner or an admin may choose it on the site)
select tests.sign_out();
insert into public.tbl_competition_venues (competition_id, venue_id, position) values (:'t', :'dc', 1);
select tests.sign_in(:'dir');
select public.tdc_set_competition_payments(:'t', true) \gset ignored_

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

-- 1. Who may refund
select tests.sign_in(:'dir');
select is((public.tdc_competition_payments(:'t'))->>'may_refund', 'false', 'the director: no Refund to credits');
select throws_ok(format($$ select public.tdc_refund_to_credits('entry', %L) $$, :'ann_entry'),
	'Only the venue''s owner or an admin can refund a payment made on the site.', 'the director is refused');
select tests.sign_in(:'ann');
select throws_ok(format($$ select public.tdc_refund_to_credits('entry', %L) $$, :'ann_entry'),
	'Only the venue''s owner or an admin can refund a payment made on the site.', 'the player is refused');

-- 2. The admin refunds Ann
select tests.sign_in(:'admin');
select is((public.tdc_refund_to_credits('entry', :'ann_entry'))->>'words', '50 credits back to Refund Ann at The Dive Club.', 'the admin refunds Ann');
select tests.sign_out();
select is(private.tdc_credit_balance(:'dc', :'pann'), 200, 'Ann has her 50 back');
select ok((select paid_at is null and paid_ledger_id is null from public.tbl_entries where id = :'ann_entry'), 'her entry is unpaid again');
select is((select title || ' / ' || body from public.tbl_notifications where player_id = :'pann' and kind = 'entry_refunded'),
	'50 credits back for Refund Cup / Your entry was refunded to your balance at The Dive Club.', 'Ann is told');
select ok((select r.refund_of = p.id and r.amount = 50 and r.entry_type = 'entry_refund'
	from public.tbl_credit_ledger r join public.tbl_credit_ledger p on p.entry_id = r.entry_id and p.entry_type = 'entry'
	where r.entry_id = :'ann_entry' and r.entry_type = 'entry_refund'), 'the refund names the payment it returns');
select tests.sign_in(:'admin');
select throws_ok(format($$ select public.tdc_refund_to_credits('entry', %L) $$, :'ann_entry'),
	'This wasn''t paid on the site, so there is nothing to refund.', 'and not twice');

-- 3. Paid by hand: a plain mark, nothing to refund; the refunded entry ticks by hand again
select tests.sign_in(:'dir');
select public.tdc_set_entrant(:'cat_entry', p_paid => true) \gset ignored_
select public.tdc_set_entrant(:'ann_entry', p_paid => true) \gset ignored_
select public.tdc_set_entrant(:'ann_entry', p_paid => false) \gset ignored_
select tests.sign_out();
select ok((select paid_at is null from public.tbl_entries where id = :'ann_entry'), 'Ann''s Paid ticks and unticks by hand now');
select tests.sign_in(:'owner');
select throws_ok(format($$ select public.tdc_refund_to_credits('entry', %L) $$, :'cat_entry'),
	'This wasn''t paid on the site, so there is nothing to refund.', 'paid by hand: nothing to refund');
select is((public.tdc_competition_payments(:'t'))->>'may_refund', 'true', 'the owner may refund');

-- 4. Bob pays a buy-in; the tournament is cancelled: both come back at once
select tests.sign_in(:'dir');
select public.tdc_add_buy_in(:'bob_entry') as bob_buy \gset
select tests.sign_in(:'bob');
select public.tdc_pay_with_credits('buy_in', :'bob_buy') \gset ignored_
select tests.sign_out();
select is(private.tdc_credit_balance(:'dc', :'pbob'), 100, 'Bob: 200 less his entry and buy-in');
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_status => 'cancelled');
select tests.sign_out();
select is(private.tdc_credit_balance(:'dc', :'pbob'), 200, 'cancelled: Bob has both back');
select is((select count(*)::int from public.tbl_credit_ledger where player_id = :'pbob' and entry_type in ('entry_refund', 'buy_in_refund')
	and reason = 'Tournament cancelled'), 2, 'two refunds, each saying why');
select ok((select paid_ledger_id is null from public.tbl_entry_buy_ins where id = :'bob_buy'), 'his buy-in is unpaid');
select is((select count(*)::int from public.tbl_notifications where player_id = :'pbob' and kind in ('entry_refunded', 'buy_in_refunded')
	and body = 'It was cancelled. They are on your balance at The Dive Club.'), 2, 'Bob is told of both');
select ok((select paid_at is not null from public.tbl_entries where id = :'cat_entry'), 'Cat''s hand mark is left as it was');

select * from finish();
rollback;
