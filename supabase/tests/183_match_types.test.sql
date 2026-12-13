-- The types of match, and a match made by somebody not playing in it (UV, 13 Dec;
-- tdc_start_match, tdc_set_match_sides, private.tdc_made_match).
--
--   singles, doubles and scotch doubles start with the right shape
--   who plays and the type change until the first frame, never after
--   the maker taken out referees it and keeps scoring, the rules, the time, delete
--   a referee who only referees still may not change the rules
begin;
\ir _helpers.psql
select plan(27);

select tests.create_user('Type Ann') as ann \gset
select tests.create_user('Type Bob') as bob \gset
select tests.create_user('Type Cas') as cas \gset
select tests.create_user('Type Dee') as dee \gset
select tests.create_user('Type Eve') as eve \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'bob') as pbob \gset
select tests.player_of(:'cas') as pcas \gset
select tests.player_of(:'dee') as pdee \gset
select tests.player_of(:'eve') as peve \gset
create function pg_temp.shape(m uuid) returns text language sql as $$
	select side_size || ' ' || play || case when scotch then ' scotch' else '' end from public.tbl_matches where id = m $$;

-- ─── Starting ───
select tests.sign_in(:'ann');
select public.tdc_start_match(array[:'pann'::uuid], array[:'pbob'::uuid], 'singles', tests.rules()) as m1 \gset
select is(pg_temp.shape(:'m1'), '1 singles', 'singles is one a side');
select is((select referee_player_id from public.tbl_matches where id = :'m1'), null, 'a match I play in has no referee');
select public.tdc_start_match(array[:'pann'::uuid, :'pbob'], array[:'pcas'::uuid, :'pdee'], 'scotch_doubles', tests.rules()) as m2 \gset
select is(pg_temp.shape(:'m2'), '2 together scotch', 'scotch doubles is two a side, sharing the frames');
select throws_ok(format($$ select public.tdc_start_match(array[%L::uuid], array[]::uuid[], 'singles', tests.rules()) $$, :'pann'), 'Every seat needs a player.', 'an empty seat is refused');
select throws_ok(format($$ select public.tdc_start_match(array[%L::uuid, %L], array[%L::uuid, %L], 'singles', tests.rules()) $$, :'pann', :'pbob', :'pcas', :'pdee'), 'Every seat needs a player.', 'two a side is not singles');
select throws_ok(format($$ select public.tdc_start_match(array[%L::uuid], array[%L::uuid], 'singles', tests.rules()) $$, :'pann', :'pann'), 'A player can only take one seat in a match.', 'nobody plays themselves');
select throws_ok(format($$ select public.tdc_start_match(array[%L::uuid], array[%L::uuid], 'chess', tests.rules()) $$, :'pann', :'pbob'), null, null, 'no other type');

-- ─── Changing who plays, before the first frame ───
select public.tdc_set_match_sides(:'m1', array[:'pann'::uuid, :'pcas'], array[:'pbob'::uuid, :'pdee'], 'doubles');
select is(pg_temp.shape(:'m1'), '2 together', 'a 1 : 1 match made into doubles');
select is((select count(*) from public.tbl_match_side_players where match_id = :'m1'), 4::bigint, 'with its four seats');
select tests.sign_out();
select is((select array_agg(player_id order by player_id) from public.tbl_notifications where match_id = :'m1' and kind = 'match_added'),
	(select array_agg(x order by x) from unnest(array[:'pcas'::uuid, :'pdee']) x), 'the two put in are told, and nobody else');
select tests.sign_in(:'ann');
select public.tdc_set_match_sides(:'m1', array[:'pann'::uuid], array[:'pbob'::uuid], 'singles');
select is(pg_temp.shape(:'m1'), '1 singles', 'and back');
select tests.sign_out();
select is((select count(*) from public.tbl_entities e where e.kind = 'pair' and not e.saved
	and exists (select 1 from public.tbl_members s where s.entity_id = e.id and s.player_id in (:'pann', :'pbob'))
	and not exists (select 1 from public.tbl_matches m where e.id in (m.home_entity_id, m.away_entity_id))), 0::bigint, 'no pair is left behind');
select tests.sign_in(:'eve');
select throws_ok(format($$ select public.tdc_set_match_sides(%L, array[%L::uuid], array[%L::uuid], 'singles') $$, :'m1', :'peve', :'pbob'), null, null, 'a stranger cannot');
select tests.sign_out();

-- ─── Not playing ───
select tests.sign_in(:'ann');
select public.tdc_start_match(array[:'pbob'::uuid], array[:'pcas'::uuid], 'singles', tests.rules()) as m3 \gset
select is((select referee_player_id from public.tbl_matches where id = :'m3'), :'pann'::uuid, 'made without me, I referee it');
select ok(public.tdc_may_edit_match(:'m3'), 'and score it');
select ok(public.tdc_may_change_match(:'m3'), 'and change its rules and time');
select ok(public.tdc_may_delete_match(:'m3'), 'and delete it');
select public.tdc_set_match_referee(:'m3', :'pdee');
select ok(public.tdc_may_change_match(:'m3') and public.tdc_may_edit_match(:'m3'), 'and still once somebody else referees');
select tests.sign_out();
select tests.sign_in(:'dee');
select ok(public.tdc_may_edit_match(:'m3') and not public.tdc_may_change_match(:'m3') and not public.tdc_may_delete_match(:'m3'), 'that referee scores it and no more');
select tests.sign_out();

select tests.sign_in(:'ann');
select public.tdc_set_match_sides(:'m1', array[:'pcas'::uuid], array[:'pbob'::uuid], 'singles');
select is((select referee_player_id from public.tbl_matches where id = :'m1'), :'pann'::uuid, 'taking myself out afterwards, I referee it');
select public.tdc_set_match_sides(:'m1', array[:'pann'::uuid], array[:'pbob'::uuid], 'singles');
select is((select referee_player_id from public.tbl_matches where id = :'m1'), null, 'back in, I do not');

-- ─── The first frame ───
select public.tdc_record_frame(:'m3', 1, '{"winner_side":"home","result_event":"win"}');
select throws_ok(format($$ select public.tdc_set_match_sides(%L, array[%L::uuid], array[%L::uuid], 'singles') $$, :'m3', :'pann', :'pbob'), 'A frame has been scored, so who plays can no longer be changed. Undo it first.', 'after a frame, who plays stays');
select lives_ok(format($$ select public.tdc_submit_card(%L) $$, :'m3'), 'I finish the card');
select is(public.tdc_reopen_card(:'m3') ->> 'state', 'in_progress', 'and may take it back while nobody has answered');

select public.tdc_delete_match(:'m1');
select tests.sign_out();
select is((select count(*) from public.tbl_matches where id = :'m1'), 0::bigint, 'a match is deleted as before');

select ok(not has_function_privilege('anon', 'public.tdc_start_match(uuid[], uuid[], text, jsonb, text, uuid, text, text)', 'execute')
	and not has_function_privilege('anon', 'public.tdc_set_match_sides(uuid, uuid[], uuid[], text, text, text)', 'execute'), 'nothing for anon');
select throws_ok($$ update public.tbl_matches set scotch = true where play = 'singles' $$, null, null, 'a singles match is never scotch doubles');

select * from finish();
rollback;
