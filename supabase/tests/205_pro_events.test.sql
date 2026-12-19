-- Pro events (migration 20261218084900_pro_events, docs/design/pro-events.md): the owner's switch;
-- one call an hour for every tour together; a snooker event's draw made what the source says,
-- read after read, and what the site holds handed back to the feed (20261219082055, since the
-- source forgets a match a day after it is played); nobody but the feed runs or scores one; a pro is one walk-in from event to
-- event.
begin;
\ir _helpers.psql
select plan(29);

select tests.create_user('Pro Owner') as owner \gset
select tests.create_user('Pro Stranger') as stranger \gset
insert into public.tbl_venue_staff (venue_id, user_id, role)
select id, :'owner', 'owner' from public.tbl_venues where slug = 'the-dive-club';

-- A slot as the feed's bracket gives one (pro-feed/snooker.ts)
create function pg_temp.slot(p_pos integer, p_ref text, p_home text, p_away text, p_status text,
	p_hs integer default null, p_as integer default null, p_winner text default null, p_walkover boolean default false)
returns jsonb language sql as $$
	select jsonb_build_object('position', p_pos, 'external_ref', p_ref, 'status', p_status, 'walkover', p_walkover,
		'home', jsonb_build_object('id', p_home, 'name', 'Pro ' || upper(p_home)), 'away', jsonb_build_object('id', p_away, 'name', 'Pro ' || upper(p_away)),
		'home_score', p_hs, 'away_score', p_as, 'winner', p_winner);
$$;
-- A four-place event: its semi-finals, then its final
create function pg_temp.draw(p_semis jsonb, p_final jsonb default '[]') returns jsonb language sql as $$
	select jsonb_build_object('size', 4,
		'players', (select jsonb_agg(jsonb_build_object('id', p, 'name', 'Pro ' || upper(p))) from unnest(array['a', 'b', 'c', 'd']) p),
		'rounds', jsonb_build_array(
			jsonb_build_object('round', 1, 'name', 'semi_final', 'best_of', 11, 'slots', p_semis),
			jsonb_build_object('round', 2, 'name', 'final', 'best_of', 19, 'slots', p_final)));
$$;
-- What is in each place of the followed event: round.position ref home–away score
create function pg_temp.places() returns text language sql as $$
	select string_agg(f.round || '.' || f.position || ' ' || coalesce(f.external_ref, '-') || ' '
		|| coalesce((select string_agg(lower(right(pl.display_name, 1)), '' order by e.id = f.away_entry_id)
			from public.tbl_entries e join public.tbl_entities en on en.id = e.entity_id join public.tbl_players pl on pl.id = en.solo_player_id
			where e.id in (f.home_entry_id, f.away_entry_id)), '')
		|| coalesce(' ' || o.home_score || '-' || o.away_score, case when f.match_id is not null then ' on' else '' end)
		|| coalesce(' ' || f.advance_reason, ''), ', ' order by f.round, f.position)
	from public.tbl_fixtures f
	join public.tbl_stages s on s.id = f.stage_id
	join public.tbl_pro_tours t on t.competition_id = s.competition_id and t.id = 'snooker'
	left join public.tbl_match_result_override o on o.match_id = f.match_id and o.published_at is not null;
$$;
-- The feed's call, as the service role, then its mark gone as it is when the request ends
-- What the site holds, as the feed is handed it: id round best-of home-away winner status
create function pg_temp.known(p_comp uuid) returns text language sql as $$
	select string_agg(m->>'id' || ' ' || (m->>'round') || ' ' || (m->>'best_of') || ' '
		|| (m->'player_one'->>'id') || coalesce(m->'player_one'->>'score', '') || '-' || (m->'player_two'->>'id') || coalesce(m->'player_two'->>'score', '')
		|| ' ' || coalesce(m->>'winner_id', '-') || ' ' || (m->>'status') || case when (m->>'walkover')::boolean then ' walkover' else '' end, ', ')
	from jsonb_array_elements(private.tdc_pro_snooker_known(p_comp)) m;
$$;
create function pg_temp.feed(p_draw jsonb) returns jsonb language plpgsql as $$
declare v jsonb;
begin
	set local role service_role;
	v := public.tdc_pro_apply_snooker(p_draw);
	reset role;
	perform set_config('tdc.pro_feed', '', true);
	perform set_config('request.jwt.claims', '', true);
	return v;
end $$;
grant execute on function pg_temp.feed(jsonb) to service_role;

-- ─── The owner's switch ───
select tests.sign_in(:'stranger');
select throws_ok($$ select public.tdc_pro_tours() $$, 'P0001', 'Only the site owner sees the pro tours.', 'a stranger sees no tours');
select throws_ok($$ select public.tdc_set_pro_tour('snooker', true) $$, 'P0001', 'Only the site owner switches a pro tour on or off.', 'nor switches one');
select throws_ok($$ select public.tdc_pro_next() $$, '42501', null, 'the feed''s own calls are the service role''s');
select tests.sign_in(:'owner');
select is(jsonb_array_length(public.tdc_pro_tours()), 2, 'the owner sees both tours');
select public.tdc_set_pro_tour('snooker', true);
select tests.sign_out();

-- ─── One call an hour, for every tour together ───
set local role service_role;
select is(public.tdc_pro_next()->>'read', 'events', 'nothing followed yet: the event list first');
select is(public.tdc_pro_next(), null, 'and nothing more this hour');
select public.tdc_pro_events_read('snooker', '{"id": "ev_one", "name": "Test Masters", "tour": "professional", "start_date": "2026-12-14", "end_date": "2026-12-20"}');
update public.tbl_pro_tours set read_at = now() - interval '1 hour' where id = 'snooker';
select is(public.tdc_pro_next()->>'read', 'matches', 'an hour on, the followed event''s matches');
reset role;

-- ─── Read 1: the semi-finals, one played, one on ───
select pg_temp.feed(pg_temp.draw(jsonb_build_array(
	pg_temp.slot(1, 'mt_1', 'a', 'b', 'finished', 6, 3, 'a'),
	pg_temp.slot(2, 'mt_2', 'c', 'd', 'live')))) ->> 'scored' as scored \gset
select is(:'scored'::text, '1', 'the finished one scored');
select is(pg_temp.places(), '1.1 mt_1 ab 6-3, 1.2 mt_2 cd on, 2.1 - ', 'each in its place: one scored, one being played, the final waiting');
select competition_id as comp from public.tbl_pro_tours where id = 'snooker' \gset
select is((select name || ' ' || pro_tour || ' ' || is_listed from public.tbl_competitions where id = :'comp'), 'Test Masters snooker true',
	'made as the event, marked, listed for everybody');
select is((select count(*)::integer from public.tbl_entries where competition_id = :'comp' and status = 'confirmed'), 4, 'its four pros entered');
select is(private.tdc_tournament_status(:'comp'), 'in_progress', 'running');

-- ─── Nobody but the feed ───
select f.match_id as live from public.tbl_fixtures f join public.tbl_stages s on s.id = f.stage_id where s.competition_id = :'comp' and f.external_ref = 'mt_2' \gset
select tests.sign_in(:'owner');
select is(private.tdc_can_run_tournament(:'comp'), false, 'not even the site owner runs it');
select is(private.tdc_can_edit_match(:'live'), false, 'nor scores its match');
select throws_ok(format($$ select public.tdc_set_match_override(%L, 6, 0, 'mine', 'final') $$, :'live'),
	'P0001', null, 'a score typed in is refused');
select tests.sign_out();

-- ─── Read 2: the next round shows the semi-finals the other way up ───
select pg_temp.feed(pg_temp.draw(jsonb_build_array(
	pg_temp.slot(1, 'mt_2', 'c', 'd', 'finished', 4, 6, 'd'),
	pg_temp.slot(2, 'mt_1', 'a', 'b', 'finished', 6, 3, 'a')),
	jsonb_build_array(pg_temp.slot(1, 'mt_3', 'd', 'a', 'scheduled'))));
select is(pg_temp.places(), '1.1 mt_2 cd 4-6, 1.2 mt_1 ab 6-3, 2.1 mt_3 da',
	'each match moved with its score, the final placed and not started');
select is((select (r.rules->>'win_condition_target') from public.tbl_round_rules r join public.tbl_stages s on s.id = r.stage_id
	where s.competition_id = :'comp' and r.round = 2), '19', 'the final''s own best of 19');
select is((select count(*)::integer from public.tbl_matches m where m.id in (select match_id from public.tbl_fixtures f join public.tbl_stages s on s.id = f.stage_id where s.competition_id = :'comp')), 2,
	'two matches, the same two');
select is(pg_temp.known(:'comp'), 'mt_2 semi_final 11 c4-d6 d finished, mt_1 semi_final 11 a6-b3 a finished, mt_3 final 19 d-a - scheduled',
	'what the site holds, read back as the source listed it');
set local role service_role;
update public.tbl_pro_tours set read_at = now() - interval '1 hour' where id = 'snooker';
select is(jsonb_array_length(public.tdc_pro_next()->'known'), 3, 'and handed to the feed with the hour''s read');
reset role;

-- ─── Read 3: nothing new, nothing written ───
select is(pg_temp.feed(pg_temp.draw(jsonb_build_array(
	pg_temp.slot(1, 'mt_2', 'c', 'd', 'finished', 4, 6, 'd'),
	pg_temp.slot(2, 'mt_1', 'a', 'b', 'finished', 6, 3, 'a')),
	jsonb_build_array(pg_temp.slot(1, 'mt_3', 'd', 'a', 'scheduled')))) - 'competition_id',
	'{"players": 4, "scored": 0, "started": 0}'::jsonb, 'the same answer again changes nothing');

-- ─── The final played: the event finished ───
select pg_temp.feed(pg_temp.draw(jsonb_build_array(
	pg_temp.slot(1, 'mt_2', 'c', 'd', 'finished', 4, 6, 'd'),
	pg_temp.slot(2, 'mt_1', 'a', 'b', 'finished', 6, 3, 'a')),
	jsonb_build_array(pg_temp.slot(1, 'mt_3', 'd', 'a', 'finished', 10, 7, 'd'))));
select is(private.tdc_tournament_status(:'comp'), 'complete', 'finished once its final is');
set local role service_role;
update public.tbl_pro_tours set read_at = now() - interval '1 hour' where id = 'snooker';
select is(public.tdc_pro_next(), null, 'a finished event is not read again, nor the list within the day');
update public.tbl_pro_tours set read_at = now() - interval '1 hour', events_read_at = now() - interval '1 day' where id = 'snooker';
select is(public.tdc_pro_next()->>'read', 'events', 'the list once a day, for the next event');

-- ─── The next event: the same pros, one walk-in each ───
select public.tdc_pro_events_read('snooker', '{"id": "ev_two", "name": "Test Open", "tour": "professional", "start_date": "2026-12-21", "end_date": "2026-12-27"}');
reset role;
select pg_temp.feed(pg_temp.draw(jsonb_build_array(
	pg_temp.slot(1, 'mt_9', 'a', 'c', 'finished', null, null, 'a', true),
	pg_temp.slot(2, 'mt_8', 'b', 'd', 'scheduled'))));
select isnt((select competition_id from public.tbl_pro_tours where id = 'snooker'), :'comp'::uuid, 'the tour follows the new event');
select is(private.tdc_tournament_status(:'comp'), 'complete', 'the last one stays as it was');
select is(pg_temp.places(), '1.1 mt_9 ac walkover, 1.2 mt_8 bd, 2.1 - ', 'a walkover given, not played');
select is(pg_temp.known((select competition_id from public.tbl_pro_tours where id = 'snooker')), 'mt_9 semi_final 11 a-c a finished walkover, mt_8 semi_final 11 b-d - scheduled',
	'a walkover read back as one');
select is((select count(distinct en.solo_player_id)::integer from public.tbl_entries e join public.tbl_entities en on en.id = e.entity_id
	join public.tbl_competitions c on c.id = e.competition_id where c.pro_tour = 'snooker'), 4, 'four pros, one record each, across both events');

select * from finish();
rollback;
