-- PayFast's notice (migration 20261210135623_payment_notices; Payments Stage 1, step 2; docs/systems/payments.md).
--
--   only the service key saves and decides a notice, and nobody else reads one
--   a notice is saved first, as it came (body, fields, the addresses it came from), its amounts in
--   cents, the request and account its reference names
--   decided once: all checks passed and COMPLETE lands the request through the one lander; the
--   same PayFast payment again is a repeat and lands nothing; a second PayFast payment for a
--   request already paid is "paid twice", lands nothing and tells the site owner; a failed check
--   lands nothing and tells the site owner, the database checking the amount itself too;
--   CANCELLED lands nothing and tells nobody; a reference that is no request of ours (or one paid
--   at the club) lands nothing, and tells the site owner only when it came from PayFast's
--   addresses; the edge function's own fault is "error" and tells the site owner
--   a decided notice is never changed or deleted; one PayFast payment lands once (the index)
--   money arriving after the request's 24 hours still lands
begin;
\ir _helpers.psql
select plan(42);

select tests.create_user('Notice Site') as site \gset
select tests.create_user('Notice Ann') as ann \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'site') as psite \gset

select id as dc from public.tbl_venues where slug = 'the-dive-club' \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'dc', :'site', 'owner');
select id as acct from public.tbl_payment_connections where venue_id = :'dc' and is_default \gset
select set_config('t.acct', :'acct', false) \gset ignored_

-- The Dive Club's account, live, so Ann may pay online
update public.tbl_payment_connections set state = 'not_connected', checked_at = null where id = :'acct';
select tests.sign_in(:'site');
select public.tdc_save_payment_account(:'acct', null, 'The Dive Club', 'live', '10000100', '46f0cd694581a', false) \gset ignored_
select public.tdc_set_payment_passphrase(:'acct', 'stand-in-passphrase') \gset ignored_
select tests.sign_out();
update public.tbl_payment_connections set checked_at = now(), state = 'live' where id = :'acct';
update public.tbl_credit_prices set cents_per_credit = 100 where venue_id = :'dc';

select tests.sign_in(:'ann');
select (public.tdc_start_online_top_up(:'dc', 70))->>'id' as t1 \gset
select (public.tdc_start_online_top_up(:'dc', 50))->>'id' as t2 \gset
select (public.tdc_start_online_top_up(:'dc', 30))->>'id' as t3 \gset
select (public.tdc_start_top_up(:'dc', 20))->>'id' as club \gset
select tests.sign_out();

-- A notice's fields as PayFast sends them (a stand-in payer)
create function pg_temp.notice(p_ref text, p_pf text, p_status text, p_gross text)
returns jsonb language sql as $$
	select jsonb_build_object('m_payment_id', p_ref, 'pf_payment_id', p_pf, 'payment_status', p_status,
		'item_name', 'credits - The Dive Club', 'item_description', '', 'amount_gross', p_gross, 'amount_fee', '-1.61',
		'amount_net', '68.39', 'name_first', 'Test', 'name_last', 'Payer', 'email_address', 'payer@example.com',
		'merchant_id', '10000100', 'signature', 'stand-in');
$$;
select pg_temp.notice(:'t1', '1001', 'COMPLETE', '70.00') as f1 \gset
select pg_temp.notice(:'t1', '1002', 'COMPLETE', '70.00') as f1b \gset
select pg_temp.notice(:'t2', '2001', 'COMPLETE', '50.00') as f2 \gset
select pg_temp.notice(:'t2', '2002', 'COMPLETE', '1.00') as f2cheap \gset
select pg_temp.notice(:'t2', '2003', 'CANCELLED', '50.00') as f2no \gset
select pg_temp.notice(:'t2', '2004', 'COMPLETE', '50.00') as f2ok \gset
select pg_temp.notice(:'t3', '3001', 'COMPLETE', '30.00') as f3 \gset
select pg_temp.notice('9f9f9f9f-0000-4000-8000-000000000000', '9001', 'COMPLETE', '70.00') as fx \gset
select pg_temp.notice(:'club', '9002', 'COMPLETE', '20.00') as fclub \gset
select pg_temp.notice('not-a-reference', '9003', 'COMPLETE', '70.00') as fjunk \gset
select '{"signature": true, "merchant": true, "source": true, "amount": true, "validate": true}' as ok_checks \gset
select '{"cf-connecting-ip": "197.97.145.150", "x-forwarded-for": "197.97.145.150, 10.0.0.1"}' as src \gset

-- 1. The service key alone
select tests.sign_in_anon();
select throws_ok(format($$ select public.tdc_payment_notice_save('payfast', 'x', %L, '{}') $$, :'f1'), '42501', null,
	'signed out, a notice cannot be saved');
select tests.sign_in(:'site');
select throws_ok(format($$ select public.tdc_payment_notice_save('payfast', 'x', %L, '{}') $$, :'f1'), '42501', null,
	'nor by the site owner from a page');
select throws_ok($$ select public.tdc_payment_notice_decide(gen_random_uuid(), '{}') $$, '42501', null, 'nor decided');
select throws_ok($$ select count(*) from public.tbl_payment_events $$, '42501', null, 'nor read');
select tests.sign_out();

-- 2. Saved first, as it came
set local role service_role;
select public.tdc_payment_notice_save('payfast', 'm_payment_id=' || :'t1' || '&pf_payment_id=1001', :'f1', :'src') as s1 \gset
reset role;
select is((:'s1'::jsonb)->'top_up'->>'id', :'t1', 'saved, with the request its reference names');
select is((:'s1'::jsonb)->>'account_id', :'acct', 'and the account that request is paid into');
select ok((:'s1'::jsonb)->'top_up' @> '{"pay_cents": 7000, "status": "waiting", "online": true}', 'what the checks need: R70, waiting, online');
select (:'s1'::jsonb)->>'event_id' as e1 \gset
select results_eq(format($$ select body, fields, source, reference, provider_payment_id, payment_status,
		amount_gross_cents, amount_fee_cents, amount_net_cents, top_up_id, connection_id, outcome
	from public.tbl_payment_events where id = %L $$, :'e1'),
	format($$ values ('m_payment_id=%s&pf_payment_id=1001', %L::jsonb, %L::jsonb, %L, '1001', 'COMPLETE', 7000, -161, 6839, %L::uuid, %L::uuid, null::text) $$,
		:'t1', :'f1', :'src', :'t1', :'t1', :'acct'),
	'kept as it came: the body, its fields, the addresses, the amounts in cents, not yet decided');

-- 3. All checks passed and COMPLETE: it lands
set local role service_role;
select public.tdc_payment_notice_decide(:'e1', :'ok_checks') as d1 \gset
reset role;
select is((:'d1'::jsonb) - 'words', '{"outcome": "landed", "push": false}'::jsonb, 'all checks passed: landed, nobody pushed');
select is((:'d1'::jsonb)->>'words', '70 credits landed for Notice Ann (R70, PayFast 1001).', 'in words');
select is((select status || ' ' || paid_method from public.tbl_credit_top_ups where id = :'t1'), 'paid payfast', 'the request is paid by PayFast');
select is((select count(*)::int from public.tbl_credit_ledger where top_up_id = :'t1'), 1, 'one ledger row');
select is((select checks from public.tbl_payment_events where id = :'e1'), :'ok_checks'::jsonb, 'the checks are kept with it');

set local role service_role;
select throws_ok(format($$ select public.tdc_payment_notice_decide(%L, '{}') $$, :'e1'),
	'TDC (Error): that payment notice is already decided (landed).', 'decided once');
reset role;
select throws_ok(format($$ update public.tbl_payment_events set body = 'changed' where id = %L $$, :'e1'),
	'TDC (Error): a payment notice is kept as it came: it can''t be changed or deleted.', 'never changed');
select throws_ok(format($$ delete from public.tbl_payment_events where id = %L $$, :'e1'),
	'TDC (Error): a payment notice is kept as it came: it can''t be changed or deleted.', 'nor deleted');
select throws_ok(format($$ insert into public.tbl_payment_events (provider, body, fields, provider_payment_id, checks, outcome, outcome_words, decided_at)
	values ('payfast', 'x', '{}', '1001', '{}', 'landed', 'x', now()) $$), '23505', null, 'one PayFast payment lands once, whatever writes it');

-- 4. PayFast sends the same notice again: a repeat
set local role service_role;
select (public.tdc_payment_notice_save('payfast', 'again', :'f1', :'src'))->>'event_id' as e1r \gset
select public.tdc_payment_notice_decide(:'e1r', :'ok_checks') as d1r \gset
reset role;
select is((:'d1r'::jsonb) - 'words', '{"outcome": "repeat", "push": false}'::jsonb, 'the same notice again is a repeat');
select is((select count(*)::int from public.tbl_credit_ledger where top_up_id = :'t1'), 1, 'and lands nothing');

-- 5. A second PayFast payment for a request already paid
set local role service_role;
select (public.tdc_payment_notice_save('payfast', 'twice', :'f1b', :'src'))->>'event_id' as e1b \gset
select public.tdc_payment_notice_decide(:'e1b', :'ok_checks') as d1b \gset
reset role;
select is((:'d1b'::jsonb) - 'words', '{"outcome": "paid_twice", "push": true}'::jsonb, 'another payment for a paid request: paid twice, the site owner pushed');
select is((select count(*)::int from public.tbl_credit_ledger where top_up_id = :'t1'), 1, 'nothing more lands');
select results_eq(format($$ select category, kind, title, link from public.tbl_notifications where player_id = %L order by created_at $$, :'psite'),
	format($$ values ('admin', 'payment_paid_twice', 'Paid twice', '/venues/?v=%s') $$, :'dc'),
	'the site owner is told, with a link to the venue''s Payments');
select ok((select body from public.tbl_notifications where player_id = :'psite') ~ '^Notice Ann paid R70 again for top-up [2-9A-HJ-NP-Z]{4} \(PayFast 1002\)\. Nothing landed the second time',
	'in words: who, how much, the top-up and the payment');
select is((select count(*)::int from public.tbl_notifications where player_id = :'pann'), 0, 'the payer is not');

-- 6. A failed check lands nothing
set local role service_role;
select (public.tdc_payment_notice_save('payfast', 'forged', :'f2', '{}'))->>'event_id' as e2 \gset
select public.tdc_payment_notice_decide(:'e2', '{"signature": false, "merchant": true, "source": false, "amount": true, "validate": null}') as d2 \gset
reset role;
select is((:'d2'::jsonb) - 'words', '{"outcome": "failed", "push": true}'::jsonb, 'a failed check: failed, the site owner pushed');
select ok((:'d2'::jsonb)->>'words' ~ 'failed its checks: signature, source\. Nothing landed\.$', 'naming the checks that failed');
select is((select status from public.tbl_credit_top_ups where id = :'t2'), 'waiting', 'the request still waits');

set local role service_role;
select (public.tdc_payment_notice_save('payfast', 'cheap', :'f2cheap', :'src'))->>'event_id' as e2c \gset
select public.tdc_payment_notice_decide(:'e2c', :'ok_checks') as d2c \gset
reset role;
select is((:'d2c'::jsonb)->>'outcome', 'failed', 'R1 for an R50 request fails, though the edge function passed it: the database checks the amount too');
select ok((:'d2c'::jsonb)->>'words' ~ 'failed its checks: amount\.', 'saying so');

-- 7. Cancelled at PayFast: nothing to land, nobody told
select count(*) as told_before from public.tbl_notifications where player_id = :'psite' \gset
set local role service_role;
select (public.tdc_payment_notice_save('payfast', 'cancelled', :'f2no', :'src'))->>'event_id' as e2n \gset
select public.tdc_payment_notice_decide(:'e2n', :'ok_checks') as d2n \gset
reset role;
select is((:'d2n'::jsonb) - 'words', '{"outcome": "not_paid", "push": false}'::jsonb, 'CANCELLED: not paid, nobody pushed');
select is((select count(*) from public.tbl_notifications where player_id = :'psite'), :'told_before'::bigint, 'and no notification');

-- …and the real payment after all that still lands
set local role service_role;
select (public.tdc_payment_notice_save('payfast', 'good', :'f2ok', :'src'))->>'event_id' as e2o \gset
select public.tdc_payment_notice_decide(:'e2o', :'ok_checks')->>'outcome' as d2o \gset
reset role;
select is(:'d2o'::text, 'landed', 'the real payment after a forged, a short and a cancelled notice still lands');

-- 8. A reference that is no request of ours
select count(*) as told_before from public.tbl_notifications where player_id = :'psite' \gset
set local role service_role;
select public.tdc_payment_notice_save('payfast', 'stranger', :'fx', '{}') as sx \gset
select public.tdc_payment_notice_decide(((:'sx'::jsonb)->>'event_id')::uuid, '{"source": false}') as dx \gset
select (public.tdc_payment_notice_save('payfast', 'junk', :'fjunk', '{}'))->>'event_id' as ej \gset
select public.tdc_payment_notice_decide(:'ej', '{"source": true}') as dj \gset
select (public.tdc_payment_notice_save('payfast', 'club', :'fclub', :'src'))->>'event_id' as ec \gset
select public.tdc_payment_notice_decide(:'ec', '{"source": true}') as dc2 \gset
reset role;
select is((:'sx'::jsonb) - 'event_id', '{"top_up": null, "account_id": null}'::jsonb, 'a reference that is no request: saved, with no request and no account');
select is((:'dx'::jsonb) - 'words', '{"outcome": "unknown", "push": false}'::jsonb, 'unknown; from elsewhere, nobody pushed');
select is((:'dj'::jsonb) - 'words', '{"outcome": "unknown", "push": true}'::jsonb, 'from PayFast''s addresses, the site owner is pushed');
select ok((:'dc2'::jsonb)->>'outcome' = 'unknown' and (:'dc2'::jsonb)->>'words' ~ 'which is paid at the club, not online',
	'a request paid at the club is not landed by a notice either');
select is((select count(*) from public.tbl_notifications where player_id = :'psite'), :'told_before'::bigint + 2, 'two notifications');

-- 9. The edge function's own fault
set local role service_role;
select (public.tdc_payment_notice_save('payfast', 'unchecked', :'f3', :'src'))->>'event_id' as e3 \gset
select public.tdc_payment_notice_decide(:'e3', '{}', 'PayFast''s validate did not answer') as d3 \gset
reset role;
select is((:'d3'::jsonb) - 'words', '{"outcome": "error", "push": true}'::jsonb, 'could not be checked: error, the site owner pushed');
select is((:'d3'::jsonb)->>'words', 'A PayFast notice could not be checked: PayFast''s validate did not answer. Nothing landed; PayFast sends it again.', 'in words');
select is((select status from public.tbl_credit_top_ups where id = :'t3'), 'waiting', 'nothing landed');

-- 10. Money arriving after the request's 24 hours still lands
select set_config('tdc.top_up_write', 'on', true) \gset ignored_
update public.tbl_credit_top_ups set expires_at = now() - interval '1 hour' where id = :'t3';
select set_config('tdc.top_up_write', 'off', true) \gset ignored_
set local role service_role;
select (public.tdc_payment_notice_save('payfast', 'late', :'f3', :'src'))->>'event_id' as e3l \gset
select public.tdc_payment_notice_decide(:'e3l', :'ok_checks')->>'outcome' as d3l \gset
reset role;
select is(:'d3l'::text, 'landed', 'PayFast''s resend, after the request''s 24 hours, lands');

-- 11. Amounts as PayFast writes them
select results_eq($$ select private.tdc_rand_cents(x) from unnest(array['70.00', '-1.61', '70', '70.5', ' 5.00 ', 'abc', '1.234', '']) x $$,
	$$ values (7000), (-161), (7000), (7050), (500), (null::integer), (null), (null) $$, 'amounts read as cents, anything else as nothing');

select * from finish();
rollback;
