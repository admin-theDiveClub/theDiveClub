-- The follow page's picture and directors (migration 20261202095756, UV 2 Dec):
-- tdc_tournament_follow returns the tournament's picture_path and its
-- directors (role 'director') with their pictures, and nobody else.
begin;
\ir _helpers.psql
select plan(6);

select tests.create_user('Pic Dee') as dee \gset
select tests.create_user('Ref Ray') as ray \gset
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Picture Night', tests.rules()) as t \gset
select tests.sign_out();
select p.id as dee_player from public.tbl_players p where p.user_id = :'dee' \gset
select p.id as ray_player from public.tbl_players p where p.user_id = :'ray' \gset
update public.tbl_players set avatar_path = :'dee_player' || '/face.webp' where id = :'dee_player';
insert into public.tbl_competition_roles (tournament_id, competition_id, player_id, role) values (:'t', :'t', :'ray_player', 'referee');
select tests.sign_in(:'ray');

select is((public.tdc_tournament_follow(:'t')) -> 'picture_path', 'null'::jsonb,
	'no picture set: picture_path is null');
select is(jsonb_array_length((public.tdc_tournament_follow(:'t')) -> 'directors'), 1,
	'one director: the creator, the referee left out');
select is((public.tdc_tournament_follow(:'t')) -> 'directors' -> 0 ->> 'player_id', :'dee_player',
	'the director is the creator');
select is((public.tdc_tournament_follow(:'t')) -> 'directors' -> 0 ->> 'avatar_path', :'dee_player' || '/face.webp',
	'with their picture');

select tests.sign_out();
update public.tbl_competitions set picture_path = :'t' || '/night.webp' where id = :'t';
select tests.sign_in(:'ray');
select is((public.tdc_tournament_follow(:'t')) ->> 'picture_path', :'t' || '/night.webp',
	'a picture set is returned');
select is((public.tdc_tournament_follow(:'t')) ->> 'name', 'Picture Night',
	'the rest is as before');

select * from finish();
rollback;
