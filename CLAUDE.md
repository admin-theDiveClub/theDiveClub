# theDiveClub — start here

theDiveClub (thediveclub.org) is the web app and PWA for **The Dive Club**, UV's pool lounge in Johannesburg (C5, The Gantry, Lonehill/Fourways). It is also designed as a **multi-venue platform**: other pool clubs will be able to adopt it, and players will share one community across venues.

This file is read at the start of every session, so it is kept short. **The detail lives in the files listed under "Where things are", read when the work touches them.**

---

## 1. How UV works — non-negotiable

- **Claude writes files and commits them. UV reviews and runs** (UV, 7 Dec). Claude Code commits on **`production` only**, once a task's checks pass, **one commit per task**: a subject, plus a body of three or four lines when the change is not self-evident. **Claude never pushes, never commits to `main`, and never amends, rebases, resets or merges** (`.claude/settings.json` blocks those and allows commits). A migration is committed with its code; **UV pushes it to the database**. Claude in claude.ai does not commit.
- **Explain what you are about to do before you do it**, especially before running a command that changes anything or asking for access.
- **State the assumption and carry on; ask only when a wrong guess is costly to undo** (UV, 28 Nov: too many questions, and the wrong assumptions). Before assuming or asking, check `docs/design/`, `docs/DECISIONS.md`, the system file for that area and the context UV has already given. Ask everything needed in one go, never a stream of questions. Never invent a problem or a rule UV hasn't raised and present it as his (e.g. a TD entering their own scores at a non-sanctioned event is fine).
- **Build only what UV asked for.** No extra features, refactors or "while I'm here" changes. If something else looks worth doing, propose it and wait.
- **Decisions in `docs/DECISIONS.md` and `docs/design/` are settled.** Follow them; don't reopen them. If the work seems to conflict with one, stop and say so. **DECISIONS.md records UV's decisions.** A choice Claude made on its own is asked first, or marked as Claude's; it is never written as *Decided by UV* and never quoted back to UV as settled (30 Oct: a Claude-chosen broadcast was cited to UV as "the decision you'd be reversing").
- **Plan first, then wait.** For anything beyond a small fix, say which files will change and how, and wait for UV's go-ahead before writing.
- **Before starting a task, check the working tree is clean.** If it isn't, say so in one sentence and ask whether to commit what is there, so a bad run can be undone. Never a refusal: once UV has answered, start.
- **One thing at a time**, with a test after each. Plain language, explain outcomes rather than internals; UV reads code only up to a point and does not want to write SQL. **Tables over prose** for lists.
- **Tell UV when to start a fresh conversation** (at each milestone, or when a session has grown long) and **which model suits the next job**, by the rules in `docs/MODELS.md`. UV aims to use his Max 5x allowance fully.
- **Never fall back silently.** On a failure show `TDC (Error): …` on the page and `console.error` with an `[Area]` prefix, using the helpers in `scripts/tdc.js`.
- **Never put secrets in client code or the repo** (VAPID private key, service-role key).
- Files use **LF and tabs**, enforced three ways (UV, 28 Nov): `.gitattributes`, `.editorconfig`, and a Claude Code hook (`tools/eol/hook.mjs`, wired in `.claude/settings.json`) that converts every file Claude writes to LF at once. **Never fix line endings by hand**; if `npm run check` reports CRLF, run `npm run eol`.
- **Dashboard settings** (Supabase, Google, Resend, Squarespace) are done by UV. Test locally with `npx eleventy --serve` before pushing, then check the live site after a deploy.
- **UV will not remember implementation details.** These files, migration comments and commit messages are the memory.

## 2. Session start

Before replying with anything else, read this file, `docs/STATUS.md`, and the system and design files for the area you are about to work on (a STATUS row's full text in `docs/STATUS-detail.md` only for the item you are on). Then tell UV in a few lines what you read, what you take the current state to be, and what you think the next piece of work is. **Do not write a file or ask a question until you have done that.**

## 3. Every milestone

**Each fact is written once** (2 Dec: the docs had reached 2.3 MB, the same change told in up to five files). The system file says how it works, DECISIONS says why, STATUS says what is left; the others point, never retell.

1. Write the files.
2. **If a UI part was made or changed**, update its row in `docs/design/in-place-editing.md` §2 (what it is, its code, UV's ui-list items). Update the system file in `docs/systems/` **in place**, so it says how the system works now: change the paragraphs that are no longer true rather than adding a dated section at the end. The why goes in DECISIONS, the history is git.
3. Update `docs/STATUS.md` — remove what is done, add what was uncovered. **One line per row**; the steps to try and any detail go in `docs/STATUS-detail.md` under the same id (STATUS §7).
4. Add to `docs/DECISIONS.md` if a real decision was made: **a few lines** — the decision, why, what was rejected. No pixel values or tuning passes (DECISIONS, "Keep an entry short").
5. **If new data was defined, update the points page too** (UV, 6 Nov; `docs/systems/points.md`, "When new data is defined").
6. Run `npm run check` (line endings and the site build). **Only when something in `supabase/` changed** (UV, 14 Dec), the database tests too: `npx supabase db reset`, then `npx supabase test db` (local only — see `docs/systems/tests.md`). **Not done until they pass.** If one fails, fix it before replying; report the result, never the intent. Keep the hand-back short: what changed, test result, commit subject.
   **Only the checks the change needs** (UV, 10 Dec). Past those, run only the page check that drives the changed behaviour, plus a WebKit picture of each new or changed part. **Never run a batch of page checks one by one.** When the change alters what older checks expect, read them and update them; don't run them to find out. A failure unrelated to the change goes in STATUS §6, not a rerun loop. Commit once the required checks pass. (10 Dec: fifteen tournament page checks run one after another held a commit for over an hour, and most failures were the checks' own old expectations.)
7. Commit with the subject (§1: on `production`, one commit for the task), then tell UV the subject. **Never batch the documentation to the end of a session.**

---

## 4. Where things are

| File | Job |
|---|---|
| `docs/STATUS.md` | **The agenda.** Outstanding, blocked, decisions needed, waiting on UV. The only list of code and platform work. One line per item |
| `docs/STATUS-detail.md` | The full text of each STATUS row marked †: the steps to try, the reasoning, the history. Read for the item you are on |
| `docs/BACKLOG.md` | Someday work. When something becomes active, **move** it to `STATUS.md` |
| `docs/DECISIONS.md` | **The why.** Append-only: decisions, reasons, what was rejected. Holds the current month; earlier months are in `docs/decisions/<yyyy-mm>.md` |
| `docs/design/` | **Settled designs not yet built.** Read before proposing anything in that area. `competitions.md` is the current one (3 Dec: one model for leagues, tournaments and team play; no new competition feature into the old model meanwhile). **`in-place-editing.md`: read before any UI work** (4 Dec: how every page is edited, and the parts already designed with UV, to reuse instead of asking him to describe them again). **`competition-page.md`: the tournament page's plan and ledger** (4 Dec: built as designed, step by step; its §8.0 holds the questions for UV) |
| `docs/systems/` | **How each built system works** — read the one for your area |
| `docs/ui.md` | UI conventions, the stylesheet layers, known UI problems, layout traps |
| `docs/ui-list.md` | **UV's UI list.** Every UI point UV raises is added the same turn; "fix a page's UI" means put that page through every item on it |
| `docs/test-plan.md` | Scenarios UV plays on real devices; Claude checks the database afterwards |
| `docs/MODELS.md` | Which Claude model to use for which job |
| `docs/product/` | Documentation for venues, directors and players |
| `docs/archive/` | Retired design records, kept for history. Older migrations cite them as `claude/<name>.md` |

Business to-dos (the club itself, not the code) live on the owner board at `/staff/board/`.

### The systems

| File | Covers |
|---|---|
| `docs/systems/file-map.md` | Where every page, script and stylesheet is, one line each; the full entries marked † are in `file-map-detail.md` |
| `docs/systems/foundations.md` | Auth, emails, push, identity, walk-ins and the merge, credits, data architecture |
| `docs/systems/matches.md` | Frames, the card lifecycle, conflicts, live updates, match settings and the ruleset versions, the match pages |
| `docs/systems/tournaments.md` | Draws, progression, the bracket, overrides, officials, publishing, entry, the poster, round rules, editing a draw |
| `docs/systems/leagues.md` | Leagues, seasons, teams, entrants, fixtures, lineups, the captain's scorecard, entry |
| `docs/systems/notifications.md` | The notification record, the push sweep, the tray |
| `docs/systems/players.md` | The player profile page and head to head, and how its numbers are counted |
| `docs/systems/project-board.md` | The owner board |
| `docs/systems/points.md` | The points formula and the owner's tuning page (in progress) |
| `docs/systems/dots.md` | The dots: the site's loading and feedback motion (in progress) |
| `docs/systems/tests.md` | The local Supabase copy, how it is kept identical to production, and how to write and run tests; a page against the local copy (`tools/page-check/`) |
| `docs/systems/competition.md` | The tournament page, `/competition/` (in progress: `docs/design/competition-page.md`) |
| `docs/systems/payments.md` | Online payments: a venue's payment accounts (Stage 1 of `docs/design/payments.md`, in progress) |

---

## 5. The ideas that hold it together

Breaking any of these is how the project goes wrong.

1. **Frames are the only record.** Scores, winners and statistics are counted, never stored. A director's entered score is its own visible record (`tbl_match_result_override`), never written onto the match.
2. **The ruleset is frozen onto each match at creation**, so a later rule change cannot rescore played frames.
3. **Writes go through security-definer `tdc_` functions**, never straight from the browser. Access helpers live in `private` and **must return true or false, never null**.
4. **One place decides each permission.** `private.tdc_can_edit_match` for cards, `private.tdc_can_run_tournament` for competitions. Extend those rather than repeating a rule.
5. **The card is an append-only event log**, not a status column. `card_version` retires stale submissions automatically.
6. **After every write the page re-reads from the server** rather than patching locally.
7. **A setting is defined once**, in `TDCMatchDef` (`scripts/match-settings.js`). Pages are generated from it.
8. **A director must be able to run everything alone.** Players entering their own scores is a convenience, not the path. Tournament entrants may be walk-ins with no account; league players may not.
9. **`private.tdc_merge_players` names every table that references `tbl_players`.** A new player-referencing table must be added to it, or a walk-in merge silently loses that history. Its migration carries the query that lists them all — run it rather than trusting a list.
10. **A page is edited in the state everyone sees it** (UV, 4 Dec). No pages for directors alone: a tap on a part opens its pop-up card, each setting lives on the card of the thing it changes, definitions keep on Save and people and lists at once. The rules and the parts: `docs/design/in-place-editing.md`.

## 6. Stack

- **Eleventy 3 (11ty)** static site. All source is in `src/`. The build output goes to `_site/`, which is gitignored and never committed or edited.
- Plain HTML, CSS and JS, with no framework or Bootstrap. Styling uses CSS variables in `src/stylesheets/variables.css` (dark by default; `data-theme="light"` is a manual preview only, and there's no theme toggle UI yet).
- **Supabase** project `thediveclub-prod` (ref `dgmvavvegzxjwrbzfobh`, region eu-west-1), in the org "The Dive Club" under admin@thediveclub.org. It's served through the custom domain **`db.thediveclub.org`**. Auto-RLS is on, and new tables are not auto-exposed.
- **Edge functions** in `supabase/functions/`: `notify-card`, `notify-push`, `send-test-notification`. Deploy with `npx supabase functions deploy <name> --use-api`.
- **GitHub Pages**, with the source set to **GitHub Actions** (`.github/workflows/deploy.yml`, Node 22). Repo: `admin-theDiveClub/theDiveClub`.
- DNS lives in **Squarespace Domains**. Enter record names as prefixes only (e.g. `_acme-challenge.db`), because Squarespace appends the root domain itself.
- Local dev: `npx eleventy --serve` (localhost:8080). The service worker is deliberately *not* registered on localhost.
- Tools: VS Code with Claude Code, and Fork (git GUI).

## 7. Branches and deploy

- Work on **`production`** (staging). Merge `production` into **`main`**, then push `main`, which triggers the build and deploy.
- If a hotfix goes straight to `main`, merge `main` back into `production` afterwards.
- `11ty-setup` is merged and can be deleted. `propertyModel` held the Maya model of the club; its files are now in `private-data/club-model/` (14 Dec) and UV deletes the branch. The model is never committed: only its scripts are, in `tools/club-model/` (see its `README.md`).

## 8. Database conventions

- Table names use the `tbl_` prefix. Our own functions use the `tdc_` prefix.
- Helper functions for access rules live in the `private` schema, so they can't be called through the API.
- **Every schema change is a Supabase CLI migration** in `supabase/migrations/`. Never make schema changes in the dashboard.
  - `npx supabase migration new <name>` → write the SQL → `npx supabase db push --dry-run` → `npx supabase db push` → commit the file.
  - **Then `npm run demo`**, after the reset, and commit `src/resources/demo/site.txt` with the migration: the demos run on it, in the phone. `npm run check` fails until it is done.
  - **Never edit a migration that's already been applied.** Corrections go in a new migration.
  - **Never run `npx supabase config push`.** `supabase/config.toml` holds local test values and would overwrite the live auth settings.
- Every table has RLS on and explicit grants. New tables are not auto-exposed to the API, and default privileges no longer give `anon` or `authenticated` TRUNCATE, REFERENCES, TRIGGER or MAINTAIN.
- Auth settings (passwords, SMTP, providers) are set in the dashboard, not in migrations.
- **Storage.** Buckets and their access rules are created in migrations too, not by clicking in the dashboard.
  - `player-avatars` (migration `player_avatars`): profile pictures. The object path is `<player_id>/<random>.webp` and `tbl_players.avatar_path` holds it. A check constraint on that column, plus the storage rules, both say "only your own folder" (or, for a walk-in joined to an account, the folder `avatar_folder` names: `docs/systems/foundations.md`, the merge).
  - The bucket is **public** on purpose: a player's picture has to appear next to their name on pages that people see without signing in (a tournament follow page, a league table), and asking for a signed URL for every face on a page is slow. Public does not mean findable — the random path can't be guessed from a name and nothing lists the bucket.
  - The browser crops, shrinks (512px) and re-encodes the picture before upload. That keeps it around 40 KB and, importantly, **strips EXIF**: phone photos carry the GPS coordinates of where they were taken.
  - Each upload gets a new random filename and the old file is deleted afterwards, so a cached copy of the old picture can never be served in its place.
  - `league-pictures` (migration `league_pictures`, 24 Oct): a league's own picture, built the same way. Path `<league_id>/<random>.webp`, held in `tbl_leagues.picture_path`, set only through `tdc_set_league_picture`; whoever may manage the league (`private.tdc_can_manage_league`) may upload. In a storage rule's subquery write `objects.name`, never a bare `name`: inside a subquery on `tbl_leagues` it means the league's name, and nothing matches.
  - `tournament-pictures` (migration `tournament_pictures`, 24 Nov): a tournament's picture, the same again. Path `<tournament_id>/<random>.webp`, held in `tbl_tournaments.picture_path`, set only through `tdc_set_tournament_picture`; whoever may run it (`private.tdc_can_run_tournament`) may upload. Shown live on the poster (`tdc_tournament_poster` returns it beside the snapshot). Drawn by `TDC.tournamentPic`.
  - `team-pictures` (migration `team_pictures`, 29 Oct): a team's icon, the same again. Path `<team_id>/<random>.webp`, held in `tbl_teams.picture_path`, set only through `tdc_set_team_picture`; whoever may control the team (`private.tdc_can_control_team`: its captain or the LD) may upload. Drawn by `TDC.teamPic`.

## 9. Lessons that cost real time

- **Patch a function's text; never retype it.** Retyping dropped two guards from `tdc_merge_players` once and silently rewrote half of `tdc_card_state` another time. Copy the latest definition from the migrations, change only what is meant, and diff against the original with comments stripped. Every time.
- **Test a migration locally before UV pushes it**: `npx supabase db reset` rebuilds a clean copy from every migration, then `npx supabase test db`. Extract function text from a freshly reset database, never one left over from an earlier session. **Never add `--linked`** to either.
- **Check production's migration list before changing a migration you believe is unpushed.** On 24 Oct `20261024094617` was extended after UV had already pushed it; production kept the old content, and `db push` skips a version it has, so the rest would never have arrived. Anything new goes in a new migration once there is any doubt.
- **The live database has no rollback.** Any direct SQL connection to production is for reading only. Writes go through migrations that UV pushes.
- **`_site/` can be badly stale.** It was 27 hours behind `src/` on 21 Oct and sent an investigation down the wrong road. Never edit it; never trust its age.
- **The service worker caches aggressively.** When UV says a change has not appeared, suspect it (and a stale deploy) first.
- **Render layouts rather than reason about them.** A headless browser against the real stylesheets caught several layout bugs that reading the CSS never would. Check at 420px wide first — the main context is a phone at the bar. Render only the parts that changed (§3.6).
- **Stop every server Claude starts, as soon as the check it was for is done** (UV, 29 Oct). `eleventy --serve`, a static server for a headless check, headless Chrome: each one left running kept UV's laptop fan high until it was killed. Start it in the background, note its PID, and kill it (and its child processes) before handing back. Before handing back, check that nothing Claude started is still running. Never kill a server UV started himself; ask if unsure.
- **A redesign of a working page is done on that page** (30 Oct). Replace its drawing functions in place and leave every other function untouched, then diff against the committed file to prove it. A scratch page is for looking at a design only: nothing is wired up on it, and behaviour is never ported into it. `/match-v2/` was built as a scratch page, then 3,500 lines of `match.js` were ported into it; the port invented behaviour, two pages made "v2" ambiguous, and the day was lost. Done the right way afterwards, the same look went onto `/match/` in 14 minutes with 12 functions changed.
- **A port or rebuild runs one step at a time with UV present**, and any brief handed to another session says in plain words "behaviour identical; only the drawing changes; anything the layout forces is listed for UV before it is built". Never build a design choice and hand it to UV "to judge" afterwards. **Except a page designed on a sandbox** (UV, 4 Dec): it is built as designed, behaviour included, by `docs/design/in-place-editing.md` §4; the tournament page first (`docs/design/competition-page.md`).
- There is a **stop-hook nagging about uncommitted changes**. Commit at the end of a task, once its checks pass; never mid-task to quiet the hook.
