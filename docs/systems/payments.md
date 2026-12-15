# Payments

How money is paid on the site today: credits bought online, tournament entries, buy-ins and shop orders paid from credits, refunds, and the safety nets. What is still to build is `docs/design/payments.md`; buying credits at the club is `shop.md`, "Buying credits".

## What's true now

- **Every payment buys credits at one venue; things are paid from credits.** Short of credits, the player pays the difference online in the same step. One record (the ledger, `tbl_credit_ledger`) holds every rand.
- **The Dive Club is the one venue connected**, through its own PayFast account, Live. Other clubs will be paid directly in rand, with no credits (not built: the design's §0).
- **What can be paid online:** credits (the Add credits card), a tournament's entry and second buy-in, a shop order. **League fees can't**: "A league's fees are paid to whoever runs it, for now."
- **A tournament's fee is in cash or credits.** A cash fee is shown, and paid to whoever runs it, never on the site.
- **Two ways, offered first:** Apple Pay and more (PayFast's own page), then Card or Instant EFT (PayFast's pop-up over our page).
- **PayFast's notice lands the credits, never the page.** It is saved as it came, checked, and decided once. A player may close the card or the app halfway: the credits still land.
- **Who may:**

| Act | Who |
|---|---|
| Manage a venue's payment accounts, Check, Land | The site owner, at every venue, for now (`private.tdc_can_manage_payments`) |
| Set the fee and the prize, turn on Pay on the site | Whoever runs the tournament |
| Refund a payment made on the site to credits | The venue's owner or an admin, and the site owner; **not** the director as such |
| See Pay while an account is in Testing | The site owner and the venue's staff |

- **Paid on the site is locked.** Nobody unticks it; only Refund to credits undoes it. Paid by hand (cash, the club's card machine) is a plain mark, ticked and unticked.
- **Cancelling a tournament** gives every site payment back as credits at once. **A changed fee** asks for the rest, or gives the difference back.
- **PayFast's live minimum is R5.** A request waits 24 hours; money arriving later still lands.
- **Anything wrong tells the site owner** by tray and push, and shows on the venue's Payments card.
- **One place each:** `private.tdc_land_top_up` is the only thing that lands a top-up, `private.tdc_pay_from_credits` the only payer, `private.tdc_refund_site_payment` the only refunder.

**Known gaps**

| Gap | STATUS |
|---|---|
| PayFast's live history answers 403, so a payment whose notice never came is not found, and one that failed a check can't be landed | PM5 |
| The card has no time limit of its own while starting or under PayFast's pop-up | PM6 |
| PayFast's pop-up may open in the buyer's currency | PM7 |
| A service charge on online payments | PM11 |
| The refunds page has no words for a cash fee | PM13 |

Code: `scripts/parts/prize.js` (the fee in words, the prize's sums and cards), `parts/contact.js`, `scripts/pay.js` (the payment card), `credits-card.js`, `parts/payments.js` (the accounts card), `competition.js`, `shop.js`, `supabase/functions/payments/`.

## A venue's payment accounts

An account is where a venue's online payments land. A venue may hold several (a club has many directors); one is its **default**, which takes every online payment today. An event choosing its own is not built (the design's §6).

`tbl_payment_connections`, one row an account: `venue_id`, `name` (what the club calls it, "Sipho's tournaments"), `provider` (only `payfast` so far), `mode` (`sandbox`, PayFast's test system, or `live`), `state`, `merchant_id`, `merchant_key` (not a secret: it is in every PayFast form), `passphrase_secret_id` (its id in Supabase Vault), `is_default` (one a venue; the first account is it), `checked_at` (when the details last passed Check), `history_read_at` (the late check). RLS on, no policies, no grants: read and written only through the functions.

| State | Pay offered to | Needs |
|---|---|---|
| Not connected | Nobody | Nothing |
| Testing | Whoever may manage payments, and the venue's owner, admins and staff. Never a player | Merchant ID, key, passphrase |
| Live | Everybody | The three, and a passed Check |
| Paused | Nobody: the online ways are hidden everywhere at the venue | The three |

- **Staff are offered Pay in Testing** because PayFast refuses a merchant paying itself, and an owner's login is usually the PayFast account's own email.
- **Changing the merchant ID, the key, the passphrase or Sandbox/Live clears the Check and takes a Live account back to Testing** (*Claude's*, agreed): the details that passed are no longer the ones in use.
- **Test payments run only on the local copy.** The database can't tell which copy it is, so the card offers Sandbox only there (`TDC_LOCAL_DB`) and the payments function refuses a sandbox account unless its local settings allow it.
- **The passphrase is a secret.** `tdc_set_payment_passphrase` puts it into Vault, encrypted. No page can read it back: the card only says "Saved". `tdc_payments_account_secret` is the one way out, for the service key alone.
- **`private.tdc_payment_manager_players` is told when a notice goes wrong**: the same people as may manage payments. Widen both together.

| Function | Who | Does |
|---|---|---|
| `tdc_payment_accounts(venue)` | signed in | `{ may_manage, accounts }`. Anybody else gets `may_manage: false` and no accounts, not a refusal, so a page can simply ask |
| `tdc_save_payment_account(…)` | manager | Adds or saves one. Refuses no name or one over 60 characters, a merchant ID that isn't digits, a key that isn't letters and digits, and a connected account losing either ("Set it to Not connected first"). The default is moved, never turned off, so there always is one |
| `tdc_set_payment_passphrase` | manager | Refuses a space or line break at an end, or a control character |
| `tdc_set_payment_state` | manager | The table above, in words |
| `tdc_payment_mark_checked`, `tdc_payments_account_secret` | service key | For Check and the payments function |

## The accounts card

`scripts/parts/payments.js` (`TDCPayments`), opened from the venue's page: a **Payments** heading after Tables, shown only to whoever may manage them, a row an account with its state ("Testing · Sandbox · Default"), or Add an account.

- **An account:** Name; Merchant ID and Merchant key (PayFast: Settings, Developer settings); Passphrase (a box, or "Saved" with Change); Sandbox or Live; Make this the default, or a line saying it is; State, Live off until Check has passed; Check with PayFast; Notices.
- **Save** sends the details, then the passphrase if one was typed, then the state if another was chosen. A refusal shows in the database's words.

## Paying online

### The ways' logos

Each way shows, under its words, small bare logos of what it opens, in the site's green, **none on both ways**:

| Way | Logos | Opens |
|---|---|---|
| **Apple Pay and more**, first and chosen, on every device | Apple Pay, Google Pay, Samsung Pay, Scan to Pay, SnapScan, Zapper | PayFast's own page, which lists every way on the account |
| **Card or Instant EFT** | Visa, Mastercard, Maestro, American Express, Instant EFT | PayFast's Onsite pop-up over our page |

- The pop-up has no Apple Pay, and PayFast's own page can't be shown inside ours (`X-Frame-Options: DENY`), hence the two ways.
- **A payment type switched on or off in PayFast's dashboard is changed by hand** in `WAY_MARKS` (`credits-card.js`). A new logo also needs its line in `credits-card.css` (`.cc-mark-<key>`): a `url()` passed through a variable blinks on an iPhone at every step of the light.
- Files in `src/resources/payments/`. Maestro is drawn as one grey and one green circle, since its shape is Mastercard's. Instant EFT and Scan to Pay are an icon and the words until we have their marks.

### The request

A request paid online is a row in `tbl_credit_top_ups`, as one paid at the club is: the price frozen on it, a code, 24 hours. **`payment_connection_id` names the account it is paid into**, and only an online one has it.

- **It is never cancelled**, because money may already be on its way. Staff never see it on Top-ups and can't confirm it ("paid online, not at the bar").
- `private.tdc_land_top_up(id, method, by)` marks it paid and writes its ledger row, for staff's Confirm and PayFast's notice alike. It refuses one already paid or cancelled, and the wrong method. **It does not refuse an expired one**: the money was taken.
- **Who may pay online:** the venue's default account must take payments (`private.tdc_account_takes_payments`: Live, or Testing for those above). Guests can't hold credits. A player with no email address is refused, as PayFast needs one.

| Function | Does |
|---|---|
| `tdc_payment_offer(venue)` | `{ online, testing, minimum_cents }` |
| `tdc_start_online_top_up(venue, credits)` | Makes a request. R5 or more on a live account. Never cancels another |
| `tdc_online_top_up_again(id)` | Try again on your own: not paid, not expired, its thing still to pay, the account still taking payments |
| `tdc_my_top_up(id)` | One of your own, with its state and what it pays for |

### The payment card

`scripts/pay.js` (`TDCPay`: `offer`, `start`, `resume`, `pay`). It shows the credits, the venue and the rand; above them, what they pay for.

| State | Says | Can close |
|---|---|---|
| Choosing | The two ways, Pay R… (an entry, a buy-in, an order; credits alone choose on the Add credits card) | Yes |
| Starting | Dots | No |
| Paying | "With PayFast", "Finish in PayFast's window." | No |
| Leaving | Dots, then PayFast's own page | No |
| Checking | "Paid · waiting for PayFast to confirm", "You can close this: they still land." | Yes |
| Paid | "Credits added", or "Order placed" / "Paid" for a thing, with what came of it | Yes |
| Not paid | "Nothing was taken.", Try again · R… | Yes |
| Expired | "Expired · start a new one", New amount (credits) | Yes |
| Failed | What went wrong, in words; Try again where it can work | Yes |

- **Locked while PayFast is open** (UV): no Close, and Escape or a tap outside does nothing, until PayFast reports back.
- **Try again uses the same request**, so a payment never makes two.
- Checking asks every 4 seconds while the page is shown; landing fires `tdc:credits-changed`.
- **Trap: an open modal dialog makes PayFast's frame untappable.** So under the pop-up the card is shown non-modal (`.pay-under`) and PayFast's layer is raised over it. Moving the frame into the card makes Chrome load PayFast's page twice. `pay.css` keeps the frame inside the phone's safe areas.
- The form always sends rand. PayFast may show another currency by the buyer's location (PM7); the player can tap the total and pick ZAR.

### Without the pop-up

PayFast's own page is used for Apple Pay and more, and when the pop-up gives no `uuid`, its script fails, or the page isn't https. It comes back with `?topup=<id>` (`&paid=no` when cancelled), and the card opens on that request. Try again goes the same way (`sessionStorage`, `tdc-pay-own-page`).

**The card always ends on words and Close, whatever PayFast does.** If the player presses Back (a phone hands back the page whole), or PayFast's page has not opened in 60 seconds, the request is read again: Paid, Expired, or Not paid with Try again.

## The payments function

`supabase/functions/payments/`: `index.ts` (routes), `core.ts` (what each does), `providers/payfast.ts` (PayFast's own). Deployed with `--no-verify-jwt`, because PayFast's notice has no login, so each route checks its caller itself.

| Route | Who | Does |
|---|---|---|
| `POST /start` | signed in, from our own pages | Asks the database for the request **as the player**, so its rules decide; reads the passphrase with the service key; builds and signs PayFast's form; asks Onsite for a pop-up. **The passphrase never leaves the function** |
| `POST /notice` | PayFast | "PayFast's notice" |
| `POST /check` | manager | "Check" |
| `POST /history` | any signed-in page | "The late check and Land" |

- Our own pages are `https://thediveclub.org` and `http://localhost:8080`; with the local settings, also a `trycloudflare.com` tunnel and any `localhost` port.
- Local settings, in the gitignored `supabase/functions/.env`: `PAYMENTS_ALLOW_SANDBOX=1` (never on production) and `PAYMENTS_PUBLIC_URL` (the tunnel's address).

## PayFast's notice

PayFast posts a notice (its ITN) to `/payments/notice` when a payment happens. A post with no `signature` or `m_payment_id` is no notice: refused (400), not kept, since anybody can post there.

**1. Saved first, as it came** (`tdc_payment_notice_save`, `tbl_payment_events`): the body, its fields, the addresses it came from, PayFast's payment id, status, amounts and fee, and the request it names.

**2. Checked**, each result kept as true, false, or null where not asked:

| Check | Passes when |
|---|---|
| `provider`, `sandbox` | The account is PayFast's; a sandbox one only on the local copy |
| `signature` | The MD5 of the fields **in the order received, empty ones included**, then the account's passphrase, is the one sent |
| `merchant` | It names the account's merchant ID |
| `source` | It came from PayFast's addresses (`NOTICE_RANGES`). `13.245.74.88` is in no PayFast page but sends the live ones. The first address of `cf-connecting-ip`, `x-real-ip`, `x-forwarded-for` counts |
| `amount` | Its gross amount is the request's, to the cent (the database checks this again) |
| `validate` | PayFast's `/eng/query/validate` answers `VALID`. Asked only once the rest pass |

**3. Decided once** (`tdc_payment_notice_decide`), in one transaction with the landing:

| Outcome | When | Lands | Site owner told |
|---|---|---|---|
| `landed` | Every check passed, COMPLETE, the request unpaid (an expired one too) | Yes | No |
| `repeat` | The same PayFast payment has landed already | No | No |
| `paid_twice` | A second, different payment for a request already paid | No | Yes: refund it in PayFast, or add the credits by hand |
| `not_paid` | PayFast says CANCELLED, or anything but COMPLETE | No | No |
| `failed` | A check failed (the words say which), or no PayFast payment id | No | Yes |
| `unknown` | The reference is no request of ours, or one paid at the club | No | Only if it came from PayFast's addresses |
| `error` | Our own fault: the account couldn't be read, or validate didn't answer | No | Yes |

- **PayFast is answered 200 once a notice is saved and decided**, whatever the outcome; **500 only for a fault of ours**, so it sends it again, as a new notice.
- The site owner's notification (category `admin`) says who paid what for which top-up and links to the venue's page; the function then asks `notify-push` to send it. Every outcome but `landed`, `repeat` and `not_paid` is logged with `[payments]`.
- **A notice is never changed or deleted**: kept five years, the privacy policy's period for payment records. One PayFast payment lands once (a unique index). Its body holds the payer's name and email as PayFast sent them; only the service key can read or write it.

## Check

**Proves an account's merchant ID and passphrase with PayFast. Live needs it.** The card asks `/payments/check`, which signs a ping to PayFast's API; accepted, `checked_at` is set and Live can be chosen.

- It tries what is **saved**: with a box changed, "Save first, then Check".
- A refusal changes nothing and says why ("the merchant ID or the passphrase is wrong"; a 429 is "wait a few minutes"). Details saved while it ran: "The details were changed while Check ran. Check again."
- **The merchant key is not checked**, as PayFast's API never sees it. The first real payment, in Testing, proves it: a wrong key is refused before anything is taken.
- **Trap: the API's signature is not the form's.** Every variable sent (headers, query, body) and the passphrase are sorted alphabetically by name, the passphrase in among them, blanks left out, MD5; `testing` is left out. PayFast's own Node example puts the passphrase last, and is wrong. The timestamp is South African time. The sandbox is the same address with `?testing=true`.

## The notices on the card

Whatever told the site owner something shows on the account it concerns: the last 30 days, up to 20, newest first. **A missed payment that can be landed stays, at the top, until it is.** Each gives its time, outcome (Failed, Not checked, Paid twice, Unknown payment, Missed) and the database's words. A notice for no request of ours shows on the account whose merchant ID it names. Nobody but the manager sees them.

## The late check and Land

**PayFast's own history catches money whose notice never landed it.** It is flagged and the site owner is told; **it lands only when the site owner presses Land**. On live it does not run yet: PayFast answers 403 (PM5). Until then, **never add such credits by hand**, or Land would add them again.

- **Set off by any signed-in page load** (`TDC.flushPushes`, `flushPaymentHistory`), so nothing outside is needed. The page asks `tdc_payment_history_due()`, and only above 0 asks `/payments/history`.
- **Due** when a Testing or Live account has an online top-up still waiting from 30 minutes to 48 hours ago, and was not read in the last hour. Each read is claimed first (`tdc_payment_history_claim`), so two pages never read twice and a failure is tried an hour later.
- It reads the oldest such day to today, up to five pages of 1,000, as CSV. Payments received go to `tdc_payment_history_save`, which leaves those under 30 minutes old (their notice may be coming), without a payment id, or already landed or told.

| PayFast's row | Told | Land |
|---|---|---|
| Our waiting top-up, same amount | "Payment never landed" | Yes |
| Our waiting top-up, another amount | "Payment never landed": refund it, or add credits by hand | No |
| Our top-up, already paid by another payment | "Paid twice": the same | No |
| Not ours | "Payment not from this site" | No |

**Land** (`tdc_land_missed_payment`) goes through the one lander and adds a `landed` notice of its own, so PayFast's notice coming later is a `repeat`. It refuses, in words, a payment not ours, one landed since, a top-up already paid, or another amount.

## Paying for a tournament

**Pay on the site** (`tbl_competitions.pay_online`) is a switch in the Entry settings, off for a new tournament and shown only while the fee is in credits. 0 is free. The switch needs a venue the tournament is played at that sells credits; with several venues, **Paid at** asks which (`pay_venue_id`). With no venue, nothing is paid on the site, and only a venue's owner or admin can list it as played at (`foundations.md`, "Venues"), so a director who is neither asks them. Turned off, every way of paying is refused, the rest of a raised fee too ("Pay whoever runs it."). Its words say what players will be offered, or why not, and that "I add everybody myself" shows players no Pay.

**Who may pay, and when** (`private.tdc_thing_to_pay`, in words when refused): somebody on the list, interested or confirmed and unpaid; an interested one only **while a place is free**. Not once withdrawn, or once the tournament is cancelled or finished (the status in force, `private.tdc_tournament_status`; never the column, which still says cancelled after Uncancel). **A pair or team has one fee, paid by any of its players**, and somebody still without one can't pay yet. Somebody who paid on the site for a place of their own can't be put on a pair or team until that is refunded, as the fee is one a side. A second buy-in is paid the same way.

**What the player sees**, above the entry buttons:

| Case | Shown |
|---|---|
| Credits cover it | **Pay N credits**, asked first |
| Short, and the club takes payments online | **Pay R…** in yellow, "30 credits from your balance" under it |
| Short, and it doesn't | Why, in words, and no Pay |
| Interested, every place confirmed | **Full** |
| Paid on the site | "Paid · 30 credits · Fri 14:30" |

- **The top-up is exactly what is missing**, or R5 when less, the extra left as credits; at the venue's price, no discount. Asking again gives the waiting request back.
- **Paying marks it Paid, and Confirmed where Paid also confirms.** If the last place went while they paid, they are Paid on Interested, and whoever runs it can confirm them.
- **"Anyone can confirm their own entry" lets them in without paying**, whether or not Pay on the site is on, and the table it is chosen on says so. Where paying should be the confirmation, use Interested with Paid confirms.
- **If the thing can no longer be paid when the money lands** (withdrawn, paid meanwhile), the credits stay on the balance and the card says why.
- **What money touched is kept:** removing the entrant withdraws them, the buy-in can't be removed, and the tournament can't be deleted ("Cancel it instead"). This holds from the moment an online payment is started, and after a refund too.
- **Two payments at once** are decided one after the other: the entry and the balance are locked while one is made.
- **The credits history** says "Entry, Summer Singles", "Buy-in, …", "Entry refunded, …" (Account card, Credits and orders).
- **The director sees** "Paid · on the site", ticked and locked; a quick tap on Paid says why.
- In a demo, Pay marks it paid and no money moves (`foundations.md`, "Demo mode").

Functions: `tdc_my_entry_payment`, `tdc_pay_with_credits`, `tdc_start_online_payment`; for whoever runs it, `tdc_set_competition_payments` and `tdc_competition_payments`. A payment is a ledger row (`entry`, `buy_in`) linked by `entry_id` or `buy_in_id`; `paid_ledger_id` on the entry or buy-in is what "paid on the site" means. A top-up names its thing (`for_entry_id`, `for_buy_in_id`, `for_order_id`) and what came of it (`for_result`, `for_words`).

## Refunds

- **Refund to credits** (`tdc_refund_to_credits`), asked first, on the player's screen and beside a buy-in: what is still paid on the site goes back, and it is unpaid again. **Each gets back what they paid** (UV, 15 Dec): where one of a pair paid the fee and the other the rest of a raised fee, each has their own part, and each is told. Where only part goes back (a lowered fee), whoever paid last is first, up to what they paid, then the one before (*Claude's*). `private.tdc_site_payers` is the one count of who has what in it. Its list and status stay; it may be paid again or ticked by hand. The Dive Club's policy is no refund once entered, so refunding a withdrawn player is the venue's choice. Paid by hand has nothing to refund.
- **Cancelling the tournament** refunds every site payment at once, whoever cancels it (a trigger). The Status card says first how many, and whoever runs it is told how much went back. A mark made by hand stays. Uncancelling leaves them refunded, and players can pay again (`notifications.md`, "A tournament cancelled, and back on").
- **The player is told**: "50 credits back for Summer Singles", and why.
- The ledger's `entry_refund` and `buy_in_refund` name the payment they are against (`refund_of`). A payment may go back in parts, never past what is still paid.
- **Money back to a card** is not on the site: the owner does it in PayFast's dashboard.

## The entry fee and the prize money

UV, 15 Dec; the decisions and their reasons are in `docs/design/payments.md` §6. Tournaments only: a league keeps no fee.

**The fee is on one side** (`entry_fee_in`): cash (`entry_fee_cash`, whole units of `entry_fee_currency`) or credits (`entry_fee_credits`). The other is 0, held by a check and a trigger, so everything that reads the credits owed reads a cash fee as none. `tdc_set_entry_fee` writes it. The currencies offered are those of the active venues (`tdc_currencies`); a venue has a country (`tbl_venues.country`, ZA for all) with no box for it yet.

- **Moving to Credits needs a venue that sells them.** With no venue it says to add one; at a club that can't take payments the pop-up leads to Contact us (The Dive Club's WhatsApp, email and phone, from its venue record), and the switch goes back to Cash. The function refuses too. A fee already in credits stays.
- **Credits to cash gives back what was paid on the site**, as lowering the fee to 0 does, and each player is told why.

**What is kept is what was set, never what it comes to** (`tbl_competitions.prize`, `tdc_set_prize`): `{ percent, guaranteed, subsidy, split: [{ places, share }] }`, the shares adding up to 100. Null is Not set. The sums are in one place, `parts/prize.js`:

| Step | Sum |
|---|---|
| Entry fund | Entries × fee. In credits, at the price of the club's credit |
| Prize money | The fund × the percentage, never less than the guarantee |
| What is won | Prize money + the subsidy |
| A place | Its share, rounded down to the rand; the odd rand goes to the winner |
| The club | The fund less what is won: keeps, or puts in |

- **At least** is the same with no entries; **up to** is a full house, which needs a maximum (set on the Format card or over the prize money on the Players card: one part, `maxPart`). With no maximum the guarantee and the shares are told, no amounts.
- **The places that win** are squares, one an entrant of the maximum (as many as can win, with none), and the number at their right; those past the most that can win are faded. A finger that comes back to a number finds the shares it had. **The shares** are one bar with a handle between each two places. A handle moves between the one before it and the end: the places above it stay, those below keep their proportion through the whole pull, each a step at the least.
- **The places stop where equal players stay together**, up to 16 and to the maximum: a knockout 1, 2, 4, 8, 16, and 3 with a third-place match; a double elimination 1, 2, 3, 4, 6, 8, 12, 16 (*Claude's*); a table every number. A format change that no longer fits asks for them again: Save waits for it, and the event shows the prize with no split until then.
- **The count** (`private.tdc_fee_count`, in `tdc_competition_view` for everybody): entries paid, confirmed ones paid, what is in, and what it should come to. Never who. A second buy-in is in the money and the Summary, not in 16:12:10; money from somebody interested or withdrawn is in both amounts. Paid on the site counts what was paid; paid by hand counts the fee.
- **Where it shows:** the Entry settings (every card, locked for players, the club's part included), the summary over the bar on the Entries card (amounts for whoever runs it), the Details card, signed out too (the winnings and their split only), and the picture shared from the QR card. The next tournament of a series copies the fee and the prize.

## A changed fee

**What is owed is the fee now, less what was paid on the site**, counted from the ledger (`private.tdc_site_paid`). Buy-ins follow the same rule. A trigger does it, whoever changes the fee.

| The fee | What happens |
|---|---|
| **Raised**, 20 to 30 | The entry stays paid, on its list, in its place. The player (of a pair or team, the first who paid) is told and reads "Paid 20 of 30 credits", with Pay for the other 10. Not told: one who withdrew, or whose rest is marked by hand |
| **Lowered**, 30 to 20 | The 10 goes back at once and the player is told, a withdrawn one too. Lowered to 0, all of it goes back and it is unpaid |

- **The rest paid in cash:** whoever runs it ticks "The other 10 paid by hand" (`tdc_set_rest_paid`, `rest_paid_at`). It then owes nothing more, whatever the fee does next.
- **Paid by hand stays paid** whatever the fee: no amount is kept for it, so the director collects, or gives back, the difference. A first cash fee says nothing of those already ticked.
- **The director is told before Save**, under the fee, what it will do ("Saving gives back 10 credits at once, on 1 payment made on the site…"), and after it.

## Paying for an order

In the shop, short of credits where the club takes payments online, the checkout says **Pay R…** for what is short, "N from your credits" under it; Credits is then the way chosen first. Where it doesn't, "You need N more credits" with Add credits. At the club is always offered.

- The cart becomes an order with status **`waiting`** (`tdc_place_order`, `pay_with` `online`; refused when the credits cover it), and a top-up by the same rule as an entry's. The cart is emptied then, and cancelling doesn't fill it again.
- **A waiting order is the player's alone**: staff don't see it, it isn't made, no email goes. When the payment lands it is paid and **placed**, its collect-by date counted from then, and its Order placed email goes.
- The order card says "Waiting for payment", with Try again · R… and Cancel order (nothing was taken).
- **After 24 hours unpaid it reads "Not paid · cancelled"**; a payment landing after that stays as credits, with why.

## Testing with PayFast's test system

- **Only on the local copy, through a temporary tunnel:** `tools/pay-tunnel/README.md`. `tools/pay-tunnel/check.mjs` rehearses the card headless in Chrome and WebKit.
- The sandbox is a separate PayFast login with its own ID, key and (salt) passphrase. PayFast's shared test merchant refuses its documented passphrase, so it proves nothing.
- `npm run test:edge` for the function; database tests `164`, `165`, `168`, `169`, `171` to `175`; page checks `venue`, `pay-apple`, `competition-pay`, `shop-pay`.
