-- The safety nets (migration 20261211062530_payment_safety_nets; Payments Stage 1, step 3;
-- docs/systems/payments.md).
--
--   Check: only the service key marks an account checked (the payments function, once PayFast's API
--   accepted the details); details saved while Check ran are not marked; Live is then allowed
--   the notices on the card: every notice that told the site owner something, the last 30 days;
--   one with no account on the account whose merchant ID it names; only to managers
--   the late check: due only while an online top-up made 30 minutes to 48 hours ago waits, at most
--   once an hour; claimed once; PayFast's payments that never landed flagged once (ours, ours for the
--   wrong amount, not ours), the site owner told; Land through the one lander, once, by whoever
--   manages payments only; PayFast's notice coming afterwards is a repeat
begin;
\ir _helpers.psql
select plan(47);

select tests.create_user('Nets Site') as site \gset
select tests.create_user('Nets Ann') as ann \gset
select tests.player_of(:'site') as psite \gset
select tests.player_of(:'ann') as pann \gset

select id as dc from public.tbl_venues where slug = 'the-dive-club' \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'dc', :'site', 'owner');
select id as acct from public.tbl_payment_connections where venue_id = :'dc' and is_default \gset

select tests.sign_in(:'site');
select public.tdc_save_payment_account(:'acct', null, 'The Dive Club', 'live', '10000100', '46f0cd694581a', false) \gset ignored_
select public.tdc_set_payment_passphrase(:'acct', 'stand-in-passphrase') \gset ignored_
select public.tdc_set_payment_state(:'acct', 'testing') \gset ignored_
select (public.tdc_payment_accounts(:'dc'))->'accounts'->0->>'updated_at' as read_at \gset
select tests.sign_out();

-- ─── 1. Check ───
select tests.sign_in(:'site');
select throws_ok(format($$ select public.tdc_payment_mark_checked(%L, %L) $$, :'acct', :'read_at'), '42501', null,
	'the site owner cannot mark an account checked from a page');
select throws_ok(format($$ select public.tdc_set_payment_state(%L, 'live') $$, :'acct'), 'P0001',
	'Check the details with PayFast first. Live is offered once they pass.', 'Live is refused before Check');
select tests.sign_out();
select tests.sign_in_anon();
select throws_ok(format($$ select public.tdc_payment_mark_checked(%L, %L) $$, :'acct', :'read_at'), '42501', null,
	'nor signed out');
select tests.sign_out();

-- Details saved while PayFast was asked: the account read before is not the one now
set local role service_role;
select throws_ok(format($$ select public.tdc_payment_mark_checked(%L, %L) $$, :'acct', '2020-01-01T00:00:00Z'), 'P0001',
	'The details were changed while Check ran. Check again.', 'details saved meanwhile are not marked');
select is((select checked_at from public.tbl_payment_connections where id = :'acct'), null, 'and stay unchecked');

select ok((public.tdc_payment_mark_checked(:'acct', :'read_at'))->>'checked_at' is not null, 'the service key marks it, with the account as read');
reset role;
select is((select updated_at::text from public.tbl_payment_connections where id = :'acct'),
	(select :'read_at'::timestamptz::text), 'Check is no change to the account: updated_at stays');

select tests.sign_in(:'site');
select is((public.tdc_set_payment_state(:'acct', 'live'))->>'state', 'live', 'then Live is allowed');
select tests.sign_out();

-- ─── 2. The notices on the card ───
select tests.sign_in(:'ann');
select (public.tdc_start_online_top_up(:'dc', 70))->>'id' as t1 \gset
select (public.tdc_start_online_top_up(:'dc', 50))->>'id' as t2 \gset
select tests.sign_out();

create function pg_temp.fields(p_ref text, p_pf text, p_status text, p_gross text)
returns jsonb language sql as $$
	select jsonb_build_object('m_payment_id', p_ref, 'pf_payment_id', p_pf, 'payment_status', p_status,
		'amount_gross', p_gross, 'merchant_id', '10000100', 'signature', 'stand-in');
$$;
-- Saved and decided as the payments function does
create function pg_temp.notice(p_fields jsonb, p_checks jsonb)
returns text language sql as $$
	select public.tdc_payment_notice_decide(
		((public.tdc_payment_notice_save('payfast', 'body', p_fields, '{}'))->>'event_id')::uuid, p_checks)->>'outcome';
$$;
select '{"signature": true, "merchant": true, "source": true, "amount": true, "validate": true}' as ok_checks \gset

set local role service_role;
select pg_temp.notice(pg_temp.fields(:'t1', '5001', 'COMPLETE', '70.00'), '{"signature": false, "source": true}') as o1 \gset
select pg_temp.notice(pg_temp.fields(:'t1', '5002', 'COMPLETE', '70.00'), :'ok_checks') as o2 \gset
select pg_temp.notice(pg_temp.fields(:'t2', '5003', 'CANCELLED', '50.00'), :'ok_checks') as o3 \gset
select pg_temp.notice(pg_temp.fields('9f9f9f9f-0000-4000-8000-000000000001', '5004', 'COMPLETE', '20.00'), '{"source": true}') as o4 \gset
select pg_temp.notice(pg_temp.fields('9f9f9f9f-0000-4000-8000-000000000002', '5005', 'COMPLETE', '30.00'), '{"source": false}') as o5 \gset
reset role;
select is(:'o1' || ' ' || :'o2' || ' ' || :'o3' || ' ' || :'o4' || ' ' || :'o5', 'failed landed not_paid unknown unknown',
	'five notices: failed, landed, cancelled, unknown from PayFast, unknown from elsewhere');

-- A failed notice from 40 days ago (written straight: a notice is only ever inserted)
insert into public.tbl_payment_events (provider, body, fields, connection_id, received_at, checks, outcome, outcome_words, decided_at)
values ('payfast', 'old', '{}', :'acct', now() - interval '40 days', '{}', 'failed', 'An old one.', now() - interval '40 days');

select tests.sign_in(:'site');
select (public.tdc_payment_accounts(:'dc'))->'accounts'->0->'notices' as notices \gset
select tests.sign_out();
select is(jsonb_array_length(:'notices'::jsonb), 2, 'two on the card: the failed one and the unknown one from PayFast');
create function pg_temp.listed(p_notices jsonb, p_outcome text)
returns setof jsonb language sql as $$ select x from jsonb_array_elements(p_notices) x where x->>'outcome' = p_outcome; $$;
select is((select count(*)::int from pg_temp.listed(:'notices', 'failed')), 1, 'the failed one is listed');
select ok((select x->>'words' from pg_temp.listed(:'notices', 'failed') x) like 'A PayFast notice for Nets Ann%failed its checks: signature. Nothing landed.', 'in the database''s words');
select is((select x->>'amount_cents' from pg_temp.listed(:'notices', 'unknown') x), '2000', 'a notice with no account shows on the account whose merchant ID it names, from PayFast only');
select ok(not (:'notices'::jsonb::text like '%An old one%'), 'one older than 30 days is not listed');
select is((select count(*)::int from jsonb_array_elements(:'notices') x where x->>'outcome' in ('landed', 'not_paid')), 0, 'nor a landed or cancelled one');

select tests.sign_in(:'ann');
select is((public.tdc_payment_accounts(:'dc'))::text, '{"accounts": [], "may_manage": false}', 'a player sees no account, and no notice');
select tests.sign_out();

-- ─── 3. The late check ───
-- Ann's requests: t2 (R50, from section 2) and t3 (R70) two hours old, t4 ten minutes old, t5 two
-- days old; t1 was landed in section 2 (PayFast 5002)
select tests.sign_in(:'ann');
select (public.tdc_start_online_top_up(:'dc', 70))->>'id' as t3 \gset
select (public.tdc_start_online_top_up(:'dc', 30))->>'id' as t4 \gset
select (public.tdc_start_online_top_up(:'dc', 40))->>'id' as t5 \gset
select tests.sign_out();
select set_config('tdc.top_up_write', 'on', true) \gset ignored_
update public.tbl_credit_top_ups set created_at = now() - interval '2 hours' where id in (:'t2', :'t3');
update public.tbl_credit_top_ups set created_at = now() - interval '10 minutes' where id = :'t4';
update public.tbl_credit_top_ups set created_at = now() - interval '50 hours', expires_at = now() - interval '26 hours' where id = :'t5';
select set_config('tdc.top_up_write', 'off', true) \gset ignored_
select code as t3code from public.tbl_credit_top_ups where id = :'t3' \gset

select tests.sign_in_anon();
select throws_ok($$ select public.tdc_payment_history_due() $$, '42501', null, 'signed out, nothing is asked');
select tests.sign_out();
select tests.sign_in(:'ann');
select is(public.tdc_payment_history_due(), 1, 'signed in, a read is due: online requests made two hours ago still wait');
select throws_ok($$ select public.tdc_payment_history_claim() $$, '42501', null, 'only the service key claims it');
select throws_ok(format($$ select public.tdc_payment_history_save(%L, '[]') $$, :'acct'), '42501', null, 'or saves what PayFast has');
select tests.sign_out();

set local role service_role;
select public.tdc_payment_history_claim() as claimed \gset
select is(:'claimed'::jsonb, jsonb_build_array(jsonb_build_object('account_id', :'acct',
	'from', ((now() - interval '2 hours') at time zone 'Africa/Johannesburg')::date,
	'to', (now() at time zone 'Africa/Johannesburg')::date)), 'claimed: the account, from the oldest waiting request''s day to today');
select is(public.tdc_payment_history_claim(), '[]'::jsonb, 'once: claimed again, nothing');
reset role;
select ok((select history_read_at = now() from public.tbl_payment_connections where id = :'acct'), 'marked read now');
select tests.sign_in(:'ann');
select is(public.tdc_payment_history_due(), 0, 'and not due again within the hour');
select tests.sign_out();

-- PayFast's payments received, as the function reads them
create function pg_temp.row(p_ago interval, p_ref text, p_pf text, p_gross text)
returns jsonb language sql as $$
	select jsonb_build_object('body', 'a line', 'date', to_char((now() - p_ago) at time zone 'Africa/Johannesburg', 'YYYY-MM-DD HH24:MI:SS'),
		'party', 'Bob Walker', 'name', 'Cue chalk', 'amount_gross', p_gross, 'amount_fee', '-1.61', 'amount_net', '68.39',
		'm_payment_id', p_ref, 'pf_payment_id', p_pf);
$$;
select jsonb_build_array(
	pg_temp.row('1 hour', :'t3', '7001', '70.00'),
	pg_temp.row('1 hour', :'t1', '5002', '70.00'),
	pg_temp.row('1 hour', 'pay_now_1', '7002', '20.00'),
	pg_temp.row('1 hour', :'t2', '7003', '10.00'),
	pg_temp.row('5 minutes', :'t3', '7004', '70.00'),
	pg_temp.row('1 hour', :'t3', '', '70.00')
) as rows \gset

set local role service_role;
select is(public.tdc_payment_history_save(:'acct', :'rows'), '{"flagged": 3, "push": true}'::jsonb,
	'three flagged: ours never landed, not ours, ours for the wrong amount; not the landed one, the last 30 minutes or one without PayFast''s id');
select is(public.tdc_payment_history_save(:'acct', :'rows'), '{"flagged": 0, "push": false}'::jsonb, 'read again: nothing flagged twice');
reset role;
select is((select status from public.tbl_credit_top_ups where id = :'t3'), 'waiting', 'nothing lands by itself');
select is((select array_agg(provider_payment_id order by provider_payment_id) from public.tbl_payment_events where outcome = 'missed'),
	array['7001', '7002', '7003'], 'each a missed notice of its own');
select results_eq(format($$ select kind, title from public.tbl_notifications where player_id = %L and kind = 'payment_missed' order by title $$, :'psite'),
	$$ values ('payment_missed', 'Payment never landed'), ('payment_missed', 'Payment never landed'), ('payment_missed', 'Payment not from this site') $$,
	'the site owner is told of each');
select is((select count(*)::int from public.tbl_notifications where player_id = :'pann' and kind = 'payment_missed'), 0, 'the payer is not');
select ok((select outcome_words from public.tbl_payment_events where provider_payment_id = '7001' and outcome = 'missed')
	= format('PayFast has Nets Ann''s R70 for top-up %s (PayFast 7001), which never landed. Land it on the venue''s Payments card.', :'t3code'),
	'in words');
select ok((select outcome_words from public.tbl_payment_events where provider_payment_id = '7002')
	= 'PayFast has a payment this site didn''t start: R20 from Bob Walker for "Cue chalk" (PayFast 7002). Nothing landed.', 'not ours, in words');

select tests.sign_in(:'site');
select (public.tdc_payment_accounts(:'dc'))->'accounts'->0->'notices' as notices \gset
select tests.sign_out();
select is(:'notices'::jsonb->0->>'provider_payment_id', '7001', 'on the card, the one to land first');
select is((select array_agg(x->>'provider_payment_id' order by x->>'provider_payment_id') from jsonb_array_elements(:'notices') x where (x->>'can_land')::boolean),
	array['7001'], 'Land offered for it alone (not ours, the wrong amount: refund in PayFast)');

-- ─── 4. Land ───
select id as ev7001 from public.tbl_payment_events where provider_payment_id = '7001' and outcome = 'missed' \gset
select id as ev7002 from public.tbl_payment_events where provider_payment_id = '7002' \gset
select id as ev7003 from public.tbl_payment_events where provider_payment_id = '7003' \gset
select coalesce(sum(amount), 0)::int as before from public.tbl_credit_ledger where player_id = :'pann' \gset

select tests.sign_in(:'ann');
select throws_ok(format($$ select public.tdc_land_missed_payment(%L) $$, :'ev7001'), 'P0001',
	'Only the site owner can manage payment accounts, for now.', 'a player cannot Land');
select tests.sign_out();
select tests.sign_in_anon();
select throws_ok(format($$ select public.tdc_land_missed_payment(%L) $$, :'ev7001'), '42501', null, 'nor signed out');
select tests.sign_out();

select tests.sign_in(:'site');
select throws_ok(format($$ select public.tdc_land_missed_payment(%L) $$, :'ev7002'), 'P0001',
	'This payment was not made on this site, so there is nothing to land.', 'a payment not ours has nothing to land');
select throws_ok(format($$ select public.tdc_land_missed_payment(%L) $$, :'ev7003'), 'P0001',
	'PayFast''s amount (R10) is not the top-up''s (R50). Refund it in PayFast, or add the credits by hand.', 'the wrong amount is not landed');
select throws_ok(format($$ select public.tdc_land_missed_payment(%L) $$, :'acct'), 'P0001',
	'TDC (Error): that is not a missed payment.', 'only a missed payment');
select public.tdc_land_missed_payment(:'ev7001') as landed \gset
select tests.sign_out();
select is((select status || ' ' || paid_method || ' ' || (paid_by = :'site')::text from public.tbl_credit_top_ups where id = :'t3'),
	'paid payfast true', 'Land: the top-up paid through the one lander, the site owner as who paid it in');
select is((select coalesce(sum(amount), 0)::int from public.tbl_credit_ledger where player_id = :'pann'), :'before'::int + 70, 'and Ann''s 70 credits in');
select is((select checks from public.tbl_payment_events where provider_payment_id = '7001' and outcome = 'landed'),
	'{"history": true, "by_hand": true}'::jsonb, 'a landed notice of its own, from the history, by hand');
select is((select outcome from public.tbl_payment_events where id = :'ev7001'), 'missed', 'the missed notice is never changed');
select ok((select (x->>'landed')::boolean and not (x->>'can_land')::boolean from jsonb_array_elements(:'landed'::jsonb->'notices') x
	where x->>'provider_payment_id' = '7001' and x->>'outcome' = 'missed'), 'the card is answered with it landed, Land gone');

select tests.sign_in(:'site');
select throws_ok(format($$ select public.tdc_land_missed_payment(%L) $$, :'ev7001'), 'P0001', 'That payment has landed already.', 'Land twice: refused');
select tests.sign_out();

-- PayFast's own notice for 7001 arriving afterwards
set local role service_role;
select is(pg_temp.notice(pg_temp.fields(:'t3', '7001', 'COMPLETE', '70.00'), :'ok_checks'), 'repeat', 'PayFast''s notice afterwards is a repeat');
reset role;
select is((select coalesce(sum(amount), 0)::int from public.tbl_credit_ledger where player_id = :'pann'), :'before'::int + 70, 'nothing lands twice');

select * from finish();
rollback;
