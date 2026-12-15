# theDiveClub — decision log

**Why things are the way they are.** Append-only. Entries are never edited to match a later change of mind: if a decision is reversed, the old entry stays and a new one supersedes it, naming what it replaces. That is the point — a log you can rewrite tells you nothing.

One entry per decision that would be expensive to get wrong or that somebody will later be tempted to undo. Not every choice; the ones with a reason worth keeping.

**Where the entries are (Claude's proposal, agreed by UV 2 Dec 2026).** This file holds the format, the founding principles and the current month's entries; a new entry is appended at the end of this file. When a month ends, its entries move word for word to `docs/decisions/<yyyy-mm>.md`. Moving is not editing, so the log stays append-only. A citation such as *DECISIONS 30 Nov, "The league follow page"* is in that month's file: search `docs/decisions/` for the entry's name.

| Month | File |
|---|---|
| October 2026 (from 19 Oct) | `docs/decisions/2026-10.md` |
| November 2026 | `docs/decisions/2026-11.md` |

Earlier reasoning that predates this log lives in `docs/systems/` and in `docs/archive/stats-schema-design.md`. Entries that cite `claude/<name>.md` (a project doc at the time) now map to `docs/archive/<name>.md`, or to the file named in `docs/archive/README.md`.

---

## Format

**`YYYY-MM-DD` — The decision, in one line**
*Decided by:* UV, or Claude with UV's agreement
*Why:* the reasoning
*Rejected:* what was considered instead, and what it would have cost
*Touches:* where it shows up

**Keep an entry short (Claude's proposal, agreed by UV 2 Dec 2026).** An entry is the decision, why, and what was rejected: a few lines. It does not hold pixel sizes, colours, timings or a page's tuning step by step ("Then, same day…" five times over); those belong in the system file, written as how it works now, and in the code. A look tuned with UV over several passes is one entry naming the final choice, not one per pass. Most entries run about 1 KB; that is the bar, not the 3–8 KB some reached in November.

---

## The founding principles

These predate the log. They are recorded here because every one of them is a decision somebody could reasonably undo without realising what it was holding up. **Breaking one of these is how this project goes wrong.**

**Frames are the only record**
*Why:* scores, winners and statistics are always counted, never stored, so there is exactly one truth and no second copy to drift from it.
*Exception:* a TD-run match may have no frames at all, so a directly entered match score is a normal recording path — but it is stored as its own visible record, never written onto the match as if it had been played.

**The ruleset is frozen onto each match at creation**
*Why:* so that changing a league's settings in March cannot rescore frames played in October.
*Consequence:* any feature that changes a ruleset after the fact — per-round settings, for instance — has to say what happens to matches already under way. It cannot simply overwrite.

**Writes go through security-definer `tdc_` functions, never straight from the browser**
*Why:* the rules live in one place that the client cannot route around. Access helpers live in `private`.

**One place decides each permission**
*Why:* `private.tdc_can_edit_match` for cards, `private.tdc_can_run_tournament` for competitions. A rule repeated in two functions is a rule that will disagree with itself.
*Rejected:* per-function permission checks, which is how an override ends up allowed in one path and refused in another.

**The card is an append-only event log, not a status column**
*Why:* `card_version` retires stale submissions automatically, and the history of who said what survives.

**After every write the page re-reads from the server**
*Why:* the server owns derived values — break sides, counted scores, card state. A page that patches its own copy drifts the first time two people write at once.

**A setting is defined once, in `TDCMatchDef`**
*Why:* the match panel, the create page and the poster text all generate from it. Adding a setting should be one edit, never two that drift.

**A tournament director must be able to run everything alone**
*Why:* plenty of entrants never open the app, and a TD at a club night works from a scoresheet on the bar. Players entering their own scores is a convenience, not the path. Any design that assumes player participation is wrong.

---

## 2026-12-02 — The docs cut down: one line per STATUS row, DECISIONS by month, each fact written once

*Decided by:* Claude's proposal, agreed by UV ("Go").
*Why:* the docs had reached 2.3 MB. A session start read about 600 KB (CLAUDE, STATUS 341 KB, a system file), more than a session can take in, so chats worked from part of it. The same change was told in up to five files, and system files were appended to rather than corrected.
*So:* STATUS is one line per row, the full rows word for word in `docs/STATUS-detail.md` (341 KB → 46 KB); DECISIONS holds the current month, earlier months in `docs/decisions/`; the file map is one line per file, its full entries in `docs/systems/file-map-detail.md`; CLAUDE.md §3 now says each fact once, system files edited in place, DECISIONS entries short. Nothing was reworded or dropped.
*Rejected:* leaving it (it grew by about 400 KB in November); trimming DECISIONS entries (it is append-only, so they move, unedited).
*Touches:* `CLAUDE.md` §2–§4, `docs/STATUS.md` §7, the header of this file.

## 2026-12-02 — Scotch doubles teams as walk-ins, scored by their players

*Decided by UV:* for the two scotch doubles tournaments on 2 Dec, each team is entered as one walk-in record named for the pair, and the team's players may enter scores for its matches. "If its just for tonight, we could go with ... adding each team as walk-ins ... The change would be allowing multiple players to enter scores for the night's matches if they are part of the match." Tonight teaches the competitions redesign (`docs/design/competitions.md`), which gives tournaments real teams and clears this up.
*Claude's:* the players are linked to the entrant (`tbl_tournament_entrant_scorers`), not connected to the walk-in, because connecting merges the walk-in into one account.
*So:* the linked players score and submit but cannot answer the other team's card, do not see the match in their own lists, and their profiles count nothing from it.
*Touches:* migration `20261202062256_entrant_scorers`, test `132`; `docs/systems/tournaments.md`.

## 2026-12-02 — Tournament tables

*Decided by UV:* a Tables page in the tournament's pages: the bracket with a table on every card, so the TD sees every table needed and changes them. The TD sets the tables in use (e.g. 8 for round one); as matches finish, the next match waiting gets a free table automatically, and the TD changes any of them during the night. Table numbers show on the other pages. "This will later evolve into the booking system for all clubs."
*Claude's:* a table is freed when its match is finished (complete, abandoned, awarded or published), never by a draft score; the earliest round goes first; a table in use is asked about and then swapped; a table outside the list is allowed; the TV shows tables but does not hand them out (a director's Draw or Tables page does); signed-out visitors see none.
*So:* plain numbers on the tournament and its fixtures for now; the competitions redesign makes them a venue's tables that a competition books.
*Touches:* migration `20261202063345_tournament_tables`, test `133`; `tournament-bracket.js`, `tournament-nav.js`, `draw.html`, `bracket.css`; `docs/systems/tournaments.md`.

## 2026-12-02 — Tables set in advance

*Decided by UV:* on Tables every card shows what auto will do ("waiting for first available table from tables: 1, 2, 3"), any match can be given a table in advance, and Tables has the Rounds view as well as the bracket.
*Claude's, said to UV:* a table set in advance does not hold it until the match's players are known; then the match takes it back from an auto table on a match not started, or waits for a match being played; the swap question comes only when both matches are ready.
*Touches:* migration `20261202073916_tournament_tables_in_advance`, test `134`; `tournament-bracket.js`, `bracket.css`; `docs/systems/tournaments.md`.

## 2026-12-02 — The follow page's bracket: on the cloth, errors that clear

*Decided by UV:* on the TV each match sits on the cloth, with no card, no status strip and no name ("Match 1"), only an outline in its state colour; the round headings say the round, coloured by their matches (yellow playing, green complete, grey not started); arrows yellow dotted for playing, green dotted for submitted but not published, green solid for published; scores in a neat column; the lag icon follows the side breaking each frame, not only the lag's winner (so the draw returns who breaks now, migration `20261202093417`). Errors on the TV view clear themselves sooner ("the error codes that show on this page are a problem"), on the TV only.
*Claude's:* errors clear after 5 s and stay in the console (`TDC.fadeErrors`); a finished match's outline is green (its two-part strip had a green part); a round with some matches finished and others not started reads yellow (under way); an arrow from a match not started stays grey dashed, from an abandoned one red; an award or a bye counts as published; the breaker of the frame being played is the frame's own breaker when set at the table, else the break rule's (`private.tdc_break_side_for_frame`), shown only while breaks are recorded and the match is not over.
*The side, Claude's proposal, UV: "Go. I will advise after", then UV's changes:* the tournament's picture above the name, its venue's when it has none; a state line under the name before play only (Entries open or full, Draft draw; the Live badge removed); the directors with their pictures; the words above the code and what scanning does under it; the details as where then when, the game, the count large. A lone prelim sits between its match and the next card so its arrow crosses nothing (UV); with two or more feeders a pair still centres on its match (Claude's). On the TV, from the outside in, the final sits above the semi-finals (UV); in order it stays at the end, where "above" has no meaning (Claude's).
*Rejected:* keeping errors until the next good read, which left the wake-lock message on the wall all night.
*Touches:* migrations `20261202093417_tournament_draw_breaker` and `20261202095756_tournament_follow_picture_directors`, tests `135`, `136`; `bracket.css` (`html.draw-tv`), `tournament-bracket.js`, `tournament-follow.js`, `follow.css`, `tdc.js`; `docs/systems/tournaments.md`, "The follow page".

## 2026-12-02 — A player arriving in a round under way starts their match

*Decided by UV:* when a published score moves a player into a round that has already started, and both players are then known, their match starts by itself and the round stays started. This changes 28 Nov's "no match starts by itself in any round" for that one case.
*Claude's, said to UV:* only a match a result has just made ready; a match ready from the draw and held back by the director (tables full), a player placed by hand, and a round with nothing started yet are left alone. A director's score on a match recording breaks moves the cue ball: alternate breaks count from the lag's winner; winner or loser breaks show no ball once a frame is known only from the score.
*Rejected:* starting every ready match in a started round, which would start the first-round matches held back for want of a table.
*Touches:* migrations `20261202101234_tournament_draw_breaker_from_score`, `20261202101645_round_started_starts_arrivals`, tests `137`, `138`; `docs/systems/tournaments.md`.

## 2026-12-02 — A tournament match locks when it is won

*Decided by UV:* in a tournament, a match set to Open to dispute, then locked locks by itself when it is won, and the winner goes through to the next round; the TD corrects it afterwards if needed. This replaces, for that case only, 15 Oct's "a finished match asks before submitting" (a mis-tap on the deciding frame now publishes, and the TD undoes it).
*Claude's, said to UV:* only that mode (No approval needed still asks; UV not yet asked); the draw is moved by the submission itself, acting for the director (`tdc.draw_follow`), so no director page need be open; only on publishing, never on a frame edit, so 19 Oct's reason the resolver is not a trigger still holds; a failure to move the draw leaves the result standing and is shown on the match page.
*Touches:* migration `20261202114924_tournament_submit_moves_draw`, test `139`; `match.js`; `docs/systems/matches.md`, `docs/systems/tournaments.md`.

## 2026-12-02 — A match starts when a result gives it both players

*Decided by UV:* "when auto-progress is on, the next round should start automatically when both players are known in a match". This replaces the earlier entry today, "A player arriving in a round under way starts their match", whose limit to a round already under way was Claude's narrowing, not UV's: it left the first match of each new round, and every final, waiting for the director.
*Claude's, said to UV:* a player who got there on a bye is not an arrival, so two bye players meet only when the director starts them (otherwise a round-2 match would start as the draw is made); a match ready from the draw and held back for tables stays held.
*Touches:* migration `20261202120620_resolve_starts_arrivals_any_round`, test `138` rewritten; `docs/systems/tournaments.md`.

## 2026-12-02 — Clear result

*Decided by UV:* the director needs a way to undo a result and the progression with it, to reset a tournament to any state match by match; Send back (which only reopens the card) stays, and this is a new button. "Don't be so precious about deleting results since they can be put in manually again afterwards."
*Claude's, said to UV and gone ahead with:* the match is emptied in place (the league night reset's pattern, so links keep working) rather than deleted; later matches that lose a player are deleted outright, not detached as the cascade does; one plain confirm, no reason; a hand-placed slot is left alone; Undo on a walkover gets the same unwinding (Claude's recommendation; UV's "Go" taken as yes).
*Rejected:* reusing `tdc_cascade_draw`, which detaches rather than deletes and works from drift across the whole draw rather than from the one match.
*Touches:* migration `20261202123901_clear_fixture_result`, test `140`; `tournament-bracket.js`; `docs/systems/tournaments.md`.

## 2026-12-02 — Clear result steps back; a match can be rewired

*Decided by UV:* Clear result goes back a step, not only forward: on a match, its players come back out, the matches that sent them are reopened, and the draw is fixed where players were placed by hand ("doesn't push the progression back or fix the broken draw"); and the director can rewire a slot that has a match on it ("I should be able to re-wire as well"). This replaces part of 22 Oct's "a fixture with a match is refused outright".
*Claude's, said to UV and gone ahead with:* a slot placed by hand past a knockout's first round is wired back to the match of the round before whose winner feeds nothing (placing by hand keeps no record of the old source); a bye stays a bye; the walkover's Undo only goes forward; a match on a rewired slot is deleted with its result taken back, and the question says so.
*Touches:* migration `20261202125705_clear_result_steps_back`, test `140`; `tournament-bracket.js`; `docs/systems/tournaments.md`.


## 2026-12-02 — How to score

*Decided by UV:* a player opening the scorecard is shown where to tap, one thing at a time, each tap moving on: the lag, then the score, then undo, then the stage to start scoring. It shows only once, and can be shown again from the nav menu.
*Claude's, said to UV and gone ahead with:* "once" is per device (`localStorage`), not per account, which would need a migration; only players who can score see it, not watchers; the lag step is skipped when the lag is not being asked; the words and their look (the message pill); the menu row shows on the match page only. UV's last instruction was cut off ("Click anywhere to…"); the last tap closes it.
*Touches:* `match.js`, `match.css`, `match/index.html`, `nav.html`, `nav.js`, `nav.css`, `ring-status.js` (the `help` icon); `docs/systems/matches.md`.

## 2026-12-03 — One competition model for leagues, tournaments and team play

*Decided by:* Claude's recommendations (questions 1, 4, 5, 6, 12, 13 on the plan page), checked against production and accepted by UV on 3 Dec ("Go … on all"). The aim is UV's, 2 Dec: one set of pages, a format described by settings rather than by a page.
*So:* series → competition → stage → fixture → match → frame. A league night is a stage of the season; side size and play (singles, together, frame by frame) are settings of the competition, frozen onto each match as two columns; season-long team features are switches for any competition with teams; each venue's tables are rows; underneath series, competition, stage, entity, entry, on the pages League, Season, Tournament, Night, Team, Pair. The design is `docs/design/competitions.md`.
*Replaces:* `docs/design/leagues.md` §1, "Leagues and tournaments are siblings, not one table" (13 Oct); 25 Nov, "Recurring tournaments" (the shared `series_id` becomes a series); 2 Dec, "Tournament tables" (tables typed per tournament become the venue's). Keeps 22 Oct, "Team membership lives on the entrant row; a captain is a flag there": the row becomes `tbl_members`.
*Rejected:* a type column with half its columns empty for each type (the fault "siblings" was avoiding); stage as one tournament's groups only, with league nights as rounds (two schedule models again).

## 2026-12-03 — Who plays: a player alone, a pair or a team, as one kind of side

*Decided by:* Claude's recommendations (questions 2, 3, 7, 8, 14, 15), checked against production and accepted by UV on 3 Dec.
*So:* every match is entity v entity. Each player has one lasting solo entity; a pair or team is made for its competition, or for one social match on the page after Create a match. One switch per competition, "players need an account", allows walk-ins when off. A player's singles numbers count only frames with one player a side. The 2 Dec "Alice & Bob" records become pair entities with their linked players as members; the 6 frames credited to them become director's results.
*Replaces:* 19 Nov, "Doubles matches" (`tbl_match_side_players`, seat 1 in the player ids); 19 Nov, "Singles leagues: how they work" (teams of one); 22 Oct, "Walk-ins and guests can never be league players", now the switch, on for every league season; 11 Nov, "Rivonia 8MTL comes onto the site: placeholders…" (the placeholder exception); 2 Dec, "Scotch doubles teams as walk-ins, scored by their players".
*Rejected:* a stats flag on the match (it could disagree with the frames); keeping pair records as players (a pair would sign in, be merged and count as one person).

## 2026-12-03 — Sport, then discipline, then format

*Decided by UV:* other sports will build on this. A match's rules are chosen as a tree, Sport > Discipline > Format > the rest ("Sports > Cue Sports > Discipline > Format > etc."; padel and racing as examples), and each discipline and format decides the match page's stages and its scorecard and input.
*Claude's, accepted with the design:* the tree is defined once in code (`TDCMatchDef` grows into it) and the database checks a ruleset by sport, then discipline; `sport` (`cue_sports`) is a ruleset key frozen on the match, as discipline is, with no sports table until D1 needs one; "format" is how a match is won, the draw's shape staying the stage's; a race (many entries in one heat) would be its own kind of event, since making every match many-sided would rewrite all of pool's functions. Ruleset version 4 (question 9): version 3 without `team_size`, plus `sport`, every key type-checked; the version 1 and 2 checks are dropped (no match uses them), version 3's kept for the 205 matches.
*Replaces:* the version 1 and 2 branches of 22 Oct, "The ruleset gets a version 2 rather than two more keys"; team size as a ruleset key (23 Oct, "Every league has a team size": kept, as side size).

## 2026-12-03 — Move everything at once, keeping every id

*Decided by UV:* move everything, past and running ("Now is a good time to move everything over"), and back up everything first ("No mistakes").
*Claude's, accepted 3 Dec:* every id is kept (a league is its series, a season or tournament its competition, a team its entity, an entrant its entry; a league team's entry takes the team's id), so pictures, short codes, links and QR codes keep working; play is never rewritten; zero differences in every score, table and profile number before the switch; one switch on a quiet Tuesday or Thursday between 17 Dec and 19 Jan, the 34K comp on 12 Dec on the old system; first the tidy-up (13 unplayed team matches, Practice tournament and Kat deleted; BC's Annual Scotch Doubles and Social Sunday marked complete); nothing pushed before a dump of production restores into the local copy and matches it.
*Rejected:* moving that night (the new tables, functions and pages do not exist yet); running both models side by side (every feature twice).

## 2026-12-03 — The pause on competition features

*Decided by UV:* from 3 Dec no new league or tournament feature goes into the old model; only fixes for real nights.
*Why:* every feature added now would be built twice, once in each model.
*So:* STATUS rows for competition features are marked "after RD1"; fixes for a night still go in as before.

## 2026-12-03 — In the sport tree, format is how a match is won

*Decided by UV* (on the hand-back panel, choosing between the two readings of "Sport > Discipline > Format"): format is how a match is won (race to 5, best of 3 sets, fastest lap). Knockout, round robin or a league night stays the stage's own setting.
*Replaces:* nothing; it confirms the reading the entry above, "Sport, then discipline, then format", gave as Claude's.
*Rejected:* format as the draw's shape, with how a match is won under it.
*Touches:* `docs/design/competitions.md` §1.1.

## 2026-12-03 — Nothing real is deleted by the move

*Decided by UV:* "Why are we deleting tournaments? We don't have any test tournaments opened right now. Those are real." The tidy-up in "Move everything at once, keeping every id" (above) is withdrawn: Practice tournament and Kat move as they stand, and no tournament's status is changed by the move (marking BC's Annual Scotch Doubles and Social Sunday complete is their director's call).
*Why it was proposed:* Claude read "practice" and "empty" as test data. A guess, not checked with UV.
*Still UV's to choose:* the 13 team matches linked to no fixture, and the 6 frames on pair records (`docs/design/competitions.md` §9.5).
*Touches:* `docs/design/competitions.md` §0, §2, §9.

## 2026-12-03 — The leftover team matches move as they are; the pairs' frames are kept

*Decided by UV* (on the hand-back panel, both as Claude recommended): the 13 team matches linked to no fixture move as they are, matches of their season with no night; and the 6 frames on pair records are kept, each pair's two players becoming walk-ins named from the pair, connectable to an account later.
*So:* every seat of a pair with no linked account gets a walk-in named from the pair (70 on 3 Dec), and each of the 6 frames names both players a side. Nothing from those nights is lost; a player who signs up later gets their frames through the walk-in merge.
*Replaces:* in "Who plays" above, the 6 frames becoming director's results, and the unknown seats staying empty.
*Rejected:* deleting the 13 matches; director's results for the 6 frames (the frames would go).
*Touches:* `docs/design/competitions.md` §2, §9.

## 2026-12-03 — The sport icons

*Decided by UV:* each sport is shown by a line drawing in the hero's style: cue sports by the hero's table with UV's own markings, snooker by the same table with a snooker table's markings, racing by an oval track, padel by the court's markings, its glass in green and its cage grey. Upright, 1px lines, 2px dots; "no logo will ever be used for these".
*Rejected:* the outline of Spa-Francorchamps for racing (drawn, then UV: "remove Spa. Just use an oval style track"); the icons on their side.
*Claude's, detail:* the oval's two edges and its start line; the markings grey, as the hero draws them.
*Touches:* `scripts/sport-icons.js`, `/sandbox/manage/`.

## 2026-12-03 — The moving sport icons

*Decided by UV:* each sport also has a moving icon, dots only, 4px, in the site's colours (cream, not white). The two tables play shots as the hero does, a cream cue ball and two green balls, no trails or shadows. Padel: two cream players, anywhere on their own half, and a green ball hit between them; the ball grows as it rises ("use dot sizes for 3d effect", kept to about 6px at the top), comes off the glass but never the cage, and was slowed. Racing: green, grey and cream dots lapping the oval, spread out. Racing is last in the list. The still drawings are for reduced animations: under less motion an icon is still, and the page shows the moving icons only.
*Claude's, detail:* the shots aim at the pocket's mouth so a 4px ball pots at phone size; beside the cage the padel ball keeps a metre off the wall so it never seems to run along it, and a side glass alone is aimed across the court; the races are measured on the middle lane so level dots sit level; cream is the text colour, so dark in the light theme. They rest when off screen and after two minutes untouched (the ui.md battery rule).
*Touches:* `scripts/sport-icons.js`, `stylesheets/sport-icons.css`, `/sandbox/manage/`.

## 2026-12-03 — Tapping a sport icon: the banner, as a look only

*Decided by UV:* on the Manage page the icons lie on their side ("start with horizontal layout on icons instead and then stretch to fill"), and tapping one stretches it into a banner as wide as the page, as on some pages now; tapped again it goes back. A look only for now ("just animate so I can see what it's going to be like"), wired to nothing. The stretch and the move happen at once, and the stretch is animated, never a jump. As it stretches, the inner markings of the court or table fade to 25% (at first out, then UV: "fade to 25% opacity"), a table's spots and baulk dots with them, so the banner is mostly the outline and the moving dots, which play on throughout ("the animation should not disappear"); they fade back in as it returns. No button pill round an icon and no fade on the tap. Every icon the same overall size. In the moving snooker icon a colour that comes back always comes back on one of the six colour spots.
*Replaces:* upright on this page ("The sport icons", above); the drawings themselves are still made upright, and the page lays them down.
*Rejected:* the upright icon turning on its side as it stretched (built first, then UV asked for the icons lying down from the start).
*Claude's, detail:* "the fade" read as the site's button dots dimming the icon (now off on these buttons) and the other icons fading out (they now go at once). The markings that fade are the grey lines and spots inside (racing's start line too); padel's grey cage is a wall and stays. Stretching keeps the pockets, the D and the padel glass their size and spaces the markings out along the length; the padel rally keeps its pace on a longer court; the snooker cue ball still comes back in the D. The same size: the court and the track are widened a little to the tables' height.
*Touches:* `scripts/sport-icons.js`, `scripts/sandbox-manage.js`, `stylesheets/sandbox.css`.

## 2026-12-03 — The banner's details

*Decided by UV:* the banner holds the same details for every sport, laid out for portrait and for landscape: the event's picture, its name, the series, the venue and the directors, placeholders for now (an icon for the picture, with no ring round it). They fade in as the markings fade out.
*Claude's, detail:* on a narrow banner they stack, centred; 480px wide or more, the name, series and venue sit on the left and the directors on the right. They sit inside the cushions, walls or track, and the drawing also widens (a straight across each end of the oval, a wider court and bed) so the banner is as tall as they need.
*Touches:* `scripts/sandbox-manage.js`, `scripts/sport-icons.js`, `stylesheets/sandbox.css`.

## 2026-12-03 — The race in single file

*Decided by UV:* "a single-file style race instead with lane changing for overtaking".
*Replaces:* the racing dots spread out ("The moving sport icons", above).
*Claude's, detail:* nose to tail on the middle of the track; a quicker dot close behind pulls out to an outside lane when it is free and comes back in once clear, about 13 passes a minute; one that drops back closes up again, so the three stay together.
*Touches:* `scripts/sport-icons.js`.

## 2026-12-03 — Shadows on the sport icons, a test

*Decided by UV, as a test ("prepare to undo"):* hard shadows that cost little ("not right across the page"), moving with the page's light, cast only by what has height: a court's glass and cage, each by its real height (the glass has cage above it, so it casts further than the cage alone), and its net; a table's cushions, onto the cloth only, and its balls; the racing dots only. The padel ball's shadow moves away from it as it rises. Lower light, so longer shadows ("a bit further", twice). Not fully opaque, and over the markings on the ground or cloth, which show through. At most to the icon's edge: a shadow may run into the margin round the drawing, no further.
*Replaces:* "no shadows" in "The moving sport icons" (above), on this page while the test lasts.
*Rejected:* one hard shadow under each whole icon (built first).
*Claude's, detail:* the padel players cast too (they stand 1.8 m); the ball's shadow is the ball's size on the ground, set apart from it by its height and meeting it at the bounce. Heights as shares of the page's shadow: cushion 0.2, ball 0.16, car 0.14, and 0.13 a metre on the court: the back wall and each side's first 2 m panel 4 m (3 m of glass, 1 m of cage), the lower step 3 m (2 m and 1 m), the cage alone 3 m, the net 0.9 m. The light's lowness is one number, `LOW` (now twice those). The shadows are black at 35% in the dark theme, 16% in the light. The net's shadow fades with the net in a banner, and is edged 4px wide so it stays prominent (UV) even when the light falls along the net. Under less motion the dots' shadows go with the dots; the walls' and cushions' stay. Undo: `SHADOWS = false` in `sandbox-manage.js`.
*Touches:* `scripts/sport-icons.js`, `stylesheets/sport-icons.css`, `scripts/sandbox-manage.js`.

## 2026-12-03 — The switch as soon as the work is proved

*Decided by UV:* "NOW! We are switching now." Steps 3 to 5 (the move, the functions, the pages) are built straight away, one after the other, and production switches the moment they pass their checks. "The site should be functional after we are done."
*Replaces:* the switch window in `docs/design/competitions.md` §2 row 17 (a Tuesday or Thursday between 17 Dec and 19 Jan), which was Claude's.
*Rejected:* waiting for 8-Ball Mainstream's break.
*Touches:* `docs/design/competitions.md` §2; STATUS RD1.

## 2026-12-03 — The switch once the reads have moved

*Decided by UV* (in the hand-back panel): production switches when step 4's second stage passes, every read on the new tables. Today's pages then run on the new tables, while today's functions still write the old ones and the mirror (`20261203093325`) copies each write across, so the old tables stay the record: a wrong read loses nothing and its fix ships. §10's new functions and §11's pages follow one at a time on the live site; the mirror and the old tables go when the last write has moved.
*Replaces:* "The switch as soon as the work is proved" (above, the same day), which waited for steps 3 to 5.
*Rejected:* waiting for step 5, the page rebuild.
*Touches:* `docs/design/competitions.md` §2 row 17, §3.11, §10; `competitions-functions.md`; STATUS RD1.

## 2026-12-03 — Stage 3 moves a table at a time, leaf first, the mirror turned round

*Decided by UV* ("Go for all", on Claude's proposal): the writes move one old table at a time. Every function that writes the table moves onto its new table in one migration, keeping its name and arguments, so no page changes; the table's mirror is turned round (a trigger on the new table copies every write back), so the pages' direct reads of the old table stay current until the pages move. Tables move leaf first (standings columns, the other leaves, the match core with fixtures, entries and entities, then creating and settings).
*Why:* the mirror runs old → new only and rewrites the new row from the old one on every old write, so a writer that wrote only the new table would leave the old one stale for the pages, for the writers not yet moved and for `notify-card`. A parent's writers move last because the mirror keeps it current in the new tables for its children's moved writers.
*Replaces:* §10's listed order for the writes (the match core first), which still holds for reasons the reads had.
*Rejected:* each page moving in the same step as its writer (every migration tied to a deploy); new writers that write both tables (two copies of every write path).
*Touches:* `docs/design/competitions.md` §10; `competitions-functions.md`; STATUS RD1.

## 2026-12-03 — Tables need a venue

*Decided by UV* (on Claude's recommendation): setting a competition's tables, or a fixture's, is refused until the competition has a venue, with a message that says so. A table is the venue's (design §8), so the new tables have nowhere to hold a number for a competition played at no venue. No competition on production uses tables without a venue (UV, 3 Dec: Basil's sets none), so nothing is lost.
*Rejected:* a table number kept on the fixture for that case (a second way to say where a match is played).
*Touches:* competitions stage 3, row 3 (`tdc_set_tournament_tables`, `private.tdc_assign_tables`, `tdc_set_fixture_table`, the league fixtures' tables).

## 2026-12-03 — A series keeps a league's venue, side size and match counter; "recurring" is the series'

*Decided by UV* ("Yes to all", on Claude's recommendation, raised while moving stage 3's last writers): `tbl_series` gains `venue_id` (a league's venue: its staff may run it, and each new competition takes it), `side_size` (a league's team size, which each new competition takes) and `next_match_number` (a league's match counter, shared by its seasons, so its codes never repeat; a tournament's stays its competition's). A tournament's "recurring" switch is its series' `recurring`: turning it off for one tournament turns it off for every tournament of the series.
*Why:* today's old rows hold all four, and a league has a venue and a team size before its first season; the design's series held none of them, so moving the league and tournament writers would have lost them.
*Rejected:* keeping them on the old rows until step 5 (the writers could not write them); making a league only together with its first season (a page change, and today's two steps break).
*Touches:* `docs/design/competitions.md` §3.1; competitions stage 3, row 5.

## 2026-12-03 — A fixture keeps "no table" and its notes

*Decided by UV* ("Yes to all", on Claude's two columns added in stage 3, row 3, `20261203155247`): `tbl_fixtures.no_table` (a match set by hand to play on no table, the draw's "No table: held") and `tbl_fixtures.notes` (the reason a tournament player was changed, which the draw page asks for). A29's rule (notes only where a page writes them) holds; a league fixture's notes are still not carried.
*Rejected:* dropping them (No table would mean Auto, and the reasons would be lost).
*Touches:* `docs/design/competitions.md` §3.4.

## 2026-12-03 — Hard shadows, nothing lit, no glow

*Decided by UV:* "let the shadows implemented everywhere be hard shadows instead of soft (except for page edge)"; "nav bar should also only cast a soft shadow"; "no cream or green glow as opposite to shadow anywhere (including page edge)"; "remove the green glow from the page". Every shadow is hard (`--nm-blur` 0) but the page edge's and the nav's; the lit edge is off in both themes (`--nm-lit-alpha` 0); the green light at the top of the page is gone.
*Replaces:* the design's soft 16px shadows with a lit edge opposite (7 Nov: lit 0.05 dark, 0.8 light) and the top glow.
*Touches:* `docs/ui.md`, "The design"; `docs/ui-list.md` items 44 and 45.

## 2026-12-03 — The pool icon plays on a copy of the hero's model

*Decided by UV:* the create page's pool table plays by the hero's rules and draws its balls as the hero does, at real size (ui-list items 47 and 48). *Claude's choice, not yet UV's:* the rules are a third copy of the hero's (`pool-sim.js`, beside `hero.js` and `banner-table.js`), so the hero and the banners were not touched; a change to the rules goes into all three.
*Rejected:* making `hero.js` load the shared model (a change to the home page's working hero UV did not ask for).

## 2026-12-04 — A tournament is created and edited on its own page

*Decided by UV:* "we are not going to design a new page for creating a tournament and editing one. Everything will happen on one page and the director will be able to edit the page in the state that other people will see it. We will manage this through pop-up cards like we implemented for the shop." A tap on a part of the page (the banner's picture, name, details, directors first) opens a card from the foot with that part's controls. Designed one element at a time with UV, on `/sandbox/manage/create/`. "I am redoing the design philosophy so don't make assumptions."
*Replaces:* `docs/design/competitions.md` §11.1's `/competitions/new/` for a tournament, and editing its details on a page of their own (§11.3's tabs). Leagues and the rest are decided as the redesign reaches them.
*Touches:* `docs/design/competitions.md` §11.1; `docs/ui-list.md` items 40, 49 to 51.

## 2026-12-04 — Every pop-up card saves with its own Save button

*Decided by UV:* "A save button must be on each pop-up card. It should take effect as the button is pressed." Nothing a card changes reaches the tournament until Save; closing the card keeps nothing. The controls in each card are the site's existing ones ("Let's just get the controls that we have in the site currently applied to this new system").
*Replaces:* a picture saved the moment it is chosen (Settings since 24 Nov), for the new page.
*Touches:* `docs/ui-list.md` item 50; `sandbox-create.js`.

## 2026-12-04 — Things you press are set in, not raised

*Decided by UV:* "let all clickable elements have inner shadow rather than outer (inset rather than raised)". Every button, link button, tile and card you tap carries the sunken shadow of its old raised size. What only moves or holds things stays raised: knobs, the tab and range thumbs, menus and dialogs, frames, numbers and decorations.
*Replaces:* the 7 Nov rule "Raised: buttons, things you press to open".
*A press* (UV, 4 Dec, asked: "Deeper inset while pressed"): half as far again as the rest's inset (`--nm-pressed`, `--nm-pressed-small`).
*Touches:* `docs/ui.md`, "The design"; `docs/ui-list.md` item 54.

## 2026-12-04 — The dark theme's shadows at 0.35

*Decided by UV* (asked: the hard shadows read as heavy black bands at full black): `--nm-shadow-alpha` 0.35 in the dark theme, from 1. The light theme's stays 0.2.
*Rejected:* keeping 1.
*Touches:* `variables.css`; `docs/ui.md`, "The design".

## 2026-12-04 — A field has no pill

*Decided by UV:* "No more pills around drop downs and text. Just a simple grey line underneath each input is fine with a grey drop-down arrow used for drop downs. Numeric inputs will also lose the pill around." Site-wide: every typed field, native list, date, drop-down and number is its words over one grey line, turning the site's colour while typed in. *Claude's, detail:* field labels and hints moved in line with the words, as the pill they were indented to match is gone; the stepper's chevrons keep their colour.
*Replaces:* the sunken pill round every field (7 Nov).
*Touches:* `design.css` ("Fields", the dropdown, the number input); `docs/ui-list.md` item 51.

## 2026-12-04 — Small controls as tall as a card's title

*Decided by UV:* the card's close frame "same size as the card heading text"; "The same should apply to other elements like the toggle pill size"; "The toggle pill should be the same height as the heading text on the cards". A switch, a three-way switch, a tick's well and a card's back button's frame stand as tall as a card's title capitals (`--card-title-caps`). *Claude's, detail:* the back button's tap area stays a field's size; the shadows on controls this small are cut to a sixth (`--nm-*-tiny`), or the hard band covers them.
*Replaces:* toggles and ticks a field's height (7 Nov).
*Touches:* `docs/ui.md`, "The design"; `docs/ui-list.md` item 57.

## 2026-12-04 — A card closes by a bar at its top

*Decided by UV:* "Replace the cross for closing cards with a horizontal bar at the top of the card", then thinner with a smaller handle. On every card, put there by `TDC.cardOpen`. *Claude's, detail:* pulling the card down by the bar also closes it (past a quarter of its height, at most 120px; short of that it springs back); the bar presses the card's own ✕, kept hidden, so a card that does more on closing still does.
*Replaces:* the ✕ in each card's head (25 Nov).
*Touches:* `docs/systems/foundations.md`, "The cards move"; `docs/ui-list.md` item 58.

## 2026-12-04 — A switch is on in its pill, not its knob

*Decided by UV:* "Do not change the color of the toggle knob when toggled. instead, change the colour inside the pill (drag across)"; the knob solid, the background's colour, filling the pill; the site's green inside; no green past the knob's edge; "a grey outline to the toggle pill but leave the knob alone", then "a grey outline to the knob as well". *Claude's, detail:* the three-way switch follows, filling from its middle stop to the knob, outline too; the outline is a ring just outside the pill, so the knob keeps its size.
*Replaces:* the see-through knob glowing inward when on (7 Nov).
*Touches:* `design.css`, Toggles; `docs/ui.md`, "The design"; `docs/ui-list.md` item 59.

## 2026-12-04 — The space under a heading

*Decided by UV:* the space under a card's title "same as margin below event name in banner", then "a little bigger than right now": `--heading-gap`, 16px from the title's baseline to the capitals of what follows, for both. *Claude's, detail:* the title trimmed to its capitals (as the banner's name is) and the card's height no longer held at a field's height for its buttons; a label or paragraph starting the card is trimmed too, while a field's box keeps its own space.
*Replaces:* the head at least a field's height, with 12px under it.
*Touches:* `credits-card.css`, `.cc-head`; `docs/ui-list.md` item 60.

## 2026-12-04 — The Co-ordinators card keeps each change at once

*Decided by UV:* "remove the save button since every add and remove should be saved as its done". On the create page's Co-ordinators card, Add and each person's cross are kept as pressed; the card has no Save. The other cards keep their Save. Also UV's: the people grouped by role with a line between, a cross on each, role and search in one row with an Add button, the role with no title, and the director role reading "Director". *Claude's, detail:* Add under the row, at the card's width; "Director" is shown by the page alone, the role's name in the database unchanged until UV says otherwise.
*Replaces:* for this card, "Every pop-up card saves with its own Save button" (4 Dec).
*Touches:* `sandbox-create.js`, `whoCard`; `docs/ui-list.md` item 63.

## 2026-12-04 — One frames number for every win condition; timed is a race against the clock

*Decided by UV* (the Win condition card's table: "Race To: 5 | 5 | 9 | 5 | X ... Timed: 5 | X | 9 | 5 | 45m"): a match has one number, its frames, which each win condition reads its own way. Race to n: n to 2n − 1 frames, won at n. Best of n: won at floor(n/2)+1. n fixed frames: all n, won at floor(n/2)+1. **Timed: a race to n with a match clock**, so it can end before anyone reaches n. Free play: no limits. The clock is the site's `max_match_minutes`. **The frames may be 0** (UV: "Setting \"frames\" to zero should set: Race To & fixed frames: *all - / Timed: inf, -, inf, inf, 45m"): 0 is no race, no best of (Claude's, as a race) and no fixed frames; for timed it means the clock alone, with unlimited frames.
*Replaces:* on the create page, the race and best-of numbers kept tied (race to 5 = best of 9). And, once built for real, `docs/systems/matches.md`'s "Timed and free play end when the players say so", for timed.
*Touches:* `sandbox-create.js`, `winCells`, `winCard`; `docs/ui-list.md` item 76.

## 2026-12-04 — A league's standings page is where the LD manages its players

*Decided by UV:* "for league, the standings page will become the LD's manage page for players." A league's players are managed in place on the page everyone sees, as a tournament's details are (above, "A tournament is created and edited on its own page"). *Claude's reading, not yet UV's:* a tap on a team or player in the standings opens a pop-up card, the same card the create page uses for a match's places and a tournament's entries, with a league's own controls (no walk-ins; captain, away, the reserves limit, payment by team or by player). Designed after the tournament's entries.
*Replaces:* for a league, `docs/design/competitions.md` §11.3's `players` tab as a page of its own.
*Touches:* `docs/design/competitions.md` §11.3.

## 2026-12-04 — A tournament's entries are kept at once

*Decided by UV:* on the create page, adding a player or a team, and everything on a player's card and a team's screen (Paid, Move, Withdraw, Remove, a team's name, players and picture), is kept as it is done, with no Save ("At once, as on the Co-ordinators card"; "Everything at once"; "paid and other controls should save automatically (so no save button)").
*Replaces:* for these cards, "Every pop-up card saves with its own Save button" (4 Dec), as the Co-ordinators card already did. The details' cards (picture, name, season, date, venues, win condition, discipline, format, team size) keep their Save.
*Touches:* `sandbox-create.js`, `listPage`, `entryControls`, `teamPage`; `docs/ui-list.md` items 83, 87 and 88.

## 2026-12-04 — A tournament's win condition can be set for a round or a single match

*Decided by UV:* on the create page the TD sets a round's win condition from its heading and a single match's from its box on the bracket; each card has Reset to default and keeps nothing until Save. Reset puts a match back to its round's and a round back to the tournament's; what differs from the tournament's is green; the bracket is the default draw for the confirmed players, the Final alone until a third confirms, and a first round with byes is named "(Prelim)".
*Beyond the design:* `docs/design/competitions.md` §5 cascades rules from series to round; a single match's own setting is a new level below the round. The design takes it when the live page is built (UV, 4 Dec: "Sandbox only for now").
*Claude's, not yet UV's:* a round's setting leaves alone the matches in it that have their own; a setting the same as the one it falls back to is not kept.
*Touches:* `sandbox-create.js` (`drawMatches`, `ruleCard`, `winControls`); `docs/ui-list.md` items 90 and 91.

## 2026-12-04 — Where a tournament's settings live on its page

*Decided by UV:* each setting sits on the card it belongs to. Maximum entrants, entry fee, entry mode and visible to public on the Confirmed card, with their own Save; progression on the Format card; how a side plays and the reserve limit on the Team size card; the status as a badge under the event picture, its card offering Automatic and the five statuses. A team's players are ordered by dragging: the first team-size rows play, the rest are reserves; any number may be captains.
*How a side plays:* Singles, Doubles or Scotch Doubles, the last two only at 2 vs 2; a bigger team plays singles frames. This tells apart two kinds of design §3.2's `together`, and keeps `together` to 2 a side where the design allows 2 to 4.
*No setting for:* walk-ins (the director still adds one by name; players enter through their accounts), and sanctioned (UV marks an event sanctioned himself).
*Claude's:* the Confirmed card's settings are a screen of their own, slid to from the card's foot, so its at-once adding never sits beside a Save.
*Touches:* `sandbox-create.js` (`entrySettingsPage`, `formatCard`, `teamCard`, `teamPage`, `statusCard`); `docs/ui-list.md` items 92 to 96.

## 2026-12-04 — Editing in place is how the site manages things

*Decided by UV:* the way the create page works (one page in the state everyone sees it, edited through pop-up cards) is the project's philosophy from here on: "I think this is a big upgrade on how we did it before". UV asked for it to be compiled into the project, and for the UI parts made with him to be written down so they are reused without his describing each again.
*So:* `docs/design/in-place-editing.md` holds the rules (§1, each marked UV's or Claude's) and the parts (§2: what each is, its code, UV's ui-list items); CLAUDE.md §5 carries it as idea 10 and §3 has every milestone update the parts list.
*Claude's:* a file of its own in `docs/design/` rather than more of `docs/ui.md`, which describes the live site's look and points to it instead.
*Touches:* `CLAUDE.md` §3, §4, §5; `docs/ui.md`, "The design"; `docs/STATUS.md` §5.


## 2026-12-04 — The whole site is adapted to the create page's design, through two sandbox pages

*Decided by UV:* the create page's look is "the new UI that we need to adapt the entire site for": not final, but the way to work through everything and stop pages drifting apart. Read it as it is: no page cards, no glow, no soft shadows. `/sandbox/` is cleared and holds the new design as it stands (the banner, the settings cards, the players, the bracket); `/sandbox/outstanding/` holds every other element set on the site, each in its own card, as a player sees it today, with no controls on the page. UV says what each becomes; a redesigned set moves to `/sandbox/` and leaves the outstanding page.
*Rejected:* copying the old sandbox main page (UV: "Clear it and start again").
*Claude's:* `/sandbox/` is drawn by the create page's own script over a copy of its few empty boxes, so only those boxes can differ; the outstanding sets are static markup copied from the code that draws them, one file a part of the site (`src/_includes/outstanding/`); screens that take the whole viewport (the TV pages, the match stage) are small pages shown in frames.
*Touches:* `src/sandbox/index.html`, `src/sandbox/outstanding/`, `scripts/sandbox-outstanding.js`, `sandbox.css` (`.os-*`); `docs/ui-list.md` item 97.

## 2026-12-04 — A double knockout ends with a Grand final or a Plate

*Decided by UV:* the director chooses how a double knockout ends: a Grand final, or a Plate ("which will dictate how the brackets are handled"). The Plate is played by those beaten in the main event's first round. The create page draws every format, and where the losers' side meets the winners' the bracket shows the join.
*Rejected:* a Plate of everyone knocked out of the main event (a second losers' side under another name).
*Claude's:* with a Plate the main event has no third place and no reset; a first-round match against a bye beats nobody, so the Plate waits for two real first-round matches.
*Touches:* `sandbox-create.js` (`formatCard`, `knockoutOf`, `plateOf`, `doubleOf`); `docs/design/tournament-formats.md` §3; `docs/ui-list.md` item 102.

## 2026-12-04 — On the tournament's own page the director fills the draw; filling asks to start

*Decided by UV:* on the new page the draw is not made by itself: the bracket shows the format's shape until the director taps its empty space and presses Shuffle and fill. This reverses 28 Nov's "the draw makes itself" for the new page; the live site is unchanged until the page is built. The director then drags players between matches; no switch for a manual mode. When the draw is filled the site asks whether the tournament is now Under way; yes hides the players section and leaves the filled bracket.
*Rejected:* a manual-mode switch with a Start button making empty places (UV withdrew it in the same message).
*Claude's:* knockouts first; Finished hides the players too; the draw follows the confirmed until play as the live draw does; after a Prelim a Plate takes the first full round's losers, the Prelim's losers out (for UV to confirm).
*Touches:* `sandbox-create.js` (`runCard`, `placesNow`, `sideRow`, `byeBox`, the drag, `plateOf`); `docs/ui-list.md` items 105, 106.

## 2026-12-04 — A drawn match is played from its box; the box shows only the players

*Decided by UV:* once drawn, a tap on a match opens its card to start it, enter scores and set the lag, the live draw's way (Start match first, a draft on every change, Publish settles), and the empty space opens Run the draw with the live controls, its shuffle repeatable and animated. A drawn box shows only each player's picture, name (display name, else first name) and score; a match with its own win condition is outlined green.
*Rejected:* scores on any match with both players and no Start (offered on the panel).
*Claude's:* Fill the first round and Who goes in left out (the draw places the confirmed by itself); Clear result undoes this match only; a walkover's loser does not drop to the losers' side; Send back and Use the frames left out.
*Touches:* `sandbox-create.js` (`runCard`, `matchPage`, `rulePage`, `SRC`, `outcome`, `sideView`, `flip`); `docs/ui-list.md` item 107.

## 2026-12-04 — Whether matches start on their own is a Format card setting

*Decided by UV:* "The matches start on their own setting should also be in the format card pop-up." The live rule of 2 Dec (a match starts when a result gives it both players), there always on with winners advancing automatically, becomes a switch beside Moving between rounds. On, "every match should populate and update automatically as set in settings (including double elimination)": once the first round is started, every later match starts when both its players are known, two players from byes included (the live draw holds those for Start round).
*Claude's:* on by default (the live behaviour); hidden under manual progression, where nothing starts by itself; the first round still waits for Start round (28 Nov). Not on the live site: the column and `tdc_resolve_draw` honouring it come when the page goes live.
*Touches:* `sandbox-create.js` (`formatCard`, `startArrivals`, `arrivals`); `docs/ui-list.md` item 109.

## 2026-12-04 — The create page draws every table format: a cross table, a Rounds view, the knockout made from the tables

*Decided by UV:* a switch over the draw turns the bracket into a Rounds view (a row a match, each side drawn in to the middle). A round robin's bracket view is a cross table, players down and across, each square the row player's score, points at the row's end, a table a meeting; it is filled and shuffled as a knockout is. Groups then knockout built the same way, a table a group. On the panel: a table format's matches are played from the Rounds view or a square of the table; with matches starting on their own, a round-robin match starts once neither player has an earlier match to settle.
*Rejected:* the live draw's standings table (Played … Points) as the bracket view (built, then replaced the same turn: UV wanted the cross table).
*Claude's:* the points every meeting's, on each meeting's table; a level score publishes where the rule can end level (fixed frames, timed, free play), the page having no Draws allowed; a rest shown as a bye in the Rounds view; the knockout's first round waits for Start round; ranking for the knockout the live default (points, +/-, frames won), shown only in Make the knockout's question; a round robin's top N built with groups as one group.
*Touches:* `sandbox-create.js` (`roundsOf`, `robinOf`, `robinTable`, `crossCell`, `circleRounds`, `poolPlaces`, `qualifiers`, `koFromTables`, `runCard`, `arrivals`); `docs/ui-list.md` items 110–113.

## 2026-12-04 — The knockout after the tables fills itself, group by group

*Decided by UV:* "Once winners are known in a group for knock-out the bracket matches should be filled automatically. This will only happen once all matches in a group are completed." Each knockout place says where its player comes from ("A1") until every match of that group is settled, then holds the one its table puts there; a group settled fills while another plays on. "Keep the make the knockout": it still lays who goes through as the tables stand, and its places then stand in place of the filling. The knockout's matches, its first round too, "should start automatically if set in settings" (the Format card's switch); off, Start round.
*Rejected:* filling only when the director presses Make the knockout (4 Dec, ui-list 113); the knockout's first round always waiting for Start round (the entry above).
*Claude's:* a round robin's top players fill the same way, the table one group, its places "1st", "2nd"; a group result changed after it filled empties its places again until settled; Make the knockout hidden once any knockout match is started, however it was filled.
*Touches:* `sandbox-create.js` (`seedSources`, `poolSide`, `koFromTables`, `plateOf`, `arrivals`, `runCard`); `docs/ui-list.md` item 113.

## 2026-12-04 — Entering and the players on the tournament's page

*Decided by UV:* a full-width entry button at the top of the players; a press made while signed out is done once signed in, without a second press; the button will carry more (the fee, a way to pay). Walk-ins pasted always go to Interested. Paid always means Confirmed, and shows as a tick on the player's picture. Connecting a walk-in to an account and the second buy-in live on the player's card; the second buy-in needs no setting. **Remove deletes outright**, whatever the player has played.
*Rejected:* the live "Paid also confirms" setting; a setting for the second buy-in; withdrawing in place of removing someone who has played.
*Claude's:* the button's second line the fee and places left; leaving Confirmed takes Paid off; Buy in again shown on a confirmed player once a match is started, in a draw that knocks out (the live rule); connecting stays waiting for the account's owner, as live.
*Touches:* `sandbox-create.js` (`entryRow`, `enterAs`, `readMe`, `entityFace`, `entryControls`, `connectBox`, `buyInBox`); `docs/ui-list.md` items 115, 118–121.

## 2026-12-04 — Editing the draw on the tournament's page

*Decided by UV:* any place on the draw is dragged anywhere, in the bracket and the Rounds view, as the live draw does (a swap within a round; into another round a rewire, the player going through); a round's matches are added and removed in its card; changing the format warns that the draw and every score go; Clear result as the live site's. The live "No one" empty draw is not needed: the bracket shows before it is filled.
*Rejected:* locking the format once play starts (the live Draft / Live badge), in favour of the warning; an empty-draw choice.
*Claude's:* the bracket's lines do not follow a rewire, the place saying "Winner of …"; a player moved out of a settled match leaves its result and goes in too (the second buy-in's placing); the format warning covers every option that makes a different draw.
*Touches:* `sandbox-create.js` (`dropOn`, `roundMatches`, `clearSteps`, `clearForward`, `formatCard`, `knockoutOf`, `placeLane`); `docs/ui-list.md` items 122–125.

## 2026-12-04 — Tables, and standings once under way, on the tournament's page

*Decided by UV:* of Claude's suggestions, build the tables in use on the Venues card (tables belong to a venue), "Table n" on each match for everybody, a Table row on the match card, a strip of the tables above the draw, dragging a match onto a table, and the live handing out. Once under way, the players section becomes standings rather than hiding.
*Claude's:* one field for the first venue's tables (as live keeps them); the standings' columns (P, W, L, +/-, a table format's D and Pts) and order (still in first, the knocked out grey); a tap on the standings opens the Confirmed card; nobody enters once under way (the live question on STATUS §5 still open).
*Touches:* `sandbox-create.js` (`assignTables`, `tableUse`, `boxTable`, `cardTable`, `setTable`, `tablesStrip`, `venueCard`, `standingsView`, `drawLists`, `redrawMatches`); `docs/ui-list.md` items 128–129.

## 2026-12-04 — The standings' columns are set as the live site's, from the space round them

*Decided by UV:* a tap on the empty space round the standings opens their settings; "columns settings should be like live site for now": the live columns builder (a column's name and equation from buttons, moved, removed, a rank order; the defaults put back), kept at once as there.
*Rejected:* Claude's first card (a switch a column and an Order by select), replaced the same turn.
*Claude's:* a row still opens the Confirmed card; the knocked out grey at the foot or hidden, a choice under the columns.
*Touches:* `sandbox-create.js` (`standingsCard`, `standingsView`); `league.css` (the builder's `.tdc-card` rules also for `.cc`); `docs/ui-list.md` item 130.

## 2026-12-04 — Running a series without leaving the page; a finished match's summary

*Decided by UV:* nothing about running a tournament may send the user to another page; Claude's answer built: Next tournament and History on the Season name card (the series' own), Delete on the Status card. A finished match's card opens on its summary, with a button to the match page, the director's controls under it.
*Claude's:* the next one a week on, its officials and settings carried over, its players not; an earlier tournament shown read only in place; Delete leaves a new empty tournament and keeps History; the match page's button on every match with both players.
*Touches:* `sandbox-create.js` (`seriesBox`, `drawViewing`, `replaceEvent`, `drawAll`, `statusCard`, `matchSummary`, `matchPage`); `docs/ui-list.md` items 132–133.

## 2026-12-04 — The tournament page is built as designed on the sandbox, behaviour included

*Decided by UV:* "I want the page to be implemented as we designed. If that means re-implementing all functions, then so be it. The page should be clean, no errors, etc."; "if the better plan is to port and make sure all will work as we designed". The real tournament page (`/competition/?c=`, unlinked until UV links it) does what `/sandbox/manage/create/` does. Its drawing is ported into shared parts. The rules the sandbox fakes in the browser (who goes through, matches starting on their own, tables handed out, groups filling the knockout) become database functions, each tested against what the sandbox does. Where today's functions behave otherwise, new ones are written.
*Replaces:* for this page, `docs/design/in-place-editing.md` rule 11's "behaviour taken from the live page; nothing is ported from the sandbox", CLAUDE.md §9's "behaviour identical; only the drawing changes", and `docs/design/competitions.md` §0 rule 5 ("today's look, nothing new").
*Claude's:* the new functions take the design's names (`competitions.md` §10, §11.4) and today's stay untouched, so the old tournament pages work unchanged until the switch; once a part is live, design carries on on the real page and the create sandbox goes when the page matches it (UV did not answer this one). The plan, the process and the ledger: `docs/design/competition-page.md`.
*Touches:* `docs/design/in-place-editing.md` rule 11 and §4; CLAUDE.md §9; `docs/design/competition-page.md`.

## 2026-12-04 — What someone who does not run a tournament gets on its page

*Claude's, accepted by UV* ("As you assumed. Go."; the plan's Q1): someone who does not run the tournament opens only the QR's card and, once the draw is built, a match's summary; every other tap does nothing for them. The tiles look the same for everyone (the page is the same for everyone) but are not pressed.
*Claude's, stated at step 1 for UV to overturn* (Q2 to Q4; UV had not seen these when he said "as you assumed"): an empty part of the banner shows its label ("Season name", "Venues") only to whoever runs it, so it can be filled, and is left out for anyone else (in-place-editing rule 3: no empty places); the banner shows the status and every official, with pictures, to everyone (the public poster already shows its officials); a Swiss tournament shows as Swiss, with nothing to run it until Swiss comes back.
*Rejected:* a read-only card for every part (more to build, little to read in it); the placeholders for everyone, as on the sandbox, where everyone is the director.
*Touches:* `scripts/competition.js`; `scripts/parts/banner.js` (`view.placeholders`), `parts/fields.js` (`open: null`); `docs/systems/competition.md`.

## 2026-12-05 — The dots: dots only, on what was tapped, input first

*Decided by UV:* the dots cut down and made light: just dots, no trails, glow, blur or anything else drawn; only animations of three or four dots (they may change size, turn and move); every light new animation turned on; no cruise, they appear on the tap and are gone when the call is back; **all input reacts first and then completes the network call**, so the user can move on; pool animations first; each dot casts the site's hard shadow; the 3D look kept. "I'm not precious about the existing animations."
*Replaces:* one travelling set for the page that flew to a target, traced its result and raced its ring (26 Oct), the 34 solo and group moves, a target dimmed and its change held back until the answer (26 Oct), and every change getting the dots for at least 0.2 s (28 Oct).
*Claude's, for UV to overturn:* each target has its own dots, since nothing travels; no call, no dots; a target is neither dimmed nor blocked while it waits (something loading with the page is still hidden until it is back, 28 Oct); on a filled target the dots take its words' colour; the old moves that put a dot on a spot still taken were redrawn (Over and Under became one swap, Shoot goes a full lap, Jitter dashes together); pool picked three times as often; pool balls about twice a real ball's size against the table so they read on a small ring; the picker's selection is kept in the browser and copied out, not saved to the site.
*Rejected:* scenes made of more than four dots, or that need lines, floors, tables or shapes drawn (the picker's other 122; in git before 5 Dec).
*Touches:* `scripts/dots.js`, `scripts/dots-scenes.js` (new), `stylesheets/dots.css`, `variables.css` (`--dots-*`), `tdc-controls.js`, `league-nav.js`, `tournament-nav.js`, `league-card.js`, `match.js`, `pull-refresh.js`, the two sandboxes; `docs/systems/dots.md`; the old spec to `docs/archive/`.


## 2026-12-05 — The tournament page runs on the live functions: the port

*Decided by UV:* "we are looking for proof of concept. That page should be fully functional and ready to replace the old tournament pages"; "finish the full port please. My new UI but all functionality working with the live DB". So the page is the create sandbox's script with its dummy tournament replaced by the live database: every part drawn from the live reads, every change made with the live `tdc_` functions today's tournament pages call, both pages working on the same tournaments.
*Replaces:* 4 Dec's "the new functions take the design's names and today's stay untouched" (Claude's), and building it step by step over several chats.
*Claude's, for UV to overturn:* where the sandbox and the live database differ, the live function's behaviour stands (the plan's §8.0 c lists each: a played match kept off the draw rather than deleted, a played player withdrawn rather than removed, a walkover's loser dropping, a day with no time kept at midnight); what the live database cannot hold is said on its card, never kept or dropped quietly (teams, the Plate). Three the design needs were added to the database for it: the season's own name (a series follows its first tournament's name until given its own), matches starting on their own as a switch (on by default), and a match's own win condition before it is made (kept on its place, laid over the round's when the match is made).
*Touches:* `scripts/competition.js`, `competition/index.html`, `scripts/parts/card.js`; `tools/page-check/` (`check.mjs` answers a page's questions; `competition-run`, `competition-formats`); `docs/systems/competition.md`, `docs/design/competition-page.md`.

## 2026-12-05 — The tournament page replaces the old ones

*Decided by UV:* "we should already have replaced the existing tournament page with the new one"; "Existing tournaments should be fine to show in the new UI". Every tournament link opens `/competition/?c=` and every old address forwards there, with no way back to the old controls ("Forward, no way back"); no link from the page to the TV's follow page or the poster for now ("Leave out for now"). The old draw page's poster settings (hiding the poster too), seeds and inserting a round go with it until each has a card.
*Also UV, 5 Dec:* the compact switch above the standings' heading; compact standings set the table aside for its players in its order, a picture and name each, in columns ("compact view should hide the standings table basically and show just player pics and names in columns"); the standings' rows no taller than a picture needs; each standings name green while still in, yellow while playing, grey once out; a tap on a player in the standings puts them in focus, the rest of the standings and the draw faded ("just keep the selected player's progression in focus"); a second tap on the player in focus ends it ("should undo the focus"); the tables moved from a strip above the draw to a card of their own under it, each a small upright outline of the hero's table, as many to a row as fit, a free one grey ("the table outlines don't need to be big"); a tap on a table or beside them opens the Tables card, which now holds the tables in use (moved from the Venues card); a match card's table just under the card, and only while that match is being played; the Tables card changes each table's match, and a tap on one table opens that table alone; any match may be given a table, a finished one afterwards without moving anyone (migration `20261205160104`), so the numbers stay on matches for later statistics; a table shows in use only while a match on it is being played, the handout unchanged.
*Claude's, for UV to overturn:* a tap beside the standings also ends the focus; their name bold in their matches, not coloured, so a lost match still reads as lost; each table's number on the bed and its players under; the Tables card's rows kept at once and Tables in use on a screen of its own with its Save, so no Save sits beside them; Free on a table holds its match with no table; for anyone who cannot set tables, a table with a match opens it; while any card has a table under it, every place in the bracket gets the same room so the lines still meet each card's middle. Under way the Confirmed card (Paid, buy-ins) now has no way in (STATUS §5).
*The match rules (UV, 5 Dec):* drawn as the bracket, Breaks on the Discipline card (Record who breaks over B&F, rB&F and GB; B&F turns rB&F on; GB yellow), Draws and Timing on the Win condition card (Draws allowed over the ways a level match is settled, grey while draws are off, UV; the Shot clock over its numbers); grey until on, the lower cards waiting on the top one; kept with the discipline in the tournament's rules. *Claude's:* GB on turns B&F on and B&F off takes GB off (TDCMatchDef plays GB only with B&F); Draws allowed open in every format (UV, 5 Dec: "remove the lock on draws allowed"; the database turns draws off on a knockout match when it is made); the shot clock's numbers are steppers on their cards; the match clock stays on the Win condition card. Not yet on the page: who breaks after the first frame, Break & finish needs the breaker, When time runs out.
*The draw's colours and spacing (UV, 5 Dec):* cards, lines and round names grey until played, yellow while played, green when finished, in the bracket and Rounds; replaces round names always green (UV, 4 Dec) and a card's own-rule green outline (the round's rule line still shows it). The longest column's cards as close as they go, the others sharing its height. *Claude's:* the longest is the column with the most cards, a tie to the later one; a pair taller than its share spills into the empty places beside it (an invisible bye place no longer spreads the longest column); each match draws its own half of the joined line, in its own colour; byes stay grey; a round with a table under a card gets room for it alone.
*The banner and the players' view (UV, 6 Dec):* the event's details and its rules document on the banner (a tap on its empty space; the rules on a screen of their own), the short code under the QR (a director's tap changes it); the players' view a switch of three, Entries, Players, Standings. Seeds and inserting a round later (BACKLOG); Swiss left out. *Claude's:* the Details card's rows; the document the old Rules tab's words (`parts/rules-sheet.js`), read by anyone signed in; until somebody chooses, Entries before play and Standings under way, a choice kept in the browser; the knob's icon list, grid or podium; nobody out before play.
*Active only (UV, 6 Dec):* a plain switch beside the Rounds one, always shown, for a director to focus on the tournament as it stands: finished matches go, every match being played or still to come stays ("An upcoming match should not be counted as inactive"). Byes go too (UV: "Byes can be counted as inactive"). *Claude's:* a bracket column with nothing left goes and the rest close up, a card gone from a column that stays keeping its place so the lines stay straight; the choice kept in the browser.
*Active only, further (UV, 6 Dec):* the bracket packed in it (laid out again from the first round still in play, a match with no feeder showing under the one before with no line in, feeders kept level with what they feed where they can be); a switch over the players too (Entries Confirmed alone, Players and Standings without the knocked out), the two apart ("The toggles should behave separately"); yellow when on; the Bracket/Rounds switch green in either place. *Claude's:* a double knockout keeps its columns rather than being packed; a lone feeder is the one moved, a match with two keeps them where they are.
*A format change on a played draw, said plainly (UV, 6 Dec: "The warning I got there was incorrect. It said matches already played would be kept"):* the Format card's question now says the draw is deleted, the matches made come off it with their scores kept but no longer shown, a new draw starts empty, and the page cannot undo it. Basil's 27 Nov draw, cleared that way, put back from the 3 Dec backup by migration `20261206074424`.
*Rejected:* the old draw page kept behind `&old=1`; the TV and poster links on the QR card (both Claude's suggestions).
*Claude's, for UV to overturn:* an old address with no id goes to the tournament list; `&mode=rounds` is carried to the new page, which honours it (UV, 2 Dec: the QR's Rounds view). Forced, not chosen: the TV's follow page draws the old draw page in its frame (`&tv=1`), so that one visit does not forward.
*Touches:* `tournaments/bracket/`, `manage/`, `new/`, `tournaments/index.html`; `tournaments.js`, `nav.js`, `venue.js`, `match.js`, `tournament-my-match.js`, `competition.js`, `sandbox-create.js`, `sport-icons.js` (`svg`: tight, turned), `parts.css`; page checks `tournament-bracket` (now the forward), `tournament-tv`, `sandbox-create-underway`, `competition-run`.

## 2026-12-06 — A tournament's short link opens the tournament page, for everybody

*Decided by UV:* "Send it to /competition/?c=<id> instead, no matter whether the poster is hidden." The banner's QR is `/T-<code>`, and players who scanned it landed on the old poster. The page itself decides who may see it (signed out, a tournament not visible to the public asks for a sign-in), so the link no longer checks the poster or who is part of it.
*Replaces:* 9 Nov's table (`docs/design/short-links.md`, "What a code opens"): strangers to the poster, anyone running or entered in it to the draw, and "Poster not shared yet" while the poster was hidden.
*Also UV, 6 Dec:* an official cannot be added to a tournament not saved yet; the Co-ordinators card says to name it first, and `tdc_add_competition_role` refuses a null tournament in words, because the site owner's rank is 100 even with no tournament and the permission check let it by.
*Touches:* migration `20261206100348`; tests `066`, `144`; `competition.js` (`whoCard`); page check `competition-run`.

## 2026-12-07 — Squares: the number over the finger, the number box beside them, and nothing else gets a box

*Decided by UV (6 Dec, taken down in `docs/design/new-ui.md` §1 rule 6, §2 and §3.2):* where a count is set on squares, the number shows above the finger while it drags or taps, so whoever sets it always sees what they are setting; where a director sets it the number box stays beside the squares, so a director can type instead, the two following each other, and a number the bounds cannot take turns the box red, is said why on the card's line and is put back when the box is left. Only the squares keep a box: the draw's cards and lines stay exactly as built, every function there being covered.
*Claude's, built in P1 for UV's check at the end of the run (each with where to see it in `new-ui.md` §9):* the box is the site's own stepper; a tap on a square that cannot be reached changes nothing and says why, a drag onto one stops at the most there is; a refused number goes back to what it was rather than to the nearest allowed; the why stays on the line until the next good change; grey filled squares for a lost frame and a published loser, a level published match both green; timed with no target counted as free play; a rule tree of more than two levels laid as its top card, a wide card holding the choice, then the row; the hour bar's second stretch made by splitting the first; the range calendar's taps (the first night, the last, then a tap outside moves that end and a tap on a night skips it); the message pill's part given the pill's own element, its page placing it.
*Rejected:* a number field of the part's own beside the squares (a second look for a number on the site).
*Touches:* `scripts/parts/squares.js`, `time.js`, `podium.js`, `person.js`, `rule-tree.js` (the 5 Dec tree moved out of `sandbox-create.js` and `competition.js`), `common.js` (`message`), `parts.css`; `match.js`, `match.css`, `match/index.html` (the message pill through the shared part, proved the same before and after); `/sandbox/` (`sandbox-parts.js`); page checks `sandbox-parts`, `match-message`.

## 2026-12-07 — The new UI on the tournament page: Claude's choices in P2

*Decided by:* Claude, none of it ruled on by UV. Built under the run's rule (UV, 6 Dec, `docs/design/new-ui.md` §0: no questions mid-run; where something is not settled, the most reasonable reading, built so it is easy to change, recorded as Claude's). Each is in `new-ui.md` §9 with where to see it, for UV's check at the end of the run.
*What:* (1) How a director knows what can be tapped (`new-ui.md` §7 item 5, an assumption of the run): each part that opens a card for them is outlined once as the page opens, and "See it as a player" on the Status card turns their controls off. Seen as a player the page is read as a player reads it, not only locked, so it is truly what a player has; a pill says so with the way back, and the status badge then opens the switch alone, because nothing else on the page would say why the controls had gone. (2) The places meter counts an interested entry as taking a place, as the database does, and goes once play starts. (3) The match clock stays the Win condition card's own control and the Timing tree's top card shows it, so one number is never set in two boxes; a clock on a race, best of or fixed frames is still not offered (that is UV's open question, `competition-page.md` Q12). (4) The approval tree is a screen of the Co-ordinators card called "Scores and approval"; a dispute window kept as a number no chip has is a chip of its own, so opening the card never changes what is kept. (5) A score's squares for a win condition with no frames set are free play's.
*Why:* each keeps what is stored visible and unchanged until somebody chooses otherwise, and keeps the page as a player sees it (in-place-editing rule 3).
*Rejected:* a second number box for the match clock in the tree (P1's drawing on the sandbox, where no card holds the clock); snapping an off-chip dispute window to the nearest chip (a silent change); only locking the controls when seen as a player (the director would still see Paid, the withdrawn and the empty parts' labels, which no player does).
*Found on the way, fixed:* a list's card and the standings card opened for anybody (4 Dec's decision gives anyone else the QR, Details and a match's summary only). *Found, not fixed:* a round's own win condition is kept as a whole ruleset, so that round does not take the tournament's later breaks, timing or approval; and the entry button's "places left" counts Confirmed alone. Both are UV's (`new-ui.md` §9).
*Touches:* `competition.js`, `competition/index.html`, `parts/rule-tree.js` (`timing`'s clock, the window's own chip), `parts.css`; test `150`; page checks `competition-run`, `competition-full`.

## 2026-12-07 — A league season on the tournament page: Claude's choices in P3

*Decided by:* Claude, none of it ruled on by UV. Built under the run's rule (UV, 6 Dec, `docs/design/new-ui.md` §0); each is in `new-ui.md` §9 with where to see it, for UV's check at the end of the run. UV's own: the chunk itself (the P3 prompt, `new-ui.md` §5.1, §5.3, §5.4).
*What:* (1) A league season answers `tdc_competition_view` through its own private function, branched ahead of the tournament's text, and its players and standings come through the league's own reads, so a tournament's answer cannot change and test 069's rule for who sees a season is kept where it already lives. (2) A season's notes and its schedule settings (the night of the week, every week or two, skipped nights, the time, the season format, Each pair meets, Matches a night) are two new columns on the competition with their own writers: the design shows them and nothing kept them (a league's notes were dropped on 3 Dec, A29). (3) The page keeps its two list names, Interested and Confirmed, for a league's name down and in the league; a league has no Automatic status. (4) Paid confirms in a league (`new-ui.md` §7 item 1) is the season's own switch on Entry settings, off for a new season as today. (5) Away and Suspend are offered in a team league only: the database refuses both for a singles league's player, and no rule was built for it.
*Why:* each uses what today's league functions already do, so a league runs the same from the old pages and the new one until the old ones forward.
*Rejected:* opening the tournament's entry reads to a league (two rules for who sees a season's players); keeping the schedule settings in the browser until the nights are built (lost between a director's phone and laptop); a control that the database always refuses.
*For UV (`new-ui.md` §9):* whether a note is the season's or the league's; whether Paid also confirms starts on; whether a singles league needs Away and Suspend; that a league keeps no maximum, fee or pay-by; what New season carries over.
*Touches:* migration `20261207110424`; tests `151`, `145`; `competition.js`, `competition-settings.js`, `competition/index.html`, `parts/league-rules-sheet.js` (new), `parts/person.js`, `banner.js`, `common.js`, `parts.css`; `tools/page-check/` (`lib.mjs` and `check.mjs` on Windows, `seed.mjs`'s leagues, `pages/competition-league.mjs`).

## 2026-12-07 — Claude Code commits on production; it never pushes

*Decided by:* UV
*What:* Claude Code commits its own work: on `production` only, once a task's checks pass, one commit per task, with the subject and body as before. It never pushes, never commits to `main`, and never amends, rebases, resets or merges; `.claude/settings.json` blocks those and allows a commit. A migration is committed with its code and pushed to the database by UV. Claude in claude.ai does not commit. An unclean tree at the start of a task is said in one sentence, with the question whether to commit what is there.
*Why:* UV gave the rule, not a reason. *Claude's reading:* in the new UI run UV was already committing each session's work without checking it (`docs/design/new-ui.md` §0), so the commit was a step of his with nothing of his in it.
*Replaces:* the "Unchanged" line of 21 Oct 2026, "Commit messages carry a body, not just a subject" ("Claude still never commits or pushes. The message is handed over; UV commits"); that entry's rule on the message itself stands. Also the wording of `new-ui.md` §0 as written on 6 Dec ("UV commits between sessions without checking").
*Kept as it was:* pushing, `main`, and the database are UV's; nothing reaches the live site or the live database without him.
*Touches:* `CLAUDE.md` §1, §3 step 7 and §9's stop-hook line; `docs/design/new-ui.md` §0; `.claude/settings.json`.

## 2026-12-07 — The tournament's TV page: `/competition/tv/`, opened from the QR card

*Decided by UV (7 Dec):* a TV page for a tournament in the new UI: the whole draw in the main space with cards as wide as the names need, how players get to their match ("scan and their match will open automatically" once it has started), Active only at the draw's top right, the pool table playing under the draw on this page only, the name across the side with the details at the banner's spacing; then "implement on the site. allow user to open from the QR code pop-up".
*Claude's, not ruled on by UV (STATUS §5):* it is the tournament page's own script on a second page, always seen as a player, rather than a page with drawing of its own, so the TV can never show a draw the tournament page does not; the side column at the left; every size from the screen, a big draw shrinking rather than scrolling; the words of the steps; before play the QR opens the tournament, once under way my-match, as the old follow page's did; the tables' card off unless asked for in the address.
*Why (Claude's reading):* one drawing of the draw means a fix to the tournament page reaches the TV. The steps under way have no "sign in" because my-match shows the draw to anyone signed out instead of asking.
*Rejected:* redrawing the old follow page's frame around `/competition/` (a page inside a page, sized twice); a TV switch on the tournament page itself (a director's controls one tap from a public screen).
*Touches:* `competition/tv/index.html`, `competition-tv-seed.js`, `competition-tv.js`, `competition-tv.css`; `competition.js` (`tellDrawn`, `qrCard`, `packBracket`), `sandbox-create.js` (`packBracket`), `parts.css` (the tables compact, the QR card's button); `/sandbox/tv/`; page check `competition-tv`.

## 2026-12-07 — A league's nights on the tournament page: Claude's choices in P4

*Decided by:* Claude, none of it ruled on by UV. Built under the run's rule (UV, 6 Dec, `docs/design/new-ui.md` §0); each is in `new-ui.md` §9 with where to see it, for UV's check at the end of the run. UV's own: the chunk itself (the P4 prompt: the nights and running them, the old league pages forward, a blank league page).
*What:* (1) A director's score for a league match is the tournament's own record (`tbl_match_result_override`), a draft as it is typed and final on Publish; the league's standings count a published one, and a walkover is one at the win condition to nothing, kept with the reason Walkover. (2) A league's tables are the season's own, given to each match when the schedule is made and changed by hand after; none are handed out as matches finish. (3) A night's own rules are kept on its stage as the keys that differ from the season's. (4) A stranger may ask which kind of competition an id is (`tdc_competition_kind`) so a missing or private league link says "league", and the public standings say who is still in the league. (5) The old league addresses forward with `&k=league`; `/leagues/new/` opens a blank league page that makes a singles league whose players confirm themselves, for a venue's owner only.
*Why:* frames stay the only record (idea 1: a director's score is its own visible record, never written onto the match), and one record for both kinds of competition means the match card, its squares and its colours are one piece of code. A night's rules as overrides let a later change to the season's rules still reach the night.
*Rejected:* finishing a league match through `tdc_approve_card` (a tournament's card, with no captains to sign in a director's entry); a second override table for leagues; a night's rules as a whole ruleset (the fault found in a round's rules in P2).
*For UV (`new-ui.md` §9):* a team league's teams have no page until P5, so nothing of this goes to `main` before then; whether tables should hand out as matches finish; the database's "signed by both captains" for a director's published score when a schedule is cleared; whether the site's links should point straight at the new page.
*Touches:* migration `20261207140411`; tests `152`, `069`; `competition.js`, `competition/index.html`, `parts/time.js`, `parts.css`; the five `leagues/*/index.html` forwards; `league-rules.js` and `_includes/league/rules.html` deleted; `tools/page-check/` (`competition-nights`, `leagues-forward`, `competition-missing`, `competition-league`, `seed.mjs`, `check.mjs`).

## 2026-12-07 — Team leagues and the other two season formats: Claude's choices in P5

*Decided by:* Claude, none of it ruled on by UV. Built under the run's rule (UV, 6 Dec, `docs/design/new-ui.md` §0); each is in `new-ui.md` §9 with where to see it, for UV's check at the end of the run. UV's own: the chunk itself (the P5 prompt: team leagues, the Team size card, nights as tournaments counted on read with points for places, made on the night with Who's here and Pair them, no new player-referencing table if it can be helped), and that Away and Suspend stay refused in a singles league.
*What:* (1) A tournament night's draw is a tournament of its own tied to the night (`tbl_competitions.night_stage_id`), run on its own tournament page with a line leading back to the league. (2) Finishing places are counted when read, never stored: a night counts once its winner is known; both losing semi-finalists are 3rd where there is no third-place match; a round robin or Swiss goes by its table; everybody else in the draw earns "the rest". A place earns 10, 7, 5, 3 and 1 until the podium says otherwise, and a "Place pts" column is added ranked first when the format is first chosen. (3) Nights are tournaments is for a singles league only. (4) Who is here is kept in the browser for the night, not in the database. (5) Pair them takes the best of 120 shuffled tries, fewest repeat meetings over the season; with an odd number whoever has played most tonight sits out. (6) The lineup cutoff stays whole hours: chips of none, 1 h, 2 h and 1 day, the 30 min chip gone. (7) A team's rows keep their order on the team (`tbl_members.seat`, `tdc_set_team_order`); the night's lineup is still chosen on the scorecard. (8) The view switch keeps three stops in a team league, named Entries, Individual, Team.
*Why:* the draw functions take one draw a competition, so a night as its own tournament uses every one of them, and the tournament page, as they are; a second set keyed by stage would be the second copy the prompt ruled out. Counting places on read keeps frames and fixtures the only record (idea 1). Who is here is one evening's working note, and storing it would need a table that names players, to be carried through the walk-in merge.
*Rejected:* the night's bracket drawn inside the league page (the draw's parts read one tournament's fixtures; it can follow if UV wants it); place points written to a table when a night ends; a Who's here table; lineup cutoff in minutes for the sake of one chip (a migration and a change to `private.tdc_check_match_rules`); a fourth stop on the view switch.
*For UV (`new-ui.md` §9):* one more read a stranger may call (`tdc_league_night_draws`, a public season's nights and who finished where, names without ids; test `069`'s list); whether a night's draw should show inside the league page; the points a place earns and who is 3rd and 4th; that nothing on the league page removes a tournament night or leaves one out of the table; that who is here does not travel between phones; the old league scripts, now unused.
*Touches:* migration `20261207154642`; tests `153`, `069`, `151`; `competition.js`, `competition-settings.js`, `match-settings.js` (`storeRotation` shared), `parts/rule-tree.js` (the chips; Who meets whom keeps each frame as home then away), `parts/podium.js` (a number pulled into range is the one kept), `parts.css`, `competition/index.html`; `tools/page-check/` (`competition-teams`, `competition-night-tournaments`, `competition-on-the-night`, `competition-league`, `leagues-forward`, `sandbox-parts`, `seed.mjs`, `check.mjs`'s `leaves`).

## 2026-12-08 — The match page, New Match and the team scorecard: Claude's choices in P6

*Decided by:* Claude, none of it ruled on by UV. Built under the run's rule (UV, 6 Dec, `docs/design/new-ui.md` §0); each is in `new-ui.md` §9 with where to see it, for UV's check at the end of the run. UV's own: the chunk itself (the P6 prompt: the More card's four tiles opening the competition's own cards, When on the date card, the notices through the message pill, Final score as squares, a Details card; New Match as the match page before it starts; the team scorecard on `/match/` with every rule of the card identical, session frames keeping L / W until P9; the stage, the yellow pill, the lag rings, How to score, slide to undo and the folds left exactly as they are).
*What:* (1) The competition's cards became one shared part (`TDCRuleCards`) that the tournament page, a match and New Match all open. (2) A match's fourth tile is Officials (the referee, and Scores and approval), since a match has no format; Team size is shown and not pressed once a match exists; the tiles keep onto the match's own rules. (3) The More pop-up is the pop-up card and the settings panel is gone; the lag winner stays on it; Delete match stays in the Scorecard fold. (4) The pill says one thing at a time, in a fixed order (someone else has scored, an error, the lag, what was just said, offline, watching); "Live match…" is no longer said. (5) Final score is squares, with the two tables kept under them in a closed fold. (6) The site writes `/match/?m=`; `?id=` still works. (7) New Match is `/match/?new=1`, held in the browser until Start, with no lag winner asked and sizes 1 vs 1 and 2 vs 2 alone. (8) On the team card "the yellow pill" is a pill fixed to the foot of the screen; a face-down side shows hatched squares; a side's Scorecard / Stats became an icon switch too; the league's tabs over the card went, the league's name leading back.
*Why:* one set of cards means a rule drawn or worded on the tournament page is the same on a match. The scorecard keeps its own script, started by the match page, so not a line of its rules was retyped (CLAUDE.md §9): its drawing changed in eight functions and the rest compare the same. The tables stay under the squares because squares cannot say a dry break or a frame's time.
*Rejected:* a second copy of the cards in `match.js`; porting the scorecard's behaviour into `match.js`; a Format tile on a match; asking the lag at creation as the old form's setting did; dropping the frame-by-frame tables.
*For UV (`new-ui.md` §9):* what was not built of §10's scorecard rows (the team banner, Now and next on the pill, Your frames in focus, squares per player) and the match's small tournament banner, each waiting on a part P8 makes or on tap the winner; a refusal on the card still written at its foot; the menu and the lists still writing the old addresses, which forward.
*Touches:* `match.js`, `match-new.js`, `league-card.js`, `match/index.html`, `_includes/match/team-card.html`, `match.css`; `parts/rule-cards.js` (new), `parts/fields.js`, `parts.css`, `competition.js`; `leagues/card/index.html` and `matches/new/index.html` (forwards); `tools/page-check/` (`match-singles`, `match-doubles`, `match-team-night`, `match-look`, `competition-cards`, `seed.mjs`, `check.mjs`'s `player<N>` and `keep`). No migration.

## 2026-12-08 — Profile, Account card, venue, shop, pricing and staff: Claude's choices in P7

*Decided by:* Claude, none of it ruled on by UV. Built under the run's rule (UV, 6 Dec, `docs/design/new-ui.md` §0); each is in `new-ui.md` §9 with where to see it, for UV's check at the end of the run. UV's own: the chunk itself (the P7 prompt: a profile edited in place by its owner; the Account card from the profile menu; a venue edited in place and its Settings tab gone; the shop edited by its owner on the shop and pricing on the Add credits card; staff as Scan or search onto the person screen's Staff section, the old pages forwarding; **only the existing `tdc_` writers and today's permissions, no new money rule, anything needing one on §9 instead of built**), and the default for hours before noon written into that prompt (a stretch belongs to the day it opens; a morning opening drawn at that day's bar's far end), which applied because UV's "go" said nothing else.
*What:* (1) The old Account page is split: the picture and names are changed on the profile, everything private is a pop-up card over any page, each screen the old section with its reads and writes unchanged; the old address forwards. (2) On a profile, About is a Details card, a tap on a Form square says that frame, and Compare's two heads are left as UV pinned them. (3) On a venue the hour bar became a ring so a morning opening and an evening past midnight are one stretch; a time off the half-hour is rounded down only when that day's card is saved; the tables are kept at once, each other part on its card's Save. (4) On the shop the categories are dragged in their grid by a handle; In the shop is a switch kept at once; a product out of the shop stays on the owner's list. (5) Pricing is a fourth screen of the Add credits card, with the slider's range on it too. (6) On `/staff/` a plain staff member sees a balance and cannot adjust it, a guest has no credits rows, Link works from either record, Their orders lists open orders only, codes print through a print-only block, and Top-ups' Confirm payment is the card's own button.
*Why:* nothing about money or identity was to change, so every screen calls the function its old page called and the database's own checks still decide who may; the pages only stopped offering what the database would refuse. Shared parts were made out of the tournament page's own (the add box, the switch, the picture screen), not copied.
*Rejected:* a new function for a venue's staff, for a player's past orders or for deleting a product (each would be a new rule: listed in §9 for UV); a second copy of the add box or the picture screen; keeping `/staff/credits/` for the slider's range alone.
*For UV (`new-ui.md` §9):* the three things not built for want of a function; nothing looked at in WebKit; the old addresses still written by the notification prompt and the install page, which forward.
*Touches:* `account-card.js` (new), `player.js`, `venue.js`, `shop.js`, `credits-card.js`, `staff-hub.js`, `staff-top-ups.js`, `staff-verifications.js`, `staff-common.js`, `nav.js`, `qr-scan.js`, `parts/common.js`, `card.js`, `person.js`, `time.js`, `competition.js`; `parts.css`, `staff.css` (new), `player.css`, `venue.css`, `shop.css`, `credits-card.css`, `nav.css`, `sandbox.css`; the pages and seven forwards; deleted `profile.js`, `profile-devices.js`, `push.js`, `venue-settings.js` and six `staff-*.js`; `tools/page-check/` (`profile`, `venue`, `shop`, `staff`, `seed.mjs`, `check.mjs`'s `venue-owner` and `staff`). No migration.

## 2026-12-08 — The lists, My Matches, the TV and my-match pages, the shell: Claude's choices in P8

*Decided by:* Claude, none of it ruled on by UV. Built under the run's rule (UV, 6 Dec, `docs/design/new-ui.md` §0); each is in `new-ui.md` §9 with where to see it, for UV's one check. UV's own: the chunk itself (the P8 prompt: one list for leagues and tournaments, My Matches as rows in their states' colours, one TV page and one my-match page for both, the shell's strips through the message pill, the outstanding page emptied, a sweep of every page) and his TV layout of 28 Nov to 2 Dec, kept.
*What:* (1) The one list is one new read, `tdc_competitions_list`, with who sees what copied from the four old reads; a league night's own tournament is left off it; Active only starts on and the filters are kept in the browser. (2) A status is the colour of a banner's or a row's edge, never a badge: grey not open or not started, yellow running or waiting on someone, green finished, red abandoned or disputed. (3) The match row is a new shared part, on My Matches, the home page's live match and the my-match page. (4) A league's "tonight" runs to 06:00 on the league page, the TV and the my-match page; the TV reloads at 06:01 and its night strip takes a tap. (5) The shared parts' script and the message pill's styles are on every page; Not now and Done stand where a ✕ did; Get the app is said once on the home page. (6) The 32 sets the design keeps as they are stand on `/sandbox/kept/`, not on `/sandbox/`. (7) The old league and tournament pages' scripts, includes and stylesheets were deleted, their addresses left as forwards.
*Why:* one read a list keeps "who may see a competition" in one place for the list, and `tdc_my_match_list` calls `tdc_my_matches` so which matches are yours is still decided once. A night's tournament is reached from its league, and listing it would turn a ten-night season into eleven banners. A league night at the bar runs past midnight. The kept sets are each drawn with their own page's stylesheet, which would restyle the create page's parts beside them. Code no page loads was the "second copy" the run was told not to keep.
*Rejected:* a list read for each kind, joined in the browser; a badge beside the colour; a second follow page for leagues; the tournament TV as the old draw page in a frame; patching the functions that write a notification's address (they forward; for UV's word); changing the Orders page's three buttons, the install page's Layout and a follow row's tick into switches.
*For UV (`new-ui.md` §9):* the colour of a league on a break; whether a night's draw should be listed; the Orders, install and follow-row controls left as they are; the eight scorecard and match sets still on the outstanding page; notifications' old addresses; nothing looked at in WebKit.
*Touches:* migration `20261208064541`; test `154`; `competitions.js` (new), `matches.js`, `competition-my-match.js` (new), `competition-tv.js`, `competition.js`, `live-match.js`, `home.js`, `home-cards.js`, `nav.js`, `tdc.js`, `player.js`, `parts/common.js`; `design.css`, `parts.css`, `competition-tv.css`, `home.css`, `forms.css`, `sandbox.css`; `/competitions/`, `/competition/my-match/`, `/sandbox/kept/` and the forwards; `tools/page-check/` (`competitions`, `matches`, `home`, `competition-my-match`, `competition-tv-league`, `sandbox-kept`, `sandbox-kept-stage`, `sandbox-outstanding`, `sweep`).

## 2026-12-08 — Tap the winner: its look as switches, one constant for the live pages, and Claude's choices in P9

*Decided by:* UV asked for it this way ("build the part … with its look as switches on /sandbox/, so I can choose by trying … One constant picks the variant the live pages use", 8 Dec), having given no notes on the look ("needs some work", 6 Dec). **Every choice below is Claude's, for UV's check (`new-ui.md` §9.6, §9.13); the look is not settled.**
*The choices:* (1) Live for now: the player's picture in a ring is what is tapped, the special wins are chips under the frame, the winner tapped again clears (`TDCWinner.LOOK`, the top of `scripts/parts/winner.js`; the other variants are the chips on `/sandbox/` › Tap the winner). (2) On a team night the blue tick that accepted another's change, which lived on the switch, is a blue chip under the frame's note. (3) The picture on a frame the reader may enter no longer opens that player's profile, as it is the tap. (4) A win with no lag asks for it by a dashed yellow outline on the cue balls, for whoever may enter the frame, where L glowed blue for everybody. (5) A frame in a match's history opens on one pop-up card, whichever cell was tapped; each tap is kept at once as the menu's buttons were (no Save), and a second tap on the winner does not clear, since such a frame has a winner or is abandoned. (6) The card says why a special win was not kept, where the page made it a plain win without a word. (7) The lag on a competition's match card is a tap on a picture; the sandbox create page's own card keeps its two buttons.
*Why:* the part only draws and reports taps: which special wins fit, who may change a frame, `card_version` and the signatures are the pages' own code, called as the switches and the menu called it, so no rule could move and no database change was needed. A constant read by every page means UV's choice is one line.
*Rejected:* choosing the look for UV and building only that; a Save button on the frame's card (the menu kept each choice at once, and a correction re-derives every later frame, so the page already re-reads after each); deleting the three-way switch's code, which no page uses now (for UV's word).
*Touches:* `scripts/parts/winner.js` (new), `league-card.js`, `match.js`, `competition.js`, `sandbox-parts.js`; `parts.css`, `league.css`, `match.css`, `status.css`, `sandbox.css`; `/sandbox/outstanding/` (SC7, SC8, MT11 off); `tools/page-check/` (`sandbox-parts`, `match-team-night`, `match-singles`, `competition-nights`, `competition-run`, `sandbox-outstanding`, `seed.mjs`).

## 2026-12-08 — On the TV page an error is a card that goes after 3 seconds

*Decided by:* UV, 8 Dec ("the error is showing up and causing the entire page's formatting to change. It should be a "pop-up-style card" that goes away after 3 seconds").
*Why:* nobody is at a TV to dismiss a line, and one line must never move the draw. It moved because the line's look hung on a class that every message rewrites.
*Also decided by UV, the same day (his answers on the panel, to what Claude had built):* the two lines' words are kept ("TDC (Error): the page could not be brought up to date (reason). It shows what it last read; trying again."; "You're not signed in" with "This page has stopped updating. Log in to carry on."), and on the TV the signed-out line stays until somebody logs in, where an error goes.
*Claude's, not ruled on by UV (STATUS §5):* a second try 5 s later before anything is said on the page; a TV whose sign-in is gone stops reading, rather than carrying on with the signed-out reads.
*Rejected:* dropping the half-minute read (it is how another director's change to the draw arrives); mending the other pages' scripts and two tabs renewing one sign-in at once (site-wide, not asked for).

## 2026-12-08 — The fix run, the competition pages: Claude's choices

*Decided by:* Claude, none of it ruled on by UV. UV's own: the run itself ("fix anything broken on the site, as fast as possible; nothing new beyond the fixes … where a fix needs a choice, take the smallest one that makes it right and record it as Claude's", 8 Dec) and the list of what to fix.
*The choices:* (1) **Places left** counts Interested and Confirmed, as the database's limit does. With none left the button says Full and is off, for I'm interested and for Confirm my entry; somebody already in is not counted against themselves; one place reads "1 place left". (2) **A round's rules** are stored as the keys that differ from the tournament's, so a round set to what the tournament already says keeps no row. Rounds already set were converted by what differed from their tournament on the day of the migration: a round whose breaks differ only because the tournament changed since keeps that difference as its own. (3) **A published score taken off a match with no frames** puts the match back to not started and moves its card on, which retires the approvals; with frames nothing changes, the frames are the result. (4) **A schedule that cannot be cleared** says how many matches are finished and the way through, and no longer names captains. (5) **A match still to come** says Upcoming, in the not-started grey, with its day and time. (6) **The banner** is not laid out while its window has no size.
*Why:* each is the smallest change that makes the page agree with what the database already does or what `competitions.md` §5 already says. The 0-0 lock was reproduced on the local copy as exactly (3): a hand-set score published, approved, then taken off with Use the frames.
*Rejected:* a waiting list when the places are full (new); deleting rounds' rows by hand on production (the migration converts them, and keeps the one that differs); un-approving a match by a new function (the card's version already retires approvals); changing whether a played night blocks remaking a schedule (UV's to say, `new-ui.md` §9).
*Touches:* migrations `20261208135705`, `20261208140502`, `20261208141616`; tests `155`, `156`, `035`, `144`; `competition.js`, `matches.js`, `sport-icons.js`, `parts/banner.js`; `tools/page-check/` (`check.mjs`'s `window` step, `sandbox-index`, `sandbox-parts`, `matches`, `seed.mjs`).

## 2026-12-08 — The fix run, the team card and small screens: Claude's choices

*Decided by:* Claude, none of it ruled on by UV. UV's own: the run and its list (8 Dec), and that the card's refusals go on the message pill over the yellow pill.
*The choices:* (1) **The card's status line stays, out of sight**, and is read onto the message pill, as the match page's is: every one of the card's messages is written to that line, so none of its rules' code was touched. A refusal or an error stays until OK; anything else goes after five seconds; with nothing to press the message pill shows alone. (2) **"Sealed"** is already said only to somebody the order is hidden from; the Lock pill's "your order … hidden from the other side" was the line a league director still read, so a director setting a side that is not theirs reads "Lock when this order is right" and "You see both". (3) **A drop-down's list** that would pass the screen's right edge is as wide as the room there is, its words wrapping, shut or open; anywhere else it is as wide as its longest option, as before. (4) **The old Settings tab** went with the old league pages on 7 Dec, so its row came off with nothing to fix.
*Rejected:* moving the list left to fit (built first and looked at: on the board its words lay over the drop-down beside it); moving every message call on the card to the pill by hand (thirty-five of them; the line read by one observer changes none); making the list as narrow as its drop-down (UV's 4 Dec list as wide as its longest option stays); a rule for the board alone.
*Touches:* `league-card.js`, `match.css`, `tdc-controls.js`, `design.css`; `tools/page-check/` (`match-team-night`, `sweep`). No migration.

## 2026-12-08 — The fix run, security (audit B3, B4, B5): Claude's choices

*Decided by:* Claude, none of it ruled on by UV. UV's own: the run and its list (8 Dec), and each fix's outline (compare origins and tighten the constraint; owners and admins only and a walk-in tied to their venue; one generic message and a rate limit).
*The choices:* (1) **B4, what "tied to their venue" means:** the record was made by somebody on that venue's staff, or is entered in a competition held there, or has played a match there, or holds credits there. The staff page stops offering the link to plain staff. The audit's third part, the account's owner confirming, is not built. (2) **B5, the answer is null, not an error:** a raise would undo the row that counts the try, so the function answers with nothing and the account card words it. **Five refusals in an hour**, counted by account. A wrongly written number is refused for its form as before and is not counted. (3) **B5's limit of what it hides:** the answer no longer says whose a number is, but a well-formed number that is not added and is not one's own is somebody's; the rate limit is what keeps that small, not the wording. (4) **B3, the link rule:** one slash first, then neither a slash nor a backslash, and no backslash, space or control character anywhere; production's 340 links all pass. (5) **A4 needed nothing:** `tdc_record_frame` has refused a sent player list on a team card since `20261024084837` (test `027`), stricter than the list asked for: a frame keeps the people the lineup gave it and the reserve picker is the one way in.
*Rejected:* a notice to the account's owner before a link (new, and UV's to design); saying "already on your account" apart from the rest (it is the difference that told); a limit per number or per device (per account is what the function knows); rewriting the links the database already holds (none fails).
*Touches:* migrations `20261208150211`, `20261208150342`, `20261208150518`; tests `157`, `158`, `159`, and `028`, `031`, `054`, `075`, `143` (their staff member an admin); `tdc.js`, `staff-hub.js`, `account-card.js`; `tools/page-check/` (`home`, `staff`).

## 2026-12-08 — Anyone opens a tournament's cards; the controls are locked for whoever does not run it

*Decided by:* UV, 8 Dec ("anyone can open the cards and see what is set, but the controls are locked for anyone who does not run it"), with the list of what opens and what stays closed; and, the same day, a match's card ("Combine the directors controls and the match summary but keep the controls locked for non-directors and non-directors shouldn't see the arrows to change number either").
*Replaces:* 4 Dec, "What someone who does not run a tournament gets on its page" (only the QR's card and a match's summary; every other tap did nothing). Its Q2 to Q4 stand: an empty part's label shows only to whoever runs it.
*The rule:* on `/competition/`, for a tournament and a league season, a card opens for anybody who can see the page and shows what is set, with every control off, no Save, and one line saying only the people running it can change it. The rows that only move to another screen stay live, and that screen is locked the same way. An earlier tournament or season opened from History is locked for everybody. The picture, the short code, Interested, Run the draw and Run the night stay closed; the QR and Details are everybody's as before. Signed out, a card whose data needs a sign-in stays closed (a round's or a match's own win condition, the standings' columns). `write()` and the database still refuse, as the backstop. See it as a player, on the Status card, is how whoever runs it looks at it, and stays live there as the way back.
*Claude's, not ruled on by UV:* what acts is left off a locked card rather than shown greyed, as UV's list did for Add, the crosses and Delete: Start, W/O, Publish, Send back, Use the frames, Clear result, Reset to default, Add a match, Remove night, a new season, a new standings column. The standings' Knocked out choice stays live, being how this browser shows them. A league team's card keeps its own rule (its captain and whoever runs the league change it). The Venues card lists the venues for whoever only looks, in place of the search of one's own venues. The league's match card follows the tournament's.
*Rejected:* a lock written card by card (one in the shared card, on by default, so a card added later is locked without being remembered); greying the buttons that act (a player reading "Clear result" on every match).
*Touches:* `scripts/parts/card.js` (`TDCCard.lock`), `scripts/competition.js`, `stylesheets/parts.css`; `tools/page-check/pages/competition-locked.mjs`. No migration.

## 2026-12-08 — The fix run, the iPhone: the page checks in WebKit, Claude's choices

*Decided by:* Claude, none of it ruled on by UV. UV's own: install Playwright's WebKit on the laptop as a dev dependency, nothing shipped, run the sweep in it at 420 as each role and fix what breaks only there (8 Dec).
*The choices:* (1) **`playwright-core`, not `playwright`**: the same library without the step that fetches every browser on install; WebKit alone is fetched by hand, once per machine. (2) **The checker is not rewritten.** One file (`webkit.mjs`) answers the DevTools calls the checker already makes, so the 41 page files run in either engine unchanged and Chrome's run is byte for byte what it was. (3) **Nothing on the site was changed for WebKit**: nothing was found that breaks only there. What differs is the test browser's own (a drawn scrollbar, a button's default face, the wake lock refused headless) and is written in `tests.md` so it is not chased again.
*Rejected:* every check in both engines on every run (twice the time; WebKit is asked for by name); changing the nav's initials' face or the TV page's wake-lock line, neither of them broken on a phone.
*Touches:* `package.json`, `tools/page-check/webkit.mjs`, `check.mjs` (`--engine`). No migration.

## 2026-12-08 — The lag is the site's switch, not tap the winner

*Decided by:* UV, 8 Dec: "The lag should be a toggle like we had before but in the site style".
*The rule:* who won the lag is entered on the site's three-stop switch with the cue ball in the lag's yellow, between the two players of a frame (a team night, a frame's card from a match's history) and between the two names on a competition's match card. Who won the frame stays tap the winner. No database change.
*Accepted by UV, 8 Dec, on the panel ("All as read"):* three stops, left player, not set, right player, wherever P9 made the lag tap the winner.
*Claude's, not ruled on by UV:* where the lag may only be changed (a match's first break, a frame in the history) the middle sends the switch back and the page says why; whoever may not change it sees the switch where it stands, not movable, and no switch where nobody is down.
*Replaces:* what P9 built on 8 Dec, *Claude's* choices: a cue ball to tap beside each player, and the lag as tap the winner in yellow on the match card.
*Touches:* `scripts/parts/winner.js`, `scripts/competition.js` (`lagPart`), `scripts/league-card.js`, `scripts/match.js`, `stylesheets/parts.css`.

## 2026-12-08 — Only a button is a pill: every toggle and pill is a rounded rectangle

*Decided by:* UV, 8 Dec ("all toggles and pills should be in the new style rather than circles or pills"; "only buttons should remain round pills").
*Replaces:* the limit in 4 Dec's rule for the create page ("Only apply to the new create page elements"): it is the whole site's now.
*Claude's, not ruled on by UV:* what counts as neither a toggle nor a pill and so stays round: text fields, steppers, drop-downs, the status line, sliders, pictures, dots, the verified and paid ticks, and the league's bottom tab bar (18 Nov). The list is in `docs/ui.md`.
*Touches:* the shared stylesheets (`variables.css` states the rule); no script, no migration.

## 2026-12-08 — Clear result clears the one match chosen

*Decided by:* UV, 8 Dec, on the panel ("This match only: SF1's 5-4 goes, its two players stay in it, QF scores kept, the winner leaves the final"), after testing: "It seems like clear the result clears too much history from a tournament".
*Replaces:* the step back in 2 Dec, "Clear result steps back; a match can be rewired", on the tournament page's match card. Rewiring by the drag stands.
*Rejected by UV:* the two matches before it reopened with their scores kept (a migration); two buttons, Clear result and Step back; leaving it.
*How:* the card calls `tdc_clear_fixture_result` with `p_back` false, the path the walkover's Undo already used. No migration; the function keeps its step back, unused by the page.
*What goes with it:* a match with nothing scored no longer offers Clear result to reopen the matches before it; each of those is cleared on its own card.

## 2026-12-08 — A tournament's maximum entrants is set on the Format card

*Decided by:* UV, 8 Dec ("The max players in a tournament should be set on the format pop-up").
*Replaces:* the maximum's place in 4 Dec, "Where a tournament's settings live on its page" ("Max entries should be a setting on the confirmed pop-up card"). The fee, the entry mode and Visible to public stay on the Confirmed card's Entry settings.
*Claude's:* where on the card (under the format's own options), and that the Entry settings row's summary drops "Up to n".
*Touches:* `scripts/competition.js` (`formatCard`, `entrySettingsPage`). No migration: the same `tdc_update_tournament`.

## 2026-12-08 — Quick buttons on a tournament's entry cards; Paid there moves nobody

*Decided by:* UV, 8 Dec ("next to each player, add selector buttons … so that we can set interested, confirmed and paid. Withrawn, interested and confirmed: only one can be on at any time. Let paid be in yellow when on and it should be independant of the other three. This will not replace the page we have for each player").
*The rule:* on the Interested and Confirmed cards each entry has Withdrawn · Interested · Confirmed (one on) and Paid (yellow when on), kept at once; a tap on the name still opens the entry's own screen.
*Against an earlier rule, as UV asked:* on these buttons Paid does not confirm and a move does not take Paid off ("independant"). The entry's own screen keeps 4 Dec's "Paid should always be confirmed" until UV says otherwise. No database change: Paid is sent with the entry's own status, which `tdc_set_entrant` takes over the tournament's "paid confirms".
*Claude's:* the buttons are the site's choice buttons (no card is named "connector"); a tournament's cards only.
*Touches:* `scripts/competition.js` (`quickButtons`, `listPage`), `stylesheets/parts.css`.

## 2026-12-08 — Paid moves nobody on a tournament entry's own screen either

*Decided by:* UV, 8 Dec ("Go with your recommendations for now"), asked whether Paid on the player's own screen should agree with the quick buttons; Claude's recommendation was that it should.
*Replaces:* 4 Dec's "Paid should always be confirmed" on `/competition/`. The tick on a paid player's picture stays.
*Claude's, to make the two agree, kept by UV on 9 Dec ("Keep it: a move never changes Paid"):* a move no longer takes Paid off (leaving Confirmed did).
*How:* Paid is sent with the entry's own status, which `tdc_set_entrant` takes over the tournament's "paid confirms". Page only; a league's entries keep their season's "Paid also confirms".

## 2026-12-08 — UV's rulings on five questions

*Decided by:* UV, 8 Dec ("Go with your recommendations for now"), on five questions each put with Claude's recommendation. "For now" is his.
1. **Unlock (ui-list 188) is the card's Send back**, offered on a published match too: a reason is asked and the players see it. *Rejected:* an Unlock button of its own with no reason.
2. **An unlocked match's winner stays in the next round** until the new result is in; the next round changes only if the winner does. *Rejected:* out at once, as Clear result.
3. **Interested entries take no place (ui-list 193): build it**, with its migration.
4. Paid on an entry's own screen: the entry above.
5. **Claude's readings stand:** what stays round under "Only a button is a pill" (its entry above, and `docs/ui.md`), the quick buttons as the site's choice buttons on a tournament's cards only, the maximum under the format's own options, the Entries columns.
*Not built with this:* 1 to 3 need migrations (STATUS TP3, TP4).

## 2026-12-08 — One pool table on every page

*Decided by:* UV, 8 Dec ("There are pages on the site that still use the old hero animation for the pool tables. They should all be styled like the new version"; then "Remove one of them (hero or banner). We can just use one for all pages"), agreeing to Claude's readings: the new version is the tournament page's banner table; every page is in, the home page and the TV page too; balls still roll over a banner's words.
*Claude's, how:* every page uses the new table's own engine (`sport-icons.js`) through one small script, `pool-table.js`, which keeps what each page read from the old ones. `banner-table.js` and its sandbox are deleted; `hero.js` is off every site page and kept only for `/sandbox/hero/` and the wallpaper pages, which nobody asked to change.
*What comes with the new table (Claude's, for UV to correct):* it sleeps after two minutes untouched (the TV page is kept awake); under less motion every table is still, so a banner keeps its table and the home page's no longer plays; no markings on a banner.
*Rejected:* restyling the drawing inside both old scripts: two engines to keep alike.

## 2026-12-09 — One source for every pool table; the light a bit smoother

*Decided by UV, 9 Dec:* "All should be using one source": the wallpaper and its preview move to the site's table, and `hero.js` and `/sandbox/hero/` are deleted. *Rejected:* keeping `hero.js` for those two (Claude's recommendation).
*Decided by UV, 9 Dec:* every table is the tournament page's exactly, its shadows included ("It was perfect on the tournament page when we built the new UI"). UV's "a blur on the balls" and "the lines … casting their own shadow" were the old hero's look (a soft shadow under each ball, the line's own shadow), still on the wallpaper that day, and went with `hero.js`. *Corrected the same day:* Claude first took them as the new table's shadows and removed those (`3a1bf09`, then `5f80684`); they are back as they were.
*Decided by UV, 9 Dec:* the shadows follow the moving light "a bit smoother. Not super smooth": the light's step 66 → 40 ms.
*Claude's, how:* the balls now take their colours from where the table sits, as `hero.js` did for the wallpaper; nothing else of the table changed.

## 2026-12-09 — The dots on the thing tapped; no icon draws itself; the loading screen for a page only

*Decided by UV, 8 Dec:* "wherever user clicks and waits for a network call, show the dots animation on the element they just interacted with… There will be no more cruise. Dots show up and disappear on elements. No drawing icons either." *9 Dec, on two questions:* the icons are those in switches and rings that drew themselves stroke by stroke: they simply appear, on every page; on the match page the dots move from its info ring to the thing tapped, and the ring keeps its idle animation.
*Decided by UV, 9 Dec:* inside a button's edges; small beside what cannot hold them: "anything typed into (number boxes, text fields, searches, steppers) and the score squares"; a tap that opens a card which then loads: "on the part of the card that is loading"; a stepper's chevrons and the date's tools fade ("Fade changes").
*Decided by UV, 9 Dec:* "The page loading overlay needs to come back (the diver). But will only be used for page loading overlay": back on the tournament page and its TV page; never brought back after the page has loaded, never over a tab; the nav's icon no longer dives under less motion.
*Claude's, how:* a tap is remembered for 1.5 s (`TDC.tapped`), so a save nobody claims goes to it before the focused element; a tap whose call nobody served gets the dots on the part tapped; a target in a pop-up card has its dots drawn in the card, which is over the page.
*Rejected:* dots round a button (the 28 Oct margin): they passed its edges.

## 2026-12-09 — A competition says itself that it changed

*Decided by UV, 9 Dec:* "On competition page, user should be subscribed to all changes on the comp where matches are active"; asked, only while a match on it is being played, the half-minute read otherwise.
*Claude's, how:* a trigger on every table a competition's changes land in sends one empty broadcast on a public topic `competition:<id>`, once a transaction; the page reads again through its usual functions, which decide what each visitor sees, so signed-out visitors and the TV are live too (`docs/systems/competition.md`, "Live").
*Rejected (Claude's):* a read policy on the new tables, against their rule of every read through a `tdc_` function; publishing them to Supabase's table feed, which sends nothing to someone who cannot select the row.

## 2026-12-09 — The loop cut to sixteen; the match's idle ring plays any of it

*Decided by UV, 9 Dec,* by number on `/sandbox/loop/`: 37 of the 53 animations out of the random pick, every pool shot among them; the 16 left are listed in `docs/systems/dots.md` §4. Asked what the match page's idle ring (pool alone until now) should play: "Any of the 16 left in the loop".
*Rejected:* keeping the pool shots in the idle ring by name; putting them back in the loop.

## 2026-12-09 — The dots on the element, never beside it; a score's on what was touched

*Decided by UV, 9 Dec:* "Where we show dots next to elements, show them on the elements themselves (network call elements)": a field, a search and a stepper keep the dots inside their edges, as a button does. Then for the score: "let the dots show in the bar block that I just clicked on or dragged to" and "When I change numeric input, the dots should show there, not on the bar above".
*Claude's, how:* the page notes where the pointer last was and which box was last typed into, since the squares save from their own handler; one set for the card, moved as the score changes.
*Rejected:* the dots small beside a field (earlier the same day).

## 2026-12-09 — Buttons are connector cards

*Decided by UV, 9 Dec:* "New decision: Convert all buttons to connector card style rather than rounded pills. Site-wide." Every button is drawn as a settings card's connector card: a grey edge, small corners, no shadow; the main action green, danger red. It replaces, for buttons, the inset shadow of 4 Dec ("let all clickable elements have inner shadow") and the round pill of 8 Dec ("only buttons should remain round pills"); tiles, tabs and switches keep theirs.
*Decided by UV, 9 Dec, the same day:* "let the buttons be filled with color and text in contrast color rather than only text and outline": a coloured button is filled, its words in a contrast colour; a choice that is on keeps its coloured edge (Claude's line). *Claude's, how:* three variables in `design.css` (`--btn-edge`, `--btn-radius`, `--btn-press`) taken by every button-shaped rule; the stage's own buttons, icon buttons and tiles left as they were (`docs/ui.md`, "Buttons are connector cards").

## 2026-12-09 — A changed result moves the draw on

*Decided by UV, 9 Dec* (Basil's Friday Super Comp, 4 Dec: "I changed the winner of first round … Victor should now be through"; Q29 in `docs/design/competition-page.md`), as the rule of 20 Oct (changes cascade with warnings): after a result changes, later rounds are put right at once where no match has started there; where one has, "Ask first, naming who goes out and who comes in". A draw already wrong: "A message pill for whoever runs it: The draw has moved on, the changes named, Update the draw". The draw's messages: "On a message pill at the foot of the screen, in sight wherever you've scrolled, with Done".
*Claude's, how:* the page rehearses `tdc_cascade_draw` after Publish, a walkover, Use the frames and Clear result, not after a draft score (a draft would empty the next round while a score is typed); a match's own winner dropped on its place puts the draw right, asked. Rejected: the cascade on every write (it would also apply a drift the director had chosen to leave).

## 2026-12-09 — Filled buttons are set in

*Decided by UV, 9 Dec:* "All filled buttons, site-wide, should have inner shadows." A filled button takes the hard inner shadow everything pressable had (4 Dec), a press deeper; a plain one stays without, as "Buttons are connector cards" above. *Claude's, how:* one selector list in `design.css` (Buttons), the footer's round buttons in `footer.css` (their hover glow kept), the match page's in `match.css`.

## 2026-12-09 — The match page's new stage

*Decided by UV, 9 Dec:* the stage becomes the competition match card re-imagined on the pool table (scores, history bars, the baulk line as the split), every button always shown and greyed when it cannot act. The lag card leads by lines to the break's card, a card of special wins a side and the scores, a different path lit each frame; no line and nothing pressable until the breaker is known. The break's result is a row in the tree ("A row in the tree"); the score cards are green, the loser grey once over ("Green always"); the break in yellow, special wins green; **a golden break assumes In** and is off once the break is down as anything but In. A tap on the set lag card opens a pop-up card to change it. The old stage is hidden, not removed, so its behaviour runs underneath. Rejected: adapting the old stage to the new look ("You are supposed to be re-imagining").

## 2026-12-09 — The new stage, second round

*Decided by UV, 9 Dec:* the history block in the table: each frame's number over it, the break's word only where recorded, the frame's time between the rows, the scores at the end; the frames scroll sideways under frozen names and scores. A tap on a frame opens its card as connected cards, in place of the old frame card everywhere. Scores can be entered with no lag; the lag pop-up offers None between the players; a tap on the chosen break event clears it. Each player's star over their picture, filled green. The old frame history table goes; Timing (its graph above) and Stats are folded cards in the table, the Scorecard last in it with Submit filled. **Delete match is never offered on a tournament or league match.**
*Claude's, how:* the page alone hides Delete; the database still lets a director delete one, because clearing a result, editing the draw and deleting a tournament call `tdc_delete_match` for them.
The walk-through's steps are UV's four: Select the lag winner, Tap a score to update it, Slide to undo, Submit at the end. The table fits the screen and its content scrolls inside; the tournament banner is as tall as the nav bar.
*Rejected:* frames shrinking to fit the width (UV chose scrolling); rack or running times in the block (frame time only).

## 2026-12-09 — A director's rule change reaches matches under way

*Decided by UV, 9 Dec:* "Updating match settings by director should update active matches as well" (Talyah Demo: breaks switched on after Anisha v TestFour had 4 frames). This answers the 22 Oct consequence ("any feature that changes a ruleset after the fact has to say what happens to matches already under way"): a match follows while its card is open (not started, in progress, disputed); submitted, settled and published cards keep their rules, so nothing finished is rescored.
*Claude's recommendations, taken by UV ("Complete all"):* only the rules the director changed flow into a match under way, so a match given its own rule keeps it; a submitted card is not pulled back.
*Claude's, how:* a team night's card keeps its rules (its frames are laid out by them); a combined set that is not valid leaves the match as it was, counted as kept; a round's own rules still reach no match already made.
*Rejected:* the competition's rules replacing an active match's whole.

## 2026-12-09 — A disputed card keeps its rules

*Decided by UV, 9 Dec (on the panel):* a director's rule change reaches matches "not started and in progress (card not yet submitted)". The entry above let a disputed card follow too; that was Claude's reading, not UV's, and is corrected by `20261209132123`: a disputed card has been handed in once, so it keeps the rules it was played under. The other answer stands as built: only the rules just changed flow in, so a match's own race to 7 stays.

## 2026-12-09 — The post-match page is the new stage without its controls

*Decided by UV, 9 Dec:* "Just remove the controls but keep everything else. Clicking a frame in match history will bring up the full pop-up but locked. Timing and stats expanded by default. Include the tournament/league banner at top of page. And include the updates by the player stars."
*Claude's recommendations, taken by UV ("Complete all"):* it replaces the separate finished view (hidden, not removed); the Final line and Details come across, the frame-by-frame tables are left to the history block; the score cards stay as the score, not pressed.
*Rejected:* keeping the finished view and only taking its controls off.

## 2026-12-09 — A league's fixtures show their tables, and come before the players

*Decided by UV, 9 Dec:* "show tables under each fixture card and move fixtures card to above the players and teams"; "Show all table numbers assigned to a match". On a league season every fixture shows all its tables under its box, played or not, and the fixtures and the Tables card come before the players and teams.
*Why:* a league sets its tables in advance (none handed out as matches finish), so the table is part of the fixture; a tournament's box keeps UV's 5 Dec rule (its table only while played).
*Claude's:* the Tables card moves with the fixtures, so it stays under the draw.

## 2026-12-09 — The team scorecard: a win switch again, and its buttons at the end

*Decided by UV, 9 Dec* ("I see the win toggle is missing"; "Move the submit buttons to the end of the page rather than as a constant pop-up"; Claude's recommendations taken, "Your suggestions were fine"): who won a frame is the site's three-stop switch under the lag's (home won, not set, away won), kept with the tap on the picture, each moving the other. Lock the lineup and the signatures are the last thing on the card with their line, no longer fixed to the foot; what the card says as it happens (a save, a refusal, an error) stays on the message pill at the foot while it is said.
*Why:* a captain looks for the result where the lag is; a pill always over the card covered what was under it, and a message only at the card's end would go unseen while scoring at the top.
*Partly replaces:* 8 Dec, "The lag is the site's switch, not tap the winner" (who won the frame stays tap the winner): on the scorecard it is both now. *Rejected:* every message at the end of the card too.

## 2026-12-09 — The team scorecard's frame switches, and Sign in the signatures

*Decided by UV, 9 Dec:* the lag's and win's switches carry their letters (L, W) and the special wins as stops beyond the W ("like we had on the scorecard before the UI update"), in place of the chips; a set switch is filled whole ("The handle is enough communication"); the positions sit beside the pictures in the sessions and on the heading line in Now and next; the page's cards grey-lined, nothing raised; Sign and submit at the end of the result card, under Signatures, not on the yellow pill.
*Claude's:* the middle kept as wide as the switch fully open, so nothing moves when the special wins appear (the 19 Nov "reserve always"); Signatures a heading inside the result card, not a card within it.
*Partly replaces:* the same day's "its buttons at the end": the yellow pill keeps Lock only.

## 2026-12-09 — The team scorecard's banner and players' tables

*Decided by UV, 9 Dec:* the banner and the result card open as the competition page's banner, the league as the event (option 1), the table's baulk line parting it from the teams, the captains under the teams in the details and nothing said twice; Lock without its pill; Head to head and By session one team at a time on a switch beside the view switch, always filled, heads sideways, By session's players down the side and sessions across as numbers, each frame the match history's block with no line but the lag's, the first and last columns frozen; no ring round the card's pictures, the inner shadow on every picture site-wide and over it; the Share picture in the site's theme.
*Claude's:* the team switch's icons (home and arrow); a frame still to play an empty well; a shield or hexagon keeps its own shadow (not the circle's); in the light theme the picture's grey is #5c5c5c (the QR's) and nothing glows, as the page's shadows are off there.
*Rejected:* a table per team side by side (UV: "combine"); the session's name over each column ("just show 1").

## 2026-12-10 — The table's sliders page

*Decided by UV, 10 Dec:* a sliders page for the pool table comes back, `/sandbox/table/`: only the table, with its markings, stretched to the width there is; small sliders under it with their min and max; neat, compact, the new UI; a hint on hover of what each does; no shot words. Speed, the eight physics values, and the ranges, as Claude proposed them.
*Claude's:* the tunables are one set shared by every table (`TDCPoolSim.P`), so the page changes them as the table plays, the values unchanged; Speed scales the table's whole time, the balls' turning too; nothing is kept, and values UV likes are written into `pool-sim.js`; the hint bubble covers the whole slider above it, so none of its words show round it; "Side spin kept" is called "Side spin fade", as a higher value makes it wear off sooner. The groove's look is the Add credits card's.
*Rejected:* the pocket sizes on a slider (they change the drawing too).
*Also UV, 10 Dec:* a slider for top and bottom spin fade. *Claude's, how:* a share of the cloth grip's rate on topspin and backspin alone (`tbFade`, 1 as before), so the grip still slows a sliding ball as it did.
*Also UV, 10 Dec:* the sliders in a card for what each acts on (balls, cushions, cloth, shot); a slider for topspin and backspin's fade off a cushion; a handle under the table (only) to stretch it. *Claude's:* Swerve under Balls and Speed alone under Shot; Cushion grip now takes off side spin only, the new slider topspin and backspin (both 0.7, as Cushion grip was for all three); the handle sets the table's height, the width staying the card's, and is not kept.

## 2026-12-10 — The pool table plays for a line to a pocket, not a spot

*Decided by UV:* the next shot is chosen for a line to a pocket for the shot after it, "rather than a specific spot for the white ball".
*Claude's, how:* every pocket the other ball can go into counts; its line runs back from just behind the ball to the cushion, and a rehearsed shot is judged by how near the cue ball stops to the nearest line, anywhere along it, with its way to the ball clear (`lineErr`, `pool-sim.js`).
*Replaces:* one spot 4 balls back on the line to one pocket picked beforehand (13 Nov). Doubles, chosen for position alone however hard, are still asked of UV.

## 2026-12-10 — Doubles only to get out of a problem

*Decided by UV:* "doubles should only be selected when another shot is blocked. Not just by choice"; they are "for getting out of a problem (like where a ball cannot be cut in easily)".
*Claude's, how:* a double is shortlisted only when no straight pot is easy: none is on (every pocket's way blocked, or no pocket takes the ball) or every one is cut thinner than **Hard cut from**, 50°, a slider in the Shot card (`P.hardCut`); then it competes with the hard cuts on its leave. Kicks unchanged (only when the cue ball's way to the ball is blocked).
*Replaces:* 18 Nov's "doubles about twice as often" (doubles weighed against straight pots, then chosen for their leave alone).

## 2026-12-10 — Payments: every payment buys credits; each club its own account

*Decided by UV:* The Dive Club's PayFast account is approved. Every payment through the site buys credits at one venue, and a thing (an entry, a buy-in, an order, a sale at the bar) is paid only from that balance; when it is short, the player tops up and pays in one step, so it feels like paying for the thing itself. The shop is also the bar's till. Other clubs are paid into their own payment account, connected to the site: UV sets each one up for now (Basil's and Billiard Café have agreed), the club itself later. A club taking payments through the site pays UV a fee and carries every cost that comes with them, in a written agreement; how the fee is charged is decided during the build.
*Why:* one record, the ledger, for every rand; refunds in credits cost nothing; UV never holds another business's money.
*Rejected:* the buffer, every club's money into UV's PayFast account and paid out by UV (UV's first idea, dropped after Claude's advice): taking payments for another business is regulated (SARB Directive 1 of 2007, registration with PASA through a sponsoring bank), puts UV's merchant account at risk, and makes a club's unspent credits and chargebacks UV's.
*Claude's, for UV to confirm at each stage:* everything marked so in the design, and its questions (§13).
*So:* `docs/design/payments.md` (eight stages); `docs/design/shop.md` Stage 6 points there; `docs/STATUS.md` P4.

## 2026-12-10 — The QR card's Share: a picture of the event and a message

*Decided by UV:* Share on the QR card sends a picture in the site's theme, holding the QR code, the site's logo, the event's name and details and the short code, with a message carrying the short link; the picture made for the 34K comp on 8 Dec as the model. UV took Claude's plan as it stood ("Go ahead as planned"), then changed its top: the event's picture in the logo's place, the name centred, the status a full-width card under the co-ordinators like the Interested button, the short link in the site's yellow.
*Claude's, in that plan:* the TV page's side laid out upright, 1080 × 1920, a PNG so the code stays sharp; the QR box's heading the TV page's words by state, but the code always opening the tournament page, and "Scan for the league" for a season; the message a line each (name, date, venues), the link last; a computer downloads the picture and copies the message, as the scoresheet's picture downloads; no glow (3 Dec).
*UV, the same day:* the message goes with the picture in WhatsApp, as its caption. *Claude's, how:* it is passed with the picture (Android's WhatsApp takes it as the caption) and the same tap copies it, to paste where WhatsApp drops it (reported of an iPhone's; WebKit bug 251500).
*Claude's, how:* drawn by hand on a canvas from the page's data and its own tile drawings. *Rejected:* drawing the page's HTML into the canvas through an SVG, which WebKit taints, so an iPhone could not save the picture.

## 2026-12-10 — Each event carries its own payment setup

*Decided by UV:* each event holds its own payment setup on a Payments card: which account takes its money, the entry fee, Pay online and the payments received. A club may hold several accounts, as it has many directors. The club's page manages every event's and every player's payments.
*Why:* it fits the site's rule that a setting lives on the card of the thing it changes, and a club's directors may take money into different accounts.
*Open, for UV:* where the card opens, one credit balance per club or per account, and who adds an account (`docs/design/payments.md` Q14 to Q16).
*So:* `docs/design/payments.md` §1, §4, §6, §11, §13.

## 2026-12-10 — Payments Stage 1: four steps; the accounts card on the venue page; the late check flags

*Decided by UV:* Stage 1 is built in four steps, stopping after each (the account and its card; Pay end to end on PayFast's test system; the safety nets; live with UV's R10). The payment accounts card opens on the venue's page, and at Stage 2 an event's entries pop-up opens the same card. "Me" (who sees Pay while an account is in Testing, and who gets the push when a notice fails) is the site owner account: one rule, whoever may manage payments. When PayFast's history shows a payment we never landed, the late check flags it and pushes UV, who presses Land; it never lands by itself. cloudflared is installed with winget for the test sessions.
*Decided by UV, with the stage's brief (10 Dec):* Q13, PayFast's Onsite pop-up on our page, inside a card that cannot be closed until the pop-up reports back (paid or closed), PayFast's own page where it cannot start. Test payments only on the local copy, through a temporary cloudflared tunnel stopped afterwards; on production "Testing" is the live details with Pay shown only to UV, and sandbox payments are refused. Paying twice for one request is undecided; until UV decides it is recorded, nothing lands, UV gets a push and the card shows it. The build's shape as agreed in the chat before: one edge function `payments` (start, check, PayFast's notice) with PayFast's own code in one file; one landing function for every way credits are bought; PayFast's payment id and fee only on the notice record.
*Why:* the club's page manages every event's and every player's payments (10 Dec, decision 7); one rule for managing and for testing; landing money from a second source is UV's call.
*Rejected:* the card in the entries pop-up only, on the Add credits card or on the staff page; Pay in Testing for UV's personal account; the late check landing by itself.
*Claude's, accepted with UV's go:* an online request is never cancelled and money arriving after its 24 hours still lands; PayFast gets 200 once a notice is saved and decided, 500 only for a fault at our end; a notice is saved first and its outcome written once; new details or a new passphrase clear Check and take Live back to Testing; test files have the payer's name and email replaced; Sandbox is refused on production by the card and by the edge function; the agreement fields wait for Stage 5.
*So:* `docs/systems/payments.md`; `docs/STATUS.md` P4.

## 2026-12-10 — Paying online: the payment card under PayFast's pop-up

*Claude's, in building step 2 (not asked of UV):* while PayFast's pop-up is open the payment card is shown non-modal at the foot of the page and PayFast's layer is raised over it; when the pop-up reports back the card is modal again. Card or Instant EFT is the way chosen first on Checkout whenever the venue takes payments online. A player with no email address is refused before PayFast is asked, because PayFast's Onsite requires one.
*Why:* an open modal dialog makes the rest of the page inert, PayFast's frame with it (proved in Chrome and WebKit with PayFast's real engine); UV's Q13 card still cannot be closed while PayFast is open.
*Rejected:* moving PayFast's frame inside the card (Chrome loads PayFast's page twice); the card closed while PayFast is open (it would not be there when the pop-up reports back).
*So:* `docs/systems/payments.md`, "Paying online".

## 2026-12-10 — A tournament's status runs its life; the draw locks when the first round starts

*Decided by UV (before the 34K comp's draw: everyone sees the draw and it cannot change unless the director forces it; "this sounds like a status change"):* a new tournament is Open for entries at once (Not open yet only by hand). Automatic moves it on: Ready to start once the draw is filled, Running once a round is started, Finished once the final is published. The director may set any status by hand; it holds until Automatic is chosen again. In Ready to start the draw can still be shuffled; once the first round is started it locks by itself, and only Clear to start changes it, putting it back as it was when the round started. Clear completely only before then. The format is fixed once the draw is filled. Finished locks everything as it is. Ready to start held by hand lets the director fill the draw and start round 1 while players cannot score, and nobody is told their match until it is Running. The Status card explains each status in a table, as the roles table does.
*Rejected:* a lock switch on the draw (UV's first idea, folded into the status); the draw locked from Ready to start (shuffling must still work).
*Replaces:* 28 Nov "The draw makes itself" (no draw is made by itself anywhere now); 29 Nov's draft draw remade by a format change; 4 Dec "filling asks to start" (the Set to Under way? question) and "Editing the draw"'s format warning in place of a lock; 2 Dec's rewiring of a started match, and any drag that changes the draw after the first round starts.
*Claude's, put to UV in the hand-back:* a walkover or withdrawal counts as the round started; Clear to start takes back withdrawals too; players put themselves down only while Open; the format's own options are fixed with it; Ready to start green, as Open; under Finished the database refuses scores and overrides, the page the rest.
*So:* `docs/systems/tournaments.md`, "Tournament status"; `docs/systems/competition.md`; test `166`.

## 2026-12-10 — PayFast's notice: what each outcome does

*Claude's, in building step 2's notice (not asked of UV):* besides the four checks, the notice must name the account's merchant ID, the account must be PayFast's, and a sandbox account is refused outside the local copy; the database checks the amount again itself. PayFast's validate is asked only once every other check passes. A post that is not a notice at all (no signature or no reference) is refused and not kept. A notice whose reference is no request of ours tells the site owner only when it came from PayFast's addresses. A CANCELLED notice, a resend of a payment already landed, and a landed payment tell nobody. The address checked is the first the headers give, `cf-connecting-ip` first; every notice keeps them all.
*Why:* anybody can post to the notice address, so what tells UV must be worth his attention; the strong checks are the signature and PayFast's own validate, and validate is not asked for a notice that has already failed.
*Rejected:* saving every post to the address (a flood would fill the table); pushing UV for every failed or unknown notice from anywhere.
*So:* `docs/systems/payments.md`, "PayFast's notice". Which header carries PayFast's address on production is confirmed at the R10 payment (step 4).

## 2026-12-10 — Interested entries take no place: built

*Decided by UV:* 8 Dec, ui-list 193 ("allows any number of interested (only confirmed affects free)"), built on 10 Dec ("We should allow any number of players to mark "interested". Only confirmed places full will prevent new entries"). STATUS TP3; migration `20261210141347_interested_take_no_place`.
*Claude's, for UV to correct:* every way onto Confirmed is refused once every place is confirmed, the director's too (adding, a move, Paid confirming), as adding already was: the director raises the maximum to go past it. Pasted walk-ins go straight onto Interested (`tdc_add_walk_in_entrants` takes a status) instead of onto Confirmed and then moved, which a full Confirmed would refuse. I'm interested says Full and stays on, as the sandbox drew it. The venue page's tile says "12 of 16 confirmed" (it said entered); the competitions list, the TV look and the poster's Places left count the same way.
*Replaces:* 8 Dec's fix-run choice (1), Places left counting Interested and Confirmed.
*Rejected:* the director confirming past the maximum (it would mean nothing on the director's own cards).
*Opens:* payments Q18: an interested player's place is no longer held while they pay.
*Taken out the same day (UV: "I didn't ask you to implement a new system to show interested vs confirmed"; "We already had a design with the blocks and the bar"):* the venue tile's "12 of 16 confirmed". It says entered again. The `confirmed` count `20261210141347` gave `tdc_venue_competitions` comes out in `20261210151652` (UV, asked: "Remove it now with a new migration (push after the site)").

## 2026-12-10 — The competitions list: the status is the outline; a card stays open on a tap on its own empty space

**Decided by UV:** on `/competitions/` a banner's status is its outline, grey once finished, green running ("Active is supposed to be in green") and yellow for every other status, with no bar down its edge; what shows is chosen by three switches, All · Leagues · Tournaments, All · Singles · Teams and All · New · Active · Finished (Active running only: UV, "Active should only be running tournaments", replacing the same day's "active only should only hide the finished events"); the venues' names are green. All of it on every page the parts show (UV: "These update should apply site wide (like on the clubs pages)"): every small banner, every venue name. A pop-up card no longer closes on a tap on its own empty space; a tap off it still closes it.
*Claude's, for UV to correct:* cancelled counts as "all other statuses" (yellow); New is not open yet, taking entries and ready; the leagues switch has an All place, as Singles and Teams does.
*Replaces:* 8 Dec's edge colours on the list (grey, a green outline, yellow, green).

## 2026-12-11 — Payments step 3: the safety nets, as planned

*Decided by UV (the plan's five questions, 11 Dec):* the late check is started by page loads by anyone signed in, as the pushes and the receipt emails are (no pg_net, nothing new outside). A payment in PayFast's history that is not from this site is flagged too, with no Land button. Check proves the merchant ID and passphrase only (PayFast's API never sees the merchant key); the key is proved by the R10 in Testing. Problem notices stay on the Payments card for 30 days, a missed payment until it is landed. The venue page's Payments row stays as it is.
*Rejected:* the late check only when the Payments card is opened (a missed payment could sit unseen for days); an outside scheduler; Check asking PayFast for a pop-up to prove the key (an unpaid attempt left in PayFast); a Seen button on notices; "· 1 to land" on the venue page's row.
*Claude's, in the plan UV said go to:* Check is a signed ping to PayFast's API, and a refusal changes nothing; details saved while Check runs are not marked; a flagged payment is a notice of its own in `tbl_payment_events` (outcome `missed`) and Land adds another (`landed`), so no notice is ever changed and PayFast's notice arriving later is a repeat; a waiting online top-up is watched from 30 minutes to 48 hours after it was made, PayFast's history read at most once an hour per account; rows from the last 30 minutes are left for their notice.
*Claude's, in building Check:* with the local copy's settings the payments function also takes calls from `localhost` on any port (the page checks serve the site on their own).
*Claude's, in building the late check (11 Dec):* a payment of ours for another amount, or a second payment for a top-up already paid, is flagged without Land (refund in PayFast, or credits by hand), as a notice deciding the same would be; a payment whose notice already told the site owner (paid twice, unknown from PayFast's addresses) is not told again; PayFast's history is read up to five pages of 1,000; it is read as CSV, or from inside `{ "response": … }`, as the docs show both.
*So:* `docs/systems/payments.md`, "Check", "The notices on the card", "The late check and Land"; `docs/STATUS.md` P4.

## 2026-12-11 — The payment card after PayFast's own page fails (PM4)

*Decided by UV (on Claude's recommendation):* back from PayFast's own page with the payment unpaid, the card says what it already says for one closed at PayFast: Not paid, "Nothing was taken.", Try again. PayFast's page not arriving at all unlocks the card after 60 s, the same way. The other locked waits (starting, PayFast's pop-up) go on STATUS for later (PM6).
*Why:* a phone keeps the page whole when the player leaves for PayFast, and Back hands it back with the card still locked in its leaving state; nothing unlocked it (UV's R10, 11 Dec, reproduced in WebKit). The card must end on words and Close whatever PayFast does.
*Rejected:* new words for "back before finishing" (wrong only if someone paid and pressed Back before PayFast sent them on; their credits still land).
*So:* `docs/systems/payments.md`, "Without the pop-up".

## 2026-12-11 — Payments: in Testing, the venue's staff are offered Pay too

*Decided by UV:* while a payment account is in Testing, Card and Instant EFT are offered to whoever may manage payments and to everyone on the venue's staff list (owner, admin, staff); a player still sees no Pay. Live, Paused and Not connected are unchanged; managing accounts stays with the site owner.
*Why:* PayFast refuses a merchant paying itself, and an owner's site login is usually the PayFast account's email: UV's R10 as admin@ failed so. UV's personal account, staff at The Dive Club, pays the R10 instead, without setting the account to Live.
*Replaces:* 10 Dec's rejection of "Pay in Testing for UV's personal account" ("Payments Stage 1: four steps…").
*So:* migration `20261211085720_testing_pay_for_venue_staff`; `docs/systems/payments.md`, the states and "Who may pay online"; test `165`.

## 2026-12-11 — The Manage sandbox's moving icons: snooker's dots on all four

*Decided by UV:* the four moving sport icons on `/sandbox/manage/` share one style, snooker's dots. The pool table there plays as snooker's does, plain green and cream dots. Racing keeps its grey dot (Claude made it green; UV: "Put the grey back"). The home page's table and every other pool table keep their rolling, spotted and striped balls ("The hero animation should remain as is").
*Rejected:* the pool table's balls on all four icons; plain dots on every pool table on the site.
*So:* `TDCSportIcons.play`'s `dots` option (`scripts/sport-icons.js`, "The moving icons"); ui-list 296.

## 2026-12-11 — The Manage sandbox: snooker with six colours; banner markings unblurred

*Decided by UV:* the snooker icon has all six colours on their spots. A potted colour goes back on its own spot, and the next shot is at another colour, in no particular order. When a banner opens, its markings no longer blur (3 Dec's blur taken back); they still fade to 50%.
*Claude's:* a potted colour whose spot is taken goes on a random free spot. The cue ball goes in the D just clear of the three colours on its line, or anywhere behind the line when the D has no room.
*So:* `scripts/sport-icons.js` (`cueScene`), `scripts/sandbox-manage.js` (`marks`); ui-list 297, 298.

## 2026-12-11 — The racing icon's track edges are fences

*Decided by UV:* both edges of the racing track stand up and cast shadows, "like the nascar fence", varied round the two ends as padel's walls are. Until now the track was painted on the ground and only the dots cast shadows (3 Dec).
*Claude's:* the outer fence as tall as padel's back glass (4 m) round each end and 2 track units into each straight, and as its cage (3 m) along the straights; the inner wall half that (`FENCE` in `sport-icons.js`).
*So:* `scripts/sport-icons.js`, "Shadows"; ui-list 299.

## 2026-12-11 — The racing icon: a pit lane, pit stops, a strung-out race

*Decided by UV:* a pit lane beside the start straight, in the infield. The track's inner edge beside it is a painted line, open to the lane; the pit wall stands up. Now and then one dot makes a pit stop and rejoins, a little quicker for a moment ("a slight boost coming out"). The race strings out round the track rather than holding together in single file (3 Dec); dots close to each other race a bit harder.
*Claude's:* the lane two thirds of the track's width, curving in and out over 4 track units; a stop every 8 to 16 s, about a second at a random box; within 5 track units, 8% quicker; out of the pits up to 10%, fading over 5 s. A banner's details keep clear of the lane by narrowing the infield's room on both sides, so they stay centred.
*So:* `scripts/sport-icons.js` (`pitWall`, `racing`, `racingScene`, "Shadows"); ui-list 300, 301.

## 2026-12-11 — A soccer icon

*Decided by UV:* a fifth moving sport icon, soccer: real field markings, goals that cast shadows, three players in cream (the site's white) and a grey keeper with a green ball. The players pass and shoot; the attack turns round after each restart. A keeper in each goal (first one only, then UV: "There should be a goal keeper at each end"), each saving about half the shots he reaches and knocking the ball back out. A goal, or the ball off the field, goes as a potted ball does and comes back on the centre spot.
*Decided by UV, after:* the goals deeper, their shadows the slanted goal shape, four-sided from the side (crossbar height at the goal line, the net sloping back to a lower frame), not a box or a triangle; each end's goal and markings bigger; the corner arcs shown.
*Decided by UV, later:* the players move around more, switching positions and attacking more boldly; the whole game 1.25 times as fast. A keeper's save either held and kicked out or coming off him (Claude's: half each). High balls now and then, shown by the shadow, and some height on every pass (Claude's: a quarter of passes lofted, the keepers' kicks high, three in ten shots rising).
*Claude's, in that:* runs picked every 1 to 3 s, anywhere across and from just behind the ball to 30 m ahead of it, into the box when the ball is within 32 m of the goal; passes aimed 60% of the way to where the runner is going; first-time shots within 24 m.
*Decided by UV, later still:* the penalty areas smaller, the small box kept; the corner arcs a little bigger.
*Claude's, in the ends:* each end at 1.4 times real size, the penalty area then 1.2 ("the 11 yard box" read as the goal area with the 11 m spot and its arc, all kept at 1.4); the back frame 1 m at real size; the corner arcs 3 m (1 m is about 3px), then 4 m.
*Claude's:* soccer sits before racing, which stays last (3 Dec); the outline and goals in the primary colour like the other icons' edges, the outline casting nothing; play at twice real speed; a banner's details between the penalty areas.
*Decided by UV, last:* shots that miss, a ball out over the goal line being attacked coming back on a corner; long-range shots at random, with a lot of height; softer shots too. *Claude's:* aim off by up to 6 m (8 from range); the corner the nearer one, crossed high, its taker the nearest player, the other two in the box, the attack not turning round; out anywhere else, the centre spot as before; from up to 40 m a quarter of the time when not passing, 6 to 12 m/s up; a third of shots in range placed at 12 to 18 m/s against 22 to 28.
*Decided by UV:* the players faster at the top. *Claude's:* 9.5 m/s running (a sprinter's), 8 with the ball, from 7 and 6; the keepers kept at 6.
*Decided by UV:* one of the three players a grey defender, who never gets the ball. *Claude's:* he defends whichever goal is attacked, turning round with the attack; goal-side of the ball, 5 m off it, closing down the one with it for one tackle a run (four in ten won, else beaten and standing a second); onto a loose ball he is nearer than the attackers; a ball passing him won half the time. Won, it is knocked loose away from his goal at 6 to 14 m/s; in the box at a corner.
*Decided by UV:* the keepers come out of the goal area when defending. *Claude's:* only the attacked goal's keeper; off his line a quarter of the way to the ball, up to 12 m; out at 8 m/s for a loose ball coming down in his area that he is nearer than the attackers, claiming it within reach; at the feet of one with the ball in his area, who then shoots at once. Goals fell from about 60 to about 38 in ten minutes of play.
*So:* `scripts/sport-icons.js` (`soccer`, `soccerScene`, "Shadows"); ui-list 302, 307, 308, 309, 310.

## 2026-12-11 — A banner opening leaves its drawing's markings alone

*Decided by UV:* when a sport's banner opens on the Manage sandbox, only its size changes; the markings are neither blurred nor greyed out. This takes back 3 Dec's blur and 50% fade (the blur already went earlier today).
*So:* `scripts/sandbox-manage.js`, `stylesheets/parts.css`; ui-list 304.

## 2026-12-11 — The credits history, brought forward

*Decided by UV:* after his live R10 ("I should be seeing the payments that were successful too"), the player's credits history (`docs/design/payments.md` §10) is built now, ahead of Stage 3: every credit in and out on Account card › Credits and orders. A staff change shows its reason to the player ("+20 · Added by staff: *reason*").
*Why:* a paid top-up dropped off the screen, which lists only requests still waiting; online payers will look for their payment there once the account is Live.
*Rejected:* the paid top-ups alone, on the page with no migration; waiting for Stage 3.
*Claude's, in the plan UV said go to:* plain rows (orders open from the Orders list below), 20 at a time with Older, the next 20 from the last row's id; only what landed, so a request never paid is not in it; the rows' words.
*So:* `docs/systems/foundations.md`, "Buying credits"; migration `20261211092951_credit_history`; test `170`; ui-list 303.

## 2026-12-11 — Grey is for markings; the sport icons' grey dots yellow

*Decided by UV:* in every sport icon, grey is for the markings only; what was a grey dot (racing's third car, soccer's keepers and defender) is yellow. This takes back "Put the grey back" for racing's dot (earlier today).
*Claude's:* a new `--color-yellow`, the dark theme's warning yellow (#ffae00) in both themes but deeper on the cream (#d99400), since the light theme's warning colour is a dark red; padel's mesh cage, a line of the drawing, left grey.
*Decided by UV, then:* no new colour: the light theme already has the yellow's counterpart ("we already have a corresponding color"). `--color-yellow` removed; the yellow dots are `--color-warning`, as the hero's yellow spots, #911818 in the light theme.
*So:* `stylesheets/sport-icons.css` (`.si-yellow`), `scripts/sport-icons.js`; ui-list 311, 319.

## 2026-12-11 — Soccer: two sides

*Decided by UV:* the soccer icon is two sides, green and yellow, each a keeper and two players, keepers in their side's colour, each side attacking one end only, with equal chances both ways; the ball cream. This replaces the cream attackers and the lone defender who never got the ball (earlier today).
*Claude's:* the side with the ball attacks; of the other, the one nearer the ball closes it down for one tackle a run (three in ten won; the loser stands a second), the other marks the runner 3 m goal-side; a won tackle, a quick ball intercepted (half the time) or a loose ball reached first is that side's; a goal is kicked off by the side that conceded, a ball out over a goal line is a corner for the side attacking that end, any other out the other side's kick-off; green attacks the bottom goal.
*So:* `scripts/sport-icons.js` (`soccerScene`); ui-list 312.

## 2026-12-11 — Pool, snooker and padel in green and yellow

*Decided by UV:* on the Manage page's pool table one ball green and the other yellow; snooker's six spotted balls yellow, with three green balls added, played green, then any yellow, then green again, the yellows back on their spots and the greens anywhere; padel one player green, one yellow, the ball cream. This takes back "any colour but the one just potted" (earlier today).
*Claude's:* a shot that pots nothing on (or the cue ball) starts again at a green, as a new visit in snooker; a green comes back anywhere in the top three quarters, as the pool balls do.
*So:* `scripts/sport-icons.js` (`cueScene`, `padelScene`); ui-list 313.

## 2026-12-11 — Padel doubles

*Decided by UV:* two players on each side of the padel icon, a green pair and a yellow pair.
*Claude's:* each keeps to his side of his half (left or right); a shot goes to either of the other pair, landing on his side, and his partner covers the other side at the same depth; the hitter then gets ready on his own side. The shots themselves are as before.
*So:* `scripts/sport-icons.js` (`padelScene`); ui-list 314.

## 2026-12-11 — Soccer: each player his own speed

*Decided by UV:* the soccer players vary in speed when running.
*Claude's:* each player's top speed a share of the sprint, 0.85 to 1.1 (about 8 to 10.5 m/s), his dribble with it; each side one quicker (0.98 to 1.1) and one slower (0.85 to 0.97), so neither side is the faster, as UV asked for equal chances both ways; a run off the ball at 80 to 100% of his top, picked with each run; chasing, pressing and marking at his top. Keepers unchanged. With it, a player moves once a step: a turnover mid-step had let one move twice, for one frame at double speed.
*Decided by UV, then:* the players quicker as the field grows. *Claude's:* by however much it is longer or wider than the icon's, whichever is more, as padel's players and ball; the keepers as before, their areas not growing; the ball as before, its passes already paced to the distance.
*Decided by UV, after:* by as much was too fast, then by its square root still too fast on a wide banner; the ball as quick as the players' pace calls for ("it looks like the ball still moves very slowly", "ball speed should be proportional to player speed"). *Claude's:* the whole game sped up together, by the fourth root of the field's growth (a wide banner's field is 3 to 4 times as long, each metre drawn bigger); the players back to 8.5 m/s, 7 with the ball; passes arriving at about 10 m/s, played into the runner's path; shots 26 to 34 m/s (soft 16 to 22).
*So:* `scripts/sport-icons.js` (`soccerScene`); ui-list 315, 316, 317.

## 2026-12-11 — Soccer: easier defending, attacks that beat the press

*Decided by UV:* defending less effective (no goals were being scored); better attacking moves: with two defenders approaching, a pass to the open player, who runs with it; players spread out rather than moving in pairs.
*Claude's:* a tackle won 15 in 100 (was 3 in 10), the loser standing 1.5 s; a defender taking the other side's ball a quarter of the time (a dead ball always); the defender nearer the ball pressing tight only within 30 m of his goal, else 7 m off it; a marker a third of the way back from his man to the goal, at least 6 m off him, at 85% of his pace; the keeper saving 4 in 10 (was half) and claiming only balls under 12 m/s; the man on the ball passing at once when both defenders are within 9 m and his teammate has none within 6 m (shooting only within 12 m), running 1.2 to 2.4 s with it when none is within 10 m; runs picked at least 7 m from the defenders. About 30 goals in ten minutes of play, even both ways; an attacker with a defender within 3 m 13% of the time (was 26%).
*Decided by UV, then:* a player with space opening in front attacks it. *Claude's:* while no defender is within 10 m ahead of him and he is out of shooting range, he keeps running at the goal, cutting across half as much, before shooting or passing; a carry 6.2 m forward on average (was 4.2), one in ten over 15 m (was none).
*So:* `scripts/sport-icons.js` (`soccerScene`); ui-list 317, 318.

## 2026-12-11 — Soccer: a glide back to the kick-off after a goal

*Decided by UV:* after a goal the players go back to a kick-off position with a quick move, not at their running speed, so it reads as the reset.
*Claude's:* players and keepers glide there, easing in, there before the ball is back (about half a second on screen); after a ball out or for a corner they still run; the kick-off taker chosen once when the ball goes out, so the two never swap on the way.
*Decided by UV, then:* the glide half as fast. *Claude's:* after a goal the ball stays away a little longer (0.78 s on screen, other restarts 0.47 s), so everyone still arrives first.
*So:* `scripts/sport-icons.js` (`soccerScene`); ui-list 320, 325.

## 2026-12-11 — Soccer: the ball at the feet, angled runs, bursts

*Decided by UV:* the ball edge to edge with the dot of the player who has it, not on top of it; on the side he is going; taken at the edge of his dot, not on it and then jumping out; runs with the ball at angles as well as straight; now and then a burst of speed for a faster run.
*Claude's:* the gap a dot's width in the icon's metres at its size (`resize`); the ball taken within that gap and a little more, then swinging round to his way at no more than 4 radians a second of play and easing out to the edge, standing (a corner) toward the goal; his line with the ball picked every 0.6 to 1.4 s, up to about 55° off straight, turning in off a touchline, within 30 m at the goal give or take 30°, half the angle in open space; a burst about once every 8 s of play per player, a quarter quicker for 1 to 2 s.
*So:* `scripts/sport-icons.js` (`soccerScene`); ui-list 321.

## 2026-12-11 — Soccer: goal kicks, and a keeper's deflection any way

*Decided by UV:* a keeper's deflection may go in any direction; a missed shot is a goal kick out to the field. This takes back a miss coming back as a corner (earlier today): a corner now only when the defending side, the keeper, put it out.
*Claude's:* the side that touched the ball last is kept; out over a goal line off the side attacking it (a shot or pass), a goal kick: the ball set down on the edge of the goal area on its side, the keeper walking up to it and kicking it long, his side out wide in their own half, the other side back off the box; a deflection never on into his own net (it would read as the keeper scoring), losing a third to a half of its pace.
*So:* `scripts/sport-icons.js` (`soccerScene`); ui-list 322.

## 2026-12-11 — Soccer: corner flags as shadows only

*Decided by UV:* the corner flags shown only by their shadows.
*Claude's:* a pole 3.5 m high (taller than real, so it reads, as the ends are bigger) with a flag 1.6 m by 1.1 m near its top, its shadow a strip a little over a pixel wide; the flag out across the shadow on the side away from the field (along the goal line it lay along the pole and was lost on the Manage page's turned icons).
*So:* `scripts/sport-icons.js` ("Shadows", `fixedShadow`); ui-list 323.

## 2026-12-11 — Racing slower on a banner

*Decided by UV:* the racing a bit slower when the banner is expanded.
*Claude's:* a lap took the same 4.5 s however long the track was stretched, so the dots raced far quicker round a banner; now a longer lap takes longer, by the square root of how much longer it is (a lap 2.3 times as long: 7.1 s, the dots 1.5 times as quick along it rather than 2.3).
*So:* `scripts/sport-icons.js` (`racingScene`); ui-list 324.

## 2026-12-11 — Payments: Live without the late check; the shop's coming-soon line deleted

*Decided by UV:* The Dive Club's account goes Live without the late check, while PayFast's live history answers 403 (STATUS PM5) and the email to PayFast is on hold. The shop's line "Online payment is coming soon. Pay at the club for now." is deleted from the page in the same step as Live.
*Why:* the normal route is proved on production: UV's R10 from his personal account (staff, account in Testing) landed by PayFast's notice at 11:12, every check passed (PayFast 348171539).
*Accepted with it:* a payment whose notice fails a check shows on the venue's Payments card and pushes the site owner, but cannot be landed until PM5 is fixed; one whose notice never arrives is not found at all (only PayFast's history would find it), and the player's card stays on "waiting for PayFast to confirm". Its credits are never added by hand (Land would add them again). *Corrected the same day (Claude's wording, put to UV): the entry first said a notice that never comes is shown too.*
*Rejected:* waiting for PM5 before Live; hiding the shop's line by a rule whenever the club's account is Live.
*Replaces:* UV's rule earlier on 11 Dec, fix PM5 before Live.
*So:* `src/shop/index.html`, `shop.css`; `docs/systems/payments.md`, "The late check and Land"; `docs/STATUS.md` P4, PM5.

## 2026-12-11 — Padel: the doorway in the cage's shadow

*Decided by UV:* the padel court's shadows show the opening players use to walk on and off: one opening a side, its height between the net's and the cage's, the cage carrying on above it.
*Claude's:* the opening at the net, 2 m wide and 2 m high (fixed in metres, so it keeps its size on a stretched banner); the shadows only, the drawn cage line unbroken.
*Rejected:* Claude's first try, two openings a side, one each side of the net, open the cage's full height.
*So:* `scripts/sport-icons.js` ("Shadows", `fixedShadow`, `DOOR_W`, `DOOR_M`); ui-list 326.

## 2026-12-11 — Padel: the court's shadows twice as long

*Decided by UV:* the padel court's shadows cast as if twice the height, so they reach further.
*Claude's:* the walls, the cage (and over the doorway) and the net doubled, by one factor; the players' and ball's shadows left as they were, and racing's fences (set from padel's heights) unchanged.
*So:* `scripts/sport-icons.js` (`COURT_TALL`, `fixedShadow`); ui-list 327.

## 2026-12-11 — Padel: the shadows not cut off at the icon's edge

*Decided by UV:* the doorway shows on both sides of the wall; the fault was the clipping. Padel's shadows now run past the icon's edge, as the track's and the field's do (padel's were stopped there since 3 Dec), so the cage's band past the doorway shows when a side casts outward.
*Rejected:* Claude's first fix, the shadow solid over the doorway where it falls outside the court.
*So:* `scripts/sport-icons.js` (`fixedShadow`); ui-list 328.

## 2026-12-11 — Payments: Apple Pay through PayFast's own page

*Decided by UV:* Checkout on the Add credits card gets an **Apple Pay** row, shown only on a device that can pay with Apple Pay, which sends the payment to PayFast's own page instead of the pop-up (option A of three). Card or Instant EFT keeps the pop-up and stays chosen first.
*Why:* Apple Pay is enabled on the account but PayFast's Onsite pop-up does not offer it (PayFast's own Onsite page; it showed SnapScan and Zapper but not Apple Pay, in Safari and the home-screen app); PayFast's own page lists every enabled method.
*Rejected:* every iPhone payment to PayFast's page (B: the pop-up lost for card payers too); everyone to PayFast's page (C: undoes the pop-up chosen on 10 Dec); PayFast's dashboard Pay Now button (it carries no top-up, so its notice would be `unknown` and no credits would land); opening PayFast's page straight on Apple Pay (`payment_method=ap`) for now, as the value is unconfirmed and it needs the edge function changed (*Claude's proposal, agreed by UV*).
*So:* `credits-card.js`, `pay.js`; `docs/systems/payments.md`, "Paying online".

## 2026-12-11 — Payments Stage 2: pay in one step

*Decided by UV (the stage's questions, 11 Dec):* paid by hand stays a plain mark, no credits written under it (Q3). A payment made through the site marks Paid by itself and is locked; every other payment is ticked and unticked by hand (Q4). A site payment is changed only by Refund to credits, which the venue's owner or admin and the site owner may press, not the director (Q4 with Q7); refunding a withdrawn player is their choice, asked first (Q7). The top-up is exactly what is missing, or R5 when less (the extra stays as credits), at the venue's price with no discount (Q6). A tournament is paid at the venue it is played at when there is one; with several, its payment settings ask which; no venue, no payment on the site (Q12). Pay once on the list, interested or confirmed and unpaid (Q5); to an interested player only while a place is free, and one whose place filled while paying is Paid on Interested (Q18). The payment settings sit on the Confirmed card's entry settings (Q14). One credit balance per club (Q15). Pay on the site off for a new event until turned on. A shop order paid in one step waits 24 hours as "Waiting for payment", then is cancelled. Then: "Complete all of stage 2 that you can. Save questions for later", committing step by step.
*Rejected:* cash recorded as credits underneath, with Cash, Card or Free chosen on the player's screen (Claude's suggestion for Q3 and Q4); the director refunding a site payment.
*Claude's, building step 1:* an entry or buy-in that money on the site touched is kept (removing the entrant withdraws them; the buy-in is not removed; the tournament is not deleted, "Cancel it instead"); a top-up that lands after its entry can no longer be paid (withdrawn, paid meanwhile) leaves the credits on the balance and says why; a second Pay R… for the same thing and amount gives the waiting request back; Pay on the site needs the paying venue to sell credits; a team's or pair's entry and league fees are not paid on the site yet (doubles, STATUS TP2; Stage 8).
*So:* migration `20261211115734_pay_in_one_step`, test `171`; `docs/systems/payments.md`, "Paying for a tournament"; `docs/STATUS.md` P4.
*Claude's, building step 2 (the shop's Pay R…):* the player may cancel an order waiting for its payment (nothing was taken); one past its 24 hours reads as cancelled at once and is set cancelled when the player next uses Pay R…, rather than by a timed job; Credits is the way chosen first when Pay R… can make up what is short; no Apple Pay row in the shop yet (the pop-up only, as for the Add credits card's Card or Instant EFT). Migration `20261211120700_pay_in_one_step_shop`, test `172`; payments.md, "Paying for an order".
*Claude's, building step 3 (the tournament page):* Pay sits above the entry buttons; the list card's quick Paid keeps its one word for a site payment (the name beside it needs the room) and says why when tapped, while the player's screen says "Paid · on the site"; "Paid at" is asked only with several played-at venues.
*Claude's, building step 4 (refunds):* the refund is allowed by a role at the venue the payment was made at; a refunded entry keeps its list and status (only its Paid comes off); cancelling a tournament refunds its site payments whoever cancels it (the design's rule, not a refund pressed by the director); the player gets no message of a refund beyond the credits history.

## 2026-12-11 — The bar's contents clear of iOS's blur under the clock

*Decided by UV:* "move the nav bar contents down (and also remember to move fixed icon in the loader as well)". In the home-screen app on an iOS device held upright, the bar's top (`--nav-top`) is 2.5rem more (`--ios-edge-blur`, `variables.css`), so its buttons and logo, the loader's and wallpaper's icon, the tab, the sticky heads and where pages start all sit below the blur. A browser is unchanged.
*Why:* iOS 26 on (stronger in 27) blurs a strip about 40pt under the clock over an installed web app, whatever is drawn there; nothing of ours changed (UV, 11 Dec: "it used to be completely clear"). No setting stops it, and a solid bar under it is blurred too.
*Rejected:* a plain strip kept at the top only while the bar is away; leaving it as iOS draws it. *Also:* the bar's picture loses its green glow (17 Nov), under UV's 3 Dec "no green glow anywhere".

## 2026-12-11 — Payments Stage 2: the saved questions, and the ways first

*Decided by UV ("Yes to all" to the three saved at Stage 2's end):* every Pay R… (the shop's, an entry's, a buy-in's) offers the ways first, as the Add credits card does; the player is told when a site payment goes back to their credits ("50 credits back for Summer Singles"); the Status card's Cancelled says first how many site payments go back.
*Decided by UV (the ways):* the Apple Pay row is not Apple Pay alone (PayFast's own page holds every way), so it shows on every device, first and chosen first, Card or Instant EFT under it. Each way carries the logos of what it opens: every type enabled on the account, none on both, bare, in green; Maestro one grey circle and one green.
*Why:* PayFast's own page cannot open in a card on our page (it answers `X-Frame-Options: DENY`), so the pop-up stays for cards and Instant EFT and the own page for the rest.
*Claude's:* the words "Apple Pay and more"; Mastercard in one colour, the overlap lighter; Instant EFT and Scan to Pay drawn as an icon and the words (PayFast's site refuses automated fetches); the refund notice in the `tournament` category, kinds `entry_refunded` and `buy_in_refunded`.
*So:* migration `20261211125300_refund_notice`, test `173`; `credits-card.js`, `pay.js`, `competition.js`; `docs/systems/payments.md`, "Paying online", "The ways' logos", "Refunds".

## 2026-12-11 — No page card; the light on the screen's frames

*Decided by UV:* "remove all page cards please (see affiliate clubs page)": a page has no raised card round it; its width and spacing stay. And the three fixes Claude proposed for the shadows' flicker and stutter, on every page alike ("make sure every page behaves the same way"): the light steps on the screen's own frames (a timer then the next frame), its offsets rounded to the screen's pixels, and the page edge a layer slid by the light rather than a shadow redrawn.
*Claude's, how:* 30 steps a second (every 2nd frame at 60 Hz, every 4th at 120), the nearest even rate to UV's 25 (9 Dec). The match stage's own inset shadows still repaint with the light.
*Rejected for now (Claude's proposals, not taken):* every card's shadow as a slid layer (about 30 styles), and a light that stays still on each page.
*Decided by UV, later the same day* (the stutter still seen on the payment card's logos and the menu's words: "I never asked for shadows from them"): Claude's option 1, as a test of its explanation, which a headless browser could not show: what floats over the page (the nav bar, the side menu, the account panel, every pop-up card) casts a still shadow, straight down, as do the parts on it. A phone draws each as one picture with its shadow, so a shadow following the light redrew its content a fraction of a pixel off. *Not taken (yet):* their shadows on layers of their own that the graphics chip glides, which keeps them following the light but needs an inner box in every pop-up card. Also: the page edge has its own layer on touch screens only, as on Windows it took the page's sharper text away.
*Then (UV, after the deploy: still flickering, every logo but Instant EFT and Scan to Pay):* UV's screen recording showed the logos vanishing whole for a frame or two at each step of the light, not shivering; that explanation was not the logos' cause. *Claude's, how:* each logo's file is written in the stylesheet rather than handed to its mask through a variable: each step restyles the page, and Safari reads a `url()` that arrives through `var()` as a new image every time, so the file is fetched again and nothing is drawn until it comes. Instant EFT, Scan to Pay and Maestro, drawn in code, held still. A layer of their own, tried first on a guess, was taken out again.
*Decided by UV, once the logos held still:* the floating parts follow the light again (the still shadow undone; it was only a test of an explanation that proved wrong). If the side menu's words shiver again, a screen recording first.

## 2026-12-11 — Payments: a tournament's fee changed after people paid

*Decided by UV (the four questions, 11 Dec):* what an entry owes is the fee now less what was paid on the site. **Raised** (20 to 30): the player is asked for the difference ("Paid 20 of 30 credits", Pay 10 credits or Pay R… when short), and **the entry stays confirmed and keeps its place** while it is owed, showing what is owed. **Lowered** (30 to 20): the difference goes back to each player's balance as a refund, with **a clear message to the director as well as to each player**. **Paid by hand** (cash at the bar) stays paid when the fee is raised; the director collects the rest by hand (no amount is recorded for a hand mark). **Buy-ins** follow the same rule as entries.
*Rejected:* a lowered fee left as it is (no money back); a Refund difference button for the venue's owner or admin; unmarking a hand-paid entry; counting an entry as unpaid until the difference is paid.
*Decided by UV (PM9's questions, 11 Dec):* the director is told before Save (a line under the fee) and after it (the card's line), with no tray notice; a player who paid on the site is notified when a raise leaves them owing; the rest of a raised fee may be marked paid by hand (cash at the bar).
*Claude's, building it:* what was paid on the site is counted from the ledger, not stored; paying the rest is a payment of its own that changes neither when they first paid nor their list; a payment may be refunded in parts, never past what is still paid (in place of one refund a payment); a refund leaving nothing paid makes it unpaid (a fee lowered to 0); the rest marked by hand stays paid whatever the fee does next, and a refund to nothing clears it; a withdrawn player is not told they owe. Migration `20261211143648_pm9_fee_changed`, test `175`; `docs/systems/payments.md`, "A changed fee".

## 2026-12-11 — A tournament's entry settings: a picker table, switches, connected cards

*Decided by UV:* how players get in is chosen on a table that is the picker, as the Status card's: a column a way in (I add everybody, Anyone can mark themselves interested, Anyone can confirm their own entry), a row a thing a player or the director may do, each choice's explanation in its own column, **the chosen column in a green card** (ui-list 335, 336; the Status table's chosen column too). Pay on the site, Paid at, **Paid confirms** (on the screen for the first time, on by default as for every new tournament) and Visible to public are switches on connected cards under it. With Pay on the site on, the director may still choose Anyone can confirm their own entry; the table says they confirm **without paying**.
*Why:* UV's Test Payments, 11 Dec: players confirmed themselves without paying, as that way in allows, and nothing on the screen said so; Interested with Paid confirms already makes paying the confirmation.
*Rejected:* two switches in place of the three ways in (UV's other suggestion); turning Confirm their own entry off while Pay on the site is on.
*Then (UV, building it: "look for redundancies there. You have a pay on the site in the table and as a toggle"):* the table keeps only what differs between the ways in (putting their own name down, confirming themselves without paying); paying is the Pay on the site card's alone, whose words say when "I add everybody myself" shows players no Pay.
*Built:* 11 Dec, in the overseeing chat (page only); PM9's database steps in their own session.

## 2026-12-11 — Visible to public means public

*Decided by UV:* "in competitions, visible to public should mean visible to public, not just players involved." A league season or tournament set Visible to public is on everyone's competitions list, whatever its status and however players get in. Asked whether signed-out visitors see the list: "Yes, show public ones signed out." "There is no more poster to share": the switch's words no longer mention it.
*Why:* the list had copied the old lists' rule, so others saw a public tournament only while they could enter it (Open, its poster shared, entry not "I add everybody"), and a public league only when players could put their name down. A running public tournament was gone from everyone's list but its players'.
*Claude's, in the plan UV approved:* the list's second section is called Public (it was Open to enter); a card says Taking names or Join straight away only while it takes entries; the switch still shares the old poster in the database, which does no harm.
*So:* migration `20261211154432_competitions_list_public`, tests `154`, `069`; `competitions.js`, `competition.js`; `docs/systems/competition.md`, "The list".

## 2026-12-11 — Cancelling a tournament: a button asking its name, Uncancel, everyone told

*Decided by UV (after trying PM9; ui-list 340; the three questions, 11 Dec):* Cancel is a button on the Status card that asks for the tournament's name typed in, as Delete does, in place of the Cancelled switch; a cancelled tournament shows Uncancel there instead. When it is cancelled, every director and co-ordinator of it is told by tray and push, whoever pressed it included: "Test Payments cancelled · 1 payment, 50 credits, back to players". Uncancel sets it to Automatic, so it reads from where it stands (Open, Ready, Running); refunds stay refunded and players pay again. Everyone on the list is told "Test Payments is back on", and those refunded that they can pay again.
*Why:* the switch, kept on Save, cancelled with no more weight than any other setting and told the director nothing (UV cancelled Test Payments as admin@ and heard nothing); players told of a cancel need telling it is back.
*Replaces:* the Cancelled switch under the Status table (Claude's, 10 Dec). For the cancel notice alone, `private.tdc_notify`'s rule that nobody is told of their own action.
*Decided by UV, 12 Dec:* players on the list with nothing to refund are told of the cancel too ("Test Payments cancelled", "You were on its list."), or "is back on" would be the first they heard of it.
*Claude's, stated to UV and in the plan he gave the go to, 12 Dec:* Cancel acts at once, the typed name its confirmation, not waiting for Save; Uncancel asks yes or no; co-ordinators are everyone on the Co-ordinators card, referees and scorers too; whoever presses Uncancel is not told; a status set by hand out of Cancelled counts as uncancelling; back to Finished tells nobody.
*So:* built 12 Dec (migration `20261212074050`); STATUS PM10.

## 2026-12-12 — Payments: a service charge on every online payment, the same at every club

*Decided by UV:* every transaction carries a service charge, added on top by default, that covers what it costs until the money is received, so every party gets its full amount. It is the same at every club, so it feels fair to them all. UV's figure: something like R7 to R10, as Playtomic does.
*Why:* PayFast takes its fee before the money arrives: each R10 of 11 Dec landed as R7.33. Without it, The Dive Club and every connected club is short on every payment.
*Replaces:* for PayFast's fee, 10 Dec's "a club carries every cost that comes with them" (`docs/design/payments.md` §1, decision 5; §9). Chargebacks, refunds and a club's own card machine stay the club's.
*Open, put to UV:* the amount (a flat R7 covers a card payment up to R120, a flat R10 up to R199; a R500 one costs R21.49); whether UV's own fee comes out of it or is separate.
*Claude's, stated to UV:* charged once per online payment, never when credits already held are spent or when paying at the club; not given back when an entry is refunded to credits. Called a service charge, the same for every way of paying online, shown before Pay: PASA's rules stop a merchant charging extra for paying by card (its clarification, 10 Jun 2025), and say nothing on a service charge, so PayFast and the lawyer are asked before it goes live.
*Found 12 Dec, after the decision:* both gateways' terms go further than PASA. iKhokha's: no fee added to a purchase paid through it, and every customer is charged the displayed price (32.4.8, 36.1.2). PayFast's: the same price by card as by cash (5.3). So a charge on online payments alone, as Claude had read it, breaks both. **Put to UV:** the charge built into the one price shown, the same online or in cash (R100 for the club is shown as R110).
*So:* STATUS PM11.

## 2026-12-12 — Other clubs take money directly: no credits, no shop, any gateway

*Decided by UV:* other clubs do not use the credit system, and UV does not handle wallets for their players. For now a club connects its own payment gateway, not necessarily PayFast, and takes money payments for select things. No shop is run for them. The venue's page gains a settings menu where its owner sets a custom set of policies, attached to each payment the club allows. The site is not responsible for the payments themselves: it is, in effect, a simple POS for managing events. The agreement is still needed, but its draft waits until the system is refined enough to show as a ready-to-go thing.
*Why:* no club can be assumed to want credits, and a balance per player per club is a liability nobody asked for.
*Replaces, for every club but The Dive Club:* 10 Dec's "every payment buys credits at one venue" and its Pay in one step from a balance; the till and shop for other clubs "later"; PayFast first at Basil's and Billiard Café; the agreement running beside the other stages. The Dive Club keeps credits, the shop and PayFast as built.
*Claude's error, named to UV:* PayFast was assumed for the other clubs, in the design and in the code: the database allows no other provider, and the payments function, the payment card and the accounts card are written for PayFast.
*Claude's reading, stated to UV:* "cash payments" means money in place of credits, paid online through the club's gateway (a director still marks cash by hand, as today). With no balance to refund to, a refund is the club's, made in its own gateway; the site says who is owed one.
*Decided by UV, later on 12 Dec:* iKhokha is the one gateway to build for now; others wait until a club needs one.
*So:* `docs/design/payments.md`, "Changed 12 Dec"; STATUS PM12.

## 2026-12-12 — The home page starts again; player and club profiles become the way to events

*Decided by UV, the home page (built):* everything goes but the footer: the pool table, the player star, the affiliate banner, and with them the QR, the live match and the Get the app pill on the cloth. In their place the animations of `/sandbox/manage/` as they are when it opens, with nothing on a tap yet. The nav bar hides on scroll again. The pool table goes from this page only.
*Decided by UV, the direction (not designed, not built):* the tournaments and leagues page goes in time. Events are attached to clubs and people, and a player's or a club's profile is the way to them: search for one, see its events, open one. The profiles need upgrading for it. For now the page stays as it is.
*Replaces:* every home page entry of 16 to 28 Nov.
*Following from it, told to UV before the go:* the player QR shows nowhere now; Get the app is the pill under the bar, on phones only.
*So:* `docs/systems/file-map.md`, the home page; STATUS HP1.

## 2026-12-12 — The pool and snooker icons play by the hero's physics

*Decided by UV:* the home page's and the Manage sandbox's pool and snooker icons use the hero's physics and shot selection, with no change to their look. Snooker keeps its three greens, its six yellows and its order (11 Dec).
*Replaces:* the icons' own simpler table (no spin, the first straight pot that would go).
*Claude's, in that:* the look kept includes a potted ball shrinking into its hole and coming back once everything has stopped, not dropping in from above as the hero's. In the physics a ball is the size its dot looks, so they touch where they look to. Snooker's picker weighs every ball of the colour on, and leaves the cue ball for any of the colour after it. The pool icon's cue ball goes back anywhere clear, as the hero's, not behind the line.
*So:* `scripts/pool-sim.js` (the hero's table plays as before: same seed, every ball at every step the same), `scripts/sport-icons.js` (`cueScene`); ui-list 341.

## 2026-12-12 — The light's shadows glide: no more whole-pixel steps

*Decided by UV:* the shadows' movement is clearly not smooth; fix it site-wide.
*Why it was not:* the offset was rounded to whole screen pixels (11 Dec). On a laptop a shadow moved in 4 frames of 100, stood still up to 236 ms, then jumped 1 to 1.4 px, sideways and down at different moments. Both browsers draw a shadow's edge part-way across a pixel, so the rounding bought nothing (Safari alone draws a set-in shadow at whole screen pixels, whatever it is given).
*So:* steps of a sixteenth of a screen pixel, the longest stand-still 33 ms and the biggest jump 0.28 px. The light eases from and to a stop. This revises 11 Dec's rounding and keeps its steps on the screen's frames.
*Claude's:* on a page so full that a step takes long, the steps come further apart, so they take at most a third of the time; the match page's slow drift in quarters of a pixel.
*Not taken, for UV if a full page still shows it:* each step restyles every element, not only those with a shadow. Reaching only those would make it nearly free, but changes how every shadow on the site is written.
*So:* `page-light.js`; ui-list 342; STATUS PC16.

## 2026-12-12 — The world map: our players' countries in green, our clubs in yellow

*Decided by UV:* a world map in a section of its own under the home page's animations, flat and grey, no shadow, its outline not simplified. **The rule:** the country of every nationality a player has on the site is green; every affiliate club is a yellow dot at its approximate position. Nationality is an option on the profile. The standard country list, the United Kingdom one country, "for now".
*Changed by UV the same day:* the site does not hold a drawing for every country. South Africa's is held; any other country is fetched from online when a player has given it.
*Claude's, told to UV:* one file of every country's borders from jsDelivr (205 KB, kept a year), not a small file a country: the small ones are drawn from coarser or other borders and would not meet our coast, and the detailed ones are up to 404 KB for Canada alone. It is the site's one dependence on somebody else's server for a picture; the privacy policy names it.
*Tried first, not kept (UV):* the land in green with shadows set in, then cast on the page; simpler outlines; the line between day and night in yellow (built and taken out the same day, commit 3c3d6ff).
*Following from the rule, told to UV before the go:* no country is green until a player gives it, South Africa included; walk-ins do not count until they have an account; the four Johannesburg clubs look like one dot.
*Claude's, in the plan UV gave the go to:* one nationality a player; the public map never says who or how many; the privacy policy says both.
*If the United Kingdom is split later:* players who gave it choose again, and the map needs a second source for the four.
*So:* `docs/systems/foundations.md`, "The home page's map"; migration `20261212094815`; ui-list 343, 344; STATUS HP1.

## 2026-12-12 — The world map removed

*Decided by UV:* "remove the map completely", the day it was built. This ends the entry above, its rule included (green countries, yellow dots); the last version is commit 6998c14.
*Claude's, told to UV:* what only the map used went too: `tdc_world_map`, a club's map position and its field on the Where card, the jsDelivr fetch and the privacy policy's lines on both. **Nationality stays**, with its country list: UV named it among the personal details (ui-list 345), and the profile shows it.
*So:* migration `20261212102028`; `docs/systems/foundations.md`, "Nationality"; STATUS HP1.

## 2026-12-12 — A tap on a home page animation fills the screen with it

*Decided by UV:* the animation stretches to fill the screen, turning as it goes on a screen held upright (first "rotate and then stretch", changed the same day). The ball does not change size, a pocket is always twice its width, and the track stays about as wide as in the row. This replaces "nothing on a tap yet" (12 Dec, "The home page starts again").
*Claude's, in the plan UV gave the go to:* the whole screen, the bar gone and the page still; the shape gives way to the screen's, so a table on a phone is longer than a real one; lines and dots keep their thickness; nothing else on it yet; another tap or Escape closes it. Since: the home page's tables have the new pockets in the row as well, so they match; the Manage sandbox's are as they were. The D, the pool table's cross and the track's bends grow with the screen, and a big table is played quicker, by the square root of how much longer it is (so a shot takes about 6 seconds, as in the row).
*So:* ui-list 346; `docs/systems/file-map.md`, the home page; STATUS HP1.

## 2026-12-12 — A table's lines as thick as a card's

*Decided by UV:* a table's outline and markings, and the lines of the five home page animations, are as thick as a card's lines: 1px. This ends the 1.5px of 3 Dec ("let dots and lines be 1.5x size") for the lines; the dots keep theirs.
*Claude's, told to UV:* the trails went from 1px to 0.67px, to keep his "trail lines should be thinner than table markings" (4 Dec).
*So:* ui-list 348.

## 2026-12-12 — The page edge's and the nav bar's shadows are hard

*Decided by UV:* the soft shadow round the edges of every page becomes a hard one (first "remove ... completely", then "Actually, make them hard shadows"). The nav bar's too: "the nav bar shadow should also be hard". This ends both of 3 Dec's exceptions: no shadow on the site is soft.
*Claude's, told to UV:* as dark as every other hard shadow (0.35 in the dark theme, from 0.7, which without its blur was a black bar). The match page's halves share the setting, so theirs are hard too.
*So:* `variables.css`, `--page-inset-*`; `docs/ui.md`, "The page set into the screen"; ui-list 45.

## 2026-12-12 — Events and clubs can be followed, and an event's follow carries on

*Decided by UV:* following, which was between players, extends to events and clubs, its news on the home page in Your Feed, a club's in the Clubs list and only for clubs you follow. Following an event carries on "a league's every season, a recurring tournament's every edition". Every frame sends its card to the top (Claude had suggested only a start or a result). Teams not yet.
*Rejected:* following one season or edition alone; every club showing its news.
*So:* an event is followed by its series (`docs/systems/players.md`, "Follow"). Private, as following a player is.

## 2026-12-12 — Starting a match or an event from a pop-up, and Demo

*Decided by UV:* each card under New on the home page opens a pop-up asking for one thing: a player, at least one player, or the event's name, "no other details needed to start a new event". Each has a Demo switch over Create, for a scorecard that saves nothing. A tournament's and a league's show the switch now and are wired later. New Team Match opens New Match at 2 vs 2 with the player in it, until a generic team match is built.
*Rejected:* leaving the switch off the two events until it works; a saved team match with empty seats, which needs new database work.
*Claude's, told to UV:* a demo match is in the browser alone, not a marked row in the database, so it cannot reach a statistic; Create with Demo on makes nothing for an event, and says so.
*So:* `docs/systems/matches.md`, "From the home page, and the demo scorecard"; ui-list 353.

## 2026-12-13 — A club you are tied to is yellow

*Decided by UV:* on the home page a club you are playing at is filled yellow, one you play at has a yellow outline, every other is filled green; a club's owner always sees it filled. A player's home club is not used for anything yet.
*Claude's reading, told to UV:* "playing at" is a match of yours being played there now; "play at" is being confirmed in a league or tournament there that is not cancelled, or having played a match there. Staff who are not the owner, and following a club, are no tie.
*So:* `tdc_my_clubs` (migration `20261213090000`), one answer for any page that needs it; ui-list 359.

## 2026-12-13 — The Cue Sports cards, three types of match, and a demo that saves nothing

*Decided by UV:* no card on the home page's table links straight to a page; Tournaments, Leagues, Players, Coaching and Officials each open a pop-up. Coaches and officials ask there and UV approves on an owner's page, shown nowhere else yet. A 1 : 1 match can be doubles; a team match is two teams whose players play as individuals. Whoever takes themselves out of a match they make keeps every right on it. Doubles and teams in tournaments are part of the same job. A demo has all the functions and saves nothing, with a switch on every event that a reload turns off.
*Rejected:* demo events kept in the database and deleted at night (Claude's suggestion); a list of every player on the Players page.
*So:* `docs/design/home-cue-sports.md`, the plan and what is *Claude's* in it.

**`2026-12-13` — A demo runs the site's own functions and undoes them; nothing is copied for it**
*Decided by:* UV what it does ("all the functionality but without the network functionality"; reload to leave it), Claude how
*Why:* the draw, the standings and every refusal live in the database. A demo that worked them out in the browser would be a second copy of all of it, wrong the first time a rule changed. So the browser keeps the list of acts and the database runs them afresh for each question, then undoes them. Every id comes from one helper, so the same acts give the same ids.
*Rejected:* a copy of the event made for the demo and cleaned up later (it would show in lists, tell people and need a sweep); the browser's own version of the rules; a demo that works offline.
*Touches:* `scripts/demo.js`, `tdc_demo`, the default of every table's id; `docs/systems/foundations.md`, "Demo mode".

**`2026-12-13` — A demo's scorecard is a real one, in demo mode; the browser-only demo of 12 Dec goes**
*Decided by:* UV (four states on a settings tree, filled to that point, a guide, then left to it), Claude how
*Why:* a match with nothing behind it could never show a team match, a draw or a signature, and every way of saving on the match page had to remember it. Demo mode gives the real page for nothing, and one function fills it for every kind.
*Replaces:* 12 Dec, "a demo match is in the browser alone".
*Touches:* `tdc_demo_make`, `parts/new-event.js`, `parts/guide.js`; `docs/systems/matches.md`, "From the home page, and a demo".

## 2026-12-14 — Anybody may run an event, three at a time

*Decided by UV:* tournaments and leagues are open to all players again, with no more than 3 events at once, so nobody can abuse it. Demos do not count; finished and cancelled events do not; every other one does. It does not apply to the owner account or to any venue's owner. A player who has 3 may not open a finished or cancelled one again until one of them is finished.
*Claude's, told to UV with the plan:* it counts for whoever made the event, not whoever is added to run it; a recurring tournament's next one and a league's new season count, as each is a new event; a venue's admins and staff have the limit. *Claude's, after the plan:* an owner may open anybody's event again.
*Rejected:* counting cancelled ones (a player cannot delete an event, so each would hold a place for good); asking in the pages alone, as since 27 Nov (the database took any number from anybody).
*Replaces:* 27 Nov, "Only owners create tournaments and leagues, for now".
*So:* `docs/systems/foundations.md`, "Who may run an event".

## 2026-12-14 — Demos run in the phone

*Decided by UV:* demo cards run locally, with all the functionality of a real one, faked. Ending one made from the home page goes back to the home page. Paying is pretended: the entry is marked paid, no money moves.
*Why:* UV met errors where a demo should have pretended, and each tap waited on the database (0.7 to 4.4 s).
*Claude's, proposed with the plan:* the database's own engine in the browser (PGlite) with the site's own functions, so no rule is written twice; the reason an in-browser demo was rejected on 13 Dec no longer holds.
*Claude's, in step 5:* a demo of a real event copies its rows as they are, once, and leaves out accounts, payment keys and others' credits; opening another real event from a demo ends it and says so, as what is done there is saved.
*Replaces:* 13 Dec, demo mode on the database (Claude's choice of how); its function left the database the same day (`20261214213000`).
*So:* `docs/design/demo-in-the-phone.md`.

## 2026-12-14 — A team match's two teams need not be level

*Decided by UV:* "we do not need an even number of players in teams since we allow walk-overs". His case: a player makes a team scoresheet in no league, scores it, and sends it to a director who connects it to the league (not built: `docs/BACKLOG.md` §6).
*Claude's, told to UV:* the frames come once each team has a player and one of them two; a missing player's frames stay open until the card is submitted, then are walkovers, the league's own rule.
*Replaces:* 13 Dec, frames only once both teams have the same number (Claude's choice).
*So:* `docs/systems/matches.md`, "A team match made for itself".

## 2026-12-14 — The owner's events page, and what sanctioned is

*Decided by UV:* a page for him alone with every league and tournament, a simple table each, a row opening a pop-up to open, sanction, show, set the status of or delete the event. Owner shows the creator and the directors. A played league may be deleted once its name is typed, refused while it is sanctioned. "Counts for ranking" becomes "Sanctioned". 8-Ball Mainstream is sanctioned, and the only event that is.
*Claude's, told to UV with the plan:* sanctioned is set on the event and carried to every match in it, played ones too. *Claude's, after the plan:* it stops the owner's own deletes as well, until it is turned off; cancelling stays on the event's own page, as it gives payments back; a new season starts not sanctioned.
*Replaces:* sanctioned as a flag only a tournament could pass on and nothing could set.
*So:* `docs/systems/foundations.md`, "The owner's events".

## 2026-12-14 — Sanctioned events first, with a trophy

*Decided by UV:* a sanctioned event is at the top of every list of events and has a trophy badge on its card, with a space of its own on the event's page; the trophy opens a table comparing it with an event that is not, on management and data, noted as subject to update. It says the event will count toward ranking points and is managed. Gold, over the picture (UV, the plan's recommendations).
*Claude's, told to UV with the plan:* first even when finished; not on lists of matches, the TV page, posters or shared pictures; "Will not count" for other events is Claude's reading of UV's words.
*Open:* ranking points are not worked out anywhere, and nothing settles them: to be designed with points and tiers (`docs/design/points-and-tiers.md`).
*So:* `docs/systems/foundations.md`, "The owner's events".

## 2026-12-14 — AI import: the instructions are on thediveclub.org/ai, and nowhere else

*Decided by UV:* the picture carries the address `thediveclub.org/ai`, and "all other instructions are given to the AI when it visits the link". Nothing that tells an AI what to do is on the picture, and the user types nothing.
*Why:* the picture is for people ("human friendly"), and whoever uses it should only have to hand over two things.
*Rejected by UV:* a page of typed instructions to paste ("This is not what we discussed"), and a how-to poster ("That poster should not exist"); both Claude's, 14 Dec.
*So:* `docs/design/ai-import.md`.

## 2026-12-14 — An AI's link opens the event as a demo, its draw as on the sheet

*Decided by UV:* the AI comes back with a link, and it opens the scorecard or the event filled in, nothing saved. Knockouts first.
*Claude's, told to UV with the plan:* double elimination, a round robin and single matches are refused in words for now; no short link, as that would store what it holds.
*Claude's, after the plan:* the draw is made from the link's own matches. *Rejected:* the site's own seeded draw, as planned, which cannot hold a bracket printed without seeds.
*So:* `docs/systems/foundations.md`, "Demo mode".

## 2026-12-14 — AI import: our format, and no number relied on

*Decided by UV:* "You can never rely on a numbering system… Its the AI's job to translate into our format. Regardless of numbering." The AI fills in a full scorecard in our format and compares it with the sheet. A discrepancy the site finds is to be shown on the scorecard, not said in a message (not built yet).
*Claude's, so as to do it, replaced by the entry below:* three tables to fill in, and numbers in the link as labels only.
*Rejected by UV:* rules on `/ai` written for one sheet's numbers or one AI's slip.
*So:* `docs/design/ai-import.md` §6.

## 2026-12-14 — AI import: a scoresheet made for people, opened in the demo

*Decided by UV:* "undo what you did before and follow the project", said of Claude's list of numbered matches. "No AI can get filling in a scoresheet wrong because its made for humans. They have a demo space for a reason." (13 Dec: "For AI's, we will provide partial or empty scorecards as a base".)
*Why:* the list had no rounds joined to each other, so a match copied twice looked like any other row.
*Claude's, so as to do it:* the link is the scoresheet itself, round by round, as printed; a winner's name in the next round joins the two. The game is on it, as a sheet often says it. `/ai` has a sheet only for what can be opened, a knockout. Links in the old form no longer open.
*So:* `docs/design/ai-import.md` §1.2 and §6; `docs/systems/foundations.md`, "A link an AI wrote".

## 2026-12-14 — AI import: the link always comes, and always opens

*Decided by UV:* the AI is told that "incomplete is ok and that it shouldn't fill in scores that aren't there", and to "translate regardless. It should deliver the link and then ask the user if they want to fix anything". The site opens such a link and shows what is odd in the draw, never a message in its place ("we should be showing it to the user on the scorecard rather than showing a random message").
*Claude's, so as to do it:* a match the link left out is drawn against "?", and a match not played yet that is printed twice is taken as one.
*So:* `docs/design/ai-import.md` §3 and §6; `docs/systems/foundations.md`, "A link an AI wrote".

## 2026-12-15 — One search on the whole site, with close matches

*Decided by UV:* a search finds close matches when nobody matches as typed, and "We should use one modular search for all pages"; the pages with their own move onto the shared one.
*Why:* a walk-in's name from a WhatsApp list is rarely spelt as the account's, so connecting them found nobody.
*Claude's, so as to do it:* close ones show only when there is nobody as typed, closest first, with no line saying they are close. What counts as close: a word the other begins with, a letter or two out, or the same sound. Clubs, events and countries follow the same rule in the browser. Spelling distance is Postgres's own add-on (`fuzzystrmatch`).
*Rejected (Claude):* loosening every search always: a common name typed in full would bring everybody near it.
*So:* `docs/systems/players.md`, "One search on the whole site".

## 2026-12-15 — Connecting a walk-in: a tap asks at once, and whoever is asked stays under the search

*Decided by UV:* "user clicks on account, request is sent immediately and until it is accepted, the player chosen and pic stay visible on the card below the search. Then, user can cancel the link via the cross there or user can accept and search will disappear". This replaces 13 Dec's choose, then Save (ui-list 362).
*Claude's, so as to do it:* an open card looks every 5 seconds for the answer; the search stays usable while waiting, and choosing somebody else asks them in the first one's place, as the database already did.
*So:* `docs/systems/tournaments.md`, "Walk-ins from Entrants, and connecting them".

## 2026-12-15 — The Team size pop-up is Players, and holds the entry settings too

*Decided by UV:* the Team size tile stays as it is and its pop-up becomes Players, with the Entry settings in it as they are; they stay on the Confirmed card as well ("I didn't ask you to remove it from anywhere. Just copy it over"). A league's opens to somebody signed out, with the Entry settings alone.
*Why:* UV could not find Visible to public: it was behind the last row of the Confirmed card, which the standings hide once play starts.
*Claude's, so as to do it:* one part drawn in both places; one Save for the card; a refused team size keeps nothing else on it.
*Rejected (UV):* taking the Entry settings off the Confirmed card.
*So:* `docs/systems/competition.md`, "The Players card".

## 2026-12-15 — One Entries pop-up, in the order people entered

*Decided by UV:* the Interested and Confirmed pop-ups are one, named Entries: "Clicking on interested or confirmed or withdrawn should keep the player in the same list and the entire list should be ordered by time of input". Leagues too, with the same buttons beside each player. Whoever is added starts Interested, as walk-ins do. The places bar and its line stay in sight as the list scrolls.
*Claude's, so as to do it:* the page itself keeps its two lists. The withdrawn and the suspended are grey in their place, with no group of their own. Somebody suspended has Paid alone beside them, so a suspension is not lifted by a stray tap. A team league keeps its teams at the top, whoever is on none under them.
*Rejected (UV):* tournaments only; people added from the search starting Confirmed.
*So:* `docs/systems/competition.md`, "The Entries card".

## 2026-12-15 — A person looks the same on every page

*Decided by UV:* a person's picture and name are one shared part, each page keeping its own layout; the full name is under the display name in every list and card, not in tables, the draw or the profile menu. What a tap on a person does stays each page's own.
*Why:* the same person was drawn a dozen ways: initials green, cream or grey, names in three weights, a broken picture where a photo failed to load, and full names only for whoever ran the event.
*Claude's, so as to do it:* the full names are read by the page, for signed-in visitors alone, as they already could be. Where a row cuts its line short, what the list says of them (Reserve, Away) comes before the full name; a role comes after it. Small tiles and the event banner keep the display name alone.
*So:* `docs/systems/players.md`, "A person's picture and name".

## 2026-12-15 — Twelve more elements look the same on every page

*Decided by UV:* "go with all your recommendations", on the plan of 15 Dec: an event's colour, one on every page (which colours: `docs/how-we-design.md`, Colour); one event card; every pop-up opened the same way; "Confirm you are playing", in yellow; one match row, with the opponent's picture, 3 : 1 and "vs"; search results as flat rows; people in staff's lists with their picture and full name; three lengths of date; how long ago in the notifications' words; "R50"; the cross that removes red, but on a filled card; a pop-up's headings grey in the display face.
*Why:* the same thing was drawn two to five ways, depending on the page.
*Left as they are (UV):* Follow and Share's colours, the trophy of an event with no picture, no full names in small tiles and on the event banner.
*So:* `docs/ui.md` and `docs/design/in-place-editing.md` §2, each in its own row.
