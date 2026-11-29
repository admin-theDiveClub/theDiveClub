-- The second buy-in (migration 20261128213415; docs/design/tournament-formats.md §8).
--
-- UV, 28 Nov: "A second buy in is into the existing tournament… We just need
-- to add it in as functionality on entrants." Whoever runs the tournament
-- records it on the entrant, with its own paid time; nobody else sees it.
begin;
\ir _helpers.psql
select plan(16);

select tests.create_user('Sbi Dee') as dee \gset
select tests.create_user('Sbi Ann') as ann \gset
select tests.create_user('Sbi Bob') as bob \gset

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Sbi Night', tests.rules()) as t \gset
select public.tdc_add_entrant(:'t', tests.player_of(:'ann')) as ea \gset
select public.tdc_add_entrant(:'t', tests.player_of(:'bob')) as eb \gset

-- Ann is knocked out and buys in again, paying at once; then a third time, unpaid.
select public.tdc_add_buy_in(:'ea', true) as b1 \gset
select public.tdc_add_buy_in(:'ea') as b2 \gset

select is((select count(*)::integer from public.tdc_tournament_buy_ins(:'t')), 2, 'two buy-ins listed');
select is((select number from public.tdc_tournament_buy_ins(:'t') where buy_in_id = :'b1'), 2, 'the first is the 2nd buy-in');
select is((select number from public.tdc_tournament_buy_ins(:'t') where buy_in_id = :'b2'), 3, 'the next the 3rd');
select isnt((select paid_at from public.tdc_tournament_buy_ins(:'t') where buy_in_id = :'b1'), null, 'paid at once has a time');
select is((select paid_at from public.tdc_tournament_buy_ins(:'t') where buy_in_id = :'b2'), null, 'unpaid has none');

-- Ticking Paid sets a time; ticking again keeps the first; unticking clears it.
select public.tdc_set_buy_in_paid(:'b2', true);
select paid_at as first_paid from public.tdc_tournament_buy_ins(:'t') where buy_in_id = :'b2' \gset
select public.tdc_set_buy_in_paid(:'b2', true);
select is((select paid_at from public.tdc_tournament_buy_ins(:'t') where buy_in_id = :'b2'), :'first_paid'::timestamptz, 'ticking again keeps the first time');
select public.tdc_set_buy_in_paid(:'b2', false);
select is((select paid_at from public.tdc_tournament_buy_ins(:'t') where buy_in_id = :'b2'), null, 'unticking clears it');

-- Removed by mistake: the 3rd goes, the 2nd stays the 2nd.
select public.tdc_remove_buy_in(:'b2');
select is((select count(*)::integer from public.tdc_tournament_buy_ins(:'t')), 1, 'removed');
select is((select number from public.tdc_tournament_buy_ins(:'t')), 2, 'the one left is still the 2nd');
select tests.sign_out();

-- Nobody else may record, tick, remove or read one.
select tests.sign_in(:'bob');
select throws_like(format('select public.tdc_add_buy_in(%L)', :'eb'), '%Only the people running%', 'a player cannot record one');
select throws_like(format('select public.tdc_set_buy_in_paid(%L, true)', :'b1'), '%Only the people running%', 'or tick one');
select throws_like(format('select public.tdc_remove_buy_in(%L)', :'b1'), '%Only the people running%', 'or remove one');
select is((select count(*)::integer from public.tdc_tournament_buy_ins(:'t')), 0, 'or read them');
select throws_like('select * from public.tbl_tournament_buy_ins', '%permission denied%', 'nor the table straight from the API');
select tests.sign_out();

-- A round robin: nobody is knocked out of it.
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Sbi Table', tests.rules(), 'round_robin') as rr \gset
select public.tdc_add_entrant(:'rr', tests.player_of(:'ann')) as er \gset
select throws_like(format('select public.tdc_add_buy_in(%L)', :'er'), '%knockout formats%', 'refused in a round robin');

-- Removing the entrant takes their buy-ins with them.
select public.tdc_remove_entrant(:'ea');
select tests.sign_out();
select is((select count(*)::integer from public.tbl_tournament_buy_ins where entrant_id = :'ea'), 0, 'an entrant removed takes their buy-ins');

select * from finish();
rollback;
