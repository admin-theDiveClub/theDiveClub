-- The CueScore import suggests the account where a name is also a walk-in's
-- (migration 20261218180000_cuescore_suggest_account; UV, 18 Dec: "Suggest the
-- account").
begin;
\ir _helpers.psql
select plan(11);

-- Sug Rick: an account and a walk-in. Sug Twin: two accounts. Sug Solo: a walk-in alone.
select tests.create_user('Sug Rick') as rick \gset
select tests.player_of(:'rick') as rick_p \gset
insert into public.tbl_players (display_name, player_type) values ('Sug Rick', 'walk_in');
select tests.create_user('Sug Twin') as t1 \gset
select tests.create_user('Sug Twin') as t2 \gset
insert into public.tbl_players (display_name, player_type) values ('Sug Solo', 'walk_in') returning id as solo \gset

select private.tdc_cuescore_players(
	'{"players": [{"id": 990001, "name": "Sug Rick"}, {"id": 990002, "name": "Sug Twin"}, {"id": 990003, "name": "Sug  solo"}]}'::jsonb, null) as pv \gset

select is((:'pv'::jsonb)->0->>'state', 'suggested', 'a name an account and a walk-in share is suggested');
select is((:'pv'::jsonb)->0->>'suggested', :'rick_p', 'as the account');
select is((:'pv'::jsonb)->0->>'player_id', :'rick_p', 'and chosen until the owner says otherwise');
select is((:'pv'::jsonb)->1->>'state', 'new', 'a name two accounts share is nobody''s: a new walk-in');
select is((:'pv'::jsonb)->2->>'suggested', :'solo', 'a walk-in alone with the name is still suggested');

-- One of ours for two of theirs is asked (private.tdc_cuescore_clashes, 20261219150449): Sug
-- Khumalo is linked to one CueScore ID and is the name of another in the same event, as
-- Nkosenhle Edward Khumalo was in the BSA Men's Championships 2024/2025
insert into public.tbl_players (display_name, player_type) values ('Sug Khumalo', 'walk_in') returning id as khumalo \gset
insert into public.tbl_cuescore_players (cuescore_id, player_id, name) values (990010, :'khumalo', 'Sug Khumalo');
select '{"players": [{"id": 990011, "name": "Sug Khumalo"}, {"id": 990010, "name": "Sug Khumalo"}]}' as ev \gset

select private.tdc_cuescore_clashes(private.tdc_cuescore_players(:'ev'::jsonb, null), '{}') as cl \gset
select is((:'cl'::jsonb)->'questions'->0->>'key', 'one:990010+990011', 'two IDs with one of ours is asked, the linked one kept first');
select is((select jsonb_agg(c->>'answer') from jsonb_array_elements((:'cl'::jsonb)->'questions'->0->'choices') c), '["two", "same", "ours"]'::jsonb,
	'two people, the same person, or one of ours');
select is((:'cl'::jsonb)->'questions'->0->'choices'->2->>'pick', '990011', 'one of ours opens the other''s card');

select private.tdc_cuescore_clashes(private.tdc_cuescore_players(:'ev'::jsonb, null), '{"one:990010+990011": "two"}') as an \gset
select ok(jsonb_array_length((:'an'::jsonb)->'questions') = 0 and (:'an'::jsonb)->'players'->0->>'player_id' is null
		and (:'an'::jsonb)->'players'->0->>'state' = 'new' and (:'an'::jsonb)->'players'->1->>'player_id' = :'khumalo',
	'answered two people: the other a new walk-in, the linked one kept');
select is(jsonb_array_length((:'an'::jsonb)->'said'), 1, 'and the answer is said in the log');

-- A second person the owner made of one on two teams (a - ID) is suggested nobody
select is(private.tdc_cuescore_players('{"players": [{"id": -9900031, "name": "Sug Solo"}]}'::jsonb, null)->0->>'state', 'new',
	'a second person is a new walk-in, not the first''s namesake');

select * from finish();
rollback;
