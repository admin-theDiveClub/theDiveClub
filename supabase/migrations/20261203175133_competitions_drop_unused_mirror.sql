-- Competitions redesign, step 4, after stage 3: the mirror's unused old → new
-- functions go (docs/design/competitions-functions.md, "Stage 3 done 3 Dec";
-- STATUS-detail RD1).
--
-- The mirror (20261203093325) copied every write of an old competitions
-- table into the new ones. Stage 3 moved every writer onto the new tables
-- and dropped each old table's mirror trigger, a copy back on the new table
-- taking its place. Nothing calls these 27 any more: no trigger, no function,
-- no view, policy or default (checked 3 Dec on a fresh reset, with pg_depend
-- and every function's text).
--
-- Seven stay, still called:
--   tdc_mirror_team, tdc_mirror_league_entrant, tdc_mirror_team_size:
--     tdc_turn_league_season (a season turning to singles or back);
--   tdc_mirror_competition_tables: the competition venues' copy back;
--   tdc_mirror_entry_key: tdc_mirror_league_entrant, and the mirror's check
--     (tools/competitions-move/mirror-check.sql);
--   tdc_mirror_league_fixture_gone: trigger tbl_league_fixtures_a_gone (an
--     old team deleted takes its fixtures);
--   tdc_mirror_venue: trigger tbl_venues_a_mirror.
-- They go with the old tables (step 7).
--
-- No cascade: a drop that something still needs fails the migration.

drop function private.tdc_mirror_buy_in(p_id uuid);
drop function private.tdc_mirror_competition_role();
drop function private.tdc_mirror_competition_venue(p_competition_id uuid, p_venue_id uuid);
drop function private.tdc_mirror_connect_request();
drop function private.tdc_mirror_deleted_match();
drop function private.tdc_mirror_join_request(p_id uuid);
drop function private.tdc_mirror_league(p_id uuid);
drop function private.tdc_mirror_league_fixture(p_id uuid);
drop function private.tdc_mirror_league_round(p_league_season_id uuid, p_round integer);
drop function private.tdc_mirror_league_season(p_id uuid);
drop function private.tdc_mirror_match();
drop function private.tdc_mirror_match_side_players_trg();
drop function private.tdc_mirror_notification();
drop function private.tdc_mirror_played_at(p_competition_id uuid);
drop function private.tdc_mirror_poster(p_tournament_id uuid);
drop function private.tdc_mirror_round_rules(p_tournament_id uuid, p_bracket text, p_round integer);
drop function private.tdc_mirror_rules(p_rules jsonb);
drop function private.tdc_mirror_side(p_match_id uuid, p_side text, p_kind text, p_player_id uuid, p_team_id uuid, p_current uuid);
drop function private.tdc_mirror_stage_tables(p_tournament_id uuid);
drop function private.tdc_mirror_standing_column(p_id uuid);
drop function private.tdc_mirror_touch_match(p_match_id uuid);
drop function private.tdc_mirror_tournament(p_id uuid);
drop function private.tdc_mirror_tournament_entrant(p_id uuid);
drop function private.tdc_mirror_tournament_fixture(p_id uuid);
drop function private.tdc_mirror_tournament_series(p_series_id uuid);
drop function private.tdc_mirror_trg();
drop function private.tdc_mirror_venue_table(p_venue_id uuid, p_number integer);
