-- Every change to a competition, live, for everyone with its page open
-- (UV, 9 Dec: "On competition page, user should be subscribed to all changes
-- on the comp where matches are active").
--
-- The page listened to its matches only (tbl_matches, their events, the
-- director's scores), and only when signed in; everything else (the draw
-- changed by another director, an entry, a table, a round's rule, the status)
-- waited for its half-minute read, and a visitor signed out read only that.
-- The new competition tables cannot be listened to as tables are: they have
-- row security and no policy by design (20261203083444), every read going
-- through a tdc_ function, and Realtime's table feed sends a row only to
-- someone who may select it.
--
-- So the database says it itself. A trigger on every table a competition's
-- changes land in sends one broadcast, "changed", on the topic
-- competition:<its id>, once per transaction whatever the number of rows (a
-- draw of 64 fixtures is one message). The message carries nothing but that:
-- no row, no name, no score. The page reads the competition again through the
-- functions it reads with already, which decide what each visitor may see, so
-- the topic is public (private false) and a visitor signed out may listen too.
-- Claude's, 9 Dec (DECISIONS): rejected were a read policy on the new tables
-- (against their rule, and it would open their rows to the API) and
-- publishing them to the table feed (which sends nothing without one).
--
-- realtime.send never fails the write it is called from: it catches its own
-- error and raises a warning. The trigger below only finds the competition.
-- Where a row cannot be traced to one (a match that is nobody's, a fixture
-- whose stage went in the same cascade), nothing is sent.
--
-- The tables, by how a row is traced to its competition:
--   itself      tbl_competitions
--   competition tbl_stages, tbl_entries, tbl_entities, tbl_members,
--               tbl_competition_roles, tbl_competition_venues,
--               tbl_standing_columns, tbl_posters, tbl_matches
--   stage       tbl_fixtures, tbl_round_rules, tbl_stage_tables
--   fixture     tbl_fixture_tables
--   entry       tbl_entry_buy_ins
--   match       tbl_match_events, tbl_frames, tbl_match_result_override,
--               tbl_frame_change_accept, tbl_match_side_players,
--               tbl_league_match_sides, tbl_league_match_squad,
--               tbl_league_match_resets
-- Not tbl_league_match_order (the blind exchange: when a captain sends an
-- order is not told; the order shows when the sides are written, which is).
--
-- Checked by test 161.

do $$
begin
	if to_regprocedure('realtime.send(jsonb, text, text, boolean)') is null then
		raise exception 'realtime.send is not on this database, so a competition cannot say it changed. Nothing was made.';
	end if;
end $$;

create or replace function private.tdc_competition_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_how text := tg_argv[0];
	v_col text := tg_argv[1];
	v_rows jsonb[];
	v_row jsonb;
	v_key uuid;
	v_cid uuid;
	v_flag text;
begin
	if tg_op = 'INSERT' then v_rows := array[to_jsonb(new)];
	elsif tg_op = 'DELETE' then v_rows := array[to_jsonb(old)];
	else v_rows := array[to_jsonb(new), to_jsonb(old)];
	end if;

	foreach v_row in array v_rows loop
		v_key := (v_row ->> v_col)::uuid;
		continue when v_key is null;
		v_cid := case v_how
			when 'competition' then v_key
			when 'stage' then (select s.competition_id from public.tbl_stages s where s.id = v_key)
			when 'fixture' then (select s.competition_id from public.tbl_fixtures f join public.tbl_stages s on s.id = f.stage_id where f.id = v_key)
			when 'entry' then (select e.competition_id from public.tbl_entries e where e.id = v_key)
			when 'match' then (select m.competition_id from public.tbl_matches m where m.id = v_key)
		end;
		continue when v_cid is null;
		-- Once a transaction: the message goes out when it commits, so one says it
		v_flag := 'tdc.live_' || replace(v_cid::text, '-', '');
		continue when coalesce(current_setting(v_flag, true), '') = '1';
		perform set_config(v_flag, '1', true);
		perform realtime.send('{}'::jsonb, 'changed', 'competition:' || v_cid::text, false);
	end loop;
	return null;
end;
$$;

revoke all on function private.tdc_competition_changed() from public, anon, authenticated;

do $$
declare
	t record;
begin
	for t in
		select * from (values
			('tbl_competitions', 'competition', 'id'),
			('tbl_stages', 'competition', 'competition_id'),
			('tbl_entries', 'competition', 'competition_id'),
			('tbl_entities', 'competition', 'competition_id'),
			('tbl_members', 'competition', 'competition_id'),
			('tbl_competition_roles', 'competition', 'competition_id'),
			('tbl_competition_venues', 'competition', 'competition_id'),
			('tbl_standing_columns', 'competition', 'competition_id'),
			('tbl_posters', 'competition', 'competition_id'),
			('tbl_matches', 'competition', 'competition_id'),
			('tbl_fixtures', 'stage', 'stage_id'),
			('tbl_round_rules', 'stage', 'stage_id'),
			('tbl_stage_tables', 'stage', 'stage_id'),
			('tbl_fixture_tables', 'fixture', 'fixture_id'),
			('tbl_entry_buy_ins', 'entry', 'entry_id'),
			('tbl_match_events', 'match', 'match_id'),
			('tbl_frames', 'match', 'match_id'),
			('tbl_match_result_override', 'match', 'match_id'),
			('tbl_frame_change_accept', 'match', 'match_id'),
			('tbl_match_side_players', 'match', 'match_id'),
			('tbl_league_match_sides', 'match', 'match_id'),
			('tbl_league_match_squad', 'match', 'match_id'),
			('tbl_league_match_resets', 'match', 'match_id')
		) as v(tbl, how, col)
	loop
		execute format(
			'create trigger tdc_competition_changed after insert or update or delete on public.%I for each row execute function private.tdc_competition_changed(%L, %L)',
			t.tbl, t.how, t.col);
	end loop;
end $$;
