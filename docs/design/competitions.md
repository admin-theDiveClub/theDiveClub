# Competitions: one model for leagues, tournaments and team play

The one model behind every league, tournament and team match: what its parts are, its tables, and the rules that hold it together. **The tables, the move of every row into them, and the pages are built and live.** What is not built is in §10 and marked where it belongs. How the pages work: `docs/systems/competition.md`. How a league and a tournament work: `docs/systems/leagues.md` and `tournaments.md`.

UV's own decisions are unmarked. *Claude's* marks what Claude recommended and UV accepted as a whole without ruling on each: UV can overturn any of them.

| | State |
|---|---|
| The tables (§3), the settings (§4), permissions (§6), the venue's tables (§8) | Built |
| Every write on the new tables | Built, by the league and tournament functions under their own names, not the single set of §10 |
| Every read on the new tables | **Not built:** the pages still read old tables directly (`tbl_tournaments`, `tbl_leagues`, `tbl_league_standing_columns`, `tbl_league_seasons`, `tbl_league_fixtures`, `tbl_teams`, `tbl_tournament_fixtures`): `competition.js`, `league-card.js`, `match.js`, `competition-my-match.js`, `player-star.js`, `tdc.js` |
| One page for each job (§11) | Built |
| Rules version 4 on new matches (§5) | Built: every match made since 17 Dec |
| Dropping the old tables (§3.11) | **Not built**: `competitions-functions.md` |
| Other sports (§1.1) | Snooker, padel and soccer as sports, with their disciplines; padel's Americano, sets and points; a snooker frame's points, typed in. Snooker's breaks, scoring it pot by pot, and racing are not built |
| Booking a table (§8) | **Not built** |

---

## 0. Rules for every chat working on this

1. **No new league or tournament feature goes into the old tables.**
2. **Every id is kept.** A league is a series, a season or a tournament a competition, a team an entity, each with the id it always had: picture folders, short codes, shared links, printed QR codes and push links keep working because of it.
3. **Play is never rewritten, and nothing real is deleted** ("Those are real"). Frames, card events, director scores and the rules frozen on matches stay as they are.
4. **A change to these tables or functions is proved with numbers**: every match's score, every standings table and every profile number the same before and after, on a copy of production (§9.6).
5. **The backup comes first** (`docs/systems/tests.md`, "Backing up production and proving the backup").

---

## 1. The model

Two chains: what is played, and who plays it. They meet in three places: an **entry** is entered in a competition, a **fixture** names two entries, a **match** names two entities.

```
series ─< competition ─< stage ─< fixture ──> match ─< frame ─< frame participant ──> player
             │                       │           │                                    ▲
             └─< entry ──────────────┘ (home,     └── home, away: entity              │
                   │                      away)                │                       │
                   └──> entity <──────────────────────────────┘                       │
                          └─< member ─────────────────────────────────────────────────┘
```

| Word underneath | What it is | On the pages |
|---|---|---|
| **championship** | A named parent of series that may or may not be related, above all of this (`docs/systems/tournaments.md`, "Championships") | SABF Nationals |
| **series** | The lasting identity: a league, or a recurring tournament. A one-off tournament is a series of one, never shown as a series | League; the tournament's name |
| **competition** | One event with entries, rules and a table | Season; Tournament |
| **stage** | A part of a competition with its own format and date | Night (Round 7); Groups; Knockout |
| **fixture** | A place in a stage: entry v entry, or winner of / loser of | Fixture; Match |
| **entity** | Who plays as one side: a player alone (solo), a pair, or a team | Player; Pair; Team |
| **member** | A player's place in an entity, in a competition, or both (captain, away, confirmed, paid) | Player |
| **entry** | An entity entered in a competition: status, seed, paid | Entry |

**A competition is described by settings that stand on their own, not by a type** (*Claude's*): format for each stage, one stage or one a night, one-off or one of a series, how many a side, how they play, and whether walk-ins may enter. "League" and "Tournament" are two sets of starting values (§4).

**Play** decides how a frame is made, and is frozen onto every match:

| Play | A side | A frame is |
|---|---|---|
| `singles` | 1 | One player a side |
| `together` | 2 to 4 | Every member of each side, in seat order: doubles. With `scotch` on, a pair plays alternate shots |
| `frame_by_frame` | 2 to 10 | One player a side, from the lineup or every player against every player |

### 1.1 Sports, disciplines and formats

**Other sports will build on this.** A match's rules are chosen as a tree, each level deciding what the next offers:

```
Sport  >  Discipline  >  Format  >  the rest of the rules
Cue sports  >  8-Ball, 9-Ball, 10-Ball, Blackball  >  race to N, best of N  >  breaks, golden break, …
Snooker     >  Snooker, Ten-Red, Six-Red           >  best of N frames       >  …
Padel       >  Padel                               >  race to N games, best of N sets, Americano >  …
Soccer      >  EA Sports FC, eFootball             >  free play, draws        >  …
Racing      >  (its disciplines)                   >  (e.g. heats, time trial) >  …
```

- **Each discipline and format decides the match page**: its stages (§11.4), its scorecard and its input. Cue sports' unit of play is the frame; another sport brings its own.
- **Format is how a match is won** (race to 5, best of 3 sets, fastest lap). Knockout, round robin or a league night is the stage's format, beside the tree.

- **Snooker is a sport of its own**, not a discipline of cue sports (UV, 17 Dec). *Why †:* its own table, its own players, and frames scored in points.
- **Padel's stage formats** (UV, 17 Dec): its knockouts, round robin (Team Americano is one, each game capped at a number of points) and groups then knockout are ours as they are. **Americano is new**: everybody enters alone, each round makes new pairs on the courts, and each player keeps their side's points; **Mexicano is its switch**, the next round's partners taken from the table. Later: Up & Down, Ladder. Swiss not offered, as for pool. Left out: Super-Mexicano, the Mix formats (they need a player's gender, which is not held), Beat the Box, Social Mix, King of the Court, Club Clash.
- **Snooker's disciplines** (UV, 17 Dec): Snooker (15 reds), Ten-Red, Six-Red; each discipline's maximum break (147, 107, 75; 155, 115, 83 with a free ball) is the one rule it checks. A frame has a score, each player's breaks (a run of points, not pool's break) are recorded, and a level frame ends on the re-spotted black, so a frame is never drawn. Shoot Out later, as a saved set of settings (its shot clock dropping to 10 seconds, its blue-ball tiebreak). Left out: Snookerpool, Snooker 900, Power Snooker, Snooker Plus, Tenball, Golden Ball, Sinuca Brasileira. **Built (18 Dec):** each player's points in a frame, typed by hand (`matches.md`, "A snooker frame's points"). The breaks and scoring pot by pot come later, as a structure of their own, once a real player has advised (UV, 18 Dec).
- **Padel's points and serving** (UV, 18 Dec; built 18 Dec, `docs/systems/matches.md`, "Points and who serves"). A point is tapped like a break event, on cards above the scores, and the game's score (15, 30, 40, deuce) is kept by the page; a game won is a frame, so the match score moves as it does now. **Decided:** each point is saved as it is played, as the break in play is, so a second phone, the TV and later a watch follow it, and points can count later. At 40–40 is a match setting: advantage, golden point (the next point wins) or star point; advantage to start. Who serves is set in **Match settings, never asked on the spot**: which team serves first, as the lag winner is, and each team's first server; the page then says who serves and which end each team plays from. Mostly for scorers; a watch as the input comes later.
- **Racing** (UV, 17 Dec): sim rigs and karting both, so a time comes from the game or is typed in. The car is a label on the event, never checked. **Built new: Race** (finishing order over laps or minutes, points by place), **Time attack** (fastest lap in a session, a running leaderboard), **Heats and a final**, and **Qualifying sets the grid**: the heat of many entries (below). **Ours as they are:** a Championship is a league, each race a night, counted from place points; a Drag bracket is our knockout. Later: knockout qualifying, reverse grid, endurance with driver swaps, total time over stages. Left out: sprint weekends and double-headers (more races in a night), Last Man Standing, Joker Lap, NASCAR stages, ballast, the single-lap shootout.

**Built (17 Dec):** cue sports, snooker, padel and soccer, each defined once in `TDCMatchDef.SPORTS` (`docs/systems/matches.md`). A game of padel and a goal are counted as frames are: a match is won on them, and nothing inside one is held yet. **Padel's sets (18 Dec):** a win condition of their own, counted from the games (`matches.md`, "Sets"; UV: games a set a setting, 6 to start, a tie-break game at level; the deciding set a full set or a super tie-break). How it is held (*Claude's*):

| Point | How |
|---|---|
| Defined once, in code | `TDCMatchDef` grows into the tree; pages are generated from it. `private.tdc_check_match_rules` asks the sport first, so a new sport is a new branch |
| The match carries it frozen | Version 4's `sport` key (`cue_sports`, `snooker`, `padel`, `soccer`) above `discipline`. No column: the ruleset holds it, and it never changes on a match |
| No sports table | A new sport needs new code anyway. One comes when a profile or a venue must name its sports |
| Neutral already | Series to entry, standings by entry, the rules, permissions, the card's submit, answer and sign, numbered tables (a court or a lane is a place to play), `together` (padel doubles) and `frame_by_frame` (a team tie) |
| Cue sports' own | `tbl_frames`: break, lag, golden break, break and finish |
| The one place the model would grow | A fixture and a match are two sides. **A race is many entries in one heat**, so racing adds its own kind of event under a stage, feeding the same standings. Making every match many-sided now would rewrite all of pool for a sport that is not coming yet |

---

## 2. The decisions

| # | Decision | By |
|---|---|---|
| 1 | A league night is a **stage** of the season, with its own format, date, venue, tables and TV. Standings belong to the competition and add up every stage that counts | *Claude's* |
| 2 | **One lasting solo entity a player**, made with the player, used for every singles match and entry | *Claude's* |
| 3 | Social teams are **made for the match**. Saving a pair to use again is not built | *Claude's* |
| 4 | Side size and play are **the competition's settings, frozen onto the match as columns**, outside the ruleset | *Claude's* |
| 5 | Settings that stand on their own, not names of types | *Claude's* |
| 6 | A season's team features (reserves, captains claiming, confirming, asking to join, the lineup cutoff) are for **any competition with teams**: on for a season, off for one night. Not built as switches: they are the league's alone | *Claude's* |
| 7 | **One switch a competition, "players need an account"**; off allows walk-ins. Stored, and nothing reads it: leagues ask for an account and tournaments do not | *Claude's* |
| 8 | **A player's singles numbers count only frames with one player a side** (§7) | *Claude's* |
| 9 | **Ruleset versions 1 and 2 are refused**; version 3 stays for matches that have it; new matches are **version 4**, which checks every key (§5) | *Claude's* |
| 10 | Everything moved, past and running, every id kept, switched once | UV |
| 11 | No new feature into the old model | UV |
| 12 | **A venue's tables are rows**; a fixture names its tables. Bookings later | *Claude's* |
| 13 | Underneath: series, competition, stage, fixture, entity, entry. On the pages: League, Season, Tournament, Night, Team, Pair | *Claude's* |
| 14 | A record that was two people in one name became a **pair**; every seat with no account got a walk-in named from it | *Claude's*; the seats UV |
| 15 | Frames on those records are kept, credited to both players | UV |
| 16 | **Nothing real is deleted or changed**: an old tournament's status is its director's to change | UV |
| 17 | Switched as soon as every read was on the new tables, the writes after it, one at a time on the live site | UV |
| 18 | **Sport > Discipline > Format > the rest** (§1.1) | UV; how it is held *Claude's* |

---

## 3. The tables

Every table has row security, no direct access unless stated, and is read and written through `tdc_` functions. "Who did it" columns point at `auth.users` and empty when the account goes. Every lookup column has an index.

### 3.1 `tbl_series`

A league, or a tournament's lasting identity.

| Column | Notes |
|---|---|
| `id` | A league's id; a one-off tournament's own id |
| `name` | 2 to 120 characters. `name_own`: set on its own (`tdc_set_series_name`), so a tournament's save no longer renames it |
| `called` | `league` or `tournament`: the word the pages use, and what today's functions tell the two apart by (*Claude's*) |
| `recurring` | Off for a one-off |
| `rules` | The base ruleset, version 4 |
| `picture_path` | In `league-pictures`, its own folder |
| `short_code`, `short_code_by` | 2 to 8 capitals and digits, unique across everything with a code |
| `document_path`, `show_generated_rules` | A league's rules PDF; the generated rules may be hidden only when there is one |
| `venue_id`, `side_size` | A league's venue and team size, which each new season takes |
| `next_match_number` | A league's counter, shared by its seasons so a match's code never repeats. A tournament counts on its competition |

### 3.2 `tbl_competitions`

| Column | Notes |
|---|---|
| `id`, `series_id`, `name` | |
| `venue_id` | **What it belongs to**: that venue's staff run it, and it is copied onto every match as the rights column. Not where it is played. No page sets it |
| `status` | `draft`, `open`, `ready`, `in_progress`, `on_break`, `complete`, `cancelled`. `status_manual`: set by hand; a season's always is |
| `starts_on`, `ends_on` | |
| `rules` | Overrides on the series' rules (§5) |
| `side_size` | 1 to 10 |
| `play`, `scotch` | `singles` exactly when one a side; `together` 2 to 4; `scotch` only with `together` |
| `accounts_required` | Stored; nothing reads it |
| `entry_mode` | `director_only`, `interested`, `self_confirm` |
| `paid_confirms` | Marking paid also confirms |
| `payment_by` | `entry` (one payment a side) or `member` (a team league: each player) (*Claude's*) |
| `is_listed`, `public_shows_players` | Visible to public; names and faces shown to strangers |
| `max_entries` | 2 to 1,024 |
| `max_reserves` | 0 to 10, only with teams. A team's limit is its size plus this |
| `captains_claim`, `join_requests` | Only with teams. Stored; nothing reads them |
| `entry_fee_credits`, `pay_online`, `pay_venue_id` | The fee, whether it can be paid on the site, and to whose account. `docs/systems/payments.md` |
| `sanctioned`, `sanctioned_at`, `sanctioned_by` | `docs/systems/foundations.md` |
| `picture_path` | In `tournament-pictures`, its own folder |
| `short_code`, `next_match_number`, `notes` | Notes up to 2,000 characters |
| `schedule` | A season's schedule settings (how many times they meet, matches a night, the weekday and time, nights skipped), checked by `private.tdc_schedule_problem` |
| `night_stage_id` | Set on a tournament that **is** a league night's draw: the night it belongs to |

### 3.3 `tbl_stages`

A league's night, or a tournament's one stage.

| Column | Notes |
|---|---|
| `competition_id`, `position` | A night's position is its round number |
| `name` | "Round 7", or the tournament's name |
| `format` | `fixed` (fixtures listed in advance, nothing moves on a result: a league night), `single_elimination`, `double_elimination`, `round_robin`, `groups_knockout`, `swiss`. Groups and their knockout are **one** stage, so every draw generator works on a stage |
| `format_options`, `third_place` | `docs/systems/tournaments.md` |
| `progression`, `auto_start`, `auto_draw` | Whether a result moves the winner on, whether the match it fills starts on its own, whether the draw follows the entries |
| `counts_to_table` | Off: a finals night is left out of the season's table (*Claude's*). Read only for the points a night's places give; no page sets it |
| `starts_at`, `venue_id` | The night; where it is played, else the competition's first venue |
| `rules` | Overrides for this night (§5). A tournament's is not read |

### 3.4 `tbl_fixtures`

| Column | Notes |
|---|---|
| `stage_id`, `bracket`, `round`, `position` | `main`, `losers`, `third_place`, `group`. One of each place. A league fixture's round is 1 within its night |
| `pool` | The group, 1 to 32 |
| `home_source_type` / `_ref`, `away_…` | `entry`, `winner_of`, `loser_of`, `group_position`, `seed` |
| `home_entry_id`, `away_entry_id` | A league fixture with no away side is a bye, and has no match |
| `match_id` | **The fixture points at the match, never the other way**, so deleting a draw never deletes a played match. A match needs both sides known |
| `advanced_entry_id`, `advance_reason` | `bye`, `walkover`, `withdrawal`, `decision`, `not_needed`. Played or awarded, never both |
| `match_number`, `external_ref` | The second for imported fixtures, unique in a competition |
| `scheduled_at`, `venue_id` | Its own date or venue; else the stage's (a postponed fixture keeps its own) |
| `no_table` | Held by hand on no table: none is handed to it |
| `rules` | The match's own win condition: only the win condition, its number and the minutes |
| `notes` | Why a player was changed, which the draw asks for |

### 3.5 `tbl_entities`

| Column | Notes |
|---|---|
| `kind` | `solo`, `pair`, `team` |
| `solo_player_id` | One each. **Made by a trigger for every new player**, walk-ins included |
| `name`, `picture_path` | A team's is required, 2 to 80 characters. An empty pair reads "Alice & Bob"; a solo reads as the player. Pictures in `team-pictures`, its own folder |
| `competition_id` | Set for a side made for one competition; empty for a solo or a saved pair |
| `lineage_id` | The same team across seasons. Not used yet |
| `saved` | Off for a side made for one social match |

### 3.6 `tbl_members`

A player's place: in an entity, in a competition, or both.

| Column | Notes |
|---|---|
| `player_id`, `entity_id` | No entity: a player in a team league who is on no team yet |
| `competition_id` | **One place a player in a competition**, so one team at a time; a transfer changes `entity_id` and keeps the row |
| `seat`, `is_captain` | The order in the side; only with an entity |
| `active` | Off is "away" |
| `status` | `interested`, `active`, `inactive`, `withdrawn`, `suspended` |
| `confirmed_at`, `paid_at` | For each player, when `payment_by` is `member` |

**Removing somebody who has played a frame marks them withdrawn and keeps them.** Built for a tournament's entries (§3.7). **Not built for a league:** `tdc_remove_league_entrant` still removes anybody.

### 3.7 `tbl_entries`

| Column | Notes |
|---|---|
| `competition_id`, `entity_id` | Once each. **A player is in at most one entry of a competition** (a trigger) |
| `status` | `interested`, `confirmed`, `withdrawn` |
| `seed`, `confirmed_at`, `paid_at` | |
| `paid_ledger_id`, `rest_paid_at` | Paid on the site, and the rest of a raised fee paid by hand. `docs/systems/payments.md` |

Removing an entry that has played, was awarded a fixture or paid on the site marks it withdrawn and keeps it.

### 3.8 The tables that follow

| Table | Holds |
|---|---|
| `tbl_entry_buy_ins` | A second buy-in and its payment |
| `tbl_competition_venues` | Where it is played, in order. Gives no rights |
| `tbl_venue_tables`, `tbl_stage_tables`, `tbl_fixture_tables` | §8 |
| `tbl_round_rules` | A round's overrides, for a stage and bracket |
| `tbl_standing_columns` | A table's columns, for `entry` or `player` |
| `tbl_competition_roles` | Officials. Still also carries the old tournament and season columns |
| `tbl_posters` | A poster's stored copy |
| `tbl_entity_join_requests`, `tbl_player_connect_requests` | Asking to join a team; a walk-in asked to connect to an account |
| `tbl_notifications`, `tbl_deleted_matches` | Name the competition, and the two entities |
| `tbl_league_match_squad`, `_order`, `_sides`, `_resets` | A team match's lineup, for any competition. Not renamed. `_order` has no access of its own, because the order is blind |

### 3.9 `tbl_matches`

- **Sides:** `home_entity_id`, `away_entity_id`. **Frozen:** `rules`, `side_size`, `play`, `scotch`.
- **`competition_id` and `stage_id` are written once, when the match is made, and never change** (*Claude's*). A social match has neither. A match off the draw has a stage and no fixture.
- The old side columns (`home_side_kind`, `home_player_id`, `home_team_id`, the away ones, `tournament_id`, `loose_round`, `loose_bracket`) are still there and kept the same: many functions still read them. They go with the old tables.

### 3.10 Frames

`tbl_frame_participants.play_order` records who shot first in a doubles frame. `tbl_frames` still has three columns nothing writes (`referee_player_id`, `break_player_id`, `clicker_log`), to be dropped with the old tables. `abandon_reason` is written, by the CueScore import, for a frame not played.

### 3.11 Dropped

**Not built.** The old tables (`tbl_leagues`, `tbl_seasons`, `tbl_league_*`, `tbl_teams`, `tbl_team_join_requests`, `tbl_tournaments`, `tbl_tournament_*`, `tbl_match_side_players`) are still there. Every write goes to a new table, and triggers copy it back to the old one, so whatever still reads them is right. What is left before they can go: `competitions-functions.md`.

### 3.12 Storage

Buckets and paths are as they were, because the ids are. **Not built:** the buckets' rules still ask the old tables. In a storage rule's subquery write `objects.name`, never a bare `name`.

---

## 4. The settings definition and the presets

**`TDCCompetitionDef`** (`scripts/competition-settings.js`) defines every competition and stage setting once: its key, words, values, default, when it applies, and the card it lives on. The cards are generated from it. `TDCMatchDef` does the same for a match's rules.

| Group | Settings |
|---|---|
| Details | Name, picture, short code, dates, status, where it is played |
| Sides | `side_size`; `play` and `scotch` above one a side |
| Entries | `entry_mode`, `paid_confirms`, `max_entries`, `is_listed`, `public_shows_players`, the fee and how it is paid |
| Teams | `max_reserves` |
| Each stage | Format and its options, third place, progression, `auto_start`, `auto_draw`, date, venue, tables |
| Match rules | The ruleset, for the competition, a night, a round or a match (§5) |

**Where a new one starts** (*Claude's*), and nothing more:

| | League season | Tournament |
|---|---|---|
| Stages | One a night | One, single elimination |
| A side | One, or a team frame by frame | One, or more together or frame by frame |
| Walk-ins | No: every player has an account (a director may enter a placeholder) | Yes |
| Who may enter | `self_confirm` | `director_only` |
| Paid by | Each player in a team league, else each entry | Each entry |
| Reserves | 2 with teams | 0 |

---

## 5. The rules cascade and ruleset version 4

**Each level lays only what it changes over the one above, and the result is frozen onto the match when it is made.**

| Level | Where | Who reads it |
|---|---|---|
| Series | `tbl_series.rules`, a whole ruleset | Both |
| Competition | `tbl_competitions.rules`, overrides | Both |
| Night | `tbl_stages.rules`, overrides | A league: `private.tdc_rules_for_league_fixture` |
| Round | `tbl_round_rules`, for each bracket and round | A tournament: `private.tdc_rules_for_round` |
| Match | `tbl_fixtures.rules`, the win condition alone | Both |

- A round's or a night's rules keep only what differs, so a later change above still reaches it.
- **A frozen match does not change by itself.** When whoever runs the competition changes a rule, matches not yet started (no locked lineup, no frame, nothing on the card) are frozen again, and matches under way take **only the rule just changed**, keeping a match's own win condition. Everything else about a played match stays.
- **The sport is set at the series and never below** (the database refuses it); the discipline and the rest may be (a 9-Ball night in an 8-Ball league) (*Claude's*).
- Teams whose every player meets every other play a fixed number of frames, whatever the win condition says.

**Version 4** is version 3 without `team_size`, plus `sport`, with every key's type and range checked. The stored rules of a series and its overrides are version 4, and so is **every match made since 17 Dec** (`docs/systems/matches.md`, "The ruleset is versioned"). The pages send version 4 (`DEFAULT_RULES`, `rulesFor(sport)`); a version 3 ruleset with no sport, from a page older than the site, is made version 4 cue sports by the function that creates the match. A match's team size is its columns, so a rotation table is checked against those. Version 3's check stays for the matches that have it.

---

## 6. Permissions

Each answer is in one place, true or false, never null.

| Asks | Who |
|---|---|
| `private.tdc_is_site_owner()` | The Dive Club's owner, who may do everything |
| `private.tdc_can_run_tournament`, `tdc_can_run_league` | A director of it; any staff of the venue it belongs to; the site owner |
| `private.tdc_can_manage_league` | Who may open its next season: a director of any of its seasons, staff of its venue, whoever made it, the site owner |
| `private.tdc_can_control_team` | Its captain, or whoever runs its competition |
| `private.tdc_can_edit_match` | Anybody on either side, a captain, the match's referee, the competition's officials and scorers, the venue's staff, whoever made a social match, the site owner |
| `private.tdc_can_delete_match` | **Never a sanctioned match.** A social match's players or its maker; otherwise only whoever runs the competition |

Who may do each thing, in words: `docs/systems/matches.md`, `leagues.md`, `tournaments.md`.

**Not built: score entry mode and the referee's rank for a league.** `private.tdc_match_competition` finds tournaments only, so who may enter scores, whether a referee is required, and an official's score being protected from a player's apply to tournament matches alone. A league's approval does apply, from its frozen rules.

---

## 7. Singles numbers count only singles frames

**A frame counts to a player's singles numbers exactly when each side has one player** (*Claude's*): the profile, head to head, the star, points, the standings' players, the feed.

- A team night's frames are one a side, so they count.
- Doubles frames have two a side and don't. The match still shows on the profile as a match ("with Bob vs Carol & Dan").
- A pair's or a team's own record counts frames by side.

There is no one helper: each read leaves doubles matches out itself.

---

## 8. Tables at the venue

| Table | Holds |
|---|---|
| `tbl_venue_tables` | Each venue's tables: a number (1 to 999), a name, in use or not |
| `tbl_stage_tables` | The ones in use for a tournament or a night, in order |
| `tbl_fixture_tables` | A fixture's; several for a team match. `manual`: set by hand |

- Two ways, as `docs/systems/tournaments.md`, "Tables" describes: handed out as matches finish, or set in advance.
- **Tables belong to a venue.** With nowhere chosen, setting them is refused: "Tables belong to a venue, and this tournament is not played at one yet. Set where it is played first." When the venue changes, each fixture's tables follow by number.
- **Not built: bookings** (who has a table and when, two competitions at one venue). Designed on their own later.

---

## 9. Moving the data

Done: every row was copied into the new tables with its id, checked on a copy of production, then on production.

### 9.3 The walk-in merge

`private.tdc_merge_players` carries a walk-in's whole history onto the account. The walk-in's solo entity hands over its entries, places and match sides. Two entries in one competition are refused, as two records in one match are. **A new table that names a player must be added to it.** Its migration holds the query that lists every reference: run it, never trust a list.

### 9.5 Nothing is deleted

A record that named two people ("Faheem & Mohammed") is a pair with the same id. Each half with an account took its seat; every other seat has a walk-in with that first name, even where a walk-in of that name already existed (*Claude's*): they may be one person or two, and a director connects them.

Team matches linked to no fixture moved as they were: matches of their season with no night, their lineups kept.

### 9.6 The checks

For any change that moves this data, before and after, and zero differences: rows in each table; every match's score (`tdc_match_score`) and card; every standings table, both kinds; every player's profile numbers; each fixture's sides and match; every short code; every picture's file; the schema fingerprint. The tools: `docs/systems/tests.md`, "The competitions move's own checks".

---

## 10. Functions

**The league and tournament functions keep their names and do this model's work on the new tables.** The single set once planned (`tdc_create_competition`, `tdc_add_entry`, `tdc_competition_table`, `tdc_match_view` and the rest) was not made, and the pages do not need it: each was to replace a pair that now works.

**Left to build or finish:**

| What | Where |
|---|---|
| The old tables, columns and copies dropped | §3.9 to §3.11, `competitions-functions.md` |
| Score entry mode and rank for leagues | §6 |
| A league player who has played is kept when removed | §3.6 |
| The storage rules on the new tables | §3.12 |
| "Players need an account", captains claiming and asking to join as switches that decide | §2, rows 6 and 7 |
| A pair saved to play again; a team's `lineage_id` | §2, row 3 |
| Table bookings; other sports | §8, §1.1 |

Patch a function's text, never retype it.

---

## 11. Pages

One page for each job. `docs/systems/competition.md` and `matches.md` say how they work.

### 11.1 The page map

| Page | For |
|---|---|
| `/match/?m=` | One match: singles, doubles or a team night |
| `/match/?new=1` | New Match |
| `/matches/` | My Matches |
| `/competitions/` | Every league and tournament |
| `/competition/?c=` | One of them, seen and changed in place by whoever runs it, its players included. There is no page for making one: `/competition/` with no id is a new tournament, `?new=league` a new league |
| `/competition/tv/?c=` | The same on a TV |
| `/competition/my-match/?c=` | Where a player finds their match |

### 11.2 Redirects

Every old address forwards with its id, so shared links and printed codes keep working. The list: `docs/systems/file-map.md`, "Addresses that only forward". A league's short link opens its latest season.

### 11.3 The competition page's tabs

There are none. The page is one page, and each setting is on the card of the thing it changes (`docs/design/in-place-editing.md`).

### 11.4 The reads and their shapes

`tdc_competition_view(competition)` answers the page's frame: the competition and its settings, its series, stages, officials, and what I am in it. A season's answer is built by `private.tdc_league_season_view`. `tdc_competitions_list(limit)` answers the list. The rest are the league and tournament reads (`tdc_tournament_draw`, `tdc_league_draw`, `tdc_league_standings` and so on). Private facts (paid, notes, reasons) are in an answer only for whoever runs the competition. `docs/systems/competition.md`, "The read".

**A match's stages follow its sport, discipline and format, then how many a side and how they play:**

| Stage | Singles | Together (doubles) | Frame by frame (teams) |
|---|---|---|---|
| Sides | The two players | The two pairs | Tonight's squads |
| Lineup | None | None | The order, blind, then locked |
| Lag | When the rules ask | When the rules ask; the side only | For each session |
| Frames | 1 v 1 | Both players, every frame | 1 v 1 from the order; the frames exist once both have locked |
| Finish | Submit; the other player answers | Either submits; the other side answers | Both captains sign; discrepancies; a director may sign for both |
| Result | The director's score, else the frames | The same | The same |

### 11.5 New Match and who plays

`tdc_start_match` makes a singles, doubles or team match from the players named. Two or more a side makes a pair or a team for that match alone (`saved` off); `tdc_set_match_sides` changes who plays until a frame is in. A pair kept to play again is not built.

---

## 12. Fixes that rode with this

| Asked for | State |
|---|---|
| One test of who the site owner is; indexes on every lookup; who shot first in a doubles frame; notes only where written | Built |
| A season's, a night's and a round's own rules on the page | Built |
| Leagues in the one competition lookup | Not built (§6) |
| A league player who has played kept when removed | Not built (§3.6) |
| `search_path` set on `private.tdc_bracket_order`, `tdc_required_score_rank`, `tdc_editor_role`, `tdc_poster_rules` | Not built |
| Columns nothing writes, dropped | Not built (§3.10) |
| Two at once: a row lock when the last place is taken, and when two captains step down together | Not built |

## 13. Not in this design

Entry fees, part payments and refunds (`docs/systems/payments.md`); a fee for a league that travels between venues; table bookings; deleting an account.
