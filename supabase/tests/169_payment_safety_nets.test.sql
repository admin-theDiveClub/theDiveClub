-- The safety nets (migration 20261211062530_payment_safety_nets; Payments Stage 1, step 3;
-- docs/systems/payments.md).
--
--   Check: only the service key marks an account checked (the payments function, once PayFast's API
--   accepted the details); details saved while Check ran are not marked; Live is then allowed
--   the notices on the card: every notice that told the site owner something, the last 30 days;
--   one with no account on the account whose merchant ID it names; only to managers
begin;
\ir _helpers.psql
select plan(16);

select tests.create_user('Nets Site') as site \gset
select tests.create_user('Nets Ann') as ann \gset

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

select * from finish();
rollback;
