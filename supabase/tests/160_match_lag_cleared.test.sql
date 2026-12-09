-- The lag set back to nobody (migration 20261209065452; UV, 9 Dec: "Lag
-- should be able to be set back to none"). The director clears it from the
-- match's card; anybody who may not edit the match is refused; signed out it
-- cannot be called.
begin;
\ir _helpers.psql
select plan(5);

select tests.create_user('Clear Dee') as dee \gset
select tests.create_user('Clear Ann') as ann \gset
select tests.create_user('Clear Bob') as bob \gset
select tests.create_user('Clear Sam') as sam \gset

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Lag Cleared', tests.rules('{"track_breaks": true}')) as t \gset
select public.tdc_add_entrant(:'t', tests.player_of(:'ann'), 'confirmed');
select public.tdc_add_entrant(:'t', tests.player_of(:'bob'), 'confirmed');
select public.tdc_generate_draw(:'t', p_replace => true);
select fixture_id as f from public.tdc_tournament_draw(:'t') where round = 1 \gset
select public.tdc_create_fixture_match(:'f') as m \gset
select public.tdc_update_match_settings(:'m', (select rules from public.tbl_matches where id = :'m'), 'home');
select is((select first_break_side from public.tbl_matches where id = :'m'), 'home', 'the lag is set');
select tests.sign_out();

-- Somebody not on the match, not running it: refused, the lag kept
select tests.sign_in(:'sam');
select throws_ok(format('select public.tdc_clear_match_lag(%L)', :'m'), 'You are not on this match and cannot change its settings.', 'a stranger cannot clear the lag');
select tests.sign_out();
select is((select first_break_side from public.tbl_matches where id = :'m'), 'home', 'the lag is still set');

-- The director clears it
select tests.sign_in(:'dee');
select public.tdc_clear_match_lag(:'m');
select tests.sign_out();
select is((select first_break_side from public.tbl_matches where id = :'m'), null, 'the lag is back to nobody');

select ok(not has_function_privilege('anon', 'public.tdc_clear_match_lag(uuid)', 'execute'), 'not callable signed out');

select * from finish();
rollback;
