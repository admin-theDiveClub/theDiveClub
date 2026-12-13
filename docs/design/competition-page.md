# The tournament page: plan and ledger

**Agreed 4 Dec 2026 (UV: "I need to see the full plan. Then you may go").** The working file for building the real tournament page from `/sandbox/manage/create/`, by the process in `docs/design/in-place-editing.md` §4. §1 to §7 are the plan; §8 is the ledger, a row per control and behaviour, ticked as each is built. **Deleted when the page matches the sandbox** (step 13), as `competitions-functions.md` will be; what lasts goes into `docs/systems/competition.md` as each step lands.

Marked **UV** where UV decided, *Claude's* where Claude proposed and UV has not ruled.

---

## 1. Goal and ground rules

| | |
|---|---|
| **Goal** | `/competition/?c=<id>` does what `/sandbox/manage/create/` does, on the real database, with no errors (UV, 4 Dec: "implemented as we designed. If that means re-implementing all functions, then so be it. The page should be clean, no errors"). With no id, a blank tournament. **Not linked from anywhere** until UV says (UV, 4 Dec); **linked 5 Dec**: every old address forwards to it (UV; `docs/systems/competition.md`) |
| **The spec** | The sandbox's behaviour, DECISIONS 3–4 Dec, `in-place-editing.md` §2, UV's ui-list items. Where the sandbox shows nothing (who may do what, refusals, notifications, credits), today's live behaviour |
| **Porting** (UV, 4 Dec) | The drawing is ported into shared parts. The rules the sandbox fakes in the browser go into the database, which decides: the page draws what the server returns and reads again after every write (CLAUDE.md §5.6) |
| **Database** | **UV, 5 Dec: "finish the full port please. My new UI but all functionality working with the live DB"**: the page calls the live `tdc_` functions today's tournament pages call (`docs/systems/competition.md` has the table), so both pages work on the same tournaments. A new function only where the design needs a rule the live database has none for (§8.0 c). Was (*Claude's*, 4 Dec): new functions under the design's names |
| **Kept** | Frames are the only record; writes through `tdc_` functions; one place per permission (`private.tdc_can_run_tournament` extended, never repeated); a setting defined once (`TDCCompetitionDef`); every new player-referencing table added to `private.tdc_merge_players` |
| **Not in this plan** | Linking the page; redirects (`competitions.md` §11.2) (both done 5 Dec at UV's word, outside the steps); the poster, follow, TV and my-match pages; leagues on the page; Swiss (off, UV 4 Dec); the collapsed banner; charging fees; deleting the old pages and functions (RD1 step 7) |

## 2. The process

`docs/design/in-place-editing.md` §4: spec, ledger, database first, the part into shared code, wire it, the gate, docs.

## 3. Where the code goes (*Claude's*; the parts' split may shift as they move)

| Layer | Files | Job |
|---|---|---|
| Page | `src/competition/index.html`, `scripts/competition.js` | The reads, who is looking, wiring each action to its write, reading again |
| Settings | `scripts/competition-settings.js` (`TDCCompetitionDef`, `competitions.md` §4) | Every competition and stage setting defined once; the cards are generated from it |
| Parts | `scripts/parts/card.js` (pop-up card, screens, settings screen) · `banner.js` (the pool-table banner, details, status badge) · `fields.js` (month calendar, choice buttons, picture choices, table to choose from, grey drawing, racks) · `people.js` (entity face, two lists, compact switch, entry button, add box, rows with a cross, ordered rows, person and picture screens, role table) · `draw.js` (bracket, Plate, double, Rounds view, cross table, tables strip, match box, match summary) · `standings.js` | The look, for every page |
| Styles | `stylesheets/parts.css` | The `.mg-*` rules moved from `sandbox.css`, names kept |
| Database | `supabase/migrations/`, `supabase/tests/` | §4 |
| Tools | `supabaseClient.js`'s local switch, `tools/page-check/` | `docs/systems/tests.md`, "A page against the local copy" |
| Docs | this file; `docs/systems/competition.md` (from step 1) | |

## 4. The database

**Reads** (`competitions.md` §11.4 shapes)

| Function | For | Built from | Step |
|---|---|---|---|
| `tdc_competition_view` | Banner, tiles, status, venues, officials, series and history, `me`. Readable signed out: a stranger gets only what test `069` allows; private columns only to whoever runs it | today's tournament reads and settings reads | 1 |
| `tdc_competition_entries` | Lists, teams, buy-ins, connect requests | `tdc_tournament_entrants`, `_buy_ins`, `_connect_requests` | 4 |
| `tdc_stage_view` | Draw, tables, results | `tdc_tournament_draw`, `_loose_matches`, `tdc_draw_state` | 6 |
| `tdc_competition_table` | Standings | `tdc_tournament_table` | 10 |

**Writes**: what each does that today's does not

| Function | Built from | New by design | Step |
|---|---|---|---|
| `tdc_create_competition` | `tdc_create_tournament` | A named draft; no draw until Shuffle and fill; Paid always confirms | 2 |
| `tdc_update_competition`, `tdc_update_stage`, `tdc_set_competition_status` | `tdc_update_tournament`, `tdc_set_format_options`, recurring, status | Changing the format clears the draw and every score, after a warning (no lock); matches starting on their own a setting | 2–3 |
| Venues and tables, picture, officials, short code | today's (officials keep their names) | Tables on their own card under the draw since 5 Dec (UV), first on the Venues card | 2 |
| `tdc_delete_competition`, `tdc_next_competition` | `tdc_delete_tournament`, `tdc_next_tournament` | The next one a week on, settings and officials carried, nobody entered | 2, 11 |
| `tdc_add_entry`, `tdc_add_walk_in_entries`, `tdc_set_entry`, `tdc_remove_entry`, `tdc_enter`, `tdc_withdraw` | today's entrant writers | Pasted walk-ins to Interested; Paid moves an entry to Confirmed, and leaving Confirmed takes Paid off; Remove deletes outright | 4 |
| Buy-ins, connect requests | today's, kept | On the player's card | 4 |
| `tdc_create_entity`, `tdc_update_entity`, members, order, captains | the league team functions | Teams in a tournament: players in order, the first team-size rows play, the rest reserves, any number of captains | 5 |
| Fill and shuffle, places, rounds, Start round, Clear | `tdc_generate_draw`, `_populate_`, `_shuffle_`, `tdc_swap_fixture_player`, `tdc_move_through`, `tdc_add_fixture`, `tdc_remove_fixture`, `tdc_clear_draw` | Any place dragged anywhere; a match whose players change loses its result, asked first | 6 |
| A match's own win condition | new | A rule level below the round, frozen onto the match when it is made | 6 |
| Matches, drafts and Publish, lag, W/O, Clear result | `tdc_create_fixture_match`, today's | Matches start on their own when on, two players from byes included | 7 |
| Round robin and groups | today's generators | The knockout fills group by group once a group is settled; Make the knockout kept | 8 |
| Plate, the Double Life's join | new | The main event's first-round losers play their own knockout | 9 |
| Standings columns | today's | — | 10 |
| Timed matches | the match core and `/match/` | A race to n with a clock; 0 frames, the clock alone | 12 |

**Alongside:** the old tables' copy-backs (`private.tdc_mirror_back_*`) skip what those tables cannot hold (team entries, the Plate, a match's own rule), so nothing is refused. Realtime on `tbl_fixtures`, with a policy the browser can receive it under, in step 6.

## 5. The steps

| # | Builds | Done when | Model | State |
|---|---|---|---|---|
| **0** | This plan, the process, the ledger; the local switch, the seed, the check; the decision recorded | Ledger complete, every difference from today listed for UV | Opus | **4 Dec** |
| **1** | The page frame: banner (pool table, details, status badge) and tiles drawn from `tdc_competition_view`, for the one who runs it, a player and signed out; card and banner into shared parts; `TDCCompetitionDef` begun | An existing tournament opens, looking as the sandbox does | Opus | **4 Dec**: `tdc_competition_view` (`20261204175408`, test `145`); the card, banner, tiles and their drawings in `scripts/parts/`, `stylesheets/parts.css`, the sandbox drawing them too (screenshots the same as before but one row of anti-aliasing); `TDCCompetitionDef` begun; `/competition/` |
| **2** | Create and the banner's cards: name (its first Save creates the tournament), picture, season and Recurring, date and time, venues and tables, co-ordinators, QR, status and Delete | A tournament made and edited from nothing | Opus | |
| **3** | The tiles' cards: win condition (one frames number), discipline, format with options, progression and matches starting on their own (the warning when it clears the draw), team size with how a side plays and reserves | Every setting saves and reads back | Opus | |
| **4** | Players, singles: both lists and the compact switch, the entry button (a press kept through sign-in), the list card, the add box, pasted walk-ins, entry settings, the player's card (Paid, moves, withdraw, remove, connect, buy-ins) | Entering and managing, as the director and as a player | Opus | |
| **5** | Teams: team rows, the team screen, ordered rows, captains, the picture | A 2 v 2 and a 5 v 5 tournament entered | Opus | |
| **6** | The draw, knockouts: single, double with the Double Life; Rounds view; Run the draw with its Under way question; drag anywhere; the round card; a match's own rule; the tables strip; live updates | A knockout drawn and edited | Opus | |
| **7** | The match card: Start, drafts and Publish, lag, W/O, Clear result, summary, Open the match page; matches starting on their own | A knockout played to the end | Opus | |
| **8** | Round robin and groups: the cross table, groups, the knockout filling itself | Each played to the end | Opus | |
| **9** | The Plate | A double knockout with a Plate, played | Opus | |
| **10** | Standings once under way; the columns builder | Columns changed, the table re-ranked | Opus | |
| **11** | The series: Make the next one, History on the page, Delete | A recurring tournament run twice | Sonnet | |
| **12** | A timed match ends at its frames on `/match/` | A timed race finished by score and by clock | Opus | |
| **13** | Parity: every row of §8 ticked, every format played through, the create sandbox deleted, `/sandbox/` drawn from the shared parts | Nothing on the sandbox missing from the page | Sonnet | |

Each step is a milestone or more, with a commit subject; steps 4 and 6 likely two chats each. UV pushes the migrations at the end of each step with database work.

**5 Dec: steps 2, 3, 4, 6, 7, 8, 10 and 11 built at once as the port** (UV, 5 Dec: "we are looking for proof of concept. That page should be fully functional and ready to replace the old tournament pages"; then "finish the full port"): `competition.js` is the sandbox's script with its dummy tournament replaced by the live database's reads and every change sent to the live functions. Each ledger row of those steps is built as its Function column says, or as the live function does it where the two differ, except the rows §8.0 (c) lists. Proved by `competition-run` (every write, from the blank page) and `competition-formats` (each format played). Left: step 5 (teams), step 9 (the Plate), step 12 (timed matches), §8.0 (c), and 13 (parity: the sandbox deleted).

## 6. The gate (every step)

1. `npm run check`, `npx supabase db reset`, `npx supabase test db`: a test for every new function and every rule it carries from the design.
2. `node tools/page-check/check.mjs competition`, `competition-full` and `competition-missing` against the local copy at 420px and 1280px, as the director, a player and signed out; every control pressed and every error path; fails on any console error or "TDC (Error)" not named as expected. Every sandbox page compared with the last commit when a part moves, in every state the part shows in (`docs/systems/tests.md`, "Before and after").
3. The page and the sandbox side by side, the same tournament shape, for UV.
4. UV pushes; UV on a phone; the live site after deploy.
5. Nothing Claude started still running.

## 7. Risks, and questions asked at their step

| Risk | Handling |
|---|---|
| The old pages run alongside: a tournament using what only the new page has (teams, a Plate) may draw wrongly there | Copy-backs skip what the old tables cannot hold; test tournaments stay unlisted |
| Tournaments made on production are real rows | Unlisted, deleted afterwards with Delete |
| Claude's choices on the sandbox become hard to undo once in the database | Marked *Claude's* in §8, for UV before their step |
| Size: the sandbox is 5,137 lines, plus the server's rules | One step at a time, a fresh chat at each milestone |
| A change not showing on UV's phone | The service worker first (CLAUDE.md §9) |

**The questions for UV**, by step, are §8.0 (a); where an earlier UV decision beats one of Claude's details on the sandbox, §8.0 (b).

---

## 8. The ledger

A row per control or behaviour on the sandbox (`scripts/sandbox-create.js`, function and line as of 4 Dec), against today's live page and function. **Whose:** UV, *Claude's*, or live (the live site's own words or rule, carried by the sandbox). **Verdict:** Same, Differs (how), Missing. **Function:** what the real page will call (design names from `competitions.md` §10, §11.4; "client" where nothing reaches the database). **Where UV said "like live", the live behaviour wins** over a slip in the sandbox (noted in the row). Each row built is ticked in its Step column with the date ("1 ✓ 4 Dec").

Abbreviations: TM `tournament-manage.js`, TP `tournament-poster.js`, TS `tournament-settings.js`, TB `tournament-bracket.js`, TT `tournament-table.js`, LSE `league-standings-edit.js`.

### 8.0 For UV

**(a) Open questions**, asked at their step (none blocks step 1's database work; Q1 to Q4 are asked as step 1 starts). Each is where building the sandbox's behaviour changes something real, or where the sandbox has no answer once real people use the page.

| # | Step | Question | Why |
|---|---|---|---|
| Q1 | 1 | What a tap opens for someone who does not run the tournament | **Answered 4 Dec** (DECISIONS, "What someone who does not run a tournament gets on its page"): the QR's card and a match's summary only. On the sandbox everyone opens every card, the director's controls included. **Replaced 8 Dec** (DECISIONS, "Anyone opens a tournament's cards"): every card opens, locked for whoever does not run it |
| Q2 | 1 | What a player sees for an empty part | **Answered 4 Dec** (*Claude's*): the label for whoever runs it, left out for anyone else. The banner shows "Event name", "Season name", "Date and time", "Venues", "Name / Director" to everyone; rule 3 says no empty places |
| Q3 | 1 | Referees, scorers and the status on the banner for everyone | **Answered 4 Dec** (*Claude's*): shown to everyone. Today only directors are shown publicly (the follow page), and the status and officials reads are for the signed-in |
| Q4 | 1 | A Swiss tournament on the page | **Answered 4 Dec** (*Claude's*): shown as Swiss, nothing to run it. The sandbox shows any Swiss tournament as single elimination |
| Q5 | 2 | Is the Season name the series' name? | It may stay empty on the sandbox, but a series needs a name (2–120); today renaming a series' first tournament renames the series |
| Q6 | 2 | A date with no time, and whose time zone | Today a start time is stored and the day worked out from it (Johannesburg); the sandbox keeps a day alone, in the browser's time (*Claude's proposal at the step:* a day and an optional time, in the venue's time zone) |
| Q7 | 2 | Removing the last director, or yourself | The sandbox allows both; the database refuses only the last director of a tournament played nowhere |
| Q8 | 2 | Live controls with no place on the sandbox: changing the T- short code, the short link as words, the poster's own settings (entrants and draw on the poster) | Dropped unless UV gives each a card |
| Q9 | 3 | Frames 0 for a race, best of or fixed frames | What playing one means is not designed; the database refuses 0 today |
| Q10 | 3, 12 | A timed match when the clock runs out | Stop at once or finish the frame (no choice on the card); a level score in a knockout; whose clock counts (Pause is per phone today) |
| Q11 | 3 | A level result in a knockout (an even best of, even fixed frames) | No "Draws allowed" or "If level" on the card; today a level result stays undecided |
| Q12 | 3 | A clock on a race, best of or fixed frames | Today any win condition may have one; the card offers it for timed only |
| Q13 | 3, 9 | The Plate after groups or a top N | The sandbox offers it; DECISIONS covers a double-elimination tournament only |
| Q14 | 4 | **The Paid tick shows to everyone** (ui-list 119) | Paid is private today and in the design (§11.4); a privacy change |
| Q15 | 4 | The entry limit | The sandbox counts Confirmed only and never refuses (*Claude's*); today Interested and Confirmed both take a place and the server refuses past it. **Answered by UV, 8 Dec (ui-list 193): Confirmed only; built 10 Dec, the server with it** |
| Q16 | 4 | Withdrawing once under way | Hidden on the sandbox (*Claude's*); allowed any time today |
| Q17 | 4 | Ratings on every row, signed out too | The profile, and so the rating, is for the signed-in today |
| Q18 | 5 | A player entering a team tournament, and who makes or joins a team (**13 Dec:** the sandbox's way built; captains claiming and join requests still open) | The sandbox makes them a lone entry waiting; the design (§3.6) a member not yet placed; captains claiming and join requests have no home |
| Q19 | 5 | Team size or reserves changed once teams are entered; a team short of its size confirmed (**13 Dec,** *Claude's:* fixed once the draw is filled; a short team may be confirmed, and its match waits until it is full) | No rule on the sandbox |
| Q20 | 5 | How Doubles and Scotch Doubles are told apart in the data | **Built 13 Dec:** one `together`, and `tbl_competitions.scotch`, as a match has |
| Q21 | 6 | **Seeds** | None on the sandbox; today's draw lays byes and the bracket by seed (steppers, Randomise, Clear seeds) |
| Q22 | 6 | **Live draw controls with no place on the sandbox**: insert a round, + Round, + First match, removing any match (not only an added one), adding to the losers' side or third place, "Another table…", **the Winners / Losers / Group tabs (UV, 28 Nov)**, Fit, full screen, the bracket picture, Off the draw | Dropped if the page is built as the sandbox is |
| Q23 | 6 | Shuffling a drawn draw re-deals everyone and loses added matches, moved places and tables set by hand | Today's shuffle keeps them and re-deals only the first round's players |
| Q24 | 6 | Filling asks to set Under way **by hand** | It then stays set by hand (Make the next one waits for a hand-set Finished); left Automatic it reads Under way at the first match and Finished at the final |
| Q25 | 6 | A round's card mixes Save and kept at once (STATUS §5) | The layout of a card UV designed |
| Q26 | 3–7 | **Deleting played matches.** The sandbox deletes results where today's site keeps the match and its frames: changing the format ("every score deleted"), Clear the draw, a drag that changes a match's players, Clear result putting a match back to not started, Remove outright (a fixture's entry cleared; a team's played matches stop its entity being deleted) | Frames are the only record (CLAUDE.md §5.1); UV allowed deleting on Clear result (2 Dec, "Don't be so precious"). Delete in each case, or take off the draw and keep, as today? |
| Q27 | 7 | A walkover's loser does not drop to the losers' side (*Claude's*) | Today they drop |
| Q28 | 7 | "I will move people myself" | The sandbox still moves winners on (only matches stop starting); today it stops all filling |
| Q29 | 7 | A published result changed | **Answered 9 Dec** (UV; DECISIONS, "A changed result moves the draw on"): later rounds put right at once where no match has started there; where one has, asked first, naming who goes out and who comes in; a draw already wrong says so on a message pill with Update the draw; the draw's messages on a pill at the foot of the screen. Built (`followResult`, `checkDrift`; `docs/systems/competition.md`) |
| Q30 | 7 | Players scoring on `/match/` | What the match card shows once frames exist, whether the director's typing lies over them, how a card waiting for approval is approved or sent back (Send back and Use the frames left out, *Claude's*) |
| Q31 | 7 | Open the match page before the match exists | The sandbox offers it on every match with both players: hide it until Start, or start the match on the press? |
| Q32 | 7 | A result coming back when the same two meet in that match again | The sandbox revives it; today it is a loose match, put back by hand from Off the draw |
| Q33 | 8 | Ranking a group for the knockout | The sandbox's fixed order (points, +/-, frames won) or the director's columns (today); the filling needs the server to rank either way |
| Q34 | 8 | A group result changed after the knockout it filled has started | No answer on the sandbox |
| Q35 | 9 | After a Prelim the Plate takes the first full round's losers; how its places are seeded | *Claude's*, for UV to confirm (DECISIONS 4 Dec) |
| Q36 | 10 | Standings in every format, a knockout included, the knocked out grey | Today's table counts table formats only; who is out is new |

**(c) The port, 5 Dec: what is not built, and Claude's choices where the sandbox and the live database differ.** Not built, each said on its card rather than kept: teams in a tournament (step 5; a team size above 1); the Plate (step 9); timed matches ending at their frames (step 12). **Built on the database 5 Dec:** the season's own name (Q5; `20261205002739`; while it has none it follows the first tournament's, as before; empty gives it back), matches starting on their own as a switch (T25; `20261205002934`; on by default), a match's own win condition before it is made (`20261205003207`; on its place, laid over the round's when the match is made). Claude's choices, for UV to overturn:

| Where | Built (the live database's) | The sandbox's |
|---|---|---|
| A day with no time (Q6) | kept at midnight, Johannesburg, shown with no time | a day alone, in the browser's time |
| Changing the format once played (Q26) | the draw cleared, its played matches kept off the draw (`tdc_clear_draw`): nothing deleted | every score deleted |
| Remove a player who has played (Q26) | marked Withdrawn and kept (`tdc_remove_entrant` says so) | deleted outright |
| A walkover's loser (Q27) | drops to the losers' side, as live | out |
| Seeds (Q21) | none on the page; a table format's Shuffle sets random seeds to deal | none |
| A shuffle (Q23) | live: the first round dealt again (a table format made again) | everything re-dealt |
| Open the match page (Q31) | shown once the match exists | on every match with both players |
| A card the players sent in (Q30) | Publish approves it; Send back and Use the frames kept, as the live card | left out |
| The lag | changed to the other player, not cleared, as live | cleared by a second tap |
| Start the round | no question, as the sandbox | live asks first |
| Matches off the draw | on Run the draw's card, each put back or deleted, as the old draw page did | — |
| Swiss (Q4) | shown as Swiss; Run the draw says it is run on the old draw page | — |

**(b) Where an earlier UV decision meets one of Claude's details on the sandbox:** the UV decision is built (CLAUDE.md §1), listed so UV can overturn it.

| Where | Built | Not the sandbox's |
|---|---|---|
| Make the next one (step 11) | UV, 25 Nov: the start typed, blank each time ("a week on" rejected); a name box; offered any time while Recurring; History lists every other tournament of the series, unfinished ones too, with winner and runner-up | a week on, no name, only once Finished, earlier ones only (*Claude's*, 4 Dec) |
| Delete (step 2) | UV, 29 Nov: the site owner only; the name typed to confirm and refused with ranked matches, as today; afterwards the page is the blank tournament | anyone; one question; "a new, empty tournament" kept as a row |
| The standings' columns (step 10) | UV, "like live": rank order swaps; names up to 24 | no swap; 20 |
| A rating (step 4) | Counted on read, never stored (CLAUDE.md §5.1) | kept on the entry |
| An unknown stored value (steps 1, 3) | `TDC (Error)` on the page (CLAUDE.md §1) | silently put right |

### 8.1 The banner and its cards (steps 1, 2 and 11)

| # | Control or behaviour | Sandbox | Whose | Today | Verdict | Function | Step |
|---|---|---|---|---|---|---|---|
| B1 | The page opens on the banner, expanded; it never folds back | `toBanner` 5082 | UV | the poster's banner | Missing | client | 1 ✓ 4 Dec |
| B2 | A tap on a part opens its card (badge, picture, name, season, date, venues, people, QR); anywhere else nothing. No check who you are; the parts unreachable by keyboard | 5086 | UV | Settings and Manage tabs for runners | Missing (Q1) | `me`; each part a button | 1 |
| B3 | The picture in its shield, else the trophy | `picBox` 119 | UV | the poster's | Same | `picture_path`, signed out | 1 ✓ 4 Dec |
| B4 | The name, else "Event name" | `drawDetails` 237 | UV | the poster's | Same; the placeholder new (Q2) | the view | 1 ✓ 4 Dec |
| B5 | The season line: its name, else "Recurring", else "Season name" | 238 | UV (fallback *Claude's*) | none | Missing (Q5) | the series' name and Recurring | 1 ✓ 4 Dec |
| B6 | The date line: a grey clock, "12 Dec · 19:00", a day alone when no time | `whenLine` 228 | UV | from the start time | Differs (Q6) | the view | 1 ✓ 4 Dec |
| B7 | The venues line: a green pin, names in the order added; no link to a venue's page | 240 | UV | the poster links each | Differs | the view (venues, public) | 1 ✓ 4 Dec |
| B8 | Every official, highest rank first: picture or initials, name, role ("Director") | `bannerPerson` 164 | UV | directors only in public; the officials read signed-in, no pictures | Differs (Q3) | officials with pictures in the view | 1 ✓ 4 Dec |
| B9 | The QR (a placeholder to the home page) | `QR_LINK` 49 | UV | the follow page's QR to `/T-<code>` | Differs: the real one is the tournament's short link | `tdc_short_link` | 1 ✓ 4 Dec |
| B10 | The status badge under the picture, the poster's words and colours; no "Set by hand" | `statusBadge` 837 | UV | the poster's; lists add "Set by hand" | Differs | the status in the view, public | 1 ✓ 4 Dec |
| B11 | The banner's layout and motion | `layTable` … `toIcon` 4681–5058 | UV | none | Missing | client (`parts/banner.js`) | 1 ✓ 4 Dec |
| B12 | A card: one dialog from the foot, titled with the part's word, rebuilt on each open | `buildCard`, `openCard` 277 | UV | the shop's card | Missing | client (`parts/card.js`) | 1 ✓ 4 Dec |
| B13 | Closing (the bar, pulled down, Escape, the backdrop) keeps nothing | 292 | UV (pull *Claude's*) | tab forms | Differs | client | 1 ✓ 4 Dec |
| B14 | Save acts at once, no dots, a second press not stopped; a refusal keeps the card | 295 | UV | Save with dots, then read again | Differs | the write with dots, read again; a second press waits | 2 |
| B15 | Screens slide, each with its own Save and Back | `turnCard` 321, `dropPage` 338 | UV | none | Missing | client | 1 ✓ 4 Dec |
| B16 | The tapped part kept in sight above the card | `TDC.cardKeepInView` | UV | shared | Same | — | 1 ✓ 4 Dec |
| B17 | Save before a list is read: "…have not been read, so there is nothing to save yet." | `notReady` 396 | unmarked | Save disabled till read | Differs | client | 2 |
| B18 | Picture: preview, Choose (Change once there is one), Remove with no question; prepared in the browser; **kept on Save** | `pictureCard` 349 | UV | uploaded and set on choosing; Remove asks | Differs (UV, 4 Dec) | upload on Save, then `tdc_set_tournament_picture`; the old file deleted | 2 |
| B19 | The picture's Save writes while an earlier tournament shows | 387 | — | — | a sandbox bug, not built | — | 2 |
| B20 | Event name: one box, 120, Enter saves; under 2 "Give the tournament a name first." | `nameCard` 402 | UV, live rule | Settings' Name | Same rule, its own Save | `tdc_update_competition` (no longer renaming the series, Q5) | 2 |
| B21 | Season name: a box (may stay empty) and Recurring with its hint, kept together | `seriesCard` 423 | UV (empty *Claude's*) | Recurring kept on ticking; the series' name has no control | Missing (Q5) | one write for the series' name and Recurring | 2 |
| B22 | Make the next one | `seriesBox` 493 | UV placement | the Next tournament tab | Differs (8.0b) | `tdc_next_competition` | 11 |
| B23 | History | 519 | UV placement | every other tournament, winner and runner-up | Differs (8.0b) | the series' competitions, with winners | 11 |
| B24 | Who won: a knockout's last match; a table format's top | `winnerName` 474 | *Claude's* | the main bracket's last round; none for a table | Differs | the winner in the read | 11 |
| B25 | An earlier tournament in place, read only, under a yellow line with Back to the current one | 523, `drawViewing` 537 | *Claude's* | its own page | Differs | the reads by id | 11 |
| B26 | The month calendar: from Monday, arrows, today underlined, the chosen day green | `whenCard` 570 | UV | a date-time field | Differs | client | 2 |
| B27 | The date field and the time; a time with no day "Choose the day first."; both empty clears | 575–636 | UV | the start time only | Differs (Q6) | a day and an optional time | 2 |
| B28 | Venues: the venue picker, in the order added, the live hint | `venueCard` 641 | UV | the same picker | Same, its own Save | `tdc_set_competition_venues` | 2 |
| B29 | Tables in use, on the Tables card since 5 Dec (UV; on the Venues card until then) ("1-8", commas, 1–999, 99 at most), refused with no venue | 646, `parseTables` 3834 | UV (one field *Claude's*) | on the draw; commas or spaces; emptying venues keeps tables | Differs | venues and tables in one Save, both or neither | 2 |
| B30 | Co-ordinators: by role, a line between, picture or initials, role | `whoCard` 709 | UV | one list, initials | Differs | officials with pictures | 2 |
| B31 | A cross removes at once, anyone, the only director and yourself too | 729 | UV | asks; the only director of a tournament played nowhere refused | Differs (Q7) | `tdc_remove_competition_role`, its refusal shown | 2 |
| B32 | The role drop-down, no title, "Director"; on Director while there is none | 802 | UV | on Referee; "Tournament director" | Differs | client | 2 |
| B33 | Search accounts, a tap chooses, Add adds at once; refusals in words | `find` 746, 779 | UV | a runners' search; a tap adds | Differs | `tdc_search_referees`, `tdc_add_competition_role` (a walk-in refused in the database too) | 2 |
| B34 | The role table, dots | `ROLE_TABLE` 147 | UV (contents *Claude's*) | none | Missing; leaves out venue staff and the site owner, who run it too | client | 2 |
| B35 | The QR card, the QR as large as the card | `qrCard` 815 | UV | the follow page | Missing | `tdc_short_link` | 2 ✓ 4 Dec |
| B36 | Status: Automatic ("Now: …") and five statuses, kept on Save | `statusCard` 844 | UV | kept at once, the "Set by hand" hint | Differs | `tdc_set_competition_status` | 2 |
| B37 | Automatic never says Finished | `workedOut` 835 | *Claude's* copy | the database also says Finished | Differs: **the database's rule kept** | — | 2 |
| B38 | Under way or Finished turns the players into standings | 251 | UV | a label only | Missing | — | 10 |
| B39 | Delete at the Status card's foot | 866 | UV placement | site owner only | Differs (8.0b) | `tdc_delete_competition` | 2 |
| B40 | Creating | — | — | anyone signed in; a name first; the creator is director | not on the sandbox | no id: the Event name card first, its Save creates (`tdc_create_competition`) | 2 |

**Kept from today:** every refusal (who runs it, tables need a venue, a venue chosen once and only one you may choose, Next only when Recurring, Delete with ranked matches, a picture in its own folder); the poster republished when settings or venues change; a new tournament's short code, poster row, standings columns and its creator as director; tables moving to the first venue with a venue change; the picture's random name, failed-upload clean-up, the old file deleted, Next copying it.

### 8.2 The four tiles and their cards (step 3)

| # | Control or behaviour | Sandbox | Whose | Today | Verdict | Function | Step |
|---|---|---|---|---|---|---|---|
| T1 | Four tiles under the banner: Win condition, Discipline, Format, Team size, for everyone | `drawRules` 1400 | UV | none | Missing | client, from `tdc_competition_view` | 1 ✓ 4 Dec |
| T2 | A tile: what is chosen over its name, aria "<title>: <choice>", a tap opens its card | `tile` 1406 | UV | none | Missing | client | 1 ✓ 4 Dec |
| T3 | An unknown stored value silently put right (a Swiss tournament shown as single elimination) | `drawRules` 1401–1419 | unmarked | — | Breaks CLAUDE.md §1 | the real page shows `TDC (Error)`; Swiss as Swiss (Q4) | 1 ✓ 4 Dec |
| T4 | Win tile: ∞ for free play and timed at 0, else the frames ("–" at 0); "· 45m" for timed | `winPicture` 949 | UV ("–" *Claude's*) | none | Missing | client | 1 ✓ 4 Dec |
| T5 | Discipline tile: its rack over its name | 1424 | UV | none | Missing | client | 1 ✓ 4 Dec |
| T6 | Format tile: its grey drawing over its name | 1425 | UV | none | Missing | client | 1 ✓ 4 Dec |
| T7 | Team size tile: two people or "n:n" over "1 vs 1" / "n vs n" | `sizePicture` 2788 | UV | none | Missing | client | 1 ✓ 4 Dec |
| T8 | Win condition card: Save keeps, closing keeps nothing | `winCard` 1013 | UV | Settings form, `tdc_update_tournament(p_rules)` | Differs | `tdc_update_competition` (rules), re-freezing untouched matches (§5) | 3 |
| T9 | Table to choose from: Frames, Min, Max, Win, Time, a row per `WIN_CONDITION`; the chosen row outlined green | `winTable` 937, `pick` 973 | UV | a drop-down | Differs (same names and order) | client | 3 |
| T10 | Each condition's numbers: race n, n, 2n−1, n; best of n, ⌊n/2⌋+1, n, ⌊n/2⌋+1; fixed n, n, n, ⌊n/2⌋+1; free play ∞ | `winCells` 923 | UV | `match.js` `matchWinner` | Same | — | 3 |
| T11 | **Timed n is a race to n against the clock** (n, –, 2n−1, n, Nm) | `winCells` 929 | UV | timed never ends by score; the players end it | Differs | the match page (step 12) | 3, 12 |
| T12 | **Frames may be 0**: race, best of, fixed all "–"; timed the clock alone | 924 | UV (best of at 0 *Claude's*) | 1–50; the v4 check refuses 0 | Differs (Q9) | `private.tdc_check_match_rules` patched; `TDCMatchDef` min 0 | 3 |
| T13 | Frames stepper 0–50, labelled by the condition ("Race to" when timed), hidden for free play | `winControls` 965 | UV ("Race to" *Claude's*) | "Target frames" 1–50 | Differs | as T12 | 3 |
| T14 | Match clock stepper for timed only, 1–600, 45 to start | 963 | UV (min 1 *Claude's*) | `max_match_minutes` 0–600 for any condition, and "When time runs out" | Differs (Q10, Q12) | rules | 3 |
| T15 | Save checks with words, the card staying open | `read` 984 | unmarked | clamped silently; the database refuses | Differs | client | 3 |
| T16 | Save writes the type, the frames (not free play), the minutes (timed) | `read` 985 | unmarked | the whole ruleset, then how many matches took the new rules and how many kept theirs | Differs: **the live report is kept** | `tdc_update_competition` | 3 |
| T17 | Discipline: a rack button per `DISCIPLINE`, one row; UV's rack patterns | `disciplineCard` 1089, `rackSvg` 1056 | UV (grey 9 and 10 *Claude's*) | a drop-down | Same keys | `tdc_update_competition` (rules) | 3 |
| T18 | Format list: Single, Double elimination, Round robin, Groups then knockout; no hint lines | `FORMAT` 1127 | UV (Swiss off) | five, with hints | Differs | — | 3 |
| T19 | Grey preview of fixed shapes (a knockout of 8; with the losers' side and Double Life; a cross table of 5; two groups into 4) | `formatSvg` 1199 | UV (shapes *Claude's*) | none | Missing | client | 3 |
| T20 | Third-place playoff, hidden for double elimination and a table with no knockout | 1273 | UV, live words | the same rule; refused once a match has started | Same shown; changing as T27 | `tdc_update_stage` | 3 |
| T21 | Each pair meets (1–4), Groups (2–32, blank one per four), Through (1–16), Top N (0–64), Knockout format | 1274–1282 | live | the same | Same | `tdc_update_stage` (`format_options`) | 3 |
| T22 | **Ends with: Double Life or Plate**, for double elimination and a double knockout after the tables | `FINISH` 1256 | UV (no third place or reset with a Plate *Claude's*; after the tables unmarked) | no such option; unknown keys refused | Missing (Q13) | a new `format_options` key and its check; the Plate's draw (step 9) | 3, 9 |
| T23 | Double Life reset (the grand final reset renamed), only with Double Life | 1285 | UV | `grand_final_reset`; adds or removes the reset match, refusing one started | Words differ | `tdc_update_stage` | 3 |
| T24 | Moving between rounds, two choices, the live hint | `PROGRESSION` 1234 | UV (on this card) | the same words | Same | `tdc_update_stage` | 3 |
| T25 | **Matches start on their own**: a switch, on, hidden under manual (behaviour T-step 7) | 1235, `startArrivals` 4064 | UV (on, hidden *Claude's*) | none: under automatic a match a result fills always starts | Missing | a new `tbl_stages` column; progression honours it | 3, 7 |
| T26 | One Save for the format and all its options, every number checked | 1351 | unmarked | two calls, the second able to fail alone | Differs | one `tdc_update_stage` | 3 |
| T27 | **A change making a different draw asks** "Change the format? The draw is cleared and every score deleted…" when a draw or a result exists | 1374 | UV (warning, no lock); every option, players and settings stay *Claude's* | refused once a match has started; a draft redrawn silently | Differs (Q26) | `tdc_update_stage`, `tdc_clear_stage` | 3 |
| T28 | After the Format save the draw is redrawn and tables handed out again; nothing started | 1384 | unmarked | the page reads again | Differs | read again | 3 |
| T29 | Team size: 1 vs 1 or X vs X, a stepper 2–10 (an invalid number ignored without a word) | `teamCard` 2791 | UV (from 2 *Claude's*) | always 1, singles, for a tournament | Missing; the real page says why it refuses | `tdc_update_competition` (`side_size`) | 3 |
| T30 | How a side plays at 2 vs 2: Singles, Doubles, Scotch Doubles; a bigger team singles frames | `PLAY` 2786 | UV | the database only (`play`) | Missing (Q20) | `play` | 3 |
| T31 | Reserves 0–10, X vs X only | 2801 | UV | leagues only | Missing | `max_reserves` | 3 |
| T32 | Team size Save: 1 → singles; 2 with Doubles or Scotch → together; 2+ with Singles → frame by frame; no warning | 2834 | unmarked | none | Missing (Q19) | `tdc_update_competition` | 3 |
| T33 | A side of two is a Pair; a team's limit is its size plus reserves | `teamWord` 1490, `room` 2582 | UV ("Pair") | — | Missing | entities | 5 |
| T34 | The round's and match's cards use the same win controls, with Reset to default | `ruleCard`, `rulePage` | UV | the whole match form per round | Differs | step 6 | 6 |

### 8.3 The players (steps 4, 5 and 10)

| # | Control or behaviour | Sandbox | Whose | Today | Verdict | Function | Step |
|---|---|---|---|---|---|---|---|
| P1 | The players card, full width, the entry button above the lists | `drawLists` 2005 | UV | the poster's boxes; an Entrants tab for runners | Differs | `tdc_competition_entries`, public shape | 4 |
| P2 | Interested left, Confirmed right, each with a plain count; "Nobody yet"; the withdrawn on neither | `listColumn` 1571 | UV | the poster: Confirmed first, only when entrants are shared | Differs | as P1 | 4 |
| P3 | A tap on a list opens its card, for anyone | 1579 | UV | runners only | Missing (Q1) | `me` | 4 |
| P4 | A player's row: display name, the full name grey when different; picture with the rating as a badge; mirrored | `entityFace` 1547 | UV | name and picture, a profile link, no rating | Differs (Q17) | rating counted in the read | 4 |
| P5 | A team's row: its picture or the shield, its name or "A & B", its players grey | `teamFace` 1532 | UV | none | Missing | entity shape | 5 |
| P6 | **Paid as a tick on the picture, for everyone** | 1549 | UV | private to runners | Differs (Q14) | — | 4 |
| P7 | The rating kept on the entry when added | `makePerson` 2115 | *Claude's* | — | Breaks CLAUDE.md §5.1 | counted on read, never stored | 4 |
| P8 | Compact switch: pictures and ratings only; kept in the browser; over the standings too, the table set aside for its players in columns (UV, 5 Dec) | `viewSwitch` 1641 | UV (kept *Claude's*) | none | Missing | client | 4 |
| P9 | No entry button when "I add everybody myself" | `entryRow` 1680 | UV | the same | Same | — | 4 |
| P10 | "I'm interested", its second line the fee and places left, or Full | 1696 | UV (second line *Claude's*) | the same button | Differs | `tdc_enter` | 4 |
| P11 | Self-confirm: Confirm my entry first, I'm interested second | 1695 | UV | the same | Same | `tdc_enter`, `tdc_confirm_entry` | 4 |
| P12 | Withdraw with no question; leaving Confirmed takes Paid off | `enterAs` 1718 | UV (Paid *Claude's*) | asks first; Paid kept | Differs | `tdc_withdraw` | 4 |
| P13 | Places left counts Confirmed only; Interested never refused | `fullConfirmed` 1672 | *Claude's*, then UV, 8 Dec (ui-list 193) | both take a place; refused past the limit | Same since 10 Dec (`confirmedFull`; the server counts Confirmed alone) | `tdc_enter`, `tdc_add_entry` | 4 |
| P14 | Where you stand, the live words | `ENTERED` 1670 | live | the same, with why-not lines | Same (why-not kept) | `me` | 4 |
| P15 | On a team: "You are on <team>.", no buttons | 1681 | unmarked | none | Missing (Q18) | `me.entity_id` | 5 |
| P16 | After a press, the words in the page's status | 1713 | unmarked | words on the button | Differs | client | 4 |
| P17 | **Signed out, a press is kept through sign-in** and done after | 1707, `readMe` 1728 | UV | a link to sign in, then press again | Differs (an unverified new account still refused) | client | 4 |
| P18 | No entering once under way; Withdraw hidden too | 2019 | *Claude's* | entering refused once a match starts; withdrawing any time | Differs (Q16) | `tdc_withdraw` | 4 |
| P19 | In a team tournament a player enters alone, waiting for a team | 1722 | unmarked | solo only | Differs (Q18) | `tdc_enter` → a member not yet placed (§3.6) | 5 |
| P20 | Live refusals kept: email confirmed, no entering in "I add everybody", confirming yourself only in self-confirm, full | — | live | `tdc_enter_tournament` | not on the sandbox | `tdc_enter` keeps them | 4 |
| P21 | **Standings in place of the lists once under way, every format, for everyone** | `standingsNow` 1750 | UV | table formats only, a table a group | Differs (Q36) | `tdc_competition_table` over every stage | 10 |
| P22 | What they count: every settled match; an award a win; a level score a draw; 3 and 1; still in first, the knocked out grey or hidden | `standingsView` 1753 | *Claude's* | published group matches | Differs | who is out counted from the draw | 10 |
| P23 | Ranked by the columns, ties sharing a place | 1779 | *Claude's* | `TDCStandings.rank` | Same | — | 10 |
| P24 | #, Player and the columns; no profile links, "Ranked by" or group headings | 1785 | *Claude's* | all three | Differs | — | 10 |
| P25 | A row opens the Confirmed card, the space round them the Standings card, for anyone | 1815 | row *Claude's*, space UV | none | Missing (Q1) | — | 10 |
| P26 | Default columns: Played, Won, Drawn, Lost, FW, FL, +/-, Points | `STANDING_DEFAULT` 1832 | live | the same | Same | — | 10 |
| P27 | The columns builder: move, remove (asks), the defaults back (asks), an equation from buttons, decimals, Higher is better, kept at once | `standingsCard` 1853 | UV ("like live") | `league-standings-edit.js` | Same | today's standing-column writers | 10 |
| P28 | Rank order saved on every step, no swap | 1939 | UV said "like live": **live wins** | saved 0.7s after the last step; the server swaps | Differs: build the live way | `tdc_set_standing_column_rank` | 10 |
| P29 | A column's name up to 20 | 1856 | "like live": **live wins** | 24 | Differs: build 24 | today's | 10 |
| P30 | At most 20 columns | — | live | refused past 20 | not on the sandbox: kept | today's | 10 |
| P31 | "No columns" words | 1891 | *Claude's* | none | Missing | client | 10 |
| P32 | The knocked out grey at the foot or hidden, kept at once | 1998 | *Claude's* | none | Missing | a new competition setting | 10 |
| P33 | The list's card: rows (a player's name, "Walk-in" or full name; a team's "n of N players · r reserves"); a tap slides to the entry | `listCard` 2140 | UV | inline controls | Differs | `tdc_competition_entries` | 4 |
| P34 | Withdrawn, grey, at the Interested card's foot | `drawRows` 2176 | UV | a section of its own | Differs | — | 4 |
| P35 | Entry settings at the Confirmed card's foot, with a summary | 2260 | UV (its screen *Claude's*) | the Settings tab | Differs | — | 4 |
| P36 | The add box: accounts only, saying where each already is; a tap adds to this card's list at once, unpaid; someone already in refused in words | `personSearch` 2065, 2192 | UV | runners' search, walk-ins too; always Interested; the player told | Differs (notification kept) | a runners' account search; `tdc_add_entry(status)` | 4 |
| P37 | A team or pair added by typing its name (2–80, unique), with this list's status and no players, then its screen | `addTeam` 2201 | UV / *Claude's* | none | Missing | `tdc_create_entity`, an entry | 5 |
| P38 | **Pasted walk-ins go to Interested**, list marks stripped, repeats dropped | 2231 | UV (stripping *Claude's*) | to Confirmed; letters only, capitalised; up to 256; skipped when full | Differs (live cleaning and limits kept) | `tdc_add_walk_in_entries` | 4 |
| P39 | Entry settings: maximum entrants, fee, entries, visible to public; its own Save; no "Paid also confirms" | `entrySettingsPage` 2290 | UV / screen *Claude's* | the same words; Visible's hint follows its state, and turning it on shares the poster | Same, the live hint and sharing kept | `tdc_update_competition` | 4 |
| P40 | **Paid ticked moves the entry to Confirmed**; unticked only unpays | `entryControls` 2346 | UV | only with "Paid also confirms" | Differs | `tdc_set_entry` | 4 |
| P41 | Move to Confirmed, to Interested, Withdraw; leaving Confirmed takes Paid off | 2354 | UV (Paid *Claude's*) | Paid kept; the player told when confirmed | Differs (telling kept) | `tdc_set_entry` | 4 |
| P42 | **Remove, no question, deletes outright** | 2375 | UV | asks; someone who has played is withdrawn and kept | Differs (Q26) | `tdc_remove_entry` | 4 |
| P43 | Connect a walk-in: search, a tap asks, waiting, Cancel the request | `connectBox` 2398 | UV (waiting *Claude's*) | the same through `tdc_ask_to_connect`, the player told | Differs (live refusals kept) | today's; extended to team members | 4 |
| P44 | Buy-ins: once a match has started in a format that knocks out, a round robin with a top N included; "2nd buy-in", Paid, a cross; Buy in again | `buyInBox` 2441 | UV (rule *Claude's*) | not in any round robin; paid times shown | Differs | today's buy-in functions | 4 |
| P45 | The player's screen: the picture large with its rating, names, the star; none for a walk-in | `playerPage` 2489 | UV | the profile page only | Missing | the rating in the read; the star from the profile read | 4 |
| P46 | The team's screen: picture, name (a team's 2–80 and unique; a pair's may be empty), the count line | `teamPage` 2545 | UV | leagues only | Missing | `tdc_update_entity` | 5 |
| P47 | Players ordered by dragging; the first team-size rows play, the rest Reserve | `move` 2585 | UV | nothing writes a member's seat | Missing | the whole order in one write | 5 |
| P48 | Captain switches, any number, none allowed | 2648 | UV (none *Claude's*) | the last captain cannot be removed (leagues) | Differs | `tdc_set_captain` | 5 |
| P49 | A member's cross takes them off the team and the tournament | 2657 | *Claude's* | leagues: left unplaced | Differs | `tdc_release_player` | 5 |
| P50 | Adding to a team: those waiting first, then accounts; a waiting player's own entry goes | 2673 | UV | leagues' claim | Missing | `tdc_claim_player` | 5 |
| P51 | A team's Paid, moves and Remove | 2705 | UV | none | Missing | `tdc_set_entry`, `tdc_remove_entry` | 5 |
| P52 | A team's picture: choose, change, remove, kept at once | `teamPicturePage` 2718 | UV | leagues only (pairs refused; the storage rule league-only) | Missing | an entity picture writer and a storage rule for whoever runs it | 5 |
| P53 | An earlier tournament read only | `commit` 257 | *Claude's* | — | — | the reads by competition id | 11 |
| P54 | Saving redraws the local copy, never reads again | `commit` 256 | — | written, then read again | Differs | read again after every write (CLAUDE.md §5.6) | 4 |
| P55 | The status worked out: Open once anyone is entered | `workedOut` 835 | live | the same | Same | — | 2 |

**Kept from today though the sandbox does not show it** (step 4 or 5): every refusal ("Only the people running this tournament can…", full, confirm your email, already started, the one-entry-per-player rule, no connecting your own account, more than 256 names); every notification (entered, confirmed, asked to connect, the answer) and the push sweep after a burst of writes; the connect answer on the player's profile; the entry lock; entering never lowering a status; the draw following the confirmed until play; walk-in names cleaned; paid times; Visible sharing the poster. A new player-referencing table (none is expected: teams, captains, order, buy-ins and connect requests all have tables `private.tdc_merge_players` covers) goes into the merge (CLAUDE.md §5.9); connecting a walk-in on one team to an account on another in the same competition must be refused up front (`tbl_members_once_per_competition`).

### 8.4 The draw: its shape, every format, the views, rules and tables (steps 6, 8 and 9)

| # | Behaviour | Sandbox | Whose | Today | Verdict | Function | Step |
|---|---|---|---|---|---|---|---|
| D1 | The draw in a full-width card under the players, every format; the tables under it (UV, 5 Dec) | `drawMatches` 3594 | UV | the Draw tab, a page of its own | Differs | `tdc_stage_view` | 6 |
| D2 | **The bracket's shape for the confirmed shown before anything is filled** | `confirmedSides` 2911 | UV | made by itself at the second confirmation; "No draw yet" before | Differs | no draw made by itself; rules set on the shape kept with no fixtures (D49) | 6 |
| D3 | Size: the next power of two; the Final alone until a third confirms; a double at least 4 | `koSize` 3072 | UV | the same minimum; no draw under 2 | Same; a Final drawn under 2 | client | 6 |
| D4 | Byes against the top seeds, on the standard sheet | `drawSheet` 2916 | live | `private.tdc_bracket_order` | Same | — | 6 |
| D5 | An undrawn box shows its win condition ("Race to 5", "Timed · 45m", "–" at 0) | `matchBox` 2989 | UV | rules shown per round only | Missing | each match's rule in the stage read | 6 |
| D6 | Round names counted from the final: Final, Semi-finals, Quarter-finals, Last 16 | `ROUND_NAME` 2886 | live | the same until the halving breaks, then "Round n" | Same on a clean draw | client | 6 |
| D7 | "(Prelim)" on a first round with byes | 3096 | UV (ui-list 90) | none | Missing | client | 6 |
| D8 | Short names: Final, SF, QF (WF in a double), then "R<n>"; a number when a round has more than one match | `KO_SHORT` 3071 | unmarked | L16, L32 beyond QF | Differs | client | 6 |
| D9 | A match's title "<Round> · Match n", a one-match round too | `reg` 3108 | unmarked | a one-match round alone ("Final") | Differs | client | 6 |
| D10 | A round's heading opens its card | `roundHead` 2925 | UV | a Rules pill under it, a panel | Differs | — | 6 |
| D11 | A round all on one rule says it under its heading, its boxes blank; the Double Life always says its rule | `sharedRule` 2977 | UV (blank boxes *Claude's*) | none | Missing | client | 6 |
| D12 | What differs from the tournament is green; a round's name always green | `sandbox.css` | UV | the pill highlighted | Differs | each match's rule | 6 |
| D13 | A bye: a grey "Bye" box beside a real match; drawn, the player and an empty place to drag into; it opens nothing; seen by everybody | `byeWords` 4030, `byeBox` 4024 | UV (opens nothing *Claude's*) | first-round byes hidden from readers | Differs | client | 6 |
| D14 | Two byes feeding one match left out, the next match unfed; an empty drawn match left out | `bothByes` 3087 | UV | every reader's bye hidden | Differs | client | 6 |
| D15 | A column a round, rounded lines meeting halfway, sideways scroll past 8 | `laneOf` 3020, `placeLane` 3028 | UV | columns and arrows; Fit, full screen, the picture | Differs (Q22) | client | 6 |
| D16 | Lines stay where the draw put them; a moved place says "Winner of …" | 3747 | *Claude's* | the arrows follow a rewire | Differs (Q22) | client | 6 |
| D17 | Third place: single elimination, on, two semi-finals; never with a Plate | 3122 | UV on/off | the same | Same; none with a Plate | — | 6 |
| D18 | Matches added to a round drawn under its own, unjoined | 3050 | UV (unjoined *Claude's*) | at the next position, arrows from its sources | Differs | client | 6 |
| D19 | Every part in one card, no tabs | — | — | Winners · Losers · Final, and a tab a group (UV, 28 Nov) | Missing on the sandbox (Q22) | — | 6 |
| D20 | Double elimination: the losers' side, crossed drops, home and away, late byes | 3133–3150 | UV ("crossed") | identical | Same | — | 6 |
| D21 | "Losers' R1" … "Losers' final" | 3136 | UV ("R") | "Losers' round n" | Differs | client | 6 |
| D22 | A drop named in its box, "Loser of SF 2" | 3146 | UV | the same | Same | — | 6 |
| D23 | Two byes feeding one losers' match left out | 3165 | UV | none | Differs | client | 6 |
| D24 | **The Double Life** (the grand final renamed), always saying its rule | 3175 | UV | "Grand final", the same sources | Differs in name | client | 6 |
| D25 | The Double Life reset: "If needed"; not needed reads "Bye v Bye"; its sides in the Double Life's order | 3176, `sidesOf` 3731 | UV on/off; the rest unmarked | the Double Life's winner at home; "Not needed" | Differs: **today's sides and "Not needed" kept** | — | 6 |
| D26 | Both sides in one grid, the two finals' lines joining the Double Life | `doubleOf` 3227 | UV | no join line (STATUS 4pl) | Missing | client | 6 |
| D27 | **The Plate**: who plays it, its draw, its names ("Plate final" …), under the main event behind a grey line, after the tables too | `plateOf` 3189 | UV (after a Prelim and its seeding *Claude's*) | none | Missing (Q13, Q35) | a Plate bracket on `tbl_fixtures`, its draw and feeding | 9 |
| D28 | Round robin: the circle method, meetings, odd meetings swapping home and away | `circleRounds` 3282 | live | identical | Same | — | 8 |
| D29 | "R1", "R1 M3", "Group A · R1 · Match 3" | `robinOf` 3331 | UV ("R") | "Round n" | Differs | client | 8 |
| D30 | A rest takes a match number | 3344 | *Claude's* | no fixture for a rest | Differs: **today's numbering kept**, a rest shown as a bye in the Rounds view only | client | 8 |
| D31 | **The cross table**: players down and across, own square shaded, names sideways, pictures upright | `robinTable` 3372 | UV | the standings table | Missing | client, from the stage read | 8 |
| D32 | A square: the row player's score (draft yellow, won green, lost grey), W/O; a tap opens the match card | `crossCell` 3509 | UV | none | Missing | client | 8 |
| D33 | Points at each row's end, 3 a win and 1 a draw, each meeting's on its table | `pointsOf` 3436 | UV (per meeting *Claude's*) | Points a column the director may change | Differs (Q33) | — | 8 |
| D34 | What counts: settled only; a walkover a win with no frames; a level published score a draw | `tableStats` 3424 | live | the same | Same | — | 8 |
| D35 | "Group A", "Meeting 2" over each table; "The table fills as players are confirmed." | 3385, 3374 | *Claude's* | none | Missing | client | 8 |
| D36 | Groups: how many, snake seeding, too few refused, each a round robin | `groupsOf` 3309, `poolPlaces` 3310 | design | identical | Same | — | 8 |
| D37 | Ranking a group: points, +/-, frames won, then the draw's order | `ranked` 3440 | *Claude's* | the director's columns, in the browser | Differs (Q33) | the server ranks | 8 |
| D38 | Who goes through, in seed order ("A1"; "1st" for a round robin's top N) | `seedSources` 3466 | design ("1st" *Claude's*) | the same order | Same | — | 8 |
| D39 | **The knockout fills group by group**: a place reads "A1" until every match of that group is settled, then holds its player | `poolSide` 3475, `koFromTables` 3489 | UV | only on Make the knockout | Missing | a group-place source filled by progression | 8 |
| D40 | A group result changed after filling empties its places again | `poolSide` | *Claude's* | — | Missing (Q34) | — | 8 |
| D41 | Make the knockout: who goes where, the matches still to settle; again until a knockout match has a result; its places stand over the filling | `runCard` 4213 | UV | `tdc_make_knockout` (2–64, refused once started) | Same rule, 64 kept | `tdc_make_knockout`, outranking the filling | 8 |
| D42 | Swiss: its drawing kept, never offered | `roundRows` 3574 | UV | full Swiss | Missing on purpose (Q4) | `swiss` stays valid | — |
| D43 | The Rounds view switch: centred, icons, no label, kept in the browser, the bracket first | `roundsSwitch` 3555 | UV (kept *Claude's*) | a pill, Rounds first | Differs | client | 6 |
| D44 | The Rounds view: a round under another, a row a match, the sides drawn in to the middle; byes listed | `roundsOf` 3535 | UV | collapsible blocks, "n of m finished", Start round, + Match; byes hidden | Differs | client | 6 |
| D45 | A table format's rounds, and their rules, only in the Rounds view | `robinOf` 3353 | unmarked | a Rules pill on each group round | Differs | — | 8 |
| D46 | "Table", "Rounds", "Groups" over "Knockout" | `stage` 3583 | UV | "Groups · Round n" | Differs | client | 8 |
| D47 | A round's card: the win condition table, Reset to default, kept on Save | `ruleCard` 4653 | UV | the whole match form, "and later rounds", what changes rehearsed | Differs: **untouched matches re-frozen, as today** (CLAUDE.md §5.2) | round rules as overrides (§5) | 6 |
| D48 | A rule the same as what it falls back to is not kept | `keepRule` 4671 | *Claude's* | stored anyway | Differs | the write deletes it | 6 |
| D49 | **A match's own rule**, falling back to its round's, then the tournament's | `matchRule` 2900 | UV (a round leaving a match's own alone *Claude's*) | the round level only | Missing | a fixture level in `private.tdc_rules_for`, kept before fixtures exist | 6 |
| D50 | Add a match in a round's card (winners' and Plate rounds, once drawn), empty, at once; a cross on an added match only | `roundMatches` 2941 | UV | + Match, + Round, insert, a cross on every match (refused with a match or wiring) | Differs (Q22) | `tdc_add_fixture`; a remove that clears forward and puts fed places back where the draw put them | 6 |
| D51 | Rules keyed: knockout rounds counted from the final, losers' from the start, a match by its place | `rulesOf` 2896 | UV (keys *Claude's*) | every bracket counted up from 1 | Differs | *Claude's at the step* | 6 |
| D52 | An undrawn box's own rule card; a drawn match's Win condition screen | `matchBox` 3010, `rulePage` 4424 | UV | the match page's settings once it exists | Missing | as D49; re-frozen only before frames | 6 |
| D53 | A match's table set by hand (a number or none) or handed out | `tableOf` 3859 | live | the same | Same | — | 6 |
| D54 | Handing out: kept while in use; one set in advance takes its table back; the first free table to each waiting match | `assignTables` 3877 | UV ("live") | `private.tdc_assign_tables`, by round number | Differs in order: **today's order kept** | in progression, never from the page | 6 |
| D55 | "Table n" on every box, for everybody ("set in advance", "Waiting for table n", "Waiting for a table") | `boxTable` 3905 | UV | only while ready; none signed out | Differs | tables in the public read | 6 |
| D56 | The card's table line and choices (Auto, No table, each table "in use" or "set for SF 1"); a swap asked | `cardTable` 3914, `setTable` 3928 | UV | the same, and "Another table…" | Differs (Q22) | `tdc_set_fixture_table` | 6 |
| D57 | **The tables**, a card of their own under the draw since 5 Dec, each a small upright outline of the hero's table, a tap opening the Tables card (UV: a strip of boxes above it until then); a match dropped on one goes on it; "Free now … · Waiting for a table: n" | `tablesRow` | *Claude's*, UV accepted; placed and drawn by UV | the summary line only | Missing | the stage read | 6 |

**The draw's shape against today's generators:** the same sheet and byes, the same losers' side (drops, crossing, home and away, late byes), the same third place, round robin (circle method, meetings) and groups (count, snake, minimum, qualifier order). Different: the sandbox has no seeds (Q21); a resized draw keeps its order (today it is remade by seed); shuffling re-lays the whole sheet (Q23); byes shown beside a real match; the reset's sides; the Plate; ranking and filling groups (Q33, D39); rules keyed from the final (D51).

### 8.5 Filling and playing the draw (steps 6 and 7)

| # | Control or behaviour | Sandbox | Whose | Today | Verdict | Function | Step |
|---|---|---|---|---|---|---|---|
| R1 | A tap on the draw's empty space opens Run the draw, for anyone | `runCard` 4176 | UV | a director's page | Differs (Q1) | gated on running it | 6 |
| R2 | The draw's line ("6 confirmed: a draw of 8, 2 byes.") and its refusals | `drawLine` 4139 | unmarked | the generator's | Differs | client; the generator's refusals kept | 6 |
| R3 | **Shuffle and fill**: the confirmed in random order, byes on the last seeds' places; never made by itself | `fill` 4179 | UV | made by itself at the second confirmation, by seed | Differs (Q21) | a generator dealing at random; no draw by itself on the new page | 6 |
| R4 | "The draw is filled. Set the tournament to Under way?", once | 4183 | UV | none | Missing (Q24) | `tdc_set_competition_status` | 6 |
| R5 | The draw follows the confirmed until play: out leaves a bye, in takes the first open place, resized keeping its order, table formats add to the end | `placesNow` 3655 | *Claude's* | single elimination only; regrown by seed; never shrinks | Differs (re-laying after play has started is a sandbox bug, not built) | the follow, every format | 6 |
| R6 | **Shuffle** once drawn: until a first-round score; at once; animated; every confirmed player onto a fresh sheet | 4197 | UV | asked; refused on frames or an award; re-deals the first round over its slots | Differs (Q23) | `tdc_shuffle_draw` changed | 6 |
| R7 | The animated shuffle, each row sliding from where it was | `flip` 4125 | UV | none | Missing | client, by entry after the read | 6 |
| R8 | **Start round**: one button for the earliest round with ready matches, at once | `readyRound` 4044 | UV | on each round, asked | Differs (players still told, as today) | `tdc_create_fixture_match` each | 6 |
| R9 | Clear the draw: asked when results exist; back to the shape, scores deleted | 4229 | UV | asked; matches kept loose | Differs (Q26) | `tdc_clear_stage` | 6 |
| R10 | Buttons act with no dots | `actButton` 4153 | *Claude's* | dots and a queue | Differs | dots on every write | 6 |
| R11 | Who is in a match worked out from where the draw put them and the places moved by hand | `SRC` 3711 | unmarked | stored per place, a move replacing it | Differs | the drawn source kept per place, so a place goes back exactly | 6 |
| R12 | A side in a box: picture, name, score (draft yellow, winner green, loser grey, W/O); waiting words grey | `sideView` 4004 | UV | similar | Differs | client | 6 |
| R13 | Byes, and bye against bye, go through unplayed, nobody beaten | `outcome` 3986 | unmarked | the same in effect | Same | — | 6 |
| R14 | Winners on, losers drop, the reset only when needed | `knockoutOf` | UV | the same | Same (the Plate in step 9) | — | 7 |
| R15 | A changed result re-routes later rounds at once | `sidesOf` | unmarked | waits for the drift panel | Answered (Q29) | built 9 Dec: `followResult` after a result changes, `checkDrift`'s pill | 7 |
| R16 | Manual progression stops only matches starting | `autoStart` 1243 | *Claude's* | stops all filling | Differs (Q28) | — | 7 |
| R17 | A result belongs to the two in it and returns if they meet there again | `resultOf` 3973 | unmarked | a loose match, put back by hand | Differs (Q32) | — | 7 |
| R18 | **Matches start on their own** past the first round (bye against bye, places set by hand and moved too) once the first round has a result; a table's knockout at once; a round-robin match once neither player has an earlier one to settle | `arrivals` 4082 | UV (on, first round waiting *Claude's*) | only a match a result fills in that call | Differs | the new setting; progression starting the wider set | 7 |
| R19 | After every change: tables handed out, standings redrawn, arrivals started | `redrawMatches` 4641 | unmarked | progression, then read again | Same in intent | read again | 7 |
| R20 | A tap on a match opens its card | `matchCard` 4283 | UV | ⋯ where something is offered | Differs | client | 7 |
| R21 | **A finished match opens on its summary**: each player, the score large, the winner green and marked; the lag, the table, a walkover | `matchSummary` 4263 | UV | none | Missing | client | 7 |
| R22 | Open the match page on every match with both players | 4311 | UV (every match *Claude's*) | once a match exists | Differs (Q31) | — | 7 |
| R23 | "Director" over the controls; the waiting line | 4318 | UV | — | Missing | client | 7 |
| R24 | **Start match** at 0–0, then W/O for each player | 4323 | UV | the same; both players told | Same (telling kept) | `tdc_create_fixture_match` | 7 |
| R25 | **Scores as drafts** after Start, each change a draft; a published score typed over turns draft | 4327 | UV | steppers, also before Start | Differs (an invalid number said, not ignored) | `tdc_set_match_override` (draft) | 7 |
| R26 | **The lag** as choice buttons, pressed again clears | 4349 | UV | a select when breaks are tracked, never cleared | Differs | `tdc_update_match_settings`, able to clear | 7 |
| R27 | **Publish** when the score decides (level in a table format whose rule can end level) | `drawActions` 4364 | UV (level *Claude's*) | `tdc_approve_card`; both told | Same at the core (Q11) | `tdc_approve_card` | 7 |
| R28 | **W/O** on a match not started or at 0–0, and Undo the walkover, with no question | 4326, 4320 | UV / unmarked | asked; refused with frames or a score | Differs (Q27) | `tdc_set_fixture`, `tdc_clear_fixture_result` | 7 |
| R29 | **Clear result**: offered with any result (a started 0–0 too), a place set by hand, or a settled feeder; places set by hand back where the draw put them in any bracket; settled feeders reopen at 0–0 (a walkover too); else this match back to not started | `clearSteps` 3792 | UV ("as live") | not on a started 0–0; the hand-set place guessed, main draw only; this match wiped in place | Differs (Q26) | `tdc_clear_fixture_result`, with the drawn source | 7 |
| R30 | How a drag works: 6px with a mouse, a 350ms hold with a finger, a ghost, the target outlined green, scrolling at the edges, Escape cancels | 4513 | UV ("live") | the same numbers, director only | Same (director only) | client | 6 |
| R31 | Where a place drops: any other place, or a table box; within a match only in the first round | `targetAt` 4523 | UV (a lone player not into an empty place *Claude's*) | another round's slot, the bin, pills | Differs | — | 6 |
| R32 | First round: two places swap; a match whose players change loses its result, asked | `dropOn` 4471 | UV | a pill onto a slot detaches the match, frames kept | Differs (Q26) | a swap of two places | 6 |
| R33 | The same round later: swap, each set by hand; a player from a settled match keeps it and goes in too | 4479 | UV (settled kept *Claude's*) | a pill onto a slot | Differs | the same swap | 6 |
| R34 | Into another round: refused if it leads to the dragged match; takes its winner; a dragged player sent through, scored N–0, when nothing is played | 4489 | UV (live, 5 Nov) | `tdc_move_through`, rehearsed | Same in substance | `tdc_move_through` | 6 |
| R35 | The score through: a race N, best of ⌊N/2⌋+1, else 1 | `throughScore` 3817 | live | the same, from the frozen rules | Same (timed now a race to N: N, *Claude's at the step*) | — | 6 |
| R36 | A match dragged onto a table goes on it | `dropOn` 4462 | UV | a select | Missing | `tdc_set_fixture_table` | 6 |
| R37 | Play has started once any match is started or awarded | `playStarted` 3714 | live | the same | Same | — | 6 |

**Kept from today:** both players told when a match starts and when it is published; a question the server rehearses (a move through, a shuffle) worded from the server's answer, not the page's picture; every draw write refused to anyone not running it; realtime re-reads, so two directors see each other's changes; the public draw. **Left out by UV's leave** (DECISIONS 4 Dec, *Claude's*): Send back, Use the frames; and with the sandbox's design, Lock it, the bin, the entrant pills, the swap picker, the drift panel, the Draft / Live badge (rejected). Three comments in `sandbox-create.js` are stale (4000, 4172, 4249): the code is the specification, not they.
