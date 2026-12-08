-- Linking a walk-in record to an account (migration 20261208150342, audit
-- B4): an owner or admin of the venue, never plain staff, and only a record
-- tied to that venue: made by its staff, entered in a competition held there,
-- played there or holding credits there.
begin;
\ir _helpers.psql
select plan(16);

select tests.create_user('Tie Owner A') as owner_a \gset
select tests.create_user('Tie Admin A') as admin_a \gset
select tests.create_user('Tie Staff A') as staff_a \gset
select tests.create_user('Tie Owner B') as owner_b \gset
select tests.create_user('Tie Dee') as dee \gset
select tests.create_user('Tie Sam') as sam \gset
select tests.create_user('Tie Ken') as ken \gset
select tests.create_user('Tie Lee') as lee \gset
select tests.player_of(:'sam') as psam \gset
select tests.player_of(:'ken') as pken \gset
select tests.player_of(:'lee') as plee \gset
select tests.player_of(:'owner_a') as powner_a \gset

insert into public.tbl_venues (name, slug) values ('Tie Venue A', 'tie-venue-a') returning id as venue_a \gset
insert into public.tbl_venues (name, slug) values ('Tie Venue B', 'tie-venue-b') returning id as venue_b \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values
	(:'venue_a', :'owner_a', 'owner'), (:'venue_a', :'admin_a', 'admin'), (:'venue_a', :'staff_a', 'staff'),
	(:'venue_b', :'owner_b', 'owner');

-- Two walk-ins made at venue A by its staff
select tests.sign_in(:'staff_a');
select public.tdc_create_walk_in(:'venue_a', 'Sam Walk-in') as wsam \gset
select public.tdc_create_walk_in(:'venue_a', 'Ken Walk-in') as wken \gset

-- 1. Who may link
select throws_ok(
	format($$ select public.tdc_staff_link_account(%L, %L, %L) $$, :'venue_a', :'wsam', :'psam'),
	'Only an owner or admin of this venue can link a walk-in record to an account.',
	'plain staff cannot link, at their own venue');
select tests.sign_in(:'owner_b');
select throws_ok(
	format($$ select public.tdc_staff_link_account(%L, %L, %L) $$, :'venue_a', :'wsam', :'psam'),
	'Only an owner or admin of this venue can link a walk-in record to an account.',
	'another venue''s owner cannot link in this venue''s name');

-- 2. Whose record
select throws_like(
	format($$ select public.tdc_staff_link_account(%L, %L, %L) $$, :'venue_b', :'wsam', :'psam'),
	'That walk-in record is not from this venue%',
	'an owner cannot link a record another venue made, which has done nothing at theirs');
select tests.sign_out();
select is((select count(*)::integer from public.tbl_players where id in (:'wsam', :'psam')), 2,
	'refused, both records are as they were');

select tests.sign_in(:'admin_a');
select lives_ok(
	format($$ select public.tdc_staff_link_account(%L, %L, %L) $$, :'venue_a', :'wsam', :'psam'),
	'an admin links a record their venue''s staff made');
select tests.sign_in(:'owner_a');
select lives_ok(
	format($$ select public.tdc_staff_link_account(%L, %L, %L) $$, :'venue_a', :'wken', :'pken'),
	'and so does an owner');
select throws_ok(
	format($$ select public.tdc_staff_link_account(%L, %L, %L) $$, :'venue_a', :'wken', :'powner_a'),
	'You can''t link a record to your own account. Please ask another staff member.',
	'never to their own account, as before');
select tests.sign_out();
select is((select user_id from public.tbl_players where id = :'wsam'), :'sam'::uuid, 'the walk-in record is Sam''s account now');
select is((select count(*)::integer from public.tbl_players where id in (:'psam', :'pken')), 0, 'and the signup records are gone');

-- 3. What ties a record to a venue. A director who is on no venue's staff
--    adds a walk-in to a tournament: tied nowhere until the tournament has a venue.
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Tie Comp', tests.rules(), p_max_entrants => 4) as t \gset
select player_id as wlee from public.tdc_add_walk_in_entrants(:'t', array['Lee Walk-in']) \gset
select tests.sign_out();
select ok(not private.tdc_walk_in_at_venue(:'wlee', :'venue_a') and not private.tdc_walk_in_at_venue(:'wlee', :'venue_b'),
	'a record made by a director, in a tournament with no venue, is tied to neither');
select is(private.tdc_walk_in_at_venue(null, :'venue_a'), false, 'nobody is false, never null');

update public.tbl_competitions set venue_id = :'venue_b' where id = :'t';
select ok(private.tdc_walk_in_at_venue(:'wlee', :'venue_b'), 'entered in a competition held at a venue: tied to it');
select ok(not private.tdc_walk_in_at_venue(:'wlee', :'venue_a'), 'and to no other');

select tests.sign_in(:'owner_a');
select throws_like(
	format($$ select public.tdc_staff_link_account(%L, %L, %L) $$, :'venue_a', :'wlee', :'plee'),
	'That walk-in record is not from this venue%',
	'venue A cannot link venue B''s entrant');
select tests.sign_in(:'owner_b');
select lives_ok(
	format($$ select public.tdc_staff_link_account(%L, %L, %L) $$, :'venue_b', :'wlee', :'plee'),
	'venue B can');
select tests.sign_out();

-- 4. The helper is not callable through the API
select ok(not has_function_privilege('authenticated', 'private.tdc_walk_in_at_venue(uuid, uuid)', 'execute')
	and not has_function_privilege('anon', 'private.tdc_walk_in_at_venue(uuid, uuid)', 'execute'),
	'the tie is not a function anybody signed in can call');

select * from finish();
rollback;
