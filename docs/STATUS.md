# theDiveClub — status

**The one live list.** What is being built, what is next, what is blocked, and what is waiting on UV. If an outstanding item is tracked anywhere else, that other place is wrong — bring it here and delete it there.

**One line per item.** **†** means the steps, the facts needed and what is still to decide are in `docs/STATUS-detail.md`, under the same section and id. Read it only for the item being worked on. Updated at every milestone (§7).

Last updated: **20 Dec 2026** (the loading screen goes once a big page has drawn, UD34; a championship's filter cards inside its banner, UD35; a championship's pop-up as its tree, UD36; a team in the Player view and a table by points, UD37; Add to Championship on an event's Details, UD38; the owner's players page, UD39).

**The live database has every migration** up to `20261217100000_americano` (read 18 Dec), but for CR1's. **The live site is `main` at `c667c5f`** (18 Dec): everything below is on it. A row for something newer says **Deploy first**. `npx supabase db push` sends every migration production lacks, so run `--dry-run` first. **Edge functions:** all as the repo has them (`send-shop-emails` deployed 15 Dec, 11:08).

---

## 0. The direction to launch

**Read this before choosing what to do next.** UV's conclusions after using the site on 30 Oct as a brand-new user:

- **About a month to opening** (said 31 Oct). Everything is ranked against that.
- **Nothing may ever feel broken.** The site must be complete and polished before people are asked to put money near it.
- **The site must feel complete from the moment anyone lands.** Customisation matters a lot to UV.
- **Pool came first because it was time sensitive.** UV wants it in other clubs as fast as possible, so their usage and policies must be finished too.
- **What to do next is chosen from UV's testing (T)**, not from this list's order.
- Business admin (the club, not the code) takes more of UV's time once pending funds arrive; it lives on the owner board.

| | Big ticket | State | Notes |
|---|---|---|---|
| T | **UV's testing walk-through** | Not started | UV walks the site as a new player from the first landing (sign-up, Google, profile, leagues, tournaments, matches) and notes what feels broken, unfinished or ugly. **Its findings decide what comes next** |
| P1 | **First landing and polish** | Home page rebuilt; the rest follows T | † |
| P2 | **Public pages** | Part built | About's words and its empty views, hours, a player guide, and what a stranger may see † |
| P3 | **Usage and policies for other clubs** | Not written | What the platform is for and what "free" covers (C6), the director's guide (C7), privacy and terms (B1), a credits and refund policy, the clubs' payments agreement (`docs/design/payments.md` §9) |
| P4 | **Payments** | Live at The Dive Club, pay in one step included | Left: trying it (PM8, PM9), the late check (PM5), then the design's later stages † |
| P5 | **Shop inventory and management** | **Needs design** | † |
| D1 | **One profile, an environment per sport** | **Needs design** (Opus, new chat) | † |
| D2 | **The social side** | **Needs design**; Follow and the feed are built | UV wants specific ways for players to interact. Depends on D1 |
| D3 | **Games and game modes** | **Needs design** | *Games:* the others UV has been designing on the side. *Game modes* (cue sports): social formats run from a phone, such as killers, managing doubles, a random-number survival game; they live inside the pool environment (D1) |
| D4 | **Points and tiers** | Concept settled; the owner's tuning page in use | † |
| D7 | **Padel** | Americano and Mexicano live, tried 18 Dec; sets, points and who serves built 18 Dec (UD8) | Later: Up & Down, Ladder, a watch to score from. The list of formats is settled: `docs/design/competitions.md` §1.1 |
| D8 | **Snooker** | The sport and its three disciplines live; each frame's points typed in, built 18 Dec (UD13); the rest **needs design** | Scoring pot by pot and each player's breaks, a structure of their own, once a real player has advised (UV). The list is settled: `docs/design/competitions.md` §1.1 |
| D9 | **Racing** | **Needs design** | The heat of many entries: places, laps, times, did not finish; then Race, Time attack, Heats and a final, the grid from qualifying. Sim rigs and karts. The list is settled: `competitions.md` §1.1 |
| D10 | **Pro events** | Snooker built 18 Dec, on since 18 Dec (UD9 mends it), its frames waiting for snooker.org's API; the Premier League next | Real tours on the site from outside feeds, listed like any event: `docs/design/pro-events.md`. F1 on hold |
| D11 | **The profile's statistics** | All six sections built 18 Dec (UD11, UD12); a tap on a mark shows its hint card, Form a match a square, 19 Dec (UD22) | Tried on a phone with real frames; then what the CueScore stats add |
| D12 | **Championships** | Database built 18 Dec; the BSA and SABF events renamed into it (UD15); every list groups by them (UD16); its own page built 19 Dec (UD19); every list an event card for each event at the top, 19 Dec (UD25); its pop-up a tree, 20 Dec (UD36); an event put in one from its Details card, 20 Dec (UD38) | A named parent of series, each with a category, so winners read by category and year: `docs/systems/tournaments.md`, "Championships". **Next: a way to fill every event card's details (the part that slides up), described by UV; and where a sanctioned event's trophy goes on its card.** Open: a championship's own directors, an organiser (BSA, SABF, a club), one points table across its events, a league season's winner |
| D14 | **A league is a tournament over nights** | Built 20 Dec (UD38): the draw's switch, its table and the team view, Live gone, Individual in a tournament of teams | The same page as a tournament, only the scheduling and the nights added: `docs/design/leagues.md` §9 |
| D6 | **The player star** | On the profile and each league card; its standards and starting frames read from the real field, 19 Dec (UD24) | Four defaults to confirm, and whether league nights should record the break † |
| D5 | **Profile customisation** | Ideas written up, nothing settled | † |

---

## 1. Waiting on UV

Nothing here can be done by Claude. **A row stays until UV says it was tried**: being live is not being tried. When a row names two ids, one look covers both.

**The test data was cleared on 5 Nov**, so a step may need a new test league, tournament or match first. Players (the 19 dummies too), accounts and credits were kept. `supabase/seed/dummy-league-players.sql` refuses until its `v_season` is set to the new season.

### Set up, answer or send

| | What | Why, or how |
|---|---|---|
| UD8 | **Deploy the site, then push migrations `20261218062912_frames_in_order`, `20261218080220_padel_sets` and `20261218083812_padel_points`** (18 Dec), then test-plan 15.17 to 15.23 on a phone | Every tap lands (match.js); the database refuses a game that skips a number. Your padel match `0180815d` carries on from game 7. Padel can be won on sets, and scored point by point with who serves |
| UD9 | **Mend pro events' snooker** (19 Dec): push migration `20261219082055_pro_events_known`, then `npx supabase functions deploy pro-feed --use-api --no-verify-jwt` | From 10:07 each read failed ("the draw has a different size"): the free key had forgotten the last 16. The next hour's read clears the red message on `/staff/events/` |
| UD10 | **Try the CueScore import** (18 Dec): push migration `20261218143000_cuescore_import` (after UD8's and UD9's), deploy the site, `npx supabase functions deploy cuescore-import --use-api`; then paste the Gauteng trials link at `/staff/import/` (`docs/design/cuescore.md` §1, Done when 5), then an event you pick | Expected: you, Denver Mahabeer, Jason Govender and Lucas Phofa Linked or Suggested, Prem Rajoo the existing walk-in, 11 new. Save, then the Done list's links |
| UD11 | **Push migration `20261218150000_player_overview`** (after UD10's), **then deploy the site** (18 Dec); then test-plan 16 on a phone | The profile's first screens: the rating on the right with its 30 days, four numbers, Where you stand, Rating over time, the year, Moments. Compare draws both players on the same graphs; each tile opens its list; a tournament's draw has a Player stop (needs no migration). Until it is pushed the page says to push it and has no events, titles or Where you stand |
| UD12 | **Push migrations `20261218160000_accept_waiting_connects`, `20261218170000_player_stats_more` and `20261218180000_cuescore_suggest_account`** (after UD11's), **then deploy the site** (18 Dec); then test-plan 16.8–16.12 | The first joins the five "Is this you?" asks waiting (Rick Schoenlank, Alvin Naidoo, Julius Chingore, Ketan Nydoo, Shane Pillay) to their accounts, and you are told of each; asks from now on wait for the player. The second fills Break, Pressure, Opponents and Game, Streaks, Tournaments and League nights. Until it is pushed the profile says to push it and has no rivals, opponents' ratings or frame lengths. The third makes the CueScore import suggest the account where a name is also a walk-in's |
| UD13 | **Push migration `20261218195807_snooker_frame_points`** (after UD12's), **then deploy the site** (18 Dec); then test-plan 15.24–15.25 | A snooker frame's points: on the match page and on a tournament's match card, a tap on a frame gives a number box under each player. The match page's history shows them over and under each frame, the match card under each square. **Push before any deploy that carries it:** the match page and the match card read the two new columns, and fail without them |
| UD16 | **Push migration `20261219062452_championships_on_lists`** **then deploy the site** (19 Dec) | Every list of events puts a championship's events in a grey card under Championships, above the rest: `/competitions/`, a club's page, Find, a profile's Events, `/staff/events/`. Until it is pushed the lists read no championship and show none |
| UD17 | **Push migration `20261219070246_sabf_mens_knockout_2026`** (19 Dec). No deploy needed | The SABF import of 2026 becomes Men’s Knockout › 2026 under SABF Nationals, Men's; the one already there (CueScore's 2025) has its season corrected to 2025 |
| UD18 | **Push migration `20261219071241_bc_8mtl`** (19 Dec). No deploy needed | Makes BC 8MTL: 8-Ball Mainstream becomes Team League, its season 2026/27; the two Annual Scotch Doubles become Scotch Doubles (Rivonia) and Scotch Doubles 2.0 (Randpark), their season 2026/27. The league's name changes wherever it shows |
| UD19 | **Push migration `20261219073603_championship_page`** (after UD18's), **then deploy the site** (19 Dec) | A championship's page, `/championship/?c=<id>`, opened from its name on any list's Championship card: the name on the pool table; the championship over its events over their seasons, a tap choosing one; frames across them (FP, FL, FW, Win %); each event as its card, a tap opening Go to the tournament. Try SABF Nationals: Men's Knockout over 2026 and 2025. **Push before the deploy:** the page reads the new frames, and fails without them |
| UD20 | **Push migration `20261219075400_sabf_gp`** (19 Dec). No deploy needed | Moves the Gauteng trials out of SABF Nationals into a new championship, SABF GP, as Men's Provincial Trials; its season, 2025, and category stay |
| UD21 | **Push migration `20261219083524_bsa_nationals`** (19 Dec). No deploy needed | Makes BSA Nationals: the two BSA Blackball Mens Singles Championship imports become Men’s Singles, seasons 2024/2025 and 2025/2026, category Men's |
| UD22 | **Deploy the site** (19 Dec), then test-plan 16.13 on a phone | The profile's drawings answer a tap with a hint card: what the mark stands for and its matches. Form is the last 10 matches. No migration |
| UD23 | **Deploy the site** (19 Dec), then open any round robin or groups event's table | Each square of a round robin's or a group's table opened another pair's match (the points were right): every table, not only the imports. Fixed on the page alone; the migrations of 19 Dec (team frames in their slots, BSA Men’s Teams) are on production |
| UD24 | **Deploy the site** (19 Dec), then open your profile and two players you know | The star's new standards (Win % 53, W \| Own Brk 54, Lags Won 50, B&F 7, W \| Opp Brk 47) and starting frames (25, 15, 60, 40, 15); solid from 100 frames. Ratings fall for nearly everybody (a new player 4.58, was 5.34) and the strongest with many frames rise. No migration |
| UD25 | **Push migrations `20261219140106_event_cards_on_lists` and `20261219142821_championship_event_venues`, then deploy the site** (19 Dec), then test-plan 18 on a phone | Every list of events (`/competitions/`, a club's page, the home page's Tournaments and Leagues) shows one event card for each championship, league and tournament series, four to a row, its name in normal text; a tap opens the event's summary (Go to the tournament, or league), or with more under it those as event cards. A championship's page shows a card for each event, its seasons in the pop-up. An event with no picture of its own shows its venue's. **Push before the deploy:** the lists read each event's series, and say so in red without it |
| UD26 | **Push migration `20261219150449_cuescore_questions`, then `npx supabase functions deploy cuescore-import --use-api`, then deploy the site** (19 Dec), then test-plan 19 | Every import issue with a way forward is a question in the log, all at once, the recommended answer chosen already, then Preview again with these: one of ours for two CueScore players (BSA 2024/2025's Khumalo), a player on two teams (SABF 2025), a night's empty, missing or 0–0 frames and a lineup CueScore names wrongly (SABF 2026, BSA 2024/2025). With the recommended answers all three build, their tables as CueScore's; a league's round off is no night. **Push before deploying the function:** the old database would not stop at a question left open, and would build a player into two teams |
| UD27 | **Push migration `20261219155204_sabf_mens_teams_2025`** (19 Dec). No deploy needed | The SABF team import becomes Men’s Teams › 2025 under SABF Nationals, Men's |
| UD28 | **Push migration `20261219163451_sabf_mens_teams_2026`** (19 Dec). No deploy needed | The SABF 2026 team import becomes Men’s Teams › 2026 under SABF Nationals, Men's |
| UD29 | **Deploy the site** (19 Dec), then open thediveclub.org/features/ on your phone, and read section 2, Compared with CueScore, before anybody else does: it speaks for the business. Then, in Google Search Console, submit `https://thediveclub.org/sitemap.xml` (the TXT record in BACKLOG first, if Google still cannot see the domain) | Every feature, line by line, written into the page for Google and AIs, with `/llms.txt`, a sitemap, `robots.txt` and structured data on every page (`src/_data/features.js`). Two answers wanted: is the lounge open, or when does it open (the home page and its share picture still say "Opening soon"); and should each public event, championship and club have a page a crawler can read |
| UD30 | **Deploy the site** (20 Dec), then test-plan 20 on a phone. No migration | A sport filling the home page is in the address, as a tab: Back or a reload comes back to it at once. Its Tournaments and Leagues pop-ups list that sport's events alone, their button opening Leagues and Tournaments with the sport and kind chosen. That page's racks and three switches are gone: a tree of the sports and the clubs side by side, a line down from each to Championships, Leagues and Tournaments, every option a card's button; a sport or a club lets go of the kind; Leagues or Tournaments shows a championship's too, as their own cards; the choice kept. Every status shows now, finished too |
| UD33 | **Deploy the site** (20 Dec). No migration | A championship's name changes from its banner: tap the name on `/championship/` and the same name card as a tournament's Event name opens, Save keeping it. Only you (the site owner) can save; anybody else sees it locked |
| UD34 | **Deploy the site** (20 Dec). No migration | On `/championship/` and an event's page the loading screen goes as soon as the page has drawn, not when everything has loaded; while the players' ratings still come in, the dots play at the top right of the players' section. On every page, the icon on the loading screen goes home. Try a big event on a phone |
| UD35 | **Deploy the site** (20 Dec), then test-plan 18.7 on a phone. No migration | A championship's filter cards are inside its banner, on the cloth under the name: a line from the name to a card of its events, then one to a card of their seasons, each season once. One chosen in each card, a tap again letting it go; a season the chosen event never had is faded |
| UD36 | **Deploy the site** (20 Dec), then test-plan 18.2 and 18.3 on a phone. No migration | A championship's pop-up, on every list, is a tree: its name at the top (a tap goes to its page, in place of Go to the championship), lines down to each event's name, and from each to its seasons' event cards, the size they are on a list; past four across it scrolls sideways |
| UD37 | **Deploy the site** (20 Dec), then test-plan 21 on a phone. No migration | A team or pair in the Player view: its tiles, its star, a row for each of its players (a tap shows that player) and its matches, the long lists scrolling inside the card; the same in a pop-up from a team's name on the table. On a table alone, the yellow switch orders it by points |
| UD38 | **Push migration `20261220101537_add_to_championship`, then deploy the site** (20 Dec), then try it on a CueScore import | On any event's Details card, at the foot, **Add to Championship**, greyed for everybody but you. It lists the championships; tap one, then type a new event or tap one of its events, and a new season or one of its seasons, and Save. A league keeps its own name as the event. **Take it out of the championship** (red, asked first) is at the foot. **Push before the deploy:** the button stays greyed without it |
| UD38 | **Push migration `20261220110304_tournament_players`, then deploy the site** (20 Dec; covers UD37), then test-plan 22 on a phone | A league's matches under the tournament's switch: Draw (the season's table, Order by points, a team's name its pop-up), Rounds (the chosen night's matches), Player. Live gone: the standings count finished results only. A tournament of teams reads Entries, Individual, Team, Individual each player's own frames. **Push before the deploy:** the page reads each player's counts, and says so in red without it |
| UD39 | **Push migration `20261220114103_owner_players`, then deploy the site** (20 Dec), then test-plan 23 on a phone | `/staff/players/`, a tile on `/staff/`, yours alone: Check these, about 100 pairs who may be one person (a walk-in beside an account first); a pair's card has Ask them, Link now and Not the same person (never offered again). Hold a walk-in and drop it on another walk-in to join them (the one you drop onto stays), or on an account to link them. Everyone below, folded; the search opens it. **Push before the deploy:** the page reads nothing without it |
| UD32 | **Push migration `20261220070607_bc_8mtl_randpark_league`** (20 Dec). No deploy needed | Randpark's 8BMTL 2.0 (the CueScore league, ELITE 8's 30 nights in it since the import again) joins BC 8MTL beside 8BMTL and both Scotch Doubles. Its names stay as you set them |
| UD6 | **Push migration `20261215110000_draw_runs_itself`, then deploy the site** (15 Dec) | Until it is pushed the knockout after the groups still waits for Make the knockout. Then 4fx |
| 4ep | **Check Supabase's Redirect URLs, then try the sign-in card** | Without two entries, Google sign-in and a sign-up email from a league's page land on the home page † |
| 3 | **Turn on the signup bot check** (Turnstile or hCaptcha) | Entering a competition rests on a confirmed email alone; this is the other half of "a verified account" |
| PM7 | **Ask PayFast to turn off Multi-Currency Pricing on The Dive Club's account** | Its pop-up opens in euros. The site sends rand only, and the account has no setting for it. Until then a player can tap the total and pick ZAR |
| VW1 | **Once Rafique Limbada has an account, make him The Wanderers Club's owner** | Its page says "Nobody is listed yet" until then. A row in `tbl_venue_staff` (the venue, his user id, `owner`) in Supabase's Table Editor, or ask Claude for a migration. The club has no picture yet |
| 4s | **Give The Dive Club its hours and a description** | Its page has neither; everything else is in, and Rivonia's hours too. On the club's page, as its owner: tap a day, or the detail |
| 4c | **The menu on your phone, both themes** | Deploy first. Its groups under their headings, the five sports in a row with their names under them, each opening the home page with it filling the screen, Book a table or court and Coaching and training faint; at its foot Instagram, Facebook and WhatsApp open the club's pages (17 Dec; `_includes/nav.html`) |
| R1 | **Rivonia 8MTL (8-Ball Mainstream): what is left** | Knights v Streetwise Combo on 16 Dec has no tables; 9 Dec has one result of six; then the details, the unpaid, the dates and the Bryanston listing † |
| 4eu | **Fill in the rest of `docs/wording.md`**, and look at a match's Breaks | Alternate, Winner breaks, Loser breaks, Pre-determined, Lag on each frame; no "breaks them all" |
| 4fm | **Go through this section with Claude**, a few rows at a time: tried, or drop | §3b too |

### The two big looks

| | What | Look for |
|---|---|---|
| 4gj | **The new UI, page by page, on your iPhone** | One list ordered by page, with Claude's own choices marked: `docs/design/new-ui.md` §9. First: choose tap the winner's look on `/sandbox/` (§9.13) |
| 1 | **Play sections 8, 11, 12, 13 and 14 of `docs/test-plan.md`** | Two phones on one match, approval, live updates, match times, tournament cards. The logic is tested; a real night is not |

### New since 12 Dec

| | What | Look for |
|---|---|---|
| EC1 | **The event card on `/sandbox/`, on your phone** (18 Dec; ui-list 405) | Deploy first. The picture a square, the name under it 1/1.618 of its height, the name under it, the type's square filled in the corner, curving into the border; the border and square in the event's status colour (yellow open or running, green finished, grey not open yet or cancelled). A press starts the bottom up at once: held, it fills the card; let go quickly, it drops back and the pop-up opens. **Choose** with the switch over the cards: it drops when you let go, or stays up until tapped. Then say which details it shows and the championship's icon (the podium for now). Where it goes and what its pop-up holds were settled 19 Dec (UD25) |
| PM14 | **Push migrations `20261215120000_entry_fee_in_cash` and `20261215130000_prize_money`, deploy the site, then set a prize on your iPhone** (15 Dec) | Deploy first. A tournament's Players card: the fee in cash, the toggle to Credits at a club that can't take payments (the pop-up, Contact us, WhatsApp's message), the maximum entrants dragged there and the prize following it, then under a finger the places that win (the squares, and each handle on the bar). Then its Entries card, Details, and Share on the QR card. Pictures: `private-data/entry-fee-pictures/` |
| AB1 | **About, on your phone** (`/about/`) | Deploy first. The switches; each tile's pop-up plays, stands still with less motion, and closes by its bar. Players has no title; its bell rings, an email and a push come in. Competitions: the formats one after another, a singles then a team scorecard filling in, the standings' two playing cards loading and moving. Management Tools: Create, switches writing rules onto a page; Manage, the sliders moved; Run, the matches onto tables. Payments: Payments, a card into the turning globe, the dots, the tick; Events, the split bar filling and the podium following its handles; Shop, the bag. Our Clubs: the C5, The Gantry card, its address and 4 Pool Tables. Our Team, your card; Our Offerings, its list. Every card's links open their pages |
| CU1 | **Contact us, on your phone** (`/contact/`) | Deploy first. WhatsApp, Call, Email and Find us each open the right thing; Instagram and Facebook; the button to the club's page |
| EN1 | **A tournament's and a league's Entries, on your phone** | Interested or Confirmed opens Entries: everybody in the order they entered, and they keep their place as you tap Withdrawn, Interested, Confirmed, Paid. The places bar stays at the top in the same order, the paid outlined yellow; a tap on a block goes to that player |
| PN2 | **People on your phone, both themes** | The same picture, green initials where there is none, the name, the full name in grey: a tournament's and a league's lists as a player, a team's card, Co-ordinators, a club's Who runs it, Players on the home page, your profile menu. A tap does what it did before |
| PN3 | **The shared elements, both themes** | One look on each page listed † |
| PL1 | **A tournament's and a league's Team size card** | Opens Players: the team size, then Entry settings, one Save. The same settings are under Entries; Visible to public is on the Status card. Signed out, a league's shows Entry settings alone |
| WC2 | **Connect a walk-in to an account that has a picture** | Once they accept, their picture is still theirs, on the tournament and on their profile, and they can change it |
| SR1 | **Search a name spelt wrong, and connect a walk-in** | † |
| OE1 | **8-Ball Mainstream, sanctioned** | First on Leagues and Tournaments, on the club's page and in your profile menu, with a gold trophy; tap it and read the table; on the league's page it is over the picture |
| EL1 | **Run events as your personal account** (staff, so it has the limit) | Make three from the home page; a fourth is refused and says why; set one to Finished; make another |
| HP1 | **The home page, both themes** | Five moving sports, a tap fills the screen † |
| HP2 | **New 1 : 1 Match** | Make one without yourself, change it to doubles from More, score, delete. Judge the type's pictures and the preview over the sides |
| HP4 | **New Team Match** | Three against two (9 frames, 3 of them walkovers): score the six, submit, the other three go to the bigger team. Judge: two names over the players, the preview, More at the foot |
| HP5 | **Pairs in a tournament** | Team size 2 vs 2, Doubles; paste walk-ins; pair them on Entries; fill the draw, start. Judge: a long pair's name cut short in the bracket |
| HP6 | **Teams in a tournament** | Team size 2 vs 2, Singles; two teams, a captain each; fill, start, lock both lineups, score, submit. Judge: 4 frames to a match, shown on the Win condition tile |
| HP8 | **A demo from each New pop-up** | New Tournament › Demo › Running the Event › Create (no name needed); follow the guide, then start the match left and score it. The same for a league and a team match. Judge the guides' words, all Claude's (`scripts/parts/guide.js`) |
| DM1 | **A league's rules PDF inside a demo** (Details › Rules) | An iPhone may refuse to open a file kept in the browser |
| HP3 | **Your clubs in green on the home page** | As The Dive Club's owner its card is filled. As a player in an event there: a green outline, filled while you are playing. A 1 : 1 made on the site has no club on it, so it fills none |

### Money and the shop

| | What | Look for |
|---|---|---|
| PM8 | **Pay R… for an entry from your iPhone, refund it, pay from credits, cancel** | Paying from credits and the refund on cancelling are tried. Left: Pay R… on an entry, Refund to credits, the shop's Pay R… † |
| PM9 | **Lower an entry fee after somebody paid** | The difference comes back with a notice. Raising it, and paying the rest, are tried |
| PM10 | **Uncancel Test Payments, then cancel it** | † |
| 4di | **Four products have no picture** | Custom Team Shirts, Versus Socks, Arcade Games and Simulator Time. And the Terms say "Everything we offer is listed in our Shop", but Studio services and Art are off it (B1) |
| 4ds | **The shop, as a customer** | † |
| 4dt | **Taom Chalk in 3D** | Upload its photo first † |
| 4dm | **Run the bar from Staff › Orders**, two phones | No order has been started, made ready or collected yet. One from 25 Nov still waits (300 credits, pay at the club), to be collected by 25 Dec † |
| 4ej | **Scan the credits card's and an order's QR** with an iPhone and an Android | Each opens its staff page. Open: the logo's wide empty margins make the diver small; crop to the drawing? |

### Tournaments

| | What | Look for |
|---|---|---|
| 4gn | **A tournament run by its status**, set to Automatic | Open, Ready to start, Running, Finished by itself, and what each locks † |
| 4gf | **A test tournament from start to finish on its page** (4dv: make it recurring) | † |
| 4go | **A card with the keyboard up**: Status picked by a column, Event name, the add box | The title and the bar at the top stay in sight, in Safari and in the app |
| TP3 | **Fill a tournament's places** (maximum 4) | Interested take no place: four confirmed and more names down all go in. I'm interested stays on and says Full, Confirm my entry goes, and confirming a fifth is refused until the maximum is raised |
| 4fw | **Win a tournament match on a phone with the tournament's page closed** | The deciding frame submits with no question, the card locks, "Match over. The result is in.", and the winner is in the next round on the TV. Then correct it from the match's card |
| 4fx | **Play one through with Matches start on their own** | A semi-final starts once both its players are known, with nothing else in its round started. Two players meeting off byes start once the first round has. After groups, each knockout place fills as its group settles |
| UD3 | **Live over a league's standings on a league night**, two phones | Off, both phones show the same signed table. On, the frames being played count, and the other phone's table does not change |
| FA34 | **Correct a frame on a signed team card**, as the league's director: tap the frame | The card re-opens and both teams sign again. Put back as it was, both signatures stand |
| CR1 | **Redeem Codes as plain staff, and a refund of a shared payment** | Redeem Codes is gone from their menu. Each payer gets back what they paid |
| 4fy | **Clear result on a played final**, then on a semi-final | The places read "Winner of…" again and the match is gone; earlier rounds reopen. Drag a place onto a scored match: it says the match is deleted first |
| PC10 | **Clear one result in the middle of a draw** | Both players stay, the rounds before keep their scores, the winner leaves the next round |
| 4es | **Score a match on the draw, then look for it elsewhere** | The same score on the match page, both players' lists and profiles, and followers' feeds † |
| 4ft | **The cue ball on the TV** while a director steps a score up | Lag to home: home breaks at 0–0, away at 0–1, home at 1–1 |
| 4ez | **Buy a knocked-out player back in** | Their screen › Buy in again, tick its Paid, drag them onto a place. Should the button show before play starts too? |
| 4fa | **A double elimination night**, 5 to 8 players | The losers' side below, with byes where a first-round bye drops nobody; the grand final's reset on and off. Should filling from the outside in work for it? |
| 4fb | **A round robin**, 5 players | Ten matches in five rounds, one resting each; level scores with draws allowed; each pair meeting twice; the tie-breaks |
| 4fc | **Groups then a knockout**, 8 players | Two groups of four, then Make the knockout; a double knockout; a round robin's top players into a knockout |
| PC3 | **A tournament's cards as a player** | † |
| PC6 | **A maximum, set on the Format card or the Players card** | 32 squares over the players; blank is no limit; set on one, it shows on the other |
| PC7 | **Many entries, on a laptop** | Entries in two or more even columns; one column on a phone |
| PC1 | **Name a tournament's season with Recurring off** | It shows on the banner, and still does after a reload |
| 4gk | **Leave a tournament's page and its TV page open through an evening** | No red "Reload it" when nobody changed anything. On the TV an error is a card for 3 seconds and nothing moves |
| 4gl | **A tournament's page signed out, while a match is played on another phone** | Every change within about 2 seconds, a match's open card included; half a minute when nothing is being played. If the console says "live updates could not start", Supabase's Realtime setting for public channels is off |
| 4gi | **The TV page, on the TV** | † |
| 4gh | **A banner's QR, signed out; and Add on Co-ordinators before the name is saved** (4ev: a new tournament's link) | It opens the tournament; one not visible to the public asks for a sign-in. Add says to name it first |
| VP1 | **Leagues and Tournaments in a private window** | Only public ones, running or not |
| PC15 | **Share a tournament's QR card to WhatsApp, and scan the code from the chat** | † |
| 4dk | **Give a tournament a picture**, then remove it | Its shield shows it, signed out too; removed, the trophy is back |
| 00 | **A competition match's settings as a player, then as its director** (A2, A3) | As a player only the lag winner can be changed; as the director everything, until it is settled |

### Leagues and team nights

| | What | Look for |
|---|---|---|
| SC11 | **Score a team night on your phone** | † |
| 4cq | **Set a lineup as a captain, then look as a player and as somebody not in the match** (4ap, 4cp, 4cw) | † |
| 4by | **A scorecard as a player, live and once signed** (4bk, 4bs, 4bu, 4bx) | † |
| 4bv | **Set a lag and a result differently from two phones** (4dx) | The blue tick, and "Changed by…" under the frame † |
| 00000000000 | **Sign both sides as the league director, then change a frame and change it back** (0000000000) | † |
| 4dc | **Share a night's scoresheet** (4db) | † |
| 0a3 | **An empty seat, a reserve, and signing** | † |
| 0a2 | **The team limit** | A full team (players and reserves) refuses another player; mark one Away and there is room; bringing them back while it is full is refused |
| 0c | **Put a name down, then let them in** | They read as not confirmed until they say so. With Paid also confirms on, Paid does it |
| 00a | **A team card never changes who is in a frame** (A4) | Record a result and a lag in a frame whose player has since changed team: it saves |
| 4cr | **Reset a started match to the schedule** (a league match's card › Reset the match) | It names the score and asks; the night is back at lineups on its date, and the standings drop it. Claude checks the record |
| 00000000 | **A league's page open on a second phone while a match is scored** | It follows with no reload. Clear the schedule with a signed match in it: refused |
| LT1 | **A league season's page** | Under the tiles: the nights, the night's matches with "Table n", the Tables card, then the players or teams |
| 4df | **Make a singles league and play a night** | † |
| 4aw | **Sign in as a league player whose account matches the league's email** | A yellow strip says they are linked and opens the league; the cross keeps it gone on that device. Claude checks the rows |
| 0000000 | **A league's and a team's picture** (0000000000000) | A league's by whoever runs it, a team's by its captain: change it, remove it, the old mark is back. A player who is not captain gets no control. Claude checks one file, then none |

### Matches

| | What | Look for |
|---|---|---|
| M4 | **Play a match on the new match page, two phones and a watcher** (0b, 4ex, 4fz, M2, 00000000000000000) | † |
| PC4 | **The lag switch**: a team night's frame, a match's history, a tournament match's card | It follows your finger at once and stays after the page re-reads. On a match the middle sends it back and says why |
| PC5 | **Finish a singles match** | The bar slides away about a second after you reach the top; the small arrow brings it back. Looks right / Something is wrong and Share are last on the page. Should the answer sit higher? |
| PC13 | **The lines between the cards on the match page** | They meet each card once stars and pictures are in, and stay joined as frames are given |
| 4de | **A 2 v 2 on four phones** | Each is told "You are in a match" with both sides; your partner scores, you submit, only an opponent can say Looks right. "with … vs … & …" in every list; your numbers don't move |
| 0000 | **A match with a referee** | † |

### Players, the profile menu and accounts

| | What | Look for |
|---|---|---|
| 4d | **A player's page, and following them** (4bw, 4er, 4et, 4w, 4y) | † |
| 4z | **The feed on the Players page** | † |
| 4bz | **The profile menu** (4az, 4u, 4x, 000000000000000000) | † |
| 4ah | **A player's short link** | Share gives `/First-Last`. Signed out it asks for a sign-in, then opens. Change your surname: the link changes and the old one says Player not found. No names: the long address, and on their own page a line says why |
| 4ac | **An event's short link** (4ax) | † |
| 4ce | **Sign up, by email and with a new Google account** (4ai) | No "Your name" screen: straight to the page you were heading for. Real Google sign-in was never driven |
| 4eq | **Where you're signed in** (your account) | † |
| 00b | **Merge a walk-in into an account** (2, A5) | The one thing left that could lose real data. It cannot be undone † |
| 4ep | **Paste a messy walk-in list** | `4) UV`, `4 UV420`, `jo  smith 🎱`, `o’brien`, `123` gives UV once, Jo Smith and O'brien; 123 is dropped |
| 4aa | **The title ladder** (Staff › Titles, as admin@) | † |

### Clubs

| | What | Look for |
|---|---|---|
| 4cb | **A club's page: signed out, as a player, and changed by its owner** (4cc, 4cd) | † |
| 4ca | **Choosing an event's clubs** (4t) | † |
| 4dq | **A club's picture and name wherever it is shown** (4v) | † |

### The app, the TV and the look

| | What | Look for |
|---|---|---|
| 4as | **Get the app on a phone** (4ay, 4cs) | † |
| 4bf | **Turn on notifications in the installed app** | Sign in after adding it: the strip asks once, Turn on makes the phone ask there and then. Claude can check the subscription |
| 4bh | **The installed app, used as usual** (4bl) | † |
| 4cj | **Pull down at the top to reload** | † |
| 4eo | **Sign a TV in with your phone** | † |
| 4em | **Scan a code inside the app**, the iPhone's installed app above all | † |
| 4ee | **Make a wallpaper and open it on a TV** | † |
| 4ek | **A QR with small dots, or in a rectangle** (`/sandbox/qr/`) | Scan your favourite, then paste Your settings. To decide: which page it goes on, and what the code opens |
| 4b | **The dive, while a slow page loads** | † |
| 4gg | **The dots on what you tapped** (PC12) | † |
| PC2 | **A tall card and a short one**, in Safari and in the app | A tall one stops at the nav bar, its bar stays at its top, its last thing stops above the home bar. Keep pulling down at its top: it follows and closes. The gap at the foot is Claude's number |
| PC9 | **Rounded corners everywhere but on buttons, both themes** | Say which of the things left round should change: text fields, steppers, drop-downs, the status line, sliders |
| PC11 | **The pool tables, light theme too** (4bm, PC14) | † |
| PC16 | **Watch any page for half a minute, then the match page** (4bt) | † |
| PC17 | **The profile menu, tapped the moment it opens**, several times on three pages | Each tap opens what it names the first time. If one fails, say which and where: it was never made to fail here |
| 4a | **The light theme** | † |
| M3 | **The battery measures** | † |
| 4bg | **Paste a link into WhatsApp** (4) | `thediveclub.org/L-BC8MTL`: both logos and "Billiard Cafe 8-Ball Mainstream"; a page's link: its title and the share picture. One WhatsApp has seen before may keep its old preview |

---

## 1a. From the 23 Oct audit

A review of every migration, the pages, the edge functions and the build. The full write-up is the "project-wide audit" doc in the claude.ai project; its lower-priority items are in `docs/BACKLOG.md` §7. A2 to A5 are fixed and live: trying them is §1, rows 00, 00a and 00b.

### Before more real players join

| | What | Notes |
|---|---|---|
| B1 | **Privacy policy and terms** | Drafted and on the site, waiting for a person to check them † |
| B7 | **`notify-card`: who it tells, and how often** | A player can repeat a notice or send one that doesn't match the card; a director who isn't playing can move a match and nobody is told † |
| B9 | **Account deletion** | Decide the flow (POPIA). The policy promises it; nothing on the site does it. See also §6, the accountless league player |

### Before public launch

| | What |
|---|---|
| C1 | **A backup routine for after launch.** A dump and a test restore are proven (`docs/systems/tests.md`); Supabase keeps a nightly backup for 7 days (Pro) |
| C2 | A "local only — never `config push`" warning at the top of `supabase/config.toml` (it holds `127.0.0.1`, 6-character passwords, confirmations off) |
| C3 | A Content Security Policy meta tag in `layout.html`, with the inline service-worker registration moved into a script file |
| C5 | Service worker: keep scripts and styles too, so `/match/` reloaded offline still has its queue |
| C6 | Define what the platform is for, and what "free" covers, **before involving other clubs** (UV) |
| C7 | The director's guide, `docs/product/running-a-tournament.md`, before the first outside venue |

---

## 2. In progress

| Area | State |
|---|---|
| **The tournament page** (`docs/design/competition-page.md`) | Built. Left: timed matches ending at their frames (step 12), the questions in its §8.0. Seeds and inserting a round: `docs/BACKLOG.md` |
| **The sandbox** | `/sandbox/` is the design as it stands. `/sandbox/outstanding/` has 13 sets left: the owner's title and points tools (five, "later") and eight of the team scorecard and match page that wait for UV's word (§6, "The scorecard on the match page"). **UV to say** whether the palette editor (`scripts/sandbox.js`) and the other `/sandbox/` pages nothing links to stay |
| The Manage page | `/sandbox/manage/`, a look only: the moving sports and the banner one turns into. **The collapsed banner waits on UV** |
| Wallpapers | Built and working from `/sandbox/wallpaper/`; three choices for UV † |
| The install tutorial | Safari's steps are drawn; the others are written steps until UV's screenshots † |

---

## 3. Next up

In the order it probably makes sense.

| | What | Notes |
|---|---|---|
| AI1 | **AI import: a picture for the player's own AI, and a link back that fills in an event** (`docs/design/ai-import.md` §6) | Live for a single elimination, as a demo; nothing can be kept yet. Left: Keep it, double elimination (the 34K comp needs both), the other formats, the picture and its button. Small: a sheet that names no game opens as 8-Ball. **UV to say:** what comes next, and whether doubles come in as real pairs |
| WC1 | **Connecting a walk-in: which other pages get it** | Built on the tournament page (`connectBox`) and the owner's players page (`/staff/players/`). UV wants it wherever a walk-in is shown to somebody who may connect them; which pages those are is not settled |
| PM13 | **The refunds page, before a cash fee is used** | It says a cancelled event's fees all come back in credits, which a cash fee can't. The payments chat has the wording |
| PM11 | **A service charge on every online payment, the same at every club** | Decided; the amount, and how it is added without breaking the gateways' terms, are open † |
| PM12 | **Other clubs take money directly: iKhokha first, no credits, no shop, their own policies** (`docs/design/payments.md` §0) | **Needs design with UV** (Opus, new chat), in place of Stage 5 † |
| PM6 | **The payment card's other locked waits have no time limit** | If the payments function, PayFast's `engine.js` or its pop-up never answers, the card stays locked: the dots say "no answer" after 20 s, but there is no Close. Only leaving for PayFast's own page has a limit (60 s) |
| PM5 | **PayFast refuses its live transaction history, so the late check cannot run** | On hold (UV); payments go ahead without it † |
| TP4 | **A director unlocks a finished match's card for its players** (ui-list 188) | Ruled by UV, not built, needs a migration † |
| RD1 | **Competitions: one model for leagues, tournaments and team play** (`docs/design/competitions.md`) | The database is on the new tables. Left: the functions still shaped like the old ones, then the old tables go † |
| — | **Shop: the order card after an at-club order is paid** | It still reads "Pay at the club" in yellow once staff have taken the money. One line in `shop-order.js` to say "Paid at the club · Card" in green. **For UV: build it?** |
| — | **The pool tables: the cue ball sticks to a ball and circles it** | Watch whether UV's newer values ended it † |
| 0n | **Complete the tournament win state** | What makes a tournament finished, and who won it. Not designed. Until it is, the points page has no "won this tournament"; add it when this is built (`docs/systems/points.md`) |
| 0m | **The match page when a player is taken out of it** | It should reload and send each person to the right place; today it stays, locked † |
| 00 | **The database tests: what the old scratch checks covered** | 182 test files cover matches, the card, the merge, tournaments, leagues, shop and payments. Still to check: the push sweep and its queue |

---

## 3a. UI work

| What | Notes |
|---|---|
| **A player cannot start their own match** | With matches started by hand a player sees their match, has no way in and no explanation. UV: a communication problem, not a missing setting; to be solved in how the rounds are drawn. The director already gets a hint |

---

## 3b. UV's list, 29 Oct

What is left of it, all built and for UV to look at on a phone. (The number is the old list's.)

| # | What | Look for |
|---|---|---|
| 2, 4, 5, 18 | The team scorecard's folds and tables | Sessions and "Changed since first signed" fold and stay as you left them; a frame changed by somebody else glows blue in both tables; tables, result and signatures are one section |
| 6, 6a, 7 | Signing | §1, row 00000000000 |
| 9 | Notifications in the menu | The unread dot on the menu button and on the bell; open the menu, open Notifications, tap one. Reload is at the foot, in the installed app |
| 10, 10a, 12 | The loading screen | §1, row 4b |
| 13 | Live changes in place | With two phones on a match and on a draw: changed numbers fade, and a switch somebody else moved glides |
| 15 | Never a loading message | No page, section or fold reads Loading; the dots are where you tapped |
| 20 | A team match in My Matches | It opens the team scorecard, as a player and as a captain. "Needs you" is a captain whose signature is wanted, or the league director |
| 21 | A player's own scorecard | §1, row 4by |
| 23 | The phone's status bar | The site's dark grey in Android Chrome and in the installed app. An app added before 29 Oct may stay teal until it is removed and added again |

---

## 4. Wanted, not built

Agreed in principle, nothing written. **After RD1:** held until RD1 is finished (UV).

| What | Notes |
|---|---|
| **Generating the rest of a season that already has fixtures** | **After RD1.** Make the schedule refuses once a season has any, and clearing is refused once a match is finished. Needs a design: adding rounds after the ones there, and whether to allow for who has already met. Until then it is done by hand, as Summer Singles' 30 Nov night was, the newcomers set against each other where possible (UV: "This will not be the norm") |
| **The LD approvals page** | One place for a league director's sensitive controls, so the league's page stays a player's view. Moving a signed night's date belongs there (the database allows it). See §5, the approval queue |
| **A team's profile page** | UV: "save to the list for another time". Until then a team's name opens the team |
| **A club's staff, changed on its page** | Who is owner, admin or staff takes a migration or a row added by hand; no function does it. Needs UV's word on who may. D1 may reshape the page |
| **Clubs on a competition** | **After RD1.** An owning club, and one match's own club † |
| **Close a tournament to specific players** | **After RD1.** Such as everyone in a given league † |
| **`player_facing` on `TDCMatchDef`** | † |
| **The league on a TV, step 2** | A team night's frames, and who is playing whom † |
| **Swiss** (4rd; 4fd) | Off the Format card for now (UV: "Ignore swiss for now. I don't even know how it works"). The database and the drawing are built. To explain to UV, then plan † |
| **A double knockout's grand final join** (4pl) | **After RD1.** The live draw has no line from the losers' final into the grand final (`docs/design/tournament-formats.md` §3). The Plate is built (17 Dec) |

---

## 5. Decisions needed from UV

Work is blocked or will be built wrong without these.

| Question | What it turns on |
|---|---|
| **The tournament page when a read fails** (Claude's two choices) | It tries again after 5 seconds before saying anything; a TV whose sign-in is gone stops instead of carrying on signed out. One line each to change (`docs/systems/competition.md`, "When a read fails") |
| **The tournament's TV page** (Claude's choices) | The side column at the left; a draw too big shrinks its words instead of scrolling or turning on Active only; the steps' words, and no sign-in step once under way; the tables' card off unless the address ends `&tables=1` |
| **Under way, where does a director open Entries?** | Paid and the buy-ins are there, but the standings replace the lists once play starts, and a tap on a player puts them in focus |
| **A round's card mixes Save and kept at once** (ui-list 123) | Its rule waits for Save, the matches added in it don't. The design's rule 5 would put the Save part on a screen of its own |
| **Can a stranger open a walk-in's page?** (CueScore import, 18 Dec) | Not today: `/players/?p=` asks them to sign in, so the import's share links work for members only. Smallest change: the players page read-only signed out, for walk-ins or anyone in a listed event (`docs/design/cuescore.md` §3.6) |
| **What else goes in the profile menu's middle** | UV: quick links and views, the business tools, each sport's profile; to be talked about first. Tied to D1, and to where Staff and Log out go |
| **How far "less motion" reaches** | Claude's choice for now: the dots and the drifting light only. Steppers, fades and switches still follow the phone's own setting. Widening it touches about six shared scripts |
| Does a coordinator's rejection need a reason? | A dispute does; a rejection requires one today. Confirm it is wanted |
| What does the coordinator's approval queue look like? | No design yet |
| Should an unpublished result be marked as pending in a player's own view? | Affects the match page and the match list |
| Travelling leagues: an owning club, or their own fee scope? | Blocks league fees (`docs/design/payments.md` Stage 8, Q11) |
| Shot clock and extension rules the timer hardware reads | The hardware is not specified |
| **A match started after its lineup cutoff** | Both sides lock empty and nobody can set a lineup. Refuse, warn, or hold the cutoff? † |
| **In a league that confirms on payment, may a player confirm themselves?** | They can today, before paying † |
| **Where the match's timing controls go** | UV: "we will decide later". Today they are in the folded Timing card on the table (pause, the shot clock's turns, extensions, the match clock), and Pause match is under More too. Do they stay there? |
| **Standings: a new season's columns** | It gets UV's defaults, not last season's own columns. Should it copy them? |
| **Standings: hide columns from players** | A column only the director sees is designed (`visible_to_players`) and not built. Wanted? |
| **Standings: the + / – first** | UV's order was Rank first; it was put before Rank so a phone never scrolls it out of sight. Keep? |
| **Editing in place: settings no player sees, and how a director knows what can be tapped** | `docs/design/in-place-editing.md` §3. Built as an assumption: an outline once as the page opens, and See it as a player. UV rules at the final check (`docs/design/new-ui.md` §7 item 5, §9) |
| Captains inviting players to their team | UV: common in existing leagues, to be discussed later. Today the director adds players and a captain claims them, without waiting for them to confirm |

---

## 6. Known gaps and rough edges

Real, small, and none of them blocking.

**On the site**

| What | Where |
|---|---|
| **Removing a league player who has a match made fails in the database's own words** | `tdc_remove_league_entrant` empties their side of a fixture that still has its match ("violates check constraint tbl_fixtures_match_has_both_sides") |
| **Quick taps on one phone refused as somebody else's** (seen once, 13 Dec 17:53) | Three `tdc_record_frame` calls in five seconds answered "somebody else has scored on this match", with one phone in the log. Not looked into |
| **A live update can throw a match's card back from its Win condition screen** (seen once) | `liveMatchCard` in `competition.js` reads the card's first screen, which is still there until the slide ends. Reading its current screen instead is a small change |
| **A league night's matches can fail to draw for a moment after a change** (seen once) | "the night's matches could not be drawn": `LG` is replaced before its fixtures are laid. The next read draws it. *Claude's proposal:* carry the fixtures over into the new `LG` |
| **The shared scoresheet still has the green glow at its top** | `drawSheet` in `league-card.js`. The page's own glow went (UV: "no cream or green glow ... anywhere"). A small change, for UV to say |
| **The match page ticks every quarter second where there is no ring** | `idleStart` in `match.js`, on New Match and a team scorecard. Harmless, a small cost |
| **Deleting an account leaves an accountless league player** | † |
| **The nav's initials have no face of their own** | Drawn in whatever the browser gives a button. One line in `nav.css`; left, because it changes the look in every browser |
| **"Single elimination" breaks inside the word on a phone** | The Format tile at 420: "eliminatio" and "n" |
| **Nothing tells the players the fixtures are out** | On purpose: a fresh schedule is the director's working document. Telling them should be a separate act. Not built |
| **The card's L in the middle is "derive it" to the database** | † |
| **The team scorecard records no break result** (In, Dry) | Nor who pocketed what beyond the special wins. Fine for a club night; a nationals night that tracks breaks, and the star's Break in, would want it |
| **A singles league's player cannot be away or suspended** | The database refuses both. Needs UV's word and a migration |
| **A league's tournament night runs on its own tournament page** (Claude's choice) | With a line back to the league. Nothing on the league's page removes such a night, or leaves one out of the table (`new-ui.md` §9, P5) |
| **The scorecard on the match page: what was not redrawn** | The team banner, Now and next on the message pill, Your frames in focus, a signed session's marks as squares; a refusal is still written at the card's foot. For the final check (`new-ui.md` §9, P6) |
| **Notifications still carry the old addresses** | They forward, one more page load. The functions that write them: `tdc_notify_order`, `tdc_pay_from_credits`, `tdc_add_entrant`, `tdc_set_entrant`, the league entrant and team request ones, `tdc_ask_to_connect`, `tdc_lock_lineup`, `tdc_resolve_short_code`. For UV's word |
| **Staff see a player's open orders only** | Placed, being made or ready. No read of collected or cancelled ones exists. For UV's word |
| **A shop product cannot be deleted** | Only taken out of the shop |
| **Every page but the tournament page asks on after its sign-in is lost** | It is lost when two tabs renew one token at once. About 55 scripts read the session once, the site's bar among them. A site-wide answer needs UV's word |
| Settings writes are last-write-wins | Frames are guarded, settings are not |
| The match list and the nav are not live | Everything else is |
| **Venue staff are rank 0 against a match's referee** | In a social match at a club, staff may score but cannot change a frame the referee set. Nobody has hit it |
| `src/resources/branding/hero.jpg` is 0 bytes | Nothing uses it. UV: dealt with later, with the home page |

**The site doesn't do what UV decided** (found 15 Dec, checking every old decision against the code; checked again the same day against everything UV ruled since, and the stale ones taken out).

| Id | Today | What UV decided |
|---|---|---|
| UD2 | **No page shows a team's star** | UV, 25 Nov: a star on every team's card. It went with the old league pages; the counts are still there (`tdc_team_star_counts`). A picture of it under a team's players went to UV on 15 Dec, to say yes before it is built |

**Found while checking the docs against the code** (15 Dec; read, not tried on a phone)

| Id | What | Where |
|---|---|---|
| FA21 | **While "Who won the lag?" waits, the other phones stop following the match** | `busyScoring` in `match.js` counts the question as scoring, for somebody only watching too: they get "Someone else has scored" and Refresh. With Lag on each frame or Pre-determined it is every frame |
| FA1 | **"Ada wins it, 5–3. Submit the card?" is never seen on the match page** | `showFinishOverlay` in `match.js` draws it inside the hidden old stage. While it is up, the other phone's changes are held back. Submit on the scorecard panel still works |
| FA2 | **A second buy-in can't be put back on the draw** | Buy in again shows once play has started, and from then the draw refuses any placing. Today only Clear to start lets them back |
| FA3 | **Buy in again is offered in a round robin with a knockout after it, and refused** | `knocksOut` in `competition.js` offers it; `tdc_add_buy_in` refuses every round robin |
| FA4 | **Make the next one drops some settings** | `tdc_next_tournament`: the team size, how pairs play, reserves, Pay on the site, the table's columns and a single match's own win condition are not carried, though the card says every setting is |
| FA5 | **Changing a round's rules fails if one of its matches is published** | `tdc_set_round_rules` leaves alone only a card both players agreed, so a published one stops the whole change. It should be left alone and said |
| FA6 | **"The players have sent in their scorecard" shows when nobody has** | A match's card in `competition.js` reads the approval setting, not the card |
| FA7 | **Resetting a league match gives it the season's rules, not the night's own** | `tdc_reset_league_match` |
| FA9 | **Turning Matches off doesn't stop scorecard notifications** | `notify-card` never reads the switches. These also leave nothing under the bell |
| FA10 | **Level scores: Publish is offered whether or not draws are allowed** | `competition.js` goes by the win condition (Claude's). Should Draws allowed decide? For UV |
| FA11 | **Words left over from older pages** | "A reason is required in the real thing" (Abandon frame), "turned on in Match settings" (the Timing card), "sort it out on Run it first" (a singles league's start). New words for UV |
| FA14 | **An ID number typed wrong can't be corrected or removed** | Not by the player, and not by staff |
| FA15 | **A shop category: "Move or switch off its products first", but only moving works** | `tdc_delete_shop_category` |
| FA16 | **A co-director changes a match and nobody may be told** | `notify-card` refuses them, and only the console says so |
| FA17 | **Raise a dispute is offered to a league director who isn't in the match, and refused** | The team card |
| FA18 | **Delete the team says its players stay in the league, and the database refuses** | The question on the team's card |
| FA19 | **A player coming back onto a full team isn't stopped by the team size** | Leagues |
| FA20 | **The league rules say a scorer or referee may enter scores; a team card refuses them** | `league-rules.js`. Which is right is for UV |
| FA22 | **"Looks right" and "Something is wrong" show to anybody signed in, and are refused** | A waiting or published card, for a watcher or the referee: `myTurn` and `canObject` in `match.js` ask only for a player's record. Withdraw shows the same way to a referee, staff or a director who sent the card |
| FA23 | **Clearing the lag can unpublish an approved result** | `tdc_clear_match_lag` refuses an agreed card only. The page hides the button; the database allows it |
| FA24 | **Frames kept offline, then held back because somebody else scored, can't be sent or cleared** | The match page says so at every visit |
| FA25 | **A submitted card tells the wrong thing, or nobody** | In a tournament the other side is told "Tap to agree" for a result already published; when staff or a director submit, nobody is told |
| FA26 | **"This result is final" too early** | Where a co-ordinator must approve, it shows once the players agree or the time runs out |
| FA27 | **A league match is said to wait for what a league doesn't have** | "Ask whoever is running the competition to send it back"; and a new league starts with Coordinator must approve, which does nothing there |
| FA28 | **A social team match is listed under Singles** | My Matches and the profile |
| FA29 | **A social match's referee who changes its time reads a league's words** | "Only the people running this league can change when this match is played." |
| FA30 | **Breaks hidden by turning off Record who breaks still count** | The star and the rating. Should they? For UV |
| FA31 | **A timed match with a target is called a race to it, and nothing ends it there** | The match page |
| FA32 | **Compare says "Both playing" for a league one of them is away from** | Its card is green either way |
| FA33 | **Linking your own earlier record has no plain message when both are in one competition** | The director's "Is this you?" has one |

**In the page checks** (the site is fine)

| Check | What it wants |
|---|---|
| `competition-full` | Its step "on again, and back by the status badge" looks for `[data-status]` buttons, which only a league's Status card has now |
| `match-singles`, `match-look`, `dots-taps` | Open More by `.mv-more-q`, on the hidden old stage; it is `#mv-new-more` now. `match-singles` also presses the old frame card's chips and the old history table; rewrite it against the history block and the frame's connected cards. It writes to the local copy |
| `sandbox-parts` | Three steps fail at the last commit too (seen 18 Dec): the message pill ("not yellow words on the page's colour", then no button to press) and tap the winner ("the chosen chip is not green"). Not looked into |
| `card-sits` | A short card 6px off the foot in WebKit at 420: the test window's own (the check's `foot()`), or the card on a phone? Look with PC2 |
| WebKit | The checks that write (a team night, singles, doubles, a tournament's run, staff, a venue, the shop, a profile) have not been run there. After a reset and a seed: `node tools/page-check/check.mjs <page> --engine webkit --widths 420` |

---

## 7. How this document is kept

- **One list, not several.** Before adding an outstanding item anywhere else, add it here instead.
- **One line per row, plain words.** A row is its id, what it is and what to look for. Anything longer goes in `docs/STATUS-detail.md` under the same section and id, and the row ends in †. This file is read at the start of every session.
- **Change the row, don't add to it.** No history: not how it got there, what was tested or what it replaced. **Last updated** is one line, the latest change only.
- **Date anything that could go stale.** A line without a date is read as current.
- **Move, do not copy.** A finished item comes out of here and out of `STATUS-detail.md`; how the thing works, and why, goes to its file in `docs/systems/`. A "try it" row is finished when UV says so.
- **This file is the agenda. `docs/systems/` is the record, and the why.**
- **Someday work is in `docs/BACKLOG.md`**: if it is active, blocked or waiting on UV it belongs here. When something there becomes active, **move** it.
- **Business to-dos** (the club, not the code) live on the owner board at `/staff/board/`.
