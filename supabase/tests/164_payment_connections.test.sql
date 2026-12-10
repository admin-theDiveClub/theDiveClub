-- A venue's payment accounts (migration 20261210122346_payment_connections; Payments Stage 1,
-- step 1; docs/systems/payments.md).
--
--   The Dive Club starts with one account, its default, not connected
--   only the site owner may read and change them: The Dive Club's admin and staff, and a player,
--     are told may_manage false with no accounts, and refused every write; anybody signed out cannot ask
--   the passphrase goes into Vault: never in what the card reads, encrypted where it is kept, read
--     back only by the service key's function, which a signed-in caller cannot call
--   the states: Testing and Paused need all three details; Live needs a passed Check
--   new details or a new passphrase clear the Check and take a live account back to Testing
--   a venue has one default: a second account made the default takes it over; the first is the default
begin;
\ir _helpers.psql
select plan(36);

select tests.create_user('Pay Site') as site \gset
select tests.create_user('Pay Admin') as admin \gset
select tests.create_user('Pay Staff') as staff \gset
select tests.create_user('Pay Player') as player \gset

select id as dc from public.tbl_venues where slug = 'the-dive-club' \gset
insert into public.tbl_venues (name, slug) values ('Pay Club', 'pay-club') returning id as club \gset

insert into public.tbl_venue_staff (venue_id, user_id, role) values
	(:'dc', :'site', 'owner'), (:'dc', :'admin', 'admin'), (:'dc', :'staff', 'staff');

select id as acct from public.tbl_payment_connections where venue_id = :'dc' \gset
-- For the calls inside $$ … $$, where psql does not fill in :'acct'
select set_config('t.acct', :'acct', false), set_config('t.dc', :'dc', false) \gset ignored_

-- 1. The Dive Club's one account
select is((select count(*)::integer from public.tbl_payment_connections where venue_id = :'dc'), 1,
	'The Dive Club starts with one account');
select ok((select is_default and state = 'not_connected' and mode = 'live' and name = 'The Dive Club'
	from public.tbl_payment_connections where id = :'acct'),
	'it is the default, Live, not connected, named The Dive Club');

-- 2. Who may
select tests.sign_in(:'site');
select is((public.tdc_payment_accounts(:'dc')->>'may_manage')::boolean, true, 'the site owner may manage The Dive Club''s accounts');
select is(jsonb_array_length(public.tdc_payment_accounts(:'dc')->'accounts'), 1, 'and reads its one account');
select is((public.tdc_payment_accounts(:'club')->>'may_manage')::boolean, true, 'and another venue''s (the site owner sets each club up)');

select tests.sign_in(:'admin');
select is(public.tdc_payment_accounts(:'dc'), '{"may_manage": false, "accounts": []}'::jsonb,
	'The Dive Club''s admin is told may_manage false, with no accounts');
select throws_like($$ select public.tdc_save_payment_account(current_setting('t.acct')::uuid, null, 'Mine', 'live', '1', 'a', false) $$,
	'Only the site owner can manage payment accounts%', 'the admin cannot change an account');
select throws_like($$ select public.tdc_set_payment_passphrase(current_setting('t.acct')::uuid, 'secret') $$,
	'Only the site owner can manage payment accounts%', 'nor its passphrase');

select tests.sign_in(:'staff');
select is((public.tdc_payment_accounts(:'dc')->>'may_manage')::boolean, false, 'staff are told may_manage false');
select throws_like($$ select public.tdc_set_payment_state(current_setting('t.acct')::uuid, 'paused') $$,
	'Only the site owner can manage payment accounts%', 'and cannot change the state');

select tests.sign_in(:'player');
select is((public.tdc_payment_accounts(:'dc')->>'may_manage')::boolean, false, 'a player is told may_manage false');
select throws_like($$ select public.tdc_save_payment_account(null, current_setting('t.dc')::uuid, 'Theirs', 'live', null, null, false) $$,
	'Only the site owner can manage payment accounts%', 'and cannot add an account');

select tests.sign_in_anon();
select throws_ok($$ select public.tdc_payment_accounts(current_setting('t.dc')::uuid) $$, '42501', null, 'somebody signed out cannot ask');

-- 3. The details
select tests.sign_in(:'site');
select is(public.tdc_save_payment_account(:'acct', null, '  The Dive Club  ', 'sandbox', '10 000 100', ' 46f0cd694581a ', false)->>'merchant_id',
	'10000100', 'the merchant ID is kept without its spaces');
select ok((select a->>'name' = 'The Dive Club' and a->>'mode' = 'sandbox' and a->>'merchant_key' = '46f0cd694581a'
	from jsonb_array_elements(public.tdc_payment_accounts(:'dc')->'accounts') a where a->>'id' = :'acct'), 'the name and key trimmed, Sandbox kept');
select throws_like($$ select public.tdc_save_payment_account(current_setting('t.acct')::uuid, null, 'X', 'live', '12a', 'k', false) $$,
	'The merchant ID is digits only%', 'a merchant ID with a letter is refused');
select throws_like($$ select public.tdc_save_payment_account(current_setting('t.acct')::uuid, null, '', 'live', '1', 'k', false) $$,
	'Please give the account a name%', 'a blank name is refused');
select throws_like($$ select public.tdc_set_payment_state(current_setting('t.acct')::uuid, 'testing') $$,
	'Fill in the merchant ID, key and passphrase first.', 'Testing without a passphrase is refused');

-- 4. The passphrase, into Vault
select is(public.tdc_set_payment_passphrase(:'acct', 'jt7NOE43FZPn')->>'passphrase_saved', 'true', 'the passphrase is saved');
select ok(not (public.tdc_payment_accounts(:'dc')::text like '%jt7NOE43FZPn%'), 'and never in what the card reads');
select throws_like($$ select public.tdc_set_payment_passphrase(current_setting('t.acct')::uuid, ' padded ') $$,
	'The passphrase has a space%', 'one with a space at an end is refused');
select throws_ok($$ select public.tdc_payments_account_secret(current_setting('t.acct')::uuid) $$, '42501', null,
	'a signed-in caller, the site owner too, cannot read it back');
select tests.sign_out();

select ok((select s.secret <> 'jt7NOE43FZPn' from vault.secrets s join public.tbl_payment_connections c on c.passphrase_secret_id = s.id where c.id = :'acct'),
	'Vault keeps it encrypted');
set local role service_role;
select is(public.tdc_payments_account_secret(:'acct')->>'passphrase', 'jt7NOE43FZPn', 'the service key''s function reads it back');
reset role;

-- 5. The states
select tests.sign_in(:'site');
select is(public.tdc_set_payment_state(:'acct', 'testing')->>'state', 'testing', 'with all three details, Testing');
select throws_like($$ select public.tdc_set_payment_state(current_setting('t.acct')::uuid, 'live') $$,
	'Check the details with PayFast first.%', 'Live without a passed Check is refused');
select tests.sign_out();
update public.tbl_payment_connections set checked_at = now() where id = :'acct';   -- as a passed Check (step 3) will

select tests.sign_in(:'site');
select is(public.tdc_set_payment_state(:'acct', 'live')->>'state', 'live', 'once checked, Live');
select is(public.tdc_save_payment_account(:'acct', null, 'The Dive Club', 'sandbox', '10000100', '46f0cd694581a', false)->>'state',
	'live', 'saving the same details keeps it Live');
select is(public.tdc_save_payment_account(:'acct', null, 'The Dive Club', 'sandbox', '10000100', 'newkey1', false)->>'state',
	'testing', 'a new key takes it back to Testing');
select is((select a->>'checked_at' from jsonb_array_elements(public.tdc_payment_accounts(:'dc')->'accounts') a where a->>'id' = :'acct'), null, 'and clears the Check');
select throws_like($$ select public.tdc_save_payment_account(current_setting('t.acct')::uuid, null, 'The Dive Club', 'sandbox', '', 'newkey1', false) $$,
	'A connected account needs its merchant ID and key.%', 'a connected account cannot lose its merchant ID');
select tests.sign_out();
update public.tbl_payment_connections set checked_at = now(), state = 'live' where id = :'acct';

select tests.sign_in(:'site');
select is(public.tdc_set_payment_passphrase(:'acct', 'another0ne')->>'state', 'testing', 'a new passphrase takes it back to Testing too');
select is(public.tdc_set_payment_state(:'acct', 'paused')->>'state', 'paused', 'Paused');

-- 6. One default a venue
select public.tdc_save_payment_account(null, :'club', 'Pay Club', 'live', null, null, false)->>'id' as c1 \gset
select is((public.tdc_payment_accounts(:'club')->'accounts'->0->>'is_default')::boolean, true, 'a venue''s first account is its default');
select public.tdc_save_payment_account(null, :'club', 'Sipho''s tournaments', 'live', null, null, true)->>'id' as c2 \gset
select public.tdc_save_payment_account(:'c1', null, 'Pay Club', 'live', null, null, false) \gset ignored_
select tests.sign_out();
select is((select array_agg(id order by id) from public.tbl_payment_connections where venue_id = :'club' and is_default), array[:'c2'::uuid],
	'a second made the default takes it over, and saving the first with Make default off leaves it there: one default');
select throws_ok(format($f$ insert into public.tbl_payment_connections (venue_id, name, is_default) values (%L, 'Third', true) $f$, :'club'),
	'23505', null, 'the database itself refuses a second default');

select * from finish();
rollback;
