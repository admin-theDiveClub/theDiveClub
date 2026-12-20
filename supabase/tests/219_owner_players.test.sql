-- The owner's players page (20261220114103; UV, 20 Dec):
--
--   the reads and the writes: the site owner alone
--   everybody, with their events and who made a walk-in
--   the pairs: a walk-in beside an account or another walk-in, the names close
--     both ways round; a first name alone is not everybody with it; an ask's
--     tournament and the ask waiting
--   not the same person: the pair leaves the list, and stays gone after a merge
--   Link now: the site owner links at no venue
--   one walk-in dropped onto another: the one dropped onto is kept as it was,
--     with the other's entries and the ask waiting; never onto an account
begin;
\ir _helpers.psql
select plan(25);

select tests.create_user('Pp Site') as site \gset
select tests.create_user('Pp Dee') as dee \gset
select tests.create_user('Quillon Brask') as quill \gset
select tests.create_user('Vesk Tarrow') as vesk \gset
select tests.create_user('Brennic Oaw') as bren \gset
select tests.player_of(:'quill') as pquill \gset
select tests.player_of(:'vesk') as pvesk \gset
select tests.player_of(:'bren') as pbren \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) select id, :'site', 'owner' from public.tbl_venues where slug = 'the-dive-club';

-- Walk-ins: three entered in the site owner's tournament, the rest made by nobody
select tests.sign_in(:'site');
select public.tdc_create_tournament('Pp Cup', tests.rules(), p_max_entrants => 16) as t \gset
select player_id as wquill from public.tdc_add_walk_in_entrants(:'t', array['Quillon Brask']) \gset
select player_id as whal2 from public.tdc_add_walk_in_entrants(:'t', array['Halvard Mense']) \gset
select player_id as wbren1 from public.tdc_add_walk_in_entrants(:'t', array['Brennic Oaw']) \gset
select tests.sign_out();
insert into public.tbl_players (display_name, player_type) values ('Vesk', 'walk_in') returning id as wvesk \gset
insert into public.tbl_players (display_name, player_type) values ('Halvard Mence', 'walk_in') returning id as whal1 \gset
insert into public.tbl_players (display_name, player_type) values ('Orrin Delph', 'walk_in') returning id as wo1 \gset
insert into public.tbl_players (display_name, player_type) values ('orrin delph', 'walk_in') returning id as wo2 \gset
insert into public.tbl_players (display_name, player_type) values ('Orrin Delph', 'walk_in') returning id as wo3 \gset
insert into public.tbl_players (display_name, player_type) values ('Brennic Oaw', 'walk_in') returning id as wbren2 \gset

create or replace function tests.paired(a uuid, b uuid) returns boolean language sql security definer as $$
	select exists (select 1 from public.tdc_owner_player_pairs() where (a_id, b_id) in ((a, b), (b, a)));
$$;

-- ─── Only the site owner ───
select tests.sign_in(:'dee');
select throws_ok('select * from public.tdc_owner_players()', 'P0001', 'This page is for The Dive Club''s owner.', 'a player is not given everybody');
select throws_ok('select * from public.tdc_owner_player_pairs()', 'P0001', 'This page is for The Dive Club''s owner.', 'nor the pairs');
select throws_ok(format($$ select public.tdc_owner_not_same(%L, %L) $$, :'wo1', :'wo2'), 'P0001', 'Only The Dive Club''s owner can set a pair aside.', 'nor sets one aside');
select throws_ok(format($$ select public.tdc_owner_join_walk_ins(%L, %L) $$, :'wo2', :'wo1'), 'P0001', 'Only The Dive Club''s owner can join two walk-ins.', 'nor joins two walk-ins');
select throws_like(format($$ select public.tdc_staff_link_account(null, %L, %L) $$, :'wvesk', :'pvesk'), 'Only an owner or admin of this venue%', 'nor links with no venue');
select ok(not has_function_privilege('anon', 'public.tdc_owner_players()', 'execute'), 'nobody signed out');

-- ─── Everybody ───
select tests.sign_in(:'site');
select is((select events || ' / ' || made_by from public.tdc_owner_players() where id = :'wquill'), '1 / Pp Site', 'a walk-in: its event, and who made it');
select is((select has_account::text || ' / ' || events from public.tdc_owner_players() where id = :'pquill'), 'true / 0', 'an account, in nothing yet');

-- ─── The pairs ───
select ok(tests.paired(:'wquill', :'pquill'), 'a walk-in and an account of the same name');
select is((select ask_event from public.tdc_owner_player_pairs() where a_id = :'wquill' and b_id = :'pquill'), 'Pp Cup', 'an ask would name the walk-in''s tournament');
select ok(not tests.paired(:'wvesk', :'pvesk'), 'a first name alone is not everybody with it');
select ok(tests.paired(:'wo1', :'wo2'), 'two walk-ins, written alike');
select ok(tests.paired(:'whal1', :'whal2'), 'and a letter out');

select public.tdc_ask_to_connect(:'t', :'wbren1', :'pbren');
select isnt((select asked_at from public.tdc_owner_player_pairs() where a_id = :'wbren1' and b_id = :'pbren'), null, 'an ask waiting says so');

-- ─── Not the same person ───
select public.tdc_owner_not_same(:'wo2', :'wo1');
select ok(not tests.paired(:'wo1', :'wo2'), 'set aside, the pair is gone');
select lives_ok(format($$ select public.tdc_owner_not_same(%L, %L) $$, :'wo1', :'wo2'), 'and setting it aside again is no error');

-- ─── Link now ───
select lives_ok(format($$ select public.tdc_staff_link_account(null, %L, %L) $$, :'wquill', :'pquill'), 'the site owner links at no venue');
select is((select user_id from public.tbl_players where id = :'wquill'), :'quill'::uuid, 'the walk-in is Quillon''s account now');

-- ─── One walk-in dropped onto another ───
select lives_ok(format($$ select public.tdc_owner_join_walk_ins(%L, %L) $$, :'whal2', :'whal1'), 'Halvard Mense dropped onto Halvard Mence');
select is((select display_name || ' / ' || player_type || ' / ' || (user_id is null)::text from public.tbl_players where id = :'whal1'),
	'Halvard Mence / walk_in / true', 'the one dropped onto is kept as it was: its name, a walk-in, no account');
select ok(not exists (select 1 from public.tbl_players where id = :'whal2')
	and exists (select 1 from public.tbl_tournament_entrants where tournament_id = :'t' and player_id = :'whal1'),
	'the other is gone, and its entry is the kept one''s');

select public.tdc_owner_join_walk_ins(:'wo2', :'wo3');
select tests.sign_out();
select is((select count(*)::integer from public.tbl_player_not_same where player_a = least(:'wo1'::uuid, :'wo3'::uuid) and player_b = greatest(:'wo1'::uuid, :'wo3'::uuid)), 1,
	'a pair set aside moves to the kept record');
select tests.sign_in(:'site');
select ok(not tests.paired(:'wo1', :'wo3'), 'so it does not come back');

select public.tdc_owner_join_walk_ins(:'wbren1', :'wbren2');
select tests.sign_out();
select is((select account_player_id from public.tbl_player_connect_requests where walk_in_player_id = :'wbren2'), :'pbren'::uuid, 'the ask waiting is about the kept record now');
select tests.sign_in(:'site');

select throws_ok(format($$ select public.tdc_owner_join_walk_ins(%L, %L) $$, :'wvesk', :'pvesk'), 'P0001',
	'Vesk Tarrow has an account: that is Link now, not joining two walk-ins.', 'never dropped onto an account here');

select * from finish();
rollback;
