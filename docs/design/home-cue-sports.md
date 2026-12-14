# The home page's Cue Sports cards, match types, and demos

**Settled with UV, 13 Dec 2026; go given the same day for all eight steps.** What each card on the home page's pool table opens, the three types of match, and a demo that saves nothing. *Claude's* marks what UV was told and has not ruled on.

## 1. The steps

| | Step | State |
|---|---|---|
| 1 | **Pop-ups**: Tournaments, Leagues, Players, a feed card's person | Built 13 Dec |
| 2 | **Coaching and Officials**: ask, and the owner's page | Built 13 Dec |
| 3 | **New 1 : 1 Match**: the preview, doubles, taking yourself out | Built 13 Dec |
| 4 | **New Team Match**: two teams playing as individuals | Built 13 Dec |
| 5 | **Doubles in tournaments** | Built 13 Dec |
| 6 | **Teams in tournaments** | Built 13 Dec |
| 7 | **Demo mode**: the switch on every event | Built 13 Dec |
| 8 | **Demo states and guides** | Built 13 Dec |

The AI import (`ai-import.md`) follows, and opens the same way a demo does (§5).

## 2. The pop-ups (UV)

- **No card on the table links straight to a page**: every link is inside a pop-up.
- **Tournaments, Leagues:** open for entry at the top, running just below, then a button to the list showing that kind alone.
- **Players:** whom you follow in rating order, the rating shown; a search whose result opens the profile; a button to the Players page **as it is** (UV).
- **A feed card** opens its person's pop-up, with a button to their profile. *Claude's:* with nobody followed, the icon the message names opens Players.
- *Claude's:* inside a pop-up a tap on a player or event in a list opens its page, as a search result does.

## 3. Coaches and officials (UV)

- A button each sends UV the player's profile to approve, with a notification. Approved people show **nowhere yet but the owner's page**.
- One table for both roles (*Claude's*). The Dive Club's owner approves, as for Titles (*Claude's*).

## 4. The types of match (UV)

| Type | Who plays | `play` |
|---|---|---|
| Singles | One against one | `singles` |
| Doubles, Scotch Doubles | Two pairs sharing the frames | `together` |
| Team | Two teams whose players each play their own frames | `frame_by_frame` |

- **A 1 : 1 match can be made into doubles**; a team match is never doubles.
- **You taken out of a match you make keep everything**: score, the rules, the time, delete it (UV).
- **The preview** sits above the players in both pop-ups, in the format preview's style (`TDCFields.formatDrawing`): grey lines, no words. It follows the type and the demo's state.
- *Claude's:* a team match is everybody on one team against everybody on the other, once; its teams are made for the match (`competitions.md` §2, Q3), and every player has an account. No new settings in the pop-ups: a race to 5 until changed.
- **In tournaments** (UV: part of this job): the Team size card as designed on 4 Dec (ui-list 84, 87, 94, 95). *Claude's:* a team match in a tournament is the same, everybody against everybody once, so its win condition is the team size's (2 vs 2 is 4 frames) and the most frames wins; a tie is the director's to decide; the fee is once a pair or team; walk-ins may play in one; tournaments already set up are not changed.

## 5. The demo (UV)

UV: "all the functionality but without the network functionality"; "click on anything safely to see what it will do"; "In any event, we also add a toggle below the 'see it as a player' toggle, where user can switch into demo mode and no further change is saved. Reload to disable demo mode."

- **Demos run in the phone** (UV, 14 Dec; `demo-in-the-phone.md`): those from a New pop-up do now. The switch on a real event is still as below.
- **How it saves nothing** (*Claude's*, tried 13 Dec): the browser keeps the list of changes made in the demo. Each read sends that list with it; the database runs them through its own functions, answers, and undoes all of it in one go. The draw, the standings and every refusal are the real ones, with no second copy of the logic. It needs a connection.
- Ids have to come out the same at every run, so every id the database makes is asked from one helper.
- Pictures, payments and messages to other people are off in a demo: none of them can be undone.
- *Claude's:* the switch is for whoever runs the event. The demo holds on the event and the scorecards opened from it; on any other page things are real, Back goes on with it, and a link from such a page ends it.
- **The states:** Blank, Player Management, Running the Event, Completed Event, chosen on a settings tree under Demo. Each opens filled to that point with a guide to that part, then leaves the person to it.
- Anybody may make one, signed in or not (UV, 14 Dec). Whoever is not chosen is made up (`tdc_demo_people`), with an account, as a league's players must have. A tournament is eight in a knockout, a league six playing singles, each with some results in, one match part played and some to start. The guide shows once, and again from the pill's Guide.
- **For the AI import:** a filled scorecard is made by the same functions in the same way (`tdc_demo_make`), so what an AI's link holds can be shown on the real page before any of it is kept. It opens a match or an event at a state; what the import adds is where the values come from.
