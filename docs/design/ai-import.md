# AI import: a picture for the player's own AI, and a link back

**UV's idea, 13 Dec 2026; being built since 14 Dec, tournaments first (§6).** §1 and §2 are UV's. §3 is what was tested. §4 and §5 are Claude's, for UV to rule on, except where they say UV. A link opens in demo mode (`docs/systems/foundations.md`, "Demo mode").

## 1. The idea (UV, 13 and 14 Dec)

1. **An AI import button wherever the site offers a QR or a short link to share**: an event, a club, a player and so on. It exports a picture made for that thing.
2. **The picture is friendly to people and has no instructions on it** ("The image may not contain any actual prompts and should be human friendly"). It shows what the site already knows, such as the names and pictures, and the address **`thediveclub.org/ai`**. The user gives it to the AI of their choice together with their scoresheet, and types nothing.
   - **All the instructions are on that page** (UV, 14 Dec: "All other instructions are given to the AI when it visits the link"). None are on the picture, none are typed by the user, and there is no poster explaining how it is done.
   - **The AI is given our own scorecard, empty or partly filled** (UV, 13 Dec: "For AI's, we will provide partial or empty scorecards as a base"; 14 Dec: "its made for humans. They have a demo space for a reason"). It copies the sheet onto it as a person would, and the link opens it in demo mode.
3. **The AI gives back a link.** It can ask for what is missing in the chat and give an updated link, or the user edits on the site.
4. **Everything merges at once, then the differences are handled.** There are no saved versions (UV, 13 Dec, changing his first outline: "versions are not really useful for scorecards. We should just mark AI filled information and allow them to merge all at once before handling discrepancies").
5. **Every value the AI filled in is marked with a badge.** A pop-up manages the discrepancies on a result or value, with rules such as the user's own input coming first. "A whole lot of settings to come here."
6. **An event's picture shows its draw as it came out of the site**, as the AI's starting point. Where the draw or the players do not match, the AI may ask the user which is right, or the user chooses to **go with the AI's version completely**.
7. **Nice to have: the way out.** Before an event starts, its picture or prompt can also help somebody set it up in other software, Challonge for example. It follows the open-source philosophy: nobody is locked in.

Opening a link saves nothing. From there the user exports the card, saves it to their profile or connects it to an event, or does none of these.

## 2. The scenario to design against: the 34K comp (12 Dec)

UV expected the **34k Double Life Comp** to be run on the site. The night was not managed as planned and the club went back to Challonge.

**UV wants that club to export from Challonge, give it to an AI with the picture our event page makes, and have almost everything connect at once.**

What the site held on 13 Dec (read from production): 64 confirmed and 1 interested, 64 of those 65 walk-ins with no account; double elimination; **no draw, no match, no result**; its status set to Open for entries by hand.

So the import has to bring in the draw and every result, match Challonge's names to entries already there, and leave the walk-ins ready to be connected to accounts (ui-list 362).

## 3. What was tested (13 Dec)

Two computer-drawn scoresheets that looked handwritten (12 frames with one crossed out; a 16-frame team night), each given with a picture and no explanation to Claude models (Haiku, some on Sonnet). **ChatGPT, Gemini, real handwriting and a Challonge export are untested.**

| Finding | So |
|---|---|
| An AI given a picture that says what is wanted only as steps and examples described it, or asked what to do, and made no link | What to do is said on `/ai` (§1.2), so **whether an AI goes to the address by itself is the first thing to try** (§6, step 2) |
| Told what was wanted, both sheets came back with every frame right | An AI can read a sheet and write our link |
| `bf=2` in the only example was read as "how many", not "which frame" | Every example on `/ai` must have one possible reading. `bf=2,5` fixed it |
| A crossed-out frame was given as `?`, or worked out from the written total and pointed out | `?` is part of the format, and the site asks about it |
| An AI could not read a QR by looking at it | The address is printed in words |

**The link** is the scoresheet on one line, and `/ai` (`src/ai/index.html`) is the only place its form is written. A browser never sends the part after `#` to the server by itself; our page does once it opens the link in a demo (§4).

**A Challonge bracket (14 Dec).** UV gave the PDF of a club's event: single elimination, 41 players, 40 matches, 35 of them played. Used for the trial alone, nothing imported.

| Finding | So |
|---|---|
| Given a page of typed rules, which UV rejected (14 Dec: "This is not what we discussed"; `git show c5d2383:docs/design/ai-import-prompt.md`), Claude's Haiku and Sonnet both gave a link with every player, score and match still to play right, and asked about the two odd scores (1-0 in a race to 4) | A bracket this size can be read once the AI knows the link's form. ChatGPT, Gemini, a photograph, a double elimination and 64 players are untested |
| Given only the PDF, the message "thediveclub.org/ai" and that page's text (14 Dec), Haiku and Sonnet again had everything right. These two were handed the page | The page is enough |
| **ChatGPT, on the live page, given the PDF and the address alone** (UV, 14 Dec): it went to the page by itself, and every player, match and score was right. It puts `?utm_source=chatgpt.com` before the `#` | The idea works. An outside AI opens the address |
| Two more links UV was given (14 Dec; which AI is not known): one score wrong, a printed 0–1 written 0–4; and one match written twice in place of another | Both were written in a form of Claude's, players and matches numbered and listed apart from the draw. Replaced by the scoresheet itself (§6, step 4). A misread score with the right winner still cannot be seen by the site |
| Asked to open `/ai?try=` with a number it made up (UV, 14 Dec; Gemini by the look of it), an AI could not: it read only the page already open | The site cannot count on an AI sending it a filled-in sheet and getting a link back. ChatGPT is untried |
| Given the PDF, the address and `/ai` as a scoresheet (§6, step 4; 14 Dec), two Haiku and two Sonnet each gave a link with all 40 matches as printed, and all four asked a question where the sheet is unclear (a race not printed, a 0–1) | The sheet is enough to copy from. They were handed the page; ChatGPT and Gemini have not been given this one |
| ChatGPT and Google on the live page (UV, 14 Dec, twice): both read the sheet. ChatGPT gave no link, then a title over the bare address, and sent UV to the site to upload the PDF; Google once showed it as "thediveclub.org" alone | The page had lost what 13 Dec found, the next two rows. It is back on `/ai` |
| With both back (UV, 14 Dec, 23:38), the AI handed over the whole link. It left out one match, printed two matches not played yet again in the next round, and filled in the final; the site refused it in a message | UV: "incomplete is ok", no score filled in that isn't there, "translate regardless", the link first and then ask if anything needs fixing. All on `/ai`, and the site now opens such a link (§6, step 5) |
| 13 Dec: a heading that described the thing ("Paper scorecard to link") got a description or a question; "Please turn my scorecard into a link like these" got the link | `/ai` is headed with the request, and not "AI import", which ChatGPT took for a tool to use on the site |
| 13 Dec: shown how, an AI gives the link under a title to tap, with the whole link in a box under it | `/ai` shows that reply whole, at its top |
| The PDF is printed from the browser and holds its words as text. From their positions alone a short script read all of it, with no AI | The site could read a Challonge PDF by itself, which cannot misread a score. *Claude's suggestion, not settled* |
| The site's own draw for 41 seeds (`private.tdc_bracket_order`) is the same bracket: all 35 results fit it | For a Challonge single elimination the seeds and the results are enough; the wiring need not travel |
| The whole link is about 1,100 characters | It fits in a chat |

**Why a link and not the AI filling in a page** (UV, 13 Dec: "If a link is the only way, that's fine"): most chat AIs can read a page but not use one, and giving a saved card back would mean letting them write to the database.

## 4. Proposed shape

| Piece | Proposal |
|---|---|
| **A link opens in demo mode** (built 14 Dec for a knockout: `docs/systems/foundations.md`, "A link an AI wrote") | The page starts a demo and makes what the link holds with the site's own functions, as `tdc_demo_make` does: a match from New, or an event's results on that event's real page. Everything works on it, nothing is kept, and a reload is back to the link. This replaces the separate card page first planned |
| **Keep it** | **The one thing demo mode does not have: a way to make a demo real.** A button on the demo's pill runs the same acts once more and lets them stand, all or none. The ids a demo counts out cannot be kept (the same person's next demo counts the same ones), so each is swapped for a new one throughout. Refused for a demo made from New's four states, and for one holding a made-up player |
| **Signing in** | A demo opens signed in or not since 14 Dec, so a link could too. But signed out the site finds nobody real (`demo-in-the-phone.md` §3), so whether it asks for the sign-in first is still a question (§7). Until Keep it nothing in it leaves the phone |
| **Somebody on the sheet who is not on the site** | Shown in the demo as a made-up player with the sheet's name (`tdc_demo_people` uses its own list of names today). Before Keep they must be somebody real: a match made outside an event needs accounts, unless club staff make it; a tournament may have walk-ins |
| **The picture knows its event** | It prints the event's short link, its players as the page lists them (the display name, the full name under it where it differs and the page gives it), and its draw. How the link names a player and a match is on `/ai` |
| **It reads as the site's own pages do** (UV, 13 Dec: "keep it human readable by outputting the set of names and pics or something that we already have") | The players and the draw as the tournament page draws them, in the site's theme |
| **An event with no draw yet** (the 34K comp) | The picture has the players alone, and the draw comes wholly from the AI's version |
| **When the draws differ** | Asked once for the whole event, in the chat or on the site: **Keep the site's draw** (what fits is merged, the rest are differences) or **Use the AI's version completely** (its players and its draw). Our draw can hold any wiring: each place names the match that feeds it |
| **The AI's version over matches already played here** | A draw is locked once its first round has started. Taking the AI's version then says first which of the site's results would go, and asks |
| **The page, `/ai`** (UV, 14 Dec, §1.2) | One page for every picture, holding everything the AI is told: how to read the sheet, how to write the link, when to ask the user. A page of its own and not a short code: those go through `404.html` and a script, so an AI would get "not found". What an AI that does not browse does is to be tried |
| **The short link keeps what follows the `#`** | `short-link.js` drops it today |
| **Scores without frames** | Challonge gives a match's score, not who won each frame. Frames are the only record, so such a score is kept as the **director's entered score** (`tbl_match_result_override`), which already counts on profiles once published. No frame is ever made up to fit a score |
| **Where a value came from** | New data: each imported value's source, kept so the badge can be drawn and the pop-up can show both sides |
| **Merging** | It is seen merged in the demo first, then one press of Keep brings in everything. What was empty is filled and marked. Where the site already has a different value, the site's stands, the AI's is kept beside it, and both wait in the list of differences. Nothing is overwritten silently |
| **Who may merge** | Whoever may enter that result today: the people running an event for all of it, a player for their own matches. Anybody else can open and export the card |
| **Telling players** | One import is not 120 pushes: matches long over tell nobody "Your match is ready" |

**The way out (§1.7).** Two parts, the first needing no AI: **Copy the players**, one name a line in draw order, to paste into the other software (clubs already paste a WhatsApp list into Challonge, DECISIONS 27 Nov); and something for an AI to give the steps and settings from (UV, 13 Dec: "we could also give them a prompt to help them setup in other software"), not designed. The AI explains; the person does it. An event set up elsewhere from our list comes back with our own spellings, so its results match at once.

## 5. Known hard parts

- **How much an AI can read at once.** A 64-player double elimination is about 126 matches, on our picture and on Challonge's. The most tested is 40 (§3), and chat apps shrink large pictures. It may need a picture per part of the draw and links that add to each other.
- **Speed, at Keep it.** A demo runs in the phone since 14 Dec, so a question in one is quick; Keep it is the one long request, and a signed-in request is stopped after 8 s. Timed on the local copy, 14 Dec, with 64 walk-ins, a double elimination and all 126 results: **6.3 s** moving the draw on after every result, **2.0 s** moving it on once a round. So an event's import is one function that works a round at a time, never a call a result; production was not timed.
- **What Challonge gives out:** a PDF whose text can be read directly (§3). Whether it offers the data to a program is not known.
- **Names go to somebody else's AI.** The picture should hold only what the event already shows the public: the names the page gives whoever makes the picture (signed out, no full names), never an email, phone number or document. Privacy wording goes with it (STATUS §5, B1).
- **Anybody can write a link.** An unsaved card says "Not confirmed" and never looks like a result.

## 6. The order (UV, 14 Dec: started)

**Where it stands, 15 Dec.** `/ai` and the opening of its link are live (`main` and `production` are the same). A single elimination's link opens as a filled-in demo. **Nothing can be kept:** it is gone when the demo closes. Nothing was added to the live database for any of this.

| Left | State |
|---|---|
| Double elimination, a round robin, a match, a team match | Their links are refused in words |
| Keep it, the badge and the differences pop-up, the picture and its button, matching names to the site's players, the short link keeping what follows the `#`, the way out | Not built (§1, §4) |
| **The 34K comp (§2)** | Needs double elimination and Keep it. About 126 matches; the most an AI has been given is 40 |
| A sheet that names no game | Opens as 8-Ball, as if it were printed: `ai-link.js` leaves it out and the site's default rules fill it in. To show as not set |
| Doubles | "A & B" comes in as one walk-in and the match as 1 vs 1. Real pairs exist since 13 Dec. **UV to say** whether a link should make them |
| How the AI hands over the link | Google has cut it to the home page's address, and ChatGPT once could not open `/ai` ("Internal Error"); both seen by UV, neither explained. The page answered on 15 Dec |
| A misread score with the right winner | The site cannot see it (§3) |

*Claude's suggestion, not settled (15 Dec):* no more rewording of `/ai`; then Keep it for a single elimination, then double elimination, then real pairs.

| | Step | State |
|---|---|---|
| 1 | **`/ai`**, the page an AI visits | Live 14 Dec |
| 2 | **The trial** (UV, 14 Dec: "I want to upload that pdf and type in: thediveclub.org/ai that's all"): the PDF given to ChatGPT, Gemini and Claude. `/ai` is deployed first: an outside AI cannot open the laptop | ChatGPT and Google both read the sheet, 14 Dec; whether the whole link reaches the person still varies (§3, and the table above) |
| 3 | **The link opens the event filled in**, as a demo: players, draw and results, what is unplayed left unplayed, nothing saved | Built 14 Dec for single elimination. Double elimination (the 34K comp, §2), a round robin, a match and a team match can't be opened yet, and `/ai` gives a scoresheet only for what can |
| 4 | **The AI fills in a scoresheet made for people** (§1.2), and the link is that scoresheet: a round at a time, each match as it is printed, by name ("You can never rely on a numbering system"). A winner is printed again in the next round, which joins one match to the next | On `/ai` since 14 Dec, in place of three tables and a numbered link (Claude's, undone the same day) |
| 5 | **A discrepancy is shown on the scorecard** (UV, 14 Dec: "When we find a discrepancy, we should be showing it to the user on the scorecard rather than showing a random message"; §1.4) | Every knockout link opens, whatever is odd or left out: a match left out is drawn against "?", one that can't be read keeps its words, each place holds who the sheet prints there, and the event's own "The draw has moved on" says where its results differ. Only a link with no knockout in it is refused in words. The badge and the pop-up (§1.5) come with an event already on the site |
| Then, the order not settled | **The button and the picture** (UV, 14 Dec: "Don't add the button yet. We are just testing the ai functionality first"): a first version of both is kept in `private-data/ai-import/`, out of the repo. Saving to a profile and connecting to an event (Keep it); the badge on what the AI filled in, and the differences pop-up; a match, leagues, clubs and players; the 34K comp (§2); the way out (§1.7) | |

The example for these steps is the Challonge PDF UV gave on 14 Dec (§3), "Use this as a starting point. Do not import it": it is put in the local test copy only, never on the live site.

## 7. Questions for UV

For Keep it and what comes after; none holds up the steps in §6. *Claude's reading, 15 Dec:* nor do they hold up a first Keep it that makes a new tournament of walk-ins. 1 stands as decided on 27 Nov (the owner is asked) unless UV reopens it, 2 is about matches outside an event, and 3 about importing over an event that already has results.

1. Connecting a walk-in: does Save still **ask** the account's owner, who accepts (DECISIONS 27 Nov)?
2. A saved match whose opponent never answers: does silence count, as it does after 48 hours for a match scored on the site?
3. When does a value lose its badge: once confirmed, or never?
