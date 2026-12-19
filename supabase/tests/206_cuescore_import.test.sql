-- CueScore import (migration 20261218143000_cuescore_import, docs/design/cuescore.md): only the
-- site owner, and only through the edge function's connection; a preview keeps nothing; each
-- CueScore player linked, suggested or new; Save makes the event as CueScore has it (a round
-- robin's table, a knockout's places, a team league's nights frame by frame) and tells nobody;
-- an event already here, or one with what we cannot take, is refused; a walk-in merge keeps
-- their CueScore players. The events are made up (synthetic names), in cuescore.ts's format.
begin;
\ir _helpers.psql
select plan(44);

select tests.create_user('Cue Owner') as owner \gset
select tests.create_user('Cue Stranger') as stranger \gset
select tests.create_user('Cue Alpha') as alpha \gset
insert into public.tbl_venue_staff (venue_id, user_id, role)
select id, :'owner', 'owner' from public.tbl_venues where slug = 'the-dive-club';

-- An event as cuescore.ts reads one
create function pg_temp.event(p_id bigint, p_format text, p_players jsonb, p_matches jsonb,
	p_more jsonb default '{}') returns jsonb language sql as $$
	select jsonb_build_object('v', 1, 'cuescore_id', p_id, 'url', 'https://cuescore.com/tournament/x/' || p_id,
		'name', 'Cue Test ' || p_id, 'starts_on', '2026-03-01', 'ends_on', '2026-03-02', 'finished', true,
		'cuescore_status', 'Finished', 'organiser', 'Cue Club', 'venue', 'Cue Hall',
		'game', '{"sport": "cue_sports", "discipline": "blackball", "label": "Blackball"}'::jsonb,
		'race_to', 3, 'break_rule', 'alternate', 'win', '{"type": "race_to", "target": 3, "draws": false}'::jsonb,
		'kind', 'tournament', 'format', p_format, 'format_label', p_format, 'meetings', 1, 'groups', 1, 'through', 0,
		'third_place', false, 'grand_final_reset', false, 'team_size', 0, 'rotation', null, 'seeds', '[]'::jsonb,
		'players', p_players, 'teams', '[]'::jsonb, 'matches', p_matches, 'standings', '[]'::jsonb,
		'placeholders', '[]'::jsonb, 'counts', '{}'::jsonb, 'problems', '[]'::jsonb) || p_more;
$$;
create function pg_temp.player(p_id text, p_first text, p_last text) returns jsonb language sql as $$
	select jsonb_build_object('id', p_id, 'first', p_first, 'last', p_last, 'name', p_first || ' ' || p_last);
$$;
create function pg_temp.m(p_id text, p_no integer, p_bracket text, p_round integer, p_a text, p_b text,
	p_sa integer, p_sb integer, p_state text, p_winner text, p_next_w integer default null) returns jsonb language sql as $$
	select jsonb_build_object('id', p_id, 'no', p_no, 'bracket', p_bracket, 'round', p_round,
		'group', case when p_bracket = 'group' then 1 end, 'a', p_a, 'b', p_b, 'sa', p_sa, 'sb', p_sb, 'race_to', 3,
		'at', '2026-03-01T10:00:00Z', 'state', p_state, 'winner', p_winner, 'next_w', p_next_w, 'next_l', null);
$$;
create function pg_temp.four() returns jsonb language sql as $$
	select jsonb_build_array(pg_temp.player('9000001', 'Cue', 'Alpha'), pg_temp.player('9000002', 'Cue', 'Bravo'),
		pg_temp.player('9000003', 'Cue', 'Charlie'), pg_temp.player('9000004', 'Cue', 'Delta'));
$$;
-- A round robin of four: Alpha 3–0, Bravo and Charlie 1–1, Delta 0–3; Bravo v Charlie void
create function pg_temp.rr(p_id bigint) returns jsonb language sql as $$
	select pg_temp.event(p_id, 'round_robin', pg_temp.four(), jsonb_build_array(
		pg_temp.m(p_id || '01', 1, 'group', 1, '9000001', '9000002', 3, 1, 'played', 'a'),
		pg_temp.m(p_id || '02', 2, 'group', 1, '9000003', '9000004', 3, 2, 'played', 'a'),
		pg_temp.m(p_id || '03', 3, 'group', 2, '9000001', '9000003', 3, 0, 'played', 'a'),
		pg_temp.m(p_id || '04', 4, 'group', 2, '9000002', '9000004', 3, 1, 'played', 'a'),
		pg_temp.m(p_id || '05', 5, 'group', 3, '9000004', '9000001', 2, 3, 'played', 'b'),
		pg_temp.m(p_id || '06', 6, 'group', 3, '9000002', '9000003', 0, 0, 'void', null)));
$$;
-- The edge function's call: as the database's owner, for a user
create function pg_temp.import(p_user uuid, p_event jsonb, p_save boolean, p_choices jsonb default null)
returns jsonb language sql as $$
	select public.tdc_cuescore_import(p_user, p_event, p_choices, p_save, '\x1f8b'::bytea);
$$;
create function pg_temp.comp(p_id bigint) returns uuid language sql as $$
	select id from public.tbl_competitions where cuescore_id = p_id;
$$;

-- ─── Only the owner, only through the function's connection ───
select tests.sign_in(:'owner');
select throws_ok($$ select public.tdc_cuescore_import(gen_random_uuid(), '{}'::jsonb, null, false) $$, '42501', null,
	'nobody signed in calls it, not even the owner');
select tests.sign_out();
select throws_ok(format($$ select pg_temp.import(%L, pg_temp.rr(5000001), false) $$, :'stranger'), 'P0001',
	'Only the site owner can bring events in from CueScore.', 'for anyone but the owner it refuses');
select throws_ok(format($$ select pg_temp.import(%L, '{"cuescore_id": 1}'::jsonb, false) $$, :'owner'), 'P0001',
	'TDC (Error): the event was not read as the import expects.', 'an event not read by cuescore.ts is refused');

-- ─── Who each one is here ───
-- Alpha has an account and is linked; a walk-in Bravo exists, alone with that name: suggested
insert into public.tbl_cuescore_players (cuescore_id, player_id, name) values (9000001, tests.player_of(:'alpha'), 'Cue Alpha');
insert into public.tbl_players (display_name, first_name, last_name, player_type) values ('Cue Bravo', 'Cue', 'Bravo', 'walk_in')
returning id as bravo \gset
select pg_temp.import(:'owner', pg_temp.rr(5000001), false) as pv \gset
select is((select jsonb_object_agg(p->>'name', p->>'state') from jsonb_array_elements((:'pv'::jsonb)->'players') p),
	'{"Cue Alpha": "linked", "Cue Bravo": "suggested", "Cue Delta": "new", "Cue Charlie": "new"}'::jsonb,
	'linked by their CueScore number, suggested by a name only one of ours has, else new');
select is((:'pv'::jsonb)->'players'->1->>'player_id', :'bravo', 'the suggestion is chosen until the owner says otherwise');

-- ─── A preview builds it, shows it, and keeps nothing ───
select is((:'pv'::jsonb)->>'can_save', 'true', 'the round robin can come in');
select is((:'pv'::jsonb)->>'error', null, 'built without a fault');
select is((:'pv'::jsonb)->'report'->'table'->'9000001'->>'matches_won', '3', 'our table: Alpha won three');
select is((:'pv'::jsonb)->'report'->'table'->'9000002'->>'matches_played', '2', 'Bravo played two: the void match is no match');
select is((:'pv'::jsonb)->'report'->'table'->'9000004'->>'frames_won', '5', 'Delta''s frames counted from the scores');
select is(pg_temp.comp(5000001), null, 'after the preview no competition is kept');
select is((select count(*)::integer from public.tbl_players where display_name in ('Cue Charlie', 'Cue Delta')), 0, 'nor any walk-in it made');
select is((select count(*)::integer from public.tbl_cuescore_players), 1, 'nor any link');

-- ─── Save ───
select pg_temp.import(:'owner', pg_temp.rr(5000001), true) as sv \gset
select isnt(pg_temp.comp(5000001), null, 'Save keeps it, with its CueScore number');
select is((select status || ' ' || is_listed || ' ' || sanctioned from public.tbl_competitions where cuescore_id = 5000001),
	'complete true false', 'finished as its matches are, published, not sanctioned');
select is((select string_agg(x.display_name || ' ' || (x.vars->>'matches_won') || '-' || (x.vars->>'matches_lost'), ', ' order by x.display_name)
		from public.tdc_tournament_table(pg_temp.comp(5000001)) x),
	'Cue Alpha 3-0, Cue Bravo 1-1, Cue Charlie 1-1, Cue Delta 0-3', 'its table as CueScore''s');
select is(jsonb_array_length((:'sv'::jsonb)->'report'->'new'), 2, 'two new walk-ins, given back to share');
select is((select first_name || '|' || last_name || '|' || player_type from public.tbl_players
		where id = ((:'sv'::jsonb)->'report'->'new'->0->>'player_id')::uuid), 'Cue|Charlie|walk_in',
	'a new walk-in has CueScore''s first and last names');
select is((select count(*)::integer from public.tbl_cuescore_players), 4, 'every player linked to their CueScore number');
select is((select count(*)::integer from public.tbl_notifications n where n.competition_id = pg_temp.comp(5000001)
		or n.tournament_id = pg_temp.comp(5000001) or n.player_id = tests.player_of(:'alpha')), 0, 'and nobody was told');
select is((select count(*)::integer from public.tbl_cuescore_imports where cuescore_id = 5000001 and raw is not null), 1,
	'the import kept, with what CueScore sent');
select is((select ended_at::date::text from public.tbl_matches m join public.tbl_fixtures f on f.match_id = m.id
		where f.external_ref = '500000101'), '2026-03-01', 'a match ended when CueScore says, not when it came in');

-- ─── Already here ───
select is(pg_temp.import(:'owner', pg_temp.rr(5000001), false)->'already'->>'name', 'Cue Test 5000001', 'pasted again: already on our site');
select throws_like(format($$ select pg_temp.import(%L, pg_temp.rr(5000001), true) $$, :'owner'),
	'This event is already on our site%', 'and Save refuses it');
-- An event whose matches are on one of ours (as 8-Ball Mainstream's fixtures carry CueScore's)
select is(pg_temp.import(:'owner', pg_temp.event(5000002, 'round_robin', pg_temp.four(),
		jsonb_build_array(pg_temp.m('500000101', 1, 'group', 1, '9000001', '9000002', 3, 1, 'played', 'a'))), false)->'already'->>'name',
	'Cue Test 5000001', 'one of its matches already on our site: already there too');

-- ─── What cannot come in ───
select is(pg_temp.import(:'owner', pg_temp.rr(5000003) || '{"problems": ["Handicaps are not supported yet."]}', false)->>'can_save', 'false',
	'a problem turns Save off');
select throws_like(format($$ select pg_temp.import(%L, pg_temp.rr(5000003) || '{"problems": ["Handicaps are not supported yet."]}', true) $$, :'owner'),
	'This event cannot come in yet: Handicaps%', 'and Save refuses it');
select throws_like(format($$ select pg_temp.import(%L, pg_temp.rr(5000003), false, '{"9000001": "%s"}') $$, :'owner', gen_random_uuid()),
	'%not one of ours%', 'a player chosen who is nobody of ours is refused');
-- One of ours chosen for two is asked in the log, nothing built (20261219150449; UV, 19 Dec)
select pg_temp.import(:'owner', pg_temp.rr(5000003), false, jsonb_build_object('9000001', :'bravo', '9000002', :'bravo')) as twice \gset
select is((:'twice'::jsonb)->'questions'->0->>'key', 'one:9000002+9000001', 'one of ours chosen twice is a question, the one linked to them kept first');
select ok((:'twice'::jsonb)->>'can_save' = 'false' and not (:'twice'::jsonb) ? 'report', 'and nothing is built until it is answered');
select throws_like(format($$ select pg_temp.import(%L, pg_temp.rr(5000003), true, '{"9000001": "%s", "9000002": "%s"}') $$, :'owner', :'bravo', :'bravo'),
	'One of our players is chosen for two%', 'and Save refuses it');
select is(pg_temp.import(:'owner', pg_temp.rr(5000003) || '{"answers": {"one:9000002+9000001": "two"}}',
		false, jsonb_build_object('9000001', :'bravo', '9000002', :'bravo'))->'players'->0->>'state', 'new',
	'answered two people: the other is a new walk-in');
-- A question the reader asked (a player on two teams) still open: nothing built, Save refused
select is(jsonb_array_length(pg_temp.import(:'owner', pg_temp.rr(5000003)
		|| '{"questions": [{"key": "teams:9000001", "line": "Cue Alpha played for two teams.", "answer": null, "choices": []}]}', false)->'questions'), 1,
	'the reader''s open question is asked');
select throws_like(format($$ select pg_temp.import(%L, pg_temp.rr(5000003)
		|| '{"questions": [{"key": "teams:9000001", "line": "Cue Alpha played for two teams.", "answer": null, "choices": []}]}', true) $$, :'owner'),
	'This event cannot come in until the log''s question is answered%', 'and Save refuses it');
-- The same person: the reader made the other ID this one (also); Save links it to them too
select pg_temp.import(:'owner', jsonb_set(pg_temp.rr(5000020), '{players,0,also}', '["9000091"]'), true) as same \gset
select is((select player_id from public.tbl_cuescore_players where cuescore_id = 9000091),
	(select player_id from public.tbl_cuescore_players where cuescore_id = 9000001), 'the same person''s other CueScore ID is linked to them on Save');

-- ─── A knockout: CueScore's bracket on our draw ───
-- Semi-finals 1 and 2, the final 3; Delta's walkover; CueScore lists the final Delta v Alpha
select pg_temp.import(:'owner', pg_temp.event(5000004, 'single_elimination', pg_temp.four(), jsonb_build_array(
	pg_temp.m('500000401', 1, 'main', 1, '9000001', '9000002', 3, 1, 'played', 'a', 3),
	pg_temp.m('500000402', 2, 'main', 1, '9000003', '9000004', 0, 0, 'award', 'b', 3),
	pg_temp.m('500000403', 3, 'main', 2, '9000004', '9000001', 2, 3, 'played', 'b'))), true) as ko \gset
select is((select string_agg(f.round || '.' || f.position || ' ' || f.external_ref || ' '
		|| (select right(p.display_name, 5) from public.tbl_entries e join public.tbl_entities x on x.id = e.entity_id
			join public.tbl_players p on p.id = x.solo_player_id where e.id = f.home_entry_id) || '-'
		|| (select right(p.display_name, 5) from public.tbl_entries e join public.tbl_entities x on x.id = e.entity_id
			join public.tbl_players p on p.id = x.solo_player_id where e.id = f.away_entry_id)
		|| coalesce(' ' || o.home_score || ':' || o.away_score, '') || coalesce(' ' || f.advance_reason, ''), ', ' order by f.round, f.position)
	from public.tbl_fixtures f join public.tbl_stages s on s.id = f.stage_id
	left join public.tbl_match_result_override o on o.match_id = f.match_id
	where s.competition_id = pg_temp.comp(5000004)),
	'1.1 500000401 Alpha-Bravo 3:1, 1.2 500000402 arlie-Delta walkover, 2.1 500000403 Alpha-Delta 3:2',
	'each match in its place, the final turned to our home and away, the walkover the director''s');
-- A bracket not laid out as ours: match 2 feeds nothing
select alike(pg_temp.import(:'owner', pg_temp.event(5000005, 'single_elimination', pg_temp.four(), jsonb_build_array(
	pg_temp.m('500000501', 1, 'main', 1, '9000001', '9000002', 3, 1, 'played', 'a', 3),
	pg_temp.m('500000502', 2, 'main', 1, '9000003', '9000004', 3, 1, 'played', 'a'),
	pg_temp.m('500000503', 3, 'main', 2, '9000001', '9000003', 3, 2, 'played', 'a'))), false)->>'error',
	'%bracket%', 'a bracket not laid out as ours cannot come in, and the preview says why');

-- ─── A team league: two teams of two, a night of four frames ───
select pg_temp.import(:'owner', pg_temp.event(5000006, 'team_league',
	jsonb_build_array(pg_temp.player('9100001', 'Cue', 'Echo'), pg_temp.player('9100002', 'Cue', 'Foxtrot'),
		pg_temp.player('9100003', 'Cue', 'Golf'), pg_temp.player('9100004', 'Cue', 'Hotel')),
	jsonb_build_array(
		pg_temp.m('500000601', 1, 'league', 1, '8100001', '8100002', 3, 1, 'played', 'a') || jsonb_build_object(
			'setup', '{"a": ["9100001", "9100002"], "b": ["9100003", "9100004"]}'::jsonb,
			'frames', jsonb_build_array(
				'{"no": 1, "a": "9100001", "b": "9100003", "winner": "a", "lag": "a", "bf": true, "award": false}'::jsonb,
				'{"no": 2, "a": "9100002", "b": "9100004", "winner": "b", "lag": "a", "bf": false, "award": false}'::jsonb,
				'{"no": 3, "a": "9100001", "b": "9100004", "winner": "a", "lag": "b", "bf": true, "award": false}'::jsonb,
				'{"no": 4, "a": "9100002", "b": "9100003", "winner": "a", "lag": null, "bf": false, "award": true}'::jsonb)),
		pg_temp.m('500000602', 2, 'league', 2, '8100002', '8100001', 0, 0, 'open', null)),
	jsonb_build_object('kind', 'league', 'team_size', 2, 'finished', false,
		'win', '{"type": "fixed_frames", "target": 4, "draws": true}'::jsonb,
		'teams', '[{"id": "8100001", "name": "Cue Team One", "players": ["9100001", "9100002"], "captain": "9100001"},
			{"id": "8100002", "name": "Cue Team Two", "players": ["9100003", "9100004"], "captain": "9100003"}]'::jsonb)), true) as lg \gset
select is((select status from public.tbl_competitions where cuescore_id = 5000006), 'in_progress', 'a league still to finish is running');
select is((select count(*)::integer from public.tbl_fixtures f join public.tbl_stages s on s.id = f.stage_id
		where s.competition_id = pg_temp.comp(5000006) and f.external_ref like '50000060%'), 2, 'both nights on the schedule, with CueScore''s numbers');
select is((select string_agg(fr.frame_no || ' ' || fr.winner_side || ' ' || fr.result_event || ' ' || coalesce(fr.break_side, '-')
			|| ' ' || (select right(p.display_name, 4) from public.tbl_frame_participants fp join public.tbl_players p on p.id = fp.player_id
				where fp.frame_id = fr.id and fp.side = 'home')
			|| '-' || (select right(p.display_name, 4) from public.tbl_frame_participants fp join public.tbl_players p on p.id = fp.player_id
				where fp.frame_id = fr.id and fp.side = 'away'), ', ' order by fr.frame_no)
		from public.tbl_frames fr join public.tbl_matches m on m.id = fr.match_id
		join public.tbl_fixtures f on f.match_id = m.id where f.external_ref = '500000601'),
	'1 home break_and_finish home Echo-Golf, 2 away win home trot-otel, 3 home win away Echo-otel, 4 home default - trot-Golf',
	'each frame as CueScore has it: who, who won, the lag, a break and finish only where the breaker ran out, a default');
select is((select status from public.tbl_matches m join public.tbl_fixtures f on f.match_id = m.id where f.external_ref = '500000601'),
	'complete', 'the night signed by both and complete');
select is((:'lg'::jsonb)->'report'->'table'->'8100001'->>'frames_won', '3', 'our table, by CueScore''s team');
select is((select count(*)::integer from public.tbl_notifications n
		where n.match_id in (select m.id from public.tbl_matches m where m.competition_id = pg_temp.comp(5000006))), 0,
	'the lineups locked told nobody');

-- ─── A walk-in merge keeps their CueScore players ───
insert into public.tbl_cuescore_players (cuescore_id, player_id, name) values (9999999, tests.player_of(:'stranger'), 'Cue Stranger');
select private.tdc_merge_players(((:'sv'::jsonb)->'report'->'new'->1->>'player_id')::uuid, tests.player_of(:'stranger'), :'stranger');
select is((select player_id::text from public.tbl_cuescore_players where cuescore_id = 9999999),
	(:'sv'::jsonb)->'report'->'new'->1->>'player_id', 'the account''s CueScore player moves to the walk-in kept');

select * from finish();
rollback;
