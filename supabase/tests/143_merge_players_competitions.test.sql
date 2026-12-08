-- The walk-in merge and the competition tables (migration 20261203083455,
-- docs/design/competitions.md §9.3). Staff link a walk-in to an account: the
-- walk-in's record is kept and the account's deleted. The walk-in's solo
-- entity takes the account's entries and match sides and the account's goes;
-- the account's places in teams and its join requests move. Two records in
-- one competition, one pair or one match are refused, as two records in one
-- league season are.
--
-- Nothing writes these tables yet, so the rows here are written directly.
begin;
\ir _helpers.psql
select plan(15);

select tests.create_user('Mrg Sam') as sam \gset
select tests.create_user('Mrg Ken') as ken \gset
select tests.create_user('Mrg Lee') as lee \gset
select tests.create_user('Mrg Opp') as opp \gset
select tests.create_user('Mrg Staff') as staff \gset
select tests.player_of(:'sam') as psam \gset
select tests.player_of(:'ken') as pken \gset
select tests.player_of(:'lee') as plee \gset
select tests.player_of(:'opp') as popp \gset

insert into public.tbl_venues (name, slug) values ('Mrg Venue', 'mrg-venue') returning id as venue \gset
-- An admin: plain staff no longer link a walk-in to an account (20261208150342, audit B4)
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'venue', :'staff', 'admin');

select tests.sign_in(:'staff');
select public.tdc_create_walk_in(:'venue', 'Sam Walk-in') as wsam \gset
select public.tdc_create_walk_in(:'venue', 'Ken Walk-in') as wken \gset
select public.tdc_create_walk_in(:'venue', 'Lee Walk-in') as wlee \gset
select tests.sign_out();

select id as solo_sam  from public.tbl_entities where solo_player_id = :'psam' \gset
select id as solo_wsam from public.tbl_entities where solo_player_id = :'wsam' \gset
select id as solo_ken  from public.tbl_entities where solo_player_id = :'pken' \gset
select id as solo_wken from public.tbl_entities where solo_player_id = :'wken' \gset
select id as solo_lee  from public.tbl_entities where solo_player_id = :'plee' \gset
select id as solo_opp  from public.tbl_entities where solo_player_id = :'popp' \gset

insert into public.tbl_series (name, called, rules) values ('Mrg Series', 'tournament', tests.rules())
	returning id as series \gset
insert into public.tbl_competitions (series_id, name) values (:'series', 'Mrg Singles')
	returning id as c1 \gset
insert into public.tbl_competitions (series_id, name, side_size, play, captains_claim, join_requests)
	values (:'series', 'Mrg Teams', 2, 'frame_by_frame', true, true)
	returning id as c3 \gset
insert into public.tbl_entities (kind, name, competition_id) values ('team', 'Mrg Hosts', :'c3') returning id as team1 \gset
insert into public.tbl_entities (kind, name, competition_id) values ('team', 'Mrg Guests', :'c3') returning id as team2 \gset

-- ─── Sam: the account's solo entity is entered, plays, is in a team ───
-- This file writes the new tables alone, for competitions the old tables never
-- had, so the entries' copy back to the old tables and the draw following
-- them (20261203162811) are off here.
alter table public.tbl_entries disable trigger tbl_entries_a_mirror_back;
alter table public.tbl_entries disable trigger tbl_entries_follow_draw_insert;
alter table public.tbl_entries disable trigger tbl_entries_follow_draw_update;
alter table public.tbl_entries disable trigger tbl_entries_follow_draw_delete;
insert into public.tbl_entries (competition_id, entity_id) values (:'c1', :'solo_sam') returning id as en_sam \gset
insert into public.tbl_members (player_id, entity_id, competition_id, seat, is_captain, status)
	values (:'psam', :'team1', :'c3', 1, true, 'active');
-- This file writes the new tables alone, for teams the old tables never had,
-- so the copy back to the old table (20261203145540) is off here.
alter table public.tbl_entity_join_requests disable trigger tbl_entity_join_requests_a_mirror_back;
insert into public.tbl_entity_join_requests (entity_id, player_id) values (:'team2', :'psam'), (:'team2', :'wsam');

select tests.sign_in(:'sam');
select public.tdc_create_match(:'popp', tests.rules()) as m \gset
select tests.sign_out();
update public.tbl_matches set home_entity_id = :'solo_sam', away_entity_id = :'solo_opp', side_size = 1, play = 'singles'
	where id = :'m';
insert into public.tbl_deleted_matches (match_id, deleted_by, home_entity_id, away_entity_id)
	values (gen_random_uuid(), :'popp', :'solo_sam', :'solo_opp') returning match_id as dm \gset

select tests.sign_in(:'staff');
select lives_ok(
	format($$ select public.tdc_staff_link_account(%L, %L, %L) $$, :'venue', :'wsam', :'psam'),
	'staff link Sam''s walk-in record to his account');
select tests.sign_out();

select is(
	(select count(*)::int from public.tbl_entities where solo_player_id = :'wsam'),
	1, 'Sam has one solo entity: the walk-in''s');

select is(
	(select count(*)::int from public.tbl_entities where id = :'solo_sam'),
	0, 'the account''s solo entity is gone');

select is(
	(select entity_id from public.tbl_entries where id = :'en_sam'),
	:'solo_wsam'::uuid, 'his entry in the singles moved to it');

select is(
	(select home_entity_id from public.tbl_matches where id = :'m'),
	:'solo_wsam'::uuid, 'so did his side of the match');

select is(
	(select home_entity_id from public.tbl_deleted_matches where match_id = :'dm'),
	:'solo_wsam'::uuid, 'and of the deleted match');

select is(
	(select count(*)::int from public.tbl_members where entity_id = :'team1' and player_id = :'wsam' and is_captain and competition_id = :'c3'),
	1, 'his place in the team moved, captaincy and all');

select is(
	(select count(*)::int from public.tbl_entity_join_requests where entity_id = :'team2' and player_id = :'wsam'),
	1, 'where both asked to join the same team, one request stands');

select is(
	(select array_agg(player_id) from public.tbl_members where entity_id = :'solo_wsam'),
	array[:'wsam'::uuid], 'the solo entity still has its one member: Sam');

-- ─── Ken: refused while the two records share a competition, a pair or a match ───
insert into public.tbl_entries (competition_id, entity_id) values (:'c1', :'solo_ken'), (:'c1', :'solo_wken');

select tests.sign_in(:'staff');
select throws_ok(
	format($$ select public.tdc_staff_link_account(%L, %L, %L) $$, :'venue', :'wken', :'pken'),
	'P0001', 'These two records are both entered in the same competition. Please ask an owner or admin to resolve this.',
	'two records entered in the same competition are not joined');
select tests.sign_out();

delete from public.tbl_entries where competition_id = :'c1' and entity_id in (:'solo_ken', :'solo_wken');
insert into public.tbl_entities (kind) values ('pair') returning id as pair1 \gset
insert into public.tbl_members (player_id, entity_id, seat) values (:'pken', :'pair1', 1), (:'wken', :'pair1', 2);

select tests.sign_in(:'staff');
select throws_ok(
	format($$ select public.tdc_staff_link_account(%L, %L, %L) $$, :'venue', :'wken', :'pken'),
	'P0001', 'These two records are in the same team or pair. Please ask an owner or admin to resolve this.',
	'nor two seats of one pair');
select tests.sign_out();

delete from public.tbl_entities where id = :'pair1';
select tests.sign_in(:'lee');
select public.tdc_create_match(:'pken', tests.rules()) as m2 \gset
select tests.sign_out();
update public.tbl_matches set home_entity_id = :'solo_wken', away_entity_id = :'solo_ken' where id = :'m2';

select tests.sign_in(:'staff');
select throws_ok(
	format($$ select public.tdc_staff_link_account(%L, %L, %L) $$, :'venue', :'wken', :'pken'),
	'P0001', 'These two records are both in the same match. Please ask an owner or admin to resolve this.',
	'nor the two sides of one match');
select tests.sign_out();

-- ─── Lee: only the account has a solo entity ───
delete from public.tbl_entities where solo_player_id = :'wlee';
insert into public.tbl_entries (competition_id, entity_id) values (:'c1', :'solo_lee') returning id as en_lee \gset

select tests.sign_in(:'staff');
select lives_ok(
	format($$ select public.tdc_staff_link_account(%L, %L, %L) $$, :'venue', :'wlee', :'plee'),
	'staff link Lee, whose walk-in record has no solo entity');
select tests.sign_out();

select is(
	(select solo_player_id from public.tbl_entities where id = :'solo_lee'),
	:'wlee'::uuid, 'the account''s solo entity becomes the walk-in''s, its entry with it');

select is(
	(select array_agg(player_id) from public.tbl_members where entity_id = :'solo_lee'),
	array[:'wlee'::uuid], 'and its member row follows');

select * from finish();
rollback;
