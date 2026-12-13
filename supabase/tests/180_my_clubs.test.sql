-- The clubs you have a tie to (migration my_clubs, 13 Dec): owner, playing there now,
-- plays there, and nothing else.
begin;
\ir _helpers.psql
select plan(14);

select tests.create_user('Mc Owner') as owner \gset
select tests.create_user('Mc Ann') as ann \gset
select tests.create_user('Mc Ben') as ben \gset
select tests.create_user('Mc Staff') as staff \gset
select tests.player_of(:'ann') as ann_p \gset
select tests.player_of(:'ben') as ben_p \gset
insert into public.tbl_venues (name, slug) values ('Tied Club', 'tied-club') returning id as club \gset
insert into public.tbl_venues (name, slug) values ('Social Club', 'social-club') returning id as social \gset
insert into public.tbl_venues (name, slug) values ('Far Club', 'far-club') returning id as far \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values
	(:'club', :'owner', 'owner'), (:'far', :'staff', 'staff'), (:'social', :'staff', 'admin');

-- What the person signed in is told, as {club: tie}
create function pg_temp.ties() returns jsonb language sql as
	$$ select coalesce(jsonb_object_agg(v.name, t.tie), '{}') from public.tdc_my_clubs() t join public.tbl_venues v on v.id = t.venue_id $$;

select tests.sign_in(:'owner');
select is(pg_temp.ties(), '{"Tied Club": "owner"}'::jsonb, 'an owner, their own club and no other');
select public.tdc_create_tournament('Tied Night', tests.rules(), 'single_elimination', :'club') as t \gset
select tests.sign_in(:'staff');
select is(pg_temp.ties(), '{}'::jsonb, 'staff and an admin who do not play have none');
select tests.sign_in(:'ann');
select is(pg_temp.ties(), '{}'::jsonb, 'nor has a player with nothing anywhere');

-- Following a club is not playing at it
select public.tdc_set_follow_club(:'far', true);
select is(pg_temp.ties(), '{}'::jsonb, 'following a club is no tie');
select tests.sign_out();

-- A tournament: interested, confirmed, withdrawn, cancelled
insert into public.tbl_entries (competition_id, entity_id, status) values (:'t', private.tdc_side_entity_of(:'ann_p'), 'interested') returning id as entry \gset
select tests.sign_in(:'ann');
select is(pg_temp.ties(), '{}'::jsonb, 'interested in a tournament there is not yet playing there');
select tests.sign_out();
update public.tbl_entries set status = 'confirmed' where id = :'entry';
select tests.sign_in(:'ann');
select is(pg_temp.ties(), '{"Tied Club": "plays"}'::jsonb, 'confirmed in it is');
select tests.sign_out();
update public.tbl_competitions set status = 'cancelled', status_manual = true where id = :'t';
select tests.sign_in(:'ann');
select is(pg_temp.ties(), '{}'::jsonb, 'cancelled, it counts for nothing');
select tests.sign_out();
update public.tbl_competitions set status = 'open' where id = :'t';

-- A social match at a club: not started, being played, over
select tests.sign_in(:'ann');
select public.tdc_create_match(:'ben_p', tests.rules(), null, :'social') as m \gset
select is(pg_temp.ties(), '{"Tied Club": "plays"}'::jsonb, 'a match not started is no tie');
select tests.sign_out();
update public.tbl_matches set status = 'in_progress' where id = :'m';
select tests.sign_in(:'ann');
select is(pg_temp.ties(), '{"Tied Club": "plays", "Social Club": "playing"}'::jsonb, 'being played, you are playing there');
select tests.sign_in(:'ben');
select is(pg_temp.ties(), '{"Social Club": "playing"}'::jsonb, 'and so is the other player');
select tests.sign_out();

-- A draw's match takes the tournament's club, over "plays"
select tests.sign_in(:'ann');
select public.tdc_create_match(:'ben_p', tests.rules()) as td \gset
select tests.sign_out();
select tests.put_on_draw(:'t', 1, :'td');
update public.tbl_matches set status = 'in_progress' where id = :'td';
update public.tbl_matches set status = 'complete' where id = :'m';
select tests.sign_in(:'ann');
select is(pg_temp.ties(), '{"Tied Club": "playing", "Social Club": "plays"}'::jsonb,
	'a tournament match being played is at its club; the one over, you play there');
select tests.sign_out();

-- Owning outranks both
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'club', :'ann', 'owner');
select tests.sign_in(:'ann');
select is(pg_temp.ties() ->> 'Tied Club', 'owner', 'an owner playing there is its owner');

select tests.sign_in(:'owner');
select is(pg_temp.ties(), '{"Tied Club": "owner"}'::jsonb, 'nobody is told of anybody else''s');

select tests.sign_in_anon();
select throws_ok($$ select * from public.tdc_my_clubs() $$, '42501', null, 'signed out, it is not to be asked');
select tests.sign_out();

select * from finish();
rollback;
