# Players

The profile, how its numbers are counted, the star and the rating, Compare, following and the feed, searching for a person, how a person is drawn, and asking to be a coach or an official. Accounts, walk-ins, the merge and short links are in `foundations.md`.

## What's true now

- A profile is `/players/?p=<id>`, for signed-in people only; a visitor is asked to sign in and brought back. `/players/?me` is your own. `/players/` alone is the search, the feed and who you follow.
- Somebody else's opens on **Compare**, beside you. **Profile** is the other tab. Your own has no tabs.
- On Compare every graph is drawn once with both players on it: the left one green, the right one cream (UV, 18 Dec). No graph is split into halves.
- The page goes: the hero with the rating on its right, four numbers, the buttons, the star, Where you stand, then a switch of six sections, all built.
- A tap on almost any drawing opens its hint card (UV, 19 Dec; below).
- Every number is counted in the browser from finished frames of finished matches. Nothing is stored. Matches in any other state are listed but not counted.
- Doubles are listed, never counted. A social team match's frames count.
- On a team night, the match is won or lost by the team; the frames are the player's own.
- **The star** has five spokes: Win %, W | Own Brk, Lags Won, B&F | Own Brk, W | Opp Brk. Each is measured against a standard UV set, never against other players: it shows where their own game needs work.
- The filled shape is what they have done. The dotted line is the same, steadied by starting frames played exactly at the standard, so five good frames do not look like a champion.
- Yours is green; anybody else's is cream. (On the match page both are green.)
- **The rating** is one number out of 10 from the dotted line. A new player is 4.58.
- **The league star** counts one league's frames alone, with no starting frames, against the same standards, with the league's average in yellow.
- A director's published score counts towards Win % where a singles match has no frames.
- You change your own picture and names where they show on your profile. The private side is the Account card.
- **Following** is one tap, one way and private: nobody can see who follows whom, and nobody is told.
- **The feed** shows matches being played and results of the people you follow, live while the page is open.
- **One search finds a person everywhere:** two letters or more, exact first, and close spellings only when nothing is exact.
- One part, `TDCParts.person`, draws a person on every page.
- Anybody may ask to be a coach or an official. The site's owner answers. It gives no powers yet.

**Not built:** Challenge, More on somebody else's profile, following an event from its page, a doubles record, honours. The canvas "Player profile: the stats upgrade" (18 Dec) is built whole except Beyond pool; its shot time and extensions are not recorded, so Time at the table has neither.

## The profile page

`src/players/index.html`, `scripts/player.js`, `scripts/player-graphs.js` (`TDCPlayerGraphs`: the hero's line, Where you stand, Rating over time, the year), `scripts/player-stats.js` (`TDCPlayerStats`: every drawing past those), `scripts/parts/hint.js` (`TDCHint`, the hint card), `stylesheets/player.css` (after `league.css`). `tdc_player_profile` reads the player; `tdc_player_events` their tournaments and places; `tdc_player_field` where everybody stands and the field's middle frame length; `tdc_player_opponents` the star's counts of everybody they have met (migration `20261218170000`). The four are read together.

### The hero

- The picture is as tall as the display name and full name together. The tick at its lower right means their ID is verified.
- **The rating** is on the right: the number, how it moved in the last 30 days ("▲ 0.18 in 30 days", "level for 30 days") and that month's line. The rating on each day is counted from every frame up to that day (`ratingSeries`).
- **Four numbers** under it: frames won–lost, matches won–lost, events (league seasons and tournaments played), titles. On Compare each tile has two lines, the left player's green above the right player's.
- **A tile opens its list** in a card (UV, 18 Dec), newest first under a heading a month, a row a line and a grey line, each opening its match or competition:
  - **Frames:** a match a row, its frames as small squares in order (won in the colour, lost grey, a yellow edge where they broke), their frames won–lost at the end. Over it: won, lost, in how many matches.
  - **Matches:** a row a match, W, L or D in a square, the score at the end.
  - **Events:** Tournaments with the place (1st to 4th), then Leagues with that season's matches won–lost. **Titles:** the tournaments won.
  - Every row is what the tile counts. On Compare a switch over the list chooses whose, the page's player first (*Claude's*).
- A name too long for its place shrinks until its longest word fits, and wraps between words, never inside one (`fitName`, `sizePic`).
- A tap on the empty space, or on somebody else's names, opens **Details:** full name, nationality, what they play most, teams (with a C for captain, but not in a singles league), ID verified or not, member since. A team there opens its league.

**Your own is changed where it stands:**

| Tap | Opens |
|---|---|
| The picture | The picture card (`TDCCard.picture`): cropped and shrunk on the phone, kept on Save |
| The names | Personal details on the Account card: the picture, display name, first name, surname, nationality (optional) |
| The tick | The Account card's ID |
| More | The Account card (`foundations.md`, "The Account card"); `&account=<screen>` opens it from a link |

- The earlier record is found by your confirmed email. If you and the walk-in are both in one competition the join is refused, in the merge's words: "These two records are both entered in the same competition. Please ask an owner or admin to resolve this." A plainer message is FA33 (`STATUS.md`).
- The picture and the names are outlined once as the page opens, to show they can be tapped.
- **An earlier record:** a pill under your hero asks one thing at a time, a director's question first. "Is this you?" with the walk-in's name and tournament: Yes or Not me. Or "We found your earlier record": Link it. Either joins the two records on the server (`tdc_answer_connect`, `tdc_claim_my_walk_in`) and the page opens again, because your player id is then the walk-in's.

### The large picture

A tap on somebody's photo shows it large, so players can recognise each other. Any tap, key or scroll closes it. With no photo it does not open: initials help nobody recognise anyone.

### The buttons and the tabs

| Button | What |
|---|---|
| Challenge | Not built: a tap says so |
| Follow | "Follow" below. Not on your own |
| Share | The phone's share sheet, or copies the link. A player's short link needs a first name and surname; without it the long address is shared, and your own page says "Your short link needs your full first name and surname. Tap your name to add them." |
| More | Your own: the Account card. Anybody else's: not built |

A deleted player's profile (`renderDeleted`) reads "Deleted player" with its matches and nothing else: no picture, names, numbers or tabs. They are in no search; the owner finds them on `/staff/players/` (`foundations.md`, "Deleting an account").

A control that is not built is marked `data-unbuilt`. Compare opens first; `&tab=profile` keeps Profile.

### The parts, top to bottom

On Profile they are the page's player alone; on Compare the same drawings carry both.

| Part | What |
|---|---|
| The star | Below |
| **Where you stand** | A row a spoke: a track from 0 to 100%, the field's spread as a grey line, its middle half a grey block, the middle player yellow, the standard a grey mark, the player a dot, and on the right "top N%" among the players with 20 chances or more on that spoke. With fewer than 5 such players there is no yellow mark; with fewer than 2 the right says the player's own rate |
| **The section switch** | Overview, Break, Pressure, Opponents, Events, Game (`TDCParts.stops`), each a section of its own. `&s=events` keeps a section |

**Overview**

| Part | What |
|---|---|
| **Rating over time** | The rating after each day played, a line a player, every other calendar year a band, a tournament a ring and a title a trophy, the peak named, the rating now at the end. Dashed: where a new player starts |
| **Form** | Below |
| **Streak** | Below |
| **The year** | Every night of the last 26 weeks, Monday at the top: filled if they won the night's frames, grey if they lost, outlined if level. On Compare each square is split, left player on the left |
| **Moments** | Six tiles: break & finishes (how many, the latest), golden breaks, titles, the best run of frames won, the biggest comeback (from 2 or more frames down, in a match won, not a team night) and the biggest win |
| **Streaks** | The last 120 frames in a strip, oldest on the left: won above the line, lost below. Marked: the best run of frames won, the worst of frames lost, the run they are on |
| **About** | Compare only, one table |

**Break**

| Part | What |
|---|---|
| **Break split** | Three lines, 0 to 100%: frames won on their own break, on the opponent's, lags won. Yellow the field's middle player (5 or more), grey the standard; alone, a line from the field to them. Under it the break's edge, own less opponent's, theirs and the field's |
| **How the break goes** | The table with a break on it, then a bar of their own breaks with how it went recorded: in, dry, scratch, foul; a table of each share and the frames won after it. A league scorecard records no outcome, so it fills from singles and live matches |

**Pressure** (the race drawn is the race to a number they play most; on Compare, the two play most)

| Part | What |
|---|---|
| **Win from here** | A square every score of that race: the share of their matches won from it, the colour as strong as the share. Hill-hill outlined. Under it hill-hill and "from 2 or more down": won of played. Only singles races played out frame by frame (a director's score has no order). Races past 9 are not drawn |
| **Scorelines** | A bar each way that race can finish: wins above the line, the closest in the middle, losses below |
| **Through the match** | The share of frames won by their number in the match, drawn where 5 frames were played at it; their average dashed. Singles only: a team night's frame number is the night's |

**Opponents**

| Part | What |
|---|---|
| **Rivals** | The 6 people they have played most frames against, lost to the left, won to the right, "won–lost". Nemesis: the lowest share won under half, 6 frames or more; favourite: the highest over half. A row opens head to head: that player's Compare with this one on the left (with you, on your own) |
| **Beating better players** | Each opponent of 3 frames or more a dot, their rating now across, the share won up, the size their frames. The dashed curve is what the two ratings expect; above it in their colour, below grey. Under it the frames won more than expected |

**Events**

| Part | What |
|---|---|
| **Leagues** | Each league a banner: its shield, the league, the team with its hexagon, Captain or Player, season and venues, the league star. Green edge while it plays, grey while away. Sanctioned leagues first, with their trophy, then the newest. Opens the league's Standings. A key says grey is the standard and yellow the league's average |
| **Form** | Their last 10 finished matches, newest on the right (UV, 19 Dec: "Let form show matches rather than frames"): won in their colour, lost grey, drawn outlined; a team night is the team's result. A tap shows the match in a hint card, its frames as squares |
| **Streak** | Frames won since the last one lost, over every counted frame. 0 when the latest was lost |
| **Tournaments** | The last 18 with a place, a column each, oldest on the left, filled as far as they went: played, last 16, QF, SF, final, won (place 1, 2, 3–4, 5–8, 9–16). A title full in their colour with a trophy over it, the rest paler |
| **League nights** | The last 12 finished team nights, a column each: their frames won in their colour, lost grey, under it the team's hexagon filled when the team won. Then a tile each place they played from in their side's order, the frames won from it |
| **Matches** | Three a page, with All, Leagues, Tournaments and Singles. On Compare, the page's player's alone |

- No team, hexagon or role shows in a singles league, where everybody is captain of a team of one, or where a team is named as its only player. *The second is Claude's (`teamOfOne`): it stands in for what the rules should say.*
- A match row: "vs Dan", the competition, the date, the venues, and the score once a frame is in. Doubles: "with Bob vs Carol & Dan". The name takes the state's colour.
- *Claude's:* Singles means social matches that are not doubles, so a social team match is there too. A doubles match is only under All.

**Game**

| Part | What |
|---|---|
| **Games and formats** | A bar each game they play: frames won, as solid as their frames are many (200 full), the standard a grey line. Then matches won by the race's length: to 3 or less, 4–6, 7 or more |
| **Where they play** | The 6 clubs where they played most, a row each: frames there and the share won; the one played most filled ("home"). A league with several venues names no one club, so its nights are left out. Then their frames won at home and away on team nights |
| **Time at the table** | Frames scored live in 3-minute steps, each bar its frames with those won in their colour; their middle length dashed, the field's yellow. Under it the share won of their quicker half and their slower; three tiles: frames timed, the middle length, frames won after 22:00 (to 04:00, the phone's clock). A frame's time is both players': nothing says who plays slowly |

*Claude's, for UV to correct:* an opponent's rating is the one they have now, not on the day; the ratings expect a frame won 73% of the time one rating point up (`TDCPlayerStats.expect`); the places' rows and "home" as above.

### A tap on a drawing

Almost every mark answers a tap with a hint card over it (`in-place-editing.md` §2, "Hint card"): what it is, each player's numbers in their colour, and the matches involved as rows that open them. The drawings name the matches; the page draws the rows (`TDCPlayerGraphs.look`).

| Drawing | The card |
|---|---|
| The star | A label: what the spoke counts, each player's rate, out of how many, steadied, and the standard |
| Where you stand, Break split | A row: the same, with the field's middle half and middle player |
| Rating over time | The day nearest the finger, ringed: the rating after it, how the day moved it, its frames, its tournaments and matches |
| Form, the year, Streaks | A match; a night's frames and matches; a frame and its match |
| Moments | The matches (or the titles) the tile counts |
| Pressure | A score: the matches won from it, and them; a scoreline: its matches; a frame number: the share won |
| Opponents | A dot: the opponent's rating, frames won against what was expected, the matches. Rivals' rows stay links to head to head |
| Events, Game | A tournament and its place; a league night; a game, a race length, a club, a frame length |

*Claude's:* the hero's 30-day line, the tiles (they open their lists) and the place tiles have no card.

### The Compare tab

Two cards at the top, yours on the left (green) and theirs on the right (cream), each with its picture, name and rating. Below them every part is drawn once with both players on it (UV, 18 Dec), each in their card's colour.

- One star for both: you green and filled with green dots, them a cream line with cream dots. Under each label: yours | theirs.
- Where you stand: two dots a row, two "top" lines on the right. Rating over time: two lines. Form: two rows of squares. One Streak row ("–" for a player with no frames). The year: each night split. Moments: two values a tile.
- The sections past Overview the same: two dots, lines, bars or numbers in their colours. Win from here splits each square; Rivals is the opponents both have played; Streaks and League nights are a strip each; Tournaments' columns are each player's in their colour.
- **A league you both have a team in is one card with one star** and three numbers under each label: yours | theirs | the league's. It comes first; the leagues only one of you plays follow, each saying whose it is.

### Compare any two players

- **Tap the left card** and search for anybody with an account to put them there; the two already shown are left out. Once it is not you, a **Me** row brings you back. The right card's picture opens that player's profile.
- The address keeps the pair (`&vs=<id>`), so a reload or a shared link opens it.
- Only Compare changes; the hero and Profile stay the page's player. *Claude's:* the left side stays green whoever it is.

### Fourth pass

How a match row and a score are written. The score is "9 : 16", the player whose profile it is first. Won: their number green, the other grey. Lost: both grey. Drawn: both cream.

## How it counts

- **Only complete matches count, and only their complete frames.** *Claude's choice:* a match still being played, or a league night not signed, adds nothing. An abandoned match never does.
- **A walkover** is left out of the star and the rating, but counts in a score, Form and the streak. *Claude's.*
- **A lag won** is a frame they broke, out of the frames where who broke is known. Counted out of all frames, every frame with no breaker recorded would pull it down.
- The league scorecard records who broke and who won, not how the break went. So no spoke uses the break's result. A reverse break & finish counts only as a win.
- Two people on opposite sides of a doubles match have not met.

### Every state, counted or not

`tdc_player_profile` lists every match the player is in, with its state:

- A singles match from when it is made.
- A team night once they are in their team's squad. **It reads the squad, never the order**, which is secret until both sides lock: otherwise a profile would tell an opponent who is playing.

### A director's score counts

- Every score on a profile is the director's where there is one (`private.tdc_match_score`).
- A **published** one on a finished singles match **with no frames** counts as that many frames won and lost, towards Win % only, since nobody knows who broke. So a tournament scored on the draw still moves the rating. The winner's frames come last, so a streak ends on the result.
- *Not counted, Claude's:* a score not yet published, one "Moved through on the draw", doubles, team nights, and a match that has frames, whose frames count even if the director's score overrules them.

### The functions

Security definer, signed in, read only. The page never reads `tbl_players` itself.

| Function | Gives |
|---|---|
| `tdc_player_profile(player)` | `player` (names, picture, since, verified yes or no), `matches` (every state, score, competition, venues, partner, season), `frames` (their own finished ones: won, broke, result, break, opponent), `teams` (every season, its rules and pictures) |
| `tdc_league_star_average(season)` | The league's average for each spoke |
| `tdc_head_to_head(player)` | You against them, only frames on opposite sides. Nothing calls it |
| `tdc_player_field()` | Every player's rate on each spoke, sorted, for Where you stand: counted as the star counts, from finished non-doubles frames and published scores, a player on a spoke once they have 20 chances there (`min`). Rates only, never who. *Claude's:* the whole platform, not one club, until there are enough players at each |
| `tdc_player_events(player)` | Their tournaments, newest first: name, last match's day, and their place (1 to 4) from `private.tdc_tournament_places` |

## The star

### The player star

`TDCStar` (`scripts/player-star.js`, `stylesheets/player-star.css`) holds the standards, the counting (`count`) and the drawing (`draw`) for every page. UV tries new numbers on `/sandbox/star/`; a number changed in `player-star.js` changes every star and every rating. The idea: `docs/design/player-star.md`.

Clockwise from the top (`LEAGUE_SPOKES`):

| Spoke | Counted as | Standard | Starting frames |
|---|---|---|---|
| Win % | Frames won of frames played | 53% | 25 |
| W \| Own Brk | Frames won of those they broke | 54% | 15 |
| Lags Won | Frames they broke of those where who broke is known | 50% | 60 |
| B&F \| Own Brk | Break & finishes and golden breaks of the frames they broke | 7% | 40 |
| W \| Opp Brk | Frames won of those the opponent broke | 47% | 15 |

- **Why these numbers** (UV, 19 Dec): read from the real field, 169 players with 20 or more breaks. Each standard is the field's middle, so a new player starts as a typical one, not above most players with frames. Each starting frames is where a player's own record weighs as much as the standard: few on the break spokes, where players truly differ, many on Lags Won, which over a season is mostly luck.
- **Steadied rate** (the dotted line) = (successes + starting frames × standard) ÷ (chances + starting frames). 5 out of 5 moves it a little; 100 frames move it a lot.
- **The scale:** 0% at the centre, the standard on the grey ring halfway out, 100% at the edge.
- It is fainter with few frames, solid from 100. A cream one keeps its outline at full strength: faded, it would be taken for the grey standard.
- A spoke with no chances sits on the standard, greyed, "no data".
- Under each label, what they have done, then the steadied figure, smaller and grey.
- It covers all time. It is on the profile, Compare, the match page, and the person cards of a tournament or league. The home page shows the rating without the star.
- *Claude's:* golden breaks count towards B&F; lags won sits between the two own-break spokes, with W | Opp Brk last.

### The player's rating

    rating = 10 × √( average of the five steadied rates squared )

| Player | Rating |
|---|---|
| No frames, or exactly on every standard | 4.58 |
| 100% on every spoke | 10.00 |

- Two decimals. Worked out each time (`TDCStar.rating`), never stored.
- The spokes count equally, at their real rates, so UV's standards decide where a standard player lands.
- It is not the star's area: that depends on which spokes are neighbours, so reordering them would change everybody's rating.
- It shows on the profile, Compare, the match page (with how the match moved it), the person cards (not for a walk-in), and the home page's Players, where those you follow are in rating order.

### The league star

On each league in a profile and on Compare, nowhere else. A team's star is drawn in the tournament page's Player view (`competition.md`, "Player"), not on a team's card (`leagues.md`, "Every team's star on its card").

- Their frames in that league alone. **No starting frames:** the league is where you feel the heat, while starting frames protect the profile.
- The grey pentagon is UV's standards, the same for every league. In a team league Win %'s is 50, because a league's average win rate always is.
- Yellow is the league's average. *Claude's:* everybody's frames pooled, so a player with more frames weighs more; doubles and walkovers are left out. Not drawn until the league has frames.
- How solid it is: their own finished matches out of the matches their team is scheduled to play, byes left out (with no schedule, frames out of 100). A night they sat out makes it fainter.
- Under each label: theirs | the league's.

## Following and the feed

### Follow

**One way, private, one tap, no approval.** Another tap stops. No follower lists, no counts, no notification. Private can be opened later; once people have seen who follows whom it cannot be taken back.

- The button is a person with a plus, then a green tick.
- `tbl_player_follows` has no grants: nothing reads it directly. `tdc_i_follow` answers only for whoever asks, and `tdc_set_follow` is the one write. Saying what is already so is not an error.
- A walk-in can be followed; their followers move with them. The merge carries both directions and never leaves somebody following themselves. You cannot follow yourself.
- **Who you follow** is listed on `/players/`, a green tick beside each. A tap on it stops at once, with no question: "You no longer follow Shadow."
- `tdc_my_follows_frames` gives everybody's frames in one answer, for their ratings.
- **A club** is followed from its page; signed out, a tap asks for a sign-in. **An event** is followed by its series, so every season and edition after it too (`tdc_set_follow_event`, `tdc_set_follow_club`; `tbl_series_follows`, `tbl_venue_follows`). Not built: the event's button, and clubs' and events' news on the home page.
- **Settled for when their news is built:** an event's goes in with the people you follow; a club's goes on its card in the clubs list, only for clubs you follow. Every frame moves a card to the newest end.

### The feed

On `/players/` once you follow somebody (`tdc_my_feed`). Being played first, then results, newest first, ten at a time with Show more. A row opens the match.

| Row | Reads |
|---|---|
| A singles match | "Shadow vs Thabo", the score, Playing with its race or Finished with its date, the competition |
| A league night | One row, once its frames are made: the two teams, the team score, and "Shadow playing" or "Shadow played" |
| Two people you follow in one match | One row |
| Left out | Not started. *Claude's:* abandoned |

- **It reads Finished as soon as the score is in:** complete, submitted, a race or best of won, or every frame of a night decided. A result still waiting for a second captain reads Finished here; the match page says more.
- Live while open, through `tbl_matches`. Hidden, it lets go of the connection. A match that starts meanwhile is not heard until the page is shown again.
- It shows nothing a signed-in player could not see on those profiles, and nobody can read another person's feed.

## Finding and showing a person

### One search on the whole site

One rule, `private.tdc_find_players`: two letters or more. First, whoever has what was typed anywhere in their display name, first name, surname, or both together. Only if nobody does, whoever is close, closest first.

**Close** (`private.tdc_name_closeness`), word by word: the same word; one beginning the other (Jo, John); a letter out, two in a word of seven or more; or sounding the same (Mohamed, Muhammad). Long words weigh more. Two names of three letters or fewer, a letter apart (Sam, Pam), are two names.

| Function | Looks through | Used by |
|---|---|---|
| `tdc_search_referees` | Everybody with an account, you too | `TDCParts.findPeople`: every page's search for a person |
| `tdc_search_opponents` | The same but you | The profile's search and Compare |
| `tdc_search_league_players` | Accounts, each with where they stand in the season | A league's lists |
| `tdc_search_entrants` | Everybody, for whoever runs the tournament | No page |
| `tdc_search_players` | By account or not, and player type | The staff page |

- The closeness is worked out only among the people the caller looks through, so a walk-in's own name never hides the accounts close to it.
- On the page: `TDCParts.search` for a field's results, `TDCParts.addBox` for the box round it. No page writes its own. A list already on the page (clubs, countries, your venues) uses `TDCParts.matching`: the same rule without the sounds-alike.
- A demo looks for near spellings only in its own copy, and adds the site's own answer.

### The player search

`/players/`, Players in the menu. Each result opens that player's profile. Everybody with an account but you, 20 at most. Walk-ins are not found: "Nobody by that name. Only players with an account can be found."

### A person's picture and name

`TDCParts` (`parts/common.js`) draws a person on every page; the look is in `design.css`, "A person". A page sets the size and the layout, never the colour, weight or shadow, except on a card filled with a colour, where green initials could not be read.

| Call | Gives |
|---|---|
| `person(pic, name, sub, { href, cls })` | The picture, the name and the line under it; a link when given an address |
| `face(path, name, { cls, lazy })` | The round picture; green initials with none, or when it will not load |
| `names(name, sub)` | The name and the line alone |
| `under(p, ...words)` | That line: the full name, its surname lighter, then the page's words. Nothing when the full name is the display name |
| `readNames(ids)` | Full names the page's read did not bring. Signed in only |

- **A visitor is never shown a full name.**
- The full name is in every list and card, not in tables, the draw or the profile menu. Small tiles and the event banner show the display name alone.
- Where a row is cut short, words that matter (Reserve, Away, waiting) come before the full name; a role comes after it.
- Something else in a picture's place (a plus, a match's number) takes `.mg-face`. The profile's hero and the match stage lay themselves out and use `face`.

## Coaches and officials

- **Asking:** Coaching and Officials on the home page, a button a role (`tdc_ask_for_role`). The site's owner is told. Asking again while it waits tells nobody twice; after a no it can be asked again.
- **Answering:** `/staff/officials/`, for The Dive Club's owner alone: waiting, approved, declined. A row opens who it is, their profile, Approve and Decline (`tdc_role_requests`, `tdc_decide_role`). An answer can be changed, and the player is told each time ("You are approved as a coach", "You are no longer approved…").
- **It gives no powers**, and who is approved shows on the owner's page alone for now. An event's directors and referees are `tbl_competition_roles`.
- One table, `tbl_role_requests`, a row a player and role, carried by the merge.
