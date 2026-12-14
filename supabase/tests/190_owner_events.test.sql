-- The owner's events page (20261214110000; UV, 14 Dec):
--
--   the list: every league and tournament, public or not, with who made it and
--     its directors; the site owner alone
--   sanctioned: the site owner alone; the event and its matches, played ones
--     too; a match made afterwards takes it; a season's other settings saved
--     leave it on; off again clears all of it
--   a sanctioned event is not deleted, nor any match in it, by anybody
--   a league season deleted: its matches, teams and nights' own tournaments go,
--     each match keeps its line; the league goes with its last season
begin;
\ir _helpers.psql
select plan(36);

create or replace function tests.one(p_sql text) returns text language plpgsql security definer as $$
declare v text; begin execute p_sql into v; return v; end; $$;

select tests.create_user('Oe Site') as site \gset
select tests.create_user('Oe Dee') as dee \gset
select tests.create_user('Oe Ann') as ann \gset
select tests.create_user('Oe Bob') as bob \gset
select tests.create_user('Oe Cy') as cy \gset
select tests.player_of(:'dee') as pdee \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'bob') as pbob \gset
select tests.player_of(:'cy') as pcy \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) select id, :'site', 'owner' from public.tbl_venues where slug = 'the-dive-club';

-- A team league with a night to play, and a second season of it
select tests.sign_in(:'dee');
select public.tdc_create_league('Oe League', tests.rules('{"team_size": 2}')) as league \gset
select public.tdc_create_league_season(:'league', 'Spring') as season \gset
select public.tdc_create_team(:'season', 'Oe Hosts') as th \gset
select public.tdc_create_team(:'season', 'Oe Guests') as ta \gset
select public.tdc_create_team(:'season', 'Oe Thirds') as tc \gset
select public.tdc_add_league_entrant(:'season', :'pann', :'th', true);
select public.tdc_add_league_entrant(:'season', :'pbob', :'ta', true);
select public.tdc_add_league_entrant(:'season', :'pcy', :'tc', true);
select public.tdc_generate_league_fixtures(:'season');
select tests.sign_out();
select min(id::text) as fx1, max(id::text) as fx2 from public.tbl_league_fixtures where league_season_id = :'season' and away_team_id is not null \gset
select tests.sign_in(:'dee');
select public.tdc_create_league_match(:'fx1') as m1 \gset
-- A tournament nobody else may see
select public.tdc_create_tournament('Oe Cup', tests.rules(), p_starts_at => '2099-01-02 18:00+00') as t \gset

-- ─── The list ───
select throws_ok('select * from public.tdc_owner_events()', 'P0001', 'This page is for The Dive Club''s owner.', 'a director is not given the list');
select ok(not has_function_privilege('anon', 'public.tdc_owner_events()', 'execute'), 'nor anybody signed out');
select tests.sign_in(:'site');
select is((select kind || ' / ' || name || ' / ' || season from public.tdc_owner_events() where id = :'season'), 'league / Oe League / Spring', 'a league by its name, its season beside it');
select is((select made_by || ' / ' || array_to_string(directors, ', ') from public.tdc_owner_events() where id = :'season'), 'Oe Dee / Oe Dee', 'who made it, and who directs it');
select is((select matches || ' matches, ' || frames || ' frames, season 1 of ' || seasons from public.tdc_owner_events() where id = :'season'), '1 matches, 0 frames, season 1 of 1', 'and how much is in it');
select is((select name || ' / ' || is_listed::text || ' / ' || sanctioned::text from public.tdc_owner_events() where id = :'t'), 'Oe Cup / false / false', 'a tournament that is not public is there too');
select is((select id from public.tdc_owner_events() where kind = 'tournament' limit 1), :'t'::uuid, 'the latest date first');

-- ─── Sanctioned on ───
select tests.sign_in(:'dee');
select throws_ok(format($$ select public.tdc_set_competition_sanctioned(%L, true) $$, :'season'), 'P0001', 'Only the site owner can mark an event as sanctioned.', 'its director cannot sanction it');
select tests.sign_in(:'site');
select throws_like($$ select public.tdc_set_competition_sanctioned(gen_random_uuid(), true) $$, 'TDC (Error): event % not found.', 'an event that is not there');
select lives_ok(format($$ select public.tdc_set_competition_sanctioned(%L, true) $$, :'season'), 'the site owner can');
select is(tests.one(format('select sanctioned::text || (sanctioned_by = %L)::text || (sanctioned_at is not null)::text from public.tbl_competitions where id = %L', :'site', :'season')), 'truetruetrue', 'the season says so, who and when');
select is(tests.one(format('select sanctioned::text || (sanctioned_by = %L)::text from public.tbl_matches where id = %L', :'site', :'m1')), 'truetrue', 'and so does the match it already had');
select tests.sign_in(:'dee');
select public.tdc_create_league_match(:'fx2') as m2 \gset
select is(tests.one(format('select sanctioned::text || (sanctioned_by = %L)::text from public.tbl_matches where id = %L', :'site', :'m2')), 'truetrue', 'a match made afterwards takes it from the season');
select public.tdc_update_league_season(:'season', p_is_listed => true);
select public.tdc_set_league_season_status(:'season', 'running');
select public.tdc_update_league(:'league', 'Oe League Two');
select is(tests.one(format('select sanctioned::text || is_listed::text || status from public.tbl_competitions where id = %L', :'season')), 'truetruein_progress', 'its other settings saved, it is still sanctioned');
select throws_ok(format($$ select public.tdc_delete_match(%L) $$, :'m1'), 'P0001', 'This match is sanctioned, so it cannot be deleted.', 'its director cannot delete a match in it');
select tests.sign_in(:'site');
select throws_ok(format($$ select public.tdc_delete_match(%L) $$, :'m1'), 'P0001', 'This match is sanctioned, so it cannot be deleted.', 'nor can the site owner');
select throws_ok(format($$ select public.tdc_delete_league_season(%L) $$, :'season'), 'P0001', 'This league is sanctioned, so it cannot be deleted. Turn Sanctioned off first.', 'nor the league itself');

-- ─── A tournament the same ───
select public.tdc_set_competition_sanctioned(:'t', true);
select throws_ok(format($$ select public.tdc_delete_tournament(%L) $$, :'t'), 'P0001', 'This tournament is sanctioned, so it cannot be deleted. Turn Sanctioned off first.', 'a sanctioned tournament with no match yet is not deleted');
select tests.sign_in(:'dee');
select public.tdc_update_tournament(:'t', p_name => 'Oe Cup Two', p_is_listed => true);
select tests.sign_in(:'site');
select is((select name || sanctioned::text || is_listed::text from public.tdc_owner_events() where id = :'t'), 'Oe Cup Twotruetrue', 'its other settings saved, it is still sanctioned');
select public.tdc_set_competition_sanctioned(:'t', false);
select lives_ok(format($$ select public.tdc_delete_tournament(%L) $$, :'t'), 'turned off, it is deleted');

-- ─── Off ───
select public.tdc_set_competition_sanctioned(:'season', false);
select is(tests.one(format('select count(*) from public.tbl_matches where competition_id = %L and (sanctioned or sanctioned_by is not null or sanctioned_at is not null)', :'season')), '0', 'off again: no match keeps any of it');
select is(tests.one(format('select coalesce(sanctioned_by::text, %L) || sanctioned::text from public.tbl_competitions where id = %L', '-', :'season')), '-false', 'nor the season');

-- ─── A season deleted ───
select tests.sign_out();
insert into public.tbl_frames (match_id, frame_no, status, winner_side, result_event) values (:'m1', 1, 'complete', 'home', 'win');
select season_id as period from public.tbl_league_seasons where id = :'season' \gset
select tests.sign_in(:'dee');
select public.tdc_create_league_season(:'league', 'Autumn') as season2 \gset
select throws_ok(format($$ select public.tdc_delete_league_season(%L) $$, :'season'), 'P0001', 'Only the site owner can delete a league.', 'its director cannot delete it');
select tests.sign_in(:'site');
select is((select frames || ' frame, season 1 of ' || seasons from public.tdc_owner_events() where id = :'season'), '1 frame, season 1 of 2', 'one frame played, two seasons');
select throws_like(format($$ select public.tdc_delete_league_season(%L) $$, :'league'), 'TDC (Error): league season % not found.', 'a season is named, not its league');
select is(public.tdc_delete_league_season(:'season'), '{"teams": [], "picture": null, "document": null}'::jsonb, 'the site owner can, with a frame played');
select is(tests.one(format('select (select count(*) from public.tbl_competitions where id = %1$L) + (select count(*) from public.tbl_league_seasons where id = %1$L) + (select count(*) from public.tbl_entities where competition_id = %1$L) + (select count(*) from public.tbl_teams where league_season_id = %1$L) + (select count(*) from public.tbl_stages where competition_id = %1$L) + (select count(*) from public.tbl_matches where id in (%2$L, %3$L)) + (select count(*) from public.tbl_frames where match_id = %2$L) + (select count(*) from public.tbl_seasons where id = %4$L)', :'season', :'m1', :'m2', :'period')), '0', 'nothing of the season is left');
select is(tests.one(format('select count(*) from public.tbl_deleted_matches where match_id in (%L, %L)', :'m1', :'m2')), '2', 'each match keeps its line among the deleted');
select is(tests.one(format('select (select count(*) from public.tbl_series where id = %1$L)::text || (select count(*) from public.tbl_competitions where id = %2$L)', :'league', :'season2')), '11', 'the league and its other season stay');
select public.tdc_delete_league_season(:'season2');
select is(tests.one(format('select (select count(*) from public.tbl_series where id = %1$L) + (select count(*) from public.tbl_leagues where id = %1$L)', :'league')), '0', 'its last season deleted, the league goes too');

-- ─── A league whose nights are tournaments ───
select tests.sign_in(:'dee');
select public.tdc_create_league('Oe Nights', tests.rules('{"team_size": 1}')) as nl \gset
select public.tdc_create_league_season(:'nl', 'Summer') as ns \gset
select public.tdc_add_league_entrant(:'ns', p) from unnest(array[:'pann', :'pbob', :'pcy']::uuid[]) p;
select public.tdc_set_league_season_schedule(:'ns', '{"format": "tournaments"}');
select tests.sign_in(:'site');
select public.tdc_set_competition_sanctioned(:'ns', true);
select tests.sign_in(:'dee');
select public.tdc_open_league_night_draw(:'ns', 1, array[:'pann', :'pbob', :'pcy']::uuid[]) as nd \gset
select is(tests.one(format('select sanctioned::text from public.tbl_competitions where id = %L', :'nd')), 'true', 'a night''s own tournament opened in a sanctioned league is sanctioned');
select tests.sign_in(:'site');
select is((select count(*)::integer from public.tdc_owner_events() where id = :'nd'), 0, 'and is not a row of its own');
select public.tdc_set_competition_sanctioned(:'ns', false);
select is(tests.one(format('select sanctioned::text from public.tbl_competitions where id = %L', :'nd')), 'false', 'off for the league is off for it');
select lives_ok(format($$ select public.tdc_delete_league_season(%L) $$, :'ns'), 'the league deleted');
select is(tests.one(format('select count(*) from public.tbl_competitions where id in (%L, %L)', :'ns', :'nd')), '0', 'its night''s tournament goes with it');

-- ─── A match with no event ───
select tests.sign_in(:'ann');
select public.tdc_create_match(:'pbob', tests.rules()) as social \gset
select is(tests.one(format('select sanctioned::text from public.tbl_matches where id = %L', :'social')), 'false', 'a match in no event is not sanctioned');

select * from finish();
rollback;
