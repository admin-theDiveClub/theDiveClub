# Competitions: one model for leagues, tournaments and team play

**Settled 3 Dec 2026.** Step 2 (the tables, ruleset version 4, the merge) written and tested on the local copy 3 Dec; nothing in production yet. This file replaces the 2 Dec brief. It is the design the build follows (steps 2 to 7) and **the brief for the pages chat** (§11), which must be able to work from it without asking.

- **Who decided what.** UV's own decisions are marked **UV**. Everything else was Claude's recommendation, checked against production on 3 Dec and accepted by UV on 3 Dec without answering each ("you shouldn't really need to be asking me these questions"; "Go … on all"). Those are marked *Claude's*. Smaller details settled while writing this are marked *Claude's, detail*: UV can overturn any of them before step 2 without reopening the rest. The why for each decision is in `docs/DECISIONS.md`, 3 Dec.
- **Reverses** `docs/design/leagues.md` §1, "Leagues and tournaments are siblings, not one table" (UV, 13 Oct). Everything else in `leagues.md` (lineups, two surfaces, reconciliation, standings) still holds, with the tables renamed as below.
- **The plan page** (claude.ai artifact "Competitions Redesign Plan") holds the audit (A1 to A34), the business view and the steps with their gates. This file holds the design only.

---

## 0. Rules for every chat working on this

1. **The pause (UV, 3 Dec).** From 3 Dec no new league or tournament feature goes into the old model. Only fixes for real nights.
2. **Every id is kept.** A league becomes a series, a league season or a tournament becomes a competition, a team becomes an entity, a fixture stays a fixture: each with the id it has now. Picture folders (`<id>/…`), short codes, shared links, QR codes and push links keep working because of this.
3. **Play is never rewritten, and nothing real is deleted (UV, 3 Dec: "Those are real").** Frames, frame participants, card events, director scores, the frame edit log and the 205 frozen rulesets are copied as they are or left in place, and every tournament, season, team and match moves as it stands, its status included. The only exceptions are the columns nothing writes (§3.10), and the 6 frames on pair records, which keep their result but name the pair's two players instead of the pair (§9.5).
4. **Prove it with numbers.** Every match's score, every standings table and every profile number is counted before and after the move: zero differences, or the move does not ship (§9.6).
5. **Unify first, polish after.** The pages chat moves today's behaviour onto one page per job, in today's look, with nothing new. "Behaviour identical; only the drawing changes; anything the layout forces is listed for UV before it is built" (CLAUDE.md §9). The UI and UX work starts once there is one page per job.
6. **The contract.** §11 names, for every page, the one read function it calls on load and what it returns. The pages chat builds against those functions; the data chat makes them true. Neither changes the other's side without UV.
7. **The backup comes first (UV, 3 Dec: "no mistakes").** Nothing touches production until a dump of production has been restored into the local copy and matches it row for row (plan page, step 1).

---

## 1. The model

Two chains. The left is what is played, the right is who plays it. They meet in three places: an **entry** is entered in a competition, a **fixture** names two entries, and a **match** names two entities.

```
series ─< competition ─< stage ─< fixture ──> match ─< frame ─< frame participant ──> player
             │                       │           │                                    ▲
             └─< entry ──────────────┘ (home,     └── home, away: entity              │
                   │                      away)                │                       │
                   └──> entity <──────────────────────────────┘                       │
                          └─< member ─────────────────────────────────────────────────┘
```

| Word underneath | What it is | On the pages (UV's Q13) |
|---|---|---|
| **series** | The lasting identity: a league, or a recurring tournament. A one-off tournament is a series of one, never shown as a series | League; the tournament's name |
| **competition** | One event with entries, rules and a table: a league season, or one tournament | Season; Tournament |
| **stage** | A part of a competition with its own format and date: a league night, or a tournament's groups or knockout | Night (Round 7); Groups; Knockout |
| **fixture** | A slot in a stage: entry v entry, or winner of / loser of | Fixture; Match |
| **entity** | Who plays as one side: a player alone (solo), a pair, or a team | Player; Pair; Team |
| **member** | A player's place in an entity, and/or in a competition (captain, away, confirmed, paid) | Player |
| **entry** | An entity entered in a competition: status, seed, paid | Entry |

**A competition is described by independent settings, not a type** (*Claude's*, Q5): format (per stage), spread (one stage, or a stage per night), repeat (one-off, or one of a series), side size (1, 2, or a team of 2 to 10), play (singles, together, frame by frame), and who may enter (accounts only, or walk-ins too). "League" and "Tournament" are two presets of these settings (§4).

**Play** decides how a frame is made, and is frozen onto every match:

| Play | Side size | A frame is | Today |
|---|---|---|---|
| `singles` | 1 | one player a side | every singles match |
| `together` | 2 to 4 | every member of each side, in seat order (doubles, scotch doubles) | social doubles; the 2 Dec "Alice & Bob" walk-ins |
| `frame_by_frame` | 2 to 10 | one player a side, from the lineup order | the team card |

### 1.1 Sports, disciplines and formats

**UV, 3 Dec: other sports will build on this.** Every match's rules are chosen as a tree, each level deciding what the next offers:

```
Sport  >  Discipline  >  Format  >  the rest of the rules
Cue sports  >  8-Ball, 9-Ball, 10-Ball, Blackball  >  race to N, best of N  >  breaks, golden break, …
Padel       >  (its disciplines)                   >  (e.g. best of 3 sets)  >  …
Racing      >  (its disciplines)                   >  (e.g. heats, time trial) >  …
```

**Each discipline and format decides the match page**: which stages it has (§11.4) and what the scorecard and its input are. Cue sports' are today's: sides, lineup, lag, frames, finish, result, with the frame as the unit of play. Another sport brings its own stages, its own input and its own unit of play (a set and its games, a heat and its times).

**Format is how a match is won** (UV, 3 Dec): race to 5, best of 3 sets, fastest lap; today's `win_condition_type` and target. Knockout, round robin or a league night stays the stage's own format (§3.3), beside the tree, not in it.

*Claude's, detail* (UV can overturn before step 2):

| Point | How |
|---|---|
| **The tree is defined once, in code** | `TDCMatchDef` grows into the tree: a sport lists its disciplines, a discipline its formats, and each level its settings, the match page's stages and its input. The create page, the settings pages and the poster are generated from it, as today (founding principle 7). The database's check of a ruleset (`private.tdc_check_match_rules`) asks the sport first, then the discipline, so a new sport is a new branch and cue sports' is never touched |
| **The match carries the path frozen** | Version 4 adds `sport` (`cue_sports`, the only value for now) above `discipline`, both ruleset keys and nothing else (22 Oct: a league has no discipline column, because the ruleset holds it). A list filters on the series' `rules->>'sport'` |
| **No sports table yet** | A new sport needs new code (its scorecard), so a table would add nothing today. One comes with D1 (one profile, an environment per sport) if a profile or a venue must name the sports it has |
| **Sport-neutral already** | Series, competition, stage, entry, entity, member; standings by entry; the rules cascade; permissions; the card's submit, answer and sign; tables at a venue (a court, a board or a lane is a numbered place to play: the word on the page comes from the sport, `tbl_venue_tables` underneath); play (`together` is padel or tennis doubles; `frame_by_frame` is a team tie of singles rubbers) |
| **Cue sports' own** | The frame's details (break, lag, golden break, break and finish) and `tbl_frames`. Another sport's unit of play is designed with that sport |
| **The one place the model would grow** | A fixture and a match are two sides. Cue sports, padel, tennis and darts are head to head; **a race is many entries in one heat**, finishing in order. Racing would add its own kind of event under a stage, feeding the same standings by entry. Making every match many-sided now would rewrite all of pool's functions (each knows home and away) for a sport that is not coming yet |

---

## 2. The decisions

| # | Decision | By |
|---|---|---|
| 1 | A league night is a **stage** of the season: its own format, date, venue, tables, Start round and TV. Standings belong to the competition and add up every stage that counts to the table | *Claude's* |
| 2 | **One lasting solo entity per player**, made with the player, used for every singles match and every singles entry | *Claude's* |
| 3 | Social teams are **made for the match**, on the page after Create a match; a pair can be saved for reuse later | *Claude's* |
| 4 | Side size and play are **settings of the competition, frozen onto the match as two columns**, out of the ruleset | *Claude's* |
| 5 | "Described in multiple ways" means **independent settings**, not names | *Claude's* |
| 6 | Season-long team features (reserves, captains claiming, confirmation, join requests, the lineup cutoff, walk-in players) are **available to any competition with teams**: on for a season, off for a one-night event | *Claude's* |
| 7 | **One switch per competition, "players need an account"**; off allows walk-ins. The league placeholder mark goes | *Claude's* |
| 8 | **A player's singles numbers count only frames with one player a side**, worked out from the frame | *Claude's* |
| 9 | **Ruleset versions 1 and 2's checks are dropped** (no match uses them); version 3 stays for the 205 matches; new matches are **version 4**, which type-checks every key | *Claude's* |
| 10 | **Move everything**, past and running, keeping every id; switch once | **UV** |
| 11 | **The pause** on competition features, from 3 Dec | **UV** |
| 12 | **Each venue's tables become rows**; a fixture names its tables. Bookings are designed later | *Claude's* |
| 13 | Underneath: series, competition, stage, fixture, entity, entry. On the pages: League, Season, Tournament, Night, Team, Pair | *Claude's* |
| 14 | The 52 "Alice & Bob" records become **pair entities** with the same id and name; the linked accounts become members, and every seat with no account gets a walk-in named from the pair (§9.5) | *Claude's*; the seats **UV**, 3 Dec |
| 15 | **The 6 frames on pair records are kept**, credited to each pair's two players (§9.5) | **UV**, 3 Dec |
| 16 | **Nothing real is deleted or changed by the move**: every tournament moves as it stands (Practice tournament and Kat are UV's and real), statuses stay the directors'; the 13 team matches linked to no fixture move as they are | **UV**, 3 Dec |
| 17 | **The switch once every read is on the new tables** (step 4's second stage; UV, 3 Dec): today's pages run on the new tables while today's functions still write the old ones, copied across by the mirror, so the old tables stay the record. §10's new functions and §11's pages then ship one at a time on the live site. It replaced "as soon as steps 3 to 5 pass" (UV, earlier on 3 Dec), which had replaced Claude's window of 17 Dec to 19 Jan | **UV** |
| 18 | **Sport > Discipline > Format > the rest**: rules are chosen as a tree, and each discipline and format decides the match page's stages, scorecard and input; format is how a match is won; other sports (padel, racing) extend it (§1.1) | **UV** (the tree, what format means); *Claude's, detail* (how it is held) |

UV asked on 3 Dec to move everything that night ("there is no league tonight"). It cannot be done before steps 2 to 5 exist: see the plan page, "Checked 3 Dec".

---

## 3. The tables

Every table: `tbl_` prefix, row security on, no policy unless stated, reads and writes through `tdc_` functions (security definer, `set search_path = ''`), explicit grants, new tables not exposed by default. "Who did it" columns point at `auth.users` with `on delete set null`, as 45 do today (A23; *Claude's, detail*). Every lookup column is indexed from the start (A12, A32).

**Built 3 Dec (step 2, local only):** migrations `20261203083444_competitions_tables` and `20261203083448_competitions_links`. The few details settled while building them (the checks that look across rows, what waits for steps 3 to 5) are in their header comments and STATUS-detail RD1.

### 3.1 `tbl_series`, replaces `tbl_leagues` and `tbl_tournaments.series_id`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | A league's id; a recurring tournament's `series_id`; a one-off tournament's own id |
| `created_at`, `created_by` | | |
| `name` | text not null | 2 to 120 characters, trimmed |
| `called` | text not null | `league` or `tournament`: the word the pages use, nothing more (*Claude's, detail*) |
| `recurring` | boolean not null | False for a one-off; the series is then never shown as one. A tournament's "recurring" switch is this (UV, 3 Dec) |
| `rules` | jsonb not null | The base ruleset, a full version 4 ruleset (§5) |
| `picture_path` | text | `league-pictures` bucket, `<id>/<random>.webp`; check `picture_path like id || '/%'` |
| `short_code`, `short_code_by` | text, uuid | A league's code (the `L-` link). Shape `^[A-Z0-9]{2,8}$`. Unique together with `tbl_competitions.short_code` and every other coded table, as today (`docs/design/short-links.md`) |
| `document_path` | text | `league-documents` bucket; check as today |
| `show_generated_rules` | boolean not null default true | Check `show_generated_rules or document_path is not null` |
| `venue_id` | uuid → venues | A league's venue: its staff may run it, and each new competition takes it. **UV, 3 Dec** |
| `side_size` | smallint | A league's team size, which each new competition takes. **UV, 3 Dec** |
| `next_match_number` | integer | A league's match counter, shared by its seasons so its codes never repeat; a tournament counts on its competition. **UV, 3 Dec** |

### 3.2 `tbl_competitions`, replaces `tbl_league_seasons`, `tbl_seasons` and `tbl_tournaments`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | A league season's or a tournament's id |
| `created_at`, `created_by` | | |
| `series_id` | uuid not null → series | |
| `name` | text not null | 2 to 120 characters |
| `venue_id` | uuid → venues | **What it belongs to**: its staff run it and its credits will settle there (`docs/systems/foundations.md`, "Venues"). Copied onto every match as the rights column. Still no picker (STATUS §4) |
| `status` | text not null | `draft`, `open`, `in_progress`, `on_break`, `complete`, `cancelled` |
| `status_manual` | boolean not null | True when set by hand. A league season's status was always by hand |
| `starts_on`, `ends_on` | date | From `tbl_seasons`; a tournament's from its `starts_at` (A9) |
| `rules` | jsonb not null default `'{}'` | Overrides on the series' rules (§5) |
| `side_size` | smallint not null | 1 to 10 |
| `play` | text not null | `singles` (only with side size 1), `together` (2 to 4), `frame_by_frame` (2 to 10) |
| `accounts_required` | boolean not null | Q7. On: every player has an account. Off: walk-ins too |
| `entry_mode` | text not null | `director_only` (was `ld_only`, `td_only`), `interested`, `self_confirm` |
| `paid_confirms` | boolean not null | |
| `payment_by` | text not null | `entry` (a tournament: one payment a side) or `member` (a team league: each player pays). *Claude's, detail* |
| `is_listed` | boolean not null | Visible to public |
| `public_shows_players` | boolean not null | |
| `max_entries` | integer | 2 to 1,024 |
| `max_reserves` | smallint not null default 0 | 0 to 10. A team's limit is side size plus this |
| `captains_claim` | boolean not null | Captains claim players into their team (Q6) |
| `join_requests` | boolean not null | Players ask to join a team (Q6) |
| `entry_fee_credits` | integer not null default 0 | Shown only. Nothing charges it (UV, 3 Nov: the gateway first) |
| `sanctioned` | boolean not null default false | |
| `picture_path` | text | `tournament-pictures` bucket, `<id>/<random>.webp` |
| `short_code`, `short_code_by` | | A tournament's code |
| `next_match_number` | integer not null default 1 | A league's counter moves to its one season (*Claude's, detail*: a later season starts at 1, as a new tournament does) |

Checks: `play = 'singles'` exactly when `side_size = 1`; `together` only with side size 2 to 4; `captains_claim`, `join_requests` and `max_reserves > 0` only with side size above 1. Unique `(id, series_id)`.

### 3.3 `tbl_stages`, new

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | New |
| `competition_id` | uuid not null → competitions, cascade | |
| `position` | integer not null | Unique per competition. A league night's position is its old round number |
| `name` | text not null | "Round 7", "Groups", "Knockout", or the tournament's name for a one-stage tournament |
| `format` | text not null | `fixed` (fixtures listed in advance, nothing moves on a result: every league night, Summer Singles' nights by hand), `single_elimination`, `double_elimination`, `round_robin`, `groups_knockout`, `swiss` |
| `format_options` | jsonb not null default `'{}'` | As `tbl_tournaments.format_options`, checked by `private.tdc_format_options_problem` |
| `third_place` | boolean not null default false | |
| `progression` | text not null default `automatic` | `automatic` or `manual` |
| `auto_draw` | boolean not null default true | |
| `counts_to_table` | boolean not null default true | Whether its matches count to the competition's table. *Claude's, detail*: a finals night after a league can be left out |
| `starts_at` | timestamptz | The night. A league round's date; a tournament's `starts_at` |
| `venue_id` | uuid → venues | Where this stage is played; else the competition's one played-at venue |
| `rules` | jsonb not null default `'{}'` | Overrides on the competition's rules |

`groups_knockout` stays **one** format in one stage, with its `group` and `main` brackets, so the five generators move over unchanged.

### 3.4 `tbl_fixtures`, replaces `tbl_league_fixtures` and `tbl_tournament_fixtures`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | Both old tables' ids kept |
| `created_at`, `created_by` | | |
| `stage_id` | uuid not null → stages, cascade | |
| `bracket` | text not null default `main` | `main`, `losers`, `third_place`, `group` |
| `round` | integer not null | Within the stage. A league fixture's round is 1 within its night |
| `position` | integer not null | |
| `pool` | smallint | 1 to 32; exactly when bracket is `group` |
| `home_source_type`, `away_source_type` | text | `entry` (was `entrant`), `winner_of`, `loser_of`, `group_position`, `seed` |
| `home_source_ref`, `away_source_ref` | uuid | |
| `home_entry_id`, `away_entry_id` | uuid → entries | A league fixture with no away entry and no source is a bye |
| `match_id` | uuid unique → matches, on delete set null | The fixture points at the match, never the other way, so deleting a draw never deletes a played match (UV, 19 Oct) |
| `advanced_entry_id`, `advance_reason` | | `bye`, `walkover`, `withdrawal`, `decision`, `not_needed`; both or neither |
| `match_number` | integer | |
| `scheduled_at` | timestamptz | Its own date; null means the stage's (a postponed fixture keeps its own: *Claude's, detail*) |
| `venue_id` | uuid → venues | Its own played-at venue; else the stage's |
| `external_ref` | text | 1 to 64; unique per competition (the Rivonia import) |
| `no_table` | boolean not null default false | Set by hand to play on no table (the draw's "No table: held"): none is handed to it. **UV, 3 Dec** |
| `notes` | text | A tournament fixture's notes: the reason a player was changed, which the draw page asks for. **UV, 3 Dec** (A29: notes where a page writes them) |

Checks, carried from both tables: one per `(stage_id, bracket, round, position)`; sides differ; a bye has no match; played or awarded, not both. Realtime publishes `tbl_fixtures`, so league pages get the live draw too (A15). A league fixture's notes are not carried (A29); a tournament fixture's are (`notes`, above).

### 3.5 `tbl_entities`, replaces `tbl_teams` (and the pair walk-ins, and `tbl_match_side_players`)

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | A team's id; a pair record's player id (Q14); new for solo entities |
| `created_at`, `created_by` | | |
| `kind` | text not null | `solo`, `pair`, `team` |
| `solo_player_id` | uuid unique → players | Exactly when kind is `solo` |
| `name` | text | Required for a team (2 to 80). A pair's may be empty and reads "Alice & Bob". A solo entity's is empty and reads as the player |
| `picture_path` | text | `team-pictures` bucket, `<id>/<random>.webp` |
| `competition_id` | uuid → competitions, cascade | Set for an entity made for one competition (a league team, a pair entered on the night). Empty for a solo entity and a saved pair |
| `lineage_id` | uuid | Was `team_lineage_id`: the same team across seasons. Never used yet |
| `saved` | boolean not null default true | False for a pair made for one social match (Q3) |

Checks: a solo entity has no competition. Unique `(id, competition_id)`. **A solo entity is made by a trigger on `tbl_players` insert** for every player, walk-ins included; the merge folds two solo entities into one (§6.4).

### 3.6 `tbl_members`, replaces `tbl_league_season_entrants`, `tbl_tournament_entrant_scorers` and `tbl_match_side_players`

A player's place: **in an entity, in a competition, or both.** This is today's league entrant row (season, player, team) made general.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | A league entrant's id |
| `created_at`, `added_by` | | |
| `player_id` | uuid not null → players | |
| `entity_id` | uuid → entities, cascade | Empty for a player entered in a team competition who is on no team yet (today 3 such entrants) |
| `competition_id` | uuid → competitions, cascade | Set when the place belongs to a competition: a member of a competition's team or pair, or a player waiting for a team |
| `seat` | smallint | Order in the entity: the stage's left-to-right and a together frame's order |
| `is_captain` | boolean not null default false | Only with an entity |
| `active` | boolean not null default true | False is "away" |
| `status` | text | For competition places: `interested`, `active`, `inactive`, `withdrawn`, `suspended` |
| `confirmed_at`, `paid_at` | timestamptz | Per player, for `payment_by = 'member'`. `paid_at` hidden from direct reads |

Checks: entity or competition (or both); captain only with an entity. **Removing a player who has played a frame or was awarded a fixture in the competition marks their place withdrawn and keeps it**, the rule entries follow (§3.7); today `tdc_remove_league_entrant` removes anyone (STATUS §6, 3 Dec, folded in here). Unique `(entity_id, player_id)`. Unique `(competition_id, player_id)` where a competition is set: **one team at a time; a transfer is an update** (as `leagues.md` §1 said). Foreign key `(entity_id, competition_id)` → `tbl_entities (id, competition_id)`, as `team_in_season` does today. A transfer, a claim and a release change `entity_id` and keep the row.

### 3.7 `tbl_entries`, replaces the entering half of `tbl_tournament_entrants` and the teams of a season

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | A tournament entrant's id. A league team's entry takes **the team's id** and a team of one's entry takes **the team of one's id**, so every league fixture keeps its values (§9) |
| `created_at`, `added_by` | | |
| `competition_id` | uuid not null → competitions, cascade | |
| `entity_id` | uuid not null → entities | Of the competition's side size; made for this competition or lasting |
| `status` | text not null | `interested`, `confirmed`, `withdrawn` |
| `seed` | integer | Above 0 |
| `confirmed_at` | timestamptz | |
| `paid_at` | timestamptz | For `payment_by = 'entry'`. Hidden from direct reads |

Unique `(competition_id, entity_id)`. **A player is in one entry of a competition at most** (trigger: none of the entity's members is in another entry's entity in the same competition). Removing an entry that has played or was awarded a fixture marks it withdrawn and keeps it (today's B6 rule).

### 3.8 The tables that follow, renamed or re-pointed

| New | Was | Change |
|---|---|---|
| `tbl_entry_buy_ins` | `tbl_tournament_buy_ins` | `entry_id` for `entrant_id` (0 rows today) |
| `tbl_competition_venues` | `tbl_league_season_venues`, `tbl_tournament_venues` | `competition_id`; played at, gives no rights |
| `tbl_venue_tables` | `tbl_venues.table_count`, `tbl_tournaments.tables` | New: §8 |
| `tbl_stage_tables` | `tbl_tournaments.tables` | New: the tables a stage hands out, in order |
| `tbl_fixture_tables` | `tbl_league_fixtures.table_numbers`, `tbl_tournament_fixtures.table_no`, `table_manual` | New: a fixture's tables (a team match uses several), each `manual` or handed out |
| `tbl_round_rules` | `tbl_tournament_round_rules` | `stage_id, bracket, round` |
| `tbl_standing_columns` | `tbl_league_standing_columns` | `competition_id`; scope `player` or `entry` (was `team` and `entrant`) |
| `tbl_competition_roles` | same | `competition_id` (not null) for the two optional columns; unique `(competition_id, player_id, role)`, which league roles never had. Role `director` labelled "Director" (A10) |
| `tbl_posters` | `tbl_tournament_posters` | `competition_id`; any competition may have one |
| `tbl_entity_join_requests` | `tbl_team_join_requests` | `entity_id` |
| `tbl_match_squad`, `tbl_match_order`, `tbl_match_sides`, `tbl_match_resets` | `tbl_league_match_*` | Names only; `tbl_match_resets.fixture_id` → `tbl_fixtures`. `tbl_match_order` keeps no policy and no grant (the blind exchange) |
| `tbl_notifications` | same | `competition_id` for `tournament_id`, so a league notification names its competition (A11) |
| `tbl_deleted_matches` | same | `home_entity_id`, `away_entity_id` for the player ids and arrays (A28) |

### 3.9 `tbl_matches`

| Change | Columns |
|---|---|
| **Removed** | `home_side_kind`, `home_player_id`, `home_team_id`, `away_side_kind`, `away_player_id`, `away_team_id`, `tournament_id`, `loose_round`, `loose_bracket` (A27) |
| **Added** | `home_entity_id`, `away_entity_id` uuid not null → entities (differ); `side_size` smallint not null, `play` text not null (frozen, Q4); `competition_id` → competitions and `stage_id` → stages, both nullable |
| **Kept** | everything else: `rules` (frozen), `status`, `card_version`, `venue_id` (rights), `referee_player_id`, `sanctioned`, `short_number`, the break-in-play columns, the times |

**How a match knows its competition: one rule for both** (*Claude's, detail*): `competition_id` and `stage_id` are written once at creation (from the fixture's stage, or directly for a match made off the draw) and never change. A social match has neither. A match off the draw is a match with a stage and no fixture.

### 3.10 Frames

`tbl_frames` loses `referee_player_id`, `break_player_id`, `clicker_log` and `abandon_reason`, which no code writes (A8, A25). `tbl_frame_participants` is unchanged; `play_order` is written for together frames, so scotch doubles' alternation is recorded (A26).

### 3.11 Dropped

`tbl_leagues`, `tbl_seasons`, `tbl_league_seasons`, `tbl_league_season_entrants`, `tbl_teams`, `tbl_league_fixtures`, `tbl_team_join_requests`, `tbl_league_season_venues`, `tbl_league_standing_columns`, `tbl_league_match_*`, `tbl_tournaments`, `tbl_tournament_entrants`, `tbl_tournament_fixtures`, `tbl_tournament_round_rules`, `tbl_tournament_posters`, `tbl_tournament_venues`, `tbl_tournament_buy_ins`, `tbl_tournament_entrant_scorers`, `tbl_match_side_players`. The old tables are written, and mirrored, until the last of today's writes has moved to §10's functions; then they are left unwritten for a week or two and dropped (step 7).

### 3.12 Storage

The buckets keep their names and paths, because the ids are kept: `league-pictures` (series), `tournament-pictures` (competitions), `team-pictures` (entities), `league-documents` (series). Their storage rules are rewritten to ask the new tables and helpers (write `objects.name`, never a bare `name`, inside a subquery: CLAUDE.md §8).

---

## 4. The settings definition and the presets

**`TDCCompetitionDef`** (`scripts/competition-settings.js`, new), the way `TDCMatchDef` defines match settings: every competition and stage setting defined once, with its key, label, control, allowed values, default, and `when` (shown only when it applies). The settings page, the create page and the poster text are generated from it (founding principle: a setting is defined once). Team size leaves `TDCMatchDef` for it.

| Group | Settings (key) | Shown when |
|---|---|---|
| Details | name, picture, short code, starts on, ends on, status, owning venue (no picker yet), played at | always |
| Sides | `side_size`, `play` | always; `play` only above 1 |
| Entries | `entry_mode`, `paid_confirms`, `payment_by`, `accounts_required`, `max_entries`, `is_listed`, `public_shows_players`, `entry_fee_credits` | always |
| Teams | `max_reserves`, `captains_claim`, `join_requests` | side size above 1 |
| Each stage | name, `format`, `format_options`, `third_place`, `progression`, `auto_draw`, `starts_at`, venue, tables, `counts_to_table` | per stage |
| Match rules | the ruleset (`TDCMatchDef`), chosen down the tree: sport, discipline, format, the rest (§1.1); at series, competition, stage and round (§5) | always |

**Presets** set the starting values on the create page, nothing more (*Claude's*):

| | League season | Tournament |
|---|---|---|
| Stages | one per night, made by Make the schedule | one, its format chosen |
| Stage format | `fixed` | single elimination (or any) |
| Side size, play | asked: 1 singles, or a team (2 to 10) frame by frame | asked: 1 singles, 2 together, or a team frame by frame |
| Accounts required | on | off |
| Entry mode | `self_confirm` | `director_only` |
| Payment by | `member` for teams, `entry` for singles | `entry` |
| Reserves, captains claim, join requests | 2, on, on (teams) | 0, off, off |
| Series | a new league, or New season of one | one-off, or Next tournament of a recurring one |

The plan page's third preset, "Night", is folded into Tournament, which is already one night (*Claude's, detail*).

---

## 5. The rules cascade and ruleset version 4

**One lookup**, `private.tdc_rules_for(stage_id, bracket, round)`: the series' rules, then the competition's overrides, then the stage's, then the round's, laid on top of each other key by key. Its result is checked whole as version 4 and **frozen onto the match at creation**. Changing any level later never touches a match already made (founding principle). `tdc_update_*` re-freezes only untouched matches, as `tdc_update_league` does today (no locked side, no frame, no card event).

| Level | Holds | Was |
|---|---|---|
| Series | a full version 4 ruleset | `tbl_leagues.rules`; a tournament's `rules` |
| Competition | overrides | `tbl_league_seasons.rules_overrides`; a recurring tournament's own rules |
| Stage | overrides | new |
| Round | overrides, per bracket and round | `tbl_tournament_round_rules` |

**The sport is set at the series and never overridden below it** (a level that tries is refused); discipline, format and the rest may be (*Claude's, detail*: a 9-Ball night in an 8-Ball league is a stage override).

**Version 4** (Q9): version 3's keys without `team_size` (now `side_size` on the competition and the match), plus `sport` (`cue_sports`, §1.1), and every key type-checked (STATUS §6: 23 were not). `private.tdc_check_match_rules` keeps the version 3 list word for word for the 205 matches and drops the version 1 and 2 branches, which guard no data. Rules stored at the series, competition, stage and round levels are converted to version 4 by the move (they are not a match's frozen ruleset). `TDCMatchDef` gains version 4 and `DEFAULT_RULES` moves to it; `tests.rules()` follows.

---

## 6. Permissions

Each answer in one place, true or false, never null (CLAUDE.md §5).

| Helper | Answers | Replaces |
|---|---|---|
| `private.tdc_is_site_owner()` | The one site-owner test; the title ladder and `tdc_can_edit_venue` call it (A24) | three copies |
| `private.tdc_competition_rank(competition, player)` | 100 director, 50 referee, 10 scorer (roles), venue staff of the owning venue, the site owner 100 | `tdc_competition_rank`, `tdc_league_season_rank` |
| `private.tdc_can_run_competition(competition)` | rank 100 | `tdc_can_run_tournament`, `tdc_can_run_league` |
| `private.tdc_can_manage_series(series)` | may open the next competition: a director of its latest competition, the owning venue's owner or admin, the site owner | `tdc_can_manage_league` |
| `private.tdc_can_control_entity(entity)` | a captain of it, or whoever runs its competition; for a lasting entity, any member | `tdc_can_control_team` |
| `private.tdc_can_edit_match(match)` | any member of either side's entity (every seat, captains), anyone in a frame, the referee, the competition's officials through `match.competition_id`, venue staff, the site owner | the same name, extended |
| `private.tdc_can_delete_match(match)` | a social match's members; a competition match's director | the same name |

**One lookup for both kinds of competition** closes STATUS B8 (23 Oct audit: the lookup knew only tournaments, so a league's score-entry mode, rank protection and publishing did not apply). Every match finds its competition through `match.competition_id`, so they apply to league matches too. Nothing changes for today's league matches: all 82 have score entry `players` and no referee required, and their approval mode is in their frozen rules (checked 3 Dec); the rehearsal proves every card state the same (§9.6). Rank 100 is "the director" in every message, a league's included (`tdc_frame_rank_guard` says "the tournament director" today).

---

## 7. Singles numbers count only singles frames

**A frame counts to a player's singles numbers exactly when each side has one participant** (Q8). One helper, `private.tdc_is_singles_frame(frame_id)` (or a `private` view of singles frames), and every number that means "singles" reads through it: the profile (`tdc_player_profile`), head to head, the player star, points, the player scope of standings, the feed's numbers. No flag is stored or set.

- **Team-league frames are one a side and keep counting**, as now.
- **Together frames** (doubles, scotch doubles) have two or more a side and are left out. The match still shows on the profile as a match ("with Bob vs Carol & Dan"), as social doubles does today.
- **Nobody's numbers change at the switch:** on 3 Dec, 0 of 1,321 frames had two players a side. The only frames counted wrongly today, the 6 credited to pair records, stop counting to singles: after the move they have two players a side (§9.5).
- A pair's or team's own record (an entry's standings) counts frames by side, not by player.

---

## 8. Tables at the venue

`tbl_venue_tables`: `id`, `venue_id`, `number` (1 to 999, unique per venue), `name` (optional), `active`. A stage hands out tables from `tbl_stage_tables` (the ones in use tonight, in order); a fixture holds its own in `tbl_fixture_tables` (`fixture_id`, `table_id`, `manual`), several for a team match. Today's two behaviours carry over unchanged and reach every stage, a league night included: tables handed out as matches finish, and tables set in advance (`docs/systems/tournaments.md`, "Tables"). A fixture's tables are at the venue where it is played (its own, else the stage's, else the competition's one played-at venue); a fixture with no single venue cannot name a table.

**Bookings come later** (Q12): who has a table and when, and two competitions sharing a venue, designed on their own once this is in.

**The move makes each venue's tables** from 1 up to the higher of its `table_count` and the highest number already used there. Checked 3 Dec: every number in use maps to one venue. **Two gaps for UV** to put right on the venue pages:
- Randpark Ridge lists 20 tables, but BC's draw used **table 21**.
- **Basil's** has no count, but Summer Singles used tables 1 to 3 there.

---

## 9. Moving the data

One migration copies every row into the new tables, **keeping every id**, then the checks in §9.6 run. It is rehearsed on a restored copy of production (plan page, step 3) until it runs clean twice.

**Built 3 Dec (step 3, local only):** migration `20261203090621_competitions_move`, its header listing the mappings settled while writing it; rehearsed on the 3 Dec backup with `tools/competitions-move/` (`load-backup.py` loads it, `checks.sql` compares), every check passing. The checks that need the new functions (scores, standings, profiles) join `checks.sql` in step 4.

### 9.1 Row by row

| From | To | Ids and notes |
|---|---|---|
| `tbl_leagues` (3) | `tbl_series` | Same id. `called = 'league'`, `recurring = true`. `rules` converted to version 4; its `team_size` goes to each season's `side_size` |
| A tournament's series (2 series: Women's Weekly, Annual Scotch Doubles) | `tbl_series` | `id = series_id`; `called = 'tournament'`, `recurring = true`; rules from the tournament whose id is the series id |
| A one-off tournament (6) | `tbl_series` | `id = tournament id` (a different table, so no clash); `recurring = false`; the tournament's rules |
| `tbl_league_seasons` + `tbl_seasons` (3) | `tbl_competitions` | Same id; dates from the period; `rules_overrides` → `rules`; status `taking_entries`→`open`, `running`→`in_progress`, `on_break`, `finished`→`complete`, `status_manual = true`; `entry_mode` `ld_only`→`director_only`; `payment_by` `member` for teams; `captains_claim`, `join_requests` on for teams; `accounts_required` on; the league's `venue_id`, `next_match_number` |
| `tbl_tournaments` (8) | `tbl_competitions` | Same id; `side_size` 1 and `play = 'singles'`, except the two Annual Scotch Doubles: side size 2, `together`; status as is; `accounts_required` off; `payment_by` `entry`; `starts_on` from `starts_at` |
| A league round | `tbl_stages` | New id; `position` = round, name "Round N", format `fixed`, `starts_at` = its fixtures' date (on 3 Dec every round had exactly one date) |
| A tournament | `tbl_stages` | One stage; format, format options, third place, progression, auto draw and `starts_at` from the tournament |
| `tbl_teams` with side size above 1 (12) | `tbl_entities` | Same id; kind `team`; competition = the season; picture and lineage carried |
| `tbl_teams` of one (29) | — | Not entities: their player's solo entity plays. **The team of one's id becomes its entry's id** |
| `tbl_players` (all but the pair records) | `tbl_entities` | A solo entity each, new id, and its one member row |
| The 52 pair records | `tbl_entities` | Kind `pair`, **id = the pair record's id**, name kept; competition = its tournament (the one entered nowhere, from the deleted BC Demo: none). Members, seats in the name's order: the linked accounts (16 pairs have two, 2 pairs have one), and a new walk-in named from the pair for every seat with no account (70 on 3 Dec) |
| `tbl_league_season_entrants` (112) | `tbl_members` | Same id; competition = the season; entity = the team (or, in a singles season, the player's solo entity, with competition empty… see next row); captain, status, confirmed, paid carried; the placeholder mark dropped (Q7) |
| A singles season's entrant | `tbl_entries` | An entry of the player's solo entity; status `active`→`confirmed`, `interested`, `withdrawn`; confirmed and paid carried. The 3 entrants with no team of one yet get an entry too |
| A team of a season | `tbl_entries` | **Entry id = the team's id**, entity = the team, status `confirmed` |
| `tbl_tournament_entrants` (175) | `tbl_entries` | Same id; entity = the player's solo entity, or the pair entity; status, seed, paid carried |
| `tbl_tournament_entrant_scorers` (34) | `tbl_members` | Pair members, competition = the tournament |
| `tbl_league_fixtures` (172) | `tbl_fixtures` | Same id; stage = its round's; round 1; `home_team_id` → `home_entry_id` **with the same value**; tables → `tbl_fixture_tables` at the season's venue (Rivonia for Mainstream, Basil's for Summer Singles) |
| `tbl_tournament_fixtures` (263) | `tbl_fixtures` | Same id; stage = the tournament's one stage; entrant ids → entry ids, the same values; sources `entrant` → `entry`; `table_no` → `tbl_fixture_tables` at the tournament's played-at venue |
| `tbl_matches` (205) | `tbl_matches` | Same row. A team match linked to no fixture (13, §9.5) takes its teams' season as its competition and no stage. A team side → that team's entity (same value); a player side → the player's solo entity; a pair record side → the pair entity (same value); `side_size`, `play` from the competition (social: 1, singles); `competition_id`, `stage_id` from the fixture or `tournament_id`. **The frozen `rules` are not touched** |
| `tbl_match_side_players` (0) | — | Nothing to move |
| `tbl_league_match_*` | `tbl_match_*` | As they are |
| `tbl_competition_roles` (25) | the same | `competition_id` from either column |
| `tbl_league_standing_columns` (100) | `tbl_standing_columns` | Same id; scope `team`, `entrant` → `entry` |
| Round rules (6), posters (8), venues (9), join requests (0), buy-ins (0) | their new tables | Same rows, re-pointed |
| `tbl_notifications` (231) | the same | `competition_id` from `tournament_id`; league notifications from their link where it names a season |
| `tbl_deleted_matches` (89) | the same | Player ids → solo entities |

### 9.2 Short codes and links

Every code stays on the row it is on: a league's on its series, a tournament's on its competition, a player's on the player. `tdc_short_link` resolves `L-` to the series' latest competition and a tournament's code to its competition, as today. Old page addresses redirect (§11.2), and because the ids are kept, every old `?s=`, `?t=` and `?m=` still names the same thing.

### 9.3 The walk-in merge

`private.tdc_merge_players` gains the new player-referencing tables (`tbl_members`, solo entities through `solo_player_id`, `tbl_entries` through entities) and loses the dropped ones. **Its migration carries the query that lists every reference; run it, never trust a list** (CLAUDE.md §5.9). On 3 Dec all 39 player-referencing columns were covered. Folding two solo entities: the kept player's solo entity takes the other's entries, members and match sides; two entries of one competition is refused, as two records in one match is today.

### 9.4 The 2 Dec stop-gaps

- **The pair records (Q14).** 52 become pair entities with the same id and name (§9.1). Each record's player row is then replaced by its pair: the same id and name, now a side rather than a player. None holds a credit, top-up, order or identifier (checked 3 Dec). The seats: §9.5.
- **The 6 frames on pair records (Q15):** kept, credited to the pair's two players (§9.5).
- **Tournament tables** become venue tables (§8).

### 9.5 Nothing is deleted (UV, 3 Dec)

**UV: "Why are we deleting tournaments? Those are real."** The tidy-up Claude proposed (deleting Practice tournament, Kat and 13 team matches; marking BC's Annual Scotch Doubles and Social Sunday complete) is withdrawn. Every tournament moves as it stands, its status included: marking one complete is its director's call, on the page.

**UV's two answers, 3 Dec:**

| | What it is (checked 3 Dec) | Settled |
|---|---|---|
| **The 13 team matches linked to no fixture** | 8-Ball Mainstream 2026-27 (11, made 11 to 19 Nov) and Summer Singles (2, made 20 Nov). Scheduled, no frames, no score, reachable from no fixture; two (Wu Tang Clan v Foul Play Syndicate, The Ultimates v Cheeky Tiger, 19 Nov) hold lineups their captains set | **Moved as they are**: a match of the season (its teams' competition), no stage, no fixture, lineups kept |
| **The pairs' players and the 6 frames** | 52 pair records, each name two first names ("Faheem & Mohammed"; all 52 split cleanly). 16 pairs have both players linked to accounts, 2 have one (Thai & Mikyle: Thai; Ethan & Kaylyn: Ethan), the rest none. 3 frames each in 2 of BC's matches name a pair (Samantha & Tanja v Faheem & Mohammed; Andrew & Sagren v Santhesh & Kwenzi), none of whom is linked | **Every seat with no account gets a walk-in named from the pair** (70: "Faheem", "Mohammed", …), one per seat, in the name's order; a linked account takes the seat whose name it matches. **The 6 frames are kept**: each frame's participant row for a pair becomes one row per player (two a side, `play_order` in seat order). A walk-in is connected to an account later by the walk-in merge, which brings its frames |

*Claude's, detail:* a new walk-in per seat even where a walk-in of the same first name exists (two "Faheem"s may be one person or two; a director connects them, as for any walk-in); the walk-ins are not entered in anything on their own.

### 9.6 The checks (zero differences)

Run on the restored copy before and after, then on production at the switch: row counts per table, mapped; every match's score (`tdc_match_score`) and card state; every competition's standings, both scopes; every player's profile numbers; every fixture's two sides and its match; every short code resolving to the same row; every picture path pointing at a file; the schema fingerprint against production's after the push.

---

## 10. Functions

245 functions touch league or tournament tables (counted 3 Dec; the working list, by area, and how they move, is `competitions-functions.md`; the mirror that lets them move one area at a time was built 3 Dec). **Each area's tests are carried over first** (2,548 tests in 131 files on 3 Dec), so behaviour is proved the same before anything changes. The order: the match core, entities and entries, fixtures and the formats, standings, then the lists, profile, feed and notifications. Patch a function's text, never retype it (CLAUDE.md §9).

| Area | New | Replaces |
|---|---|---|
| Creating | `tdc_create_series`, `tdc_create_competition(series, settings, rules, stages)`, `tdc_next_competition` | `tdc_create_league`, `tdc_create_league_season`, `tdc_create_tournament`, `tdc_next_tournament` |
| Settings | `tdc_update_competition(competition, settings)`, `tdc_update_stage`, `tdc_set_competition_status`, `tdc_set_competition_venues`, pictures, short codes, the document | `tdc_update_league`, `tdc_update_league_season`, `tdc_update_tournament`, `tdc_set_format_options`, `tdc_set_league_season_status`, … |
| Entries and members | `tdc_add_entry`, `tdc_add_walk_in_entries`, `tdc_set_entry`, `tdc_remove_entry`, `tdc_set_seeds`, `tdc_enter`, `tdc_withdraw`, `tdc_confirm_entry`; `tdc_create_entity`, `tdc_update_entity`, `tdc_claim_player`, `tdc_release_player`, `tdc_set_captain`, `tdc_set_member_active`, join requests, buy-ins, connect requests | the league entrant, team and tournament entrant functions |
| Schedule | `tdc_generate_schedule` (the circle method, a stage per night), the five draw generators per stage, `tdc_add_fixture`, `tdc_set_fixture`, `tdc_swap_fixture_sides`, `tdc_remove_fixture`, `tdc_clear_stage`, progression, Clear result, tables | `tdc_generate_league_fixtures`, `tdc_generate_draw`, `tdc_set_league_fixture`, `tdc_set_fixture`, … |
| Matches | `tdc_create_fixture_match(fixture)` (**one**, for every format), `tdc_create_match(sides, rules, first_break, venue)` for social (§11.5) | `tdc_create_league_match`, `tdc_create_fixture_match`, `tdc_create_match`, `tdc_create_team_match` |
| Standings | `tdc_competition_table` (one builder, one columns table) | `tdc_league_standings`, `tdc_tournament_table` |
| Not carried (A5, A6) | | `tdc_card_changes_since_signing`, `tdc_delete_round`, `tdc_fixture_source_candidates`, `tdc_match_squad`, `tdc_unlock_lineup`, `tdc_detach_fixture_match`; `private.tdc_strict_frame_order`, `private.tdc_is_valid_sa_id` (A7) |

`notify-card` reads matches and seats directly (A14): today's match columns are still written after the switch, so it is updated and redeployed when the match core's writes move. `tdc_cancel_my_top_up` is not part of this and stays.

---

## 11. Pages: the brief for the pages chat

**Read §0 first.** The job: one `/match/` page whose stages follow the match's shape, and one set of competition pages whose views follow the format, moving today's behaviour across with today's look and nothing new. One step at a time with UV present; each step listed for UV before it is built. Work on the working page itself, never a scratch "v2" page (CLAUDE.md §9, 30 Oct).

### 11.1 The page map

| New page | Replaces | Read on load |
|---|---|---|
| `/match/?m=<match>` | `/match/` and `/leagues/card/` | `tdc_match_view` |
| `/matches/` | the same | `tdc_my_matches` (shape kept) |
| `/matches/new/` | the same, with the sides page (Q3) | none (search: `tdc_search_opponents`) |
| `/competitions/` | `/leagues/` and `/tournaments/` | `tdc_competitions_list` |
| `/competitions/new/` | `/leagues/new/`, `/tournaments/new/` | none (venues: `tdc_choosable_venues`) |
| `/competition/?c=<competition>&tab=<key>` | `/leagues/season/` (every tab) and `/tournaments/bracket/` (every tab) | `tdc_competition_view`, then the tab's read (§11.3) |
| `/competition/poster/?c=` | `/tournaments/poster/` and a league season's signed-out view | `tdc_competition_public` |
| `/competition/follow/?c=` | `/leagues/follow/`, `/tournaments/follow/` | `tdc_competition_follow` |
| `/competition/my-match/?c=` | `/tournaments/my-match/`, `/leagues/my-matches/` | `tdc_my_competition_match` |

Everything else (home, profile, player, staff, shop, venues) keeps its route and its reads; §11.6 lists the reads whose shape changes underneath.

**4 Dec (UV): no `/competitions/new/` for a tournament, and no page of its own for editing one.** A tournament is created and edited on its own page, in place, through pop-up cards (DECISIONS 4 Dec, "A tournament is created and edited on its own page"; `docs/ui-list.md` items 49 and 50). Being designed on `/sandbox/manage/create/`; the rest of this section is revisited as that design reaches it.

### 11.2 Redirects

Every old address redirects to the new one with the same id, so shared links and printed QR codes keep working:

| Old | New |
|---|---|
| `/leagues/card/?m=X` | `/match/?m=X` |
| `/leagues/season/?s=X&tab=T` (and `/leagues/fixtures/`, `/leagues/manage/`, `/leagues/settings/`) | `/competition/?c=X&tab=T` |
| `/leagues/?l=X` | `/competition/?c=<series X's latest competition>` |
| `/tournaments/bracket/?t=X&tab=T` (and `/tournaments/manage/`) | `/competition/?c=X&tab=T` |
| `/tournaments/poster/?t=X` | `/competition/poster/?c=X` |
| `/leagues/follow/…`, `/tournaments/follow/?t=X` | `/competition/follow/?c=X` |
| `/leagues/my-matches/`, `/tournaments/my-match/?t=X` | `/competition/my-match/?c=X` |
| `/leagues/`, `/tournaments/` | `/competitions/` |
| `/leagues/new/…`, `/tournaments/new/` | `/competitions/new/` (with the preset) |

Old tab keys map onto the new keys below; an unknown key opens the first tab.

### 11.3 The competition page's tabs

One page with the bottom bar and the Manage menu in headed groups, as both pages have today (`league-nav.js`, `tournament-nav.js`, merged). A tab is offered when its condition holds; `tdc_competition_view` returns `tabs`, the keys offered to this person.

| Key | Label | Offered when | Old keys | Read |
|---|---|---|---|---|
| `poster` | Poster | always (bar) | tournament `poster` | the poster page |
| `standings` | Standings | a stage counts to a table and its format has one (`fixed`, `round_robin`, `groups_knockout`, `swiss`) | `standings`, tournament table | `tdc_competition_table` |
| `draw` | Draw or Fixtures (word by format: knockout formats "Draw", the rest "Fixtures") | a stage exists | `fixtures`, `draw` | `tdc_stage_view` |
| `season` | Teams (side size above 1) or Players | always | `season` | `tdc_competition_entries` |
| `rules` | Rules | always | `rules` | `tdc_competition_rules` |
| `history` | History | the series is recurring with more than one competition | `history` | `tdc_competition_view` (series) |
| `tv` | TV | always (bar, a link) | `tv` | the follow page |
| `manage` | Overview | runs it | `manage` | `tdc_competition_view` |
| `make-schedule` | Make the schedule / Generate the draw | runs it | `make-schedule`, `generate` | `tdc_stage_view` |
| `schedule` | Run the schedule / Run the draw | runs it | `schedule`, `run` | `tdc_stage_view` |
| `tables` | Tables | runs it | `tables` | `tdc_stage_view` |
| `players` | Players, Teams, Teams and payment, Entrants (one list; Teams section when side size above 1) | runs it | `players`, `teams`, `payment`, `entrants` | `tdc_competition_entries` |
| `officials` | Who runs it | runs it | `officials` | `tdc_competition_view` |
| `entry` | Entry | runs it | `entry`, `entries` | `tdc_competition_view` |
| `settings` | Details | runs it | `settings`, `season-settings` | `tdc_competition_view` |
| `format` | Format (each stage) | runs it | `format` | `tdc_competition_view` |
| `match-rules` | Match rules | runs it | `match-rules` | `tdc_competition_rules` |
| `standings-settings` | Table | runs it, a table exists | `standings-settings`, `table-settings` | `tdc_competition_table` |
| `poster-settings` | Poster settings | runs it | `poster-settings` | `tdc_competition_public` |
| `next` | New season / Next tournament | runs it, or may manage the series | `next` | `tdc_competition_view` |

**4 Dec (UV): a league's players are managed on its standings page**, in place, not on a `players` tab of their own (DECISIONS 4 Dec, "A league's standings page is where the LD manages its players"). The rest of this table is revisited as the redesign reaches it.

### 11.4 The reads and their shapes

All return one `jsonb` object unless stated. `null` means "not there"; an empty list means "none". Ids are uuids. Names are as today (`display_name`, `first_name`, `last_name`, `avatar_path`, `picture_path`). Private columns (paid, notes, reasons) are present only for someone who runs the competition, as today. A read that is refused raises `TDC (Error): …`, which the page shows (CLAUDE.md §1).

**Shared pieces**, used inside the shapes below:

```
entity   = { entity_id, kind: 'solo'|'pair'|'team', name, picture_path,
             members: [ { member_id, player_id, display_name, first_name, last_name,
                          avatar_path, seat, is_captain, active } ] }
venue    = { id, name, picture_path }
stage    = { stage_id, position, name, format, format_options, third_place, progression,
             auto_draw, counts_to_table, starts_at, venue: venue|null,
             tables: [ { table_id, number, name } ], state: 'none'|'draft'|'live'|'complete' }
score    = { home, away, overridden, stale }
```

**`tdc_match_view(p_match_id)`**, for `/match/`, replacing `tdc_card_state`, `tdc_match_score`, `tdc_match_lineup`, `tdc_card_signatures`, `tdc_team_roster`, `tdc_match_venue_list`, `tdc_may_*` and the page's direct table reads:

```
{ match: { match_id, short_number, status, created_at, scheduled_at, started_at, ended_at,
           rules, side_size, play, sanctioned, card_version, first_break_side,
           break_in_play: { event, frame_no, card_version } | null,
           referee: { player_id, display_name, avatar_path } | null,
           venue: venue|null, venues: [venue] },
  competition: null | { competition_id, name, series_name, called, i_run_it,
                        stage: { stage_id, name, format },
                        fixture: { fixture_id, bracket, round, position, match_number, tables: [number] } | null },
  sides: { home: entity, away: entity },
  me: { player_id|null, side: 'home'|'away'|null, role: 'player'|'captain'|'director'|'referee'|'staff'|'site_owner'|null,
        can_edit, can_change_settings, can_delete, can_answer, can_sign },
  stages: [ 'sides', 'lineup'?, 'lag'?, 'frames', 'finish', 'result' ],
  lineup: null | { slots: [ { lineup_slot, side, player_id|null, display_name|null, locked, hidden } ],
                   squad: { home: [player_id], away: [player_id] },
                   sides: { home: { locked, locked_at, by_cutoff }, away: { … } },
                   cutoff_at|null },
  frames: [ { frame_no, lineup_slot, status, break_side, break_side_manual, break_outcome, winner_side,
              result_event, rack_started_at, started_at, ended_at, paused_seconds,
              players: { home: [player_id], away: [player_id] } } ],
  score: score + { override: { home, away, reason, set_at, published_at } | null },
  card: <exactly what private.tdc_card_state returns today>,
  signatures: [ { at, side, by_name, signed_as, card_version } ],
  discrepancies: [ … as the team card reads them today ] }
```

Read on demand, not on load (a tap opens them): `tdc_frame_history(match)` (the changelog), the head to head and season numbers the team card shows (`tdc_competition_table` for that competition). `tdc_apply_lineup_cutoff(match)` stays a separate call the page makes on open, because it writes.

**The match page's stages follow the sport, discipline and format first (§1.1), then the side size and play.** For cue sports, today's (`stages` above):

| Stage | Singles (1 a side) | Pair (together) | Team (frame by frame) |
|---|---|---|---|
| Sides | the two players | the two pairs, pictures overlapping (today's doubles stage) | tonight's squads |
| Lineup | skipped | skipped | order, blind exchange, lock (today's team card) |
| Lag | when the rules ask (today's yellow pill) | when the rules ask; the side only | per session, as the team card |
| Frames | 1 v 1 | both players every frame, credited in seat order | 1 v 1 from the order; frames exist from the lock |
| Finish | submit; the other player answers (tournament lock rules as today) | either member submits; the other side answers | both captains sign; discrepancies; the director may sign for both |
| Result | the director's score, else the frames | the same | the same |

**`tdc_competition_view(p_competition_id)`**, for the competition page's frame and its settings, overview and officials tabs:

```
{ competition: { competition_id, name, status, would_be_status, status_manual, starts_on, ends_on,
                 picture_path, short_code, venue: venue|null, venues: [venue],
                 settings: { <every TDCCompetitionDef key and its value> },
                 rules, entries_count, confirmed_count, i_run_it, my_rank },
  series: { series_id, name, called, recurring, picture_path, short_code,
            document_path|null, show_generated_rules,
            competitions: [ { competition_id, name, status, starts_on } ],
            i_may_manage },
  stages: [ stage ],
  officials: [ { player_id, display_name, avatar_path, role, role_name } ],
  me: { player_id|null, entry_id|null, entity_id|null, member_id|null, is_captain, status|null, confirmed_at|null },
  readiness: { ready, outstanding: [ { player_id, display_name, why } ] },
  tabs: [ key ] }
```

**`tdc_stage_view(p_stage_id)`**, for Draw / Fixtures, Make and Run the schedule, and Tables; replacing `tdc_tournament_draw`, `tdc_league_fixtures`, `tdc_tournament_loose_matches`, `tdc_draw_state` and the tables reads:

```
{ stage: stage,
  fixtures: [ { fixture_id, bracket, round, position, pool, match_number, scheduled_at,
                venue: venue|null, venue_inherited, tables: [ { table_id, number, manual } ],
                home: side, away: side, is_bye,
                match: null | { match_id, status, card_state, published, score, breaker_side,
                                lineup_locked: { home, away } },
                advanced: { entry_id, reason } | null } ],
  off_draw: [ { match_id, round, bracket, status, home: side, away: side, score, frames } ],
  tables: [ { table_id, number, fixture_id|null, manual, in_use_by: fixture_id|null, next_for: fixture_id|null } ] }

side = { entry_id|null, seed|null, entity: entity|null,
         source: { type, ref, label } | null }      -- label e.g. "Winner of QF 2"
```

**`tdc_competition_table(p_competition_id, p_live boolean default false)`**, for Standings and its settings; replacing `tdc_league_standings` and `tdc_tournament_table`:

```
{ columns: [ { column_id, scope: 'entry'|'player', position, name, equation, decimals, rank_priority, higher_first } ],
  variables: [ … as tdc_standing_variables ],
  entry: [ { entry_id, entity: entity, pool|null, vars: { … } } ],
  player: [ { player_id, display_name, full_name, surname, avatar_path, entity_id|null, active, vars: { … } } ],
  live: { matches_counted, matches_unsigned, watch_match_ids: [match_id] } }
```

`vars` are today's (frames played, won, lost, home and away, lags, break and finish, golden break, walkovers, matches played, won, lost, drawn, minutes, points…), counted from singles frames for the player scope (§7).

**`tdc_competition_entries(p_competition_id)`**, for Teams / Players and the director's entries list; replacing `tdc_league_season_entrants`, `_teams`, `_rosters`, `tdc_league_unplaced`, `tdc_tournament_entrants`, `tdc_tournament_buy_ins`, `tdc_team_join_requests`, `tdc_tournament_connect_requests`:

```
{ entries: [ { entry_id, entity: entity, status, seed, confirmed_at, paid_at?, paid?,
               buy_ins: [ { buy_in_id, paid_at } ]?,
               member_places: [ { member_id, player_id, status, confirmed_at, paid_at? } ],
               limit|null, active_count, join_requests: [ { request_id, player_id, display_name, avatar_path } ] } ],
  unplaced: [ { member_id, player_id, display_name, avatar_path, status, confirmed_at, paid_at? } ],
  connect_requests: [ … ]? }
```

(`?` = only for someone who runs it, or a captain for their own team's requests.)

**`tdc_competition_rules(p_competition_id)`**: `{ series: rules, competition: overrides, stages: [ { stage_id, name, rules, rounds: [ { bracket, round, rules, matches } ] } ], document_path|null, show_generated_rules, officials: [ … ] }`.

**`tdc_competition_public(p_competition_id)`**, readable signed out, for the poster page and poster settings; replacing `tdc_tournament_poster`, `tdc_tournament_public` and `tdc_public_league_season`: `{ poster: { snapshot, generated_at, is_public, include_entrants, include_draw } | null, live: <today's tdc_public_league_season shape, for any competition>, picture_path, i_run_it }`. What a stranger can reach stays exactly test `069`'s list.

**`tdc_competition_follow(p_competition_id)`**, for the TV: `{ competition: { competition_id, name, status, starts_on, discipline, win_condition_type, win_condition_target, short_code, picture_path }, directors: [ … ], current_stage: <tdc_stage_view's shape>, table: <tdc_competition_table's entry rows>|null, entries: { confirmed, interested } }`.

**`tdc_my_competition_match(p_competition_id)`**: `{ match_id|null, fixture_id|null, stage_id|null, side|null }`: the signed-in player's live or next match through any entity they are in.

**`tdc_competitions_list()`**, for `/competitions/`; replacing `tdc_my_leagues`, `tdc_my_tournaments`, `tdc_open_tournaments`, `tdc_search_leagues`: `{ mine: [ item ], open: [ item ] }`, with `item = { competition_id, series_id, name, series_name, called, status, starts_on, picture_path, venues: [venue], side_size, play, i_run_it, my_entry: { status, entity_name } | null, entries_count, short_code }`. Search and filters are done in the browser, as the venue list does.

### 11.5 New Match and the sides page (Q3)

`/matches/new/` keeps its 1 v 1 / 2 v 2 pill. Start Match calls `tdc_create_match({ home: [player_id…], away: [player_id…] }, rules, first_break_side, venue)`: one player a side uses the players' solo entities; two or more a side makes a pair (or team) entity for the match (`saved = false`), `play = 'together'`. Saving a pair to reuse is a later feature, not part of this.

### 11.6 Reads that keep their name, with a new shape underneath

`tdc_home_cards`, `tdc_my_active`, `tdc_my_live_matches`, `tdc_my_matches`, `tdc_my_feed`, `tdc_player_profile`, `tdc_head_to_head`: their keys stay, except that the separate `leagues` and `tournaments` arrays become one `competitions` array of `tdc_competitions_list` items, and a match's sides come as `entity` names ("Alice & Bob", a team's name, a player's name). `team_match` becomes `play = 'frame_by_frame'`; `doubles` becomes `play = 'together'`.

### 11.7 Writes the pages call

Every write named in §10, plus the match core unchanged in name: `tdc_record_frame`, `tdc_remove_frame`, `tdc_submit_card`, `tdc_answer_card`, `tdc_reopen_card`, `tdc_approve_card`, `tdc_reject_card`, `tdc_set_break_in_play`, `tdc_update_match_settings`, `tdc_set_match_time`, `tdc_set_match_referee`, `tdc_delete_match`, `tdc_set_match_override`, `tdc_clear_match_override`, `tdc_submit_lineup`, `tdc_swap_frame_player`, `tdc_accept_frame_change`, `tdc_apply_lineup_cutoff`. After every write the page reads again (founding principle).

---

## 12. Whole-database fixes that ride with this

From the 3 Dec audit (plan page, "Whole database"): A23 (who-did-it columns), A24 (one site-owner test), A26 (play order), A29 (notes only where written) and A32 (lookup indexes) go into the new tables' migrations; A8, A25, A27, A28 (columns nothing writes) and A30 (two stray pictures) go into the last migration. A19 (receipt emails failing) is UV's, in the dashboard, now (STATUS 4dn). A21 (the owning venue's picker), A22 (account deletion) and A31 (the sign-in server's connections) are separate.

**Folded in from STATUS and BACKLOG on 3 Dec**, so they are tracked here and nowhere else:

| Item | Where it is settled |
|---|---|
| STATUS B8, leagues outside the competition lookup | §6 |
| STATUS §6, the version 1 keys not type-checked | §5, version 4 |
| STATUS §6, `tbl_frames.referee_player_id` written by nothing | §3.10 |
| STATUS §6, `tdc_remove_league_entrant` removes anyone | §3.6 |
| STATUS §6, "the tournament director" in a league's refusal | §6 |
| STATUS §6, per-season rule overrides with no form | §5: the competition and stage levels, edited on the Match rules tab, re-freezing untouched matches |
| STATUS §6, `strict_frame_order` obeyed by the card only | §11: the one match page carries the card's behaviour, so every frame-by-frame match obeys it |
| BACKLOG §7.5, four `private` helpers without `set search_path` | The functions migration gives them one (`tdc_bracket_order`, `tdc_required_score_rank`, `tdc_editor_role`, `tdc_poster_rules`; still missing on 3 Dec) |
| BACKLOG §7.6, row locks on the entry limit and the last captain | `tdc_enter` and `tdc_set_captain` take them |
| BACKLOG §7.7, the dead statement in `tdc_set_league_entrants_status` | Goes with the function |

## 13. Not in this design

Charging entry fees, part-payment and refunds (with the gateway: UV, 3 Nov); the travelling-league fee scope (STATUS §5); table bookings (Q12, later); saving social pairs (Q3, later); account deletion (STATUS B9); any new UI or UX (after the pages are one per job).
