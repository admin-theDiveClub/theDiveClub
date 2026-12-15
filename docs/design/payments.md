# Payments: the design and what is left to build

How the built part works is `docs/systems/payments.md`. This file holds what UV settled, what is still to build (§12) and the open questions (§13). It took over the shop's Stage 6 (`shop.md`).

**One stage a chat.** Each stage reads this file, asks its questions from §13, plans, and waits for UV's go. Nothing from a later stage is built early. *Claude's* marks a choice UV has not ruled on; the rest is UV's or plain fact.

## 0. Two kinds of club

**The Dive Club sells credits. Every other club takes money directly.** No club can be assumed to want credits, and a balance for each player at each club is a liability nobody asked for. Where a section below was written for The Dive Club only, it says so.

| | The Dive Club (built) | Every other club (not built, STATUS PM12) |
|---|---|---|
| What a payment is | Credits, spent on the thing | Money for the thing itself, in rand |
| A player's balance | Yes | None |
| Gateway | PayFast | The club's own. **iKhokha first**; others when a club needs one |
| What can be paid for | Entries, buy-ins, orders, credits | Select things the club allows. **Which: open, for UV** |
| Shop and till | Yes | Not for now |
| Refunds | To credits at once | The club's, in its own gateway; the site says who is owed one (*Claude's*) |
| Policies | The site's policy pages | Written by the owner in the venue's settings menu, one attached to each payment allowed |
| Service charge (§9) | Yes | Yes, the same |

- **The same for both:** each club is paid into its own account, never UV's (§3); the secret is in Vault; every notice is kept and checked, and one payment lands once; a director can always mark Paid by hand.
- The site is not responsible for a club's payments: it is, in effect, a simple till for running events.
- **What is written for PayFast or credits and has to change:** the database's `provider` allows only `payfast`; the payments function (`core.ts`), the payment card (`pay.js`) and the accounts card know only PayFast; a payment is always a credits top-up, and "paid on the site" is a credits ledger row; a fee is in credits (`entry_fee_credits`). No event at another club had a fee when this was settled, so there was nothing to convert.

### iKhokha, the first gateway for other clubs

From its developer pages (`developer.ikhokha.com/overview`, which must be read in a browser), help centre, terms and code samples (`github.com/ikhokha/ik-pay-api-examples`), December 2026.

| | PayFast (as built) | iKhokha |
|---|---|---|
| What the club copies from its dashboard | Merchant ID, key, passphrase | Application Key (the ID) and Application Secret: iK Dashboard, Integrations, Payment API, Generate |
| Where the player pays | A pop-up over the page, or PayFast's page | iKhokha's own page, then back to ours (a page each for paid, failed and cancelled) |
| Ways to pay | Cards, wallets, Instant EFT | Cards, Instant EFT, Google Pay, Apple Pay (the API page's own FAQ leaves Apple Pay out) |
| Our reference on the payment | Yes | Yes (`externalTransactionID`) |
| The notice | Repeated until answered; carries the amount and fee | Sent once, signed; SUCCESS or FAILURE, our reference, no amount or fee |
| Asking about a payment later | The day's history | One payment by our reference or theirs, or every payment between two dates, with status and amount |
| Test mode | Sandbox | **None.** Trying it takes a real account and a few rand |
| Refunds | Not used (back to credits) | No API. Card: by hand in the club's dashboard, whole or part. **Instant EFT: the club pays it back itself**, by bank transfer or cash (terms 66.13). Apple Pay: ask its support |
| Smallest and largest payment | R5 | None published; the merchant may not set its own (32.4.7) |
| Fees, without VAT | Card 3.2% + R2; a payout R8.70 | South African card 2.85%, foreign card 3.25%, Instant EFT 2%; payouts R2.50 a day; no monthly fee found |

**What it means (*Claude's*):**

- The payment starts on our server and the player goes to iKhokha's page. "Paid" shows only once the server has asked iKhokha and the status and amount match.
- The notice comes once, so the late check is part of the first build, not a later safety net.
- The list of refunds owed says how each player paid, as an Instant EFT one is paid back by the club.
- A R100 entry by card costs the club R3.28 with VAT.

**What its terms ask of the club, for the settings menu:** the club shown as the seller wherever the player pays, with its contact name, phone, address and email, its terms of sale, and who answers a complaint (50.2 to 50.4). A club may not take payments for others (4.6.7), so each has its own account.

**For whoever builds it:**

- Start: POST `https://api.ikhokha.com/public-api/v1/api/payment`, the amount in cents; the player goes to the answer's `paylinkUrl`. A link is made afresh for each try.
- Headers `IK-APPID` and `IK-SIGN`: HMAC-SHA256 in hex, keyed with the secret, over the URL's path then the exact body sent, with a backslash put before every backslash and quote in it. The documentation's formula leaves that step out; every code sample does it.
- The notice is signed the same way over our callback's path, so the reference goes in the path or comes from the body, never a query string.
- The checks: `getStatus/external?externalReference=` and `payments/history?startDate=&endDate=`. Whether they are signed is not said.
- A failed or pending payment's status word is not documented: find it on the real account.
- **Not known:** whether the notice is tried again when our server misses it; whether a refund returns the fee.

## 1. What UV decided

| # | Decision |
|---|---|
| 1 | The Dive Club takes payments through its own PayFast account |
| 2 | **Every payment at The Dive Club buys credits, and a thing is paid only from them.** Short, the player tops up and pays in one step, so it feels like paying for the event itself |
| 3 | **The shop is also the bar's till** |
| 4 | **Other clubs are paid into their own account**, connected to the site. UV sets each up for now (**Basil's and Billiard Café** have agreed); in the end a club does it alone |
| 5 | **A club that takes payments through the site pays a fee and carries the costs that come with them**, in writing (§9). The gateway's own fee is the service charge's to cover |
| 6 | **UV's fee exists**; how it is charged is decided during the build |
| 7 | **Each event carries its own payment setup:** which account takes its money, the entry fee, whether it is paid online, and the payments received. A club may hold several accounts, as it has many directors. The club's page manages every event's and every player's payments |

## 2. The idea at The Dive Club: money in, credits out

**Built.** Example: Summer Singles costs 100 credits (R100). Ann is Interested and has 30 credits. Her button says **Pay R70**. In one step 70 credits land and 100 leave for her entry; she is Paid, and Confirmed too if Paid also confirms. Her history reads "+70" then "−100 · Entry, Summer Singles". She never chose to buy credits: she paid for the event.

- **Credits belong to one venue** and pay only there. They never expire.
- **A thing is paid when its credits leave the balance**, never before. A payment that can no longer pay its thing stays as credits.

**Why credits:** one record for every rand, so the director's, the club's and UV's figures all come from it; refunds that are the club's to give are instant and cost nothing; PayFast charges once a top-up, not once a purchase; and PayFast sells one thing, credits.

## 3. Whose money it is

| Venue | Where the money lands |
|---|---|
| The Dive Club | The Dive Club (Pty) Ltd's PayFast account |
| A connected club | The club's own gateway account, then its bank |
| A club not connected, or an event with no venue | Nothing online: the director marks Paid |

**Rejected: every club's money into UV's account, paid out by UV.** Taking money for another business is "payments to third persons" (SARB Directive 1 of 2007), which means registering with PASA through a sponsoring bank. A merchant account is for your own sales, so UV's would be at risk; chargebacks, unspent balances and turnover that are the club's would be UV's.

## 4. Connecting a club's payments

**Built for PayFast, for the site owner only:** the accounts card on the venue's page, with its states and Check (`systems/payments.md`). A club may hold several accounts, one the default.

**Not built:**

- The venue's **settings menu**: what the club takes money for, its account, and a policy on each (§0).
- **The agreement accepted** (§9) kept with the account: its version, who and when.
- The card opened by the club's owner and admins as well as the site owner.
- **While UV sets clubs up:** the owner opens the gateway account themselves (the identity checks are theirs); UV sits with them and enters the details; Check; a small real payment; Live.
- **In the end:** the owner does it alone, on the same card with the same checks: make the venue, pick the gateway, paste the details, Check, accept the agreement, Live.
- When payments are paused, the director's message pill says why.

## 5. How one payment runs

**Built**; how it works is `systems/payments.md`, "Paying online" and "PayFast's notice". The rules any gateway keeps:

- The price is frozen on the request, and the request says what it pays for.
- The request is made and signed on the server. The secret never reaches a page.
- Only the gateway's checked notice (or the late check, pressed by a person) lands money. The page only waits.
- Every notice is kept as it came for five years, with each check's result. One payment lands once.
- A failed check pays nothing, and the owner is told. Never a silent fallback.

## 6. Paying for an event

**Built for The Dive Club** (`systems/payments.md`, "Paying for a tournament", "Refunds", "A changed fee"): Pay on the site in the Entry settings; Pay R70 in yellow, or Pay 100 credits; second buy-ins; refunds to credits; a cancelled event refunded at once. **Built for every club** (15 Dec; the same file, "The entry fee and the prize money"): the fee in cash or credits, the prize money, the count.

**Settled with it, and not to be reopened:** paid by hand is a plain mark, with no amount, no method and no credits written under it (recording cash as credits, with Cash, Card or Free, was rejected).

**Not built:**

- **Which account takes the event's money** (§1, 7). Today it is always the venue's default.
- **Each player of a team paying their own part.** `payment_by` is on the record (`entry` or `member`), but a pair or team has one fee, paid by any of its players.

**Built 15 Dec, kept for its reasons:**

- **The entry fee in cash or credits** (UV, 15 Dec). The entry fee box gains a **toggle**, Cash on its left and Credits on its right (the site's two-way switch, always filled, not two buttons), and in cash a drop-down of currencies, ZAR chosen. The currency and the amount sit in one row, as the role and the search do where officials are added (`.mg-add-row`). **Cash is chosen for everyone.** The amount and its currency show wherever the fee does; no payment moves through the site for it, and the director ticks Paid by hand. Everyone sees the credits side. Where the club can't take payments on the site (every club but The Dive Club today), moving the toggle to Credits opens a pop-up over the card and, once that is closed, the toggle slides back to Cash (*the slide back is Claude's*). It says to contact The Dive Club, to set up payments through the club's own gateway or to have the club listed as an affiliated club.
  - *Why (found on production, 15 Dec):* Basil's directors tick Paid (62 of 64 on one tournament), but no tournament there has a fee. The box asks for credits, which that club doesn't use.
  - The currencies are those of the venues affiliated with us, each from its venue's country (UV, 15 Dec). Venues hold a currency and no country yet; all are ZAR.
  - The pop-up leads to a **contact us pop-up**, to be made (UV, 15 Dec). *Claude's:* WhatsApp, Email and Call, from The Dive Club's venue record.
- **A full house, in the prize money card** (UV, 15 Dec). Above its bar, greyed out: the maximum entrants × the entry fee = the entry fund, 16 × R100 = R1,600. It follows the fee as it is typed, in its currency or in credits, and the maximum, which is set on a card over it: the Format card's own part, shown in both places (UV, 15 Dec). With no maximum it says No limit and has no sum (*Claude's*).
- **Prize money** (UV, 15 Dec). Cards joined to the fee's, for the director, in UV's three steps:
  - Entries × entry fee = **entry fund**. Entry fund × a percentage = **prize money**, never less than a guaranteed amount the director can set. Prize money + a **subsidy** = the subsidised prize money.
  - The guaranteed amount is a number under the slider, not a switch. Right below it, how many entries cover it: "13 entries cover the guarantee" (UV). *Why:* nationals name their fund long before and it holds whatever the entries; some clubs guarantee an amount that can grow, and say so on their posters; some pay out every entry fee.
  - **Places that win:** the director says how many finishers take winnings, by a drag across a square for each entrant, the number at their right. Then one bar for all of them, as tall as a toggle, measurement lines across its top "like a radio", a toggle's handle between each two places; as a handle is dragged the bar expands between its bounds, the handle before it and the end, "to allow user to control precisely". Under it each place: "2nd: 20% = R336".
  - *Claude's; UV on the pictures, 15 Dec: "looks good":* a square for each entry (a bar past 64), filled green to the prize, grey kept by the club, a green outline added by it (agreed with UV: yellow is Paid on the same card). Moving a handle keeps the places below it in proportion (UV, 15 Dec, asked: as the sliders did); the odd rand goes to the winner. Players the draw ranks equal (both losing semi-finalists with no third-place match, the four losing quarter-finalists) share one stretch of the bar and are paid the same.
  - **What players see** (UV, 15 Dec): on the event, only the winnings and how they are split. In the entry settings, everything, the club's cut included, locked: "in keeping with user sees everything but cannot edit". *Why:* "We are giving the players as much transparency as possible. They are still my main target audience." *Claude's:* they see how many have paid, never who, as today.
  - *Claude's:* with no maximum there is no full house, and the percentage, the guarantee and the subsidy still work. With the fee in credits, the money is worked out at the club's price for a credit.
- **The count** (UV, 15 Dec).
  - **On the Entries card, a summary above the bar of places,** frozen with it while the list scrolls (UV): **Interested**, a count with no amount; **Confirmed**, maximum : confirmed : paid, "16:12:10"; **Paid**, the amount in over the total, "R1,000/R1,200". *Claude's:* the total is what everybody confirmed comes to, so the gap is what is still to collect; paid is yellow as its button is; with no maximum, confirmed : paid. It replaces the line of words under the bar. Paid and the amounts show only to whoever runs it.
  - **A Summary card at the end of the entry settings,** the real amounts beside the setup, to compare. *Claude's:* two columns, Paid (yellow) and Full house, down the steps: entries, entry fund, the percentage, guaranteed, subsidy, prize money, what the club puts in or keeps over all, each place's winnings. Only who is ticked Paid counts in the first. It comes after how players get in and Pay on the site, with Paid confirms under it (UV, 15 Dec).
  - **Team size stands above the entry settings** (UV, 15 Dec) on the screen opened from the Entries card too, as it does on the Players card: one part, the same in both. A pair or team is one entry and pays one fee.
  - Second buy-ins count as paid entries. Cash and the card machine are one figure, as paid by hand is a plain tick. Left out for now: leagues and the gateway's fees.
- **The small print for the build** (*Claude's*, 15 Dec, closing the gaps the build chat found):
  - **No venue on the tournament yet:** moving to Credits says to add the venue first, and the toggle goes back to Cash. The contact message is for a club that can't take payments.
  - **WhatsApp opens with** "Hi, we'd like to set up payments for our tournaments on the site."
  - **While the fee is cash,** the Pay on the site card is hidden. Whole rand only, for the fee and the prizes. A venue's country has no box on its page yet.
  - **Until the director sets a prize** it reads Not set: no winnings on the event, and no club's share in the Summary.
  - **How many places win:** it stops only where equal players stay together, up to 16. A knockout: 1, 2, 4, 8, 16, and 3 with a third-place match. A round robin or Swiss: every number. It starts at 100; 70/30; 60/20/10/10; and for 16 as in picture 7. If the format changes and the number no longer fits, the director is asked to set it again.
  - **The steps** are 5% for the prize and 1% for a place, 0.5% each where players share it.
  - **On the event,** the Details card: "R1,400 guaranteed, up to R1,680", the subsidy in both, then each place's share and its full-house amount. With no maximum, the guarantee and the shares only. The same for somebody signed out.
  - **Counting:** a second buy-in counts in the money and the Summary, not in 16:12:10. Money from somebody paid but only interested, or withdrawn, counts in both the amount in and the total.
  - **The Summary's last row** is named The club, each column saying "keeps R320" or "puts in R80".
  - The banner, the AI link and the rules page show no fee today and gain none.
  - **Before it goes live,** the refunds page: it says a cancelled event's fees all come back in credits, which a cash fee can't. The wording is with UV; the build leaves the page alone.
  - **The poster page is not part of this** (UV, 15 Dec: "gone and not relevant anymore"): its page and files are gone (15 Dec). `tdc_tournament_poster` and `poster-words.js` stay in use elsewhere (the event signed out, the event banners), so the fee must still be right in those.

## 7. League fees

**Not built.** Paid to whoever runs the league, and marked by hand. A season's fee is to be paid like an entry. Open: in parts or up front, and which venue's account takes a travelling league's fees (Q11).

## 8. The shop, and the till at the bar

**Online: built** (`systems/payments.md`, "Paying for an order").

**The till: not built.** The Dive Club only, for now.

- **Opening it** (*Claude's*): a Till switch on `/shop/` for staff, so products are managed and sold on one page. The same cards; + adds to the till's counter, not the staff member's own cart.
- **Who is buying:** search a name, scan their QR, or **No account**.
- **Paying with their credits:** the bill comes up on the customer's own phone and they tap Pay, topping up what is short by card. Staff see Paid. (Q8: or is showing their QR enough?)
- **Paying with cash or card** (the club's own card machine). With an account, *Claude's:* recorded as a top-up and paid from credits; check this with UV first, as he rejected the same for entries (§6). With No account: an order with no player and no credits, because the ledger needs a player.
- **A till sale is an order** (`tbl_shop_orders`), marked as from the till and collected at once. What is made at the bar can still go to the queue (`/staff/orders/`).
- **Cash-up** at the end of a shift: that person's and the day's cash, card, credits taken and credits sold, to match the drawer. Owners see every day's.
- **Who may:** any staff member sells; voids and refunds are an owner's or admin's. Nobody sells to themselves, as with top-ups.

**Not part of it unless UV says (Q9):** stock counts (STATUS P5), selling table time, a card machine wired to the site.

## 9. What a club pays, in writing

### The service charge (STATUS PM11, not built)

**Every online payment carries a service charge, the same at every club, that covers what the payment costs**, so that every party gets its full amount. Without it each club is short on every payment: a R10 top-up landed as R7.33.

- Open: the amount (UV's figure, something like R7 to R10, as Playtomic does), and whether UV's own fee comes out of it.
- *Claude's:* charged once an online payment, never when credits already held are spent or when paying at the club; not given back on a refund to credits; shown before Pay.
- **How it is added is open.** iKhokha's terms (32.4.8, 36.1.2) and PayFast's (5.3) both forbid charging more for paying through them. Put to UV: build it into the one price shown, the same online or in cash (R100 for the club is shown as R110). PayFast and the lawyer are asked before it goes live.

### The costs the club carries

Chargebacks and refunds on its own sales, and its own card machine.

### UV's fee

The shape is open (Q10, Q17), each shown on a R100 entry:

| Shape | Example |
|---|---|
| **Split at payment:** the gateway sends a share to UV's account as the player pays | 3%: R3 to UV, R97 to the club, less the gateway's fee. Online payments only; needs Split Payments on in both accounts (PayFast) |
| **Monthly invoice:** the site counts the month, UV invoices, the club pays by EFT | R2 a paid entry, any method: 120 entries, R240. Can count cash, but has to be chased |
| **Subscription:** a fixed amount a venue a month | R300 |
| **Prepaid:** the club pays ahead and each payment takes the fee off | Open: what happens when it runs out |

A fee plan a venue (shape, percentage, fixed amount, minimum, maximum, what it counts) lets the statement show the fee whichever is chosen.

### The agreement

Held until the system is ready to show. Its clauses, to settle with UV and then a lawyer:

1. **Who sells:** the club sells to its players through its own payment account; the site is the software that runs it.
2. **UV's fee:** what it is, how it is taken, the notice given before it changes.
3. **The costs the club carries.**
4. **Refunds and complaints:** the club's own policy, shown to its players, and who answers a player.
5. **Personal information (POPIA):** who is responsible for payment records, who may see what, kept for five years.
6. **Outages:** no guarantee the site is always up; a director can always mark Paid by hand.
7. **Ending it:** the notice either side gives; the connection is removed; records are kept.

(A clause on credits held at the club goes in only if a club ever has them.)

**The players' side:** each club's own terms and refund policy, shown where its players pay. Today's policy pages cover The Dive Club only (STATUS P3, B1).

## 10. Who sees what

| Who | Where | What |
|---|---|---|
| **A player** | Account card, Credits and orders | Their balance at each venue, and every credit in and out with what it paid for. **Built** (`foundations.md`, "Buying credits") |
| **A director** | The count (§6) | One event: who paid, the fee, the prize money, the club's cut. **Built** |
| **A player** | The event; its entry settings, locked | The winnings and their split; in the settings the club's cut too (§6). **Built** |
| **A club's owner** | The venue's payments | The connection's state; a statement by month (received online, the gateway's fees, refunds, UV's fee, taken by hand; at The Dive Club also credits sold, spent and **still held**, which is what the club owes in future play); the till's cash-ups; an export for the accountant. Not built |
| **UV** (site owner) | The same, for every club | Each club's statement and fee; connections with failed notices. Not built, but for the notices |

- **Prizes are paid off the site,** though their amounts show (§6): the director pays winners in cash or by EFT. Later, if UV wants: a prize list on the event with each marked paid, or prizes as credits.
- The accountant's export is the first piece of the owner's finance tracker (`BACKLOG.md` §2 item 7).

## 11. The database

**Built:** `tbl_payment_connections`, `tbl_payment_events`, a tournament's fee in cash or credits and its prize, a venue's country, the top-up's account and what it pays for, the ledger's entry and buy-in kinds with their refunds (links of their own a kind, not a general `ref_table`).

**Still to come:** an event's account; the agreement accepted; a payment in rand with no credits behind it; a fee plan a venue; an order from the till, with no player. Every write goes through a `tdc_` function, and a new table naming `tbl_players` goes into `private.tdc_merge_players`.

## 12. The stages

| # | Stage | State |
|---|---|---|
| 1 | **PayFast at The Dive Club** | Built and Live, but for the late check on live (PM5) |
| 2 | **Pay in one step** | Built: entries, buy-ins, orders, refunds to credits |
| 3 | **The payments received, and the credits history** | Built: the history; the payments received at an event (§6) |
| 4 | **The till** (§8) | Not built |
| 5 | **Other clubs, paid directly** (§0, STATUS PM12) | To design with UV: a payment in rand; iKhokha; the settings menu; who is owed a refund; the club's list of payments. Needs a live iKhokha account to try it on. The service charge (PM11) comes first, at The Dive Club |
| 6 | **The agreement and the terms** (§9) | Held until Stage 5 can be shown. Signed before a club goes live |
| 7 | **Clubs connect themselves** (§4) | After 5 and 6 |
| 8 | **League fees** (§7) | Waits on Q11 |

## 13. Questions for UV

**Open**, asked at the stage that needs them:

| # | Stage | Question | Claude's suggestion |
|---|---|---|---|
| Q8 | 4 | At the till, does the customer confirm a credits payment on their own phone, or is showing their QR enough? | Their phone |
| Q9 | 4 | Stock counts, table time, a card machine wired to the site: any with the till? | None now |
| Q10 | 5 | UV's fee: which shape (§9), and how much? | Decide at Stage 5 |
| Q11 | 8 | League fees: up front only, or in parts? A travelling league's fees go to which venue's account? | Up front |
| Q16 | 5 | Who adds an account to a club, and who may use it? | The owner adds accounts and picks which directors may use each |
| Q17 | 5 | The fee as a prepaid balance: what happens when it runs out? | Decide with Q10 |
| Q2 | 5 | Billiard Café is two venues on the site (Randpark Ridge, Rivonia): one account or two? | One; ask when it connects |

**Answered by UV:**

| # | Answer |
|---|---|
| Q1 | Gone: no credits at other clubs |
| Q3 | Cash at the desk is a plain Paid mark, no credits under it |
| Q4 | A site payment marks Paid by itself and is locked; everything else is ticked by hand |
| Q5 | Pay once on the list, interested or confirmed |
| Q6 | The top-up is exactly what is missing, or R5 when less |
| Q7 | The venue's owner or admin, or the site owner, may refund a withdrawn player to credits. Not the director |
| Q12 | No venue, no payment on the site. Several, and the event says which |
| Q13 | PayFast's pop-up on our page, in a card that can't be closed until it reports back; PayFast's own page where it can't start |
| Q14 | Pay on the site is in the event's Entry settings |
| Q15 | One credit balance a club, whatever its accounts |
| Q18 | Pay only while a place is free; if the last goes while they pay, they are Paid on Interested |
