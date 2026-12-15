# AI import: a picture for the player's own AI, and a link back

**Being built, tournaments first. What is live and what is left: §6.** §1 and §2 are UV's. §4 and §5 are *Claude's*, for UV to rule on, except where they say UV. How a link opens as a demo: `docs/systems/foundations.md`, "Demo mode", "A link an AI wrote".

## 1. The idea (UV)

1. **An AI import button wherever the site offers a QR or a short link to share**: an event, a club, a player and so on. It exports a picture made for that thing.
2. **The picture is friendly to people and has no instructions on it** ("The image may not contain any actual prompts and should be human friendly"). It shows what the site already knows, such as the names and pictures, and the address **`thediveclub.org/ai`**. The user gives it to the AI of their choice together with their scoresheet, and types nothing.
   - **All the instructions are on that page** ("All other instructions are given to the AI when it visits the link"). None are on the picture, none are typed by the user, and there is no poster explaining how it is done.
   - **The AI is given our own scorecard, empty or partly filled** ("For AI's, we will provide partial or empty scorecards as a base"; "its made for humans. They have a demo space for a reason"). It copies the sheet onto it as a person would, and the link opens it in demo mode.
   - **It is the AI's job to translate into our format.** "You can never rely on a numbering system." So matches are told apart by the names in them, and `/ai` has no rules written for one sheet's numbers or one AI's slip.
3. **The AI gives back a link, always.** "Incomplete is ok"; no score is filled in that isn't there; "translate regardless. It should deliver the link and then ask the user if they want to fix anything". It can then give an updated link, or the user edits on the site.
4. **Everything merges at once, then the differences are handled.** No saved versions: "versions are not really useful for scorecards. We should just mark AI filled information and allow them to merge all at once before handling discrepancies". **A discrepancy is shown on the scorecard**: "When we find a discrepancy, we should be showing it to the user on the scorecard rather than showing a random message".
5. **Every value the AI filled in is marked with a badge.** A pop-up manages the discrepancies on a result or value, with rules such as the user's own input coming first. "A whole lot of settings to come here."
6. **An event's picture shows its draw as it came out of the site**, as the AI's starting point. Where the draw or the players do not match, the AI may ask the user which is right, or the user chooses to **go with the AI's version completely**.
7. **Nice to have: the way out.** Before an event starts, its picture or prompt can also help somebody set it up in other software, Challonge for example. It follows the open-source philosophy: nobody is locked in.

**Opening a link saves nothing.** From there the user exports the card, saves it to their profile or connects it to an event, or does none of these.

**Rejected by UV:** a page of typed instructions to paste, and a how-to poster.

## 2. The scenario to design against: the 34K comp

The **34k Double Life Comp** (12 Dec) was expected to be run on the site; the club went back to Challonge on the night. **UV wants that club to export from Challonge, give it to an AI with the picture our event page makes, and have almost everything connect at once.**

What the site holds of it: 64 confirmed players and 1 interested, 64 of those 65 walk-ins with no account; double elimination; **no draw, no match, no result**. So the import has to bring in the draw and every result, match Challonge's names to entries already there, and leave the walk-ins ready to be connected to accounts.

## 3. What was tested

Claude's models, ChatGPT and Gemini or Google, with a computer-drawn scoresheet that looked handwritten, and a Challonge PDF of a club's single elimination (41 players, 40 matches). **Untested:** real handwriting, a photograph, a double elimination, 64 players.

| Finding | So, on `/ai` or here |
|---|---|
| ChatGPT, given the PDF and the address alone, went to the page by itself and had every player, match and score right | The idea works: an outside AI opens the address |
| A page that describes itself gets a description back; a page headed with the request gets the link | `/ai` is headed "Please turn my scoresheet into a link like this one", and never "AI import", which ChatGPT took for a tool to use |
| Shown how, an AI gives the link under a title to tap, with the whole link in a box under it | `/ai` shows that reply whole, at its top |
| An example that can be read two ways is read the wrong way | Every example has one possible reading and adds up |
| Copying onto a scoresheet made for people worked for all who tried; copying into numbered tables gave wrong and doubled matches | The link is the scoresheet on one line |
| An unclear score is asked about, or given as `?` | `?` is part of the form |
| An AI can't read a QR by looking at it, nor open an address it made up | The address is printed in words; nothing relies on the AI sending us something |
| **A misread score with the right winner can't be seen by the site** | Still so |
| ChatGPT puts `?utm_source=chatgpt.com` before the `#` | The link still opens |
| 40 matches make a link of about 1,100 characters | It fits in a chat |
| A Challonge PDF holds its words as text, and a short script read all of it with no AI | *Claude's suggestion, not settled:* the site could read it by itself, and could not misread a score |
| The site's own draw for 41 seeds (`private.tdc_bracket_order`) is Challonge's bracket | Seeds and results are enough for one of its single eliminations |

**Why a link, and not the AI filling in a page** (UV: "If a link is the only way, that's fine"): most chat AIs can read a page but not use one, and giving a saved card back would mean letting them write to the database. A browser never sends what follows the `#` to the server; our page reads it. `/ai` (`src/ai/index.html`) is the only place the link's form is written.

## 4. Proposed shape

| Piece | Proposal |
|---|---|
| **A link opens in demo mode** (built for a knockout) | Everything works on it, nothing is kept, and a reload goes back to the link |
| **Keep it** | **The one thing demo mode lacks: a way to make a demo real.** A button on the demo's pill runs the same acts once more and lets them stand, all or none. The ids a demo counts out can't be kept, so each is swapped for a new one throughout. Refused for a demo made from New's four states, and for one holding a made-up player |
| **Signing in** | A demo opens signed in or not. Signed out, the site finds nobody real, so whether a link asks for the sign-in first is open |
| **Somebody on the sheet who is not on the site** | Shown by the sheet's name. Before Keep they must be somebody real: a match outside an event needs accounts, unless club staff make it; a tournament may have walk-ins |
| **The picture knows its event** | It prints the event's short link, its players as the page lists them (the display name, the full name under it where it differs and the page gives it), and its draw |
| **It reads as the site's own pages do** (UV: "keep it human readable by outputting the set of names and pics or something that we already have") | The players and the draw as the tournament page draws them, in the site's theme |
| **An event with no draw yet** (the 34K comp) | The picture has the players alone, and the draw comes wholly from the AI's version |
| **When the draws differ** | Asked once for the whole event, in the chat or on the site: **Keep the site's draw** (what fits is merged, the rest are differences) or **Use the AI's version completely** (its players and its draw). Our draw can hold any wiring: each place names the match that feeds it |
| **The AI's version over matches already played here** | A draw is locked once its first round has started. Taking the AI's version then says first which of the site's results would go, and asks |
| **The page, `/ai`** (UV, §1.2; built) | One page for every picture. Not a short code: those go through `404.html` and a script, so an AI would get "not found" |
| **The short link keeps what follows the `#`** | `short-link.js` drops it today |
| **Scores without frames** | Challonge gives a score, not who won each frame. Frames are the only record, so it is kept as the **director's entered score** (`tbl_match_result_override`), which counts on profiles once published. No frame is ever made up to fit a score |
| **Where a value came from** | New data: each imported value's source, so the badge can be drawn and the pop-up can show both sides |
| **Merging** | Seen merged in the demo first, then one press of Keep brings in everything. What was empty is filled and marked. Where the site already has a different value, the site's stands, the AI's is kept beside it, and both wait in the list of differences. Nothing is overwritten silently |
| **Who may merge** | Whoever may enter that result today: the people running an event for all of it, a player for their own matches. Anybody else can open and export the card |
| **Telling players** | One import is not 120 pushes: matches long over tell nobody "Your match is ready" |

**The way out (§1.7).** Two parts, the first needing no AI: **Copy the players**, one name a line in draw order, to paste into the other software (clubs already paste a WhatsApp list into Challonge); and something for an AI to give the steps and settings from (UV: "we could also give them a prompt to help them setup in other software"), not designed. The AI explains; the person does it. An event set up elsewhere from our list comes back with our own spellings, so its results match at once.

## 5. Known hard parts

- **How much an AI can read at once.** A 64-player double elimination is about 126 matches; the most tried is 40, and chat apps shrink large pictures. It may need a picture a part of the draw, and links that add to each other.
- **Keep it is one long request**, and a signed-in request is stopped after 8 seconds. On the local copy that size took 6.3 s moving the draw on after every result, and 2.0 s moving it on once a round. So an event's import is one function that works a round at a time.
- **Names go to somebody else's AI.** The picture holds only what the event already shows the public (signed out, no full names), never an email, phone number or document. Privacy wording goes with it (STATUS §5, B1).
- **Anybody can write a link.** An unsaved card says "Not confirmed" and never looks like a result.
- Whether Challonge offers its data to a program is not known.

## 6. What is live, and what is left

**Live:** `/ai`, and the opening of its link. A single elimination's link opens as a filled-in demo: players, draw and results, what is unplayed left unplayed. **Whatever is odd or left out still opens, and is seen in the draw** (`foundations.md`, "A link an AI wrote"). Nothing can be kept, and nothing was added to the live database.

| Left | State |
|---|---|
| **Keep it** (§4), the badge and the differences pop-up (§1.5), matching names to the site's players | Not built |
| Double elimination, a round robin, a match, a team match; leagues, clubs, players | Not built. Their links are refused in words, and `/ai` has a sheet only for what can be opened |
| **The 34K comp** (§2) | Needs double elimination and Keep it |
| **The button and the picture** | Not built. UV: "Don't add the button yet. We are just testing the ai functionality first". A first version is in `private-data/ai-import/`, out of the repo |
| The short link keeping what follows the `#`; the way out (§1.7) | Not built |
| A sheet that names no game | Opens as 8-Ball, the site's default, as if it were printed. To show as not set |
| Doubles | "A & B" comes in as one walk-in and the match as 1 vs 1. **UV to say** whether a link should make real pairs |
| How the AI hands over the link | Varies: Google has cut it to the home page's address, and ChatGPT once could not open `/ai`. Neither is explained |

*Claude's suggestion for the order, not settled:* no more rewording of `/ai`; Keep it for a single elimination; double elimination; real pairs.

**The test sheet** is the Challonge PDF UV gave: "Use this as a starting point. Do not import it". It goes in the local test copy only, never on the live site. A trial is UV giving an AI the PDF and typing `thediveclub.org/ai` ("that's all"), so `/ai` is deployed first: an outside AI can't open the laptop. `tools/demo-db/test.mjs` opens the page's own example; page checks `ai` and `ai-open`.

## 7. Questions for UV

None holds up a first Keep it that makes a new tournament of walk-ins (*Claude's reading*).

1. Settled: connecting a walk-in to an account still asks the account's owner, who accepts (`tournaments.md`, "Walk-ins from Entrants, and connecting them").
2. **Open:** a saved match outside an event whose opponent never answers: does silence count, as it does after 48 hours for a match scored on the site?
3. **Open:** when does a value lose its badge: once confirmed, or never? (About an event that already has results.)
