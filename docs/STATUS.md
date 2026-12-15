# theDiveClub — status

**The one live list.** What is being built, what is next, what is blocked, and what is waiting on UV. If an outstanding item is tracked anywhere else, that other place is wrong — bring it here and delete it there.

**One line per item. † means the full row (the steps to try, the reasoning, the history) is in `docs/STATUS-detail.md`**, under the same heading and id; read it only for the item being worked on.

Updated at every milestone, in the same breath as giving UV a commit subject. Never batched to the end of a session.

Last updated: **15 Dec 2026** (a person drawn one way on every page; the entry settings on the Players pop-up too; one search on the whole site, with close matches; where the AI import stands; sanctioned events first, with a trophy; the owner's events page; anybody may run an event, three at a time; the AI import begun; the new-match pop-ups' two sides; the home page starts again; PM10 built and pushed; PM11, a service charge on every online payment; PM12, iKhokha for other clubs). Earlier updates: `git log docs/STATUS.md`.

**Production is current through `20261215073000_restore_merged_pictures`** (production's list, read 15 Dec). `20261215080000_entries_entered_at` waits to be pushed. `db push` sends every file in `supabase/migrations/` that production lacks, so run `--dry-run` first. The edge functions `payments` (version 2), `notify-push` (version 3, taking the service key), `device-login` (28 Nov) and `notify-card` (version 7, reading the match's entities, 3 Dec) are deployed (read 11 Dec).

---

## 0. The direction to launch (UV, 31 Oct)

**Read this before choosing what to do next.** UV tested leagues and tournaments on 30 Oct as a brand-new user (an old email, signing in with Google). His conclusions:

- **About a month to opening.** Everything below is ranked against that.
- **Nothing may ever feel broken.** The site must be complete technically and aesthetically, clean and polished, before people are asked to put money near it.
- **The site must feel complete from the moment anyone lands.** Customisation matters a lot to UV.
- **Pool came first because it was time sensitive.** UV wants to roll it out to other clubs as fast as possible, so the usage and policies for other clubs must be finished too.
- **What to do next is chosen from UV's testing (item T)**, not from this list's order.
- Business admin (the club, not the code) takes more of UV's time once pending funds arrive; that work lives on the owner board.

| | Big ticket | State, 31 Oct | Notes |
|---|---|---|---|
| T | **UV's testing walk-through** | Not started | UV walks the site as a new player from the first landing (sign-up, Google sign-in, profile, leagues, tournaments, matches) and notes what feels broken, unfinished or ugly. **Its findings decide what comes next** |
| P1 | **First landing and polish** | — | † |
| P2 | **Public pages** | Not built | † |
| P3 | **Usage and policies for other clubs** | Not written | C6 (what the platform is for, what "free" covers), C7 (the director's guide), B1 (privacy, terms, Information Officer), a credits / refund policy, the clubs' payments agreement (`docs/design/payments.md` §9) |
| P4 | **Payments** | **Stage 1 (PayFast at The Dive Club) in four steps; steps 1 and 2 built 10 Dec** (paying online for credits and PayFast's notice, `docs/systems/payments.md`; the test session passed 11 Dec). **Step 3, the safety nets, built 11 Dec** (Check, the notices on the card, the late check and Land; tested with PayFast's sandbox 11 Dec). **Step 4, live, begun 11 Dec**: Check passed with the live details; UV's R10 notice failed on an address PayFast does not document, now accepted. **PM4 fixed and the venue's staff may pay in Testing (11 Dec); the first live notice then landed UV's R10 by itself. **Live since 11 Dec, 12:59** (UV, on the card; deployed with the shop's coming-soon line deleted). **The first payment from a player's own account passed every step, 11 Dec 13:07** (top-up M75B: landed by its notice, one ledger line, its receipt sent). **Apple Pay built 11 Dec** (PayFast's pop-up has none: a row that goes to PayFast's own page); proved 11 Dec 13:28: UV's R10 with Apple Pay on his iPhone landed by its notice (top-up Q5BT). Stage 1 done but the late check (PM5). **Stage 2, pay in one step, begun 11 Dec** (UV's answers: DECISIONS 11 Dec): step 1, the database for paying a tournament's entry and buy-ins from credits, topped up online when short (migration `20261211115734`, test `171`); step 2, the shop's Pay R… (migration `20261211120700`, test `172`; checked in WebKit, not on a phone); step 3, Pay on the tournament page (page only; WebKit, not on a phone); step 4, refunds to credits, and a cancelled tournament's at once (migration `20261211123314`, test `173`); then UV's three yeses: the ways on every Pay R…, the player told of a refund (migration `20261211125300`), Cancelled warning first; Apple Pay and more first on every device, with the account's payment logos. Stage 2 built, pushed and deployed 11 Dec (the site at `e1efb7d`); tried on the phone in part (PM8); its fixes built, to push and try (PM9)** | † |
| P5 | **Shop inventory and management** | **Needs design** | † |
| D1 | **One profile, an environment per sport** | **Needs design (Opus, new chat).** The sport tree it hangs on (Sport > Discipline > Format) is settled: `docs/design/competitions.md` §1.1, 3 Dec | † |
| D2 | **The social side** | **Needs design, no base design yet; the first pieces are built** (5 Nov: Follow, the feed; `docs/systems/players.md`) | UV wants specific ways for players to interact with other players. Depends on D1 |
| D3 | **Games and game modes** | **Needs design** | *Games*: the other games UV has been designing on the side. *Game modes* (cue sports): social formats run from a phone, e.g. killers, managing doubles, a random-number survival game. Game modes live inside the pool environment (D1) |
| D4 | **Points and tiers** | **Concept settled 6 Nov; the tuning page being built, in use from its first formula** | † |
| D6 | **The player star** | **On the profile and each league card (19 Nov; league star reworked 20 Nov: its own five spokes, UV's standards as the grey pentagon, the league average yellow, no starting frames); migrations `20261119142114`, `20261119180000` and `20261120080000` waiting for UV to push; the league star's layout not yet rendered or seen on a phone** | † |
| D5 | **Profile customisation** | **Ideas written up 6 Nov; nothing settled** | † |

---

## 1. Waiting on UV

Nothing here can be done by Claude.

**Test data cleared 5 Nov: recreate to retest.** `20261105133615` is pushed and production was re-counted the same day: no league, tournament, match, frame or notification is left; the 25 players, 8 credit entries and the owner board are untouched; the league and team pictures are deleted from storage. Every step below that names one (Test_WedSim_8BMTL, UI Fixes, T_LeagueName, Team 0 v Team 3, Test Tournament - 2, BC (OG) - Open Comp, "a draw", "a night") needs a new one made first: rows 000000000000000 to 000, 00b, 00a, 00, 0a, 0a2, 0a3, 0c, 0d, 1, 1b, 4d to 4j. Players (the 19 dummies too), accounts, credits and the owner board are kept. `supabase/seed/dummy-league-players.sql` refuses until its `v_season` is set to the new league's season.

| | What | Why it matters |
|---|---|---|
| EN1 | **Deploy, then open a tournament's and a league's Entries on your phone** (its migration is pushed) (15 Dec; ui-list 383, 385; `docs/systems/competition.md`, "The Entries card") | Tap Interested or Confirmed: either opens Entries, everybody in the order they entered. Tap Withdrawn, Interested, Confirmed and Paid on a few: they stay in their place. Scroll: the places bar and its line stay at the top. The bar is in the same order, the paid outlined yellow; tap a block, here or on the page: the list goes to that player. |
| PN2 | **Deploy, then look at people on your phone, both themes** (15 Dec; page only; ui-list 381; `docs/systems/players.md`, "A person's picture and name") | A tournament's and a league's lists signed in as a player, a team's card, Co-ordinators, a club's Who runs it, Players on the home page, your profile menu: the same picture, green initials where there is none, the name, the full name in grey under it. A tap on a person does what it did before |
| PN3 | **Push migration `20261215090000_my_match_list_pictures`, deploy, then look at the shared elements on your phone, both themes** (15 Dec) | One look each on the pages listed † |
| PL1 | **Deploy, then tap a tournament's and a league's Team size card on your phone** (15 Dec; page only; ui-list 382; `docs/systems/competition.md`, "The Players card") | It opens Players: the team size, then Entry settings with Visible to public, one Save; the same settings are still under Entries. Signed out, a league's shows Entry settings alone |
| WC2 | **Deploy (both migrations are pushed), then connect a walk-in to an account with a picture** (15 Dec; `docs/systems/foundations.md`, the merge) | Once they accept, their picture is still theirs, on the tournament and on their profile, and they can change it. `20261215073000_restore_merged_pictures` gave back the one picture an earlier merge lost |
| SR1 | **Deploy (both migrations are pushed); then search a name spelt wrong and connect a walk-in** (15 Dec; ui-list 362, 378, 379; `docs/systems/players.md`, "One search on the whole site") | On a tournament: tap a walk-in whose account is spelt differently, the account should be listed. Tap it: they are asked at once and stay under the search with their picture; the cross takes it back; once they accept from their own phone, the search goes within a few seconds. Then a misspelt name on the staff page, New Match, Affiliate Clubs and Leagues and tournaments. Tap a name in Confirmed: the pop-up opens on them, Back goes to the list |
| OE1 | **Look at 8-Ball Mainstream, sanctioned** (its migration is pushed) (14 Dec; `docs/systems/foundations.md`, "The owner's events") | It is sanctioned already. It should be first on Leagues and tournaments, on the club's page and in your profile menu, with a gold trophy; tap the trophy and read the table; open the league and find it over the picture |
| VW1 | **Once Rafique Limbada has made his account, add him as The Wanderers Club's owner** (14 Dec; `docs/systems/foundations.md`, "Venues") | The club is on Affiliate Clubs; its page says "Nobody is listed yet" under Who runs it until he is added. No page adds an owner: a row in `tbl_venue_staff` (the venue, his user id, `owner`) in Supabase's Table Editor, or ask Claude for a migration, as Basil's was. No picture yet |
| EL1 | **Deploy, then try it as your personal account (`20261214071500_event_limit` is pushed)** (14 Dec; `docs/systems/foundations.md`, "Who may run an event") | Anybody may run tournaments and leagues, three unfinished at once. Your personal account is The Dive Club's staff, not its owner, so it has the limit: make three from the home page's New cards, open New Tournament again (it says why not), set one to Finished, and make another |
| PM8 | **Try Payments Stage 2 on your iPhone: a test tournament's entry paid with Pay R5, refunded, paid from credits, then the tournament cancelled** (11 Dec; `docs/systems/payments.md`, "Paying for a tournament") | **Tried 11 Dec on Test Payments (fee 20):** Pay 20 credits worked for UV (15:47) and Linton (16:01), one ledger line each; Cancelled refunded both at 16:02, each with its notice, whose push waited for the next page load (fixed: 625bf8d, deployed 11 Dec). Set back to Automatic it reads Open, but Pay stayed hidden (PM9, now fixed). **Still to try:** Pay R… on an entry (a new test tournament, or Test Payments now PM9 is pushed), Refund to credits pressed by admin@, and the shop's Pay R…. The steps as first written: As admin@ on the laptop: a tournament at The Dive Club, Visible to public off, Confirmed, Entry settings: entry fee your personal balance + 5 (1245 today), Pay on the site on, Save. On the iPhone as yourself: join the list; a yellow **Pay R5** with "1240 credits from your balance"; Apple Pay and more, Pay R5: it lands, the entry reads "Paid · 1245 credits · …", your balance 0. As admin@: **Refund to credits** on your entry (asked first); your phone is told "1245 credits back for …". The entry now offers **Pay 1245 credits** (asked first): pay it. As admin@, set the status to Cancelled: a warning first, then a second notice. You end with 1245 credits and the R5 in PayFast. The shop's Pay R… needs a cart bigger than the balance: try it when someone short of credits orders at the bar |
| VP1 | **Deploy (`20261211154432_competitions_list_public` is pushed), then open `/competitions/` signed out** (11 Dec; `docs/systems/competition.md`, "The list") | Visible to public now puts a league or tournament on everyone's list, running or not, and the list opens signed out showing only those. Signed out in a private window: Public lists only public ones. Checked by tests `154`, `069` |
| PM9 | **Try on your iPhone: a lowered fee** (11 Dec; pushed and deployed 11 Dec; `docs/systems/payments.md`, "A changed fee") | **Tried 11 Dec on Test Payments, read on production:** set back to Automatic, Pay offered; 20 paid (17:50); raised to 50, told "30 more credits" (pushed in 2 s); the rest, 30, paid (17:51); raised to 100, told "50 more credits"; cancelled again, the 50 back with its notice (17:53). Entry settings looked at. **Still to try:** a fee lowered after paying (the difference back, with a notice), on a new test tournament or Test Payments once uncancelled |
| PM10 | **Uncancel Test Payments, then cancel it** (built, pushed, reviewed and deployed 12 Dec; `docs/systems/notifications.md`, "A tournament cancelled, and back on") | Cancel asks for the name, Uncancel takes its place, and everyone is told. Test Payments is cancelled now, so Uncancel comes first. The steps: † |
| PM7 | **PayFast's pop-up opens in euros: ask PayFast to turn off Multi-Currency Pricing on The Dive Club's account** (11 Dec; UV's screenshot: "EUR ▾ € 5.66" in PayFast's own header) | The site sends rand only; PayFast picks the currency from where it thinks the buyer is. Its Settings has no Multi-currency entry on this account, so only PayFast's support can switch it off. Until then a player can tap the total and pick ZAR |
| 4gn | **Push the waiting migrations (`20261210131229` among them); deploy; then set a tournament's status to Automatic and run its draw** (10 Dec; DECISIONS 10 Dec, "A tournament's status runs its life"; `docs/systems/tournaments.md`, "Tournament status"). Written for the 34K comp, which went back to Challonge on 12 Dec: try it on another | † |
| 4go | **Deploy, then on your iPhone: the Status card picked by tapping a column; then a card with a typed field, keyboard up (Event name; the Interested card's add box)** (10 Dec; page only; ui-list 282, 283; `docs/ui.md`, "Cards over the page") | The card's title and the bar on its top should stay in sight with the keyboard up, in Safari and in the installed app; tried headless with the keyboard simulated, never on a phone |
| TP3 | **Deploy, then fill a tournament's places; then push `20261210151652_venue_tile_confirmed_count_removed`, only once the site is live** (10 Dec; ui-list 193; DECISIONS 10 Dec, "Interested entries take no place: built"; `20261210141347` is on production). Pushed before the site, the old venue page would say "undefined of 16 confirmed" | On a tournament Open for entries with a maximum of 4, confirm 4, then put more names down as interested (a second phone, the add box, pasted walk-ins): all go in. The meter says "4 confirmed · 3 interested · 0 free"; I'm interested stays on, saying Full; Confirm my entry is gone; moving an interested player to Confirmed says the tournament is full until you raise the maximum. Checked on a private local copy (test `167`; the page in WebKit at 420, dark and light); **not on a phone** |
| 4gm | **Deploy, then open Basil's Friday Super Comp (4 Dec) as its director: "The draw has moved on", Update the draw** (9 Dec; page only; `docs/systems/competition.md`, "A changed result moves the draw on") | Match 1 was changed to Victor after Gqilaza went through; the pill names it and Update the draw puts Victor in Last 8 Match 1. Then a result changed on any match moves the draw itself |
| 4gj | **Push `20261207154642`, then `20261208064541`; then the one check of the new UI, page by page** (8 Dec; `docs/design/new-ui.md` §9) | Everything P1 to P9 built, in one list ordered by page (**first on it: choose tap the winner's look on `/sandbox/`**, §9.13): each row says where to look and what is there, with Claude's own choices marked and where to change them. On your iPhone first: the page checks run in WebKit on the laptop since 8 Dec (`tests.md`, "In WebKit"), which is the engine and not the phone. Nothing goes to `main` before it. The rows below that name a league's or a tournament's old screens were taken out on 8 Dec (those pages are gone); what is left below is about behaviour that still stands |
| 4gk | **Deploy, then leave a tournament's page and its TV page open through an evening** (8 Dec; page only; `docs/systems/competition.md`, "When a read fails") | The red "the change was made, but… Reload it" line should no longer appear when nobody changed anything; a missed read says its own line and clears itself; on the TV an error is a card for 3 s and nothing moves. Driven headless in Chrome (`competition-live`, `competition-tv-live`); **not looked at in WebKit** |
| 4gl | **Deploy (`20261209075739` is pushed), then watch a tournament's page on your phone, signed out, while a match is played on another** (9 Dec; `docs/systems/competition.md`, "Live") | Every change to the competition should show within about 2 s: a frame, the draw changed on your laptop, a rename; **and on a match's card left open** (a second frame scored on your laptop). With no match being played it reads every half-minute, as before. If the console says "live updates could not start" signed out, Supabase's Realtime setting for public channels is off. Driven headless in Chrome and WebKit (`competition-live-all`); **not on a real phone** |
| PC2 | **Deploy, then open a tall card and a short one on your iPhone, in Safari and in the installed app** (8 Dec; page only; ui-list 179, 180, 182; `docs/ui.md`, "Cards over the page") | Every card on the site. A tall one (Co-ordinators, Win condition): its top stops at the nav bar's bottom edge, the bar stays at its top as you scroll, and at the end the last thing stops a home bar's height above the foot. Then at the card's top keep pulling down: the card follows and closes. Rendered in Chrome and WebKit at 390, 420 and 1440 (`card-sits`); **the pull was played by a script, never felt under a finger**, and the 34px gap is Claude's number |
| PC3 | **Deploy, then open a tournament's cards as a player** (8 Dec; page only; ui-list 178, 183, 186; `docs/systems/competition.md`, "Who sees what") | On your own tournament: Status card, See it as a player. Then tap the name, the date, the venues, the co-ordinators, the tiles, the places, a round's name and a match: each card opens with "Only the people running this tournament can change it.", nothing on it moves, there is no Save. A started match's card shows the score rows with no arrows and Open the match page in yellow. The Status card's switch brings you back. Then the same signed out on a public one. Checked on the local copy in Chrome and WebKit at 390, 420 and 1440 (`competition-locked`, `competition-locked-match`); **what a locked control feels like under a finger is yours to say** |
| PC4 | **Deploy, then set a lag on your phone: a team night's frame, a frame from a match's history, a tournament match's card** (8 Dec; page only; ui-list 176; `docs/systems/leagues.md`, `docs/systems/matches.md`) | The lag is a small switch between the two players with the cue ball on its knob: tap its left end, its right end, its middle. It should follow your finger at once and stay there after the page re-reads. On a match's card and a frame in the history the middle sends it back and says why. Checked on the local copy in Chrome and WebKit; **never felt under a finger** |
| PC5 | **Deploy, then finish a singles match on your phone** (8 Dec; page only; ui-list 184, 185; `docs/systems/matches.md`) | On the stage, scroll down and back to the top: the bar comes with the scroll up, then slides away about a second after you reach the top, and the small arrow brings it back. On the finished match the card with Looks right / Something is wrong, Share and its line is the last thing on the page, under Details. **The other player now scrolls to the foot to answer**: say if the answer should stay higher. Checked on the local copy (`match-singles`), not felt under a finger |
| PC9 | **Deploy, then look at the switches, badges and tab rows on your phone, both themes** (8 Dec; styles only; ui-list 189; `docs/ui.md`, "Rounded rectangles; only a button is a pill") | Every switch, tick, badge, chip, tab row and the message pill has rounded corners, never a pill or a circle; every button is still a pill. Say which of the things left round should change: text fields, steppers, drop-downs, the status line, sliders, the league's bottom tab bar. Rendered in Chrome and WebKit on the local copy |
| PC10 | **Deploy, then clear one result in the middle of a draw** (8 Dec; page only; ui-list 187; DECISIONS 8 Dec, "Clear result clears the one match chosen") | A tournament with two quarter-finals and their semi-final played: on the semi-final's card, Clear result. The semi-final goes back to 0-0 with both players still in it, the two quarter-finals keep their scores, the winner leaves the final. Checked two ways on the local copy: the button on a first-round match (`competition-locked-match`), and a played semi-final cleared in the database in a transaction rolled back afterwards (its 5-4 off, both players kept, both quarter-finals' scores kept, the final's place emptied and its started match deleted). **The button on a later-round match was not pressed in a browser** |
| PC6 | **Deploy, then set a tournament's maximum on its Format card** (8 Dec; page only; ui-list 190; `docs/systems/competition.md`) | Format tile: Maximum entrants under the format's options; type 32, Save: the places over the players show 32 squares. Blank it, Save: no limit. Confirmed card, Entry settings: no maximum there any more. Checked on the local copy (`competition-run`) |
| PC7 | **Deploy, then open a tournament with many entries on a laptop** (8 Dec; page only; ui-list 191) | The players, Entries: Interested and Confirmed each lay their players in two or more columns of even length, Interested starting from the middle line; on your phone each stays one column. Rendered at 1440 and 420 on the local copy |
| PC1 | **Deploy, then name a tournament's season with Recurring off** (8 Dec; page only; ui-list 181) | Season name card, type a name, Save: it shows on the banner and still does after a reload. It was kept before and never drawn. Checked on the local copy (`competition-season-name`), which fails on the page as it was |
| HP1 | **Deploy, then open the home page on your iPhone, both themes** (12 Dec; its migrations are all on live; DECISIONS 12 Dec, "The home page starts again") | The five moving icons one under the other, each with its sport's name on it in grey, gone while it is open (ui-list 380), then the footer, no map; the menu, your banner, Personal details: your names and nationality keep on Save; **a tap on one fills the screen with it** (held upright it turns as it stretches; pockets stay twice the ball's width and the track its width), the game playing on, clear of the Dynamic Island; turn the phone while it is open and it fills the new shape; another tap puts it back; its lines as sharp as the cards' (ui-list 349); **on the pool table four cards fade in once it is full** (New 1 : 1 Match, New Team Match, Run a Tournament, Run a League; ui-list 347), in the baulk, in a row, a column once it lies down, the balls rolling over them, **each opening its pop-up, Demo over Create** (ui-list 353; try a 1 : 1 with Demo on, then a team match, then a tournament by its name); **under them on the cloth the affiliate clubs, picture and name, scrolling in the upper half, a tap opening the club's pop-up with a button to its page and its calendar** (ui-list 350, 354, 355); **in the lower one whom you follow, a line each, their footer at the right, the one whose match starts, ends or has a frame scored sliding to the top, a tap opening their profile** (ui-list 352; follow two or three players first); **at the far end four more, filled: Players, Tournaments, Leagues, Coaching and Officials** (ui-list 351); where each of those four goes, **Demo for a tournament and a league** (UV, 12 Dec: the switch is there, "We will wire them later"; the draw and standings are the database's, so it needs a design), **following events and clubs** (12 Dec, under way: the database and a club's Follow button are built; left: after the pop-ups (UV): an event's button, whose place is UV's, then what counts as news, which UV is changing, their cards, the live signals) and the other sports' cards are still to do; pool and snooker play the hero's shots (doubles, kicks, spin, position for the next ball) and look as they did; **every line 1px, as a card's** (ui-list 348), on every other pool table too (PC11); the bar hides as you scroll down and comes back as you scroll up. Your player QR shows nowhere on the site now |
| HP2 | **The new match pop-ups, on your phone** (13 Dec; ui-list 357, 358, 366–368) | Make a 1 : 1 without yourself, change it to doubles from its More card, score, delete it. Judge the look: the type's pictures, the preview over the sides. First: the migrations pushed, then `notify-card` deployed (`npx supabase functions deploy notify-card --use-api`), or the two players are not told |
| HP4 | **New Team Match, on your phone** (13 Dec; ui-list 369) | Make one three against two (the pop-up says 9 frames, 3 of them walkovers), score the six, submit: the other three go to the bigger team. Judge: two names over the players, the preview, More at the card's foot. |
| HP6 | **Teams in a tournament, on your phone** (13 Dec; ui-list 371) | On a test tournament: Team size 2 vs 2, Singles; two teams, a captain each; fill the draw, start; lock both lineups, score, submit. Judge: 4 frames to a match, shown on the Win condition tile |
| HP8 | **A demo from each New pop-up, on your phone** (13 Dec; ui-list 373, 374) | Home page, pool table, New Tournament, Demo, Running the Event, Create (no name needed); follow the guide, then start the match left to start and enter its score. The same with New League and New Team Match. Judge: the guides' words, all Claude's (`scripts/parts/guide.js`) |
| HP5 | **Pairs in a tournament, on your phone** (13 Dec; ui-list 370) | On a test tournament: Team size 2 vs 2, Doubles; paste walk-ins; make pairs on Confirmed; fill the draw, start. Judge: a long pair's name cut short in the bracket |
| HP3 | **Deploy: your clubs in yellow on the home page** (its migration is live) (13 Dec; ui-list 359; DECISIONS 13 Dec) | Signed in as The Dive Club's owner, its card is filled yellow; as a player in a league or tournament there, a yellow outline, and filled while a match of yours is being played. A 1 : 1 match started on the site has no club on it, so it fills none |
| PC11 | **Deploy, then look at the pool tables on your phone, in the light theme too: a finished match, a team night's card, a venue, a tournament's poster, its TV page and the wallpaper** (8 and 9 Dec; page only; ui-list 194, 196, 197; DECISIONS 8 Dec, "One pool table on every page", and 9 Dec) | Each is the tournament page's table, as it was when the new UI was built: a thin line, round grey holes, no glow, see-through balls with trails, its hard shadows; no soft shadow under a ball. What came with it, say if any is wrong: a table stops after two minutes untouched (never on the TV page or the wallpaper) and starts again at a touch; with less motion on every table is still; no markings on a banner. How the shadows follow the light: PC16 |
| PC12 | **Deploy, then tap things that wait on your phone, both themes, and open the tournament page** (9 Dec; page only; ui-list 195, 205, 206, 227, 228; `docs/systems/dots.md` §3, §7, §9) | The dots on what you tapped: inside a button (Add, a cross), small beside a search or a director's score (just after the squares), on the Status card's spot as it opens; on a match, on the score you gave a frame, not the info ring. On a toggle, on its knob; its icon a little bigger. No icon draws itself in. The tournament page opens under the diver's screen, which never comes back later. Not checked on a phone (WebKit at 390 only) |
| PC13 | **Deploy, then set the lag on a singles match on your phone** (9 Dec; page only; `docs/systems/matches.md`, "The new stage") | The lines between the Break card, the break's card, the special wins and the score cards should meet each card, also after the stars and pictures have come in, and stay joined as frames are given. They were drawn once and left behind when the cards moved inside the table. Checked in Chrome and WebKit (`match-new-stage`, a new step that moves the cards); **not on a phone** |
| PC16 | **Deploy, then watch any page on your iPhone for half a minute, then the match page** (11 Dec; page only; ui-list 333, 334, 342; DECISIONS 11 Dec, "No page card; the light on the screen's frames") | No card round a page; shadows glide, with no standing still and jumping (12 Dec: finer steps); a card standing still does not shimmer at its shadow's edge; (the payment card's logos hold still, seen on the phone 11 Dec); the side menu's words hold still, now the nav bar, menus and pop-up cards follow the light again; a pop-up card's title is whole, not clipped at the top by the bar's strip, and Checkout's lines have no pill (ui-list 338, 339); the shadow round the edge of the screen, hard since 12 Dec, moves with the light. Checked headless in WebKit; **not on a phone** |
| PC17 | **Deploy, then on your iPhone open the profile menu on the competition page and tap a match at once, several times, then the same on two other pages** (11 Dec; page only; ui-list 337) | Each tap should open what it names the first time. The rows were replaced on every opening, so a tap could land on a row being swapped out; now only a change redraws them. Every item answered in WebKit on six pages; **the lost tap was never reproduced headless** (it needs a finger held while the row is swapped). If one still fails, say which item on which page |
| PC15 | **Deploy, then tap Share on a tournament's QR card on your iPhone, send it to yourself in WhatsApp, and scan the code from the chat** (10 Dec; page only; ui-list 278, 279; `docs/systems/competition.md`, "The TV page") | The share sheet should open at once with a picture (the event's picture, the name centred, date, venues, co-ordinators, the status as a full-width card, the four tiles, the QR box with thediveclub.org/T-… in yellow) and the message as its caption, the short link last; the card says the message is copied. If WhatsApp sends the picture without it, paste in the caption box and say so (an iPhone's WhatsApp is reported to drop it). If it says "tap Share again", say so. On a computer it downloads and copies the message. Checked headless in Chrome and WebKit, dark, light and a league season, the code read from a 540-wide compressed copy; **not on a phone, a real event picture or real faces** |
| PC14 | **Deploy, then watch the pool tables on your phone: a finished match, a banner** (2 and 10 Dec; page only; `/sandbox/table/` to tune again) | Your values from the sliders page on every table: side off cushions 0.85 → 0.30, topspin and backspin taken off by a cushion 0.70 → 0.85 (Cushion grip now side spin only), topspin and backspin fading on the cloth 2.7 times as fast. Before them, 2 Dec's: cloth speed 3 → 2, cushions taking spin 0.4 → 0.7. Checked only that every table still plays on the local copy |
| 4gi | **Deploy, then open a tournament's TV page from its QR card, on the TV** (7 Dec; page only; `docs/systems/competition.md`, "The TV page") | † |
| 4gh | **Push `20261206100348`, deploy, then scan a tournament banner's QR signed out, and press Add on Co-ordinators on a new tournament** (6 Dec; DECISIONS 6 Dec) | The QR opens `/competition/?c=`, a hidden poster or not (signed out, a tournament not visible to the public asks for a sign-in); Add before the name is saved says to name it first. Tested (066, 144, `competition-run`) |
| 4gg | **Deploy, then try the new dots on a phone** (5 Dec; page only) | † |
| 4gf | **Push `20261204175408`, `20261205002739`, `20261205002934`, `20261205003207`, `20261205160104`, deploy, then run a test tournament on `/competition/`** (5 Dec; the tournament page, the port and the switch: every tournament link opens it; **push before deploying**) | † |
| 4gd | **Set two venues' table counts on each venue's page** (the + after its tables, since 8 Dec; 3 Dec; `docs/design/competitions.md` §8) | Randpark Ridge lists 20 tables, but BC's draw used table 21. Basil's has no count, but Summer Singles used tables 1 to 3. The move makes each venue's tables from its count |
| 4fz | **Deploy, then open a live match on your phone as one of its players** (2 Dec; DECISIONS 2 Dec, "How to score"; `docs/systems/matches.md`, same name) | Page only, no migration. The screen dims round the lag rings (while the lag is asked), then the scores, then slide to undo (the page scrolls down to it), then the whole stage; each tap moves on, the last closes it, and no tap scores or answers the lag. Open the match again: nothing. Menu › **How to score** shows it again. A watcher sees neither. Driven headless on the local copy at 420×860, 375×667 and 844×390; **not on a real phone**; the service worker may hold the old page at first |
| 4fy | **Deploy, then clear BC Demo's final** (2 Dec; DECISIONS 2 Dec, "Clear result steps back; a match can be rewired"; `docs/systems/tournaments.md`, "Clear result") | ⋯ › Clear result on the final: Winner of SF 1 v Winner of SF 2 again, arrows in, its match gone; then on SF 2: Test4 and UV out, QF 3 and QF 4 reopened. Drag a slot onto a match with a score: the question says it is deleted, then it rewires |
| 4fx | **Play a tournament through with auto-progress on** (2 Dec; DECISIONS 2 Dec, "A match starts when a result gives it both players"; `docs/systems/tournaments.md`) | The first semi-final starts by itself once both its players are known, with nothing else in round 2 started; the final starts once both semi-finals are won. Two bye players meeting in round 2 wait for Start match. Tests pass |
| 4fw | **Deploy, then win a tournament match on a phone with Run the draw closed** (2 Dec; **push before deploying**; DECISIONS 2 Dec, "A tournament match locks when it is won"; `docs/systems/tournaments.md`, Progression) | Open to dispute, then locked: the deciding frame submits with no question, the card locks, "Match over. The result is in.", and the winner is in the next round on the TV without a director touching anything. Then correct it from the draw (⋯ → score → Lock it). Tests pass |
| 4ft | **Try the cue ball on a tournament** (2 Dec; `20261202101234_tournament_draw_breaker_from_score`; `docs/systems/tournaments.md`; the arrivals half is now 4fx) | On the TV, step a director's score up on Rounds: the cue ball moves with it (lag home, 0–1 away, 1–1 home). Tested (137), not seen on a screen |
| 4fp | **Decide: fix the bye left in round 2** (2 Dec, found by Claude; **hit tonight**, see 4gb) | When a knockout's bye is filled by the next confirmed player, the bye's player stays in round 2 too, so they appear twice. `private.tdc_follow_entrants` step 2. Annual Scotch Doubles' draw was made on the page, not by a migration, and three teams are in round 1 and round 2 at once |
| 4fm | **Mark each row below tried or drop** (2 Dec) | A pass with Claude, a list of ids at a time; a dropped row comes out here and in `STATUS-detail.md`. §2 and §3b too (`/match-v2/` is gone) |
| 4fl | **Deploy, then answer the lag on a match** (30 Nov) | † |
| 4fj | **Deploy, then open Basil's draw on Run the draw; and run the backfill list** (30 Nov) | † |
| 4ff | **Open Summer Singles' Fixtures** (30 Nov) | † |
| 4fd | **Deploy, then run a Swiss night** (28 Nov) | † |
| 4fc | **Deploy, then run groups then knockout** (28 Nov) | † |
| 4fb | **Deploy, then run a round robin** (28 Nov) | † |
| 4fa | **Deploy, then run a double-elimination night** (28 Nov) | † |
| 4ez | **Deploy, then buy a knocked-out player back in** (28 Nov) | † |
| 4ex | **Deploy, then play a match on a phone and in the installed app, and look at the finished match** (28 Nov) | † |
| 4ew | **Deploy, then confirm players on a new tournament and watch the draw** (28 Nov) | † |
| 4ev | **Deploy, then make a tournament and open its poster signed out** (28 Nov) | † |
| 4eu | **Deploy, then open a match's settings** (28 Nov) | † |
| 4et | **Deploy, then open somebody's profile on Compare** (28 Nov) | † |
| 4es | **Deploy, then score a tournament match on the draw and look for it** (28 Nov) | † |
| 4er | **Deploy, then open a player's profile** (28 Nov) | † |
| 4eq | **Deploy, then open Profile › Account › Where you're signed in** (28 Nov) | † |
| 4ep | **Deploy the site, then paste a messy walk-in list** (28 Nov) | † |
| 4ep | **Check the Redirect URLs, deploy, then try the sign-in card** (28 Nov) | † |
| 4eo | **Deploy the site, then sign a TV in with your phone** (28 Nov) | † |
| 4em | **Deploy, then try Scan a code on two phones, an iPhone in the installed app above all** (28 Nov) | † |
| 4ek | **Try the QR small-dot look and the rectangle on `/sandbox/qr/`** (28 Nov) | † |
| 4ej | **Deploy, then scan the new QRs with a phone: the Add credits card and an order** (28 Nov) | † |
| 4ee | **Deploy, then open Basil's draw** | † |
| 4ee | **Deploy, then make a wallpaper and open it on a TV** (27 Nov) | † |
| 4ec | **Deploy, then use the site as usual** (27 Nov) | † |
| 4dx | **Deploy, then change a frame from two phones on a league night** (25 Nov) | † |
| 4dv | **Deploy, then make Basil's Friday Super Comp recurring** (25 Nov) | † |
| 4du | **Open Summer Singles** (25 Nov) | † |
| 4dt | **Run `npm install`, deploy, then open Taom Chalk on `/shop/`** (25 Nov) | † |
| 4ds | **Deploy, then open `/shop/`** (25 Nov) | † |
| 4dr | **Deploy, then open Basil's poster** (24 Nov) | † |
| 4dq | **Deploy, then look for venue pictures** (24 Nov) | † |
| 4dp | **Deploy, then open a tournament poster** (24 Nov) | † |
| 4do | **Deploy, then regenerate a poster and tap its players** (24 Nov) | † |
| 4dm | **Deploy, then run the bar from `/staff/orders/`** (24 Nov) | † |
| 4dl | **Deploy, then order from the shop** (24 Nov) | † |
| 4dk | **Deploy, then give a tournament a picture** (24 Nov) | † |
| 4dj | **Deploy, then open a tournament poster** (24 Nov) | † |
| 4di | **Deploy, then stock the shop** (24 Nov) | † |
| 4dg | **Deploy, then buy credits at the bar** (24 Nov) | † |
| 4df | **Deploy, then make a singles league and play a night** (19 Nov) | † |
| 4de | **Deploy `notify-card`, deploy the site, then play a 2 v 2 on four phones** (19 Nov) | † |
| 4dd | **Look at the Shop page** (19 Nov) | † |
| 4dc | **With 4db: tap the yellow Share button above Raise a dispute and look at the picture's new layout** (19 Nov) | † |
| 4db | **Deploy, then open a night's scorecard on your phone and on a computer, and tap the picture icon in the signatures' top-right corner** (19 Nov) | † |
| 4cz | **Deploy, then watch a banner and the home page's table on your phone: the new feel** (18 Nov) | † |
| 4cx | **Deploy, then watch a banner and the home page's table on your phone** (18 Nov) | † |
| 4cw | **Deploy, then open a night at lineups as somebody not in the match, as a player in it, and as a captain** (18 Nov) | † |
| 4cv | **Deploy, then open a night's scorecard on your phone and a computer** (18 Nov) | † |
| 4cs | **Deploy, then on your phone in a browser open the home page, then another page** (18 Nov) | † |
| 4cr | **Open your profile menu: The Apprentices v Break and Blaze is gone from it** (18 Nov) | † |
| 4cq | **Deploy (with 4cp), then open a night at lineups as a captain, on your phone and a computer** (18 Nov) | † |
| 4cp | **Deploy, then open a night at lineups as a captain, then as a player who is not captain** (18 Nov) | † |
| 4cm | **Deploy, then open a night at lineups as a captain, and as a player; then a league's Season and Fixtures tabs** (18 Nov) | † |
| 4cj | **Deploy, then pull down at the top of a few pages on your iPhone, in Safari and in the installed app** (17 Nov) | † |
| 4ci | **Deploy, then watch a banner and the home page's table on your phone** (17 Nov) | † |
| 4ch | **Deploy, then glance at the banners and team names on your phone and a computer** (17 Nov) | † |
| 4ce | **Deploy, then sign in with an account missing a surname** (17 Nov) | † |
| 4cd | **Deploy, then open The Dive Club's venue page** (17 Nov) | † |
| 4cc | **Deploy, then open the menu: Affiliate Clubs** (17 Nov) | † |
| 4cb | **Deploy, then open The Dive Club's venue page signed out, then as admin@thediveclub.org** (17 Nov) | † |
| 4ca | **Deploy, then try the Venues field and your profile's Credits** (17 Nov) | † |
| 4bz | **Deploy (after 4bv's push), then sign in and open the profile menu** (17 Nov) | † |
| 4by | **Deploy (after 4bv's push), then open a signed scorecard as a player and as a captain, and a live one as a player** (17 Nov) | † |
| 4bx | **Deploy (after 4bv's push), then as a player (not a captain) open a scorecard with your frame in Now and next** (17 Nov) | † |
| 4bw | **Deploy (after 4bv's push), then open a player's profile on your iPhone: all three tabs** (17 Nov) | † |
| 4bv | **Deploy, then play a frame's lag and result from two phones** (17 Nov) | † |
| 4bu | **Deploy, then open a scorecard on your phone and a computer: sessions, Now and next, head to head** (17 Nov) | † |
| 4bs | **Deploy, then open a scorecard on your phone: head to head** (17 Nov) | † |
| 4bt | **Deploy, then watch a page with cards on your phone for half a minute** (17 Nov) | † |
| 4bo | **Deploy, then open a round-6 card before the lineups lock** (16 Nov) | † |
| 4bn | **Deploy, then look at 8-Ball Mainstream's settings and a round-6 card** (16 Nov) | † |
| 4bm | **Deploy, then on your phone and computer: the pool tables pause** (16 Nov) | † |
| 4bl | **Deploy, then use the installed app as usual: does it still refresh by itself? And look at a signed scorecard** (16 Nov) | † |
| 4bk | **Deploy, then open a scorecard as a captain on your phone: signatures, sessions, head to head** (16 Nov) | † |
| 4bj | **Deploy, then open a scorecard on your phone: the team names in the banner** (16 Nov) | † |
| 4bi | **Deploy, then look at the footer and both calendars** (16 Nov) | † |
| 4bh | **Deploy, then look on your iPhone: team names, the installed app after the keyboard, and the screenshots' faults** (16 Nov) | † |
| 4bg | **Deploy, then paste https://thediveclub.org/L-BC8MTL into WhatsApp** (16 Nov) | † |
| 4bf | **Deploy, then sign in on the installed app and close the home page's card** (16 Nov) | † |
| 4be | **Deploy, then look at the sponsor banner and the Matches card on your iPhone** (16 Nov) | † |
| 4bd | **Open the home page: the logo and the markings first** (16 Nov) | † |
| 4az | **Look at the colours and the profile menu** (16 Nov) | † |
| 4ay | **Open `/install/` in Chrome on your iPhone** (16 Nov) | † |
| 4ax | **Deploy, then change a short code as a second LD** (16 Nov) | † |
| 4aw | **Deploy, then sign in as a league player** (16 Nov) | † |
| 4as | **Deploy, then try getting the app on a phone** (13 Nov) | † |
| 4ar | **Deploy, then look at full names** (12 Nov) | † |
| 4aq | **After 4ap: deploy, then open a card before and after the lineups lock** | † |
| 4ap | **Deploy, then set a lineup and look at a night with a reserve** (12 Nov) | † |
| R1 | **Bringing Rivonia 8MTL onto the site: imported into production 11 Nov, for UV to look at** | † |
| M3 | **Look at the battery measures on a phone** | † |
| LT1 | **Deploy, then open a league season's page on your phone** (9 Dec; page only; ui-list 251 to 253; `docs/systems/competition.md`, "The night strip") | Under the tiles: the night strip, the night's fixtures with "Table n" under each (all its tables where it has more than one), the Tables card, then the players or teams. A tournament's page is as it was. Checked on the local copy in Chrome and WebKit (`competition-nights`; a fixture on two tables looked at once by hand) |
| SC11 | **Deploy, then score a team night on your phone** (9 Dec; page only; ui-list 254, 256, 259 to 277; `docs/systems/leagues.md`, the captain's scorecard) | Each frame: the lag's switch (L) with the win's under it (W, the special wins as stops beyond it), filled whole once set; tap a picture and the win's switch follows; move the win's switch and the picture follows; its middle clears. H1 and A1 beside the pictures (on the heading line in Now and next). The banner as the competition page's; Head to head and By session one team at a time, history blocks, names and Won frozen; Share's picture in light. Lock the lineup at the end of the card; Sign in the signatures at the end of the result; nothing fixed at the foot unless the card is saying something. Checked on the local copy in Chrome and WebKit (`match-team-night`); **never felt under a finger** |
| M4 | **`20261209112347`, `20261209121219` and `20261209132123` are pushed (production's list, 10 Dec; a director's rule change reaches matches under way, a disputed card keeping its rules: Talyah Demo's breaks, switched on again on its page, reach Anisha v TestFour), then play a match on `/match/`'s new stage on the phone** (9 Dec; on `production`, not deployed) | The match card re-imagined on the pool table, wired: lag (None between the players), break (a tap on the chosen one clears it: refused with "nothing is not a break event" until the migration is pushed), special wins, scores (with no lag too); the history block (numbers, break words, times, scores; a tap opens the frame's card as connected cards), the stars over the pictures, Timing and Stats folded cards, the Scorecard last in the table, Delete match only on a social match, the table fitting the screen with its content scrolling inside, How to score's four new steps, the tournament banner as tall as the nav, More last in the table, and the post-match page (the new stage without its controls, frames locked, Timing and Stats open; check `match-new-final`) (`docs/systems/matches.md`, "The new stage"). Untried here: the special wins and a frame really scored (no live match in the local copy). More opens from a button last in the table. Checks `match-new-stage`, `match-new-history`, `match-new-competition`. Also to try: a director tapping a frame's square in a tournament match card's history (`competition-frame-card`), and a tap on a player's picture or name on the stage (`match-new-player`) |
| M2 | **Play a match on `/match/` with the new stage, both ways up** | † |
| 000000000000000000 | **Look at the profile menu** | † |
| 00000000000000000 | **Deploy, then try the break event saved on the match** | † |
| 00000000000000000a | **Look at `/match/` with settings off, and the scores** | † |
| 0000000000000000 | **Play a match on `/match/` with the new look on your live server, both ways up, before anything is deployed** (30 Oct) | † |
| 0000000000000 | **Deploy, then give a team a picture** | † |
| 00000000000 | **Deploy, then sign both sides as Owner@TDC** | † |
| 0000000000 | **Try the undo rule** | † |
| 000000000 | **Try Tables available** | † |
| 00000000 | **Try the live scores, and the refusals** | † |
| 0000000 | **Deploy, then give a league a picture** | † |
| 0000 | **Deploy, then try the referee** | † |
| 00b | **Retest the merge** | † |
| 00a | **Try A4** (pushed, confirmed 24 Oct) | Nothing to see: the card sends neither of the things it refuses. Record one result and one lag on Team 0 v Team 3 (frame 15 has Thabo Mokoena in it, who has since moved to Team 2; it must still save) |
| 00 | **Deploy if not done, then try A2/A3** | † |
| 0a2 | **Try the team limit** | † |
| 0a3 | **Finish the night on the new card** | † |
| 0b | **Play a singles match straight after pushing** | † |
| 0c | **Retest Name Down → In the League** | † |
| 1 | **Play through sections 8, 11, 12, 13 and 14 of the test plan** | Several builds are proven only against a scratch database. The logic is verified; a real league night is not |
| 2 | **Retest the walk-in merge via `/staff/link/`** | The one thing left that could lose real data. Changed on 21 Oct and again on 24 Oct (A5), so earlier testing no longer counts. Now covered locally by `028_merge_players`; the steps are in 00b |
| 3 | **Enable the signup bot check** (Turnstile or hCaptcha) | Self-entry currently rests on a confirmed email address alone. The bot check is the other half of "a verified account" |
| 4 | **Paste a link after deploying** (3 Nov) | † |
| 4b | **Look at the dive on the phone** | † |
| 4c | **Look at the footer** | † |
| 4d | **Deploy, then look at a player's page** (5 Nov) | † |
| 4e | **Deploy, then try Open for entry** (5 Nov) | † |
| 4z | **Deploy (`20261105214625` pushed, confirmed 6 Nov), then watch the feed** (5 Nov) | † |
| 4aa | **Deploy, then edit the titles** (6 Nov) | † |
| 4ab | **Look at the neumorphism page** | † |
| 4ac | **Short links, being built in steps** (9 Nov) | † |
| 4ah | **Deploy, then open a player's short link** (10 Nov) | † |
| 4ai | **Deploy, then sign up** (10 Nov) | † |
| 4ao | **Deploy, then open a team card in each state** | † |
| 4ae | **Look at the banners** | † |
| 4y | **Deploy (`20261105212922` pushed, confirmed 5 Nov), then stop following somebody** | † |
| 4x | **Deploy (`20261105205913` and `20261105211524` pushed, confirmed 5 Nov), then open the profile menu** | † |
| 4w | **Deploy (`20261105205913` pushed, confirmed 5 Nov), then follow somebody** | † |
| 4v | **Deploy (`20261105203829` pushed, confirmed 5 Nov), then look for the venues** | † |
| 4u | **Deploy (`20261105204243` pushed, confirmed 5 Nov), then open the profile menu** | † |
| 4t | **Deploy, then choose venues** | † |
| 4s | **Enter the hours** | † |
| 4o | **Deploy, then look at a tournament's poster** (5 Nov) | † |
| 4a | **Look at the light theme on the phone** | † |

---

## 1a. From the 23 Oct audit

Found in a read-only review of every migration, the front end, the edge functions and the build. **Each was checked against the latest code.** The full write-up is the "project-wide audit" doc in the claude.ai project.

### Fix before the next real league or tournament night

| | Where | What happens | Fix |
|---|---|---|---|
| A2 + A3 | `tdc_update_match_settings`, `tdc_set_match_time` | A player could change a competition match's rules after approval (e.g. approval off, which unpublished it), or move it and its lineup cutoff | **Pushed (`20261024082447`); `match.js` deploys with the site.** UV to try it (§1, 00). Directors only, never once settled; the lag winner stays with the players |
| A4 | `tdc_record_frame`, team matches | A sent player list could put anybody into a team frame, and being in a frame grants edit rights | † |
| A5 | `private.tdc_merge_players` | Missed `tbl_league_match_squad`, `tbl_league_match_order` and `tbl_notification_prefs`; a merge emptied lineups and reset notification settings | **Pushed (`20261024090641`, confirmed 24 Oct); UV to retest (§1, 00b)** (`docs/systems/foundations.md`). All 22 references handled; on a clash the account's row wins |

### Before more real players join

| | What | Notes |
|---|---|---|
| B1 | **Privacy policy and terms** | † |
| B2 | **Direct reads of personal data** | **Built 27 Nov (§1 4ec):** paid and every director's or dispute note hidden from direct reads, column by column (`docs/systems/foundations.md`, "Private columns"). **Full names stay readable: UV, 27 Nov, option A** (shown to signed-in players by design) |
| B6 | `tdc_remove_entrant` | **Built 27 Nov (§1 4eb):** someone who has played or was awarded a fixture is marked withdrawn and kept; anybody else is removed as before |
| B7 | `notify-card` | † |
| B9 | **Account deletion** | Decide the flow (POPIA). Also see §6 on deleting an account leaving a league player behind |

### Before public launch

| | What |
|---|---|
| C1 | **Backups and one test restore** — UV, 23 Oct: once functionality is complete and the site is ready for public use. **The first dump and test restore done 3 Dec** (`docs/systems/tests.md`, "Backing up production and proving the backup"). Supabase keeps a nightly backup for 7 days (Pro). A routine after launch still to settle |
| C2 | A "local only — never `config push`" warning at the top of `supabase/config.toml` (it holds `127.0.0.1`, 6-character passwords, confirmations off) |
| C3 | A Content Security Policy meta tag in `layout.html`; move the inline service-worker registration into a script file |
| C4 | Real `404.html`, `robots.txt` (hide `/staff/` and `/sandbox/`) and `sitemap.xml` — all empty today |
| C5 | Service worker: cache scripts and styles so an offline reload of `/match/` keeps the offline queue; stop caching error pages |
| C6 | Define what the platform is for, and what "free" covers, **before involving other clubs** (UV, 23 Oct) |
| C7 | The director's guide, `docs/product/running-a-tournament.md`, before the first outside venue |

Lower-priority audit items are in `docs/BACKLOG.md` §7.

---

## 2. In progress

| Area | Chat | State |
|---|---|---|
| Wallpapers | Wallpaper, 27 Nov | † |
| The dots | Dots | † |
| The 1v1 score input | Score input | † |
| The install tutorial | Install tutorial | † |
| Admin pages, one job each | Admin pages | † |
| The Manage page: how anyone creates and runs a tournament or league | Manage, 3 Dec | **Being designed on `/sandbox/manage/`** (UV, 3 Dec), a look only. The Sport step's four moving icons, and the tap that turns one into a banner holding the event's details (3 Dec); shadows on test. Create Event on `/sandbox/manage/create/` (UV, 3 Dec), the pool table only, played and drawn as the hero's; a tournament created and edited in place by pop-up cards (4 Dec): every banner part has its card, on a dummy tournament; the series line is the season's name (UV, 4 Dec); date and time with its calendar card, the win condition, discipline and format, a card each under the banner opening its pop-up, the team size as a card (1 vs 1 or X vs X); the players as a player sees them, Confirmed and Interested, each list managed in its own card (add an account by a tap on a search result, its picture shown, or, with team size above 1, a team; walk-ins pasted, a name a line; a player's card and a team's screen for Paid, move, withdraw, remove, and a team's players; all kept at once) (4 Dec); under them the match settings, the default draw's bracket for the confirmed players, a round's or a match's win condition set in its card, every format drawn, a double knockout ending with a Double Life (the grand final, renamed) or a Plate, Run the draw (Shuffle and fill, an animated shuffle, Start round, drag, the status question) and a match's card (Start, scores, lag, Publish, W/O; winners on) for knockouts (4 Dec); entry settings on the Confirmed card, progression on Format, how a side plays and reserves on Team size, a team's players ordered with captains, the status badge under the picture (4 Dec). The collapsed banner waits on UV |
| **The tournament page, built as designed** (UV, 4 Dec) | Tournament page, 4 Dec | `/competition/?c=` does what `/sandbox/manage/create/` does on the real database, in 14 steps (`docs/design/competition-page.md`; process `in-place-editing.md` §4). **Step 0 done 4 Dec** (plan, ledger, 36 questions in §8.0, the local switch and page check). **Step 1 done 4 Dec:** the banner and tiles from `tdc_competition_view`, the card, banner and tiles moved into shared parts (`scripts/parts/`, `parts.css`) the sandbox draws too; Q1–Q4 answered. **5 Dec, the port** (UV: "My new UI but all functionality working with the live DB"): steps 2, 3, 4, 6, 7, 8, 10, 11 built onto the live functions, every write proved on the local copy (4gf to try). **5 Dec, the switch** (UV): every tournament link opens it, every old address forwards (the TV's frame excepted), the compact switch over the standings. **Left:** teams (5), the Plate (9), timed matches (12), §8.0 (c) of the plan; a home for the poster settings, and links to the TV page and the poster (left out, UV 5 Dec); seeds and inserting a round later (BACKLOG, UV 6 Dec). Opus |
| **The new UI across the site** (UV, 6 Dec) | New UI, one chat a prompt | The tournament page's way of working taken to every other page, in nine prompts with one check by UV at the end (`docs/design/new-ui.md`: its §0 how the run works, §8 the ledger, §9 what UV looks at). Work stays on `production`; nothing to `main` and no migration pushed until that check. **P1 done 7 Dec:** the new parts in shared code (`scripts/parts/`, `parts.css`) and on `/sandbox/`, the 5 Dec rule tree moved into the parts, the match page's message pill through the shared part (proved the same). **P2 done 7 Dec:** on the tournament page a match's scores as squares beside the number boxes, the places meter, every match setting on a card (Breaks, Timing, Scores and approval), what can be tapped outlined once, See it as a player; no migration (test `150`). **P3 done 7 Dec:** a league season opens at `/competition/?c=<season id>` (banner and its cards, tiles, players and the person screen, entry settings, standings, Details and Rules, Ready to begin), every write through today's league functions; one migration (test `151`); the old league pages untouched; what is for UV is in `new-ui.md` §9. **P4 done 7 Dec:** the night strip, the chosen night's matches (Rounds view and the season's cross table), the league match card (scores as squares, Publish, W/O, Clear result), the night's card with its own rules, Run the night (Make the schedule from the season's settings), the Tables card; the old league addresses forward to `/competition/` and `/leagues/new/` opens a blank league page; one migration (test `152`). **P5 done 7 Dec:** team leagues on the new page (the teams on the Confirmed list, a team's screen with its order, captains, add box and picture, Move to a team, the Team size card with the lineups tree and Who meets whom) and the other two season formats (a night as a tournament of its own with its places counted into the table by the podium's points; Who's here and Pair them); one migration (test `153`). **P6 done 8 Dec:** on `/match/` the More pop-up is the pop-up card with the four tiles opening the competition's own cards (now the shared `parts/rule-cards.js`), When on the date card and a Details card, the settings panel gone; every notice on the message pill; Final score as squares; New Match is `/match/?new=1` (two places, the tiles, the date, Start) and `/matches/new/` forwards; a team night's scorecard is drawn on `/match/?m=` (ordered rows with squares, the other side face down, Lock and Sign on a yellow pill at the foot, icon switches, folds), its rules untouched, and `/leagues/card/` forwards; no migration. **P7 done 8 Dec:** a player's profile changed in place by its owner (picture, names; Form as squares, the filters one switch, leagues as small banners, a Details card) with the Account card from the profile menu in place of `/accounts/profile/`; a venue changed in place (cards for each part, hours on the week strip and hour bar, tables as a row with a +), its Settings tab gone; the shop edited on the shop by its owner (categories dragged, + to add, an Owner section on a product) and credit pricing on the Add credits card; `/staff/` as Scan or search onto the person's card (Verify ID, credits, Redeem a code, Link, Their orders, a new walk-in from the search), six old staff pages forwarding, Top-ups and Verifications rows opening cards; today's `tdc_` writers and permissions only, every money write read back in the ledger; no migration. **P8 done 8 Dec:** `/competitions/`, one list for leagues and tournaments (small banners, the racks as filters, Singles / Teams, Active only), `/leagues/` and `/tournaments/` forwarding; My Matches as rows in their states' colours with an icon switch; the TV page for a league too (the night strip on its side) and one my-match page for both, the old follow and my-match pages forwarding and the old draw page's frame gone; the shell's strips, the home page's Get the app and the signed-out line on the message pill, the home page's you-and-star in the person screen's look, Compare / Profile an icon switch, Share on the QR card; the outstanding page emptied (16 sets left, 32 kept on `/sandbox/kept/`); the old league and tournament pages' scripts, includes and stylesheets deleted; every page swept as seven kinds of visitor (`check.mjs sweep`); `new-ui.md` §9 one list by page; one migration (test `154`). **P9 done 8 Dec:** tap the winner (`scripts/parts/winner.js`, `new-ui.md` §3.4) with its look as switches on `/sandbox/`, as UV gave no notes, and one constant (`TDCWinner.LOOK`) for what the live pages draw; in place of the L and W switches on a team night's frames, of the menu under a cell in a match's frame history (a frame's card), and of the two buttons for the lag on a competition's match card; every rule and every write as it was; SC7, SC8 and MT11 off the outstanding page (13 left); no migration. **Left: UV's one check (4gj).** |
| The site in the new design (UV, 4 Dec) | New design, 4 Dec | `/sandbox/` is the design as it stands (the create page's banner, settings cards, players and bracket, then the new parts a card each). **The outstanding page was emptied on 8 Dec** (`new-ui.md` §10): of its 164 sets 116 came off, 32 the design keeps as they are moved to `/sandbox/kept/`, and **13 are left on `/sandbox/outstanding/`** (P9 took tap the winner's three): the owner's title and points tools (five, "later"), and eight of the team scorecard and the match page that wait for UV's word (§6, "The scorecard on the match page"). The palette editor (`scripts/sandbox.js`) and the other `/sandbox/*` pages are not linked from `/sandbox/`: UV to say whether they stay |

---

## 3. Next up

In the order it probably makes sense.

| | What | Notes |
|---|---|---|
| DM1 | **Try a league's PDF in a demo on your iPhone** (14 Dec; `docs/design/demo-in-the-phone.md`) | Details, Rules: it may refuse to open a file kept in the browser. All six steps are built and the last migration is pushed |
| AI1 | **AI import: a picture for the player's own AI, and a link back that fills in a card or an event** (UV, 13 Dec; `docs/design/ai-import.md`, its state in §6) | **Live for a single elimination, as a demo; nothing can be kept yet.** Left: Keep it, double elimination (the 34K comp needs both), the other formats, the picture and its button. Small: no game on the sheet shows as 8-Ball. **UV to say:** what comes next, and whether doubles come in as real pairs |
| PN1 | **Shared elements site-wide: the ones after a person's picture and name** (UV, 15 Dec: "go with all your recommendations") | Being built one at a time, a commit each; what is left is the table † |
| WC1 | **Connecting a walk-in: which other pages get it** (UV, 13 Dec; ui-list 362) | Built on `/competition/` (15 Dec, `connectBox`). UV wanted it on every page that shows a walk-in to somebody who may connect them; which those are is not settled |
| PM11 | **A service charge on every online payment, the same at every club** (UV, 12 Dec; DECISIONS 12 Dec) | Decided, the amount and whether UV's fee is part of it open. Before Stage 5 (connected clubs), at The Dive Club first. Touches the top-up (the charge kept apart from the credits), PayFast's form, the notice's and the late check's amount checks, the R5 minimum (then on the total), Checkout and the payment card (the charge and the total before Pay), the receipt, and the Terms and Refunds pages. **How it is added is reopened (12 Dec):** iKhokha's and PayFast's terms both forbid a charge on top for paying through them (DECISIONS 12 Dec), so it is put to UV as part of the one price shown, the same online or in cash. The lawyer confirms the wording. PayFast's fees, its price page 12 Dec, without VAT: card, Apple, Google and Samsung Pay and Zapper 3.2% + R2; SnapScan and Scan to Pay 3.5% + R2; Instant EFT 2%, R2 at least; R8.70 a payout to the bank; R2 a refund |
| PM12 | **Other clubs take money directly: iKhokha first, no credits, no shop, their own policies** (UV, 12 Dec; DECISIONS 12 Dec; `docs/design/payments.md` §0) | **Needs design with UV (Opus, new chat)**, then replaces Stage 5. The pieces: a payment in rand with no credits behind it; the PayFast parts of the payments function, the payment card and the accounts card put behind one shape that iKhokha fits too; the venue's settings menu (what it takes money for, its account, a policy on each); who is owed a refund. **Waits on:** what clubs may take money for first; whose iKhokha account it is tried on (it has no test mode). Its documentation and terms are read (12 Dec, the design §0). The agreement's draft waits until this can be shown |
| PM6 | **The payment card's other locked waits have no time limit of their own** (11 Dec, found fixing PM4; UV: a row for later) | Starting (the payments function slow to answer, or PayFast's `engine.js` slow to load) and Paying (PayFast's pop-up never reporting back) keep the card locked until they answer; the dots say "no answer" after 20 s, but no Close. Not what UV hit; leaving for PayFast's own page has its 60 s since PM4 |
| PM5 | **PayFast's live transaction history answers 403, so the late check cannot run on live** (11 Dec; on hold, UV 11 Dec: the email to PayFast not sent for now; Live goes ahead without it) | † |
| TP4 | **A director unlocks a finished match's card for its players** (UV, 8 Dec; ui-list 188; DECISIONS 8 Dec, "UV's rulings on five questions") | Not built. Ruled: Unlock is the card's Send back, offered on a published match too; the winner stays in the next round until the new result is in, and the next round changes only if the winner does. **Needs a migration, not the page alone.** A local test, 8 Dec, in a transaction rolled back: a result the players' card published is unlocked by Send back today (pgTAP 014); a score the director typed and published is not (after Send back the card still read published and locked, the typed score standing with its own published time, which `tdc_reject_card` does not touch); the same match published again the other way left the next round's match, already started, with the old winner. Not tested: whether a sent-back result takes its winner out of the next round at the page's next `tdc_resolve_draw` (`tdc_fixture_outcome` gives no winner while a match is not published), which the ruling says it must not |
| RD1 | **Competitions: one model for leagues, tournaments and team play** (UV, 2 Dec) | **Design settled 3 Dec** (`docs/design/competitions.md`; DECISIONS 3 Dec), nothing real deleted by the move (UV). **Steps 1 to 3 (the backup, the tables, the move) and step 4's first two stages (the mirror, the reads) done 3 Dec, and production switched 3 Dec** (UV pushed; every check passed on production after). **`databaseRedesign` now holds 27 migrations production has and `production` and `main` lack**: until it is merged into them, `db push` only from `databaseRedesign`. **Stage 3, the writes, begun 3 Dec** (UV: one old table at a time, leaf first, the mirror turned round; the order in `competitions-functions.md`): **4 of 5 done**: the standings columns (`20261203144721`), the other leaves (`20261203145540`), fixtures and the match core (`20261203152746`, `…155247`, `…160712`; tables need a venue, UV; pushed 3 Dec), and entries and entities (`20261203162811`, `…163924`). **Row 5 done:** officials and notifications, where a competition is played, tournaments, league seasons and leagues (`20261203164828` to `20261203171225`; a series keeps a league's venue, team size and counter, UV). **Stage 3 done**, rehearsed on the evening backup and pushed 3 Dec. **The mirror's 27 unused functions dropped** (`20261203175133`) **and the short-code maker on the new tables** (`20261203180547`), pushed with it; on production after, the mirror's 47 checks pass and no database error. The rotation size check for the version 4 create functions. Next: step 5 (the pages), the tournament page first (§2). **The pause (UV, 3 Dec):** no new league or tournament feature into the old model, only fixes for real nights. Steps and gates on the plan page. Opus † |
| DOC1 | **Docs: tidy `docs/design/`** (2 Dec) | Archive the built ones or mark what is left, with UV: `tournament-formats.md` (built 28 Nov), `match-score-input.md`, `shop.md`, `leagues.md` (its §1 reversed 3 Dec; `competitions.md` is the current design). Sonnet |
| DOC2 | **Docs: each system file rewritten as how it works now** (2 Dec) | Changelogs today (tournaments 245 KB, leagues 229 KB). One per session, UV reviewing, folding in `file-map-detail.md`. Opus |
| DOC3 | **Docs: smaller trims** (2 Dec) | `wording.md` §3 (copies every page's phrases); `ui.md`'s "Decisions already made" to point at DECISIONS. Ask UV first |
| — | **Shop: the order card after an at-club order is paid** | † |
| — | **The pool tables: the cue ball sticks to an object ball and circles it** | † |
| 0n | **Complete the tournament win state** (UV, 6 Nov) | Completed win conditions and so on: what makes a tournament finished, and who won it. Not designed yet. Until it is, the points page has no "won this tournament" data point; add one when this is built (CLAUDE.md §3) |
| 0m | **The match page when a player is taken out of it** | † |
| 00 | **Put the tests in the repo** | † |

---

## 3a. UI work

| What | Notes |
|---|---|
| **The custom controls, now site-wide** | † |
| **The team card, UV's layout (24 Oct)** | † |
| **The team card: head to head, sessions two to a row (28 Oct)** | † |
| **`/match/`: the red undo slide and wider panels (28 Oct)** | † |
| **`/match/` failed to start, fixed 26 Oct; the Match button's look is UV's call** | † |
| **A player cannot start their own match** | † |
| **The `match-singles` page check, for the new stage** (9 Dec) | It still presses the old frame card's chips and the frame history table's cells, both gone; it writes to the local copy, so it was not run while another session shared it. To rewrite against the history block and the frame card as connected cards |

---

## 3b. UV's list, 29 Oct

Worked one at a time: investigate, cause and plan, change; UV tests and commits after each. **Order: 1, 5–7, 2–4, 8, 13, 10–12, 9, 14.**

| # | Area | What | State |
|---|---|---|---|
| 1 | League card | **Bug (phone):** the L/W switch's middle glitches the dots: stuck on the previous icon, or gone and never back | † |
| 2 | League card | Sessions collapsible | **Built 29 Oct, UV to look.** Each session a folding group, open by default, its score in the heading; stays as left through saves. Rendered at 420px on a stand-in |
| 3 | League card | Toggle styling: the outer bar turns blue, instead of the blue ring on the chosen icon | **Built 29 Oct, UV to look.** A changed switch's bar is blue with a soft glow; the knob as normal |
| 4 | League card | The tables' blue after the sessions becomes a blue inner glow on the cells | **Built 29 Oct, UV to look.** UV: the changed cells' hard border becomes an inner glow |
| 5 | Signing | The changelog in the signature section folded by default | **Built 29 Oct, UV to look.** A folding group headed "Changed since first signed (n)"; stays as left through saves. Rendered at 420px on a stand-in |
| 6 | Signing | An edit after someone signs means re-signing before submission, enforced in the database. | † |
| 7 | Signing | An LD (or owner) can sign for both teams, and the changelog and signatures say it was signed by the LD, not as a team player | † |
| 6a | Signing | UV's notes, 29 Oct: a signed night changed afterwards reads Re-opened… | † |
| 8 | Navigation | The league pages as one page: the top tabs switch in place, with the dots | † |
| 9 | Navigation | Notifications into the nav bar. **UV, 29 Oct: the bell and reload go into the nav menu, not the bar** | † |
| 10 | Loading | A loading screen on every page, gone only once its data is in | † |
| 10a | Loading | UV's second look, 29 Oct: see-through with a strong blur, not opaque… | † |
| 11 | Loading | Loader A: the dots big in the middle, the site icon exactly where the nav's sits, so the fade reveals the real one | † |
| 12 | Loading | Loader B: the diver falling through the hole (the email gif). | † |
| 13 | Live data | Where a page reloads for new data, update in place (realtime or a re-read), changed text fading out and in | † |
| 14 | Visual test | An inner glow on the page background's edges, as if set into the screen. Experimental, easy to undo | † |
| 14a | Visual test | UV, 29 Oct: the edge glow should read as a shadow (his phone picture)… | † |
| 15 | Loading | **UV, 29 Oct (repeated): never a loading message; the dots on every page and section that loads anything, collapsible groups included** | † |
| 15a | Dots | **Bug (UV's phone, 29 Oct):** "dot 0 got d.sp = NaN (phase travel)" on the loading screen and the card, then no dots again | † |
| 16 | League card | **UV, 29 Oct:** here tonight and the slot as one list (a switch and a number); pick the next slot while a slot save is out | † |
| 17 | Loading | **UV, 29 Oct:** the loading screen's dots in the site's green | **Built 29 Oct, UV to look.** `loader.css`: the ring's colour is `--color-primary` (it was cream) |
| 18 | League card | UV, 29 Oct: the tables into the signatures section, no "Every player's frames" heading… | **Built 29 Oct, UV to look and give feedback** (`docs/systems/leagues.md`, the card). Rendered at 420 and 1440 on a stand-in |
| 18a | Fixtures | **UV, 29 Oct:** every fixture a player or captain's team plays in glows green | † |
| 19 | League card | **UV, 29 Oct:** tapping a chosen W again cycles tick → BF → GB → tick (each only if the league has it); BF and GB in both tables instead of the dot | † |
| 20 | Matches | **UV, 29 Oct:** a team match in My matches opens the player's page; a captain or the LD goes to the captain's card | † |
| 22 | Season | **UV, 29 Oct:** no confirmed status on the players' and teams' names (only "Captain: Name" under a team); a picture upload for the team icon, for captains | † |
| 23 | Status bar | **UV, 29 Oct:** `black-translucent` on the site, in the site's background colour, everywhere | † |
| 21 | League card | UV, 29 Oct: the player's page: a non-captain's own frames for the night, laid out as the captain's sessions, session number and their own name always on… | † |
| 28 | Match page | **UV, 30 Oct:** the name and picture sized to fit the space, not run past it with one dimension held | † |
| 27 | Match page, dots | UV, 30 Oct: the cream ring's dots crawling too… | † |
| 26 | Match page | UV, 30 Oct (phone, upright): the top player's name and picture missing… | † |
| 25 | Loading | **Bug (UV's phone, 30 Oct):** the loading screen's dots very slow on `/match/` only | † |
| 24 | Dots | UV, 30 Oct: every waiting move confined to its ring, its furthest point on it… | † |

---

## 4. Wanted, not built

Agreed in principle, nothing written. **After RD1** marks a competition feature held by the pause (UV, 3 Dec).

| What | Notes |
|---|---|
| **Generating the rest of a season that already has fixtures** | **After RD1** (a night is a stage there). UV, 25 Nov: Summer Singles gets only its 23 Nov night now; "we will develop a way to generate the rest later". Today Generate refuses once a season has any fixture, and clearing is refused once it holds a finished match, so the 23 Nov import (§1 4du) blocks it for that season. Needs a design: Generate adding rounds after the existing ones, and whether it should allow for who has already met. **Meanwhile by hand (UV, 30 Nov):** the 30 Nov night went in as a migration (§1 4ff); the rest of the season is made the same way once the remaining players are entered, the newcomers set against each other where possible. "This will not be the norm" |
| **The LD approvals page** | UV, 25 Oct: the one place for a league director's sensitive controls, so the fixtures page stays a player's view of the night. Moving a signed night's date belongs there (the fixtures page no longer offers it; the database still allows it). Also §5's open question, "What does the coordinator's approval queue screen look like?" |
| **A team's profile page** | UV, 24 Oct: "save to the list for another time". For now a team's name on the fixtures page opens the **season page with that team expanded** (UV changed this the same day; the not-built team page was removed). The team picture is built (29 Oct, §3b item 22) |
| **A venue: what is still missing** | **The page is built (5 Nov, §1 4v), restyled (17 Nov, §1 4cb), and changed in place by its owner or admin and the site owner since 8 Dec (the Settings tab is gone).** Every venue is listed at `/venues/`, Affiliate Clubs in the menu (17 Nov, §1 4cc). Still missing: managing a venue's staff (who is owner, admin or staff) from a page: that is still a migration. D1 (§0) may reshape the page |
| **Venues on a competition's pages** (merged 3 Dec: the owning venue, a league's played-at, a fixture's own) | **After RD1**, on the one competition page. The rules are built (5 Nov); no page sets them † |
| **Close a tournament to specific players** | **After RD1.** † |
| **`player_facing` on `TDCMatchDef`** | † |
| **The league on a TV, step 2** | The one TV page is built (8 Dec), so this can be designed. † |
| **Swiss on the create page** (4rd) | Off the Format card's list for now (UV, 4 Dec: "Ignore swiss for now. I don't even know how it works"); its drawing code is kept. To explain to UV, then plan, when it comes back |
| **A double knockout's Plate, and the grand final's join, on the live draw** (4pl) | **After RD1.** Drawn on `/sandbox/manage/create/` only (ui-list 102; `docs/design/tournament-formats.md` §3): the live draw has no Plate and draws no line from the losers' final into the grand final |
| **Matches start on their own, a tournament setting on the live site** (4as) | **After RD1.** A switch on the create page's Format card only (ui-list 109; DECISIONS 4 Dec): live, `tdc_resolve_draw` starts arrivals whenever progression is automatic, with no column to turn it off, and holds two players from byes for Start round |

---

## 5. Decisions needed from UV

Work is blocked or will be built wrong without these.

| Question | Why it is not Claude's call |
|---|---|
| **The tournament page when a read fails: Claude's choices, to rule on** (8 Dec; `docs/systems/competition.md`, "When a read fails") A second try 5 s later before anything is said on the page; a TV whose sign-in is gone stops, rather than carrying on with the signed-out reads | The words of both lines, and the signed-out line staying on the TV, UV kept on 8 Dec (DECISIONS); these two were not put to him again. Each is one line to change |
| **The tournament's TV page: Claude's choices, to rule on** (7 Dec; built as drawn at UV's "implement on the site", 4gi) The side column at the left; a draw too big for the cloth shrinks its text rather than scrolling or turning Active only on by itself; the steps' words, and no sign-in step once under way; the tables' card off unless the address ends `&tables=1` (no switch for it yet); a league season's id shows a message | Each is easy to change; none was UV's (DECISIONS 7 Dec, "The tournament's TV page") |
| **Under way, where does a director open the Confirmed card?** (5 Dec) Paid and the buy-ins are on it; once play starts the standings replace the lists, and a tap on a player now puts them in focus and a second tap ends it (UV, 5 Dec), so nothing on the tournament page opens it | Where it goes is a design choice on UV's page (`docs/design/in-place-editing.md`) |
| **May players still put themselves down once a draw exists?** | † |
| **A round's card mixes Save and kept at once** (4 Dec): its rule is kept by Save, the matches added in it at once. The design's rule 5 puts the Save part on a screen of its own; ui-list 123 | The layout of a card UV designed |
| **What else goes in the profile menu's middle** | † |
| **How far "less motion" reaches** (31 Oct) | Claude's choice for now: the dots and the drifting light only. The stepper rolls, icon draw-ins, fades and switch glides still follow the phone's own setting. Widening it touches about six shared scripts |
| Does a coordinator's rejection need a reason? | A dispute does. A rejection currently requires one in the function; confirm that is wanted |
| What does the coordinator's approval queue screen look like? | No design yet |
| Should an unpublished result be marked as pending in a player's own view? | Affects the match page and the match list |
| Travelling leagues: does a league have an owning venue, or its own fee scope? | Blocks league fees (`docs/design/payments.md` Stage 8, Q11); entry fees are designed (P4) |
| Shot clock and extension rules the timer hardware reads | Hardware is not specified |
| **A match started after its lineup cutoff** | † |
| **In a league that confirms on payment, may a player confirm themselves?** | † |
| **The new match page's "Frame 6/5"** | † |
| **Where `/match/`'s timing controls go** | UV, 26 Oct: "we will decide later". Pause frame and match, the shot clock and its turns, extensions, the match clock. The new score input (`docs/design/match-score-input.md`) has no place for them; they stay where they are while it is built |
| **Standings: a new season's columns** (29 Oct) | Columns are per season (the design; protects old seasons' tables). A new season gets UV's defaults, not the last season's custom columns. Should it copy the previous season's instead? |
| **Standings: hide columns from players** (29 Oct) | The design's `visible_to_players` (a column only the LD sees) is not built. Wanted? |
| **Standings: the + / – first** (29 Oct) | UV's order was Rank first; the team table's + / – went before it so a phone never scrolls it out of sight. Keep? |
| **Editing in place: settings no player sees, and how a director knows what can be tapped** | `docs/design/in-place-editing.md` §3: the page shows nothing for directors alone, so both shape every card still to come. The second is built on the tournament page as the new UI's assumption (7 Dec: an outline once, and See it as a player), for UV to rule on at the run's final check (`new-ui.md` §7 item 5, §9) |
| Captains inviting players to their team | UV, 22 Oct: common practice in existing leagues; to be discussed later. For now the director adds players (mid-season too) and a captain claims them — since 23 Oct without waiting for them to confirm |

---

## 6. Known gaps and rough edges

Real, small, and none of them blocking.

| | Area |
|---|---|
| **The `competition-full` page check fails on "on again, and back by the status badge"** (found 15 Dec, not from that day's change) | It looks for `[data-status]` buttons on a tournament's Status card, which only a league's has now. Every other step passes. The check wants the card's present parts |
| **The `staff` page check fails on the tiles for the club's owner** (found 15 Dec, not from that day's change) | `staff.mjs` expects the tiles of 8 Dec; Events and Coaches and officials have been added to the staff page since (13 and 14 Dec). Every other step passes. The check wants the two added |
| **`card-sits` finds a short card 6px off the foot in WebKit at 420** (seen 14 Dec; the same with that day's highlight switched off) | The test window's own 6px (the check's `foot()`), or the card on a phone: to look at on the phone with PC2 |
| **Removing a league player who has a match made fails with the database's own words** (found 14 Dec, in a demo; the same function on a real league) | `tdc_remove_league_entrant`: "new row for relation tbl_fixtures violates check constraint tbl_fixtures_match_has_both_sides". It empties the player's side of a fixture that still has its match |
| **Quick taps on one phone refused as somebody else's** (production's log, 13 Dec 17:53) | Three `tdc_record_frame` calls on one real match answered TDC01, "somebody else has scored on this match", within five seconds; only one phone is in the log. Not looked into |
| **A live update can throw a match's card back from its Win condition screen** (found 10 Dec) | Seen once in `competition-run` (best of 7, not on the run before). While a card turns to its next screen the old screen stays in the card until the slide ends (`TDCCard.turn`, `dropPage`); `liveMatchCard` in `competition.js` reads the card's first screen, takes it for the match's card and redraws the match over the new screen. Reading the card's current screen instead is a small change, not made unasked |
| **The team scorecard's Share picture still has the green glow at its top** (found 10 Dec) | `league-card.js` `drawSheet` draws the page glow of 19 Nov; the page's glow went on 3 Dec (UV: "no cream or green glow ... anywhere"), and the QR card's picture (PC15) has none. Taking it off is a one-block change, for UV to say |
| **A league night's matches can fail to draw for a moment after a change** (8 Dec) | Seen once in `competition-nights` (a match dragged onto the next night), not on a second run: "TDC (Error): the night’s matches could not be drawn." While a league season is read again, `LG` is replaced before its fixtures are laid (`competition.js`, the read, then `layLeague`), so a redraw in between finds no `LG.rows`. Not from the lag's switch; the next read draws it right. *Claude's proposal, not built:* carry the fixtures over into the new `LG` |
| **The singles story check looks for the old More button** (found 9 Dec) | `match-singles.mjs` (and `match-look.mjs`, 12 Dec) opens More by `.mv-more-q`, on the hidden old stage, so every step from "open More" fails, on the committed page too; More is `#mv-new-more` in the table since 9 Dec. The check wants pointing at it |
| **The match page's idle round polls every 250 ms where there is no ring** (found 9 Dec, TP6) | `match.js` `idleStart`: on New Match and a team night's scorecard the interval runs for as long as the page is open, doing nothing. Harmless, a small cost |
| **Deleting an account leaves an accountless league player** | † |
| **WebKit: the stories that write are still to run** (8 Dec) | The checks that only read, and the sweep as each role, were run in WebKit at 420 (`docs/systems/tests.md`, "In WebKit"). Still to run there: the checks that write (a team night, a singles and a doubles match, a tournament's run, the staff page, a venue, the shop, a profile), which want a freshly seeded copy; the local copy was in use by another chat. After a reset and a seed, `node tools/page-check/check.mjs <page> --engine webkit --widths 420` for each |
| **The nav's initials have no face of their own** (8 Dec) | Seen in the WebKit pictures: the two letters in the nav's circle are drawn in whatever face the browser gives a button (Arial in Chrome on Windows, the system face on an iPhone, a serif in the test WebKit), not the site's. One line in `nav.css` would set it; left, because it changes the look in every browser |
| **"Single elimination" breaks inside the word on a phone** (8 Dec) | On a tournament's page at 420 the format tile reads "eliminatio" and then "n", in Chrome and WebKit alike. Seen in the pictures; not from the fix run and not on its list |
| **Nothing tells the players the fixtures are out** | Generating notifies nobody on purpose (`docs/DECISIONS.md`): a fresh schedule is the director's working document and regenerating it is ordinary. Telling them should be a separate act, as sharing a tournament poster is. Not built |
| **The card's L in the middle is "derive it" to the database** | † |
| The team card records a winner, not how they won | The night's scorecard (on `/match/?m=` for a team match since 8 Dec) enters winner-only. Break detail, break & finish and the rest are on the stage, which a team match never shows — so on a league night those are unreachable. Fine for a club night; a nationals night that tracks breaks would want them |
| **A singles league's player cannot be away or suspended** (7 Dec) | Today's database refuses both for a solo entry, so the new page offers them in a team league only (`docs/design/new-ui.md` §9, P3). Needs UV's word and a migration if a singles league should have them |
| **A league's tournament night runs on its own tournament page** (7 Dec) | Claude's choice, for UV's final check: the night's draw is a tournament tied to the night, with a line leading back to the league; drawn inside the league page it is not. Nothing on the league page removes such a night, or leaves one out of the table (`docs/design/new-ui.md` §9, P5) |
| **The scorecard on the match page: what was not redrawn** (8 Dec) | The team banner, Now and next on the message pill, Your frames in focus, a signed session's marks as squares, and the match's small tournament banner were not redrawn (the frames themselves are tap the winner since P9); a refusal is still written at the card's foot (the row above). For UV's final check (`docs/design/new-ui.md` §9, P6) |
| **Notifications still carry the old addresses** (8 Dec) | The menu, the footer, the lists and the pages link straight to the new pages since P8; a notification written by the database still carries an old address (`/leagues/card/?m=`, a league's or a tournament's old page), which forwards, one more page load. Changing them means patching the functions that write them; for UV's word (`new-ui.md` §9.14) |
| **A venue's staff cannot be changed on the site** (8 Dec) | The venue's page shows who runs it and nothing changes it: no function adds or removes a venue's owner, admins or staff. Needs UV's word on who may, and a migration (`docs/design/new-ui.md` §9, P7; §4, "A venue: what is still missing") |
| **Staff see a player's open orders only** (8 Dec) | Their orders on the staff page lists what is placed, being made or ready at that venue; no staff read of a player's collected or cancelled orders exists, and none was added under P7's "no new money rule". For UV's word (`new-ui.md` §9, P7) |
| **A shop product cannot be deleted** (8 Dec) | Seen again while moving the products onto the shop: a product is taken out of the shop, never removed; no function deletes one (`new-ui.md` §9, P7) |
| **Every page but the tournament page asks on after its sign-in is lost** (8 Dec) | About 55 scripts read the session once as the page opens, the site's bar among them (seen in `competition-live`: notifications, pushes and emails are refused on every ask once the session is gone). It is lost when two tabs renew one token at once (production logs, 8 Dec; supabase-js 2.117.1 drops the session on the refused renewal). The tournament page checks before each background read since 8 Dec; a site-wide answer needs UV's word |
| Settings writes are still last-write-wins | Frames are guarded, settings are not |
| The match list and nav are not live | Everything else is |
| **Venue staff are rank 0 against a match referee** | In a social match at a venue, staff may score but cannot change a frame the referee set (staff outrank only inside a tournament that belongs to their venue). Nobody has hit it; found 24 Oct |
| `hero.jpg` is 0 bytes | Nothing references it. UV, 3 Nov: dealt with later, with the home page design (P1, P2) |

---

## 7. How this document is kept

- **One list, not several.** Before adding an outstanding item anywhere else, add it here instead.
- **Date anything that could go stale.** A line without a date is read as current.
- **One line per row, kept short (2 Dec 2026, Claude's proposal agreed by UV).** A row is its id, what it is in a few words, and its date. The steps to try, the reasoning and the history go in `docs/STATUS-detail.md` under the same id, and the row ends in †. This file is read at the start of every session; on 2 Dec it had grown to 341 KB, more than a session could take in. **Last updated** is one line, the latest change only: the history is `git log`.
- **Move, do not copy.** An item that is done comes out of this document and out of `STATUS-detail.md`; if the reasoning is worth keeping it goes to `docs/DECISIONS.md`, and if it is a built system it goes to its file in `docs/systems/`.
- **This file is the agenda. `docs/systems/` is the record. `docs/DECISIONS.md` is the why.** `CLAUDE.md` is the short index that points at all of them.
- **The long backlog is `docs/BACKLOG.md`** — someday work, the schema still to come, deferred refinements. The split: if it is active, blocked, or waiting on UV it belongs here; if it is someday, it belongs there. When something there becomes active, **move** it here rather than copying it.
- **Business to-dos** (the club, not the code) live on the owner board at `/staff/board/`, not here.
