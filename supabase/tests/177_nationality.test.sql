-- A player's nationality (migration nationality_and_world_map, 12 Dec; its map went the same
-- day, remove_world_map).
--
--   a player writes their own nationality and nobody else's; two capital letters or none
--   their profile tells it
--   a walk-in's record joined to an account keeps the account's nationality
begin;
\ir _helpers.psql
select plan(8);

select tests.create_user('Wm Ann') as ann \gset
select tests.create_user('Wm Ben') as ben \gset
select tests.create_user('Wm Cat') as cat \gset
select id as pann from public.tbl_players where user_id = :'ann' \gset
select id as pben from public.tbl_players where user_id = :'ben' \gset
select id as pcat from public.tbl_players where user_id = :'cat' \gset

-- ─── A player's own ───

select tests.sign_in(:'ann');
select lives_ok(format($$ update public.tbl_players set nationality = 'ZW' where id = %L $$, :'pann'), 'a player gives their own');
select lives_ok(format($$ update public.tbl_players set nationality = 'FR' where id = %L $$, :'pben'), 'another''s: no error,');
select is((select nationality from public.tbl_players where id = :'pben'), null, 'and nothing written');
select throws_ok(format($$ update public.tbl_players set nationality = 'zw' where id = %L $$, :'pann'), '23514', null, 'small letters are refused');
select throws_ok(format($$ update public.tbl_players set nationality = 'ZWE' where id = %L $$, :'pann'), '23514', null, 'three letters are refused');
select is((public.tdc_player_profile(:'pann') -> 'player' ->> 'nationality'), 'ZW', 'their profile tells it');

-- ─── The merge ───

select tests.sign_out();
update public.tbl_players set nationality = 'PT' where id = :'pcat';
insert into public.tbl_players (display_name, player_type) values ('Wm Cat Walk-in', 'walk_in') returning id as walkin \gset
select lives_ok(format($$ select private.tdc_merge_players(%L, %L, %L) $$, :'walkin', :'pcat', :'cat'), 'a walk-in''s record joined to an account');
select is((select nationality from public.tbl_players where id = :'walkin'), 'PT', 'keeps the nationality the account gave');

select * from finish();
rollback;
