-- PM9, step 1 (migration 20261211142456_pm9_status_from_function; STATUS PM9).
--   Cancelled, then set back to Automatic, the tournament reads Open while its column still says
--   cancelled: Pay is offered again (private.tdc_thing_to_pay reads private.tdc_tournament_status)
--   a second cancel refunds again: the trigger fires whenever it becomes Cancelled by hand
begin;
\ir _helpers.psql
select plan(14);

select tests.create_user('PM9 Owner') as owner \gset
select tests.create_user('PM9 Director') as dir \gset
select tests.create_user('PM9 Ann') as ann \gset
select tests.player_of(:'ann') as pann \gset

select id as dc from public.tbl_venues where slug = 'the-dive-club' \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'dc', :'owner', 'owner');

select tests.sign_in(:'owner');
select public.tdc_staff_adjust_credits(:'dc', :'pann', 200, 'Test credits', 'pm9-ann-200') \gset ignored_

-- A tournament left on Automatic (nothing set by hand)
select tests.sign_in(:'dir');
select public.tdc_create_tournament('PM9 Cup', tests.rules(), p_entry_fee_credits => 50, p_entry_mode => 'interested') as t \gset
select tests.sign_out();
insert into public.tbl_competition_venues (competition_id, venue_id, position) values (:'t', :'dc', 1);
select tests.sign_in(:'dir');
select public.tdc_set_competition_payments(:'t', true) \gset ignored_

select tests.sign_in(:'ann');
select public.tdc_enter_tournament(:'t') \gset ignored_
select (public.tdc_my_entry_payment(:'t'))->'entry'->>'id' as ann_entry \gset
select public.tdc_pay_with_credits('entry', :'ann_entry') \gset ignored_
select tests.sign_out();
select is(private.tdc_credit_balance(:'dc', :'pann'), 150, 'Ann pays her 50');

-- 1. Cancelled: refunded, and Pay refused while it is
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_status => 'cancelled');
select tests.sign_out();
select is(private.tdc_credit_balance(:'dc', :'pann'), 200, 'cancelled: Ann has her 50 back');
select tests.sign_in(:'ann');
select is((public.tdc_my_entry_payment(:'t'))->'entry'->>'why_not', 'This tournament was cancelled.', 'while cancelled, no Pay');

-- 2. Back to Automatic: it reads Open though the column still says cancelled, and Pay is offered
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_auto_status => true);
select tests.sign_out();
select is(private.tdc_tournament_status(:'t'), 'open', 'Automatic: it reads Open');
select ok((select status = 'cancelled' and not status_manual from public.tbl_competitions where id = :'t'),
	'its column still says cancelled (the case PM9 is about)');
select tests.sign_in(:'ann');
select is((public.tdc_my_entry_payment(:'t'))->'entry'->>'why_not', null, 'nothing in the way of paying');
select is((public.tdc_my_entry_payment(:'t'))->'entry'->>'may_pay', 'true', 'Pay is offered again');
select public.tdc_pay_with_credits('entry', :'ann_entry') \gset ignored_
select tests.sign_out();
select is(private.tdc_credit_balance(:'dc', :'pann'), 150, 'Ann pays again');
select ok((select paid_ledger_id is not null from public.tbl_entries where id = :'ann_entry'), 'paid on the site');

-- 3. Cancelled again (only status_manual changes): refunded again, and told again
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_status => 'cancelled');
select tests.sign_out();
select is(private.tdc_credit_balance(:'dc', :'pann'), 200, 'cancelled again: Ann has her 50 back again');
select is((select count(*)::int from public.tbl_credit_ledger where player_id = :'pann' and entry_type = 'entry_refund'
	and reason = 'Tournament cancelled'), 2, 'two refunds, one for each cancel');
select is((select count(*)::int from public.tbl_notifications where player_id = :'pann' and kind = 'entry_refunded'
	and body = 'It was cancelled. They are on your balance at The Dive Club.'), 2, 'Ann is told each time');

-- 4. Cancelled once more while already cancelled by hand: the trigger does not fire again
select tests.sign_in(:'dir');
select lives_ok(format($$ select public.tdc_update_tournament(%L, p_status => 'cancelled') $$, :'t'), 'cancelled again while cancelled');
select tests.sign_out();
select is((select count(*)::int from public.tbl_credit_ledger where player_id = :'pann' and entry_type = 'entry_refund'), 2, 'no refund more');

select * from finish();
rollback;
