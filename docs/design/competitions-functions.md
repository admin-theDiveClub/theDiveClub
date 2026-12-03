# Competitions step 4: the functions to move

The working list for step 4 of the redesign (`competitions.md` §10, STATUS-detail RD1): every function that reads or writes the old league and tournament tables or columns on 3 Dec, **245 of them, about 480 KB of SQL**, grouped in the order §10 sets. Done in that order, one area at a time, each area's tests carried over first. Patch each function's text from a freshly reset database, never retype it (CLAUDE.md §9). *Not carried* marks the functions §10 retires. Mark an area done here as it lands; this file is deleted at the switch.

**How they move (Claude's, 3 Dec), so every test passes at every step:** (1) **the mirror** (migration `20261203093325`, built 3 Dec): triggers on the old tables copy every write into the new ones as the move does, proved by `tools/competitions-move/mirror-tests.py` and on the 3 Dec backup (its catch-up changes nothing the move made); (2) **the reads**, area by area below, onto the new tables while today's functions still write the old ones; **Production switches after (2)** (UV, 3 Dec): today's pages on the new tables, the old tables still the record. (3) **the writes**, after the switch, as §10's new functions and §11's pages replace today's one at a time; then nothing writes the old tables and the mirror goes.

| Area | Functions | KB | Done |
|---|---|---|---|
| 1. Permissions and the rules cascade (§6; first, everything else asks these) | 17 | 8 | |
| 2. The match core (cards, frames, sides, lineups, making and deleting matches) | 40 | 90 | |
| 3. Entities and entries (teams, pairs, entrants, members, join requests, buy-ins, connect requests) | 53 | 60 | |
| 4. Creating and settings (series, competitions, stages; status, venues, tables, pictures, documents, roles, round rules) | 38 | 43 | |
| 5. Fixtures and the formats (the schedule, the five draws, progression, Clear result, tables) | 52 | 141 | |
| 6. Standings (one table builder, one columns table) | 12 | 28 | |
| 7. Lists, profile, feed, notifications (with short codes, posters and the public reads) | 32 | 81 | |
| Kept until step 7 (already knows the new tables (step 2); its old-table parts go when the old tables do) | 1 | 21 | |

## 1. Permissions and the rules cascade

`private.tdc_can_control_team`, `private.tdc_can_delete_match`, `private.tdc_can_edit_match`, `private.tdc_can_edit_standings`, `private.tdc_can_manage_league`, `private.tdc_can_override_match`, `private.tdc_can_run_league`, `private.tdc_can_run_tournament`, `private.tdc_competition_rank`, `private.tdc_is_league_captain`, `private.tdc_rules_for_league_season`, `private.tdc_rules_for_round`, `private.tdc_singles_on_league_rules`, `private.tdc_match_competition`, `private.tdc_league_season_of_match`, `tdc_may_run_tournament`, `tdc_may_delete_tournament`

## 2. The match core

`private.tdc_card_state`, `private.tdc_frame_edit_log`, `private.tdc_frames_locked_guard`, `private.tdc_lineup_match`, `private.tdc_lineup_slots`, `private.tdc_materialise_lineup_frames`, `private.tdc_match_side_players`, `private.tdc_my_player_on_match`, `private.tdc_side_in_match`, `private.tdc_side_of_player`, `private.tdc_league_match_side`, `private.tdc_doubles_side_name`, `private.tdc_refreeze_league_matches`, `private.tdc_refreeze_tournament_matches`, `private.tdc_match_venue_list`, `private.tdc_tournament_match_link`, `tdc_answer_card`, `tdc_approve_card`, `tdc_submit_card`, `tdc_record_frame`, `tdc_create_match`, `tdc_create_league_match`, `tdc_create_team_match`, `tdc_create_fixture_match`, `tdc_delete_match`, `tdc_detach_fixture_match` *(not carried)*, `tdc_detach_league_match`, `tdc_reset_league_match`, `tdc_swap_frame_player`, `tdc_lineup_state`, `tdc_lock_lineup`, `tdc_unlock_lineup` *(not carried)*, `tdc_submit_lineup`, `tdc_set_lineup_slot`, `tdc_match_lineup`, `tdc_match_squad` *(not carried)*, `tdc_set_match_squad`, `tdc_apply_lineup_cutoff`, `tdc_delete_loose_tournament_match`, `tdc_put_back_tournament_match`

## 3. Entities and entries

`private.tdc_singles_fill_teams`, `private.tdc_singles_team_of_one`, `private.tdc_team_active_players`, `private.tdc_team_join_requests_on_team`, `private.tdc_team_limit`, `tdc_add_entrant`, `tdc_add_league_entrant`, `tdc_add_walk_in_entrants`, `tdc_remove_entrant`, `tdc_remove_league_entrant`, `tdc_set_entrant`, `tdc_set_league_entrant`, `tdc_set_league_entrants_status`, `tdc_confirm_league_entry`, `tdc_unconfirm_league_entry`, `tdc_enter_tournament`, `tdc_withdraw_from_tournament`, `tdc_withdraw_league_entry`, `tdc_league_show_interest`, `tdc_link_my_league_records`, `tdc_create_team`, `tdc_update_team`, `tdc_delete_team`, `tdc_request_team`, `tdc_cancel_team_request`, `tdc_decline_team_request`, `tdc_team_claim_player`, `tdc_team_release_player`, `tdc_team_set_captain`, `tdc_set_team_player_active`, `tdc_team_join_requests`, `tdc_team_roster`, `tdc_set_team_picture`, `tdc_add_buy_in`, `tdc_remove_buy_in`, `tdc_set_buy_in_paid`, `tdc_tournament_buy_ins`, `tdc_ask_to_connect`, `tdc_answer_connect`, `tdc_cancel_connect`, `tdc_my_connect_requests`, `tdc_tournament_connect_requests`, `tdc_search_entrants`, `tdc_search_league_players`, `tdc_league_season_entrants`, `tdc_league_season_rosters`, `tdc_league_season_teams`, `tdc_tournament_entrants`, `tdc_league_unplaced`, `tdc_set_seeds`, `tdc_my_entry`, `tdc_league_join_info`, `tdc_my_tournament_players`

## 4. Creating and settings

`private.tdc_league_document_slot_free`, `private.tdc_season_venue_list`, `private.tdc_tournament_venue_list`, `private.tdc_derived_tournament_status`, `private.tdc_tournament_status`, `private.tdc_tournament_play_started`, `private.tdc_league_ready`, `tdc_create_league`, `tdc_create_league_season`, `tdc_create_tournament`, `tdc_next_tournament`, `tdc_update_league`, `tdc_update_league_season`, `tdc_update_tournament`, `tdc_delete_tournament`, `tdc_set_league_season_status`, `tdc_set_league_season_venues`, `tdc_set_tournament_venues`, `tdc_set_tournament_tables`, `tdc_set_tournament_recurring`, `tdc_set_league_picture`, `tdc_set_tournament_picture`, `tdc_set_league_document`, `tdc_set_league_public_players`, `tdc_set_league_show_rules`, `tdc_set_format_options`, `tdc_add_competition_role`, `tdc_remove_competition_role`, `tdc_add_league_role`, `tdc_remove_league_role`, `tdc_competition_officials`, `tdc_set_round_rules`, `tdc_clear_round_rules`, `tdc_round_rules`, `tdc_tournament_venue_list`, `tdc_tournament_status`, `tdc_league_season_readiness`, `tdc_league_season_info`

## 5. Fixtures and the formats

`private.tdc_assign_tables`, `private.tdc_build_bracket`, `private.tdc_clear_fixture_forward`, `private.tdc_draw_drift`, `private.tdc_entrants_follow_draw`, `private.tdc_fixture_finished`, `private.tdc_fixture_has_result`, `private.tdc_fixture_outcome`, `private.tdc_fixture_void`, `private.tdc_fixture_would_loop`, `private.tdc_import_singles_night`, `private.tdc_league_fixture_number`, `private.tdc_tournament_fixture_number`, `private.tdc_redraw_draft`, `private.tdc_refresh_late_byes`, `private.tdc_round_robin_fixtures`, `private.tdc_shift_rounds`, `private.tdc_slot_nobody`, `private.tdc_swiss_round`, `private.tdc_swiss_rounds`, `private.tdc_swiss_search`, `private.tdc_league_take_unplayed_match_off`, `tdc_add_fixture`, `tdc_add_league_fixture`, `tdc_cascade_draw`, `tdc_clear_draw`, `tdc_clear_fixture_result`, `tdc_clear_league_fixtures`, `tdc_delete_round` *(not carried)*, `tdc_insert_round`, `tdc_fixture_candidates`, `tdc_fixture_source_candidates` *(not carried)*, `tdc_generate_draw`, `tdc_generate_league_fixtures`, `tdc_make_knockout`, `tdc_move_through`, `tdc_next_swiss_round`, `tdc_populate_draw`, `tdc_remove_fixture`, `tdc_remove_league_fixture`, `tdc_resolve_draw`, `tdc_set_fixture`, `tdc_set_fixture_source`, `tdc_set_fixture_table`, `tdc_set_league_fixture`, `tdc_shuffle_draw`, `tdc_swap_fixture_player`, `tdc_swap_league_fixture_sides`, `tdc_draw_state`, `tdc_league_fixtures`, `tdc_tournament_draw`, `tdc_tournament_loose_matches`

## 6. Standings

`private.tdc_seed_standing_columns`, `private.tdc_seed_tournament_standing_columns`, `tdc_league_standings`, `tdc_tournament_table`, `tdc_public_league_standings`, `tdc_add_standing_column`, `tdc_remove_standing_column`, `tdc_move_standing_column`, `tdc_reset_standing_columns`, `tdc_set_standing_column_rank`, `tdc_team_star_counts`, `tdc_league_star_average`

## 7. Lists, profile, feed, notifications

`private.tdc_notify`, `private.tdc_notify_collapsing`, `private.tdc_new_short_code`, `private.tdc_short_code_problem`, `private.tdc_short_target`, `private.tdc_poster_snapshot`, `private.tdc_tournament_poster_row`, `private.tdc_follow_entrants`, `tdc_head_to_head`, `tdc_home_cards`, `tdc_my_active`, `tdc_my_feed`, `tdc_my_leagues`, `tdc_my_live_matches`, `tdc_my_matches`, `tdc_my_tournaments`, `tdc_open_tournaments`, `tdc_player_profile`, `tdc_public_draw`, `tdc_public_league_season`, `tdc_tournament_follow`, `tdc_tournament_history`, `tdc_tournament_poster`, `tdc_tournament_public`, `tdc_publish_poster`, `tdc_unpublish_poster`, `tdc_resolve_short_code`, `tdc_set_short_code`, `tdc_short_code_status`, `tdc_short_link`, `tdc_search_leagues`, `tdc_venue_competitions`

## Kept until step 7

`private.tdc_merge_players`
