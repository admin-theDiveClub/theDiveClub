-- The one list of leagues and tournaments, and the match list that says what
-- each match belongs to (migration 20261208064541; docs/design/new-ui.md §6,
-- chunk P8).
--
--   tdc_competitions_list: a league season and a tournament in one shape.
--     Who sees what (UV, 11 Dec; migration 20261211154432):
--       one I run or am in, and every one Visible to public, whatever its
--       status, however players get in, its poster shared or not
--     signed out: the public ones only, none of them mine. A league night's
--     own tournament is left out (Claude's, P8). It says how I stand in
--     each, and whether I run it.
--   tdc_my_match_list: tdc_my_matches' rows, each with what the match
--     belongs to (league, tournament or social) and that competition's name.
begin;
\ir _helpers.psql
select plan(39);

select tests.create_user('List Dee') as dee \gset
select tests.create_user('List Pat') as pat \gset
select tests.create_user('List Sam') as sam \gset
select tests.player_of(:'pat') as pat_p \gset
select tests.player_of(:'sam') as sam_p \gset

select tests.runs_many(:'dee');
select tests.sign_in(:'dee');
select public.tdc_create_tournament('List Listed', tests.rules(),
	p_entry_mode => 'interested', p_is_listed => true) as listed \gset
select public.tdc_create_tournament('List Hidden', tests.rules(),
	p_entry_mode => 'interested') as hidden \gset
select 'List League ' || md5(random()::text) as league_name \gset
select public.tdc_create_league(:'league_name', tests.rules('{"team_size": 1, "discipline": "9ball"}')) as l \gset
select public.tdc_create_league_season(:'l', 'Spring') as s \gset
select public.tdc_create_tournament('List Running', tests.rules(), p_is_listed => true) as running \gset
select public.tdc_create_league('List Closed ' || md5(random()::text), tests.rules('{"team_size": 1}')) as lc \gset
select public.tdc_create_league_season(:'lc', 'Spring') as sc \gset
select tests.sign_out();

update public.tbl_competitions set is_listed = true, entry_mode = 'interested' where id = :'s';
update public.tbl_competitions set is_listed = true, entry_mode = 'director_only' where id = :'sc';
-- Public, but running, entry "I add everybody" and its poster hidden: the old
-- rule left it off everyone's list but its players'
update public.tbl_competitions set entry_mode = 'director_only', status = 'in_progress', status_manual = true where id = :'running';
update public.tbl_posters set is_public = false where competition_id = :'running';

-- ─── Signed out ───

select tests.sign_in_anon();
select ok(exists (select 1 from public.tdc_competitions_list() where id = :'listed'),
	'a signed-out visitor finds a public tournament on the list');
select is((select count(*)::int from public.tdc_competitions_list() where id in (:'s', :'sc', :'running')), 3,
	'and every public league and tournament, whatever its status or way in, its poster hidden or not');
select ok(not exists (select 1 from public.tdc_competitions_list() where id = :'hidden'),
	'but not one that is not visible to the public');
select ok(not exists (select 1 from public.tdc_competitions_list() where mine or i_run_it or my_status is not null),
	'none of it theirs');
select throws_ok($$ select * from public.tdc_my_match_list() $$,
	'42501', null, 'nor the match list');
select tests.sign_out();

-- ─── Whoever runs them ───

select tests.sign_in(:'dee');
select is((select kind || ' ' || name || ' ' || i_run_it || ' ' || mine from public.tdc_competitions_list() where id = :'listed'),
	'tournament List Listed true true', 'whoever runs a tournament has it on the list, as theirs');
select ok(exists (select 1 from public.tdc_competitions_list() where id = :'hidden'),
	'and one that is not visible to the public too');
select is((select kind || ' ' || season || ' ' || discipline || ' ' || team_size || ' ' || i_run_it from public.tdc_competitions_list() where id = :'s'),
	'league Spring 9ball 1 true', 'a league season is a row of the same shape: its kind, season, discipline and team size');
select is((select name from public.tdc_competitions_list() where id = :'s'), :'league_name',
	'named as the league, not the season');
select ok(exists (select 1 from public.tdc_competitions_list() where id = :'sc'),
	'whoever runs a league only they may enter players into still has it');
select is((select my_status from public.tdc_competitions_list() where id = :'listed'), null,
	'running it is not being in it: no standing of their own');
select tests.sign_out();

-- ─── A player who is in none of them ───

select tests.sign_in(:'sam');
select is((select mine || ' ' || i_run_it from public.tdc_competitions_list() where id = :'listed'),
	'false false', 'a player finds a tournament open for entry, not theirs');
select ok(not exists (select 1 from public.tdc_competitions_list() where id = :'hidden'),
	'a tournament that is not visible is not on their list');
select is((select mine || ' ' || needs_me from public.tdc_competitions_list() where id = :'s'),
	'false false', 'a listed league that takes names is found, not theirs');
select ok(exists (select 1 from public.tdc_competitions_list() where id = :'sc'),
	'so is a public league only its director enters players into');
select ok(exists (select 1 from public.tdc_competitions_list() where id = :'running'),
	'and a public tournament that is running, with no way to enter and its poster hidden');
select is((select count(*)::int from public.tdc_competitions_list(1)), 1,
	'the limit is kept');
select tests.sign_out();

-- ─── Entered ───

select tests.sign_in(:'pat');
select public.tdc_enter_tournament(:'listed');
select is((select mine || ' ' || my_status from public.tdc_competitions_list() where id = :'listed'),
	'true interested', 'a name down makes it theirs, and says how they stand');
select is((select interested || ' ' || confirmed from public.tdc_competitions_list() where id = :'listed'),
	'1 0', 'the places are counted: one name down, none confirmed');
select tests.sign_out();

select tests.put_league_entrant(:'s', :'pat_p', 'active');
select tests.put_league_entrant(:'sc', :'pat_p', 'active');
select tests.sign_in(:'pat');
select is((select mine || ' ' || my_status from public.tdc_competitions_list() where id = :'s'),
	'true active', 'in a league: theirs, with their standing');
select is((select needs_me from public.tdc_competitions_list() where id = :'s'),
	(select confirmed_at is null from public.tdc_my_leagues() where league_season_id = :'s'),
	'it waits on them exactly when their own list of leagues says they have not confirmed');
select is((select confirmed from public.tdc_competitions_list() where id = :'s'), 1,
	'the league counts them in');
select ok(exists (select 1 from public.tdc_competitions_list() where id = :'sc'),
	'a league they are in is on their list whoever may enter players');
select tests.sign_out();

-- ─── A league night's own tournament ───

select tests.sign_in(:'dee');
select is((select count(*)::int from public.tdc_competitions_list() where id in (:'listed', :'hidden', :'s', :'sc')), 4,
	'the director has all four');
select tests.sign_out();
insert into public.tbl_stages (competition_id, position, name, format)
	select :'s', coalesce(max(position), 0) + 1, 'Night 1', 'round_robin' from public.tbl_stages where competition_id = :'s'
	returning id as night \gset
update public.tbl_competitions set night_stage_id = :'night' where id = :'hidden';
select tests.sign_in(:'dee');
select ok(not exists (select 1 from public.tdc_competitions_list() where id = :'hidden'),
	'a tournament that is a league night''s draw is left off: it is reached from its league');
select tests.sign_out();

-- ─── The match list ───

select tests.sign_in(:'pat');
select public.tdc_create_match(:'sam_p', tests.rules()) as social \gset
select public.tdc_create_match(:'sam_p', tests.rules()) as drawn \gset
select tests.sign_out();
select tests.put_on_draw(:'listed', 1, :'drawn');

select tests.sign_in(:'pat');
select is((select kind from public.tdc_my_match_list() where id = :'social'), 'social',
	'a match that belongs to nothing is social');
select is((select competition_id::text || ' ' || coalesce(competition, '') from public.tdc_my_match_list() where id = :'social'), null,
	'and names no competition');
select is((select kind || ' ' || competition from public.tdc_my_match_list() where id = :'drawn'),
	'tournament List Listed', 'a match on a draw says its tournament');
select is((select competition_id from public.tdc_my_match_list() where id = :'drawn'), :'listed'::uuid,
	'and gives its id, for the link');
select is((select doubles from public.tdc_my_match_list() where id = :'drawn'), false,
	'a singles match is not doubles');
select is((select count(*)::int from public.tdc_my_match_list()), (select count(*)::int from public.tdc_my_matches()),
	'the same matches as tdc_my_matches: which are mine is decided there');
select is(
	(select opponent || ' ' || status || ' ' || my_side || ' ' || needs_me from public.tdc_my_match_list() where id = :'drawn'),
	(select opponent || ' ' || status || ' ' || my_side || ' ' || needs_me from public.tdc_my_matches() where id = :'drawn'),
	'and each row says of the match what tdc_my_matches says');
select is((select count(*)::int from public.tdc_my_match_list(1)), 1,
	'the limit is kept');
select tests.sign_out();

-- The other side's picture (20261215090000), as a profile's matches have it
update public.tbl_players set avatar_path = :'sam_p' || '/face.webp' where id = :'sam_p';
select tests.sign_in(:'pat');
select is((select opponent_avatar from public.tdc_my_match_list() where id = :'social'), :'sam_p' || '/face.webp',
	'the opponent''s picture comes with the match');
select is((select opponent_player_id from public.tdc_my_match_list() where id = :'social'), :'sam_p'::uuid,
	'and who they are, for their profile');
select is_empty($$ select l.id from public.tdc_my_match_list() l
	join jsonb_array_elements(public.tdc_player_profile((select id from public.tbl_players where user_id = auth.uid())) -> 'matches') p on (p ->> 'match_id')::uuid = l.id
	where (l.opponent_player_id::text, l.opponent_avatar, l.opponent_team_picture) is distinct from (p ->> 'opponent_player_id', p ->> 'opponent_avatar', p ->> 'opponent_team_picture') $$,
	'both as tdc_player_profile says them');
select tests.sign_out();
update public.tbl_matches set referee_player_id = (select id from public.tbl_players where user_id = :'dee') where id = :'drawn';
select tests.sign_in(:'dee');
select is((select refereeing::text || coalesce(opponent_player_id::text, ' nobody') from public.tdc_my_match_list() where id = :'drawn'), 'true nobody',
	'a match I referee has no opponent of mine');
select tests.sign_out();

select tests.sign_in(:'sam');
select is((select kind from public.tdc_my_match_list() where id = :'drawn'), 'tournament',
	'the other player has it too');
select tests.sign_out();

select tests.sign_in(:'dee');
select ok(not exists (select 1 from public.tdc_my_match_list() where id = :'social'),
	'somebody else''s social match is not on my list');
select tests.sign_out();

select * from finish();
rollback;
