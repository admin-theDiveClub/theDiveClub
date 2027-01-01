# File map

Where everything is, one line a file. How a thing works is in the system file named beside its area, and at the head of the script itself.

## What's true now

- **The site is built by Eleventy from `src/`** into `_site/`, which is never edited or committed. `.eleventy.js` lists what is copied as it is: stylesheets, scripts, resources and the single files at the top. **A new file at the top of `src/` must be added there.**
- **Every page is `_includes/layout.html` round its own HTML.** The layout loads the shared styles and scripts; a page adds its own with `extraStyles` and `extraScripts` in its front matter.
- **Five pages do most of the work:** the home page (`/`), one competition (`/competition/?c=`), every competition (`/competitions/`), one match (`/match/?m=`) and a player (`/players/?p=`). Beside them: My Matches, the clubs (`/venues/`), the shop, and the staff pages.
- **Most other old addresses only forward.** They are in their own table below. Never add anything to one.
- **A part used on more than one page lives in `scripts/parts/`**, its look in `stylesheets/parts.css`. Look there before drawing anything.
- **Settings are defined once, in script:** `match-settings.js` (a match's rules) and `competition-settings.js` (a competition's). The pages are drawn from them.
- **Colours, sizes and spacing are tokens** in `variables.css`. No other stylesheet holds a raw one.
- **The database** is `supabase/migrations/`; what runs on the server outside it is `supabase/functions/`.
- **The tools** (page checks, the demo's database, the payments tunnel, the club's 3D model) are in `tools/`, and nothing in it is published but the owner's board.
- **On no page but a sandbox:** the sponsor banner (`partners.js`). **On no page at all:** the old palette and logo editor (`sandbox.js`).
- Every address in `src/sandbox/` is public but linked from nowhere, and wired to nothing unless its line says so.
- When a file is added, moved or removed, its line here changes in the same commit. One line; anything longer goes in the system file.

## The shell

| File | For |
|---|---|
| `_includes/layout.html` | Every page: head, scripts, loading screen, nav (no footer since 17 Dec) |
| `_includes/nav.html`, `scripts/nav.js`, `stylesheets/nav.css` | The bar, the menu, the account button and the profile menu. `docs/ui.md` |
| `_data/navLinks.json` | The menu's items, in their groups, each with its ring icon; one with no address is faint |
| `stylesheets/footer.css` | The kept sandbox's copy of the old footer alone |
| `_data/build.js` | The build stamp put on every script and style |
| `sw.js`, `site.webmanifest` | The installed app: what is kept offline, its name and icons |
| `404.html`, `scripts/short-link.js` | Not found, and every short link (`/T-…`, `/L-…`, a player's name, `/First-Last`, a wallpaper's) |
| `L-BC8MTL.html` | The Mainstream league's short link as a page of its own, so a chat shows its picture. The same script as `404.html`. Delete it if that league's code changes |
| `CNAME`, `robots.txt`, `favicon.ico`, `google07470aafc2664052.html` | The address, what crawlers may read, Google's proof |
| `_data/features.js` | Every feature, line by line, and the public pages: one list read by `/features/`, `llms.11ty.js` (`/llms.txt`, for AIs), `sitemap.11ty.js` (`/sitemap.xml`) and the structured data in `layout.html`'s head. A feature changed is changed here |

**Front matter a page may set:** `title`, `description`, `extraScripts`, `extraStyles`, `hideNav`, `hideLoader`, `ogUrl`, `ogImage` with its width, height and alt, `fullFeatureList` (the structured data lists every feature).

- **Put `description`, and any value with a colon in it, in quotes**, or the build fails.
- `404.html`, `privacypolicy.html`, `termsofservice.html` and the Google file keep their **exact flat addresses**, by permalink.
- A new folder can be missed by Eleventy's watcher: if a new page gives a 404 locally, restart `npx eleventy --serve`.
- **A style or script linked any other way gets no stamp.** Browsers keep files for ten minutes on GitHub Pages; the stamp makes each deploy load its own.
- **The service worker keeps only its `CORE_ASSETS`** (the logo, the icons, the home page). Pages are always asked of the server first. Its cache is named after the build stamp, so a changed logo reaches every device at the next deploy. A short link opened offline gets a small page saying so. It is not registered on localhost or through the payments tunnel.
- **It leaves the database's calls, anything from another site and every write to the browser.** It can keep none of them, and handling them turned a dropped connection into a "FetchEvent.respondWith" error on the page.
- **The menu's Reload button shows only in the installed app**, which has no address bar. It looks for a new version first, for at most 1.5 seconds, so a slow worker never leaves a dead button.
- The account button shows the player's picture, their initials (two at most) if they have none or it is missing, and a plain icon signed out.
- **League records found** (`#nav-linked`): on each signed-in page load `nav.js` calls `tdc_link_my_league_records`; a league place it joins to the account is said on a message pill with a button to each league, kept on this device until Done or a tap.

## Scripts on every page

Near enough in the order the layout loads them.

| File | For |
|---|---|
| `scripts/prefs.js` | `TDCPrefs`: light theme and less motion, kept in this browser. First, so the page opens in its theme |
| `scripts/device.js` | `TDCDevice`: which device and browser, whether this is the installed app, Android's one-tap install |
| `scripts/page-light.js` | The light drifting over every page, and the shadows it casts. `docs/ui.md` |
| `scripts/supabaseClient.js` | `supabaseClient`; `?db=local` on localhost; `TDCNet`, which counts the calls in flight |
| `scripts/demo.js` | `TDCDemo`: demo mode. `docs/systems/foundations.md`, `docs/design/demo-in-the-phone.md` |
| `scripts/tdc.js` | `TDC`: the shared helpers: errors and status, the session, pictures for upload, saving (`TDC.writer`), pop-up cards, short links |
| `scripts/push-core.js` | `TDCPush.subscribe()`: turning notifications on |
| `scripts/dots-scenes.js`, `scripts/dots.js`, `stylesheets/dots.css` | The dots. `docs/systems/dots.md` |
| `scripts/dive.js`, `_includes/dive.svg` | `TDCDive`: the diver of the loading screen and the bar's icon. Built by `tools/dive-svg/` |
| `scripts/loader.js`, `stylesheets/loader.css` | `TDCLoader`: the loading screen |
| `scripts/pull-refresh.js`, `stylesheets/pull-refresh.css` | Pull down at the top to reload |
| `scripts/ring-status.js`, `stylesheets/status.css` | `TDCRing`: the icons in a ring, for switches and ticks |
| `scripts/tdc-controls.js`, `stylesheets/controls.css` | `TDCControls`: the site's number, dropdown, switch and tick controls, made out of plain form fields |
| `scripts/parts/common.js` | `TDCParts`: people, message pills, match rows |
| `scripts/parts/sanctioned.js` | `TDCSanctioned`: a sanctioned event's trophy and its pop-up |
| `scripts/credits-card.js`, `stylesheets/credits-card.css` | `TDCCredits`: the Add credits card, its Pricing screen, and the site's QR look |
| `scripts/pay.js`, `stylesheets/pay.css` | `TDCPay`: the payment card. `docs/systems/payments.md` |
| `scripts/qr-scan.js`, `stylesheets/qr-scan.css` | `TDCScan`: the QR scanner |
| `scripts/device-login.js`, `stylesheets/device-login.css` | `TDCDeviceLogin`: the QR that signs a TV in |
| `scripts/sign-in.js`, `stylesheets/sign-in.css` | `TDCSignIn`: the sign-in card. Turns every link to `/accounts/` into the card |
| `scripts/account-card.js` | `TDCAccount`: the Account card and its screens |

`docs/systems/foundations.md` covers these unless the line says otherwise.

- **`deviceOf` is written twice**, in `account-card.js` and in the edge function `device-login`: change both.
- A field is kept as the browser's own with `data-control="none"`. A new kind of control is one `TDCControls.define` in `tdc-controls.js`.
- Don't add a "busy" flag that ignores a tap: `TDC.writer` queues it.

## Styles

| File | For |
|---|---|
| `stylesheets/variables.css` | The tokens, dark and light |
| `stylesheets/global.css` | The page itself, the fonts, the light, the scrollbar. `[hidden]` always wins |
| `stylesheets/forms.css` | Cards, fields, buttons, badges, tables and lists |
| `stylesheets/design.css` | The raised and sunken look, over the layers above |
| `stylesheets/parts.css` | The shared parts |
| `stylesheets/league.css` | The calendar and the event banner's look, still used by several pages |
| `stylesheets/league-join.css` | A few blocks (`.lj-icon`) on the home page, Contact us, the match page and `/sandbox/outstanding/`; `parts/venue.js` and `contact.js` use its icons |
| `stylesheets/staff.css` | The staff pages' cards |

A page's own styles have the page's name. `docs/ui.md` has the order the layers load in.

## Shared parts

In `scripts/parts/`. What each looks like and when to use it: `docs/design/in-place-editing.md` §2.

| File | For |
|---|---|
| `card.js` | `TDCCard`: the pop-up card and its screens, the picture screen, the name card |
| `fields.js` | `TDCFields`: fields, choices, rows dragged into order |
| `banner.js` | `TDCBanner`: a competition's banner |
| `event-banner.js` | `TDCEventBanner`: an event's status in words; its old small banner, drawn nowhere |
| `hint.js` | `TDCHint`: the hint card a tap on a mark of a drawing shows, what it stands for and its matches |
| `event-card.js` | `TDCEventCard`: an event as a tall card, held to see its details; every list of events, one for each event at the top, and their pop-ups |
| `rule-cards.js` | `TDCRuleCards`: Win condition, Discipline, When, approval |
| `rule-tree.js` | `TDCRuleTree`: the drawn rules, the rotation table, and a championship's tree |
| `squares.js` | `TDCSquares`: a score or a count as squares |
| `split-bar.js` | `TDCSplitBar`: one whole shared out along a bar, a handle between each two parts |
| `winner.js` | `TDCWinner`: tap the winner. `TDCWinner.LOOK` is its one look |
| `frame-card.js`, `stylesheets/frame-card.css` | `TDCFrameCard`: a frame, changed from a match's history |
| `prize.js` | `TDCPrize`: the entry fee in words, a tournament's prize money, its sums and cards |
| `contact.js` | `TDCContact`: how to reach The Dive Club, over the open card |
| `time.js` | `TDCTime`: the night strip, opening hours, the calendars |
| `podium.js` | `TDCPodium`: points for a night's places |
| `person.js` | `TDCPerson`: a person's screen on a card |
| `guide.js` | `TDCGuide`: the walk-through, How to score, a demo's guide |
| `new-event.js` | `TDCNewEvent`: New match, team match, tournament, league, and who plays |
| `team-match.js` | `TDCTeamMatch`: a team match of its own: More, and Who plays |
| `find.js` | `TDCFind`: finding players, tournaments, leagues, coaches and officials |
| `venue.js` | `TDCVenue`: a club in a few lines, and its pop-up |
| `payments.js` | `TDCPayments`: a venue's payment accounts |
| `rules-sheet.js`, `league-rules-sheet.js` | A tournament's, and a league's, rules written out |
| `share-picture.js` | `TDCSharePicture`: the picture and message Share sends |

## Shared scripts

| File | For |
|---|---|
| `scripts/match-settings.js` | `TDCMatchDef`: every match rule and its limits, and the default rules |
| `scripts/competition-settings.js` | `TDCCompetitionDef`: every competition and stage setting |
| `scripts/poster-words.js` | `TDCPosterWords`: a tournament's words for its statuses and formats |
| `scripts/rules-doc.js` | `TDCRulesDoc`: draws a written rules page |
| `scripts/league-standings-def.js` | `TDCStandings`: the standings' columns and their words |
| `scripts/league-sessions.js` | `TDCLeagueSessions`: the sessions within a night |
| `scripts/player-star.js`, `stylesheets/player-star.css` | `TDCStar`: the player star, its standards and how it is counted |
| `scripts/player-graphs.js`, `scripts/player-stats.js` | `TDCPlayerGraphs` and `TDCPlayerStats`: the profile's drawings (`players.md`) |
| `scripts/venue-picker.js` | `TDCVenuePicker`: choosing where a competition is played |
| `scripts/countries.js` | `TDCCountries`: the nationalities |
| `scripts/pool-sim.js` | `TDCPoolSim`: the pool table's play: balls, physics, shots. Its sliders are `TDCPoolSim.P` |
| `scripts/sport-icons.js`, `stylesheets/sport-icons.css` | `TDCSportIcons`: the moving sports, drawn and played |
| `scripts/pool-table.js`, `stylesheets/pool-table.css` | `TDCPoolTable`: puts that one table on a page's stage (`#hero-stage`) or round a banner (`data-banner-table`) |
| `scripts/demo-db.js`, `resources/demo/site.txt` | The demo's database in the browser. The file is made by `npm run demo` |
| `scripts/ai-link.js` | Opens an AI's link as a demo |

## Pages

| Address | Files | For |
|---|---|---|
| `/` | `index.html`, `scripts/home.js`, `stylesheets/home.css` | Home: the sports, and what opens on the pool table |
| `/install/` | `scripts/install.js`, `stylesheets/install.css`, `_includes/install/safari.svg` | Getting the app, by kind of device |
| `/accounts/` | `scripts/accounts.js` | Opens the sign-in card |
| `/accounts/reset/` | `scripts/reset.js` | A reset email, then a new password |
| `/tv/` | `scripts/tv.js` | Allowing a TV, on the phone |
| `/players/`, `?p=`, `?me` | `scripts/player.js`, `stylesheets/player.css` | Players, whom you follow, and a profile. `docs/systems/players.md` |
| `/venues/`, `?v=` | `scripts/venue.js`, `stylesheets/venue.css` | Affiliate Clubs, and a club's page |
| `/contact/` | `scripts/contact.js`, `stylesheets/contact.css` | Contact us: The Dive Club's ways to be reached, read from its venue record |
| `/about/` | `scripts/about.js`, `scripts/about-previews.js`, `stylesheets/about.css` | About: its heading and UV's opening in grey, then two cards with a switch each (Online or Our Clubs, Our Team or Our Offerings); Online's tiles open pop-ups of moving previews with their words; Our Clubs shows a card a club, Our Team a card a person and Our Offerings one card, in the pop-ups' card, as wide as a pop-up |
| `/shop/` | `scripts/shop.js`, `stylesheets/shop.css`; the order card `scripts/shop-order.js`, `stylesheets/shop-order.css` | The shop and an order |
| `/ai/` | `stylesheets/ai.css` | What somebody's own AI reads to make a link. Linked from nowhere. `docs/design/ai-import.md` |
| `/privacypolicy.html`, `/termsofservice.html`, `/refunds/`, `/delivery/` | `_includes/policy/doc.html`, `details.html` | The policies, and the company's details at their foot. Never add the tax number, bank details or the director's ID |
| `/features/` | `_data/features.js`, `_includes/policy/doc.html` | Every feature, line by line, how it compares with CueScore, and what is not built. Written into the page, so a crawler reads it with no script |

### Competitions

`docs/systems/competition.md`; a league's workings in `leagues.md`, a tournament's in `tournaments.md`.

| Address | Files | For |
|---|---|---|
| `/competitions/` | `scripts/competitions.js` | Every league and tournament |
| `/competition/?c=` | `scripts/competition.js` | One tournament or league season, changed in place. `?new=league` and no id are the blank pages |
| `/competition/tv/?c=` | `scripts/competition-tv-seed.js`, `competition-tv.js`, `stylesheets/competition-tv.css` | The same on a TV |
| `/competition/my-match/?c=` | `scripts/competition-my-match.js` | Where the TV's code sends a player |
| `/championship/?c=` | `scripts/championship.js`, `stylesheets/championship.css` | A championship: its events as a tree to filter by, frames across them, each event's card. `tournaments.md`, "Championships" |

### Matches

`docs/systems/matches.md`; a team night's card in `leagues.md`.

| Address | Files | For |
|---|---|---|
| `/match/?m=` | `scripts/match.js`, `stylesheets/match.css` | A singles or doubles match |
| the same, for teams | `scripts/league-card.js`, `_includes/match/team-card.html` | The captain's scorecard |
| `/match/?new=1` | `scripts/match-new.js` | New Match |
| `/matches/` | `scripts/matches.js` | My Matches |

### Staff

`docs/systems/foundations.md`, "The staff page". `scripts/staff-common.js` (`TDCStaff`: the venue check, the player search) is loaded by the staff page, the CueScore import, orders, top-ups, verifications and points.

| Address | Files | Who |
|---|---|---|
| `/staff/` | `scripts/staff-hub.js` | Any staff: scan or search a person, credits, codes, walk-ins |
| `/staff/orders/` | `scripts/staff-orders.js`, `stylesheets/staff-orders.css` | Any staff: the shop's orders |
| `/staff/top-ups/` | `scripts/staff-top-ups.js`, `stylesheets/staff-top-ups.css` | Any staff: top-ups paid at the club |
| `/staff/verifications/` | `scripts/staff-verifications.js` | Owners and admins: ID checks |
| `/staff/board/` | `tools/project-board/app/` | Owners: the to-do board. `docs/systems/project-board.md` |
| `/staff/points/` | `scripts/points-tuning.js`, `stylesheets/points-tuning.css`, `scripts/points-formula.js` (`TDCPoints`) | Any venue's owner: the points formula. `docs/systems/points.md` |
| `/staff/titles/` | `scripts/title-ladder.js`, `stylesheets/title-ladder.css` | The Dive Club's owner: the title ladder |
| `/staff/officials/` | `scripts/staff-officials.js` | The Dive Club's owner: coaches and officials |
| `/staff/events/` | `scripts/staff-events.js` | The Dive Club's owner: every league and tournament, and the pro tours' switches |
| `/staff/players/` | `scripts/staff-players.js` (styles in `staff.css`) | The Dive Club's owner: every player, who may be one person, linking and joining them. `foundations.md`, "The owner's players" |
| `/staff/import/` | `scripts/staff-import.js` (styles in `staff.css`) | The site owner: an event brought in from CueScore. `docs/systems/tournaments.md`, "Imported from CueScore" |

### Addresses that only forward

| Old address | Goes to |
|---|---|
| `/leagues/`, `/tournaments/` | `/competitions/` |
| `/leagues/season/`, `/leagues/fixtures/`, `/leagues/manage/`, `/leagues/settings/` | `/competition/?c=<season>&k=league` |
| `/leagues/new/` | `/competition/?new=league` |
| `/leagues/card/?m=` | `/match/?m=` |
| `/tournaments/new/` | `/competition/` |
| `/tournaments/manage/`, `/tournaments/bracket/` | `/competition/?c=` (`&mode=rounds` kept) |
| `/tournaments/follow/`, `/leagues/follow/` | `/competition/tv/?c=` |
| `/tournaments/my-match/`, `/leagues/my-matches/` | `/competition/my-match/?c=` |
| `/matches/new/` | `/match/?new=1` |
| `/accounts/profile/` | `/players/?me`, with the Account card open |
| `/staff/products/` | `/shop/` |
| `/staff/verify/`, `/staff/walk-in/`, `/staff/link/`, `/staff/credits/`, `/staff/codes/` | `/staff/` |

## Sandboxes

Where a look is worked out with UV. Styles at the end of `stylesheets/sandbox.css`.

| Address under `/sandbox/` | Files in `scripts/` | For |
|---|---|---|
| `/` | `sandbox-create.js`, `sandbox-parts.js` | The design as it stands: the create page and every shared part |
| `manage/` | `sandbox-manage.js` | Choosing a sport, and a sport's icon becoming a banner |
| `manage/create/` | `sandbox-create.js` | The create page, on a made-up tournament kept in this browser |
| `tv/` | `sandbox-tv-seed.js`, `sandbox-tv.js` | The TV page on a made-up tournament (`?state=entries\|play\|late\|done`) |
| `outstanding/` | `sandbox-outstanding.js`, `_includes/outstanding/` | Parts not yet in the new design |
| `kept/` and its pages | `_includes/sandbox-kept/`, `partners.js` | Parts kept as they are, the sponsor banner among them |
| `table/` | `sandbox-table.js` | A slider for each number in `pool-sim.js` |
| `dots/`, `animations/`, `loop/` | `sandbox-dots.js`, `sandbox-animations.js`, `sandbox-loop.js` | The dots, choosing their animations, and everything that moves. `docs/systems/dots.md` |
| `dive/`, `diver/` | `sandbox-dive.js`, `diver.js`, `_includes/diver.svg`, `diver-standing.svg` | The loading screen's diver; the 3D diver drawn flat, with a shadow from the page's light |
| `star/` | `sandbox-star.js` | The player star, and comparing two. Reads real players |
| `qr/` | `sandbox-qr.js` | **the QR look**: dots, corners, logo, colours. It warns when a phone may not read it (Claude's rules of thumb). A settled look is copied by hand into `QR_LOOK` in `credits-card.js` |
| `neumorph/` | `sandbox-neumorph.js` | The raised and sunken look |
| `wallpaper/`, `wallpaper/edit/` | `wallpaper.js`, `wallpaper-edit.js`, `wallpaper-show.js`, `stylesheets/wallpaper.css` | **Real:** a TV's wallpaper, by its short link, and the page that uploads one. `docs/systems/foundations.md` |
| `demo-engine/` | `sandbox-demo-engine.js` | Whether a demo can run in this phone |
| nowhere | `sandbox.js` | The old palette and logo editor, which wrote `variables.css` |

## Pictures, fonts and libraries

| Where | What |
|---|---|
| `resources/branding/` | The logos, the loading screen's wordmarks, the emails' pictures, the share picture, the 3D diver's shadow shapes |
| `resources/icons/` | The app's icons |
| `resources/fonts/` | Rushford Clean (headings) and Selawik (text) |
| `resources/models/` | A product's 3D model |
| `resources/payments/` | The payment cards' logos |
| `resources/share/` | A short link's own share picture |
| `resources/partners/`, `_data/partners.json` | The sponsors and their icons (its README says how to add one) |
| `/scripts/vendor/` | Copied from `node_modules` by `.eleventy.js`: Supabase, the QR maker and reader, the 3D viewer, the demo's database engine |

- **Rushford Clean is UV's licensed font**, all capitals, with no em dash or middle dot: keep both out of headings. The site's files are a lighter copy of its one weight, with its line set right in the file, made by `tools/font-weight/` from the original kept there (UV, 17 Dec); never replace them with the original. `size-adjust` in `global.css` is the one knob for how large headings read.
- **Selawik stands in for Segoe UI**, which may not be served on the web; Windows uses its own copy and the two measure the same. **Its licence file stays beside it.**
- The site's libraries are pinned to an exact version in `package.json`; the tools (Eleventy, the Supabase CLI, `playwright-core`) are `^`. Upgrade on purpose: `npm install <name>@<version> --save-exact`, test, commit.
- **Run `node tools/dive-svg/build.js` whenever a logo file changes.**
- **That does not make the app's icons.** Those in `resources/icons/` are pictures of `icon-primary.svg`, made by hand at each size: when it changes, make them again. An installed app keeps its old icon until it is added to the home screen again.
- **The share picture** (`branding/social-share.jpg`, 1200 × 630) says "Opening soon", until the club opens: make it again then.

## The server

| Where | What |
|---|---|
| `supabase/migrations/` | Every change to the database, in order. Never edit one that has been pushed |
| `supabase/functions/device-login/` | Signing a TV in with a phone |
| `supabase/functions/notify-card/`, `notify-push/`, `send-test-notification/` | Pushes to phones. `docs/systems/notifications.md` |
| `supabase/functions/delete-account/` | Deleting an account: `email.ts` builds its two emails, `index.ts` sends them and removes the pictures. `docs/systems/foundations.md`, "Deleting an account" |
| `supabase/functions/payments/` | Online payments: `index.ts` the routes, `core.ts` what they do, `providers/payfast.ts` PayFast. `docs/systems/payments.md` |
| `supabase/functions/send-shop-emails/` | The shop's receipts; `email.ts` builds each |
| `supabase/functions/pro-feed/` | Pro events: `feed.ts` one hourly read, `snooker.ts` a tour event's bracket. `docs/systems/tournaments.md`, "Pro events" |
| `supabase/functions/cuescore-import/` | The CueScore import: `cuescore.ts` reads an event into ours, `index.ts` fetches it and calls `tdc_cuescore_import`. `docs/systems/tournaments.md`, "Imported from CueScore" |
| `supabase/templates/` | The sign-up and password emails. A record only: the dashboard is where they live |
| `supabase/tests/` | The database tests. `docs/systems/tests.md` |
| `supabase/roles.sql`, `supabase/scripts/schema-fingerprint.sql` | The local copy kept equal to production. `docs/systems/tests.md` |
| `supabase/scripts/loose-tournament-matches.sql` | Lists matches cut loose from a draw. Reads only |
| `supabase/seed/` | Test data made, and cleared, by hand in the dashboard by UV. Not migrations |
| `.github/workflows/deploy.yml` | Builds and publishes `main` |

## Tools

| Folder in `tools/` | For |
|---|---|
| `page-check/` | A real page checked on the local copy. `docs/systems/tests.md` |
| `demo-db/` | Makes and tests the demo's database (`npm run demo`) |
| `competitions-move/` | Checks and rehearsals for the competitions tables. `docs/design/competitions-functions.md` |
| `pay-tunnel/` | A payments test on a phone, on PayFast's test system |
| `edge-tests/`, `points-tests/` | Lets Node test the edge functions; the points formula's tests |
| `eol/`, `docs/` | Line endings; the length of the short docs |
| `font-weight/` | Makes the site's lighter Rushford Clean from the original. Its README says how to change the weight |
| `dive-svg/` | Builds **the dive** (`_includes/dive.svg`) and the loading screen's wordmarks from the logo |
| `project-board/` | The owner's board: the only tool that is published |
| `club-model/` | Scripts for the club's 3D model. The model itself is private, in `private-data/club-model/`, never committed |

`private-data/` is ignored by git: backups, page-check pictures, the club's model.
