# How we design

Agreed with UV, 15 Dec 2026. The quotes are UV's. A **Why** marked † is Claude's guess, still to be asked (`how-we-work.md` §3).
The parts already made, and their code, are in `design/in-place-editing.md` §2. Use them as they are.

**The method: know the real thing, find the fewest marks that prove you know it, then push them.** The soccer players are dots, but the keeper comes off his line. The corner flags are only their shadows. The padel doorway was given its true height, then every shadow was doubled.

## 1. What holds everywhere

**1. A page is edited in the state everyone sees it.**
*Why:* "LD edits in pop-ups and see's what player will see at the end."
*Advantage:* one page to learn and one to look after, for directors and players alike.
*Example:* tap the event's name and its card comes up. There is no settings page.

**2. A setting lives on the thing it changes.**
*Why:* you look for it where you see its effect.
*Advantage:* nobody needs to be told where a setting is, and a new one already has a home.
*Example:* how many can enter is on the Format card, because it shapes the draw, and on the Players card, because it makes the entry fund.

**3. Show it, don't explain it.**
*Why:* "Instead of pushing massive amounts of text … in front of the user, we are going to start leaning on visual communication."
*Advantage:* it reads at a glance, at the bar, in any language. If it needs a sentence, the drawing isn't finished.
*Example:* formats are chosen from small drawings of their brackets. Where words are needed they sit with the choice, as in the Status table.

**4. Every mark means something, and means it everywhere.**
*Why:* "it should read like a consistent language between pages."
*Advantage:* learned once, read everywhere. Anything that means nothing can go.
*Example:* grey on a sport's drawing is only ever its markings, so the players had to stop being grey.

**5. The page is a place, with light and height.**
*Why:* people already know how real things behave, so the page needs no lessons. It also balances development, art and speed: a simple thing to build, with a big effect.
*Advantage:* depth shows what is pressable, what is on top and what is behind, with no extra colour or labels.
*Example:* the match card sits behind the nav bar; a pop-up casts a longer shadow because it is higher.

**6. It moves the way the real thing moves.**
*Why:* somebody who knows the game sees everything in it, and anybody who understands how it works can still enjoy it.
*Advantage:* a few dots hold your attention, and the look can change without losing the thing itself. The pool table has been redrawn several times and is still the same table.
*Example:* a shot is chosen for the line it leaves to the next pocket.

**7. The decoration does a job, or it goes.**
*Why:* "try to communicate to viewer rather than just forcing something to be pretty."
*Advantage:* the club's identity is in how the page works, not stuck on top of it.
*Example:* on the cue sports menu, the cards for a new game sit in baulk, because every game starts with a shot from there. In the other sports a new game starts from the grid (racing), the serve (padel) and the centre spot (soccer). The world map had no job and was gone the same day.

**8. React first, then save.**
*Why:* "All input should react first and then complete the network call."
*Advantage:* it feels instant on club wifi, and you can carry on.
*Example:* a switch moves as you tap it. The dots play on the thing you touched until it is saved. Never "Loading…".

**9. The thing you came for comes first. The rest waits until you ask.**
*Why:* "so we can show actual page content as quick as possible."
*Advantage:* the same page works for 8 players and for 64, on a phone.
*Example:* banners start folded; Active only leaves just the matches still being played.

**10. It runs itself, and the director can always take over.**
*Why:* the director is busy, and may be running the night alone.
*Advantage:* a quiet night needs no work, and a messy one is never stuck.
*Example:* a tournament's status moves by itself. Set it by hand and it stays until Automatic is chosen again.

**11. Anything that costs somebody something asks first, and names it.**
*Why:* "Ask first, naming who goes out and who comes in."
*Advantage:* you can tap around without fear.
*Example:* changing a result that would move a player out of a match already started.

**12. One look, made once, changed everywhere.**
*Why:* "The changes we make must apply everywhere. Site wide." That includes what leaves the site: posters, exports, trial pictures.
*Advantage:* one fix reaches every page, and nothing has to be described twice.
*Example:* a person's picture and name is one shared part. Each page sets only its size and layout.

## 2. The look today

| Part | How it is |
|---|---|
| Shadows | Hard. Cast by the page's light, longer for what is higher. Nothing is lit on the other side, and nothing glows behind |
| Pressable | Set into the page, not raised. A press goes deeper |
| Buttons | A card with small corners: a grey edge, or filled with its colour and set in |
| Chosen | Filled green. The other choices stay plain |
| Switches, badges, pills | Rectangles with rounded corners. The colour fills them; a switch's handle stays plain |
| Fields | The words over one grey line. No box |
| Cards on the page | A grey outline, nothing raised. No card round the whole page |
| Pop-up cards | Rise from the foot, close by the bar at the top. What you tapped stays in sight and lit |
| Pictures | Set in, the shadow falling over them. A player's is round, a team's a hexagon, a league's a shield. A club's has rounded corners and no shadow |
| Text | Rushford Clean for names, titles and scores; Selawik for the rest. Every link is underlined |
| Lines | A drawing's lines are as thick as a card's edge |

**Colour**

| | Grey | Yellow | Green |
|---|---|---|---|
| A match | Not ready | Being played | Finished |
| An event | Not open yet, or cancelled | Open for entries, ready, running | Finished |
| A club | Any other | | Yours: filled if you own it or are playing there, outlined if you have played there |

**Yellow is alive, green is complete.** Yellow stands out beside the grey, the green and the dark background, so what needs attention is seen first: an event taking entries needs its owner, and a running one can mostly just be followed. While something is being played it also quietly says the page is live and updating by itself. One other yellow means settled: Paid.

Blue is a score somebody else changed, waiting for you to accept it. Red is danger or an error. There is no orange.

## 3. Our words

| Word | What it is |
|---|---|
| **Set in / raised** | Sunk into the page / standing on it |
| **On the cloth** | Straight on the table, with no card |
| **Connector cards** | Choices joined by lines, so you see what leads to what |
| **Tile** | A small card showing what is chosen, over its name |
| **Footer button** | A filled button that is the foot of its card |
| **The squares** | A count drawn as blocks: scores, places, history |
| **The split bar** | One bar shared out by handles: the places that win |
| **The dots** | What plays on the thing you touched while it saves |
| **The hint card** | A small card over a mark you tapped, saying what it stands for |
| **Baulk line, cross** | The club's own table markings |
| **A line's shadow / a cushion's shadow / a cast shadow** | The line's own / the cushion's on the cloth / what falls off a thing onto the page |

A part gets its name while we make it, and the name goes here.
