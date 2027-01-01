# theDiveClub: start here

theDiveClub (thediveclub.org) is the web app and PWA for **The Dive Club**, UV's pool lounge in Johannesburg (C5, The Gantry, Lonehill/Fourways). It is also a **multi-venue platform**: other pool clubs will be able to adopt it, and players will share one community across venues.

## 1. How we work

**Read these two pages before anything else, every chat. They are the rules.**

- **`docs/how-we-work.md`**: what UV's messages mean, when to talk and when to build, who decides what, checks, handing back, git.
- **`docs/how-we-design.md`**: what holds everywhere and why, the look, the colours, our words.

In short: **a change UV names is done exactly as named. Anything new is a conversation until UV says go.** If you can't see why UV decided something, ask.

Always, in the code:

- **Never fall back silently.** A failure shows `TDC (Error): …` on the page and `console.error` with an `[Area]` prefix (the helpers in `scripts/tdc.js`).
- **No secrets in client code or the repo** (VAPID private key, service-role key).
- **LF and tabs.** A hook converts what you write; `npm run eol` fixes the rest. Never by hand.

UV does the dashboard settings (Supabase, Google, Resend, Squarespace) and doesn't write SQL.

## 2. Starting a chat

1. Read the two pages, then the top of `docs/STATUS.md` and the rows for the job.
2. Read the system file for the area (§4): its "What's true now" if it has one, then the whole section for every part the job touches.
3. Tell UV in a few lines what you read, where things stand, and what you think the job is. Change nothing before that.

## 3. Finishing a job

1. Change the lines that are no longer true: the system file says how it works and why, `docs/STATUS.md` says what is left. A part made or changed has its row in `docs/design/in-place-editing.md` §2.
2. A rule players follow changed? The clauses on the Rules tabs too (`parts/league-rules-sheet.js`, `parts/rules-sheet.js`, `rules-doc.js`).
3. New data defined? The points page too (`docs/systems/points.md`, "When new data is defined").
4. Run the checks (`how-we-work.md` §4), commit, hand back.
5. Say when it is time for a fresh chat, and which model suits the next job (`docs/MODELS.md`).

## 4. Where things are

| File | Job |
|---|---|
| `docs/STATUS.md` | **What is left.** The only list of code and platform work, one line an item. A row marked † has its steps in `docs/STATUS-detail.md` |
| `docs/BACKLOG.md` | Someday work. Moved to STATUS when it becomes active |
| `docs/systems/` | **How each built thing works**, and why |
| `docs/design/` | Designs agreed and not yet built. `in-place-editing.md` §2 is the list of designed parts and their code |
| `docs/ui.md`, `docs/ui-list.md` | The stylesheets and layout traps; every UI point UV has raised |
| `docs/wording.md` | The site's words |
| `docs/DECISIONS.md` | Where decisions are written now (beside the rule they made), and how to read an old one in git |
| `docs/test-plan.md` | What UV plays through on real devices |
| `docs/product/` | For venues, directors and players. Before writing a guide: `where-the-facts-are.md`, which page holds each topic |

The club's own to-dos (not the code) are on the owner board, `/staff/board/`.

| `docs/systems/` | Covers |
|---|---|
| `file-map.md` | Where every page, script and stylesheet is |
| `foundations.md` | Sign-in, emails, push, people and the walk-in merge, venues, pictures |
| `shop.md` | Credits and top-ups, the shop, its orders and collecting, the receipts |
| `matches.md` | Frames, the card, conflicts, live updates, match settings, the match pages |
| `competition.md` | The tournament page, `/competition/` |
| `tournaments.md` | Draws, progression, overrides, officials, entry |
| `leagues.md` | Leagues, seasons, teams, fixtures, lineups, the captain's scorecard |
| `players.md` | The profile page, head to head, how its numbers are counted |
| `notifications.md` | The notification record, the push sweep, the tray |
| `payments.md` | Online payments and a venue's payment accounts |
| `points.md` | The points formula and the owner's tuning page |
| `dots.md` | The site's loading and feedback motion |
| `project-board.md` | The owner board |
| `tests.md` | The local database, its tests, and the page checks (`tools/page-check/`) |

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
10. **A page is edited in the state everyone sees it**, through pop-up cards (`docs/how-we-design.md`, 1 and 2). Definitions keep on Save; people and lists keep at once.

## 6. Stack

- **Eleventy 3 (11ty)** static site. All source is in `src/`. The build output goes to `_site/`, which is gitignored and never committed or edited.
- Plain HTML, CSS and JS, with no framework or Bootstrap. Styling uses CSS variables in `src/stylesheets/variables.css` (dark by default; `data-theme="light"` is a manual preview only, and there's no theme toggle UI yet).
- **Supabase** project `thediveclub-prod` (ref `dgmvavvegzxjwrbzfobh`, region eu-west-1), in the org "The Dive Club" under admin@thediveclub.org. It's served through the custom domain **`db.thediveclub.org`**. Auto-RLS is on, and new tables are not auto-exposed.
- **Edge functions** in `supabase/functions/`, each listed in `docs/systems/file-map.md` ("The server"). Deploy with `npx supabase functions deploy <name> --use-api`; `payments`, `device-login`, `pro-feed` and `delete-account` also take `--no-verify-jwt`.
- **GitHub Pages**, with the source set to **GitHub Actions** (`.github/workflows/deploy.yml`, Node 22). Repo: `admin-theDiveClub/theDiveClub`.
- DNS lives in **Squarespace Domains**. Enter record names as prefixes only (e.g. `_acme-challenge.db`), because Squarespace appends the root domain itself.
- Local dev: `npx eleventy --serve` (localhost:8080). The service worker is deliberately *not* registered on localhost.
- Tools: VS Code with Claude Code, and Fork (git GUI).

## 7. Branches and deploy

- Work on **`production`** (staging). Merge `production` into **`main`**, then push `main`, which triggers the build and deploy.
- If a hotfix goes straight to `main`, merge `main` back into `production` afterwards.
- `11ty-setup` is merged and can be deleted. `propertyModel` held the Maya model of the club; its files are now in `private-data/club-model/` (14 Dec) and UV deletes the branch. The model is never committed: only its scripts are, in `tools/club-model/` (see its `README.md`).

## 8. Database conventions

- Tables start `tbl_`, our functions `tdc_`. Access helpers live in the `private` schema, out of the API's reach.
- **Every schema change is a migration** in `supabase/migrations/`, never the dashboard: `npx supabase migration new <name>`, write the SQL, test it locally, commit it with its code. UV runs `npx supabase db push --dry-run`, then `db push`.
- **Then `npm run demo`**, after the reset, and commit `src/resources/demo/site.txt` with the migration. `npm run check` fails until it is done.
- **Never edit a migration that has been applied.** Corrections go in a new one. Check production's list before assuming one hasn't been pushed (24 Oct).
- **Never run `npx supabase config push`**: `config.toml` holds local test values and would overwrite the live sign-in settings.
- Every table has RLS on and explicit grants. New tables are not auto-exposed.
- Storage buckets and their rules are migrations too: `docs/systems/foundations.md`, "Pictures".

## 9. Lessons that cost real time

- **Patch a function's text; never retype it.** Copy the latest definition from a freshly reset local database, change only what is meant, and diff it against the original. Retyping dropped two guards from `tdc_merge_players` and rewrote half of `tdc_card_state`.
- **Test a migration locally first:** `npx supabase db reset`, then `npx supabase test db`. Never add `--linked`. The live database has no rollback.
- **The service worker caches hard, and `_site/` can be days old.** When a change hasn't appeared, suspect those first. Never edit `_site/`.
- **Render a layout rather than reason about it**, at phone width first.
- **Redesign a working page on that page.** Replace its drawing functions, leave the others untouched, and diff to prove it. Porting `match.js` into a scratch page lost a day; the same look went onto the real page in 14 minutes. A page designed with UV on a sandbox is built as designed, behaviour included (`docs/design/in-place-editing.md` §4).
- **Stop every server you start** as soon as its check is done, and make sure it has gone. Never stop one UV started.
- **A hook nags about uncommitted changes.** Commit when the job is done, never halfway to quiet it.
