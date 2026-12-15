# theDiveClub — status, the detail

**The detail behind `docs/STATUS.md`.** A STATUS row marked **†** has its steps here, under the same section and id: what to do, what you should see, what is still to decide, and the facts needed to do it. Read only the item you are on.

- When an item is done it comes out of both files. How a thing works, and why, is in `docs/systems/`.
- ***Claude's*** marks a choice UV has not ruled on. The smaller ones on a thing built in November are listed with its entry in `docs/decisions/2026-11.md`.
- What is on the live site and what needs deploying first: STATUS's header.

---

## 0. The direction to launch

**P1 · First landing and polish**
- Whatever T finds.
- The home page's search description still says "pool lounge in Lonehill, Fourways, Johannesburg. Opening soon." Confirm the words with UV (the club is C5, The Gantry).
- Still to do on the home page: HP1.

**P2 · Public pages**
- To make: about, contact, hours and location; a player guide or FAQ (`docs/BACKLOG.md` §5). The footer already links to `/about/` and `/contact/`.
- **What a stranger may see, page by page, is UV's to decide.** Open signed out today: a tournament or league that is Visible to public (a league's nights show, who plays whom asks for a sign-in; its director chooses whether names and faces show), Leagues and Tournaments, a club's page, the shop's products. A match asks for a sign-in.

**P4 · Payments** (`docs/systems/payments.md`; the plan, `docs/design/payments.md`)
- Live at The Dive Club: credits bought online by card, Instant EFT and Apple Pay; an entry, a buy-in and a shop order paid in one step, topped up when short; refunds to credits, and at once when a tournament is cancelled.
- Every payment buys credits at a club, and a thing is paid only from that balance. That is The Dive Club's way; other clubs take money directly (PM12).
- Left of the design, one stage a chat, its questions (§13) asked first: the payments received on the event (Stage 3; the player's history is built), the till (4), other clubs (5, now PM12), the agreement and terms (6, held), clubs connecting themselves (7), league fees (8, needs §5's answer).
- Splitting a table between players is not in the design (`docs/BACKLOG.md` §2).

**P5 · Shop inventory**
- What is held, what comes in and goes out, managed from the owner's and staff's tools, for each club.
- To settle in the design: what stock counts mean for an order, and where it meets the owner's finance tracker (`docs/BACKLOG.md` §2 item 7). Comes after P4.

**D1 · One profile, an environment per sport**
- UV: one profile that links to a separate environment for each sport, pool being the first.
- The sport tree it hangs on (Sport > Discipline > Format) is settled: `docs/design/competitions.md` §1.1. The player's and the club's pages were built without it, and it may reshape them.

**D4 · Points and tiers** (`docs/design/points-and-tiers.md`, `docs/systems/points.md`)
- Settled: points reward using the site and show skill and long-term use; a verified ID is one bonus, not a gate; never credits; social games count once per opponent a week.
- **The tuning page** (Staff › Points, owner only, changes no match): write a formula, tap data points into it, Copy for Claude. UV's first formula, how complete a profile is, is in it. Not tried on a phone: does a tap keep the keyboard up? *Claude's:* Name, Level and For above the box, and the box's size.
- **For UV:** what the venue multiplier multiplies (§10 q9), the tier and hall of fame decisions (§10a), the title ladder's open questions (§6a).
- **Next:** UV's further formulas, each with a scenario; then presets A to D; then a migration for saved weight sets and the owner's read of real matches.

**D6 · The player star** (`docs/systems/players.md`, `docs/design/player-star.md`)
- Five spokes against UV's standards, on every profile and on Compare. The league card's has its own five, UV's standards as the grey pentagon and the league's average in yellow. Look at that one on a phone: it was never seen on one.
- **Four defaults to confirm** (*Claude's*): walkovers left out, golden breaks counted as break and finishes, a scratch not counted as "in", break and finishes counted where the rules had them off.
- **League nights record no break result**, so Break in stays empty for them. Should the team scorecard ask for it?

**D5 · Profile customisation** (`docs/design/profile-customisation.md`)
- Wanted: dominant hand, chosen pictures and avatars, traits or superpowers for a sport, pointing at real data so they enrich a match's story.
- **For UV:** the questions in its §8. League nights record no frame time or break result, so stories can't cover them until that is decided; points need it too. Touches D1 and D4.

---

## 1. Waiting on UV

### Set up, answer or send

**4ep · The Redirect URLs, then the sign-in card** (`docs/systems/foundations.md`, "The sign-in card")
1. Supabase › Authentication › URL Configuration › Redirect URLs: `https://thediveclub.org/**` and `http://localhost:8080/**` should be there. Add what is missing.
2. Signed out, on a phone and a computer: the bar's profile icon, and a league's Sign in. The card rises over the page. Log in with your password (the page reloads signed in), then with Google.
3. Sign up and Forgot password inside the card; the TV's QR under Log In.
4. Open My Matches signed out: the card over it. Close it: "You're not signed in · Log In".
- Never tried: signing in through it for real, Google, the emails. *Claude's:* the card's width, the line after closing, a new tab still going to the login page.

**4s · The clubs' hours and details**
- On the club's page, signed in as its owner or admin: a day of the hours, a detail, the picture, the + after the tables.
- Still to give: Billiard Café (Rivonia)'s hours; The Dive Club's hours, tables, phone, WhatsApp, email, map link, socials and description, and whether its area reads "Lonehill, Fourways".

**R1 · Rivonia 8MTL, "8-Ball Mainstream" on the site**
The league is live with 12 teams and its nights imported from CueScore. The data set, its README and the scripts are in `private-data/rivonia-8mtl-2026-27/` (names and emails: never committed). **Never run its first `import.sql` again**: it finds the league and teams by their old names and would make new ones.

For UV:
- **RACK IT UP 14 – 11 Streetwise Combo (25 Nov):** was `import-2026-11-25-rackitup.sql` run? It resets the night scored on the site and puts in CueScore's, with Jason Govender in Manoj Ramjith's place, and stops if the night has changed since 27 Nov. Claude checks it after. The other three nights of 25 Nov are in and checked.
- **Cheeky Tiger's two postponed nights:** was `import-postponed-2026-11.sql` run? (21 – 4 against BSC Travelers, 22 – 3 against RACK IT UP.) CueScore marks no lag on the Travelers' frame 11 (Chris Pandazis 0 – 1 Pat Carolin), so it goes in with none: confirm, or say who lagged. Should the two keep 21 and 28 Oct, or take the nights they were played (18 and 11 Nov)?
- **Cheeky Tiger v Break and Blaze (18 Nov)** had 5 frames scored on the site, by whom unknown.
- **Details to get:** Miyelani Sombhani (The Ultimates) and Nolwazi November (The Underdogs), both in as names with no email; one more player's email is incomplete. An email put on their record links them when they sign up.
- **Ask the league director:** each team's captain (needed before a night is run on the site); which players are unpaid (to be suspended); the one player in the players file whose team is not in the results; and the dates. Every night moved a week for 4 Nov's public holiday, which put round 7 on 25 Nov (Scotch Doubles), round 9 on 16 Dec (festive break) and round 12 on 3 Feb (Annual Singles).
- **Bryanston SC's Google Maps listing:** Claude adds it as a club in a migration. BSC Travelers' 11 home nights are there and carry a note until then.
- **Knights' home nights have no tables:** the league director sets them.
- **Visible to public** stays off until the players are told. Look at the season, its nights, the standings and a scorecard first.
- **To decide:** what happens when a player signs up with another email than the league has; whether a league night should have a publish step (today it is both signatures and no more).

**4fj · Old tournament matches that are on no draw** (`docs/systems/tournaments.md`, "Matches off the draw")
1. Run `supabase/scripts/loose-tournament-matches.sql` in the SQL editor on production. It only reads.
2. Send Claude the rows, saying which belong to which draw (`by_director` true is a strong sign it was a draw match). Claude writes the migration that links them.
3. To try after: take a match off a draw. It is under Off the draw on Run the draw's card, with Put back and Delete. Delete asks, and is refused once a frame was played.

### New since 12 Dec

**PN3 · The shared elements**
1. **An event's colour:** the menu, an event's banner and its poster: open, ready and running yellow; finished green; not open yet or cancelled grey.
2. **A club's page,** Leagues and Tournaments: the same cards as Leagues and Tournaments, without the club.
3. **An order,** your own (Account › Credits and orders) and staff's (Orders): the whole heading, a bar at the top; pull it down, tap it or tap off the card to close. Titles (owner): the same.
4. **"Confirm you are playing",** yellow: the menu's leagues, the event cards, the line at the top of Leagues and Tournaments, the button on the league's page.
5. **A match in a list:** My Matches has the opponent's picture, a tap on it opens their profile; the same on a profile's matches, the Players page's feed and tonight's matches on a league. "vs" and 3 : 1 there, in the menu and on the home page's cards.
6. **Find a player,** on Players and the staff page: flat rows, as in every pop-up.
7. **People in the staff lists,** picture and full name: Top-ups, Orders, Verifications, Coaches and officials.
8. **Dates:** the same match reads the same in the menu and on My Matches ("Thu 19:00"); "Today 19:00" in credits and orders; in words on Verifications; in full on Details and the poster.
9. **How long ago:** Orders and Top-ups in the notifications' words ("An hour ago").
10. **Money:** "R100" on Add credits, as everywhere else.
11. **The cross that takes something away:** red in the menu's Notifications and on a picked club, as in every list.
12. **Headings inside a pop-up card:** grey in the display face: Account, Add credits, the home page's Players, Tournaments and Leagues, an event's cards.

**SR1 · Search, and connecting a walk-in** (`docs/systems/players.md`, "One search on the whole site")
1. On a tournament, tap a walk-in whose account is spelt differently: the account should be listed.
2. Tap it: they are asked at once and stay under the search with their picture. The cross takes it back. Once they accept on their own phone, the search goes within a few seconds.
3. A misspelt name on the staff page, New Match, Affiliate Clubs and Leagues and Tournaments: close matches are offered.
4. Tap a name in Confirmed: the pop-up opens on them, Back goes to the list.

**HP1 · The home page**
1. Five moving sports, one under the other, each with its name in grey, then the footer. Lines as sharp as a card's edge. The bar hides as you scroll down.
2. Tap one: it fills the screen, clear of the Dynamic Island, the game playing on, its name gone. Turn the phone: it fills the new shape. Tap again: back in its row.
3. The pool table's cards: in baulk New 1 : 1 Match, New Team Match, Run a Tournament, Run a League, each opening its pop-up with Demo over Create. In the upper half the clubs, scrolling (a tap opens the club's pop-up). In the lower half whom you follow, one line each, the newest coming to the top. At the far end Players, Tournaments, Leagues, Coaching and Officials.
4. The menu › your banner › Personal details: names and nationality keep on Save.
- **Not built:** where the far end's four go; following an event (the database and a club's Follow button exist; the event's button needs a place from UV), then what counts as news, its cards and the live signals; the other sports' cards.
- Your player QR shows nowhere on the site now.
- **Where it is going (not designed):** the Leagues and Tournaments page goes in time. Events belong to clubs and people, and a club's or a player's profile is the way to them: find one, see its events, open one.

### Money and the shop

**PM8 · Pay in one step, on your iPhone** (`docs/systems/payments.md`, "Paying for a tournament")
1. As admin@: a tournament at The Dive Club, Visible to public off, entry fee your balance + 5, Pay on the site on, Save.
2. On the iPhone as yourself: join the list. A yellow **Pay R5** says the rest comes from your credits. Apple Pay and more, Pay R5: it lands, the entry reads "Paid", your balance is 0.
3. As admin@: **Refund to credits** on your entry (asked first). Your phone is told what came back.
4. The entry now offers to be paid from credits. Pay it, then cancel the tournament: a warning first, then a second notice.
5. The shop's **Pay R…** needs a cart bigger than the balance: try it when somebody short of credits orders at the bar.

**PM10 · Uncancel, then cancel** (`docs/systems/notifications.md`, "A tournament cancelled, and back on")
1. As admin@, Test Payments (cancelled now), the status badge: **Uncancel this tournament**, asked first. It reads Open for entries, those on its list are told it is back on, and those refunded that they can pay again; admin@ is told nothing.
2. The badge again: **Cancel this tournament**. Type something else: "The name did not match, so nothing was cancelled." Then its name: the badge reads Cancelled, admin@ is told what went back, and your phone its refund or "You were on its list."
3. Claude reads the notices and the ledger on production.

**4dg · Buying credits at the bar** (`docs/systems/foundations.md`, "Buying credits")
1. The profile menu shows your credits with ⊕ Add: slide to an amount, Checkout, Get my code. A code and a QR, Waiting for payment.
2. The staff phone's camera on the QR opens the request: Cash or Card, Confirm. Within 4 seconds the first phone reads Paid.
3. A waiting request is under Account › Credits and orders with Show code. Staff can't confirm their own. The owner changes pricing on the Add credits card (R1 each, 10 to 1,000 in tens, no discounts).

**4ds · The shop, as a customer** (`docs/systems/foundations.md`, "The shop")
1. Categories as cards; a tap gives its products from the foot of the screen; a product gives its card: − n +, Add to cart. The list, the category and the cart bar show the count. Tap it again: Update cart, and at 0, Remove from cart. A category of one product opens straight to it.
2. Switch a product off as the owner: it is struck through in carts.
- *Claude's:* a category's picture is its first product's; the full-width first card on a phone when the count is odd.

**4dt · Taom Chalk in 3D** (Pool accessories)
1. The chalk turns very slowly; a touch stops it for good; drag turns it, pinch zooms. Its light and shadow follow the page's. With Less motion on it never turns.
2. Give the product its photo on the shop, as the owner: the category's card shows it.
- *Claude's:* the lamp's brightness, the room's grey and the exposure (`LIGHT` in `shop.js`); the shadow (`--shop-model-*`); the viewer's own hand that shows it can be turned. Never seen in Safari.

**4dl · Ordering**
1. A coffee and some merch, View cart, Pay with credits or At the club, Place order.
2. The order card: the number large (a letter for the day, A = Monday, then the day's count), a QR, where it stands, the lines, where to collect.
3. Cancel order (asked first): credits back. Too few credits: "You need … more credits", with Add credits. It is also under Account › Credits and orders.

**4dm · The bar** (`docs/design/shop.md`, Stage 4)
1. Order a coffee on the other phone: within 5 seconds it is under New, flashing, with a chime (tap the staff page once first: browsers allow sound only after a tap).
2. Start, then Ready: the customer is told it is ready to collect.
3. Point the staff phone at the order's QR: its card. Mark collected (paid at the club: Cash or Card first).
4. Back one step; Cancel order (credits back, the player told); your own order can't be handed over by you.
- Uncollected orders are dealt with by a nightly job nobody has watched run.

### Tournaments

**4gn · A tournament run by its status** (`docs/systems/tournaments.md`, "Tournament status")
1. Its badge › Automatic: Open for entries while there is no draw. No draw is made by itself.
2. Run the draw › Shuffle and fill: **Ready to start**; everybody sees the draw, and players can no longer put themselves down (you still can). Confirm somebody now: they take the first open place.
3. Start the first round: **Running**, and each player is told their match is ready. Drag a player: refused, the draw is locked. Run the draw offers Clear to start.
4. To start a round before players may score, set Ready to start by hand first: their match page says scores open once it is running, and nobody is told until you set Automatic or Running.
5. After the final is published: **Finished**, every card locked until you change the status.
- A tournament set to Open by hand (on 10 Dec: Weekly Comp, Development Comp and Women's Weekly) offers no Start and lets no player score until it is Automatic, Ready to start or Running.

**4gf, 4dv · A test tournament from start to finish** (`docs/systems/competition.md`)
1. Leagues and Tournaments › Run a tournament: the name's Save makes it. Tap each part of the banner and each tile, change it, Save, open it again: kept.
2. Entries: add by search, paste walk-ins, tick Paid on one.
3. The draw: fill it, start, score a match (a draft as you type), Publish: the winner moves on. A walkover and its undo. A round's own win condition; one match's own. Drag a player to another place.
4. Under way: the standings; tap a player and everything not theirs fades; the switch above turns the table into the players in columns. The Tables card: set "1-4" (it needs a club); drag a match onto one.
5. Matches start on their own, off (Format card): a result moves the winner on and the next match waits for Start.
6. The Season name card: Recurring on, then Make the next one: the same rules, clubs, officials and picture, an empty start, nobody in it; History on either lists the other, with winner and runner-up.
7. As a player on another phone, signed in and out: the same page, locked. An old link still opens it.
8. Delete it as the site owner (Status card).

**4es · A director's score, wherever a match is shown** (`docs/systems/tournaments.md`, same name)
- Publish 3–5 on the draw. The match page, each player's list and profile, and a follower's feed all read it, and the ratings move. One score typed is a draft and counts nowhere.
- *Claude's, to confirm:* sanctioned tournaments count too; a match with frames keeps its frames on the star.

**4fp · The bye left in round 2**
- When a player was confirmed into a bye's empty place, the bye's player stayed in round 2 as well. `private.tdc_follow_entrants` ends the bye and calls `tdc_cascade_draw`, whose fault (an away place never emptied) was fixed on 8 Dec by migration `20261208141616`.
- To prove it: confirm a player into a bye on a test draw and look at round 2, both on the top and the bottom half of a match.
- Annual Scotch Doubles' draw has three teams in rounds 1 and 2 at once, from before. Leave it, or have Claude put it right?

**PC3 · A tournament's cards as a player** (`docs/systems/competition.md`, "Who sees what")
1. On your own tournament: Status card › See it as a player.
2. Tap the name, the date, the clubs, the co-ordinators, the tiles, the places, a round's name and a match: each card says only the people running it can change it, nothing moves, there is no Save. A started match's card shows the score with no arrows, and Open the match page in yellow.
3. The same switch brings you back. Then the same signed out, on a public one. Say how a locked control feels under a finger.

**4gi · The TV page** (`docs/systems/competition.md`, "The TV page")
1. A tournament's QR card › Open the TV page. On the TV itself, sign in at thediveclub.org/tv.
2. Before play: the players on the table, and how to enter.
3. Started: the draw as large as fits, and how to find your match. Scan it as a player in a match (it opens), and signed out (the draw opens).
4. Score a frame on a phone: the TV follows.
5. Active only, at the draw's top right. A 32-player double elimination fits at very small text, and this is the way to read it.
- **Left out of the old page, say if wanted:** the clock counting to the next update; the cue ball beside whoever breaks; "Draft draw" under the name.

**PC15 · Sharing the QR card** (`docs/systems/competition.md`, "The TV page")
1. Share on the QR card: the share sheet opens at once with a picture (the event's picture, name, date, clubs, co-ordinators, status, tiles, the QR) and a message ending in the short link. If it says "tap Share again", say so.
2. Send it to yourself in WhatsApp and scan the code from the chat. If the picture arrives without its message, paste it (the card says it is copied) and say so.
3. On a computer it downloads and copies the message.

**4do, 4dj, 4dp, 4dr, 4o · The old poster page**
- `/tournaments/poster/?t=<id>` still works, but the short links and QRs open the tournament page, and nothing links to it. Its settings (entrants and draw on or off) have no place on the new page.
- **For UV:** does it go, or get a link and a home for its settings? If it stays, look at it signed out and as a player: the banner's facts, Confirmed and Interested with pictures, How it is played, Round by round, the draw, a tap on a player to their profile.

### Leagues and team nights

**SC11 · A team night's scorecard** (`docs/systems/leagues.md`, the captain's scorecard)
1. Each frame: the lag's switch (L), the win's under it (W, with the special wins as stops beyond the win). Tap a picture and the win's switch follows; move the switch and the picture follows; its middle clears.
2. H1 and A1 beside the pictures. The banner is the competition page's.
3. Head to head and By session one team at a time, the names and Won staying put as you scroll sideways.
4. Lock the lineup at the end of the card; Sign in the signatures at the end of the result. Nothing is fixed at the foot unless the card is saying something.
5. The shared picture in the light theme.
- How the switches feel under a finger is yours to say.

**4cq, 4ap, 4cp, 4cw · Setting a lineup** (`docs/systems/leagues.md`)
1. As a captain, before either side locks: your team's table says it is yours to set, and is filled in already: your best-ranked player where the night's last frame is played, the next in the frame before. The rest are reserves, away players greyed at the foot.
2. Move players with the arrows or by the handle (on a phone hold, then drag); a quick swipe still scrolls the page. The pill changes a table between Scorecard (who plays which frame) and Stats.
3. Nothing is sent until Lock. Both captains see the other's order only once both are in.
4. As a player who is not captain: both tables, nothing to change. The night is in their profile menu before any lineup is set, unless they are away. As somebody not in the match: both tables on Stats.

**4by, 4bk, 4bs, 4bu, 4bx · The scorecard as a player, live and signed**
1. Live, as a player: your own frames with their switches; your frame in Now and next can be entered too, others are greyed.
2. Under way, Now and Next: put a lag in and the frame glides up into Under way; put a result in and it fades out and the rest move up.
3. Sessions fold; one with a frame under way stays open, and a finished one folds itself. Say if a phone shows any of it cramped.
4. Signed by both: every session a plain table, always open, your own frames above.

**4bv, 4dx · Two phones that disagree** (`docs/systems/leagues.md`, "Discrepancies")
1. Set the lag on your frame; have the other side move it. Your phone shows their value and a blue tick, and "Changed by" them under the frame. Tap the tick: the line goes on every phone. Tap your own end instead: yours is back and their phone has the tick.
2. While it is open the frame glows blue in both tables. Your captain and the league director see your tick too.
3. Sign with a tick showing: it signs, and your side's ticks go. A change after both have signed gives each captain a tick.

**00000000000, 0000000000 · Signing for both sides, and undoing a change**
1. As Owner@TDC on a night with both lineups locked: a button for each team. Sign one: "Owner@TDC · league director". Sign the other: the card locks.
2. Change a frame: the badge and the match read Re-opened, the frame turns blue, and the list under the signatures names it as Frame · Change · Was · Now.
3. Change it back: both signatures stand, nobody signs again, the card locks. Claude checks the rows.

**4dc, 4db · Sharing a night's scoresheet**
1. Share, at the signatures: on a phone the share sheet with a JPEG of about 1 MB and a message of four lines (the teams, the league and season, the discipline, the date); on a computer it downloads. If the page says the picture is ready, tap again.
2. The picture: the teams either side of the score, a row a frame as the paper, session totals, Total, both signatures. Check the team and league pictures appear, a long team name, and the message as WhatsApp's caption.

**0a3 · An empty seat, a reserve, and signing**
1. Set the season's lineup cutoff to none first, or both sides lock empty.
2. A reserve needs somebody beyond the players a side: add one more to a team.
3. Leave one position empty; put a reserve into one of its frames; the same reserve again in that session is refused; a regular in the empty seat is refused.
4. Sign: the seats still empty become walkovers.

**4df · A singles league** (`docs/systems/leagues.md`, "Singles leagues")
1. Run a league, team size 1 vs 1. Add three players, make the schedule, start a match and score it on the match page; its banner names the league.
2. Standings count it at once; the other player agrees, or it stands after the dispute window.
- **Open gap:** a match made while the league was still in teams keeps its team match, which the match page refuses: take it off and start again.
- *Claude's, to correct:* DECISIONS 19 Nov, the three singles entries.

### Matches

**M4, 0b, 4ex, 4fz, M2, 00000000000000000 · The new match page** (`docs/systems/matches.md`, "The new stage")
1. A social match on two phones: the lag (None is between the players), a break (a tap on the chosen one clears it; the other phone shows it at once), a plain win, a break and finish, the scores. Tap two or three frames quickly: all are saved, in order.
2. Slide to undo. The history: tap a block and the frame's card opens.
3. Submit. The other player agrees, or with no approval wanted it settles at once.
4. Open it as a third account: it follows, and nothing can be scored. Score from both at once: "Someone else has scored".
5. Turn the phone; nothing under the notch or the home bar, in Safari and in the installed app.
6. How to score: it walks through once on your first live match, and again from the menu.
7. The finished match: frames locked, Timing and Stats open. A tap on a player opens their profile.
8. A tournament match: a director taps a frame in its card's history. A director's rule change reaches a match under way; a disputed card keeps its rules.
- **For UV:** `--timeline-line` (`variables.css`) is used by nothing but the palette editor. Should it go?

**0000 · A match with a referee**
1. New Match against a second account, a third as Referee, Start.
2. As the referee: you can score, the settings are greyed, and the match is in My Matches as "A v B" with a Referee tag. Record frame 1.
3. As a player, change frame 1: refused, it was last set by the referee. Take the referee off: it can be changed. Claude checks the rows.

### Players, the profile menu and accounts

**4d, 4bw, 4er, 4et, 4w, 4y · A player's page** (`docs/systems/players.md`)
1. Somebody else's: it opens on Compare, you on the left; the pictures and names stay at the top as you scroll. Tap your card: search for anybody to take your half; Me brings you back.
2. Profile: the rating on the picture (5.34 is exactly UV's standards), Form, the stat boxes, the star, leagues and tournaments, matches a page at a time. Only finished matches count. Tap the picture: it grows; any tap puts it back.
3. Follow: a green tick, kept after a reload. On Players they are under Following: tap the tick and they go, with no question. Your own page has no Follow.
4. Nothing overlaps: a one-word name, a name too long for its half, "16 : 9" beside a team.
- Challenge, Home venue and Trophies say "not built yet". **For UV: everything in the design is on the page; say what goes.**
- *Claude's:* a walk-in can be followed; only players with an account are found by the search.

**4z · The feed** (Players, above Following)
1. Follow somebody with a match on: it is there; scored on another phone, the score follows. Finished, it moves down to the results.
2. A league night is one row once both lineups are in, "<name> playing". More than ten: Show more.
- A match that starts while the page is open appears when you come back to it.
- *Claude's:* abandoned matches left out; ten rows; a league night's picture being the team of the player you follow.

**4bz, 4az, 4u, 4x, 000000000000000000 · The profile menu** (`docs/ui.md`, "The profile menu")
1. Tap your picture: your banner (a tap opens your account, the player icon your profile), your credits, then Matches, Leagues and Tournaments, each row a tap from opening, All › to the full list.
2. As a captain with a night started and no lineup in: **Set your lineup, Needs you**. Lock it and Needs you goes. Withdraw from a tournament and it leaves.
3. After a match: **Played recently** and **Play most often**; a green tick by those you follow. A teammate on a league night is never listed.
4. Moon and sun; less motion. Both are kept after a reload.
- To judge: how much of Matches shows on a phone with five people in each list (three is the easy change). *Claude's:* a walkover not counting; a match counting from its first finished frame.

**4ac, 4ax · An event's short link** (`docs/design/short-links.md`)
1. As anybody who runs it, change the code: Taken or Available as you type, its own Save. The old link says Link not found.
2. As a second league director: the same. A player never sees it.
3. Share signed out, on a real phone; the broken-link page offline.

**4eq · Where you're signed in** (`docs/systems/foundations.md`, "The device manager")
1. A phone, a computer and a TV (by QR) all signed in: the list names all three, the TV as signed in by QR.
2. Sign out the computer, then load any page there: it is signed out. Sign out everywhere else.
3. Log out signs out only the device you are on.

**00b, 2, A5 · The walk-in merge** (`docs/systems/foundations.md`, the merge)
1. As Owner@TDC on the staff page, add a walk-in, and play a match or two as them.
2. Link it to a spare account that is in a lineup: the account's player record becomes the walk-in's, which **cannot be undone**.
3. Afterwards: the lineup, the frames, the notification settings and who follows them are all still there. Claude checks the rows.
- The database tests cover it (`028_merge_players`, `143_merge_players_competitions`); no real one has been looked at since the merge was changed.

**4aa · The title ladder** (`docs/systems/points.md`, "The title ladder")
1. Staff › Titles as admin@ (your personal account is refused): 377 draft titles in 64 groups, steps down the side; scroll both ways and the steps and group names stay.
2. Add a title, a second in the same cell, change one's step, delete one; rename and delete a group.
- **Only Planet, Galaxy and Universe and the two ends, Quark and Space Emperor, are where UV put them.** Every other step is Claude's placeholder.
- *Claude's:* the optional note; a name unique only in its group; new groups going last, with no way to reorder them.

### Clubs

**4cb, 4cc, 4cd · A club's page** (`docs/systems/foundations.md`, "Venues")
1. Affiliate Clubs, signed in and out: one card each, Open now or not; type "rivon".
2. A club, signed out: open until or opens at, the icons for Maps, Call, WhatsApp and Email, its website and socials. Who runs it shows the owner; signed in, the staff too. Hours past midnight still read Open after it.
3. As its owner or admin: tap the picture, the names, About, an icon, a day, a note: each opens its card and keeps on Save.
- The site owner may edit every club, but can't list one as played at unless they run it. *Claude's:* the list in DECISIONS 17 Nov.

**4ca, 4t · Choosing an event's clubs**
1. Venues on an event's banner, as The Dive Club's owner: typing finds only a club you own or run. A player with none is told so.
2. 8-Ball Mainstream keeps Billiard Café (Rivonia) on its list when you save. A new season starts with the last one's clubs.
3. Claude checks on production (read only) that Rick owns both Billiard Cafés.
- **For UV** (*Claude's* reading): the staff pages still offer clubs where you are only staff.

**4dq, 4v · A club wherever it is shown**
- Its small picture before its name, or a pin where it has none: an event's banner and card, a match, a profile's rows, the clubs' search, your credits and orders, the shop's Collect line. A tap opens its page, signed out too. An event with no club says nothing.

### The app, the TV and the look

**4as, 4ay, 4cs · Getting the app** (`docs/systems/foundations.md`, "Getting the app")
1. On an iPhone in Safari: the strip on the home page only; its cross hides it until you come back. Menu › Get the app is always there. How: the drawn Safari steps.
2. In Chrome on an iPhone, `/install/` says only Safari installs it: Copy the link, paste it into Safari.
3. On Android in Chrome the strip says Install and opens the phone's own dialog. From an Instagram link: "Open this in your browser".
4. Added and opened from the home screen: no strip; signed in, it asks once about notifications. On a computer: nothing.
5. Claude checks your rows in `tbl_player_devices`.
- **To decide** (*Claude's*): the strip's look and words; whether Android's written steps hide while Install shows; the line about deleting an icon added from Chrome.

**4bh, 4bl · The installed app, used as usual** (`docs/ui.md`, "The installed app after the keyboard")
1. Quit it fully, open it, sign out and in so the keyboard comes up, then open other pages: the loading blur reaches the foot, the footer is at the foot, nothing is cut off.
2. If it still reloads by itself while you scroll: connect the iPhone to the Mac, Safari › Develop › the app, and watch the console. A `[Viewport]` line is our keyboard guard; nothing there points at iOS reloading the page for memory.
3. A long team name stays on one line and runs sideways.

**4cj · Pull down to reload** (`docs/ui.md`)
1. At the top of any page, pull down: the dots open out in the space above. Pull further and let go: it reloads. Let go short: nothing.
2. Not when scrolled down, swiping sideways, typing, or on the draw (a pull there pans it). Try a scorecard, the match page and the draw.
- *Claude's:* how far it must be pulled.

**4eo · Signing a TV in** (`docs/systems/foundations.md`, "Signing in a TV with a phone")
1. The TV's login page, signed out: a QR and a code, new every 60 seconds. Scan it: "Allow this device?" Allow: the TV is signed in within 3 seconds.
2. Type the code at thediveclub.org/tv instead; Cancel; scan, wait over a minute, then Allow ("run out").
- *Claude's:* 60 seconds a code, stops after 30 minutes unscanned, no QR while signing up.

**4em · Scan a code** (`docs/systems/foundations.md`, "The QR scanner")
1. The installed app, signed in as staff: menu › Scan a code, a top-up and an order: each opens in the app, still signed in.
2. A code from anywhere else: it says it isn't a Dive Club link. Refuse the camera once: it says how to allow it. Close with the scanner open: the camera light goes off.
3. An Android phone too. *Claude's:* the staff pages keep a Scan of their own; the back camera.

**4ee · A wallpaper** (`docs/systems/foundations.md`, "Wallpapers")
1. `/sandbox/wallpaper/edit/`, signed in: add pictures (from a phone too), try how they are shown, how they change and the four colours; Save.
2. On the TV open its link (`thediveclub.org/W-…`): the table fills the screen with your pictures in the middle. The bar goes after 4 seconds and is back at a key or the mouse. With no pictures it shows the club's logo.

**4b · The dive** (`docs/systems/dots.md` §9a)
1. A slow page: the wordmark in the middle, the diver falling into the portal, the next straight after. A fast page: she does not move. No page's screen should go before its content is drawn, or sit there.
2. Less motion on: the same screen, the diver alone; while something saves, the nav's icon dives.
- To judge: the sizes; the screen fading before she lands; that she stops dead in the logo pose when loading ends.

**4gg, PC12 · The dots on what you tapped** (`docs/systems/dots.md`)
1. Paid on four players quickly: each tick shows at once with its own dots, every save lands.
2. A button that saves, the bell, a cross, a search, a switch's knob, the Status card's spot: dots on it while it waits. Nothing on what asks nothing.
3. Less motion on: no dots; the tapped thing breathes and the nav's diver dives.
4. `/sandbox/animations/`: untick any animation you don't want, Copy the list for Claude.
- To judge: the dots over a filled button's middle, in its words' colour; the pool balls drawn at twice their size; pool picked three times as often as the rest.

**PC11, 4bm, PC14 · The pool tables**
- A finished match, a team night's card, a club, a poster, the TV page, the wallpaper, both themes: one table everywhere, thin lines, round grey holes, balls with trails and hard shadows.
- It stops after two minutes untouched and starts again at a touch (never on the TV page or the wallpaper); stops when the page is off the screen, another app or another window, and goes on from where it was; is still with Less motion on.
- The balls play with UV's own values (`/sandbox/table/` tunes them again; `P` in `pool-sim.js`).

**PC16, 4bt · The light**
- No card round a page. Shadows glide with no standing still and jumping; a card that stands still does not shimmer at its shadow's edge; the menu's words and the payment logos hold still. The nav bar, menus, pop-up cards and the hard shadow round the screen's edge move with the light. A pop-up's title is whole.

**4a · The light theme**
- Profile menu › sun: the logo, the nav's diver and the loading screen turn to the light files; moon: back.
- Android Chrome: the browser's bar turns cream at once. The iPhone's installed app, closed fully and opened again: the clock and battery should be dark on cream (never confirmed that iOS honours it).
- `/install/`: the drawn iPhone is in light mode through every step.

**M3 · The battery measures** (`docs/ui.md`, "The light")
- A page left alone for 30 seconds: the light stops drifting; a tap and it goes on.
- An Android phone at 20% or less, unplugged, or with data saver on: the light holds and less motion shows as on; plug in and it is back.
- Switch apps and back on a league, a scorecard and a draw: live scores still follow.
- To judge (*Claude's*): 20% as "low"; the match page keeping its live connection while hidden.

**4ab · The neumorphism page** (`/sandbox/neumorph/`)
- A sign-in form in the site's colours, wired to nothing; the look itself is locked by UV and the site has moved on from it.
- *Claude's* choices on it, for UV if the page is kept: the light's band round the screen and its speed, the words on its controls, Email rather than the picture's username, the tagline.

---

## 1a. From the 23 Oct audit

**B1 · Privacy policy and terms**
- Drafted: `/termsofservice.html`, `/privacypolicy.html`, `/refunds/`, `/delivery/`, drawn by `_includes/policy/doc.html`, each page's words in its own front matter. The company's details and both addresses are in `_includes/policy/details.html` and nowhere else.
- **A person has to check them.** The clauses for the café, custom work and art are Claude's wording. The Terms say "Everything we offer is listed in our Shop", and Studio services and Art are no longer in it.
- **What they promise and the site does not do yet:** deleting your own account (UV: built before they count); a parent's or guardian's consent by email; a player's own "hide my photo" (a director's names-and-faces switch exists); refund requests logged in the owner's tools with reminders.
- **UV:** register the Information Officer with the Information Regulator; Linda to file the CoR21.1.
- Keeping pictures of ID documents is planned (`docs/BACKLOG.md` §3 item 8), and the privacy policy allows for it.

**B7 · `notify-card`**
- It trusts the page: check that the event it is told about exists, and ignore repeats within a few minutes.
- It answers only somebody in the match, its maker or its referee. When a director or venue staff who isn't playing moves or deletes a match, nobody is told, while the page says both players have been. Let it accept whoever `private.tdc_can_change_match` or `tdc_can_delete_match` allows, or stop the page saying so.

---

## 2. In progress

**Wallpapers** (`docs/systems/foundations.md`, "Wallpapers"). For UV: whether it moves onto the main site (the short link's path changes in a new migration); whether the TV picks up a saved change without being reopened; whether the mouse pointer hides with the bar, and the TV's screen is kept awake.

**The install tutorial** (`docs/systems/foundations.md`, "The install tutorial"). To try in Safari on the iPhone: `/install/`, watch a loop, tap a step; Compact, then Safari's ⋯ › Share: the block stays in view above the sheet. Next, each from UV's screenshots: drawings for iPhone Chrome, Android Chrome's Install dialog and the in-app browser.

---

## 3. Next up

**PM11 · A service charge on every online payment**
- At The Dive Club first, before other clubs. Open: the amount, and whether UV's fee is part of it.
- **How it is added is reopened:** iKhokha's and PayFast's terms both forbid a charge on top for paying through them. So it is put to UV as part of the one price shown, the same online or in cash. The lawyer confirms the wording.
- It touches the top-up (the charge kept apart from the credits), PayFast's form, the amount checks of the notice and the late check, the R5 minimum (then on the total), Checkout and the payment card (the charge and the total before Pay), the receipt, and the Terms and Refunds pages.
- PayFast's fees, without VAT (its price page, 12 Dec): card, Apple, Google and Samsung Pay and Zapper 3.2% + R2; SnapScan and Scan to Pay 3.5% + R2; Instant EFT 2%, R2 at least; R8.70 a payout to the bank; R2 a refund.

**PM12 · Other clubs take money directly** (`docs/design/payments.md` §0)
- The pieces: a payment in rand with no credits behind it; the PayFast parts of the payments function, the payment card and the accounts card put behind one shape that iKhokha fits too; the club's settings menu (what it takes money for, its account, a policy on each); who is owed a refund.
- **Waits on UV:** what clubs may take money for first; whose iKhokha account it is tried on (it has no test mode). Its documentation and terms are read. The agreement's draft waits until this can be shown.

**PM5 · PayFast's live transaction history**
- `GET https://api.payfast.co.za/transactions/history` answers a bare 403 on live before it reads the request: a made-up merchant gets the same, while live `/ping` and the sandbox's history work. So it is not our signing. Another merchant reported the same in December with no fix.
- **UV, when ready:** look in the live dashboard for API access or allowed IPs, then ask PayFast to turn the history call on for the merchant ID, and whether callers must be whitelisted (Supabase's edge functions have no fixed address).
- **Waiting on it:** UV's R10 of 11 Dec, 09:40 (PayFast 348150077, top-up JEDG) never landed, and the 48 hours in which the late check would have found it are over. Landing it needs a small change once the history works. **Never add its credits by hand**, or Land adds them again.

**TP4 · Unlocking a finished match's card for its players**
- Ruled: Unlock is the card's Send back, offered on a published match too; the winner stays in the next round until the new result is in, and the next round changes only if the winner does.
- Today Send back unlocks a result the players' card published. It does not unlock a score the director typed and published (`tdc_reject_card` does not touch its published time), and publishing it the other way leaves the next round's started match with the old winner.
- Not known: whether a sent-back result takes its winner out of the next round at the page's next `tdc_resolve_draw` (`tdc_fixture_outcome` gives no winner while a match is not published). The ruling says it must not.

**RD1 · One model for every competition**
- The design: `docs/design/competitions.md`. The functions, area by area: `docs/design/competitions-functions.md`. The audit (A1 to A34) and the steps with their gates: the claude.ai artifact "Competitions Redesign Plan". Opus.
- **Where it stands:** every read and write of ours uses the new tables. Triggers copy each write back into the old tables (`private.tdc_mirror_back_*`), which a few functions still read: a singles season's entrants and teams, and the walk-in merge.
- **Left:** today's function names and shapes replaced by the new ones (§10), the create functions making version 4 rules (`TDCMatchDef`, `DEFAULT_RULES`, `tests.rules()`) and checking a rotation table's size against the players a side; a match's sides, side size and play made required; the lineup tables renamed; the standings' entry columns given variables of their own; then the old tables, the copy backs and the pairs' player rows go.
- **Held meanwhile (UV):** no new league or tournament feature into the old model, only fixes for real nights. Rows marked **After RD1** in STATUS §4.
- **Traps:** nothing real is deleted by the move (UV). Never take the CLI's suggestion to `migration repair` a version as reverted: the next push would try to apply it again. Before a big step: a fresh backup, and `tools/competitions-move/rehearse.py` on it (`docs/systems/tests.md`).

**The cue ball sticks to a ball and circles it**
- A contact takes only part of the speed into the other ball, and the rolling step then sets the spin back to the speed, so the lost speed is handed back along the circle. That is Claude's reading of the code (the ball-to-ball loop in `pool-sim.js`), not proved. Measured: many sticks at ball–ball 0.35, none at 0.04. UV's value is now 0.1, with less swerve.
- If it is still seen: ball–ball nearer 0.04, or a fix in the contact (a resting contact's spin into the other ball taken away with its speed).

**0m · The match page when a player is taken out of it**
- Taking a match off the draw leaves the match itself untouched, so the page never hears. A shuffle deletes unplayed matches, which it ignores on purpose.
- Needs: a migration that marks a match taken off the draw on its own row, and **UV to say where each person goes**: the player taken out (the draw?), and the opponent who stays (their new match?).

---

## 4. Wanted, not built

**Clubs on a competition**
- Settled and built in the database: an owner or admin ties a competition to their club when it is made, fixed from then on, no exception for UV; a match can name a club of its own, and its scorecard shows it.
- Missing: no page asks for the owning club (so nearly every competition has none, which is the open tier; picking one gives that club's staff rights there), and nothing fills it in for a club's directors. A whole night's club can be changed where a season has more than one; a single match's can't.
- Where an event is played has its picker, which gives no rights.

**Close a tournament to specific players**
- Probably a fourth `entry_mode` with a table of who may enter, not a separate switch. A closed one may still want a public page that says "members only".

**`player_facing` on `TDCMatchDef`**
- It would let the pages agree which settings players see. It would not replace `private.tdc_poster_rules`, which runs in the database and decides what strangers can read, so it keeps its own list. The fix for the two drifting apart is a check that they agree. Two jobs, not one.

**The league on a TV, step 2**
- UV: fine to leave for a second step. Today the TV shows team v team with the score and its state. Possibly too: the my-match page going straight to the match when there is only one (`docs/systems/competition.md`, "The TV page").

**4rd, 4fd · Swiss**
- Built in the database and drawn; a tournament can't be given it. When it comes back, run a night of 6 to 9 players: round 1 is the top half against the bottom half, an odd player out has a bye counted as a win; Pair the next round after each; Rounds, and top players into a knockout (`docs/systems/tournaments.md`, "Swiss").

---

## 5. Decisions needed from UV

**A match started after its lineup cutoff**
- Example: a night set for 19:30 with an 8-hour cutoff (11:30), started at 22:25. Opening the card locks both sides "by cutoff" with nothing in, and nobody can set a lineup.
- Should starting it refuse, warn, or not apply the cutoff until the director moves it? And should Make the schedule refuse a first night already in the past?

**In a league that confirms on payment, may a player confirm themselves?**
- The Paid tick confirms them. `tdc_confirm_league_entry` also lets any player in the league say "I'm playing" before paying, and the page offers the button. UV's rule ("not confirmed until the LD says so, as set in the settings") suggests it should refuse an unpaid player. It affects players the director added too.

---

## 6. Known gaps and rough edges

**Deleting an account leaves an accountless league player**
- `tbl_players.user_id` is `ON DELETE SET NULL`, so the player stays on the league's list, which a league player may not do without an account. The trigger that enforces it works only on insert, on purpose: the merge needs that. The fix is a cascade or a nightly check. Goes with B9.

**The card's L in the middle is "derive it" to the database**
- With a Breaks rule other than lag on each frame or pre-determined, the middle saves the rule's lag and the switch goes back to an end. Every league today lags on each frame, so nobody meets it. When wanted: the card sends an explicit "nobody", or L is offered only under those two rules (`docs/systems/leagues.md`).
