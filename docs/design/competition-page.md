# The tournament page: the plan

The plan `/competition/` was built from, and the questions it left for UV. How the page works now: `docs/systems/competition.md`. Kept because code and tests name its questions (§8.0).

## 1. Goal and ground rules

Settled and built: the page does what its sandbox did, on the real database, calling the live `tdc_` functions. A new function was made only where the design needed a rule the database had none for. The sandbox (`/sandbox/create/`) still draws the same shared parts.

## 2. The process

`docs/design/in-place-editing.md` §4.

## 3. Where the code goes

`docs/systems/competition.md`, "For the code".

## 4. The database

As built: `docs/systems/competition.md`, "For the code". The new functions this plan named (`tdc_create_competition`, `tdc_competition_entries` and the rest) were not made; the live ones are used.

## 5. The steps

| Step | What | State |
|---|---|---|
| step 1 | The page, the banner, the tiles | Built |
| steps 2 to 4 | The cards, the tiles' settings, the players | Built |
| 5 | Teams | Built, but for captains claiming players and asking to join (Q18) |
| 6, 7, 8 | The draw, the match card, tables and groups | Built |
| 9 | **The Plate** | **Not built** (§8.0) |
| 10, 11 | Standings, the series | Built |
| 12 | A timed match with frames set ends at its frames on `/match/` | **Not built**: there it ends when the players say so (`matchWinner`, `scripts/match.js`) |
| 13 | Parity: the sandbox deleted | Not done: the create sandbox still stands |

## 6. The gate

`docs/how-we-work.md` and `docs/systems/tests.md`.

## 7. Risks

None left open but the rows of §8.0.

## 8. The ledger

### 8.0 For UV

**(a) The questions.** Answered ones say where the answer is now; *Claude's* is built and UV has not ruled on it.

| # | Question | State |
|---|---|---|
| Q1 | What a tap opens for somebody who does not run it | Answered: every card, locked |
| Q2, Q3 | Empty parts for a player; the officials and status for everybody | Built, *Claude's*: no empty parts; everybody sees the officials and the status |
| Q4 | A Swiss tournament | *Claude's*: shown as Swiss, not offered. Nothing on this page runs its draw. **For UV:** build it, or take it out |
| Q5 | Is the Season name the series' name | Answered: its own name, which may be empty |
| Q6 | A date with no time | *Claude's*: kept at midnight in Johannesburg, shown with no time |
| Q7 | Removing the last director, or yourself | *Claude's*: allowed, but for the last director of a tournament played nowhere |
| Q8 | The short code, the short link in words, the poster's own settings | The short code has its card. The poster's settings have no home |
| Q9 | 0 frames for a race, best of or fixed frames | *Claude's*: none set, so nothing bounds a score |
| Q10 | A timed match when the clock runs out | A setting now: When time runs out. Whose clock counts is open (a pause is each phone's own) |
| Q11 | A level result in a knockout | A setting now: Draws allowed, and how a level match is settled |
| Q12 | A clock on a race, best of or fixed frames | Not offered: the card has it for Timed only. **For UV** |
| Q13, Q35 | The Plate: after groups or a top N; its places after a Prelim | **For UV** before it is built: it takes the losers of the first full round after a Prelim, and is offered after groups too (*Claude's*) |
| Q14 | Who sees Paid | Built: whoever runs it alone |
| Q15 | What the maximum counts | Answered: the confirmed only |
| Q16 | Withdrawing once under way | *Claude's*: the button goes once play is under way |
| Q17 | Ratings | Built: for somebody signed in |
| Q18 | Who makes and joins a team | Whoever runs it. **Open:** captains claiming players, and asking to join |
| Q19 | Team size changed once teams are in; a short team confirmed | *Claude's*: fixed once the draw is filled; a short team may be confirmed, and its match waits |
| Q20 | Doubles and Scotch Doubles in the data | Built: `play` is `together`, and `tbl_competitions.scotch` says which |
| Q21 | Seeds | None on the page; the deal is at random. **For UV** |
| Q22 | Old draw controls with no place here: insert a round, add a first-round or losers' match, remove any match, tabs for Winners, Losers and Groups, Fit, full screen, the bracket as a picture | **For UV**: left out. Off the draw is on Run the draw |
| Q23 | What Shuffle keeps | Until the first round starts everything is dealt again |
| Q24 | Filling and the status | Answered: filling never asks; the status has its own lifecycle |
| Q25 | A round's card mixes Save and kept at once | Open, small: its matches are kept at once, its win condition on Save |
| Q26 | Deleting played matches | Frames are kept, off the draw; only an unplayed match is deleted. In a league, Clear result and Reset do delete frames |
| Q27 | A walkover's loser in a double elimination | Drops to the losers' side (*Claude's*, as the database does) |
| Q28 | "I will move people myself" | Nobody moves by itself |
| Q29 | A published result changed | Answered: "A changed result moves the draw on" |
| Q30 | Players' own scores and the director's | Built: Publish approves, Send back and Use the frames are there |
| Q31 | Open the match page | Shown once the match exists (*Claude's*) |
| Q32 | The same two meeting again in a match | Their old match waits in Off the draw, put back by hand (*Claude's*) |
| Q33 | Ranking a group for the knockout | *Claude's*: points, then +/-, then frames won, then the draw's order, whatever the standings' columns say. **For UV:** follow the columns? |
| Q34 | A group result changed after the knockout has started | No rule: the knockout can be made again only until one of its matches starts. **For UV** |
| Q36 | Standings in every format | Built: every format, the knocked out grey |

**(b) Where an earlier decision of UV's beat the sandbox**, all built: Make the next one at any time, its name and start typed; Delete by the site owner only, the name typed; giving a column a rank another has swaps the two; a rating counted, never stored; an unknown value an error on the page. One is not as decided: a standings column's name stops at 20 characters on the page, and the decision says 24.

**(c) The port.** Each choice is now in `docs/systems/competition.md`. Built on the database for it: a season's own name (`tbl_series.name_own`), matches starting on their own (`tbl_stages.auto_start`), and a match's own win condition before it is made (`tbl_fixtures.rules`). **The Plate, not built:** in a double elimination of one draw, the players beaten in their first real match play a knockout of their own, in place of the losers' side; it needs its own bracket on `tbl_fixtures`, a key in `format_options` (`de_finish`), and has no third place and no Double Life reset.

### 8.1 The banner and its cards

Built: `docs/systems/competition.md`, "The banner and its cards". Rows B1 to B40 are named by code (B25 an earlier tournament shown in place; B31 the cross on an official; B40 creating).

### 8.2 The four tiles and their cards

Built: "The four tiles". The Plate (T22) is not.

### 8.3 The players

Built: "The players", but for captains claiming (P19) and the column name's length (P29).

### 8.4 The draw

Built: "The draw". The Plate (D27) is not. The page shows who takes each knockout place as soon as their group is settled (D39); the matches are made by Make the knockout.

### 8.5 Filling and playing the draw

Built: "Run the draw", "Moving people by hand" and "A match's card".
