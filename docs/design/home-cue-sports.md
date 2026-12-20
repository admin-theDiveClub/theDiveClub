# The home page's Cue Sports cards, match types, and demos

What each card on the home page's pool table opens, the three types of match, and a demo that saves nothing. **All of it is built.** *Claude's* marks what UV was told and has not ruled on.

## 1. The steps

All eight built: the pop-ups, coaches and officials, the new match pop-ups, doubles and teams in tournaments, demo mode with its states and guides. The AI import (`ai-import.md`) follows, and opens as a demo does (§5).

## 2. The pop-ups

- **No card on the table links straight to a page**: every link is inside a pop-up.
- **Tournaments, Leagues:** the sport open's events alone (UV, 20 Dec: "when I go into a sport, I should only see events for that sport"), open for entry at the top, running just below, then a button to the list with that sport and kind chosen in its tree.
- **The sport open is in the address**, `/?sport=<key>`, as a tab (UV, 20 Dec): Back to the home page, or a reload, finds it filling the screen at once; from the menu it moves in as a tap does. Put back, the address is `/`.
- **Players:** whom you follow in rating order, a search that opens a profile, a button to the Players page.
- **A feed card** opens its person, with a button to their profile. *Claude's:* with nobody followed, the icon the message names opens Players.
- *Claude's:* inside a pop-up a tap on a player or an event opens its page.

## 3. Coaches and officials

- A button each sends the player's profile to The Dive Club's owner to approve, with a notification. Approved people show **nowhere yet but the owner's page**.
- *Claude's:* one table for both roles; the approver is the same as for Titles.

## 4. The types of match

| Type | Who plays | `play` |
|---|---|---|
| Singles | One against one | `singles` |
| Doubles, Scotch Doubles | Two pairs sharing the frames | `together` |
| Team | Two teams whose players each play their own frames | `frame_by_frame` |

- A 1 : 1 match can be made into doubles; a team match is never doubles.
- Taken out of a match you make, you keep everything: score, the rules, the time, delete it.
- The preview sits above the players in both pop-ups, grey lines and no words (`TDCFields.formatDrawing`). It follows the type and the demo's state.
- *Claude's:* a team match is everybody on one team against everybody on the other, once; its teams are made for the match; every player has an account; a race to 5 until changed.
- **In tournaments:** `docs/systems/competition.md`, "The Players card", and `docs/systems/tournaments.md`, "Pairs and teams". *Claude's:* the win condition is the team size's (2 vs 2 is 4 frames) and the most frames wins; a tie is the director's to decide; the fee is once a pair or team; walk-ins may play in one.

## 5. The demo

How it works: `docs/systems/foundations.md`, "Demo mode"; why it runs in the phone: `demo-in-the-phone.md`. What was settled:

- Everything works, nothing is saved, nobody is told; reload ends it. A picture stays in the phone, Pay is pretended, messages to other people are off.
- Anybody may make one, signed in or not. The switch on a real event is for whoever runs it (*Claude's*).
- The demo holds on the event and the scorecards opened from it. On any other page things are real; Back goes on with it.
- **The states:** Blank, Player Management, Running the Event, Completed Event. Each opens filled to that point with a guide to that part, shown once and again from the pill's Guide.
- Whoever is not chosen is made up, with an account (`tdc_demo_people`). A tournament is eight in a knockout, a league six playing singles, some results in, one match part played.
- Ids must come out the same at every run, so every id the database makes is asked from one helper.
- **For the AI import:** a filled scorecard is made by the same functions (`tdc_demo_make`), so what a link holds can be shown on the real page before any of it is kept.
