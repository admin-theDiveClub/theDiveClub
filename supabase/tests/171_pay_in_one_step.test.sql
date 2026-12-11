-- Pay in one step: a tournament's entry and buy-ins paid from credits, topped up online when short
-- (migration 20261211115734_pay_in_one_step; docs/design/payments.md §6; docs/systems/payments.md,
-- "Paying for a tournament").
--   the venue it is paid at: the one played at, or the one chosen among several; Pay on the site
--     needs a venue that sells credits
--   the player's quote: what is short, topped up exactly or R5 on a live account
--   Pay N credits: the fee taken, paid on the site, confirmed where Paid also confirms; refused
--     when Pay on the site is off or every place is confirmed
--   Pay R…: a top-up for the entry, given back on a second tap; when it lands the entry is paid;
--     past a full field the player stays Paid on Interested; withdrawn meanwhile the credits stay
--   paid on the site is locked against unticking; paid by hand ticks and unticks as before
--   money on the site keeps the entry (withdrawn, not removed), the buy-in and the tournament
--   a buy-in paid from credits; the history names the tournament
begin;
\ir _helpers.psql
select plan(42);

select tests.create_user('Pay Owner') as owner \gset
select tests.create_user('Pay Dee') as dee \gset
select tests.create_user('Pay Ann') as ann \gset
select tests.create_user('Pay Bob') as bob \gset
select tests.create_user('Pay Cat') as cat \gset
select tests.create_user('Pay Dan') as dan \gset
select tests.create_user('Pay Eve') as eve \gset
select tests.create_user('Pay Fay') as fay \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'bob') as pbob \gset
select tests.player_of(:'cat') as pcat \gset
select tests.player_of(:'dan') as pdan \gset
select tests.player_of(:'eve') as peve \gset
select tests.player_of(:'fay') as pfay \gset

select id as dc from public.tbl_venues where slug = 'the-dive-club' \gset
insert into public.tbl_venues (name, slug) values ('Pay Hall', 'pay-hall') returning id as hall \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'dc', :'owner', 'owner'), (:'dc', :'dee', 'admin'), (:'hall', :'dee', 'admin');
update public.tbl_credit_prices set cents_per_credit = 100 where venue_id = :'dc';
select id as acct from public.tbl_payment_connections where venue_id = :'dc' and is_default \gset

select tests.sign_in(:'owner');
select public.tdc_save_payment_account(:'acct', null, 'The Dive Club', 'sandbox', '10000100', '46f0cd694581a', false) \gset ignored_
select public.tdc_set_payment_passphrase(:'acct', 'stand-in-passphrase') \gset ignored_
select public.tdc_staff_adjust_credits(:'dc', :'pann', 30, 'Test credits', 'pay-ann-30') \gset ignored_
select public.tdc_staff_adjust_credits(:'dc', :'pbob', 250, 'Test credits', 'pay-bob-250') \gset ignored_
select public.tdc_staff_adjust_credits(:'dc', :'pcat', 200, 'Test credits', 'pay-cat-200') \gset ignored_
select public.tdc_staff_adjust_credits(:'dc', :'pdan', 97, 'Test credits', 'pay-dan-97') \gset ignored_
select tests.sign_out();
update public.tbl_payment_connections set mode = 'live', checked_at = now(), state = 'live' where id = :'acct';

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Pay Cup', tests.rules(), p_max_entrants => 2, p_entry_fee_credits => 100,
	p_entry_mode => 'interested', p_paid_confirms => true, p_is_listed => true) as t \gset
select public.tdc_update_tournament(:'t', p_status => 'open');

-- 1. The venue it is paid at
select public.tdc_set_tournament_venues(:'t', array[:'dc']::uuid[]);
select tests.sign_out();
select is(private.tdc_competition_pay_venue(:'t'), :'dc'::uuid, 'played at one venue: paid there');
select tests.sign_in(:'dee');
select public.tdc_set_tournament_venues(:'t', array[:'dc', :'hall']::uuid[]);
select tests.sign_out();
select is(private.tdc_competition_pay_venue(:'t'), null, 'played at two: none until one is chosen');
select tests.sign_in(:'dee');
select throws_ok(format($$ select public.tdc_set_competition_payments(%L, true) $$, :'t'),
	'Choose the venue it is paid at first: it is played at more than one.', 'Pay on the site asks which venue first');
select throws_ok(format($$ select public.tdc_set_competition_payments(%L, true, %L) $$, :'t', :'hall'),
	'Pay Hall doesn''t sell credits on the site, so its players pay whoever runs it.', 'a venue that sells no credits is refused');
select is(((public.tdc_set_competition_payments(:'t', true, :'dc'))->>'pay_venue_id')::uuid, :'dc'::uuid, 'the venue chosen among two');
select tests.sign_out();
select is((select pay_online from public.tbl_competitions where id = :'t'), true, 'and Pay on the site on');
select tests.sign_in(:'bob');
select throws_ok(format($$ select public.tdc_set_competition_payments(%L, false) $$, :'t'),
	'Only the people running this tournament can change how it is paid.', 'a player cannot change it');
select is(public.tdc_competition_payments(:'t'), null, 'nor read it');

-- 2. The player's quote, once on the list
select tests.sign_in(:'ann');
select is(public.tdc_my_entry_payment(:'t'), null, 'not on the list: nothing to pay');
select public.tdc_enter_tournament(:'t') \gset ignored_
select public.tdc_my_entry_payment(:'t') as q \gset
select is((:'q'::jsonb)->'entry'->>'may_pay', 'true', 'interested: Pay offered');
select is(((:'q'::jsonb)->'entry'->>'short')::int, 70, 'Ann is 70 short of 100');
select is(((:'q'::jsonb)->'entry'->>'top_up_cents')::int, 7000, 'Pay R70: exactly what is missing');
select tests.sign_in(:'dan');
select public.tdc_enter_tournament(:'t') \gset ignored_
select is(((public.tdc_my_entry_payment(:'t'))->'entry'->>'top_up_credits')::int, 5, '3 short on a live account: R5 (PayFast''s minimum)');

-- 3. Pay N credits
select tests.sign_in(:'bob');
select public.tdc_enter_tournament(:'t') \gset ignored_
select is((public.tdc_pay_with_credits('entry', (select id from public.tbl_tournament_entrants where tournament_id = :'t' and player_id = :'pbob')))->>'words',
	'Entry to Pay Cup paid: 100 credits. You are in.', 'Bob pays from his credits and is in');
select tests.sign_out();
select ok((select status = 'confirmed' and paid_at is not null and paid_ledger_id is not null from public.tbl_entries
	where competition_id = :'t' and entity_id = private.tdc_side_entity_of(:'pbob')), 'paid on the site, confirmed');
select is(private.tdc_credit_balance(:'dc', :'pbob'), 150, 'his balance less the fee');
select tests.sign_in(:'bob');
select throws_ok(format($$ select public.tdc_start_online_payment('entry', %L) $$,
	(select id from public.tbl_tournament_entrants where tournament_id = :'t' and player_id = :'pbob')),
	'Already paid.', 'nothing more to pay');

select tests.sign_in(:'dee');
select public.tdc_set_competition_payments(:'t', false) \gset ignored_
select tests.sign_in(:'cat');
select public.tdc_enter_tournament(:'t') \gset ignored_
select (select id from public.tbl_tournament_entrants where tournament_id = :'t' and player_id = :'pcat') as cat_entry \gset
select throws_ok(format($$ select public.tdc_pay_with_credits('entry', %L) $$, :'cat_entry'),
	'Paying on the site is off for this tournament. Pay whoever runs it.', 'Pay on the site off: refused');
select tests.sign_in(:'dee');
select public.tdc_set_competition_payments(:'t', true) \gset ignored_

-- 4. Pay R…: top-ups for Ann, Eve and Fay while one place is free
select tests.sign_in(:'ann');
select (select id from public.tbl_tournament_entrants where tournament_id = :'t' and player_id = :'pann') as ann_entry \gset
select public.tdc_start_online_payment('entry', :'ann_entry') as ann_top \gset
select is(((:'ann_top'::jsonb)->>'credits')::int, 70, 'a top-up of 70 credits');
select is((:'ann_top'::jsonb)->'for'->>'kind', 'entry', 'for her entry');
select is((public.tdc_start_online_payment('entry', :'ann_entry'))->>'id', (:'ann_top'::jsonb)->>'id', 'a second tap gives the same request back');
select tests.sign_in(:'bob');
select throws_ok(format($$ select public.tdc_start_online_payment('entry', %L) $$, :'cat_entry'),
	'TDC (Error): that entry isn''t yours to pay.', 'nobody pays another''s entry');
select tests.sign_in(:'eve');
select public.tdc_enter_tournament(:'t') \gset ignored_
select (select id from public.tbl_tournament_entrants where tournament_id = :'t' and player_id = :'peve') as eve_entry \gset
select (public.tdc_start_online_payment('entry', :'eve_entry'))->>'id' as eve_top \gset
select tests.sign_in(:'fay');
select public.tdc_enter_tournament(:'t') \gset ignored_
select (select id from public.tbl_tournament_entrants where tournament_id = :'t' and player_id = :'pfay') as fay_entry \gset
select (public.tdc_start_online_payment('entry', :'fay_entry'))->>'id' as fay_top \gset

-- 5. PayFast's notice lands Ann's: the entry paid in the same step
select tests.sign_out();
select private.tdc_land_top_up(((:'ann_top'::jsonb)->>'id')::uuid, 'payfast', null) \gset ignored_
select ok((select status = 'confirmed' and paid_ledger_id is not null from public.tbl_entries where id = :'ann_entry'),
	'Ann''s entry paid and confirmed when her top-up landed');
select is(private.tdc_credit_balance(:'dc', :'pann'), 0, '30 + 70 in, 100 out');
select is((select for_result from public.tbl_credit_top_ups where id = ((:'ann_top'::jsonb)->>'id')::uuid), 'paid', 'the top-up says it paid');

-- 6. Full while Eve paid (Q18): paid, on Interested
select private.tdc_land_top_up(:'eve_top'::uuid, 'payfast', null) \gset ignored_
select ok((select status = 'interested' and paid_ledger_id is not null from public.tbl_entries where id = :'eve_entry'),
	'every place confirmed meanwhile: Eve is paid and stays interested');
select ok((select for_words like '%paid on Interested%' from public.tbl_credit_top_ups where id = :'eve_top'), 'and is told so');

-- 7. Withdrawn meanwhile: the credits stay
select tests.sign_in(:'fay');
select public.tdc_withdraw_from_tournament(:'t');
select tests.sign_out();
select private.tdc_land_top_up(:'fay_top'::uuid, 'payfast', null) \gset ignored_
select is((select for_result from public.tbl_credit_top_ups where id = :'fay_top'), 'kept', 'Fay withdrew: nothing paid');
select is(private.tdc_credit_balance(:'dc', :'pfay'), 100, 'and her credits stay on her balance');

-- 8. Full: no Pay for an interested player
select tests.sign_in(:'cat');
select is((public.tdc_my_entry_payment(:'t'))->'entry'->>'why_not', 'This tournament is full (2 of 2 confirmed).', 'Cat sees Full');
select throws_ok(format($$ select public.tdc_pay_with_credits('entry', %L) $$, :'cat_entry'),
	'This tournament is full (2 of 2 confirmed).', 'and cannot pay');

-- 9. Paid on the site is locked; by hand, as before
select tests.sign_in(:'dee');
select throws_ok(format($$ select public.tdc_set_entrant(%L, p_paid => false) $$, :'ann_entry'),
	'This entry was paid on the site, so it stays paid. The venue''s owner or admin can refund it to credits.', 'the director cannot untick it');
select lives_ok(format($$ select public.tdc_set_entrant(%L, p_status => 'interested', p_paid => true) $$, :'cat_entry'), 'Cat marked paid by hand');
select lives_ok(format($$ select public.tdc_set_entrant(%L, p_paid => false) $$, :'cat_entry'), 'and unticked');
select is((public.tdc_competition_payments(:'t'))->'paid_on_site' @> to_jsonb(array[:'ann_entry', :'eve_entry']), true,
	'the director''s read names the entries paid on the site');

-- 10. Money on the site keeps the entry and the tournament
select is(public.tdc_remove_entrant(:'fay_entry'), 'withdrawn', 'Fay''s entry is kept: her top-up names it');
select is(public.tdc_remove_entrant(:'cat_entry'), 'removed', 'Cat''s is removed as before');
select tests.sign_in(:'owner');
select throws_ok(format($$ select public.tdc_delete_tournament(%L) $$, :'t'),
	'Players paid on the site for this tournament, so it cannot be deleted. Cancel it instead.', 'the tournament is not deleted');

-- 11. A buy-in paid from credits
select tests.sign_in(:'dee');
select (select id from public.tbl_tournament_entrants where tournament_id = :'t' and player_id = :'pbob') as bob_entry \gset
select public.tdc_add_buy_in(:'bob_entry') as bob_buy \gset
select tests.sign_in(:'bob');
select is((public.tdc_pay_with_credits('buy_in', :'bob_buy'))->>'words', '2nd buy-in for Pay Cup paid: 100 credits.', 'Bob pays his buy-in');
select tests.sign_in(:'dee');
select throws_ok(format($$ select public.tdc_set_buy_in_paid(%L, false) $$, :'bob_buy'),
	'This buy-in was paid on the site, so it stays paid. The venue''s owner or admin can refund it to credits.', 'its Paid is locked');
select throws_ok(format($$ select public.tdc_remove_buy_in(%L) $$, :'bob_buy'),
	'This buy-in was paid, or is being paid, on the site, so it stays on the record.', 'and it is not removed');

-- 12. The history names the tournament
select tests.sign_in(:'ann');
select is((select r->'competition'->>'name' from jsonb_array_elements((public.tdc_my_credit_history(:'dc'))->'rows') r where r->>'kind' = 'entry'),
	'Pay Cup', 'Ann''s history: −100 for Pay Cup');

select * from finish();
rollback;
