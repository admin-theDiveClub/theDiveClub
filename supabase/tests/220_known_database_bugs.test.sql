-- The database's known bugs, audit of 1 Jan 2027 (migration
-- 20270101084143_known_database_bugs; docs/STATUS.md).
--
--   FA4  Make the next one carries the team size, how a side plays, the
--        reserves, Pay on the site and where it is paid, and the table's columns
--   FA5  a round's rules leave an approved or published match alone, say so,
--        and change the rest
--   FA19 a withdrawn player asking to come back onto a full team, where asking
--        confirms, is back with no team and told so, and a captain claims them,
--        with captains claiming off (UV's answer, 1 Jan: 20270101090614)
--   FA23 the lag is not cleared on an approved or published card
--   FA29 a social match's time refused in its own words: a referee's, a team
--        match's; a league match keeps the league's
--   FA15 a category with a product switched off is refused in words that say
--        to move it, and moving works
--   a singles league player with a match made is not removed, in plain words;
--     one with no match is
--   the four private helpers have a fixed search_path
--   FA10 a level result is not published while Draws allowed is off, in a
--        tournament (approving, or a score set as final) and in a league
--        (Publish); with draws on it is, and a result that is not level is
--        (UV's answer, 1 Jan: 20270101132006)
--   a settled league card's words on taking it back (UV's answers, 1 Jan): a
--     singles league's agreed by its players, a team night's signed by its
--     captains; a social card's as they were
-- The tables are looked at as the test's own superuser (tests.sign_out).
begin;
\ir _helpers.psql
select plan(46);

select tests.create_user('Bug Dee') as dee \gset
select tests.create_user('Bug Ann') as ann \gset
select tests.create_user('Bug Bob') as bob \gset
select tests.create_user('Bug Cas') as cas \gset
select tests.create_user('Bug Rae') as rae \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'bob') as pbob \gset
select tests.player_of(:'cas') as pcas \gset
select tests.player_of(:'rae') as prae \gset
select tests.runs_many(:'dee');
select id as dc from public.tbl_venues where slug = 'the-dive-club' \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'dc', :'dee', 'admin');


-- ─── FA4: Make the next one ───

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Bug Pairs', tests.rules(), p_entry_fee_credits => 20) as t \gset
select public.tdc_set_tournament_venues(:'t', array[:'dc']::uuid[]);
select public.tdc_set_sides(:'t', 2, 'scotch_doubles', 1);
select public.tdc_set_competition_payments(:'t', true, :'dc') \gset ignored_
select public.tdc_add_standing_column(:'t', 'entrant', 'Played frames',
	'[{"t":"var","v":"frames_won"},{"t":"op","v":"+"},{"t":"var","v":"frames_lost"}]', 0, true);
select tests.sign_out();
select id as drawn from public.tbl_standing_columns where competition_id = :'t' and name = 'Drawn' \gset
select tests.sign_in(:'dee');
select public.tdc_remove_standing_column(:'drawn');
select public.tdc_set_tournament_recurring(:'t', true);
select public.tdc_next_tournament(:'t', null, 'Bug Pairs 2') as t2 \gset
select tests.sign_out();

select is((select row(side_size, play, scotch, max_reserves)::text from public.tbl_competitions where id = :'t2'),
	(select row(side_size, play, scotch, max_reserves)::text from public.tbl_competitions where id = :'t'),
	'the next one has the team size, how a side plays and the reserves');
select is((select row(pay_online, pay_venue_id)::text from public.tbl_competitions where id = :'t2'),
	row(true, :'dc'::uuid)::text, 'and Pay on the site, paid at the same venue');
select is(
	(select string_agg(scope || ' ' || position || ' ' || name || ' ' || equation::text || ' ' || decimals || ' '
		|| coalesce(rank_priority::text, '-') || ' ' || higher_first, ', ' order by scope, position)
		from public.tbl_standing_columns where competition_id = :'t2'),
	(select string_agg(scope || ' ' || position || ' ' || name || ' ' || equation::text || ' ' || decimals || ' '
		|| coalesce(rank_priority::text, '-') || ' ' || higher_first, ', ' order by scope, position)
		from public.tbl_standing_columns where competition_id = :'t'),
	'and the table''s columns, a removed one and an added one');
select is((select count(*)::int from public.tbl_standing_columns where competition_id = :'t2' and name = 'Drawn'), 0,
	'the usual ones it was given first are gone');

-- One played one against one, with no columns changed, still makes its next
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Bug Singles', tests.rules()) as t3 \gset
select public.tdc_set_tournament_recurring(:'t3', true);
select public.tdc_next_tournament(:'t3') as t4 \gset
select tests.sign_out();
select is((select row(side_size, play, scotch, max_reserves, pay_online)::text from public.tbl_competitions where id = :'t4'),
	row(1, 'singles', false, 0, false)::text, 'one against one stays one against one, not paid on the site');
select is((select count(*)::int from public.tbl_standing_columns where competition_id = :'t4'), 8,
	'with the usual columns');


-- ─── FA5: a round's rules leave a settled match alone ───

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Bug Rounds', tests.rules('{"approval_mode": "none"}')) as r \gset
select public.tdc_add_entrant(:'r', :'pann', 'confirmed');
select public.tdc_add_entrant(:'r', :'pbob', 'confirmed');
select public.tdc_add_entrant(:'r', :'pcas', 'confirmed');
select public.tdc_add_entrant(:'r', :'prae', 'confirmed');
select public.tdc_generate_draw(:'r', true);
select fixture_id as r1 from public.tdc_tournament_draw(:'r') where round = 1 and position = 1 \gset
select fixture_id as r2 from public.tdc_tournament_draw(:'r') where round = 1 and position = 2 \gset
select public.tdc_create_fixture_match(:'r1') as m1 \gset
select public.tdc_create_fixture_match(:'r2') as m2 \gset
select tests.sign_out();
-- One of its players scores it and sends it in: published at once
select p.user_id as m1home from public.tbl_matches m join public.tbl_entities e on e.id = m.home_entity_id
	join public.tbl_players p on p.id = e.solo_player_id where m.id = :'m1' \gset
select tests.sign_in(:'m1home');
select public.tdc_record_frame(:'m1', 1, '{"winner_side": "home", "result_event": "win"}');
select public.tdc_submit_card(:'m1');
select tests.sign_out();
select ok(private.tdc_is_published(:'m1'), 'the first match''s result is published by one side');
select rules as m1_rules from public.tbl_matches where id = :'m1' \gset

select tests.sign_in(:'dee');
select public.tdc_set_round_rules(:'r', 1, tests.rules('{"approval_mode": "none", "win_condition_target": 7}'), p_apply => true) as said \gset
select tests.sign_out();
select is((:'said'::jsonb) -> 'skipped', '[{"why": "its result is published", "round": 1, "frames": 1, "position": 1}]'::jsonb,
	'the published match is left alone, and said, rather than refusing the change');
select is(jsonb_array_length((:'said'::jsonb) -> 'changed'), 1, 'the other is changed');
select is((select rules from public.tbl_matches where id = :'m1'), :'m1_rules'::jsonb, 'the published match keeps its rules');
select is((select (rules ->> 'win_condition_target')::int from public.tbl_matches where id = :'m2'), 7, 'the other has the round''s');

-- Approved, where the director approves; and a director's score, published
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Bug Approved', tests.rules('{"approval_mode": "coordinator_approval"}')) as a \gset
select count(*) from public.tdc_add_walk_in_entrants(:'a', array['Ann', 'Ben', 'Cat', 'Dan']);
select public.tdc_generate_draw(:'a', true);
select fixture_id as a1 from public.tdc_tournament_draw(:'a') where round = 1 and position = 1 \gset
select fixture_id as a2 from public.tdc_tournament_draw(:'a') where round = 1 and position = 2 \gset
select public.tdc_create_fixture_match(:'a1') as am \gset
select public.tdc_create_fixture_match(:'a2') as pm \gset
select public.tdc_set_match_override(:'pm', 3, 0, 'Entered on the draw', 'final');
select public.tdc_record_frame(:'am', 1, '{"winner_side": "home", "result_event": "win"}');
select public.tdc_submit_card(:'am');
select public.tdc_approve_card(:'am');
select tests.sign_out();
select is(row(private.tdc_card_state(:'am') ->> 'state', private.tdc_is_published(:'pm'))::text,
	'(approved,t)', 'in a second tournament one match is approved, and the other''s score entered by the director is published');
select tests.sign_in(:'dee');
select is((select string_agg((x ->> 'position') || ' ' || (x ->> 'why'), ', ' order by (x ->> 'position'))
		from jsonb_array_elements(public.tdc_set_round_rules(:'a', 1,
			tests.rules('{"approval_mode": "coordinator_approval", "win_condition_target": 7}'), p_apply => true) -> 'skipped') x),
	'1 its result is approved, 2 its result is published', 'both are left alone, and said');


-- ─── FA23: the lag on a settled card ───

select throws_ok(format('select public.tdc_clear_match_lag(%L)', :'m1'),
	'This result is settled. It has to be sent back before the match can be changed.',
	'the lag is not cleared on a published card');
select throws_ok(format('select public.tdc_clear_match_lag(%L)', :'am'),
	'This result is settled. It has to be sent back before the match can be changed.',
	'nor on an approved one');
select throws_ok(format('select public.tdc_clear_match_lag(%L)', :'pm'),
	'This result is settled. It has to be sent back before the match can be changed.',
	'nor on a director''s published score');
select lives_ok(format('select public.tdc_clear_match_lag(%L)', :'m2'), 'a match still being played can have it cleared');
select tests.sign_out();


-- ─── FA29: a social match's time ───

select tests.sign_in(:'ann');
select public.tdc_create_match(:'pbob', tests.rules()) as social \gset
select public.tdc_set_match_referee(:'social', :'prae');
select tests.sign_in(:'rae');
select throws_ok(format('select public.tdc_set_match_time(%L, now())', :'social'),
	'A referee scores this match but can''t change when it is played. Ask whoever made it, or one of its players.',
	'a social match''s referee reads a referee''s words');
select tests.sign_in(:'bob');
select lives_ok(format('select public.tdc_set_match_time(%L, now())', :'social'), 'one of its players may change it');

select tests.sign_in(:'ann');
select public.tdc_start_match(array[:'pbob'::uuid, :'pcas'], array[:'prae'::uuid], 'team', tests.rules() || '{"approval_mode":"none"}', null, null, 'Bug Home', 'Bug Away') as tm \gset
select tests.sign_out();
select p.user_id as not_captain from public.tbl_players p
	where p.id in (:'pbob', :'pcas', :'prae') and not exists (
		select 1 from public.tbl_members mb where mb.player_id = p.id and mb.is_captain)
	order by p.display_name limit 1 \gset
select tests.sign_in(:'not_captain');
select throws_ok(format('select public.tdc_set_match_time(%L, now())', :'tm'),
	'Only whoever made this match and the teams'' captains can change when it is played.',
	'a social team match''s player reads a team match''s words');
select tests.sign_out();


-- ─── FA19: back onto a full team ───

select tests.sign_in(:'dee');
select public.tdc_create_league('Bug League', tests.rules('{"team_size": 2}')) as league \gset
select public.tdc_create_league_season(:'league', 'Spring') as season \gset
select public.tdc_update_league_season(:'season', p_max_reserves => 0, p_entry_mode => 'self_confirm');
select public.tdc_create_team(:'season', 'Alpha') as alpha \gset
select public.tdc_add_league_entrant(:'season', :'pann', :'alpha', true);
select public.tdc_add_league_entrant(:'season', :'pbob', :'alpha');
select tests.sign_in(:'bob');
select public.tdc_confirm_league_entry(:'season');
select public.tdc_withdraw_league_entry(:'season');
select tests.sign_in(:'dee');
select public.tdc_add_league_entrant(:'season', :'pcas', :'alpha');
select tests.sign_in(:'bob');
select is(public.tdc_league_show_interest(:'season'), 'active', 'a withdrawn player asking to come back onto a full team is back in');
select tests.sign_out();
select is((select row(status, team_id, is_captain)::text from public.tbl_league_season_entrants
		where league_season_id = :'season' and player_id = :'pbob'),
	'(active,,f)', 'active, on no team');
select is((select body from public.tbl_notifications where player_id = :'pbob' and kind = 'league_team_full'),
	'Alpha is full, so you are back in the league without a team. A captain can claim you.', 'and told so');
-- Captains claiming is stored and nothing reads it (design/competitions.md): off
update public.tbl_competitions set captains_claim = false where id = :'season';
select tests.sign_in(:'ann');
select public.tdc_set_team_player_active(:'alpha', :'pcas', false);
select lives_ok(format('select public.tdc_team_claim_player(%L, %L)', :'alpha', :'pbob'),
	'once there is room, their captain claims them');
select tests.sign_out();
select is((select row(e.team_id = :'alpha', c.captains_claim)::text from public.tbl_league_season_entrants e
		join public.tbl_competitions c on c.id = e.league_season_id
		where e.league_season_id = :'season' and e.player_id = :'pbob'),
	'(t,f)', 'back on the team, in a season where captains claiming is off');


-- ─── FA15: a category with a product switched off ───

select tests.sign_in(:'dee');
select public.tdc_save_shop_category(:'dc', null, 'Bug Snacks') as snacks \gset
select public.tdc_save_shop_category(:'dc', null, 'Bug Drinks') as drinks \gset
select public.tdc_save_shop_product(:'dc', null, :'snacks', 'Bug Crisps', 10, 'bar', false) as crisps \gset
select throws_ok(format('select public.tdc_delete_shop_category(%L)', :'snacks'),
	'Move its products to another category first: a category with products can''t be deleted, even if they are switched off.',
	'a product switched off still holds its category, and the words say so');
select public.tdc_save_shop_product(:'dc', :'crisps', :'drinks', 'Bug Crisps', 10, 'bar', false);
select lives_ok(format('select public.tdc_delete_shop_category(%L)', :'snacks'), 'moved, the category can be deleted');
select tests.sign_out();


-- ─── Removing a singles league player with a match made ───

select tests.sign_in(:'dee');
select public.tdc_create_league('Bug Singles League', tests.rules('{"team_size": 1}')) as sleague \gset
select public.tdc_create_league_season(:'sleague', 'Spring') as sseason \gset
select public.tdc_add_league_entrant(:'sseason', :'pann');
select public.tdc_add_league_entrant(:'sseason', :'pbob');
select public.tdc_add_league_entrant(:'sseason', :'pcas');
select public.tdc_generate_league_fixtures(:'sseason');
select tests.sign_out();
select f.id as sfx from public.tbl_league_fixtures f
	join public.tbl_league_season_entrants e on e.league_season_id = :'sseason' and e.player_id = :'pann'
		and e.team_id in (f.home_team_id, f.away_team_id)
	where f.league_season_id = :'sseason' and f.away_team_id is not null and f.home_team_id is not null
	limit 1 \gset
select id as eann from public.tbl_league_season_entrants where league_season_id = :'sseason' and player_id = :'pann' \gset
select tests.sign_in(:'dee');
select public.tdc_create_league_match(:'sfx') as slm \gset
select throws_ok(format('select public.tdc_remove_league_entrant(%L)', :'eann'),
	(select display_name from public.tbl_players where id = :'pann')
		|| ' has a match in this league, so their place can''t be removed. Mark them withdrawn instead.',
	'a player with a match made is refused in plain words');
select tests.sign_out();
select ok(exists (select 1 from public.tbl_league_season_entrants where id = :'eann'), 'and keeps their place');
select tests.sign_in(:'dee');
select public.tdc_create_league('Bug Singles Two', tests.rules('{"team_size": 1}')) as sleague2 \gset
select public.tdc_create_league_season(:'sleague2', 'Spring') as sseason2 \gset
select public.tdc_add_league_entrant(:'sseason2', :'pann') as eann2 \gset
select lives_ok(format('select public.tdc_remove_league_entrant(%L)', :'eann2'), 'one with no match made is removed');
select tests.sign_out();
select ok(not exists (select 1 from public.tbl_league_season_entrants where id = :'eann2'), 'and their place is gone');


-- ─── Taking back a settled card ───

select e.player_id as slm_home from public.tbl_league_fixtures f join public.tbl_league_season_entrants e on e.team_id = f.home_team_id
	where f.id = :'sfx' \gset
select e.player_id as slm_away from public.tbl_league_fixtures f join public.tbl_league_season_entrants e on e.team_id = f.away_team_id
	where f.id = :'sfx' \gset
select user_id as slm_home_u from public.tbl_players where id = :'slm_home' \gset
select user_id as slm_away_u from public.tbl_players where id = :'slm_away' \gset
select tests.sign_in(:'slm_home_u');
select public.tdc_record_frame(:'slm', 1, '{"winner_side": "home", "result_event": "win"}');
select public.tdc_submit_card(:'slm');
select tests.sign_in(:'slm_away_u');
select public.tdc_answer_card(:'slm', true);
select tests.sign_in(:'slm_home_u');
select throws_ok(format('select public.tdc_reopen_card(%L)', :'slm'),
	'Both players have agreed this card. Only the league director can change it now.',
	'a settled singles league card says who can change it');
select tests.sign_out();

-- A team night, both captains signed (as 037)
select tests.create_user('Bug H1') as h1 \gset
select tests.create_user('Bug H2') as h2 \gset
select tests.create_user('Bug A1') as a1 \gset
select tests.create_user('Bug A2') as a2 \gset
select tests.player_of(:'h1') as ph1 \gset
select tests.player_of(:'h2') as ph2 \gset
select tests.player_of(:'a1') as pa1 \gset
select tests.player_of(:'a2') as pa2 \gset
select tests.sign_in(:'dee');
select public.tdc_create_league('Bug Team League', tests.rules('{"team_size": 2}')) as tleague \gset
select public.tdc_create_league_season(:'tleague', 'Spring') as tseason \gset
select public.tdc_create_team(:'tseason', 'Hosts') as th \gset
select public.tdc_create_team(:'tseason', 'Guests') as tg \gset
select public.tdc_add_league_entrant(:'tseason', :'ph1', :'th', true);
select public.tdc_add_league_entrant(:'tseason', :'ph2', :'th');
select public.tdc_add_league_entrant(:'tseason', :'pa1', :'tg', true);
select public.tdc_add_league_entrant(:'tseason', :'pa2', :'tg');
select public.tdc_generate_league_fixtures(:'tseason');
select id as tfx from public.tbl_league_fixtures where league_season_id = :'tseason' and away_team_id is not null limit 1 \gset
select home_team_id = :'th'::uuid as hosts_home from public.tbl_league_fixtures where id = :'tfx' \gset
select public.tdc_set_league_fixture(:'tfx', p_home_team_id => :'th', p_away_team_id => :'tg') where not :'hosts_home'::boolean;
select public.tdc_create_league_match(:'tfx') as tnm \gset
select tests.sign_in(:'h1');
select public.tdc_set_match_squad(:'tnm', :'ph1');
select public.tdc_set_match_squad(:'tnm', :'ph2');
select public.tdc_set_lineup_slot(:'tnm', 1, :'ph1');
select public.tdc_set_lineup_slot(:'tnm', 2, :'ph2');
select public.tdc_lock_lineup(:'tnm');
select tests.sign_in(:'a1');
select public.tdc_set_match_squad(:'tnm', :'pa1');
select public.tdc_set_match_squad(:'tnm', :'pa2');
select public.tdc_set_lineup_slot(:'tnm', 1, :'pa1');
select public.tdc_set_lineup_slot(:'tnm', 2, :'pa2');
select public.tdc_lock_lineup(:'tnm');
select tests.sign_in(:'h1');
select public.tdc_record_frame(:'tnm', f.frame_no, jsonb_build_object('status', 'complete',
	'winner_side', case when f.frame_no <= 2 then 'home' else 'away' end, 'result_event', 'win'))
from public.tbl_frames f where f.match_id = :'tnm';
select public.tdc_submit_card(:'tnm');
select tests.sign_in(:'a1');
select public.tdc_submit_card(:'tnm');
select tests.sign_out();
select is(private.tdc_card_state(:'tnm') ->> 'state', 'agreed', 'a team night both captains signed');
select tests.sign_in(:'h1');
select throws_ok(format('select public.tdc_reopen_card(%L)', :'tnm'),
	'Both captains have signed this card. Only the league director can change it now.',
	'a settled team league card says the captains signed it');

select tests.sign_in(:'ann');
select public.tdc_record_frame(:'social', 1, '{"winner_side": "home", "result_event": "win"}');
select public.tdc_submit_card(:'social');
select tests.sign_in(:'bob');
select public.tdc_answer_card(:'social', true);
select throws_ok(format('select public.tdc_reopen_card(%L)', :'social'),
	'This scorecard is settled and can no longer be changed.',
	'a social one keeps its words');
select tests.sign_out();


-- ─── FA10: a level result, and Draws allowed ───

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Bug Level', tests.rules('{"approval_mode": "coordinator_approval"}')) as lt \gset
select count(*) from public.tdc_add_walk_in_entrants(:'lt', array['Ann', 'Ben', 'Cat', 'Dan']);
select public.tdc_generate_draw(:'lt', true);
select public.tdc_create_fixture_match(fixture_id) as lt1 from public.tdc_tournament_draw(:'lt') where round = 1 and position = 1 \gset
select public.tdc_create_fixture_match(fixture_id) as lt2 from public.tdc_tournament_draw(:'lt') where round = 1 and position = 2 \gset
select public.tdc_record_frame(:'lt1', 1, '{"winner_side": "home", "result_event": "win"}');
select public.tdc_record_frame(:'lt1', 2, '{"winner_side": "away", "result_event": "win"}');
select throws_ok(format('select public.tdc_approve_card(%L)', :'lt1'),
	'This match can''t end level: Draws allowed is off. Correct the score or send the card back.',
	'a tournament: a level card is not published with draws off');
select public.tdc_record_frame(:'lt1', 3, '{"winner_side": "home", "result_event": "win"}');
select is(public.tdc_approve_card(:'lt1') ->> 'state', 'approved', 'a card that is not level is');
select throws_ok(format($$ select public.tdc_set_match_override(%L, 2, 2, 'Entered on the draw', 'final') $$, :'lt2'),
	'This match can''t end level: Draws allowed is off. Correct the score or send the card back.',
	'nor a level score set as final');
select lives_ok(format($$ select public.tdc_set_match_override(%L, 2, 2, 'Entered on the draw', 'draft') $$, :'lt2'),
	'a level score may be kept as a draft');
select throws_ok(format('select public.tdc_approve_card(%L)', :'lt2'),
	'This match can''t end level: Draws allowed is off. Correct the score or send the card back.',
	'but not published from it');

select public.tdc_create_tournament('Bug Level Draws', tests.rules('{"approval_mode": "coordinator_approval", "draws_allowed": true}')) as ld \gset
select count(*) from public.tdc_add_walk_in_entrants(:'ld', array['Ann', 'Ben', 'Cat', 'Dan']);
select public.tdc_generate_draw(:'ld', true);
select public.tdc_create_fixture_match(fixture_id) as ld1 from public.tdc_tournament_draw(:'ld') where round = 1 and position = 1 \gset
select public.tdc_record_frame(:'ld1', 1, '{"winner_side": "home", "result_event": "win"}');
select public.tdc_record_frame(:'ld1', 2, '{"winner_side": "away", "result_event": "win"}');
select is(public.tdc_approve_card(:'ld1') ->> 'state', 'approved', 'with draws on, a level card is published');

-- A singles league: Publish is the score set as final
select public.tdc_create_league('Bug Level League', tests.rules('{"team_size": 1}')) as lvl \gset
select public.tdc_create_league_season(:'lvl', 'Spring') as lvs \gset
select public.tdc_add_league_entrant(:'lvs', :'pann');
select public.tdc_add_league_entrant(:'lvs', :'pbob');
select public.tdc_generate_league_fixtures(:'lvs');
select tests.sign_out();
select id as lvf from public.tbl_league_fixtures where league_season_id = :'lvs' and home_team_id is not null and away_team_id is not null limit 1 \gset
select tests.sign_in(:'dee');
select public.tdc_create_league_match(:'lvf') as lvm \gset
select throws_ok(format($$ select public.tdc_set_match_override(%L, 1, 1, 'Entered on the draw', 'final') $$, :'lvm'),
	'This match can''t end level: Draws allowed is off. Correct the score or send the card back.',
	'a league: a level score is not published with draws off');
select lives_ok(format($$ select public.tdc_set_match_override(%L, 2, 1, 'Entered on the draw', 'final') $$, :'lvm'),
	'one that is not level is');

select public.tdc_create_league('Bug Draws League', tests.rules('{"team_size": 1, "draws_allowed": true}')) as dvl \gset
select public.tdc_create_league_season(:'dvl', 'Spring') as dvs \gset
select public.tdc_add_league_entrant(:'dvs', :'pann');
select public.tdc_add_league_entrant(:'dvs', :'pbob');
select public.tdc_generate_league_fixtures(:'dvs');
select tests.sign_out();
select id as dvf from public.tbl_league_fixtures where league_season_id = :'dvs' and home_team_id is not null and away_team_id is not null limit 1 \gset
select tests.sign_in(:'dee');
select public.tdc_create_league_match(:'dvf') as dvm \gset
select lives_ok(format($$ select public.tdc_set_match_override(%L, 1, 1, 'Entered on the draw', 'final') $$, :'dvm'),
	'with draws on, a level score is published');
select tests.sign_out();


-- ─── The private helpers' search_path ───

select is(
	(select array_agg(p.proname::text || ' ' || coalesce(array_to_string(p.proconfig, ','), 'none') order by p.proname)
		from pg_proc p join pg_namespace n on n.oid = p.pronamespace
		where n.nspname = 'private' and p.proname in ('tdc_bracket_order', 'tdc_required_score_rank', 'tdc_editor_role', 'tdc_poster_rules')),
	array['tdc_bracket_order search_path=""', 'tdc_editor_role search_path=""', 'tdc_poster_rules search_path=""', 'tdc_required_score_rank search_path=""'],
	'the four helpers have an empty search_path');
select is(private.tdc_bracket_order(4), array[1, 4, 2, 3], 'and still work: the order of a draw');

select * from finish();
rollback;
