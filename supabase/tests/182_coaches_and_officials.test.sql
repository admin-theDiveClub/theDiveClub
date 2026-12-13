-- Asking to be a coach or an official, and The Dive Club's owner's answer (UV, 13 Dec).
--
--   the owner is told once; asked again after a no, it waits again
--   only The Dive Club's owner sees the list or answers; the player is told
--   a claimed walk-in keeps the account's approval
begin;
\ir _helpers.psql
select plan(15);

select tests.create_user('Role Ann') as ann \gset
select tests.create_user('Role Own') as own \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'own') as pown \gset
-- Only this owner, whatever the seed holds
delete from public.tbl_venue_staff where venue_id = (select id from public.tbl_venues where slug = 'the-dive-club');
insert into public.tbl_venues (name, slug) select 'The Dive Club', 'the-dive-club'
where not exists (select 1 from public.tbl_venues where slug = 'the-dive-club');
insert into public.tbl_venue_staff (venue_id, user_id, role)
select id, :'own', 'owner' from public.tbl_venues where slug = 'the-dive-club';

select tests.sign_in(:'ann');
select is((select count(*) from public.tdc_my_role_requests()), 0::bigint, 'nothing asked yet');
select is(public.tdc_ask_for_role('coach'), 'waiting', 'asking waits');
select is(public.tdc_ask_for_role('coach'), 'waiting', 'asking twice is not an error');
select throws_ok($$ select public.tdc_ask_for_role('king') $$, null, null, 'no other role');
select throws_ok($$ select * from public.tdc_role_requests() $$, null, null, 'the list is not a player''s');
select throws_ok(format($$ select public.tdc_decide_role(%L, 'coach', true) $$, :'pann'), null, null, 'nor is the answer');
select tests.sign_out();
select is((select count(*) from public.tbl_notifications where player_id = :'pown' and kind = 'role_asked' and link = '/staff/officials/'),
	1::bigint, 'the owner is told once');

select tests.sign_in(:'own');
select is((select array_agg(role || ' ' || status) from public.tdc_role_requests() where player_id = :'pann'), array['coach waiting'], 'the owner sees it');
select throws_ok(format($$ select public.tdc_decide_role(%L, 'official', true) $$, :'pann'), null, null, 'nothing to answer where nothing was asked');
select public.tdc_decide_role(:'pann', 'coach', false);
select tests.sign_out();
select tests.sign_in(:'ann');
select is((select status from public.tdc_my_role_requests()), 'declined', 'declined');
select is(public.tdc_ask_for_role('coach'), 'waiting', 'and asked again');
select tests.sign_out();
select tests.sign_in(:'own');
select public.tdc_decide_role(:'pann', 'coach', true);
select public.tdc_decide_role(:'pann', 'coach', true);
select tests.sign_out();
select is((select array_agg(kind order by kind) from public.tbl_notifications where player_id = :'pann' and kind like 'role_%'),
	array['role_approved', 'role_declined'], 'the player is told of each answer once');

select tests.sign_in(:'ann');
select is(public.tdc_ask_for_role('coach'), 'approved', 'approved already: nothing to ask');
select tests.sign_out();

insert into public.tbl_players (display_name, player_type) values ('Role Walkin', 'walk_in') returning id as walkin \gset
select private.tdc_merge_players(:'walkin', :'pann', :'ann');
select is((select status from public.tbl_role_requests where player_id = :'walkin'), 'approved', 'the merge carries it');
select ok(not has_function_privilege('anon', 'public.tdc_ask_for_role(text)', 'execute')
	and not has_table_privilege('authenticated', 'public.tbl_role_requests', 'select'), 'nothing for anon, no table reads');

select * from finish();
rollback;
