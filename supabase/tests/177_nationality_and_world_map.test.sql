-- A player's nationality, a venue's map position and the home page's map (migration
-- nationality_and_world_map, 12 Dec).
--
--   a player writes their own nationality and nobody else's; two capital letters or none
--   their profile tells it
--   a club's place: set by whoever may edit the venue, two numbers in range or neither
--   tdc_world_map, signed out too: each country once, the active clubs with a place,
--     and nothing that says who
--   a walk-in's record joined to an account keeps the account's nationality
begin;
\ir _helpers.psql
select plan(22);

select tests.create_user('Wm Ann') as ann \gset
select tests.create_user('Wm Ben') as ben \gset
select tests.create_user('Wm Cat') as cat \gset
select tests.create_user('Wm Owner') as owner \gset
select id as pann from public.tbl_players where user_id = :'ann' \gset
select id as pben from public.tbl_players where user_id = :'ben' \gset
select id as pcat from public.tbl_players where user_id = :'cat' \gset
insert into public.tbl_venues (name, slug) values ('Wm Club', 'wm-club') returning id as club \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'club', :'owner', 'owner');

-- ─── The four clubs ───

select is((select count(*)::int from public.tbl_venues where latitude between -26.2 and -25.9 and longitude between 27.9 and 28.1),
	4, 'the four clubs have their place, all in Johannesburg');

-- ─── A player's own ───

select tests.sign_in_anon();
select is((public.tdc_world_map() -> 'countries'), '[]'::jsonb, 'nobody has given one: no country, not null');

select tests.sign_in(:'ann');
select lives_ok(format($$ update public.tbl_players set nationality = 'ZW' where id = %L $$, :'pann'), 'a player gives their own');
select lives_ok(format($$ update public.tbl_players set nationality = 'FR' where id = %L $$, :'pben'), 'another''s: no error,');
select is((select nationality from public.tbl_players where id = :'pben'), null, 'and nothing written');
select throws_ok(format($$ update public.tbl_players set nationality = 'zw' where id = %L $$, :'pann'), '23514', null, 'small letters are refused');
select throws_ok(format($$ update public.tbl_players set nationality = 'ZWE' where id = %L $$, :'pann'), '23514', null, 'three letters are refused');
select is((public.tdc_player_profile(:'pann') -> 'player' ->> 'nationality'), 'ZW', 'their profile tells it');

select tests.sign_in(:'ben');
select lives_ok(format($$ update public.tbl_players set nationality = 'ZW' where id = %L $$, :'pben'), 'a second player, the same country');

-- ─── A club's place ───

select throws_ok(format($$ select public.tdc_set_venue_position(%L, -33.9, 18.4) $$, :'club'),
	'P0001', 'Only an owner or admin of this venue can change its details.', 'a stranger cannot place a club');
select tests.sign_in(:'owner');
select lives_ok(format($$ select public.tdc_set_venue_position(%L, -33.9, 18.4) $$, :'club'), 'its owner can');
select is((public.tdc_venue(:'club') ->> 'latitude') || ' ' || (public.tdc_venue(:'club') ->> 'longitude'), '-33.9000 18.4000', 'the venue tells it');
select throws_ok(format($$ select public.tdc_set_venue_position(%L, -33.9, null) $$, :'club'),
	'P0001', 'A map position is two numbers: the latitude, then the longitude.', 'one number is refused');
select throws_like(format($$ select public.tdc_set_venue_position(%L, 118.4, 18.4) $$, :'club'), 'That is not a place on the map%', 'out of range is refused');

-- ─── The map ───

select tests.sign_in_anon();
select is((public.tdc_world_map() -> 'countries'), '["ZW"]'::jsonb, 'signed out: the country, once');
select is(jsonb_array_length(public.tdc_world_map() -> 'clubs'), 5, 'the five clubs');
select is((select string_agg(k, ',' order by k) from jsonb_object_keys(public.tdc_world_map() -> 'clubs' -> 0) k), 'latitude,longitude', 'their places alone');
select is((select string_agg(k, ',' order by k) from jsonb_object_keys(public.tdc_world_map()) k), 'clubs,countries', 'and nothing else');

select tests.sign_out();
update public.tbl_venues set active = false where id = :'club';
select is(jsonb_array_length(public.tdc_world_map() -> 'clubs'), 4, 'a club no longer active has no dot');
select tests.sign_in(:'owner');
select lives_ok(format($$ select public.tdc_set_venue_position(%L, null, null) $$, :'club'), 'a place can be taken off');

-- ─── The merge ───

select tests.sign_out();
update public.tbl_players set nationality = 'PT' where id = :'pcat';
insert into public.tbl_players (display_name, player_type) values ('Wm Cat Walk-in', 'walk_in') returning id as walkin \gset
select lives_ok(format($$ select private.tdc_merge_players(%L, %L, %L) $$, :'walkin', :'pcat', :'cat'), 'a walk-in''s record joined to an account');
select is((select nationality from public.tbl_players where id = :'walkin'), 'PT', 'keeps the nationality the account gave');

select * from finish();
rollback;
