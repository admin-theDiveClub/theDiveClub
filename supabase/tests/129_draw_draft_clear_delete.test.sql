-- A draft draw, Clear draw, and the site owner deleting a tournament
-- (migration 20261129114518).
--
-- UV, 29 Nov: Clear draw takes the draw away and it stays away until the
-- director generates one; a draw is a draft until a match is started, and
-- while it is the seeds may change and the draw is made again. Only the site
-- owner may delete a tournament, and its matches go with it. UV, 10 Dec
-- (20261210131229): no draw makes itself; the format and third place are
-- fixed once the draw is filled (cleared first to change them); once a
-- match is started the draw is locked, Clear to start its way back.
begin;
\ir _helpers.psql
select plan(31);

select tests.create_user('Ddc Dee') as dee \gset
select tests.create_user('Ddc Site') as site \gset
select tests.create_user('Ddc Stranger') as stranger \gset
select tests.create_user('Ddc Ann') as ann \gset
select tests.create_user('Ddc Bob') as bob \gset
select tests.create_user('Ddc Cat') as cat \gset
select tests.create_user('Ddc Dan') as dan \gset
select tests.create_user('Ddc Eve') as eve \gset

insert into public.tbl_venue_staff (venue_id, user_id, role)
select v.id, :'site', 'owner' from public.tbl_venues v where v.slug = 'the-dive-club';

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Ddc Cup', tests.rules()) as t \gset
select public.tdc_add_entrant(:'t', tests.player_of(:'ann'), 'confirmed') as ea \gset
select public.tdc_add_entrant(:'t', tests.player_of(:'bob'), 'confirmed') as eb \gset
select public.tdc_add_entrant(:'t', tests.player_of(:'cat'), 'confirmed') as ec \gset
select public.tdc_add_entrant(:'t', tests.player_of(:'dan'), 'confirmed') as ed \gset

-- ─── Draft and live ───

select is(public.tdc_draw_state(:'t'), 'none', 'four confirmed: no draw makes itself');
select public.tdc_generate_draw(:'t', true);

-- ─── The format of a filled draw ───

select throws_ok(format($$ select public.tdc_update_tournament(%L, p_format => 'double_elimination') $$, :'t'),
	'The draw is filled, so the format is fixed. Clear the draw first to change it.', 'a filled draw''s format is fixed');
select is(private.tdc_tournament_status(:'t'), 'ready', 'the draw filled: Ready to start');
select public.tdc_clear_draw(:'t');
select lives_ok(format($$ select public.tdc_update_tournament(%L, p_format => 'double_elimination') $$, :'t'),
	'cleared, the format may change');
select public.tdc_generate_draw(:'t', true);
select is((select count(*)::int from public.tbl_tournament_fixtures where tournament_id = :'t'), 6,
	'and the new draw is double elimination, its 2N-2 fixtures for four places');
select is((select count(distinct e)::int from public.tbl_tournament_fixtures f,
		unnest(array[f.home_entrant_id, f.away_entrant_id]) e
		where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and e is not null), 4,
	'the same four players');

select public.tdc_clear_draw(:'t');
select public.tdc_update_tournament(:'t', p_format => 'single_elimination');
select lives_ok(format($$ select public.tdc_update_tournament(%L, p_third_place => true) $$, :'t'),
	'with no draw, third place may change');
select public.tdc_generate_draw(:'t', true);
select is((select count(*)::int from public.tbl_tournament_fixtures where tournament_id = :'t' and bracket = 'third_place'), 1,
	'and the new draw has its third-place playoff');

-- ─── New seeds remake a draft ───

select public.tdc_set_seeds(:'t', array[:'ed', :'ec', :'eb', :'ea']::uuid[]);
select is((select seed from public.tbl_tournament_entrants where id = :'ed'), 1, 'Dan is seed 1');
select ok(exists (select 1 from public.tbl_tournament_fixtures where tournament_id = :'t'
		and bracket = 'main' and round = 1 and position = 1 and home_entrant_id = :'ed'),
	'and the draw is made again with Dan at the top');

-- ─── Clear draw: it stays cleared ───

select tests.sign_out();
select tests.sign_in(:'stranger');
select throws_like(format($$ select public.tdc_clear_draw(%L) $$, :'t'), 'Only the people running%', 'a stranger cannot clear the draw');
select throws_like(format($$ select public.tdc_update_tournament(%L, p_format => 'round_robin') $$, :'t'), 'Only the people running%',
	'nor change the format');
select tests.sign_out();

select tests.sign_in(:'dee');
select lives_ok(format($$ select public.tdc_clear_draw(%L) $$, :'t'), 'the director clears a draft');
select is(public.tdc_draw_state(:'t'), 'none', 'no draw');
select is((select count(*)::int from public.tbl_tournament_entrants where tournament_id = :'t'), 4, 'the entrants stay');
select public.tdc_add_entrant(:'t', tests.player_of(:'eve'), 'confirmed') as ee \gset
select is(public.tdc_draw_state(:'t'), 'none', 'a fifth confirmed: no draw made by itself after a clear');
select lives_ok(format($$ select public.tdc_update_tournament(%L, p_format => 'round_robin') $$, :'t'),
	'with no draw the format changes freely');
select is(public.tdc_draw_state(:'t'), 'none', 'and still no draw is made');

select public.tdc_update_tournament(:'t', p_format => 'single_elimination');
select public.tdc_generate_draw(:'t');
select is((select auto_draw from public.tbl_tournaments where id = :'t'), true, 'Generate still sets auto_draw (no longer read since 20261210131229)');
select public.tdc_set_entrant(:'ee', 'interested');
select public.tdc_set_entrant(:'ee', 'confirmed');
select ok(exists (select 1 from public.tbl_tournament_fixtures f where f.tournament_id = :'t'
		and :'ee' in (f.home_entrant_id, f.away_entrant_id)), 'and the draw follows the confirmed again');

-- ─── Live: the format is fixed ───

select public.tdc_create_fixture_match(f.id) as m from public.tbl_tournament_fixtures f
	where f.tournament_id = :'t' and f.home_entrant_id is not null and f.away_entrant_id is not null
		and f.match_id is null and f.advanced_entrant_id is null
	order by f.round, f.position limit 1 \gset
select is(public.tdc_draw_state(:'t'), 'live', 'a match started: live');
select throws_like(format($$ select public.tdc_update_tournament(%L, p_format => 'double_elimination') $$, :'t'),
	'The draw is filled, so the format is fixed.%', 'a live draw''s format is fixed');
select throws_like(format($$ select public.tdc_update_tournament(%L, p_third_place => false) $$, :'t'),
	'The draw is filled, so the format is fixed.%', 'and its third place');

select public.tdc_record_frame(:'m', 1, '{"winner_side": "home", "result_event": "win"}');
select throws_like(format($$ select public.tdc_clear_draw(%L) $$, :'t'),
	'The first round has started, so the draw is locked.%', 'a live draw is not cleared: Clear to start puts it back');

-- ─── Draft or live, to a stranger ───

select tests.sign_out();
select is(public.tdc_draw_state(:'t'), null, 'signed out, a tournament not public: nothing');
select tests.sign_in(:'dee');
select public.tdc_update_tournament(:'t', p_is_listed => true);
select tests.sign_out();
select is(public.tdc_draw_state(:'t'), 'live', 'visible to public: a stranger reads it');

-- ─── Deleting a tournament ───

select tests.sign_in(:'dee');
select is(public.tdc_may_delete_tournament(:'t'), false, 'the director may not delete it');
select throws_like(format($$ select public.tdc_delete_tournament(%L) $$, :'t'), 'Only the site owner%', 'and is refused');
select tests.sign_out();

select tests.sign_in(:'site');
select is(public.tdc_may_delete_tournament(:'t'), true, 'the site owner may');
select public.tdc_delete_tournament(:'t');
select ok(not exists (select 1 from public.tbl_tournaments where id = :'t')
		and not exists (select 1 from public.tbl_tournament_entrants where tournament_id = :'t')
		and not exists (select 1 from public.tbl_tournament_fixtures where tournament_id = :'t'),
	'the tournament, its entrants and its draw are gone');
-- The record is readable only by the match's players; read it as the test.
select tests.sign_out();
select ok(not exists (select 1 from public.tbl_matches where id = :'m')
		and exists (select 1 from public.tbl_deleted_matches where match_id = :'m'),
	'its match is deleted and recorded');

select * from finish();
rollback;
