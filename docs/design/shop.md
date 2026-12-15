# The shop: what was settled

Built. How it works is `docs/systems/shop.md`. This file keeps the principles and the stage numbers the code names.

Designs, look and flow only, its prices samples: https://claude.ai/artifact/PeddCFMHTwkoxnVwf41Mu6. The "canvas artboard" numbers in the code are its pages.

## Principles (UV)

- **Few taps, and never off the page the person is on.** Cards open over it.
- Functionality first; every screen clean and in the site's own look. Simple words: the page guides, it doesn't explain.
- **Buying credits and buying things are separate.**
- Everything belongs to a venue (`venue_id`), so other clubs can use it.
- Restricted products never appear on the site.
- **Money and business rules are UV's: never assume a price, tier, limit or rule. Ask.**
- The shop was built before online payments, because a payment provider's review needs to see a working shop.

## The stages

Each is in `docs/systems/shop.md` under the heading named, unless another file is.

| Stage | Settled | Now in |
|---|---|---|
| Stage 1: Credits | The Add credits card, paying at the club, the owner's pricing | "Buying credits" |
| Stage 2: Products and cart | Categories as cards, a product's own card, the cart on the account. No stock counted | "The shop: products and the cart" |
| Stage 3: Checkout and orders | The cart is the checkout; credits or at the club; a number for the day | "The shop: checkout and orders" |
| Stage 4: Staff queue and hand-over | Three columns, scan or type, hand over; uncollected orders cancelled nightly | "The shop: the staff queue and hand-over" |
| Stage 5: Receipt emails | Five emails from orders@, a switch each | "The shop: receipt emails" |
| Stage 6: Gateway | Paying online | `payments.md` |
