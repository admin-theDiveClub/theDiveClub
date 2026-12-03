-- The draw makes itself; matches start only when the director starts them;
-- entries stay open until a match is started (migration 20261128155859).
--
-- UV, 28 Nov: "the draw is made automatically as players are marked as
-- confirmed ... matches are not started automatically. TD will click on start
-- all to start a round." The draw itself (making, growing) is tested in 114.
begin;
\ir _helpers.psql
select plan(15);

select tests.create_user('Dbi Dee') as dee \gset
select tests.create_user('Dbi Ann') as ann \gset
select tests.create_user('Dbi Bob') as bob \gset
select tests.create_user('Dbi Cat') as cat \gset
select tests.create_user('Dbi Dan') as dan \gset

-- ─── No match starts by itself ───

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Dbi Cup', tests.rules(), p_entry_mode => 'self_confirm') as t \gset
select is((select create_matches from public.tbl_tournaments where id = :'t'), 'manual', 'a new tournament starts its matches by hand');
select throws_like(format($$ select public.tdc_update_tournament(%L, p_create_matches => 'automatic') $$, :'t'),
	'TDC (Error): a tournament''s matches are started by hand, so "create matches" is manual.', 'automatic is refused');
select tests.sign_out();
select is((select count(*)::int from public.tbl_tournaments where create_matches <> 'manual'), 0, 'no tournament starts matches by itself');

-- ─── Entering while the draw makes itself ───

select tests.sign_in(:'ann');
select public.tdc_enter_tournament(:'t', 'confirmed');
select tests.sign_out();
select tests.sign_in(:'bob');
select public.tdc_enter_tournament(:'t', 'confirmed');
select tests.sign_out();
select ok(exists (select 1 from public.tbl_tournament_fixtures where tournament_id = :'t'), 'two confirmed themselves: the draw is made');
select is((select count(*)::int from public.tbl_tournament_fixtures where tournament_id = :'t' and match_id is not null), 0,
	'and no match is started');
select is(private.tdc_tournament_status(:'t'), 'open', 'a draw alone: still Open');

select tests.sign_in(:'cat');
select is((select may_enter from public.tdc_my_entry(:'t')), true, 'a draw alone: a player may still enter');
select lives_ok(format($$ select public.tdc_enter_tournament(%L, 'confirmed') $$, :'t'), 'and does');
select tests.sign_out();
select ok(exists (select 1 from public.tbl_tournament_fixtures f where f.tournament_id = :'t'
	and (f.home_entrant_id, f.away_entrant_id) is not null
	and (select id from public.tbl_tournament_entrants where tournament_id = :'t' and player_id = tests.player_of(:'cat'))
		in (f.home_entrant_id, f.away_entrant_id)), 'and is put in the draw');

-- Resolving starts nothing either.
select tests.sign_in(:'dee');
select public.tdc_resolve_draw(:'t');
select is((select count(*)::int from public.tbl_tournament_fixtures where tournament_id = :'t' and match_id is not null), 0,
	'resolving the draw starts no match');

-- ─── Start round: from then on it has started ───

select public.tdc_create_fixture_match(f.id) from public.tbl_tournament_fixtures f
	where f.tournament_id = :'t' and f.home_entrant_id is not null and f.away_entrant_id is not null
		and f.match_id is null and f.advanced_entrant_id is null;
select tests.sign_out();
select is(private.tdc_tournament_status(:'t'), 'in_progress', 'a match started: In progress');

select tests.sign_in(:'dan');
select is((select may_enter from public.tdc_my_entry(:'t')), false, 'started: nobody may enter');
select is((select why_not from public.tdc_my_entry(:'t')), 'This tournament has already started.', 'and it says why');
select throws_ok(format($$ select public.tdc_enter_tournament(%L, 'confirmed') $$, :'t'),
	'This tournament has already started.', 'entering is refused');
select tests.sign_out();

-- The helper cannot be called through the API.
select is(has_function_privilege('authenticated', 'private.tdc_tournament_play_started(uuid)', 'execute'), false,
	'the started helper is not callable by a signed-in user');

select * from finish();
rollback;
