# The new UI, across the site: design and ledger

**Agreed for building 6 Dec 2026 (UV: "Prep for a big code session ... to complete all").** The tournament page's way of working (`in-place-editing.md`) taken to every other page. The plan page this came from: claude.ai artifact "Every page, one way". UV is still adding small changes; they come in as edits to this file before the session that needs them.

Marked **UV** where UV decided, *Claude's* where proposed and not yet ruled on. §7 lists the assumptions this run builds on; §9 is the list UV checks at the end.

Read with `docs/design/in-place-editing.md` (the rules and the parts already built) and `docs/design/competitions.md` (the one model).

---

## 0. How this run works (UV, 6 Dec)

| | |
|---|---|
| **Big chunks, one check at the end** | UV: "Prompts to cover big chunks so I have to do minimal checking until we implement everything and then I'll check over everything at once." Each session gets one prompt (the claude.ai project, `claude/new-ui-prompts.md`), builds its whole chunk, tests it, writes the docs and commits it: one commit on `production` once its checks pass, its subject told to UV (UV, 7 Dec; CLAUDE.md §1). UV no longer commits between sessions; each session is one commit, so any session can be undone |
| **No waiting, no questions mid-run** | For this run UV replaces CLAUDE.md §1's "plan first, then wait" and §9's "one step at a time with UV present": the prompt is the go-ahead; no plan mode. Where something is not settled, take the most reasonable reading, build it so it is easy to change, record it as *Claude's* in DECISIONS and add it to §9 |
| **Everything else in CLAUDE.md holds** | Claude Code commits on `production` only, one commit per task once its checks pass; it never pushes, never commits to `main`, never amends, rebases, resets or merges (UV, 7 Dec). LF and tabs. `TDC (Error)` and `console.error('[Area] …')` on every failure, never a silent fallback. Writes through `tdc_` functions; patch a function from its latest text, never retype it. One place per permission. A setting defined once. Every new player-referencing table into `private.tdc_merge_players`. A test for every new function. Docs written once, in place (§3 of CLAUDE.md) |
| **Branch and live data** | Work on `production`. **Nothing to `main` and no migration pushed until UV's final check.** Live nights this week (Basil's, Monday to Wednesday) run on `main` as it is; a fix for a live night goes to `main` as a hotfix and is merged back into `production` (CLAUDE.md §7). Production's database is read only |
| **Tap the winner** | Built by P9 on 8 Dec (§3.4). UV gave no notes ("needs some work", 6 Dec), so its look is three switches on `/sandbox/` for UV to choose by trying, and one constant sets what the live pages draw until he does |
| **Each session ends with** | `npm run check`; `npx supabase db reset`; `npx supabase test db`; `tools/page-check/` (`node tools/page-check/check.mjs`) on every page touched, at 420 and 1280, as the one who runs it, a player and signed out; every server it started stopped. Then: this file's ledger ticked and §9 added to; `in-place-editing.md` §2 for every part made or changed; the system file in place; `docs/STATUS.md`; DECISIONS (*Claude's*); `docs/ui-list.md` for UV's points. Then the session commits it all as one commit on `production`, and tells UV the subject and the next prompt's number |

### Where things are (paths from the repo root)

Everything this run needs is in the repo. No other source is needed; the claude.ai plan page is only where this came from.

| What | Path |
|---|---|
| This design and ledger | `docs/design/new-ui.md` |
| How the site is built, the rules | `CLAUDE.md`, `docs/STATUS.md`, `docs/DECISIONS.md`, `docs/ui-list.md`, `docs/ui.md` |
| The in-place rules and the parts already built | `docs/design/in-place-editing.md` |
| The tournament page's design and ledger | `docs/design/competition-page.md` |
| The one model for leagues and tournaments | `docs/design/competitions.md`, `docs/design/competitions-functions.md` |
| Leagues | `docs/design/leagues.md`, `docs/systems/leagues.md` |
| The competition page | `docs/systems/competition.md`, `src/competition/index.html`, `src/scripts/competition.js`, `src/scripts/competition-settings.js` |
| Match settings, defined once | `src/scripts/match-settings.js` |
| Shared parts | `src/scripts/parts/` (`banner.js`, `card.js`, `common.js`, `fields.js`, `rules-sheet.js`; since P1 `rule-tree.js`, `squares.js`, `time.js`, `podium.js`, `person.js`), `src/stylesheets/parts.css`. Each part's calls are in its file's header and in `in-place-editing.md` §2 |
| The new parts on the sandbox | `src/sandbox/index.html`, `src/scripts/sandbox-parts.js` (each part in a card, with made-up data: how each is called) |
| League pages today | `src/scripts/league-season.js`, `league-manage.js`, `league-settings.js`, `league-fixtures.js`, `league-sessions.js`, `league-standings.js`, `league-standings-def.js`, `league-standings-edit.js`, `league-nav.js`, `league-new.js`, `league-rules.js`, `league-card.js`, `league-follow.js`, `league-my-matches.js` (all in `src/scripts/`) |
| The match | `docs/systems/matches.md`, `docs/design/match-score-input.md`, `src/scripts/match.js`, `src/scripts/match-new.js`, `src/scripts/matches.js` |
| Players, profile, account | `docs/systems/players.md`, `src/scripts/player.js`, `src/scripts/profile.js`, `src/scripts/profile-devices.js` |
| Venues | `src/scripts/venue.js`, `src/scripts/venue-settings.js` |
| Shop, credits, staff | `docs/systems/foundations.md`, `docs/design/shop.md`, `src/scripts/shop.js`, `src/scripts/credits-card.js`, `src/scripts/staff-*.js` |
| Tournaments' follow and my-match pages | `docs/systems/tournaments.md`, `src/scripts/tournament-my-match.js` |
| The sandbox | `src/sandbox/index.html`, `src/sandbox/manage/`, `src/sandbox/outstanding/` (`/sandbox/`, `/sandbox/outstanding/`) |
| Database | `supabase/migrations/` (the competition read: `20261204175408_competition_view.sql`), `supabase/tests/` (league visibility: `069_league_public_reads.test.sql`) |
| Tests and page checks | `docs/systems/tests.md`, `tools/page-check/` (`check.mjs`, `pages/`, `seed.mjs`, `states/`) |

If anything named in a prompt is not where this table says, search the repo for it (`git ls-files | grep`) before going on, and note the right path in §9.

---

## 1. The rules

UV's (4 to 6 Dec):

1. One page, in the state everyone sees it. No pages for directors alone.
2. A tap on a part opens its card. Nothing on the page is there only for the director.
3. A setting lives on the card of the thing it changes.
4. Definitions keep on Save; people and lists keep at once.
5. Show, don't explain. The choice drawn over its name; state in colour: grey not ready, yellow live, green done.

*Claude's*, built by this run (UV still reviewing the plan):

6. **A count is drawn as squares.** If a number has a limit, show the limit. Drag or tap to set it, the number showing above the finger; where a director sets it, the number box stays beside the squares (**UV, 6 Dec** for the last two).
7. **A result is a tap on who won.** No switches or menus for results (§3.4).
8. **Time is drawn.** Days on the calendar, hours on a bar, a season's nights as squares.
9. **Owners edit their own pages in place too.** Shop, prices, venue, profile. Staff tools become a section on the card of whoever they act on.
10. **Filters become focus.** Tap a player or team to bring their things forward; Active only hides what is done.

## 2. Old input to new part

The test for any page: find each input on it, look it up here.

| Where a page has | It becomes |
|---|---|
| A number with a small limit (score, places, nights, seats, reserves, meetings) | **Squares** (§3.1, §3.2), with the number box kept beside them where a director sets it |
| A number with a big or no limit (credits, minutes, frames up to 50) | **Stepper**, as now |
| A date box | **Month calendar** (built) |
| Starts, Ends, days between, first round | **Range calendar** (§3.6) |
| Two time boxes, from and to | **Hour bar** (§3.5) |
| A drop-down of up to 6 options | **Choice buttons**, a drawing where there is one (built) |
| A drop-down of people, venues or countries | **Add box** search (built) |
| Yes/no settings that depend on each other | **Rule tree** (built; §3.8 adds four) |
| Up and down arrows | **Ordered rows**, dragged (built) |
| L / W switches, the correct-a-frame menu | **Tap the winner** (§3.4) |
| Filters (team, dates, state) | **Focus** and **Active only** (built), **Night strip** (§3.3) |
| Tab pills | **Icon switch** of 2 or 3 stops (built) |
| A settings page or tab | **The card of the thing it changes** |
| A table with controls in each row | **Rows that open their card** |
| Status lines, warnings, notices | **Message pill** (§3.10) |
| Text for words (names, notes, search) | Stays a text box, no pill |

**UV, 6 Dec:** only the squares keep a number box beside them. The draw's cards and lines stay exactly as built: every function there is covered.

---

## 3. The parts

All in `src/scripts/parts/` and `src/stylesheets/parts.css`, shown on `/sandbox/` with made-up data, each with a row in `in-place-editing.md` §2. Taking data in and told what to do by callbacks: nothing in a part belongs to one page.

### 3.1 Squares, as a meter (P1)

- One square per place, in a row that wraps. A tap on the row is the caller's (it opens the thing counted).
- States: green filled = in (confirmed, won, played); green outline = waiting (interested); yellow filled = live or draft; grey outline = free; dotted = open (no limit); faded = can't be reached.
- Size follows the count: larger up to 16, smaller to 32, smallest to 64; past 64 the count in words with a thin bar (*Claude's*).
- Words under it from the caller ("4 interested · 7/16 confirmed", "7 confirmed" with no maximum; UV, 10 Dec).
- Used: above a competition's players and on each list card's heading; a team's seats (players then reserves); Waiting for a team; Ready to begin; a player's form (last ten frames, won green, lost grey); a signed session's marks.

### 3.2 Squares, as a picker (P1)

- The same row setting a number, its bounds from the caller. Drag across, tap a square, or tap the last filled one to step back one.
- **The number above the finger (UV, 6 Dec):** while dragging or tapping, the value shows in a bubble over the square under the finger, so the user always sees what they are setting. It fades a moment after the finger lifts.
- **The number box stays (UV, 6 Dec):** beside each row, so a director can type instead. The two follow each other. A number the bounds can't take turns the box red, says why on the card's status line ("Race to 5: 5 at most", "Only one side can reach 5", "Fixed 6: 6 frames in all, and Bongani has 2") and is put back when the box is left. Every picker a director uses keeps its box.
- **Scores:** two rows, one a side. Race to n: n squares, and once one side has n the other can't. Best of n: ⌊n/2⌋+1 a side. Fixed n: the two together never pass n. Timed: as race to n. Free play: always one empty square past the higher score. Draft yellow until Publish, then the winner green and the loser grey (ui-list 21, 23). W/O as a chip by each name (ui-list 117 for how it reads).
- Also sets: Each pair meets (1 to 4), Matches a night (1 to 3), Reserves (0 to 10), the Scores entered by ladder (§3.8).
- Keyboard: arrow keys move the value; the number box is the accessible control (the squares are `aria-hidden`).

### 3.3 Night strip (P1)

- A season's nights as squares in date order. Played green, tonight yellow, next a heavy green outline, later grey, skipped dotted.
- A tap chooses the night (the draw below shows it); the chosen one has a cream outline. For whoever runs it a second tap on the chosen night opens the night's card (§5.6).
- A match dragged onto a night's square moves it to that night (whoever runs it).
- Replaces the league's dates pill, the Season tab's calendar, the fixtures filters and the round headings in All fixtures.

### 3.4 Tap the winner (P9)

UV, 6 Dec: "Tap the winner needs some work." No notes followed, so P9 built it with its look as switches (UV, 8 Dec: "build the part … with its look as switches on /sandbox/, so I can choose by trying"). **The look below is not settled: every default is *Claude's*.**

- **The part:** `TDCWinner.frame` (`scripts/parts/winner.js`, styles in `parts.css`). Two sides, each a picture, a name and a line under it; a tap on one says it won. Data in, callbacks out: the page does the saving.
- **The lag,** where the frame has one, is the site's three-stop switch between the two sides, the cue ball in the lag's yellow: left, nobody, right (UV, 8 Dec: "The lag should be a toggle like we had before but in the site style"; a cue ball beside each side until then). Where the page asks for it (a team frame with a winner and no lag), the switch is outlined in dashed yellow. On a competition's match card the lag is that switch alone, between the two names.
- **The special wins** are the ones the page hands it for that side (the rules and who broke decide; the part decides nothing).
- **A change someone else made** draws the frame blue, as the switches did; whoever may not change it sees it with nothing to press.

| The look | The choices | Live now (*Claude's*) |
|---|---|---|
| What is tapped | The player's picture in a ring · the player's name · the half of the frame row on the winner's side | The picture in a ring |
| The special wins (B&F, rB&F, GB) | Small chips under the frame once a winner is tapped · a hold on the winner opening the choices | Chips under the frame |
| Clearing | Tap the winner again · slide to undo, as the stage has it | Tap again |

**One constant sets what the live pages draw:** `TDCWinner.LOOK` at the top of `scripts/parts/winner.js` (`{ tap: 'ring', special: 'chips', clear: 'again' }`). Every variant is on `/sandbox/` › Tap the winner, the live ones marked.

**Where it is (P9):** a team night's sessions, Now and next and Your frames, in place of the L / W switches (SC7, SC8); a frame opened from a match's history, in place of the menu under the cell (MT11); the lag on a competition's match card. Every rule is as it was: which special wins the rules allow, who may change a frame someone senior entered, `card_version`, the card's signatures following its content. No database change.

### 3.5 Hour bar (P1)

- One bar, **noon to noon**, two handles, half-hour steps, so 14:00 to 02:00 is one stretch. Labels over the handles; ticks at 12, 18, 00, 06, 12.
- Closed as a choice button; a second stretch can be added for split hours.
- The **week strip**: seven thin bars, Monday first, all a week's hours at a glance; a tap on a day opens its bar in a card.
- Replaces the venue's hours list and its time boxes (VN2, VN5).

### 3.6 Range calendar (P1)

- The month calendar (ui-list 66, 67) taking a first and a last night, the days between faintly shaded.
- With a night of the week (choice buttons Mo to Su) and every week / every 2 weeks, a dot falls on each night. A tap on a dot skips that night (struck through); a tap again brings it back. The night strip follows.
- Replaces Starts, Ends, First round, Days between rounds.

### 3.7 Podium (P1)

Points for finishing places drawn as steps (2nd, 1st, 3rd, 4th, then "the rest"), a stepper on each. Lives on the Standings card for a league whose nights are tournaments (§5.2).

### 3.8 Rule tree, four more trees (P1 for the drawing, P2 and P5 for the settings)

The 5 Dec tree (`ruleTree`, `treeButton`, `treePaint`) moved into `src/scripts/parts/` if it is not there yet, then:

| Card | Tree | Keys (`TDCMatchDef`) |
|---|---|---|
| Discipline | Breaks: **Who breaks next** (Alternate, Winner Breaks, Loser Breaks, Pre-determined, Lag on each frame) as choice buttons under Record who breaks; **B&F needs the breaker** under B&F | `break_determination`, `break_finish_requires_breaker` |
| Win condition | Timing: **When time runs out** (Stop play at once, Finish the current frame) under the match clock | `on_time_expiry` (shown when `max_match_minutes` > 0) |
| Co-ordinators | Approval: **Referee at every match** → **Scores entered by** as a ladder of four squares (Players, Scorer, Referee, Director: a tap on the lowest role allowed fills it and every role above) → **Approval** as four drawn choices (No approval; Open to dispute, then locked; Co-ordinator approves; Window, then co-ordinator) → **Dispute window** as chips (1h, 12h, 24h, 48h, 7 days) when the approval has a window | `referee_required`, `score_entry_mode`, `approval_mode`, `dispute_window_hours` |
| Team size (X vs X) | Lineups: **Lineup cutoff** as chips (none, 1 h, 2 h, 1 day: it is kept in whole hours, so the 30 min chip went, 7 Dec), **Frames in strict order**, **Who meets whom** on a screen of its own (the rotation grid; tap two cells to swap) | `lineup_cutoff_hours`, `strict_frame_order`, `rotation` |

The approval tree sits on the Co-ordinators card because its role table already says who may enter and correct scores (*Claude's*). The tree is on a screen of its own there with its own Save, since the people on that card are kept at once (rule 4).

### 3.9 Person screen, sections by role (P1 for the drawing; P3, P5, P7 for the controls)

The player card (`playerPage`) gains a section for each role looking at it, each under a grey heading, as the match summary's Director: **Director** (Paid, the moves, Remove; leagues add Away until, Suspend, Move to a team), **Captain** (their own team's seat and captaincy), **Staff** (Verify ID, Add or remove credits, Redeem a code, Link to an account, Their orders). A section shows only to whoever holds that role.

### 3.10 Message pill (P1)

The raised pill on the match page (`stageMessage` in `src/scripts/match.js`, 30 Nov: one line, an optional smaller line, optional buttons, fading out when there is nothing to say) made a shared part for any page: `TDCParts.message(where, text, { hint, buttons })`. The match page keeps working as it does, now through the shared part.

---

## 4. The tournament page (P2)

| What | Change |
|---|---|
| A match card's scores | The two number boxes stay; each gets a row of squares (§3.2) beside it, bounded by the match's own win condition, with the number above the finger. Drafts as now (`tdc_set_match_override`, mode draft) |
| Places | A squares meter (§3.1) above the players and on the Interested and Confirmed cards' headings. The entry button keeps its "places left" line |
| The settings with no home | The Discipline and Win condition trees and the Co-ordinators approval tree (§3.8), saved with the tournament's rules as the rule tree's keys are today (`RULES3` in `src/scripts/competition.js`, every other key left as it was) |
| A director can see what can be tapped | §7, item 5: for whoever runs it, every part they can tap shows a green outline that pulses once when the page opens; and "See it as a player" on the Status card turns their controls off until switched back (kept in the browser) |
| Teams | Not in this run's tournament chunk: TP2 in STATUS stays as planned, and uses the team screen P5 builds for leagues |

---

## 5. The league page (P3, P4, P5)

### 5.1 The model

A league is a season of nights; each night is a small tournament. Underneath: series (League) → competition (Season: entries, standings) → stages (Nights: each its own draw) → matches (`competitions.md` §1; decision 1 there: a league night is a stage of the season). A tournament is the same chain with one stage, or two. **So the league page is `/competition/?c=<season>`, the tournament page, with one more part: the night strip.** `tdc_competition_view` is tournaments only today (its header: "leagues join when the league page does"); P3 opens it, and the entries, stage and table reads, to league seasons, with test 069's visibility rule for who may see a season.

### 5.2 What a season's nights can be

The top card on the Format card's tree (*Claude's*, from UV's 30 Nov note on loose leagues):

| Season format | What it does |
|---|---|
| **Fixtures set in advance** (P4) | Each pair meets 1 to 4 times, spread over the nights; the table adds up. Today's leagues (Summer Singles; the Mainstream team league) |
| **Nights are tournaments** (P5) | Each night its own draw (a knockout or a round robin, drawn with the tournament's draw parts); finishing places earn points on the season's table (the podium, §3.7). The four Basil's "leagues" set up as weekly tournaments on 6 Dec would each be one season |
| **Made on the night** (P5) | Whoever runs it taps who is here; the site pairs them so nobody meets twice until everyone has. For loose leagues (UV, 30 Nov: no-shows, players swapped so everyone present could play, next week's matches played that night) |

**As built (7 Dec, *Claude's*; how each works: `docs/systems/competition.md`, "The season formats").** A tournament night's draw is a tournament of its own tied to the night (`tbl_competitions.night_stage_id`), run on its own tournament page, which leads back to the league: the draw functions take one draw a competition, so this reuses every one of them with no second copy. Its finishing places are counted on read into the season's table. Singles leagues only: a tournament's draw has no teams yet. Made on the night makes ordinary league matches for those tapped as here; who is here is kept in the browser, not the database.

### 5.3 The page

| Part | Opens | What lives there |
|---|---|---|
| Banner picture | Picture | Choose, Change, Remove (Save) |
| League name | League name | Text, 2 to 120 (Save) |
| Season line | Season name | Name (Save); Make the next one: New season, settings and officials carried, teams if asked (at once); History: every season with its winner, a tap shows it in place |
| Dates line ("Mondays · 2 Nov – 1 Feb · 19:30") | Season dates | Range calendar, night of the week, every week or 2, time, skipped nights (Save) |
| Venues | Venues | The venue picker (Save) |
| Co-ordinators | Co-ordinators | Officials by role, a cross each, Add an official (at once); role table; the approval tree on its own screen (Save) |
| QR and the code under it | QR code; Short code | The QR large and Share; L- fixed, the code typed (Save once free) |
| Status badge | Status | Automatic and the statuses; **Ready to begin** (`tdc_league_season_readiness`): the confirmed as a squares meter, then each problem as a line that opens the card that fixes it (a player on no team, a team with no captain) (Save) |
| Banner's empty space | Details | Everything a player wants to know; **Notes from whoever runs it** (written here, shown under the banner as the message pill); Rules screen: the written rules, the league's PDF (upload and remove for whoever may manage the league), Show the generated rules |
| Tiles | Win condition, Discipline, Format, Team size | As the tournament's, plus: Format has the season format (§5.2), Each pair meets and Matches a night (squares), a night's draw for tournament nights, progression; Team size has reserves (squares) and the lineups tree (§3.8) |
| Night strip | (chooses the night); the night's card on a second tap | §5.6 |
| Players card | Interested card, Confirmed card | Entries · Players (Teams) · Standings switch, Active only, the places meter. Interested = Name down; Confirmed = In the league; Suspended a grey group at the Confirmed card's foot. Entry settings screen at its foot: how players get in, maximum, fee, payment by team or player, visible to public, show names and faces (Save). Accounts only in a league (no walk-in in the add box) |
| A player | Person screen | Picture, rating, star; Director section: Paid (switch), Away until (calendar), Move to a team, Suspend, Remove (at once) |
| Standings' surrounding space | Standings | The columns builder (as live: `src/scripts/league-standings-edit.js`), Individual or Team as a stop on the switch, points for placing (podium) for tournament nights |
| The draw (the chosen night) | a match: Match card; empty space: Run the night | Rounds view with the session lines (ui-list 34, `TDCLeagueSessions`), or the cross table of the whole season (who has played whom); Active only |
| Match card | — | Start, the lag, scores (§3.2), Publish, Clear result, W/O, Table, Open the match page; drag a place to swap; drag the match onto a night's square to move it |
| Run the night | — | Make the schedule (Shuffle and fill, Clear); Made on the night: Who's here (faces to tap), Pair them; Start all |
| Tables card | — | Each table its match or Free (at once); Tables in use and tables per match on a screen (Save) |

### 5.4 Every league setting, and its home

| Today | Setting | Home |
|---|---|---|
| Settings › League | League name; picture; short link; document and Show the generated rules | Name card; Picture card; the code under the QR; Details › Rules |
| Settings › Season | Season name; Status; Starts, Ends; Venues | Season name card; Status badge; Season dates card; Venues card |
| Match rules | Discipline, Win condition, Target frames | The tiles |
| Match rules | Record who breaks, Breaks, B&F, rB&F, Golden break, B&F needs the breaker | Discipline › Breaks tree |
| Match rules | Draws allowed, If level; Match clock, When time runs out, the shot clock | Win condition › Draws and Timing trees |
| Match rules | Referee required, Scores entered by, Approval, Dispute window | Co-ordinators › approval tree |
| Settings › Match rules | Team size, Reserves allowed; Lineup cutoff, Frames in strict order, Who meets whom | Team size card |
| Settings › Standings | Individual / Team, columns, equations, decimals, rank order, default columns | Standings card |
| Manage › Overview | Ready to begin? | Status card |
| Manage › Entry | How players get in, Visible to public, Show names and faces | Confirmed card › Entry settings |
| Manage › Players | Add a player; Name down, In the league, Suspended; Paid also confirms | List cards; §7 item 1 for Paid |
| Manage › Teams and payment, Teams | Team, captain, away, paid; New team | Team screen and person screen; the add box (a team's name typed) |
| Manage › Who runs it | Officials | Co-ordinators card |
| Make the schedule | Rounds, Matches per team per round | Format card |
| Make the schedule | First round, Days between rounds, Time | Season dates card |
| Make the schedule | Tables available, Tables per match | Tables card |
| Make the schedule | Generate, Clear the schedule | Run the night |
| Run the schedule | Add a fixture; change players, swap, move; Start all, Move all, Remove all; a fixture's tables | Night card › Add a match; drag; night card; match card |
| Fixtures | Filters; Planner, Dates, Calendar, All fixtures | Night strip, focus, Active only, the cross table |
| Standings | Live, Full names | Gone: playing shows yellow; full names already grey under the display name |
| Season | Join; Confirm, I'm away, I'm not playing; Asked to join, Waiting for a team, Claim; Notes | The entry button's states; team screen and list card; Details |
| Manage › Next | New season | Season name card |

### 5.5 What goes, what forwards

The Season, Fixtures, Standings and Rules tabs and all 12 Manage pages go, with `src/scripts/league-nav.js`'s pill. Old addresses forward with the same id, as the tournament's did on 5 Dec (`/leagues/season/?s=X&tab=T`, `/leagues/fixtures/`, `/leagues/manage/`, `/leagues/settings/` → `/competition/?c=X`; `/leagues/new/` → a blank league page, its name's first Save creating it with the League preset of `competitions.md` §4). The follow page, Your matches tonight and the match page stay pages of their own (P8 merges the follow and my-match pages with the tournament's).

### 5.6 The night's card

Date and time (the calendar: moves the whole night), venue, the night's tables, the night's own rules (a 9-Ball night: the Win condition and Discipline cards at stage level, `competitions.md` §5), Start all, Remove night, Add a match (the add box, at once). A night is a stage: its format, date, venue, tables and Start round are the stage's (`tbl_stages`).

### 5.7 Running a night from a phone

1. Open the league. Tonight's square is chosen; its draw is below.
2. Made on the night only: Run the night › tap who is here › Pair them.
3. Start all from the night's card. Tables hand out as on a tournament.
4. Players score on `/match/`; whoever runs it taps a match to enter or correct with the squares, then Publish.
5. A no-show: drag a player onto another place to swap, or the match onto next week's square.

### 5.8 Team leagues (P5)

Team size at X vs X: the players card shows teams (picture, name, players grey under). The team screen: ordered rows (the first seats play, the rest are reserves; seats as a squares meter), Captain switches, the picture, and in the add box those who asked to join first, then those waiting for a team (`tdc_team_join_requests`, `tdc_league_unplaced`). The captain's scorecard moves to the match page in P6. **Built 7 Dec** (`docs/systems/competition.md`, "Team leagues"): the view switch reads Entries · Individual · Team there; the rows' order is the team's own (`tbl_members.seat`), a night's lineup still chosen on the scorecard.

---

## 6. The other pages

| Page | Change | Prompt |
|---|---|---|
| **The match** `/match/` | Match settings form (MT17) → the four tiles in the More card, each opening the competition's card; When → the date card; the notice under the stage and the messages at its foot → the message pill; Final score → two rows of squares; the match's facts → a Details-style card. Stays: the stage, the yellow pill, the lag rings, How to score, slide to undo, the folds | P6 |
| **New Match** `/matches/new/` | No form page: the match page before it starts. Two empty places (a tap opens the add box), the four tiles, the date, Start. 1 v 1 / 2 v 2 is the Team size tile; doubles seats as ordered rows. The old address forwards | P6 |
| **A team night's scorecard** `/leagues/card/` | Becomes the match page for teams (`competitions.md` §11.1): the two teams' banner; lineups as ordered rows, positions as squares, Lock on the yellow pill, the other side face down until both lock; Head to head / By session as an icon switch; sign and submit on the yellow pill as the singles end of a match; changelog folded, closed. Session frames are tap the winner (§3.4, P9). The old address forwards | P6 |
| **My Matches** `/matches/` | Rows in their state's colour, no badges (ui-list 19), score large; All · Leagues · Tournaments · Singles as an icon switch | P8 |
| **Leagues and tournaments lists** | One `/competitions/` (`competitions.md` §11.1): each a small banner (picture, name, season, date, venue, status colour, places as squares); filters → the racks as picture choices, status by colour, Singles / Teams switch; Run a league / tournament → a blank page | P8 |
| **Follow page, my match** | One each for both; the league's follow page gets the night strip on its side; the tournament TV redrawn from the shared parts (**built 7 Dec ahead of P8**, at UV's asking: `/competition/tv/`, `docs/systems/competition.md`, "The TV page"; the old follow page still frames the old draw page, `&tv=1`). Layout as UV set 28 Nov to 2 Dec | P8 |
| **A player's profile** `/players/?p=` | Its owner edits in place (picture, names); form as squares; match rows' filters → an icon switch; a league on a profile → a small banner | P7 |
| **Account** `/accounts/profile/` | Split: the public part is the profile; the private part an **Account card** from the profile menu, its screens Sign-in and email, Password, Where you're signed in (rows with a cross), Notifications, ID (document as choice buttons, country by search), Credits and orders, Redeem a code. "We found your earlier record" and "Is this you?" → the message pill | P7 |
| **A venue** `/venues/?v=` | Edited in place by whoever may manage it: banner parts → cards; hours → week strip and hour bar; number of tables → a row of the small table outlines with a +; contact and links → a row of icons, each its card. The Venue Settings tab goes | P7 |
| **The shop** `/shop/` | For owners and admins a product's card gains an Owner section (name, price, category, collected or made at the bar, in the shop, picture); categories ordered by drag, + to add. `/staff/products/` forwards. **Pricing on the Add credits card itself** for owners: rand per credit, and the discount steps dragged on its slider; the pricing half of `/staff/credits/` goes. Existing `tdc_` writers only: no new money rule | P7 |
| **Staff** | The hub becomes Scan or search; both land on the person screen's Staff section (§3.9): Verify ID, credits up or down with a reason, Redeem a code, Link to an account, Their orders. A new walk-in is the add box's own offer. Verify, Walk-in, Link, Credits (adjust) and Codes (redeem) forward there. Orders and Top-ups stay pages (queues), a row opening its card, Cash / Card as choice buttons; Verifications rows with Active only; codes generated and printed on a card. Title ladder and Points later. Existing `tdc_` writers only | P7 |
| **Home and the shell** | Get the app card and strip, the league records strip → the message pill; tab pills (SN11) → icon switches; filter pill → focus or Active only; status lines → the card's status line or the message pill; Share on the QR card. Stays: nav, side menu, profile menu, footer, partners band, the sign-in card, the install tutorial | P8 |

---

## 7. Assumptions this run builds on (*Claude's*, for UV's check)

The plan's seven questions, taken as recommended. Each built so it is easy to change.

| # | Assumption | How to undo |
|---|---|---|
| 1 | **In a league, Paid confirms**, as in tournaments: Interested = Name down, Confirmed = In the league; the player's own "I'm playing" becomes Away until on their card. **A business rule about payment: UV to confirm.** | It is the season's `paid_confirms` column: set it back |
| 2 | All three season formats are built: Fixtures set in advance first (P4), the other two in P5 | Hide a format's choice on the Format card |
| 3 | Staff tools become the person screen's Staff section; five staff pages forward | Remove the forwards |
| 4 | Shop products and credit pricing are edited on the shop and the Add credits card; two staff pages go | Remove the forwards |
| 5 | A director sees what can be tapped: a one-time pulse of the outline on load, and "See it as a player" on the Status card | Two switches in the page's code |
| 6 | Squares past 64: the count in words with a thin bar | One number in the part |
| 7 | League page before the match page | — |

---

## 8. Ledger

Ticked by each session with the date.

| Prompt | Chunk | Done |
|---|---|---|
| P1 | The parts on `/sandbox/` (§3.1–3.3, 3.5–3.10) | 7 Dec |
| P2 | The tournament page (§4) | 7 Dec |
| P3 | League page A: the reads opened to seasons; banner and its cards; tiles; players, person screen, entry settings; standings card; Details and Rules; Ready to begin (§5.3, 5.4) | 7 Dec |
| P4 | League page B: night strip, the night's card, the draw (Rounds and cross table), match card, Run the night, Tables; Fixtures set in advance; the old league pages forward (§5.5–5.7) | 7 Dec |
| P5 | League page C: teams (§5.8), the lineups tree and rotation grid, Nights are tournaments and Made on the night (§5.2) | 7 Dec |
| P6 | The match page, New Match, the team scorecard on the match page (§6) | 8 Dec |
| P7 | Profile and Account card, venue, shop and pricing, staff (§6) | 8 Dec |
| P8 | Lists, My Matches, follow and my-match pages, home and shell; the outstanding page emptied; a full sweep; §9 finished (§6, §8 coverage) | 8 Dec |
| P9 | Tap the winner (§3.4): the part, its look as switches on `/sandbox/` (no notes given), and its three places | 8 Dec |

---

## 9. For UV's final check

Everything the nine sessions want UV to look at, in one list, by page (finished by P8 on 8 Dec; until then each session added its rows in the order it worked). A row says where to look and what is there: a choice a session made on its own is marked *Claude's*, with where to change it; **For UV** marks a question; **Not built** and **Not done** mark what is missing. The prompt that made each row is in its first column, for the commit to look in.

**Before anything goes to `main`:** push the two migrations in §9.15, then look at it on your iPhone (§9.16, WebKit).

### 9.1 The lists: `/competitions/`

Locally: any signed-in account; `--as venue-owner` for the two Run buttons.

| Prompt | Look at | What is there |
|---|---|---|
| P8 | `/competitions/` (Leagues and Tournaments in the menu and the footer; `/leagues/` and `/tournaments/` forward) | One list for both. Each league season and tournament is a small banner: picture, name, season, date, venues, the game, how you stand in it, and its places as squares. Yours first (what you run or are in), then what is open to enter. Signed out, the page asks you to sign in, as both old lists did. One read, `tdc_competitions_list`, with who sees what copied clause for clause from the four old reads and not widened |
| P8 | The list › the edge of a banner | *Claude's:* the status is the colour down the edge and is read out, never a badge: grey not open yet or on a break, a green outline taking entries, yellow running, green finished; cancelled grey. Say if a league on a break should have a colour of its own |
| P8 | The list › the racks, the search, Singles / Teams, Active only | The racks are the filter (a tap chooses a game, a tap on the chosen one shows all again); the search finds a name, a season or a venue; Singles / Teams is an icon switch (All, Singles, Teams); Active only hides what is finished or cancelled. *Claude's:* Active only starts on, and all four choices are kept in the browser, so the list opens as you left it |
| P8 | The list › Run a league, Run a tournament | Each opens a blank page (`/competition/?new=league`, `/competition/?new=tournament`), where the name's first Save makes it. Shown to anybody signed in since 14 Dec (a venue's owner only until then) |
| P8 | A league night's own tournament | *Claude's:* left off the list (it is reached from its league's page, from the night it belongs to), so a season of ten tournament nights is one banner, not eleven. Say if a night's draw should be listed too |
| P8 | A banner's places | The squares count as the page it opens counts them: confirmed green, a name down yellow, free grey, past 64 a bar, no maximum "no limit" (a league has none: the row "Entry settings: no maximum, fee or pay-by" below) |

### 9.2 A tournament: `/competition/?c=<id>`

Locally: `node tools/page-check/seed.mjs` prints two; `tournament_id` and `full_tournament_id` in `private-data/page-check/seed.json`.

| Prompt | Look at | What is there |
|---|---|---|
| P2 | `/competition/`, a started match's card | The two number boxes each with its row of squares, bounded by that match's own win condition (its own, else its round's, else the tournament's). *Claude's:* a win condition with frames to reach and none set (0, "–" on its tile) draws as free play, since there is nothing to bound a score by; a score past 50 is said, not ignored; W/O stays the two buttons it was (§4 names only the scores; the W/O chips of §3.2 are not on the page) |
| P2 | `/competition/`, over the players, and the Interested and Confirmed cards' heads | The places meter. Only the confirmed take a place (UV, 8 Dec, ui-list 193; built 10 Dec, the database with it), so "free" is the maximum less the confirmed; the blocks stay the maximum, the interested outlined in the free places (until then *Claude's:* an interested entry took a place, as the database then counted them); it goes once play starts (nobody enters after), as the entry button does; for whoever runs it a tap opens the Confirmed card (where the maximum is set), nothing for anyone else; both cards carry the same meter |
| P2 | The entry button's "places left" against the meter's "free" | **Found 7 Dec, fixed 8 Dec (the fix run; Claude's choices, DECISIONS 8 Dec):** the button counted Confirmed alone (15 confirmed and 2 interested of 32 read "17 places left"; the database refuses the 33rd of either). Now it counts both, as the meter and the database do: "15 places left", "1 place left", and with none left "Full" with I'm interested and Confirm my entry off; somebody already in is not counted against themselves (`competition.js`, `placesLeft`, `fullFor`). **Replaced 10 Dec** (UV, 8 Dec, ui-list 193): the button and the meter count the confirmed alone, as the database now does, and I'm interested is never off (`placesLeft`, `confirmedFull`) |
| P2 | Discipline card › Breaks | Who breaks next (five choices) under Record who breaks, Needs the breaker under B&F, as P1 drew them. Each kept in the tournament's rules |
| P2 | Win condition card › Timing | *Claude's:* the match clock stays the card's own control (a timed match's minutes over its frames, your 4 Dec layout), so the tree's top card shows it ("Match clock · 45m", or "No match clock") and is not a second box; When time runs out opens only for a timed match, and what was chosen is kept while the win condition is another. A clock on a race, best of or fixed frames is still not offered (`competition-page.md` Q12) |
| P2 | Co-ordinators card › Scores and approval (a row at its foot, then its own screen and Save) | *Claude's:* the row and screen are called "Scores and approval" (the tree's own head says Approval); the row says what is set in the site's words. P1's question answered as built: a dispute window kept as a number no chip has shows as a chip of its own ("36h"), so opening the card never changes it |
| P2 | A rule kept as a value its card has no choice for | *Claude's:* said on the card as it opens (`TDC (Error)`), never put right quietly; Save then keeps what is chosen there. None exists today |
| P2 | Any part, as the page opens, signed in as whoever runs it | §7 item 5 as built: each part that opens a card for you is outlined in green once, for 1.6 seconds (`CUE_MS` in `competition.js` and the animation in `parts.css`); with less motion it stands and goes. *Claude's:* the banner's parts, the tiles, the places, the two lists, round names, matches, the draw's own card and the tables'; not the standings' rows (a tap there is anyone's, the focus); on a tournament being made too |
| P2 | Status card › See it as a player | §7 item 5 as built: a switch at the card's foot, at once (how you look at the page, not a setting of the tournament's, so no Save), kept in the browser for every tournament. *Claude's:* the page is then read as a player reads it (no Paid, nobody withdrawn, no empty part's label), not only locked; a pill over the page says "Seeing it as a player" with Run it again, and a tap on the status badge opens the switch alone, since nothing else would say why the controls have gone; it does nothing on a tournament being made |
| P2 | As a player or signed out, a tap on the Interested or Confirmed list, or beside the standings | **Found and fixed:** both opened their cards for anybody (the list's add box and pasted walk-ins, the columns builder), every write refused by the database. Now nothing opens, as the 4 Dec decision says (the QR's card, Details and a match's summary only), which See it as a player needs too |
| P2 | A round given its own win condition, then the tournament's breaks, timing or approval changed | **Found 7 Dec, fixed 8 Dec (the fix run; migration `20261208135705`, test `155`):** a round kept a whole ruleset, so a later change on the tournament never reached it. Now a round keeps only what it changed (`competitions.md` §5) and takes the rest from the tournament as it stands; a round set back to the tournament's rules keeps no row. Rounds already set were converted by what differed from their tournament that day: on production ten of eleven differed in nothing and go, one keeps its race to 3 (`docs/systems/tournaments.md`, "A round's own rules") |
| P8 | The QR card › Share | A Share button under the code: the phone's share sheet with the short link, or the link copied where there is none (said on the card's line). On a league's QR card too, with Open the TV page (§10 SN16) |

### 9.3 A league season: the same page

Locally: the seed's "Page check singles …" (`league_season_id`) and "Page check nights …" (`nights_season_id`).

| Prompt | Look at | What is there |
|---|---|---|
| P3 | Details › Notes; the pill under the banner | *Claude's:* notes are kept again, on the season (`tbl_competitions.notes`, `tdc_set_league_season_notes`), because §5.3 shows them and nothing kept any since 3 Dec (A29 dropped a league's notes). **For UV:** whether a note belongs to the season (as built) or to the league across seasons. P1's question answered: with no note the pill closes up and keeps no room |
| P3 | Season dates card; Format card | *Claude's:* the night of the week, every week or two, the skipped nights, the time, the season format, Each pair meets and Matches a night were stored nowhere, so they are kept as the season's schedule settings (`tbl_competitions.schedule`, `tdc_set_league_season_schedule`). Nothing reads them until P4's Make the schedule. Bounds as §3.2 (meets 1 to 4, a night 1 to 3); today's generator takes up to six matches a round |
| P3 | Status card | *Claude's:* the season's four statuses in the league's words (Taking entries, Running, On break, Finished), set by hand as today; a league has no Automatic. Ready to begin: those in the league who have said they are playing as squares, then one line for each thing in the way (nobody in the league, players waiting to say, players on no team, a team with no captain, no dates, no venue), each opening the card that fixes it |
| P3 | Season name card › New season | **For UV:** it uses today's `tdc_create_league_season`, which carries the league's rules and the last season's venues and makes you its director; the other officials, the entry settings, the schedule and the players are not carried. History lists the other seasons with dates and status, no winner (a season has none recorded) |
| P3 | Players: the words Interested and Confirmed | *Claude's:* the page keeps its two list names for a league's Name down and In the league, so a tournament and a league read the same. Somebody who is not running it sees how many names are down, not who (the league's reads give the names to whoever runs it only) |
| P3 | Entry settings: no maximum, fee or pay-by | **For UV:** today's league functions keep none of the three for a league, so the places meter is open-ended ("no limit") and the card does not show them. Say if a league should have them (a migration) |
| P3 | Entry settings › Paid also confirms | §7 item 1 as built: the season's own switch (`paid_confirms`), off for a new season as today; on, marking a name down as paid puts them in the league, and turning it off undoes the rule. **For UV, a business rule:** whether it should start on |
| P3 | A player's screen in a singles league: no Away, no Suspend | **Found, for UV:** today's database refuses both for a singles league ("a singles league's player cannot be inactive … suspended: an entry is interested, in or withdrawn"). No new rule was built, so the two controls show in a team league only, where they work (checked on a seeded team league: Away a switch, the player keeping their place marked Away; Suspend asking first, the suspended a grey group at the Confirmed card's foot). Say if a singles league needs them |
| P3 | Away until a date | As the prompt foresaw: today's functions keep away with no date, so Away is a switch. "Until a date" needs a column and a rule for coming back; not built |
| P3 | Standings | *Claude's:* read with matches still being played counted (the league pages' Live switch has no home in §5.4); the columns card is the tournament's, on the league player's own values (Frames won at home, Lags won, …), Knocked out hidden. A player away is grey at the foot |
| P3 | Rules screen | The old Rules tab's words moved whole into `parts/league-rules-sheet.js` (the old tab keeps its own copy until P4 removes it); two clauses that named the Standings tab's Live switch reworded. The PDF upload, Replace, Remove and Show the generated rules are for whoever may manage the league, kept at once as on Settings |
| P4 | `/competition/?c=<a season's id>` (locally: `node tools/page-check/seed.mjs` makes "Page check nights …"; its id is `nights_season_id` in `private-data/page-check/seed.json`) | The nights and running them: the night strip under the tiles, the chosen night's matches under the players (Rounds view with the session lines, or the season's cross table on the switch), the match card, the night's card, Run the night, the Tables card. A whole night was run on the page as whoever runs it, a player and signed out, at 420 and 1280 (`check.mjs competition-nights`) |
| P4 | A started league match's card › type or drag a score › Publish | *Claude's:* a director's score for a league match is the tournament's own record (`tbl_match_result_override`), a draft as it is typed and final on Publish; the standings count a published one as that many frames to each side. Publishing finishes the match, so no captain signs. `tdc_approve_card` stays the tournament's |
| P4 | The same card › W/O to a player, then Undo the walkover | *Claude's:* a walkover is a published score at the win condition to nothing (race to 5: 5–0; best of 5: 3–0) kept with the reason Walkover, and the standings count its frames as walkovers; the two buttons as the tournament page has them. Undo, and Clear result, also delete every frame played in the match (`tdc_reset_league_match` keeps its own record of what it cleared) |
| P4 | Run the night › Clear the schedule, with a published score on it | **Found 7 Dec, words fixed 8 Dec (the fix run; migration `20261208140502`):** the refusal said "signed by both captains" for a director's published score too. It now reads "One match is finished, so the schedule cannot be cleared or replaced. Clear that match's result first (open the match, then Clear result), or add, move or remove the matches still to play instead." Whether a played night should simply be kept when the rest is remade is still yours to say |
| P4 | Tables card › Tables in use; a match's Table row | *Claude's:* a league's tables are the season's own (Tables in use and Tables a match, kept with the schedule settings); Make the schedule gives each match its tables and one is changed by hand after. **Not built:** §5.7's "tables hand out as on a tournament" (the first free table as a match finishes); a league has no such rule today. A box shows its table only while it is being played, as your 5 Dec rule for the bracket |
| P4 | The night's card (a second tap on a night's square, or the heading over its matches) | *Claude's, where §5.6 says otherwise:* Date and time is a date box and a time box, not the month calendar; Add a match is two lists (Home, Away or nobody for a bye), not the add box, since a match needs two sides; the venue shows only where the season has more than one. A night's own Win condition and Discipline are kept on the night as the keys that differ from the season's, so a later change to the season's rules still reaches the night's other rules (the cure `competitions.md` §5 describes, here from the start); a match already being played keeps the rules it started with and the card says how many |
| P4 | Run the night | Make the schedule uses what P3 kept (Each pair meets, Matches a night, the dates, the night of the week, every week or two, skipped nights, the time) and the Tables card's two, through today's generator; again replaces it, asked first; Clear. Made on the night (Who's here, Pair them) is P5's |
| P4 | Drag a place onto another; drag a match onto another night's square | The 30 Nov swap, asked first only where a match is already started. *Claude's:* a match moved to a night goes to the end of it at that night's time; onto a night with nothing yet it becomes a new round; a signed match stays where it was played |
| P4 | The switch over a league's matches | *Claude's:* kept in the browser apart from a tournament's Rounds switch (a league opens on its night, a tournament on its bracket); the cross table has no points column (a league's points are its standings') |
| P4 | A bye, and a match not started › Remove from the schedule | *Claude's addition:* §5.3 lists no way to take one fixture off; the old Run the schedule had it, so the match card keeps it (asked first), and a bye's box opens its card for whoever runs it |
| P4 | Signed out, a season visible to the public | The strip shows and its line says how many matches; the matches say "Sign in to see who plays whom" (test 069's rule: no pairings to a stranger). The Confirmed list now names only those still in the league (P3's note; `in_league`, test 152) |
| P4 | A league link that is gone or not visible | P3's note: "There is no such league", "Sign in to see this league", "that is not a league's link". An old league address says league itself (`&k=league`); any other link asks `tdc_competition_kind` (`check.mjs competition-missing`) |
| P4 | `/competition/?new=league` (from `/leagues/new/`) | A blank league page; the name's first Save makes the league and its first season together. *Claude's reading of the League preset:* singles, the rules the blank page shows (a race to 5 at 8-Ball, as a new tournament's; the old page's team-of-five defaults wait for P5), players confirm themselves, the season named for the year, not public. Anybody signed in may since 14 Dec, three unfinished at once (only a venue's owner until then); a tile saved before the name asks for the name, as a tournament's |
| P8 | A league night, after midnight | *Claude's:* "tonight" runs to 06:00 the next morning (`NIGHT_ENDS` in `competition.js`), so a night that is still being played at 00:30 is still the chosen night on the league page, the TV and the my-match page. Before 8 Dec the page turned to the next night at midnight |

### 9.4 A team league, and the two other season formats

Locally: "Page check mainstream …" (`mainstream_season_id`), "… knockouts" and "… socials".

| Prompt | Look at | What is there |
|---|---|---|
| P5 | `/competition/?c=<a team league's season>` (locally: the seed's "Page check mainstream …", fours with two reserves; `mainstream_season_id` in `private-data/page-check/seed.json`) | Team leagues on the new page: the Confirmed list shows the teams (picture, name, its players grey under), then Waiting for a team; a tap on a team opens its screen, for anybody signed in. P4's warning is answered: teams, captains and joining a team are here, and a team league is made by naming a league, then Team size › X vs X. Checked as whoever runs it, a captain and signed out, at 420 and 1280 (`check.mjs competition-teams`) |
| P5 | The team's screen (a tap on a team) | The seats as squares, the rows in order (the first seats play, the rest say Reserve), dragged by the handle or moved with its arrow keys; a Captain switch and a cross on each row; the picture; the name; the add box, Asked to join first (Add, Decline), then Waiting for a team; Delete the team at the foot. *Claude's:* the order needed keeping, so two functions are new (`tdc_league_team_rosters`, `tdc_set_team_order`, on `tbl_members.seat`, which nothing wrote before). The order is the team's own: a night's lineup is still the captain's choice on the scorecard (P6). A captain has the same screen for their own team and reads another's; a player on no team gets Ask to join, or Take back my request |
| P5 | The view switch in a team league | *Claude's:* still three stops, named Entries · Individual · Team there (a singles league keeps Entries · Players · Standings); the Team table is the league's team columns, and its card the same columns builder on a team's values |
| P5 | A player's screen in a team league | The Captain section (their seat on their team as squares, "Reserve 1 of 2 · Breakers", the Captain switch; a tap on the seats opens the team), Move to a team (the teams with their room, or On no team), and Away and Suspend as P3 left them. A singles league shows none of these: the database still refuses Away and Suspend there, as you said to leave it |
| P5 | The Team size tile in a league | The league's own card: 1 vs 1 or X vs X, Players a side, Reserves as squares, the Lineups tree (Lineup cutoff, Frames in strict order) and Who meets whom on its own screen (tap two cells to swap), kept on the card's Save through today's functions and checks. **P1's question answered, *Claude's*:** the cutoff stays whole hours, so the chips are none, 1 h, 2 h and 1 day and the 30 min chip is gone; a cutoff kept as another number (3 hours, say) shows as a chip of its own, so opening the card never changes it. A league not made yet is asked for its name first |
| P5 | Who meets whom › tap two cells | **Found and fixed in the shared part:** the swap kept the table in a shape that lost which side of a frame was home (`parts/rule-tree.js`; `/sandbox/` draws the same part). It now goes through `TDCMatchDef`, which keeps each frame as home then away |
| P5 | The Format card in a league | The three season formats; Each pair meets and Matches a night show for Fixtures set in advance alone. **Nights are tournaments is refused for a team league**, in words on the card and by the database: a tournament's draw has no teams yet (`docs/systems/competition.md`, "Not on the live database yet") |
| P5 | Nights are tournaments: Run the night › A new night › Who's here › Make the night's draw | ***Claude's*, the largest choice of the chunk:** a night's draw is a tournament of its own, tied to the night, and opens on its own tournament page with "A league night's draw. Its places count in the league's table." and Back to the league over it. So its format, draw, scores, tables and TV page are the tournament page's own, with nothing copied. It is named "<League> · Night 3", not public, takes the league's rules with the night's own, the league's venues, the format of the night before (single elimination the first time), and those tapped as here as its confirmed players (changed from Run the night until a match is settled, on its own page after). **Not built:** the bracket drawn inside the league page under the strip; say if you want that instead |
| P5 | The league page, a tournament night chosen | The strip's line says the night's format, players and winner; under it a line with who finished where, opening the night's draw. For everybody; a stranger sees it where the season is public |
| P5 | Standings card › Points for finishing places; the table's Place pts | The podium at the card's head, kept by Save the points. *Claude's numbers:* 1st 10, 2nd 7, 3rd 5, 4th 3, the rest 1. Counted when the table is read, from the nights' draws, never stored. ***Claude's* rules, for your eye:** a night counts once its winner is known; a knockout with no third-place match makes both losing semi-finalists 3rd (nobody 4th); with one, its winner is 3rd and its loser 4th; double elimination, the loser of the losers' final is 3rd and of the round before 4th; a round robin or Swiss, the table's order once every match is finished; everybody else in the draw earns "the rest" |
| P5 | The table, the first time Nights are tournaments is chosen | *Claude's:* a column "Place pts" is added and ranked first, so the table orders by it (the column that was first loses its rank; change either on the Standings card). Three new values a column can use: Place points, Nights played, Nights won |
| P5 | A tournament night, once made | **Not built:** nothing on the league page removes a tournament night (delete the night's tournament from its own Status card; the night's square stays), and nothing sets whether a night counts in the table (the database keeps `counts_to_table` for a stage and the count honours it; it is on for every night) |
| P5 | Made on the night: Run the night › Who's here › Pair them | Faces to tap, everybody here until tapped off, the count over them. Pair them makes ordinary league matches on that night for those here; Pair them again another round; Start all. ***Claude's*:** who is here is **not kept in the database** (so no new table and `tdc_merge_players` is unchanged): it is kept in this browser for the night, and a second phone starts with everybody here. The pairing is the best of 120 shuffled tries, fewest repeat meetings over the season; with an odd number the one who has played most tonight (then this season) sits out, and the page says who; once everybody has met everybody a repeat is made and said. A new night is dated now |
| P5 | A league's empty draw | Says what its format makes of it: "Each night is a tournament with its own draw.", "No matches yet. Tap here to run the night." |
| P5 | The Format tile at phone width | "Nights are tournaments" is wider than the tile at 420, as "Single elimination" is on a tournament's: the tile hyphenates it where the browser has its hyphenation dictionary ("tourna-ments") and otherwise breaks it bare ("tourname/nts"); headless Chrome does either from run to run. Not changed: the words are §5.2's. Say if the tile should take a shorter name |
| P5 | Standings card › the podium, a number past 100 typed | **Found and fixed in the shared part:** the site's stepper pulled the number back to 100 and the podium kept the old one, so the box and what was saved differed. The podium now takes the number as shown |
| P5 | A night's tournament, its banner | It reads "Season name" and the tournament's own status, as any tournament with no series does; its link is not listed anywhere but the league's page |

### 9.5 On a TV, and my match: `/competition/tv/?c=`, `/competition/my-match/?c=`

Locally: `check.mjs competition-tv --widths 1778` and `competition-tv-league --widths 1778` keep pictures of each.

| Prompt | Look at | What is there |
|---|---|---|
| P8 | `/competition/tv/?c=<a tournament>` (Open the TV page on the QR card; `/tournaments/follow/` forwards) | The tournament TV is drawn from the page's own parts, your layout of 28 Nov to 2 Dec kept: the old draw page in a frame is gone, and `/tournaments/bracket/` is now only a forward. Once play is under way its QR opens the my-match page |
| P8 | `/competition/tv/?c=<a league season>` (`/leagues/follow/` forwards) | The same page for a league: the banner, the tiles and How to play on its side with **the night strip between them**, and on the cloth the chosen night's matches (never the season's cross table), in one to three columns sized to fill the screen; past that it scrolls by itself. *Claude's:* the strip takes a tap on a TV with a mouse (another night), and the page reloads itself at 06:01 so a TV left on shows the new night |
| P8 | The league TV › How to play | Your six steps of 30 Nov to 2 Dec for singles and for teams, the QR opening the my-match page. *Claude's:* a team league's third step reads "Open your team's scorecard", since the card is on the match page now |
| P8 | `/competition/my-match/?c=<id>` (`/tournaments/my-match/` and `/leagues/my-matches/` forward) | One page for both. A tournament: your open match opens at once; signed out or not on the draw, the draw on Rounds. A league: tonight's matches as My Matches' rows (a team night opens the scorecard), read again every 15 seconds; not in the league, the league's page; signed out, asked to sign in. With no id in the address it says so (`TDC (Error)`) |
| P8 | The league TV, live | A league's TV has the page's own feed, as a tournament's does: signed in, a score shows as it is entered; signed out (a TV usually is), the page reads again every half minute. The old follow page's "not live" question (STATUS 4fv) went with that page and is off the list |

### 9.6 A match, New Match and the team scorecard: `/match/`

Locally: `match_done_id`, `match_doubles_id`, `card_match_id` in the seed.

| Prompt | Look at | What is there |
|---|---|---|
| P1 | `/match/`, the lag asked | The pill above the yellow pill is the shared part now, so the page loads `parts.css` and `parts/common.js` for it (two more files on the match page; `common.js` no longer needs `poster-words.js` until a status is shown). Proved the same before and after: 14 pictures and the pill's 2,818 computed values each, as a player and a watcher, at 420 and 1280 (`check.mjs match-message`) |
| P6 | `/match/?m=<a match>` › ⋯ on the stage (locally: Player 01's match from `match-singles`, or `match_id` in `private-data/page-check/seed.json`) | **The More card is the pop-up card, and the settings panel under the stage is gone.** Four tiles, then When and Details as rows, Lag winner, then Walkover, Abandon frame, Change table, Pause and Share as they were. Anybody opens it; whoever may change the match's rules presses the tiles and When, everybody else sees them set (a player in a tournament match reads "The rules and the time are set by whoever runs this tournament."). ***Claude's*:** the fourth tile is **Officials** (the referee, kept at once, then Scores and approval on a screen with its Save), since a match has no format to choose; **Team size is shown and not pressed** (a match's sides are fixed once it is made); **Lag winner stays on More** as two choices kept at once, since it is not a rule; **Delete match stays** in the Scorecard fold |
| P6 | More › Win condition, Discipline | The competition's own cards, the same code and not a copy (`scripts/parts/rule-cards.js`, moved word for word out of the tournament page). Win condition holds Draws and Timing (the match clock, the shot clock); Discipline holds Breaks. Save keeps them **onto this match's own rules** as the panel did (`tdc_update_match_settings`), says what it re-worked ("Saved: 2 breaks re-worked.") and goes back to More. All 28 match settings have a card: 27 on these and Officials, the lag winner on More |
| P6 | More › When | The date card: the month calendar over the date and the time, kept on Save (`tdc_set_match_time`), both players told as before. *Claude's:* a day needs a time ("Choose the time too."); no day and no time clears it |
| P6 | More › Details; a finished match › Details | The match's facts laid as the competition's Details card lays an event's, for everybody: what it belongs to, when, where, whether it counts for ranking, the score, discipline, win condition, team size, frames played, who breaks, special wins, break & finishes, draws, the clocks, the average frame, the referee, scores and approval. It takes the place of the settings panel's top lines and of the finished match's "The match" fold |
| P6 | A live match, the pill over the yellow pill | **Every notice is on the message pill.** The notice under the stage and the words at its foot are gone (the notice is kept only for a match that cannot be opened: no id, not found, "Please sign in"). One thing at a time, in this order, ***Claude's*:** "Someone else has scored" with its button; an error, with OK; the lag question, the other message as its small line; whatever was just said, for 5 seconds; "Offline · n waiting"; "Watching this match", once, for 6 seconds. **"Live match…" is no longer said:** it gave a scorer nothing to act on. The pill asking the lag is the same before and after, picture for picture (`match-message`) |
| P6 | A finished match › Final score | **Squares:** a row a side, a square a frame in the order played, green the frames that side won, grey the ones it lost, an outline a frame nobody won; the name and the score under each row. *Claude's:* the two tables (who broke, how, the times) are kept under it in a fold, **Frame by frame, closed**, since squares cannot say a dry break or a frame's time. The stars, the score over time and the stats folds are as they were |
| P6 | The match's address | *Claude's:* `/match/?m=<id>` is what the site now writes, as `/competition/?c=` does; `?id=` still opens the same match, so every old link, notification and QR works |
| P6 | `/match/?new=1` (New Match in the menu; `/matches/new/` forwards) | **New Match is the match page before it starts:** your place and an empty one (a tap opens the add box; a tap on a result fills the place at once and the card goes away), the four tiles, When, and Start on the yellow pill, which waits for every place. Team size › 2 vs 2 gives two seats a side; a side's card then lists its players as ordered rows, dragged or moved by the handle's arrow keys, the cross taking one out (you cannot take yourself out). ***Claude's*:** nothing is in the database until Start, so leaving the page loses the choices, as the old form did; **the lag winner is not asked here** (the stage asks it on the first frame; the old form had it as a setting); sizes are 1 vs 1 and 2 vs 2 alone, as today's functions make; the venue is not asked, as before |
| P6 | New Match › Start, when the time or the referee is refused | **Found and fixed (STATUS §6, "New Match's second calls fail out of sight"):** the match exists by then, so the page still opens it, and the match page now says "the time was not saved" in red where the old form's line was lost in the move |
| P6 | `/match/?m=<a team match>` (locally `card_match_id`: Cue Tips v Pocket Aces; `/leagues/card/?m=` forwards) | **A team night's scorecard is on the match page.** The page's script reads the match, and for two teams hands the screen to the card (`TDCTeamCard.start`, the card's own code and its own rules: the blind exchange, reserves, reconciliation, signatures and `card_version` are untouched, proved by comparing every function: 81 the same, 8 redrawn, 4 new, 1 gone). Checked as both captains, the director, a player of the home team, a member of neither and signed out |
| P6 | The card, a lineup being set | Ordered rows: the handle (six dots) with the position as a square on it, the squares meter over the side (playing, reserves, free); a row dragged by its handle at once (a hold anywhere else on the row as before) or moved by the handle's arrow keys; the arrows pill is gone. **Lock is on a yellow pill at the foot of the screen**, with the message pill over it ("Lock when your order is right", "Hidden from the other side until both lineups are in."). ***Claude's*:** "the yellow pill" on this page is a pill fixed to the foot of the screen, since the card has no stage to hold one; the card keeps its own drag, since its rows are a table the site's ordered rows cannot hold |
| P6 | The card, the other side before both lock | **Face down:** its positions drawn as hatched squares, no name, even once it has locked ("Locked" in its line). The director, who sees both orders, sees both. *Claude's:* a face-down side opens on its Scorecard view, so the squares are what shows |
| P6 | The card, once both lock › the switches | Head to head / By session is one icon switch with the view's name under it. *Claude's:* each side's Scorecard · Stats pill became the same icon switch, so the page has one kind |
| P6 | The card › Sign | **Sign for home / Sign for away are on the yellow pill**, with "Sign when the card is right" and who is waited on over it; the pill goes once there is nothing to press. Dispute, Publish and the rest of the signatures' section are where they were |
| P6 | The card › This season; the changelog | Both folds, closed. *Claude's:* the league's tabs over the card are gone (the league is one page now; the banner's league name leads back to it) |
| P6 | The card: what §10 names and this chunk did not build | **Not built, for your word:** SC1 and SC10 (the card keeps its pool-table banner; no "match banner for teams" was drawn); SC4 (Now and next is as it was, not on the message pill); SC5 and SC6 (Your frames as they were); SC9 (a signed session's marks as they were); MT1 (the tournament strip over a match is as it was, for the same reason as SC1); MT10 (a frame in the history opens today's menu: tap the winner is P9). A player still cannot score their own team-night frame on the stage (STATUS §6) |
| P6 | The card's messages | **Fixed 8 Dec (the fix run):** what the card has to say is on the message pill over the yellow pill, at the foot of the screen wherever the card is scrolled to; it was a line at the card's foot, under every frame. A refusal or an error stays until OK, anything else goes after five seconds; with nothing to press the pill shows alone. On `/match/?m=`: pick a reserve the rules refuse, or see the Lock pill as the league director ("Lock when this order is right … You see both") |
| P6 | Found while looking, and fixed | New Match's ordered rows stacked the handle, the person and the cross on three lines at 420 (the wrong row class); the More card's Walkover boxes sat three across on a wide screen and clipped the names (one column at every width now); the card had lost its way back to the league with the league's tabs (the league's name over its banner is the link) |
| P8 | The strip over a match that names its league or tournament | Its link goes to `/competitions/` when the match has lost its competition, and to the competition's page otherwise. P8 did not redraw it (MT1 is in the row above) |
| P9 | A team match once both lock › a session; Now and next; Your frames (locally `card_match_id`) | **The L and W switches are gone: a frame is tap the winner** (§3.4). A tap on a picture says who won; the cue ball beside each player is the lag (*Claude's:* a win with no lag outlines the cue balls in dashed yellow, for whoever may enter it, where L glowed blue for everybody); B&F, rB&F and GB are chips under the winner's side, only the ones the league allows and that fit who won the lag; a tap on the winner again clears the frame. What each tap saves, who may enter it and what it does to the signatures is the switches' own code (`frameTapped`), untouched. The reserve's list is laid over the name, as it was over the seat |
| P9 | The same, a frame the other captain changed | Blue, as before, with the note under it. **The blue tick on the switch became a blue chip under the note**, "Accept the lag" or "Accept the result" (*Claude's*: the tick lived on the switch). It calls what the tick called |
| P9 | The same, a player's picture on a frame you may enter | *Claude's:* it no longer opens that player's profile, because the picture is what is tapped for the win. On a frame you may not enter, and everywhere else on the card, it opens the profile as before. Choosing "the name" on the constant swaps the two |
| P9 | `/match/?m=<a match>` › Frame history › any cell of a frame | **A frame opens on the pop-up card, and the menu under the cell is gone** (MT11). One card for the whole frame, whichever cell was tapped: tap the winner with who broke as the cue balls, the special wins that fit as chips, Abandoned a chip of its own; under it On the break (Dry, In, Scratch, Foul, None) and Back to the rule. Each tap is kept at once, as the menu's buttons were (`setCell`, untouched); the card stays up for a second correction. *Claude's:* no Save button; a second tap on the winner does not clear (a frame in the history has a winner or is abandoned; `clear: false` in `frameCardBody`, `scripts/match.js`) |
| P9 | The frame's card, a break & finish tapped on a frame with nothing potted on the break | **Found, and now said:** the page has always made such a frame a plain win without a word (the rule is right: a B&F needs a ball potted on the break). The card says "A break & finish needs a ball potted on the break: set On the break to In, then tap it again." The question "Frame 3 can no longer be a break & finish" is on the card too, with its two answers |
| P9 | A competition's match card › Lag (a tournament or a league night, before it is published) | The lag is a tap on a player's picture, where two buttons were. It can be changed to the other player, not cleared, as before. Not changed: `/sandbox/create/`'s own match card (made-up data) keeps its two buttons |
| P9 | The three-way switch (`tdc-tri`: `tdc-controls.js`, `status.css`, `design.css`) | **For UV:** no page uses it any more. Left in place; say if it should go |

### 9.7 My Matches: `/matches/`

Locally: Player 01 has a match in each state after `match-singles` has run.

| Prompt | Look at | What is there |
|---|---|---|
| P8 | `/matches/` | Each match is a row in its state's colour, the score large at its end, no badge (ui-list 19): grey not started, yellow being played, green finished, red abandoned or disputed. Under the name, what it belongs to (the league or tournament, or Social) and when. One read, `tdc_my_match_list` |
| P8 | My Matches › a row that waits on you | *Claude's:* yellow, with what is wanted said on it ("Confirm the score"); a match waiting on the other side is yellow and says "Waiting on them"; a disputed card is red whoever it waits on |
| P8 | My Matches › the filter | An icon switch of four stops (All, Leagues, Tournaments, Singles), the profile's own, kept in the browser. *Claude's:* Singles means a match that is in no league or tournament. New Match opens `/match/?new=1` |
| P8 | The match row as a part | *Claude's:* a new shared part (`TDCParts.matchRow`), on My Matches, the home page's live match and the my-match page; on `/sandbox/` as "Match row". The profile's own match rows keep their drawing (a row there opens in place and holds the frames), in the same colours |

### 9.8 Home and the shell (every page)

Locally: `check.mjs home`; the strips need a phone, or an account with a director's walk-in waiting.

| Prompt | Look at | What is there |
|---|---|---|
| P8 | `/`, the first screen, not in the installed app | Get the app is a message pill on the cloth: "Get the app", a smaller line, Install and Not now (§10 HM2). The glass card is gone. *Claude's:* Not now replaces the ✕ and hides it until the next visit, as the ✕ did; on a phone the pill is written once, on the cloth, not also under the bar |
| P8 | `/`, signed in with a match being played | Your live match is My Matches' row in Get the app's place, with its ✕ (§10 HM1) |
| P8 | `/`, signed in, scrolled down | You over your star in the person screen's look: the picture large with your rating on it, your name in the display face, your full name under it (§10 HM3). *Claude's:* the rating is counted from the star drawn under it, as the profile counts it |
| P8 | Any page on a phone: Get the app, and "League records found" | Both strips under the bar are message pills now (Install or the way through an in-app browser, with Not now; the records line with its buttons). A link that fails says so in red on the same pill |
| P8 | Any page, signed out where the page needs you | "You're not signed in" with Log In is a message pill |
| P8 | A profile › Compare / Profile | An icon switch of two stops, the shared part (§10 SN11); the two tab buttons in a sunken pill are gone. A profile's feed rows are in their state's colour, the strip gone |
| P8 | Tab pills and filter pills left as they are | **For UV:** the Orders page keeps New / Preparing / Ready as three buttons (each shows a count, and an icon switch shows one name at a time); the install page keeps its Layout choice (a help page's own); a follow row on your profile keeps its tick. Say if any should change (§10 SN11, SN14, PL3) |
| P8 | Status lines (§10 SN15) | *Claude's reading:* a card says what happened on its own status line, a page tells you something on a message pill, and the plain line under a page's head stays only where an error is said (`TDC (Error): …`). Nothing else was moved |
| P8 | Small links at a page's foot (§10 SN10, your item 5) | None left but the way out of a "nothing here" message, which item 5 allows (a venue's page, the poster) |
| P8 | `parts/common.js` and the message pill's styles on every page | *Claude's:* the shared parts' script is loaded by the layout now, and the pill's styles moved from `parts.css` to `design.css`, because the bar's pills show on every page. One more script (about 30 KB before compression) on pages that did not have it |

### 9.9 A player's profile and the Account card

Locally: Player 01 (`/players/?me`).

| Prompt | Look at | What is there |
|---|---|---|
| P7 | `/players/?p=<your own id>`, or `/players/?me` (locally: Player 01) | **Your profile is changed in place.** A tap on your picture opens the Picture card, on your names the Names card (display name, first name, surname), each kept on Save and the page read again; the verified mark and ⋯ open the Account card. As the page opens each of those is outlined once. Anybody else's profile opens nothing but Details. Checked as its owner, another player and signed out, at 420 and 1280 (`check.mjs profile`) |
| P7 | A profile › the hero's empty space | *Claude's:* About became a **Details card**, for everybody, as a tournament's banner opens its Details (PL10); on Compare the two Abouts stay one table (PL16, kept) |
| P7 | A profile › Form | Squares, oldest left: won filled in the player's colour, lost grey, a yellow line round a frame they broke. *Claude's:* a tap on a square says that frame under the row (won or lost, the break, who was across the table, the day), since a square alone says less than the old dots' tooltip did; on Compare each player's row sits under the other's (PL15) |
| P7 | A profile › the matches | The four filter buttons are one switch of four stops (All, Leagues, Tournaments, Singles), the tournament page's view switch made shared (`TDCParts.stops`); a row's name is in its state's colour, no strip and no badge (ui-list 19). A league is a small banner (shield, name, team and role, season and venues, the star at its end; the edge green while they play, grey while away), and one banner with one star for a league you both play in |
| P7 | A profile › Find a player; Compare someone else | Both are the add box (`TDCParts.addBox`, the tournament page's search made shared). *Claude's:* **Compare's two heads are left as you pinned them** (PL11 says "kept, person screen look"; the heads are your 5 Nov layout, so nothing was redrawn there) |
| P7 | Your own profile, with a director's walk-in waiting or an earlier record under your email | **Asked on the message pill** under your hero: "Is this you?" with Yes and Not me; "We found your earlier record" with Link it. *Claude's:* one question at a time, the director's first; Yes and Link it run the walk-in merge, so the page loads again (your player id is the walk-in's from then). Same functions as the old Account page |
| P7 | The profile menu › your banner (any page); `/accounts/profile/` | **The Account card**: a pop-up card over whatever page you are on, a row a screen: Sign-in and email, Password, Where you're signed in (a row a device, a cross signs it out), Notifications, ID (the document as choice buttons, a passport's country by search), Credits and orders, Redeem a code. Every screen is the old page's section with its reads and writes unchanged. The old address forwards to your profile with the card open, on the screen its `#` named (`#notifications`). *Claude's:* definitions keep on Save, switches, sign-outs and a redeemed code at once; the card's own code is fetched the first time it opens on a page that does not load the parts, so no other page pays for it. Sign in with your phone and Allow this device? were cards already and are as they were (AC2, AC4) |

### 9.10 A venue: `/venues/?v=<id>`

Locally: The Dive Club as the director, its admin (`venue_id` in the seed).

| Prompt | Look at | What is there |
|---|---|---|
| P7 | `/venues/?v=<a venue you manage>` (locally: The Dive Club as the director, its admin; `venue_id` in `private-data/page-check/seed.json`) | **A venue is changed in place** and the Venue Settings tab is gone: the names open Where (name, area, address), the picture its card, each contact icon its own card (the number or link, and Call or Open where one is set; an icon with nothing set is faint and shows to whoever manages the venue alone), each day of the week its hour bar, the two notes their cards. Checked as its admin, a player and signed out, at 420 and 1280 (`check.mjs venue`). *Claude's:* the banner's facts are Address and Who runs it, and its empty space opens a Details card for everybody |
| P7 | A venue › Hours | The week strip, Monday first, today's day green; a tap on a day opens that day's hour bar, kept on Save. **P1's question (hours before noon), answered by the prompt's default and recorded as *Claude's*:** a stretch belongs to the day it opens, and the bar is a ring from noon round to noon, so a morning opening is drawn at that day's bar's far end (10:00 to 02:00 fills from 10:00 to the right end and from the left end to 02:00). *Claude's:* a time kept off the half-hour (09:15) is rounded down when that day's card is saved, and only then; a day not opened keeps its exact times |
| P7 | A venue › Tables | A row of the small table outlines, each with its number, and a + after them; *Claude's:* a tap on the last table takes it off (nothing asked: the + puts it back), and both are kept at once (a count is a list, not a definition). For everybody else the outlines alone |
| P7 | A venue › who works there | **Not built: there is no `tdc_` writer for a venue's staff**, so "Who runs it" is read only and nobody is added or removed on the page. It needs a function and your word on who may (the owner alone, or admins too) |
| P7 | A venue › its leagues, tournaments and Affiliate Clubs | Small banners (VN3, VN4), the shared part (`TDCParts.smallBanner`), as on a profile |

### 9.11 The shop and credits

Locally: `--as venue-owner`.

| Prompt | Look at | What is there |
|---|---|---|
| P7 | `/shop/` as a venue's owner or admin (locally: `--as venue-owner`) | **The shop is edited on the shop.** Every category shows, an empty one too ("No products yet"), with how many of its products are not in the shop; a dashed + card adds a category; a category's handle (six dots) drags it into order, or its arrow keys move it. A category's list gains an Owner section (Name, Add a product, Delete this category, asked first); a product's card gains one (Details: name, price, category, collected or made at the bar; Picture; In the shop). `/staff/products/` forwards. Everybody else sees the shop as before (checked as plain staff, a player and signed out). *Claude's:* **In the shop is kept at once** (a switch); a product out of the shop stays on its category's list for the owner, marked "Not in the shop"; a new product is in the shop at once and opens in the list. The categories' drag is the grid's own (the shared ordered rows are a column) |
| P7 | The shop › a product | **Not built: a product cannot be deleted** (there is no function today and none was added); it is taken out of the shop. The same as before |
| P7 | Add credits › Pricing (owners and admins of the chosen venue) | **Pricing is on the Add credits card.** A Pricing button under the amount opens a fourth screen: Rand per credit; the discount steps as ticks on the card's own slider, each dragged along it (or moved with the arrow keys, a step at a time), with a row a step under it ("From 520 credits", its percent, a cross) and Add a discount step; then Fewest, Most and In steps of. One Save (`tdc_set_credit_prices`, the same function and the same refusals in the database's words, e.g. a step the range does not divide by); the card then reads the prices again and goes back to the amount, and the shop redraws. *Claude's:* the slider's range is on the same screen, since the pricing half of `/staff/credits/` is gone and nothing else would set it. **No new money rule**: who may is the database's own check (owner or admin), and a plain staff member, a player and somebody signed out see no Pricing button (checked) |

### 9.12 Staff: `/staff/`

Locally: `--as venue-owner`, `--as staff`.

| Prompt | Look at | What is there |
|---|---|---|
| P7 | `/staff/` (locally: `--as venue-owner`, `--as staff`) | **Scan or search, both landing on the person's card.** Scan reads a player's QR (their profile link or their short code); the search finds by name. The card: the picture and name, then the Staff section's rows: Verify ID, Add or remove credits, Redeem a code, Link, Their orders, each sliding to its screen and back to the person with what happened said on the card. `/staff/?p=<player id>` opens it directly. Verify, Walk-in, Link, Credits and Codes forward here (`/staff/verify/?player=` to that player's card, `/staff/walk-in/` to the New walk-in card, `/staff/codes/` to the codes card). The tiles left: Orders, Top-ups, Redeem Codes, and for owners and admins Verifications, Shop, Credit prices (opens the Add credits card), then Board, Points, Titles |
| P7 | The person's card › Add or remove credits | For an owner or admin: Add or Remove, the number, a reason (refused without one), Save; the new balance on the card and in the row. **A plain staff member sees the balance and the row opens nothing**, as the database has it (`tdc_staff_adjust_credits` is an owner's or admin's). *Claude's:* a guest has no credits and no redeem row (their host pays, as today); one idempotency key a screen, so a lost answer tried again cannot adjust twice; no rating badge on the staff's head (the card reads no rating) |
| P7 | The person's card › Verify ID; Redeem a code | Verify: the document as choice buttons, the number typed from the document in hand, a passport's country by search; a wrong number is refused in the database's words and the card stays. Redeem: the code, Save; the credits and the new balance said on the card. A used or voided code is refused in words |
| P7 | The person's card › Link | *Claude's:* it works from either record: from a walk-in it reads "Link to an account" and searches accounts; from an account "Link a walk-in record" and searches walk-ins and guests. Save shows once the other record is picked, with a line saying which record joins which and that it cannot be undone here. The card then turns to the one record that is left. Same function and refusals (not your own account) |
| P7 | The person's card › Their orders | **Open orders at this venue only** (placed, being made, ready), each opening its card on the Orders page. **Not built: their collected and cancelled orders.** No staff read of a player's past orders exists, and adding one is a new read of money records, so it is left for your word |
| P7 | `/staff/` › type a name nobody has | **A new walk-in is the search's own offer**: "Add “name” as a walk-in" under the results opens the New walk-in card with the name in (Walk-in or Guest and whose guest, the names, the document or None, phone, email); Save makes them and turns to their card, saying to verify their ID now |
| P7 | `/staff/` › Redeem Codes | Generated on a card (credits each, how many, a note, days to expiry); the new codes listed once with Print this list. An owner or admin has Void a code on a second screen. *Claude's:* printing goes through a print-only block on the page, since a pop-up card prints one screen of itself at most |
| P7 | `/staff/top-ups/` | Still a page: the waiting requests are rows; a row opens its card (the player, the credits, what to charge, the code, when it was asked), Cash or Card as choice buttons, then Confirm payment. *Claude's:* Confirm payment is the card's own button, not Save, since it takes money and names the amount ("Confirm payment · R50"). Find by code and Scan are as they were |
| P7 | `/staff/verifications/` | Rows with an **Active only** switch (on as the page opens); a row opens its card, and an active one has a reason box and Revoke (refused without a reason). Owners and admins only, as the database has it; a plain staff member is told so |
| P7 | `/staff/orders/` | Nothing to see: it was already the queue as rows opening the order card, with Scan (ST2, ST3) |
| P7 | Every money write, in the credit ledger | Read back from `tbl_credit_ledger` on the local copy after the checks, as the prompt asks: the owner's +25 and −25 (each `adjustment` with its reason and the owner as who made it), a redeemed code (+30, `code`) by the owner and by the plain staff member, a confirmed top-up each (+50, `top_up`, tied to its request), and the pricing saved and put back (`tbl_credit_prices`). Balances on the cards matched the ledger's sums. No write reached the ledger that a check did not make |
| P7 | Found while looking, and fixed | After a walk-in is linked to an account the person's card read the record that had just been removed and said the player could not be found: the database keeps the walk-in's row, so the card now turns to the id the function answers with. Seen on the first run of the staff check, before anything was handed back |

### 9.13 The sandbox: `/sandbox/`, `/sandbox/kept/`, `/sandbox/outstanding/`

Made-up data; nothing on these pages is kept or wired.

| Prompt | Look at | What is there |
|---|---|---|
| P1 | `/sandbox/`, under the bracket: twelve cards, one a part (a tree each for the four trees) | Everything P1 made, with made-up data; each card's last line says what a tap would tell its page. Nothing on it is kept or wired |
| P1 | Squares as a picker › type a number past the bounds, then leave the box | *Claude's:* the number goes back to what it was, not to the nearest allowed; the reason stays on the card's line until the next good change. The box is the site's stepper, so its arrows go at the bounds |
| P1 | Squares as a picker › tap a faded square, then drag onto one | *Claude's:* a tap on a square that cannot be reached changes nothing and says why; a drag onto one stops at the most there is and says why when the finger lifts |
| P1 | Squares as a picker › the bubble | *Claude's:* higher over a finger than over a mouse's pointer, so a thumb does not cover it; it stays 0.7 s after the finger lifts (`BUBBLE_STAYS`, `parts/squares.js`) |
| P1 | Squares as a picker › Publish, and Free play | *Claude's:* a published loser's squares grey filled (a lost frame in Form the same); a level published match both green; timed with no target counts as free play; past 64 the row stops growing and the box carries on |
| P1 | Squares as a picker › W/O | *Claude's:* a chip by each name, green when the walkover is theirs, tapped again to undo; the rows fade while a walkover stands. What a walkover writes is the page's |
| P1 | Squares as a meter › Places, 96 | §7 item 6 as built: one thin bar, each state its share; the number is `MOST` in `parts/squares.js` |
| P1 | Night strip | *Claude's:* the chosen night's date in words under the row (a square does not say its date); thirteen nights wrap to two rows on a phone |
| P1 | Range calendar › tap about | *Claude's:* the first tap is the first night, the second the last; after that a tap before the first or after the last moves that end, a tap on a night skips it, a tap on any other day between does nothing, and the two date fields move either end anywhere. The night of the week starts as the first night's. A skipped night that stops being a night (another day of the week) is let go |
| P1 | Hour bar › Add a second stretch | *Claude's:* the one stretch is split in two with an hour between, its inner handles then dragged apart; removing the second joins them again |
| P1 | Hour bar: hours before noon | **For UV:** the bar runs noon to noon, so a morning (09:00 to 12:00) sits at the bar's far end, as the next morning. A venue that opens before noon needs your word on which day's bar its morning belongs to, before P7 wires the venue's hours. **Built by P7 on the prompt's default** (the row "A venue › Hours" below) |
| P1 | Rule tree: Breaks, Timing, Approval, Lineups | *Claude's:* a tree of more than two levels is drawn top card, then a wide card holding the choice, then the row, so the lines into the row leave the wide card (Who breaks next sits between Record who breaks and B&F, rB&F, GB). The Timing tree holds the match clock's minutes on its top card. The Lineups tree's top is the team size, not pressed |
| P1 | Rule tree: Approval › the dispute window | *Claude's:* chips of 1h, 12h, 24h, 48h and 7 days. A window kept as another number (it is any whole number of hours up to 336) shows as a chip of its own on the tournament page (the row "Co-ordinators card › Scores and approval" above) |
| P1 | Person screen | *Claude's:* the Captain's section shows the team's seats as squares with this player's yellow; the Staff tools are rows that open their card, what each holds now in grey; the Director's league rows (Away until, Move to a team) the same. Controls are drawn, not wired |
| P1 | Message pill | *Claude's:* `TDCParts.message(where, …)` takes the pill's own element, placed by its page; a hidden pill keeps its room in the page's flow (under a banner, with nothing to say, it closes up: the row "Details › Notes" above) |
| P1 | The trees and the podium on `/sandbox/` are on the page, not in a pop-up card | Found: on a page's own card a stepper's arrows are wider (`design.css`, `.tdc-card … button.tdc-chevron`) and pushed the number out of a narrow card; `parts.css` now holds them as a pop-up card does. Nothing on a live page changed |
| P2 | `/sandbox/`, the Message pill card | **Found and fixed in the shared part:** on a page's own card the pill's lines took a paragraph's gap under them (`forms.css`), which opened the pill up; the sandbox's pill is tighter now, as the match page's always was |
| P7 | The hour bar, a handle dragged onto or past the other (`/sandbox/` › Hour bar; a venue's day) | *Claude's*, and a change to P1's part: the bar is a ring now, so a handle is no longer held half an hour from the other. The opening dragged past the closing is that day's morning (14:00 to 02:00 becomes 10:00 to 02:00); a handle put exactly on the other makes the day whole (12:00 to 12:00, open all 24 hours); the closing is still held at the bar's far end (noon). Two stretches may not touch or cross. `sandbox-parts` checks the ring in place of the old hold |
| P8 | `/sandbox/outstanding/` | **Emptied (§10).** Of its 164 sets, 116 came off (built into the product, or gone with the old pages), 32 moved to `/sandbox/kept/`, and **16 stay**, each still to be designed or built: SC7, SC8 and MT11 (tap the winner, P9); ST14 to ST18 (the owner's title and points tools, "later"); SC1, SC4, SC5, SC6, SC9, SC10, MT1 and MT10 (what P6 left for your word: the row "The card: what §10 names and this chunk did not build" above) |
| P8 | `/sandbox/kept/` (linked at the foot of `/sandbox/`) | The 32 sets §10 marks "new look only": what each does stays, drawn as it is on its own page, no page card. *Claude's:* a page of their own and not the main sandbox page, because each is drawn with its own page's stylesheet (the match page's, the shop's, the install page's), which would restyle the create page's parts beside them. Say if you want them on `/sandbox/` itself |
| P8 | `/sandbox/` › Match row; the two banners at its foot | P8's new part with a row in each state, and the way to the kept parts and the outstanding page |
| P9 | `/sandbox/` › Tap the winner | **For UV: choose its look.** Three rows of chips (what is tapped, the special wins, clearing) redraw the three examples under them: a frame with a lag and special wins, a lag on its own, and a frame as somebody who may not change it sees it. The chips marked "live" are what the pages draw now. Tell me the three you want and the constant is changed in one line (`TDCWinner.LOOK`, `scripts/parts/winner.js`); *Claude's* default is the picture in a ring, chips under the frame, tap again to clear |
| P9 | `/sandbox/outstanding/` | SC7, SC8 and MT11 came off: **13 stay** (ST14 to ST18, "later"; SC1, SC4, SC5, SC6, SC9, SC10, MT1 and MT10, for your word). SC4 and SC5 show frames, so their rows are drawn as the new part there |

### 9.14 The old addresses and the old pages' code

| Prompt | Look at | What is there |
|---|---|---|
| P4 | `/leagues/season/`, `/leagues/fixtures/`, `/leagues/manage/`, `/leagues/settings/`, `/leagues/new/` | Each is now a small page that forwards with the season's id (`check.mjs leagues-forward`, as the director, a venue's owner, a player and signed out). *Claude's:* the tab and `&team=` are dropped; `/leagues/new/?l=<league>` (a further season) goes to the list, since New season is on the Season name card. Since P8 the links around the site (the menu, the footer, the lists, the profile, the venue page, the match page) point straight at the new pages |
| P8 | Every other old address | Each is a small page that forwards and keeps the id: `/leagues/` and `/tournaments/` to `/competitions/`; `/leagues/follow/` and `/tournaments/follow/` to the TV page; `/leagues/my-matches/` and `/tournaments/my-match/` to the my-match page; `/tournaments/bracket/` and `/tournaments/manage/` to the tournament's page; `/leagues/card/?m=` and `/matches/new/` to the match page (P6); `/accounts/profile/` and the six old staff pages (P7). **Not changed:** a notification written by the database still carries an old address and goes through the forward (one more page load); changing them means patching the functions that write them, so it waits for your word. The poster (`/tournaments/poster/`) is as it was, its tab bar's links forwarding |
| P8 | The old pages' code | **Deleted** (git history keeps it): 24 scripts no page loads (`league-season.js`, `league-fixtures.js`, `league-standings.js`, `league-standings-edit.js`, `league-manage.js`, `league-settings.js`, `league-new.js`, `league-nav.js`, `league-follow.js`, `league-my-matches.js`, `leagues.js`, `team-ask.js`, `short-code-field.js`, `tournaments.js`, `tournament-bracket.js`, `tournament-follow.js`, `tournament-manage.js`, `tournament-settings.js`, `tournament-new.js`, `tournament-my-match.js`, `tournament-history.js`, `tournament-next.js`, `tournament-rules.js`, `tournament-poster-settings.js`, `tournament-table.js`, `tournament-table-settings.js`), their 13 includes, five stylesheets (`bracket.css`, `follow.css`, `my-matches.css`, `staff-credits.css`, `staff-products.css`), the old My Matches list's and the old New Match form's rules in `forms.css` and `design.css`, the venue rules kept in `sandbox.css` for the outstanding page, and `staff-common.js`'s `getPlayer`. **Left:** `sandbox.js` (the palette editor of before 4 Dec, loaded by no page; not this run's), and the team scorecard's old styles in `league.css` and `match.css`, which the sets that stay on the outstanding page still draw with |

### 9.15 The database

**Waiting for you to push, in this order: `20261207154642_league_teams_and_night_formats`, then `20261208064541_competitions_list`.** Production holds everything before them (its migration list read on 8 Dec). Push both before this work reaches `main`: the pages call their functions.

| Prompt | Look at | What is there |
|---|---|---|
| P2 | `private.tdc_check_match_rules` | Checked: it accepts every key and value the three cards offer, so no migration. Test `150` holds it (each value saved as the page saves it and read back, every other key left alone, an unknown value refused in words, a match made afterwards plays them and one not yet played takes them) |
| P3 | Migration `20261207110424_competition_view_league_seasons.sql` | **Pushed** (on production, 8 Dec). *Claude's:* a league season's answer is built by its own private function (`private.tdc_league_season_view`), branched at the top of `tdc_competition_view`, with test 069's rule for who sees what; the season's players and standings come through the league's own reads, not the tournament's. Test `151` (66 assertions) |
| P4 | Migration `20261207140411_league_nights.sql` | **Pushed** (on production, 8 Dec). The nights in the season's read, `tdc_league_draw`, a director's score for a league match, a night's own rules, Make the schedule, the night's date, venue, Start all and Remove, a new league with its season, and which words a missing link uses. Test `152` (52 assertions); the whole suite passes (140 files, 2,919 tests) |
| P4 | Test `069` (what a stranger may read) | **Two openings, *Claude's*, for your eye:** a stranger may call `tdc_competition_kind` (it answers league, tournament or nothing for an id, and nothing else), and the public standings give each player `in_league` (true or false). Both were added to 069's exact lists |
| P5 | Migration `20261207154642_league_teams_and_night_formats.sql` | **Waiting for you to push** (the page calls its functions). One column (`tbl_competitions.night_stage_id`), no new table, eight new functions and five patched from their latest text (`private.tdc_schedule_problem`, `tdc_set_league_season_schedule`, `private.tdc_settle_league_nights`, `private.tdc_standing_vars`, `tdc_league_standings`). Test `153` (60 assertions); the whole suite passes on a fresh database (141 files, 2,979 tests). Test `151` now refuses a made-up format where it refused Made on the night |
| P5 | Test `069` (what a stranger may read) | **One opening, *Claude's*, for your eye:** a stranger may call `tdc_league_night_draws`. It answers only for a season visible to the public, and gives what that season's public table already gives (the players' names) with each night's format, how many played and who finished where; no player ids. Added to 069's exact list. The night's own tournament is not public, so a stranger who taps the line is asked to sign in |
| P8 | Migration `20261208064541_competitions_list.sql` | **Waiting for you to push.** Two new reads and nothing else: `tdc_competitions_list` (the one list) and `tdc_my_match_list` (My Matches' rows with what each match belongs to; it calls `tdc_my_matches`, so which matches are yours is still decided in one place). No table, no column, no function changed; signed-in accounts only. Test `154` (31 assertions); the whole suite passes on a clean reset (142 files, 3,010 tests) |

### 9.16 How it was checked, and what was not done

| Prompt | Look at | What is there |
|---|---|---|
| P8 | The full sweep (P8) | `check.mjs sweep`: 66 addresses, every page the site has and every old address, opened at 420 and 1280 as a venue's owner who runs nothing, The Dive Club's owner, the director, a staff member, a captain (Player 01), a player (Player 02) and signed out: 14 runs. No console error and no `TDC (Error)` but what a page says on purpose (the my-match page opened with no id; the titles page to anybody but The Dive Club's owner). Nothing scrolls sideways. **The owner's board (`/staff/board/`) was 45px too wide on a phone**, from a drop-down's list at its right edge: **fixed 8 Dec (the fix run)** in the shared drop-down (a list that would pass the screen's right edge is as wide as the room there is, its words wrapping, shut or open), and the sweep measures the board again |
| P8 | The page checks | All 41 pass on the finished code, each at 420 and 1280 (the two TV checks at 1778) as the visitors it names. Three were put right on the way: the outstanding page's had run on a site built before a set came off; the match page's message check looked at the pill half way through its fade; the staff check wants a database seeded once. New in P8: `competitions`, `matches`, `home`, `competition-my-match`, `competition-tv-league`, `sandbox-kept`, `sweep`; `sandbox-outstanding-stage` is now `sandbox-kept-stage`; `tournament-tv` (the old frame) is gone. What each check covers, the visitors (`director`, `owner`, `venue-owner`, `staff`, `player`, `player<N>`, `signed-out`) and the seed are in `docs/systems/tests.md`. The staff check changes ids: seed again before a check that needs Players 13 to 16 by id |
| P8 | Before and after, each chunk | P1 to P7 each compared the pages they did not mean to change with the commit before, with less motion on: the same but for noise (a moving logo, a QR that is new on every load, one hyphenated word), and each difference was run down before hand-back. P8 changed shared code on purpose (the pill's styles, the shared script on every page), so it was checked by the sweep and every page check instead |
| P6 | The tournament and league pages | Nothing of theirs was redrawn: three cards' code moved to `parts/rule-cards.js` and the ordered rows' drag to `parts/fields.js`. The tiles' style now also holds inside a pop-up card (one selector added in `parts.css`) |
| P7 | The shared parts, and the pages P1 to P6 built | Made shared in this chunk, not copied: the add box, the switch of several stops, the small banner, facts, a row that opens (`TDCParts`, `parts/common.js`), the picture screen and a card's writer (`TDCCard.picture`, `writer`, `call`), the hour bar as a ring (`TDCTime`), the person screen's head and Staff section taking what its page leaves out (`TDCPerson`). The tournament page's Picture card now uses the shared screen. The earlier checks were run again at 420 and 1280 afterwards (see the checks row) |
| P8 | The pool-table banner at 1280 (was STATUS §1a TP1) | **Fixed 8 Dec (the fix run):** the banner was laid out while its window had no room (a picture of one element, a window dragged shut), a division of nothing by nothing that left NaN in the table's size and logged thousands of errors. It now waits for a size and lays itself out when it has one (`sport-icons.js`, `parts/banner.js`). No check allows the error any more; `sandbox-index` shuts the window to 1 by 1 and opens it again |
| P3 | The page checks on this Windows laptop | **Found and fixed in the tools:** they ran on the Mac only. `tools/page-check/lib.mjs` now starts `npx` and finds Chrome on Windows, serves a built site given with either slash, and clears Chrome's throwaway profile; `check.mjs` sets the browser to South African English, so dates read "14 Dec" on both machines. Eight empty `tdc-page-check-*` folders from before the fix are left in this laptop's Temp folder (I may not delete outside the repo) |
| P8 | WebKit | **Done 8 Dec (the fix run), on this laptop:** the page checks run in WebKit, an iPhone's engine (`check.mjs <page> --engine webkit`; `tests.md`, "In WebKit"), at 420 as a phone. 19 of the 23 checks that only read pass and their pictures were looked at, with nothing found broken only in WebKit; the four that fail are not the site's (`sandbox-kept` on the tool's picture limit, since fixed; `matches`, which fails in Chrome too on fixtures other checks added; the two TV checks, which are not phone pages). The sweep, every page as all seven visitors, found no error of the site's and nothing scrolling sideways. Two things it first listed are the test browser's and are no longer counted as failures: the wake lock refused on the TV page (listed as expected in WebKit, `check.mjs`), and a ResizeObserver's "loop completed" notice on the poster, which Chrome's DevTools does not raise as an exception either (`webkit.mjs`). The stories that write were still to run (STATUS §6). It is the engine and not the phone: the feel of a touch, the notch and home bar and the installed app are still for your own check |
| P9 | Tap the winner (§3.4), how it was checked | `npm run check`; the database reset and its 3,010 tests (no migration); on the local copy at 420 and 1280: `sandbox-parts` (the live look and each variant), `match-team-night` (a session scored by both captains, a special win set and cleared, a change accepted), `match-singles` (a frame corrected from the history), `competition-nights` and `competition-run` (the lag on a match card), `sandbox-outstanding`, and `match-doubles`, `match-look`, `match-message`, `competition-look`, `sandbox-index` for what shares their code |
| P9 | `/match/` and a team match, before and after (`tests.md`, "Before and after") | **A singles match is as it was:** `match-look`'s 18 pictures the same but one stray pixel on the stage at 420, `match-message`'s 14 pictures and the pill's 2,818 computed values the same (the frame history's menu is not in those pictures; it only shows once a cell is tapped). **A team match:** the lineups being set, the locked lineup with the other side face down and the signed-out page are the same picture at both widths (11 pictures); every picture that shows the frames differs, on purpose: the rows are the new part (the card about 10px a frame taller) and the story now ends 7 : 2 where it ended 9 : 0 |
| P9 | The page checks themselves | **Found and fixed in the tools:** a check that lists a visitor twice (the team night's two captains take turns) wrote the second turn's pictures over the first's; the second turn's are now named `<visitor>-2-…`. The team night's check pressed a row it had found before a wait, which the card had redrawn meanwhile (nothing a finger can do); it finds the row again now. `seed.mjs` takes fixed names for a before and after (`PAGE_CHECK_STAMP`), and its card league has the three special wins on |
| P9 | A save's dots on a team frame | *Claude's:* the part hands the page the control that was pressed, and the scorecard serves the save's dots on it at once (`frameTapped`'s `used`), where the site otherwise finds the pressed button a moment later. So they do not depend on the row outliving the card's re-read |
| P9 | WebKit | **Not done in P9** (the checks run in WebKit since the fix run, 8 Dec: the P8 row above): headless Chrome only, dark theme, plus each sandbox card in the light theme. Tap the winner is a touch part: a hold (one of the variants) and the tap on a picture are the first things to try on the phone |

---

## 10. Coverage: the 164 sets on `/sandbox/outstanding/`

"New look only": what it does stays; it moves to the new design (no page card, hard shadows, no glow) and onto `/sandbox/`. "done": the tournament page already replaced it; P8 takes it off the outstanding page.

**What P8 did with them (8 Dec):** 116 sets came off (built into the product by P2 to P8, or gone with the old pages), the 32 marked "New look only" stand on `/sandbox/kept/` drawn as they are, and 16 stay on `/sandbox/outstanding/`: SC7, SC8 and MT11 (P9), ST14 to ST18 ("later"), and SC1, SC4, SC5, SC6, SC9, SC10, MT1 and MT10, which P6 left for UV's word (§9.6). P9 took SC7, SC8 and MT11 off (tap the winner), so 13 stay. The table below is the record of what each became, and is not kept up after the run.

**Leagues**

| Set | Today | Becomes | Prompt |
|---|---|---|---|
| LG1 | League card on Leagues | A small banner on /competitions/ | P8 |
| LG3 | League tiles in the search | Small banners; racks as filters | P8 |
| LG4 | Join this league card | The entry button | P3 |
| LG5 | Standings board | The standings part: focus, compact, state colours | P3 |
| LG6 | Team standings, one team opened | Team stop on the view switch; a team's players by focus | P5 |
| LG7 | Join or enter button | The entry button | P3 |
| LG8 | Notes from whoever runs it | Message pill under the banner; written on Details | P3 |
| LG10 | Team cards that fold | The Players view: team rows | P5 |
| LG11 | Your place in My Season | The entry button's line; your row in focus | P3 |
| LG12 | Asked to join and Waiting for a team | Team screen's add box; a Waiting group; seats as squares | P5 |
| LG13 | My season so far | Your row in focus; your star on the person screen | P3 |
| LG14 | Nights on a calendar | Night strip; the Season dates card | P4 |
| LG15 | The league in numbers | Details card | P3 |
| LG16 | League rules document | Details › Rules screen | P3 |
| LG17 | League tab bar with your live match | Gone: one page | P3 |
| LG18 | Manage menu on the tab bar | Gone | P3 |
| LG19 | Your matches tonight | One my-match page for both | P8 |
| LG20 | League follow page on a TV | One follow page; night strip on its side | P8 |

**Running a league**

| Set | Today | Becomes | Prompt |
|---|---|---|---|
| LA1 | The nights as dates | Night strip | P4 |
| LA2 | A night's fixtures, as a player sees them | Rounds view of the night | P4 |
| LA3 | The session line | Kept (yours, 30 Nov), in the Rounds view | P4 |
| LA4 | The fixtures filters | Focus, Active only, night strip | P4 |
| LA5 | The rounds in All fixtures | Night strip; cross table view | P4 |
| LA6 | Night heading with Start all, Move all, Remove all | The night's card | P4 |
| LA7 | A fixture on the director's schedule | Match card: squares, Table row; drag to swap or move | P4 |
| LA8 | A night's heading in All fixtures | Night strip | P4 |
| LA9 | Ready to begin? | Status card | P3 |
| LA10 | The short link | Code under the QR | P3 |
| LA11 | Who meets whom: the rotation table | Team size card › grid screen, tap two to swap | P5 |
| LA12 | The standings columns | Standings card (as live) | P3 |
| LA13 | Building a new column's equation | Standings card (as live) | P3 |

**The team scorecard**

| Set | Today | Becomes | Prompt |
|---|---|---|---|
| SC1 | The two teams on the pool table | The match page's banner for teams | P6 |
| SC2 | Lineup tables, one being set | Ordered rows; positions as squares; Lock on the yellow pill | P6 |
| SC3 | This season: the two teams compared | A fold under the stage | P6 |
| SC4 | Now and next | The message pill; now-playing rows | P6 |
| SC5 | Your frames while played | Your frames in focus | P6 |
| SC6 | Your frames once signed | Your frames in focus | P6 |
| SC7 | Session rows with L and W switches | Tap the winner | P9 |
| SC8 | The L and W switches with letters | Tap the winner + chips | P9 |
| SC9 | A signed session's marks | Squares per player | P6 |
| SC10 | The result's head | The match banner | P6 |
| SC12 | Head to head | A view on the icon switch | P6 |
| SC13 | By session | A view on the icon switch | P6 |
| SC14 | Final score, signatures, buttons | Sign and submit on the yellow pill | P6 |
| SC15 | The changelog | A fold, closed | P6 |

**Tournaments**

| Set | Today | Becomes | Prompt |
|---|---|---|---|
| TN4 | How it is played, round by round | Details card | done (P8 takes it off the page) |
| TN5 | The draw on the poster | The page's bracket | done (P8 takes it off the page) |
| TN7 | The draw has moved on | Gone with the old draw page | done (P8 takes it off the page) |
| TN8 | The draw's view settings | Rounds and Active only switches | done (P8 takes it off the page) |
| TN9 | Players to drag onto the draw | Drag places on the bracket | done (P8 takes it off the page) |
| TN10 | A match on the draw | Match box | done (P8 takes it off the page) |
| TN11 | A match on Run the draw | Match card | done (P8 takes it off the page) |
| TN12 | A match's ⋯ card | Match card | done (P8 takes it off the page) |
| TN13 | A round's buttons | Round card | done (P8 takes it off the page) |
| TN14 | A match's table | Table row on the match card | done (P8 takes it off the page) |
| TN15 | A round in the Rounds view | Rounds view | done (P8 takes it off the page) |
| TN16 | A round on Run the draw | Round card | done (P8 takes it off the page) |
| TN17 | Off the draw | On Run the draw's card | done (P8 takes it off the page) |
| TN18 | An earlier tournament in the series | History on the Season name card | done (P8 takes it off the page) |
| TN19 | Tournament TV | Follow page drawn from the shared parts | P8 |

**The match**

| Set | Today | Becomes | Prompt |
|---|---|---|---|
| MT1 | Tournament banner | The competition's small banner | P6 |
| MT2 | The stage | Kept | P8 (new look only) |
| MT3 | The stage in doubles | Kept; seats from ordered rows | P6 |
| MT4 | The lag on the stage | Kept | P8 (new look only) |
| MT5 | The More pop-up | Pop-up card with the four tiles | P6 |
| MT6 | How to score | Kept | P8 (new look only) |
| MT7 | Messages over the stage's foot | Message pill | P6 |
| MT8 | The notice under the stage | Message pill | P6 |
| MT9 | Slide to undo | Kept | P8 (new look only) |
| MT10 | Frame history | Kept; a frame opens tap the winner | P6 |
| MT11 | The menu to correct a frame | Tap the winner + chips | P9 |
| MT12 | Score over time | Kept, folded | P8 (new look only) |
| MT13 | Stats | Kept, folded | P8 (new look only) |
| MT14 | Timing | Folded; its settings on the Win condition card | P6 |
| MT15 | Timing with a shot clock | Kept (its pips are squares) | P8 (new look only) |
| MT16 | Scorecard | Kept | P8 (new look only) |
| MT17 | Match settings | The four tiles and their cards | P6 |
| MT18 | The finished match | Kept | P8 (new look only) |
| MT19 | Final score | Squares per side | P6 |
| MT20 | Stars and ratings | Kept | P8 (new look only) |
| MT21 | The match's facts | A Details card | P6 |
| MT22 | Match card in the lists | Row in state colours | P8 |
| MT23 | The chosen opponent | A place on the match page before it starts | P6 |
| MT24 | Doubles seats | Ordered rows | P6 |

**Home, players, venues, accounts**

| Set | Today | Becomes | Prompt |
|---|---|---|---|
| HM1 | Your live match card | Kept; same look as My Matches rows | P8 |
| HM2 | The Get the app card | Message pill with Install | P8 |
| HM3 | Your picture, name and star | Person screen look | P8 |
| HM4 | Your QR in the logo's place | Kept; staff scan it | P8 (new look only) |
| PL1 | Finding a player | Add box look | P7 |
| PL2 | A row in the feed | Rows with pictures | P8 |
| PL3 | Whom you follow | Rows; Follow on the person screen | P8 |
| PL4 | A player's profile banner | Banner as editor, for its owner | P7 |
| PL6 | A league card on a profile | Small banner | P7 |
| PL7 | Form: the last ten frames | Squares | P7 |
| PL9 | A player's match rows | Rows in state colours; icon switch | P7 |
| PL10 | About a player | Details card | P7 |
| PL11 | The two players on Compare | Kept, person screen look | P7 |
| PL12 | Compare someone else | Add box | P7 |
| PL13 | One star for both | Kept | P8 (new look only) |
| PL14 | A league you both play in | Small banner | P7 |
| PL15 | Form side by side | Two rows of squares | P7 |
| PL16 | About side by side | Kept | P7 |
| VN1 | A venue's banner | Banner as editor, for its owner | P7 |
| VN2 | A venue's opening hours | Week strip | P7 |
| VN3 | A venue's league and tournament tiles | Small banners | P7 |
| VN4 | A club in Affiliate Clubs | Small banner | P7 |
| VN5 | The week's hours, being set | Hour bar, a day at a time | P7 |
| AC1 | Continue with Google | Kept (sign-in card) | P8 (new look only) |
| AC2 | Sign in with your phone | Kept, in a card | P7 |
| AC3 | You're not signed in | Message pill + sign-in card | P8 |
| AC4 | Allow this device? | A card: Allow, Cancel | P7 |
| AC5 | Your ID and who verified it | A verified mark on your banner › ID card | P7 |
| AC6 | Is this you? (a walk-in) | Message pill: Yes, Not me | P7 |
| AC7 | Your earlier record | Message pill: Link it | P7 |
| AC8 | Your email and how you sign in | Account card › Sign-in screen | P7 |
| AC9 | Where you're signed in | Account card › rows with a cross | P7 |
| AC10 | The install page's heading | Kept (tutorial in progress) | P8 (new look only) |
| AC11 | Step caption, Pause, Start again | Kept | P8 (new look only) |
| AC12 | The drawn steps' list | Kept | P8 (new look only) |
| AC13 | Written steps | Kept | P8 (new look only) |

**Shell, shop and staff**

| Set | Today | Becomes | Prompt |
|---|---|---|---|
| SN1 | Nav bar | Kept | P8 (new look only) |
| SN2 | Side menu and notifications | Kept | P8 (new look only) |
| SN3 | Profile menu | Opens the Account card | P7 |
| SN4 | Profile menu, nothing going on | Kept | P8 (new look only) |
| SN5 | League records linked strip | Message pill | P8 |
| SN6 | Get the app strip | Message pill | P8 |
| SN7 | Partners band | Kept | P8 (new look only) |
| SN8 | Footer | Kept | P8 (new look only) |
| SN9 | Buttons | Pills for main actions only (your item 99) | P8 |
| SN10 | Quiet links | None at a page's foot (your item 5) | P8 |
| SN11 | Tab selector pills | Icon switches | P8 |
| SN13 | Folding groups | Kept for data (your item 28) | P8 (new look only) |
| SN14 | Filter pill | Focus, Active only, icon switch | P8 |
| SN15 | Status lines | Card status line or message pill | P8 |
| SN16 | Share button | On the QR card | P8 |
| SH1 | Shop front | Owners edit in place: + and drag | P7 |
| SH2 | Policy links | Kept | P8 (new look only) |
| SH3 | Cart bar | Kept | P8 (new look only) |
| SH4 | A category's products | Kept; owner section on the product card | P7 |
| SH5 | A product's card | Owner section added | P7 |
| SH6 | Cart and checkout | Kept | P8 (new look only) |
| SH7 | Order card | Kept | P8 (new look only) |
| SH8 | Add credits: the amount | Kept; owners drag the steps on it | P7 |
| SH9 | Add credits: checkout | Kept | P8 (new look only) |
| SH10 | The code to show at the bar | Kept | P8 (new look only) |
| SH11 | QR scanner | Kept | P8 (new look only) |
| ST1 | Staff tiles | Scan or search › person screen | P7 |
| ST2 | Orders: find by code | Scan, kept | P7 |
| ST3 | Orders: the queue | Kept as a page; rows open the order card | P7 |
| ST4 | Order hand-over card | Kept | P8 (new look only) |
| ST5 | Top-up request | Card from the queue; Cash / Card choice buttons | P7 |
| ST6 | Waiting list and player search | Add box look | P7 |
| ST7 | Chosen player and balance | Person screen, Staff section | P7 |
| ST8 | ID verification records | Rows, Active only | P7 |
| ST9 | Products with their switches | Gone: on the shop | P7 |
| ST10 | Shop categories in order | Drag on the shop | P7 |
| ST11 | A product's picture | Picture screen (built) | P7 |
| ST12 | Discount steps | Dragged on the Add credits slider | P7 |
| ST13 | Printed redeem codes | Kept | P8 (new look only) |
| ST14 | Title ladder | Owner tool, later | later |
| ST15 | Title card | Pop-up card | later |
| ST16 | Points: a formula's weights | Owner tool, later | later |
| ST17 | Points: totals and breakdown | Owner tool, later | later |
| ST18 | Points: the data points | Add box look | later |
