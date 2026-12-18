-- The CueScore import suggests the account where a name is also a walk-in's
-- (migration 20261218180000_cuescore_suggest_account; UV, 18 Dec: "Suggest the
-- account").
begin;
\ir _helpers.psql
select plan(5);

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

select * from finish();
rollback;
