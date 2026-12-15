# Players: the profile page

## The player page (`/players/?p=<player id>`, 5 Nov)

Built from UV's combined design (artboard D, "Player Profile Designs" canvas on claude.ai), with a toggle UV added: **Profile · Head to head**, just below Compare with me. Reached from a name on a league's season page and its standings. Signed in only (UV, 5 Nov); a visitor is sent to sign in and brought back.

**Files:** `src/players/index.html`, `src/scripts/player.js`, `src/stylesheets/player.css` (after `league.css`, whose `.cp-views` pill, `.team-pic` and `.fx-state-*` colours it uses). Migrations `20261105044302_player_profile.sql` and `20261105064410_player_profile_every_state.sql`, tests `045_player_profile.test.sql` and `046_player_profile_every_state.test.sql`.

### What the page shows

| Part | What | From |
|---|---|---|
| Hero | Picture in a green ring with the verified tick, left of the centre line; display name and full name right of it. A tap on a photo shows it large (below). **Your own (8 Dec):** a tap on the picture opens its card, on the names the Account card's Personal details, on the verified tick the Account card's ID screen; for anybody a tap on the hero's empty space (and on somebody else's names) opens **Details**, which About became ("Changed in place", below) | `player` |
| Buttons | Ring icons in one row: Challenge (the cue ball, green ring; not built), Follow (below), Share (the phone's share sheet, else copies the link; the player's short link, or the long address if they have none, and then your own page says why; `docs/systems/foundations.md`, "Short links"), More (on your own profile it opens the Account card, 8 Dec; on anyone else's not built) | `tdc_i_follow` |
| Toggle | **Compare · Profile** (20 Nov, UV; Head to head was removed, below; since 8 Dec an icon switch of two stops, `TDCParts.stops`, `viewSwitch` in `player.js`, each stop still carrying `data-tab`). Compare opens first for another player's page; `&tab=profile` in the address keeps Profile on reload; an old `&tab=h2h` or `&tab=cmp` opens Compare. Your own profile has no toggle | |
| Profile | Form (their last 10 frames **as squares** since 8 Dec: won filled in the player's colour, lost grey, a yellow line round one they broke; a tap on a square says that frame under the row), Stats with a period (All time · Last 90 days · Last 30 days) in four boxes, leagues and teams (**each league a small banner** since 8 Dec: its shield, name, the team and role, season and venues, the star at its end, outlined green while they play and grey while away), recent matches (3, then See all; a row's name in its state's colour, no strip, since 8 Dec; the four filter buttons one switch of four stops, `TDCParts.stops`). About is the Details card. The frame difference per night is on Compare only (17 Nov) | `matches`, `frames`, `teams` |
| ~~Head to head~~ | **Removed completely on 20 Nov (UV):** the tab, its panel, its code and styles (the meetings, the split bar, the last meeting, the rematch button). `tdc_head_to_head` is still in the database (migration `20261105044302`) but nothing calls it | ~~`tdc_head_to_head`~~ |
| Compare | Both profiles side by side, yours left: every Profile section, each player's picture and names frozen at the top of their half | both profiles |

**The hero (reworked 5 Nov, UV).** `.pp-id` is two equal columns: the picture sits against the centre line on its left, the names against it on its right. The chips that were under the names went to About: Verified, Home venue and Since were already rows there, so only the discipline was added, as **Plays**. A display name too long for its half has its size brought down only until its longest word fits (`fitName`, run once the page is shown, after the fonts load and on resize), so it wraps between words and never inside one. *Claude's, for UV to judge:* at 420 wide the half is 172px, which even "Shadow" at 2.75rem overflows; it reads 39px there, "Thabo Mokoena" 34px, both 44px on a PC.

**The large picture** (UV, 5 Nov: players use it to recognise each other). A tap, or Enter or Space, on the hero's photo opens `.pp-zoom`: a dimmed, blurred page with the picture in the middle in the hero's conic green ring and glow, as large as 80% of the screen's shorter side, at most 36rem (a 512px picture, the size stored, inside its ring). It grows out of the hero picture's place (a transform from its box, Web Animations, 0.35 s) while the hero copy hides; any `pointerdown`, `wheel`, `touchmove`, `keydown` or `scroll` on the window shrinks it back the same way and removes it. The closers are added after the opening event, so the tap that opened it cannot close it. With less motion (`data-motion`, read as `dots.js` reads it) it fades in and out in place. A player with no photo gets no zoom: the picture is not a button, since initials help nobody recognise anyone (Claude's recommendation, UV said implement).

**The buttons and the tabs (UV, 5 Nov).** No bar above the hero: Back and the "Player" title are gone, and Share and More joined Challenge and Follow as one centred row of ring icons (`TDCRing`, as the fixtures page's buttons): each `.pp-icon` names itself by `title` and `aria-label`, carries its icon in `data-icon`, and draws itself in once the page is shown (`wakeIcons`). Challenge is the team card's lag icon, the spotted cue ball (UV), in a green ring with a soft glow; the rest are cream. `follow`, `share` and `more` were added to `ring-status.js` for them. Buttons marked `data-others` hide on your own profile, leaving Share and More. Compare with me became the toggle's third tab, **Compare**, holding Side by side, which left Head to head; Head to head is the meetings alone (UV).

**The Profile tab, second pass (UV, 5 Nov; Compare to follow).** The names stand on the picture's foot (`align-self: end`). **Form** is their last 10 frames across every finished match, newest right, by each frame's time: green and glowing won, a grey cross lost (the league scorecard's, UV 20 Nov; an empty ring before), a yellow ring round it where they broke (`.pp-dot-broke`). **Stats** is four boxes, equal widths in one row and as many rows as they need (`auto-fit`, at least 9rem: 2 × 2 on a phone, 4 across on a PC):

| Box | Big | Line |
|---|---|---|
| Frames | frame win %, green | P · W · L |
| Matches | match win %, green | P · W · L, and D only if they drew one |
| B&F | break & finish count, yellow | GB · rB&F |
| Conversion | frames won on their own break, of the frames they broke, cream | Lags (frames broken) · FW (of those, won) |

**Frame difference per night** replaced frames won per night: frames won minus frames lost on each of the last 15 nights in the period, a green bar above the base line, a grey one below it, a short grey stub on the line for a night that came out even. The line sits where the tallest bar on each side puts it. On the break, Golden breaks, Lags won and Best streak as boxes were removed (the best streak is still an honour).

**The Profile tab, third pass (UV, 5 Nov).** Order: **Teams** (the old Leagues & teams list, renamed, moved to the top), Form, Stats, Frame difference per night, **Competitions**, **Recent matches**, About. Competitions has two sub-sections, **Leagues** and **Tournaments**, 4 matches a page; Recent matches is every kind, social too, 5 a page. Each list's page number is the site's number stepper on its side (`data-stepper="across"`) at the right of its heading, which stays centred (`.pp-head`, a three-column grid); with one page it is greyed out. Each row starts with the match's **state strip**, the league fixtures' colours (`league.css` `.fx-state-*`): green not started, amber and lit playing, green and lit finished, red abandoned; the score shows once a frame is in ("–" before). The win or loss dot was removed 17 Nov (fourth pass, below). **Last match frames** and **Honours** were removed (honours: `docs/BACKLOG.md` §2 item 9).

**The Compare tab (UV, 5 Nov).** Each profile next to the other, yours on the left, every Profile section (UV), the old Side by side bars gone (UV). The halves are the match stage's (`match.css` `.mv-side::before`): each set in with the page's inner shadow, cast by the light, so the centre line is where they meet; the shadows sit under the content. Each half is headed by its player's picture and names in the stage's style (`.mv-person` sideways: display name 0.6 of the picture's height over the full name, both with the light's shadow; yours mirrored so both pictures face the line), and the heads stay at the top as the page scrolls (`position: sticky`, under the nav while it shows: `body:has(.site-nav:not(.is-hidden))`). Every section heading runs across both halves. **Form** runs down the page, newest at the foot; **Frame difference per night** too: a night a row, the line upright, won to its right, lost to its left; **About** is one table, the headings in the middle, every cell centred (UV). One period switch for both sides, kept in step with the Profile tab's (UV). Leagues and Tournaments are rows of their own so their headings line up.

*How it is drawn:* every Profile section's function takes a **view** (`view(root, p, side)`: the player and their boxes by `data-part`); the Profile tab is one view, Compare two (`views`), so Compare is the Profile tab's own drawing. A view on Compare is `vertical`, which turns the frame difference down the page. About is `aboutRows(p)`, laid as the Profile tab's list or Compare's table.

*The layout's doing, for UV to judge:* in a half the rows drop their picture and win or loss dot and the score is smaller, the page number sits under its list's heading, and a half's stat boxes are one column on a phone (two by two on a PC). Not driven: the heads moving down under the nav when it comes back on a scroll up (the rule is CSS only; seen at the top with the nav away).

**Fourth pass (UV, 17 Nov).**

| What | Now | Why |
|---|---|---|
| Frame difference per night | Off the Profile tab; still on Compare, down the page (`renderBars` runs for Compare's views only) | UV |
| A match row | Three lines, no date: **vs Team** / the league or tournament (`kindLabel`) / the venue (`rowNames`). Every meeting in Head to head the same, **Home v Away** for a team night, **vs Name** for singles; meetings carry no venue, so two lines | UV |
| A score | `scoreNode`: "9 : 16", the ":" grey with an even gap (`.pp-colon`), no win or loss dot. Won: yours green, theirs grey. Lost: both grey. Drawn: both cream. The same on Last meeting, the big meetings score and the Frames line | UV |
| Compare | No sunken halves; the heads (picture and names) stay, pinned, without a pill (UV chose). Leagues and Tournaments are one heading across both halves, each side's page number under it | UV |
| Compare's width | Takes back the card's padding below 36rem, the width at which the card's phone padding starts (design.css, 9 Nov); it said 24rem, so between 384 and 576px Compare ran past the card's edges, hidden until the halves went | Claude, found while rendering |

**The hero, the same day (UV):** the picture as tall as the display name and full name beside it, all in one row; the picture's top meets the display name's capitals and its foot the full name's baseline. The names are trimmed to those edges (`text-box: trim-both cap alphabetic`) with a small gap between them, and `sizePic` (run by `fitName`: on load, once fonts arrive, on resize) sets the picture to the names' height, never wider than its half. So a one-word name gives a smaller picture, three lines a larger one. The full name's paragraph margin (24px, from the card) is cleared, or the picture came out that much too tall. Where `text-box` is not supported (iOS before 18.2) the line spacing stays and the picture is that much taller.

**The hero, 19 Nov (UV).** Everything is centred: the picture and the display name in one row (`.pp-row`), the full name centred below. The picture is the display name's line height (`sizePic`, never over half the row), so a name that wraps gives a larger picture; the `text-box` trim and the two-column grid are gone. The verified tick sits centred on the picture's rim at 4:30 (`right` and `bottom` of 14.6% less half the disc), so it keeps its place at any picture size; it had sat inside the circle, 8px up. **The display name is 1.725rem** (UV, 19 Nov): 1.5 times the league's name in a league page's heading line (`h1.sd-line`, 1.15rem), in the display face. Claude misread this twice, setting the *full name* to that size first. The full name under it is 0.9rem, body face, line height 1.3, no paragraph margin. The picture is one line of the display name tall, not the name's whole height (a wrapped name had grown the picture and pushed its own last word out of the card), so it is about 36px at 1.725rem; the verified tick is half the picture across, so it scales with it. The Profile and Compare headings **Teams** are now **Leagues** (UV, 19 Nov; About's "Teams" row is unchanged); Competitions still has a Leagues sub-heading under it. **The tabs are one sunken pill (UV, 19 Nov):** `.pp-tabs` wraps the Profile · Head to head · Compare row and the three panels, so the tab row is the pill's top (its own sunken shadow gone, the thumb still raised) and the chosen tab's content sits inside it. Compare no longer takes back the card's padding, since the pill is its edge. On your own profile the tab row is hidden and the pill holds the Profile content. *Claude's reading of "fix placement", for UV to judge:* on the rim at the lower right, the usual badge place.

The display font's line height on this page (the name, the stat numbers, the team's place, every score) is 1.32, as `docs/ui.md` sets for it; at 1 or less Safari drew the lines into each other and into the labels above.

**Every state, counted or not (migration `20261105064410`).** `tdc_player_profile` now lists every match the player is in, each with its `status`: through their frames (a team night once both lineups lock, since the lock creates the frames), a singles match naming them before any frame, and a team night's **squad** before the lock. UV asked for a league night once the player is in their team's lineup; the order is a blind exchange until both sides lock, so the function reads the squad (open to read) instead and never the order, or the profile would tell an opponent who is playing. What is counted is unchanged: `frames` holds finished frames of finished matches only, and the page counts matches only where `status` is `complete` (`inPeriod`, `count`). A page served before the push says "Push migration 20261105064410" rather than showing empty lists. Tests: `046_player_profile_every_state`.

**Your own profile** has no toggle and none of the buttons meant for somebody else. `/players/?me` opens it (the id is then put in the address, so a reload and Share are as ever).

**Changed in place by its owner (8 Dec; `docs/design/new-ui.md` §6; `player.js`, "Changed in place by its owner").** The old Account page's public half is here; its private half is the Account card (`docs/systems/foundations.md`, "The Account card"), opened by More and by the verified tick, and by `&account=<screen>` in the address (the old Account address forwards so).

| Part | What | Writes |
|---|---|---|
| The picture | The shared picture screen (`TDCCard.picture`): prepared in the browser, kept on Save; the nav's picture follows | the storage bucket and `tbl_players.avatar_path`, as the old page wrote them |
| The names | **Personal details**, the first screen of the Account card (12 Dec; the Names card before): display name, first name, surname, and nationality (12 Dec: optional; a country searched for, then its name with a cross), on Save. It shows on Details and Compare, "–" with none | the same update of `tbl_players` the old page made |
| Details | The About facts on a card, for anybody; on Compare the two Abouts stay one table | — |
| Is this you?, an earlier record | The message pill under your own hero, one question at a time, a director's first: Yes / Not me; Link it. Yes and Link it run the walk-in merge on the server, so the page loads again (the account's player id is the walk-in's from then) | `tdc_my_connect_requests`, `tdc_answer_connect`; `tdc_find_my_walk_in`, `tdc_claim_my_walk_in` |

After every write the profile is read again and the hero drawn from it. As the page opens, the picture and the names are outlined once (`TDCParts.cueTaps`). Only the drawing changed: what is read and counted is as before. Compare's two pinned heads are as UV set them (28 Nov). Checked by `tools/page-check/pages/profile.mjs` (`docs/systems/tests.md`).

**Home venue was removed from About on 20 Nov (UV).** **Not built yet** (UV, 5 Nov: shown, a tap says so): Challenge, the rematch, Home venue (removed 20 Nov; About's row), More. Each is a control with `data-unbuilt="<name>"`; a tap writes "<name> is not built yet." on its section's note line (`[data-note]`), or the page's status line.

### The player star (UV, 19 Nov; migration `20261119142114`, test `087_player_profile_break_outcome`)

**Moved above the Leagues section (UV, 20 Nov)**, on the Profile tab and on Compare, with no heading of its own. It still follows the period chosen under Stats lower down.

**From 20 Nov the profile's star follows the sandbox star (UV):** the five spokes of the league star, with the same labels, formulas, standards and starting frames: Win % (FW / FP), Lags Won (frames broken / FP), W | Own Brk, W | Opp Brk, B&F | Own Brk. Break in is gone from the profile star. The values are TDCStar's defaults, which the sandbox sets, so a value UV chooses there changes the profile star (and the league stars' standards) once written into `player-star.js`. The text below describes the first version, with Break in.

Five spokes (win rate, own break, their break, break in, B&F), each measured against UV's own standard, never against other players: where the player's game needs work. The idea, UV's numbers and what is still open are in `docs/design/player-star.md`; it was tuned on `/sandbox/star/`.

| Where | What |
|---|---|
| Profile tab (yours and anyone's) | Under the Stats boxes, in the period. The star, plus the **raw star dashed**: their frames alone, with no starting frames (UV: every Profile tab) |
| Compare | **One star across both halves** (`#pp-cmp-star`, `.pp-c-wide`): **you green, the other player always cream, as on the league cards** (a cream line, no fill), **each with their raw star dashed in their own colour** (UV, 20 Nov; it was you green, them blue, no raw stars), a legend with both names |

**How it is drawn.** One module, `scripts/player-star.js` (`TDCStar`), holds UV's standards and starting frames, the counting (`count`) and the drawing (`draw`), and the profile and the sandbox both use it, so a standard changed there changes both. Styles in `stylesheets/player-star.css`, loaded by both pages. `player.js` adds `renderStar(v)` for the Profile tab's view and `renderCompareStar()`, both run by `renderPeriod`, so the period switch redraws them. The counts come from `inPeriod(p).frames`: finished frames of finished matches, doubles left out as for every other number. Walkovers are left out.

- **The line only, no dots at the corners** (UV). The standard is the grey ring halfway out (UV).
- **A spoke with no data** (no chances in the period, e.g. Break in for a player with league frames only) sits on the standard, its label greyed with "no data" under it (UV). On Compare a label greys only when neither player has data for it.
- **How solid** the star is follows frames played, solid at 200 (UV), so a player with a dozen frames has a faint star.
- **The break result.** `tdc_player_profile`'s frames gain `break_outcome` (migration `20261119142114`, patched from the fresh-database text after `doubles_matches`, one line). It is the breaker's, so it counts on the player's own breaks only. League scorecards do not record it (none of 900 league frames on 19 Nov), so it comes from social and singles matches.

**Checked:** rendered headless at 420 on the local copy, seeded through the real functions (two players, two finished matches with break results, one dry, one scratch, one not recorded), signed in through the local auth: your own profile (star and dashed raw star, Break in counted 5 of 6), someone else's Profile tab, Compare (one star, both colours, no raw). The no-data label checked on the sandbox. Not on a phone, not against production.

### A director's score counts (UV, 28 Nov; migration `20261128144852_director_score_everywhere`, test `121_director_score_everywhere`)

- **The match rows** (`matches`' `mine` and `theirs`) read the score through `private.tdc_match_score`: a director's score if there is one, otherwise the frames. A tournament match scored on the draw no longer reads 0-0.
- **The star and the rating:** a **published** director's score on a **finished singles match with no frames** comes back in `frames` as that many frames, won and lost (`'entered': true`, `broke`, `result_event` and `break_outcome` null, `at` the match's date, `opponent` named). `TDCStar.count` already counts a frame with no break for the win rate only, so it feeds Win % (and so the rating) and nothing else. UV: a tournament not marked sanctioned is social play. Within the match the winner's frames come last, so the frames-won streak ends on the result.
- **Not counted:** a draft (one score entered), the draw's **"Moved through on the draw"** (a player dragged through, scored at the win condition to 0), doubles, team nights, and a match that has frames (its frames count, as before, even if a director's score overrules them). *Claude's choices; DECISIONS 28 Nov.*
- A score set with Enter score and not approved leaves the match unfinished, so it counts once approved (Publish), as `tdc_approve_card` ends it.
- **Lags won is frames broken out of frames where who broke is known** (UV, 28 Nov): `LAG.d` is `'known'`, and `spoke()` works it out as `b + ob`, so the profile star, the league stars and their server counts (`tdc_league_star_average`, `tdc_team_star_counts`, which already return `ob`) all follow. It was frames broken out of frames played, which every frame without a recorded lag pulled down.

### The player's rating (UV, 28 Nov; no migration)

**A badge on the profile picture** (`#pp-rating`, `.pp-rating`), on the rim at 7:30 opposite the ID tick, on the profile page only (your own and anyone's). One number, 0 to 10, two decimals. **Also on Compare's two pinned cards (UV, 28 Nov)**, `.pp-c-rating` on each card's picture, on the rim facing the middle line (4:30 on the left card, 7:30 on the right), drawn by `ratingBadge` from the same counts, so the numbers match the hero's. 10px there, under the hero's 12px floor: the card picture is 44px. Nowhere else.

**Worked out** by `TDCStar.rating(counts, set, spokes)` in `player-star.js`, from the profile star's own counts and settings (all time, the five league spokes, the standards and starting frames applied: the dotted line's rates). `player.js` `renderRating`, run by `renderPeriod`.

    rating = 10 × √( average of the five adjusted rates squared )

| Player | Rating |
|---|---|
| No frames, or exactly on every standard (67, 50, 75, 40, 7) | 5.34 |
| 100% on every spoke | 10.00 |

- The five spokes count equally (UV). The real rates, not the drawn reach, so UV's standards set where a standard player lands (UV: "use the standards I set rather than 50%").
- Squared and rooted rather than the star's area: the area depends on which spokes are neighbours, so reordering them would change everyone's rating.
- A spoke with no data counts at its standard, where the star draws it.
- Counted in the browser each time, never stored.
- The badge's size follows the picture's (`--pp-pic-size`, now set on `.pp-pic-wrap` so the badge inherits it as the picture does), never under 12px.

**Checked:** the formula in Node (a new player 5.34; 30 frames, 20 won, 15 lags won with 13 won, 7 of 15 on the opponent's break, 2 B&F gives 5.40); the badge rendered headless at 420 with the real stylesheets at the hero's usual size and at full size. Not against real profiles, not on a phone.

**The league star (UV, 19 Nov, reworked 20 Nov; migrations `20261119180000` and `20261120080000`, test `088_player_profile_league_star`).** A star on **each Leagues row of a profile** (`.pp-team-star`, both halves of Compare) and on **each `/leagues/` card you are active in** (`.lc-star`, under the stat boxes; `leagues.js` `loadStars`). One player's frames in that league only, so the Stats period does not apply. It is **not the player star**: it has its own five spokes, drawn by the same `TDCStar` (`LEAGUE_SPOKES`), so it needs only who broke and who won, which every scorecard records (Break in is out, so no league star is "no data" for want of a break result).

| # | Spoke | Counted as |
|---|---|---|
| 1 | Win rate (label **Win %**) | FW / FP |
| 2 | **Lags won** (label **Lags Won**) | frames they broke / FP (UV's standard 50%) |
| 3 | Own break (label **W \| Own Brk**) | FW / lags won: frames won out of the frames they broke |
| 4 | Their break (label **W \| Opp Brk**) | FW / lags lost: frames won out of the frames the opponent broke |
| 5 | B&F (label **B&F \| Own Brk**) | BF / lags won |

**Also on the Season tab's team cards (UV, 25 Nov):** the same star for a team (and for each player in a singles league), from `tdc_team_star_counts`; see `docs/systems/leagues.md`, "Every team's star on its card".

*Claude's reading of "FW" in 3 and 4, for UV to judge:* frames won within those lags (as Conversion counts), since all frames won over lags won would pass 100%.

**Three lines (UV, 20 Nov).** **Grey pentagon:** UV's standards, the ones set on `/sandbox/star/` (67, 75, 40, 7 and 50 for Lags won, since 20 Nov), the same for every league, venue or not; the ring halfway out. **Yellow:** the league's own average for each spoke (below). **Green:** the player's current stats, **from their frames alone with no starting frames** (UV: you feel the heat in the league, while the player profile's starting frames keep it from hurting your profile too much). **No outer content card on the profile (UV, 20 Nov):** the page's `.tdc-card` has its raised shadow and background taken off (`.tdc-card.player-page`), so the player's name, buttons and the tabs sit directly on the page's background; its padding and width are unchanged. The sunken tab pill and the raised cards inside it are as before.

**A league's name on a league card is in the display face, cream, at the pinned cards' display-name size (UV, 20 Nov):** `.pp-league-name`, 0.3375 of 2.75rem (about 0.93rem). On the profile's league rows it heads the card, then the team's name (grey), then the season and venue (the league's name used to be in the grey line); on Compare's shared card it heads the card in place of the blue name.

**A match row shows its date again (UV, 20 Nov)**, as a line of its own between the league or tournament and the venue ("14 Oct", with the year when it is not this one); it had been left off on 17 Nov. **A "Matches" heading sits above the tab pills (UV, 20 Nov)**, on the Profile tab and on Compare, cream like the others. **Matches are one list with tabs (UV, 20 Nov):** the Competitions heading (with its Leagues and Tournaments sub-headings) and Recent matches are gone; in their place one list, **3 a page** (UV, 20 Nov; it was 5 for a few minutes) with the page stepper above it, under a pill of four tabs: **All Matches, Leagues, Tournaments, Singles** (`MATCH_FILTERS`, `renderMatches`, `.pp-mtabs`). One choice of tab for the Profile tab and both halves of Compare, a new tab starting every list on page 1; on Compare each half keeps its own page and list under one shared tab row. *Claude's reading, for UV to judge:* **Singles is the social matches between two people** (a doubles match is only in All Matches), since Leagues and Tournaments already hold the competition ones. **Home venue was removed from About** (UV, 20 Nov), with its unbuilt tap.

**The Stats section is removed (UV, 20 Nov)** from both tabs: the heading, the period switch (All time · Last 90 days · Last 30 days) and the four boxes (Frames, Matches, B&F, Conversion; `renderStats`, `count`). The player stars therefore always show **all time**; the period filter code (`inPeriod`, `days`) is left in place at 0. The tables in this file that describe the boxes and the period are history.


**Percentages under the player star's labels (UV, 20 Nov):** two lines under each label, in the players' colours (green yours, cream theirs): the player's own stats (the raw star's values), then the adjusted ones (the green or cream shape's, with the starting frames), which are **smaller and grey**, centred under the actual ones (UV, 20 Nov: `.star-num-adj`; the centre is worked out from an estimated width of about 5.9 per character; they were in the players' colours for a few minutes). On Compare each line reads **yours | theirs**; on a profile each line is the one player's number. `markStats` in `player-star.js` (`draw` option `stats`); the picture is a little taller and wider to hold them. *Claude's reading of "playerStats | PlayerStats / AdjustedStats | AdjustedStats", for UV to judge:* player stats = raw, adjusted = with starting frames, the pair = you | them.

**Nothing above the player stars (UV, 20 Nov):** the legend with both names on Compare's star, and the grey caption ("Grey ring: the standard · outside is better") above the Profile tab's star and Compare's, are removed; the star stands alone (colours tell whose it is). The league stars' labels are not changed.

**The content section is as wide as the outer card was (UV, 20 Nov):** the tab pill and everything in it reach out to where the removed card's edge was, by the amounts the card's padding was (`--space-5` each side, `--space-3` on a phone, as design.css gives the card), while the name and buttons stay inside the padding.

**The frame difference per night was removed (UV, 20 Nov), after being made one upright graph earlier the same day;** the Compare tab no longer has the section, its code and styles are gone. What follows described it: nights along the bottom, one base line for both players, a bar above it for a night won on frames and below it for one lost, a short stub on the line for an even night. Each night is two bars side by side, **yours green, theirs cream**; the two players' last 15 nights are lined up with the newest at the right (they are not the same dates), and the line sits where the tallest bar of either player on each side puts it (`renderCompareBars`, `#pp-cmp-bars`). This replaces the two graphs that ran down the page, one a side, and their month labels. *Claude's reading, for UV to judge:* the two colours identify the players, so a lost night is cream or green below the line, not grey.

**Team names on league cards are grey, your pinned card is green (UV, 20 Nov).** A team's name on the profile's league rows and on Compare's shared card is the page's muted grey (the shared card's green and cream names are gone); the league's own name on the shared card is unchanged. On Compare the pinned head with your picture and names is **the site's green with dark text** (`--color-primary` behind `--bg-base`-coloured names; it was a 22% tint for a few minutes), and **the other player's pinned card is cream with dark text** (`--text-primary`), matching their cream star. The `/leagues/` page's cards, whose team name is a badge, are not changed.

**Somebody else's star is cream, not green (UV, 20 Nov):** on the Profile tab of another player's profile, their player star and the stars on their league rows are a cream shape (`.star-cream`); on your own profile they stay green. The same on Compare's one-sided league stars: yours green, theirs cream. The green shape means "you" everywhere.

**The picture is always as wide as its longest label line needs (UV, 20 Nov: "Lags Won" and "Own Brk" were running outside the card at the larger size).** It was only widened for long lines before; now every star gets 97 + 5.8 per character on each side, at least the star's own 130. **The player star is bigger (UV, 20 Nov):** its maximum width is 32rem (was 20rem), and Compare's star is no longer given the shared league card's extra width, which it never needed (it has no numbers under its labels). **Long labels wrap at their bar (UV, 20 Nov)**, "W | Own Brk" as "W |" over "Own Brk" (`wrap`, `setLines` in `player-star.js`), so the picture is no longer widened for them and the star is about a third larger on a league card and on the profile (the viewBox is back to 260 wide from 346). The shared league card on Compare is still wider, because of its three numbers under each label (yours | theirs | the league's).

**Under each spoke's label** (UV, 20 Nov) the player's stat in green, a bar, the league's average in yellow, whole numbers with a % sign (`markNumbers`; UV first asked for none, then added them); a spoke the player has no data for shows "no data" instead, one the league has none for a dash. No raw dashed line, since it would be the green shape. How solid it is (the opacity) is **matches played ÷ matches scheduled**: the player's own finished matches over their team's non-bye fixtures (UV: the player's own), falling back to frames ÷ 200 with no schedule. This replaces the 19 Nov idea of starting frames equal to the league's expected maximum frames, which UV dropped on 20 Nov.

**On Compare, a league you are both in is one card with one star (UV, 20 Nov).** `#pp-cmp-shared`, full width above the two halves' lists (`renderShared`, `sharedSeasons`: both players need a team in that season); those leagues leave the halves' lists, and the others stay in them. The card names the league and season, then each side's team and place ("You" and the team name in green; the other player's display name and team name in cream, the name underlined: each side's names take its line's colour, UV 20 Nov), then one star: **yours the green shape, theirs a solid cream line** (UV, 20 Nov; the viewer was a dashed line, then a solid cream one, before UV swapped them; `dashed` layer option: the line alone, no fill, class `star-me`), the league's average yellow, UV's standards the grey pentagon. Under each label three numbers: **yours | theirs | the league's** (green, cream, yellow). *The three numbers are Claude's addition, for UV to judge; UV asked only for the combined card and the line.* Rendered headless in a scratch harness at 420 and 1000 wide on 20 Nov (star inside its card, no overlap); not on the real page.

**Form is a row a frame, no pill (UV, 20 Nov), on the Profile tab and on Compare alike.** The last 10 frames, newest at the foot: on the Profile tab the dot exactly in the middle of its row (a three-column grid, `1fr auto 1fr`) with the match's opponent in grey, centred in the half to its right (UV, 20 Nov); **on Compare each half reads toward the middle line: yours Opp | Result, theirs Result | Opp** (UV, 20 Nov), so the two dots sit side by side at the centre, the opponent truncated in a half-width column, a grey line between rows; the yellow ring for a break stays. The label is **the player across the table** in that frame, also on a team night (UV, 20 Nov: a player, not a team): `tdc_player_profile`'s frames carry `opponent`, their display name (migration `20261120130000`, test `090_player_profile_frame_opponent`). A page served before the push says "Push migration 20261120130000". **The Compare and Profile selector is centred** (UV, 20 Nov, asked twice): the real cause was the pill's grid still having three columns from when Head to head was a tab, so the two tabs sat to the left of an empty third; it now has two, the tabs filling the pill evenly.

**Form has a time arrow down the middle (UV, 20 Nov):** a grey line with an arrowhead at the foot, pointing down: newest at the bottom. On Compare it is the line between the two halves (drawn on the right-hand half's left edge, so the two dots meet either side of it); on the Profile tab it runs through the dots, an empty ring filled so the line does not show inside it.

**Streak under the form (UV, 20 Nov):** "Streak: N" at the foot of the Form section, on the Profile tab and under each half on Compare: the frames won since the last one lost, counted over **every** finished frame (not only the ten shown), 0 when the latest was lost, nothing before a first frame. It does not follow the Stats period, as Form does not. On Compare each streak is aligned toward the middle line (yours right-aligned, theirs left-aligned), like the dots; on Profile it is centred under them (*Claude's reading of "middle aligned"*).

**The pinned heads sit just under the nav, or under the island when the nav has gone (UV, 20 Nov, from phone screenshots).** `top` is `--nav-total` while the nav shows and `--nav-top` (the phone's top inset; 0 elsewhere) once it has slid away, so on a phone with an island the cards are clear of it without a nav's height of empty space above them. **Nothing is drawn above the cards**: the space is transparent and the page scrolls behind it (UV: it should be transparent; the sizing was wrong). History, all removed: a nav-bar-sized space always above them (`--nav-total` always), a solid band there, the same only while pinned (`is-stuck`), and a fading band.

**Compare's pinned heads are raised cards with nothing behind them but the page (UV, 20 Nov: the strip's own background is gone, only the two cards are solid, so what scrolls shows between and round them), their type at 0.75 of what it was (UV, 20 Nov).** The display name is 0.3375 of the picture's height (was 0.6; 0.75 twice, the second time on it alone), the full name 0.289 (was 0.385), the initials in a picture-less circle 0.27 (was 0.36); the picture itself is unchanged. Each player's picture and names (`.pp-c-who`) sit on a raised card with the site's shadow (`--nm-raised`), a gap between the two and room round them for the shadows. *Claude's reading of "player name and pic section", for UV to judge:* the pinned heads on Compare, not the hero at the top of the Profile tab.

**Grey lines between league cards (UV, 20 Nov).** With no pill round them, a combined card on Compare has a line along its foot and the two players' own leagues have a line down the middle between their columns (`border-left` on the right column, which now stretches to the taller one); *Claude's addition, for UV to judge:* a hairline between league cards stacked in one list too (the Profile tab, or several in a column), with the gap between them closed. The colour is `--border-color`, the page's hairline.

**No "Captain" in a singles league (UV, 20 Nov).** Every player of a singles league is captain of their team of one, so the word is redundant and is left off wherever a singles league shows: the profile's league rows and Compare's shared card (their role line goes entirely; `isSingles(team)` reads the season's rules that come with each team), About's "(C)", the `/leagues/` cards' badge, the nav menu's league row, the season page's roster (the badge and the Make captain button) and the manage page's player table (the Captain column). The menu needed `team_size` from `tdc_my_active` (migration `20261120120000`, test `089_my_active_team_size`).

**League cards have no pill round them (UV, 20 Nov).** The raised, shadowed container is gone from `.pp-team`; the league's names and star sit directly on the tab (the hover wash stays). It applies to the profile's league rows and Compare's shared card alike.

**League cards show no player name and no team place (UV, 20 Nov).** The names are pinned at the top of the page already, so the shared card on Compare has only each side's team and role, the colours (green yours, cream theirs) saying whose is whose; every league row on the profile lost its place ("8TH"). The standings read that fetched the places (`teamPlaces`, one `tdc_league_standings` call per season) is gone, so the page makes fewer calls, and `league-standings-def.js` is no longer loaded here. **All headings on the Profile and Compare tabs are cream, not green** (`.tdc-card .pp-tabs h2, .pp-h3`).

**A league on one player's side of Compare is the star alone (UV, 20 Nov).** In a half-width list (a league only one of you plays) the star has no labels or numbers, since the half is too narrow to read them (`draw(…, { bare: true })`: the picture is trimmed to the star). The Profile tab's rows and the shared card keep their labels.

**A league card opens the league's first page, Standings (UV, 20 Nov).** The profile's Leagues rows linked with `&team=`, which opens the Season tab on that team; they now open Standings like every other league card (`/leagues/` cards, the home cards, the menu and venue tiles already did). A team's name in About still links to the team on Season.

**The league's average (UV, 20 Nov; migration `20261120080000`).** `tdc_league_star_average(season)` returns the nine counts of every player's frames in the season pooled (finished frames of finished matches, doubles and walkovers left out, a frame once per player in it), signed in only; `TDCStar.leagueSettings` reads it with the schedule and `layer` draws it as plain rates (`avg` option), on the same scale as the star, so the grey pentagon still marks UV's standard. *Claude's reading, for UV to judge:* pooled (total successes ÷ total chances), not the mean of each player's own rate, so a player with many frames weighs more; the win-rate spoke is always 50%, as every frame has a winner and a loser.

`tdc_player_profile` gained `matches[].league_season_id` (so frames can be tied to a season) and `teams[].rules` (added for the expected-frames idea UV later dropped; unused now, left in as the migration is on production). "Matches played" is the player's own matches (UV, 19 Nov), so a team night they sat out lowers their star's solidity. Not rendered yet: checked only by the logic and the database test.

### Follow (UV, 5 Nov; migration `20261105205913`, test `061_player_follows`)

**One-way, no approval, and private** (UV): a tap follows, a second tap stops, and only you can see who you follow. No follower lists, no counts, no notification. Private can be opened up later; once people have seen who follows whom it cannot be taken back.

The button is the person with a plus, turning to a green tick once you follow. Its label names the player. After each write the page re-reads `tdc_i_follow` and redraws the icon only if it changed. It does not show on your own profile.

**Why it is shaped this way.** `tbl_player_follows` has no grants and no policies: nothing can read it directly, and `tdc_i_follow(player)` answers only for the person asking, so no call can say who follows somebody. `tdc_set_follow(player, follow)` is the one write; saying what is already so is not an error, so two phones end in the same place. Anybody with a player record can be followed, a walk-in too, since their followers then move with them. `private.tdc_merge_players` carries both directions: nothing is left on the signup record, each person follows once, and the two records following each other is removed rather than becoming somebody following themselves.

**An event and a club (UV, 12 Dec; migration `20261212210505`, test `178_follow_events_and_clubs`).** Followed the same way and as privately: `tbl_series_follows` and `tbl_venue_follows`, `tdc_set_follow_event` and `tdc_i_follow_event` (any season or edition), `tdc_set_follow_club` and `tdc_i_follow_club`, both tables carried by the merge. An event is followed by its series, so every season and edition after it too. The club's button is the first icon in its page's row (`venue.js`, `followButton`); signed out, a tap asks for a sign-in. The event's button, and their news on the home page, are still to build (STATUS HP1).

**The list of whom you follow (UV, 5 Nov; migration `20261105212922`, test `063_my_follows`).** On `/players/`, under the search: each player by name, a link to their profile, with a green tick beside it that stops following them. `tdc_my_follows` returns only the list of the person asking, so follows stay private. Stopping is `tdc_set_follow`, then the list is read again and a line says "You no longer follow Shadow." There is no confirm (UV, 5 Nov): one tap, since following them again takes only a search and a tap.

**Their ratings (13 Dec; migration `20261213100000`, test `181_my_follows_frames`).** `tdc_my_follows_frames` gives the frames of everybody you follow in one answer, each as `tdc_player_profile` gives one player's; the page works the rating out of them with `TDCStar`, as the profile does. The home page's Players pop-up puts them in rating order.

### A person's picture and name (UV, 15 Dec)

**One part draws a person on every page:** `TDCParts` in `parts/common.js`, its look in `design.css` ("A person"), both on every page. A page sets the size and the layout in its own CSS and nothing else: no colour, weight or shadow, but on a card filled with a colour, where green initials could not be read.

| Call | Gives |
|---|---|
| `person(pic, name, sub, { href, cls })` | the picture, the name and the line under it; a link when given an address |
| `face(path, name, { cls, lazy })` | the round picture, set in; green initials with no picture, or when it will not load (console `[Pictures]`) |
| `names(name, sub)` | the name and the line alone, for a page that lays the picture out itself |
| `under(p, ...words)` | that line: the full name, its surname lighter, then the page's own words; nothing when the full name is the display name |
| `readNames(ids)` | the full names a page's read did not bring, kept for `under` to find. Signed in only: a visitor is never shown a full name |

**The full name** is in every list and card, not in tables, the draw or the profile menu (UV). A page whose read brings no full name calls `readNames` before it draws (`/competition/`, a club's page, Verifications). In a row cut short (the lists' Reserve, Away, waiting), those words come before the full name, so they are not what is lost; a role comes after it. Small tiles (New Match's places, the home page's strips) and the event banner show the display name alone, as they did.

Something else in a picture's place (a "+", a match's number) takes `.mg-face`, which has the same look. The profile's large head and the match stage have their own layout and use `face`. What a tap on a person does is each page's own. The sandboxes keep their own drawing.

### One search on the whole site (UV, 15 Dec; migration `20261215060307`, test `193_search_close_matches`)

**The rule, in one place:** `private.tdc_find_players(query, linked, types, not)`. Two letters or more. First whoever has what was typed inside their display name, first name, surname, or the first name and surname together. Only when that finds nobody among the people looked through, whoever is close, closest first. The people looked through are the caller's (those with an account, walk-ins, everybody but you), so a walk-in's own name never hides the accounts close to it.

**Close** (`private.tdc_name_closeness`, 0 to 1), word by word: the same word; one beginning the other (Jo, John); a letter out, two in a word of seven or more; or sounding the same (Mohamed, Muhammad: Postgres's `fuzzystrmatch`). Long words count for more. Two short names a letter apart (Sam, Pam) are two names.

| Function | Looks through | Used by |
|---|---|---|
| `tdc_search_referees` | everybody with an account, you too | `TDCParts.findPeople`: every page's search for a person |
| `tdc_search_opponents` | the same but you | the profile's search and Compare |
| `tdc_search_league_players` | accounts, each with where they stand in the season | a league's lists |
| `tdc_search_entrants` | everybody, for whoever runs the tournament | no page since the old Entrants |
| `tdc_search_players` | by account or not, and player type | the staff page (`TDCStaff.searchPlayers`) |

**On the page:** `TDCParts.search` (`parts/common.js`) gives any field its results; `TDCParts.addBox` draws the box round it. No page writes its own. A list the page already holds (clubs, events, countries, your venues, who waits for a team) goes through `TDCParts.matching`, the same rule without the sounds-alike. The sandboxes keep their own drawing, over the same database functions. In a demo the copy on the phone looks for near spellings only, and the site's own answer is added to it.

### The player search (`/players/` with nobody in the address, UV 5 Nov)

Players in the left menu. Type two letters: each result is a link to that player's profile and does nothing else. Since 8 Dec the search is the shared add box (`TDCParts.addBox`), as Compare someone else is. It reuses `tdc_search_opponents`: everyone with an account but you, by display, first or last name, 20 at most. Walk-ins are not found, and "Nobody by that name" says so. Signed in only, as the profile is. The dots run on a small spot of their own at the field's right, because on the field they would dim it under the person's typing.

### The feed (UV, 5 Nov; migration `20261105214625`, test `064_my_feed`)

On `/players/`, above Following, once you follow somebody: matches being played and results from the players you follow. Playing first, then results, newest first; ten rows, then Show more. A row opens its match to watch, or a league night's team card.

### Coaches and officials (UV, 13 Dec; migration `20261213110000`, test `182_coaches_and_officials`)

**Asking.** Coaching and Officials on the home page's pool table opens a pop-up with a button a role (`TDCFind`, `tdc_ask_for_role`). It tells The Dive Club's owner (`role_asked`, category `admin`, linked to `/staff/officials/`). Asking twice while it waits tells nobody twice; after a no it can be asked again.

**Answering.** `/staff/officials/` (the staff hub's tile, The Dive Club's owner alone, by `private.tdc_can_edit_titles` as Titles): waiting, approved, declined, a row opening its card (`tdc_role_requests`, `tdc_decide_role`). An answer can be changed later; the player is told each time it changes (`role_approved`, `role_declined`).

**What it is not.** Who is approved shows on the owner's page alone for now (UV), and it gives no powers: an event's referees and directors are `tbl_competition_roles`. One table for both roles, `tbl_role_requests` (a row a player and role), read and written only through the functions above, carried by `private.tdc_merge_players`.

| Part | How |
|---|---|
| A singles match | "Shadow v Thabo", the score, Playing with its race or Finished with its date, the competition if any |
| A league night | One row, "Team 0 v Team 3", the team score, and "Shadow played" (UV) |
| Two you follow in one match | One row, naming both |
| Left out | Not started (UV), abandoned (Claude's) |

**Finished as soon as it is scored (UV).** A match reads finished once it is complete, once a card has been submitted, once a race or best-of is reached, or once every frame of a team night has a result. So a result still waiting on a second captain or a coordinator reads Finished here, while the match's own page says more. Claude recommended waiting until it was settled; UV chose this.

**Live while the page is open (UV).** `player.js` watches each match being played through `tbl_matches`, as the fixtures page does, and any change reads the feed again, the score fading (`TDC.liveFade`). Hidden, it lets go of the socket; shown again, it reads the feed. **A match that starts meanwhile is not heard**, so it appears on coming back to the page or reloading.

**Why it is safe.** It shows nothing a signed-in player could not already see on those players' profiles. A team night comes only through its frames, which are made when both lineups lock, so the secret order is never read. Nobody can read another person's feed, so it says nothing about who follows whom.

**Checked:** 25 tests, and driven at 420 on the local copy with real accounts: a second session scored while the page stayed open, for a viewer inside the match and one outside it, and the score followed with no reload. **Not driven in a browser:** a league night's row (by tests only). Not on a phone.

### The two functions

Both security definer, signed in only, read only; the page never reads `tbl_players` directly (keeps clear of STATUS B2).

- **`tdc_player_profile(player)`** returns `player` (display and full name, picture, since, `verified`: an identifier with an active verification at any venue, only the yes or no; `is_me`), `matches` (every match they played a frame in, newest first, its kind and competition, the opponent, and the score counted from the frames), `frames` (their own frames in those matches: `won`, `broke`, null where breaks were not tracked, `result_event`) and `teams` (every league season they are entered in).
- **`tdc_head_to_head(player)`**: the caller against that player. Only frames the two played on opposite sides count; a meeting is a match holding at least one, won by whoever won more of them. Against yourself it returns `same: true` and no meetings. **Unused since 20 Nov** (the Head to head tab was removed); the function and its test remain.

- **Venues (5 Nov):** a team and a match each carry `venues`, shown after the league and date on its row. Head to head does not.

### How it counts (why it is shaped this way)

- **Frames are the only record:** the functions return matches and frames; `player.js` counts every number, so the period filter is the page's alone (on `played_at`, as `/matches/` dates a match).
- **Only finished matches count** (status `complete`), and only their complete frames. A social match still being played, or a league night not yet signed by both captains, adds nothing; an abandoned match never does. *Claude's choice, for UV to judge.* Since `20261105064410` such matches are listed, with their state, but still not counted.
- **A team night is the player's match** (UV, 5 Nov): won if their side won, scored as the two sides' frames (3–1), while the player's own frames are only the ones they played. Matches and the streak use the match; Form, Frames, B&F, Conversion and honours use their own frames.
- **Head to head on a team night** counts only the frames the two played against each other: UV and Shadow in the same night but never paired have not met.
- **"Lags"** is frames broken, as the standings count `lags_won`; Compare's "Lags won" is those out of frames with the break recorded.
- **Best streak**: matches won in a row; a loss or a draw ends one.
- **A sanctioned league is first** and has its trophy (14 Dec; `foundations.md`, "The owner's events").
- **A team's place** (no longer shown on the profile's league cards, 20 Nov) was ranked in the browser with `TDCStandings.rank` and that season's own team columns (`tbl_league_standing_columns`), exactly as the Standings tab ranks it, from `tdc_league_standings` (signed nights only). "–" where the league has no ranking column.
- **Honours** are off the page until built (UV, 5 Nov; `docs/BACKLOG.md` §2 item 9).

### Checked

Rendered and driven headless on a scratch build against the local Supabase copy, seeded through the real functions (Shadow: six singles and a team night): 420 × 860 both themes and 1440 wide; every count checked against the seed; the period, the toggle, the address, a not-built tap, your own profile. Never against production.

### Doubles (19 Nov, migration `20261119124608`)

A doubles match is listed but never counted (UV): `tdc_player_profile` marks it `doubles` with the `partner`, and leaves its frames out of `frames`, so Form, Frames, B&F and Conversion never see it; `inPeriod` skips it, so Matches and the streak do not either. Its row reads "with Bob vs Carol & Dan". `tdc_head_to_head` skips doubles: two players on opposite sides of a doubles match have not met. Showing doubles numbers of their own is not built.

**Actual filled, adjusted dotted (UV, 21 Nov).** On every player star (profile, Compare, home page, sandbox) the **filled shape is the actual stats** (frames alone) and the **dotted line the adjusted star** (with starting frames); this reverses 19 to 20 Nov, when the fill was adjusted and the dashed line actual (the text above describing "raw dashed" is history). The dotted line has **solid corners joined at the point and broken edges** (`dotted`, `player-star.js`, draw option `adjusted`, class `.star-adj`). Compare: yours green fill and green dots, theirs a solid cream line and cream dots. League stars have no starting frames, so no dotted line. **The key (UV, 21 Nov):** under each "Leagues" heading, once (`.star-key`, `sizeKeys` in `player.js`): a grey dot "Standard" and a yellow dot "League average" (dots, not lines, UV 21 Nov), at the star labels' size; no key for the players' colours. Shown only when a labelled star is below it. Rendered headless at 420 in a scratch harness (star, Compare star, key against a league star); not driven on the real page.

**The hero's one picture fills both name rows (UV, 21 Nov).** The picture (not repeated) sits left of the display name and the full name, which are one left-aligned column (`.pp-names`), and is as tall as the two together, never over half the row (`sizePic` in `player.js`, measured again until a wrapped name stops changing it). It was one line of the display name tall, with the full name centred below (19 Nov). *Claude's reading, for UV to judge:* names left-aligned beside the picture, the centred row gone. Rendered at 420 in a scratch harness with a short name; a long wrapping name and the real page not seen.

**Pictures beside the league and team names on league cards (UV, 21 Nov).** On the profile's league rows and Compare's shared card (not match rows or About): the league's name has its **shield** beside it and the team's name its **hexagon** (`named` in `player.js`, `.pp-nm`; `TDC.leaguePic`, `TDC.teamPic`; both pictures are already in `tdc_player_profile`, `league_picture` and `team_picture`). The picture stands on the name's **inside**: left of it on the Profile tab and in the other player's half of Compare, right of it in yours (toward the middle line, as the pinned heads face), with yours right-aligned in its half; on the shared card the league's shield sits left of its centred name, yours right of your team's and theirs left of theirs. This replaces the large hexagon at the far left of a Profile row, and the hidden one in Compare's halves. A player with no team gets no hexagon. Rendered at 420 in a scratch harness with stand-in pictures; not on the real page.

**Singles leagues and the win-rate standard (UV, 21 Nov).** A league card in a singles league shows no team line (name, hexagon, role); Compare's shared card for one shows the league and the star only. In a **team league** the league star's Win % standard is **50** (the league's average win rate is always 50%), set by `TDCStar.leagueSettings`'s `teamLeague` argument; singles leagues and the player star keep 67. Not rendered on the real page.

**The spokes' order (UV, 21 Nov), on every star and the sandbox** (`LEAGUE_SPOKES`, clockwise from the top): Win %, W | Own Brk, **Lags Won**, B&F | Own Brk, W | Opp Brk. Lags Won always sits between the two Own Brk stats. *Claude's choice, for UV to judge:* where W | Opp Brk goes (last, between B&F and Win %); the other order with Lags Won between them is Win %, W | Opp Brk, W | Own Brk, Lags Won, B&F | Own Brk. The numbered tables above give the old order. Nothing reads a spoke by its place, only by its key, so it is one array in `player-star.js`.

**The scale (UV, 21 Nov):** the outer edge is 100% and the centre 0%; the standard's ring is halfway, and each side is scaled on its own (`reach` in `player-star.js`: 0 to the standard maps to the centre to the ring, the standard to 100% to the ring to the edge). The ratio and points modes, and the sandbox's "Gap drawn as" and "Points to the edge", are gone; earlier text here about ratio, "twice the standard at the edge" and points is history. Not rendered on the real page.

**A league card with no team or role label, and no average without frames (UV, 21 Nov, from a Compare screenshot: "it should look consistent with the other leagues, but no team or player label").** (1) A card shows **no team name, hexagon or role ("Player", "Captain")** in a singles league **or where the team is just the player under their own name** (`teamOfOne` in `player.js`: the team's name equals their display or full name). *Claude's reading, for UV to judge:* the screenshot's league, a team called "Julie" for Julie with the role "Player", has no `team_size` of 1 in its rules (`isSingles` is false), so it was shown as a team; the name match is a stand-in for what the rules should say. (2) The league's **yellow average line is not drawn while the league has no counted frames** (`layer` in `player-star.js`): every spoke sat on the standard's ring and hid it, so the star looked unlike the others. Not rendered on the real page.

**The role tag under the season line (UV, 21 Nov):** on each league card of the profile and Compare's halves, "Player" or "Captain" now sits in the names column **directly below the team name, above the season and venue line** (UV corrected "below the date tag" to below the team name; it was at the card's right); none for a team of one. The shared card keeps each role under its team name. `.pp-team-right` is no longer used. Not rendered.

**League cards centred like the shared card (UV, 21 Nov):** every league card's names (league, team, role, season and venue) are centred in the card, and the pictures sit where the shared card puts them: the league's **shield always left** of its name, a team's **hexagon on the inside**, right of the name on your own cards (your half of Compare, your own profile: class `is-mine`) and left of it on theirs. This replaces the right-aligned names in your half. Rendered at 420 in a scratch harness with stand-in pictures; not on the real page.

**Pictures on the left on every card but the shared one (UV, 21 Nov):** on a league card that is not the joint one (the Profile tab, either half of Compare) the shield and the hexagon are always left of their names; only the shared card puts your hexagon on the right. This replaces the line above about `is-mine` on your own cards. Not rendered on the real page.

### Compare any two players (UV, 28 Nov)

**A tap on the left (green) pinned card on Compare opens a search** (`#pp-c-pick`, across both halves under the cards; `player.js` "Compare any two players"). It is the find page's search, `tdc_search_opponents` (players with an account, at least two letters), with the right-hand player and whoever is already on the left left out; once someone other than you is on the left, a **Me** row heads the list and brings you back. The player picked is read with `tdc_player_profile` and takes the left half: `mine` is replaced and the left view's `p` swapped in place (so its page stepper's listener follows), then only Compare is redrawn (`renderCompare`: cards, Form, streak, matches, leagues, the shared-league card, the star, About). The Profile tab and the hero stay the right-hand player's. **The address keeps the pair** (`&vs=<id>`), so a reload or a shared link opens it; `&vs=` with your own id or the page's player is dropped. No migration.

| Choice | Reason | By |
|---|---|---|
| The left card stays green when it is not you | Green means "the left player" on Compare; the other choice was both halves cream | Claude's assumption, stated before building; UV said go |
| The left card is a button, its picture no longer opens a profile; the right card's still does | One tap, one meaning | Claude's assumption, stated before building |
| A small search glyph in the left card's outer top corner | Says the card can be tapped | Claude |
| "you" in the stars' accessible labels becomes the left player's name when it is not you | `leftName()` | Claude |

**Compare's streak is one row (UV, 28 Nov):** `#pp-cmp-streak`, across both halves under Form: the left player's number, **Streak** in the middle, the right player's number (`renderCompareStreak`, `streakOf`). A player with no frames shows "–". It had been two cells of the halves' grid, one a side; a player with no frames left theirs empty, which `:empty` hid, so the other player's slid into the wrong column. Gone when neither has frames. The Profile tab's "Streak: N" is unchanged.

**Checked:** rendered headless at 420 against a stand-in client (made-up players, one with no frames): both badges on the rim, no sideways scroll; the search listing everyone but the right-hand player; picking the player with no frames ("– Streak 0", `&vs=` in the address); the Me row taking you back (`&vs=` gone); a `&vs=` address opening that pair. Not against the local database, not on a phone.
