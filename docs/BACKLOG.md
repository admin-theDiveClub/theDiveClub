# theDiveClub — backlog

**Someday work**: wanted, not scheduled, not blocking anything today. `docs/STATUS.md` is the agenda; when something here becomes active, **move** it there rather than copying it.

Built from the project doc `claude/stats-todo.md` on 23 Oct 2026, with everything since built taken out (live updates, conflict refusal, match time, coordinator approval, the frame edit log, single-elimination draws, and the whole league structure, lineups and scorecard).

---

## 1. Open questions

| | Question | Why it matters |
|---|---|---|
| E | League fees — entry blocked until paid in full, or partial allowed? | Blocks the fees table |

## 2. Build queue

| | What | Size |
|---|---|---|
| 1 | **The dispute-window reminder** — the only notification with no page event behind it. Needs `pg_cron` + `pg_net` or a scheduled Edge Function | Small |
| — | **Seeds on the tournament page** (UV, 6 Dec: "Seeds will be per player but let's save that for later") — each player's seed, the old Entrants tab's; the page has none | Small |
| — | **Inserting a round on the tournament page** (UV, 6 Dec: "there has been no call to implement the feature so for simplicity, lets also save for later") — the old draw page's `tdc_insert_round` | Small |
| 2 | **Player profiles: what is left.** The page is built (5 Nov, `docs/systems/players.md`). Still wanted: "Play UV" (start a match against the player from their page) and a separate sanctioned-only section | Medium |
| 3 | **The visualisation** on the match page — placeholder still sitting there. Show `tdc_frame_history` with it (UV, 22 Oct); the team card already shows it as its changelog (28 Oct) | Medium |
| 4 | **Credits: split a table** between players at the end of a match | Needs the ledger changes first |
| 5 | **Offline for the other input pages** — the nav pip and `tdc:offline` / `tdc:online` already work everywhere; only the match page acts on them | Small each |
| 6 | ~~Payments~~ **Moved to `docs/STATUS.md` §0 (P4), 31 Oct** | |
| 7 | **An owner finance tracker** — payments, invoices and receipts in the owner tools, with exports for the accountant and financial advisor (UV, 23 Oct) | Medium |
| 8 | ~~Add to Home Screen install prompt~~ **Built 13 Nov: `docs/STATUS.md` §1 4as** | |
| 9 | **Honours on the player page** (UV, 5 Nov: taken off the page until built; nobody should see it before then). Almost every match will carry several honours, so it needs its own design first: what an honour is, which ones exist, how they are earned and stored, trophies for competitions. The first version (5 Nov, Claude's) showed tiles for golden breaks, break and finishes and the best win streak counted from frames, beside a Trophies tile; it is in the 5 Nov commit's history (`renderHonours` in `scripts/player.js`). **6 Nov:** may belong with points, `docs/design/points-and-tiers.md` §10 q5 | Medium |
| 10 | **Fantasy league** (UV, 6 Nov: "a big one", saved for later). Likely builds on points (`docs/design/points-and-tiers.md`) | Large |
| 11 | **The pool game / simulator** UV made, placed somewhere on the site (UV, 6 Nov). UV gave the file 13 Nov (`pool.html`, Three.js r128, with a handoff); its table and physics now drive every pool table on the site (`pool-sim.js`; tuned on `/sandbox/table/`). The game itself is not on the site | ? |
| 12 | **Event themes on the website** (UV, 6 Nov): plan for the site taking on a theme for events such as worldwide holidays. Not designed yet. Related: the title ladder could theme the site too (`docs/design/points-and-tiers.md` §6a) | ? |
| 14 | **An owner-uploaded 3D model per product** (25 Nov). Taom Chalk's model is linked to its product by id in `scripts/shop.js` (`MODELS`), so each new model is a code change. For other clubs: a model field on `tbl_shop_products`, a bucket like `product-pictures`, an upload on `/staff/products/`, and a size limit (the 6.6 MB export came down to 716 KB with 512px textures) | Medium |
| 13 | **Moving a league night, and everything after it** (UV, 11 Nov). **After RD1**, where a night is a stage with its own date (`docs/design/competitions.md` §3.3). Rivonia 8MTL lost 4 Nov 2026 to a public holiday (voting) and every later night moved down a week. Today the fixtures page moves one fixture or one night ("Move all"), never the rest of the season, and knows nothing of a night with no league (a holiday, a break, a singles or doubles event). Not designed yet: whether a shift carries the breaks and events with it, a cancelled night as a record of its own, and telling the players | Medium |

## 3. Database still to build

| | What |
|---|---|
| 1 | `table_id` on `tbl_frames`. A venue's tables as rows and a fixture's tables are in the competitions design (`docs/design/competitions.md` §8); a frame's table is not |
| 2 | Ruleset validation in the browser (Zod, versioned, `.strict()`) — belt-and-braces; the server already validates the keys |
| 3 | ~~Credit ledger: `ref_table` / `ref_id`, wider `entry_type`, travelling-league venue scoping~~ **Designed in `docs/design/payments.md` §11 (10 Dec):** links of their own per kind, as top-ups and orders have; a travelling league's venue is its Q11 |
| 4 | Public read policies on matches and frames, for a live follow page. *The poster solved public reading with a stored snapshot — read `docs/DECISIONS.md` before designing this* |
| 5 | A `referee` column, or drop the setting — marked `stored: false` and deliberately not sent |
| 6 | Team-match notifications — `notify-card` answers "team match" today, because there is no single other player to tell |
| 7 | Platform limits for unverified accounts: cap *active* competitions, rate-limit creation by time, unlisted until verified (`docs/archive/stats-build-changes.md`) |
| 8 | **Keep a picture of the ID document used for verification** (Damian's recommendation, noted by UV 14 Nov; to be built when there is time, not designed yet). Today staff type the number from the document on `/staff/verify/` and nothing else is kept (`docs/systems/foundations.md`). A picture is special personal information under POPIA, so the design must settle: a **private** bucket (unlike `player-avatars`), who may see it (staff at which venue), how long it is kept, whether the player sees and can delete it, and the privacy policy wording (`docs/STATUS.md` B1) |

## 4. Match page — elements still to place

| Group | Items |
|---|---|
| Corrections | Abandon reason; dispute a single frame rather than the whole card |
| The record | Per-frame detail (players, times, table, referee); edit history |
| Match identity | Assigned scorer; match number; venue and scheduled date |
| Stats | Head-to-head; break-and-run %; per-player contribution; extensions used / clock violations; effect on standings or bracket |
| Navigation | League table or bracket; previous/next match; share link to the public follow view; big-screen spectator mode; player profile links |

## 5. Documents to write

| | What |
|---|---|
| 1 | **Rules and scenarios reference.** Every rule, every setting with its options, and the scenarios covered — in plain language. Reused for poster text, league handbooks, in-app help. Write it once the rules stop moving |
| 2 | The rest of `docs/product/` — a director's guide (before the first outside venue), venue setup, a player guide. See `docs/product/README.md` |

## 6. Deferred refinements

| | What |
|---|---|
| 1 | ~~Rotate the top half 180° in portrait so the opponent reads it across the table?~~ **Retired 26 Oct:** the new score input puts the two players side by side in portrait too, so there is no top half (`docs/design/match-score-input.md`) |
| 2 | Should the signed-in player always be the bottom half? |
| 3 | One tap ends a frame and the match. Should sanctioned matches need a confirm or long-press? |
| 4 | A break event mis-tapped starts the frame, and changing it does not undo that (since 26 Oct the pill changes the event but cannot clear it), so the frame's start stays where the mis-tap put it |
| 5 | Changing the race target mid-match can make a match over, but does not auto-submit |
| 6 | "Table not set" and every match showing as social — deliberate placeholders until those layers exist |
| 7 | **3D views of the stats** (UV, 20 Nov): only after the 2D profile pictures are finished. Ideas and cautions in `docs/design/profile-stories.md`, "3D" |
| 8 | **A team scoresheet made outside a league, connected to one afterwards** (UV, 14 Dec: a player "could score and export the sheet to a director who could then connect it for them"). Today such a match can be made, scored and its link shared; nothing ties it to a league's fixture. Sharing the sheet as a picture (the league card's Share) is to be checked on it |

## 7. Code tidy-ups from the 23 Oct audit (low priority)

| | What |
|---|---|
| 1 | Split `match.js` and `tournament-bracket.js` into ES modules: `api.js`, `rules.js` (pure, testable), `state.js`, `render/`, `main.js`. Move the helpers copied into 9–22 files (`el`, `node`, `when`, avatar URLs) into `src/scripts/lib/` |
| 2 | Keyboard focus: the match cell menu and settings panel should move focus in and back; the profile dropdown and hamburger should close on Escape and set `aria-expanded` |
| 3 | `showNotice()` in `match.js` takes an HTML string — safe today, make it build nodes |
| 4 | `auth.js` logs the whole sign-up response; `push.js` uses top-level globals and ships a test-notification button |
| — | §7.5 to §7.7 (four helpers without a search path, two row locks, a dead statement) moved into the competitions build on 3 Dec: `docs/design/competitions.md` §12 |
| 8 | Edge functions: return generic errors, commit a `deno.lock`, add an explicit `[functions.notify-push]` entry in `config.toml` |
| 9 | Deploy workflow: build job `contents: read` only; pin actions to commit SHAs |
| 10 | Manifest: proper maskable icons and an `id`; run SVGO on the 60 KB logo |

## 8. Older leftovers

| | What |
|---|---|
| 1 | **Audit log for staff actions** — who linked, verified or revoked what |
| 2 | Emails not yet seen live: change email (both addresses), reauthentication code, sign-in method linked/removed |
| 3 | Slim down the email images (GIF ~456 KB, wordmark ~379 KB at 2048 × 2048 for a picture shown about 200px wide). Both are the new artwork since 3 Nov. **The GIF also still has the old portal rim**: the mark gained the rim's shading (`gra_m_all`) on 3 Nov after the GIF was made, so rebuild it from the new artwork at the same time (UV, 3 Nov: its own job) |
| 4 | The `thediveclub.org` TXT record has the doubled-domain problem and isn't visible to Google — sort out during SEO work |
| 5 | Phone login — probably dropped in favour of SA ID verification, not decided |
| 6 | Consider encrypting SA ID numbers at rest (Vault or pgsodium), keeping a hashed copy for lookups |
