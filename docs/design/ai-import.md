# AI import: a picture for the player's own AI, and a link back

**UV's idea, 13 Dec 2026. Not settled, nothing built.** §1 and §2 are UV's. §3 is what was tested. §4 to §6 are Claude's, for UV to rule on. **Reworked 14 Dec onto demo mode** (`docs/systems/foundations.md`, "Demo mode"), which was built on 13 Dec after this was first written.

## 1. The idea (UV, 13 Dec)

1. **An AI import button wherever the site offers a QR or a short link to share**: an event, a club, a player and so on. It exports a picture made for that thing.
2. **The picture is friendly to people.** The user gives it to the AI of their choice with their scoresheet. It also carries what the site already knows, so the AI has more to go on.
3. **The AI gives back a link.** It can ask for what is missing in the chat and give an updated link, or the user edits on the site.
4. **Everything merges at once, then the differences are handled.** There are no saved versions (UV, 13 Dec, changing his first outline: "versions are not really useful for scorecards. We should just mark AI filled information and allow them to merge all at once before handling discrepancies").
5. **Every value the AI filled in is marked with a badge.** A pop-up manages the discrepancies on a result or value, with rules such as the user's own input coming first. "A whole lot of settings to come here."
6. **An event's picture shows its draw as it came out of the site**, as the AI's starting point. Where the draw or the players do not match, the AI may ask the user which is right, or the user chooses to **go with the AI's version completely**.
7. **Nice to have: the way out.** Before an event starts, its picture or prompt can also help somebody set it up in other software, Challonge for example. It follows the open-source philosophy: nobody is locked in.

Opening a link saves nothing. A card can be exported without ever being kept.

## 2. The scenario to design against: the 34K comp (12 Dec)

UV expected the **34k Double Life Comp** to be run on the site. The night was not managed as planned and the club went back to Challonge.

**UV wants that club to export from Challonge, give it to an AI with the picture our event page makes, and have almost everything connect at once.**

What the site held on 13 Dec (read from production): 64 confirmed and 1 interested, 64 of those 65 walk-ins with no account; double elimination; **no draw, no match, no result**; its status set to Open for entries by hand.

So the import has to bring in the draw and every result, match Challonge's names to entries already there, and leave the walk-ins ready to be connected to accounts (ui-list 362).

## 3. What was tested (13 Dec)

Two computer-drawn scoresheets that looked handwritten (12 frames with one crossed out; a 16-frame team night), each given with a picture and no explanation to Claude models (Haiku, some on Sonnet). **ChatGPT, Gemini, real handwriting and a Challonge export are untested.**

| Finding | So |
|---|---|
| A poster of steps and examples was understood, but the AI asked what was wanted, or described it, and made no link | The headline is the user's own request: "Please turn my scorecard into a link like these" |
| With that headline both sheets came back with every frame right | Worked examples teach the format; no technical prompt is needed |
| `bf=2` in the only example was read as "how many", not "which frame" | Every example must have one possible reading. `bf=2,5` fixed it |
| A crossed-out frame was given as `?`, or worked out from the written total and pointed out | `?` is part of the format, and the site asks about it |
| An AI could not read a QR by looking at it | Addresses are printed in words; the QR beside them is for people |
| Asked in so many words, the AI gave a titled link ("Open my scorecard: Reds 3–1 Blues"); the poster lost it | To win back in the final poster |

**The format that worked:**

```
https://thediveclub.org/card#home=Ann+B&away=Cy&race=3&date=2026-01-31&frames=HAAHH&bf=2,5
https://thediveclub.org/card#home=Reds&away=Blues&hp=Ann,Bo&ap=Cy,Di&date=2026-01-31&frames=1-1H,2-2A,1-2H,2-1H
```

`H` home won the frame, `A` away, `?` unreadable; `2-1H` is home's player 2 beating away's player 1. A browser never sends the part after `#` to the server by itself; our page does once it opens the link in a demo (§4).

**A Challonge bracket (14 Dec).** UV gave the PDF of a club's event: single elimination, 41 players, 40 matches, 35 of them played. Used for the trial alone, nothing imported.

| Finding | So |
|---|---|
| With the prompt in `ai-import-prompt.md`, Claude's Haiku and Sonnet both gave a link with every player, score and match still to play right, and asked about the two odd scores (1-0 in a race to 4) | A bracket this size can be read. ChatGPT, Gemini, a photograph, a double elimination and 64 players are untested |
| The PDF is printed from the browser and holds its words as text. From their positions alone a short script read all of it, with no AI | The site could read a Challonge PDF by itself, which cannot misread a score. *Claude's suggestion, not settled* |
| The site's own draw for 41 seeds (`private.tdc_bracket_order`) is the same bracket: all 35 results fit it | For a Challonge single elimination the seeds and the results are enough; the wiring need not travel |
| The whole link is 1,058 characters | It fits in a chat |

**Why a link and not the AI filling in a page:** most chat AIs can read a page but not use one, and giving a saved card back would mean letting them write to the database.

## 4. Proposed shape

| Piece | Proposal |
|---|---|
| **A link opens in demo mode** | The page starts a demo and makes what the link holds with the site's own functions, as `tdc_demo_make` does: a match from New, or an event's results on that event's real page. Everything works on it, nothing is kept, and a reload is back to the link. This replaces the separate card page first planned |
| **Keep it** | **The one thing demo mode does not have: a way to make a demo real.** A button on the demo's pill runs the same acts once more and lets them stand, all or none. The ids a demo counts out cannot be kept (the same person's next demo counts the same ones), so each is swapped for a new one throughout. Refused for a demo made from New's four states, and for one holding a made-up player |
| **Signing in** | A demo opens signed in or not since 14 Dec, so a link could too. But signed out the site finds nobody real (`demo-in-the-phone.md` §3), so whether it asks for the sign-in first is still a question (§7). Until Keep it nothing in it leaves the phone |
| **Somebody on the sheet who is not on the site** | Shown in the demo as a made-up player with the sheet's name (`tdc_demo_people` uses its own list of names today). Before Keep they must be somebody real: a match made outside an event needs accounts, unless club staff make it; a tournament may have walk-ins |
| **The picture knows its event** | It prints the event's short code, its players **numbered**, and its draw with each match box numbered. The AI answers per box, always with who played: `T-CODE#M7=12-45:7-5,…`. No name is copied twice, and the site can see for itself when box 7 was meant to be 12 v 46. A name the AI cannot match comes back as typed, for the director to place |
| **It reads as the site's own pages do** (UV, 13 Dec: "keep it human readable by outputting the set of names and pics or something that we already have") | The players' list and the draw in the look they already have, on the share picture's canvas (`parts/share-picture.js`). The numbers are a draw sheet's: "12 Thabo Mokoena", "Match 7". The AI works from names and numbers; a player's picture is for people only, and goes to an outside AI with the rest, so whether big events carry them is UV's call |
| **An event with no draw yet** (the 34K comp) | The picture has the players alone, and the draw comes wholly from the AI's version |
| **When the draws differ** | Asked once for the whole event, in the chat or on the site: **Keep the site's draw** (what fits is merged, the rest are differences) or **Use the AI's version completely** (its players and its draw). Our draw can hold any wiring: each place names the match that feeds it |
| **The AI's version over matches already played here** | A draw is locked once its first round has started. Taking the AI's version then says first which of the site's results would go, and asks |
| **An instructions page, `/ai`** | A page of its own in plain words, updated whenever we like, its address printed on every picture. Not a short code: those go through `404.html` and a script, so an AI would get "not found". The picture still works for an AI that does not browse |
| **The short link keeps what follows the `#`** | `short-link.js` drops it today |
| **Scores without frames** | Challonge gives a match's score, not who won each frame. Frames are the only record, so such a score is kept as the **director's entered score** (`tbl_match_result_override`), which already counts on profiles once published. No frame is ever made up to fit a score |
| **Where a value came from** | New data: each imported value's source, kept so the badge can be drawn and the pop-up can show both sides |
| **Merging** | It is seen merged in the demo first, then one press of Keep brings in everything. What was empty is filled and marked. Where the site already has a different value, the site's stands, the AI's is kept beside it, and both wait in the list of differences. Nothing is overwritten silently |
| **Who may merge** | Whoever may enter that result today: the people running an event for all of it, a player for their own matches. Anybody else can open and export the card |
| **Telling players** | One import is not 120 pushes: matches long over tell nobody "Your match is ready" |

**The way out (§1.7).** Two parts, the first needing no AI: **Copy the players**, one name a line in draw order, to paste into the other software (clubs already paste a WhatsApp list into Challonge, DECISIONS 27 Nov); and the same picture with another headline ("Please help me set this event up in Challonge"), from which an AI gives the steps and settings. The AI explains; the person does it. An event set up elsewhere from our list comes back with our own spellings, so its results match at once.

## 5. Known hard parts

- **How much an AI can read at once.** A 64-player double elimination is about 126 matches, on our picture and on Challonge's. The most tested is 40 (§3), and chat apps shrink large pictures. It may need a picture per part of the draw and links that add to each other.
- **Speed, at Keep it.** A demo runs in the phone since 14 Dec, so a question in one is quick; Keep it is the one long request, and a signed-in request is stopped after 8 s. Timed on the local copy, 14 Dec, with 64 walk-ins, a double elimination and all 126 results: **6.3 s** moving the draw on after every result, **2.0 s** moving it on once a round. So an event's import is one function that works a round at a time, never a call a result; production was not timed.
- **What Challonge gives out:** a PDF whose text can be read directly (§3). Whether it offers the data to a program is not known.
- **Names go to somebody else's AI.** The picture should hold only what the event already shows the public: display names, never an email, phone number or document. Privacy wording goes with it (STATUS §5, B1).
- **Anybody can write a link.** An unsaved card says "Not confirmed" and never looks like a result.

## 6. Proposed order

| | Step | Needs a migration |
|---|---|---|
| 1 | Connecting walk-ins as UV described (ui-list 362); useful on its own | No |
| 2 | A trial with a real Challonge bracket: done 14 Dec on another club's event with Claude (§3). Left: ChatGPT or Gemini, and the 34K comp's own | No |
| 3 | A match from a link, opened in a demo: singles, doubles, and a team match where everybody meets once. Open, fix, export; `/ai`; the picture | Yes, small |
| 4 | **Keep it**: a demo made real, with the badge on what the AI filled in | Yes |
| 5 | An event's picture and import, for whoever runs it: the 34K comp | Yes |
| 6 | The differences pop-up and its settings | Yes |
| 7 | Leagues, clubs and players | Likely |
| Any time after 3 | The way out: Copy the players, then the picture's other headline (nice to have) | No |

## 7. Questions for UV

1. The 34K comp's bracket, as the same PDF.
2. Connecting a walk-in: does Save still **ask** the account's owner, who accepts (DECISIONS 27 Nov)?
3. A saved match whose opponent never answers: does silence count, as it does after 48 hours for a match scored on the site?
4. When does a value lose its badge: once confirmed, or never?
5. May a link ask for a sign-in before it opens?
