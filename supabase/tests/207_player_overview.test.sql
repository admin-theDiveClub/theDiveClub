-- The profile's first screens (migration 20261218150000_player_overview): the
-- field for Where you stand, and a player's tournaments with their place.
begin;
\ir _helpers.psql
select plan(14);

select tests.create_user('Pov Dee') as dee \gset
select tests.create_user('Pov Ann') as ann \gset
select tests.create_user('Pov Bob') as bob \gset
select tests.player_of(:'ann') as pa \gset
select tests.player_of(:'bob') as pb \gset

-- ─── Signed in only ───
select tests.sign_in_anon();
select throws_ok($$ select public.tdc_player_field() $$, '42501', null, 'a visitor cannot read the field');
select throws_ok(format($$ select public.tdc_player_events(%L) $$, :'pa'), '42501', null, 'nor anybody''s events');
select tests.sign_out();

-- ─── A tournament of two, scored on the draw: 15-10 to Ann ───
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Pov Cup', tests.rules()) as t \gset
select public.tdc_add_entrant(:'t', :'pa', 'confirmed');
select public.tdc_add_entrant(:'t', :'pb', 'confirmed');
select public.tdc_generate_draw(:'t', p_replace => true);
select fixture_id as f1 from public.tdc_tournament_draw(:'t') where round = 1 and position = 1 \gset
select public.tdc_create_fixture_match(:'f1') as m1 \gset
select case when home_player_id = :'pa' then 'home' else 'away' end as ann_side from public.tbl_matches where id = :'m1' \gset
select public.tdc_set_match_override(:'m1',
	case when :'ann_side' = 'home' then 15 else 10 end,
	case when :'ann_side' = 'home' then 10 else 15 end, 'Entered on the draw', 'final');
select tests.sign_out();

select tests.sign_in(:'bob');
select is(jsonb_array_length(public.tdc_player_events(:'pa')->'tournaments'), 1, 'Ann played one tournament');
select is((public.tdc_player_events(:'pa')->'tournaments'->0->>'place')::int, 1, 'and won it: a title');
select is((public.tdc_player_events(:'pb')->'tournaments'->0->>'place')::int, 2, 'Bob was second');
select is(public.tdc_player_events(:'pa')->'tournaments'->0->>'name', 'Pov Cup', 'it is named');
select is(jsonb_array_length(public.tdc_player_events(tests.player_of(:'dee'))->'tournaments'), 0,
	'whoever played none has none');

-- The entered score counts towards the win rate: 25 frames, over the 20 needed
select ok(public.tdc_player_field()->'spokes'->'win' @> '[0.6]'::jsonb, 'Ann''s 15 of 25 is in the field''s win rates');
select ok(public.tdc_player_field()->'spokes'->'win' @> '[0.4]'::jsonb, 'and Bob''s 10 of 25');
select is((public.tdc_player_field()->>'min')::int, 20, 'the field needs 20 chances a spoke');
select tests.sign_out();

-- ─── A social match of 20 frames, all broken by the home player ───
-- Home wins 15 of them, the first a break & finish
select tests.sign_in(:'ann');
select public.tdc_create_match(:'pb', tests.rules('{"track_breaks": true, "break_finish_enabled": true, "break_determination": "lag_each_frame", "win_condition_type": "fixed_frames", "win_condition_target": 20, "draws_allowed": true}')) as s \gset
select set_config('pov.s', :'s', false);
do $$
declare
	v_m uuid := current_setting('pov.s')::uuid;
begin
	for i in 1..20 loop
		perform public.tdc_record_frame(v_m, i, jsonb_build_object('status', 'complete', 'break_side', 'home',
			'winner_side', case when i <= 15 then 'home' else 'away' end,
			'result_event', case when i = 1 then 'break_and_finish' else 'win' end));
	end loop;
end;
$$ language plpgsql;
select public.tdc_submit_card(:'s');
select tests.sign_out();
select tests.sign_in(:'bob');
select public.tdc_answer_card(:'s', true);

-- The home player broke 20 and won 15 of them, one a break & finish
select ok(public.tdc_player_field()->'spokes'->'own' @> '[0.75]'::jsonb, 'own break: 15 of 20');
select ok(public.tdc_player_field()->'spokes'->'bf' @> '[0.05]'::jsonb, 'break & finish: 1 of 20 breaks');
select ok(public.tdc_player_field()->'spokes'->'lag' @> '[1]'::jsonb and public.tdc_player_field()->'spokes'->'lag' @> '[0]'::jsonb,
	'lags: one broke all 20, the other none');
select ok(public.tdc_player_field()->'spokes'->'their' @> '[0.25]'::jsonb, 'on the opponent''s break: 5 of 20');
select tests.sign_out();

select * from finish();
rollback;
