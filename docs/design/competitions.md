# Competitions: one model for leagues, tournaments and team play — the brief

**Not settled. A brief for the chat that designs it** (written 2 Dec 2026, from the conversation that planned the 2 Dec scotch doubles night). Nothing here is decided except where marked **UV**. Everything marked *Claude's* is a proposal UV has seen but not agreed. The first job is to design this **with UV, plan first**, then write the settled design over this file.

---

## 1. What UV wants (his words, 2 Dec)

- **Every match is one team against one team.** Team size decides the scorecard.
- **"A league is just a round-robin between X number of entries where each entity is a team of Y amount of players"**, and each match in it can be any match format (e.g. fixed 25 frames). So leagues and tournaments "should be able to take the same forms" — **"we should somehow combine league and tournaments"**, and **"almost every night in league will serve like a tournament"**.
- **Two kinds of team play:**
  - *Doubles*: "a normal tournament which uses singles scorecards but each player is actually a team of two players".
  - *Team-based*: the team league format inside any competition, e.g. "a knock-out tournament but each player is a team and each team is playing a race to 13 and each frame is a 1-vs-1".
- **Doubles stats** "should be kept away from player's profiles for now and should not mix with singles or team stats" — "connected to their profiles but not counted with normal stats for one-vs-one frames". (This is how social doubles already behaves: `docs/systems/matches.md`, "Doubles".)
- **Social:** "a page which sits after create a match so that user can then select players in each team".
- **Tournaments:** the TD sets team play in Format / Entries, then gets "a new page/section to manage teams", managed "just like they do for leagues".
- **"Re-work of league and tournament management pages so that they almost work in the exact same way."**
- **Clean underneath before the club opens for real.** "If a careful clean-up and redesign at DB level is needed, I would rather work on that in some sort of sandbox where we can make edits freely and then apply to the site or migrate existing data into a completely new DB." Use the 2 Dec night "as learning".
- **Tables:** the tournament table assignment built for 2 Dec "will later evolve into the booking system for all clubs".

## 2. What exists today (facts, production 2 Dec)

| | League | Tournament | Shared |
|---|---|---|---|
| Functions (`tdc_%` touching each) | 108 | 99 | 24 (lists, profile, short links, permissions) |
| Page code | ~9,500 lines, 10 pages (`src/leagues/`, `league-*.js`, `league-card.js` 3,300) | ~7,800 lines, 9 pages (`src/tournaments/`, `tournament-bracket.js` 4,300) | `/match/` (`match.js` 5,500), `match-settings.js` |
| Live data | 8-Ball Mainstream 2026-27 running: 12 teams, 89 entrants, 169 fixtures, 367 lineup rows. Summer Singles and Women's League taking entries | 7 tournaments, 129 entrants, 212 fixtures | |

| Layer | League | Tournament |
|---|---|---|
| The event | `tbl_leagues` › `tbl_league_seasons` (+ `tbl_seasons` periods) | `tbl_tournaments`, recurring via `series_id` |
| Entered | Players on teams: `tbl_league_season_entrants` (`team_id`, `is_captain`, confirmation, placeholders); singles = an automatic team of one | Players: `tbl_tournament_entrants` (seed, status, buy-ins, walk-ins, connect) |
| Teams | `tbl_teams` (`league_season_id` not null) | none |
| Fixtures | `tbl_league_fixtures`: team v team, date, `table_numbers`, venue; no progression | `tbl_tournament_fixtures`: entrant v entrant, sources (`winner_of`/`loser_of`), bracket, pool; no date or tables |
| Schedule | Circle method (`tdc_generate_league_fixtures`) | Five formats (single, double elimination, round robin, groups then knockout, Swiss) |
| Rules | League rules + season overrides (`tdc_rules_for_league_season`) | Tournament rules + round rules (`tdc_rules_for_round`) |
| Standings | `tdc_league_standings` | `tdc_tournament_table`: **already the same columns table** (`tbl_league_standing_columns` has `tournament_id`) and builder |
| Make a match | `tdc_create_league_match` | `tdc_create_fixture_match` |
| Card | `/match/` (singles) or `/leagues/card/` (lineups, blind exchange, two signatures) | `/match/` |
| Who runs it | `tdc_can_run_league`, `tdc_can_manage_league`, `tdc_can_control_team` | `tdc_can_run_tournament` (roles table already has both columns) |

**Already shaped for this:** `tbl_matches` sides are "a player or a team" (`home_side_kind`, one-thing checks); social doubles seats (`tbl_match_side_players`, 2–4 a side) and every stats read already leaves doubles out; `team_size` is a ruleset key (v3) and tournaments carry it at 0; the lineup tables (`tbl_league_match_order`, `_squad`, `_sides`) are keyed by match.

**The team card is tied to leagues in two places only:** who is on a team (it reads `tbl_league_season_entrants`) and who runs the match (`private.tdc_league_season_of_match` → `tdc_can_run_league`).

## 3. Claude's proposals so far (not agreed)

- **Three blocks.** A *team* (size; plays *together* or *frame by frame*), a *match* (team v team + match rules), a *competition* (teams entered, a format, match rules, spread over one night or a round per night). Every event mapped onto it in the conversation: 8-Ball Mainstream, Summer Singles, a club knockout, scotch doubles, a team knockout, a social match.
- **The card follows the match's shape, chosen at creation:** team size 1 → singles card; *together* → `/match/` with seats (doubles); *frame by frame* → the team card, which would leave `/leagues/`. Team play could then be a competition setting rather than a ruleset key.
- **An entrant is a player or a team**, never both, as a match side is.
- **A league = a recurring series; a season = one competition; a night = a round** (not a tournament of its own, or the season's standings split). Night tools (Start round, tables, TV) then work for any round.
- **Routes discussed:** (a) let tournaments absorb what leagues do, retire league pages after the running seasons, then drop the league tables; (b) a clean redesign on the local copy first. UV leans to (b) before opening.
- **The sandbox:** the local copy (`docs/systems/tests.md`) is a full Supabase built from migrations. For data moves, rehearse on a read-only copy of production's data loaded locally. *Claude advised against* a brand-new database: accounts, storage, push subscriptions, the credits ledger, short links and the `db.` domain would all have to move.

## 4. Questions still open with UV

1. Social teams: picked per match, or saved named teams reused across matches?
2. Clean redesign on the sandbox, then one migration of everything; or staged? When may the running league seasons be touched?
3. Past league seasons: moved into the new model, or kept read-only?
4. Season-long team features (reserves, away, captains claiming, confirmation, join requests, placeholders): which carry into every competition?
5. Tables as venue resources and bookings (§1, last point): how a competition reserves tables, and whether two competitions can share a venue's tables.
6. Naming underneath ("competition"?) and on the pages.

## 5. Stop-gaps from 2 Dec that the redesign must clear up

- **Each scotch doubles team is a walk-in record** ("Alice & Bob") entered in a tournament, with the accounts that may score for it linked (UV's idea, 2 Dec). Their frames are credited to those records, not the players. The redesign turns them into proper teams with their players, and removes the records.
- **Tournament tables** (2 Dec): plain table numbers on the tournament and its fixtures, auto-assigned. To become venue tables and bookings.
- See `docs/systems/tournaments.md` and `docs/DECISIONS.md`, 2 Dec, for what was actually built.

## 6. Before starting

Read `CLAUDE.md` (§5 the ideas that hold it together, §9 lessons), `docs/systems/leagues.md`, `docs/systems/tournaments.md`, `docs/systems/matches.md` ("Doubles"), `docs/systems/tests.md`. Model: **Opus** (`docs/MODELS.md`).
