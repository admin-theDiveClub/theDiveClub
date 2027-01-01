# Test plan

UV plays or taps through a scenario on a real device. Claude checks the database afterwards and ticks it off here, noting what was stored. A test that leaves a match behind has its id in the notes at the end, so it can be found later.

Status: ☐ not run · ☑ passed · ✗ failed (see the notes)

> **First: sections 8, 11, 12, 13 and 14.** Their logic is tested against a local database; two people on two phones have never played them through.

- The match page is `/match/?m=<id>`; an older `?id=` address opens it too.
- A frame is corrected from its card: tap its block in the match history.
- Walkover, abandon the frame, pause, the match's settings and its time are under **Match settings**, over Timing.
- League nights are not covered here: they are in `docs/STATUS.md` §1, "Leagues and team nights".

---

## 1. The ordinary path

What every user does every night.

| # | Do this | Claude checks | Status |
|---|---|---|---|
| 1.1 | Open a match, signed in | It loads, names and score right, no console errors | ☑ |
| 1.2 | Score one frame: a break event, then a result | One new `tbl_frames` row, the right `frame_no`, `break_side` derived and not by hand, two participants | ☑ |
| 1.3 | Score three more | Breaks alternate, `card_version` went up once a frame | ☑ |
| 1.4 | Reload | The screen matches the database exactly | ☑ |
| 1.5 | Slide to undo | The frame is gone, the numbering closed up, no gap | ☑ |
| 1.6 | A walkover, from Match settings | `result_event = 'default'`, `break_side` and `break_outcome` both null | ☐ |
| 1.7 | Abandon a frame, from Match settings | `status = 'abandoned'`, no winner, no result event | ☐ |
| 1.8 | Score the match out to its target | It reads as over, and further scoring is refused | ☑ |

---

## 2. Corrections

| # | Do this | Claude checks | Status |
|---|---|---|---|
| 2.1 | Change an early frame's winner | The score follows; later breaks are worked out again if the rule depends on results | ☐ |
| 2.2 | Change who broke on frame 2 by hand | That frame has `break_side_manual = true`; later frames follow from it | ☐ |
| 2.3 | Give that frame's break back to the rule | `break_side_manual = false`, the break side derived again. No control found that offers it today (`setCell` takes `auto`, nothing sends it) | ☐ |
| 2.4 | On a break and finish frame, change the break event to Dry | It asks first. Stored `result_event` is `win`, not `break_and_finish` | ☐ |
| 2.5 | On a reverse break and finish frame, change the breaker to the winner's side | The same: asked first, stored as `win` | ☐ |
| 2.6 | Correct a frame in the middle of a long match | Nothing else changed, no renumbering | ☐ |
| 2.7 | Undo straight after a correction | The last frame is removed, not the one that was corrected | ☐ |
| 2.8 | Tap a frame in the history | Its card opens; it closes on Escape, a tap outside, or pulled down | ☐ |

---

## 3. Settings

| # | Do this | Claude checks | Status |
|---|---|---|---|
| 3.1 | Change who broke first, mid-match | Every break set by the rule flips; ones corrected by hand don't | ☐ |
| 3.2 | Change the break rule from Alternate to Winner breaks | All breaks worked out again from the results | ☐ |
| 3.3 | Set the break rule to Lag on each frame | The page asks who broke each new frame | ☐ |
| 3.4 | Turn **off** "break and finish must go to the breaker", record one to the other player, turn it back **on** | That frame becomes a plain win in the database, and the page says how many | ☐ |
| 3.5 | Turn off golden break with one already recorded | The same: made a plain win, and said | ☐ |
| 3.6 | Change the target to below the score | The match reads as over; nothing broken | ☐ |
| 3.7 | Answer who won the lag, then score several frames | Asked **once**; `first_break_side` stored on the match | ☑ |

---

## 4. Timing

| # | Do this | Claude checks | Status |
|---|---|---|---|
| 4.1 | Score a frame slowly, watching the rack and frame time | `rack_started_at`, `started_at`, `ended_at` stored and in order | ☑ |
| 4.2 | Pause the frame, resume, finish | `paused_seconds` is about the pause; the frame time leaves it out | ☐ |
| 4.3 | Pause the match clock, score a frame | Match time stands still; frame time runs | ☐ |
| 4.4 | Leave the page open for 10 minutes, then score | Sensible times, no runaway clock | ☐ |

---

## 5. Permissions

| # | Do this | Claude checks | Status |
|---|---|---|---|
| 5.1 | Open a match signed in as somebody not in it | It shows and follows; nothing can be scored, and no raw error | ☐ |
| 5.2 | Open it signed out | "Please sign in", with a link that comes back to it | ☐ |
| 5.3 | Open it as the venue's staff, not playing | May score | ☐ |
| 5.4 | Open it as the opponent | May score and correct: both players can | ☐ |

---

## 6. Bad addresses

| # | Do this | Claude checks | Status |
|---|---|---|---|
| 6.1 | `/match/` with no id | It says so plainly; no made-up match | ☐ |
| 6.2 | `/match/?m=hello` | "That is not a match id" | ☐ |
| 6.3 | `/match/?m=<a valid id, no such match>` | "Match not found" | ☐ |
| 6.4 | A team match's id | The team scorecard opens | ☐ |

---

## 7. Finishing a card

| # | Do this | Claude checks | Status |
|---|---|---|---|
| 7.1 | Submit a card | A `submitted` event at the current `card_version`; the match is `complete` | ☑ |
| 7.2 | Agree from the other account ("Looks right") | `agreed`, answered from the finished page | ☐ |
| 7.3 | "Something is wrong", with a reason | `disputed`, the match opens for changes again, the reason shown | ☐ |
| 7.4 | Change a frame on an agreed card | Refused by the database, not only hidden | ☑ (tested directly) |
| 7.5 | Try to reopen an agreed card, from either account | No way to; "This result is final." The database refuses it too | ☐ |
| 7.6 | Change a frame while the card waits for an answer | The submission lapses: back to `in_progress` | ☑ (tested directly) |

---

## 8. Two scorers at once

Every write to a frame carries the version the browser last read. One aimed at a card that has moved on is refused (`TDC01`), and the page reads again. Needs two devices.

| # | Do this | Claude checks | Status |
|---|---|---|---|
| 8.1 | Both score the same frame within a few seconds | The second is **refused**, not stored on top: "Someone else has scored", and it shows the other's score | ☐ |
| 8.2 | One adds a frame, the other undoes without reloading | The undo is **refused**, so the other person's frame stays | ☐ |
| 8.3 | Both correct different frames at once | The second is refused and read again. Nothing is merged | ☐ |
| 8.4 | Both score the frame that ends the match | One `submitted` event only; the other device says nothing alarming | ☐ |
| 8.5 | After a refusal, score again on the same device | It works | ☐ |

---

## 9. Offline

| # | Do this | Claude checks | Status |
|---|---|---|---|
| 9.1 | Aeroplane mode, score three frames, come back online | All three stored, in order, breaks right. (The queue checks the version once, before it sends, not for each frame) | ☐ |
| 9.2 | In aeroplane mode | Scoring works; settings and the history are locked | ☐ |
| 9.3 | Offline, score, close the browser, open it, come back online | The frames survived, or it says plainly that they didn't | ☐ |
| 9.4 | Offline, score; meanwhile somebody else scores online; reconnect | Everything held back and said, nothing half sent | ☐ |
| 9.5 | Offline, score the frame that ends the match | **No** question; the card waits to be submitted by hand | ☐ |

---

## 10. Real world

| # | Do this | Claude checks | Status |
|---|---|---|---|
| 10.1 | Score a full league night on a phone | Everything stored; anything surprising noted | ☐ |
| 10.2 | Hand the phone between two players each frame | No confusion about whose side is whose | ☐ |
| 10.3 | Score while turning the phone | Nothing lost | ☐ |
| 10.4 | A phone locks mid-frame; unlock and carry on | A sensible clock, the frame intact | ☐ |
| 10.5 | Give it to a player who has never seen it | Where they hesitate: the only test that finds what is unclear | ☐ |

---

## 11. Approval and finishing

A finished match **asks** before it submits. A tournament match set to Open to dispute, then locked is the exception: its deciding frame submits it.

| # | Do this | Claude checks | Status |
|---|---|---|---|
| 11.1 | A match with approval left alone, scored to its target | The default is the **48-hour window**. At the target the page offers Submit the card or Not yet; it does not submit by itself | ☐ |
| 11.2 | The same with no approval needed | It says it settles at once. On Submit: `submitted` then `agreed` together, the card locked | ☐ |
| 11.3 | On that match, change a frame | Refused, and no way to reopen it | ☐ |
| 11.4 | Answer **Not yet** | The card stays open, Submit is still there, no event written | ☐ |
| 11.5 | Dispute a finished match from the other account, then correct **two** frames | It does **not** ask again after the first. Only the frame that *ends* a match asks | ☐ |
| 11.6 | Submit by hand, then **Withdraw** as the one who submitted | A `reopened` event, and the match can be scored again | ☐ |
| 11.7 | Withdraw from the *other* account | Not offered, and refused by the database: they say what is wrong instead | ☐ |
| 11.8 | A **best of 5** to 3–1 | Over at 3 | ☐ |
| 11.9 | A **fixed 4 frames** to 2–2 | Over, with no winner: a draw is a finished match | ☐ |

### Notifications

| # | Do this | Claude checks | Status |
|---|---|---|---|
| 11.10 | Make a match against another account | They are told "You are in a match", with the target and the game | ☐ |
| 11.11 | Finish a match with the 48-hour window | They are told "Scorecard to check" | ☐ |
| 11.12 | Finish one with no approval | They are told it is finished and settled instead | ☐ |
| 11.13 | Agree, dispute, and delete | One notification each, to the right person | ☐ |
| 11.14 | Send a test notification from the iPad | If it fails, the message names the reason | ☐ |

---

## 12. Live updates

**Two devices on the same match.** The one not touched should follow.

| # | Do this | Claude checks | Status |
|---|---|---|---|
| 12.1 | Score a frame on phone A | B follows within a second or two | ☐ |
| 12.2 | Correct an early frame on A | B follows, with any breaks that moved | ☐ |
| 12.3 | Undo on A | B follows | ☐ |
| 12.4 | Submit on A, agree on B, watch A | A's finished page updates itself | ☐ |
| 12.5 | On B, tap a break event without finishing the frame; score on A | B does **not** redraw under your hands. It says somebody else has scored, with **Refresh** | ☐ |
| 12.6 | Tap Refresh | B catches up and the message goes | ☐ |
| 12.7 | Finish B's frame instead | The message goes by itself. (B's frame may be refused as in 8.1) | ☐ |
| 12.8 | Lock phone B, score two frames on A, unlock B | B is right when it wakes. **The one that matters**: a missed message does no harm | ☐ |
| 12.9 | Aeroplane mode on B, score on A, bring B back | The same | ☐ |
| 12.10 | Open the match on a **third** account | It follows and cannot score | ☐ |

---

## 13. When a match is played

| # | Do this | Claude checks | Status |
|---|---|---|---|
| 13.1 | Make a match set for next week | `scheduled_at` stored; the opponent's notification has the date | ☐ |
| 13.2 | Make one with no time | `scheduled_at` null; one notification, no mention of a time | ☐ |
| 13.3 | Change the time on the match page | **Both** players are told, you included | ☐ |
| 13.4 | Clear the time | "Match time cleared" to both | ☐ |
| 13.5 | Set a time with the year typed wrong (2036) | Refused: more than two years away, check the year | ☐ |
| 13.6 | Set a time on a settled match | It can't be changed, and the database refuses it too | ☐ |
| 13.7 | The time in the notification against the page | The page is your phone's clock; the notification is South African time | ☐ |

---

## 14. Tournament cards: published, objected to, sent back

A throwaway tournament with two player accounts and you as its director. Leave approval on the default (48-hour window). The database tests cover it (`014_match_approval`); never played on the live site.

| # | Do this | Claude checks | Status |
|---|---|---|---|
| 14.1 | Player A scores it out and submits | Player B sees a **published** result, until when it can be questioned, and Something is wrong; **not** Looks right | ☐ |
| 14.2 | B objects with a reason | The card stays locked and published; the director sees the objection. B cannot object twice | ☐ |
| 14.3 | The director presses **Send back** with a note | The note shows; player A can change a frame again | ☐ |
| 14.4 | A fixes a frame and submits again | Published again | ☐ |
| 14.5 | If the match had put somebody into the next round, watch the draw after 14.3 | Does the next round's place empty, or keep the player? UV has ruled it must keep them until the new result is in (`docs/STATUS.md` §3, TP4); note what happens today | ☐ |

---

## 15. Other sports, and an Americano night

Both migrations of 17 Dec and the site are live. One phone, signed in as yourself; for 15.10 a second account. About 20 minutes. Delete what you make afterwards, or leave it and note its id below.

| # | Do this | What you should see | Status |
|---|---|---|---|
| 15.1 | Home: tap **Snooker**, then **Padel**, then **Soccer** | Each opens its four cards over its own drawing, laid out as pool's: nothing cut off. Pool looks as it did | ☐ |
| 15.2 | Snooker: **New 1 : 1 Match**, pick a player, Create | On the match page the Discipline card offers Snooker, Ten-Red and Six-Red and nothing of pool's; no break and finish, golden break or reverse among the settings | ☑ |
| 15.3 | Score a frame on it, then change the race in Match settings | Both kept. Claude checks the match is `sport: snooker`, version 4 | ☑ |
| 15.4 | Soccer: **New 1 : 1 Match** | EA Sports FC and eFootball; free play, draws allowed | ☐ |
| 15.5 | Pool: **New 1 : 1 Match** and **Run a Tournament** as you always do | Nothing different. Claude checks both are `cue_sports`, version 4 | ☑ |
| 15.6 | Open an **old** pool match of yours (made before today) and change one setting | It saves. Claude checks it is now version 4, cue sports, everything else as it was | ☐ |
| 15.7 | A league night card (a team match): open it, change nothing | The frame order and who plays whom as before | ☑ (tested directly) |
| 15.8 | Padel: **Run a Tournament**, name it. On the **Format** card pick **Americano**; leave Mexicano off; Save. **Players** card: 1 vs 1. Add six walk-ins, all confirmed | The Format card has Americano last, with Mexicano under it and the hint; the matches say "No rounds yet" | ☑ |
| 15.9 | Tap the empty space under the matches: **Make round 1** | "6 confirmed players: 1 match a round, 2 sitting out". One match, a pair against a pair; the table lists all six; the status turns Running | ☑ |
| 15.10 | Tap the empty space again | No Make round 2: "Round 1 is being played". **Take back round 1**, then make it again | ☐ |
| 15.11 | Open round 1's match from the list and set its score as director (for example 6–3) | Back on the tournament it shows 6 – 3 in bold; the table: the winners 6 games each, the losers 3 | ☑ |
| 15.12 | **Make round 2** | The two who sat out play; nobody has the partner they had | ☑ |
| 15.13 | Score round 2. Turn **Mexicano** on (Format card). **Make round 3** | Pairs from the table: first and fourth against second and third of those playing | ☐ |
| 15.14 | Try to change the format to Round robin | Refused: "Its rounds are made, so the format is fixed" | ☐ |
| 15.15 | A player in round 3 scores it from their own phone | They can, as in any tournament while it is Running | ☐ |
| 15.16 | Set the status to Finished | Everything locks | ☐ |
| 15.17 | After UD8: on any match, tap one side's score ten times as fast as you can, then the other's five | The score shows 10–5 (or 5–10), no "Someone else has scored", and every game is in the history in the order tapped | ☐ |
| 15.18 | After UD8: a new padel match; on its Win condition card choose Sets, best of 3, Games a set 6, Deciding set Full set; Save | Sets is offered (it is not on a pool match's card); the tile says best of 3 sets | ☐ |
| 15.19 | Tap one side six games, then the other six, then the first one more each time until the set ends at 7–5 | The big numbers count the set's games; at 6–0 a set column 6–0 appears in the history and the squares show 1 set; the second set ends 7–5 | ☐ |
| 15.20 | Change the deciding set to Super tie-break, win a set each, then tap one game | That one game wins the match 2–1; Details lists the sets; My Matches says Best of 3 sets | ☐ |
| 15.21 | After UD8: a new padel doubles match; in Match settings set Serves first and each pair's first server. Tap the point cards through a game to deuce, advantage and the game | The serve card says who serves and from where; the cards count 15, 30, 40, Deuce, AD; the winning point gives the game and the next server is the other pair's, with Change ends after game 1 | ☐ |
| 15.22 | Tap two points, open the match on a second phone, then reload the first | Both show the two points; the slide on either undoes the last point, and the other follows | ☐ |
| 15.23 | On the Discipline card choose Golden point; play a game to 40–40 and tap one point | The serve card calls Golden point at 40–40, and that one point wins the game | ☐ |
| 15.24 | After UD13: a new snooker match; give a frame to each player, then tap frame 1 in the history. Type 72 for its winner and 31 for the other | A number box under each player, Points between; once both are in the history shows 72 over frame 1 (green) and 31 under it. Type 10 and 50: both boxes red, "The winner of a frame has more points.", and 72–31 stays | ☐ |
| 15.25 | After UD13: a snooker tournament as its director; start a match, give it two frames, tap frame 1's square on its card and type its points; Back | The same boxes; under the squares 72 for its winner in green and 31 grey. A player sees the numbers, not the boxes | ☐ |

## 16. The player profile

After UD11. One phone, signed in as yourself. About 10 minutes.

| # | Do this | What you should see | Status |
|---|---|---|---|
| 16.1 | Open your own profile | Your rating on the right with how it moved in 30 days and its line; four tiles: frames, matches, events, titles; Share and More; the star; Where you stand | ☐ |
| 16.1a | Tap each of the four tiles | A card listing what it counts, newest first: Matches as many rows as the tile says; Frames each match with its frames as squares; Events your tournaments with the place and your leagues; Titles the tournaments you won. A row opens its match or event | ☐ |
| 16.2 | Read Where you stand | A row a spoke, your green dot on each, "top N%" at the end; the grey block the middle half of the players, yellow the middle player | ☐ |
| 16.3 | Overview: Rating over time, Form, the year, Moments | Your line over the months, a ring on each tournament, a trophy on a title; the last 26 weeks of nights; six tiles of moments, none cut off | ☐ |
| 16.4 | Tap each stop on the switch | Each shows its own sections; the address keeps it on reload. Events: your leagues, tournaments, league nights and matches | ☐ |
| 16.5 | Open somebody else's profile, then tap a tile | The card has a switch for whose list, theirs first. Compare: one star, one Where you stand, one Rating over time, one year, each with you green and them cream; two rows of Form; Moments with two values a tile | ☐ |
| 16.6 | Tap Profile | Their own alone, in cream | ☐ |
| 16.8 | Overview's Streaks, then Break | Your last 120 frames, won above the line, the best run, worst and now marked. Break: three lines with the field yellow; the table, a bar and its shares (a league-only player is told why it is empty) | ☐ |
| 16.9 | Pressure | Your most-played race: a square a score with the share won from it, hill-hill outlined; scorelines both ways; a line by frame number | ☐ |
| 16.10 | Opponents: tap a rival | Six rows, nemesis and favourite named; the row opens their profile on Compare with you (or the player you were on) on the left. Beating better players: dots, the curve, frames more than expected | ☐ |
| 16.11 | Events past the leagues, then Game | A column a tournament as far as you went, titles with a trophy; a column a league night with the team's hexagon, tiles for your places in the order. Game: each game against the standard, race lengths, clubs, home and away, frame lengths and three tiles | ☐ |
| 16.12 | All of 16.8–16.11 on somebody else's Compare | Every drawing once with you green and them cream | ☐ |
| 16.13 | Tap the marks: Form's squares, a night of the year, the rating line, a star label, a row of Where you stand, a Moment; then a mark in each section | Form is your last 10 matches. Each tap shows a small card over the mark, the mark lit: what it is, your numbers, and its matches as rows that open them. The line picks the nearest day: the rating, how it moved, that day's tournaments and matches. A tap elsewhere closes it. On Compare the card names both of you | ☐ |
| 16.7 | A tournament under way: tap a player in the standings, then **Player** on the switch over the draw | In place of the draw: the player, four tiles (frames, matches, own break, B&F), their star from this event, their matches in order with the round, frames as squares and the score. Tap another player: it follows. Draw brings the bracket back | ☐ |

## 17. A CueScore team round robin

A computer for the import, then a phone. About 10 minutes.

| # | Do this | What you should see | Status |
|---|---|---|---|
| 17.1 | /staff/import/: paste CueScore 78051763, Preview | Under the link, a line a step as it goes: From CueScore, Read as ours, Players, Teams: 20, Writing 190 matches, 4750 frames, Checked against CueScore, Round 1, Built, then undone. In about 15 s: Team round robin: 20 teams, 5 a side and up to 2 reserves; three scores brought in otherwise and 5 frames not played, listed; "And beside it: … · Round 1", 20 groups named after the teams. If it stops with a red line, tell Claude what it says | ☐ |
| 17.2 | Save (the log again, ending Saved), then Open, then Open Round 1 | The event: 20 teams, each match its team card frame by frame. Round 1: groups headed by the teams' names, the format tile says Groups | ☐ |
| 17.3 | On a phone: the arrow beside the banner, both ways | Next from the event to its Round 1, back from Round 1 to the event; the banner narrower to make room, nothing over it | ☐ |

## 18. An event card for each event at the top

After UD25 (the migration pushed, then the site deployed). A phone, signed in. About 5 minutes.

| # | Do this | What you should see | Status |
|---|---|---|---|
| 18.1 | `/competitions/`, then All | Championships, Yours, Public: cards four to a row, the size of a competition's four tiles, names in normal text, none full width. SABF Nationals and BSA Nationals one card each; BC 8MTL one card, its Team League and Scotch Doubles not again below. Yellow where anything under it is open or running, green where all are finished | ☐ |
| 18.2 | Tap SABF Nationals | Its pop-up a tree: SABF Nationals at the top, lines down to Men's Knockout, Men's Teams and Men's Opening Comp, and from each to its seasons' cards (2026, 2025), scrolling sideways past four. A tap on SABF Nationals goes to its page | ☐ |
| 18.3 | Tap 2025 in it, then Back | Its summary: Go to the tournament, and Back to the championship's tree | ☐ |
| 18.4 | Press and hold any card | The line slides up; nothing in the part it shows | ☐ |
| 18.5 | The home page: Leagues, then a card, then Back | The championships first, then Open for entries and Running as cards; a card turns to its seasons (or to its one event's summary), Back to the list | ☐ |
| 18.6 | A club's page (The Dive Club) | Championships, Leagues, Tournaments as cards, each opening as on the list | ☐ |
| 18.7 | A championship's page (SABF Nationals) | One card for Men's Knockout, one for Men's Opening Comp; in the banner a card of its events and one of their seasons: choosing Men's Knockout fades the seasons it never had, choosing 2025 leaves Men's Knockout's card with 2025 alone in it, a tap on it that season's summary, a tap on a chosen one lets it go | ☐ |
| 18.8 | Any event at a club with a picture, with none of its own (a club's page) | The club's picture fills its card's top; with neither, the trophy | ☐ |

## 19. The import asks in its log

After UD26 (the migration pushed, `cuescore-import` and the site deployed). A computer. About 10 minutes.

| # | Do this | What you should see | Status |
|---|---|---|---|
| 19.1 | /staff/import/: paste the BSA Blackball Mens Championships 2024/2025 (57025303), Preview | The log ends with two yellow questions: Nkosenhle Edward Khumalo twice (Two people chosen; The same person; One of ours…), and 4 nights' lineups (Who played its frames chosen; Leave those nights out). Under them Preview again with these; no Save | ☐ |
| 19.2 | Tap The same person, then Preview again with these | The tap only chooses. Then it runs once: the log says both answers and builds to the end; Save on. Save it if you want it | ☐ |
| 19.3 | Paste the SABF Mens National Championships 2025 (56037703), Preview | Three questions: Lluvine Hancock on SAPS Mens 1 (rounds 1–3) and SAPS Mens 2 (rounds 9–25), Moved chosen; Yolan JohnMR HOUDINGS Kamfer on WC Mix and Cape Metro Mens 2 (listed, no frames), One person chosen; a night's lineup, Who played its frames chosen. Preview again with these: it builds, the table as CueScore's, Save on | ☐ |
| 19.4 | Paste the SABF Mens National Championship 2026 (80461798), Preview, then Preview again with these | Four questions (an empty 26th frame on 3 nights, frame 25 missing on 1, a 0–0 frame on 2, 12 nights' lineups), each its recommended chosen. Then it builds, the table as CueScore's on all 26 teams, Save on | ☐ |

## 20. A sport is a tab, and the list's tree

After UD30 (the site deployed). A phone. About 5 minutes.

| # | Do this | What you should see | Status |
|---|---|---|---|
| 20.1 | The home page: tap Padel, then Tournaments | Only padel's tournaments (none may be open: the line says so) | ☐ |
| 20.2 | Go to all tournaments | Leagues and Tournaments with Padel and Tournaments chosen in the tree; only padel's tournaments under it | ☐ |
| 20.3 | Back | The home page with Padel already filling the screen, no movement | ☐ |
| 20.4 | Put Padel back, then Leagues and Tournaments from the menu | The tree as you left it (Padel, Tournaments). Tap each to let it go: everything shows, every status | ☐ |
| 20.5 | Tap The Dive Club in the clubs card | Only events held there; its line lit. Tap it again: all back | ☐ |
| 20.6 | Tap Championships | Only the championships; Yours and Public gone | ☐ |
| 20.7 | Tap Tournaments | SABF Nationals' Men's Knockout as a card of its own, beside the other tournaments | ☐ |
| 20.8 | With Tournaments chosen, tap Cue sports, then a club | Each lets go of Tournaments | ☐ |

## 21. A team in the Player view, and a table by points

After UD37 (the site deployed). A phone, signed in. About 3 minutes. SABF Nationals › Men's Teams › 2025.

| # | Do this | What you should see | Status |
|---|---|---|---|
| 21.1 | The yellow switch beside Draw | Its name (a screen reader's) is Order by points. On: the table best first, across the top as down the side, the shaded squares still on the line. Off: the draw's order | ☐ |
| 21.2 | Player, then tap #25 MEN SANDF in the standings | Its hexagon and name, frames 267–233 and matches 11–9 (as its row), own break, B&F, its star; Players, a row each, most frames won first; its matches, scrolling inside the card | ☐ |
| 21.3 | Tap one of its players, then the team's row over them | That player as a player; then the team again | ☐ |
| 21.4 | Draw, then a team's name on the table (down the side or across the top) | A pop-up with the same: its tiles, star, players and matches; a player tapped in it, and back | ☐ |

## 22. A league as a tournament, and each player in a tournament of teams

After UD38 (the migration pushed, then the site deployed). A phone, signed in. About 5 minutes.

| # | Do this | What you should see | Status |
|---|---|---|---|
| 22.1 | SABF Nationals › Men's Teams › 2025 (a league) | Over its matches the tournament's switch: Draw, the season's table; Rounds, the chosen night's matches (a night tapped on the strip); Player | ☐ |
| 22.2 | Draw, the yellow switch on | The table best first, in the Team table's order | ☐ |
| 22.3 | A team's name on the table, then Player and a team in the Team table | Its pop-up; then the same in the Player view | ☐ |
| 22.4 | Over the standings | No Live switch | ☐ |
| 22.5 | BSA Nationals › Men's Teams › 2025/2026 (a tournament): the players' switch | Entries, Individual, Team. Individual: every player, Frames Played, Frames Won, Win %, most frames won first; a player tapped, then Player, shows them | ☐ |
| 22.6 | The league's TV page (QR card, Open the TV page) | The night's matches, as before | ☐ |

## 23. The players page: who may be one person

Signed in as The Dive Club's owner, on a phone. Nothing here can be undone but Ask them, so try Link now and dropping on two you are sure of.

| # | Do this | What you should see | Status |
|---|---|---|---|
| 23.1 | `/staff/`, then the Players tile | Find a player; Check these, a walk-in beside an account first; Everyone folded, with how many | ☐ |
| 23.2 | A walk-in and an account in Check these | Their card: both side by side (events, matches, last played, who made the walk-in), Profile under each; Ask them with the tournament it names, or why there is nothing to ask; Link now; Not the same person | ☐ |
| 23.3 | Ask them, on two you are sure of | The account is asked "Were you … in …?"; open the card again: Asked, waiting for their answer | ☐ |
| 23.4 | Not the same person, on a pair that is two people | The pair goes, and does not come back on a reload | ☐ |
| 23.5 | Hold a walk-in, drag it onto the other walk-in of a pair you are sure of, let go | The other is outlined green as you hover; you are asked, naming both; the one you dropped onto stays with both records' events | ☐ |
| 23.6 | Hold a walk-in and drop it onto an account | Link now's question, naming both; the account then holds the walk-in's events | ☐ |
| 23.7 | Type a name in Find a player | Everyone opens with only those found; clear it and it folds | ☐ |

---

## Notes and results

| Test | Match id | What was found |
|---|---|---|
| 1.1–1.4, 1.8, 3.7, 4.1, 7.1 | `90722948-3c5a-4ced-935e-6b833ba57a5e` | UV scored 8 frames on a phone and submitted. Every break derived from `first_break_side = away`, the lag asked once, all four result types stored legally, all the times there. Away won 5–3 |
| 7.4, 7.5, 7.6 | deleted afterwards | Run straight against the live functions: an agreed card refused a new frame, a change, a removal, a settings change and a second submission. An agreed match could still be deleted |
| 7.2 | `09013847-d30e-41f8-91ed-9be09108d8f7` | Four frames, free play, submitted and waiting for an answer: was kept for trying Looks right from the other account. The test data was cleared since (STATUS §1), so it may be gone |
| 8, 13 | scratch database | The logic holds: a stale write and a stale undo refused, an offline replay accepted; a time set, cleared, refused when years away, refused on a settled card. **Two real phones are still needed** |
| 15.2–15.12 | Snooker `6599edf5-7ee6-4d80-9c78-88eaa3db6b97`, pool `6d56fd9c-563c-4694-a823-ea74943b4c42`, "Test Americano" `7b3fe77e-6946-4597-a314-1d6be81bc631` | 18 Dec. All version 4 with their sport. Three Americano rounds of six: the two who sat out played next, no partner twice, everyone played twice, the table right (UV 8, YN 6, TESTONE 5). The 245 older matches stay version 3, and every one's team size read from its columns equals the stored one. YN directed and scored every round, so a player scoring their own Americano match (15.15) is still untried, and Mexicano (15.13) was left off |
