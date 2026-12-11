# A payments test session

How to pay for credits on PayFast's test system from a phone, against this laptop's local copy (Payments Stage 1; `docs/systems/payments.md`). No money moves. The tunnel exists only while the session runs (UV, 10 Dec: temporary).

PayFast must reach the site over https: its pop-up loads only on an https page, and its notice (step 2, commit B) is sent to a public address. A cloudflared **quick tunnel** gives this laptop one for the session, `https://<random words>.trycloudflare.com`, with no Cloudflare account. The proxy (`proxy.mjs`) puts the site and the local Supabase behind that one address, so the page talks to the local database through it (`supabaseClient.js`, `TDC_TUNNEL`).

## Once

- `winget install Cloudflare.cloudflared`
- Your own PayFast **sandbox** account's details (sandbox.payfast.co.za: Merchant ID, Merchant key, and the passphrase you set under Settings → Developer settings). The shared test merchant on PayFast's documentation does not accept a passphrase, so it cannot prove the signature.
- **The sandbox is a separate login with its own details.** Your live account's merchant ID, key and passphrase (www.payfast.co.za) are not the sandbox's: on the local card the sandbox answers "Invalid merchant ID", or "Generated signature does not match" when only the passphrase is wrong. PayFast's sandbox calls the passphrase the **salt passphrase**. On the card, a saved passphrase changes only after a tap on **Change** (11 Dec: the live details were typed first and cost a session).

## Each session

| Step | What |
|---|---|
| 1 | `npx supabase start` (the local copy) and, after any `db reset`, `node tools/page-check/seed.mjs` (the test accounts) |
| 2 | `node tools/pay-tunnel/start.mjs`. It builds the site, starts the proxy, the tunnel and the edge functions, and prints the address |
| 3 | On the phone, open the address and sign in as the local site owner: `venueowner@page-check.local`, password `page-check-local` |
| 4 | The Dive Club's venue page → **Payments** → the account. Sandbox, then type your sandbox Merchant ID, key and passphrase yourself, State **Testing**, Save |
| 5 | Add credits → 70 credits → Card or Instant EFT → **Pay R 70**. PayFast's pop-up opens over the card; pay with the test wallet |
| 6 | The card says "Paid · waiting for PayFast to confirm" until the notice lands the credits (commit B), then "Credits added" |
| 7 | Ctrl+C in the terminal stops the tunnel, the functions and the site, and takes the address out of `supabase/functions/.env` |

The passphrase is typed on the card only: never in a file, a terminal or the chat. It goes into the local copy's Vault, which the next `db reset` wipes.

## Without a phone

`node tools/pay-tunnel/check.mjs` (add `--engine webkit` for Safari's engine) rehearses the whole card in a headless browser against the local copy, with PayFast's real `engine.js` and a stand-in for its payment page: a player sees no Pay, the site owner's pop-up opens over the card, Close and Try again, Pay and the credits landing, and PayFast's own page as the fallback, and that page failing (Back to the page kept whole, and a page that never arrives: the card ends on Not paid with Close). It needs `npx supabase functions serve --env-file supabase/functions/.env` running. Screenshots go to `private-data/page-check/pay/`.
