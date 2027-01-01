# The shop and credits

Buying and spending a venue's credits, the shop, its cart and orders, the staff's queue, the receipt emails. Online payments are `payments.md`.

## What's true now

- **Credits belong to a venue** and are spent there. The Dive Club is the only one that sells them: R1 a credit, 10 to 1,000 in tens, no discounts set. Its owner or admin changes the price on the card itself.
- **The ledger only grows.** A balance is the sum of its rows; a mistake is put right with another row. Guests hold no credits.
- **Buying:** the Add credits card opens over any page. Pay online, or at the club: a 4-character code and QR that last 24 hours. Any staff member takes the money and confirms it, Cash or Card, but never their own. Only then do the credits land.
- **The price is frozen** on a request and on an order, so a later change alters neither.
- **Printed redeem codes** and an owner's or admin's adjustment, with a reason, add credits too. Both are for owners and admins, and never to themselves: nobody redeems a code they made.
- **The shop is open to anybody; buying needs an account.** Prices are in whole credits with the rand beside them. Restricted products never appear.
- **The shop is changed on the shop**, by the venue's owner or admin. A product is switched off, never deleted. No stock is counted.
- **The cart is the checkout**, kept on the account. Pay with credits, taken as the order is placed, or at the club, on collection. Short of credits, Pay R… tops up the rest online. No ID is needed.
- **An order** gets a number for the day (B27, a Tuesday's 27th) and goes Placed, Preparing, Ready, Collected. The player may cancel until staff start it; staff may cancel any open one. Credits paid come straight back.
- **Staff work from `/staff/orders/`**, which asks every 5 s, flashes and chimes. Nobody hands over or cancels their own order.
- **At 04:00 every night uncollected orders are cancelled**: café from an earlier day, merch past 30 days. Credits come back and the player is told.
- **Receipt emails**, five kinds, a switch each, only to a confirmed address. They are queued by the database and sent by a sweep any page sets going.
- **The QR codes are links to staff pages**, so staff may scan with the phone's own camera or the site's Scan.

**What held while it was built, and still does:** few taps, and never off the page you are on; simple words; buying credits and buying things are separate; everything belongs to a venue, so other clubs can use it; **never assume a price, tier, limit or rule: ask UV.**

## Buying credits

Credits belong to a venue (`tbl_venues.sells_credits`: The Dive Club only). A player's balance is the sum of their rows in **`tbl_credit_ledger`**, which only grows: a mistake is put right with another row, never undone. Guests hold none. The player and any staff of that venue may read their rows; nobody else.

**Three ways in:** a top-up paid online (`payments.md`) or at the club; a printed redeem code (`foundations.md`, "The staff page"); an owner or admin adding by hand with a reason, which **the player reads in their history**. **Ways out:** shop orders and event fees (`payments.md`); both come back as their own row when refunded.

**Paying at the club:** the player asks for credits and gets a 4-character code and a QR. Staff find the request, take the money and confirm it, Cash or Card. **Only then do the credits land.** Until then the request adds nothing to any balance.

- **Discounts are money off**: 250 credits at 10% cost R225. None are set.
- **The price is frozen on the request**, so a later change never alters one waiting.
- **One code at a time**: asking again cancels the older one. It lasts **24 hours**. One paid online is never cancelled, as money may still arrive.
- **Any staff may confirm**, but not their own. A wrong one is put right by an owner's adjustment.
- **The code is kept as it is**, unlike a redeem code, because it only says which request. The risk is staff typing the wrong one, so they see the person's name and picture first.

**The Add credits card** (`scripts/credits-card.js`, `TDCCredits.open({ venueId, topUp })`, on every page), opened from the balance in the profile menu, the Account card and the checkout:

1. **Amount:** a number and a slider kept in step, starting at 100 (*Claude's*), discount steps as ticks that light once passed. Off the slider, Checkout is off and the line says the range.
2. **Checkout:** the credits, % off and total, your name, "Receipt to ann@…" while that email is on, then the ways: **Apple Pay and more**, first and chosen on every device; **Card or Instant EFT**; **Pay at the club**. Where the venue takes no payments online the first two are greyed, "Coming soon", and under the least amount "R 5 or more"; Pay at the club is then chosen. They say "Testing" while the account is in Testing.
3. **The code:** what to pay, the QR, the code, Waiting for payment, until when. It asks every 4 s and turns to "Credits added · Paid". Expired or cancelled offers New amount.

**The Account card's Credits and orders:** the balance a venue; a request waiting (a tap reopens it); your orders; Add credits; then **History**, every credit in and out, newest first, 20 at a time: "+250 · Paid at the club, cash · 7K4Q", "+20 · Added by staff: *reason*", "−35 · Order B2", and event fees and refunds. Only what landed. A kind of entry with no words yet says so as an error.

**Pricing**, a button under the amount, for the venue's owner or admin: rand per credit, the discount steps dragged along the slider each with its percent, then fewest, most and the step. The database refuses, in words, a step that doesn't fit the range, discounts that don't rise, or one outside 1% to 90%; a price must be 1 cent to R1,000 a credit, an amount 1 to 100,000. One Save (`tdc_set_credit_prices`). Today: R1 a credit, 10 to 1,000 in tens.

**`/staff/top-ups/`** (any staff; `scripts/staff-top-ups.js`): type a code or Scan, and the waiting list, oldest first. A row opens the request: the person, credits, what to pay, the code; choose **Cash** or **Card**, then Confirm payment. One already paid, expired, cancelled or paid online opens too and says so.

| Part | What |
|---|---|
| `tbl_credit_prices` | A venue's price, range and discount steps |
| `tbl_credit_top_ups` | The request: `waiting`, `paid` or `cancelled`. Expired is worked out, never stored. Changed only by the functions (guard trigger, `tdc.top_up_write`), never deleted, no direct reads |
| The ledger's `top_up_id` | A unique link to its request, so the database refuses a second landing |

| Function | Who | Does |
|---|---|---|
| `tdc_credit_prices(venue)`, `tdc_start_top_up(venue, credits)` | Signed in | The price; a new request |
| `tdc_my_top_ups`, `tdc_cancel_my_top_up` | Signed in | Your last 10; cancels one waiting at the club |
| `tdc_my_credit_history(venue, before)` | Signed in | Your rows, 20 at a time, from the last row's id |
| `tdc_staff_top_ups`, `tdc_staff_find_top_up`, `tdc_staff_confirm_top_up` | Any staff | Waiting ones; one by its code in any state; take payment |
| `tdc_staff_adjust_credits` | Owner, admin | By hand: at most 100,000 at a time, a reason, never their own, never below zero; an idempotency key |
| `tdc_redeem_code` | The player, or any staff for them; never whoever made the code, nor onto their account | A printed code |

- **`private.tdc_land_top_up` is the one lander**, for staff and PayFast alike.
- `tdc:credits-changed` is fired when a request is made and when it lands; `tdc:prices-changed` when the price changes.
- **The QR** (`TDCCredits.qrSvg`; `qrcode-generator`, loaded when first needed) is round dots with the site icon in the middle, always dark on light, as some cameras can't read the other way. The icon is an `<img>` laid over it: drawn inside the SVG, iPhones put a pale box round it. It holds a link to the staff page.
- **The code is made at error level H**, because the icon covers about 14% of it and a lower level recovers barely that.

## The shop: products and the cart

`/shop/` (`scripts/shop.js`, `shop.css`), open to anybody. Buying needs an account. **Priced in whole credits**, shown as "30 credits · R30".

- **The page is a card a category**: the first picture in it, or its letter; "6 items · from 30 credits"; how many are in your cart. A card opens the product sheet: its products as rows, each opening its own card with the picture large, the price, "Made at the bar" or "Collect within 30 days", − n + and **Add to cart**. A category of one goes straight to it. To group things (chalk), make a category for them.
- **The cart is on the account**, the same on every device, 1 to 99 of each. A bar at the foot follows ("3 items · 140 credits"). A product switched off since shows "No longer available", and is left out of the total.
- Your balance shows in the checkout only. **Restricted products never appear on the site.** Studio services and Art are off it for now.

**Changed on the shop itself** by the venue's owner or admin, who see every category, empty ones too: add one, drag it into order, rename it, delete it once empty (a switched-off product still counts: move it first); add a product, change its name, price, category and how it is collected, its picture, and **In the shop**, a switch. No stock is counted (not built: `STATUS.md` P5), so a product is switched off when it runs out. **A product is never deleted**, so an old order can always name what it sold.

| Part | What |
|---|---|
| `tbl_shop_categories`, `tbl_shop_products` | Categories in `sort_order`, names unique per venue; products with `collect` (`bar`, `collect`) and `active`. A trigger keeps a product in its own venue's category |
| `tbl_shop_cart_items` | The cart |
| `product-pictures` | `<product id>/<random>.webp`. Its rules ask `private.tdc_can_manage_product_folder`, security definer: a rule reading `tbl_shop_products` itself made every upload to every bucket fail |
| `tdc_shop(venue)` | Anybody: what is on sale. Null means the venue with a shop |
| `tdc_staff_shop`, `tdc_save_shop_category`, `tdc_set_shop_category_order`, `tdc_delete_shop_category`, `tdc_save_shop_product`, `tdc_set_shop_product_active`, `tdc_set_shop_product_picture` | Owner, admin (`private.tdc_can_manage_shop`) |
| `tdc_my_cart(venue)`, `tdc_set_cart_qty(product, qty)` | Your cart; 0 takes a line out |

**A product's 3D model.** Shown on its card in place of the large picture. Only Taom Chalk has one, linked by product id in `MODELS` in `shop.js` (an owner uploading one: `BACKLOG.md`).

- Drag turns it, pinch zooms, no panning. It turns slowly by itself, a random way each time, until touched; not with less motion. A failure shows the error and the picture instead.
- **The site's light falls on it** and its shadow falls on the page. The viewer has no lamps, so `shop.js` draws a room with one lamp and turns it to where `page-light.js` puts the light.
- The file is `resources/models/TAOM_3D_Chalk_V10.glb`: Draco geometry, textures at 512px, which took 6.6 MB to 716 KB.
- The viewer is Google's `<model-viewer>`, **the ES-module build**, loaded when such a card opens. `self.ModelViewerElement` must point it at our own Draco files (`/scripts/vendor/draco/`) *before* it loads; the UMD build overwrites that and fetches from Google.

**The cards move.** Every card over a page rises from the foot, sinks as it closes, and slides between screens while its height follows. Always through these (`tdc.js`); the look and where a card sits are in `ui.md`, "Cards over the page".

| Helper | Does |
|---|---|
| `TDC.cardOpen(dlg)`, `cardClose(dlg)` | Rise and sink. `cardOpen` puts the bar across its top, tapped or pulled down past a quarter of its height to close (it presses the card's own hidden ✕, so whatever that does still happens), and scrolls the page so what was tapped stays in sight |
| `TDC.cardOff(dlg, e)` | Whether a tap was off the card. A tap on its own empty space leaves it open |
| `TDC.cardTurn(dlg, old)`, then `turn(now, dir, gone)` | Taken before the screen changes, called after |
| `TDC.cardResize(dlg, change)` | Eases the height round a change |

With less motion none of it moves. Chrome lets a page catch Escape only after a real tap, so a scripted Escape closes at once.

## The shop: checkout and orders

**The cart is the checkout.** Pay with **Credits** (your balance, "Leaves 10 credits.") or **At the club** ("Pay R30 at the bar when you collect."), see where and when to collect, and Place order. Credits is chosen when the balance covers it. Short of credits: where the club takes payments online the button reads Pay R… and tops up what is short (`payments.md`, "Paying for an order"); otherwise "You need 20 more credits." and Add credits.

- **The whole cart is one order**, Ready only when all of it is.
- **Credits are taken the moment it is placed**; at the club, staff take the money at hand-over.
- **Guests can't order**: "Please sign up for your own account."
- **You may cancel until staff start it**, and the credits come straight back. After that: "Please ask at the bar."
- **Collect:** café is made when you arrive, and is for that day. Merch within 30 days.
- **A deleted account** (`foundations.md`, "Deleting an account"): on day 30 orders waiting or placed are cancelled and refunded, then each venue's credits are closed with an "Account deleted" adjustment, and waiting cash top-ups are cancelled. An order the club has started (preparing or ready) stays to be collected, under the kept name. Credit that lands on a deleted player later (that order cancelled, or the nightly job) is closed at once by a trigger on the ledger (`private.tdc_close_deleted_credits`). An order being made or ready, or an online top-up under 48 hours old, refuses the request.
- **No ID is needed**, to buy or to collect.
- **Only the account holder may collect**, by showing the order's code or QR. That ties the order to the person, so staff check no ID.
- Nothing is placed if the cart or a price changed since the page showed it. A double tap or a retry never places or charges twice (an idempotency key).

**The number** is the weekday's letter and the count for the day: A is Monday, G Sunday, so B27 is a Tuesday's 27th. It starts again at midnight, club time.

**The order card** (`scripts/shop-order.js`, `TDCOrder.open(order)`), after Place order and from the Account card: the number large, "Show this when you collect", the QR, Placed · Preparing · Ready · Collected as bars, the lines, how it is paid, where and when to collect, Cancel order while it can be. It asks every 4 s while open, and fires `tdc:orders-changed`. One waiting for an online payment shows Try again instead of the QR.

| Part | What |
|---|---|
| `tbl_shop_orders` | `waiting` (for an online payment), `placed`, `preparing`, `ready`, `collected`, `cancelled`; the price per credit frozen, so the rand to pay never moves; `collect_by` when it holds merch. Changed only by the functions (`tdc.order_write`), never deleted, no direct reads |
| `tbl_shop_order_lines` | Each name, price and way to collect, frozen |
| `tbl_shop_order_counters` | The last number a day, so two at once can't share one |
| The ledger | `order` and `order_refund`, one of each an order at most. Placing takes the same lock a player as an adjustment, so two can't both pass the balance check |
| `tdc_place_order`, `tdc_my_orders`, `tdc_my_order`, `tdc_cancel_my_order` | The player's: yours only. `tdc_my_orders` gives every open one and the last 10 |

## The shop: the staff queue and hand-over

**`/staff/orders/`** (any staff; `scripts/staff-orders.js`): **New, Preparing, Ready to collect**, three columns, tabs on a phone. A typed number (B27) opens its order, any other four characters go to Top-ups; or Scan. "2 top-ups waiting" links there.

1. **Start** moves an order to Preparing.
2. **Ready** tells the player.
3. **Hand over:** one to be paid at the club takes **Cash** or **Card** first; then **Mark collected**.

- **One step back** is allowed until it is collected; Ready again tells them again.
- **Staff may cancel any open order** (out of stock), with credits back at once and the player told. A collected one can't be cancelled.
- **Nobody hands over or cancels their own order**: "another staff member hands it over".
- Two screens at once: the second is told "Someone has moved that order already."
- **It asks every 5 s while shown**, and a new order flashes green and chimes, with a switch per device (Sound for new orders). Browsers only allow sound after a first tap on the page.
- A card shows the number, how long ago ("merch · day 3 of 30"), the person, the lines, and Paid or Pay at club.

**Every night at 04:00 uncollected orders are cancelled** (`private.tdc_cancel_uncollected_orders`, pg_cron): merch past its 30 days, café from an earlier day; one with both keeps the 30 days. Credits come back, and the player is told "B27 wasn't collected in time".

| Function | Does |
|---|---|
| `tdc_staff_orders(venue)` | Every open order, oldest first, and how many top-ups wait |
| `tdc_staff_find_order(venue, label)` | By number: the open ones, newest first, as a weekday's number repeats while merch waits; with none open, the newest, so the page can say why |
| `tdc_staff_order`, `tdc_staff_move_order(venue, id, from, to)`, `tdc_staff_collect_order`, `tdc_staff_cancel_order` | One order; a step; hand-over, only from Ready; cancel |

An order paid at the club still reads "Pay at the club" on the player's card once it is paid (`STATUS.md`).

## The shop: receipt emails

Sent to a **confirmed** address, from "The Dive Club <orders@thediveclub.org>", replies to admin@. Each has its own switch on the Account card, on until turned off. The Shop notification switch never stops one.

| Email | When | Subject |
|---|---|---|
| Credits added | They land | "250 credits added" |
| Order placed | Placed | "Order B27 placed" |
| Ready to collect | Each time it is marked Ready | "B27 is ready to collect" |
| Collected | Handed over: the receipt | "Your receipt for B27" |
| Order cancelled | By the player, staff or the nightly job | "B27 cancelled", "B27 wasn't collected in time" |

Nothing for Preparing, or for asking for credits. Staff get none: the Orders page chimes.

**The layout** (`email.ts`): the wordmark, the four status bars, the lines in credits, the total and how it is paid, where to collect, one button, and the policies' company block with "Choose which emails you get". Tables and inline styles with the colours written out, because email clients ignore CSS variables and web fonts; a plain-text copy goes with it.

**A queue and a sweep**, as the push (`notifications.md`):

- Triggers on the orders and top-ups queue a row in `tbl_shop_emails` (`private.tdc_queue_shop_email`), if the address is confirmed and the switch on. It holds only references: the email is built when sent, from the order as it is then.
- `TDC.flushEmails()` sets off the edge function `send-shop-emails`, from every page that sweeps pushes and straight after an order, a cancel or a confirmed top-up. The nightly job's go at the first page load after it. The function is told nothing, so it can't be made to send anything else.
- `tdc_claim_shop_emails` and `tdc_mark_shop_email` are the service role's alone. A row is claimed once; a failure is tried again after 10 minutes and given up after five; one over a day old is skipped, so a backlog never lands at once. The row's id is Resend's `Idempotency-Key`.
- Switches: `tbl_email_prefs`, `tdc_email_prefs()`, `tdc_set_email_pref(kind, enabled)`.
- **`RESEND_API_KEY`** is a secret in Supabase. "Failed to construct 'Request': 'headers'" means a stray character in it, such as a pasted line break: set it again.
