-- One event's rows for a demo of it in the phone (20261214190000;
-- docs/design/demo-in-the-phone.md, step 5):
--
--   whoever runs it, and nobody else
--   its rows and no other event's; everybody named in them
--   nobody's account but the asker's: a player id in its place
--   no payment account's keys, nobody else's credits, no notes
--   every table that holds part of an event is in it, or left out by name here
begin;
\ir _helpers.psql
select plan(21);

select tests.create_user('Dc Dee') as dee \gset
select tests.create_user('Dc Ann') as ann \gset
select tests.create_user('Dc Bob') as bob \gset
select tests.player_of(:'dee') as pdee \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'bob') as pbob \gset

-- ─── A tournament of Dee's, drawn and running, its first match scored; another beside it ───
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Copy Night', tests.rules(), 'single_elimination') as t \gset
select public.tdc_create_tournament('Other Night', tests.rules(), 'single_elimination') as t2 \gset
select public.tdc_add_entrant(:'t', :'pann', 'confirmed') as e1 \gset
select count(*) as n from public.tdc_add_walk_in_entrants(:'t', array['Cat C', 'Dan C', 'Eve C'], 'confirmed') \gset
select count(*) as n from public.tdc_add_walk_in_entrants(:'t2', array['Zed Z'], 'confirmed') \gset
select public.tdc_generate_draw(:'t', true) as g \gset
select public.tdc_update_tournament(:'t', p_status => 'in_progress') as s \gset
select fixture_id as f from public.tdc_tournament_draw(:'t') where round = 1 order by position limit 1 \gset
select public.tdc_create_fixture_match(:'f') as m \gset
select public.tdc_record_frame(:'m', 1, '{"winner_side": "home", "result_event": "win"}') as fr \gset
select tests.sign_out();
-- Money about it: Dee's own credits at its venue, Bob's, and the account it is paid to
select id as v from public.tbl_venues where slug = 'the-dive-club' \gset
update public.tbl_competitions set pay_venue_id = :'v', pay_online = true where id = :'t';
insert into public.tbl_competition_venues (competition_id, venue_id, position) values (:'t', :'v', 1) on conflict do nothing;
insert into public.tbl_credit_ledger (venue_id, player_id, amount, entry_type, reason, idempotency_key)
values (:'v', :'pdee', 70, 'adjustment', 'A private note', 'dc-test-dee-1'), (:'v', :'pbob', 500, 'adjustment', 'Another private note', 'dc-test-bob-1');
delete from public.tbl_payment_connections where venue_id = :'v';
insert into public.tbl_payment_connections (venue_id, name, mode, state, merchant_id, merchant_key, passphrase_secret_id, is_default, checked_at)
values (:'v', 'The real one', 'live', 'live', '10012345', 'realkey123', gen_random_uuid(), true, now());

-- ─── 1. Who may ───
select tests.sign_in(:'ann');
select throws_ok(format('select public.tdc_demo_copy(%L)', :'t'), 'P0001', 'Only whoever runs an event can turn on its Demo mode.', 'not a player in it');
select tests.sign_in(:'dee');
select throws_ok('select public.tdc_demo_copy(gen_random_uuid())', 'P0001', 'Only whoever runs an event can turn on its Demo mode.', 'nor one that is not there');
select public.tdc_demo_copy(:'t') as c \gset
select tests.sign_out();
select ok(not has_function_privilege('anon', 'public.tdc_demo_copy(uuid)', 'execute'), 'nor somebody signed out');

-- ─── 2. Whose rows ───
select is(:'c'::jsonb #>> '{tables,tbl_competitions,0,name}', 'Copy Night', 'the event');
select is(jsonb_array_length(:'c'::jsonb #> '{tables,tbl_competitions}'), 1, 'and no other');
select is(jsonb_array_length(:'c'::jsonb #> '{tables,tbl_entries}'), 4, 'its entries');
select is(jsonb_array_length(:'c'::jsonb #> '{tables,tbl_fixtures}'), 3, 'its draw');
select is(:'c'::jsonb #>> '{tables,tbl_matches,0,id}', :'m', 'its match');
select is(jsonb_array_length(:'c'::jsonb #> '{tables,tbl_frames}'), 1, 'and the frame on it');
select is((select array_agg(p ->> 'display_name' order by p ->> 'display_name') from jsonb_array_elements(:'c'::jsonb -> 'players') p), array['Cat C', 'Dan C', 'Dc Ann', 'Dc Dee', 'Eve C'], 'everybody in it and the asker, nobody else');
select is((select count(*) from jsonb_array_elements(:'c'::jsonb -> 'players') p where p ? 'email' or p ? 'guest_of_player_id'), 0::bigint, 'with what their page shows');

-- ─── 3. Accounts ───
select is((select p ->> 'user_id' from jsonb_array_elements(:'c'::jsonb -> 'players') p where p ->> 'id' = :'pdee'), :'dee', 'the asker''s account is theirs');
select is((select p ->> 'user_id' from jsonb_array_elements(:'c'::jsonb -> 'players') p where p ->> 'id' = :'pann'), :'pann', 'another''s is said to be there, by their player');
select is((select p ->> 'user_id' from jsonb_array_elements(:'c'::jsonb -> 'players') p where p ->> 'display_name' = 'Cat C'), null, 'a walk-in has none');
select is(:'c' like '%' || :'ann' || '%', false, 'and nobody''s account id is anywhere in it');

-- ─── 4. Money ───
select is((select jsonb_agg(l -> 'amount') from jsonb_array_elements(:'c'::jsonb #> '{tables,tbl_credit_ledger}') l), '[70]', 'the asker''s own credits there, nobody else''s');
select is(:'c' like '%private note%', false, 'without its note');
select is(:'c'::jsonb #>> '{tables,tbl_payment_connections,0,state}', 'live', 'the venue takes payments');
select is(:'c' like '%realkey123%' or :'c' like '%10012345%', false, 'and its keys stay here');

-- ─── 5. Nothing forgotten ───
-- Each table pointing at a table of an event is copied, or is one of these:
--   tbl_notifications, tbl_credit_top_ups   somebody's own, shown on no event's page
--   tbl_deleted_matches                     who to tell of a match already gone
--   tbl_pro_tours                           the owner's switches for the pro tours (20261218084900)
--   tbl_cuescore_imports                    what an import read from CueScore, the owner's (20261218143000)
select is((select string_agg(distinct k.conrelid::regclass::text, ', ') from pg_catalog.pg_constraint k
	where k.contype = 'f' and k.connamespace = 'public'::regnamespace
		and k.confrelid in (select ('public.' || x)::regclass from unnest(array['tbl_competitions', 'tbl_stages', 'tbl_entities', 'tbl_entries', 'tbl_entry_buy_ins', 'tbl_fixtures', 'tbl_matches', 'tbl_frames',
			'tbl_tournaments', 'tbl_tournament_entrants', 'tbl_tournament_fixtures', 'tbl_league_seasons', 'tbl_league_fixtures', 'tbl_teams']) x)
		and replace(k.conrelid::regclass::text, 'public.', '') not in (select name from private.tdc_demo_copy_tables())
		and replace(k.conrelid::regclass::text, 'public.', '') <> all (array['tbl_notifications', 'tbl_credit_top_ups', 'tbl_deleted_matches', 'tbl_pro_tours', 'tbl_cuescore_imports'])), null, 'no table of an event is left out unsaid');
select is((select string_agg(name, ', ') from private.tdc_demo_copy_tables() where to_regclass('public.' || name) is null), null, 'and each one named is a table');

select * from finish();
rollback;
