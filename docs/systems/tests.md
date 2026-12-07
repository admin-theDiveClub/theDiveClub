# Tests

How the database is tested. Set up 23 Oct 2026, replacing the scratch databases that were rebuilt — and lost — in every chat's container.

## Running them

| Job | Command | Touches |
|---|---|---|
| Start the local copy (once per laptop restart) | `npx supabase start` | Local only |
| Rebuild it from every migration | `npx supabase db reset` | Local only |
| Run every test | `npx supabase test db` | Local only |
| Run one file | `npx supabase test db supabase/tests/<file>` | Local only |
| Check local still matches production | `supabase/scripts/schema-fingerprint.sql`, run on both | Production read-only |
| Every test again with the competitions mirror's check at its end (until the functions have moved, RD1 step 4; a moved table's check now proves the copy back) | `python -I tools/competitions-move/mirror-tests.py` | Local only |
| A step 4 area's functions give the same answers on production's data: every account, every row, before its migration and after | Load a backup (`tools/competitions-move/load-backup.py` says how; then the move with `psql -1`), then `tools/competitions-move/compare-reads.sql` with `-v label=before`, the area's migration with `psql -1`, and again with `-v label=after` (the file's header has the commands). Delete the load after | Local only |
| Rehearse a push of the competitions migrations on a fresh production backup, before UV pushes them: the local copy rebuilt to production's last migration, the backup loaded, each newer migration applied as `db push` would (one transaction each) with the mirror's check after it, then the move's fingerprints (part A, unchanged) and checks (part B, all ok) and every read compared. Resets the local copy and deletes the load at the end (`--keep` leaves both, to look into a failure). A read difference is listed with both answers in `private-data/rehearsal/reads-after.txt`: one that is the same list in another order (rows that tie, or a list with no set order) is not a fault | `python3 -I tools/competitions-move/rehearse.py <backup>/data.sql <production's last version>` (from `npx supabase migration list`) | Local only |

Docker must be running. On the Mac (from 12 Nov) that is **OrbStack** (`brew install --cask orbstack`, chosen by UV over Docker Desktop as lighter and quieter); open the app and the `docker` command works. On the Windows laptop it is Docker Desktop (23 Oct; in use again 7 Dec). The page checks run on both (7 Dec: `tools/page-check/lib.mjs` starts `npx` through a shell and finds Chrome under Program Files on Windows, and `check.mjs` sets the browser's language to South African English, so a date reads "14 Dec" whatever the laptop's own language). **Never add `--linked` to `db reset` or `test db`**: that runs against production, which has no rollback.

Before a migration is handed to UV: write it, `db reset` (which applies it after all the others to a clean database), then `test db`. Both must pass.

## A page against the local copy

Built 4 Dec 2026 for the new UI's pages (`docs/design/in-place-editing.md` §4, step 6), so a page can be tried on a migration before UV pushes it, and checked with no one watching.

| Job | Command | Touches |
|---|---|---|
| The site on the local database, by hand | `npx eleventy --serve`, then open any page with `?db=local`; `?db=live` turns it back. A red "Local database" flag sits at the bottom left while it is on | Local only |
| Accounts and a test tournament | `node tools/page-check/seed.mjs` (again after every `db reset`) | Local only |
| Check a page | `node tools/page-check/check.mjs <page>` | Local only |
| Prove a page looks as it did (a part moved into shared code) | The last commit's site built in a separate checkout, `check.mjs <page> --still --site <it>` (before) and `check.mjs <page> --still` (after), then `node tools/page-check/compare.mjs <before> <after> --tolerance 24` (below, "Before and after") | Local only |

**The switch** (`supabaseClient.js`, `TDC_LOCAL_DB`) answers only on `localhost` and `127.0.0.1`, so it can never turn on on the live site. It is kept in the browser until `?db=live`. The local key in it is the CLI's fixed publishable key, not a secret.

**The seed** makes a director and 16 players (`director@page-check.local`, `player01@page-check.local` …; the password is in the script, local accounts only) through the local auth's admin API, so the sign-up trigger gives each a player row as a real sign-up does. Then, signed in as the director, it makes two tournaments through the site's own functions: one with every part empty (not public, the 16 confirmed), one with every part filled (public, a date a week on, The Dive Club and Basil's, a referee, recurring, four confirmed). The director is made an admin of those two venues straight in the local database (`docker exec … psql`), as a venue's staff is set by migrations. Then, as Player 01, two matches against Player 02 with breaks recorded and nobody known to break, so the match page asks on its message pill: one lagging every frame, one on a schedule (under both the answer is for the frame alone and kept in the browser, so a check may answer it and write nothing). Then a singles league like Summer Singles through today's league functions ("Page check singles …": an earlier season finished, and a season visible to the public where players put their name down and Paid also confirms, the 16 in the league, Player 02 to 13 having said they are playing, Player 17 to 19 with a name down, Player 20 in nothing), and a team league's season with Player 01 and 02 in it on no team (the person screen's Away and Suspend, which the database keeps in a team league only). The accounts are kept between runs and each run makes new tournaments, leagues and matches. The ids go to `private-data/page-check/seed.json`. The service key is read from `npx supabase status` each time and never kept.

**The check** builds the site afresh, serves `_site` on a free port, and opens the page in headless Chrome (no packages: Node's own WebSocket on the DevTools protocol) at 420px and 1280px, as the page file says: the director, a player, signed out. A signed-in visitor's session is put in the browser before the page loads, as if they had signed in earlier. Each step in `tools/page-check/pages/<page>.mjs` is pressed in turn, and the check fails on any console error, uncaught exception, failed request, or "TDC (Error)" shown on the page. A step that expects a refusal says so. `--still` turns the phone's "less motion" on and waits for every fade, so the moving pool table stands still and two runs' screenshots compare; the server keeps one port (48080) so a page that draws its own address (a QR) does too. `compare.mjs` says, for each screenshot, the same or how many pixels differ, where, and by how much: Chrome's fading scrollbar moves the right edge by about 20, so `--tolerance 24` passes it and nothing that changes the look. Edge functions are not served on the local copy, so a call to one is listed as a note rather than a failure (today, the signed-out page's sign-in QR); they are tested on the live site. A page file may start the page from a **state** (`state: '<name>'`, a file in `tools/page-check/states/`: browser storage set before the page loads, such as the create sandbox's tournament under way), so the parts that show only in that state are checked: on 4 Dec a part showing only once under way (the standings) went wrong unseen because every check opened the sandbox empty. A page file may name the errors it shows on purpose (`allow`, an error path being checked), each listed as expected; its steps then check the message showed. A step may open another address (`goto`), take the whole page (`shot: 'full'`) or one element alone wherever it is, without scrolling to it (`shot: { of: '<selector>' }`, the site's bar out of the picture), and keep what the page says of itself as JSON beside the screenshots (`dump`: an element's computed styles and box), which `compare.mjs` then holds exactly, value by value, between two runs (7 Dec, for a page that needs a sign-in, where `styles.mjs` cannot go). A page file's `dialogs: true` answers the page's own questions (`confirm` yes, `prompt` from a list in `sessionStorage` `pc.prompt`) and keeps each one asked in `pc.dialogs`, so a page that asks before it writes can be driven through. Screenshots go to `private-data/page-check/<page>/`. Chrome and the server are stopped at the end whatever happens, a run stopped from outside (Ctrl-C, a timeout) included. `--no-build` reuses `_site`; `--as` and `--widths` narrow a run.

**Before and after** (the proof that moving a part into shared code left a page as it was, `docs/design/in-place-editing.md` §4 step 6). The "before" is the last commit's site, so it is the page as it really was:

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

On Windows, where `ln -s` copies, leave the link out: build with the repo's own Eleventy from inside the checkout (`cd $S/lastcommit && node <repo>/node_modules/@11ty/eleventy/cmd.cjs --quiet`), then copy `_site/scripts/vendor/` across from the repo's build (the build copies those files from `node_modules`).

Run both for each state a part shows in (`--state <name>`, as the page files do). `styles.mjs` compares the computed style of every element a stylesheet's rules reach (`parts.css` unless `--css` says otherwise), the last commit's build against the current one, with less motion on so the site's drifting light stands still: exact, where pixels are not for a page whose own content moves between runs (the outstanding page differs from itself by some 78,000 pixels a run). On 4 Dec: the create sandbox 125 elements, the Manage sandbox 110, `/sandbox/` 125, the outstanding page none, every one the same.

A difference left after `--tolerance 24` is looked at, not explained away: on 4 Dec the one left was a single row of anti-aliasing on one line of the Format card's drawing at 420px (a sub-pixel shift). **To tell noise from a change, run the "after" again** (7 Dec): six pixels on one row of the Breaks tree's lines at 420px differed in two runs of three of the same build and matched the old page exactly in the third, so the build differs from itself there and nothing moved. **A real change is not small** (7 Dec): a new rule named `.mg-person-role`, a class the banner already used, moved the banner's officials 14px and showed as thousands of pixels on every page with a banner; the comparison caught it before hand-back. Before adding a class to `parts.css`, search the last commit for its name (`git grep`). **Take both sets of pictures before any check that writes** (7 Dec): `competition-run` and `competition-formats` play matches with the seed's players, and afterwards `competition` shows them differently (456 pixels at 420px), on the old code as on the new; a fresh "before" from the last commit's site settles which it is. **The whole round takes about half an hour** (ten pages, each twice, every fade waited for): run it in the background printing as it goes, never piped through `tail`.

| Page file | Covers |
|---|---|
| `sandbox-create` | The create sandbox, signed out: every banner part and tile opens its card; the banner's empty space opens Details and its Rules screen; the short code under the QR, changed on its card. The look the real page is compared with |
| `tournament-bracket` | The old tournament page's address since 5 Dec: it forwards to `/competition/?c=` with the seeded tournament's id, `&mode=rounds` kept (the draw on Rounds), as all three; proves the local switch, the seed and signing in survive a forward |
| `tournament-tv` | The old draw page in the TV's frame (`&tv=1`): the one visit that does not forward, as the director and signed out |
| `sandbox-index` | `/sandbox/`, drawn by the create sandbox's script: the banner open |
| `sandbox-create-entries` | The create sandbox from the state `sandbox-entries`: the two lists, a list's card, Entries named on the switch, Players (the players in columns) and back, active only showing Confirmed alone |
| `sandbox-create-underway` | From `sandbox-underway`: the standings across the card's width, the knocked out grey, the bracket's colours (finished green, played yellow, a round's name by its matches), rows no taller than a picture needs, the names' colours (in, playing, out), the compact switch above their heading (the players in columns, the knocked out grey), a player in focus and out of it (a second tap, a tap beside), active only on and off (finished matches gone, the rest kept, the bracket packed with its three lines and each match level with what feeds it, the players switch left alone), the players switch on its own (the knocked out gone from Standings, the draw left alone), the tables in their own card under the draw (upright, in one row, a free one grey, a tap on a table or beside them opening the Tables card; the state has tables 1 to 4), a card's table under the card, a match's summary, the standings' card |
| `sandbox-create-rules` | The match rules: Breaks on the Discipline card, Draws and Timing on the Win condition card; grey at first, Record who breaks letting the lower three play, B&F bringing rB&F, GB yellow, B&F off taking GB, the ways grey while draws are off and open once on, even in a knockout, one chosen, the shot clock's numbers opening with it, a wrong one refused on Save and the rest kept |
| `sandbox-create-import` | The create sandbox loading a real tournament (`?from=`, the seed's filled one on the local copy), as its director; signed out, the sign-in card |
| `sandbox-manage` | The Manage sandbox: its icons, then the pool table's banner |
| `sandbox-outstanding` | The outstanding page, the whole page in one screenshot (run it at `--widths 1280`) |
| `competition` | The tournament page (`docs/systems/competition.md`) with the seed's first tournament (every part empty), as all three; grows with each step of `docs/design/competition-page.md` |
| `competition-full` | The same with the seed's second (every part filled, visible to the public), as all three: who may change what (the director's taps open cards; anyone else's open only the QR and a match's summary). Since 7 Dec: the places meter shown to all three and a button only for the director; for anyone else a tap on it, a list, the status badge, a round's name or the draw opens nothing and a match's card holds no squares; the outline shown once to the director alone; See it as a player switched on (every control off, the pill), held through a reload, and back by the pill and by the status badge |
| `competition-missing` | No `?c=` (a new tournament: its labels, its name's card; signed out, a sign-in), and the error paths: an id no tournament has, an id that is not one; each message checked, nothing else allowed |
| `competition-run` | A tournament made from the blank page and every write made through the page, as its director (both widths since 7 Dec; plain pictures only, as a picture of one element alone sets off STATUS TP1 on this page): the banner's cards, the tiles, players and walk-ins, Paid, entry settings, the match rules (kept on the Discipline card and read back), the draw run, a match scored and published (the winner moving on), a walkover and its undo, a table, the tables set on their card and shown under the draw, table 2 freed and its match put back on the Tables card, a finished match given a table afterwards, a round's rule, the compact standings, a player in focus, a standings column, the status, Make the next one and History. Makes new tournaments each run. Since 7 Dec: what can be tapped shown as the blank page opened; each match setting that had no home saved and read back (When time runs out, Who breaks next, B&F needs the breaker, Scores and approval's four); the places following every change; a match's squares under each of the five win conditions, set as that match's own: typed, dragged with the number over the finger, a number the win condition cannot take refused in words and put back, the draft kept, then Publish (a finger is pointer events sent to the page, as `sandbox-parts`) |
| `competition-formats` | Double elimination, round robin and groups then knockout, each made in the database and played through on the page: every fixture laid out, the Rounds view, the losers' side filling, the tables' points, the knockout made from the groups |
| `competition-league` | A league season on the tournament page (`docs/systems/competition.md`, "A league season"), on the seed's singles league, as all three: the banner in a league's words; as whoever runs it every card opened and every write made through the page, read back after a reload and then put back as the seed left it (the names, the dates on the range calendar, a venue, a referee, Scores and approval, the short code, the status and Ready to begin's lines, the notes and their pill, the PDF upload and its refusals, the tiles and the season format's squares, the players and the person screen, Paid also confirms, the entry settings, the standings' columns), New season and History, an earlier season read only, See it as a player; Away and Suspend on the seed's team league. A player: Confirm that I am playing and back. Run it after the seed; it can be run again on the same seed |
| `competition-look` | The page whole, the Run the draw card and a match's card, as the director, for looking at; no writes |
| `sandbox-parts` | The new UI's parts on `/sandbox/` (`docs/design/new-ui.md` §3), signed out, a finger played by pointer events: the squares picker under every win condition (a tap, a tap on the last filled square, a drag stopping at what can be reached, the number in its bubble over the finger and fading after), the box following, a typed number refused (red, said why, put back when left), Publish and W/O; the meter's sizes and its bar past 64; the night strip's five states, a second tap, a match dragged onto a night; the range calendar (a night skipped and brought back with the strip following, another night of the week, every 2 weeks, the date fields); the hour bar dragged across midnight, held at its ends, the arrow keys, Closed, a second stretch; the week strip and a day's bar on a card kept on Save; the podium; the four trees and Who meets whom; the person screen's three sections; the message pill; then every card in the light theme. Allows one error, the banner's NaN at 1280 (STATUS TP1) |
| `match-message` | The match page's message pill, on the local copy with the seed's two matches, from the state `match-toured` (How to score already seen), as a player and a watcher: the lag asked and who breaks asked on the pill, above the yellow pill and in the stage's middle; a player's answer fading it; the pill's computed styles and box kept (`dump`). Run before and after a change to the pill with `--still` and compared: on 7 Dec, the pill moved into the shared part, 14 pictures the same and 2,818 values each the same |

## The local copy is production

`npx supabase start` and `db reset` build a real Supabase — Postgres 17.6, the real `auth` schema and `auth.uid()`, storage, realtime, the `anon` / `authenticated` / `service_role` roles — and apply every file in `supabase/migrations/`. Nothing is stubbed.

Two things in production were made by dashboard settings rather than migrations, so a fresh database lacked them. **`supabase/roles.sql`** recreates both. The CLI runs it before the migrations on a local build; `db push` never sends it (only with `--include-roles`, which we never use).

| Production has | Made by | Without it locally |
|---|---|---|
| `public.rls_auto_enable()` and the event trigger `ensure_rls` | The Auto-RLS setting | Migration `20260925065614` fails: it revokes execute on that function |
| Default grants in `public` that give new tables, functions and sequences to nobody but the owner (and `service_role` truncate/references/trigger/maintain on tables) | The "don't expose new tables" setting | Every table and function is open to `anon` and `authenticated`, so a permission test passes that production would fail |

Both were copied from production's own catalogue on 23 Oct. If either dashboard setting changes, this file must change with it.

**The fingerprint** (`supabase/scripts/schema-fingerprint.sql`) hashes functions (text, permissions, owner), tables and sequences (columns, defaults, RLS, permissions), constraints, indexes, policies (including storage), triggers, default grants, the event trigger, realtime tables, buckets and schema permissions. On 23 Oct all 11 lines matched. Function text is compared with carriage returns stripped: some earlier chats applied migrations from LF copies, so production's stored text differs only in line endings.

Run it after anything is changed in a dashboard, or whenever a test result and the live site disagree.

## Backing up production and proving the backup

First done 3 Dec 2026 (RD1 step 1), and done again on the day of the competitions switch. The dump commands are UV's to run: `.claude/settings.local.json` refuses Claude any `npx supabase … --linked` command, on purpose. They only read production; the files hold personal data and go in `private-data/` (git ignores it). In **Git Bash** at the repo root (PowerShell's `mkdir -Force` and `foreach` fail there; on 3 Dec the folder was never made and every dump failed):

```bash
d=private-data/backup-$(date +%F); mkdir -p $d/storage
npx supabase db dump --linked --role-only -f $d/roles.sql
npx supabase db dump --linked -f $d/schema.sql
npx supabase db dump --linked --data-only --use-copy -f $d/data.sql
for b in player-avatars league-pictures team-pictures venue-pictures league-documents product-pictures tournament-pictures wallpaper-pictures; do mkdir -p "$d/storage/$b"; npx supabase storage cp -r "ss:///$b" "$d/storage/$b" --experimental --linked; done
```

No password is asked: the CLI makes a temporary login role. Check the bucket list against `storage.buckets` first; a new bucket must be added to the loop.

**Proving it (Claude):**

| Check | How | 3 Dec |
|---|---|---|
| Every table is in `data.sql` | Count the rows of each `COPY` block; compare with production's row counts (MCP, read-only) | 100 tables, 11,739 rows, every one equal. Not in the file, rightly: Supabase's own `auth.schema_migrations` and `storage.migrations`, our migration history (the repo's files), `cron.job` (made by our migrations), `cron.job_run_details` (a log), `vault.secrets` (empty) |
| Every stored file | Count each bucket's folder against `storage.objects` | 31 files in 8 buckets, equal |
| The schema | `npx supabase db reset`, then the fingerprint on both sides | Equal except 4 triggers on `storage.buckets` that production's newer Storage service adds; our own 38 triggers hash equal |
| The data restores | Empty the local tables (`session_replication_role = replica`, `truncate … cascade`), load `data.sql` table by table as `supabase_admin` through `docker exec -i supabase_db_theDiveClub psql`, then compare each table's count and an md5 of all its rows (`set timezone to 'UTC'` on both sides) | **All 65 of our tables identical, row for row**; auth and storage equal in count |
| Clean up | `npx supabase db reset` (no real data left locally), `npx supabase test db`; delete any scratch copy of the data | Done |

**Version gaps in the local copy, not faults in the backup.** The local stack runs older Supabase services than production, so on 3 Dec it lacked `storage.bucket_lifecycle_states` and `storage.lifecycle_abandoned_artifacts` (both empty) and three auth tables had a newer column in production (`custom_oauth_providers`, `saml_providers`, both empty; `one_time_tokens`, 3 live links). Leave those blocks out of a scratch copy for the local test. A refused `COPY` makes `psql` read its rows as commands and swallow the next table's `COPY` (on 3 Dec, `auth.refresh_tokens`): load the next table alone to prove it. A restore into a real, current Supabase project has none of these gaps.

**Not in any dump, and not touched by migrations:** the edge function secrets and the auth settings (providers, SMTP, redirect URLs). Supabase's own nightly backup (Database › Backups, 7 days on Pro) is the first way back; this dump is the second.

## Writing a test

One file per area, named `NNN_area.test.sql` so they run in a fixed order. Each is one transaction that ends in `rollback`, so tests never see each other's data:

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

The helpers (`supabase/tests/_helpers.psql`, loaded inside each file's transaction):

| Helper | Does |
|---|---|
| `tests.create_user(name, confirmed default true)` | A new account; the signup trigger makes its player row. Returns the account id |
| `tests.player_of(user_id)` | That account's player id |
| `tests.sign_in(user_id)` | Act as that account: role `authenticated`, JWT claims set, so `auth.uid()` and `private.tdc_me()` see it |
| `tests.sign_in_anon()` | Act as someone not signed in |
| `tests.sign_out()` | Back to `postgres`, to set up data or read tables directly |

Call the `tdc_` functions as the user who would call them from the website, never as `postgres` — the permission checks are most of what is being tested.

## What exists

| File | Covers |
|---|---|
| `000_harness.test.sql` | The helpers themselves: signing in reaches `auth.uid()`, roles change, `anon` cannot read players |
| `010_match_create.test.sql` | `tdc_create_match`: who may start a match and against whom (walk-ins need venue staff), the ruleset checked whole and stored as given, versions 1 and 2 refused (since 3 Dec) |
| `011_match_frames.test.sql` | Recording, correcting and removing frames; the score counted from frames; break sides derived, corrected by hand and carried through; the `card_version` guard (`TDC01`); abandoned matches |
| `012_match_card.test.sql` | A singles card: submit, answer, dispute, withdraw, reopen; a changed card retiring a submission; silence settling it; approval `none` settling on submission and staying settled; the lock on an agreed card, including a direct table write |
| `013_match_access.test.sql` | Who may edit: either player, outsiders, venue staff, a tournament's director / referee / scorer under each `score_entry_mode`, the rank guard; no direct writes to the match tables; only players answer |
| `014_match_approval.test.sql` | A card in a tournament: when each approval mode publishes, a published card reading as settled with `can_object` / `object_until`, objections (recorded, never unlocking, once each, only inside the window), approve and send back (TD only, reason required, send back really unlocks, approve → send back → approve again), the TD correcting a locked card |
| `020_league_settings.test.sql` | Ruleset version 3: team size bounds, the rotation table's checks (size, one away player per session, session 1 the captains' order, repeats allowed), who meets whom under the cyclic shift and an LD's table, the card length from team size; `tdc_update_league` re-freezing only untouched matches (a locked side, a frame and a card event each keep theirs), its counts, and who may call it |

| `021_league_entry_confirmation.test.sql` | What confirms a league player under each entry mode and paid-confirms setting |
| `022_league_season_update.test.sql` | Renaming a season renames its period unless shared; dates set exactly; refusals |
| `023_league_team_limit.test.sql` | A team's limit (team size + reserves): a captain refused at it, the LD past it, away freeing a place and back refused while full, who may mark a player away, the only captain, withdrawn not counting, lowering reserves, every league needing a team size |
| `024_league_lineup_sessions.test.sql` | A three-man night: three positions, nine frames built by the rotation, an empty seat waiting rather than a walkover, the three reserve rules and putting a regular back, a captain kept out of the other side's seats, signing turning empty seats into walkovers with the signature still current |
| `025_match_delete.test.sql` | Who may delete a match: either player of a social one (and a stranger refused), only the director of a tournament match, only the league director of a league match (a captain with a frame refused); a match with frames really deleted |
| `026_match_settings.test.sql` | Who may change a match's rules and time: either player of a social one, only the director of a tournament match (a player and a referee refused, but a player may still record the lag winner with the rules unchanged), only the league director of a league match (a captain refused); nobody once the card is settled or approved, directors included |
| `027_team_frame_players.test.sql` | On a team card `tdc_record_frame` neither changes who is in a frame nor makes one: an outsider, the other side's seat, a player's own opponent, the director, a frame off the card — all refused, and the outsider gains no edit rights. An identical list, a lag with no list, a frame whose player has since left the team, the director's clear–swap–record correction, and a singles frame all still work |
| `028_merge_players.test.sql` | The walk-in merge through `tdc_staff_link_account`: a league player's squad place, lineup position, notification settings, team and singles frames all carried onto the walk-in record, the signup record gone and signing in reaching the walk-in. Clashes written directly: the account's squad row, position and setting stand, the walk-in's position is emptied, and the merge does not fail. Fails 7 of 16 against the old function |
| `029_my_leagues_list.test.sql` | The leagues list (`tdc_my_leagues`): end date, discipline and team size from the merged rules (a season's override winning), team and active-player counts across the league, a new season taking entries; a stranger sees nothing, anon refused |
| `030_league_status_search.test.sql` | A season's status: only the league director sets it (captain, stranger, anon refused), unknown and empty statuses refused. The search: only listed seasons a player can get into, each filter alone and combined, singles finding nothing yet, unknown filter values refused |
| `031_match_referee.test.sql` | A match's own referee: who may set it (either player of a social match, a tournament's director, a league director; not a stranger, a captain, the referee themselves, or anyone once settled), never a walk-in, a player as their own referee; the referee scoring at rank 50, outranking a player and outranked by the director, under `score_entry_mode: referee` too; removing them giving the players the frames back; the match list's `refereeing` row and `needs_me`; the referee submitting but not answering; the merge carrying the column |
| `032_league_fixture_tables.test.sql` | Matches per team per round (two passes of the round robin to a night: four fixtures in round 1, every team twice, positions running on, round 2 a week later) and table numbers (running on through the night, the second pass included, so no team plays two of the night's matches on the same table; a bye on none); adding and changing a fixture's tables, a change of something else leaving them; table 0 and seven matches a round refused |
| `033_league_roster_pictures.test.sql` | A team's roster and the league's officials carry each player's `avatar_path`; the officials still read as before |
| `034_league_pictures.test.sql` | A league's picture: its director uploads into the league's folder of `league-pictures` and sets it (getting back the one replaced), a path outside the folder is refused, clearing it; a stranger can neither set it nor upload |
| `044_match_break_in_play.test.sql` | The break event in play (`tdc_set_break_in_play`): either player saves and changes it, stored with its frame and card version, `card_version` unmoved and a submission standing; a stranger, anon, a frame not in play (`TDC01`), a non-event, a direct table write and a settled card refused; saving or removing a frame leaving it behind the card's version |
| `054_team_join_requests.test.sql` | Asking to join a team: who may ask (not a stranger, not somebody on a team, not a full team), asking twice one request and one notice to the captain linking to Players, who sees which (the player their own, a captain their team's, the director all, a stranger none), declining (only that team's captain), taking back, taken onto a team clearing every request and telling the player only if they asked, the walk-in merge carrying a request |
| `047_open_tournaments.test.sql` | Visible to public (off by default; on shares the poster, at creation and afterwards, keeping the poster's own choices; stop sharing turns it off; off leaves the poster) and `tdc_open_tournaments`: a player finds a listed Draft or Open one, not once entered; never td_only, Draft set by hand, or a drawn one; not the director's own; anon refused |
| `059_venues_shown.test.sql` | Every read naming where a competition is played, in order, never what it belongs to; a closed venue still named; a league night's own venue or the season's list; the poster holding the list and following it without sharing; a venue's page listing what is tied to it, only what is listed, signed out |
| `065_title_ladder.test.sql` | The title ladder: only an owner of The Dive Club reads or changes it (another venue's owner, its staff, a player and anon refused, no direct table access); the draft's ends and UV's Space steps; adding, changing and deleting titles and groups, several titles on a step, and the refusals |
| `058_venues.test.sql` | Who may tie a competition to a venue; played-at giving no rights; a season's list copied on; a fixture's own venue and inheriting, never reaching the match; signed-out reading; editing; the picture |
| `069_league_public_reads.test.sql` | A league's Season and Standings for somebody not signed in: nothing while not Visible to public, the same as no such season; the names and faces switch (off by default, only whoever runs it); off, no players on a team and Standings display names with only the ranking counts; on, rosters with no ids or status and the withdrawn left off; no surname, player id, match id or pairing anywhere; the exact list of what a stranger can reach |
| `072_league_placeholders.test.sql` | League placeholders (UV, 11 Nov): a walk-in entered without the placeholder mark still refused, with it allowed; `tdc_add_league_entrant` still refuses a walk-in; an account holder needs no mark; a captain puts a placeholder in the squad and a position; signing up with the placeholder's email finds and claims the record, keeping its id and team place; a fixture's `external_ref` once per season |
| `078_league_rotation_frame_order.test.sql` | A rotation table setting the order of a session's frames (UV, 16 Nov): the Billiard Café scoresheet's table as pairs accepted; a home or away player twice in a session, a row mixing pairs and numbers, a pair of three, and session 1 out of the captains' order each refused; a short row of numbers keeps its old message; a table mixing a row of numbers and rows of pairs (what the settings page sends) accepted and read row by row; F6–F10 and F21–F25 as on the sheet, every pairing once, sessions unchanged; the cyclic shift and a table of numbers unchanged; saving the table updates the untouched match and keeps the one under way, whose frames stay where they were, while the untouched one is built in the new order |
| `073_league_submit_lineup.test.sql` | A lineup in one call (UV, 12 Nov): the other captain refused; a player from the other team, one player in two positions, a position for somebody not here and a fourth position each refused with nothing saved (squad, order and locks as before); the captain's call sets the squad to exactly who was sent and the order as sent, emptying an earlier save; a second call for a locked side refused; the director's call for the other side builds the frames as sent |
| `087_player_profile_break_outcome.test.sql` | The profile's frames carry the break result (migration `20261119142114`, the player star): in and dry as recorded, null where none was recorded, who broke and who won unchanged |
| `141_competitions_tables.test.sql` | The competitions redesign's tables (step 2, 3 Dec; nothing writes them yet, so rows are written directly): row security on, no policy and no grant on all sixteen; every new player and walk-in getting one solo entity with its member row; play fitting the side size, team features needing teams, no level below the series naming the sport, format options checked; a member's place, captaincy, status and competition; one entry per player per competition, from the entry's side and the member's, a withdrawn entry still counting; match numbers and outside references unique across a competition's stages; a bye with no match; a match's stage in its competition, its sides differing, deleting a stage keeping the match; an entry standings column taking a team's or an entrant's value; one table 1 per venue |
| `142_ruleset_v4.test.sql` | Ruleset version 4: a complete cue sports ruleset accepted; the sport required and known, the version a number, no `team_size`; every switch true or false and every number whole and in range, each named when wrong; a rotation table checked for its own shape with no team size; version 3 unchanged, still not type-checking its version 1 keys |
| `143_merge_players_competitions.test.sql` | The walk-in merge and the competition tables: the walk-in's solo entity taking the account's entry, match side and deleted-match side, the account's going; a team place moving with its captaincy; one join request standing where both asked; the merge refused for two records in one competition, one pair or one match; where only the account has a solo entity, it becoming the walk-in's |
| `144_competitions_writes.test.sql` | Stage 3 of the competitions redesign, one section per old table as its writers move: nothing of ours writes a moved old table but its mirror back; the standings columns (a season's and a tournament's defaults, add, move, rank, remove, reset) written to the new table and the old one the same, field for field; the leaves (round rules set, moved by inserting and deleting a round, cleared; a poster made, published, unpublished; a buy-in added, paid, removed; a join request asked, cancelled, declined; a connect request naming its competition) |

**A league needs a team size since `20261023213048`**, and `tests.rules()` carries `team_size: 0` (it is `DEFAULT_RULES`, for matches). A test that makes a league passes `tests.rules('{"team_size": 5}')` or similar.

`tests.rules(overrides)` in the helpers is `DEFAULT_RULES` from `match-settings.js` with overrides laid on top — **version 3 since 23 Oct**. Keep it in step with that file. Versions 1 and 2 are refused since 3 Dec (`010`). A version 4 ruleset is `tests.rules()` without `team_size`, with `version` 4 and `sport` `cue_sports` (see `142`); `tests.rules()` moves to version 4 when the create functions do (competitions redesign, step 4).
