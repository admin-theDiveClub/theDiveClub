# Tests

How the local copy of the database is run and kept the same as production, how to write and run tests, and how a page is checked against that copy.

## What's true now

- **Everything is tested on a local copy of Supabase**, rebuilt from every migration. Nothing is stubbed: real Postgres, `auth`, storage, realtime and roles. **Never add `--linked`** to `db reset` or `test db`: that runs against production, which has no rollback.
- **Three kinds of check:**
  - **Database tests** (`supabase/tests/NNN_area.test.sql`, pgTAP): needed when something in `supabase/` changed. `npx supabase db reset`, then `npx supabase test db`.
  - **Page checks** (`tools/page-check/`): a real page in headless Chrome, or WebKit for an iPhone's engine, signed in as a director, a player, staff or nobody, on the local copy. Run only the one that drives what changed.
  - **Plain Node tests**: the edge functions' pure parts (`npm run test:edge`), the demo's copy (`npm run demo`), the points formula.
- `npm run check` runs no tests: it checks line endings, the length of the short docs, that the demo's copy is as new as the migrations, and that the site builds.
- **After a migration: `npm run demo`**, after the reset, and commit `src/resources/demo/site.txt` with it. The demos run on that file in the phone, and `npm run check` fails until it is made again.
- **Any page can be opened on the local copy**: `npx eleventy --serve`, then `?db=local`. `?db=live` turns it back. It works on localhost only.
- **The seed** (`node tools/page-check/seed.mjs`) makes the accounts, tournaments, leagues and matches the page checks use. Run it again after every `db reset`.
- **The local copy equals production.** Two things production got from dashboard settings are in `supabase/roles.sql`; `schema-fingerprint.sql` proves the two match. Run it after any dashboard change, or when a test and the live site disagree.
- **Claude never runs a command that touches production.** The backup's dump commands are UV's; Claude proves the backup on the local copy.
- **Tests act as the person** who would press the button (`tests.sign_in`), never as `postgres`: permissions are most of what is being tested.
- Docker must be running, and on this laptop a check that writes changes the copy for the next one: take before-and-after pictures first, and reset and seed when in doubt.

## Running them

| Job | Command |
|---|---|
| Start the local copy (once per laptop restart) | `npx supabase start` |
| Rebuild it from every migration | `npx supabase db reset` |
| Run every database test | `npx supabase test db` |
| Run one file | `npx supabase test db supabase/tests/<file>` |
| The demo's copy made again and tested (after a reset with a new migration) | `npm run demo` |
| The edge functions' pure parts (each `supabase/functions/**/*.test.ts`), in Node with no Supabase | `npm run test:edge` |
| The points formula | `node --test tools/points-tests/points-formula.test.js` |
| Paying online, rehearsed in a headless browser with PayFast's real engine and a stand-in payment page | `node tools/pay-tunnel/check.mjs [--engine chrome\|webkit\|both]`; needs the functions served. `tools/pay-tunnel/README.md`, which also covers a session on a real phone |
| The edge functions, served locally | `npx supabase functions serve --env-file supabase/functions/.env` |
| Is local the same as production | `supabase/scripts/schema-fingerprint.sql`, run on both (read only) |

All of these touch only the local copy, but the fingerprint, which reads production.

**Docker:** OrbStack on the Mac (UV's choice: lighter and quieter than Docker Desktop), Docker Desktop on the Windows laptop. The page checks run on both.

**Before a migration is handed to UV:** write it, `db reset` (which applies it last, to a clean database), then `test db`. Both must pass.

### The competitions move's own checks

In `tools/competitions-move/`, for as long as the old tables are copied back to (`docs/design/competitions-functions.md`).

| Job | Command |
|---|---|
| Every database test, with the check that old and new tables agree at the end of each | `python -I tools/competitions-move/mirror-tests.py` (skips 141 and 143, which write a new table alone on purpose) |
| A migration that moves functions gives the same answers on production's data: every account, every row, before and after | Load a backup (`load-backup.py` says how), `compare-reads.sql` with `-v label=before`, the migration with `psql -1`, then again with `-v label=after`. Delete the load after |
| Rehearse a push on a fresh production backup | `python3 -I tools/competitions-move/rehearse.py <backup>/data.sql <production's last version>` (the version from `npx supabase migration list`) |

The rehearsal rebuilds the local copy to production's last migration, loads the backup, applies each newer migration as `db push` would (one transaction each) with the agreement check after it, then compares fingerprints and every read. It resets the copy and deletes the load at the end; `--keep` leaves both. Differences go to `private-data/rehearsal/reads-after.txt`: the same list in another order (ties, or no set order) is not a fault.

## Writing a test

One file per area, `NNN_area.test.sql`, so they run in a fixed order. Each is one transaction that ends in `rollback`, so tests never see each other's data:

```sql
begin;
\ir _helpers.psql
select plan(3);

select tests.create_user('Alice') as alice \gset
select tests.sign_in(:'alice');
select lives_ok($$ select public.tdc_something(...) $$, 'what it should do');
select tests.sign_out();

select * from finish();
rollback;
```

The helpers (`supabase/tests/_helpers.psql`):

| Helper | Does |
|---|---|
| `tests.create_user(name, confirmed default true)` | A new account; the sign-up trigger makes its player row. Returns the account id |
| `tests.player_of(user_id)` | That account's player id |
| `tests.sign_in(user_id)` | Act as that account: role `authenticated` and its claims, so `auth.uid()` and `private.tdc_me()` see it |
| `tests.sign_in_anon()` | Act as somebody not signed in |
| `tests.sign_out()` | Back to `postgres`, to set up data or read tables directly |
| `tests.rules(overrides)` | A complete version 3 ruleset (breaks off, `team_size` 0) with overrides laid on top; a match made from it is stored as version 4 |
| `tests.rules4(overrides)` | A complete version 4 ruleset: `DEFAULT_RULES` from `scripts/match-settings.js`, with padel's own keys for padel, and overrides on top. Keep it in step with that file |
| `tests.make_tournament(name, rules)` | A tournament |
| `tests.put_on_draw(tournament, position, match, round default 1)` | A match on a draw's place |
| `tests.put_league_entrant(season, player, status, team)` | Somebody in a league season |
| `tests.runs_many(user)` | Gives them a closed club, so the limit of three unfinished events does not stop the test |

- Call the `tdc_` functions as the user who calls them from the site.
- The singles team's name is written back by a `tdc_mirror_back_*` helper, so test 144's rule on the old tables' writers still holds.
- `tests.rules()` is version 3 with `team_size` 0, for matches. **A league needs a team size**: `tests.rules('{"team_size": 5}')`. Versions 1 and 2 are refused. A version 4 ruleset is `tests.rules4()`.
- **Set up through a `tdc_` function or a helper, never by writing one of the new competitions tables alone**: its old table is copied from it, and the two then disagree. 141 and 143 do it on purpose, with the copy turned off.

## What exists

Each file's header says what it proves. The numbers, by area:

| Area | Files |
|---|---|
| The helpers themselves | 000 |
| Matches: making, frames, the card | 010 making one; 011 frames; 012 the card; 013 who may edit; 014 approval; 025 delete; 026 a match's settings; 027 who is in a team frame; 031 the referee; 035 a signed match stays on its fixture; 037 signatures follow what was signed; 038 who signs as what; 039 My Matches knows a team match; 044, 162 a break in play, and cleared; 080 card discrepancies; 083 the home page's live match; 086 doubles; 111, 160 the lag, and cleared; 113 draft scores; 142 ruleset version 4; 163 a director's rules reach matches under way; 183 the match types; 200 every new match frozen as version 4, and snooker, padel and soccer; 202 a frame takes the next number only; 203 padel won on sets; 204 padel's points and who serves; 210 a snooker frame's points |
| Team matches outside a league | 184 |
| Leagues: seasons and who is in | 020 settings; 021 what confirms; 022 a season's details; 029 the list; 030 status and search; 033 roster pictures; 034 pictures; 069 what a stranger can read; 070 the PDF; 072 placeholders; 076 joining from a sign-in link; 079 rosters; 085 singles leagues; 215 Visible to public starts on for a new league |
| Leagues: teams | 023 the limit; 040 pictures; 054 asking to join; 153 teams and the night formats |
| Leagues: nights, lineups, fixtures, standings | 024 lineup and sessions; 032 tables; 036 tables available; 041 to 043 standings, live, full names; 071 locked fixtures; 073 a lineup in one go; 078 the order of a rotation's frames; 084 a night reset; 130 edit and swap; 152 the nights |
| Tournaments: entry and people | 047 open ones; 050 pictures; 053 settings; 068 sign-up names; 074 two with one surname; 101 status; 105 a singles night imported; 106 recurring; 108, 119 walk-ins and their names; 109 removing somebody who played; 110 private columns; 124 the second buy-in; 132 scorers; 135 my tournament's players; 166 the status; 167 interested takes no place; 185 pairs; 186 teams; 194 when each entered; 094 a tournament's picture; 197 the entry fee in cash or credits; 198 prize money and the count of who has paid |
| Tournaments: the draw | 048 no one; 049, 052 pictures, names and ids; 051 populate and shuffle; 057 moving through; 114 it follows the entrants; 115 public; 116 a walkover on a started match; 121 a director's score everywhere; 123 it builds itself, and a match starts only by the director; 125 double elimination; 126 round robin; 127 groups then knockout; 128 Swiss; 129 draft, clear, delete; 131 a match's link to its tournament; 133, 134 tables; 135, 137 who breaks, and from a score; 138 a started round starts arrivals; 139 a submission moves the draw; 140 a result cleared; 155 a round's rules; 156 a result taken back; 196 the knockout after the groups fills itself; 199 the Plate; 201 Americano and Mexicano; 213 a CueScore team round robin; 218 a tournament of teams' Individual table |
| Posters, links and the follow page | 055, 056 the poster's extras and link; 066, 067 short links; 099 to 104 the poster's ids, pictures and live data; 117, 136 the follow page; 122 posters shared by default |
| The competitions tables and page | 141 the tables; 143 the walk-in merge; 144 every writer; 145 and 151 what the page reads; 146 the series' name; 147 matches starting on their own; 148 a match's own win condition; 149 a table given late; 150 the rules' newer settings; 154 the list and My Matches; 161 live; 176 cancelled, who is told; 189 three unfinished events; 190 the owner's events; 191 sanctioned first |
| Players | 028 the walk-in merge; 045, 046, 087, 088, 090 the profile; 060, 089 what I am in; 061 to 064, 178, 181 following and the feed; 065 the title ladder; 077 home cards; 107 stars; 177 nationality; 182 coaches and officials; 193 search with a misspelt name; 207, 208 the profile's overview and the rest of its statistics |
| Accounts, devices, staff, links | 075, 120 devices; 093 the site owner runs everything; 118 signing in a TV; 157 a notification links only to this site; 158 who may link a walk-in; 159 adding an identifier |
| Venues | 058, 059, 081, 082, 103 a venue, where things are played, changing one, the list, pictures; 112 wallpapers; 179 the calendar; 180 my clubs |
| Championships, imports, pro events | 205 pro events; 206 the CueScore import; 209 its account suggestions; 211 championships; 212 a championship's page; 220 the 1 Jan audit's database bugs, and a level result with Draws allowed off; 221 card notices; 230 account deletion; 231 every table naming a player or a login is handled by the merge, the deletion or both; 216 one event card for each event on the lists; 217 Add to Championship; 219 the owner's players page |
| Shop, credits, payments | 091 top-ups; 092, 095 to 098 products, orders, uncollected, receipts; 164, 165 payment accounts and online top-ups; 168, 169 PayFast's notice and the safety nets; 170 the credit history; 171 to 175 paying in one step, the shop, refunds, a changed fee |
| The demo | 187 its ids; 192 one event's rows. What a demo does is tested by `tools/demo-db/test.mjs` (`npm run demo`) |

## A page against the local copy

So a page can be tried on a migration before UV pushes it, and checked with nobody watching.

| Job | Command |
|---|---|
| The site on the local copy, by hand | `npx eleventy --serve`, open any page with `?db=local`; `?db=live` turns it back. A red "Local database" flag shows at the bottom left |
| The accounts and events | `node tools/page-check/seed.mjs` |
| Check a page | `node tools/page-check/check.mjs <page>` |
| The same in the light theme | `… --state light` |
| As an iPhone's engine | `… --engine webkit` |
| Prove a page looks as it did | below, "Before and after" |

**The switch** is `TDC_LOCAL_DB` in `supabaseClient.js`. It answers only on `localhost` and `127.0.0.1`, so it can't turn on on the live site, and the browser keeps it until `?db=live`. The local key in it is the CLI's fixed publishable key, not a secret. `TDC_TUNNEL` does the same for a payments test on a phone.

**The seed** makes a director and Players 01 to 20 through the local auth's admin API, so each gets a player row as a real sign-up does, then makes the rest through the site's own functions, signed in as them. Its header lists everything. In short:

| What | For |
|---|---|
| Accounts `director@`, `player01@` …, `venueowner@`, `staff@`, all `page-check.local`, one password (in the script); the director is an admin of The Dive Club and Basil's, and has a closed club so the three-event limit does not bite | Signing in |
| Two tournaments: every part empty, and every part filled and public | The tournament page |
| Matches of Player 01 and 02: one lagging every frame, one on a schedule, one finished and agreed, one still to come; a doubles; a team night | The match page |
| Leagues: singles with an earlier season, a team league, nights, a league of fours with captains, one whose nights are tournaments, one made on the night | The league pages |
| Two products, 200 credits and a waiting order for Player 05, top-ups waiting for Players 06 to 11 | Shop and staff |

- Accounts are kept between runs; each run makes new events. `--players N` makes fewer. The ids go to `private-data/page-check/seed.json`.
- `PAGE_CHECK_STAMP=<any fixed words>` replaces the time in the seeded names, so two runs show the same names.
- The service key is read from `npx supabase status` each time and never kept. The script refuses any database but the local one.

**The check** builds the site, serves `_site` on port 48080 and opens the page in headless Chrome with no packages. It fails on a console error, an uncaught exception, a failed request or a "TDC (Error)" on the page. Pictures go to `private-data/page-check/<page>/` (`-webkit` and `-<state>` added to the name). The browser speaks South African English, so a date reads "14 Dec" on any laptop. Chrome and the server are stopped at the end, also when the run is stopped from outside.

| Option | Does |
|---|---|
| `--as director,player` | Only these visitors: `director`, `player` (Player 01), `player<N>`, `venue-owner` and `staff` (The Dive Club's), `owner` (owns a venue no check uses), `signed-out` |
| `--widths 420,1280` | The widths (these are the default) |
| `--no-build` | Uses `_site` as it is |
| `--still` | The phone's "less motion" on and every fade waited for, so two runs' pictures compare |
| `--site <folder>` | Another built site |
| `--state <name>` | Starts from `tools/page-check/states/<name>.json`: browser storage set before the page loads (`light`, `match-toured`, `sandbox-entries`, `sandbox-underway`) |
| `--engine webkit` | WebKit in place of Chrome |

**Writing one** (`tools/page-check/pages/<page>.mjs`):

| In the file | Means |
|---|---|
| `path`, `as`, `steps` | The address, the visitors, what to press. `path` and `steps` may be functions of `(seed, visitor, width, kept)` |
| A visitor listed twice | A story told in turns; the second turn's pictures are `<visitor>-2-…` |
| `db: 'local'` | The page talks to the local copy |
| `state` | A starting state, as above. Check a part in the state it shows in: one that shows only once a draw is under way goes wrong unseen otherwise |
| `preload(seed, visitor, width)` | A script run before the page's own: hands the page rows the copy does not hold, or refuses its writes so nothing is kept |
| `allow` | Errors shown on purpose; its steps then check the message showed |
| `dialogs: true` | Answers the page's questions (`confirm` yes, `prompt` from `pc.prompt` in `sessionStorage`) and keeps each in `pc.dialogs` |
| Steps | `click`, `expect`, `eval` (returns what is wrong, or null), `goto`, `wait`, `window`, `expectError`; `leaves: true` when it moves to another page; `keep` and `from` hand something to the later visitors |
| `shot` | `true`, `'full'`, or `{ of: '<selector>' }` for one element without the site's bar |
| `dump` | An element's computed styles and box as JSON, compared exactly between runs: for a page that needs a sign-in, where `styles.mjs` can't go |

Say a step's failure in capitals, or it can match `allow` and be listed as expected.

**What the local copy does not do:** edge functions are not served unless you serve them; a call to one is a note, not a failure (the signed-out page's sign-in QR). They are tested on the live site.

### In WebKit

**`--engine webkit`** runs the same steps in Playwright's WebKit, the engine every browser on an iPhone uses (`tools/page-check/webkit.mjs` turns the checker's calls into Playwright's, so no page file is written twice). It needs `playwright-core` (a dev dependency; nothing is shipped) and the browser, once per machine: `npx playwright-core install webkit`. Under 600px wide it is a phone: an iPhone's user agent, touch, a sharp screen.

**It is the engine, not the phone.** A layout or a script WebKit reads differently shows; the feel of a touch and the installed app do not. On the laptop it draws a 12px scrollbar where a phone's floats, gives a bare button a serif face, and has no notch or home bar. Two things are the test browser's and not failures: the screen wake lock refused on the TV page, and a ResizeObserver's "loop completed" notice.

### Before and after

The proof that moving a part into shared code left a page as it was. The "before" is the last commit's site, built in its own checkout:

```bash
S=<a scratch folder>
git worktree add --detach $S/lastcommit HEAD
ln -s "$PWD/node_modules" $S/lastcommit/node_modules
(cd $S/lastcommit && npx @11ty/eleventy --quiet)
node tools/page-check/check.mjs <page> --still --site $S/lastcommit/_site   # before
cp -r private-data/page-check/<page> $S/before-<page>
node tools/page-check/check.mjs <page> --still                              # after
node tools/page-check/compare.mjs $S/before-<page> private-data/page-check/<page> --tolerance 24
node tools/page-check/styles.mjs <path> --site $S/lastcommit/_site          # when styles moved
git worktree remove --force $S/lastcommit                                  # when done
```

- **On Windows** `ln -s` copies: leave it out. Build from inside the checkout with the repo's own Eleventy (`node <repo>/node_modules/@11ty/eleventy/cmd.cjs --quiet`), then copy `_site/scripts/vendor/` across from the repo's build.
- **`compare.mjs`** says, for each picture, the same or how many pixels differ, where and by how much. Chrome's fading scrollbar moves the right edge by about 20: `--tolerance 24` passes that and nothing that changes the look.
- **`styles.mjs`** compares the computed style of every element a stylesheet's rules reach (`parts.css` unless `--css` says otherwise). Exact where pixels are not: a page whose own content moves differs from itself.
- Run both for each state a part shows in.
- **A difference is looked at, not explained away.** To tell noise from a change, run the "after" again: a few pixels on one row that come and go are the build differing from itself. A real change is thousands.
- **Before adding a class to `parts.css`, search the last commit for its name** (`git grep`). A name the banner already used once moved the officials on every page.
- **Take both sets before any check that writes.** Matches played by one check change what another page shows, on old code and new.
- **A page that shows seeded names** needs a reset and a seed with the same `PAGE_CHECK_STAMP` before each run. A card that marks today needs both runs on one day.
- It takes about half an hour for ten pages. Run it in the background, printing as it goes, never piped through `tail`.

### The page files

Each file's header says what it presses. "Writes" means it changes the local copy.

| Page file | Covers |
|---|---|
| **Everything** | |
| `sweep` | Every address, old ones included, as seven visitors: no error, nothing scrolling sideways. Writes nothing. About 45 minutes |
| `dots-taps` | The dots on what was tapped |
| `card-sits` | Where a pop-up card sits. `--widths 390,420,1440`. Its `foot()` takes off `--vv-bottom`, which WebKit's test window gives as 6px |
| `search` | The one search with a name misspelt, in each place that has one |
| `pool-tables` | The site's pool table on every page that has one |
| **Home** | |
| `home` | The sport icons, the four cards on each sport with rules, the far cards, the pull down, the bar; where a sign-in may send somebody (this site only) |
| `home-find` | Finding players, tournaments and leagues |
| `home-new` | A new match, tournament and league from the home page, and the three-event limit. Writes |
| `home-team` | A team match from the home page to its settled card. Writes |
| `home-demo` | A demo from each of the four New pop-ups, at each of its four states. About 12 minutes: run it in the background |
| `demo-home` | A demo keeps to itself, and how it ends |
| `demo-pretend` | What a demo pretends: pictures, paying, sharing, a PDF. Try it in WebKit, where a private window keeps files differently |
| `ai`, `ai-open` | The page that tells an AI how to make a link; such a link opened as a demo, and the ones refused |
| **The competition page** | |
| `competition` | The seed's empty tournament, as three visitors |
| `competition-full` | The filled one: who may change what, See it as a player |
| `competition-missing` | A new tournament's blank page, and an address with nothing behind it, for a tournament and a league |
| `competition-run` | A tournament made and run through the page. Writes |
| `competition-formats` | Double elimination, round robin, groups then knockout. Writes |
| `competition-entries`, `competition-names`, `competition-players` | The Entries card; a name tapped opens that player; the Players card. Write |
| `competition-connect` | A walk-in connected to an account. Writes |
| `competition-americano` | A padel Americano: the Format card's Mexicano switch, round 1, the next round made. Writes |
| `competition-snooker-points` | A snooker frame's points typed on a tournament's match card. Writes |
| `competition-championship` | Add to Championship on Details. Writes nothing kept |
| `competition-table`, `competition-split` | A table's squares, each its own match; an import split in two, its arrows and groups. `CS=<id>`. No writes |
| `competition-pairs`, `competition-team-draw` | Pairs, and teams, in a tournament. Write |
| `competition-team-view` | A team round robin (`CS=<id>`, an import): Order by points, a team and one of its players in the Player view, a team's pop-up from the table, Individual. No writes |
| `competition-pay` | Paying an entry on the page, the fee changed, a refund. Writes |
| `competition-prize` | The fee in cash or credits, the Contact us pop-up, the prize cards, the count, Details. Writes |
| `competition-cards`, `competition-look` | Cards and the whole page, for looking at |
| `competition-frame-card` | A frame changed from a match's card. Writes, and puts back |
| `competition-locked`, `competition-locked-match` | Cards open locked for whoever does not run it. The second puts its match back |
| `competition-moved-on` | A changed result moves the draw on. Puts back |
| `competition-my-match` | The page that finds my match |
| `competition-share` | Share on the QR card |
| `competition-demo` | Demo mode on a real event. In WebKit |
| `competition-live`, `competition-live-all` | A read that fails or a sign-in lost, about a minute; every change reaching a page that is open |
| `competition-tv`, `competition-tv-live`, `competition-tv-league` | The TV page, its errors, a league on it. `--widths 1778`; run `competition-nights` before the last |
| `competition-league`, `competition-season-name` | A league season changed through its page, and its name; puts back. The standings step checks there is no Live switch and one read with `p_live` false |
| `competition-nights` | A league's nights. Writes, clearing its own earlier run |
| `competition-night-tournaments` | Nights that are tournaments. Adds two nights a run |
| `competition-on-the-night` | Pairings made on the night. Writes, clearing its own earlier run |
| `competition-teams` | A team league, as its director and a captain. Writes |
| `championship` | A championship's page: its tree, the name card, an event's pop-up |
| `competitions`, `leagues-forward`, `tournament-bracket` | The one list; every old address forwarding |
| `sanctioned`, `staff-events` | Sanctioned events first, with their trophy; the owner's events page. Put back |
| `staff-import` | The owner's CueScore import, the edge function stood in for (a preview and a Done); a player and a stranger refused. Writes nothing |
| **Matches** | |
| `matches` | My Matches |
| `match-singles` | A singles match: New Match, Match settings, frames by the score cards, a frame's card from the history block, Submit on the Scorecard card, the finished match on the new stage. Writes. Its exported give helper sets the lag through `#mv-new-lag` |
| `match-doubles` | The same for a doubles. Writes |
| `match-sets`, `match-points` | Padel won on sets; its points and who serves. Write |
| `match-snooker-points` | A snooker frame's points on the match page. Writes |
| `match-quick-taps` | Every tap lands on a slow line. Writes |
| `match-team-night` | A league's team night, lineup to signatures, across its captains, players and director. Writes |
| `match-new-stage` | The lag, the break and scoring on the stage. Writes |
| `match-new-history`, `match-new-competition`, `match-new-final`, `match-new-player` | The history and panels; no Delete in a competition; the finished match; a player's card. Write nothing |
| `match-look`, `match-message` | The page, and its message pill, for before and after. The pill sits at the foot of the screen, in `#mv-foot` |
| **Players, venues, staff, shop** | |
| `profile` | A profile and the Account card. Puts back |
| `profile-hints` | The hint cards on the profile's drawings |
| `staff-players` | The owner's players page: Check these, Link now, a walk-in dragged onto another. Writes |
| `venue` | A venue changed in place, and its payments check, which needs the payments function served. Writes |
| `shop`, `shop-pay`, `pay-apple` | The shop changed and bought from; the ways to pay (nothing sent to PayFast) |
| `staff`, `staff-officials` | The staff page, top-ups, verifications; coaches and officials. Write |
| **Sandboxes** | |
| `sandbox-index`, `sandbox-parts` | `/sandbox/` and each shared part on it. An event card is at least 1.618 times as tall as wide, its name whole, its picture square and never more than 1.618 times the bottom, and a held card shows every detail line |
| `sandbox-create`, `-entries`, `-underway`, `-rules`, `-import` | The create sandbox and its states |
| `sandbox-manage`, `sandbox-outstanding`, `sandbox-kept`, `sandbox-kept-stage` | The older sandboxes |
| `table-tune` | The sliders on `/sandbox/table/` |

**`staff` uses things up.** Each run joins a walk-in to one of Players 13 to 16, whose player id changes, and takes the one waiting top-up. Run it on a copy reset and seeded **once**, and reset again before a check that needs those four.

### The money checks

`shop` and `staff` write to the local copy's money records. Each is read back on the page (the balance on the person's card equals `tdc_staff_credit_balance` before and after) and then by hand in the ledger:

```bash
docker exec -i supabase_db_theDiveClub psql -U postgres -tA -c "select to_char(l.created_at,'HH24:MI:SS'), p.display_name, l.amount, l.entry_type, coalesce(l.reason,''), l.top_up_id is not null from tbl_credit_ledger l join tbl_players p on p.id = l.player_id order by l.created_at"
```

| Run | Leaves |
|---|---|
| `staff` as the owner | Four rows: an `adjustment` of +25 and one of −25, each with its reason; a `code` of +30; a `top_up` of +50 tied to its request |
| `staff` as plain staff | Two: the code and the top-up |
| `shop` | None, and `tbl_credit_prices` as it found it |
| `competition-pay` | A tournament, and Player 01's +50, −30, −10, +10, +30 |

Any other row is a fault.

## The local copy is production

Two things in production come from dashboard settings, so no migration makes them. **`supabase/roles.sql`** recreates both; the CLI runs it before the migrations on a local build. `db push` never sends it (only with `--include-roles`, which we never use).

| Production has | Made by | Without it locally |
|---|---|---|
| `public.rls_auto_enable()` and the event trigger `ensure_rls` | The Auto-RLS setting | An early migration fails: it revokes execute on that function |
| Default grants in `public` that give new tables, functions and sequences to nobody but the owner | The "don't expose new tables" setting | Everything is open to `anon` and `authenticated`, so a permission test passes that production would fail |

If either setting changes, that file must change with it.

**The fingerprint** (`supabase/scripts/schema-fingerprint.sql`) hashes functions, tables and sequences, constraints, indexes, policies (storage too), triggers, default grants, the event trigger, realtime tables, buckets and schema permissions, one line each. Function text is compared without carriage returns, as some production functions were stored with other line endings. Production's newer Storage service adds four triggers on `storage.buckets`: the only difference expected.

## Backing up production and proving the backup

**The dump is UV's to run**: `.claude/settings.local.json` refuses Claude any `--linked` command, on purpose. It only reads production. The files hold personal data and go in `private-data/`, which git ignores. In **Git Bash** at the repo root (it fails in PowerShell):

```bash
d=private-data/backup-$(date +%F); mkdir -p $d/storage
npx supabase db dump --linked --role-only -f $d/roles.sql
npx supabase db dump --linked -f $d/schema.sql
npx supabase db dump --linked --data-only --use-copy -f $d/data.sql
for b in player-avatars league-pictures team-pictures venue-pictures league-documents product-pictures tournament-pictures wallpaper-pictures; do mkdir -p "$d/storage/$b"; npx supabase storage cp -r "ss:///$b" "$d/storage/$b" --experimental --linked; done
```

No password is asked: the CLI makes a temporary login role. Check the bucket list against `storage.buckets` first; a new bucket must be added to the loop.

**Proving it (Claude):**

| Check | How |
|---|---|
| Every table is in `data.sql` | Count the rows of each `COPY` block against production's counts (read only). Rightly missing: `auth.schema_migrations`, `storage.migrations`, our migration history, `cron.job` (our migrations make it), `cron.job_run_details`, `vault.secrets` |
| Every stored file | Count each bucket's folder against `storage.objects` |
| The schema | `npx supabase db reset`, then the fingerprint on both sides |
| The data restores | Empty the local tables (`session_replication_role = replica`, `truncate … cascade`), load `data.sql` table by table as `supabase_admin` through `docker exec -i supabase_db_theDiveClub psql`, then compare each table's count and an md5 of its rows (`set timezone to 'UTC'` on both sides) |
| Clean up | `npx supabase db reset`, so no real data stays, then `npx supabase test db`; delete any scratch copy |

- **The local stack is older than production's services.** It lacks `storage.bucket_lifecycle_states` and `storage.lifecycle_abandoned_artifacts`, and three auth tables have a newer column in production (`custom_oauth_providers`, `saml_providers`, `one_time_tokens`). Leave those blocks out of the local test. A restore into a real project has none of these gaps.
- **A refused `COPY` swallows the next table's**: `psql` reads its rows as commands. Load the next table alone to prove it.
- **Not in any dump, and no migration touches them:** the edge function secrets and the auth settings (providers, SMTP, redirect addresses).
- Supabase's own nightly backup (Database › Backups, 7 days on Pro) is the first way back; this dump is the second.
