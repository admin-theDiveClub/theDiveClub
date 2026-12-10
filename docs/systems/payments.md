# Payments

How online payments work, as built. The design and the stages still to build are `docs/design/payments.md`; what is left is `docs/STATUS.md` P4; the why is DECISIONS (10 Dec, "Payments: every payment buys credits; each club its own account", and after). Updated in place at each stage.

**Built so far: Stage 1, step 1 (10 Dec), a venue's payment accounts and their card; and step 2 up to PayFast's notice: paying online from the Add credits card, the payments edge function and the payment card.** The notice, which lands the credits, is next.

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

**`private.tdc_can_manage_payments(venue)`, the one place** (CLAUDE.md §5, idea 4): the site owner (The Dive Club's owner, admin@thediveclub.org in production), for now, at every venue, since UV sets each club up himself (the design's §4). Stage 5 widens this function alone to a club's owner. It is also who sees Pay while an account is in Testing, and who will get the push when a notice fails (UV, 10 Dec: "me" is the site owner account).

### The functions

| Function | Who | Does |
|---|---|---|
| `tdc_payment_accounts(venue)` | signed in | `{ may_manage, accounts }`. Anybody who may not manage them gets `may_manage: false` and no accounts (not a refusal, so a page can simply ask) |
| `tdc_save_payment_account(account, venue, name, mode, merchant_id, merchant_key, make_default)` | manager | Adds an account (account null) or saves one. Trims the name and key and takes the spaces out of the merchant ID; refuses a merchant ID that is not digits or a key that is not letters and digits; refuses a connected account losing its ID or key. `make_default` moves the default here; the default is only ever moved, never turned off, so a venue with accounts always has one |
| `tdc_set_payment_passphrase(account, passphrase)` | manager | Into Vault (above). Refuses one with a space or line break at an end, or a control character |
| `tdc_set_payment_state(account, state)` | manager | The states' rules, in words |
| `tdc_payments_account_secret(account)` | service key only | The account with its passphrase, for the edge function |

The table has RLS on and no policies, and nothing is granted to `anon` or `authenticated`: every read and write is one of the functions. No column names a player, so `private.tdc_merge_players` is untouched.

## The accounts card (`scripts/parts/payments.js`, `TDCPayments`; `parts.css`, `.pay-*`)

**Opened from a venue's page** (UV, 10 Dec; at Stage 2 an event's entries pop-up will open the same card from its "Which account" row). The venue page (`venue.js`, `renderPayments`) asks `tdc_payment_accounts` beside its other reads when somebody is signed in, and shows a **Payments** heading after Tables, a row an account with its state ("Testing · Sandbox · Default"), only when `may_manage`. A tap opens the pop-up card (`TDCCard`) at that account; with none yet, the row is Add an account.

- **The list:** a row that opens (`TDCParts.openRow`) per account, Add an account, and "Only the site owner sees this, for now."
- **An account:** Name, Merchant ID, Merchant key (each with where to find it in PayFast), the passphrase (a password box, or "Saved" with Change), PayFast: Sandbox / Live as choice buttons (Sandbox on the local copy only, or where an account already is), the default (a line saying so, or a Make this the default switch), and State as choice buttons, Live off until Check has passed, a grey line under it saying what the chosen state offers.
- **Save** sends the details first (making a new account), then the passphrase if one was typed, then the state if another was chosen (Testing needs the passphrase saved). The card closes and the page reads itself again. A refusal shows on the card in the database's words.

Checked: `tools/page-check/pages/venue.mjs`, the `venue-owner` visitor (The Dive Club's owner, so the site owner) at 420 and 1280 in Chrome, and at 420 in WebKit, dark and light (`--state light`); the director (The Dive Club's admin), a player and signed out see no Payments.

## Paying online (step 2; migration `20261210131153_online_top_ups`, test `165`)

A player pays for credits with Card or Instant EFT through PayFast's **Onsite** pop-up, which opens over the site (UV, 10 Dec), with PayFast's own payment page as the fallback. **Built: everything up to PayFast's notice.** The notice, which lands the credits, is step 2's second part: until it is built, a payment shows "Paid · waiting for PayFast to confirm".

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
- Its pure parts are tested in Node: `npm run test:edge` (`providers/payfast.test.ts`, `core.test.ts`; `tools/edge-tests/` lets Node load the TypeScript).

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

### Testing with PayFast's test system

Only on the local copy, through a temporary tunnel (UV, 10 Dec): **`tools/pay-tunnel/README.md`**. `start.mjs` puts the site and the local Supabase behind one `https://….trycloudflare.com` address (`proxy.mjs`), where `supabaseClient.js` (`TDC_TUNNEL`) talks to the local database and no service worker is registered. **`tools/pay-tunnel/check.mjs`** rehearses the payment card headless in Chrome and WebKit with PayFast's real `engine.js` and a stand-in for its payment page (PayFast's shared test merchant refuses its documented passphrase, so a real pop-up needs UV's own sandbox account).
