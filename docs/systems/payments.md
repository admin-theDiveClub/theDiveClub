# Payments

How online payments work, as built. The design and the stages still to build are `docs/design/payments.md`; what is left is `docs/STATUS.md` P4; the why is DECISIONS (10 Dec, "Payments: every payment buys credits; each club its own account", and after). Updated in place at each stage.

**Built so far: Stage 1, step 1 (10 Dec), a venue's payment accounts and their card; step 2 (10 Dec): paying online from the Add credits card, the payments edge function, the payment card and PayFast's notice, which lands the credits (its test session with a real PayFast test payment passed on 11 Dec); and step 3 (11 Dec), the safety nets: Check, the notices on the card, and the late check with Land.** Step 3 was tested with PayFast's sandbox on 11 Dec, and on production the first live payment landed by its notice the same day. The Dive Club's account is Live since 11 Dec, 12:59; the first payment from a player's own account landed at 13:07, its receipt sent (`docs/STATUS.md` P4). **Stage 2, pay in one step, begun 11 Dec:** step 1, the database for paying a tournament's entry and buy-ins ("Paying for a tournament"); step 2, the shop's Pay R… ("Paying for an order").

## A venue's payment accounts (migration `20261210122346_payment_connections`, test `164`)

An account is where a venue's online payments land: The Dive Club's PayFast account first. A venue may hold several (UV, 10 Dec: a club has many directors); one is its **default**, which takes the general top-ups (the Add credits card; later the shop and the till). An event will choose its own at Stage 2.

`tbl_payment_connections` holds, per account:

| Column | What |
|---|---|
| `venue_id`, `name` | Whose it is, and what the club calls it ("The Dive Club", "Sipho's tournaments") |
| `provider` | `payfast` (the record leaves room for others) |
| `mode` | `sandbox` (PayFast's test system, no money moves) or `live` |
| `state` | `not_connected` · `testing` · `live` · `paused` (below) |
| `merchant_id`, `merchant_key` | As PayFast shows them. The key is not a secret (it goes into every PayFast form) |
| `passphrase_secret_id` | The passphrase's id in **Supabase Vault**. The passphrase itself is never in this table |
| `is_default` | One per venue (a unique index); the venue's first account is it |
| `checked_at` | When the details last passed **Check**, a signed call to PayFast (step 3). Live needs it |

**The states** (UV, 10 Dec):

| State | Pay (Card or Instant EFT) offered to | Needs |
|---|---|---|
| Not connected | Nobody | Nothing |
| Testing | Whoever may manage payments and the venue's staff (owner, admin, staff), never a player (UV, 11 Dec): on production, a real R10 from a staff login before anyone else sees Pay | Merchant ID, key and passphrase |
| Live | Everybody | The three, and a passed Check |
| Paused | Nobody: Pay hidden everywhere at the venue | The three |

The database holds both rules (two check constraints) and `tdc_set_payment_state` says them in words. **A change to the merchant ID, the key, the passphrase or Sandbox/Live clears the Check and takes a live account back to Testing** (Claude's, agreed in the plan of 10 Dec): the details Check passed are no longer the ones in use.

**Test payments run only on the local copy** (UV, 10 Dec). The database cannot tell which copy it is, so: the card offers Sandbox only on the local copy (`TDC_LOCAL_DB`), and the payments edge function refuses a sandbox account unless its local settings allow it ("Paying online"). On production, "Testing" means the live details with Pay shown only to those the table says.

**The Dive Club starts with one account**, "The Dive Club", Live mode, Not connected, its default (seeded by the migration).

### The passphrase

A secret (CLAUDE.md §1). `tdc_set_payment_passphrase` puts it into Vault (`vault.create_secret`, then `vault.update_secret` for a new one), named `payments:<account id>`. Nothing returns it to a page: the card's read says only `passphrase_saved`. **`tdc_payments_account_secret(account)` is the one way back out**, for the payments edge function: in `public` because the function calls it over the API, but granted to `service_role` alone (as `tdc_claim_pushes`), so the browser can never call it. Vault keeps it encrypted at rest. Once saved, the card shows "Saved" with Change; Change opens an empty box.

### Who may manage them

**`private.tdc_can_manage_payments(venue)`, the one place** (CLAUDE.md §5, idea 4): the site owner (The Dive Club's owner, admin@thediveclub.org in production), for now, at every venue, since UV sets each club up himself (the design's §4). Stage 5 widens it to a club's owner, and `private.tdc_payment_manager_players` with it (who is told when a notice goes wrong, as players: the same people). It is also who sees Pay while an account is in Testing, with the venue's staff ("Who may pay online"), and who gets the push when a notice goes wrong ("PayFast's notice"; UV, 10 Dec: "me" is the site owner account).

### The functions

| Function | Who | Does |
|---|---|---|
| `tdc_payment_accounts(venue)` | signed in | `{ may_manage, accounts }`. Anybody who may not manage them gets `may_manage: false` and no accounts (not a refusal, so a page can simply ask) |
| `tdc_save_payment_account(account, venue, name, mode, merchant_id, merchant_key, make_default)` | manager | Adds an account (account null) or saves one. Trims the name and key and takes the spaces out of the merchant ID; refuses a merchant ID that is not digits or a key that is not letters and digits; refuses a connected account losing its ID or key. `make_default` moves the default here; the default is only ever moved, never turned off, so a venue with accounts always has one |
| `tdc_set_payment_passphrase(account, passphrase)` | manager | Into Vault (above). Refuses one with a space or line break at an end, or a control character |
| `tdc_set_payment_state(account, state)` | manager | The states' rules, in words |
| `tdc_payments_account_secret(account)` | service key only | The account with its passphrase, for the edge function |
| `tdc_payment_history_due()` | signed in | How many accounts' history is due ("The late check"); 0 in the common case |
| `tdc_payment_history_claim()` | service key only | The accounts due, each with the days to read, marked read now |
| `tdc_payment_history_save(account, rows)` | service key only | PayFast's payments received: each that never landed flagged once, the site owner told |
| `tdc_land_missed_payment(notice)` | manager | Land: a missed payment through the one lander; answers the account as the card reads it |
| `tdc_payment_mark_checked(account, updated_at)` | service key only | Sets `checked_at` once PayFast accepted the details ("Check", below); refuses if the account's `updated_at` is no longer the one read before PayFast was asked. Leaves `updated_at` alone |

The table has RLS on and no policies, and nothing is granted to `anon` or `authenticated`: every read and write is one of the functions. No column names a player, so `private.tdc_merge_players` is untouched.

## The accounts card (`scripts/parts/payments.js`, `TDCPayments`; `parts.css`, `.pay-*`)

**Opened from a venue's page** (UV, 10 Dec; at Stage 2 an event's entries pop-up will open the same card from its "Which account" row). The venue page (`venue.js`, `renderPayments`) asks `tdc_payment_accounts` beside its other reads when somebody is signed in, and shows a **Payments** heading after Tables, a row an account with its state ("Testing · Sandbox · Default"), only when `may_manage`. A tap opens the pop-up card (`TDCCard`) at that account; with none yet, the row is Add an account.

- **The list:** a row that opens (`TDCParts.openRow`) per account, Add an account, and "Only the site owner sees this, for now."
- **An account:** Name, Merchant ID, Merchant key (each with where to find it in PayFast), the passphrase (a password box, or "Saved" with Change), PayFast: Sandbox / Live as choice buttons (Sandbox on the local copy only, or where an account already is), the default (a line saying so, or a Make this the default switch), and State as choice buttons, Live off until Check has passed, a grey line under it saying what the chosen state offers.
- **Check with PayFast** (under State, on a saved account): "Not checked yet" or "Passed · 11 Dec, 14:05" with a Check button, and a grey line saying it tries the saved merchant ID and passphrase. Below, "Check".
- **Notices** (step 3), under Check when there are any: each notice that told the site owner something ("The notices on the card", below), its time and outcome ("11 Dec, 20:12 · Failed"), then the database's words. A missed payment that can land has **Land** ("The late check"); once landed its line says "Missed · Landed".
- **Save** sends the details first (making a new account), then the passphrase if one was typed, then the state if another was chosen (Testing needs the passphrase saved). The card closes and the page reads itself again. A refusal shows on the card in the database's words.

Checked: `tools/page-check/pages/venue.mjs`, the `venue-owner` visitor (The Dive Club's owner, so the site owner) at 420 and 1280 in Chrome, and at 420 in WebKit, dark and light (`--state light`); the director (The Dive Club's admin), a player and signed out see no Payments.

## Paying online (step 2; migration `20261210131153_online_top_ups`, test `165`)

A player pays for credits with Card or Instant EFT through PayFast's **Onsite** pop-up, which opens over the site (UV, 10 Dec), with PayFast's own payment page as the fallback. **Apple Pay goes to PayFast's own page** (UV, 11 Dec): the pop-up offers cards, Instant EFT, SnapScan and Zapper but not Apple Pay (PayFast's Onsite page: "only supports credit and cheque cards, Instant EFT and Masterpass"), while its own page lists every method enabled on the account. So Checkout's first way, on every device and chosen first, is **Apple Pay and more** (UV, 11 Dec: "not exclusively Apple Pay"): `TDCPay.start({ …, ownPage: true })` posts the same signed form to PayFast's own page, where the player picks Apple Pay or any other way on the account; **Card or Instant EFT**, the pop-up, is under it. PayFast's own page cannot open in a card on our page: it answers `X-Frame-Options: DENY` (read from PayFast's sandbox, 11 Dec), so a browser shows it only as a page of its own.

**The ways' logos** (UV, 11 Dec): each way carries, under its words, small logos of what it opens, bare (no pill) and in the site's green (`--color-primary`), each file drawn through a CSS mask so one colour serves both themes (`credits-card.js`, `MARKS`, `DRAWN`, `WAY_MARKS`, `marksOf`; `.cc-way-marks`, `.cc-mark`). A logo's file is written in `credits-card.css` too (`.cc-mark-<key>`): a new logo needs its line there, as a `url()` handed in through a variable blinked out on an iPhone at every step of the light (`docs/ui.md`). **Every payment type enabled on the account** (PayFast's dashboard, Payment Types, 11 Dec), **none on both ways**: Card or Instant EFT has the cards and Instant EFT (Visa, which covers Visa Debit; Mastercard; Maestro; American Express; Instant EFT); Apple Pay and more has the rest (Apple Pay, Google Pay, Samsung Pay, Scan to Pay, SnapScan, Zapper). A type enabled or disabled on the dashboard later is changed in `WAY_MARKS` by hand. The files are in `src/resources/payments/`: Visa, Apple Pay, American Express, Google Pay and Samsung Pay from Simple Icons (CC0), cropped to their edges; SnapScan's and Zapper's from their own sites; Mastercard as its two circles in one colour, the overlap lighter. Drawn in code: Maestro, one grey circle and one green (UV), as its shape is Mastercard's; Instant EFT and Scan to Pay, an icon and the words, as PayFast's site refuses automated fetches (their own marks can replace them). Nothing else differs: the same request, notice, landing and receipt. The card shows "Paid · waiting for PayFast to confirm" until PayFast's notice lands the credits (below, "PayFast's notice").

### The request

A request paid online is a top-up like one paid at the club (`tbl_credit_top_ups`, `docs/systems/foundations.md`, "Buying credits"): the same price frozen on it, the same code and 24 hours. **`payment_connection_id` names the account it is paid into**, and only a request paid online has one (a check: paid by `payfast` exactly when it has an account). It is never cancelled (a check, and `tdc_start_top_up` and `tdc_cancel_my_top_up` leave it alone): money may already be on its way. Staff never see it on Top-ups and cannot confirm it.

**`private.tdc_land_top_up(id, method, by)`, the one lander**, is the only thing that marks a request paid and writes its ledger row: staff's Confirm payment and PayFast's notice both call it. It refuses a request already paid or cancelled, and the wrong method for the request (`payfast` for one paid online, cash or card for one at the club). It does not refuse an expired one: PayFast's notice can come after the 24 hours, and the money was taken.

**Who may pay online:** the venue's **default account** must take payments, `private.tdc_account_takes_payments(account)`: Live, or Testing and whoever may manage payments or is on the venue's staff list (`private.tdc_has_venue_role`: owner, admin, staff; migration `20261211085720_testing_pay_for_venue_staff`) (always true or false). **PayFast's live minimum is R5** (`minimum_cents` in the offer); a sandbox account has none.

| Function | Who | Does |
|---|---|---|
| `tdc_payment_offer(venue)` | signed in | `{ online, testing, minimum_cents }`, for the Add credits card |
| `tdc_start_online_top_up(venue, credits)` | signed in (not a guest) | As `tdc_start_top_up`, into the default account, which must take payments; R5 or more on a live one. Never cancels another request |
| `tdc_online_top_up_again(id)` | signed in | Try again on your own request: online, not paid, not expired, and the account still taking payments |
| `tdc_my_top_up(id)` | signed in | One of your own requests, with its `state` and, online, `payment` (the account, its mode, the venue's name, your names) |

### The edge function `payments` (`supabase/functions/payments/`)

One function, its routes after its name. Deployed with `--no-verify-jwt` (`config.toml`): PayFast's notice comes with no login, so each route checks what it needs itself.

- **`POST /start`** (`core.ts`, `start`): a signed-in player, from the site's own pages only. As the player it calls `tdc_online_top_up_again` (with an `id`) or `tdc_start_online_top_up`, so the database's rules and words decide; then, with the service key, `tdc_payments_account_secret` for the account. It builds PayFast's form (`providers/payfast.ts`: the fields in PayFast's order, blanks left out, signed with md5 over PHP-style encoding and the passphrase last), asks PayFast's Onsite for a pop-up (10 s), and returns the request, the mode, the pop-up's `uuid` (or PayFast's refusal in its words), the engine's address and the form for PayFast's own page. **The passphrase never leaves the function.** PayFast needs an email address, so a player without one is refused in words.
- **A sandbox account is refused unless the function's settings allow it** (`PAYMENTS_ALLOW_SANDBOX=1`, only in the local copy's gitignored `supabase/functions/.env`): the test system is for the local copy only (UV, 10 Dec). `PAYMENTS_PUBLIC_URL` is where PayFast can reach the function (the tunnel's address in a test session; production uses `SUPABASE_URL`).
- **`POST /notice`**: PayFast's notice, saved, checked and decided (below, "PayFast's notice").
- **`POST /check`**: Check, from the accounts card (below, "Check").
- **`POST /history`**: the late check, set off by a signed-in page (below, "The late check").
- **Where a call may come from** (`/start`, `/check`): the site's own pages, `https://thediveclub.org` and `http://localhost:8080`; with the local copy's settings (`PAYMENTS_ALLOW_SANDBOX=1`) also a tunnel's `trycloudflare.com` address and `localhost` on any port, where the page checks serve the site.
- Its pure parts are tested in Node: `npm run test:edge` (`providers/payfast.test.ts`, `core.test.ts`, with notices in `providers/payfast.fixtures.ts`; `tools/edge-tests/` lets Node load the TypeScript).

### The payment card (`scripts/pay.js`, `TDCPay`; `stylesheets/pay.css`)

The Add credits card's Checkout offers **Apple Pay and more**, then **Card or Instant EFT**, when the venue's offer says online (`credits-card.js`, `drawWays`); its button "Pay R…" closes that card and opens the payment card, a sheet of the same look: the line (credits · venue, the rand), then one state at a time.

| State | Shows | Can close |
|---|---|---|
| Starting | Dots | No |
| Paying | "With PayFast", "Finish in PayFast's window.", under PayFast's pop-up | No (the pop-up reports back) |
| Leaving | Dots, then PayFast's own page. Back from it (the page kept whole), or still here after 60 s: the request read again, then Paid, Expired or Not paid | No, until it ends |
| Checking | "Paid · waiting for PayFast to confirm" (yellow), dots, "Your credits land the moment PayFast confirms. You can close this: they still land." | Yes |
| Paid | "Credits added", "Paid · N credits added" (green), Done | Yes |
| Not paid | "Not paid", "Nothing was taken.", Try again · R… | Yes |
| Expired | "Expired · start a new one", "Nothing was taken. Start a new one to pay.", New amount | Yes |
| Failed | What went wrong, in words (`TDC (Error): …` where it is ours), Try again where it can work | Yes |

**Locked while PayFast is open** (UV's Q13): no Close, no grab, Escape and the dim do nothing, until the pop-up says paid or closed. Checking asks `tdc_my_top_up` every 4 s while the page is shown, and on Paid fires `tdc:credits-changed`. **Try again** reuses the same request while it is unpaid, so a payment never makes two requests.

**PayFast's pop-up and the card** (proved in Chrome and WebKit, 10 Dec): an open modal `<dialog>` makes the rest of the page inert, PayFast's frame with it. So while the pop-up is open the card is shown non-modal at the foot (`.pay-under`) and PayFast's layer is raised over it (`#payfast_div_container`); when the pop-up reports back the card is modal again. Moving PayFast's frame into the card was tried and rejected: Chrome loads PayFast's page twice. PayFast's `engine.css` lays its frame over the whole screen; `pay.css` keeps it inside the phone's safe areas, so in the app on an iPhone its header (total, currency, Cancel) is not up under the clock, where iOS blurs it. **The currency** is PayFast's: the form has no currency field and sends rand; with PayFast's Multi-Currency Pricing on, its page shows the buyer's currency by location (STATUS PM7).

**Without the pop-up** (no `uuid`, or not on https, or Apple Pay and more): the card posts PayFast's form to its own page, which comes back to the page it left with `?topup=<id>` (and `&paid=no` when cancelled); `pay.js` reads that on load, cleans the address and opens the card on the request. **Back from PayFast's own page instead** (PM4, 11 Dec: PayFast's page answered 500 and UV pressed Back), a phone hands back the page kept whole, the card still locked in Leaving (a request sent to PayFast's own page for Apple Pay and more is kept in `sessionStorage`, `tdc-pay-own-page`, so its Try again goes there again, back from PayFast or not); the card hears it (`pageshow`, persisted) and reads the request again, as on `?topup=` but with no word from PayFast: Paid, Expired, or Not paid with "Nothing was taken." and Try again. **A page that never arrives** (PayFast hangs, Stop pressed) ends the same way after 60 s (`LEAVE_MS`, as long as the menu waits for a page to go), so the card always ends on words and Close.

### PayFast's notice (migration `20261210135623_payment_notices`, test `168`)

PayFast tells us a payment happened by posting a notice (its ITN) to **`POST /payments/notice`** (`core.ts`, `notice`), the `notify_url` every payment form carries. It comes from PayFast's server with no login. A post that is not a notice at all (no `signature` or no `m_payment_id`) is refused with 400 and not kept.

1. **Saved first, as it came** (`tdc_payment_notice_save`): `tbl_payment_events` keeps the body, its fields, the addresses the request's headers gave (`cf-connecting-ip`, `x-real-ip`, `x-forwarded-for`), PayFast's payment id, status and amounts in cents, and the request and account its reference (`m_payment_id`, the top-up's id) names.
2. **The checks**, each kept with it as true, false, or null where not asked:

| Check | Passes when |
|---|---|
| `signature` | The MD5 of the fields **in the order received, empty ones included, up to `signature`**, PHP-encoded, then the account's passphrase, is the one sent |
| `merchant` | The notice names the account's merchant ID |
| `source` | It came from one of PayFast's addresses (`NOTICE_RANGES` in `providers/payfast.ts`: PayFast's documented ranges, the 21 addresses it added on moving to AWS in 2025 (`3.163.232.237` to `3.163.252.237`), and `13.245.74.88`, listed by no PayFast page, which sent the first live notice on 11 Dec; the first address the headers give, `cf-connecting-ip` first) |
| `amount` | Its gross amount is the request's, to the cent (the database checks this again itself) |
| `provider`, `sandbox` | The account is PayFast's; a sandbox account only where the local settings allow it |
| `validate` | PayFast's `/eng/query/validate`, sent the signed string without the passphrase, answers `VALID`. Asked only once every other check passes |

3. **Decided once** (`tdc_payment_notice_decide`), in one transaction with the landing:

| Outcome | When | Lands | The site owner told |
|---|---|---|---|
| `landed` | Every check passed, COMPLETE, the request unpaid (an expired one too) | Yes, through `private.tdc_land_top_up` | No |
| `repeat` | The same PayFast payment has landed already (PayFast sent it again) | No | No |
| `paid_twice` | A second, different PayFast payment for a request already paid (UV, 10 Dec) | No | Yes: refund it in PayFast, or add the credits by hand |
| `not_paid` | PayFast says CANCELLED (or anything but COMPLETE) | No | No |
| `failed` | A check failed (the words name which), or no PayFast payment id | No | Yes |
| `unknown` | The reference is no request of ours, or one paid at the club | No | Only when it came from PayFast's addresses |
| `error` | Our own fault: the account could not be read, PayFast's validate did not answer | No | Yes |

**Telling the site owner** (UV, 10 Dec: "me" is the site owner account): a notification each for whoever may manage the venue's payments (`private.tdc_payment_manager_players`, the same people as `private.tdc_can_manage_payments`), category `admin`, its words saying who paid what for which top-up, linking to the venue's page (its Payments card shows notices at step 3). The function then asks `notify-push` to send it, with the service key (`docs/systems/notifications.md`); a push that fails is logged and the notification stays in the tray.

**What PayFast is answered:** 200 once the notice is saved and decided, whatever the outcome (a resend would be decided the same); **500 only for a fault at our end** (not saved, not decided, `error`), so PayFast sends it again, and that is saved and decided as a new notice. Every outcome but `landed`, `repeat` and `not_paid` is logged with `console.error('[payments] notice …')`.

**Kept as it came:** a notice is never changed after its decision or deleted (a guard trigger; the decision is written under `tdc.payment_event_write`), for five years (the privacy policy's period for payment records). One PayFast payment lands once (a unique index among landed notices). No column names a player (the payer's name and email are in the body as PayFast sent them), so `private.tdc_merge_players` is untouched. Read and written only by the two functions, granted to the service key alone.

**Tested:** test `168` (the outcomes, who is told, never changed); `npm run test:edge` (the signature against one made apart from this code, PayFast's address ranges at their ends, the order of the steps, which faults answer 500); and on 10 Dec through the local edge runtime, a notice signed with the account's passphrase posted to the function: from this laptop, `failed` on source, PayFast not asked; from PayFast's address, PayFast's real sandbox validate asked and saying no to the made-up payment, `failed` on validate; `notify-push` taking the service key. **A real notice from PayFast, 11 Dec** (the test session): UV's R70 test-wallet payment on PayFast's sandbox, every check passed, `landed`; through the tunnel PayFast's address came in `cf-connecting-ip`. **On production, 11 Dec** (UV's live R10): PayFast's address came in `cf-connecting-ip` (also first in `x-forwarded-for`), `13.245.74.88`, which PayFast's docs do not list; that notice `failed` on source alone (signature, merchant and amount passed). That address and PayFast's 2025 AWS addresses were added (the set the WooCommerce PayFast plugin accepts, confirmed by PayFast to it). **The first live notice after that, 11 Dec 11:12:** UV's R10 from his personal account (staff at The Dive Club, the account in Testing), every check passed, validate included, from `13.245.74.88` in `cf-connecting-ip` again; landed in under a second, one ledger line (PayFast 348171539; PayFast's fee R2.67). **The first payment from a player's own account, 11 Dec 13:07** (Live): R10, every check passed from the same address, landed in under a second, one ledger line, and its Credits added email sent 11 seconds later (top-up M75B, PayFast 348194341).

### Check (step 3; migration `20261211062530_payment_safety_nets`, test `169`)

**Check proves an account's merchant ID and passphrase with PayFast, and Live needs it** (`checked_at`, step 1). Whoever manages the venue's payments taps **Check** on the account's screen; the card sends the venue and the account to **`POST /payments/check`** (`core.ts`, `check`):

1. As the caller, `tdc_payment_accounts(venue)`: may they manage this venue's payments, and is the account the venue's? It gives the account as it is now, its `updated_at` with it. Refused here, the passphrase is never read.
2. With the service key, the account's passphrase (`tdc_payments_account_secret`). A sandbox account is refused outside the local copy, as at Start.
3. **A signed ping to PayFast's API**, `GET https://api.payfast.co.za/ping` (`?testing=true` on the sandbox), 10 s.
4. Accepted (200), **`tdc_payment_mark_checked(account, updated_at)`** sets `checked_at`; details saved while PayFast was asked (anything saved moves `updated_at`) are not the ones that passed, so it refuses ("The details were changed while Check ran. Check again.").

The card then shows "Passed · …" and Live can be chosen, with the account as the function answered it. **A refusal changes nothing**: the card says it in words ("PayFast refused the details: the merchant ID or the passphrase is wrong (Merchant authorization failed). Nothing changed."; PayFast's 429 is "wait a few minutes"). Check tries what is **saved**: with a box changed and not saved, the card says "Save first, then Check" and asks nothing.

**The merchant key is not checked**: PayFast's API never sees it. The first payment proves it (UV, 11 Dec): the R10 in Testing, where Onsite refuses a wrong key in words before anything is taken.

**PayFast's API** (`providers/payfast.ts`, from its docs at developers.payfast.co.za/api, read 11 Dec; their pages are in the site's script, which is how they were read): one address, the sandbox the same with `?testing=true`. Four headers: `merchant-id`, `version` (`v1`), `timestamp` (South African time, `2026-12-11T14:05:00+02:00`) and `signature`. **The signature is not the payment form's**: every variable sent (the headers, the query, the body) and the passphrase, **sorted alphabetically by name, the passphrase sorted in among them**, blanks left out, each value PHP-encoded, joined with `&`, MD5; `testing` left out (`apiSignatureBase`). PayFast's PHP code sorts the same way; the docs' own Node example adds the passphrase last, against their words. Tried on 11 Dec: a ping with a wrong signature is refused 401 "Merchant authorization failed."; PayFast's shared test merchant is refused every API call, so a ping PayFast accepts needed UV's own details: **accepted on 11 Dec**, with his sandbox details on the local copy and with The Dive Club's live details on production.

**Tested:** `npm run test:edge` (the signature against strings written by hand from the docs' rule; Check's order, its refusals, the sandbox, details saved meanwhile); test `169` (only the service key marks; details saved meanwhile; Live then allowed); `tools/page-check/pages/venue.mjs` as the venue's owner, in WebKit at 420, dark and light, **with the payments function served locally** (`npx supabase functions serve --env-file supabase/functions/.env`): Check with a box changed says Save first; Check with the page check's stand-in details goes to PayFast's real API, which refuses it, and the card says so with Live still off.

### The notices on the card (step 3; the same migration, test `169`)

**Whatever told the site owner something shows on the account it concerns** (UV, 11 Dec: the last 30 days; a missed payment that can be landed stays until it is). `private.tdc_payment_account_json`, the account as the card reads it, carries `notices` (up to 20): each notice decided `failed`, `error`, `paid_twice` or `missed`, and `unknown` when it came from PayFast's addresses, newest first, a missed payment still to land first. Each gives its time, outcome, words, PayFast's payment id, amount and, for a missed one, whether its payment has landed since. A notice with no account (its reference is no request of ours) shows on the account whose merchant ID it names. Only whoever may manage the venue's payments gets the account at all (`tdc_payment_accounts`), so nobody else sees a notice. On the card each outcome is a word or two: Failed, Not checked (`error`), Paid twice, Unknown payment, Missed.

**Tested (the late check's notices: "The late check"):** test `169` (which are listed: a failed one, and an unknown one from PayFast through its merchant ID; not a landed, cancelled or 40-day-old one, nor one from elsewhere; a player gets no account); `venue.mjs`'s owner, in WebKit at 420, dark and light: the card draws every notice the database gives.

### The late check and Land (step 3; the same migration, test `169`)

**PayFast's own record of what was paid catches money whose notice never landed it** (a notice that failed a check, or never came). What it finds is flagged and the site owner is pushed; **it lands only when the site owner presses Land** (UV, 10 Dec). **On live, PayFast's history answers 403** (`docs/STATUS.md` PM5), so for now nothing reads it there: a notice that failed a check is still shown on the Payments card and pushed ("The notices on the card") but cannot be landed, and a payment whose notice never came is not found at all.

**What sets it off** (UV, 11 Dec): a page load of anyone signed in, as the pushes and receipt emails are (`TDC.flushPushes` calls `flushPaymentHistory`, `tdc.js`). The database never calls out. The page asks `tdc_payment_history_due()`; only when it is above 0 does it ask `POST /payments/history`, telling it nothing. Console only, never the page.

**When a read is due:** an account in Testing or Live has an online top-up still waiting that was made **between 30 minutes and 48 hours ago** (its 24 hours and a day more), and its history was **not read in the last hour** (`history_read_at` on the account). Most such top-ups were simply not paid (the pop-up closed), so one costs at most 48 reads, then none.

**The function** (`core.ts`, `history`): `tdc_payment_history_claim()` hands it the accounts due, each with the days to read (the oldest such top-up's day to today, South African time), and marks each read now, so a read that fails is tried again an hour later and two pages at once never read twice. Per account it reads the passphrase, then **`GET /transactions/history?from=…&to=…&limit=1000&offset=…`**, signed as Check's ping is (up to five pages). PayFast answers CSV (`historyRows`, `providers/payfast.ts`: read by its header's names, Date, Type, Party, Name, Gross, Fee, Net, "M Payment ID", "PF Payment ID"; the docs show it inside `{ "response": … }` too, and either is read). The rows of Type `FUNDS_RECEIVED` go to **`tdc_payment_history_save(account, rows)`**. An account that fails (PayFast refuses, answers something else, or a sandbox account outside the local copy) is logged and the others go on. When anything was flagged, `notify-push` sends the pushes.

**What the database flags** (each row of PayFast's that never landed, once: a unique index among missed notices). It leaves a row from the last 30 minutes (its notice may be on its way), one without PayFast's payment id, one already landed or flagged, and one whose notice already told the site owner (paid twice, or unknown from PayFast's addresses). Each it flags is a notice of its own in `tbl_payment_events`, **outcome `missed`**, the row as it came in `body`, checks `{"history": true}`, and the site owner is told (`private.tdc_payment_manager_players`, category `admin`, kind `payment_missed`, linking to the venue's page):

| PayFast's row | Title, words | Land |
|---|---|---|
| Our top-up, waiting, the same amount | "Payment never landed": "PayFast has Ann Smith's R70 for top-up K7Q2 (PayFast 3622781), which never landed. Land it on the venue's Payments card." | Yes |
| Our top-up, waiting, another amount | "Payment never landed": "…R10 from Ann Smith for top-up K7Q2, which asks R70 … refund it in PayFast, or add the credits by hand." | No |
| Our top-up, already paid by another payment | "Paid twice": "…a second payment … Nothing landed: refund it in PayFast, or add the credits by hand." | No |
| Not a top-up of ours (UV, 11 Dec: flagged too) | "Payment not from this site": "PayFast has a payment this site didn't start: R20 from Bob Walker for "Cue chalk" (PayFast 7002). Nothing landed." | No |

**Land** (`tdc_land_missed_payment`, on the card): whoever may manage the venue's payments only. It refuses a payment not ours, one that has landed since (by Land or by its notice), a top-up already paid, and another amount, each in words. Otherwise **`private.tdc_land_top_up(top-up, 'payfast', the site owner)`**, the one lander (the top-up's `paid_by` says who pressed it), then a **`landed` notice of its own** (checks `{"history": true, "by_hand": true}`): PayFast's notice coming later is decided `repeat`, and nothing lands twice. The missed notice is never changed. The card is answered with the account and draws its notices again.

**Tested:** `npm run test:edge` (the docs' CSV sample, quotes and the balance's comma; the JSON wrapper; a header that is not PayFast's; the route's order, payments received only, the sandbox, pages past 1,000, an account refused while the others go on); test `169` (due and not due, once an hour; claimed once; flagged once each way; the words; the site owner told, the payer not; Land refused for a player, a payment not ours, another amount; Land through the one lander with the owner as `paid_by`; twice refused; PayFast's notice afterwards a repeat). On the local copy, 11 Dec, with the function served: a missed payment made by hand (an online top-up of the venue owner's, two hours old, and a row of PayFast's history for it); the owner's page load set the late check off by itself, the function asked PayFast's real API, which refused the page check's stand-in passphrase, logged it and marked the account read; Land on the card in WebKit at 420, dark and light. **A real history read from PayFast's sandbox waits for UV's sandbox details** (step 3's session). **With PayFast, 11 Dec** (UV's own sandbox, the test session): a R100 whose notice was held back (the functions stopped while PayFast's pop-up was open) was flagged Missed by the late check, which read the sandbox's history, and landed by Land, one ledger line; a sandbox payment whose request a `db reset` had since deleted was flagged as one this site did not start.

## Paying for a tournament (Stage 2, pay in one step; migration `20261211115734_pay_in_one_step`, test `171`)

**A tournament's entry and a second buy-in are paid from credits at its venue; when the balance is short the player tops up exactly what is missing online and the thing is paid in the same step** (`docs/design/payments.md` §2, §6; DECISIONS 11 Dec, "Payments Stage 2: pay in one step").

- **The venue** (`private.tdc_competition_pay_venue`): the one it is played at; with several, the one chosen on it (`tbl_competitions.pay_venue_id`, still among the played-at); none, nothing is paid on the site.
- **Pay on the site** (`tbl_competitions.pay_online`): off for a new tournament until whoever runs it turns it on; it needs the venue to sell credits. `tdc_set_competition_payments(competition, pay_online, pay_venue_id, clear_venue)` and `tdc_competition_payments(competition)` (whoever runs it: the setting, the played-at venues with their credits and account, and which entries and buy-ins were paid on the site).
- **What can be paid** (`private.tdc_thing_to_pay`): a tournament's entry (a pair's or team's by any of its players, 13 Dec), interested or confirmed and unpaid, or a buy-in, with a fee, at a venue that sells credits, not cancelled or finished (the status as it reads, `private.tdc_tournament_status`, never the column: set back to Automatic after Cancelled, the column still says cancelled; PM9, migration `20261211142456`, test `174`); an interested player only while a place is free. A team's or pair's entry and league fees are marked paid by hand for now (doubles, STATUS TP2; Stage 8).
- **The player's read**, `tdc_my_entry_payment(competition)`: null without an entry; else the fee, the venue, the balance, whether the venue takes payments online, and for the entry and each buy-in `may_pay`, `why_not`, `short` and the top-up it takes (`top_up_credits`, `top_up_cents`): exactly what is missing, or R5 when less on a live account, at the venue's price, no discount.
- **Pay N credits**, `tdc_pay_with_credits(kind, id)`: the balance covers it. **Pay R…**, `tdc_start_online_payment(kind, id)`: a top-up into the venue's default account (one balance per club), naming what it pays for (`tbl_credit_top_ups.for_entry_id` or `for_buy_in_id`); a waiting one for the same thing and amount is given back. The payments function calls it as the player, as it calls `tdc_start_online_top_up`.
- **`private.tdc_pay_from_credits`, the one payer**: under the balance's lock, a ledger row of the fee (`entry` or `buy_in`, linked by `entry_id` or `buy_in_id`), the entry or buy-in marked paid with that row (`paid_ledger_id`: **paid on the site**), and the player confirmed where Paid also confirms and a place is free (announced as `tdc_set_entrant` does); a place filled meanwhile leaves them Paid on Interested.
- **The one lander** (`private.tdc_land_top_up`) calls the payer when a top-up for something lands, in the same transaction. When the thing can no longer be paid (withdrawn, paid meanwhile) the credits stay on the balance; the top-up keeps what came of it (`for_result` paid or kept, `for_words`), which `tdc_my_top_up` gives the card as `for`.
- **Paid on the site is locked**: `tdc_set_entrant` and `tdc_set_buy_in_paid` refuse to untick it; paid by hand is a plain mark, ticked and unticked as before. Money on the site keeps its record: `tdc_remove_entrant` withdraws instead of removing, `tdc_remove_buy_in` refuses, `tdc_delete_tournament` refuses ("Cancel it instead"). Try again on a top-up whose thing is paid meanwhile is refused.
- **The ledger** gains `entry`, `buy_in` and their refunds (`entry_refund`, `buy_in_refund`, each naming the payment it is made against, `refund_of`; since PM9 a payment may be refunded in parts, never past what is still paid); `tdc_my_credit_history` gives such a row its tournament (`competition`), and the account card's history says "Entry, <tournament>", "Buy-in, …", "Entry refunded, …".

**On the tournament page** (`competition.js`; step 3):

- **Pay on the site** sits on the Confirmed card's Entry settings (Q14), a switch on its own card under How players get in and over Paid confirms and Visible to public (ui-list 335), kept by the screen's Save with the rest; its words also say when the way in chosen, "I add everybody myself", shows players no Pay; "Paid at", a choice of the played-at venues, only with more than one. Its words say what players will be offered, or why not (no venue, several and none chosen, a venue that sells no credits). The settings' summary adds "Paid on the site" when on.
- **The player** (`payParts`, from `tdc_my_entry_payment`): once on the list, above the entry buttons, a yellow **Pay R…** (what the balance gives under it, "30 credits from your balance"), which starts the top-up on the payment card (`TDCPay.pay`: it first offers the ways, Apple Pay and more lit, Card or Instant EFT under it, and Pay R…); or **Pay N credits** (the balance under it), asked first; **Full** for an interested player with every place confirmed; short where the club takes no payments online, the reason in words and no Pay. An unpaid buy-in gets its own Pay the same way. Paid on the site, the grey line under the buttons says "Paid · 30 credits · Fri 14:30" in place of "Marked paid". The page reads again when the payment card closes or credits land.
- **Whoever runs it** (`tdc_competition_payments`): a site payment's Paid stays on: the list card's quick Paid says why when tapped; the player's screen reads "Paid · on the site", ticked and locked; a buy-in paid on the site has its Paid locked and no cross.

**Refunds** (step 4; migration `20261211123314_pay_in_one_step_refunds`, test `173`):

- **Refund to credits**, `tdc_refund_to_credits(kind, id)`: the venue's owner or an admin (of the venue the payment was made at), or the site owner; not whoever runs the tournament as such, nor the player (UV, 11 Dec, Q4 with Q7). `private.tdc_refund_site_payment`, the one refunder, writes under the balance's lock a row of what is still paid on the site (`entry_refund` or `buy_in_refund`, `refund_of` its latest payment) and leaves the entry or buy-in unpaid (its list and status as they were, the rest's hand mark cleared), so it may be paid again or ticked by hand. It also gives back part (`p_credits`, a lowered fee), never more than is still paid; nothing left paid makes it unpaid. Paid by hand has nothing to refund. The page offers it on the player's screen under "Paid · on the site", and beside a buy-in paid on the site, asked first, where `tdc_competition_payments` says `may_refund`; done, the Paid switch is as for any entry.
- **A cancelled tournament** gives back at once every entry and buy-in paid on the site for it (the design's "The club cancels the event"; reason "Tournament cancelled"), by a trigger on `tbl_competitions`, whoever cancels it: it fires whenever the tournament becomes Cancelled by hand (cancelled and set by hand now, not both before), so cancelling again after Automatic refunds what was paid since (PM9, migration `20261211142456`, test `174`). A hand mark is left as it was. **The Status card warns first** (UV, 11 Dec): while any entry or buy-in is paid on the site, the line over Cancel, and its question, add "1 payment made on the site goes back as credits at once." ("N payments …"). The same trigger then tells whoever runs it how much went back, and the rest of the list that it is cancelled; after Uncancel the refunds stay refunded, and those refunded are told they can pay again (PM10; `docs/systems/notifications.md`, "A tournament cancelled, and back on").
- **The player is told** (UV, 11 Dec; migration `20261211125300_refund_notice`): each refund sends a notification (`docs/systems/notifications.md`, "Refunds"), "50 credits back for Summer Singles", "It was cancelled. They are on your balance at The Dive Club." (or "Your entry was refunded to your balance at …"), opening the tournament's page.

**A changed fee** (PM9, 11 Dec; migration `20261211143648_pm9_fee_changed`, test `175`; DECISIONS 11 Dec, "Payments: a tournament's fee changed after people paid"):

- **What is owed** is the fee now less what was paid on the site, counted from the ledger (`private.tdc_site_paid`: its payments less its refunds). Paid by hand owes nothing whatever the fee. `private.tdc_thing_to_pay` gives `fee` as what paying it now takes (the fee, or the rest), with `entry_fee`, `paid_credits`, `owes` and `rest_paid`; `tdc_my_entry_payment` passes them on.
- **Raised** (20 to 30): the entry stays paid, on its list and in its place. The player reads "Paid 20 of 30 credits" with Pay 10 credits (or Pay R… when short), asked "Pay 10 credits for the rest of your entry?"; paying it is a payment of its own ("The rest of your entry to … paid"), changing neither when they first paid nor their list. Each who paid on the site and now owes is told by the trigger (`entry_fee_raised`, `buy_in_fee_raised`: "10 more credits for Summer Singles"), but not one who withdrew or whose rest is marked paid by hand.
- **The rest paid by hand** (`rest_paid_at` on `tbl_entries` and `tbl_entry_buy_ins`, `tdc_set_rest_paid(kind, id, paid)`, whoever runs it): marked while it owes, on a payment made on the site only; it then owes nothing more whatever the fee does next. On the player's screen a switch under Paid, "The other 10 paid by hand"; on a buy-in a small one beside its Paid, "Other 10 by hand".
- **Lowered** (30 to 20): what each paid on the site past the new fee goes back at once through the one refunder, reason `Fee lowered`, and the player is told ("10 credits back for …", "The entry fee was lowered to 20 credits. They are on your balance at …"). Lowered to 0, everything goes back and it is unpaid.
- **Both** are a trigger on `tbl_competitions.entry_fee_credits` (`tbl_competitions_fee_changed`), whoever changes it; it runs after the cancel refund, so a write that does both leaves nothing to do. Buy-ins follow the same rule.
- **The director** (`tdc_competition_payments`: `site_paid`, what each entry and buy-in paid on the site and whether its rest is marked, and `paid_by_hand`): typing a new fee on Entry settings says under it what Save will do ("Saving asks for the rest on 1 payment made on the site, 10 credits each, and tells each player.", "Saving gives back 10 credits at once, …", "1 marked paid by hand stays paid: collect the difference yourself."), and the card's line after Save says what was done. Their screen of a player reads "Paid 20 of 30 · on the site"; a buy-in "Paid 20 of 30".

## Paying for an order (Stage 2, step 2; migration `20261211120700_pay_in_one_step_shop`, test `172`)

**The shop's checkout, short of credits where the club takes payments online, says Pay R… for what is short, with "N from your credits." under it, in place of "You need N more credits" and Add credits** (`docs/design/payments.md` §8). Credits is then the way chosen first. At the club is unchanged.

- **Pay R…** calls `tdc_place_order` with `pay_with` `online`: refused when the credits cover it or the club does not take payments online. The cart becomes an order with status **`waiting`** (pay_with `credits`, no ledger row yet) and a top-up for what is short at the club's default account (`tbl_credit_top_ups.for_order_id`), by the same rule as an entry: exactly what is short, R5 at least on a live account, the rest left as credits (`private.tdc_top_up_for_short`; one maker for both, `private.tdc_make_online_top_up`). The order's read carries the top-up (`top_up`), and the page opens the payment card on it.
- **A waiting order is the player's alone**: staff lists show placed, preparing and ready only, so it is not made; no Order placed email yet. **When the payment lands**, the payer (`private.tdc_pay_from_credits`, kind `order`) pays it from the credits under the balance's lock: an `order` ledger row, the order **placed** with the time it was paid (its collect-by date counted from then), and its Order placed email queued. The player may cancel a waiting order (nothing was taken).
- **24 hours** (UV, 11 Dec): a waiting order not paid by then reads as cancelled (`state` `expired`, "Not paid · cancelled"); it is set cancelled when the player next uses Pay R…. A payment landing on a cancelled or expired order leaves its credits on the balance, with the words why (`for_words`); Try again on it is refused.
- **The order card** (`shop-order.js`) shows a waiting order with "Waiting for payment", Try again · R… (the same request, on the payment card) and Cancel order; no QR or steps until it is placed. The account card's Orders say "Waiting for payment" or "Not paid".
- **The payment card for something** (`TDCPay.pay(topUp, { venueName, done })`, `pay.js`): a request the database made, started as Try again starts one (the payments function with its id). Its lines say what it pays for above what is paid online; landed, the title is "Order placed" (or "Paid") with the payer's words, or "Credits added" when the credits stayed. `done` runs when it closes: the shop opens the order card again then, placed or still waiting.

### Testing with PayFast's test system

Only on the local copy, through a temporary tunnel (UV, 10 Dec): **`tools/pay-tunnel/README.md`**. `start.mjs` puts the site and the local Supabase behind one `https://….trycloudflare.com` address (`proxy.mjs`), where `supabaseClient.js` (`TDC_TUNNEL`) talks to the local database and no service worker is registered. **`tools/pay-tunnel/check.mjs`** rehearses the payment card headless in Chrome and WebKit with PayFast's real `engine.js` and a stand-in for its payment page (PayFast's shared test merchant refuses its documented passphrase, so a real pop-up needs UV's own sandbox account, proved with it on 11 Dec); its credits land through a notice saved and decided with its checks passed. Run D fails PayFast's own page: Back to the page kept whole (headless WebKit keeps no page on Back, so the browser's signal is sent by the check; the real Back is proved on a phone) and a page that never arrives, each ending on Not paid with Close.
