# Payments

How online payments work, as built. The design and the stages still to build are `docs/design/payments.md`; what is left is `docs/STATUS.md` P4; the why is DECISIONS (10 Dec, "Payments: every payment buys credits; each club its own account", and after). Updated in place at each stage.

**Built so far: Stage 1, step 1 (10 Dec), a venue's payment accounts and their card; step 2 (10 Dec): paying online from the Add credits card, the payments edge function, the payment card and PayFast's notice, which lands the credits (its test session with a real PayFast test payment passed on 11 Dec); and of step 3, the safety nets (11 Dec), Check and the notices on the card.** The late check is still to build (`docs/STATUS.md` P4).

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
| Testing | Whoever may manage payments only: on production, the site owner's real R10 before anyone else sees Pay | Merchant ID, key and passphrase |
| Live | Everybody | The three, and a passed Check |
| Paused | Nobody: Pay hidden everywhere at the venue | The three |

The database holds both rules (two check constraints) and `tdc_set_payment_state` says them in words. **A change to the merchant ID, the key, the passphrase or Sandbox/Live clears the Check and takes a live account back to Testing** (Claude's, agreed in the plan of 10 Dec): the details Check passed are no longer the ones in use.

**Test payments run only on the local copy** (UV, 10 Dec). The database cannot tell which copy it is, so: the card offers Sandbox only on the local copy (`TDC_LOCAL_DB`), and the payments edge function refuses a sandbox account unless its local settings allow it ("Paying online"). On production, "Testing" means the live details with Pay shown only to the site owner.

**The Dive Club starts with one account**, "The Dive Club", Live mode, Not connected, its default (seeded by the migration).

### The passphrase

A secret (CLAUDE.md §1). `tdc_set_payment_passphrase` puts it into Vault (`vault.create_secret`, then `vault.update_secret` for a new one), named `payments:<account id>`. Nothing returns it to a page: the card's read says only `passphrase_saved`. **`tdc_payments_account_secret(account)` is the one way back out**, for the payments edge function: in `public` because the function calls it over the API, but granted to `service_role` alone (as `tdc_claim_pushes`), so the browser can never call it. Vault keeps it encrypted at rest. Once saved, the card shows "Saved" with Change; Change opens an empty box.

### Who may manage them

**`private.tdc_can_manage_payments(venue)`, the one place** (CLAUDE.md §5, idea 4): the site owner (The Dive Club's owner, admin@thediveclub.org in production), for now, at every venue, since UV sets each club up himself (the design's §4). Stage 5 widens it to a club's owner, and `private.tdc_payment_manager_players` with it (who is told when a notice goes wrong, as players: the same people). It is also who sees Pay while an account is in Testing, and who gets the push when a notice goes wrong ("PayFast's notice"; UV, 10 Dec: "me" is the site owner account).

### The functions

| Function | Who | Does |
|---|---|---|
| `tdc_payment_accounts(venue)` | signed in | `{ may_manage, accounts }`. Anybody who may not manage them gets `may_manage: false` and no accounts (not a refusal, so a page can simply ask) |
| `tdc_save_payment_account(account, venue, name, mode, merchant_id, merchant_key, make_default)` | manager | Adds an account (account null) or saves one. Trims the name and key and takes the spaces out of the merchant ID; refuses a merchant ID that is not digits or a key that is not letters and digits; refuses a connected account losing its ID or key. `make_default` moves the default here; the default is only ever moved, never turned off, so a venue with accounts always has one |
| `tdc_set_payment_passphrase(account, passphrase)` | manager | Into Vault (above). Refuses one with a space or line break at an end, or a control character |
| `tdc_set_payment_state(account, state)` | manager | The states' rules, in words |
| `tdc_payments_account_secret(account)` | service key only | The account with its passphrase, for the edge function |
| `tdc_payment_mark_checked(account, updated_at)` | service key only | Sets `checked_at` once PayFast accepted the details ("Check", below); refuses if the account's `updated_at` is no longer the one read before PayFast was asked. Leaves `updated_at` alone |

The table has RLS on and no policies, and nothing is granted to `anon` or `authenticated`: every read and write is one of the functions. No column names a player, so `private.tdc_merge_players` is untouched.

## The accounts card (`scripts/parts/payments.js`, `TDCPayments`; `parts.css`, `.pay-*`)

**Opened from a venue's page** (UV, 10 Dec; at Stage 2 an event's entries pop-up will open the same card from its "Which account" row). The venue page (`venue.js`, `renderPayments`) asks `tdc_payment_accounts` beside its other reads when somebody is signed in, and shows a **Payments** heading after Tables, a row an account with its state ("Testing · Sandbox · Default"), only when `may_manage`. A tap opens the pop-up card (`TDCCard`) at that account; with none yet, the row is Add an account.

- **The list:** a row that opens (`TDCParts.openRow`) per account, Add an account, and "Only the site owner sees this, for now."
- **An account:** Name, Merchant ID, Merchant key (each with where to find it in PayFast), the passphrase (a password box, or "Saved" with Change), PayFast: Sandbox / Live as choice buttons (Sandbox on the local copy only, or where an account already is), the default (a line saying so, or a Make this the default switch), and State as choice buttons, Live off until Check has passed, a grey line under it saying what the chosen state offers.
- **Check with PayFast** (under State, on a saved account): "Not checked yet" or "Passed · 11 Dec, 14:05" with a Check button, and a grey line saying it tries the saved merchant ID and passphrase. Below, "Check".
- **Notices** (step 3), under Check when there are any: each notice that told the site owner something ("The notices on the card", below), its time and outcome ("11 Dec, 20:12 · Failed"), then the database's words.
- **Save** sends the details first (making a new account), then the passphrase if one was typed, then the state if another was chosen (Testing needs the passphrase saved). The card closes and the page reads itself again. A refusal shows on the card in the database's words.

Checked: `tools/page-check/pages/venue.mjs`, the `venue-owner` visitor (The Dive Club's owner, so the site owner) at 420 and 1280 in Chrome, and at 420 in WebKit, dark and light (`--state light`); the director (The Dive Club's admin), a player and signed out see no Payments.

## Paying online (step 2; migration `20261210131153_online_top_ups`, test `165`)

A player pays for credits with Card or Instant EFT through PayFast's **Onsite** pop-up, which opens over the site (UV, 10 Dec), with PayFast's own payment page as the fallback. The card shows "Paid · waiting for PayFast to confirm" until PayFast's notice lands the credits (below, "PayFast's notice").

### The request

A request paid online is a top-up like one paid at the club (`tbl_credit_top_ups`, `docs/systems/foundations.md`, "Buying credits"): the same price frozen on it, the same code and 24 hours. **`payment_connection_id` names the account it is paid into**, and only a request paid online has one (a check: paid by `payfast` exactly when it has an account). It is never cancelled (a check, and `tdc_start_top_up` and `tdc_cancel_my_top_up` leave it alone): money may already be on its way. Staff never see it on Top-ups and cannot confirm it.

**`private.tdc_land_top_up(id, method, by)`, the one lander**, is the only thing that marks a request paid and writes its ledger row: staff's Confirm payment and PayFast's notice both call it. It refuses a request already paid or cancelled, and the wrong method for the request (`payfast` for one paid online, cash or card for one at the club). It does not refuse an expired one: PayFast's notice can come after the 24 hours, and the money was taken.

**Who may pay online:** the venue's **default account** must take payments, `private.tdc_account_takes_payments(account)`: Live, or Testing and whoever may manage payments (always true or false). **PayFast's live minimum is R5** (`minimum_cents` in the offer); a sandbox account has none.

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
- **Where a call may come from** (`/start`, `/check`): the site's own pages, `https://thediveclub.org` and `http://localhost:8080`; with the local copy's settings (`PAYMENTS_ALLOW_SANDBOX=1`) also a tunnel's `trycloudflare.com` address and `localhost` on any port, where the page checks serve the site.
- Its pure parts are tested in Node: `npm run test:edge` (`providers/payfast.test.ts`, `core.test.ts`, with notices in `providers/payfast.fixtures.ts`; `tools/edge-tests/` lets Node load the TypeScript).

### The payment card (`scripts/pay.js`, `TDCPay`; `stylesheets/pay.css`)

The Add credits card's Checkout offers **Card or Instant EFT** first when the venue's offer says online (`credits-card.js`, `drawWays`); its button "Pay R…" closes that card and opens the payment card, a sheet of the same look: the line (credits · venue, the rand), then one state at a time.

| State | Shows | Can close |
|---|---|---|
| Starting | Dots | No |
| Paying | "With PayFast", "Finish in PayFast's window.", under PayFast's pop-up | No (the pop-up reports back) |
| Leaving | Dots, then PayFast's own page | No |
| Checking | "Paid · waiting for PayFast to confirm" (yellow), dots, "Your credits land the moment PayFast confirms. You can close this: they still land." | Yes |
| Paid | "Credits added", "Paid · N credits added" (green), Done | Yes |
| Not paid | "Not paid", "Nothing was taken.", Try again · R… | Yes |
| Expired | "Expired · start a new one", "Nothing was taken. Start a new one to pay.", New amount | Yes |
| Failed | What went wrong, in words (`TDC (Error): …` where it is ours), Try again where it can work | Yes |

**Locked while PayFast is open** (UV's Q13): no Close, no grab, Escape and the dim do nothing, until the pop-up says paid or closed. Checking asks `tdc_my_top_up` every 4 s while the page is shown, and on Paid fires `tdc:credits-changed`. **Try again** reuses the same request while it is unpaid, so a payment never makes two requests.

**PayFast's pop-up and the card** (proved in Chrome and WebKit, 10 Dec): an open modal `<dialog>` makes the rest of the page inert, PayFast's frame with it. So while the pop-up is open the card is shown non-modal at the foot (`.pay-under`) and PayFast's layer is raised over it (`#payfast_div_container`); when the pop-up reports back the card is modal again. Moving PayFast's frame into the card was tried and rejected: Chrome loads PayFast's page twice.

**Without the pop-up** (no `uuid`, or not on https): the card posts PayFast's form to its own page, which comes back to the page it left with `?topup=<id>` (and `&paid=no` when cancelled); `pay.js` reads that on load, cleans the address and opens the card on the request.

### PayFast's notice (migration `20261210135623_payment_notices`, test `168`)

PayFast tells us a payment happened by posting a notice (its ITN) to **`POST /payments/notice`** (`core.ts`, `notice`), the `notify_url` every payment form carries. It comes from PayFast's server with no login. A post that is not a notice at all (no `signature` or no `m_payment_id`) is refused with 400 and not kept.

1. **Saved first, as it came** (`tdc_payment_notice_save`): `tbl_payment_events` keeps the body, its fields, the addresses the request's headers gave (`cf-connecting-ip`, `x-real-ip`, `x-forwarded-for`), PayFast's payment id, status and amounts in cents, and the request and account its reference (`m_payment_id`, the top-up's id) names.
2. **The checks**, each kept with it as true, false, or null where not asked:

| Check | Passes when |
|---|---|
| `signature` | The MD5 of the fields **in the order received, empty ones included, up to `signature`**, PHP-encoded, then the account's passphrase, is the one sent |
| `merchant` | The notice names the account's merchant ID |
| `source` | It came from one of PayFast's addresses (`NOTICE_RANGES` in `providers/payfast.ts`: the first address the headers give, `cf-connecting-ip` first) |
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

**Tested:** test `168` (the outcomes, who is told, never changed); `npm run test:edge` (the signature against one made apart from this code, PayFast's address ranges at their ends, the order of the steps, which faults answer 500); and on 10 Dec through the local edge runtime, a notice signed with the account's passphrase posted to the function: from this laptop, `failed` on source, PayFast not asked; from PayFast's address, PayFast's real sandbox validate asked and saying no to the made-up payment, `failed` on validate; `notify-push` taking the service key. **A real notice from PayFast, 11 Dec** (the test session): UV's R70 test-wallet payment on PayFast's sandbox, every check passed, `landed`; through the tunnel PayFast's address came in `cf-connecting-ip`. **Not yet:** which header carries it on production, behind Supabase's gateway (each notice keeps them all; look at the R10's `source` at step 4).

### Check (step 3; migration `20261211062530_payment_safety_nets`, test `169`)

**Check proves an account's merchant ID and passphrase with PayFast, and Live needs it** (`checked_at`, step 1). Whoever manages the venue's payments taps **Check** on the account's screen; the card sends the venue and the account to **`POST /payments/check`** (`core.ts`, `check`):

1. As the caller, `tdc_payment_accounts(venue)`: may they manage this venue's payments, and is the account the venue's? It gives the account as it is now, its `updated_at` with it. Refused here, the passphrase is never read.
2. With the service key, the account's passphrase (`tdc_payments_account_secret`). A sandbox account is refused outside the local copy, as at Start.
3. **A signed ping to PayFast's API**, `GET https://api.payfast.co.za/ping` (`?testing=true` on the sandbox), 10 s.
4. Accepted (200), **`tdc_payment_mark_checked(account, updated_at)`** sets `checked_at`; details saved while PayFast was asked (anything saved moves `updated_at`) are not the ones that passed, so it refuses ("The details were changed while Check ran. Check again.").

The card then shows "Passed · …" and Live can be chosen, with the account as the function answered it. **A refusal changes nothing**: the card says it in words ("PayFast refused the details: the merchant ID or the passphrase is wrong (Merchant authorization failed). Nothing changed."; PayFast's 429 is "wait a few minutes"). Check tries what is **saved**: with a box changed and not saved, the card says "Save first, then Check" and asks nothing.

**The merchant key is not checked**: PayFast's API never sees it. The first payment proves it (UV, 11 Dec): the R10 in Testing, where Onsite refuses a wrong key in words before anything is taken.

**PayFast's API** (`providers/payfast.ts`, from its docs at developers.payfast.co.za/api, read 11 Dec; their pages are in the site's script, which is how they were read): one address, the sandbox the same with `?testing=true`. Four headers: `merchant-id`, `version` (`v1`), `timestamp` (South African time, `2026-12-11T14:05:00+02:00`) and `signature`. **The signature is not the payment form's**: every variable sent (the headers, the query, the body) and the passphrase, **sorted alphabetically by name, the passphrase sorted in among them**, blanks left out, each value PHP-encoded, joined with `&`, MD5; `testing` left out (`apiSignatureBase`). PayFast's PHP code sorts the same way; the docs' own Node example adds the passphrase last, against their words. Tried on 11 Dec: a ping with a wrong signature is refused 401 "Merchant authorization failed."; PayFast's shared test merchant is refused every API call, so **a ping PayFast accepts waits for UV's own sandbox details** (the step's test session).

**Tested:** `npm run test:edge` (the signature against strings written by hand from the docs' rule; Check's order, its refusals, the sandbox, details saved meanwhile); test `169` (only the service key marks; details saved meanwhile; Live then allowed); `tools/page-check/pages/venue.mjs` as the venue's owner, in WebKit at 420, dark and light, **with the payments function served locally** (`npx supabase functions serve --env-file supabase/functions/.env`): Check with a box changed says Save first; Check with the page check's stand-in details goes to PayFast's real API, which refuses it, and the card says so with Live still off.

### The notices on the card (step 3; the same migration, test `169`)

**Whatever told the site owner something shows on the account it concerns** (UV, 11 Dec: the last 30 days; a missed payment that can be landed stays until it is). `private.tdc_payment_account_json`, the account as the card reads it, carries `notices` (up to 20): each notice decided `failed`, `error`, `paid_twice` or `missed`, and `unknown` when it came from PayFast's addresses, newest first, a missed payment still to land first. Each gives its time, outcome, words, PayFast's payment id, amount and, for a missed one, whether its payment has landed since. A notice with no account (its reference is no request of ours) shows on the account whose merchant ID it names. Only whoever may manage the venue's payments gets the account at all (`tdc_payment_accounts`), so nobody else sees a notice. On the card each outcome is a word or two: Failed, Not checked (`error`), Paid twice, Unknown payment, Missed.

**Tested:** test `169` (which are listed: a failed one, and an unknown one from PayFast through its merchant ID; not a landed, cancelled or 40-day-old one, nor one from elsewhere; a player gets no account); `venue.mjs`'s owner, in WebKit at 420, dark and light: the card draws every notice the database gives.

### Testing with PayFast's test system

Only on the local copy, through a temporary tunnel (UV, 10 Dec): **`tools/pay-tunnel/README.md`**. `start.mjs` puts the site and the local Supabase behind one `https://….trycloudflare.com` address (`proxy.mjs`), where `supabaseClient.js` (`TDC_TUNNEL`) talks to the local database and no service worker is registered. **`tools/pay-tunnel/check.mjs`** rehearses the payment card headless in Chrome and WebKit with PayFast's real `engine.js` and a stand-in for its payment page (PayFast's shared test merchant refuses its documented passphrase, so a real pop-up needs UV's own sandbox account, proved with it on 11 Dec); its credits land through a notice saved and decided with its checks passed.
