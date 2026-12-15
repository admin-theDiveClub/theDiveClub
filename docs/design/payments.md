# Payments — design and build plan

Settled direction (UV, 10 Dec 2026). This is the one document UV reads through before any of it is built (DECISIONS 3 Nov, "Payments before spending, designed as one"). It takes over the shop's Stage 6 (`docs/design/shop.md`).

Built in stages, **one stage per chat** (§12). UV opens a fresh chat and says "Read `docs/design/payments.md` and do Stage N." Each stage reads this file, `CLAUDE.md`, `docs/STATUS.md` and `docs/systems/foundations.md` ("Buying credits", the shop sections), asks its questions from §13, plans, waits for the go-ahead, builds, tests and documents (CLAUDE.md §3). Nothing from a later stage is built early.

**Claude's** marks a choice Claude made that UV has not yet confirmed. Everything else in §1 is UV's.

---

## 0. Changed 12 Dec: other clubs take money directly

*(UV; DECISIONS 12 Dec, "Other clubs take money directly". Where a section below says otherwise of a club other than The Dive Club, this section wins. Those sections are rewritten when PM12 is designed with UV.)*

| | The Dive Club | Every other club |
|---|---|---|
| What a payment is | Credits, spent on the thing | Money for the thing itself, in rand |
| A player's balance | Yes | None |
| Gateway | PayFast | The club's own; **iKhokha first** (UV, 12 Dec), others when a club needs one |
| What can be paid for | Entries, buy-ins, orders, credits | Select things the club allows (which, asked of UV) |
| Shop and till | Yes | Not offered for now |
| Refunds | To credits at once | The club's, in its own gateway; the site says who is owed one (*Claude's*) |
| Policies | The site's policy pages | Set by the owner in the venue's settings menu, one attached to each payment allowed |
| Service charge (DECISIONS 12 Dec) | Yes | Yes, the same |

**What still stands for them:** each club is paid into its own account, never UV's (§3); the secret in Vault (§4); every notice kept and checked, and one payment landing once (§5); a director can always mark Paid by hand.

**What is written for PayFast or credits today, and has to change:** the database's `provider` allows only `payfast`; the payments function (`core.ts`) knows only PayFast's start, check, notice and history; the payment card (`pay.js`) opens PayFast's pop-up; the accounts card asks for PayFast's merchant ID, key and passphrase; a payment is always a credits top-up (`tbl_credit_top_ups`), and "paid on the site" is a credits ledger row; an entry fee is in credits (`entry_fee_credits`). On 12 Dec no tournament or season at another club has a fee, so nothing there needs converting.

### iKhokha, the first gateway for other clubs

Read 12 Dec in a browser: its developer documentation (`developer.ikhokha.com/overview`, which refuses automated reading), its help centre, its terms (`ikhokha.com/terms-and-conditions`) and its code samples (`github.com/ikhokha/ik-pay-api-examples`).

| | PayFast (as built) | iKhokha |
|---|---|---|
| What the club copies from its dashboard | Merchant ID, key, passphrase | Application Key (the ID) and Application Secret: iK Dashboard, Integrations, Payment API, Generate |
| Where the player pays | A pop-up over the page | iKhokha's own page, then back to ours (a page each for paid, failed and cancelled) |
| Ways to pay | Cards, wallets, Instant EFT | Cards, Instant EFT, Google Pay, Apple Pay (the API page's own FAQ leaves Apple Pay out) |
| Our reference on the payment | Yes | Yes (`externalTransactionID`) |
| The notice | Repeated until answered; carries the amount and fee | Sent once, signed; SUCCESS or FAILURE, our reference, no amount or fee |
| Asking about a payment later | The day's history | One payment by our reference or theirs, or every payment between two dates; each with its status and amount |
| Test mode | Sandbox | **None**: `mode` is `live` throughout, and its sample says only live works for now. Trying it takes a real account and a few rand |
| Refunds | Not used (back to credits) | No API. Card: by hand in the club's iK Dashboard, whole or part. **Instant EFT: the club pays it back itself, by bank transfer or cash** (its terms, 66.13). Apple Pay: not in the dashboard, ask its support |
| Smallest and largest payment | R5 | None published; the merchant may not set its own (32.4.7) |
| Fees, without VAT | Card 3.2% + R2; a payout R8.70 | South African card 2.85%, foreign card 3.25%, Instant EFT 2%; payouts R2.50 a day; no monthly fee found |

**What it means (Claude's):** the site starts the payment on our server and sends the player to iKhokha's page; "Paid" shows only after the server has asked iKhokha and the status and amount match. Because the notice comes once, the late check is part of the first build, not a safety net added later. The refund list says how each player paid, since an Instant EFT one is paid back by the club. A R100 entry by card costs the club R3.28 with VAT.

**What its terms ask of the club, for the venue's settings menu:** the club shown as the seller wherever the player pays, with its contact name, phone, address and email, its terms of sale, and who answers a complaint (50.2 to 50.4). A club may not take payments on behalf of others (4.6.7), so each club has its own account.

**For whoever builds it:**

- Start: POST `https://api.ikhokha.com/public-api/v1/api/payment`, the amount in cents; the answer's `paylinkUrl` is where the player goes.
- Headers `IK-APPID` and `IK-SIGN`. The signature is HMAC-SHA256, in hex, keyed with the secret, over the URL's path followed by the exact body sent, after a backslash is put before every backslash and quote in it. The formula printed in the documentation leaves that step out; every code sample does it.
- The notice is signed the same way over our callback's path, so the reference goes in the path or is read from the body, never in a query string.
- A link is made afresh for each try. A failed or pending payment's status word is not documented; find it on the real account.
- `getStatus/external?externalReference=` and `payments/history?startDate=&endDate=` are the checks. Whether they are signed is not said; the documentation says requests must be.

**Not known:** whether the notice is tried again when our server misses it (it says one time), whether a refund returns the fee.

**A service charge added on top is against its terms, and PayFast's** (DECISIONS 12 Dec, "a service charge"; STATUS PM11).

---

## 1. What UV decided (10 Dec)

| # | Decision |
|---|---|
| 1 | **PayFast:** The Dive Club's account is approved and ready to take payments |
| 2 | **Every payment buys credits.** A thing is paid only from a credit balance at its venue. When the balance is short, the player tops up and pays in one step, so it feels like paying for the event itself |
| 3 | **The shop is also the bar's till** (the in-store point of sale) |
| 4 | **Other clubs are paid into their own payment account**, connected to the site. The end goal: a club sets up an account with us and connects its own details for its payment provider. For now UV sets up each club himself; **Basil's and Billiard Café** have agreed |
| 5 | **A club that takes payments through the site pays a fee and carries every cost that comes with them.** Put in writing (§9) |
| 6 | **UV's fee exists**; how it is charged is decided during the build |
| 7 | **Each event carries its own payment setup** (later on 10 Dec): on the event, which account takes its money, the entry fee, Pay online and the payments received. A club may hold several accounts, as it has many directors. The club's page manages every event's and every player's payments |

**Rejected:** the buffer, where every club's money comes into UV's PayFast account and UV pays it out (UV's first idea; §3 says why).

---

## 2. The idea: money in, credits out

Every rand paid through the site buys credits at one venue. Everything the site sells is paid from credits. The credit ledger (`tbl_credit_ledger`) is the one record of who holds what, and where it went.

- **Credits belong to a venue** (closed loop; `docs/systems/foundations.md`, "Data architecture"). Credits at The Dive Club pay only at The Dive Club.
- **A thing is paid when its credits leave the balance**, never before.
- **A payment that lands but cannot pay its thing stays as credits.** If the order was cancelled or the player withdrew meanwhile, nothing is lost.

**Example.** Summer Singles at Basil's costs 100 credits (R100). Ann has put her name down (Interested) and has 30 credits at Basil's. Her button says **Pay R70**. She pays by card. In one step, 70 credits land and 100 leave for her entry. She is marked Paid, and Confirmed too if the event has "Paid also confirms" on. Her credits history reads "+70 · Card" then "−100 · Summer Singles entry". She never chose to buy credits: she paid for the event.

The same pattern everywhere:

| Where | What is paid | When credits are short |
|---|---|---|
| The competition page | An entry, a second buy-in, a league season's fee | **Pay R…** tops up the difference |
| The shop | An order | **Pay R…** tops up the difference |
| The till at the bar | A sale | The customer pays the difference on their phone, or staff take cash or card (§8) |
| The Add credits card | Credits alone | — |

**Why credits:**

- One record for every rand. The director's, the club's and UV's figures all come from it.
- Refunds that are the club's to give (a cancelled event) are instant and cost nothing.
- PayFast charges once per top-up, not per purchase. Someone who tops up R500 pays one fee for five events.
- PayFast sells one thing, credits (DECISIONS 14 Nov, the policy pages).

---

## 3. Whose money it is

| Venue | Who sells the credits | Where the money lands |
|---|---|---|
| The Dive Club | The Dive Club (Pty) Ltd | UV's PayFast account |
| A connected club (Basil's) | The club | The club's own PayFast account, then the club's bank |
| A club not connected | No online payment | The director marks Paid (cash, card machine, their own system), as today |
| An event with no venue | No online payment | Marked Paid, as today |

**Why not the buffer:**

- Taking money for another business and paying it on later is "payments to third persons" (SARB Directive 1 of 2007). It means registering with PASA as a third-party payment provider, through a sponsoring bank.
- A merchant account is for your own sales. Selling a club's entries through UV's account puts that account at risk.
- Credits never expire (the Refunds policy), so a club's unspent balances would be money UV owes for as long as they exist, even after the club leaves.
- Chargebacks on a club's events would come out of UV's account.
- The club's takings would count as UV's company's turnover.

**For UV to confirm (Q1):** UV's words were "they are buying credits from me". At a connected club the money lands in the club's account, so in law the club sells the credits, and the player sees the club's name on PayFast and on their bank statement. The site still runs all of it, and the page simply says Pay.

---

## 4. Connecting a club's payments

**The venue's Payments card** (a pop-up card on the venue's page, `docs/design/in-place-editing.md` §2) is shown to the venue's owner, its admin and the site owner. It holds:

- the provider (PayFast first; the record leaves room for others, such as Yoco or Paystack)
- the merchant ID, merchant key and passphrase
- Sandbox or Live
- the state: Not connected · Testing · Live · Paused
- the agreement accepted (§9): its version, who accepted it and when

**A club may hold several accounts** (§1, decision 7). Each has a name ("Basil's", "Sipho's tournaments") and its own details and state. One is the club's **default**: it takes general top-ups on the Add credits card, the shop and the till. An event chooses its own (§6). Who may add an account, and which directors may use it, is Q16. **The Dive Club starts with one**, but the record is built for several from Stage 1.

**The passphrase is a secret.** It never reaches a page and cannot be read back through the API. It is kept encrypted in Supabase Vault and read only by the payment edge functions (CLAUDE.md §1). Once saved, the card shows "Saved · Change".

**Its prices** are the Add credits card's Pricing, which already works per venue: rand per credit, the range, any discounts.

**Now (UV, one club at a time):** the club's owner opens a PayFast account (no monthly fee; the identity checks are theirs). UV sits with them and enters the details on the club's Payments card. A check proves the details are right (below), then UV makes a R10 payment live, and the connection goes Live.

**Later (the end goal):** the club's owner does it alone: makes the venue, opens Payments, picks the provider, pastes the details, taps Check, accepts the agreement, goes Live. It is the same card with the same checks; only who fills it changes.

- **Check:** a signed call to PayFast's API with the club's details proves the merchant ID and passphrase match before Live is offered (which call, to confirm in PayFast's docs at Stage 1).
- **Online payment is offered at a venue only while its connection is Live.** Paused hides Pay everywhere at that venue, and the director's message pill says why.

---

## 5. How one payment runs (PayFast)

This builds on what is already there: the top-up request (`tbl_credit_top_ups`), the Add credits card asking every 4 seconds, and the ledger's one landing per top-up. The foundations file says it already: "a gateway later marks the same request paid, with its own method; nothing here is rebuilt."

| Step | What happens |
|---|---|
| 1 | The page asks the database for a top-up: R70 at Basil's, **for Ann's entry in Summer Singles**. The top-up records what it pays for. The price is frozen onto it, as today |
| 2 | An edge function (`payfast-start`) builds PayFast's request on the server: the venue's merchant details, the amount, the top-up's id, "70 credits · Basil's", Ann's email, where to come back to, where PayFast sends its notice, and the signature made with the passphrase. If UV's fee is taken as a split (§9), the split goes in here |
| 3 | Ann pays. **PayFast's Onsite pop-up opens over our page** (card or Instant EFT), so she never leaves it; failing that, PayFast's own page and straight back. To confirm in PayFast's docs at Stage 1 |
| 4 | PayFast sends its notice to a second edge function (`payfast-itn`), which makes **four checks**: the signature, using that venue's passphrase; that the notice came from PayFast's servers; that the amount equals the frozen amount; and that PayFast confirms the notice is real. **Only then**, in one database transaction: the top-up is marked paid (method PayFast, with PayFast's payment id and fee), its credits land, and its thing is paid from them |
| 5 | The page, still asking every 4 seconds, shows Paid. If Ann closed the app halfway, all of it still happens |

**Rules:**

- PayFast may send the same notice more than once. A top-up is paid once: the ledger's link is unique, and so is PayFast's payment id.
- **Every notice is kept as it came**, with each check's result (`tbl_payment_events`), for five years (the privacy policy's period for payment records).
- A notice that fails a check pays nothing. It shows on the venue's Payments card for the owner and UV, and is logged with `console.error('[Payments] …')`. Never a silent fallback (CLAUDE.md §1).
- A cancelled or failed payment leaves the top-up waiting. Ann's card says so and offers Try again.
- PayFast's sandbox first; then UV pays R10 live.

**To confirm in PayFast's docs at Stage 1** (its developer site renders only in a browser): that Onsite takes Instant EFT and a split; the notice's field names (including its fee); the API call that checks a merchant's details; the refunds call.

---

## 6. Paying for an event

**The event's Payments card** (§1, decision 7) holds the event's payment setup and its payments received, for whoever runs it; anyone else opens it locked, as every card on the event's page, and sees the fee, Pay and whether they have paid. Where it opens (a tile under the banner, or the Confirmed card's entry settings, where the fee is today) is Q14.

**The director:**

- **Which account** takes the event's new money, from the club's accounts; the club's default unless chosen.
- The entry fee shows in credits and in rand at the venue's price: "100 credits · R100".
- **Pay online**, a switch. Offered only while the venue's connection is Live. *Claude's:* off for a new event until the director turns it on (UV's flow: the director "enables online payments as an option").

**The player:**

- **Pay is offered once they are on the list** (Interested, or Confirmed and not paid), as in UV's flow: they put their name down, then pay. Their place is held while they pay, because the Interested list already takes a place. *(No longer so since 10 Dec: only the confirmed take a place, ui-list 193. Q18.)*
- The entry buttons (the Entry button part) show **Pay R70** in yellow, with "30 credits from your balance" under it. When the balance covers it all: **Pay 100 credits**, asked first.
- Once paid, the line under the buttons says "Paid · 100 credits · Tue 19:04".

**The director's view of each player** (the person screen, and the quick buttons, `quickButtons`):

- Paid shows how: **Online**, **Cash**, **Card** or **Free**.
- **Marking Paid by hand (Q3).** *Claude's:* where the venue sells credits, a tap on Paid means Cash, and the person screen's choice buttons change it to Card or Free. The database records a cash top-up and pays the entry from it, so the night's figures hold every rand. Free moves no money. Where the venue sells no credits, Paid stays a plain mark, as today.
- An online payment cannot be unticked. A refund is the way back (below).

**Second buy-in** (Buy in again, already on the entries): paid like an entry. The player gets Pay R100 on their phone, or the director marks it.

**Teams:** with one payment a side (`payment_by` = entry), *Claude's:* any member may pay it. With each player paying (`payment_by` = member), each pays their own.

**Refunds:**

- **The club cancels the event:** every paid entry goes back as credits at once (the Refunds policy).
- **A player withdraws (Q7):** The Dive Club's policy is no refund once entered. *Claude's:* the director may still give the credits back from the player's screen (Refund to credits, asked first).
- **Money back to a card,** only where the law requires: by PayFast's refund, done by the venue's owner (at first in PayFast's own dashboard).

**The entry fee in cash or credits** (UV, 15 Dec; not built). The entry fee box gains a switch between a cash amount and credits, and in cash a drop-down of currencies, ZAR chosen. **Cash is chosen for everyone.** The amount and its currency show wherever the fee does; no payment moves through the site for it, and the director ticks Paid by hand. Everyone sees the credits side. Where the club can't take payments on the site (every club but The Dive Club today), choosing it changes nothing and a pop-up says to contact The Dive Club, to set up payments through the club's own gateway or to have the club listed as an affiliated club.

**Beside the fee, a full house** (UV, 15 Dec; not built). Next to the entry fee card, a greyed-out card shows the maximum entrants set on the Format card, not editable here, and the sum: 16 × R100 = R1,600. The sum follows the fee as it is typed, in its currency or in credits. With no maximum it says No limit and has no sum (*Claude's*).

*Why (found on production, 15 Dec):* Basil's directors tick Paid (62 of 64 on one tournament), but no tournament there has a fee. The box asks for credits, which that club doesn't use †.

**The count** (Claude's proposal, 15 Dec, with UV). A line on the Entries card under the places, "R1,400 in · 2 still to pay", for whoever runs the tournament. A tap slides to what came in on the site and by hand, second buy-ins, and who still has to pay, each with Paid beside them. Paid by hand is a plain tick (DECISIONS 11 Dec), so cash and the card machine are one figure. Left out for now: leagues, the gateway's fees, prizes.

---

## 7. League fees

A season's fee is paid like an entry: from credits, with Pay R… on the season's page. Two questions are already open in STATUS, and are asked at Stage 8 (Q11): whether a fee may be paid in parts (`docs/BACKLOG.md` E), and which venue's account takes a travelling league's fees (STATUS §5).

---

## 8. The shop, and the till at the bar

**Online** (built; `docs/systems/foundations.md`, "The shop: checkout and orders"): Pay with **Credits** or **At the club**. When credits are short, the checkout says **Pay R30**, with "10 from your credits" under it: it tops up the difference and places the order paid, in one step. This replaces today's "You need 20 more credits" with Add credits. At the club stays as it is.

**The till** (the in-store point of sale). The Dive Club first, built per venue so other clubs can have it later.

- **Opening it.** *Claude's:* staff turn the shop into the till with a Till switch on `/shop/`, so products are managed and sold on one page. The same category and product cards; + adds to the till's counter, not to the staff member's own cart.
- **Who is buying:** search a name (the add box), scan their QR, or **No account**.
- **Paying** (choice buttons):
  - **Their credits.** The bill appears on the customer's own phone and they tap Pay, topping up the difference by card if they are short. Staff see Paid. (Q8: or is showing their QR at the counter enough for staff to charge their credits?)
  - **Cash** or **Card** (the club's own card machine). For a customer with an account, recorded as a cash or card top-up and paid from credits (as §6). With No account, a sale with no player: the ledger needs a player, so it stays an order paid in cash or card, with no credits.
- **A till sale is an order** (`tbl_shop_orders`), marked as from the till and collected at once. Items made at the bar can still go to the queue (`/staff/orders/`).
- **Cash-up:** at the end of a shift, the till's totals for that staff member and the day: cash, card, credits taken, credits sold. The figures to match the drawer. Owners see every day's.
- **Who may:** any staff member rings up a sale; voids and refunds are an owner's or admin's, as credit adjustments are today. Nobody rings up a sale to themselves, as with top-ups.

**Not here unless UV says (Q9):** stock counts (STATUS P5), selling table time, a card machine wired to the site.

---

## 9. What a club pays, in writing

**Costs the club carries** (UV: all of them):

- ~~PayFast's fees and payouts on its own account.~~ Since 12 Dec the player's service charge covers them (DECISIONS 12 Dec, "a service charge on every online payment"; STATUS PM11).
- Chargebacks and refunds on its own sales.
- Its own card machine.

**UV's fee** (how it is charged, decided during the build). The three shapes, each on a R100 entry at Basil's:

| Shape | Example |
|---|---|
| **Split at payment.** PayFast sends a fixed amount and/or a percentage (with a minimum and maximum) to UV's account the moment the player pays | 3%: R3 reaches UV at once; Basil's gets R97, less PayFast's fee |
| **Monthly invoice.** The site's statement counts the month; UV invoices; the club pays by EFT | R2 per paid entry, any method: 120 entries in December, R240 |
| **Subscription.** A fixed amount per venue per month | R300 a month |

- A split covers online payments only, and needs Split Payments switched on in both PayFast accounts. Who carries PayFast's fee on UV's share is to check with PayFast.
- An invoice can count cash payments too, but has to be sent and chased.
- **The record:** a fee plan per venue (shape, percentage, fixed amount, minimum, maximum, which payments it counts), so the statement shows the fee whichever shape is chosen.

**The agreement.** These clauses are to settle with UV, then with a lawyer; drafted at Stage 6:

1. **Who sells:** the club sells credits, entries and goods to its players through its own payment account; the site is the software that runs it.
2. **UV's fee:** what it is, how it is taken, and the notice given before it changes.
3. **The costs the club carries** (above).
4. **Credits:** the club's promise to its players. Unspent balances are the club's to honour; credits do not move between clubs; what happens to balances if the club leaves.
5. **Refunds and complaints:** the club's own policy, shown to its players, and who answers a player.
6. **Personal information (POPIA):** who is responsible for players' payment records, who may see what, kept for five years.
7. **Outages:** no guarantee the site is always up; a director can always mark Paid by hand.
8. **Ending it:** the notice either side gives; the connection is removed; records are kept.

**The players' side:** each club's own terms and refund policy, shown at its checkout. Today's policy pages cover The Dive Club only (DECISIONS 14 Nov: "terms for other clubs come later"; STATUS P3, B1).

---

## 10. Who sees what

| Who | Where | What |
|---|---|---|
| **A player** | Account card › Credits and orders | Their balance at each venue, and every credit in and out with what it paid for ("−100 · Summer Singles entry"). **The history built 11 Dec, ahead of Stage 3** (UV; `docs/systems/foundations.md`, "Buying credits"): Stage 2's new kinds of entry need only their words there |
| **A director** | The event's Payments card (§6) | One event: its account and fee, who paid, how, the night's totals |
| **A club's owner** | The venue's Payments card | The connection's state; a statement by month (received online, PayFast's fees, refunds, UV's fee, cash and card taken, credits sold and spent, **credits still held**, which is what the club owes in future play); the till's cash-ups; an export for the accountant |
| **UV** (site owner) | The same, for every club | Each club's statement and fee; connections with failed notices |

**Prizes stay off the site:** the director pays winners in cash or by EFT. Later, if UV wants: a prize list on the event with each prize marked paid, or prizes paid as credits.

The accountant's export is the first piece of the owner finance tracker (`docs/BACKLOG.md` §2 item 7).

---

## 11. The database, likely

Each stage plans and confirms its own part.

| Part | What it holds |
|---|---|
| `tbl_payment_connections` | A club's accounts, **several per venue**, one its default: name, provider, sandbox or live, state, merchant ID and key, the Vault id of the passphrase, the agreement version accepted, who and when. The owner reads it through a function, never the secret |
| The event's account | Which of its club's accounts an event's online payments go to (none: the default) |
| `tbl_credit_top_ups`, new columns | The online method; the provider's payment id (unique) and its fee; what the top-up pays for (kind and id) |
| `tbl_payment_events` | Every provider notice as it came, its checks and what it paid. Never changed |
| The ledger | New kinds for an entry and its refund, each linked to the entry, member or buy-in it pays (orders already have theirs) |
| Entries, members, buy-ins | How each was paid: credits, cash, card, free |
| `tbl_shop_orders` | From the till; no player for a sale with No account |
| A fee plan | Per venue (§9) |

- Every write goes through a `tdc_` function. The notice comes in through the edge function, with the service key.
- A new table naming `tbl_players` goes into `private.tdc_merge_players` (CLAUDE.md §5, idea 9).
- Entry fees get links of their own on the ledger, as top-ups and orders did, in place of the backlog's general `ref_table` / `ref_id` (`docs/BACKLOG.md` §3 item 3).

---

## 12. The stages

| # | Chat | Builds | Needs |
|---|---|---|---|
| 1 | **PayFast at The Dive Club** | The Payments card (the site owner only, for now); the connection, with the passphrase in Vault; `payfast-start` and `payfast-itn`; the events record; Card and Instant EFT live on the Add credits card. Sandbox, then UV's R10 | UV enters The Dive Club's merchant ID, key and passphrase on the card (the passphrase is set in PayFast's dashboard first) |
| 2 | **Pay in one step** | A top-up that pays for something; the shop's Pay R…; entry fees and buy-ins charged in credits; Pay on the competition page; Paid by method; refunds to credits | 1 |
| 3 | **The payments received and the credits history** | The payments received on the event's Payments card (§6); the player's history (§10) | 2 |
| 4 | **The till** | §8 | 2 |
| 5 | **Connected clubs, paid directly** (changed 12 Dec, §0) | A payment in rand with no credits; iKhokha (§0); the venue's settings menu with a policy on each payment allowed; who is owed a refund; the club's list of payments. To be designed with UV (STATUS PM12) | A live iKhokha account to try it on |
| 6 | **The agreement and the terms** (held, UV 12 Dec) | §9's clauses drafted for UV and a lawyer | The system ready to show (5); signed before a club goes live |
| 7 | **Clubs connect themselves** | The venue's settings menu filled in by the club's owner: the gateway, Check, accept, Live | 5 and 6 |
| 8 | **League fees** | §7 | 2, and Q11 |

---

## 13. Questions for UV, asked at the stage that needs them

Stage 2's (Q3 to Q7, Q12, Q14, Q15, Q18) were answered on 11 Dec: DECISIONS 11 Dec, "Payments Stage 2: pay in one step". The suggestions below are as asked.

| # | Stage | Question | Claude's suggestion |
|---|---|---|---|
| Q1 | 5 | At a connected club the club sells the credits in law (the money lands in its account). Is that what you meant by "buying credits from me"? | Yes; the page just says Pay *(Gone, 12 Dec: No credits at other clubs)* |
| Q2 | 5 | Billiard Café is two venues on the site (Randpark Ridge, Rivonia). One payment account for both? Do their credits work at both branches, or only where bought? | One account; ask the owner about credits *(Gone, 12 Dec: No credits there; one account or two is asked when Billiard Café connects)* |
| Q3 | 2 | Cash at the desk: recorded as credits underneath (so every figure holds every rand), or a plain Paid mark? | Credits underneath where the venue sells credits |
| Q4 | 2 | A tap on Paid means Cash, changed to Card or Free on the player's screen? | Yes |
| Q5 | 2 | Pay offered only once a player is on the list (Interested)? | Yes, as your flow |
| Q6 | 2 | The top-up is exactly what is missing (R70, R85), even when that is off the Add credits card's slider steps? | Yes |
| Q7 | 2 | May a director refund a withdrawn player's entry to credits, though the policy says no refund once entered? | Yes, the director's choice, asked first |
| Q8 | 4 | At the till, does the customer confirm a credits payment on their own phone, or is showing their QR enough? | Their phone |
| Q9 | 4 | Stock counts, table time, a card machine wired to the site: any with the till? | None now |
| Q10 | 5 | UV's fee: which shape (§9), and how much? | Decide at Stage 5 |
| Q11 | 8 | League fees: up front only, or in parts? A travelling league's fees go to which venue's account? | Up front |
| Q12 | 2 | Online payment for an event with no venue: none? | None |
| Q13 | 1 | PayFast's Onsite pop-up on our page, or PayFast's own page and back? | Onsite, if it takes Instant EFT |
| Q14 | 2 | Where the event's Payments card opens: a tile under the banner, or the Confirmed card's entry settings? | A tile: the payments received need room, and players see the fee and Pay there |
| Q15 | 2 | A club with several accounts: one credit balance per club, or one per account? Ann's R500 went into Basil's main account; Sipho's event runs on another | One per club; the club's page shows which account's credits paid which event, so the club settles with its directors |
| Q16 | 5 | Who adds an account to a club, and who may use it? | The club's owner adds accounts and picks which directors may use each |
| Q17 | 5 | Your fee as a prepaid balance: the club pays you ahead, each payment takes the fee off, the club tops up. What happens when it runs out? | A fourth shape for Q10; decide with Q10 |
| Q18 | 2 | Since 10 Dec any number may be interested and only the confirmed take a place, so an interested player's place is no longer held while they pay. With Paid also confirms on and every place confirmed, what does paying do? Example: 16 of 16 confirmed, Ann interested presses Pay R100 | Pay is offered only while a place is free (the button says Full otherwise); if the last place goes while she is paying, she lands Paid on Interested and the director confirms her (raising the maximum) or refunds her credits |
