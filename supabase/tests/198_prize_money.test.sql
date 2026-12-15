-- A tournament's prize money and the count of who has paid (migration 20261215130000_prize_money;
-- docs/design/payments.md §6).
--   not set to start with; kept as it was set; nothing in it: not set again; in the view for everybody
--   what is refused, and who may set it; the next of a series keeps it
--   the count: entries paid with second buy-ins, the confirmed paid, the money in and its total
begin;
\ir _helpers.psql
select plan(24);

select tests.create_user('Prize Owner') as owner \gset
select tests.create_user('Prize Director') as dir \gset
select tests.create_user('Prize Ann') as ann \gset
select tests.create_user('Prize Bob') as bob \gset
select tests.create_user('Prize Cat') as cat \gset
select tests.create_user('Prize Dan') as dan \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'bob') as pbob \gset
select tests.player_of(:'cat') as pcat \gset
select tests.player_of(:'dan') as pdan \gset
select id as dc from public.tbl_venues where slug = 'the-dive-club' \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'dc', :'owner', 'owner');
select tests.sign_in(:'owner');
select public.tdc_staff_adjust_credits(:'dc', :'pann', 200, 'Test credits', 'prize-ann-200') \gset ignored_

select tests.sign_in(:'dir');
select public.tdc_create_tournament('Prize Cup', tests.rules(), p_max_entrants => 16, p_entry_mode => 'interested', p_is_listed => true) as t \gset
select is((public.tdc_competition_view(:'t'))->'competition'->'settings'->'prize', 'null'::jsonb, 'not set to start with');
select is((public.tdc_competition_view(:'t'))->'competition'->'fee_count', '{"in": 0, "paid": 0, "total": 0, "confirmed_paid": 0}'::jsonb, 'and nobody has paid');

-- 1. The prize
select $${"percent": 80, "guaranteed": 1000, "subsidy": 400, "split": [{"places": 1, "share": 60}, {"places": 1, "share": 20}, {"places": 2, "share": 20}]}$$ as prize \gset
select lives_ok(format($q$select public.tdc_set_prize(%L, %L)$q$, :'t', :'prize'), 'set');
select tests.sign_out();
select set_config('role', 'anon', true) \gset ignored_
select is((public.tdc_competition_view(:'t'))->'competition'->'settings'->'prize', :'prize'::jsonb, 'everybody reads it, signed out too');
select throws_ok(format($q$select public.tdc_set_prize(%L, null)$q$, :'t'), '42501', null, 'signed out: not to change');
select tests.sign_out();
select tests.sign_in(:'ann');
select throws_ok(format($q$select public.tdc_set_prize(%L, null)$q$, :'t'), 'P0001', 'Only the people running this tournament can change its prize money.', 'a player cannot');
select tests.sign_in(:'dir');
select throws_ok(format($q$select public.tdc_set_prize(%L, '{"percent": 80, "guaranteed": 0, "subsidy": 0, "split": [{"places": 1, "share": 60}]}')$q$, :'t'), 'P0001', 'The places'' shares must add up to 100%.', 'shares of 60%');
select throws_ok(format($q$select public.tdc_set_prize(%L, '{"percent": 101, "guaranteed": 0, "subsidy": 0, "split": [{"places": 1, "share": 100}]}')$q$, :'t'), 'P0001', 'The prize is 0% to 100% of the entry fund.', 'more than the fund');
select throws_ok(format($q$select public.tdc_set_prize(%L, '{"percent": 80, "guaranteed": 10.5, "subsidy": 0, "split": [{"places": 1, "share": 100}]}')$q$, :'t'), 'P0001', 'The guaranteed amount is a whole number, 0 or more.', 'whole rand only');
select throws_ok(format($q$select public.tdc_set_prize(%L, '{"percent": 80, "guaranteed": 0, "subsidy": 0, "split": [{"places": 17, "share": 100}]}')$q$, :'t'), 'P0001', 'Between 1 and 16 places win.', 'up to 16 places');
select throws_ok(format($q$select public.tdc_set_prize(%L, '{"percent": 80}')$q$, :'t'), 'P0001', 'TDC (Error): the prize is not in the form it is kept in.', 'a part of one');
select throws_ok(format($q$select public.tdc_set_prize(%L, '{"percent": 80, "guaranteed": 0, "subsidy": 0, "split": [{"places": 1, "share": null}]}')$q$, :'t'), 'P0001', 'TDC (Error): the places that win are not in the form they are kept in.', 'a place with no share');
select is((public.tdc_competition_view(:'t'))->'competition'->'settings'->'prize', :'prize'::jsonb, 'none of those changed it');

-- 2. The count, R100 in cash: Ann confirmed and paid, Bob confirmed, Cat paid and only interested, Dan paid and withdrawn
select public.tdc_set_entry_fee(:'t', 'cash', 100) \gset ignored_
select public.tdc_add_entrant(:'t', :'pann', 'confirmed') as ann_e \gset
select public.tdc_add_entrant(:'t', :'pbob', 'confirmed') as bob_e \gset
select public.tdc_add_entrant(:'t', :'pcat', 'interested') as cat_e \gset
select public.tdc_add_entrant(:'t', :'pdan', 'confirmed') as dan_e \gset
select public.tdc_set_entrant(:'ann_e', p_paid => true, p_status => 'confirmed') \gset ignored_
select public.tdc_set_entrant(:'cat_e', p_paid => true, p_status => 'interested') \gset ignored_
select public.tdc_set_entrant(:'dan_e', p_paid => true, p_status => 'confirmed') \gset ignored_
select public.tdc_set_entrant(:'dan_e', p_status => 'withdrawn') \gset ignored_
select tests.sign_out();
select is(private.tdc_fee_count(:'t'), '{"in": 300, "paid": 3, "total": 400, "confirmed_paid": 1}'::jsonb, 'three paid R300; Bob''s R100 is still to come');
-- Bob buys in again, unpaid; Ann buys in again, paid
insert into public.tbl_entry_buy_ins (entry_id, paid_at) values (:'ann_e', now()), (:'bob_e', null);
select is(private.tdc_fee_count(:'t'), '{"in": 400, "paid": 4, "total": 600, "confirmed_paid": 1}'::jsonb, 'a buy-in counts in the money, not in the confirmed paid');
select tests.sign_in(:'cat');
select is((public.tdc_competition_view(:'t'))->'competition'->'fee_count'->>'paid', '4', 'a player sees how many have paid');

-- 3. Paid on the site: what was paid, of a fee raised since, until the rest is marked paid by hand
select tests.sign_out();
insert into public.tbl_competition_venues (competition_id, venue_id, position) values (:'t', :'dc', 1);
delete from public.tbl_entries where competition_id = :'t';
select tests.sign_in(:'dir');
select public.tdc_set_entry_fee(:'t', 'credits', 20) \gset ignored_
select public.tdc_set_competition_payments(:'t', true) \gset ignored_
select tests.sign_in(:'ann');
select public.tdc_enter_tournament(:'t') \gset ignored_
select (public.tdc_my_entry_payment(:'t'))->'entry'->>'id' as ann_entry \gset
select public.tdc_pay_with_credits('entry', :'ann_entry') \gset ignored_
select tests.sign_in(:'dir');
select public.tdc_set_entrant(:'ann_entry', p_status => 'confirmed') \gset ignored_
select public.tdc_set_entry_fee(:'t', 'credits', 30) \gset ignored_
select tests.sign_out();
select is(private.tdc_fee_count(:'t') - 'paid' - 'confirmed_paid', '{"in": 20, "total": 30}'::jsonb, 'paid 20 of 30');
select tests.sign_in(:'dir');
select public.tdc_set_rest_paid('entry', :'ann_entry', true) \gset ignored_
select tests.sign_out();
select is(private.tdc_fee_count(:'t') - 'paid' - 'confirmed_paid', '{"in": 30, "total": 30}'::jsonb, 'the other 10 by hand: 30 of 30');

-- 4. The next of a series keeps it; nothing in it is not set
select tests.sign_in(:'owner');
select tests.sign_out();
insert into public.tbl_competition_roles (tournament_id, competition_id, player_id, role) values (:'t', :'t', tests.player_of(:'owner'), 'director');
select tests.sign_in(:'owner');
select public.tdc_set_tournament_recurring(:'t', true) \gset ignored_
select public.tdc_next_tournament(:'t') as n \gset
select is((public.tdc_competition_view(:'n'))->'competition'->'settings'->'prize', :'prize'::jsonb, 'the next one has the same prize');
select is((public.tdc_competition_view(:'n'))->'competition'->'settings'->>'entry_fee_credits', '30', 'and the same fee');
select is((public.tdc_competition_view(:'n'))->'competition'->'fee_count'->>'paid', '0', 'with nobody paid');
select lives_ok(format($q$select public.tdc_set_prize(%L, '{"percent": 0, "guaranteed": 0, "subsidy": 0, "split": [{"places": 1, "share": 100}]}')$q$, :'t'), 'nothing in it');
select is((public.tdc_competition_view(:'t'))->'competition'->'settings'->'prize', 'null'::jsonb, 'is not set');
select lives_ok(format($q$select public.tdc_set_prize(%L, null)$q$, :'t'), 'and null takes it off');

select * from finish();
rollback;
