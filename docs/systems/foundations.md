# Foundations: accounts, people, venues

Sign-in, emails, people and the walk-in merge, venues, the owner's and staff pages, pictures, demo mode, short links, wallpapers, getting the app.

## What's true now

- **One database for every venue.** `tbl_players` is the hub: one row a person, with a login or without. Credits, the shop and staff belong to a venue (`venue_id`).
- **Signing in** is a card over whatever page you are on: email and password, Google, or a QR that signs a TV in with a phone. "Where you're signed in" lists every device and signs any of them out.
- **The private half of an account is the Account card**: names, email, password, devices, notifications, ID, credits and orders, redeem a code. The public half is the player's profile (`players.md`).
- **People without an account** are walk-ins or guests, made by staff or by whoever runs an event. A walk-in is joined to an account by a matching confirmed email, by the player's own yes, by a venue's owner or admin, or by the site owner, who also joins two walk-ins. The walk-in's record is the one kept; `private.tdc_merge_players` moves everything, so **a new table pointing at `tbl_players` must be added to it**.
- **ID** (SA ID or passport) is typed by the player and verified in store by staff from the document. The numbers are never in `tbl_players`.
- **An event has two kinds of venue.** The one it *belongs to* gives that venue's staff the right to run it. The ones it is *played at* are words on a page and give nothing. Only a venue's owner or admin, or the site owner, may list it as played at.
- **The site owner** is The Dive Club's owner (admin@thediveclub.org). That account can run, edit and delete everything, edit any venue, and mark events sanctioned. Nobody deletes a sanctioned event or its matches.
- **Anybody may run an event, three unfinished at once.** A venue's owner has no limit.
- **A venue's page is changed in place** by its owner or admin. New venues and their staff come by migration; no page adds either.
- **Credits, the shop and its orders** are in `shop.md`; online payments in `payments.md`; pushes and the bell in `notifications.md`.
- **Demo mode** runs a real copy of the database in the phone. Nothing done in it is kept. After a new migration: `npx supabase db reset`, then `npm run demo`.
- **Every trip to the database costs about 0.2 s**, so a page sends all its reads together.
- **Short links** (`T-BC26`, `L-BCDAM`, `4821`, `Yuvan-Naidoo`) are looked up by the 404 page. The path is always built in the database from an id.
- **The app** is the site added to a phone's home screen. Only Safari can install it on an iPhone.

## Data architecture

- **One Supabase project for everything**, never one per venue, so players are one community.
- **`tbl_players` is the hub**, one row a person:
  - `user_id` links to `auth.users`; empty for walk-ins and guests, and unique.
  - `player_type` is `member`, `walk_in` or `guest`; `guest_of_player_id` says whose guest.
  - A sign-up makes its `member` row by a trigger (`tdc_create_player_for_new_user`).
  - Only what any signed-in player may read goes here: display name, first name, surname, picture, nationality.
- **Private identifiers** (SA ID, passport, phone, email) are in `tbl_player_identifiers`, verifications in `tbl_identifier_verifications`. Never in `tbl_players`.
- **Global:** identity, competition, ranking, and the games round them (XP, raffles, fantasy league, hall of fame, top trumps; not built). **By venue:** commerce (credits, working name "Cuedits") and Venue Ops (bookings, stock, table scheduling; not built). **Across both:** roles and the audit log (not built: `BACKLOG.md`).
- Commerce and ranking never share tables. A sale may have no player (a cash sale).
- **Blocking rules per business are enforced in the database**, not only on the page. Cannabis: everything blocked until the ID is verified. Pool: league entry was to need verification. Neither is built; nothing on the site needs a verified ID today.

## Signing up, emails and ID

**Signing up** asks for a display name, email and password, with first name and surname optional ("without both you will have no short link to your profile"). Google gives one full name that can't be split safely, so those two stay empty. A missing name is added later on the Account card; nothing asks for it.

**Supabase's settings (UV sets them in the dashboard):**

| Setting | Value |
|---|---|
| Email must be confirmed | Yes |
| Password | 8 characters, letters and numbers, not a known leaked one |
| Changing the email | Both addresses confirm |
| Changing the password | The current one is asked; after 24 hours signed in, an emailed code too. A reset link asks neither |
| Anonymous sign-ins | Off |
| Redirect URLs | `https://thediveclub.org/**`, `http://localhost:8080/**`: every page, as signing in comes back to the page it started on. Not yet checked on the dashboard (`STATUS.md` 4ep) |

**The same answer whether or not an email has an account**, on Sign up and Forgot password, so the form can't be used to look people up.

**Where a sign-in may send somebody.** `TDC.safeNext` reads `?next=` as the browser will and keeps it only when it stays on this site: `/\evil.example` starts with one slash and is another site to a browser. A notification's link has the same rule in its check constraint.

**Account emails** go through Resend from `no-reply@thediveclub.org`, which is not a mailbox: replies bounce. Confirm sign-up, reset password, change email, the verification code, and the security notices (password or email changed, sign-in method added or removed). Their HTML and subjects are in `supabase/templates/` (its README); the dashboard holds the live ones, so **edit the repo's copy and paste it again**. The shop's emails are separate (`shop.md`, "The shop: receipt emails").

**ID.** A player adds their SA ID or passport on the Account card.

- `tdc_add_my_identifier` gives one answer when a number was not added, whoever holds it ("That could not be added…"), so nobody can ask whether a number belongs to a player. It answers null rather than raising, because a raise would undo the row that counts the try (`tbl_identifier_attempts`). After five refusals in an hour it refuses until the hour has passed ("Too many tries").
- A number written wrongly is refused for its form; a passport needs its issuing country. **Once added it can't be changed or removed on the site**, by the player or by staff.
- **Staff verify it** on the person's card by typing the number from the document (`tdc_verify_identifier`). It must match what the player entered. Staff never see the number on file; an owner or admin sees its last three digits on Verifications. Not their own. It is verified *at that venue*, once.
- An owner or admin revokes one with a reason (`tdc_revoke_verification`, on Verifications).
- No picture of the document is kept (wanted: `BACKLOG.md`).

## Walk-ins, guests and the merge

**A walk-in** is somebody with no account; **a guest** is one with a host (`guest_of_player_id`) and can't hold credits or order. Staff make them (`tdc_create_walk_in`): a display name, and if known the names, one document, phone and email. An identifier somebody already has is refused: "Search for them instead of adding a new one." Directors make walk-ins too, on their event (`tournaments.md`).

**Joining one to an account:**

| Way | Who | When |
|---|---|---|
| Their own email | The player | Their **confirmed** email is on the walk-in's record. "We found your earlier record" shows on the message pill of their own profile; Link it claims it (`tdc_find_my_walk_in`, `tdc_claim_my_walk_in`) |
| A league placeholder | Nobody presses anything | Same, on any signed-in page load (`tdc_link_my_league_records`; `leagues.md`, "League placeholders") |
| A director asks | The player says yes | "Is this you?" (`tournaments.md`; `tdc_ask_to_connect`, `tdc_answer_connect`) |
| In store | The venue's **owner or admin**, never plain staff: it hands over a whole history and its credits and can't be undone | `tdc_staff_link_account`. The record must be tied to their venue (`private.tdc_walk_in_at_venue`): made by its staff, entered in an event that belongs to it or is played there, played there, or holding credits there. Not to your own account |
| Link now | **The site owner**, at any venue, on the players page (below) | `tdc_staff_link_account` with no venue: its two venue checks pass for the site owner alone |

**What the merge does** (`private.tdc_merge_players`):

- **The walk-in's (or guest's) record and id are kept**, now a member's, so history stays attached; the sign-up's record is deleted. The account's display name and nationality are kept, and the first name and surname staff entered are preferred. The walk-in's picture stands only where the account has none.
- **On a clash the account's row stands**: a notification or email switch, a cart line, a place in a squad or lineup. In a match where both are in the squad or lineup, the walk-in's squad row is deleted and its positions emptied, whichever side, so one person is never on both.
- **Refused** when both records have an SA ID, played each other or in one frame, are in the same match, the same event, or the same team or pair.
- **The picture stays in its old folder.** `tbl_players.avatar_folder` remembers it: `avatar_path` may start with it or with the player's own id, and its owner may delete files there. Only the merge writes it.
- A match's referee moves too, even where that makes them referee of their own match, as a player may be.

**⚠ Every table that points at `tbl_players` is named in it**, or a merge silently loses that history. The migration `20261014170000` holds a query that lists every such foreign key: run it rather than trust a list. An array of player ids has no foreign key, so the query misses it (`tbl_deleted_matches.home_players`). A table that names the auth user instead (devices, wallpapers) needs nothing, as an account is never merged away. Patch its text; never retype it.

Deleting your account: "Deleting an account" below. The `tbl_players` row stays, so match history stands.

### Nationality

- Optional, on Personal details; everybody sees it on the profile (`tbl_players.nationality`, two capital letters or nothing). A walk-in has none until it is joined to an account.
- The countries offered are `scripts/countries.js`: the standard list, the United Kingdom as one, Kosovo added, less the places with no nationality of their own.
- **The home page's map** it was first collected for no longer exists.

## Pictures (storage)

Every bucket and its access rules are created in a migration. They are all built one way:

- **The path is `<owner's id>/<random>.webp`** (a product's picture is keyed by the product's id), held in a column on the owner's row. A check constraint on the column and the storage rules both say "only your own folder".
- **Public on purpose.** A face has to show on pages seen without signing in, and a signed URL for each would be slow. Public isn't findable: the random path can't be guessed and nothing lists the bucket. The exception is `league-documents`, a league's rules PDF: private, read through a signed link of 5 minutes.
- **The browser crops, shrinks to 512px and re-encodes before upload.** About 40 KB, and it strips EXIF, because phone photos carry where they were taken.
- **Each upload gets a new name and the old file is deleted**, so a cached old picture can't be served in its place.
- In a storage rule's subquery write `objects.name`, never a bare `name`: inside a subquery on `tbl_leagues` it means the league's name, and nothing matches.

| Bucket | Held in | Set by | Who may |
|---|---|---|---|
| `player-avatars` | `tbl_players.avatar_path` | the profile | The player; for a walk-in joined to an account, the folder `avatar_folder` names (the merge, in this file) |
| `league-pictures` | `tbl_leagues.picture_path` | `tdc_set_league_picture` | `private.tdc_can_manage_league` |
| `tournament-pictures` | `tbl_tournaments.picture_path` | `tdc_set_tournament_picture` | `private.tdc_can_run_tournament` |
| `team-pictures` | `tbl_teams.picture_path` | `tdc_set_team_picture` | `private.tdc_can_control_team`: its captain or the director |

Venue and product pictures are the same; their own sections say who may.

## Full names: the surname lighter

**Wherever a first name and surname are shown, the surname is drawn at 400** and the first name keeps its element's weight. **A display name is never split**: it is the player's own choice, often a nickname.

- `TDC.fullName(full, surname)` (`tdc.js`) returns a fragment, the surname in `<span class="tdc-surname">`; `TDC.fullNameOf(first, last)` does it from a row's two names. Put in with `append` or `replaceChildren`, never `textContent`.
- **The surname comes from the database beside `full_name`**, because splitting at a space is wrong for "Mary Anne". It is called `surname`, not `last_name`, so an output column is never confused with the table's inside a function. A surname that doesn't end the full name is drawn whole, and `[Names]` goes to the console.
- The line under a name in every list and card is `TDCParts.under` (`players.md`, "A person's picture and name").
- `TDC.liveFade` skips an element that holds others, so a full name in the draw doesn't fade when its slot changes.

## Private columns

**Players' full names stay readable to anybody signed in**, by design: search, profile, draw, standings.

Eight tables are readable by any signed-in user, but not their private columns, which are read only through security-definer functions (`tdc_tournament_entrants`, `tdc_card_state`):

| Hidden | On |
|---|---|
| `paid_at`, `notes` | `tbl_tournament_entrants` |
| `notes` | `tbl_tournaments`, `tbl_tournament_fixtures`, `tbl_leagues`, `tbl_league_seasons`, `tbl_league_fixtures` |
| `note` (a dispute's) | `tbl_match_events` |
| `reason` | `tbl_match_result_override` |

- **⚠ A new column on one of these can't be read until a migration grants it** (`grant select (new_column) on public.<table> to authenticated`); test `110_hide_private_columns` names it.
- **Never `select('*')` from them in a page**: it is refused.
- Realtime leaves the hidden columns out of what it sends.

## Reading fast

Each trip to the database is about 0.2 s from Johannesburg (eu-west-1), however little it does. So **a page sends every read it can at once, and never waits for one it doesn't need the answer of**. The gain is in fewer trips, not faster functions.

- **`TDC.readEarly(key, make)` and `TDC.read(key, make)`** (`tdc.js`). A page starts its reads together; each loader takes its own when it gets there, so what is drawn and when is unchanged. A read nobody started, or older than 10 s, is made fresh, so the re-read after a write is never stale. The usual shape: a `Q` object defining each read once, `take(key)`, and `startReads()` at the start and at the top of `loadAll` (with `loadAll(true)` from the start, so nothing is sent twice).
- **A supabase query is sent only when something waits on it.** To start one early, wrap it in `Promise.resolve(…)`; `readEarly` does.
- **A read that waits on another is the costly kind.** Where a page needs one call per thing in a list, make one call for the whole list that needs only what the page already knows: `tdc_league_season_rosters(season)` answers every team's roster at once.
- Short links can be started early: `TDC.shortKey(kind, id)`, `TDC.shortRead(kind, id)`.
- Production's request log (`edge_logs`, `response.origin_time`) gives each call's time.

## The sign-in card

`TDCSignIn.open({ next, mode, onClose })` (`scripts/sign-in.js`, `stylesheets/sign-in.css`, on every page): the Add credits card's sheet over whatever page you are on. Log In, Sign up and Forgot password are three screens of it (`setMode`).

- **Log In, top to bottom:** email and password, Log In, the Sign up and Forgot password links, Google, the TV's QR. The button a phone user should press is nearest the thumb. On Sign up Google is above the boxes.
- **Opened by** any link to `/accounts/` (one click listener; Ctrl, ⌘ or the middle button still open the page), the bar's profile icon signed out, the shop's Add to cart signed out, and any page or tap that needs a sign-in (`TDC.requireSession`).
- **Closed without signing in**, a message pill at the top of the page says "You're not signed in" with Log In. Nothing on the page is hidden, because a public page asks only on a tap. A page somebody is only watching shows the pill without the card (`TDC.signedOutLine`).
- **Signed in, the page reloads**, or goes to `next`. Google and the sign-up email come back to the page the card was opened on.
- `/accounts/` opens the card by itself; signed in already, it goes straight to `next`. `/accounts/reset/` sets the new password, and keeps its own request form for an expired link.

## Signing in a TV with a phone

As Netflix does, for any browser: a TV, a laptop at a friend's. `scripts/device-login.js`, `/tv/` (`scripts/tv.js`), the edge function `device-login`.

1. The sign-in card on the TV shows a QR and an 8-letter code (no 0, O, 1 or I).
2. The phone scans it, or types the code at **thediveclub.org/tv**, signing in if it has to.
3. It is asked **"Allow this device?"**, naming the device ("Samsung Internet on Samsung TV") and the account, with "Only allow a screen you are in front of."
4. On Allow the TV signs in by itself within 3 s, as that account, able to do **everything the account can**. Signing out on either leaves the other signed in.

**Why it is safe.** The code can only be *answered*, by a signed-in phone. Only the secret, which never leaves the TV's page and is kept as a hash, collects the sign-in. So a photo of the screen steals nothing. The risk is the other way: somebody shows *their* code and whoever taps Allow signs them in. Against that:

- A new code every 30 s; each can be allowed for 60 s (*Claude's:* one scanned in its last second still has 30). An approval is collected within 2 minutes or never, once.
- **Codes are made only while the card is open on Log In**, and not while the tab is hidden. After 30 minutes with nobody scanning it stops and offers "Show a new code" (*Claude's:* each ask is a call to the edge function).
- The device's name is worked out by the function from the browser, so a page can't name itself.

**How.** The TV sends its secret to the function (`action: 'start'`, then `'collect'` every 3 s). `tdc_device_login_start` and `_collect` are for the service role alone; `tdc_device_login_view` and `_answer` are the phone's. Allowed, the function makes a one-time token with `auth.admin.generateLink({ type: 'magiclink' })` (nothing is emailed) and the page signs in with `verifyOtp`.

- **`verify_jwt = false`** for this function: its caller is signed out. Deploy: `npx supabase functions deploy device-login --use-api`, adding `--no-verify-jwt` if it refuses signed-out calls.
- `tbl_device_logins`: no grants; rows over a day old go whenever a code is made. It names the auth user, so the merge doesn't touch it.

## The device manager

**"Where you're signed in"**, a screen of the Account card: every phone, computer and TV, each with a cross to sign it out, and **Sign out everywhere else**. **Log out, on the card's first screen, signs out this device only** (`signOut({ scope: 'local' })`; supabase-js's default signs out every one).

- **A row:** the device (Safari on iPhone); This device, or the cross; for a TV, "Signed in by QR from Safari on iPhone"; "Signed in 25 Nov · last used 5 hours ago · 196.21.4.7". Only the IP, not a place: that needs an outside lookup.
- **"Last used" is good to the hour**, as Supabase stamps a session about hourly.
- **A device signed out from another keeps working until it next loads a page, and an hour at most**: its access token isn't checked against the session. So every page load, signed in, asks Supabase's `/user` once (`nav.js`, "Signed out from another device") and clears a session that has gone. The messages say so.
- **Unused for 30 days, a device is signed out** by a nightly job (`tdc-clear-unused-sessions`, 04:30 at the club).

| Function | Does |
|---|---|
| `tdc_my_sessions()` | Yours, this device first, then the last used |
| `tdc_sign_out_session(id)` | One other of yours; refuses this device and anyone else's |
| `tdc_sign_out_other_sessions()` | All but this one; returns how many |
| `tdc_device_login_link(secret)` | The TV labels its own new session, within 10 minutes, so no other sign-in can pass as a TV. If it fails the sign-in goes on (*Claude's:* only the label is lost) |

- `tbl_device_sessions` has **no foreign key to `auth.sessions`**, so Supabase's own sign-out never depends on our table.
- `deviceOf`, which names a device from its browser, is in both `account-card.js` and the edge function: change both.
- `auth` is Supabase's schema: read, and the caller's own rows deleted, only inside these functions.

## The Account card

The private half of an account, over any page: `TDCAccount.open(screen)` (`scripts/account-card.js`, on every page). The picture is changed on Personal details, or by a tap on it on your own profile (`players.md`).

Opened by the profile menu's banner, by ⋯, your names and the verified mark on your own profile, and by the old address `/accounts/profile/`, which forwards to `/players/?me&account=<screen>` (`#notifications` and `#emails` to Notifications). Signed out, the sign-in card opens instead.

| Screen | What |
|---|---|
| Personal details | Picture, display name (never empty, 40 characters), first name, surname, nationality |
| Sign-in and email | The email and how you sign in. A new email, only for an account with a password: a link goes to both addresses and it changes once both are confirmed |
| Password | Only with one: current, new, again, and the emailed code when asked |
| Where you're signed in | "The device manager" |
| Notifications | Turn on for this device, Send a test; a switch a category; the shop's emails, a switch each (`notifications.md`; `shop.md`, "The shop: receipt emails") |
| ID | Your document, masked, and where it is verified; with none, add one: SA ID or passport, its country by search |
| Credits and orders | `shop.md`, "Buying credits" |
| Redeem a code | The venue when there are several, then the code |

- Definitions keep on Save; switches, sign-outs and a redeemed code at once. Saving your details fires `tdc:details-changed`, so the page and the menu follow.
- It is the person's own, so a page that locks its cards (a tournament they don't run) never locks this one (`tdcFree`, `parts/card.js`).
- A page that doesn't load the shared card gets it the first time the card opens, so no other page pays for it.
- "Is this you?" and an earlier record are asked on your own profile, not here.

## Deleting an account

`Delete my account` is the Account card's last row (`account-card.js`); it opens a screen of what goes and what stays, and one red button. Built 1 Jan 2027 (`20270101112000_account_deletion`, the `delete-account` edge function; tests 230 and 231).

- **Thirty days, and a sign-in cancels it.** *Why: † Claude's guess, not yet UV's: time to change your mind, and cancelling is just signing in, so there is no support queue.* A request needs a sign-in within the last 10 minutes (the token's `amr`; otherwise the button reads "Sign in again to delete"), signs out every device, and emails when it goes. During the 30 days nothing changes for anybody else. Any sign-in (password, Google, a link, a TV's QR) cancels it: a trigger on `auth.users.last_sign_in_at` (`private.tdc_account_deletion_cancel_on_sign_in`) closes the request, and the page says "Your account won't be deleted" once, as a pill and under the bell (`account_kept`).
- **Refused, with the reason and no red button,** in this order (`private.tdc_account_deletion_refusal`): the site owner's account; a venue's owner or admin ("Email admin@thediveclub.org to pass it on first"); the only director of an unfinished event ("Add another director first"); an order being made or ready ("Collect it first"); an online top-up under 48 hours old, which PayFast's notice could still land.
- **Day 30** is an hourly job at :23 (`tdc-account-deletions`, `private.tdc_delete_account`), each deletion in its own block: a failure is recorded on the request and tried again the next hour, and the rest go on. In one transaction: orders waiting or placed are cancelled and refunded, waiting cash top-ups cancelled, then each venue's credits closed with an "Account deleted" adjustment (`shop.md`); entries in tournaments not started Withdrawn, the fee kept; a place in a season not finished Withdrawn on its team, its frames kept (`leagues.md`); identifiers and verifications, roles, notifications and their switches, email preferences, the cart, devices, follows, connect, role and join requests, the CueScore link and not-the-same pairs deleted; the player row kept with its names, `deleted_at` set and no login, picture, nationality or short link; then the login, taking its sessions, push subscriptions, staff place and wallpapers.
- **The `delete-account` edge function** (`--no-verify-jwt`; the database sets it off after a request and after a deletion, and it is told nothing: it asks `tdc_account_deletion_work` what is waiting) sends the two emails (asked, done) through Resend and removes the picture files through the Storage API, since `storage.objects` refuses a delete in SQL. A failed send or removal is tried again; an email tried five times is given up.
- **What stays.** Every frame and match: they are the opponents' results too. A deleted player's profile reads "Deleted player" with its matches and nothing else, and they are in no search. Their **real name stays in match histories** (a scorecard, a match's page, a draw), as a walk-in's does, until the site owner presses **Remove the name** on their card in `/staff/players/` (asked first; `tdc_owner_remove_name`). That makes it "Deleted player" there too, and renames a singles team of one (never a team somebody named): "Deleted player (2)" beside another in a season.
- **Backups** keep what was deleted for 7 days at most.
- **The merge** refuses a deleted player ("That player's account was deleted, so the record can't be joined") and an account with an open request ("That account is being deleted. It can be joined once its owner signs in again"). A new sign-up with the same email starts clean.
- **Every table that names a player or a login** is handled by the merge, by this deletion, or both: test 231 lists them from the catalogue and fails on one named in neither.

## Who may run an event: anybody, three unfinished at once

- **What counts:** every tournament and league season you **made** that isn't finished or cancelled, and a league with no season yet. Being added to run one doesn't count.
- **No limit** for the `owner` of any venue. A venue's admins and staff have it.
- **Asked** when one is made, and when a finished or cancelled one is opened again by hand, then against its **maker's** three, unless an owner does it. A tournament that stops being finished by itself is not refused. A demo is never counted.
- The sentence is said as the New pop-up opens: "You have 3 events that are not finished, the most at once. Finish one to start another."
- **One place:** `private.tdc_event_limit_words(user, except, reopen)` gives the sentence or null, the number 3 a constant in it. `private.tdc_check_event_limit` raises it, under a lock a person, so two made at once can't both be the third. Pages read `TDC.eventLimit` (`tdc_event_limit()`).

## Venues

**An event has two kinds of venue, kept apart on purpose.**

| | Belongs to | Played at |
|---|---|---|
| Held in | `tbl_series.venue_id` for a league, taken by each season's `tbl_competitions.venue_id`; a tournament's own `tbl_competitions.venue_id` | `tbl_competition_venues`, and a fixture's `tbl_fixtures.venue_id` |
| Gives | That venue's staff run it | Nothing. It is also where players pay on the site (`payments.md`) |
| Who chooses | The venue's owner or admin. **No picker yet**: every event made on the site belongs to none | Whoever runs the event, from the venues they own or admin |
| Changes | Fixed when it is made | Any time |

- **`tbl_matches.venue_id` is a rights column.** A match copies what its event *belongs* to, and `private.tdc_can_edit_match` lets that venue's staff edit the card. Never write a played-at venue there, or a barman at a club hosting one night could change a league's scores.
- **Only a venue's owner or admin may list it as played at**, not a player, another venue's owner or its own staff. The site owner may list any. One place: `private.tdc_can_choose_venue`, asked by `private.tdc_check_venue_list`.
- **One already on the list may stay**, as may a venue since closed, so an old season still saves. Anybody running the event may take it off; then only its owner or admin can put it back.
- **The picker** (`scripts/venue-picker.js`, `TDCVenuePicker`): a search by name, area and city over the venues you may choose (`tdc_choosable_venues`), each added as a pill in order. With none it is off and says "You don't own or run a venue". A closed one keeps a pill, "A closed venue". Saved only when it changed (`tdc_set_league_season_venues`, `tdc_set_tournament_venues`: the whole list; empty clears it).
- **Played at is per season**, so a league moving club doesn't rewrite its old seasons. A new season starts from the last one's list, less any venue since closed.
- **A fixture may name its own** (`tdc_set_league_fixture`). `tdc_league_fixtures` returns its own, else the season's when the season has exactly one. At several, a blank fixture returns none rather than send a player to the wrong club.
- **A league that belongs to no venue** has nowhere for its fees to go (a travelling league: `STATUS.md` §5).

**Where a venue is shown.** Everything shows where an event is *played*, in the director's order, as `venues`: on the events lists, a profile's teams and matches. `tdc_tournament_venue_list(id)` and `tdc_match_venue_list(id)` answer for one (a match: its fixture's own, else the season's or tournament's list, else a social match's venue). Each carries `picture_path`, drawn beside the name by `TDC.venueMark`, `venueLink` and `venueTags` (`ui.md`, "A venue's picture"). With none, the row is left out.

**The venues:**

| Venue | Owner |
|---|---|
| The Dive Club (`the-dive-club`) | admin@thediveclub.org. UV's personal account is staff. The only one that sells credits |
| Billiard Café Rivonia; Billiard Café Randpark Ridge | Rick Schoenlank |
| Basil's Billiards Pool Lounge (`basils-billiards`, Paulshof, Sandton) | Basil Munsamy. Summer Singles belongs to it and is played there, the one league tied to a venue after it was made. Its hours are in; its tables not known |
| The Wanderers Club (`the-wanderers-club`, Illovo; 11 snooker tables) | None yet (`STATUS.md` VW1) |

**What a venue holds** (`tbl_venues`): name, description, address, area, city, `maps_url`, picture, `table_count` and a note, phone, WhatsApp, email, website, Instagram, Facebook, a note on the hours; `sells_credits` (by migration); slug, timezone, currency, active. Every link must start `https://`, which keeps a `javascript:` address off public pages. A phone number is digits and spaces, with a leading + or not. The limits: address 200 characters, area and city 100, About 500, a note 200. A venue not active shows only to its own staff.

**Hours** (`tbl_venue_hours`): a row each time the venue opens (day 1 is Monday). No row is closed. A closing time earlier than the opening one is the next morning. Two that start together, or one that opens and closes at the same time, are refused.

**Reading:** `tdc_venues()` and `tdc_venue(id)` are the only way in for somebody signed out.

**Editing:** `private.tdc_can_edit_venue` alone decides: the venue's owner or admin, or the site owner. Its name, slug, timezone, currency and active are not editable on the site; **new venues, and who works at one, come by migration**.

### A venue's page, changed in place

`/venues/?v=<id>` (`scripts/venue.js`, `parts/venue.js`, `venue.css`), open to anybody, because a tournament's public page links to it.

- **The banner:** the picture whole (no circle, no shadow, rounded corners), the name, area and city, and whether it is open: "Open now · until 02:00", "Closed · opens at 12:00", "opens tomorrow at", "opens Friday at". Worked out in the venue's own timezone. Green open, grey closed; with no hours, nothing said.
- **Follow** (private; `players.md`, "Follow"), then Maps, Call, WhatsApp (only a number with a leading +), Email, Website, Instagram, Facebook.
- **Who runs it:** the owner for everybody; admins and staff only to somebody signed in. "Nobody is listed yet." with none.
- **Under it:** About, the week's hours, the tables numbered, then its leagues and tournaments on the site's one event card: whatever belongs to it, is played at it or has a fixture there, and is visible to the public. Sanctioned first, then the newest.
- **A tap on the banner's empty space** opens Details, every fact in words.

**Whoever may edit it taps a part to change it** (`i_manage`), each card kept on Save:

| Tap | Changes |
|---|---|
| The names | Address, area, city, the Maps link |
| About | The lines about it, 500 characters |
| The picture | The shared picture screen, uploaded whole (`venue-pictures`, `<venue id>/<random>.webp`) |
| An icon | That number or link. Unset ones show faint, to them alone |
| A day | That day's hours on the hour bar: Closed, one stretch or two |
| A note | The line about the hours, or the tables |
| + after the tables, or the last table | One more or one less, at once; 200 at most |
| Payments | The venue's payment accounts, the site owner only (`payments.md`) |

- `tdc_update_venue` takes the whole form, so a blank clears: each card sends every detail with its own changed. `tdc_set_venue_hours` takes the whole week.
- **Hours before noon** (*Claude's*): a stretch belongs to the day it opens. The bar is a ring from noon to noon in half hours, so 10:00 to 02:00 is one stretch drawn at both ends.

### Affiliate Clubs

`/venues/` with no venue named, in the menu: every active venue, signed out too (`tdc_venues()`, one call). A banner each, outlined green open and grey closed: picture, name, area and city, address, open now, how many leagues and tournaments, tables and phone. The search filters by name, area and city as you type; "No club matches that."

**A club's pop-up** (`TDCVenue.pop`; the home page's clubs opened it, and nothing calls it since they were removed, 18 Dec): its picture, the same lines, its icons, a button to its page, and **its calendar**: the days its public events are played there, by state (`tdc_venue_calendar`: upcoming, running, finished, or other: not open yet, on a break, cancelled). A day is the club's own by its timezone. A match's date and place are its own, else its stage's, else the event's. A league with no night dated yet gives its planned nights.

**Your clubs** (`tdc_my_clubs`), read for the home page's clubs until they were removed (18 Dec), and called by nothing since: first, in the site's green: filled if you own it or are playing a match there now, outlined if you have played there or are in an event held there. The rest are under them, outlined grey. A home club, who you follow and working there don't count.

### The site owner runs every league, tournament and match

**`private.tdc_is_site_owner()`** is The Dive Club venue's owner: admin@thediveclub.org. UV's personal account, staff there, gets nothing.

- **May** run and change every event as its director, open a league's season, edit every scorecard, social ones too (though nobody scores in a tournament once it is Finished), correct a match whatever its referee entered, edit any venue and list any as played at, and **delete** any match that isn't sanctioned.
- **No role is written**: each permission helper has one clause for it (`tdc_competition_rank`, `tdc_league_season_rank`, `tdc_can_manage_league`, `tdc_can_edit_match`, `tdc_score_rank`, `tdc_can_delete_match`). So it is not listed under who runs an event.
- Its own "my leagues", "my tournaments" and profile menu hold every event on the site, as those list what you run. UV kept it.

### The owner's events

`/staff/events/` (`scripts/staff-events.js`, `tdc_owner_events()`), the site owner alone: every league and tournament, public or not. A row each: picture, name, venue, date, who made it with its directors in grey. Sanctioned first, then the newest; no date last. A league night's own tournament is not a row.

A row opens its card: Open event (everything else is edited on its own page), **Sanctioned**, Visible to public, the status, kept on Save; Delete, its name typed. Cancelling is not offered, because it gives payments back: that is on the event's own Status card.

`/staff/import/`, the site owner alone, brings an event in from CueScore: `docs/systems/tournaments.md`, "Imported from CueScore".

**Sanctioned** (`tbl_competitions.sanctioned`, `sanctioned_at`, `sanctioned_by`) is set only here, by `tdc_set_competition_sanctioned`, for the event, every match it has and its night tournaments. A match or night made later takes it by a trigger. A new season, or a recurring event's next, starts not sanctioned.

| | Sanctioned | Not |
|---|---|---|
| A sent scorecard | Only a director can send it back, or correct it | The player can take it back until it is answered |
| Delete a match | Nobody; the site owner turns Sanctioned off first | Its directors |
| Delete the event | Nobody | The site owner |
| Ranking points | Will count (nothing counts them yet) | Will not |
| Player statistics | Counted | Counted |

- **First, with a gold trophy**, wherever events are listed, finished or not. Every list orders by `sanctioned desc` itself, so a new one must too. The match page says Sanctioned.
- A tap on the trophy opens that table (`parts/sanctioned.js`, `ROWS`), with two rows more: who approved it (The Dive Club; nobody) and its match records (always kept; lost if the match is deleted): **a change to what sanctioned does changes its rows too.**
- **Deleting an event** (`tdc_delete_tournament`, `tdc_delete_league_season`) is refused while sanctioned, and once anybody has paid, or started to pay, on the site ("Cancel it instead"). Each match keeps its line in `tbl_deleted_matches`. A league goes with its last season, and its pictures and document with it.

### The owner's players

`/staff/players/` (`scripts/staff-players.js`), the site owner alone (UV, 20 Dec): a search, **Check these**, then **Everyone**, folded, a row each as the Events table (events, last played, who made a walk-in), by name so two records alike sit together. The search is the site's one (`tdc_search_players`); it opens Everyone with only those found.

- **Check these** (`tdc_owner_player_pairs`, `private.tdc_close_pairs`): a walk-in or guest with no account beside an account or another walk-in, a walk-in beside an account first. A pair is looked at only when every word of the shorter display name is in the other, as written or as it sounds; each name is then scored against the other with the search's own rule (`private.tdc_name_closeness`) and the lower kept, at 0.8 or more, so "Sam" is not every Sam (*Claude's*: 101 pairs on production, 20 Dec, catching Elvin and Alvin Naidoo and Macauley and Mcauley). Never two who have played each other, nor a pair set aside.
- **A pair's card**: both side by side. With an account: **Ask them** ("Is this you?", `tdc_ask_to_connect`, in the walk-in's latest tournament the account is not in; none, and it says so), **Link now** (asked first, naming both). Always **Not the same person** (`tdc_owner_not_same`, `tbl_player_not_same`): the pair never comes back, and a merge moves the pair to the kept record.
- **Dropping one onto another** (UV: drag only, no Join on a card): a walk-in held and dropped on another walk-in joins them (`tdc_owner_join_walk_ins`), the one dropped onto kept with its own name, type and picture, the names and nationality it lacked taken from the other; dropped on an account it is Link now. Asked first, naming both. The merge does the moving and refuses what it always refuses; an ask waiting about either is kept, about the one kept.

## The staff page

`/staff/` (`scripts/staff-hub.js`, `parts/person.js`): **scan or search, both landing on the person's card**. With several venues, a picker says where you are working. Roles are in `tbl_venue_staff`: `owner`, `admin`, `staff`.

- **Search** by name; under the results, **Add "typed" as a walk-in**.
- **Scan** a player's link or short link to open their card; any other link goes where it always goes.

| On the card | Does | Who |
|---|---|---|
| Verify ID | The number typed from the document. Not your own | Any staff |
| Add or remove credits | How many, and a reason of 3 characters or more. Never below zero, never your own | Owner, admin. Staff see the balance |
| Redeem a code | A printed code, onto this player's balance | Any staff but whoever made the code |
| Link to an account | Above, "Walk-ins, guests and the merge" | Owner, admin |
| Their orders | Their open orders here. Collected and cancelled ones aren't listed: no staff read of them exists | Any staff |
| New walk-in | Walk-in or guest (and whose), names, a document, phone, email | Any staff |

| Tile | Who |
|---|---|
| Orders, Top-ups | Any staff |
| Redeem Codes, Verifications (rows, Active only; revoke with a reason), Shop, Credit prices | Owner, admin |
| Project Board (`project-board.md`), Points (`points.md`) | Owner |
| Events, Players, Import from CueScore (`tournaments.md`), Titles, Coaches and officials (`players.md`) | The site owner |

**Redeem codes** (`/staff/?codes`): credits each, how many (200 at a time), a note, days to expiry (left empty, never); shown once, to print. A code works once, at the venue that made it, for 1 to 100,000 credits. Stored hashed, because whoever holds one gets the credits, so **nobody can list them or read one again**: an unused one is voided by typing it (`tdc_generate_redeem_codes`, `tdc_void_redeem_code`). **Only owners and admins make and void them, and nobody redeems one they made**, nor has it put on their account (UV, 15 Dec): a code adds credits as adding them by hand does, so it has the same two guards.

Addresses: `/staff/?p=<player id>`, `/staff/?walk-in`, `/staff/?codes`. The old pages for each tool forward here. After every write the person is read again.

## The QR scanner

`TDCScan.open()` (`scripts/qr-scan.js`, on every page), from the menu's **Scan a code**, signed in or not, and beside Find on Orders and Top-ups.

**Why inside the app:** an iPhone's own camera opens a link in Safari, which has its own sign-in apart from the installed app.

| Reads | Then |
|---|---|
| A link to this site | A short buzz, and it opens here: `?code=` a top-up, `?order=` an order, a short link its page |
| Anything else | "That QR isn't a Dive Club link.", once per code; it keeps scanning |
| No camera, or refused | Why, and what to do, in the sheet, which stays open |

- The phone's own reader (`BarcodeDetector`) where there is one, else ZXing (`/scripts/vendor/zxing.js`), loaded on the first scan.
- **The camera is never left on**: closing, a link opening or the app going to the background stops it.
- An iPhone may ask for the camera again each time the installed app is reopened. That is Apple's.

## Buying credits

In `shop.md`, "Buying credits": the Add credits card, paying at the club, pricing, the ledger and its history.

## The shop: products and the cart

In `shop.md`, under the same heading, with **A product's 3D model** and **The cards move** (the helpers every pop-up card opens, closes and turns with).

## The shop: checkout and orders

In `shop.md`, under the same heading.

## The shop: the staff queue and hand-over

In `shop.md`, under the same heading.

## The shop: receipt emails

In `shop.md`, under the same heading.

## Getting the app

**UV's rules:** phones only; never inside the installed app; a message pill on the **home page only**, at every visit, until its Not now hides it for that visit; "Get the app" always in the menu; no pop-up.

| Where | What the site does | Left to the person |
|---|---|---|
| Android: Chrome, Samsung Internet, Edge | Holds the browser's own offer, so its banner never shows; **Install** opens the phone's dialog | One tap |
| iPhone, Safari | No site can install itself: `/install/` shows the steps | Share, Add to Home Screen, Add |
| iPhone, Chrome, Edge or Firefox | **Only Safari installs the app on an iPhone.** From another browser the icon opens the website there. `/install/` says so, with Copy the link, and tells anyone who already did to delete that icon and add it again from Safari | Open Safari, then the steps |
| Inside Instagram, Facebook, TikTok… | Nothing can be installed. Android: Open in Chrome. iPhone: the app's menu steps and Copy the link | Open the browser, then the steps |
| The installed app | A welcome, once | Sign in again (an iPhone's app keeps its own sign-in); turn notifications on |

- **The welcome**, signed in: "Turn on notifications to hear about your matches. You can change them any time in your account." **Turn on asks the phone in that tap.** Refused, it says only the phone's settings can undo that. It ends with Not now, notifications on, or a refusal.
- **An iPhone sends a website's notifications only to the installed app**, so in a browser the Account card's button reads "Get the app first".
- **`scripts/device.js`** (`TDCDevice`, in the `<head>` so it hears Android's offer however early) names the device, the browser and whether this is the app: `kind` is `installed`, `in-app`, `ios-safari`, `ios-other`, `android` or `desktop`. An iPad says it is a Mac, so a Mac with a touch screen counts as `ios`. **Only for choosing steps, never to refuse anybody anything.**
- **The record:** once a day a person, device, browser and app-or-not, `tdc_record_device` writes `tbl_player_devices`, for the points to count one day. Signed-out visitors are not recorded. A new browser name in `device.js` must be added to the function and the table's check too.
- The pill and the menu row are in `nav.js`, "Getting the app".

## The install tutorial

`/install/` (`scripts/install.js`, `install.css`): how to put the app on a home screen, shown rather than told. One section per kind of device, chosen by `TDCDevice.kind` or `?for=<kind>`; "Not your phone?" lists the others. Safari on an iPhone is drawn and moves; the rest are written steps until UV's screenshots are drawn.

- **Full and Compact**, a pill beside Play. Compact is for following along on the phone itself: a small screen and the live step, held under the bar above Safari's half-open Share sheet. The choice is kept on the device.
- A tap on a step jumps to it. With less motion it waits for Play.
- **The drawing** (`_includes/install/safari.svg`) is redrawn from iOS 26 screenshots in the iPhone's own 390 × 844 points. It uses the site's own icon and logo files, so a new one arrives by itself. **When the home page changes, redraw its block, `#ins-tdc-home`.**
- **It follows the theme.** Its colours are tokens in `install.css` (`--ios-*`, `--ins-*`), written as inline styles, never `fill="var(…)"` attributes, which not every browser reads. The home-screen icon stays dark in both, as on a phone.
- **The animation** is numbers keyed in time; `render(t)` draws any moment. The finger's points are coordinates in the drawing: move a button and move its point too.
- `?t=<seconds>` and `?mode=compact` hold a moment, for checking.

## Short links

`https://thediveclub.org/<code>` is a shortcut to an existing page, for a league, a tournament, a match, a player or a wallpaper. The address bar ends on the long address.

| Code | What it opens | Who sets it |
|---|---|---|
| `T-BC26` | The tournament's page; the page decides who may see what | Automatic; whoever runs it may change the part after `T-` |
| `T-BC26-7`, `L-BCDAM-14` | Match 7 of it; match 14 of the league | Automatic |
| `L-BCDAM` | The league's newest season | Automatic; whoever runs it may change the part after `L-` |
| `4821` | A social match | Automatic, in order from 1000 (*Claude's*) |
| `Yuvan-Naidoo`, then `Yuvan-Naidoo-2` | A player's profile. A signed-out visitor is asked to sign in first, found or not, so nobody can test names to learn who belongs to the club | Built from their first name and surname |
| `W-…` | A wallpaper | Automatic, never changes |

- **A code never grants access.** A match and a player ask for a sign-in; a tournament or league does unless it is visible to the public.
- **A chosen code is 2 to 8 letters and numbers**, capitals as you type, and can't be one of a short list of the worst words (*Claude's*). The site adds the dashes. Capitals don't matter in an address.
- **An automatic one** is 5 characters, no vowels and no look-alikes (0, O, 1, I, L), so it can't spell a word (*Claude's*).
- **A change is live at once and the old code is free for anybody**, its match links dead too. The field says Too short, Taken, or that it isn't allowed.
- A match's number belongs to its fixture, so a rematch keeps it, and is never reused, even after a redraw.

**A player's:** the first to register has the plain name; the next gets `-2`. Accents come off and apostrophes close up (`Jose-OBrien`). Change your name and the link changes; the old one is free. **No first name or surname, no link**: Share gives the long address, and your own page says why. Only somebody with an account has one. A first name reading `T-` or `L-`, or either name under two letters, gets none.

**Changed** on the event's page: a tap on the code under the QR on its banner. **Shared** by the Share button on an event's QR card, the match page, a night's scorecard and a profile, by anybody who can open the page.

**When a code goes nowhere**, the 404 page says why and never falls back to the home page: Page not found, Link not found, Match not found, Player not found, No season yet, You are offline.

**How:**

- GitHub Pages sends `404.html` for any unknown address; its `short-link.js` calls `tdc_resolve_short_code` and replaces the page. Every address on it must start at the root, as it is served at any depth.
- **The path is built only in the database, from an id**, so a code can't lead off the site. Reasons never name the event.
- Held without the prefix: `short_code` and `short_code_by` (who changed it last, shown to whoever runs it) on `tbl_competitions` and `tbl_series`; `match_number` on the fixtures, given by a trigger as the match is tied to it; `short_number` on `tbl_matches`; a player's whole link on `tbl_players`, made by a trigger (`private.tdc_player_short_code_on_save`) as a name is saved.
- `tdc_short_link(kind, id)` gives the code to show; `tdc_short_code_status` says whether one is free; `tdc_set_short_code` sets it (`private.tdc_can_run_tournament`, `private.tdc_can_manage_league`). Kinds: `tournament`, `season`, `match`, `player`.
- **`TDC.shareButton` reads the link before the tap**, because a phone opens its share sheet only from inside the tap itself.
- **A WhatsApp preview can't know the event**, as WhatsApp runs no script: every code previews as "A shared link". For one link, a real page at its address carries its own, its picture named in its front matter (`ogImage`): `src/L-BC8MTL.html`, for 8-Ball Mainstream. **If that league's code changes, delete the page.**

## Demo mode

**On an event's page and the scorecards opened from it, everything works and nothing is kept** (what it is for and its guide: `docs/design/home-cue-sports.md` §5). Of something made up, from a New pop-up, signed in or not; or of a real event, by the switch on its Status card, for whoever runs it.

**It runs in the phone**, so a tap takes hundredths of a second and the rules are still written once, in the migrations.

- **The database** is PGlite, PostgreSQL built for the browser (0.3, not newer: it is PostgreSQL 17, as production is), with the site's tables and functions and nobody's rows (`resources/demo/site.txt`). About 5 MB the first time, then kept.
- **After a new migration: `npx supabase db reset`, then `npm run demo`.** `npm run check` fails until it is done. A migration that uses something new of Supabase's needs it added to `tools/demo-db/supabase.sql`.
- `scripts/demo-db.js` starts it; `scripts/demo.js` sends it every call the page makes. The acts are kept in the tab, and the next page runs them again with the same ids.
- **The demo's own functions are in `tools/demo-db/demo.sql` alone.** The site's database has only `tdc_demo_copy`, `private.tdc_new_id` and `private.tdc_in_demo`.

**What the person meets:**

- **Made up:** you (signed out, a player called You), made-up people, and anybody real you choose: name and picture are copied in and nothing is sent to them. The player search asks the site too, with a connection and a sign-in; signed out it finds the made-up ones and says so.
- **A real event:** its rows are read once and kept in the phone (`TDCDemo.start`). Only what its pages show already leaves the database: nobody else's account, credits or payment keys.
- **Pretended:** a picture or a document stays in this browser. Pay marks an entry paid at once; no money moves. *Claude's:* in a made-up event any venue may be chosen, at R1 a credit.
- **Its pages:** the event, its TV page, the scorecard, a made-up person's profile. A real person's profile is the real one; Back goes on with the demo. Codes and Share lead to the home page, the shared pictures marked Demo.
- **End the demo and a reload** go home, or to the real event; so does the address of anything made in a demo. Opening another real event or match ends it, and the pill says so (*Claude's*). Deleting a made-up match ends it; deleting one of a real event goes back to the event.
- **Off:** whatever is not about an event or a match: credits, payments, the shop, sign-in, devices, messages, the staff's work (`private.tdc_demo_off`). No message reaches anybody's phone.
- **Still the site's own answer:** a real player's profile and rating, a club, the nights before (`BEYOND`). So a result in a demo doesn't move a rating, and a standings column counting leagues played counts this league alone.

**When you add something:**

| New | Do |
|---|---|
| A table's id, or a function that makes one | `private.tdc_new_id()`, so a draw run again is the same draw (test 187) |
| A table or column that is part of an event | `private.tdc_demo_copy_tables`; a private one, `tdc_demo_copy_hides` (test 192) |
| A writing function not about an event or match | `private.tdc_demo_off` |
| A page reading a table inside another (`select('…, tbl_x(…)')`) | The link named in `BY` or `OF` in `demo.js`; the page says so if it is missing |

**A link an AI wrote** (`ai-import.md` holds the plan). `/ai#event…` is a scoresheet on one line, its form given on `/ai`: `round1=`, `round2=` and on, each match as printed (`Di 4-1 Eve`; `Ben - Cy` not played; `?` not known; `W-L` with no score), and `third=`. `scripts/ai-link.js` reads it, `tdc_demo_import` makes it, and it opens as a demo, signed in or not. Single elimination only.

- **Names join the rounds.** Whoever is printed again in the next round won the match before it. Somebody who comes in at round 2 had a bye. Rounds not printed yet are added. A match whose winner is printed nowhere takes the place left for it, in the sheet's order.
- **What is odd or left out is never refused; it is seen in the draw.** Somebody in a later round from no match is drawn against "?" in the round before. A match that can't be read keeps its words. A match still to be played that is printed again in the next round is the same match. A game, race or date that isn't one is left out. Nobody wins a match whose other player isn't known. A place holds who the sheet prints there, even where the match before says otherwise, and the event's page says so.
- Players are walk-ins by the names printed (one name, one person); each score is the director's; with no score, a player printed in the next round won by decision. With no race on the sheet, it is the most anybody won (*Claude's*).
- Refused, in words: a link with no knockout in it.

## Wallpapers

**The home page's table as a wallpaper for a TV, with your pictures looping in the middle and your colours.** Made on `/sandbox/wallpaper/edit/`, signed in; opened on the TV by its short link, `thediveclub.org/W-<code>`, signed out, because signing in on a TV is hard. Moving it to the main site is not done; then the path `tdc_resolve_short_code` gives changes, in a new migration.

**Yours** (one an account):

| Setting | Choices |
|---|---|
| Pictures | Up to 8, in order. Each: whole in the middle, filling the middle, or filling the cloth. With none, the full logo |
| Changing | Fade, slide, zoom or cut; each shown 3 to 300 s (10 to start) |
| Colours | Cloth, markings, lines, white ball; or the club's |
| Your link | The code, made at the first save, never changes |

- Everything shows in the preview at once and is kept on **Save**. The preview is the real wallpaper, both drawn by `scripts/wallpaper-show.js` (`TDCWallpaper.create`).
- **On the TV** the bar hides after 4 s (*Claude's*) and comes back on any move, tap or key. The site icon stays, a little down on the cloth. **It reads the wallpaper when it opens**, so a later change shows once it is opened again.
- Pictures are shrunk to 1920px at high quality, for TVs. Less motion: no changes between them.

| Part | What |
|---|---|
| `tbl_wallpapers` | One row an account (`user_id`, so nothing for the merge). No grants |
| `tdc_save_wallpaper(settings)` | The whole set; refuses a picture not in your own folder; gives back `removed`, the files for the page to delete |
| `tdc_my_wallpaper()`, `tdc_wallpaper(id)` | Yours; anybody's, for the TV |
| `wallpaper-pictures` | Public, `<user id>/<random>.webp`, your own folder only |

- **The layers**, all the same box so the cloth's measurements place the pictures: `.wp-pics`, then the table (`pool-table.js`), then the balls. Colours are the site's tokens set on `.wp`, so they reach the table and nothing else; the table reads them again on `tdc-hero-colours`.
- **The shadows follow the light at every step here** (`data-light-ms="0"`), or they flicker on a TV.
