-- Two money rules (migration 20261215100000_codes_and_refunds; UV, 15 Dec).
--   redeem codes: owners and admins make them; nobody redeems one they made, nor onto their account
--   a refund goes to each payer, what they paid; a part of it to whoever paid last first
begin;
\ir _helpers.psql
select plan(30);

select tests.create_user('Code Owner') as owner \gset
select tests.create_user('Code Admin') as admin \gset
select tests.create_user('Code Staff') as staff \gset
select tests.create_user('Pay Ann') as ann \gset
select tests.create_user('Pay Bob') as bob \gset
select tests.create_user('Pay Dir') as dir \gset
select tests.player_of(:'owner') as powner \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'bob') as pbob \gset

select id as dc from public.tbl_venues where slug = 'the-dive-club' \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values
	(:'dc', :'owner', 'owner'), (:'dc', :'admin', 'admin'), (:'dc', :'staff', 'staff');

-- 1. Who makes codes
select tests.sign_in(:'staff');
select throws_ok(format($$ select * from public.tdc_generate_redeem_codes(%L, 50, 1, null, null) $$, :'dc'),
	'Only owners and admins can make redeem codes.', 'a plain staff member cannot make a code');
select tests.sign_in(:'ann');
select throws_ok(format($$ select * from public.tdc_generate_redeem_codes(%L, 50, 1, null, null) $$, :'dc'),
	'Only owners and admins can make redeem codes.', 'nor can a player');
select tests.sign_in(:'admin');
select code as admin_code from public.tdc_generate_redeem_codes(:'dc', 200, 1, null, null) \gset
select ok(:'admin_code' is not null, 'an admin can');
select tests.sign_in(:'owner');
select code as code_a from public.tdc_generate_redeem_codes(:'dc', 200, 1, null, null) \gset
select code as code_b from public.tdc_generate_redeem_codes(:'dc', 30, 1, null, null) \gset

-- 2. Nobody redeems one they made
select throws_ok(format($$ select * from public.tdc_redeem_code(%L, %L, null) $$, :'dc', :'code_a'),
	'A code can''t be redeemed by whoever made it, or onto their account.', 'the owner cannot redeem their own code');
select throws_ok(format($$ select * from public.tdc_redeem_code(%L, %L, %L) $$, :'dc', :'code_a', :'pann'),
	'A code can''t be redeemed by whoever made it, or onto their account.', 'nor for somebody else');
select tests.sign_in(:'staff');
select throws_ok(format($$ select * from public.tdc_redeem_code(%L, %L, %L) $$, :'dc', :'code_a', :'powner'),
	'A code can''t be redeemed by whoever made it, or onto their account.', 'nor may staff put it on the owner''s account');
select tests.sign_out();
select is((select count(*)::int from public.tbl_redeem_codes where status = 'redeemed' and created_by = :'owner'), 0, 'a refused code is left unused');
select tests.sign_in(:'ann');
select is((select credits_added from public.tdc_redeem_code(:'dc', :'code_a', null)), 200, 'a player redeems it');
select tests.sign_in(:'staff');
select is((select credits_added from public.tdc_redeem_code(:'dc', :'admin_code', :'pbob')), 200, 'staff still redeem one for a player');
select tests.sign_in(:'ann');
select throws_ok(format($$ select * from public.tdc_redeem_code(%L, %L, null) $$, :'dc', :'code_a'),
	'This code has already been used or has expired.', 'a used code still says so');

-- 3. A pair: Ann pays 60, the fee goes to 100, Bob pays the other 40
select tests.sign_in(:'dir');
select public.tdc_create_tournament('Pair Cup', tests.rules(), p_entry_fee_credits => 60, p_entry_mode => 'interested') as t \gset
select tests.sign_out();
insert into public.tbl_competition_venues (competition_id, venue_id, position) values (:'t', :'dc', 1);
select tests.sign_in(:'dir');
select public.tdc_set_competition_payments(:'t', true) \gset ignored_
select public.tdc_set_sides(:'t', 2, 'scotch_doubles', 0) \gset ignored_
select public.tdc_add_side(:'t', null, 'interested') as e \gset
select public.tdc_add_to_side(:'e', :'pann') \gset ignored_
select public.tdc_add_to_side(:'e', :'pbob') \gset ignored_

select tests.sign_in(:'ann');
select public.tdc_pay_with_credits('entry', :'e') \gset ignored_
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_entry_fee_credits => 100) \gset ignored_
select tests.sign_in(:'bob');
select public.tdc_pay_with_credits('entry', :'e') \gset ignored_
select tests.sign_out();
select is(private.tdc_credit_balance(:'dc', :'pann'), 140, 'Ann paid 60');
select is(private.tdc_credit_balance(:'dc', :'pbob'), 160, 'Bob paid the other 40');
-- One transaction has one time: Ann's payment is put an hour back, as it was in life
alter table public.tbl_credit_ledger disable trigger tbl_credit_ledger_guard;
update public.tbl_credit_ledger set created_at = created_at - interval '1 hour' where player_id = :'pann' and entry_type = 'entry';
alter table public.tbl_credit_ledger enable trigger tbl_credit_ledger_guard;

-- 4. Lowered to 80, then to 50: Bob, who paid last, first; then Ann
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_entry_fee_credits => 80) \gset ignored_
select tests.sign_out();
select is(private.tdc_credit_balance(:'dc', :'pbob'), 180, 'lowered to 80: 20 back to Bob, who paid last');
select is(private.tdc_credit_balance(:'dc', :'pann'), 140, 'none to Ann');
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_entry_fee_credits => 50) \gset ignored_
select tests.sign_out();
select is(private.tdc_credit_balance(:'dc', :'pbob'), 200, 'lowered to 50: Bob has his 40 back, never more');
select is(private.tdc_credit_balance(:'dc', :'pann'), 150, 'and Ann 10 of her 60');
select is(private.tdc_site_paid('entry', :'e'), 50, '50 is still paid');
select ok((select paid_ledger_id is not null and paid_at is not null from public.tbl_entries where id = :'e'), 'and the pair is still paid');
select is((select count(*)::int from private.tdc_site_payers('entry', :'e')), 1, 'Ann alone has credits in it');

-- 5. Raised to 90, Bob pays 40 again, then Refund to credits: each what they paid
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_entry_fee_credits => 90) \gset ignored_
select tests.sign_in(:'bob');
select public.tdc_pay_with_credits('entry', :'e') \gset ignored_
select tests.sign_in(:'owner');
select is((public.tdc_refund_to_credits('entry', :'e'))->>'words', '50 credits back to Pay Ann and 40 to Pay Bob at The Dive Club.', 'the owner reads who got what');
select tests.sign_out();
select is(private.tdc_credit_balance(:'dc', :'pann'), 200, 'Ann has all she paid');
select is(private.tdc_credit_balance(:'dc', :'pbob'), 200, 'Bob has all he paid');
select ok((select paid_at is null and paid_ledger_id is null from public.tbl_entries where id = :'e'), 'the pair is unpaid');
select is((select count(*)::int from public.tbl_notifications where player_id = :'pann' and kind = 'entry_refunded' and title = '50 credits back for Pair Cup'), 1, 'Ann is told of her 50');
select is((select count(*)::int from public.tbl_notifications where player_id = :'pbob' and kind = 'entry_refunded' and title = '40 credits back for Pair Cup'), 1, 'Bob of his 40');

-- 6. Both pay again and it is cancelled: each refunded, and neither told twice
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_entry_fee_credits => 60) \gset ignored_
select tests.sign_in(:'ann');
select public.tdc_pay_with_credits('entry', :'e') \gset ignored_
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_entry_fee_credits => 100) \gset ignored_
select tests.sign_in(:'bob');
select public.tdc_pay_with_credits('entry', :'e') \gset ignored_
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_status => 'cancelled') \gset ignored_
select tests.sign_out();
select is(private.tdc_credit_balance(:'dc', :'pann'), 200, 'cancelled: Ann has her 60 back');
select is(private.tdc_credit_balance(:'dc', :'pbob'), 200, 'and Bob his 40');
select is((select count(*)::int from public.tbl_notifications where player_id in (:'pann', :'pbob') and kind = 'tournament_cancelled'), 0,
	'their refunds tell them, so the cancel does not as well');
select is((select count(*)::int from public.tbl_notifications where player_id in (:'pann', :'pbob') and kind = 'entry_refunded' and body like 'It was cancelled%'), 2, 'one each');
select is((select count(*)::int from public.tbl_credit_ledger where entry_id = :'e' and entry_type = 'entry_refund' and refund_of is null), 0, 'every refund names its payment');

select * from finish();
rollback;
