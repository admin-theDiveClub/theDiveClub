# The tournament and league page (`/competition/`)

One page for a tournament and for a league season, its TV page, its "My match" link, and the list of them all. The rules the database keeps are in `tournaments.md`, `leagues.md`, `payments.md` and `matches.md`.

## What's true now

- **One address:** `/competition/?c=<id>` is a tournament or a league season. Every old tournament and league address forwards to it. With no id it is a new tournament, or a new league with `?new=league`.
- **One state.** Everybody sees the same page. Whoever runs the event changes it there, by tapping a part: each part opens its pop-up card. Anybody else opens the same cards, locked.
- **The page, top to bottom:** the banner (the pool table), four tiles (Win condition, Discipline, Format, Players), the players, the draw, the tables. A league puts the night strip under the tiles, and its matches and tables above the players.
- **The players** have three views: Entries (Interested and Confirmed), Players (a grid of faces), Standings. A team league, and a tournament of teams or pairs, reads Entries, Individual, Team (Pair).
- **The status** runs the event's life: who may enter, start a round, score. Automatic moves it on by itself; one chosen by hand stays.
- **The draw** is the server's. The page lays it out; who is in each match, the score, the winner and the table come from the fixtures. After every write the page reads everything again.
- **Scores:** a director's typed score is a draft until Publish. Frames played on the match page count by themselves.
- **A changed result** moves the draw on, asking first where a match has already started.
- **Live:** while a match is being played every change shows within a second or two, signed in or out. Otherwise the page reads again every half minute.
- **A league season** keeps its nights as a strip. Its matches are set in advance, made on the night, or each night is a tournament of its own.
- **Teams** work in tournaments and leagues. Every player in a league has an account; a tournament takes walk-ins.
- **The TV page** is `/competition/tv/?c=<id>`, opened from the QR card. It is this page laid out for a screen, always seen as a player.
- **The list** is `/competitions/`: every league and tournament this person runs or is in, and every public one.
- **Colours:** an event not open yet or cancelled is grey, one alive is yellow, a finished one is green. A match is grey, then yellow while played, then green.

**Where the code is:** `src/competition/index.html`, `scripts/competition.js` (a league's own part is at its end), the shared parts in `scripts/parts/` and `stylesheets/parts.css`, the settings in `scripts/competition-settings.js` (`TDCCompetitionDef`). One read draws the page: `tdc_competition_view`. Every change is a `tdc_` function (`write()`, then `refresh()`).

**Not built:** Swiss from this page, seeds, inserting a round into a draw, setting the venue a tournament belongs to, a league's maximum, fee and pay-by. "Not built" at the end has the list.

## The addresses

| Address | Opens |
|---|---|
| `/competition/?c=<id>` | The tournament or season |
| `/competition/`, `/competition/?new=tournament` | A new tournament |
| `/competition/?new=league` | A new league |
| `/T-<code>`, `/L-<code>` | The same page by its short code: what the banner's QR holds |
| `&mode=rounds` | The draw on its Rounds view, without changing the visitor's kept choice |
| `&back=<id>` | An earlier one opened from History, read only, with Back to the current one |
| `&league=<season id>` | A league night's own tournament, with Back to the league |
| `?deleted=1` | The blank page after a delete, saying so |

A link with a wrong or missing id says so on the page. An event that is not public, opened signed out, asks for a sign-in and tells a stranger nothing else.

## Who sees what

Whoever runs it (`competition.i_run_it`) sees each empty part of the banner by its label and opens everything. Anyone else sees the same page with no empty parts and the same cards **locked**: what is set is shown, every control is off, there is no Save, and a line says why:

| Line | When |
|---|---|
| "Only the people running this tournament can change it." | They do not run it |
| "This is an earlier tournament, shown as it was." | Opened from History |
| "This tournament is Finished, so everything is locked as it is. Change its status, on its badge, to change anything." | Finished or Cancelled, even for whoever runs it. Only the Status card works |

| For whoever only looks | |
|---|---|
| Open, locked | Event name, Season name with History, Date and time, Venues, Co-ordinators with Scores and approval, Status, Win condition, Discipline, Format, Players, Entries (the places and the Entry settings, no names), Tables, a round's and a match's win condition, the standings' columns, a match's card, a league's Season dates and a night's card |
| Left off *(Claude's)* | Start, W/O, Publish, Send back, Use the frames, Clear result, Reset to default, Add a match, Remove night, a new season, a new column |
| Stay closed | The picture, the short code, Interested, Run the draw, Run the night. On a blank page while signed out, everything |
| Signed out, also closed | A round's and a match's own win condition, the standings' columns. A league's Players card shows its entry settings alone |
| Everybody's | The QR, Details and its Rules, the sanctioned trophy, Open the match page |

- A public event shows to somebody signed out as to a player. Ratings, full names and a player's star need a sign-in. Paid shows only to whoever runs it.
- In a league, somebody signed out sees no pairings ("Sign in to see who plays whom") and, unless the league shows names and faces, display names and ranks alone.
- **The lock** is the shared card's (`TDCCard.lock`, `locked()`): a card's controls are switched off after it is built and as it draws more. What stays live is named by `lock.live`; a card with its own rule says so with `tdcFree`. `write()` refuses too, and the database after it.
- **See it as a player** is a switch at the foot of the Status card. The page is then read and locked as a player's, for every tournament in this browser, until Run it again on the line at the top. It changes nothing for anybody else.
- **Demo mode** is the switch under it: the page works in full, nothing is saved and nobody is told; reload to go back (`foundations.md`, "Demo mode").
- **What can be tapped** is outlined once in green as the page opens, for whoever runs it alone.

## Making, copying and deleting

- **A new tournament:** type its name and press Save. That makes it, with whatever else was set on the page so far, and makes you its director. A name is 2 to 120 characters. Anything else saved first asks for the name. Signed out, it asks for a sign-in. Who may, and how many at once: `foundations.md`, "Who may run an event".
- **Recurring** (the Season name card) offers **Make the next one** at any time: type its name and start. It carries the settings, each round's rules, the venues, the picture and everybody who runs it. Nobody is entered. A single match's own win condition is not carried (`tournaments.md`, "Recurring tournaments"). A picture that cannot be copied is said, and the tournament is made without it.
- **Cancel** (red, at the foot of the Status card): it says how many payments made on the site go back as credits, asks for the tournament's name typed, and acts at once. It locks the tournament as it is and everybody in it is told. **Uncancel** takes its place: asked first, then back to Automatic.
- **Delete** is the site owner's alone: the name typed to confirm, refused once it holds ranked matches.

## The banner and its cards

Each part opens its card. Whoever runs it saves there; the definitions keep on Save, people and lists at once.

| Part | Its card |
|---|---|
| Picture | Choose or Change, Remove; kept on Save. With none, the trophy shows |
| Event name | One box |
| Season name | The season's own name, which may be empty (it then follows the first tournament's name), and Recurring. Under them Make the next one, then **History**: the other tournaments of the season with winner and runner-up. A tap shows one in place, read only |
| Date and time | A month calendar, any day, past ones too. A time with no day says "Choose the day first."; a day with no time shows none. Always Johannesburg time |
| Venues | The venues you own or work at, in the order added. A venue's staff get no say over the tournament. The last venue cannot go while tables are set |
| Co-ordinators | See below |
| The QR | The code as large as the card, **Share** and **Open the TV page**, for everybody |
| Short code, under the QR | 2 to 8 letters and numbers after T- (a league's L-). It says at once when one is too short, too long, not allowed or taken. Changing it stops the old link and the links to its matches, which are code-1, code-2 and on (`tdc_set_short_code`) |
| The trophy | Only on a sanctioned event: what that means. The Dive Club's owner sets it on `/staff/events/` |
| Status badge | "The Status card", below |
| The empty space | **Details:** when, where, format, win condition, discipline, team size, entries, fee, places; then **Rules**, the whole written document made from the settings, with who to ask; then **Add to Championship**, the site owner's (`tournaments.md`, "Championships") |

### The Co-ordinators card

- People are grouped by role, the highest first. Add an official by searching accounts (a walk-in cannot be one); the role starts on Director while there is none, then on Referee. Adding and the cross both act at once.
- A cross may remove anybody, yourself included. The database refuses only the last director of a tournament that belongs to no venue, which is every one made on this page, wherever it is played.
- A table shows what each role may do: always, never, or only while the Scores entered by setting lets them. A director may do everything; referees and scorers work on matches. In a league that is singles matches only: a team card takes frames from its captains, whoever runs the league and the players in the frame.
- **Scores and approval** is a screen of its own here, with its own Save. A team league's has no Approval or dispute window (kept as stored, and unused): a night settles on both captains' signatures. A singles league keeps both. A tournament's: a referee at every match; the lowest role that may enter scores (players, scorer, referee, director); how a score is approved (no approval, open to dispute then locked, a co-ordinator approves, or the window and then a co-ordinator); the dispute window in hours (up to 336).

### The Status card

A table: a row for each thing somebody may do, a column for each status, a dot where it is allowed. It is the picker too: tap a column, then Save. Above it, **Automatic**, and over that **Visible to public** (a league's too): on, it is on everybody's list and anybody with the link opens it without signing in; off, only the people running it and its players have it on their list, and people sign in first. What each status allows: `tournaments.md`, "Tournament status".

- Automatic moves the status on by itself. A status you choose stays until you choose Automatic again.
- Everybody may read the card. Below the table, for whoever runs it: Cancel or Uncancel, Delete (the site owner), See it as a player, Demo mode.
- A league's card is different: "Its words and its status", below.

## Share: the picture and the message

On the QR card, for everybody (`parts/share-picture.js`, `TDCSharePicture`).

- **The picture** is upright, for a phone: the event's picture, name, season, date, venues and who runs it, the prize money where it is set, its status, the four tiles, then the QR with a heading that follows the status, and the short link. It follows the theme of the page. A picture that will not load is said on the card and drawn without.
- **The heading:** Scan to enter (open, and players put themselves down), Scan for the draw (running), Scan for the results (finished), else Scan for the tournament; a league's is Scan for the league. The code always opens the event's page.
- **The message:** name, season, date and time in full, venues, link, a line each.
- **On a phone** the picture goes to the share sheet with the message as its caption, and the message is copied too, since WhatsApp on an iPhone drops a caption that comes with a picture. If the phone says the tap was too long ago: "The picture is ready: tap Share again". A phone that cannot share files shares the message alone.
- **On a computer** it downloads the picture and copies the message.
- It is drawn by hand on a canvas. Never draw the page's HTML into it through an SVG: Safari then refuses to let the picture be saved.
- A demo's is marked Demo and opens the home page.

## The four tiles

Each tile shows what is chosen and opens its card, kept on one Save. Every rule a card holds is drawn as a tree under it (`TDCRuleTree`, `TDCRuleCards`), and the keys it keeps are in `TDCMatchDef` and `TDCCompetitionDef`. A change reaches the matches not played yet and those being played; one handed in or settled keeps its rules. What each rule does in a match: `matches.md`.

### Win condition

A table to choose from, with the numbers each gives:

| Condition | Frames | Fewest | Most | To win |
|---|---|---|---|---|
| Race to n | n | n | 2n − 1 | n |
| Best of n | n | half, plus one | n | half, plus one |
| Fixed frames n | n | n | n | half, plus one |
| Timed n | a race to n against a clock of 1 to 600 minutes; 0 is the clock alone | n | 2n − 1 | n |
| Free play | no number | | | |

Frames go from 0 to 50; 0 is none set. Under it:

- **Draws allowed**, and if not, how a level match is settled.
- **When time runs out**, open only when there is a match clock.
- **The shot clock** and its four numbers.

In a tournament of teams playing Singles the win condition is the team size's and the card says so: everybody on one team plays everybody on the other once, so 2 vs 2 is 4 frames, and the most frames wins *(Claude's)*.

### Discipline

The racks as pictures, then **Breaks**: record who breaks; who breaks next (five ways); break and finish, and whether it needs the breaker; reverse break and finish; golden break.

### Format

| Format | Its own settings |
|---|---|
| Single elimination | Third-place playoff |
| Double elimination | How it ends: the Double Life (the final between the two sides), with or without a reset; or the Plate (`docs/systems/tournaments.md`, "Double elimination") |
| Round robin | Each pair meets 1 to 4 times; the top 0 to 64 into a knockout, single or double, with that knockout's own settings |
| Groups then knockout | Groups 2 to 32 (blank is one for every four players), how many go through from each 1 to 16, each pair meets, then the knockout's settings |
| Swiss | Shown on a tournament that has it; not offered |
| Americano | Padel's only (the sport's `formats`): Mexicano on or off. Its matches are its rounds, each a pair against a pair linking to its match page, then its players' table of games won (`americanoParts`); the players' card stays its entries, as its table is under the rounds (`docs/systems/tournaments.md`, "Americano") |

- **Maximum entrants:** 8, 16, 32, 64, 128 or No limit, or any number from 2 to 1,024. Set on the Format card or the Players card, the same part on both (`maxPart`). Changing it never clears a draw.
- **Moving between rounds:** Winners advance automatically, and then whether Matches start on their own; or whoever runs it moves people by hand. You can always move anybody by hand.
- **Changing the shape** of a filled draw asks first, then clears the draw. Once the first round has started it is refused until you Clear to start.

### The Players card

The Players tile opens it, its picture the team size: the team size, then the Entry settings, on one Save.

- 1 vs 1, or X vs X from 2 to 10 a side. At 2 vs 2, How a side plays: **Singles** (each plays their own frames), **Doubles** or **Scotch Doubles** (the two share the frames). Bigger teams play singles frames.
- Reserves, 0 to 10.
- The team size is written first and is refused once the draw is filled; then nothing else on the card is kept. The card stays up after Save only to say what a new fee gives back or asks for.
- A league's card adds its lineups: "A team league", below.

### Entry settings

One part (`entryPart`, `leagueEntryPart`), on the Players card and on the Entries card, so it is changed once.

| Setting | |
|---|---|
| Entry fee | Cash, with its currency, or credits; 0 is free. Changed after people have paid on the site, it says what Save will do: lowered or moved to cash, the difference goes back at once and they are told; raised, the rest is asked for. Money paid by hand is not touched |
| Prize money, Subsidy, Places that win, Summary | What is won and how it is shared, with the sums: `payments.md`, "The entry fee and the prize money" |
| How players get in | "I add everybody myself"; "Anyone can mark themselves interested", and you confirm them; or "Anyone can confirm their own entry" |
| Pay on the site | Needs a venue that sells credits, and which one when there are several. The rest: `payments.md`, "Paying for a tournament" |
| Paid confirms | On to begin with: a player who pays on the site is confirmed, while a place is free |

A league's: how players get in (you add everybody; they put their name down and you confirm them; or they join straight away), Show players' names and faces (to people not signed in), Paid also confirms (ticking Paid puts somebody in the league; off to begin with).

## The players

### Entering, as a player

The button is on the page over the players (`entryRow`). It shows only while the tournament is **Open for entries**, and never where whoever runs it adds everybody.

| You are | You see |
|---|---|
| Not entered | **I'm interested**; with "Anyone can confirm their own entry", **Confirm my entry** first (not for teams, and gone once every place is taken) |
| Interested | "Your name is down. Whoever is running this will confirm entries." and **Withdraw** |
| Confirmed | "You are in." and **Withdraw**, until play is under way |
| Withdrawn | "You withdrew." and the buttons again |
| In a team tournament | Your name is down until whoever runs it puts you on a pair or team; then "You are on <team>." To leave it, ask them to take you off |
| Too early, too late | "Entries are not open yet." / "Entries are closed. Whoever is running this can still add you." |

- The button's second line is the fee and the places left, or Full. Only the confirmed take a place, so I'm interested never closes.
- Pressed while signed out, it asks for a sign-in and is done once you are in. An account must have confirmed its email.
- Paying here: `payments.md`, "Paying for a tournament".

### The places

A square a place over the players until play starts, and at the head of the Entries card: confirmed green, interested a green outline in the free places, free grey, no maximum a dotted square, past 64 a thin bar. Under it "4 interested · 7/16 confirmed".

For whoever runs it each square is one entry in the order they entered, a yellow line round the ones who have paid, and a tap on one goes to that person on the Entries card. The withdrawn and suspended have none.

### The Entries card

Interested and Confirmed on the page both open this one card (`listPage`; a league's `leagueListPage`). It lists everybody whatever their status, **in the order they entered**, so a change of status moves nobody; somebody removed and added again goes to the end. The withdrawn are grey in their place.

- **On each row:** Withdrawn · Interested · Confirmed, and Paid, each kept at once. Paid moves nobody, and a move leaves Paid as it was.
- **Paid on the site** is locked: only the venue's owner or an admin can give it back, as credits (Refund to credits). "The other N paid by hand" marks everybody else paid at once.
- **Adding** starts everybody on Interested: search an account by name; paste walk-ins one a line (letters only, each word given a capital: `tournaments.md`, "Names from the list"; repeats dropped; 256 names at most; those already in are named, and a name over 100 characters stays in the box to shorten); or type a new pair's or team's name, and its screen opens.
- A tap on a name opens that person. The Entry settings are at the foot.
- Adding somebody tells them, and so does confirming them. Who is told what: `notifications.md`.

### A player's screen

Their picture with their rating, their names, their star (none for a walk-in), then for whoever runs it, each kept at once:

- **Paid**, Move to Confirmed or Interested, Withdraw.
- **Remove:** nothing is asked. Somebody who has played is marked Withdrawn and kept, with their matches.
- **A walk-in: Connect an account.** It offers accounts of that name, or search. The account is asked, one at a time: asking another replaces it. Until they answer the request shows with a cross to take it back; the card looks every few seconds and says who accepted, or that it was declined or taken back. Once they accept, the walk-in's matches are theirs (`foundations.md`, the merge). You cannot connect your own account this way, nor one already in the tournament.
- **Buy in again,** once a match has started in a knockout or groups format (never in a round robin, a knockout after it included): each buy-in has its own Paid and its cross, with no limit. It only records. **Trap:** the card says to drag them back onto the draw, and a started draw takes nobody by hand, so that works only after Clear to start (`tournaments.md`, "The second buy-in").

### A team's screen

In a tournament of teams a side of two is a **Pair**. A pair playing Doubles or Scotch Doubles may have no name, and reads as its two players; any other side needs a name of 2 to 80 characters that nobody else has.

- The picture, the name, the count, and its players in order, dragged by the handle: the first ones play, the rest are Reserve.
- Captain is a switch on each row: several, or none.
- The cross takes a player off the team and out of the tournament *(Claude's)*.
- Add from those waiting for a team first, then from accounts. Walk-ins may be on a team.
- The team's own Paid, moves, buy-ins and Remove.
- A team short of its size may be confirmed; its match waits until it is full *(Claude's)*.

The functions are `tdc_set_sides`, `tdc_add_side`, `tdc_name_side`, `tdc_order_side`, `tdc_set_side_captain`, `tdc_add_to_side`, `tdc_take_off_side`, `tdc_set_team_picture`. What a pair or team is in the data: `tournaments.md`, "Pairs and teams".

### The three views, and Standings

**Entries · Players · Standings** is an icon switch, kept in the browser. It opens on Entries before play and on Standings once under way. **Active only** beside it shows Confirmed alone in Entries, and leaves the knocked out (in a league, those away) out of the other two. A league's standings count finished results only, as a tournament's do: its Live switch was taken off (UV, 20 Dec: a league "should function in the same way as a tournament").
- **Individual, in a tournament of teams or pairs** (UV, 20 Dec): each player who played, a row each, from `tdc_tournament_players`, counted as the profile counts (their own frames, even where a director's score overrules the match). The columns a league's Individual table starts with, Frames Played, Frames Won (ranked by) and Win %, fixed: the Standings card does not open on it *(Claude's)*. A tap on a player puts them in focus, as in any table. Signed in.

- Standings show the same for everybody, in every format: still in green, playing yellow, knocked out grey at the foot or hidden. A player in any match still to play is still in; a bye does not keep anybody in.
- A tap on a player in the standings brings their matches forward and fades the rest; a tap again ends it.
- **The list is held to a height** (30rem, or 60% of the screen if less; UV, 20 Dec) and scrolls inside the card, in every view. The switch, the entry button and the places stay over it; the table's column heads and each list's heading (Interested, Confirmed) stay at its top while the rows go under them. The championship's standings are held the same way (`parts.css`). Not the TV.
- A walkover counts as a win with no frames, a level score as a draw. Level rows share a place.
- **The columns** are changed on the card beside the table, each change kept at once: Played, Won, Drawn, Lost, FW, FL, +/- and Points (3 a win, 1 a draw) to begin with, ranked by Points, then +/-, then FW. Add up to 20 (a name of 24 characters at most), each from an equation built of buttons, with decimals, whether higher is better, and its place in the ranking; giving a column a place another has swaps the two. Removing one, and putting the defaults back, are asked first.
- Ratings show to somebody signed in (`tdc_player_profile`, six at a time).

## The draw

The bracket, or the tables, in a card of its own. Before it is filled it shows the shape for the number confirmed.

- **Three stops** over it (`TDCParts.stops`): **Draw**, the bracket (or the cross table), and **Rounds**, a round under another, a row a match, the two kept in the browser; and **Player** (UV, 18 Dec), for this visit only.
- **Player** shows, in place of the draw, how the player in focus (a tap in the standings) played in this event: their name (opening their profile), four tiles (frames won–lost, matches won–lost, frames won on their own break, break & finishes), their star from this event's frames alone, then their matches in the order played, each with its round, its frames as squares and the score. Counted as the profile counts (`players.md`, "How it counts"), from `tdc_player_profile`, read again once a result changes. With nobody in focus it says to tap a player; signed out it asks to sign in. Active only is put away while it shows. *Claude's: the choice of tiles (UV, 18 Dec: "select relevant stats and visualizations only").*
- **A team or pair in focus** (UV, 20 Dec: "show the entire team's stats here") shows the same for its players together, read from each one's profile: frames and matches won–lost from its scores (the standings' own), own break, B&F and the star from its frames, each once; then **Players**, a row each with their frames here as squares and won–lost, the most frames won first, the captain said; then its matches. A tap on a player shows them as a player, the team a row over them to go back. Green when it is your team. **A team's name on the tables** opens the same in a pop-up (UV, 20 Dec: "Just reuse"). A pair's doubles have no frames counted, so it has no star.
- **Its long lists** (a team's players, the matches) stop at 24rem (or half the screen) and scroll inside the card under their heading.
- **Active only** hides finished matches and byes. **Where the tables are all the draw shows** (a round robin, or groups, with no knockout after them; not in Rounds) there are no cards to hide, so it reads **Order by points** and puts the tables best first, across the top as down the side, as the tables rank (UV, 20 Dec: "use the toggle to order by points for the matrix below"). On every such table, not only a team event's (UV agreed): the switch did nothing on any of them, and one switch means one thing everywhere.
- Rounds count from the final: Final, SF, QF, then R and a number. A first round with byes is a Prelim. Byes go to the places the top seeds would have.
- A round robin or group is a **cross table**: the row player's score in each square, points at the end of the row. The players run in the draw's order, read back from the fixtures by undoing the circle that drew them (`poolOrder`: the first round pairs place *i* with place *m*+1−*i*); a square opens the fixture of its two players, and a rest has no fixture, so its key comes after the round's matches. Read in the order players first played, every square opened another pair's match (UV, 19 Dec, on the imports; every table had it). Page check `competition-table` (`CS=<id>`).
- **Who goes through** to a knockout: by points, then +/-, then frames won, then the draw's order *(Claude's: not the standings' own columns)*. Firsts by group, then seconds, so groups cross. A knockout place reads "A1" until every match of that group is settled, then holds its player, and the match starts by itself (`tournaments.md`).
- Before a match starts its box shows its win condition. A round all on one win condition says it once under its name; what differs from the tournament's is green.
- A fixture the page has no place for is said on the page, never drawn wrongly.

### Run the draw

A tap on the draw's empty space, for whoever runs it (`runCard`).

| Button | When |
|---|---|
| **Shuffle and fill the draw** | Two or more are confirmed (groups need two for each group). Everybody is dealt at random; a draw never makes itself. With too few it says how many it needs and how many there are |
| **Shuffle the draw** | Until the first round starts: dealt again |
| **Clear the draw** (asked) | Until the first round starts |
| **Start <round> (n matches)** | At Ready to start or Running: every match of that round with both players starts, gets a table, and its players are told |
| **Make the knockout** (asked, naming who goes through and how many matches are still to settle) | After groups or a round robin, at most 64 through; again until a knockout match has started |
| **Clear to start** (asked) | Once started: the draw goes back as it was when the first round started. Matches with frames keep them, off the draw; empty ones are deleted |
| **Make round N**, **Take back round N** (asked) | An Americano's in place of all above (`americanoRunCard`): the next round once the last has every score; the last round taken back while nothing in it is scored. It says how many matches a round makes and how many sit out |
| **Off the draw** | Matches taken off, each put back on a fitting place, its own round offered first, or deleted where nothing was played. With nowhere to go it says why: no place fits it, or a player is no longer entered |

Until the first round starts a filled draw follows the confirmed: somebody newly confirmed takes a free place, somebody who leaves frees one.

A status set by hand that holds play up is said here: the first round waits, or players cannot score and are not told, until it is Ready to start or Running.

### Moving people by hand

Drag a place (hold it on a phone); the place it would land on is outlined. The database says what would change and the page asks in those words before it does it.

| Drop | Does |
|---|---|
| On another place in the round | The two swap. Only before the first round starts. The only player in a match cannot be moved onto another: it would leave a match with nobody *(Claude's)* |
| On a later round | That place takes the winner of the match dragged from; a player dragged goes through, their match scored to the win condition and nothing. Never back into a match that leads to it |
| A winner on the place their match feeds | Puts them through, even after play has started |
| A match on a table | It is put on that table |

Once the first round has started anything else says the draw is locked and how to unlock it (Clear to start).

### A round's card

A tap on a round's name: its win condition (Reset to default gives it the tournament's), and Add a match, with a cross on an added one. A round keeps only what it changes. Before saving it says how many matches already made will change, and which are left alone and why; a match being played keeps its frames and its break order is worked out again. A match already published stops the whole change until it is sent back.

**Add a match** works until the first round starts, on the main bracket only (not the losers' side). It comes empty: drag players onto it, then drag it onto a later round's place to send its winner there. Its cross is refused while another match is fed by it.

### A match's card

One card for everybody (`matchPage`; a league's `leagueMatchPage`). Whoever runs it has the controls; everybody else has the same card locked. It updates while it is open, unless something on it is being typed.

1. **The win condition** of this match, on its own screen. A match not made yet may have its own too.
2. **The frames** in the order played: a row a player, won green, lost grey, a yellow line round the ones they broke. A snooker frame's points stand under its squares, the winner's green. For whoever runs it a tap on a frame opens **the frame's card**: who won and how, who broke, what the break did, abandoned. Every tap is kept at once, even on a published match.
3. **The scores:** the lag between the two players (either, or nobody; fixed once the result is published, and on a walkover), then each player's frames as squares with a number box, 0 to 50. Drag, tap or type. A score the win condition cannot give is refused in words.
4. **W/O** to either player, while nothing is scored; a match started and still empty is then deleted. Tapped again it is undone (asked). A walkover puts the winner through, and in a double elimination the loser drops to the losers' side.
5. **Open the match page** (or the scorecard, for teams playing Singles), once the match exists.
6. **The buttons,** always there, greyed when they cannot act:

| Button | Does |
|---|---|
| Start match | Makes the match; both players are told |
| Publish | Makes the score final and moves the winner on. It needs a winner; in a table, a level score counts only where Draws allowed is on (a league's and a tournament's alike, UV, 1 Jan 2027), and the win condition can end level (fixed frames, timed, free play), never 0–0. The database refuses one too, reading Draws allowed from the match's own rules (`tdc_approve_card`, and `tdc_set_match_override` saved to publish or as final): "This match can't end level: Draws allowed is off. Correct the score or send the card back." So in a league with fixed frames and Draws allowed off, a level night has no Publish (UV keeps it so) |
| Send back | Only where a co-ordinator approves the results, before or after Publish. Returns the players' score to them, with a reason they will see. A score you typed and published stands through it: take that off with Use the frames |
| Use the frames | Takes the typed score off; the frames as played count again |
| Clear result (asked) | Takes this match's result off. Its players stay in it, the matches before it keep theirs, and whoever it put through comes out of later rounds, with any match started there deleted |

7. **Its table:** Auto, No table, or one of the tables; a table in use asks to swap.

- The card says when a player has objected to the score. **Trap:** where a co-ordinator approves the results, "The players have sent in their scorecard: publish it, or send it back." shows on every started match, sent in or not, because it reads the setting and not the card.
- A score typed is a **draft**: it shows yellow, moves nobody, and stays until Publish. A published score typed over is a draft again.
- Over the match page: a director's score is its own record (`tbl_match_result_override`); the frames are never touched (`matches.md`).

### A changed result moves the draw on

When a result changes after its winner went through, the later rounds are put right. Where no match has started there it happens at once and says what changed. Where one has started, or a walkover there would be undone, it asks first, naming who goes out and who comes in; a started match keeps its frames and leaves the draw. Answer no, and a line under the banner says "The draw has moved on" with **Update the draw**. Nothing moves by itself where whoever runs it moves people by hand. (`tdc_cascade_draw`, `followResult`, `checkDrift`.)

### The tables

A card under the draw, a small table each, with the match being played on it. A tap beside them, or on one, opens the Tables card: change each table's match at once, and on its own screen the **tables in use** ("1-8", or 1, 3, 5; numbers 1 to 999, 99 at most; a venue is needed first).

- The site gives the first free table to each match that is ready; a match can be set to a table by hand, ahead or after, or to none. A table set ahead waits for the match on it. The rule is the database's: `tournaments.md`, "Tables".
- A table is in use only while a match on it is being played, and a match's box shows its table only then. A finished match keeps its number, for later statistics.
- "Free now: … · Waiting for a table: n" is under them.

## Live

While a match on it is being played, the page hears every change to the event and reads it again a moment later, signed in or out: a score from a phone, another director's change, an entry, a table. Otherwise it reads every half minute, and whenever the tab is shown again. It waits while a card is open, except a match's card.

- The database says it: a trigger (`private.tdc_competition_changed`) on every table an event's changes land in sends one `changed` on the topic `competition:<id>` for each transaction. The message carries nothing, so the topic is public; the read decides what each visitor sees. A table added to an event's data needs the trigger too. A team night's blind lineups are left out on purpose.
- A change by whoever runs it also sends its notifications at once.

## When a read fails

- After a change that was kept: "the change was made, but the tournament could not be read again, so the page may be out of date. Reload it."
- In the background: tried once more after a few seconds, and only then said; the next read that works takes the line away.
- **The sign-in gone while the page is open:** the page stops updating and shows "You're not signed in", with "This page has stopped updating. Log in to carry on." and Log In. Trap: ask the library for the session, not `TDC.getSession`, which says "nobody" for a failed check too.
- A value the page has no words for, or a field it has no write for, is an error on the page, never put right quietly.

# A league season

The same page for a league (`LEAGUE` in `competition.js`; `loadLeague`). A season is a set of nights, each its own matches; the table adds them up. Only what differs from a tournament is here.

## Its words and its status

- The banner shows the league's name, the season under it, and the nights in a line ("Mondays · 4 Jan – 29 Mar · 19:30").
- Over them, Visible to public, as a tournament's. The statuses are **Taking entries, Running, On break, Finished**, set by hand; there is no Automatic. A finished season locks nothing.
- **Ready to begin**, on the Status card: how many in the league have said they are playing, then a line for each thing in the way (nobody in the league, players still to say, players on no team, a team with no captain, no dates, no venue), each opening the card that fixes it.
- Interested holds the names down, Confirmed those in the league. Somebody who does not run it sees how many names are down, not whose. Somebody away stays in Confirmed, marked Away.

## Its cards

| Card | What differs |
|---|---|
| League name, Picture, the three rule tiles | The league's own, for every season of it |
| Season name | Its name. **New season**, for whoever may manage the league: the league's rules and the last season's venues are carried and you are its director; the other officials, the dates, the entry settings and the players are not. **History**: the other seasons, each shown in place, read only |
| Season dates | One calendar: the first and last night, the night of the week, every week or every two, the time; tap a night to skip it |
| Format | The season format (below), Each pair meets 1 to 4 times, Matches a night 1 to 3 |
| Details | As a tournament's, with **Notes** from whoever runs it, up to 2,000 characters, shown under the banner; and **Rules**: the written rules, and the league's own PDF |
| The PDF | One, 5 MB at most, for somebody signed in. Whoever may manage the league uploads, replaces or removes it, and may hide the written rules while there is one |
| Short code | L-, for the season |

No maximum, fee or pay-by is kept for a league. *Not built.*

## The table

- Finished results only, as a tournament's table; signed out, only display names and ranks unless the league shows names and faces, and somebody who has left the league is not listed.
- Somebody away is grey at the foot. A player who left after playing stays in the table, on no list.
- A published director's score counts as that many frames to each side.
- The columns are the league's own values (frames won at home, lags won and so on), changed as a tournament's. A league's points are its table's, so its cross table has none.

## Entering a league

| You are | You see |
|---|---|
| Not in it | **Join this league**, where players may. You are in, or your name is down, as the entry settings say |
| Name down | "Your name is down. Whoever runs the league will let you in." and Withdraw |
| In it | **Confirm you are playing**, then "I am not playing" to take it back. On a team also "I am away for a while" and "I am back" |
| Withdrawn | Join this league again. When the team a returning player asked for is full, the page says so and the player is in the league with no team |
| Suspended | "Your place in this league has been suspended. Speak to whoever runs it." |

Names may be put down all season. Accounts only: a league takes no walk-ins, but for the placeholders an import makes (`leagues.md`).

**A player's screen,** for whoever runs it: Paid, the moves, Withdraw, Remove (asked). In a team league also Move to a team, Captain, **Away** (a switch, with no date) and **Suspend** (asked: they lose their team and their place until the suspension is lifted). A singles league has neither; the database refuses them.

## A league's nights

### The night strip

A square a night under the tiles, in date order, a skipped one dotted. It opens on tonight, else the next night; tonight runs to 06:00. A tap shows that night's matches; a second tap opens the night's card.

Over the matches is the tournament's switch (UV, 20 Dec: "Everything else should function in the same way as a tournament"): **Draw**, the whole season's cross table, who has played whom, with Order by points (the standings' own order) and a team's name opening its pop-up; **Rounds**, the chosen night's matches, with a line for each session where a side plays more than once; **Player**, the player or team in focus. The TV always shows the night's matches.

### Run the night

A tap on the space round the matches, where the matches are set in advance (`leagueRunCard`):

- **Make the schedule**, from the Format, Season dates and Tables cards. With no first night the rounds have no dates. Again replaces the whole schedule (asked).
- **Start all** on the chosen night.
- **Clear the schedule** (asked). A match already started keeps its record and leaves the schedule. While a match on it is finished the database refuses both, until that result is cleared.

### The night's card

The date and time (moves every match of the night not yet signed), the venue where the season has more than one, the tables, the night's own win condition and discipline, Start all, Add a match (home, and away or nobody for a bye), Remove night (asked; the matches already started stay, and it is refused when every one has started). An added match goes last, at the night's time, with no tables. A night left with no matches disappears. A night's own rules keep only what differs from the season's. Matches handed in or settled, or a team night under way, keep the rules they had, and the card says how many.

### A league match's card

As a tournament's, with these differences:

| | |
|---|---|
| Publish (singles matches only, as W/O) | The score is final: the match is finished with it and the table counts it. No captain signs. It is the same record as a tournament's (`private.tdc_can_override_match`) |
| W/O | A published score at the win condition to nothing, with the reason Walkover; the table counts its frames as walkovers. Undone, the match is back to just started |
| Clear result (asked) | The score off and every frame in the match deleted |
| A team night | Scored on its scorecard. The card starts it, opens it, and **Reset the match** (asked, more firmly when signed) deletes every frame, both lineups and the signatures, back to its lineups. The captains' links keep working |
| Remove from the schedule (asked) | A match not started, or a bye. To take off one made and not played, change who plays |
| Tables | Set by hand, and always shown on the match's box; several a match where the league says so. A table another match of the night has asks to swap. A league hands none out by itself: *Not built* |

### Dragging in a league

A place on another place swaps the two, asked only where a match is already started; one with frames played stops the swap. A match on another night's square moves it there, to the end; on a night with nothing it makes a new round. A signed match stays.

# The season formats

What a season's nights are (`TDCCompetitionDef.SEASON_FORMAT`, kept with the schedule settings):

| Format | What happens |
|---|---|
| **Fixtures set in advance** | "A league's nights", above |
| **Made on the night** | Run the night: tap off who is not here, then **Pair them**. Nobody meets somebody twice until they have met everybody here. With an odd number, whoever has played most tonight, then this season, sits out, and the page says who. Pair them again adds another round; Start all starts them |
| **Nights are tournaments** | Singles leagues only. **Make the night's draw** with those here makes a tournament of its own for the night |

Who is here is kept in this browser for the night, not in the database; a second phone starts with everybody here *(Claude's)*.

**A night's tournament** *(Claude's)* is named "<League> · Night n", is not public, and takes the league's rules with the night's own, its venues, and the format of the night before (single elimination the first time). Whoever makes it directs it, and those here are its confirmed players, changed from Run the night until play starts. It is run on its own tournament page, which leads back to the league. The league's page says each night's format, players and winner, and who finished where, with a link to the draw. It ties to the night by `tbl_competitions.night_stage_id`.

**Points for finishing places** are set on the Standings card, 0 to 100 each: 10, 7, 5, 3 and 1 for the rest to begin with. They are counted when the table is read, from the nights' draws, never stored (`private.tdc_tournament_places`):

- A night counts once its winner is known.
- A knockout: the final gives 1st and 2nd; a third-place match gives 3rd and 4th; without one both losing semi-finalists are 3rd. In a double elimination the loser of the losers' final is 3rd and of the round before 4th.
- A round robin or Swiss: the table's order, once every match is finished.
- Everybody else in the draw is "the rest".

The first time the format is chosen a column Place pts is added and ranked first. Place points, Nights played and Nights won can be used in any column.

# Team leagues

## A team league

A league of X vs X. Its teams are made on the Entries card by name (2 to 80 characters).

- Confirmed lists the teams with their players under them. The Entries card has the teams, then everybody on no team, then Add a team. The view switch is Entries · Individual · Team, and each table has its own columns.
- The Players card adds **Lineups**: how long before a match the lineups lock (none, 1 h, 2 h, 1 day, or a whole number of hours already kept), Frames in strict order, and **Who meets whom**, on its own screen: tap two cells to swap.

**A team's screen.** Its captains and whoever runs the league change it (`private.tdc_can_control_team`); anybody else signed in reads it.

| On it | |
|---|---|
| Picture, name | Kept at once |
| The players in order | Dragged: the first play, the rest are reserves, up to the season's Reserves. It is the team's own order; a night's lineup is still chosen on the scorecard (`leagues.md`) |
| Captain | A switch on each row |
| The cross | Off the team, still in the league |
| Adding | Those who asked to join first (Add, Decline), then those waiting for a team |
| Delete the team | Whoever runs the league (asked). Refused while it has any player, away or withdrawn included, or any match. The page offers it only to a team with no players; otherwise it says to move them first |

A player in the league on no team has **Ask to join** there, or Take back my request. Whoever runs the league can also move a player to a team from their own screen, past the team's limit.

# The old addresses, and a new league

- Every old tournament and league address is a small page that forwards with the id; with none it goes to the list. Notifications written by the database still carry old addresses and go through the forward.
- **A new league** (`/competition/?new=league`): its name's first Save makes the league and its first season together, for singles, players confirming themselves, the season named for the year, Visible to public. You are its director.
- An address with `&k=league` says "league" when the season is gone; any other asks `tdc_competition_kind`, which a stranger may call and which answers league, tournament or nothing.

# The list

`/competitions/` (`scripts/competitions.js`), Leagues and Tournaments in the menu.

- It shows **Championships**, then what you run or are in (**Yours**), then every event Visible to public (**Public**): an event card for each event at the top, a championship, a league or a tournament's series, its seasons or nights in its pop-up as event cards, or with one under it that one's summary (UV, 19 Dec; the Event card, `docs/design/in-place-editing.md` §2). A league or a series is Yours if anything under it is. Signed out, the public ones alone.
- A card's border is its status: grey not open yet or cancelled, yellow alive, green finished (`TDCParts.eventState`), from the liveliest under it. Nothing says it in words.
- What the choices leave is what the cards hold: a card shows if anything under it is left, its pop-up only that.
- **Choosing what shows:** a search (name, season, venue), and **the tree** (UV, 20 Dec), cards with no names: the five sports in one and the clubs in another beside it (a scrolling list, each club a row with its picture and name, every club an event in the list is held at), every option a card's button filled when chosen, a line down from each (UV: "one connector between each of the top cards and the event selection card") to Championships, Leagues and Tournaments, the three kinds of card at the top. One of each chosen, a tap on it again letting it go; choosing a sport or a club lets go of the kind (UV, 20 Dec). Leagues or Tournaments shows every one of that kind, a championship's too, each under its own league or series (UV: "show events, even if children of a championship"). *Why:* "show user all options in a neat way"; "easy access to all sports from one page". Racing stays with no events yet.
- **The choice is kept** in the browser and in the address, `?sport=&club=&show=` (UV: "Coming back … means we pre-fill the filter according to what was selected before"). The home page's Tournaments and Leagues pop-ups send the sport open and their kind (`parts/find.js`). A sport is its discipline's (`TDCMatchDef.sportOfDiscipline`; every discipline is one sport's).
- **Every status shows.** The racks and the switches for kind, singles or teams and New, Active or Finished were taken off (UV, 20 Dec).
- **Run a league** and **Run a tournament**, for anybody signed in.
- A league night's own tournament is left out *(Claude's)*.
- One read, `tdc_competitions_list`.

# The TV page

`/competition/tv/?c=<id>`, from the QR card's Open the TV page. It is the tournament page laid out for a screen and nothing scrolls: the event, the tiles, what to do and a QR down the side; the pool table with the players before play, then the draw fitted to it.

- It is always seen as a player, whoever is signed in, and writes nothing. It keeps its own choices, so a director's own page on the same laptop stays as it was.
- The only thing to tap is Active only (and in a league, another night). The site's bar hides itself, and a move, a tap or a key brings it back. The screen is kept awake; where the browser cannot, the page says so: tap it once, or set the TV not to sleep. `&tables=1` adds the tables.
- It updates as the page does. Signed out, as a TV usually is, that is live while a match is played.

| State | The QR says | It opens |
|---|---|---|
| Open, players enter themselves | Scan to enter | The tournament, with the three steps |
| Before play otherwise | Scan for the tournament | The tournament |
| Under way | Scan for your match | The scanner's own match; not signed in or not playing, the draw |
| Finished | Scan for the results | The tournament |
| A league | Scan for your matches | The scanner's matches tonight, with six steps for singles or teams |

**A league's** shows the night strip between the tiles and what to do, and the chosen night's matches in one to three columns, as large as fits; past that it scrolls by itself. It moves to the next night at 06:01.

**How it is made:** it loads the page's own scripts. `competition-tv-seed.js` sets the choices before `competition.js` runs, `competition.js` says after each draw what it drew (`tdc-competition-drawn`), and `competition-tv.js` with `competition-tv.css` lays it out.

## What the TV has to say

A message shows as a card over the foot of the table for three seconds, so nothing on the screen moves. A sign-in that has gone stays until somebody logs in. Trap: it is styled by its id, since every message rewrites its classes.

# My match

`/competition/my-match/?c=<id>`, where the TV's QR sends a player.

- **A tournament:** your open match opens at once, yours or your pair's. With none, the tournament's page; signed out or not in it, the draw on Rounds.
- **A league:** signed in only. Tonight's matches as rows, read again every 15 seconds; one not started yet is not a link. A singles match opens the match page, a team night its scorecard. Not in the league, the league's page.

# For the code

## Where things are in `competition.js`

| To change | Look at |
|---|---|
| A read, a write, live | `load`, `loadLeague`, `write`, `commit`, `leagueCommit`, `refresh`, `onLive`, `listen` |
| The banner's cards | `nameCard`, `seriesCard`, `whenCard`, `venueCard`, `whoCard`, `statusCard` (`statusTable`, `cancelBox`), `qrCard`, `codeCard`, `detailsCard` (`championshipRow`, `championshipCard`); a league's `seasonCard`, `datesCard`, `leagueStatusCard` (`readyBox`) |
| The tiles | `winCard`, `disciplineCard`, `formatCard`, `teamCard`; a league's `seasonFormatCard`, `leagueTeamSizeCard` |
| The players | `listPage`, `entryLine`, `quickButtons`, `placesMeter`, `entryRow`, `playerPage`, `teamPage`; a league's `leagueListPage`, `leaguePersonPage`, `leagueTeamPage` |
| The draw | `drawMatches`, `paintStates`, `packBracket`, `fitBracket`, `robinTable`, `runCard`, `ruleCard`, `dropOn`; a league's `layLeague`, `nightPage`, `leagueRunCard`, `leagueNightRunCard`, `leagueDropOn` |
| A match's card | `matchPage`, `leagueMatchPage`, `scoresCard`, `historyBars`, `framePage`, `lagPart` |
| Who may | `CAN_RUN` (the database says so), `RUNS` (and not seen as a player), `locked()` |

Settings keys a card keeps: Format `third_place`, `grand_final_reset`, `meetings`, `groups`, `through`, `knockout_top`, `knockout_format`, `de_finish`, `max_entries`, `progression`, `auto_start`; a season's schedule `format`, `meets`, `per_night`, `weekday`, `every`, `skipped`, `time`, `tables`, `tables_per_match`, `place_points` (checked by `private.tdc_schedule_problem`). The match rules are in `TDCMatchDef`, checked by `private.tdc_check_match_rules`. A rule kept as a value its card has no choice for is said as the card opens.

## The read

`tdc_competition_view(p_competition_id)` is one `jsonb`: `competition` (name, status, what Automatic would say, dates, picture, short code, venues, `settings`, `rules`, counts, `i_run_it`), `series`, `stages`, `officials`, `me`. Anyone signed in may read any event; signed out, a public one. Otherwise it answers null, for both "not there" and "not yours to see". A season is answered by `private.tdc_league_season_view` in the same shape, with `notes`, `schedule` and its nights as `stages`; a stranger gets no player ids and no address of the document, only `has_document`. Test 069 holds the exact list of what a stranger may read.

| Part | Read with | Changed with |
|---|---|---|
| Banner, tiles, settings | `tdc_competition_view`; `tbl_tournaments.rules` | `tdc_update_tournament` (the rules sent back whole, only the card's keys changed), `tdc_set_format_options`, `tdc_set_stage_auto_start`, `tdc_set_tournament_recurring`, `_venues`, `_tables`, `_picture`, `tdc_set_series_name`, `tdc_add_competition_role`, `tdc_remove_competition_role`, `tdc_set_competition_payments` |
| The series | `tdc_tournament_history` | `tdc_next_tournament`, `tdc_create_tournament`, `tdc_delete_tournament` |
| Players | `tdc_tournament_entrants` with buy-ins and connect requests; a player `tdc_tournament_follow`; signed out the poster's snapshot | `tdc_add_entrant`, `tdc_add_walk_in_entrants`, `tdc_set_entrant`, `tdc_set_rest_paid`, `tdc_remove_entrant`, `tdc_add_buy_in`, `tdc_ask_to_connect`, `tdc_cancel_connect`; a player's own `tdc_enter_tournament`, `tdc_withdraw_from_tournament` |
| The draw | `tdc_tournament_draw`, signed out `tdc_public_draw`; `tdc_round_rules`, `tdc_fixture_rules` | `tdc_generate_draw`, `tdc_shuffle_draw`, `tdc_make_knockout`, `tdc_clear_draw`, `tdc_reset_draw`, `tdc_add_fixture`, `tdc_remove_fixture`, `tdc_swap_fixture_player`, `tdc_move_through`, `tdc_set_round_rules`, `tdc_clear_round_rules`, `tdc_resolve_draw` (after every write by whoever runs it) |
| A match | | `tdc_create_fixture_match`, `tdc_set_match_override`, `tdc_approve_card`, `tdc_reject_card`, `tdc_clear_match_override`, `tdc_set_fixture`, `tdc_clear_fixture_result`, `tdc_update_match_settings`, `tdc_clear_match_lag`, `tdc_set_fixture_rules`, `tdc_set_fixture_table`, `tdc_record_frame` |
| Standings | Counted from the draw; `tbl_league_standing_columns`; a league's `tdc_league_standings`, signed out `tdc_public_league_standings` | The standing-column functions |
| A season | `tdc_league_season_entrants`, `_rosters`, `_readiness`, `tdc_league_draw`, `tdc_league_team_rosters`, `tdc_league_night_draws`, `tdc_standing_variables` | `tdc_update_league`, `tdc_update_league_season`, `tdc_set_league_season_status`, `_venues`, `_notes`, `_schedule`, `tdc_set_league_public_players`, `tdc_set_league_picture`, `_document`, `_show_rules`, `tdc_create_league_season`, `tdc_create_league_with_season` |
| Its players | `tdc_search_league_players` | `tdc_add_league_entrant`, `tdc_set_league_entrant`, `tdc_set_league_entrants_status`, `tdc_remove_league_entrant`; a player's own `tdc_league_show_interest`, `tdc_withdraw_league_entry`, `tdc_confirm_league_entry`, `tdc_unconfirm_league_entry`, `tdc_set_team_player_active` |
| Its teams | `tdc_team_join_requests`, `tdc_league_unplaced` | `tdc_create_team`, `tdc_update_team`, `tdc_set_team_order`, `tdc_team_set_captain`, `tdc_team_claim_player`, `tdc_team_release_player`, `tdc_decline_team_request`, `tdc_request_team`, `tdc_cancel_team_request`, `tdc_delete_team` |
| Its nights | the view's `stages`, `tdc_league_draw` | `tdc_make_league_schedule`, `tdc_clear_league_fixtures`, `tdc_start_league_night`, `tdc_set_league_night`, `tdc_set_league_night_rules`, `tdc_remove_league_night`, `tdc_add_league_fixture`, `tdc_set_league_fixture`, `tdc_remove_league_fixture`, `tdc_swap_league_fixture_sides`, `tdc_create_league_match`, `tdc_reset_league_match`, `tdc_pair_league_night`, `tdc_open_league_night_draw` |

Nothing is kept in the browser but how a visitor likes to look at it. A read taken after every write draws the whole page, so never patch what is shown. The page keeps each match by a key (`k`, `l`, `tp`, `gf`, `gr`, `r`, `g`, a league's `n<round>-<place>`) tied to its fixture.

## Checking it

The page checks are in `tools/page-check/pages/`, against the local copy (`tests.md`, "A page against the local copy"). Run only those the change drives:

| Check | Covers |
|---|---|
| `competition`, `competition-full`, `competition-missing` | Empty, filled, and not there |
| `competition-run`, `competition-formats` | Every write from a blank page; each format played through |
| `competition-locked`, `competition-locked-match` | What somebody who does not run it may open |
| `competition-entries`, `competition-season-name`, `competition-moved-on` | The Entries card; the season's name; a changed result |
| `competition-live`, `competition-live-all` | The sign-in gone; every change shown live |
| `competition-league`, `competition-nights`, `competition-teams`, `competition-on-the-night`, `competition-night-tournaments` | A season, its nights, its teams and the other two formats |
| `competition-prize` | The fee in cash or credits, the prize money, the count |
| `competition-share`, `competition-tv`, `competition-tv-league`, `competition-tv-live` (the TV ones at `--widths 1778`) | Share and the TV page |
| `competition-championship` | Add to Championship on Details: greyed for a player, both screens for the site owner, nothing saved |
| `competitions`, `competition-my-match`, `leagues-forward` | The list, My match, the old addresses |

# Not built

- **A tournament:** Swiss from this page (it is shown, and nothing here runs it); a timed match with frames set stopping at them on the match page (the players end it); seeds; inserting a round; captains claiming players and asking to join a team; a clock on a race, best of or fixed frames; setting the venue it belongs to; a picture of the bracket to save or share; the draw full screen, with zoom and text size.
- **A league:** a maximum, a fee and pay-by; Away until a date; Away and Suspend in a singles league; tables handed out as matches finish; removing a tournament night from the league's page; a switch for whether a night counts in the table (`counts_to_table` is kept, on for every night); tournament nights for teams; the night's bracket drawn inside the league's page.
