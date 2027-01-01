# theDiveClub — backlog

**Someday work**: wanted, not scheduled, not blocking anything today. `docs/STATUS.md` is the agenda; when something here becomes active, **move** it there rather than copying it.

The numbers stay as they are when a row goes, because other documents point at them.

---

## 1. Open questions

| | Question | Why it matters |
|---|---|---|
| E | League fees: is entry blocked until paid in full, or may part be paid? | Blocks the league fees stage (`docs/design/payments.md`) |
| F | Pro results: may they count for points, ratings or a profile, may a pro be connected to an account (UV: later); may club crests be shown (licensing to check); may the site use Jolpica's data (their reply) | `docs/design/pro-events.md` §5 |

## 2. Build queue

| | What | Size |
|---|---|---|
| 1 | **A reminder before the dispute window closes**: the only notification with no page event behind it. Needs `pg_cron` and `pg_net`, or a scheduled edge function | Small |
| — | **Seeds on the tournament page**: each player's own seed. UV: "Seeds will be per player but let's save that for later" | Small |
| — | **Inserting a round on the tournament page** (`tdc_insert_round` exists; no page calls it). UV: no call for it yet | Small |
| 2 | **Player profiles, what is left**: Challenge (start a match against the player from their page), and a section for sanctioned play only | Medium |
| 3 | **How a match's frames were reached** (`tdc_frame_history`), shown on the match page. The team scorecard already shows it as its list of changes | Medium |
| 4 | **Credits: split a table** between players at the end of a match | Not in the payments design |
| 5 | **Offline for the other pages people type into.** The nav's offline mark and the `tdc:offline` / `tdc:online` events work everywhere; only the match page acts on them | Small each |
| 7 | **An owner's finance tracker**: payments, invoices and receipts in the owner tools, with exports for the accountant and the financial advisor | Medium |
| 9 | **Honours on the player page.** Off the page until built (UV: nobody should see it before then). Almost every match will carry several, so it needs a design first: what an honour is, which exist, how they are earned and stored, trophies for competitions. It may belong with points (`docs/design/points-and-tiers.md` §10 q5) | Medium |
| 10 | **Fantasy league** (UV: "a big one"). Likely builds on points | Large |
| 11 | **UV's pool game**, placed somewhere on the site. Its table and physics already drive every pool table here (`pool-sim.js`); the game itself is not on the site | ? |
| 12 | **Event themes**: the site taking on a theme for worldwide holidays and the like. Not designed. The title ladder could theme the site too (`docs/design/points-and-tiers.md` §6a) | ? |
| 13 | **Moving a league night, and everything after it.** **After RD1**, where a night is a stage with its own date (`docs/design/competitions.md` §3.3). A public holiday can push a whole season down a week; today one fixture or one night moves ("Move all"), never the rest, and nothing knows of a night with no league (a holiday, a break, a singles event). To design: whether a shift carries the breaks and events with it, a cancelled night as a record of its own, and telling the players | Medium |
| 14 | **A 3D model per product, uploaded by the owner.** Taom Chalk's is tied to its product by id in `shop.js` (`MODELS`), so each new one is a code change. Needs a model field on `tbl_shop_products`, a bucket like `product-pictures`, an upload on the shop's product card, and a size limit (a 6.6 MB export came down to 716 KB with 512px textures) | Medium |
| 15 | **Restricting an event to certain players** (UV, 19 Dec): who may enter, by age, gender and the like. Its categories join the series' category (`docs/systems/tournaments.md`, "Championships"), and then "Men's" comes off the BSA and SABF events' names (Men's Singles, Men's Trials, Gauteng …). Leave the names until then | Medium |
| — | **Handicaps** in any format. Listed on the features page as not built | Medium |
| — | **A doubles record** on a profile: doubles are listed, never counted (`docs/systems/players.md`) | Medium |
| — | **Stream overlays**: the TV page is for the venue; nothing for a live stream | Medium |
| — | **Ranking points**: sanctioned events will count towards them; nothing counts them yet. Comes with points (`docs/design/points-and-tiers.md`) | Large |
| — | **Booking a table or court**, and coaching and training: in the menu as coming soon. Venue Ops (`docs/systems/foundations.md`, "Data architecture") | Large |
| — | **Keeping a demo as a real event**, and **refunds to a card** (made by hand at the club's payment dashboard today: `docs/design/payments.md`) | Medium |

## 3. Database still to build

| | What |
|---|---|
| 1 | `table_id` on `tbl_frames`. A venue's tables as rows and a fixture's tables are in `docs/design/competitions.md` §8; a frame's table is not |
| 2 | Ruleset validation in the browser (Zod, versioned, `.strict()`): belt and braces, the server already checks the keys |
| 3 | The credit ledger's links and a travelling league's venue: designed in `docs/design/payments.md` §11 |
| 4 | Public read policies on matches and frames, for a live follow page. A public tournament is read through functions instead; read `docs/systems/leagues.md`, "What strangers see", before designing this |
| 5 | A `referee` column, or drop the setting: it is marked `stored: false` and not sent |
| 6 | Notifications for a league's or a tournament's team match: `notify-card` answers "team match" and tells nobody. A team match made on its own does tell its players |
| 7 | Limits for unverified accounts: a cap on active competitions, a limit on how fast they are made, unlisted until verified (`docs/archive/stats-build-changes.md`) |
| 8 | **Keep a picture of the ID document used for verification** (Damian's recommendation). Today staff type the number from it and nothing else is kept. It is special personal information under POPIA, so the design must settle: a **private** bucket, who may see it (staff at which venue), how long it is kept, whether the player sees and can delete it. The privacy policy already allows for it |

## 4. Match page: things still to place

| Group | Items |
|---|---|
| Corrections | Why a match was abandoned; disputing one frame rather than the whole card |
| The record | Each frame's table and referee; its edits |
| Match identity | Match number |
| Stats | Head to head; break and run %; each player's part in a team or doubles match; extensions used and clock violations; the effect on the standings or the draw |
| Navigation | Previous and next match; a share link to a public follow view; a big-screen view for spectators |

## 5. Documents to write

| | What |
|---|---|
| 1 | **Rules and scenarios**: every rule, every setting with its options, and what happens in each case, in plain language. Reused for poster text, league handbooks and help on the site. Once the rules stop moving |
| 2 | The rest of `docs/product/`: a director's guide (before the first outside venue), setting up a venue, a player's guide (`docs/product/README.md`) |

## 6. Deferred refinements

| | What |
|---|---|
| 2 | Should the signed-in player always be on the same side? |
| 3 | One tap ends a frame and the match. Should sanctioned matches ask first, or need a long press? |
| 4 | A break event tapped by mistake starts the frame, and clearing it does not undo that: the frame's start stays where the mistake put it |
| 5 | Changing the race target in the middle can make a match over, but does not offer to submit it |
| 6 | "Table not set", and every match showing as social: deliberate until those exist |
| 7 | **3D views of the stats**: only after the 2D profile pictures are finished (`docs/design/profile-stories.md`, "3D") |
| 8 | **A team scoresheet made outside a league, connected to one afterwards.** UV: a player "could score and export the sheet to a director who could then connect it for them". Today such a match can be made, scored and its link shared; nothing ties it to a league's fixture. Check that Share gives its sheet as a picture |

## 7. Code tidy-ups (low priority)

| | What |
|---|---|
| 1 | Split `match.js` (290 KB) and `competition.js` (580 KB) into modules, the rules kept pure and testable. Move the helpers copied into many files (`el`, `node`, `when`, avatar addresses) into one shared place |
| 2 | Keyboard focus: cards and menus should take the focus when they open and give it back when they close. (The profile menu and the notifications already close on Escape and set `aria-expanded`) |
| 3 | `showNotice()` in `match.js` takes an HTML string: safe today, make it build nodes |
| 4 | `sign-in.js` logs the whole sign-up response; `push-core.js` logs each step of turning notifications on, the user id included |
| 5–7 | Moved into the competitions build: `docs/design/competitions.md` §12 |
| 8 | Edge functions: give back general errors, commit a `deno.lock`, add a `[functions.notify-push]` entry in `config.toml` |
| 9 | The deploy workflow: give the build job `contents: read` only, and pin the actions to commit SHAs |
| 10 | The manifest: real maskable icons (they are the ordinary files today) and an `id`; run SVGO on the 60 KB logo |
| 11 | `controls.css` and `forms.css` still hold rules that `design.css` overrides; take them out |

## 8. Older leftovers

| | What |
|---|---|
| 1 | **An audit log for staff actions**: who linked, verified or revoked what |
| 2 | Emails not yet seen live: changing your email (both addresses), the reauthentication code, a sign-in method linked or removed |
| 3 | Make the email pictures smaller (the GIF about 456 KB, the wordmark about 379 KB at 2048 × 2048 for a picture shown about 200px wide), and rebuild the GIF from the new artwork at the same time: it still has the old portal rim |
| 4 | The `thediveclub.org` TXT record has the doubled-domain problem and Google cannot see it: sort it out with the search work |
| 5 | Phone login: probably dropped in favour of SA ID verification, not decided |
| 6 | Consider encrypting SA ID numbers at rest (Vault or pgsodium), with a hashed copy for lookups |

## 9. Not built, found in the system and design files

Each is written where it belongs; this is the list of them.

| | What |
|---|---|
| 1 | A social match with a walk-in or guest: no page starts one (`docs/systems/matches.md`, "Starting a match") |
| 2 | Change table is always greyed: there is no list of tables yet (`matches.md`, "The match page") |
| 3 | `tdc_insert_round` and `tdc_delete_round` ignore the draw's lock; no page calls them (`tournaments.md`) |
| 4 | The Plate's prelim-bye trap: a player added later into a Prelim's bye leaves the Plate's shape as drawn (`tournaments.md`) |
| 5 | Clear result does not cover a sanctioned tournament, a knockout already made from a table, or Swiss rounds already paired (`tournaments.md`) |
| 6 | A league director unlocking one side of a lineup (`tdc_unlock_lineup`): no page offers it (`leagues.md`) |
| 7 | `continues_team_id`: joining a team's seasons as one team; no page offers it (`leagues.md`) |
| 8 | A form for a season's own rules (`leagues.md`) |
| 9 | A league keeps a played player as withdrawn, as a tournament does (`docs/design/competitions.md`; the delete is in STATUS §6) |
| 10 | The EFT and Scan to Pay logos; a box for a venue's country; an event's own payment account (`payments.md`; `docs/design/payments.md` §6) |
| 11 | Sign-in methods in the points formula: no influence for now (`points.md`). Title groups that can be reordered (`points.md`) |
| 12 | Blocking rules per business, such as ID before cannabis or league entry (`foundations.md`) |
| 13 | A WhatsApp preview with each page's own name and picture: needs a small server in front of the site (`docs/design/short-links.md`) |
| 14 | Updating an imported event, and the CueScore formats not supported yet (`docs/design/cuescore.md` §3.5) |
| 15 | Stylesheets: `board.css`'s two literals to move to tokens; more palettes; the logo inline; the site on a PC in columns; the logo gradient's middle stop, 0.62 in the brief and 0.6056 in the file (`docs/ui.md`) |
