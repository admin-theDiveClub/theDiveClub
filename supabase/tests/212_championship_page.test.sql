-- The championship's page (migration 20261219073603_championship_page): the
-- read's pictures, and each player's own frames in each of its events.
begin;
\ir _helpers.psql
select plan(13);

select tests.create_user('Chp Owner') as owner \gset
select tests.create_user('Chp Dee') as dee \gset
select tests.create_user('Chp Ann') as ann \gset
select tests.create_user('Chp Bob') as bob \gset
select tests.create_user('Chp Cal') as cal \gset
select tests.create_user('Chp Dot') as dot \gset
select tests.player_of(:'ann') as pa \gset
select tests.player_of(:'bob') as pb \gset
select tests.player_of(:'cal') as pc \gset
select tests.player_of(:'dot') as pd \gset
insert into public.tbl_venue_staff (venue_id, user_id, role)
select id, :'owner', 'owner' from public.tbl_venues where slug = 'the-dive-club';

select tests.sign_in(:'dee');
-- ─── One: a director's score, 5-3 to Ann over Bob ───
select public.tdc_create_tournament('Chp Knockout', tests.rules()) as t1 \gset
select public.tdc_add_entrant(:'t1', :'pa', 'confirmed');
select public.tdc_add_entrant(:'t1', :'pb', 'confirmed');
select public.tdc_generate_draw(:'t1', p_replace => true);
select public.tdc_create_fixture_match(fixture_id) as m1 from public.tdc_tournament_draw(:'t1') where round = 1 and position = 1 \gset
select case when home_player_id = :'pa' then 'home' else 'away' end as a1 from public.tbl_matches where id = :'m1' \gset
select public.tdc_set_match_override(:'m1',
	case when :'a1' = 'home' then 5 else 3 end, case when :'a1' = 'home' then 3 else 5 end, 'Entered on the draw', 'final');

-- ─── Two: frames played, Cal 3-1 over Ann ───
select public.tdc_create_tournament('Chp Opening', tests.rules()) as t2 \gset
select public.tdc_add_entrant(:'t2', :'pa', 'confirmed');
select public.tdc_add_entrant(:'t2', :'pc', 'confirmed');
select public.tdc_generate_draw(:'t2', p_replace => true);
select public.tdc_update_tournament(:'t2', p_status => 'in_progress');
select public.tdc_create_fixture_match(fixture_id) as m2 from public.tdc_tournament_draw(:'t2') where round = 1 and position = 1 \gset
select case when home_player_id = :'pc' then 'home' else 'away' end as c2, case when home_player_id = :'pc' then 'away' else 'home' end as a2
from public.tbl_matches where id = :'m2' \gset
select public.tdc_record_frame(:'m2', n, jsonb_build_object('status', 'complete', 'winner_side', case when n = 2 then :'a2' else :'c2' end, 'result_event', 'win'))
from generate_series(1, 4) n;

-- ─── Three: a pair's score, 4-2 to Ann and Dot over Bob and Cal ───
select public.tdc_create_tournament('Chp Doubles', tests.rules()) as t3 \gset
select public.tdc_set_sides(:'t3', 2, 'scotch_doubles', 0) \gset ignored_
select public.tdc_add_side(:'t3', null, 'confirmed') as s1 \gset
select public.tdc_add_side(:'t3', null, 'confirmed') as s2 \gset
select public.tdc_add_to_side(:'s1', x) from unnest(array[:'pa', :'pd']::uuid[]) x;
select public.tdc_add_to_side(:'s2', x) from unnest(array[:'pb', :'pc']::uuid[]) x;
select public.tdc_generate_draw(:'t3', p_replace => true);
select public.tdc_create_fixture_match(fixture_id) as m3, home_entrant_id = :'s1' as ad_home
from public.tdc_tournament_draw(:'t3') where round = 1 and position = 1 \gset
select public.tdc_set_match_override(:'m3',
	case when :'ad_home'::boolean then 4 else 2 end, case when :'ad_home'::boolean then 2 else 4 end, 'Entered on the draw', 'final');
select tests.sign_out();
update public.tbl_matches set status = 'complete' where id = :'m2';
select is((select string_agg(status, ',' order by id) from public.tbl_matches where id in (:'m1', :'m2', :'m3')), 'complete,complete,complete', 'all three finished');

-- ─── In one championship ───
update public.tbl_competitions set picture_path = :'t1' || '/p.webp' where id = :'t1';
select string_agg(series_id::text, ',') as sids from public.tbl_competitions where id in (:'t1', :'t2', :'t3') \gset
select tests.sign_in(:'owner');
select public.tdc_create_championship('Chp Nationals') as ch \gset
select public.tdc_set_series_championship(x::uuid, :'ch') from unnest(string_to_array(:'sids', ',')) x;
select tests.sign_out();

-- ─── The read's pictures ───
select tests.sign_in(:'bob');
select is((select e->>'picture_path' from jsonb_array_elements(public.tdc_championship_view(:'ch')->'series') s,
	jsonb_array_elements(s->'events') e where e->>'competition_id' = :'t1'), :'t1' || '/p.webp', 'an event''s picture');
select ok((select bool_and(s ? 'picture_path') from jsonb_array_elements(public.tdc_championship_view(:'ch')->'series') s), 'and each series'' place for one');

-- ─── The frames ───
create temp table fr as select x.* from jsonb_to_recordset(public.tdc_championship_frames(:'ch'))
	as x(competition_id uuid, key int, name text, player_id uuid, fp int, fw int);
select is((select fp || '/' || fw from fr where competition_id = :'t1' and player_id = :'pa'), '8/5', 'a director''s score: Ann 5 of 8');
select is((select fp || '/' || fw from fr where competition_id = :'t1' and player_id = :'pb'), '8/3', 'and Bob 3 of 8');
select is((select fp || '/' || fw from fr where competition_id = :'t2' and player_id = :'pc'), '4/3', 'frames played: Cal 3 of 4');
select is((select fp || '/' || fw from fr where competition_id = :'t2' and player_id = :'pa'), '4/1', 'and Ann 1 of 4');
select is((select string_agg(fp || '/' || fw, ',' order by name) from fr where competition_id = :'t3'), '6/4,6/2,6/2,6/4',
	'a pair''s score: each of its players, as they all play every frame');
select is((select count(distinct key) from fr), 4::bigint, 'a key a player, across the events');
select is(public.tdc_championship_frames(gen_random_uuid()), null, 'nothing for a championship that is not there');
select tests.sign_out();

-- ─── Signed out: the listed events whose players are shown, no player's id ───
select tests.sign_in_anon();
select is(public.tdc_championship_frames(:'ch'), '[]'::jsonb, 'nothing listed: no frames');
select tests.sign_out();
update public.tbl_competitions set is_listed = true, public_shows_players = (id = :'t2') where id in (:'t1', :'t2');
select tests.sign_in_anon();
select is((select string_agg(distinct e->>'competition_id', ',') from jsonb_array_elements(public.tdc_championship_frames(:'ch')) e), :'t2',
	'listed, and its players shown: that event alone');
select ok(position(:'pa' in public.tdc_championship_frames(:'ch')::text) = 0, 'with no player''s id');
select tests.sign_out();

select * from finish();
rollback;
