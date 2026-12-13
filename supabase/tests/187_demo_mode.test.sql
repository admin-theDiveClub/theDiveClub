-- Demo mode (20261213160000; docs/design/home-cue-sports.md §5, step 7):
--
--   what is done in a demo is answered as it would be, and nothing is kept
--   the same ids and the same draw at every run
--   a refusal is the real one, and does not stop the rest
--   a page's own read of a table, under the reader's own rights
--   money, sign-in and codes are off; nobody signed out
--   outside a demo an id is any id
begin;
\ir _helpers.psql
select plan(21);

select tests.create_user('Dm Dee') as dee \gset
select tests.create_user('Dm Ann') as ann \gset
select tests.player_of(:'dee') as pdee \gset

-- The acts of a demo so far, and one question with them
create table tests.demo (n integer, act jsonb);
grant all on tests.demo to authenticated;
create function tests.ask(p_fn text, p_args jsonb default '{}') returns jsonb language plpgsql as $$
declare
	v_n integer := (select coalesce(max(n), 0) + 1 from tests.demo);
	v_got jsonb;
begin
	-- As scripts/demo.js: an act that went through joins the list
	v_got := public.tdc_demo((select coalesce(jsonb_agg(act order by n), '[]') from tests.demo), jsonb_build_array(jsonb_build_object('n', v_n, 'fn', p_fn, 'args', p_args)));
	if (v_got #>> '{answers,0,wrote}')::boolean then
		insert into tests.demo values (v_n, jsonb_build_object('n', v_n, 'fn', p_fn, 'args', p_args));
	end if;
	return v_got #> '{answers,0}' || jsonb_build_object('lost', v_got -> 'lost');
end;
$$;
grant execute on function tests.ask(text, jsonb) to authenticated;

-- ─── 1. A tournament, made and run in a demo ───
select tests.sign_in(:'dee');
select tests.ask('tdc_create_tournament', jsonb_build_object('p_name', 'Demo Night', 'p_rules', tests.rules())) ->> 'data' as t \gset
select ok(:'t' ~ '^de3[0-9a-f]{5}-[0-9a-f]{4}-[0-9a-f]{4}-8000-', 'a thing made in a demo has the demo''s own id');
select is((tests.ask('tdc_competition_view', jsonb_build_object('p_competition_id', :'t')) #>> '{data,competition,name}'), 'Demo Night', 'it is read back');
select tests.sign_out();
select is((select count(*) from public.tbl_competitions where name = 'Demo Night'), 0::bigint, 'and is not kept');
select tests.sign_in(:'dee');
select is(jsonb_array_length(tests.ask('tdc_add_walk_in_entrants', jsonb_build_object('p_tournament_id', :'t', 'p_names', jsonb_build_array('Ann D', 'Ben D', 'Cat D', 'Dan D'), 'p_status', 'confirmed')) -> 'data'), 4, 'a table of answers, a list of words for arguments');
select is(tests.ask('tdc_generate_draw', jsonb_build_object('p_tournament_id', :'t', 'p_confirmed_only', true)) -> 'error', null, 'its draw filled');
select tests.ask('tdc_shuffle_draw', jsonb_build_object('p_tournament_id', :'t')) as shuffled \gset
select tests.ask('tdc_tournament_draw', jsonb_build_object('p_tournament_id', :'t')) -> 'data' as d1 \gset
select is(tests.ask('tdc_tournament_draw', jsonb_build_object('p_tournament_id', :'t')) -> 'data', :'d1'::jsonb, 'the same draw at every question, ids and all');
select is(jsonb_array_length(:'d1'::jsonb), 3, 'four players, three matches');
select tests.ask('tdc_update_tournament', jsonb_build_object('p_tournament_id', :'t', 'p_status', 'in_progress')) as s \gset
select tests.ask('tdc_create_fixture_match', jsonb_build_object('p_fixture_id', (select x ->> 'fixture_id' from jsonb_array_elements(:'d1'::jsonb) x where x ->> 'round' = '1' order by x ->> 'position' limit 1))) ->> 'data' as m \gset
select is(tests.ask('tdc_set_match_override', jsonb_build_object('p_match_id', :'m', 'p_home_score', 5, 'p_away_score', 2, 'p_reason', 'Demo', 'p_mode', 'final')) -> 'error', null, 'a match scored');
select tests.ask('tdc_resolve_draw', jsonb_build_object('p_tournament_id', :'t')) as r \gset
select ok((select bool_or(x ->> 'round' = '2' and (x ->> 'home_name' is not null or x ->> 'away_name' is not null)) from jsonb_array_elements(tests.ask('tdc_tournament_draw', jsonb_build_object('p_tournament_id', :'t')) -> 'data') x), 'and its winner through');

-- ─── 2. A refusal ───
select is(tests.ask('tdc_set_entrant', jsonb_build_object('p_entrant_id', :'t', 'p_status', 'confirmed')) #>> '{error,code}', 'P0001', 'a refusal is said as it is');
select is(tests.ask('tdc_nothing') #>> '{error,code}', '42883', 'and what does not exist does not');
select is(tests.ask('tdc_set_entrant', jsonb_build_object('p_entrant_id', :'t', 'p_status', 'confirmed')) -> 'lost', '[]'::jsonb, 'neither joins the acts');

-- ─── 3. A page's own read ───
select is(public.tdc_demo((select jsonb_agg(act order by n) from tests.demo), jsonb_build_array(jsonb_build_object('n', 900, 'read', jsonb_build_object(
		'table', 'tbl_tournament_fixtures', 'cols', '["round"]'::jsonb, 'with', jsonb_build_array(jsonb_build_object('table', 'tbl_tournaments', 'by', 'tournament_id', 'cols', '["name"]'::jsonb)),
		'where', jsonb_build_array(jsonb_build_object('col', 'match_id', 'eq', :'m')))))) #> '{answers,0,data}',
	'[{"round": 1, "tbl_tournaments": {"name": "Demo Night"}}]'::jsonb, 'a row with its linked row inside');
select is(jsonb_array_length(public.tdc_demo((select jsonb_agg(act order by n) from tests.demo), jsonb_build_array(jsonb_build_object('n', 901, 'read', jsonb_build_object(
		'table', 'tbl_tournaments', 'cols', '["name"]'::jsonb, 'with', jsonb_build_array(jsonb_build_object('table', 'tbl_tournament_fixtures', 'of', 'tournament_id', 'cols', '["round"]'::jsonb)),
		'where', jsonb_build_array(jsonb_build_object('col', 'id', 'eq', :'t')))))) #> '{answers,0,data,0,tbl_tournament_fixtures}'), 3, 'and the rows that point at one, as a list');
select ok((public.tdc_demo('[]', '[{"n": 1, "read": {"table": "tbl_payment_accounts; drop"}}]') #>> '{answers,0,error,message}') like '%is not a table of the site.', 'a table by its name alone');
select is(public.tdc_demo('[]', jsonb_build_array(jsonb_build_object('n', 1, 'read', jsonb_build_object('table', 'tbl_players', 'cols', '["display_name"]'::jsonb, 'where', jsonb_build_array(jsonb_build_object('col', 'id', 'in', jsonb_build_array(:'pdee'))))))) #>> '{answers,0,data,0,display_name}', 'Dm Dee', 'and one of several');

-- ─── 4. Off, and out ───
select is(tests.ask('tdc_redeem_code', '{"p_code": "X", "p_venue_id": null}') #>> '{error,message}', 'That is off in a demo: nothing here is real.', 'a code cannot be tried in a demo');
select tests.sign_out();
select throws_ok('select public.tdc_demo(''[]'', ''[]'')', 'P0001', 'Sign in to try a demo.', 'nobody signed out');
select ok(not has_function_privilege('anon', 'public.tdc_demo(jsonb, jsonb)', 'execute'), 'nor may they ask');
select ok(private.tdc_new_id() <> private.tdc_new_id() and private.tdc_new_id()::text !~ '^de3[0-9a-f]{5}-[0-9a-f]{4}-[0-9a-f]{4}-8000-', 'outside a demo an id is any id');

-- ─── 5. Every table's id ───
select is((select string_agg(c.table_name || '.' || c.column_name, ', ') from information_schema.columns c
	where c.table_schema = 'public' and c.column_default like '%gen_random_uuid()%'), null, 'every table''s id comes from private.tdc_new_id, so a demo''s come out the same each time');

select * from finish();
rollback;
