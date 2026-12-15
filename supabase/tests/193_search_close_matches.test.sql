-- One search for players, with close matches when nobody matches as typed
-- (migration search_close_matches, UV 15 Dec; docs/systems/players.md, "The
-- player search").
--
--   as typed first: a display name, a first name, a surname, the two together
--   close ones only when there is nobody as typed among those looked through
--   a misspelling, another spelling, a nickname, a word of two; closest first
--   nobody close: nobody
--   every search asks the one rule, and each still looks through its own people
begin;
\ir _helpers.psql
select plan(24);

select tests.create_user('Smithy Qz') as jo \gset
select tests.create_user('Muhammad Qa') as mo \gset
select tests.create_user('Sipho Zwq') as si \gset
select tests.create_user('Dlaminiq') as dl \gset
select tests.create_user('Searcher Xv') as me \gset
update public.tbl_players set first_name = 'Johan', last_name = 'Vlok' where id = tests.player_of(:'jo');
update public.tbl_players set first_name = 'Sipho', last_name = 'Khumaloq' where id = tests.player_of(:'si');
update public.tbl_players set first_name = 'Sipho', last_name = 'Dlaminiq' where id = tests.player_of(:'dl');

-- ─── Near and close ───
select is(private.tdc_name_closeness('jo', 'John', null, null), 0.8, 'one begins the other');
select is(private.tdc_name_closeness('jon', 'John', null, null), 0.6, 'a letter out');
select is(private.tdc_name_closeness('mohamed', 'Muhammad', null, null), 0.5, 'sounds the same');
select is(private.tdc_name_closeness('sam', 'Pam', null, null), 0::numeric, 'two short names a letter apart are two names');
select is(private.tdc_name_closeness('Zanele', 'Basil', 'Basil', 'Pillay'), 0::numeric, 'nothing alike');
select ok(private.tdc_name_closeness('Ann Khumalo', 'Ann', null, null) > 0, 'an account by its first name alone');
select ok(private.tdc_name_closeness('de Wet', 'Dewett', null, null) > 0, 'two words written as one');
select is(private.tdc_name_closeness('O''Brien', 'obrien', null, null), 1::numeric, 'an apostrophe is nothing');

-- ─── As typed ───
select tests.sign_in(:'me');
select is((select string_agg(display_name, ',') from public.tdc_search_referees('smithy q')), 'Smithy Qz', 'inside a display name, capitals aside');
select is((select string_agg(display_name, ',') from public.tdc_search_referees('Johan Vlok')), 'Smithy Qz', 'a first name and surname together');
select is((select string_agg(display_name, ',' order by display_name) from public.tdc_search_referees('Sipho')), 'Dlaminiq,Sipho Zwq', 'a first name');
select is((select count(*)::integer from public.tdc_search_referees('Sipho Khumaloq')), 1, 'somebody as typed: nobody who is only close');
select is((select count(*)::integer from public.tdc_search_referees('S')), 0, 'one letter: nobody');
select is((select count(*)::integer from public.tdc_search_referees('%%')), 0, 'a percent sign is only itself');

-- ─── Close ───
select is((select display_name from public.tdc_search_referees('Yohan Vlokk') limit 1), 'Smithy Qz', 'both words misspelt');
select is((select display_name from public.tdc_search_referees('Mohamed Qa') limit 1), 'Muhammad Qa', 'another spelling');
select is((select display_name from public.tdc_search_referees('Sipo Dlaminiqq') limit 1), 'Dlaminiq', 'closest first');
select is((select count(*)::integer from public.tdc_search_referees('Xyzzyplugh')), 0, 'nobody close: nobody');

-- ─── Every search ───
select is((select display_name from public.tdc_search_opponents('Yohan Vlokk') limit 1), 'Smithy Qz', 'the profile''s search');
select is((select count(*)::integer from public.tdc_search_opponents('Searcher Xv') where id = tests.player_of(:'me')), 0, 'which leaves out whoever searches');
select public.tdc_create_tournament('Close Comp', tests.rules()) as t \gset
select lives_ok(format($$ select * from public.tdc_add_walk_in_entrants(%L, '{Mohamed Qa}') $$, :'t'), 'a walk-in of the same name');
select is((select display_name from public.tdc_search_players('Mohamed Qa', p_linked => true) limit 1), 'Muhammad Qa',
	'among accounts the close one is found, though a walk-in matches as typed');
select is((select string_agg(display_name, ',') from public.tdc_search_players('Mohamed Qa', p_linked => false)), 'Mohamed Qa', 'among walk-ins the walk-in');

select tests.sign_in_anon();
select throws_ok($$ select * from public.tdc_search_players('Smithy') $$, '42501', null, 'signed out: refused');

select * from finish();
rollback;
