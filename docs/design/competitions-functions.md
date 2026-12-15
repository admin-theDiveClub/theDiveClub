# Competitions: what is left before the old tables go

Every function's reads and writes are on the new tables (`competitions.md` §3). This is what stands between that and dropping the old ones, and the traps on the way. It is deleted when they are dropped (*Claude's*).

## Where it stands

- **The new tables are the record.** Nothing of ours writes an old table but the copies back and `private.tdc_merge_players`, which writes both. Test 144 proves it, one section a table, and that old and new hold the same rows after each writer.
- **The old tables are kept current** by triggers on the new ones (`private.tdc_mirror_back_*`), because pages and functions still read them.
- `tools/competitions-move/` has the check that the two agree (`mirror-check.sql`, `mirror-tests.py`) and the comparison of every answer before and after a change. `docs/systems/tests.md`, "The competitions move's own checks".

## The areas

Migrations name a function's area by these numbers. All are done.

| Area | Functions |
|---|---|
| 1 | Permissions and the rules cascade |
| 2 | The match core: cards, frames, sides, lineups, making and deleting matches |
| 3 | Entities and entries: teams, pairs, players, join requests, buy-ins, connect requests |
| 4 | Creating and settings: series, competitions, stages, status, venues, tables, pictures, roles, round rules |
| 5 | Fixtures and the formats: the schedule, the draws, progression, Clear result, tables |
| 6 | Standings |
| 7 | Lists, profile, feed, notifications, short codes, posters, public reads |

## Stage 3 done 3 Dec

The writes, one old table at a time, each function keeping its name and arguments. Migrations name these rows ("stage 3 table, row 3").

| Row | Old table, now written in | Worth knowing |
|---|---|---|
| 1 | `tbl_league_standing_columns` → `tbl_standing_columns` | |
| 2 | Round rules, posters, buy-ins, team join requests; the competition on connect requests | |
| 3 | League and tournament fixtures → `tbl_fixtures`; a match's sides | A league night's stage is made with its first fixture and removed with its last. Match numbers and a match's tournament link are kept by triggers on `tbl_fixtures`. Writers take a match off a fixture before emptying a side |
| 4 | Tournament entrants, teams, league entrants → `tbl_entries`, `tbl_entities`, `tbl_members` | League writers go through `private.tdc_put_league_entrant` |
| 5 | Tournaments, seasons, leagues, their venues and officials → series, competitions, stages | `private.tdc_put_tournament`, `private.tdc_put_league_season`. A season turns between teams and singles with `private.tdc_turn_league_season` |

**Seven of the first copy's functions (old to new) stay, still called:** `private.tdc_mirror_team`, `tdc_mirror_league_entrant`, `tdc_mirror_team_size` (a season turning), `tdc_mirror_competition_tables` (venues), `tdc_mirror_entry_key` (the check), and two triggers' `tdc_mirror_league_fixture_gone` and `tdc_mirror_venue` (a venue's tables still follow its `table_count`). One guard stays on an old table: `tdc_league_entrant_needs_account`.

## Left before the old tables go

**1. The pages' own reads of old tables:**

| Script | Reads |
|---|---|
| `competition.js` | `tbl_league_standing_columns`, `tbl_leagues`, `tbl_tournaments` |
| `league-card.js` | `tbl_league_fixtures`, `tbl_league_seasons`, `tbl_league_standing_columns` |
| `match.js` | `tbl_league_fixtures`, `tbl_match_side_players` |
| `competition-my-match.js` | `tbl_teams` |
| `player-star.js` | `tbl_league_fixtures` |
| `tdc.js` | `tbl_tournament_fixtures` |
| `tournament-nav.js` | `tbl_tournaments` |
| `venue-picker.js` | `tbl_tournament_venues`, `tbl_league_season_venues` |
| `sandbox-create.js` | `tbl_tournaments` |

**2. About 135 functions still name an old table** (43 private, 92 public), most reading their own row through the copy. Others read a match's old side columns. List them afresh from `pg_proc`; never from here.

**3. What only the old rows hold**, to be carried or let go when they are dropped:
- A singles league player's "team of one" and their old entrant id, which `tdc_league_season_entrants`, `_rosters`, `_teams` and the league writers still use.
- A league with no season yet: its venue (`private.tdc_can_manage_league` asks the old row).
- Notes on league fixtures (one imported line, 11 times) and on entrants: nothing shows them.
- The placeholder mark: nothing writes it; a new place with no account is one.

**4. Realtime.** `tbl_fixtures` is not published, and no browser may read it. Open pages hear of a change on the topic `competition:<id>` (`private.tdc_competition_changed`); `tbl_tournament_fixtures` is still published.

**5. The storage rules** (`competitions.md` §3.12).

**6. Then, in one migration:** the copies back, the old tables, the old columns on `tbl_matches`, `tbl_frames`, `tbl_competition_roles` and `tbl_notifications`, `private.tdc_merge_players`' old half, the seven functions above, and the bridges (`private.tdc_is_tournament`, `tdc_is_league_season`, `tdc_season_entrants`, the views `v_tournament_fixtures` and `v_tournament_entrants`) where nothing asks them.

**Functions no page calls, to go at the same time:** `tdc_card_changes_since_signing`, `tdc_delete_round`, `tdc_detach_fixture_match`, `tdc_fixture_source_candidates`, `tdc_match_squad`, `tdc_unlock_lineup`, `private.tdc_is_valid_sa_id`. More public ones are named by no page; check each is not called inside another before it goes.

**Version 4 rules on new matches** can come before or after (`competitions.md` §5).

## Traps

- **Patch a function's text from a freshly reset database; never retype it.**
- **A writer that reads its own row from the old table sees it only after the copy back**, so the order of its statements matters.
- **A fixture can hold a match only when both its sides are known.** The new tables refuse what the old allowed.
- **Tables need a venue.** A competition played nowhere has none.
- **`tdc_league_standings` and the rest say `team` in a league where the new tables say `entry`**, and the writers translate.
- A test that writes a new table alone, for a competition the old tables never had, turns the copy back off for its transaction (141, 143). Any other sets up through the functions, `tests.put_on_draw` or `tests.put_league_entrant`.
