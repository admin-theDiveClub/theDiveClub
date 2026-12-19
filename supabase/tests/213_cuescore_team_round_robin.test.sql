-- A CueScore team round robin (format 128; migration 20261219090747_cuescore_team_round_robin,
-- docs/systems/tournaments.md "A team round robin"): one tournament of teams, each pair once,
-- every match a team card frame by frame; a score CueScore gives that is not its frames' goes
-- over them as the director's; a frame nobody won is not played; the round where each team
-- played itself comes in beside it as its own tournament, a group a team, named after it, no
-- knockout; the two are one event's parts and tdc_split_events lists them. Made-up names.
begin;
\ir _helpers.psql
select plan(20);

select tests.create_user('Robin Owner') as owner \gset
insert into public.tbl_venue_staff (venue_id, user_id, role)
select id, :'owner', 'owner' from public.tbl_venues where slug = 'the-dive-club';
create temp table owner as select :'owner'::uuid as id;

create function pg_temp.player(p_id text, p_name text) returns jsonb language sql as $$
	select jsonb_build_object('id', p_id, 'first', 'Robin', 'last', p_name, 'name', 'Robin ' || p_name);
$$;
create function pg_temp.fr(p_no integer, p_a text, p_b text, p_winner text, p_lag text,
	p_bf boolean default false, p_award boolean default false) returns jsonb language sql as $$
	select jsonb_build_object('no', p_no, 'a', p_a, 'b', p_b, 'winner', p_winner, 'lag', p_lag, 'bf', p_bf, 'award', p_award);
$$;
create function pg_temp.m(p_id text, p_no integer, p_a text, p_b text, p_sa integer, p_sb integer,
	p_setup jsonb, p_frames jsonb) returns jsonb language sql as $$
	select jsonb_build_object('id', p_id, 'no', p_no, 'bracket', 'league', 'round', 2, 'group', 1, 'a', p_a, 'b', p_b,
		'sa', p_sa, 'sb', p_sb, 'race_to', 1, 'at', '2026-04-20T10:00:00Z', 'state', 'played',
		'winner', case when p_sa > p_sb then 'a' when p_sb > p_sa then 'b' end, 'next_w', null, 'next_l', null,
		'setup', p_setup, 'frames', p_frames);
$$;
create function pg_temp.g(p_id text, p_no integer, p_group integer, p_a text, p_b text, p_state text,
	p_winner text, p_lag text, p_bf boolean) returns jsonb language sql as $$
	select jsonb_build_object('id', p_id, 'no', p_no, 'bracket', 'group', 'round', 1, 'group', p_group, 'a', p_a, 'b', p_b,
		'sa', case p_winner when 'a' then 1 else 0 end, 'sb', case p_winner when 'b' then 1 else 0 end, 'race_to', 1,
		'at', '2026-04-19T10:00:00Z', 'state', p_state, 'winner', p_winner, 'next_w', null, 'next_l', null,
		'frames', case when p_state = 'played' then jsonb_build_array(pg_temp.fr(1, p_a, p_b, p_winner, p_lag, p_bf)) else '[]'::jsonb end);
$$;
-- Team One: Ann, Ben and Cat (a reserve); Team Two: Dan, Eve; Team Three: Fay, Gus.
-- One v Two 3–1; Two v Three 3–1 on the frames, CueScore 2–1; Three v One 1–2, a frame not played.
-- Round 1: Ann beat Ben (a break and finish), Dan v Eve to Eve, Fay v Gus void
create function pg_temp.event(p_id bigint) returns jsonb language sql as $$
	select jsonb_build_object('v', 1, 'cuescore_id', p_id, 'url', 'https://cuescore.com/tournament/x/' || p_id,
		'name', 'Robin Cup ' || p_id, 'starts_on', '2026-04-19', 'ends_on', '2026-04-21', 'finished', true,
		'cuescore_status', 'Finished', 'organiser', 'Robin Union', 'venue', 'Robin Hall',
		'game', '{"sport": "cue_sports", "discipline": "blackball", "label": "Blackball"}'::jsonb,
		'race_to', 1, 'break_rule', 'alternate', 'win', '{"type": "fixed_frames", "target": 4, "draws": true}'::jsonb,
		'kind', 'tournament', 'format', 'team_round_robin', 'format_label', 'Team round robin', 'meetings', 1,
		'groups', 1, 'through', 0, 'third_place', false, 'grand_final_reset', false,
		'team_size', 2, 'reserves', 1, 'rotation', '[[1, 2], [[1, 2], [2, 1]]]'::jsonb, 'seeds', '[]'::jsonb,
		'players', jsonb_build_array(pg_temp.player('9300001', 'Ann'), pg_temp.player('9300002', 'Ben'),
			pg_temp.player('9300003', 'Cat'), pg_temp.player('9300004', 'Dan'), pg_temp.player('9300005', 'Eve'),
			pg_temp.player('9300006', 'Fay'), pg_temp.player('9300007', 'Gus')),
		'teams', '[{"id": "8300001", "name": "Robin One", "players": ["9300001", "9300002", "9300003"], "captain": "9300001"},
			{"id": "8300002", "name": "Robin Two", "players": ["9300004", "9300005"], "captain": "9300004"},
			{"id": "8300003", "name": "Robin Three", "players": ["9300006", "9300007"], "captain": "9300006"}]'::jsonb,
		'matches', jsonb_build_array(
			pg_temp.m(p_id || '01', 1, '8300001', '8300002', 3, 1, '{"a": ["9300001", "9300002"], "b": ["9300004", "9300005"]}',
				jsonb_build_array(pg_temp.fr(1, '9300001', '9300004', 'a', 'a', true), pg_temp.fr(2, '9300002', '9300005', 'b', 'a'),
					pg_temp.fr(3, '9300001', '9300005', 'a', 'b', true), pg_temp.fr(4, '9300002', '9300004', 'a', null, false, true))),
			pg_temp.m(p_id || '02', 2, '8300002', '8300003', 2, 1, '{"a": ["9300004", "9300005"], "b": ["9300006", "9300007"]}',
				jsonb_build_array(pg_temp.fr(1, '9300004', '9300006', 'a', 'a'), pg_temp.fr(2, '9300005', '9300007', 'b', 'a'),
					pg_temp.fr(3, '9300004', '9300007', 'a', 'b'), pg_temp.fr(4, '9300005', '9300006', 'a', 'b')))
				|| '{"differs": {"fa": 3, "fb": 1}}'::jsonb,
			pg_temp.m(p_id || '03', 3, '8300003', '8300001', 1, 2, '{"a": ["9300006", "9300007"], "b": ["9300001", "9300003"]}',
				jsonb_build_array(pg_temp.fr(1, '9300006', '9300001', 'b', 'a'), pg_temp.fr(2, '9300007', '9300003', 'b', 'a'),
					pg_temp.fr(3, '9300006', '9300003', 'a', 'b'), pg_temp.fr(4, '9300007', '9300001', null, null)))),
		'standings', '[]'::jsonb, 'placeholders', '[]'::jsonb, 'counts', '{}'::jsonb, 'problems', '[]'::jsonb, 'notes', '[]'::jsonb,
		'inner', jsonb_build_object('name', 'Robin Cup ' || p_id || ' · Round 1', 'round_name', 'Round 1', 'groups', 3,
			'group_names', '{"1": "Robin One", "2": "Robin Two", "3": "Robin Three"}'::jsonb,
			'seeds', '["9300001", "9300004", "9300006", "9300007", "9300005", "9300002"]'::jsonb,
			'players', '["9300001", "9300002", "9300004", "9300005", "9300006", "9300007"]'::jsonb,
			'matches', jsonb_build_array(
				pg_temp.g(p_id || '51', 1, 1, '9300001', '9300002', 'played', 'a', 'a', true),
				pg_temp.g(p_id || '52', 2, 2, '9300004', '9300005', 'played', 'b', 'a', false),
				pg_temp.g(p_id || '53', 3, 3, '9300006', '9300007', 'void', null, null, false)),
			'played', 2, 'frames', 2));
$$;
create function pg_temp.import(p_event jsonb, p_save boolean) returns jsonb language sql as $$
	select public.tdc_cuescore_import((select id from pg_temp.owner), p_event, null, p_save, '\x1f8b'::bytea);
$$;
create function pg_temp.comp(p_part text) returns uuid language sql as $$
	select id from public.tbl_competitions where cuescore_id = 6000001 and cuescore_part is not distinct from p_part;
$$;
create function pg_temp.who(p_frame uuid, p_side text) returns text language sql as $$
	select right(p.display_name, 3) from public.tbl_frame_participants fp join public.tbl_players p on p.id = fp.player_id
	where fp.frame_id = p_frame and fp.side = p_side;
$$;
-- Each team match's frames, by name (our draw picks its own home): no, who won it or how it
-- ended, how, who broke, the two who played
create function pg_temp.frames(p_ref text) returns text language sql as $$
	select string_agg(fr.frame_no || ' ' || coalesce(pg_temp.who(fr.id, fr.winner_side), fr.status) || coalesce(' ' || fr.result_event, '')
		|| ' ' || coalesce(pg_temp.who(fr.id, fr.break_side), '-')
		|| ' ' || least(pg_temp.who(fr.id, 'home'), pg_temp.who(fr.id, 'away')) || '-' || greatest(pg_temp.who(fr.id, 'home'), pg_temp.who(fr.id, 'away')),
		', ' order by fr.frame_no)
	from public.tbl_frames fr join public.tbl_fixtures f on f.match_id = fr.match_id where f.external_ref = p_ref;
$$;

create function pg_temp.home_is_two(p_fixture uuid) returns boolean language sql as $$
	select n.name = 'Robin Two' from public.tbl_fixtures f join public.tbl_entries e on e.id = f.home_entry_id
	join public.tbl_entities n on n.id = e.entity_id where f.id = p_fixture;
$$;

-- ─── The preview keeps nothing ───
select pg_temp.import(pg_temp.event(6000001), false) as pv \gset
select is((:'pv'::jsonb)->>'error', null, 'the preview builds both tournaments without an error');
select is((select count(*)::integer from public.tbl_competitions where cuescore_id = 6000001), 0, 'and keeps nothing');
select is((:'pv'::jsonb)->'report'->'inner'->>'name', 'Robin Cup 6000001 · Round 1', 'the preview names Round 1');

-- ─── Save ───
select pg_temp.import(pg_temp.event(6000001), true) as sv \gset
select is((select string_agg(name || ' ' || status || ' ' || coalesce(cuescore_part, 'main'), ', ' order by cuescore_part nulls first)
		from public.tbl_competitions where cuescore_id = 6000001),
	'Robin Cup 6000001 complete main, Robin Cup 6000001 · Round 1 complete inner', 'two tournaments, one event: the teams and Round 1');
select is((select s.format || ' ' || count(f.id) || ' ' || count(f.external_ref) from public.tbl_stages s
		join public.tbl_fixtures f on f.stage_id = s.id where s.competition_id = pg_temp.comp(null) group by s.format),
	'round_robin 3 3', 'a round robin, each pair once, each with CueScore''s number');
select is(pg_temp.frames('600000101'),
	'1 Ann break_and_finish Ann Ann-Dan, 2 Eve win Ben Ben-Eve, 3 Ann win Eve Ann-Eve, 4 Ben default - Ben-Dan',
	'a team match frame by frame: who, who won, the lag, a break and finish, a default');
select is(pg_temp.frames('600000103'),
	'1 Ann win Fay Ann-Fay, 2 Cat win Gus Cat-Gus, 3 Fay win Cat Cat-Fay, 4 abandoned - Ann-Gus',
	'the reserve plays where CueScore has them; a frame nobody won is not played');
-- The card places a team frame by its slot's pair of positions (UV, 19 Dec: imported cards
-- showed each player twice, their position and a reserve)
select is((select count(*)::integer from public.tbl_frames f
	join public.tbl_matches m on m.id = f.match_id
	join public.tbl_frame_participants ph on ph.frame_id = f.id and ph.side = 'home'
	join public.tbl_frame_participants pa on pa.frame_id = f.id and pa.side = 'away'
	left join public.tbl_league_match_order oh on oh.match_id = m.id and oh.side = 'home' and oh.player_id = ph.player_id
	left join public.tbl_league_match_order oa on oa.match_id = m.id and oa.side = 'away' and oa.player_id = pa.player_id
	where m.competition_id = pg_temp.comp(null)
		and (private.tdc_frame_position(m.rules, private.tdc_match_team_size(m), f.lineup_slot, 'home') is distinct from oh.lineup_slot
			or private.tdc_frame_position(m.rules, private.tdc_match_team_size(m), f.lineup_slot, 'away') is distinct from oa.lineup_slot)),
	0, 'each team frame in the slot whose pair is its two players, as a director''s lineup makes it');
select is((select string_agg(m.status, ' ') from public.tbl_matches m where m.competition_id = pg_temp.comp(null)),
	'complete complete complete', 'every team match signed and complete');
select is(pg_temp.frames('600000102'),
	'1 Dan win Dan Dan-Fay, 2 Gus win Eve Eve-Gus, 3 Dan win Gus Dan-Gus, 4 Eve win Fay Eve-Fay', 'where CueScore''s score is not its frames'', the frames stay as played');
-- Two v Three, in CueScore's order whichever our draw put at home
select is((select case when pg_temp.home_is_two(f.id) then o.home_score || '–' || o.away_score else o.away_score || '–' || o.home_score end
		|| ' ' || o.reason from public.tbl_match_result_override o
		join public.tbl_fixtures f on f.match_id = o.match_id where f.external_ref = '600000102'),
	'2–1 From CueScore', 'and CueScore''s score goes over them as the director''s');
select is((select case when pg_temp.home_is_two(f.id) then d.home_frames || '–' || d.away_frames else d.away_frames || '–' || d.home_frames end
		from public.tdc_tournament_draw(pg_temp.comp(null)) d
		join public.tbl_fixtures f on f.id = d.fixture_id where f.external_ref = '600000102'),
	'2–1', 'the draw shows CueScore''s score');
select is((:'sv'::jsonb)->'report'->'table'->'8300001'->>'frames_won', '5', 'our table, by CueScore''s team');

-- ─── Round 1 ───
select is((select s.format || ' ' || (s.format_options->>'groups') || ' ' || (s.format_options->>'through')
		|| ' ' || (s.format_options->'group_names'->>'2') from public.tbl_stages s where s.competition_id = pg_temp.comp('inner')),
	'groups_knockout 3 0 Robin Two', 'Round 1: a group a team, named after it, no knockout');
select is((select string_agg(x, ' ' order by x) from (
		select distinct f.pool || ':' || right(p.display_name, 3) x
		from public.tbl_fixtures f join public.tbl_stages s on s.id = f.stage_id
		join public.tbl_entries e on e.id in (f.home_entry_id, f.away_entry_id) join public.tbl_entities n on n.id = e.entity_id
		join public.tbl_players p on p.id = n.solo_player_id
		where s.competition_id = pg_temp.comp('inner')) q),
	'1:Ann 1:Ben 2:Dan 2:Eve 3:Fay 3:Gus', 'each team''s players meet in their own group');
select is((select string_agg(f.external_ref || ' ' || coalesce(fr.result_event, 'none'), ', ' order by f.external_ref)
		from public.tbl_fixtures f join public.tbl_stages s on s.id = f.stage_id
		left join public.tbl_frames fr on fr.match_id = f.match_id
		where s.competition_id = pg_temp.comp('inner')),
	'600000151 break_and_finish, 600000152 win, 600000153 none', 'one frame a match, a void one never played');

-- ─── The parts listed for the arrows ───
select is((select string_agg(coalesce(part, 'main'), ' ') from public.tdc_split_events(pg_temp.comp('inner'))),
	'main inner', 'either part lists both, the teams first');
create temp table other as select pg_temp.import(pg_temp.event(6000002) - 'inner', true) as r;
select is((select count(*)::integer from public.tdc_split_events((select id from public.tbl_competitions where cuescore_id = 6000002))), 0,
	'an event in one part lists nothing');

-- ─── Again, and the bell ───
select isnt((pg_temp.import(pg_temp.event(6000001), false))->'already', null, 'an event already here is not made twice');
select is((select count(*)::integer from public.tbl_notifications n
		where n.match_id in (select m.id from public.tbl_matches m where m.competition_id in (pg_temp.comp(null), pg_temp.comp('inner')))), 0,
	'the import told nobody');

select * from finish();
rollback;
