# Notifications

What the site tells people: the list under the bell, the push on the phone, and who gets which message. Emails are `foundations.md` (accounts) and `shop.md` (orders).

## What's true now

- **A record first, a push second.** A push is handed to Apple or Google and forgotten, and most people never turn them on. So each notification is a row the player can come back to, and a push goes on top where they allowed it.
- **The bell** is at the top of the menu, signed in only. A dot on it and on the menu button says something is waiting. Opening it marks everything seen. Seen ones go after 30 days; unseen ones stay.
- **An account is needed.** A walk-in or guest is told nothing.
- **You are never told what you did yourself.** One exception: whoever cancels a tournament is told what went back to players.
- **Five switches** on the Account card, all on to start: Matches, Tournaments, Leagues, Account and admin, Shop. A switch stops the push, never the record.
- **Pushes are per device**, turned on there. On an iPhone only the installed app gets them.
- **Scorecard messages are pushes only** (`notify-card`): sent, agreed, disputed, sent back, the match's time, the match deleted. They leave nothing under the bell, and the Matches switch doesn't stop them.
- **Everything else is written by the database** through `private.tdc_notify`, in fixed words, so nobody can send their own message.
- **Pushes go out when any page asks** (`TDC.flushPushes()`): on every page load and after most writes. One over an hour old is never sent.

## What is sent

`private.tdc_notify` is the only writer, because a function taking any text to any person is a spam machine. A pair or team means each of its players. `private.tdc_notify_collapsing` refreshes an unseen one of the same kind about the same match or tournament, so five corrected frames make one notice; once seen, the next change makes a new one.

**Matches** (switch `match`)

| Kind | When | Who |
|---|---|---|
| `match_added` "You are in a match" | Who plays was changed before the first frame | Anyone newly in it, once (`tdc_set_match_sides`) |
| `result_published` "Result published" | A director approves a card | Both sides, the score from their own side (`tdc_approve_card`). Where sending publishes, `notify-card` says it |
| `frame_changed` "Your scorecard was changed" | A frame is changed by somebody **not playing in the match**. Not in a team match | The players; collapses |

**Tournaments** (`tournament`)

| Kind | When | Who |
|---|---|---|
| `entered` "You have been entered in X", or "You are playing as …" | A director adds them, or adds them to a side | Them. Entering yourself says nothing |
| `confirmed` "You are confirmed for X" | Their place becomes confirmed, by a director (added straight to Confirmed, this instead of `entered`) or by their online payment landing. Not when they confirm themselves or pay from their balance | Them; for a payment, whoever paid |
| `match_ready` "Your match is ready" | The match is made, by hand or by itself: both go through `tdc_create_fixture_match` | Its players. Sent only while the tournament is Running; held ones go as it starts (`private.tdc_tell_held_matches`) |
| `lineup_locked` "X have put their lineup in" | The other side locked its lineup. A league's team match sends it as `league` | The captains of the side still to lock: "Lock yours to see it and start the match." In a league, "start the night" |
| `connect_ask` "Were you "X" in Y?" | A director asks whether a walk-in is them (`tournaments.md`) | The player |
| `connect_accepted`, `connect_declined` | They answer | The director who asked |
| Refunds and fees | "Refunds", below | |
| Cancelled, back on | "A tournament cancelled, and back on", below | |

**Leagues** (`league`; `leagues.md`)

| Kind | When | Who |
|---|---|---|
| `league_entry_added` "You have been added to X" | A director or captain adds them to a season, or a director lets them in from Name Down ("You are in X") | Them, asked to confirm they are playing. Letting in says nothing where Paid confirms |
| `team_join_request` | A player asks to join a team. Once a request | Every active captain; opens the season's Players tab |
| `team_join_taken` "You are on X" | A team they asked took them, by the captain or the director | Them. Not somebody put on a team they never asked |

**Shop** (`shop`; `shop.md`), all from `private.tdc_notify_order`

| Kind | When |
|---|---|
| `order_ready` "B27 is ready to collect" | Each time staff mark it Ready |
| `order_cancelled` "B27 was cancelled by the club" | Staff cancelled it; says whether credits came back |
| `order_uncollected` "B27 wasn't collected in time" | The nightly job cancelled it |

The Shop switch never stops a receipt email; those have their own.

**Account and admin** (`admin`)

| Kind | When | Who |
|---|---|---|
| `role_asked` | A player asks to be listed as a coach or official (`players.md`) | The site owner |
| `role_approved`, `role_declined` | The answer; declined too when an approval is taken away ("You are no longer approved as …") | The player |
| `payment_…` | Something is wrong with an online payment (`payments.md`) | The site owner |

### Refunds

All `tournament`, linked to the tournament's page. **Of a pair or team one person is told**: of a refund, whoever made the latest payment, who gets it all; of a raised fee, the first who paid (`payments.md`, "Refunds").

| Kind | When | Says |
|---|---|---|
| `entry_refunded`, `buy_in_refunded` | An entry or buy-in paid on the site went back to credits: refunded, the tournament cancelled, or the fee lowered (the part over) | "50 credits back for X", why, and at which venue. From `private.tdc_refund_site_payment`, the one refunder |
| `entry_fee_raised`, `buy_in_fee_raised` | The fee went up after they paid on the site | "10 more credits for X. The entry fee was raised to 30 credits, and you paid 20. Pay the rest on its page." Not to one who withdrew, or whose rest is marked paid by hand |

### A tournament cancelled, and back on

Written by triggers on `tbl_competitions`, so they go out whoever changes the status.

- **`tournament_cancelled`** "X cancelled", once each, after the refunds (`private.tdc_competition_cancelled_refunds`):
  - Everyone on its Co-ordinators card, **whoever pressed it too**: "1 payment, 50 credits, back to players", or "Nothing was paid on the site, so nothing goes back."
  - Everyone else on its list, interested or confirmed: "You were on its list." A refunded player has the refund's notice instead.
- **`tournament_back_on`** "X is back on", whenever it leaves Cancelled, except to Finished (`private.tdc_competition_uncancelled`): everyone on the list but whoever pressed it. One whose payment went back, and who can pay now, is told they can pay again on its page.

## Scorecard pushes: `notify-card`

Sent by the match page as it happens (`matches.md`, "Telling the other player"). It goes to the other side; a new or deleted match to your partner too; and to everybody playing when whoever does it isn't. A director or referee is never told. **Nothing is kept under the bell.**

| Kind | Title |
|---|---|
| `opponent_added` | You are in a match. For one made with them in it |
| `time_set` | Match time set, or cleared. Told to everybody, whoever set it included |
| `submitted` | Scorecard to check; or Match finished, where nobody has to agree |
| `agreed`, `disputed` | Scorecard agreed; Scorecard disputed, with the reason |
| `reopened` | Scorecard reopened |
| `deleted` | Match deleted |

- The caller must be in the match, have made it, referee it or have deleted it. A co-director who is none of these is refused, and nobody is told. They name only the match and the kind; the function writes the words.
- A saved team's match in a league or tournament sends none.
- Deploy: `npx supabase functions deploy notify-card --use-api`.

## The record

- **`tbl_notifications`:** `title` and `body` are written as it happens and never worked out later, so renaming a tournament doesn't change what somebody was told. `created_at` is `clock_timestamp()`, as several are written in one transaction and need an order.
- **`link` must be a path on this site** (a check constraint), because it becomes a link somebody taps.
- **`tbl_notification_prefs`:** a switch a category. **No row means on**, so a new category starts on for everybody. Adding one: the check constraints on both tables, `tdc_set_notification_pref`, `tdc_notification_prefs`, and its label in `account-card.js`.

## Sending the push

**A sweep, not a trigger.** The rows are written inside database functions, so the page that caused them can't know who was told. `pushed_at` is the queue.

- **`TDC.flushPushes()`** asks `tdc_pushes_waiting` and, if any, sets off the edge function `notify-push`. `nav.js` calls it on every load and return to a page; the tournament page, league card, match page, team match, profile and staff Orders call it after a write, to be quick. **Never waited for and never shown**: a missed sweep costs the push only. It also sweeps the receipt emails and late payments (`payments.md`, "The late check").
- **`tdc_claim_pushes`** hands out rows and marks them in one statement (`for update skip locked`), so two sweeps never send one twice. It retires unsent a muted category, somebody with no device, and anything over an hour old. It is in `public`, not `private`, because the edge function can reach only `public`; only the service role may call it.
- **`notify-push` is told nothing**: the caller can't name a person or a message. Being signed in is the whole permission. The payments function may call it with the service key, so the site owner hears at once.
- Clocks run in the database (`pg_cron`): a nightly one for uncollected orders and one for unused sign-ins, and an hourly one, `tdc-pro-feed` (at :07), for the pro events' feed. None is for pushes.
- Deploy: push the migrations first, then `npx supabase functions deploy notify-push --use-api`.

## Turning it on

- **"What buzzes your phone"**, on the Account card's Notifications screen: turn on for this device, Send a test, and the switches. The installed app also asks once, in its welcome (`foundations.md`, "Getting the app").
- `TDCPush.subscribe()` (`scripts/push-core.js`) keeps the device in `tbl_push_subscriptions`. A dead one is removed when a push to it fails.
- **The test** is the edge function `send-test-notification`: to your own devices, signed in, only from thediveclub.org and localhost:8080, short texts and same-site links. Deploy: `npx supabase functions deploy send-test-notification --use-api`.
- The secrets `VAPID_SUBJECT`, `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` are in Supabase, never in the repo.

## The tray

In the menu, not on the bar (`_includes/nav.html`, `nav.css`, `scripts/nav.js`). The bell's row unfolds the list under it, the newest 50, Clear all at its foot; shutting the menu folds it.

- **The pip is a dot, not a count**: a count would mean reading the list on every page.
- **Opening loads the list, then marks it seen**, so what is new still looks new this time.
- Clear one with its cross, or Clear all, which asks first.
- Old ones are pruned as the tray opens (`tdc_mark_notifications_seen`), so there is no job to forget.
- The rest: `tdc_my_notifications`, `tdc_unseen_notification_count`, `tdc_clear_notification`, `tdc_clear_all_notifications`.
