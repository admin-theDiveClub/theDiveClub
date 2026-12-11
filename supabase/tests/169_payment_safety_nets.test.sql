-- The safety nets (migration 20261211062530_payment_safety_nets; Payments Stage 1, step 3;
-- docs/systems/payments.md).
--
--   Check: only the service key marks an account checked (the payments function, once PayFast's API
--   accepted the details); details saved while Check ran are not marked; Live is then allowed
begin;
\ir _helpers.psql
select plan(8);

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

select * from finish();
rollback;
