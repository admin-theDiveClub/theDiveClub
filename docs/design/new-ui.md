# The new UI, across the site

The design that took the tournament page's way of working to every page. **It is built.** Over a hundred files name its sections, so every § keeps its number. How each thing works now is in the system files; how we design is `docs/how-we-design.md`; the parts are in `docs/design/in-place-editing.md` §2.

Marked *Claude's* where UV has not ruled. What is left is in §9.

## 0. How this run worked

Built in nine chunks, P1 to P9. Over. How we work now: `docs/how-we-work.md`.

## 1. The rules

1. One page, in the state everyone sees it. No pages for directors alone.
2. A tap on a part opens its card. Nothing on the page is there only for the director.
3. A setting lives on the card of the thing it changes.
4. Definitions keep on Save; people and lists keep at once.
5. Show, don't explain: the choice drawn over its name, state in colour.
6. A count is drawn as squares, with its limit. Drag or tap to set it, the number showing above the finger; the number box stays beside it where a director sets it.
7. A result is a tap on who won. No menus for results (§3.4).
8. Time is drawn: days on the calendar, hours on a bar, a season's nights as squares.
9. Owners edit their own pages in place too. Staff tools are a section on the card of whoever they act on.
10. Filters become focus: tap a player to bring their things forward; Active only hides what is done.

Rules 7 to 10 are *Claude's*.

## 2. Old input to new part

| Where a page has | It becomes |
|---|---|
| A number with a small limit | Squares, with the number box where a director sets it (§3.1, §3.2) |
| A number with a big or no limit | Stepper |
| A date; a first and last night | Month calendar; range calendar (§3.6) |
| From and to times | Hour bar (§3.5) |
| A choice of up to six | Choice buttons, drawn where there is a drawing |
| People, venues, countries | Add box: search |
| Settings that depend on each other | Rule tree (§3.8) |
| Up and down arrows | Ordered rows, dragged |
| Who won a frame | Tap the winner (§3.4) |
| Filters | Focus, Active only, night strip (§3.3) |
| Tabs | Icon switch |
| A settings page | The card of the thing it changes |
| A table with controls in each row | Rows that open their card |
| Status lines and warnings | Message pill (§3.10) |

Only the squares keep a number box beside them.

## 3. The parts

All in `src/scripts/parts/` and `src/stylesheets/parts.css`, drawn on `/sandbox/` with made-up data. A part takes data in and tells its page by callbacks; nothing in it belongs to one page. Each part's calls are in its file's header.

### 3.1 Squares, as a meter

`TDCSquares.meter`. One square for each place: green in, green outline waiting, yellow live, grey free, dotted no limit, faded out of reach. A yellow line round a paid one, for whoever runs the event. Past 64 one thin bar (*Claude's*). The words under it come from the caller.

### 3.2 Squares, as a picker

`TDCSquares.picker`, `TDCSquares.scores`.

- Drag across, tap a square, or tap the last filled one to step back; arrow keys too. The value shows over the finger and stays a moment after.
- The number box beside it follows. A number the bounds cannot take turns it red, says why, and goes back to what it was when the box is left. A tap on a square out of reach changes nothing and says why; a drag stops at the most there is.
- **Scores** are bounded by the match's win condition: race to n, n a side and only one side can have n; best of n, half plus one; fixed n, the two together; timed, a race; free play, one empty square past the higher score.
- Also sets Each pair meets, Matches a night, Reserves and the Scores entered by ladder.

### 3.3 Night strip

`TDCTime.nightStrip`. A season's nights as squares: played, tonight, next, later, skipped dotted; the chosen night's date in words under them. A tap chooses the night, a second tap opens its card; a match is dragged onto a square to move it.

### 3.4 Tap the winner

`TDCWinner.frame` (`parts/winner.js`). Two sides; a tap on one says it won. The part decides nothing: the page gives it the special wins the rules allow for that side, and does the saving. Who may enter, `card_version` and the signatures are the page's own rules. A frame somebody else changed is drawn blue.

**Its look is UV's to choose** on `/sandbox/` › Tap the winner; until then the live pages draw `TDCWinner.LOOK` (*Claude's*):

| The look | The choices | Live now |
|---|---|---|
| What is tapped | The picture in a ring · the name · the winner's half of the row | The picture in a ring |
| The special wins | Chips under the frame · a hold on the winner | Chips |
| Clearing | Tap the winner again · slide to undo | Tap again |

Used on a team night's frames (`docs/systems/leagues.md`) and a frame opened from a match's history. The lag is a three-stop switch between the two names everywhere, and goes back to nobody.

### 3.5 Hour bar

`TDCTime`. One bar, noon round to noon, half-hour steps, two handles, so 14:00 to 02:00 is one stretch. Two stretches at most, which may not touch or cross; adding the second splits the first with an hour between. *Claude's:* a stretch belongs to the day it opens, so a morning opening sits at that day's far end; a handle put on the other makes the day whole. The week strip is seven thin bars, Monday first; a tap on a day opens its bar.

### 3.6 Range calendar

`TDCTime.rangeCalendar`. The first tap is the first night, the second the last; later taps move the nearer end. With a night of the week and every week or every two, a tap on a night skips it, and again brings it back.

### 3.7 Podium

`TDCPodium`. Points for finishing places as steps, a stepper on each, 0 to 100. For a league whose nights are tournaments (§5.2).

### 3.8 Rule tree, four more trees

`TDCRuleTree`. The trees and their keys:

| Card | Tree |
|---|---|
| Discipline | Breaks: `break_determination`, `break_finish_requires_breaker` |
| Win condition | Draws; Timing: `on_time_expiry` |
| Co-ordinators | Approval: `referee_required`, `score_entry_mode` as a ladder of four, `approval_mode`, `dispute_window_hours` as chips of 1 h, 12 h, 24 h, 48 h and 7 days |
| Team size, X vs X | Lineups: `lineup_cutoff_hours` in whole hours, `strict_frame_order`, `rotation` on its own screen |

A value kept that no chip has shows as a chip of its own, so opening a card never changes it. What each does: `docs/systems/matches.md`, `docs/systems/leagues.md`.

### 3.9 Person screen, sections by role

`TDCPerson`. One screen for a person, with a section for each role looking at them: **Director** (paid, the moves, remove; a league's Away, Suspend, Move to a team), **Captain** (the seat and the captaincy), **Staff** (§6). A section shows only to whoever holds the role.

### 3.10 Message pill

`TDCParts.message(where, text, { hint, buttons })`. A line, a smaller line, buttons; no text fades it out. The page places it.

## 4. The tournament page

Built: `docs/systems/competition.md`. The match's squares, the places, the trees, the outline of what can be tapped, and See it as a player.

## 5. The league page

Built: `docs/systems/competition.md`, "A league season" to "Team leagues".

### 5.1 The model

A league is a series, a season a competition, a night a stage, so a season opens on the tournament's page and keeps its id. `docs/design/competitions.md` §1.

### 5.2 What a season's nights can be

Three formats: "The season formats". *Claude's:* a tournament night is a tournament of its own, tied to the night, so no draw function has a second copy.

### 5.3 The page

Built: each part's card is in "A league season".

### 5.4 Every league setting, and its home

Built. The table of old tabs to new cards is done with.

### 5.5 What goes, what forwards

Built: "The old addresses, and a new league".

### 5.6 The night's card

Built: "The night's card". *Claude's:* the date and time are plain boxes, and Add a match is two lists, not the add box, since a match needs two sides.

### 5.7 Running a night from a phone

Built: "A league's nights". Not built: tables handed out as matches finish.

### 5.8 Team leagues

Built: "Team leagues".

## 6. The other pages

All built. What was settled, and where it is described:

| Page | Settled | Described in |
|---|---|---|
| A match, `/match/` | Its settings are four tiles on the Match settings card, each opening the competition's own card; every notice is on the message pill; the final score is squares | `matches.md` |
| New Match, `/match/?new=1` | The match page before it starts; nothing is in the database until Start | `matches.md` |
| A team night's scorecard, `/match/?m=` | On the match page, with the card's own rules | `leagues.md` |
| My Matches, `/matches/` | Rows in their state's colour, no badges, an icon switch of four | `matches.md` |
| Leagues and tournaments, `/competitions/` | One list of small banners | `competition.md`, "The list" |
| The TV page; my match | One of each for both | `competition.md`, "The TV page", "My match" |
| A player's profile | Its owner changes it in place | `players.md` |
| The Account card | The private part, a card over any page, a row for each screen | `foundations.md`, `players.md` |
| A venue, `/venues/?v=` | Changed in place by whoever may manage it | `foundations.md` |
| The shop and credit prices | Products changed on the shop, prices on the Add credits card | `shop.md`, `foundations.md` |
| Staff, `/staff/` | Scan or search, then the person's card and its Staff section; Orders and Top-ups stay pages | `foundations.md` |
| Home and the shell | Strips are message pills; tabs are icon switches; Share is on the QR card | `foundations.md`, `ui.md` |

## 7. Assumptions this run built on

*Claude's*, each with how to undo it:

| # | Assumption | Undone by |
|---|---|---|
| 1 | In a league Paid can confirm. It is the season's own switch, off to begin with. **For UV, a business rule:** should it start on? | Entry settings, Paid also confirms (`paid_confirms`) |
| 2 | All three season formats are built | Hide one on the Format card |
| 3 | Staff tools are the person's Staff section | Remove the forwards |
| 4 | Products and credit prices are changed where they are sold | Remove the forwards |
| 5 | A director sees what can be tapped, once, and has See it as a player | `showTaps` and the switch |
| 6 | Squares past 64 become a thin bar | `MOST` in `parts/squares.js` |
| 7 | The league page was built before the match page | Nothing to undo |

## 8. Ledger

P1 the parts, P2 the tournament page, P3 to P5 the league page (A, B, C), P6 the match and the team scorecard, P7 profile, venue, shop and staff, P8 the lists and the shell, P9 tap the winner: all built. SC3 (This season, the two teams compared) is a closed fold on the scorecard.

## 9. For UV's final check

Only what is still open. What was built is in the system files.

**To choose or answer**

| § | Where | The question |
|---|---|---|
| 9.3 | Details › Notes | Do a league's notes belong to the season (as built) or to the league? |
| 9.3 | New season | It carries the league's rules and the last season's venues. Should the officials, entry settings, schedule or players come too? |
| 9.3 | Entry settings | Should a league have a maximum, a fee and pay-by? It keeps none |
| 9.3 | Entry settings | Should Paid also confirms start on? (§7, 1) |
| 9.3 | A singles league's player | Are Away and Suspend needed? The database refuses both there |
| 9.3 | Clear the schedule | Should a night already played be kept when the rest is made again? It refuses until the result is cleared |
| 9.4 | Nights are tournaments | Is the night's bracket wanted inside the league's page, not only on its own? |
| 9.6 | The team scorecard | SC1 and SC10 a banner for two teams; SC4 Now and next on the message pill; SC5, SC6 Your frames; SC9 a signed session's marks; MT1 the strip over a tournament's match; MT10 the frame history: wanted, or left as they are? |
| 9.8 | Filter and tab pills (§10 SN11, SN14, PL3) | The Orders page keeps three buttons with counts, the install page its Layout choice, a follow row its tick. Change any? |
| 9.10 | A venue's staff | Who may add and remove them: the owner alone, or admins too? Nothing can add one today |
| 9.12 | A player's orders, for staff | Only open orders at this venue show. Should past ones? |
| 9.13 | `/sandbox/` › Tap the winner | Choose its look (§3.4) |
| 9.14 | Notifications | They carry old addresses and go through the forwards. Change the functions that write them? |

**Built as *Claude's*, still to be ruled on**

| § | Choice |
|---|---|
| 9.1 | A league night's own tournament is left off the list. The list opens on what is running |
| 9.3 | A league match's published director score counts as that many frames. A walkover is the win condition to nothing. A match moved to a night goes to its end. A league's cross table has no points. Tonight runs to 06:00 |
| 9.4 | The points for places, 10, 7, 5, 3 and 1, and how places are worked out. Who is here is kept in the browser. The pairing takes the fewest repeat meetings |
| 9.5 | On a TV the strip takes a tap, and the page opens again at 06:01 |
| 9.6 | A match's fourth tile is Officials. The lag winner stays on More. Frame by frame is a closed fold. One message at a time, in a set order. New Match does not ask who won the lag. Nor does it ask the venue. A picture on a frame you may enter is the win, not the profile |
| 9.7 | A match waiting on you is yellow and says what is wanted; Singles means in no league or tournament |
| 9.8 | Not now hides Get the app until the next visit |
| 9.9 | About is a Details card. One question at a time on the profile's pill, the director's first |
| 9.10 | A tap on the last table takes it off, and + puts it back, kept at once. A time off the half hour is rounded down when that day is saved |
| 9.11 | In the shop is kept at once; a new product is in the shop at once; the slider's range is on the Pricing screen |
| 9.12 | A guest has no credits; Link works from either record; Confirm payment names the amount; printing uses its own block |

### 9.13 The sandbox

`/sandbox/` draws the parts; `/sandbox/kept/` the sets that kept their look; `/sandbox/outstanding/` the sets still open (§10). Made-up data, nothing kept.

### 9.14 The old addresses and the old pages' code

Every old address is a small page that forwards and keeps the id. The old pages' scripts are deleted. Left: `sandbox.js`, the palette editor, loaded by no page; and the team scorecard's old styles in `league.css` and `match.css`, which the sets still open draw with.

**Not built:** removing a tournament night, and a switch for whether a night counts in the table; Away until a date; tables handed out in a league; adding and removing a venue's staff; deleting a product (it is taken out of the shop); staff reading past orders; a player scoring their own team-night frame on the stage.

## 10. Coverage: the sets on `/sandbox/outstanding/`

Each old part had a number, which code still names: LG and LA leagues, SC the team scorecard, TN tournaments, MT the match, HM home, PL players, VN venues, AC accounts, SN the shell, SH the shop, ST staff.

- **Became a new part, and built:** all but those below. Named by code: HM1 the live match card (My Matches' row), HM2 Get the app (message pill), HM3 your picture over your star, PL1 finding a player (add box), PL2 the feed's rows, PL6 a league on a profile (small banner), PL7 form (squares), AC3 not signed in (message pill), PL12 Compare someone else (add box), PL15 form side by side (squares), MT14 timing (folded, its settings on the Win condition card), MT22 a match in the lists (a row in its state's colour), AC5 your ID, AC8 your email and sign-in, AC9 where you're signed in (rows on the Account card), AC7 your earlier record (message pill), SN5 and SN6 the strips (message pills), SN11 tabs (icon switches), SN14 filters (focus and Active only), SN16 Share (on the QR card), SC2 the lineups (ordered rows), SC7, SC8 and MT11 (tap the winner).
- **Kept their look, the 32 on `/sandbox/kept/`:** MT2, MT4, MT6, MT9, MT12, MT13, MT15, MT16, MT18, MT20, HM4, PL13, AC1, AC10 to AC13, SN1, SN2, SN4, SN7, SN8, SN13, SH2, SH3, SH6, SH7, SH9 to SH11, ST4, ST13.
- **Still open, the 13 on `/sandbox/outstanding/`:** SC1, SC4, SC5, SC6, SC9, SC10, MT1, MT10 (§9); ST14 to ST18, the owner's title ladder and points tools, later.
