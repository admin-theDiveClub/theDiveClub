-- The entry fee in cash or credits (migration 20261215120000_entry_fee_in_cash; docs/design/payments.md §6).
--   cash for everyone to start with; the amount and its currency in the view and the signed-out snapshot
--   credits only where a venue it is played at sells them; a fee written in credits is in credits
--   credits to cash: what was paid on the site goes back, and the player is told why
--   only whoever runs it; whole, 0 or more; a currency one of our venues uses; the next of a series keeps it
begin;
\ir _helpers.psql
select plan(26);

select tests.create_user('Cash Owner') as owner \gset
select tests.create_user('Cash Director') as dir \gset
select tests.create_user('Cash Ann') as ann \gset
select tests.player_of(:'ann') as pann \gset
select id as dc from public.tbl_venues where slug = 'the-dive-club' \gset
select id as bb from public.tbl_venues where slug = 'basils-billiards' \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'dc', :'owner', 'owner');
select tests.sign_in(:'owner');
select public.tdc_staff_adjust_credits(:'dc', :'pann', 200, 'Test credits', 'cash-ann-200') \gset ignored_

select tests.sign_in(:'dir');
select public.tdc_create_tournament('Cash Cup', tests.rules(), p_entry_mode => 'interested', p_is_listed => true) as t \gset
select ((public.tdc_competition_view(:'t'))->'competition'->'settings') as s \gset
select is((:'s'::jsonb)->>'entry_fee_in', 'cash', 'a new tournament''s fee is in cash');
select is((:'s'::jsonb)->>'entry_fee_currency', 'ZAR', 'in rand');
select is((:'s'::jsonb)->'credit_price', 'null'::jsonb, 'no venue, so no price for a credit');

-- 1. Cash
select lives_ok(format($q$select public.tdc_set_entry_fee(%L, 'cash', 100, 'ZAR')$q$, :'t'), 'R100 in cash');
select ((public.tdc_competition_view(:'t'))->'competition'->'settings') as s \gset
select is((:'s'::jsonb)->>'entry_fee_cash', '100', 'the view says R100');
select is((:'s'::jsonb)->>'entry_fee_credits', '0', 'and no credits');
select tests.sign_out();
select set_config('role', 'anon', true) \gset ignored_
select is(((select snapshot from public.tdc_tournament_poster(:'t'))->>'entry_fee_cash'), '100', 'signed out: the snapshot has it');
select is(((public.tdc_competition_view(:'t'))->'competition'->'settings'->>'entry_fee_cash'), '100', 'and the view');
select throws_ok(format($q$select public.tdc_set_entry_fee(%L, 'cash', 5)$q$, :'t'), '42501', null, 'signed out: refused');
select tests.sign_out();

-- 2. What is refused
select tests.sign_in(:'ann');
select throws_ok(format($q$select public.tdc_set_entry_fee(%L, 'cash', 5)$q$, :'t'), 'P0001', 'Only the people running this tournament can change its entry fee.', 'a player cannot');
select tests.sign_in(:'dir');
select throws_ok(format($q$select public.tdc_set_entry_fee(%L, 'cash', -1)$q$, :'t'), 'P0001', 'The entry fee is a whole number, 0 or more.', 'not below 0');
select throws_ok(format($q$select public.tdc_set_entry_fee(%L, 'cash', 5, 'XXX')$q$, :'t'), 'P0001', 'No venue on the site uses XXX.', 'a currency no venue uses');
select throws_ok(format($q$select public.tdc_set_entry_fee(%L, 'credits', 5)$q$, :'t'), 'P0001', 'Add the venue it is played at first: players pay into its credits.', 'credits: no venue yet');
select is((select array_agg(currency) from public.tdc_currencies()), array['ZAR'], 'the currencies are our venues''');
select tests.sign_out();
insert into public.tbl_competition_venues (competition_id, venue_id, position) values (:'t', :'bb', 1);
select tests.sign_in(:'dir');
select throws_ok(format($q$select public.tdc_set_entry_fee(%L, 'credits', 5)$q$, :'t'), 'P0001', 'The venue it is played at can''t take payments on the site, so its fee is in cash.', 'credits: a club that takes none');
select tests.sign_out();
insert into public.tbl_competition_venues (competition_id, venue_id, position) values (:'t', :'dc', 2);

-- 3. Credits, paid on the site, then back to cash
select tests.sign_in(:'dir');
select lives_ok(format($q$select public.tdc_set_entry_fee(%L, 'credits', 50)$q$, :'t'), 'credits where a venue sells them');
select ((public.tdc_competition_view(:'t'))->'competition'->'settings') as s \gset
select is((:'s'::jsonb)->>'entry_fee_cash', '0', 'one side at a time');
select ok(((:'s'::jsonb)->'credit_price'->>'cents')::int > 0, 'the view has what a credit costs there');
select public.tdc_set_competition_payments(:'t', true, :'dc') \gset ignored_
select tests.sign_in(:'ann');
select public.tdc_enter_tournament(:'t') \gset ignored_
select (public.tdc_my_entry_payment(:'t'))->'entry'->>'id' as ann_entry \gset
select public.tdc_pay_with_credits('entry', :'ann_entry') \gset ignored_
select tests.sign_in(:'dir');
select public.tdc_set_entry_fee(:'t', 'cash', 1200) \gset ignored_
select tests.sign_out();
select is(private.tdc_credit_balance(:'dc', :'pann'), 200, 'moved to cash: Ann''s 50 went back');
select ok((select paid_at is null from public.tbl_entries where id = :'ann_entry'), 'and she is unpaid');
select is((select body from public.tbl_notifications where player_id = :'pann' and kind = 'entry_refunded'),
	'The entry fee is now R1,200, paid to whoever runs it. They are on your balance at The Dive Club.', 'she is told why');

-- 4. A fee written in credits by another function is in credits; the two are never both set
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_entry_fee_credits => 20) \gset ignored_
select tests.sign_out();
select is((select entry_fee_in || ' ' || entry_fee_cash || ' ' || entry_fee_credits from public.tbl_competitions where id = :'t'), 'credits 0 20', 'written in credits, so in credits');
update public.tbl_competitions set entry_fee_credits = 0, entry_fee_in = 'cash', entry_fee_cash = 80 where id = :'t';
select throws_ok(format($q$update public.tbl_competitions set entry_fee_in = 'credits' where id = %L$q$, :'t'), '23514', null, 'a cash amount is never a fee in credits');

-- 5. The next of a series keeps it
delete from public.tbl_competition_venues where competition_id = :'t';
select tests.sign_in(:'dir');
select public.tdc_set_tournament_recurring(:'t', true) \gset ignored_
select public.tdc_next_tournament(:'t') as n \gset
select is(((public.tdc_competition_view(:'n'))->'competition'->'settings'->>'entry_fee_cash'), '80', 'the next one costs R80 too');
select tests.sign_out();
select is((select country from public.tbl_venues where id = :'dc'), 'ZA', 'a venue has its country');
select is(private.tdc_money(1680, 'USD'), 'USD 1,680', 'another currency by its letters');

select * from finish();
rollback;
