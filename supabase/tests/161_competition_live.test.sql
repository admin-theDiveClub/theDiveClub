-- Every change to a competition said on its own topic (migration
-- 20261209075739; UV, 9 Dec: the competition page subscribed to every change
-- while matches are active). A write to any of its tables sends one broadcast,
-- "changed", on competition:<its id>, once a transaction, carrying nothing; a
-- match that is nobody's sends nothing; another competition's change is not
-- said on this one's topic.
--
-- The whole test is one transaction, and the trigger says a competition once
-- a transaction, so each step clears that mark first (clear(), below) as a new
-- transaction would.
begin;
\ir _helpers.psql
select plan(14);

create function pg_temp.said(p_cid uuid) returns bigint language sql as $$
	select count(*) from realtime.messages where topic = 'competition:' || p_cid::text and event = 'changed';
$$;
create function pg_temp.clear(p_cid uuid) returns void language sql as $$
	select set_config('tdc.live_' || replace(p_cid::text, '-', ''), '', true);
$$;

select tests.create_user('Live Dee') as dee \gset
select tests.create_user('Live Ann') as ann \gset
select tests.create_user('Live Bob') as bob \gset

select is((select count(*) from pg_trigger where tgname = 'tdc_competition_changed' and not tgisinternal), 23::bigint,
	'every table a competition''s changes land in has the trigger');

-- Made, two entered and the draw made, all in one transaction: said once
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Live One', tests.rules()) as t \gset
select public.tdc_add_entrant(:'t', tests.player_of(:'ann'), 'confirmed');
select public.tdc_add_entrant(:'t', tests.player_of(:'bob'), 'confirmed');
select public.tdc_generate_draw(:'t', p_replace => true);
select tests.sign_out();
select ok(exists (select 1 from public.tbl_competitions where id = :'t'), 'the tournament is a competition of the same id');
select is(pg_temp.said(:'t'), 1::bigint, 'a tournament made, entered and drawn in one transaction is said once');

select is((select payload - 'id' from realtime.messages where topic = 'competition:' || :'t'), '{}'::jsonb, 'the message carries nothing but its id');
select is((select private from realtime.messages where topic = 'competition:' || :'t'), false, 'on a public topic, so a visitor signed out may listen');

-- Its match made: a fixture and a match written, said once more
select pg_temp.clear(:'t');
select fixture_id as f from public.tdc_tournament_draw(:'t') where round = 1 \gset
select tests.sign_in(:'dee');
select public.tdc_create_fixture_match(:'f') as m \gset
select tests.sign_out();
select is(pg_temp.said(:'t'), 2::bigint, 'a match made on the draw is said');

-- A frame scored, as the director scores it
select pg_temp.clear(:'t');
select tests.sign_in(:'dee');
select public.tdc_record_frame(:'m', 1, '{"winner_side": "home", "result_event": "win"}');
select tests.sign_out();
select is(pg_temp.said(:'t'), 3::bigint, 'a frame scored is said');

-- Each way a row is traced to its competition, one table each, written directly
select pg_temp.clear(:'t');
update public.tbl_competitions set name = 'Live One again' where id = :'t';
select is(pg_temp.said(:'t'), 4::bigint, 'the competition itself changed is said');

select pg_temp.clear(:'t');
update public.tbl_entries set status = status where competition_id = :'t' and id = (select id from public.tbl_entries where competition_id = :'t' limit 1);
select is(pg_temp.said(:'t'), 5::bigint, 'an entry changed is said (traced by its competition)');

select pg_temp.clear(:'t');
update public.tbl_fixtures set position = position where id = :'f';
select is(pg_temp.said(:'t'), 6::bigint, 'a fixture changed is said (traced by its stage)');

select pg_temp.clear(:'t');
insert into public.tbl_match_result_override (match_id, home_score, away_score, reason, counted_home, counted_away, card_version)
	values (:'m', 2, 0, 'test', 1, 0, 0);
select is(pg_temp.said(:'t'), 7::bigint, 'a director''s score is said (traced by its match)');

-- Twice in one transaction: once
update public.tbl_competitions set name = 'Live One' where id = :'t';
select is(pg_temp.said(:'t'), 7::bigint, 'a second change in the same transaction is not said again');

-- Another competition's change is said on its own topic only
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Live Two', tests.rules()) as t2 \gset
select tests.sign_out();
select is(pg_temp.said(:'t'), 7::bigint, 'another tournament made is not said on this one''s topic');

-- A friendly, nobody's competition: nothing sent
select count(*) as before from realtime.messages \gset
select tests.sign_in(:'ann');
select public.tdc_create_match(tests.player_of(:'bob'), tests.rules()) as fm \gset
select public.tdc_record_frame(:'fm', 1, '{"winner_side": "home", "result_event": "win"}');
select tests.sign_out();
select is((select count(*) from realtime.messages), :'before'::bigint, 'a friendly match sends nothing');

select * from finish();
rollback;
