-- Adding an identifier to your own account (migration 20261208150518, audit
-- B5): one answer whoever holds it (null, nothing added, nothing said of whose
-- it is), and five refusals in an hour, then none until the hour has passed.
begin;
\ir _helpers.psql
select plan(19);

select tests.create_user('Ident Ann') as ann \gset
select tests.create_user('Ident Bob') as bob \gset
select tests.player_of(:'ann') as pann \gset

select tests.sign_in(:'bob');
select isnt(public.tdc_add_my_identifier('email', 'held@ident.example'), null, 'Bob adds an address: its id comes back');

select tests.sign_in(:'ann');
select isnt(public.tdc_add_my_identifier('email', 'Mine@Ident.example'), null, 'Ann adds her own');

-- 1. One answer
select is(public.tdc_add_my_identifier('email', 'held@ident.example'), null,
	'somebody else''s address: nothing comes back, and nothing is said');
select is(public.tdc_add_my_identifier('email', 'mine@ident.example'), null,
	'her own again: the same answer');
select throws_like($$ select public.tdc_add_my_identifier('email', 'not an address') $$,
	'That doesn''t look like a valid email address%',
	'one written wrongly is refused for its form, as before');
select tests.sign_out();

select is((select count(*)::integer from public.tbl_player_identifiers where player_id = :'pann'), 1,
	'Ann holds the one she added and nothing else');
select is((select count(*)::integer from public.tbl_identifier_attempts where user_id = :'ann'), 2,
	'the two refusals are counted; the wrongly written one is not');
select is((select count(*)::integer from public.tbl_identifier_attempts where user_id = :'bob'), 0,
	'Bob, refused nothing, has none');

-- 2. The rate limit
select tests.sign_in(:'ann');
select is(public.tdc_add_my_identifier('email', 'held@ident.example'), null, 'a third refusal');
select is(public.tdc_add_my_identifier('email', 'held@ident.example'), null, 'a fourth');
select is(public.tdc_add_my_identifier('email', 'held@ident.example'), null, 'a fifth');
select throws_ok($$ select public.tdc_add_my_identifier('email', 'held@ident.example') $$,
	'Too many tries. Please wait an hour and try again, or speak to staff.',
	'after five in an hour, no more');
select throws_ok($$ select public.tdc_add_my_identifier('email', 'fresh@ident.example') $$,
	'Too many tries. Please wait an hour and try again, or speak to staff.',
	'not even one that would have been added');

select tests.sign_in(:'bob');
select isnt(public.tdc_add_my_identifier('email', 'bob-two@ident.example'), null, 'Ann''s limit is hers alone: Bob adds another');
select tests.sign_out();

update public.tbl_identifier_attempts set attempted_at = attempted_at - interval '61 minutes' where user_id = :'ann';
select tests.sign_in(:'ann');
select isnt(public.tdc_add_my_identifier('email', 'fresh@ident.example'), null, 'an hour on, Ann may add again');
select tests.sign_out();

update public.tbl_identifier_attempts set attempted_at = attempted_at - interval '2 days' where user_id = :'ann';
select tests.sign_in(:'ann');
select is(public.tdc_add_my_identifier('email', 'held@ident.example'), null, 'a refusal days later');
select tests.sign_out();
select is((select count(*)::integer from public.tbl_identifier_attempts where user_id = :'ann'), 1,
	'the tries older than a day are gone, the new one kept');

-- 3. The count is nobody's to read or write
select tests.sign_in(:'ann');
select throws_ok('select count(*) from public.tbl_identifier_attempts', '42501', null, 'an account cannot read the tries');
select tests.sign_in_anon();
select throws_ok('select count(*) from public.tbl_identifier_attempts', '42501', null, 'nor can a visitor');
select tests.sign_out();

select * from finish();
rollback;
