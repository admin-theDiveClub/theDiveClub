# Payments

How online payments work, as built. The design and the stages still to build are `docs/design/payments.md`; what is left is `docs/STATUS.md` P4; the why is DECISIONS (10 Dec, "Payments: every payment buys credits; each club its own account", and after). Updated in place at each stage.

**Built so far: Stage 1, step 1 (10 Dec): a venue's payment accounts and their card.** Paying (the edge function, the Add credits card, PayFast's notice) comes in step 2.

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

**Test payments run only on the local copy** (UV, 10 Dec). The database cannot tell which copy it is, so: the card offers Sandbox only on the local copy (`TDC_LOCAL_DB`), and the payments edge function (step 2) will refuse a sandbox account unless its local settings allow it. On production, "Testing" means the live details with Pay shown only to the site owner.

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
